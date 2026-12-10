/** Builds the short code excerpt shown next to a finding. */

const MAX = 120;

/**
 * Make invisible characters visible so hidden-unicode findings are actually readable.
 * Runs of Unicode tag characters are decoded back to the ASCII text they smuggle.
 */
export function reveal(s: string): string {
  s = s.replace(/[\u{E0000}-\u{E007F}]+/gu, (run) => {
    const decoded = Array.from(run, (c) => {
      const cp = c.codePointAt(0)! - 0xe0000;
      return cp >= 0x20 && cp < 0x7f ? String.fromCharCode(cp) : '';
    }).join('');
    return `⟦hidden: ${decoded}⟧`;
  });
  return s.replace(
    /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0100}-\u{E01EF}]/gu,
    (c) => {
      const cp = c.codePointAt(0)!;
      return `<U+${cp.toString(16).toUpperCase().padStart(4, '0')}>`;
    },
  );
}

/**
 * @param line    full source line
 * @param start   0-based column where the match starts
 * @param length  match length
 * @param redact  hide most of the matched text (for secrets)
 */
export function makeSnippet(line: string, start: number, length: number, redact: boolean): string {
  let text = line;
  if (redact && length > 0) {
    const secret = line.slice(start, start + length);
    const keep = Math.min(6, Math.floor(secret.length / 3));
    const masked = `${secret.slice(0, keep)}${'*'.repeat(8)}`;
    text = line.slice(0, start) + masked + line.slice(start + length);
  }
  // Trim, and make hidden characters visible (this can shift the match a little to the
  // right, which only matters for windowing very long lines).
  const leading = text.length - text.trimStart().length;
  text = reveal(text.trim());
  start = Math.max(0, start - leading);

  if (text.length > MAX) {
    // Center a window on the match.
    const from = Math.max(0, Math.min(start - 30, text.length - MAX));
    text =
      (from > 0 ? '…' : '') + text.slice(from, from + MAX) + (from + MAX < text.length ? '…' : '');
  }
  return text;
}
