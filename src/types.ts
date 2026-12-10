/**
 * Shared types for skillguard.
 *
 * Vocabulary:
 *  - A *unit* is what gets a verdict: one skill folder (has SKILL.md), one MCP config file,
 *    or one standalone file passed directly on the command line.
 *  - A *rule* is metadata + either regex patterns or a named structured check.
 *  - A *finding* is one rule matching one line of one file.
 */

export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** What kind of file we are looking at. Rules declare which kinds they apply to. */
export const FILE_KINDS = ['skill', 'markdown', 'script', 'mcp'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/**
 * For markdown files only: which part of the document a rule looks at.
 *  - `all`   – everything (default)
 *  - `prose` – everything except fenced code blocks and inline `code` spans
 *  - `code`  – only fenced code blocks and inline code spans
 * For scripts and MCP configs the scope is ignored (the whole file is code).
 */
export type Scope = 'all' | 'prose' | 'code';

export interface RulePattern {
  /** Source of a JavaScript regular expression. */
  regex: string;
  /** Extra flags: any of `i`, `s`, `u`. `g` and `m` are always added. */
  flags?: string;
}

export interface Rule {
  id: string;
  title: string;
  severity: Severity;
  category: string;
  description: string;
  remediation: string;
  files: FileKind[];
  scope: Scope;
  /** Regex patterns. A rule has `patterns` or `check` (or both). */
  patterns: RulePattern[];
  /** Compiled versions of `patterns` (filled in by the loader). */
  compiled: RegExp[];
  /** A finding is dropped if its *line* matches any of these. */
  exclude: RegExp[];
  /** Name of a built-in structured check in `src/engine/checks`. */
  check?: string;
  /** Mask the matched text in snippets (used for secrets). */
  redact: boolean;
  /** Optional reference links. */
  references: string[];
  /** Examples used by the test-suite: each `match` must trigger, each `no_match` must not. */
  tests: { match: string[]; noMatch: string[]; kind?: FileKind };
  /** Where the rule was loaded from (for error messages). */
  source: string;
}

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  category: string;
  /** Path relative to the scan root, with forward slashes. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column of the match start. */
  column: number;
  /** The matched line, trimmed and shortened; secrets redacted. */
  snippet: string;
  message: string;
  remediation: string;
}

export type Verdict = 'safe' | 'review' | 'dangerous';

export interface UnitResult {
  /** `skill`, `mcp` or `file`. */
  type: 'skill' | 'mcp' | 'file';
  /** Display name: skill `name` from frontmatter, else the folder / file name. */
  name: string;
  /** Path relative to the scan root. `.` if the root itself is the skill. */
  path: string;
  files: string[];
  findings: Finding[];
  /** Findings below `--severity` that were not reported but still count toward the score. */
  hiddenCount: number;
  /** Findings removed by inline `skillguard-ignore` comments. */
  suppressedCount: number;
  score: number;
  verdict: Verdict;
}

export interface ScanSummary {
  units: number;
  skills: number;
  mcpConfigs: number;
  files: number;
  findings: number;
  bySeverity: Record<Severity, number>;
  byVerdict: Record<Verdict, number>;
  suppressed: number;
  durationMs: number;
}

export interface ScanResult {
  tool: { name: 'skillguard'; version: string };
  root: string;
  results: UnitResult[];
  summary: ScanSummary;
  /** Non-fatal problems such as unreadable files or invalid JSON. */
  warnings: string[];
}

export interface ScanOptions {
  /** Minimum severity to report (default `low`). */
  severity?: Severity;
  /** Extra glob patterns to ignore. */
  ignore?: string[];
  /** Honour inline `skillguard-ignore` comments (default true). */
  inlineIgnore?: boolean;
  /** Extra directories containing custom rule YAML files. */
  ruleDirs?: string[];
  /** Pre-loaded rules (overrides `ruleDirs`; mainly for tests). */
  rules?: Rule[];
  /** Skip files larger than this many bytes (default 1 MiB). */
  maxFileSize?: number;
}

/** A file loaded into memory, ready for the engine. */
export interface SourceFile {
  /** Absolute path. */
  absPath: string;
  /** Path relative to the scan root, forward slashes. */
  relPath: string;
  kind: FileKind;
  content: string;
}
