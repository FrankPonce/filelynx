/**
 * Page range parsing for PDF tools. 1-based, human input such as "1-3, 5, 8-".
 * Returns 0-based indices in the order given; duplicates are kept only when allowDuplicates.
 */
export type PageRangeResult = { ok: true; pages: number[] } | { ok: false; error: string };

export function parsePageRanges(input: string, total: number, allowDuplicates = false): PageRangeResult {
  const text = input.trim().toLowerCase();
  if (total < 1) return { ok: false, error: 'The document has no pages.' };
  if (text === '' || text === 'all') return { ok: true, pages: Array.from({ length: total }, (_, i) => i) };
  const pages: number[] = [];
  const seen = new Set<number>();
  for (const raw of text.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d*)\s*(?:-|–|to)?\s*(\d*)$/.exec(part);
    const isRange = /-|–|to/.test(part);
    if (!m) return { ok: false, error: `“${part}” is not a page or range. Use numbers like 1-3, 5.` };
    const start = m[1] ? Number(m[1]) : isRange ? 1 : NaN;
    const end = isRange ? (m[2] ? Number(m[2]) : total) : start;
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      return { ok: false, error: `“${part}” is not a page or range.` };
    }
    if (start < 1 || end < 1 || start > total || end > total) {
      return { ok: false, error: `Page ${start > total || start < 1 ? start : end} does not exist — this document has ${total} page${total === 1 ? '' : 's'}.` };
    }
    const step = start <= end ? 1 : -1;
    for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
      const idx = p - 1;
      if (!allowDuplicates && seen.has(idx)) continue;
      seen.add(idx);
      pages.push(idx);
    }
  }
  if (pages.length === 0) return { ok: false, error: 'Choose at least one page.' };
  return { ok: true, pages };
}

/** Group pages into ranges for split-by-ranges: "1-2, 3, 4-6" → [[0,1],[2],[3,4,5]]. */
export function parseSplitGroups(input: string, total: number): { ok: true; groups: number[][] } | { ok: false; error: string } {
  const groups: number[][] = [];
  for (const part of input.split(',').map((p) => p.trim()).filter(Boolean)) {
    const r = parsePageRanges(part, total);
    if (!r.ok) return r;
    groups.push(r.pages);
  }
  if (groups.length === 0) return { ok: false, error: 'Enter at least one range, for example 1-2, 3-5.' };
  return { ok: true, groups };
}
