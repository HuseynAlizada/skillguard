/**
 * The rule engine: runs every applicable rule against one in-memory file.
 *
 * Each regex runs once over the whole file (not line by line), which is both faster and
 * lets a pattern span lines when it needs to. Offsets are mapped back to line/column with a
 * binary search over precomputed line starts.
 */
import { maskMarkdown, codeRanges } from '../scanner/markdown.js';
import type { Finding, Rule, Scope, SourceFile } from '../types.js';
import { CHECKS } from './checks/index.js';
import { makeSnippet } from './snippet.js';

/** Hard cap so a single pathological file cannot flood the report. */
const MAX_HITS_PER_RULE_PER_FILE = 25;

export function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

/** 0-based line index containing `offset`. */
export function lineIndexAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function scanFile(file: SourceFile, rules: Rule[]): Finding[] {
  const { content } = file;
  const lines = content.split('\n');
  const starts = lineStarts(content);
  const isMarkdown = file.kind === 'skill' || file.kind === 'markdown';

  // Markdown views are computed lazily and shared between rules.
  let ranges: ReturnType<typeof codeRanges> | undefined;
  const views = new Map<Scope, string>();
  const view = (scope: Scope): string => {
    if (!isMarkdown || scope === 'all') return content;
    let v = views.get(scope);
    if (v === undefined) {
      ranges ??= codeRanges(content);
      v = maskMarkdown(content, scope === 'code' ? 'code' : 'prose', ranges);
      views.set(scope, v);
    }
    return v;
  };

  const findings: Finding[] = [];
  for (const rule of rules) {
    if (!rule.files.includes(file.kind)) continue;
    const seenLines = new Set<number>();
    const text = view(rule.scope);
    const base = {
      ruleId: rule.id,
      title: rule.title,
      severity: rule.severity,
      category: rule.category,
      file: file.relPath,
      remediation: rule.remediation,
    };

    for (const re of rule.compiled) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        if (m[0].length === 0) {
          re.lastIndex++;
          continue;
        }
        // A match that spans lines (e.g. an HTML comment) is reported on its LAST line,
        // which is where the keyword that triggered it sits.
        const startLine = lineIndexAt(starts, m.index);
        const li = m[0].includes('\n') ? lineIndexAt(starts, m.index + m[0].length - 1) : startLine;
        if (seenLines.has(li)) continue;
        const lineText = lines[li] ?? '';
        if (rule.exclude.some((x) => x.test(lineText) || x.test(lines[startLine] ?? ''))) continue;
        seenLines.add(li);
        const from = li === startLine ? m.index : starts[li]!;
        const length = m.index + m[0].length - from;
        const column = from - starts[li]! + 1;
        findings.push({
          ...base,
          line: li + 1,
          column,
          snippet: makeSnippet(lineText, column - 1, length, rule.redact),
          message: rule.description,
        });
        if (seenLines.size >= MAX_HITS_PER_RULE_PER_FILE) break;
      }
    }

    if (rule.check) {
      for (const hit of CHECKS[rule.check]!(file)) {
        if (seenLines.has(hit.line - 1)) continue;
        seenLines.add(hit.line - 1);
        const lineText = lines[hit.line - 1] ?? '';
        findings.push({
          ...base,
          line: hit.line,
          column: 1,
          snippet: hit.snippet ?? makeSnippet(lineText, 0, 0, false),
          message: hit.message ?? rule.description,
        });
      }
    }
  }
  return findings;
}
