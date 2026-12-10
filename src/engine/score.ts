/**
 * Risk score (0–100, higher is riskier) and verdict for one unit.
 *
 * Each distinct rule counts its full weight once; repeats of the same rule add 25% each,
 * capped at 2x the weight, so one noisy pattern cannot dominate the score.
 *
 * Verdict:
 *   DANGEROUS  any critical finding, or score >= 60
 *   REVIEW     any high/medium finding, or score >= 10
 *   SAFE       otherwise (possibly with low-severity notes)
 */
import type { Finding, Severity, Verdict } from '../types.js';

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 40,
  high: 20,
  medium: 8,
  low: 2,
};
export const SEVERITY_RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export function riskScore(findings: Finding[]): number {
  const perRule = new Map<string, { weight: number; count: number }>();
  for (const f of findings) {
    const e = perRule.get(f.ruleId) ?? { weight: SEVERITY_WEIGHT[f.severity], count: 0 };
    e.count++;
    perRule.set(f.ruleId, e);
  }
  let total = 0;
  for (const { weight, count } of perRule.values()) {
    total += Math.min(weight * 2, weight + (count - 1) * weight * 0.25);
  }
  return Math.min(100, Math.round(total));
}

export function verdictFor(findings: Finding[], score: number): Verdict {
  if (findings.some((f) => f.severity === 'critical') || score >= 60) return 'dangerous';
  if (findings.some((f) => f.severity === 'high' || f.severity === 'medium') || score >= 10)
    return 'review';
  return 'safe';
}

export const atLeast = (s: Severity, min: Severity) => SEVERITY_RANK[s] >= SEVERITY_RANK[min];
