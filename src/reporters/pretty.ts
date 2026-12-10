/**
 * Human-friendly terminal output, grouped by skill.
 * Pure function of the scan result: returns a string, never writes to stdout itself.
 */
import pc from 'picocolors';
import type { Finding, ScanResult, Severity, UnitResult, Verdict } from '../types.js';

export interface PrettyOptions {
  /** Only show units with findings, without explanations. */
  quiet?: boolean;
  /** Terminal width used for wrapping. */
  width?: number;
}

const BADGE: Record<Severity, (s: string) => string> = {
  critical: (s) => pc.bgRed(pc.white(pc.bold(s))),
  high: (s) => pc.red(pc.bold(s)),
  medium: (s) => pc.yellow(pc.bold(s)),
  low: (s) => pc.blue(s),
};

const VERDICT: Record<Verdict, { icon: string; label: string; color: (s: string) => string }> = {
  dangerous: { icon: '❌', label: 'DANGEROUS', color: (s) => pc.red(pc.bold(s)) },
  review: { icon: '⚠\uFE0F ', label: 'REVIEW', color: (s) => pc.yellow(pc.bold(s)) },
  safe: { icon: '✅', label: 'SAFE', color: (s) => pc.green(pc.bold(s)) },
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Greedy word-wrap; continuation lines get `indent`. */
function wrap(text: string, width: number, indent: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && cur.length + 1 + w.length > width) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines.join(`\n${indent}`);
}

function riskColor(score: number): (s: string) => string {
  if (score >= 60) return pc.red;
  if (score >= 10) return pc.yellow;
  return pc.green;
}

/** Path of a finding relative to its unit, so `skills/foo/scripts/x.sh` shows as `scripts/x.sh`. */
function shortPath(unit: UnitResult, f: Finding): string {
  if (unit.type === 'skill' && unit.path !== '.' && f.file.startsWith(unit.path + '/')) {
    return f.file.slice(unit.path.length + 1);
  }
  return f.file;
}

/**
 * One block per rule: header, every location with its snippet, then Why/Fix once.
 * Structured checks produce a specific message per hit; those are shown per location.
 */
function renderRuleGroup(
  unit: UnitResult,
  group: Finding[],
  opts: Required<PrettyOptions>,
): string[] {
  const first = group[0]!;
  const pad = '      ';
  const body = pad + '           ';
  const textWidth = Math.max(40, opts.width - body.length - 5);
  const sameMessage = group.every((f) => f.message === first.message);
  const out = [
    `${pad}${BADGE[first.severity](` ${first.severity.toUpperCase().padEnd(8)} `)} ${pc.bold(first.title)}  ${pc.dim(first.ruleId)}`,
  ];
  for (const f of group) {
    out.push(`${body}${pc.cyan(`${shortPath(unit, f)}:${f.line}`)}`);
    out.push(`${body}${pc.dim('│')} ${f.snippet}`);
    if (!sameMessage && !opts.quiet)
      out.push(
        `${body}${pc.dim('│')} ${pc.dim(wrap(f.message, textWidth, body + pc.dim('│') + ' '))}`,
      );
  }
  if (!opts.quiet) {
    if (sameMessage)
      out.push(`${body}${pc.dim('Why:')} ${wrap(first.message, textWidth, body + '     ')}`);
    out.push(`${body}${pc.green('Fix:')} ${wrap(first.remediation, textWidth, body + '     ')}`);
  }
  return out;
}

const MCP_TAG = ' [mcp config]';
const headerLength = (u: UnitResult) => u.name.length + (u.type === 'mcp' ? MCP_TAG.length : 0);

function renderUnit(unit: UnitResult, opts: Required<PrettyOptions>, nameWidth: number): string[] {
  const v = VERDICT[unit.verdict];
  const kind = unit.type === 'mcp' ? pc.dim(MCP_TAG) : '';
  const gap = ' '.repeat(Math.max(2, nameWidth - headerLength(unit) + 2));
  const risk = riskColor(unit.score)(`risk ${String(unit.score).padStart(3)}/100`);
  const lines = [
    `  ${v.icon} ${v.color(v.label.padEnd(10))} ${pc.bold(unit.name)}${kind}${gap}${risk}`,
  ];
  if (unit.findings.length || unit.hiddenCount || unit.suppressedCount) {
    const meta = unit.name === unit.path || unit.path === '.' ? [] : [unit.path];
    meta.push(plural(unit.files.length, 'file'), plural(unit.findings.length, 'finding'));
    lines.push(`     ${pc.dim(meta.join(' · '))}`);
  }
  // Group by rule, keeping the severity order the findings already have.
  const groups = new Map<string, Finding[]>();
  for (const f of unit.findings) groups.set(f.ruleId, [...(groups.get(f.ruleId) ?? []), f]);
  for (const group of groups.values()) {
    lines.push('', ...renderRuleGroup(unit, group, opts));
  }
  const notes: string[] = [];
  if (unit.hiddenCount)
    notes.push(`${plural(unit.hiddenCount, 'lower-severity finding')} hidden by --severity`);
  if (unit.suppressedCount)
    notes.push(
      `${plural(unit.suppressedCount, 'finding')} suppressed by skillguard-ignore comments in the skill itself`,
    );
  if (notes.length) lines.push('', ...notes.map((n) => `      ${pc.yellow('!')} ${pc.dim(n)}`));
  return lines;
}

export function renderPretty(result: ScanResult, options: PrettyOptions = {}): string {
  const opts: Required<PrettyOptions> = { quiet: false, width: 100, ...options };
  const out: string[] = [];

  if (!opts.quiet) {
    out.push(
      '',
      `  ${pc.bold('skillguard')} ${pc.dim(`v${result.tool.version} · antivirus for AI agent skills`)}`,
      '',
    );
  }

  // Dangerous first, then review, then safe; alphabetical within each group.
  const order: Record<Verdict, number> = { dangerous: 0, review: 1, safe: 2 };
  const units = [...result.results].sort(
    (a, b) => order[a.verdict] - order[b.verdict] || b.score - a.score,
  );
  const shown = opts.quiet ? units.filter((u) => u.findings.length > 0) : units;

  // Align the risk column, without letting one very long name push everything right.
  const nameWidth = Math.min(40, Math.max(0, ...shown.map(headerLength)));
  for (const unit of shown) {
    out.push(...renderUnit(unit, opts, nameWidth));
    // Units with details get a blank line; runs of clean one-liners stay compact.
    if (unit.findings.length || unit.hiddenCount || unit.suppressedCount) out.push('');
  }

  const s = result.summary;
  if (s.units === 0) {
    out.push(
      '',
      `  ${pc.yellow('No skills or MCP configs found.')} skillguard looks for folders containing a SKILL.md`,
      `  and for mcp.json / .mcp.json / claude_desktop_config.json files.`,
    );
  }

  out.push(`  ${pc.dim('─'.repeat(Math.min(60, opts.width - 4)))}`);
  const scanned = s.skills || s.units === s.skills ? [plural(s.skills, 'skill')] : [];
  if (s.mcpConfigs) scanned.push(plural(s.mcpConfigs, 'MCP config'));
  if (s.units - s.skills - s.mcpConfigs > 0)
    scanned.push(plural(s.units - s.skills - s.mcpConfigs, 'other file'));
  out.push(
    `  Scanned ${scanned.join(', ')} ${pc.dim(`(${plural(s.files, 'file')}) in ${s.durationMs}ms`)}`,
  );
  out.push(
    `  ${VERDICT.dangerous.icon} ${pc.red(`${s.byVerdict.dangerous} dangerous`)}   ` +
      `${VERDICT.review.icon}${pc.yellow(`${s.byVerdict.review} review`)}   ` +
      `${VERDICT.safe.icon} ${pc.green(`${s.byVerdict.safe} safe`)}`,
  );
  if (s.findings) {
    const parts = (['critical', 'high', 'medium', 'low'] as const)
      .filter((sev) => s.bySeverity[sev])
      .map((sev) => BADGE[sev](`${s.bySeverity[sev]} ${sev}`));
    out.push(`  Findings: ${parts.join(pc.dim(' · '))}`);
  }
  if (s.suppressed)
    out.push(
      `  ${pc.yellow('!')} ${plural(s.suppressed, 'finding')} suppressed inline (re-run with --no-inline-ignore to see them)`,
    );
  for (const w of result.warnings) out.push(`  ${pc.yellow('warning:')} ${pc.dim(w)}`);
  if (s.byVerdict.dangerous && !opts.quiet) {
    out.push(
      '',
      `  ${pc.red('Do not install skills marked DANGEROUS until you have read every flagged line.')}`,
    );
  }
  out.push('');
  return out.join('\n');
}
