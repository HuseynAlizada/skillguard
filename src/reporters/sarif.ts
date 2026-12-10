/**
 * SARIF 2.1.0 output for GitHub code scanning (and any other SARIF consumer).
 * https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Rule, ScanResult, Severity } from '../types.js';

const LEVEL: Record<Severity, 'error' | 'warning' | 'note'> = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'note',
};

/** GitHub uses `security-severity` (0–10) to bucket alerts into critical/high/medium/low. */
const SECURITY_SEVERITY: Record<Severity, string> = {
  critical: '9.5',
  high: '8.0',
  medium: '5.5',
  low: '3.0',
};

export const INFO_URI = 'https://github.com/HuseynAlizada/skillguard';

export function toSarif(result: ScanResult, rules: Rule[], cwd = process.cwd()): string {
  const ruleIndex = new Map(rules.map((r, i) => [r.id, i]));
  // URIs are relative to the working directory, which in CI is the repository root.
  const uriFor = (file: string) =>
    path.relative(cwd, path.join(result.root, file)).split(path.sep).join('/');

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'skillguard',
            version: result.tool.version,
            semanticVersion: result.tool.version,
            informationUri: INFO_URI,
            rules: rules.map((r) => ({
              id: r.id,
              name: r.id
                .split('-')
                .map((w) => w[0]!.toUpperCase() + w.slice(1))
                .join(''),
              shortDescription: { text: r.title },
              fullDescription: { text: r.description },
              help: {
                text: `${r.description}\n\nFix: ${r.remediation}`,
                markdown: `${r.description}\n\n**Fix:** ${r.remediation}${
                  r.references.length ? '\n\n' + r.references.map((u) => `- ${u}`).join('\n') : ''
                }`,
              },
              helpUri: `${INFO_URI}/blob/main/src/rules/${path.basename(r.source)}`,
              defaultConfiguration: { level: LEVEL[r.severity] },
              properties: {
                tags: ['security', r.category],
                precision: 'high',
                'security-severity': SECURITY_SEVERITY[r.severity],
              },
            })),
          },
        },
        results: result.results.flatMap((unit) =>
          unit.findings.map((f) => ({
            ruleId: f.ruleId,
            ...(ruleIndex.has(f.ruleId) ? { ruleIndex: ruleIndex.get(f.ruleId) } : {}),
            level: LEVEL[f.severity],
            message: { text: `${f.title}: ${f.message} Fix: ${f.remediation}` },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: uriFor(f.file) },
                  region: {
                    startLine: f.line,
                    startColumn: f.column,
                    snippet: { text: f.snippet },
                  },
                },
              },
            ],
            partialFingerprints: {
              'skillguard/v1': createHash('sha256')
                .update(`${f.ruleId}|${uriFor(f.file)}|${f.snippet}`)
                .digest('hex'),
            },
            properties: { skill: unit.name, verdict: unit.verdict, riskScore: unit.score },
          })),
        ),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}
