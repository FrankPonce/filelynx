/**
 * Layout: paragraphs into lines, lines and tables onto pages, the way Word does it for
 * ordinary documents (line spacing from the font's own metrics, tab stops, list labels,
 * widow/orphan control, keep-with-next, repeated table header rows, headers and footers).
 * Coordinates are in points from the top-left of the page; text y is the baseline.
 */
import { familyFor, type Face, type FontLibrary } from './fonts.js';
import type { Block, Border, DocModel, Inline, Para, ParaProps, RunProps, Section, Table, TabStop } from './model.js';

export type Op =
  | { k: 'glyphs'; x: number; y: number; face: Face; size: number; gids: number[]; color: string }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; color: string }
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill: string }
  | { k: 'img'; x: number; y: number; w: number; h: number; key: string }
  | { k: 'link'; x: number; y: number; w: number; h: number; url: string };

export interface Page {
  w: number;
  h: number;
  /** Shading (drawn first), content, then borders on top. */
  under: Op[];
  ops: Op[];
  over: Op[];
  section: Section;
  number: number;
  firstOfSection: boolean;
}

export interface LayoutCtx {
  fonts: FontLibrary;
  model: DocModel;
  missing: Set<string>;
  /** Text of PAGE / NUMPAGES fields where they are laid out. */
  field: (f: 'page' | 'numpages') => string;
}

const DEFAULT_SIZE = 10;
const DEFAULT_FONT = 'Times New Roman';

/* ------------------------------------------------------------------ shaping */

interface Piece {
  face: Face;
  size: number;
  gids: number[];
  text: string;
  width: number;
}

interface Styled {
  rp: RunProps;
  size: number;
  rise: number;
  family: ReturnType<typeof familyFor>['family'];
}

function styled(rp: RunProps): Styled {
  const base = rp.size ?? DEFAULT_SIZE;
  const size = rp.vert ? base * 0.65 : base;
  const rise = rp.vert === 'super' ? base * 0.33 : rp.vert === 'sub' ? -base * 0.14 : 0;
  return { rp, size, rise, family: familyFor(rp.font ?? DEFAULT_FONT).family };
}

function shape(text: string, st: Styled, ctx: LayoutCtx): Piece[] {
  const out: Piece[] = [];
  const bold = !!st.rp.bold;
  const italic = !!st.rp.italic;
  const t = st.rp.caps ? text.toUpperCase() : text;
  let cur: Piece | null = null;
  for (const ch of t) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0xad || cp === 0x200b || cp === 0xfeff) continue; // soft hyphen, zero-width
    const c = cp === 0xa0 ? 0x20 : cp;
    const face = ctx.fonts.faceFor(st.family, bold, italic, c);
    if (!face) {
      if (cp >= 0x20) ctx.missing.add(ch);
      continue;
    }
    const gid = face.glyph(c);
    const w = (face.advance(gid) * st.size) / face.upm;
    if (!cur || cur.face !== face) {
      cur = { face, size: st.size, gids: [], text: '', width: 0 };
      out.push(cur);
    }
    cur.gids.push(gid);
    cur.text += ch;
    cur.width += w;
  }
  return out;
}

interface Metrics {
  asc: number;
  desc: number;
}
function metricsOf(rp: RunProps, ctx: LayoutCtx): Metrics {
  const st = styled({ ...rp, vert: undefined });
  const face = ctx.fonts.base(st.family, !!rp.bold, !!rp.italic);
  if (!face) return { asc: st.size * 0.9, desc: st.size * 0.3 };
  const k = st.size / face.upm;
  return { asc: face.ascender * k, desc: (-face.descender + face.lineGap) * k };
}

/* ------------------------------------------------------------------ lines */

type Item =
  | { kind: 'text'; pieces: Piece[]; width: number; st: Styled; link?: string; x: number; space: boolean }
  | { kind: 'tab'; width: number; st: Styled; leader?: TabStop['leader']; x: number }
  | { kind: 'img'; width: number; h: number; key: string; link?: string; x: number };

export interface Line {
  items: Item[];
  x: number;
  width: number;
  height: number;
  baseline: number;
  last: boolean;
  pageAfter: boolean;
}

interface Token {
  item: Item;
  /** May the line break before this token? */
  breakable: boolean;
  br?: 'line' | 'page';
}

function tokens(para: Para, ctx: LayoutCtx): Token[] {
  const out: Token[] = [];
  let prevSpace = true;
  const pushText = (text: string, rp: RunProps, link?: string) => {
    if (rp.hidden || !text) return;
    const st = styled(rp);
    // Spaces are break points; a hyphen allows a break after it.
    for (const part of text.match(/ +|[^ ]+?-(?=[^ -])|[^ ]+/g) ?? []) {
      const space = part[0] === ' ';
      const pieces = shape(part, st, ctx);
      const width = pieces.reduce((s, p) => s + p.width, 0);
      out.push({ item: { kind: 'text', pieces, width, st, x: 0, space, ...(link ? { link } : {}) }, breakable: space || prevSpace || /-$/.test(lastText(out)) });
      prevSpace = space;
    }
  };
  for (const inl of para.inlines) {
    switch (inl.k) {
      case 'text':
        pushText(inl.text, inl.rp, inl.link);
        break;
      case 'field':
        pushText(ctx.field(inl.f), inl.rp);
        break;
      case 'tab':
        out.push({ item: { kind: 'tab', width: 0, st: styled(inl.rp), x: 0 }, breakable: true });
        prevSpace = true;
        break;
      case 'br':
        out.push({ item: { kind: 'text', pieces: [], width: 0, st: styled(inl.rp), x: 0, space: true }, breakable: true, br: 'line' });
        prevSpace = true;
        break;
      case 'page':
        out.push({ item: { kind: 'text', pieces: [], width: 0, st: styled(para.rp), x: 0, space: true }, breakable: true, br: 'page' });
        prevSpace = true;
        break;
      case 'img':
        out.push({ item: { kind: 'img', width: inl.w, h: inl.h, key: inl.key, x: 0, ...(inl.link ? { link: inl.link } : {}) }, breakable: true });
        prevSpace = true;
        break;
    }
  }
  return out;
}

function lastText(out: Token[]): string {
  const t = out[out.length - 1]?.item;
  return t && t.kind === 'text' ? t.pieces.map((p) => p.text).join('') : '';
}

function nextTabStop(x: number, pp: ParaProps, defaultTab: number, hangStop: number | null): { pos: number; stop?: TabStop } {
  let best: { pos: number; stop?: TabStop } | null = null;
  for (const s of pp.tabs ?? []) if (s.pos > x + 0.01 && (!best || s.pos < best.pos)) best = { pos: s.pos, stop: s };
  if (hangStop !== null && hangStop > x + 0.01 && (!best || hangStop < best.pos)) best = { pos: hangStop };
  if (best) return best;
  return { pos: (Math.floor(x / defaultTab + 1e-6) + 1) * defaultTab };
}

export function layoutPara(para: Para, width: number, ctx: LayoutCtx): Line[] {
  const pp = para.pp;
  const left = pp.left ?? 0;
  const right = pp.right ?? 0;
  const first = pp.first ?? 0;
  const lines: Line[] = [];
  const defTab = ctx.model.defaultTab;
  const hanging = first < 0 ? left : null;

  let items: Item[] = [];
  let x = 0;
  let lineStart = left + first;
  let pendingTab: { index: number; stop: TabStop } | null = null;
  const limit = () => width - right;

  const settleTab = () => {
    if (!pendingTab) return;
    const tab = items[pendingTab.index]!;
    const after = items.slice(pendingTab.index + 1);
    let seg = after.reduce((s, i) => s + i.width, 0);
    if (pendingTab.stop.type === 'decimal') {
      // Align on the decimal point: only the part before it goes left of the stop.
      let before = 0;
      for (const i of after) {
        if (i.kind !== 'text') {
          before += i.width;
          continue;
        }
        const txt = i.pieces.map((p) => p.text).join('');
        const dot = txt.search(/[.,]/);
        if (dot < 0) before += i.width;
        else {
          before += (i.width * dot) / Math.max(1, txt.length);
          break;
        }
      }
      seg = before;
    }
    const tabX = lineStart + tab.x;
    const target = pendingTab.stop.type === 'center' ? pendingTab.stop.pos - seg / 2 : pendingTab.stop.pos - seg;
    const w = Math.max(0, target - tabX);
    const delta = w - tab.width;
    tab.width = w;
    for (const i of after) i.x += delta;
    x += delta;
    pendingTab = null;
  };

  const finish = (last: boolean, pageAfter: boolean) => {
    settleTab();
    // Trailing spaces hang past the margin and do not count.
    let end = items.length;
    while (end > 0 && items[end - 1]!.kind === 'text' && (items[end - 1] as { space: boolean }).space) end--;
    const used = end > 0 ? items[end - 1]!.x + items[end - 1]!.width : 0;
    const avail = limit() - lineStart;
    let shift = 0;
    const align = pp.align ?? 'left';
    if (align === 'center') shift = Math.max(0, (avail - used) / 2);
    else if (align === 'right') shift = Math.max(0, avail - used);
    else if (align === 'both' && !last && !pageAfter) {
      const spaces = items.slice(0, end).filter((i) => i.kind === 'text' && i.space);
      const lastTab = items.slice(0, end).map((i) => i.kind).lastIndexOf('tab');
      const extra = avail - used;
      const stretch = spaces.filter((s) => items.indexOf(s) > lastTab);
      if (stretch.length && extra > 0 && extra < avail * 0.5) {
        const add = extra / stretch.length;
        let acc = 0;
        for (const i of items) {
          i.x += acc;
          if (stretch.includes(i)) {
            i.width += add;
            acc += add;
          }
        }
      }
    }
    for (const i of items) i.x += shift;
    // Height from the tallest font (or picture) on the line.
    let asc = 0;
    let desc = 0;
    let img = 0;
    const visible = items.filter((i) => !(i.kind === 'text' && i.pieces.length === 0 && i.space));
    for (const i of visible.length ? visible : items) {
      if (i.kind === 'img') img = Math.max(img, i.h);
      else {
        const m = metricsOf(i.st.rp, ctx);
        asc = Math.max(asc, m.asc);
        desc = Math.max(desc, m.desc);
      }
    }
    if (!items.length || (asc === 0 && img === 0)) {
      const m = metricsOf(para.pp.mark ?? para.rp, ctx);
      asc = m.asc;
      desc = m.desc;
    }
    const natural = asc + desc;
    let height = natural;
    const rule = pp.line;
    if (rule?.rule === 'auto') height = natural * rule.value;
    else if (rule?.rule === 'exact') height = rule.value;
    else if (rule?.rule === 'atLeast') height = Math.max(natural, rule.value);
    let baseline = height - desc;
    if (img > baseline) {
      height += img - baseline;
      baseline = img;
    }
    lines.push({ items, x: lineStart, width: used, height, baseline, last, pageAfter });
    items = [];
    x = 0;
    lineStart = left;
  };

  const toks = tokens(para, ctx);
  // The list label sits at the first-line position; the text starts at the next tab stop.
  if (para.label) {
    const st = styled(para.label.rp);
    const pieces = shape(para.label.text, st, ctx);
    const w = pieces.reduce((s, p) => s + p.width, 0);
    items.push({ kind: 'text', pieces, width: w, st, x: 0, space: false });
    x = w;
    if (para.label.suffix === 'tab') {
      const at = lineStart + x;
      const next = nextTabStop(at, pp, defTab, hanging);
      const tw = Math.max(0, next.pos - at);
      items.push({ kind: 'tab', width: tw, st, x });
      x += tw;
    } else if (para.label.suffix === 'space') {
      const sp = shape(' ', st, ctx);
      const sw = sp.reduce((s, p) => s + p.width, 0);
      items.push({ kind: 'text', pieces: sp, width: sw, st, x, space: true });
      x += sw;
    }
  }

  // Group tokens that cannot be separated (a word made of runs in different styles).
  let i = 0;
  while (i < toks.length) {
    const t = toks[i]!;
    if (t.br) {
      finish(false, t.br === 'page');
      if (t.br === 'line') {
        // keep the break's font for the (possibly empty) next line
      }
      i++;
      continue;
    }
    if (t.item.kind === 'tab') {
      settleTab();
      const at = lineStart + x;
      const next = nextTabStop(at, pp, defTab, hanging);
      const pos = Math.min(next.pos, limit());
      // A right, centre or decimal tab takes its width when the text after it is known.
      const aligned = !!next.stop && next.stop.type !== 'left';
      const item = { ...t.item, x, width: aligned ? 0 : Math.max(0, pos - at), ...(next.stop?.leader ? { leader: next.stop.leader } : {}) };
      items.push(item);
      if (next.stop && next.stop.type !== 'left') pendingTab = { index: items.length - 1, stop: next.stop };
      x += item.width;
      i++;
      continue;
    }
    let j = i + 1;
    while (j < toks.length && !toks[j]!.breakable && !toks[j]!.br && toks[j]!.item.kind !== 'tab') j++;
    const group = toks.slice(i, j).map((g) => g.item);
    const gw = group.reduce((s, g) => s + g.width, 0);
    const isSpace = group.length === 1 && group[0]!.kind === 'text' && group[0]!.space;
    const hasContent = items.some((it) => !(it.kind === 'text' && it.space));
    if (!isSpace && hasContent && lineStart + x + gw > limit() + 0.01 && !pendingTab) {
      finish(false, false);
      // Leading spaces do not start a wrapped line.
    } else if (!isSpace && hasContent && lineStart + x + gw > limit() + 0.01 && pendingTab) {
      finish(false, false);
    }
    if (isSpace && items.length === 0 && lines.length > 0) {
      i = j;
      continue;
    }
    if (!isSpace && gw > limit() - lineStart && group.every((g) => g.kind === 'text')) {
      // A single word wider than the line: break it between characters.
      for (const g of group as Array<Extract<Item, { kind: 'text' }>>) {
        for (const p of g.pieces) {
          for (let k = 0; k < p.gids.length; k++) {
            const cw = (p.face.advance(p.gids[k]!) * p.size) / p.face.upm;
            if (lineStart + x + cw > limit() && items.length) finish(false, false);
            const chars = [...p.text];
            items.push({ kind: 'text', pieces: [{ face: p.face, size: p.size, gids: [p.gids[k]!], text: chars[k] ?? '', width: cw }], width: cw, st: g.st, x, space: false, ...(g.link ? { link: g.link } : {}) });
            x += cw;
          }
        }
      }
      i = j;
      continue;
    }
    for (const g of group) {
      g.x = x;
      items.push(g);
      x += g.width;
    }
    i = j;
  }
  finish(true, false);
  return lines;
}

/* ------------------------------------------------------------------ drawing lines */

function drawLine(line: Line, ox: number, top: number, out: Op[], under: Op[], ctx: LayoutCtx): void {
  const base = top + line.baseline;
  for (const it of line.items) {
    const x = ox + line.x + it.x;
    if (it.kind === 'img') {
      out.push({ k: 'img', x, y: base - it.h, w: it.width, h: it.h, key: it.key });
      if (it.link) out.push({ k: 'link', x, y: base - it.h, w: it.width, h: it.h, url: it.link });
      continue;
    }
    const rp = it.st.rp;
    const color = rp.color ?? '000000';
    if (it.kind === 'tab') {
      if (it.leader && it.width > 4) {
        const ch = it.leader === 'dot' ? '.' : it.leader === 'hyphen' ? '-' : '_';
        const unit = shape(ch, it.st, ctx)[0];
        if (unit) {
          const n = Math.floor((it.width - 2) / unit.width);
          const gid = unit.gids[0]!;
          if (n > 0) {
            unit.face.used.set(gid, ch);
            for (let k = 0; k < n; k++) out.push({ k: 'glyphs', x: x + it.width - (n - k) * unit.width, y: base, face: unit.face, size: unit.size, gids: [gid], color });
          }
        }
      }
      continue;
    }
    const m = metricsOf(rp, ctx);
    if (rp.highlight) under.push({ k: 'rect', x, y: base - m.asc, w: it.width, h: m.asc + m.desc * 0.6, fill: rp.highlight });
    let px = x;
    for (const p of it.pieces) {
      const chars = [...p.text];
      p.gids.forEach((g, k) => p.face.used.has(g) || p.face.used.set(g, chars[k] ?? ''));
      out.push({ k: 'glyphs', x: px, y: base - it.st.rise, face: p.face, size: p.size, gids: p.gids, color });
      px += p.width;
    }
    if (rp.underline && !it.space) out.push({ k: 'line', x1: x, y1: base + it.st.size * 0.12, x2: x + it.width, y2: base + it.st.size * 0.12, w: Math.max(0.5, it.st.size * 0.06), color });
    if (rp.underline && it.space) {
      // Underline continues across spaces between underlined words.
      out.push({ k: 'line', x1: x, y1: base + it.st.size * 0.12, x2: x + it.width, y2: base + it.st.size * 0.12, w: Math.max(0.5, it.st.size * 0.06), color });
    }
    if (rp.strike) out.push({ k: 'line', x1: x, y1: base - it.st.size * 0.28, x2: x + it.width, y2: base - it.st.size * 0.28, w: Math.max(0.5, it.st.size * 0.06), color });
    if (it.link) out.push({ k: 'link', x, y: base - m.asc, w: it.width, h: m.asc + m.desc, url: it.link });
  }
}

function paraGap(pp: ParaProps, prev: ParaProps | null): number {
  const before = pp.before ?? 0;
  if (!prev) return before;
  if (pp.contextual && prev.styleId === pp.styleId) return 0;
  if (prev.contextual && prev.styleId === pp.styleId) return 0;
  return (prev.after ?? 0) + before;
}

/* ------------------------------------------------------------------ boxes (cells, headers) */

export interface Box {
  ops: Op[];
  under: Op[];
  over: Op[];
  height: number;
}

/** Blocks laid out in a fixed-width box with no page breaks (table cells, headers, footers). */
export function layoutBox(blocks: Block[], width: number, ctx: LayoutCtx): Box {
  const box: Box = { ops: [], under: [], over: [], height: 0 };
  let y = 0;
  let prev: ParaProps | null = null;
  for (const b of blocks) {
    if (b.k === 'p') {
      y += prev ? paraGap(b.pp, prev) : (b.pp.before ?? 0);
      const lines = layoutPara(b, width, ctx);
      const top = y;
      for (const l of lines) {
        drawLine(l, 0, y, box.ops, box.under, ctx);
        y += l.height;
      }
      paraDecor(b.pp, 0, width, top, y, true, true, box);
      prev = b.pp;
    } else {
      y += prev?.after ?? 0;
      const t = layoutTableRows(b, width, ctx);
      for (const r of t.rows) {
        placeRow(t, r, 0, y, box, ctx);
        y += r.height;
      }
      closeMerges(t, box, y);
      prev = null;
    }
  }
  box.height = y + (prev?.after ?? 0) * 0;
  return box;
}

function paraDecor(pp: ParaProps, ox: number, width: number, top: number, bottom: number, isFirst: boolean, isLast: boolean, target: { under: Op[]; over: Op[] }): void {
  const x1 = ox + (pp.left ?? 0) + Math.min(0, pp.first ?? 0);
  const x2 = ox + width - (pp.right ?? 0);
  if (pp.shading) target.under.push({ k: 'rect', x: x1, y: top, w: x2 - x1, h: bottom - top, fill: pp.shading });
  if (isFirst && pp.borderTop) target.over.push(borderOp(pp.borderTop, x1, top - pp.borderTop.space, x2));
  if (isLast && pp.borderBottom) target.over.push(borderOp(pp.borderBottom, x1, bottom + pp.borderBottom.space + pp.borderBottom.width / 2, x2));
}

function borderOp(b: Border, x1: number, y: number, x2: number): Op {
  return { k: 'line', x1, y1: y, x2, y2: y, w: b.width, color: b.color };
}

/* ------------------------------------------------------------------ tables */

interface CellLayout {
  col: number;
  x: number;
  w: number;
  box: Box | null;
  cell: Table['rows'][number]['cells'][number];
  /** Rows a vertically merged cell covers (1 for ordinary cells). */
  rowsSpanned: number;
}

interface RowLayout {
  index: number;
  height: number;
  cells: CellLayout[];
  header: boolean;
}

interface TableLayout {
  table: Table;
  x: number;
  cols: number[];
  rows: RowLayout[];
  /** Open vertical merges by column: drawn when they end. */
  open: Map<number, { cl: CellLayout; top: number; bottom: number; firstRow: boolean; target: { under: Op[]; ops: Op[]; over: Op[] } }>;
}

function tableGeometry(t: Table, avail: number): { x: number; cols: number[] } {
  const maxCells = Math.max(1, ...t.rows.map((r) => r.cells.reduce((s, c) => s + c.span, 0)));
  let cols = t.grid.length >= maxCells && t.grid.some((g) => g > 0) ? [...t.grid] : [];
  let target = t.width ? (t.width.pct ? avail * t.width.value : t.width.value) : 0;
  if (!cols.length) {
    const w = (target || avail) / maxCells;
    cols = Array.from({ length: maxCells }, () => w);
  }
  let total = cols.reduce((s, c) => s + c, 0);
  if (target && t.width?.pct && Math.abs(total - target) > 2) {
    cols = cols.map((c) => (c * target) / total);
    total = target;
  }
  if (total > avail - t.indent + 0.5) {
    const k = (avail - Math.max(0, t.indent)) / total;
    cols = cols.map((c) => c * k);
    total = avail - Math.max(0, t.indent);
  }
  target = total;
  const x = t.align === 'center' ? (avail - total) / 2 : t.align === 'right' ? avail - total : t.indent;
  return { x, cols };
}

function layoutTableRows(t: Table, avail: number, ctx: LayoutCtx): TableLayout {
  const { x, cols } = tableGeometry(t, avail);
  const colX = [0];
  for (const c of cols) colX.push(colX[colX.length - 1]! + c);
  const rows: RowLayout[] = t.rows.map((row, ri) => {
    let col = 0;
    const cells: CellLayout[] = [];
    for (const cell of row.cells) {
      const span = Math.max(1, cell.span);
      const cx = colX[Math.min(col, cols.length)] ?? 0;
      const cw = (colX[Math.min(col + span, cols.length)] ?? cx) - cx || cols[cols.length - 1] || 50;
      const box = cell.merge === 'continue' ? null : layoutBox(cell.blocks, Math.max(10, cw - cell.margins.left - cell.margins.right), ctx);
      cells.push({ col, x: cx, w: cw, box, cell, rowsSpanned: 1 });
      col += span;
    }
    return { index: ri, height: 0, cells, header: row.header };
  });
  // Row heights from ordinary cells; then grow the last row of a merge if its content needs it.
  rows.forEach((r, ri) => {
    let h = 0;
    for (const c of r.cells) {
      const below = rows[ri + 1]?.cells.find((n) => n.col === c.col);
      const merged = c.cell.merge === 'restart' && below?.cell.merge === 'continue';
      if (c.box && !merged) h = Math.max(h, c.box.height + c.cell.margins.top + c.cell.margins.bottom);
    }
    const spec = t.rows[ri]!.height;
    if (spec) h = spec.exact ? spec.value : Math.max(h, spec.value);
    r.height = Math.max(h, 1);
  });
  rows.forEach((r, ri) => {
    for (const c of r.cells) {
      if (c.cell.merge !== 'restart' || !c.box) continue;
      let n = 1;
      while (rows[ri + n]?.cells.find((m) => m.col === c.col)?.cell.merge === 'continue') n++;
      c.rowsSpanned = n;
      const need = c.box.height + c.cell.margins.top + c.cell.margins.bottom;
      const have = rows.slice(ri, ri + n).reduce((s, rr) => s + rr.height, 0);
      if (need > have) rows[ri + n - 1]!.height += need - have;
    }
  });
  return { table: t, x, cols, rows, open: new Map() };
}

function cellBorder(t: Table, cl: CellLayout, side: 'top' | 'bottom' | 'left' | 'right', firstRow: boolean, lastRow: boolean, totalCols: number): Border | null {
  const own = cl.cell.borders[side];
  if (own !== undefined) return own;
  const b = t.borders;
  if (side === 'top') return (firstRow ? b.top : b.insideH) ?? null;
  if (side === 'bottom') return (lastRow ? b.bottom : b.insideH) ?? null;
  if (side === 'left') return (cl.col === 0 ? b.left : b.insideV) ?? null;
  return (cl.col + Math.max(1, cl.cell.span) >= totalCols ? b.right : b.insideV) ?? null;
}

function drawCell(tl: TableLayout, cl: CellLayout, ox: number, top: number, height: number, firstRow: boolean, lastRow: boolean, target: { under: Op[]; ops: Op[]; over: Op[] }): void {
  const x = ox + tl.x + cl.x;
  const c = cl.cell;
  if (c.shading) target.under.push({ k: 'rect', x, y: top, w: cl.w, h: height, fill: c.shading });
  if (cl.box) {
    const inner = cl.box.height;
    const room = height - c.margins.top - c.margins.bottom;
    const dy = c.valign === 'center' ? Math.max(0, (room - inner) / 2) : c.valign === 'bottom' ? Math.max(0, room - inner) : 0;
    const shift = (op: Op): Op => offset(op, x + c.margins.left, top + c.margins.top + dy);
    target.under.push(...cl.box.under.map(shift));
    target.ops.push(...cl.box.ops.map(shift));
    target.over.push(...cl.box.over.map(shift));
  }
  const cols = tl.cols.length;
  const sides: Array<['top' | 'bottom' | 'left' | 'right', number, number, number, number]> = [
    ['top', x, top, x + cl.w, top],
    ['bottom', x, top + height, x + cl.w, top + height],
    ['left', x, top, x, top + height],
    ['right', x + cl.w, top, x + cl.w, top + height],
  ];
  for (const [side, x1, y1, x2, y2] of sides) {
    const b = cellBorder(tl.table, cl, side, firstRow, lastRow, cols);
    if (b) target.over.push({ k: 'line', x1, y1, x2, y2, w: b.width, color: b.color });
  }
}

function placeRow(tl: TableLayout, r: RowLayout, ox: number, top: number, target: { under: Op[]; ops: Op[]; over: Op[] }, _ctx: LayoutCtx): void {
  const firstRow = r.index === 0;
  const lastRow = r.index === tl.rows.length - 1;
  for (const cl of r.cells) {
    if (cl.cell.merge === 'continue') {
      const open = tl.open.get(cl.col);
      if (open && open.target === target) open.bottom = top + r.height;
      else drawCell(tl, { ...cl, box: null }, ox, top, r.height, firstRow, lastRow, target);
      continue;
    }
    closeMerge(tl, cl.col, ox, lastRow);
    if (cl.rowsSpanned > 1) {
      tl.open.set(cl.col, { cl, top, bottom: top + r.height, firstRow, target });
      continue;
    }
    drawCell(tl, cl, ox, top, r.height, firstRow, lastRow, target);
  }
}

function closeMerge(tl: TableLayout, col: number, ox: number, lastRow: boolean): void {
  const open = tl.open.get(col);
  if (!open) return;
  tl.open.delete(col);
  drawCell(tl, open.cl, ox, open.top, open.bottom - open.top, open.firstRow, lastRow, open.target);
}

function closeMerges(tl: TableLayout, _target: unknown, _bottom: number, ox = 0): void {
  for (const col of [...tl.open.keys()]) closeMerge(tl, col, ox, true);
}

function offset(op: Op, dx: number, dy: number): Op {
  switch (op.k) {
    case 'line':
      return { ...op, x1: op.x1 + dx, x2: op.x2 + dx, y1: op.y1 + dy, y2: op.y2 + dy };
    default:
      return { ...op, x: op.x + dx, y: op.y + dy };
  }
}

/* ------------------------------------------------------------------ pages */

class Flow {
  pages: Page[] = [];
  page!: Page;
  y = 0;
  top = 0;
  bottom = 0;
  left = 0;
  width = 0;
  section!: Section;
  number = 0;
  constructor(private ctx: LayoutCtx) {}

  startSection(s: Section, newPage: boolean): void {
    this.section = s;
    this.left = s.margin.left;
    this.width = Math.max(72, s.pageW - s.margin.left - s.margin.right);
    if (s.pageStart !== undefined) this.number = s.pageStart - 1;
    if (newPage || !this.page) this.newPage(true);
  }

  newPage(firstOfSection = false): void {
    const s = this.section;
    this.number++;
    this.page = { w: s.pageW, h: s.pageH, under: [], ops: [], over: [], section: s, number: this.number, firstOfSection };
    this.pages.push(this.page);
    // A tall header or footer pushes the body in, as in Word.
    const hdr = pickPart(s.headers, this.page, this.ctx.model.evenOdd);
    const ftr = pickPart(s.footers, this.page, this.ctx.model.evenOdd);
    const hh = hdr ? layoutBox(hdr, this.width, { ...this.ctx, field: () => '1' }).height : 0;
    const fh = ftr ? layoutBox(ftr, this.width, { ...this.ctx, field: () => '1' }).height : 0;
    this.top = Math.max(s.margin.top, s.margin.header + hh);
    this.bottom = s.pageH - Math.max(s.margin.bottom, s.margin.footer + fh);
    if (this.bottom - this.top < 72) this.bottom = this.top + 72;
    this.y = this.top;
  }

  get atTop(): boolean {
    return this.y <= this.top + 0.01;
  }
}

function pickPart(parts: Section['headers'], page: Pick<Page, 'firstOfSection' | 'number' | 'section'>, evenOdd: boolean): Block[] | undefined {
  if (page.firstOfSection && page.section.titlePg) return parts.first;
  if (evenOdd && page.number % 2 === 0) return parts.even ?? parts.default;
  return parts.default;
}

export function layoutDocument(ctx: LayoutCtx): Page[] {
  const flow = new Flow(ctx);
  const model = ctx.model;
  let tallRow = false;
  const all: Array<{ section: Section; blocks: Block[] }> = model.sections.map((s) => ({ section: s, blocks: s.blocks }));
  if (model.notes.length && all.length) {
    const lastSec = all[all.length - 1]!;
    lastSec.blocks = [...lastSec.blocks, ...model.notes];
  }
  const noteStart = model.notes.length ? model.notes[0] : null;

  all.forEach(({ section, blocks }, si) => {
    flow.startSection(section, si === 0 || !section.continuous || section.pageW !== flow.page?.w);
    let prev: ParaProps | null = null;
    blocks.forEach((b, bi) => {
      if (b === noteStart) {
        // A short rule separates the notes from the text, as Word does at the foot of a page.
        const need = 24;
        if (flow.y + need > flow.bottom) flow.newPage();
        flow.y += 12;
        flow.page.over.push({ k: 'line', x1: flow.left, y1: flow.y, x2: flow.left + 144, y2: flow.y, w: 0.5, color: '000000' });
        flow.y += 6;
        prev = null;
      }
      if (b.k === 'table') {
        flow.y += flow.atTop ? 0 : (prev?.after ?? 0);
        prev = null;
        const tl = layoutTableRows(b, flow.width, ctx);
        const headers = tl.rows.filter((r, i) => r.header && tl.rows.slice(0, i).every((x) => x.header));
        for (const r of tl.rows) {
          if (flow.y + r.height > flow.bottom && !flow.atTop) {
            closeMerges(tl, null, flow.y, flow.left);
            flow.newPage();
            if (!r.header) {
              for (const h of headers) {
                placeRow(tl, h, flow.left, flow.y, flow.page, ctx);
                flow.y += h.height;
              }
            }
          }
          if (r.height > flow.bottom - flow.top) tallRow = true;
          placeRow(tl, r, flow.left, flow.y, flow.page, ctx);
          flow.y += r.height;
        }
        closeMerges(tl, null, flow.y, flow.left);
        return;
      }
      const pp = b.pp;
      if (pp.pageBreakBefore && !flow.atTop) flow.newPage();
      const lines = layoutPara(b, flow.width, ctx);
      const gap = flow.atTop ? 0 : paraGap(pp, prev);
      // Keep with next: the paragraph and the first line of the next one share a page.
      if (pp.keepNext && !flow.atTop) {
        const next = blocks[bi + 1];
        let need = gap + lines.reduce((s, l) => s + l.height, 0);
        if (next?.k === 'p') need += paraGap(next.pp, pp) + (layoutPara(next, flow.width, ctx)[0]?.height ?? 0);
        if (flow.y + need > flow.bottom && need < flow.bottom - flow.top) flow.newPage();
      }
      flow.y += flow.atTop ? 0 : gap;
      let i = 0;
      let fragTop = flow.y;
      let firstFrag = true;
      while (i < lines.length) {
        let fit = 0;
        let h = 0;
        while (i + fit < lines.length && flow.y + h + lines[i + fit]!.height <= flow.bottom + 0.01) {
          h += lines[i + fit]!.height;
          fit++;
          if (lines[i + fit - 1]!.pageAfter) break;
        }
        const breakAfter = fit > 0 && lines[i + fit - 1]!.pageAfter;
        if (fit < lines.length - i && !breakAfter) {
          // Orphan and widow control: never one line alone at the foot or the head of a page.
          if (i === 0 && fit === 1 && lines.length > 1 && !flow.atTop) fit = 0;
          else if (lines.length - i - fit === 1 && fit >= 2) fit -= 1;
        }
        if (fit === 0) {
          if (flow.atTop) fit = 1;
          else {
            flow.newPage();
            fragTop = flow.y;
            continue;
          }
        }
        for (let k = 0; k < fit; k++) {
          const l = lines[i + k]!;
          drawLine(l, flow.left, flow.y, flow.page.ops, flow.page.under, ctx);
          flow.y += l.height;
        }
        i += fit;
        const done = i >= lines.length;
        paraDecor(pp, flow.left, flow.width, fragTop, flow.y, firstFrag, done, flow.page);
        firstFrag = false;
        if (!done || lines[i - 1]!.pageAfter) {
          flow.newPage();
          fragTop = flow.y;
        }
      }
      prev = pp;
    });
  });

  if (tallRow) ctx.model.warnings.add('A table row taller than a page is cut off at the foot of the page.');

  // Headers and footers, now that the page count is known.
  const total = flow.pages.length;
  for (const page of flow.pages) {
    const s = page.section;
    const width = Math.max(72, s.pageW - s.margin.left - s.margin.right);
    const fctx: LayoutCtx = { ...ctx, field: (f) => String(f === 'page' ? page.number : total) };
    const hdr = pickPart(s.headers, page, ctx.model.evenOdd);
    if (hdr) {
      const box = layoutBox(hdr, width, fctx);
      mergeBox(page, box, s.margin.left, s.margin.header);
    }
    const ftr = pickPart(s.footers, page, ctx.model.evenOdd);
    if (ftr) {
      const box = layoutBox(ftr, width, fctx);
      mergeBox(page, box, s.margin.left, s.pageH - s.margin.footer - box.height);
    }
  }
  // Body PAGE fields were laid out with a placeholder; the numbers in headers are exact.
  return flow.pages;
}

function mergeBox(page: Page, box: Box, x: number, y: number): void {
  page.under.push(...box.under.map((o) => offset(o, x, y)));
  page.ops.push(...box.ops.map((o) => offset(o, x, y)));
  page.over.push(...box.over.map((o) => offset(o, x, y)));
}

/** Every piece of text the document will draw, grouped by font, so fonts can be fetched first. */
export function collectText(model: DocModel): Map<string, { family: ReturnType<typeof familyFor>['family']; bold: boolean; italic: boolean; text: string }> {
  const out = new Map<string, { family: ReturnType<typeof familyFor>['family']; bold: boolean; italic: boolean; text: string }>();
  const add = (rp: RunProps, text: string) => {
    const family = familyFor(rp.font ?? DEFAULT_FONT).family;
    const key = `${family}|${!!rp.bold}|${!!rp.italic}`;
    const e = out.get(key) ?? { family, bold: !!rp.bold, italic: !!rp.italic, text: '' };
    e.text += rp.caps ? text.toUpperCase() : text;
    out.set(key, e);
  };
  const visit = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.k === 'p') {
        add(b.pp.mark ?? b.rp, ' ');
        if (b.label) add(b.label.rp, b.label.text + ' ');
        for (const i of b.inlines) visitInline(i);
      } else for (const r of b.rows) for (const c of r.cells) visit(c.blocks);
    }
  };
  const visitInline = (i: Inline) => {
    if (i.k === 'text') add(i.rp, i.text);
    else if (i.k === 'field') add(i.rp, '0123456789');
    else if (i.k === 'tab') add(i.rp, '._-');
    else if (i.k === 'br') add(i.rp, ' ');
  };
  for (const s of model.sections) {
    visit(s.blocks);
    for (const h of Object.values(s.headers)) if (h) visit(h);
    for (const f of Object.values(s.footers)) if (f) visit(f);
  }
  visit(model.notes);
  return out;
}
