/**
 * Orchestrates a scan: discover → read → run rules → suppress → score.
 * This is the function the CLI and the public API both call.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { scanFile } from './engine/engine.js';
import { loadRules } from './engine/load-rules.js';
import { atLeast, riskScore, SEVERITY_RANK, verdictFor } from './engine/score.js';
import { isSuppressed, suppressionMap } from './engine/suppress.js';
import { discover, type DiscoveredFile, type DiscoveredUnit } from './scanner/discover.js';
import type { Finding, ScanOptions, ScanResult, SourceFile, UnitResult } from './types.js';
import { SEVERITIES } from './types.js';
import { VERSION } from './version.js';

const DEFAULT_MAX_FILE_SIZE = 1024 * 1024;
const READ_CONCURRENCY = 64;

/** Run `fn` over `items` with at most `limit` in flight (keeps us clear of EMFILE). */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function scan(target: string, options: ScanOptions = {}): Promise<ScanResult> {
  const started = performance.now();
  const rules = options.rules ?? loadRules(options.ruleDirs);
  const minSeverity = options.severity ?? 'low';
  const maxSize = options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
  const inlineIgnore = options.inlineIgnore ?? true;
  const warnings: string[] = [];

  const { root, units } = await discover(target, { ignore: options.ignore });

  // Read every file once, concurrently.
  const allFiles = units.flatMap((u) => u.files);
  const contents = new Map<DiscoveredFile, string | null>();
  await mapLimit(allFiles, READ_CONCURRENCY, async (f) => {
    if (f.size > maxSize) {
      warnings.push(`Skipped ${f.relPath}: larger than ${Math.round(maxSize / 1024)} KiB`);
      contents.set(f, null);
      return;
    }
    try {
      const text = await readFile(f.absPath, 'utf8');
      if (text.includes('\u0000')) {
        warnings.push(`Skipped ${f.relPath}: looks binary`);
        contents.set(f, null);
      } else contents.set(f, text);
    } catch (err) {
      warnings.push(`Could not read ${f.relPath}: ${(err as Error).message}`);
      contents.set(f, null);
    }
  });

  const results: UnitResult[] = units.map((unit) => {
    const all: Finding[] = [];
    let suppressedCount = 0;
    for (const f of unit.files) {
      const content = contents.get(f);
      if (content == null) continue;
      const source: SourceFile = { absPath: f.absPath, relPath: f.relPath, kind: f.kind, content };
      const found = scanFile(source, rules);
      const sup = inlineIgnore ? suppressionMap(content) : new Map();
      for (const finding of found) {
        if (sup.size && isSuppressed(sup, finding.line, finding.ruleId)) suppressedCount++;
        else all.push(finding);
      }
    }
    all.sort(
      (a, b) =>
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
        a.file.localeCompare(b.file) ||
        a.line - b.line,
    );
    // The score always reflects every finding; --severity only controls what is printed.
    const score = riskScore(all);
    const reported = all.filter((f) => atLeast(f.severity, minSeverity));
    return {
      type: unit.type,
      name: unitName(unit, root, contents),
      path: unit.path,
      files: unit.files.map((f) => f.relPath),
      findings: reported,
      hiddenCount: all.length - reported.length,
      suppressedCount,
      score,
      verdict: verdictFor(all, score),
    };
  });

  const bySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, 0]),
  ) as ScanResult['summary']['bySeverity'];
  const byVerdict = { safe: 0, review: 0, dangerous: 0 };
  for (const r of results) {
    byVerdict[r.verdict]++;
    for (const f of r.findings) bySeverity[f.severity]++;
  }

  return {
    tool: { name: 'skillguard', version: VERSION },
    root,
    results,
    summary: {
      units: results.length,
      skills: results.filter((r) => r.type === 'skill').length,
      mcpConfigs: results.filter((r) => r.type === 'mcp').length,
      files: allFiles.length,
      findings: results.reduce((n, r) => n + r.findings.length, 0),
      bySeverity,
      byVerdict,
      suppressed: results.reduce((n, r) => n + r.suppressedCount, 0),
      durationMs: Math.round(performance.now() - started),
    },
    warnings,
  };
}

/** Skill name from SKILL.md frontmatter (`name: ...`), else the folder or file name. */
function unitName(
  unit: DiscoveredUnit,
  root: string,
  contents: Map<DiscoveredFile, string | null>,
): string {
  if (unit.type === 'skill') {
    const skillMd = unit.files.find((f) => f.kind === 'skill');
    const text = skillMd ? contents.get(skillMd) : null;
    const fm = text?.startsWith('---') ? text.slice(3, text.indexOf('\n---', 3)) : '';
    const name = /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(fm)?.[1];
    if (name) return name;
    return unit.path === '.' ? path.basename(root) : path.posix.basename(unit.path);
  }
  return unit.path;
}
