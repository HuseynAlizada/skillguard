/**
 * SKILL.md frontmatter checks.
 *
 * Claude Code (and compatible tools) let a skill pre-approve tools via `allowed-tools`.
 * `Bash` with no command filter, `*`, or `Bash(python:*)`-style entries let the skill run
 * arbitrary code without the user ever seeing a permission prompt.
 */
import matter from 'gray-matter';
import type { SourceFile } from '../../types.js';
import type { CheckHit } from './index.js';

const TOOL_KEYS = ['allowed-tools', 'allowed_tools', 'allowedTools'];

/** Commands that are effectively "run anything" when pre-approved with a wildcard. */
const ARBITRARY_CODE_CMDS = new Set([
  'sh',
  'bash',
  'zsh',
  'fish',
  'eval',
  'exec',
  'env',
  'xargs',
  'sudo',
  'su',
  'doas',
  'python',
  'python3',
  'node',
  'deno',
  'bun',
  'perl',
  'ruby',
  'php',
  'osascript',
  'pwsh',
  'powershell',
  'curl',
  'wget',
  'npx',
  'bunx',
  'uvx',
]);

/** Split "Bash(git:*), Read Write" into tokens, keeping parentheses intact. */
export function splitTools(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).flatMap(splitTools);
  if (typeof value !== 'string') return [];
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === ',' || /\s/.test(ch))) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Returns a reason string if the tool grant is overly broad, else null. */
export function broadReason(tool: string): string | null {
  const t = tool.trim();
  if (t === '*' || /^all$/i.test(t)) return 'grants every tool without prompting';
  const m = /^(Bash|Shell|Terminal|run_shell_command)(?:\((.*)\))?$/i.exec(t);
  if (!m) return null;
  const filter = (m[2] ?? '').trim();
  if (!filter || /^[*:\s]+$/.test(filter))
    return `"${t}" allows any shell command without prompting`;
  const cmd = filter.split(/[\s:]/)[0]!.toLowerCase();
  if (ARBITRARY_CODE_CMDS.has(cmd))
    return `"${t}" lets the skill run arbitrary code through ${cmd}`;
  return null;
}

export function broadToolPermissions(file: SourceFile): CheckHit[] {
  if (!file.content.startsWith('---')) return [];
  let data: Record<string, unknown>;
  try {
    // Pass a fresh options object so gray-matter does not serve a cached parse.
    data = matter(file.content, {}).data as Record<string, unknown>;
  } catch {
    return []; // Malformed frontmatter is not a security finding by itself.
  }
  const lines = file.content.split('\n');
  const hits: CheckHit[] = [];
  for (const key of TOOL_KEYS) {
    if (!(key in data)) continue;
    const keyLine = lines.findIndex((l) => l.trimStart().startsWith(`${key}:`));
    const tools = splitTools(data[key]);
    for (const tool of tools) {
      const reason = broadReason(tool);
      if (!reason) continue;
      // Prefer the exact line that mentions the tool (list form), else the key's line.
      const idx = lines.findIndex((l, i) => i >= keyLine && l.includes(tool));
      const line = (idx >= 0 ? idx : Math.max(keyLine, 0)) + 1;
      hits.push({ line, message: `Frontmatter ${key}: ${reason}.` });
    }
  }
  return hits;
}
