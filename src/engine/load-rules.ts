/**
 * Loads rule definitions from YAML files.
 *
 * Built-in rules live in `src/rules/*.yaml` (copied to `dist/rules/` on build). Users can add
 * their own with `--rules <dir>`. Every rule is validated strictly so a broken community PR
 * fails loudly in CI instead of silently matching nothing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { FILE_KINDS, SEVERITIES, type FileKind, type Rule, type Scope } from '../types.js';
import { CHECKS } from './checks/index.js';

const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const ALLOWED_FLAGS = /^[isu]*$/;
const SCOPES: Scope[] = ['all', 'prose', 'code'];

export class RuleError extends Error {}

/** Locate the bundled rules folder both when running from source and from `dist/`. */
export function builtinRulesDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.join(here, 'rules'), path.join(here, '..', 'rules')];
  for (const c of candidates) if (existsSync(c)) return c;
  throw new RuleError(
    `Could not find the built-in rules folder (looked in ${candidates.join(', ')})`,
  );
}

let builtinCache: Rule[] | undefined;

/** Load built-in rules plus any rules in `extraDirs`. Duplicate ids are an error. */
export function loadRules(extraDirs: string[] = []): Rule[] {
  builtinCache ??= loadRulesFromDir(builtinRulesDir());
  const rules = [...builtinCache];
  for (const dir of extraDirs) rules.push(...loadRulesFromDir(path.resolve(dir)));

  const seen = new Map<string, string>();
  for (const r of rules) {
    const prev = seen.get(r.id);
    if (prev)
      throw new RuleError(
        `Duplicate rule id "${r.id}" in ${r.source} (already defined in ${prev})`,
      );
    seen.set(r.id, r.source);
  }
  return rules;
}

export function loadRulesFromDir(dir: string): Rule[] {
  if (!existsSync(dir)) throw new RuleError(`Rules folder not found: ${dir}`);
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/i.test(f))
    .sort()
    .map((f) => {
      const file = path.join(dir, f);
      let raw: unknown;
      try {
        raw = parseYaml(readFileSync(file, 'utf8'));
      } catch (err) {
        throw new RuleError(`${file}: invalid YAML: ${(err as Error).message}`);
      }
      return parseRule(raw, file);
    });
}

/** Validate a raw YAML object and turn it into a ready-to-run Rule. */
export function parseRule(raw: unknown, source: string): Rule {
  const fail = (msg: string): never => {
    throw new RuleError(`${source}: ${msg}`);
  };
  if (!raw || typeof raw !== 'object') fail('rule must be a YAML mapping');
  const r = raw as Record<string, unknown>;

  const str = (key: string, required = true): string => {
    const v = r[key];
    if (v === undefined && !required) return '';
    if (typeof v !== 'string' || !v.trim()) fail(`"${key}" must be a non-empty string`);
    return (v as string).trim();
  };
  const strList = (key: string): string[] => {
    const v = r[key];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))
      fail(`"${key}" must be a list of strings`);
    return v as string[];
  };

  const id = str('id');
  if (!ID_RE.test(id))
    fail(`id "${id}" must be kebab-case with at least two words, e.g. "exfil-webhook"`);

  const severity = str('severity');
  if (!(SEVERITIES as readonly string[]).includes(severity))
    fail(`severity must be one of ${SEVERITIES.join(', ')}`);

  const files = strList('files');
  if (!files.length) fail('"files" must list at least one of: ' + FILE_KINDS.join(', '));
  for (const k of files)
    if (!(FILE_KINDS as readonly string[]).includes(k))
      fail(`unknown file kind "${k}" (use ${FILE_KINDS.join(', ')})`);

  const scope = (r.scope ?? 'all') as Scope;
  if (!SCOPES.includes(scope)) fail(`scope must be one of ${SCOPES.join(', ')}`);

  // Patterns: either strings or { regex, flags } objects.
  const rawPatterns = r.patterns ?? [];
  if (!Array.isArray(rawPatterns)) fail('"patterns" must be a list');
  const patterns = (rawPatterns as unknown[]).map((p, i) => {
    const pat = typeof p === 'string' ? { regex: p } : (p as { regex?: unknown; flags?: unknown });
    if (!pat || typeof pat.regex !== 'string') fail(`patterns[${i}] needs a "regex" string`);
    const flags = pat.flags === undefined ? '' : String(pat.flags);
    if (!ALLOWED_FLAGS.test(flags)) fail(`patterns[${i}].flags may only contain i, s, u`);
    return { regex: pat.regex as string, flags };
  });
  const compiled = patterns.map((p, i) => {
    try {
      return new RegExp(p.regex, `gm${p.flags}`);
    } catch (err) {
      return fail(`patterns[${i}] is not a valid regex: ${(err as Error).message}`);
    }
  });

  const exclude = strList('exclude').map((src, i) => {
    try {
      return new RegExp(src, 'i');
    } catch (err) {
      return fail(`exclude[${i}] is not a valid regex: ${(err as Error).message}`);
    }
  });

  const check = r.check === undefined ? undefined : str('check');
  if (check && !CHECKS[check])
    fail(`unknown check "${check}" (available: ${Object.keys(CHECKS).join(', ')})`);
  if (!patterns.length && !check) fail('a rule needs "patterns" or a "check"');

  const tests = (r.tests ?? {}) as Record<string, unknown>;
  const testList = (key: string): string[] => {
    const v = tests[key];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))
      fail(`tests.${key} must be a list of strings`);
    return v as string[];
  };
  const testKind = tests.kind as FileKind | undefined;
  if (testKind && !files.includes(testKind)) fail(`tests.kind "${testKind}" is not in "files"`);

  return {
    id,
    title: str('title'),
    severity: severity as Rule['severity'],
    category: str('category'),
    description: str('description'),
    remediation: str('remediation'),
    files: files as FileKind[],
    scope,
    patterns,
    compiled,
    exclude,
    check,
    redact: r.redact === true,
    references: strList('references'),
    tests: { match: testList('match'), noMatch: testList('no_match'), kind: testKind },
    source,
  };
}
