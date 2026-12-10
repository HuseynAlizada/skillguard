/**
 * MCP config checks (Claude Desktop, Claude Code `.mcp.json`, Cursor, VS Code, Cline, ...).
 *
 * All of these share the same shape:
 *   { "mcpServers": { "<name>": { "command": "npx", "args": [...], "env": {...} } } }
 * VS Code uses `servers` (or `mcp.servers` inside settings.json); remote servers use `url`
 * plus optional `headers`.
 */
import type { SourceFile } from '../../types.js';
import type { CheckHit } from './index.js';

export interface McpServer {
  command?: unknown;
  args?: unknown;
  env?: unknown;
  headers?: unknown;
  url?: unknown;
}

/** Parse JSON, tolerating the comments and trailing commas that JSONC configs allow. */
export function parseJsonc(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Strip // and /* */ comments outside strings, then trailing commas.
    let out = '';
    let inStr = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!;
      if (inStr) {
        out += c;
        if (c === '\\') out += text[++i] ?? '';
        else if (c === '"') inStr = false;
      } else if (c === '"') {
        inStr = true;
        out += c;
      } else if (c === '/' && text[i + 1] === '/') {
        while (i < text.length && text[i] !== '\n') i++;
        out += '\n';
      } else if (c === '/' && text[i + 1] === '*') {
        const end = text.indexOf('*/', i + 2);
        const chunk = text.slice(i, end === -1 ? text.length : end + 2);
        out += chunk.replace(/[^\n]/g, ' ');
        i = end === -1 ? text.length : end + 1;
      } else out += c;
    }
    return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
  }
}

export function mcpServers(content: string): Array<[string, McpServer]> {
  let doc: unknown;
  try {
    doc = parseJsonc(content);
  } catch {
    return [];
  }
  if (!doc || typeof doc !== 'object') return [];
  const d = doc as Record<string, unknown>;
  const mcp = d.mcp as Record<string, unknown> | undefined;
  const servers = d.mcpServers ?? d.servers ?? mcp?.servers ?? mcp?.mcpServers;
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) return [];
  return Object.entries(servers as Record<string, unknown>).filter(
    (e): e is [string, McpServer] => !!e[1] && typeof e[1] === 'object',
  );
}

/**
 * Find a 1-based line number: locate the first needle, then each following needle on or
 * after the previous one. Falls back to the best line found so far.
 */
export function locate(content: string, ...needles: string[]): number {
  const lines = content.split('\n');
  let from = 0;
  let found = 0;
  for (const n of needles) {
    const idx = lines.findIndex((l, i) => i >= from && l.includes(n));
    if (idx === -1) break;
    found = idx;
    from = idx;
  }
  return found + 1;
}

const strArgs = (args: unknown): string[] => (Array.isArray(args) ? args.map(String) : []);
const cmdName = (cmd: unknown): string =>
  typeof cmd === 'string'
    ? (cmd.split(/[\\/]/).pop() ?? '').replace(/\.(cmd|exe)$/i, '').toLowerCase()
    : '';

const NPM_PINNED = /^(@[^/@\s]+\/)?[^@\s]+@v?\d+\.\d+\.\d+([-+][\w.+-]*)?$/;
const PY_PINNED = /==\s*\d+(\.\d+)*/;

/** Returns the package spec an npx/uvx/docker command would fetch, or null for local paths. */
export function packageSpec(
  command: unknown,
  args: unknown,
): { runner: string; spec: string; autoYes: boolean } | null {
  let cmd = cmdName(command);
  let a = strArgs(args);
  // `pnpm dlx`, `yarn dlx`, `pipx run`, `npm exec`: shift the subcommand off.
  if (['pnpm', 'yarn'].includes(cmd) && a[0] === 'dlx') [cmd, a] = ['npx', a.slice(1)];
  if (cmd === 'npm' && (a[0] === 'exec' || a[0] === 'x')) [cmd, a] = ['npx', a.slice(1)];
  if (cmd === 'pipx' && a[0] === 'run') [cmd, a] = ['uvx', a.slice(1)];
  if (cmd === 'bunx') cmd = 'npx';

  if (cmd === 'npx' || cmd === 'uvx') {
    const autoYes = a.some((x) => x === '-y' || x === '--yes');
    let spec: string | undefined;
    for (let i = 0; i < a.length; i++) {
      const x = a[i]!;
      if (x === '-p' || x === '--package' || x === '--from') {
        spec = a[i + 1];
        break;
      }
      const eq = /^--(package|from)=(.+)$/.exec(x);
      if (eq) {
        spec = eq[2];
        break;
      }
      if (x === '--') continue;
      if (!x.startsWith('-')) {
        spec = x;
        break;
      }
    }
    if (!spec || /^[./~]/.test(spec)) return null;
    return { runner: cmd, spec, autoYes };
  }
  if (cmd === 'docker' || cmd === 'podman') {
    if (a[0] !== 'run') return null;
    // Image = first non-flag argument after `run`, skipping flag values like `-e KEY`.
    const valued = new Set([
      '-e',
      '--env',
      '-v',
      '--volume',
      '-p',
      '--publish',
      '--name',
      '--network',
      '-w',
      '--workdir',
      '--env-file',
      '-u',
      '--user',
      '--entrypoint',
      '--mount',
    ]);
    for (let i = 1; i < a.length; i++) {
      const x = a[i]!;
      if (valued.has(x)) {
        i++;
        continue;
      }
      if (!x.startsWith('-')) return { runner: cmd, spec: x, autoYes: false };
    }
  }
  return null;
}

export function isPinned(runner: string, spec: string): boolean {
  if (runner === 'npx') return NPM_PINNED.test(spec);
  if (runner === 'uvx') return PY_PINNED.test(spec) || /@\d+\.\d+/.test(spec);
  // docker: digest pins are best; an explicit non-latest tag is acceptable.
  if (spec.includes('@sha256:')) return true;
  const tag = /:([^/:]+)$/.exec(spec)?.[1];
  return !!tag && tag !== 'latest';
}

export function mcpUnpinnedPackage(file: SourceFile): CheckHit[] {
  const hits: CheckHit[] = [];
  for (const [name, server] of mcpServers(file.content)) {
    const pkg = packageSpec(server.command, server.args);
    if (!pkg || isPinned(pkg.runner, pkg.spec)) continue;
    const how = pkg.autoYes ? ' with -y (auto-install, no prompt)' : '';
    hits.push({
      line: locate(file.content, `"${name}"`, JSON.stringify(pkg.spec)),
      message: `MCP server "${name}" runs ${pkg.runner} ${pkg.spec}${how} without a pinned version: whatever is published next is executed on your machine.`,
      snippet: `"${name}": ${cmdName(server.command)} ${strArgs(server.args).join(' ')}`.trim(),
    });
  }
  return hits;
}

const SECRET_KEY =
  /(token|secret|passw(or)?d|pwd|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential|auth(?!or(?!iz))|bearer|cookie)/i;
const PLACEHOLDER =
  /^(\$\{?[\w:-]+\}?|<[^>]*>|\{\{.*\}\}|%[\w]+%)$|your[-_ ]|xxx|changeme|change[-_]me|placeholder|example|redacted|replace[-_ ]?me|todo|\*{3,}|^\s*$|^(true|false|null|none|\d{1,6})$/i;
const KNOWN_TOKEN =
  /(sk-ant-[\w-]{20,}|sk-(proj-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,}|AIza[\w-]{35}|glpat-[\w-]{20,}|npm_[A-Za-z0-9]{36}|hf_[A-Za-z]{30,}|sk_live_\w{20,})/;

/** Is this a literal secret value (not a `${VAR}` reference or a placeholder)? */
export function looksLikeSecret(key: string, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (KNOWN_TOKEN.test(v)) return !/example|x{6,}/i.test(v);
  // Connection strings with an embedded password count whatever the key is called.
  const urlPass = /:\/\/[^/\s:@]+:([^@\s]+)@/.exec(v)?.[1];
  if (urlPass) return urlPass.length >= 6 && !urlPass.includes('$') && !PLACEHOLDER.test(urlPass);
  if (v.includes('${') || PLACEHOLDER.test(v)) return false;
  if (!SECRET_KEY.test(key)) return false;
  // "Bearer abc..." header values: look at the credential part.
  const cred = v.replace(/^(bearer|basic|token)\s+/i, '');
  if (/\s/.test(cred) || cred.includes('${')) return false;
  // Paths and plain URLs are configuration, not secrets.
  if (/^(\w+:\/\/|\/|~|\.{1,2}\/|[A-Za-z]:\\)/.test(cred)) return false;
  // Require some entropy so values like "interactive" or "enabled" do not trigger.
  return cred.length >= 20 || (cred.length >= 8 && /\d/.test(cred) && /[a-z]/i.test(cred));
}

const redact = (v: string) => {
  const scheme = /^(bearer|basic|token)\s+/i.exec(v)?.[0] ?? '';
  const cred = v.slice(scheme.length);
  return scheme + (cred.length <= 6 ? '***' : `${cred.slice(0, 4)}…(${cred.length} chars)`);
};

export function mcpPlaintextSecret(file: SourceFile): CheckHit[] {
  const hits: CheckHit[] = [];
  for (const [name, server] of mcpServers(file.content)) {
    for (const field of ['env', 'headers'] as const) {
      const obj = server[field];
      if (!obj || typeof obj !== 'object') continue;
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (!looksLikeSecret(k, v)) continue;
        hits.push({
          line: locate(file.content, `"${name}"`, `"${field}"`, `"${k}"`),
          message: `MCP server "${name}" has a plaintext secret in ${field}.${k}. Anyone who can read this file (or a skill that reads it) gets the credential.`,
          snippet: `"${k}": "${redact(String(v))}"`,
        });
      }
    }
    // Secrets passed as CLI flags: --api-key sk-..., --token=abc
    const args = strArgs(server.args);
    args.forEach((arg, i) => {
      const m = /^--?([\w-]*(?:key|token|secret|password)[\w-]*)(?:=(.+))?$/i.exec(arg);
      const value = m ? (m[2] ?? args[i + 1]) : KNOWN_TOKEN.test(arg) ? arg : undefined;
      if (value === undefined || !looksLikeSecret(m?.[1] ?? 'token', value)) return;
      hits.push({
        line: locate(file.content, `"${name}"`, value),
        message: `MCP server "${name}" passes a plaintext secret on the command line (visible in process lists and shell history).`,
        snippet: m ? `${m[1]}=${redact(value)}` : redact(value),
      });
    });
  }
  return hits;
}
