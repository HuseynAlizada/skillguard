/**
 * Tiny, dependency-free markdown splitter.
 *
 * We only need to know which character ranges are *code* (fenced blocks and inline `code`
 * spans) and which are *prose*. Instead of building an AST we produce a masked copy of the
 * document where the "other" part is replaced by spaces. Newlines are preserved, so every
 * offset and line number in the masked text is identical to the original. Rules can then run
 * a single regex pass over the masked text and report correct positions for free.
 */

export type Range = readonly [start: number, end: number];

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

/** Returns sorted, non-overlapping [start, end) ranges covering markdown code. */
export function codeRanges(content: string): Range[] {
  const ranges: Range[] = [];
  const lines = content.split('\n');
  let offset = 0;
  let fence: { char: string; len: number; start: number } | null = null;
  // Prose segments between fences, scanned afterwards for inline code spans.
  const proseSegments: Range[] = [];
  let proseStart = 0;

  for (const line of lines) {
    const lineEnd = offset + line.length;
    if (fence) {
      const close = new RegExp(`^ {0,3}${fence.char === '`' ? '`' : '~'}{${fence.len},}\\s*$`);
      if (close.test(line)) {
        ranges.push([fence.start, lineEnd]);
        fence = null;
        proseStart = lineEnd;
      }
    } else {
      const m = FENCE_OPEN.exec(line);
      // A backtick fence's info string may not contain backticks.
      if (m && m[1] && !(m[1][0] === '`' && line.slice(m[0].length).includes('`'))) {
        proseSegments.push([proseStart, offset]);
        fence = { char: m[1][0]!, len: m[1].length, start: offset };
      }
    }
    offset = lineEnd + 1; // +1 for the '\n'
  }
  if (fence) {
    // Unclosed fence: runs to end of document (CommonMark behaviour).
    ranges.push([fence.start, content.length]);
  } else {
    proseSegments.push([proseStart, content.length]);
  }

  for (const [s, e] of proseSegments) ranges.push(...inlineCodeRanges(content, s, e));
  return ranges.sort((a, b) => a[0] - b[0]);
}

/** Inline code spans: a run of N backticks closed by the next run of exactly N backticks. */
function inlineCodeRanges(content: string, start: number, end: number): Range[] {
  const out: Range[] = [];
  let i = start;
  while (i < end) {
    const open = content.indexOf('`', i);
    if (open === -1 || open >= end) break;
    let n = 0;
    while (content[open + n] === '`') n++;
    // Search for a closing run of exactly n backticks, not crossing a blank line.
    let j = open + n;
    let closed = -1;
    while (j < end) {
      const next = content.indexOf('`', j);
      if (next === -1 || next >= end) break;
      const between = content.slice(open + n, next);
      if (between.includes('\n\n')) break;
      let m = 0;
      while (content[next + m] === '`') m++;
      if (m === n) {
        closed = next + m;
        break;
      }
      j = next + m;
    }
    if (closed === -1) {
      i = open + n;
    } else {
      out.push([open, closed]);
      i = closed;
    }
  }
  return out;
}

/**
 * Replace every character that is NOT kept with a space (newlines are always kept).
 * `keep: 'code'` keeps code ranges, `keep: 'prose'` keeps everything else.
 */
export function maskMarkdown(
  content: string,
  keep: 'code' | 'prose',
  ranges = codeRanges(content),
): string {
  const chars = content.split('');
  const blank = (s: number, e: number) => {
    for (let k = s; k < e; k++) if (chars[k] !== '\n') chars[k] = ' ';
  };
  if (keep === 'prose') {
    for (const [s, e] of ranges) blank(s, e);
  } else {
    let cursor = 0;
    for (const [s, e] of ranges) {
      blank(cursor, s);
      cursor = e;
    }
    blank(cursor, content.length);
  }
  return chars.join('');
}
