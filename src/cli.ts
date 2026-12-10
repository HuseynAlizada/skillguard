#!/usr/bin/env node
/**
 * skillguard CLI.
 *
 *   skillguard scan [path]   scan skills / MCP configs (default command)
 *   skillguard rules         list available rules
 *
 * Exit codes: 0 = ok, 1 = findings at or above --fail-on, 2 = usage or runtime error.
 */
import { writeFileSync } from 'node:fs';
import { Command, Option } from 'commander';
import ora from 'ora';
import pc from 'picocolors';
import { loadRules } from './engine/load-rules.js';
import { atLeast, SEVERITY_RANK } from './engine/score.js';
import { toJson } from './reporters/json.js';
import { renderPretty } from './reporters/pretty.js';
import { toSarif } from './reporters/sarif.js';
import { scan } from './scan.js';
import { SEVERITIES, type Rule, type Severity } from './types.js';
import { stripAnsi } from './util.js';
import { VERSION } from './version.js';

interface ScanFlags {
  json?: boolean;
  sarif?: boolean;
  output?: string;
  severity: Severity;
  failOn: Severity | 'none';
  ignore?: string[];
  quiet?: boolean;
  inlineIgnore: boolean;
  rules?: string[];
}

/** Collect repeatable options: `--ignore a --ignore b` and `--ignore a,b` both work. */
const collect = (value: string, prev: string[] = []) => [
  ...prev,
  ...value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
];

async function runScan(target: string, flags: ScanFlags): Promise<number> {
  if (flags.json && flags.sarif) throw new Error('Choose one of --json or --sarif');
  const format = flags.sarif ? 'sarif' : flags.json ? 'json' : 'pretty';

  const rules = loadRules(flags.rules);
  const spinner =
    format === 'pretty' && !flags.quiet && process.stderr.isTTY
      ? ora({
          text: `Scanning ${target} with ${rules.length} rules…`,
          stream: process.stderr,
        }).start()
      : null;

  let result;
  try {
    result = await scan(target, {
      rules,
      severity: flags.severity,
      ignore: flags.ignore,
      inlineIgnore: flags.inlineIgnore,
    });
  } finally {
    spinner?.stop();
  }

  let output: string;
  if (format === 'json') output = toJson(result);
  else if (format === 'sarif') output = toSarif(result, rules);
  else output = renderPretty(result, { quiet: flags.quiet, width: process.stdout.columns || 100 });

  if (flags.output) {
    writeFileSync(flags.output, stripAnsi(output) + '\n');
    if (format === 'pretty' || !flags.quiet) {
      process.stderr.write(`${pc.green('✔')} Wrote ${format} report to ${flags.output}\n`);
    }
  } else {
    process.stdout.write(output + '\n');
  }

  if (flags.failOn === 'none') return 0;
  const failOn = flags.failOn;
  const failing = result.results.some((u) => u.findings.some((f) => atLeast(f.severity, failOn)));
  return failing ? 1 : 0;
}

function printRules(rules: Rule[], json: boolean): void {
  if (json) {
    const plain = rules.map(
      ({ id, title, severity, category, description, remediation, files, scope, references }) => ({
        id,
        title,
        severity,
        category,
        description,
        remediation,
        files,
        scope,
        references,
      }),
    );
    process.stdout.write(JSON.stringify(plain, null, 2) + '\n');
    return;
  }
  const color: Record<Severity, (s: string) => string> = {
    critical: (s) => pc.bgRed(pc.white(s)),
    high: pc.red,
    medium: pc.yellow,
    low: pc.blue,
  };
  const byCategory = new Map<string, Rule[]>();
  for (const r of rules) byCategory.set(r.category, [...(byCategory.get(r.category) ?? []), r]);
  const idWidth = Math.max(...rules.map((r) => r.id.length));
  const lines = ['', `  ${pc.bold('skillguard rules')} ${pc.dim(`(${rules.length})`)}`];
  for (const [cat, list] of [...byCategory].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push('', `  ${pc.bold(pc.underline(cat))}`);
    list.sort(
      (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.id.localeCompare(b.id),
    );
    for (const r of list) {
      lines.push(
        `    ${color[r.severity](r.severity.toUpperCase().padEnd(8))}  ${r.id.padEnd(idWidth)}  ${r.title}`,
      );
    }
  }
  lines.push('', pc.dim('  Suppress a finding inline with:  # skillguard-ignore <rule-id>'), '');
  process.stdout.write(lines.join('\n') + '\n');
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('skillguard')
    .description('Antivirus for AI agent skills and MCP configs. Scan before you install.')
    .version(VERSION, '-v, --version')
    .showHelpAfterError();

  program
    .command('scan', { isDefault: true })
    .description('Scan a skill, a folder of skills, or an MCP config file')
    .argument('[path]', 'file or folder to scan', '.')
    .option('--json', 'output JSON')
    .option('--sarif', 'output SARIF 2.1.0 (GitHub code scanning)')
    .option('-o, --output <file>', 'write the report to a file instead of stdout')
    .addOption(
      new Option('--severity <level>', 'minimum severity to report')
        .choices([...SEVERITIES])
        .default('low'),
    )
    .addOption(
      new Option(
        '--fail-on <level>',
        'exit with code 1 if a finding at or above this severity is reported',
      )
        .choices([...SEVERITIES, 'none'])
        .default('none'),
    )
    .option('--ignore <glob>', 'glob to skip, relative to the scanned folder (repeatable)', collect)
    .option('--rules <dir>', 'load extra rule YAML files from a folder (repeatable)', collect)
    .option('--no-inline-ignore', 'ignore skillguard-ignore comments found in scanned files')
    .option('-q, --quiet', 'only print skills with findings, without explanations')
    .addHelpText(
      'after',
      `
Examples:
  $ npx skillguard-scan scan ~/.claude/skills
  $ npx skillguard-scan scan ./my-skill --fail-on high
  $ npx skillguard-scan scan . --sarif -o skillguard.sarif
  $ npx skillguard-scan scan claude_desktop_config.json`,
    )
    .action(async (target: string, flags: ScanFlags) => {
      process.exitCode = await runScan(target, flags);
    });

  program
    .command('rules')
    .description('List all available rules')
    .option('--json', 'output JSON')
    .option('--rules <dir>', 'include extra rule YAML files from a folder (repeatable)', collect)
    .action((flags: { json?: boolean; rules?: string[] }) => {
      printRules(loadRules(flags.rules), !!flags.json);
    });

  return program;
}

buildProgram()
  .parseAsync(process.argv)
  .catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${pc.red('skillguard:')} ${msg}\n`);
    process.exitCode = 2;
  });
