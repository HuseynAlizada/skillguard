/** End-to-end tests of the CLI binary, run from source through tsx. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');

function cli(...args: string[]) {
  const r = spawnSync(TSX, [path.join(ROOT, 'src/cli.ts'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('cli', () => {
  it('scans and exits 0 by default', () => {
    const r = cli('scan', 'fixtures/malicious');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('DANGEROUS');
  });

  it('exits 1 with --fail-on when findings meet the threshold', () => {
    expect(cli('scan', 'fixtures/malicious', '--fail-on', 'high', '-q').code).toBe(1);
    expect(cli('scan', 'fixtures/clean', '--fail-on', 'low', '-q').code).toBe(0);
  });

  it('emits JSON', () => {
    const r = cli('scan', 'fixtures/clean', '--json');
    const json = JSON.parse(r.stdout);
    expect(json.tool.name).toBe('skillguard');
    expect(json.summary.findings).toBe(0);
  });

  it('emits SARIF', () => {
    const json = JSON.parse(cli('scan', 'fixtures/malicious', '--sarif').stdout);
    expect(json.version).toBe('2.1.0');
    expect(json.runs[0].results.length).toBeGreaterThan(0);
  });

  it('lists rules', () => {
    const r = cli('rules');
    expect(r.stdout).toContain('rce-pipe-to-shell');
    const json = JSON.parse(cli('rules', '--json').stdout);
    expect(json.length).toBeGreaterThanOrEqual(15);
  });

  it('exits 2 on a missing path or bad option', () => {
    expect(cli('scan', 'does-not-exist').code).toBe(2);
    expect(cli('scan', '.', '--severity', 'extreme').code).not.toBe(0);
  });
});
