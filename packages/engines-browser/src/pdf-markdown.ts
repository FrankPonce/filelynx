/**
 * PDF text → Markdown. PDFs store positioned runs of text, not structure, so structure is
 * inferred from what is reliable: font size (headings), list markers (bullets, numbers) and
 * vertical gaps (paragraphs). Bold, tables and columns are not reconstructed.
 */

export interface TextRun {
  str: string;
  /** Baseline position in PDF units (y grows upwards). */
  x: number;
  y: number;
  /** Font height in PDF units. */
  size: number;
  hasEOL?: boolean;
}

export interface Line {
  text: string;
  x: number;
  y: number;
  size: number;
}

/** Runs → lines: a new line on an explicit end-of-line or when the baseline moves. */
export function toLines(runs: TextRun[]): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const r of runs) {
    const sameLine = cur && Math.abs(r.y - cur.y) <= Math.max(1, cur.size * 0.35);
    if (!cur || !sameLine) {
      if (cur && cur.text.trim()) lines.push(cur);
      cur = { text: '', x: r.x, y: r.y, size: 0 };
    }
    cur.text += r.str;
    if (r.str.trim()) cur.size = Math.max(cur.size, r.size);
    if (r.hasEOL) {
      if (cur.text.trim()) lines.push(cur);
      cur = null;
    }
  }
  if (cur && cur.text.trim()) lines.push(cur);
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }));
}

/** The body text size: the size that carries the most characters. */
export function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const l of lines) {
    const k = Math.round(l.size * 2) / 2;
    weight.set(k, (weight.get(k) ?? 0) + l.text.length);
  }
  let best = 0;
  let max = -1;
  for (const [k, w] of weight) if (w > max) [best, max] = [k, w];
  return best || 10;
}

const BULLET = /^[•●▪◦‣∙·–—*-]\s+/;
const NUMBERED = /^(\d{1,3}|[a-z])[.)]\s+/i;

/** Escape what would otherwise turn plain text into Markdown syntax. */
function escapeInline(s: string): string {
  return s.replace(/([\\`*_[\]<>])/g, '\\$1');
}
function escapeStart(s: string): string {
  return s.replace(/^(#{1,6}\s|>|[+=]\s|\d+[.)]\s)/, (m) => `\\${m}`);
}

/** One page's lines → Markdown blocks. Heading levels come from the document-wide size table. */
export function pageToMarkdown(lines: Line[], body: number, headingSizes: number[]): string {
  const blocks: string[] = [];
  let para: string[] = [];
  let prev: Line | null = null;
  const flush = () => {
    if (para.length) blocks.push(para.join(' '));
    para = [];
  };
  for (const l of lines) {
    const level = headingSizes.findIndex((s) => Math.abs(s - Math.round(l.size * 2) / 2) < 0.01);
    const gap = prev ? prev.y - l.y : 0;
    const wide = prev && gap > Math.max(prev.size, l.size) * 1.75;
    if (level >= 0 && l.text.length <= 160) {
      flush();
      // A heading split over two lines of the same size stays one heading.
      const last = blocks[blocks.length - 1];
      const mark = `${'#'.repeat(level + 1)} `;
      if (prev && !wide && last?.startsWith(mark) && Math.abs(prev.size - l.size) < 0.5) blocks[blocks.length - 1] = `${last} ${escapeInline(l.text)}`;
      else blocks.push(mark + escapeInline(l.text));
      prev = l;
      continue;
    }
    const bullet = BULLET.exec(l.text);
    const numbered = bullet ? null : NUMBERED.exec(l.text);
    if (bullet || numbered) {
      flush();
      const rest = escapeInline(l.text.slice((bullet ?? numbered)![0].length));
      para = [bullet ? `- ${rest}` : `${numbered![1]}. ${rest}`];
      prev = l;
      continue;
    }
    if (wide || (prev && l.size < body * 0.9 !== prev.size < body * 0.9)) flush();
    const text = escapeInline(l.text);
    // Rejoin a word hyphenated across lines ("exam-" + "ple").
    const lastPart = para[para.length - 1];
    if (lastPart && /[a-z]-$/.test(lastPart) && /^[a-z]/.test(text)) para[para.length - 1] = lastPart.slice(0, -1) + text;
    else para.push(para.length ? text : escapeStart(text));
    prev = l;
  }
  flush();
  // List items stay tight; everything else is separated by a blank line.
  let out = '';
  blocks.forEach((b, i) => {
    // Same kind of list (bullets after bullets, numbers after numbers) stays together.
    const kind = (x: string | undefined) => (x === undefined ? null : x.startsWith('- ') ? 'ul' : /^\d+\. /.test(x) ? 'ol' : null);
    const tight = i > 0 && kind(b) !== null && kind(b) === kind(blocks[i - 1]);
    out += i === 0 ? b : (tight ? '\n' : '\n\n') + b;
  });
  return out;
}

/**
 * Headings: sizes clearly larger than the body (15%+), used on short lines, largest first,
 * at most three levels so the outline stays sensible.
 */
export function headingTable(pages: Line[][], body: number): number[] {
  const sizes = new Set<number>();
  for (const lines of pages) for (const l of lines) if (l.size >= body * 1.15 && l.text.length <= 160) sizes.add(Math.round(l.size * 2) / 2);
  return [...sizes].sort((a, b) => b - a).slice(0, 3);
}

export function documentToMarkdown(pages: Line[][], pageMarkers: boolean): string {
  const body = bodySize(pages.flat());
  const headings = headingTable(pages, body);
  const parts = pages.map((lines, i) => {
    const md = pageToMarkdown(lines, body, headings);
    return pageMarkers ? `<!-- Page ${i + 1} -->\n\n${md}`.trim() : md;
  });
  return parts.filter(Boolean).join('\n\n') + '\n';
}
