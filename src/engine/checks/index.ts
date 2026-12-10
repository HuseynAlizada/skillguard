/**
 * Structured checks: logic that is awkward to express as a regex (parsing frontmatter or
 * JSON). A rule opts in with `check: <name>` in its YAML; the YAML still owns the rule's
 * id, severity, description and remediation.
 */
import type { SourceFile } from '../../types.js';
import { broadToolPermissions } from './frontmatter.js';
import { mcpPlaintextSecret, mcpUnpinnedPackage } from './mcp.js';

export interface CheckHit {
  /** 1-based line. */
  line: number;
  /** Specific explanation for this hit (falls back to the rule description). */
  message?: string;
  /** Text to show instead of the source line. */
  snippet?: string;
}

export type Check = (file: SourceFile) => CheckHit[];

export const CHECKS: Record<string, Check> = {
  'frontmatter-broad-tools': broadToolPermissions,
  'mcp-unpinned-package': mcpUnpinnedPackage,
  'mcp-plaintext-secret': mcpPlaintextSecret,
};
