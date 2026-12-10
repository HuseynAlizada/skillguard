/**
 * File discovery: turns a path into a list of scan *units*.
 *
 *  - Every folder containing a SKILL.md is a skill. All markdown files and scripts below it
 *    (down to the next nested skill) belong to it.
 *  - Every MCP config file (mcp.json, .mcp.json, claude_desktop_config.json, ...) is its own unit.
 *  - If the path is a single file, that file is the unit.
 *
 * One fast-glob pass collects everything; assignment to skills is done in memory.
 */
import { stat } from 'node:fs/promises';
import path from 'node:path';
import fg from 'fast-glob';
import type { FileKind } from '../types.js';

export const SCRIPT_EXTENSIONS = [
  'sh',
  'bash',
  'zsh',
  'py',
  'js',
  'mjs',
  'cjs',
  'ts',
  'mts',
  'cts',
];
export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdx'];
export const MCP_FILENAMES = [
  'mcp.json',
  '.mcp.json',
  'claude_desktop_config.json',
  'mcp_config.json',
  'mcp_settings.json',
  'cline_mcp_settings.json',
];

/**
 * Always skipped: dependency and VCS folders are never part of a skill's own code, and
 * trash/staging folders hold deleted or half-synced copies that no agent loads (scanning
 * them only reports the same skill several times).
 */
export const DEFAULT_IGNORES = [
  '**/node_modules/**',
  '**/.git/**',
  '**/.venv/**',
  '**/__pycache__/**',
  '**/.trash/**',
  '**/.Trash/**',
  '**/.staging/**',
];

export interface DiscoveredFile {
  absPath: string;
  relPath: string;
  kind: FileKind;
  size: number;
}

export interface DiscoveredUnit {
  type: 'skill' | 'mcp' | 'file';
  /** Relative path of the skill folder or file ('.' for the root itself). */
  path: string;
  files: DiscoveredFile[];
}

export interface DiscoverOptions {
  ignore?: string[];
}

const toPosix = (p: string) => p.split(path.sep).join('/');

/** Classify a file by name. Returns null for files skillguard does not scan. */
export function classify(filePath: string): FileKind | null {
  const base = path.basename(filePath);
  const lower = base.toLowerCase();
  if (lower === 'skill.md') return 'skill';
  if (MCP_FILENAMES.includes(lower)) return 'mcp';
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  if (MARKDOWN_EXTENSIONS.includes(ext)) return 'markdown';
  if (SCRIPT_EXTENSIONS.includes(ext)) return 'script';
  return null;
}

export interface DiscoverResult {
  /** Absolute directory that all relative paths are relative to. */
  root: string;
  units: DiscoveredUnit[];
}

export async function discover(
  target: string,
  opts: DiscoverOptions = {},
): Promise<DiscoverResult> {
  const abs = path.resolve(target);
  const st = await stat(abs); // throws a clear ENOENT if the path does not exist

  if (st.isFile()) {
    const kind = classify(abs);
    // A lone markdown file is treated like a SKILL.md so prompt-injection rules apply.
    const effective: FileKind = kind === 'markdown' || kind === null ? 'skill' : kind;
    // Pointing at a SKILL.md means "scan this skill".
    if (kind === 'skill') return discover(path.dirname(abs), opts);
    return {
      root: path.dirname(abs),
      units: [
        {
          type: effective === 'mcp' ? 'mcp' : 'file',
          path: path.basename(abs),
          files: [{ absPath: abs, relPath: path.basename(abs), kind: effective, size: st.size }],
        },
      ],
    };
  }

  const exts = [...SCRIPT_EXTENSIONS, ...MARKDOWN_EXTENSIONS].join(',');
  const entries = await fg([`**/*.{${exts}}`, `**/{${MCP_FILENAMES.join(',')}}`], {
    cwd: abs,
    dot: true,
    onlyFiles: true,
    followSymbolicLinks: false,
    caseSensitiveMatch: false,
    suppressErrors: true,
    stats: true,
    ignore: [...DEFAULT_IGNORES, ...(opts.ignore ?? [])],
  });

  const files: DiscoveredFile[] = [];
  for (const e of entries) {
    const kind = classify(e.path);
    if (!kind) continue;
    files.push({
      absPath: path.join(abs, e.path),
      relPath: toPosix(e.path),
      kind,
      size: e.stats?.size ?? 0,
    });
  }
  files.sort((a, b) => a.relPath.localeCompare(b.relPath));

  // Skill folders, keyed by relative dir ('' for the root).
  const skillDirs = new Map<string, DiscoveredUnit>();
  for (const f of files) {
    if (f.kind !== 'skill') continue;
    const dir = path.posix.dirname(f.relPath);
    const key = dir === '.' ? '' : dir;
    skillDirs.set(key, { type: 'skill', path: key || '.', files: [] });
  }

  const units: DiscoveredUnit[] = [];
  for (const f of files) {
    if (f.kind === 'mcp') {
      units.push({ type: 'mcp', path: f.relPath, files: [f] });
      continue;
    }
    const owner = nearestSkill(f.relPath, skillDirs);
    if (owner) owner.files.push(f);
    // Markdown and scripts outside any skill are not agent skills: ignore them.
  }

  const all = [...skillDirs.values(), ...units].sort((a, b) => a.path.localeCompare(b.path));
  return { root: abs, units: all };
}

/** Walk up from the file's folder to the closest folder that contains a SKILL.md. */
function nearestSkill(
  relPath: string,
  skillDirs: Map<string, DiscoveredUnit>,
): DiscoveredUnit | undefined {
  let dir = path.posix.dirname(relPath);
  for (;;) {
    const key = dir === '.' ? '' : dir;
    const hit = skillDirs.get(key);
    if (hit) return hit;
    if (key === '') return undefined;
    dir = path.posix.dirname(dir);
  }
}
