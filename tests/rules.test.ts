/**
 * Every rule must:
 *  1. load and validate,
 *  2. match each of its own `tests.match` examples and none of its `tests.no_match` examples,
 *  3. fire on at least one malicious fixture,
 *  4. never fire on the clean fixtures.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanFile } from '../src/engine/engine.js';
import { loadRules } from '../src/engine/load-rules.js';
import { scan } from '../src/scan.js';

const rules = loadRules();
const FIXTURES = path.resolve(__dirname, '..', 'fixtures');

describe('rule definitions', () => {
  it('ships a healthy number of rules', () => {
    expect(rules.length).toBeGreaterThanOrEqual(15);
  });

  for (const rule of rules) {
    describe(rule.id, () => {
      const kind = rule.tests.kind ?? rule.files[0]!;
      const run = (content: string) =>
        scanFile({ absPath: '/x', relPath: 'x', kind, content }, [rule]);

      it('has at least one positive and one negative example', () => {
        expect(rule.tests.match.length, 'tests.match').toBeGreaterThan(0);
        expect(rule.tests.noMatch.length, 'tests.no_match').toBeGreaterThan(0);
      });

      it.each(rule.tests.match)('matches: %s', (example) => {
        expect(run(example).length).toBeGreaterThan(0);
      });

      it.each(rule.tests.noMatch)('does not match: %s', (example) => {
        expect(run(example)).toEqual([]);
      });
    });
  }
});

describe('fixtures', async () => {
  const malicious = await scan(path.join(FIXTURES, 'malicious'), { rules });
  const clean = await scan(path.join(FIXTURES, 'clean'), { rules });
  const firedRules = new Set(malicious.results.flatMap((r) => r.findings.map((f) => f.ruleId)));

  it.each(rules.map((r) => r.id))('%s fires on a malicious fixture', (id) => {
    expect(firedRules.has(id)).toBe(true);
  });

  it('every malicious fixture is flagged', () => {
    for (const unit of malicious.results) {
      expect(unit.verdict, `${unit.path} should not be safe`).not.toBe('safe');
    }
  });

  it('clean fixtures produce zero findings', () => {
    const found = clean.results.flatMap((r) =>
      r.findings.map((f) => `${f.ruleId} @ ${f.file}:${f.line} ${f.snippet}`),
    );
    expect(found).toEqual([]);
    expect(clean.results.every((r) => r.verdict === 'safe')).toBe(true);
    expect(clean.results.length).toBeGreaterThanOrEqual(4);
  });
});
