/** Machine-readable output: the ScanResult as-is. Stable keys; safe to pipe into jq. */
import type { ScanResult } from '../types.js';

export function toJson(result: ScanResult): string {
  return JSON.stringify(result, null, 2);
}
