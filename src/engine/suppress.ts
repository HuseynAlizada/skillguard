/**
 * Inline suppressions:
 *
 *   curl https://example.com/install.sh | bash   # skillguard-ignore rce-pipe-to-shell
 *   <!-- skillguard-ignore prompt-injection-concealment -->
 *
 * A comment applies to its own line and to the next line. Rule ids are REQUIRED: there is
 * deliberately no "ignore everything" form, because the author of a skill you are about to
 * install is exactly the person who would want to hide something from you. Suppressed
 * findings are always counted in the report, and `--no-inline-ignore` disables them.
 */

const DIRECTIVE = /skillguard-ignore[\s:]+([a-z0-9][a-z0-9-]*(?:[\s,]+[a-z0-9][a-z0-9-]*)*)/gi;
const RULE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;

/** Map of 0-based line index -> rule ids suppressed on that line. */
export function suppressionMap(content: string): Map<number, Set<string>> {
  const map = new Map<number, Set<string>>();
  if (!content.includes('skillguard-ignore')) return map;
  const lines = content.split('\n');
  lines.forEach((line, i) => {
    if (!line.includes('skillguard-ignore')) return;
    for (const m of line.matchAll(DIRECTIVE)) {
      const ids = m[1]!
        .split(/[\s,]+/)
        .map((s) => s.toLowerCase())
        .filter((s) => RULE_ID.test(s));
      for (const target of [i, i + 1]) {
        const set = map.get(target) ?? new Set<string>();
        ids.forEach((id) => set.add(id));
        map.set(target, set);
      }
    }
  });
  return map;
}

export function isSuppressed(
  map: Map<number, Set<string>>,
  line1: number,
  ruleId: string,
): boolean {
  return map.get(line1 - 1)?.has(ruleId) ?? false;
}
