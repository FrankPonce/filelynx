/**
 * DOCX → a small document model: sections, paragraphs, runs, tables, images, headers and
 * footers, with Word's style inheritance resolved (defaults < paragraph style < run style <
 * direct formatting) and list numbers worked out. Everything here reads XML only; layout
 * and fonts come later.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { XMLParser } from 'fast-xml-parser';

/* ------------------------------------------------------------------ XML */

export interface El {
  n: string;
  a: Record<string, string>;
  c: El[];
  /** Text content of a text node (n === '#text'). */
  t?: string;
}

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  htmlEntities: false,
});

function toEl(node: Record<string, unknown>): El | null {
  for (const key of Object.keys(node)) {
    if (key === ':@') continue;
    if (key === '#text') return { n: '#text', a: {}, c: [], t: String(node[key]) };
    const kids = (node[key] as Array<Record<string, unknown>>) ?? [];
    return { n: key, a: (node[':@'] as Record<string, string>) ?? {}, c: kids.map(toEl).filter((x): x is El => !!x) };
  }
  return null;
}

export function parseXml(xml: string): El {
  const nodes = parser.parse(xml) as Array<Record<string, unknown>>;
  const root = nodes.map(toEl).find((e) => e && e.n !== '?xml' && e.n !== '#text');
  return root ?? { n: 'empty', a: {}, c: [] };
}

const kid = (e: El | undefined, n: string) => e?.c.find((x) => x.n === n);
const kids = (e: El | undefined, n: string) => e?.c.filter((x) => x.n === n) ?? [];
function find(e: El, n: string): El | undefined {
  for (const c of e.c) {
    if (c.n === n) return c;
    const f = find(c, n);
    if (f) return f;
  }
  return undefined;
}
function textOf(e: El): string {
  return e.n === '#text' ? (e.t ?? '') : e.c.map(textOf).join('');
}
const attr = (e: El | undefined, n: string) => e?.a[`w:${n}`] ?? e?.a[n];
const num = (s: string | undefined) => (s === undefined || s === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
const tw = (s: string | undefined) => (num(s) === undefined ? undefined : num(s)! / 20);
/** w:b, w:i...: present without a value means on. */
function onOff(e: El | undefined): boolean | undefined {
  if (!e) return undefined;
  const v = attr(e, 'val');
  return !(v === 'false' || v === '0' || v === 'off' || v === 'none');
}

/* ------------------------------------------------------------------ model */

export interface RunProps {
  font?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  vert?: 'super' | 'sub';
  caps?: boolean;
  hidden?: boolean;
}

export interface Border {
  width: number;
  color: string;
  space: number;
}

export interface TabStop {
  pos: number;
  type: 'left' | 'right' | 'center' | 'decimal' | 'clear';
  leader?: 'dot' | 'hyphen' | 'underscore';
}

export interface ParaProps {
  styleId?: string;
  align?: 'left' | 'center' | 'right' | 'both';
  before?: number;
  after?: number;
  line?: { rule: 'auto' | 'exact' | 'atLeast'; value: number };
  left?: number;
  right?: number;
  /** Positive: first-line indent; negative: hanging indent. */
  first?: number;
  num?: { id: string; lvl: number };
  pageBreakBefore?: boolean;
  keepNext?: boolean;
  contextual?: boolean;
  tabs?: TabStop[];
  borderTop?: Border;
  borderBottom?: Border;
  shading?: string;
  /** Run properties of the paragraph mark: the height of an empty paragraph. */
  mark?: RunProps;
}

export type Inline =
  | { k: 'text'; text: string; rp: RunProps; link?: string }
  | { k: 'tab'; rp: RunProps }
  | { k: 'br'; rp: RunProps }
  | { k: 'page' }
  | { k: 'img'; key: string; w: number; h: number; link?: string }
  | { k: 'field'; f: 'page' | 'numpages'; rp: RunProps };

export interface Para {
  k: 'p';
  pp: ParaProps;
  /** Base run properties (defaults + paragraph style), used for labels and empty lines. */
  rp: RunProps;
  inlines: Inline[];
  label?: { text: string; rp: RunProps; suffix: 'tab' | 'space' | 'nothing' };
}

export interface Cell {
  span: number;
  merge: 'restart' | 'continue' | null;
  blocks: Block[];
  borders: Partial<Record<'top' | 'bottom' | 'left' | 'right', Border | null>>;
  shading?: string;
  valign: 'top' | 'center' | 'bottom';
  margins: { left: number; right: number; top: number; bottom: number };
}

export interface Row {
  cells: Cell[];
  height?: { value: number; exact: boolean };
  header: boolean;
}

export interface Table {
  k: 'table';
  grid: number[];
  width?: { value: number; pct: boolean };
  indent: number;
  align: 'left' | 'center' | 'right';
  rows: Row[];
  borders: Partial<Record<'top' | 'bottom' | 'left' | 'right' | 'insideH' | 'insideV', Border | null>>;
}

export type Block = Para | Table;

export interface Section {
  pageW: number;
  pageH: number;
  margin: { top: number; right: number; bottom: number; left: number; header: number; footer: number };
  headers: Partial<Record<'default' | 'first' | 'even', Block[]>>;
  footers: Partial<Record<'default' | 'first' | 'even', Block[]>>;
  titlePg: boolean;
  pageStart?: number;
  continuous: boolean;
  blocks: Block[];
}

export interface DocImage {
  bytes: Uint8Array;
  ext: string;
}

export interface DocModel {
  sections: Section[];
  /** Footnotes and endnotes, gathered at the end of the document. */
  notes: Block[];
  images: Map<string, DocImage>;
  defaultTab: number;
  evenOdd: boolean;
  title?: string;
  /** Font names the document asks for. */
  fonts: Set<string>;
  warnings: Set<string>;
}

/* ------------------------------------------------------------------ properties */

function readBorder(e: El | undefined): Border | null | undefined {
  if (!e) return undefined;
  const val = attr(e, 'val');
  if (!val || val === 'nil' || val === 'none') return null;
  const sz = num(attr(e, 'sz')) ?? 4;
  const color = attr(e, 'color');
  return { width: Math.max(0.25, sz / 8), color: !color || color === 'auto' ? '000000' : color, space: num(attr(e, 'space')) ?? 0 };
}

const HIGHLIGHT: Record<string, string> = {
  yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', magenta: 'FF00FF', blue: '0000FF', red: 'FF0000', darkBlue: '000080', darkCyan: '008080',
  darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'C0C0C0', black: '000000', white: 'FFFFFF',
};

interface Theme {
  minor?: string;
  major?: string;
}

function readRunProps(rPr: El | undefined, theme: Theme): RunProps {
  const rp: RunProps = {};
  if (!rPr) return rp;
  const fonts = kid(rPr, 'w:rFonts');
  if (fonts) {
    const th = attr(fonts, 'asciiTheme') ?? attr(fonts, 'hAnsiTheme');
    const named = attr(fonts, 'ascii') ?? attr(fonts, 'hAnsi');
    if (named) rp.font = named;
    else if (th) rp.font = th.startsWith('major') ? theme.major : theme.minor;
  }
  const sz = num(attr(kid(rPr, 'w:sz'), 'val'));
  if (sz) rp.size = sz / 2;
  const b = onOff(kid(rPr, 'w:b'));
  if (b !== undefined) rp.bold = b;
  const i = onOff(kid(rPr, 'w:i'));
  if (i !== undefined) rp.italic = i;
  const u = kid(rPr, 'w:u');
  if (u) rp.underline = attr(u, 'val') !== 'none';
  const s = onOff(kid(rPr, 'w:strike')) ?? onOff(kid(rPr, 'w:dstrike'));
  if (s !== undefined) rp.strike = s;
  const color = attr(kid(rPr, 'w:color'), 'val');
  if (color) rp.color = color === 'auto' ? '000000' : color;
  const hl = attr(kid(rPr, 'w:highlight'), 'val');
  if (hl) rp.highlight = hl === 'none' ? '' : HIGHLIGHT[hl];
  const shd = attr(kid(rPr, 'w:shd'), 'fill');
  if (shd && shd !== 'auto' && rp.highlight === undefined) rp.highlight = shd;
  const va = attr(kid(rPr, 'w:vertAlign'), 'val');
  if (va === 'superscript') rp.vert = 'super';
  else if (va === 'subscript') rp.vert = 'sub';
  const caps = onOff(kid(rPr, 'w:caps')) ?? onOff(kid(rPr, 'w:smallCaps'));
  if (caps !== undefined) rp.caps = caps;
  const hidden = onOff(kid(rPr, 'w:vanish'));
  if (hidden !== undefined) rp.hidden = hidden;
  return rp;
}

function readParaProps(pPr: El | undefined, theme: Theme): ParaProps {
  const pp: ParaProps = {};
  if (!pPr) return pp;
  const style = attr(kid(pPr, 'w:pStyle'), 'val');
  if (style) pp.styleId = style;
  const jc = attr(kid(pPr, 'w:jc'), 'val');
  if (jc) pp.align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'both' : 'left';
  const sp = kid(pPr, 'w:spacing');
  if (sp) {
    const before = attr(sp, 'beforeAutospacing') && onOff({ n: '', a: { val: attr(sp, 'beforeAutospacing')! }, c: [] }) ? 14 : tw(attr(sp, 'before'));
    const after = attr(sp, 'afterAutospacing') && onOff({ n: '', a: { val: attr(sp, 'afterAutospacing')! }, c: [] }) ? 14 : tw(attr(sp, 'after'));
    if (before !== undefined) pp.before = before;
    if (after !== undefined) pp.after = after;
    const line = num(attr(sp, 'line'));
    if (line !== undefined) {
      const rule = attr(sp, 'lineRule');
      pp.line = rule === 'exact' ? { rule: 'exact', value: line / 20 } : rule === 'atLeast' ? { rule: 'atLeast', value: line / 20 } : { rule: 'auto', value: line / 240 };
    }
  }
  const ind = kid(pPr, 'w:ind');
  if (ind) {
    const left = tw(attr(ind, 'left') ?? attr(ind, 'start'));
    const right = tw(attr(ind, 'right') ?? attr(ind, 'end'));
    if (left !== undefined) pp.left = left;
    if (right !== undefined) pp.right = right;
    const hanging = tw(attr(ind, 'hanging'));
    const first = tw(attr(ind, 'firstLine'));
    if (hanging !== undefined) pp.first = -hanging;
    else if (first !== undefined) pp.first = first;
  }
  const numPr = kid(pPr, 'w:numPr');
  if (numPr) {
    const id = attr(kid(numPr, 'w:numId'), 'val');
    if (id !== undefined) pp.num = { id, lvl: num(attr(kid(numPr, 'w:ilvl'), 'val')) ?? 0 };
  }
  const pbb = onOff(kid(pPr, 'w:pageBreakBefore'));
  if (pbb !== undefined) pp.pageBreakBefore = pbb;
  const kn = onOff(kid(pPr, 'w:keepNext'));
  if (kn !== undefined) pp.keepNext = kn;
  const cs = onOff(kid(pPr, 'w:contextualSpacing'));
  if (cs !== undefined) pp.contextual = cs;
  const tabs = kid(pPr, 'w:tabs');
  if (tabs) {
    pp.tabs = kids(tabs, 'w:tab').map((t) => {
      const v = attr(t, 'val');
      const leader = attr(t, 'leader');
      return {
        pos: tw(attr(t, 'pos')) ?? 0,
        type: v === 'clear' ? 'clear' : v === 'right' || v === 'end' ? 'right' : v === 'center' ? 'center' : v === 'decimal' ? 'decimal' : 'left',
        ...(leader === 'dot' || leader === 'hyphen' || leader === 'underscore' ? { leader } : {}),
      } as TabStop;
    });
  }
  const bdr = kid(pPr, 'w:pBdr');
  if (bdr) {
    const top = readBorder(kid(bdr, 'w:top'));
    const bottom = readBorder(kid(bdr, 'w:bottom'));
    if (top) pp.borderTop = top;
    if (bottom) pp.borderBottom = bottom;
  }
  const shd = attr(kid(pPr, 'w:shd'), 'fill');
  if (shd && shd !== 'auto') pp.shading = shd;
  const mark = kid(pPr, 'w:rPr');
  if (mark) pp.mark = readRunProps(mark, theme);
  return pp;
}

function mergeRun(...list: Array<RunProps | undefined>): RunProps {
  const out: RunProps = {};
  for (const r of list) if (r) for (const [k, v] of Object.entries(r)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

function mergePara(...list: Array<ParaProps | undefined>): ParaProps {
  const out: ParaProps = {};
  for (const p of list) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined) continue;
      if (k === 'tabs') {
        // Tab stops accumulate; a "clear" removes an inherited stop at that position.
        const prev = (out.tabs ?? []).filter((t) => !(v as TabStop[]).some((n) => Math.abs(n.pos - t.pos) < 0.5));
        out.tabs = [...prev, ...(v as TabStop[]).filter((t) => t.type !== 'clear')].sort((a, b) => a.pos - b.pos);
      } else if (k === 'mark') out.mark = mergeRun(out.mark, v as RunProps);
      else (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ styles and numbering */

interface Style {
  type: string;
  basedOn?: string;
  pp: ParaProps;
  rp: RunProps;
  tblBorders?: Table['borders'];
  isDefault: boolean;
}

interface Level {
  start: number;
  fmt: string;
  text: string;
  pp: ParaProps;
  rp: RunProps;
  suffix: 'tab' | 'space' | 'nothing';
}

const ROMAN: Array<[number, string]> = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
];
function roman(n: number): string {
  let s = '';
  for (const [v, r] of ROMAN) while (n >= v) [s, n] = [s + r, n - v];
  return s;
}
function letters(n: number): string {
  const c = String.fromCharCode(97 + ((n - 1) % 26));
  return c.repeat(Math.floor((n - 1) / 26) + 1);
}
export function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case 'lowerLetter':
      return letters(n);
    case 'upperLetter':
      return letters(n).toUpperCase();
    case 'lowerRoman':
      return roman(n);
    case 'upperRoman':
      return roman(n).toUpperCase();
    case 'decimalZero':
      return n < 10 ? `0${n}` : String(n);
    case 'none':
      return '';
    default:
      return String(n);
  }
}

/** Symbol and Wingdings bullets live in the private-use area; draw them as a plain bullet. */
export function cleanSymbol(s: string): string {
  return s.replace(/[-]/g, (ch) => {
    const c = ch.charCodeAt(0) - 0xf000;
    if (c === 0x6f) return '◦'; // "o" in Symbol-ish fonts
    if (c === 0x2d) return '–';
    return '•';
  });
}

/* ------------------------------------------------------------------ the reader */

class Reader {
  files: Record<string, Uint8Array>;
  theme: Theme = {};
  styles = new Map<string, Style>();
  defaults = { pp: {} as ParaProps, rp: {} as RunProps };
  defaultParaStyle?: string;
  abstract = new Map<string, Map<number, Level>>();
  nums = new Map<string, { abs: string; overrides: Map<number, number> }>();
  counters = new Map<string, number[]>();
  rels = new Map<string, Map<string, { target: string; external: boolean }>>();
  model: DocModel;
  noteNumber = 0;
  footnotes = new Map<string, El>();
  endnotes = new Map<string, El>();
  collectedNotes: Block[] = [];

  constructor(files: Record<string, Uint8Array>) {
    this.files = files;
    this.model = { sections: [], notes: [], images: new Map(), defaultTab: 36, evenOdd: false, fonts: new Set(), warnings: new Set() };
  }

  xml(path: string): El | null {
    const f = this.files[path];
    return f ? parseXml(strFromU8(f)) : null;
  }

  relsFor(part: string): Map<string, { target: string; external: boolean }> {
    if (this.rels.has(part)) return this.rels.get(part)!;
    const dir = part.slice(0, part.lastIndexOf('/') + 1);
    const relPath = `${dir}_rels/${part.slice(dir.length)}.rels`;
    const map = new Map<string, { target: string; external: boolean }>();
    const root = this.xml(relPath);
    for (const r of root?.c ?? []) {
      if (r.n !== 'Relationship') continue;
      const external = r.a.TargetMode === 'External';
      const target = r.a.Target ?? '';
      map.set(r.a.Id ?? '', { target: external ? target : resolvePath(dir, target), external });
    }
    this.rels.set(part, map);
    return map;
  }

  readTheme(): void {
    const theme = this.xml('word/theme/theme1.xml');
    if (!theme) return;
    const major = find(theme, 'a:majorFont');
    const minor = find(theme, 'a:minorFont');
    this.theme.major = kid(major, 'a:latin')?.a.typeface || undefined;
    this.theme.minor = kid(minor, 'a:latin')?.a.typeface || undefined;
  }

  readStyles(): void {
    const root = this.xml('word/styles.xml');
    if (!root) return;
    const dd = kid(root, 'w:docDefaults');
    this.defaults.rp = readRunProps(kid(kid(dd, 'w:rPrDefault'), 'w:rPr'), this.theme);
    this.defaults.pp = readParaProps(kid(kid(dd, 'w:pPrDefault'), 'w:pPr'), this.theme);
    for (const s of kids(root, 'w:style')) {
      const id = attr(s, 'styleId');
      if (!id) continue;
      const type = attr(s, 'type') ?? 'paragraph';
      const tblPr = kid(s, 'w:tblPr');
      const style: Style = {
        type,
        basedOn: attr(kid(s, 'w:basedOn'), 'val'),
        pp: readParaProps(kid(s, 'w:pPr'), this.theme),
        rp: readRunProps(kid(s, 'w:rPr'), this.theme),
        isDefault: onOff({ n: '', a: { val: attr(s, 'default') ?? '0' }, c: [] }) ?? false,
        ...(tblPr && kid(tblPr, 'w:tblBorders') ? { tblBorders: readTableBorders(kid(tblPr, 'w:tblBorders')) } : {}),
      };
      this.styles.set(id, style);
      if (type === 'paragraph' && style.isDefault) this.defaultParaStyle = id;
    }
  }

  chain(id: string | undefined): Style[] {
    const out: Style[] = [];
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      const s = this.styles.get(id);
      if (!s) break;
      out.unshift(s);
      id = s.basedOn;
    }
    return out;
  }

  styleParaProps(id: string | undefined): ParaProps {
    return mergePara(this.defaults.pp, ...this.chain(id).map((s) => s.pp));
  }
  styleRunProps(id: string | undefined): RunProps {
    return mergeRun(this.defaults.rp, ...this.chain(id).map((s) => s.rp));
  }
  charStyleRunProps(id: string | undefined): RunProps {
    return mergeRun(...this.chain(id).map((s) => s.rp));
  }
  tableStyleBorders(id: string | undefined): Table['borders'] {
    const out: Table['borders'] = {};
    for (const s of this.chain(id)) Object.assign(out, s.tblBorders ?? {});
    return out;
  }

  readNumbering(): void {
    const root = this.xml('word/numbering.xml');
    if (!root) return;
    for (const a of kids(root, 'w:abstractNum')) {
      const levels = new Map<number, Level>();
      for (const l of kids(a, 'w:lvl')) {
        const suff = attr(kid(l, 'w:suff'), 'val');
        levels.set(num(attr(l, 'ilvl')) ?? 0, {
          start: num(attr(kid(l, 'w:start'), 'val')) ?? 1,
          fmt: attr(kid(l, 'w:numFmt'), 'val') ?? 'decimal',
          text: attr(kid(l, 'w:lvlText'), 'val') ?? '',
          pp: readParaProps(kid(l, 'w:pPr'), this.theme),
          rp: readRunProps(kid(l, 'w:rPr'), this.theme),
          suffix: suff === 'space' ? 'space' : suff === 'nothing' ? 'nothing' : 'tab',
        });
      }
      this.abstract.set(attr(a, 'abstractNumId') ?? '', levels);
    }
    for (const n of kids(root, 'w:num')) {
      const overrides = new Map<number, number>();
      for (const o of kids(n, 'w:lvlOverride')) {
        const start = num(attr(kid(o, 'w:startOverride'), 'val'));
        if (start !== undefined) overrides.set(num(attr(o, 'ilvl')) ?? 0, start);
      }
      this.nums.set(attr(n, 'numId') ?? '', { abs: attr(kid(n, 'w:abstractNumId'), 'val') ?? '', overrides });
    }
  }

  level(numId: string, lvl: number): Level | undefined {
    const n = this.nums.get(numId);
    return n ? this.abstract.get(n.abs)?.get(lvl) : undefined;
  }

  /** The next label for a list paragraph ("3.", "b)", "•"). */
  nextLabel(numId: string, lvl: number): string | null {
    const n = this.nums.get(numId);
    if (!n) return null;
    const levels = this.abstract.get(n.abs);
    const L = levels?.get(lvl);
    if (!levels || !L) return null;
    let counts = this.counters.get(numId);
    if (!counts) this.counters.set(numId, (counts = []));
    for (let i = 0; i <= lvl; i++) {
      if (counts[i] === undefined) counts[i] = (n.overrides.get(i) ?? levels.get(i)?.start ?? 1) - (i === lvl ? 1 : 0);
    }
    counts[lvl] = (counts[lvl] ?? 0) + 1;
    counts.length = lvl + 1; // deeper levels restart
    if (L.fmt === 'bullet') return cleanSymbol(L.text);
    return L.text.replace(/%(\d)/g, (_, d: string) => {
      const i = Number(d) - 1;
      return formatNumber(counts![i] ?? levels.get(i)?.start ?? 1, levels.get(i)?.fmt ?? 'decimal');
    });
  }

  /* -------------------------------------------------- body */

  paragraph(p: El, part: string, out: Block[], inTable: boolean): void {
    const pPr = kid(p, 'w:pPr');
    const direct = readParaProps(pPr, this.theme);
    const styleId = direct.styleId ?? this.defaultParaStyle;
    const stylePP = this.styleParaProps(styleId);
    const numRef = direct.num ?? stylePP.num;
    const L = numRef && numRef.id !== '0' ? this.level(numRef.id, numRef.lvl) : undefined;
    const pp = mergePara(stylePP, L?.pp, direct);
    pp.styleId = styleId;
    if (inTable && direct.after === undefined && stylePP.after === undefined) pp.after = 0;
    const baseRp = this.styleRunProps(styleId);
    const markRp = mergeRun(baseRp, direct.mark);
    const para: Para = { k: 'p', pp, rp: markRp, inlines: [] };
    if (L && numRef) {
      const text = this.nextLabel(numRef.id, numRef.lvl);
      if (text !== null && text !== '') para.label = { text, rp: mergeRun(markRp, L.rp, { underline: false, highlight: '' }), suffix: L.suffix };
    }
    const extra: Block[] = [];
    this.inlines(p.c, part, baseRp, para.inlines, extra, undefined);
    out.push(para);
    out.push(...extra);
    // A sectPr inside the paragraph ends a section here.
    const sect = kid(pPr, 'w:sectPr');
    if (sect) this.endSection(sect, part);
  }

  fieldState: { instr: string; phase: 'instr' | 'result'; link?: string; kind?: 'page' | 'numpages' } | null = null;

  inlines(nodes: El[], part: string, baseRp: RunProps, out: Inline[], extra: Block[], link: string | undefined): void {
    for (const n of nodes) {
      switch (n.n) {
        case 'w:r':
          this.run(n, part, baseRp, out, extra, link);
          break;
        case 'w:hyperlink': {
          const rid = n.a['r:id'];
          const target = rid ? this.relsFor(part).get(rid)?.target : undefined;
          this.inlines(n.c, part, baseRp, out, extra, target ?? link);
          break;
        }
        case 'w:fldSimple': {
          const instr = (n.a['w:instr'] ?? '').trim();
          const kind = /^PAGE\b/i.test(instr) ? 'page' : /^NUMPAGES\b/i.test(instr) ? 'numpages' : null;
          if (kind) out.push({ k: 'field', f: kind, rp: mergeRun(baseRp, this.firstRunProps(n)) });
          else this.inlines(n.c, part, baseRp, out, extra, hyperlinkOf(instr) ?? link);
          break;
        }
        case 'w:ins':
        case 'w:moveTo':
        case 'w:smartTag':
        case 'w:customXml':
        case 'w:sdtContent':
        case 'w:dir':
        case 'w:bdo':
          this.inlines(n.c, part, baseRp, out, extra, link);
          break;
        case 'w:sdt':
          this.inlines(kids(n, 'w:sdtContent'), part, baseRp, out, extra, link);
          break;
        case 'w:del':
        case 'w:moveFrom':
          this.model.warnings.add('Tracked changes are shown as accepted (deleted text is left out).');
          break;
        case 'm:oMath':
        case 'm:oMathPara':
          out.push({ k: 'text', text: textOf(n), rp: baseRp, ...(link ? { link } : {}) });
          this.model.warnings.add('Equations are shown as plain text.');
          break;
        default:
          break;
      }
    }
  }

  firstRunProps(e: El): RunProps {
    const r = find(e, 'w:rPr');
    return r ? readRunProps(r, this.theme) : {};
  }

  run(r: El, part: string, baseRp: RunProps, out: Inline[], extra: Block[], link: string | undefined): void {
    const rPr = kid(r, 'w:rPr');
    const direct = readRunProps(rPr, this.theme);
    const rp = mergeRun(baseRp, this.charStyleRunProps(attr(kid(rPr, 'w:rStyle'), 'val')), direct);
    if (rp.font) this.model.fonts.add(rp.font);
    for (const c of r.c) {
      // Complex fields: begin, instruction, separate, cached result, end.
      if (c.n === 'w:fldChar') {
        const t = attr(c, 'fldCharType');
        if (t === 'begin') this.fieldState = { instr: '', phase: 'instr' };
        else if (t === 'separate' && this.fieldState) {
          const instr = this.fieldState.instr.trim();
          this.fieldState.phase = 'result';
          const kind = /^PAGE\b/i.test(instr) ? 'page' : /^NUMPAGES\b/i.test(instr) ? 'numpages' : undefined;
          if (kind) {
            this.fieldState.kind = kind;
            out.push({ k: 'field', f: kind, rp });
          }
          const href = hyperlinkOf(instr);
          if (href) this.fieldState.link = href;
        } else if (t === 'end') this.fieldState = null;
        continue;
      }
      if (c.n === 'w:instrText') {
        if (this.fieldState) this.fieldState.instr += textOf(c);
        continue;
      }
      const state = this.fieldState;
      if (state?.phase === 'instr') continue;
      if (state?.kind) continue; // the live page number replaces the cached one
      const lk = state?.link ?? link;
      const withLink = lk ? { link: lk } : {};
      switch (c.n) {
        case 'w:t': {
          if (rp.hidden) break;
          // A tab character inside the text is a real tab in Word.
          textOf(c)
            .split('\t')
            .forEach((part, i) => {
              if (i > 0) out.push({ k: 'tab', rp });
              if (part) out.push({ k: 'text', text: part.replace(/[\r\n]+/g, ' '), rp, ...withLink });
            });
          break;
        }
        case 'w:tab':
          out.push({ k: 'tab', rp });
          break;
        case 'w:br':
        case 'w:cr': {
          const type = attr(c, 'type');
          if (type === 'page') out.push({ k: 'page' });
          else if (type === 'column') {
            out.push({ k: 'br', rp });
            this.model.warnings.add('Columns are laid out as a single column.');
          } else out.push({ k: 'br', rp });
          break;
        }
        case 'w:noBreakHyphen':
          out.push({ k: 'text', text: '‑', rp, ...withLink });
          break;
        case 'w:sym': {
          const ch = attr(c, 'char');
          if (ch) out.push({ k: 'text', text: cleanSymbol(String.fromCharCode(parseInt(ch, 16) | (parseInt(ch, 16) < 0x100 ? 0xf000 : 0))), rp, ...withLink });
          break;
        }
        case 'w:footnoteReference':
        case 'w:endnoteReference': {
          const id = attr(c, 'id') ?? '';
          const n = ++this.noteNumber;
          out.push({ k: 'text', text: String(n), rp: { ...rp, vert: 'super' } });
          const note = (c.n === 'w:footnoteReference' ? this.footnotes : this.endnotes).get(id);
          if (note) this.collectNote(note, n, c.n === 'w:footnoteReference' ? 'word/footnotes.xml' : 'word/endnotes.xml');
          break;
        }
        case 'w:drawing':
          this.drawing(c, part, out, extra, lk);
          break;
        case 'w:pict':
        case 'w:object':
          this.vml(c, part, out, extra);
          break;
        case 'mc:AlternateContent': {
          const choice = kid(c, 'mc:Choice');
          const fallback = kid(c, 'mc:Fallback');
          const inner: El = { n: 'w:r', a: {}, c: [...(rPr ? [rPr] : []), ...((choice ?? fallback)?.c ?? [])] };
          this.run(inner, part, baseRp, out, extra, link);
          break;
        }
        default:
          break;
      }
    }
  }

  drawing(d: El, part: string, out: Inline[], extra: Block[], link: string | undefined): void {
    const holder = kid(d, 'wp:inline') ?? kid(d, 'wp:anchor');
    if (!holder) return;
    if (holder.n === 'wp:anchor') this.model.warnings.add('Floating images and shapes are placed in line with the text.');
    const ext = kid(holder, 'wp:extent');
    const w = (num(ext?.a.cx) ?? 0) / 12700;
    const h = (num(ext?.a.cy) ?? 0) / 12700;
    const blip = find(holder, 'a:blip');
    const rid = blip?.a['r:embed'];
    if (rid) {
      const key = this.image(rid, part);
      if (key && w > 0 && h > 0) out.push({ k: 'img', key, w, h, ...(link ? { link } : {}) });
      return;
    }
    const tx = find(holder, 'w:txbxContent');
    if (tx) {
      this.model.warnings.add('Text boxes are placed after the paragraph that holds them.');
      this.blocks(tx.c, part, extra, false);
      return;
    }
    const data = find(holder, 'a:graphicData');
    const uri = data?.a.uri ?? '';
    if (/chart/.test(uri)) this.model.warnings.add('Charts are not reproduced.');
    else if (/diagram/.test(uri)) this.model.warnings.add('SmartArt diagrams are not reproduced.');
    else this.model.warnings.add('Some shapes are not reproduced.');
  }

  vml(v: El, part: string, out: Inline[], extra: Block[]): void {
    const img = find(v, 'v:imagedata');
    const rid = img?.a['r:id'];
    if (rid) {
      const shape = find(v, 'v:shape');
      const style = shape?.a.style ?? '';
      const len = (k: string) => {
        const m = new RegExp(`${k}:\\s*([\\d.]+)(pt|in|px|cm|mm)?`).exec(style);
        if (!m) return 0;
        const n = Number(m[1]);
        return m[2] === 'in' ? n * 72 : m[2] === 'px' ? n * 0.75 : m[2] === 'cm' ? (n * 72) / 2.54 : m[2] === 'mm' ? (n * 72) / 25.4 : n;
      };
      const key = this.image(rid, part);
      const w = len('width');
      const h = len('height');
      if (key && w && h) out.push({ k: 'img', key, w, h });
      return;
    }
    const tx = find(v, 'w:txbxContent');
    if (tx) {
      this.model.warnings.add('Text boxes are placed after the paragraph that holds them.');
      this.blocks(tx.c, part, extra, false);
    }
  }

  image(rid: string, part: string): string | null {
    const rel = this.relsFor(part).get(rid);
    if (!rel || rel.external) return null;
    if (!this.model.images.has(rel.target)) {
      const bytes = this.files[rel.target];
      if (!bytes) return null;
      this.model.images.set(rel.target, { bytes, ext: rel.target.split('.').pop()!.toLowerCase() });
    }
    return rel.target;
  }

  table(t: El, part: string, out: Block[]): void {
    const tblPr = kid(t, 'w:tblPr');
    const styleId = attr(kid(tblPr, 'w:tblStyle'), 'val');
    const borders = { ...this.tableStyleBorders(styleId), ...readTableBorders(kid(tblPr, 'w:tblBorders')) };
    const grid = kids(kid(t, 'w:tblGrid'), 'w:gridCol').map((g) => tw(attr(g, 'w')) ?? 0);
    const tblW = kid(tblPr, 'w:tblW');
    const wType = attr(tblW, 'type');
    const wVal = num(attr(tblW, 'w'));
    const mar = kid(tblPr, 'w:tblCellMar');
    const defMargins = {
      left: tw(attr(kid(mar, 'w:left') ?? kid(mar, 'w:start'), 'w')) ?? 5.4,
      right: tw(attr(kid(mar, 'w:right') ?? kid(mar, 'w:end'), 'w')) ?? 5.4,
      top: tw(attr(kid(mar, 'w:top'), 'w')) ?? 0,
      bottom: tw(attr(kid(mar, 'w:bottom'), 'w')) ?? 0,
    };
    const jc = attr(kid(tblPr, 'w:jc'), 'val');
    const table: Table = {
      k: 'table',
      grid,
      ...(wVal && wType === 'pct' ? { width: { value: wVal / 5000, pct: true } } : wVal && wType === 'dxa' ? { width: { value: wVal / 20, pct: false } } : {}),
      indent: tw(attr(kid(tblPr, 'w:tblInd'), 'w')) ?? 0,
      align: jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left',
      rows: [],
      borders,
    };
    for (const tr of kids(t, 'w:tr')) {
      const trPr = kid(tr, 'w:trPr');
      const hEl = kid(trPr, 'w:trHeight');
      const hv = tw(attr(hEl, 'val'));
      const row: Row = { cells: [], header: onOff(kid(trPr, 'w:tblHeader')) ?? false, ...(hv ? { height: { value: hv, exact: attr(hEl, 'hRule') === 'exact' } } : {}) };
      const cellEls = tr.c.flatMap((c) => (c.n === 'w:tc' ? [c] : c.n === 'w:sdt' ? kids(kid(c, 'w:sdtContent'), 'w:tc') : []));
      for (const tc of cellEls) {
        const tcPr = kid(tc, 'w:tcPr');
        const vm = kid(tcPr, 'w:vMerge');
        const cm = kid(tcPr, 'w:tcMar');
        const blocks: Block[] = [];
        this.blocks(tc.c, part, blocks, true);
        const fill = attr(kid(tcPr, 'w:shd'), 'fill');
        const va = attr(kid(tcPr, 'w:vAlign'), 'val');
        row.cells.push({
          span: num(attr(kid(tcPr, 'w:gridSpan'), 'val')) ?? 1,
          merge: vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'continue') : null,
          blocks,
          borders: readTableBorders(kid(tcPr, 'w:tcBorders')),
          ...(fill && fill !== 'auto' ? { shading: fill } : {}),
          valign: va === 'center' ? 'center' : va === 'bottom' ? 'bottom' : 'top',
          margins: {
            left: tw(attr(kid(cm, 'w:left') ?? kid(cm, 'w:start'), 'w')) ?? defMargins.left,
            right: tw(attr(kid(cm, 'w:right') ?? kid(cm, 'w:end'), 'w')) ?? defMargins.right,
            top: tw(attr(kid(cm, 'w:top'), 'w')) ?? defMargins.top,
            bottom: tw(attr(kid(cm, 'w:bottom'), 'w')) ?? defMargins.bottom,
          },
        });
      }
      table.rows.push(row);
    }
    out.push(table);
  }

  blocks(nodes: El[], part: string, out: Block[], inTable: boolean): void {
    for (const n of nodes) {
      if (n.n === 'w:p') this.paragraph(n, part, out, inTable);
      else if (n.n === 'w:tbl') this.table(n, part, out);
      else if (n.n === 'w:sdt') this.blocks(kids(n, 'w:sdtContent').flatMap((s) => s.c), part, out, inTable);
      else if (n.n === 'w:customXml' || n.n === 'w:ins' || n.n === 'w:moveTo') this.blocks(n.c, part, out, inTable);
      else if (n.n === 'w:sectPr') this.endSection(n, part);
    }
  }

  current: Block[] = [];
  lastSection?: Section;

  endSection(sectPr: El, part: string): void {
    if (part !== 'word/document.xml') return;
    const pgSz = kid(sectPr, 'w:pgSz');
    const pgMar = kid(sectPr, 'w:pgMar');
    const prev = this.lastSection;
    const headers: Section['headers'] = { ...(prev?.headers ?? {}) };
    const footers: Section['footers'] = { ...(prev?.footers ?? {}) };
    for (const ref of kids(sectPr, 'w:headerReference')) {
      const blocks = this.part(ref, part);
      if (blocks) headers[(attr(ref, 'type') ?? 'default') as 'default'] = blocks;
    }
    for (const ref of kids(sectPr, 'w:footerReference')) {
      const blocks = this.part(ref, part);
      if (blocks) footers[(attr(ref, 'type') ?? 'default') as 'default'] = blocks;
    }
    const cols = num(attr(kid(sectPr, 'w:cols'), 'num'));
    if (cols && cols > 1) this.model.warnings.add('Columns are laid out as a single column.');
    const start = num(attr(kid(sectPr, 'w:pgNumType'), 'start'));
    const section: Section = {
      pageW: tw(attr(pgSz, 'w')) ?? 612,
      pageH: tw(attr(pgSz, 'h')) ?? 792,
      margin: {
        top: Math.abs(tw(attr(pgMar, 'top')) ?? 72),
        right: tw(attr(pgMar, 'right') ?? attr(pgMar, 'end')) ?? 72,
        bottom: Math.abs(tw(attr(pgMar, 'bottom')) ?? 72),
        left: (tw(attr(pgMar, 'left') ?? attr(pgMar, 'start')) ?? 72) + (tw(attr(pgMar, 'gutter')) ?? 0),
        header: tw(attr(pgMar, 'header')) ?? 36,
        footer: tw(attr(pgMar, 'footer')) ?? 36,
      },
      headers,
      footers,
      titlePg: onOff(kid(sectPr, 'w:titlePg')) ?? false,
      ...(start !== undefined ? { pageStart: start } : {}),
      continuous: attr(kid(sectPr, 'w:type'), 'val') === 'continuous',
      blocks: this.current,
    };
    this.model.sections.push(section);
    this.lastSection = section;
    this.current = [];
  }

  part(ref: El, from: string): Block[] | null {
    const rel = this.relsFor(from).get(ref.a['r:id'] ?? '');
    if (!rel) return null;
    const root = this.xml(rel.target);
    if (!root) return null;
    const out: Block[] = [];
    const saved = this.counters;
    this.counters = new Map();
    this.blocks(root.c, rel.target, out, false);
    this.counters = saved;
    return out;
  }

  collectNote(note: El, n: number, part: string): void {
    const blocks: Block[] = [];
    this.blocks(note.c, part, blocks, false);
    const first = blocks.find((b): b is Para => b.k === 'p');
    if (first) {
      // Word's own reference mark inside the note becomes our number.
      first.inlines = first.inlines.filter((i) => !(i.k === 'text' && i.rp.vert === 'super' && /^\d+$/.test(i.text)));
      first.inlines.unshift({ k: 'text', text: `${n} `, rp: { ...first.rp, vert: 'super' } });
    }
    this.collectedNotes.push(...blocks);
  }

  readNotes(): void {
    for (const [path, map, tag] of [
      ['word/footnotes.xml', this.footnotes, 'w:footnote'],
      ['word/endnotes.xml', this.endnotes, 'w:endnote'],
    ] as const) {
      const root = this.xml(path);
      for (const n of kids(root ?? undefined, tag)) {
        const type = attr(n, 'type');
        if (type === 'separator' || type === 'continuationSeparator' || type === 'continuationNotice') continue;
        map.set(attr(n, 'id') ?? '', n);
      }
    }
  }

  readSettings(): void {
    const s = this.xml('word/settings.xml');
    if (!s) return;
    const tab = tw(attr(kid(s, 'w:defaultTabStop'), 'val'));
    if (tab) this.model.defaultTab = tab;
    this.model.evenOdd = !!kid(s, 'w:evenAndOddHeaders');
  }

  readTitle(): void {
    const core = this.xml('docProps/core.xml');
    const title = core ? find(core, 'dc:title') : undefined;
    const t = title ? textOf(title).trim() : '';
    if (t) this.model.title = t;
  }

  read(): DocModel {
    const docPath = this.mainPart();
    this.readTheme();
    this.readStyles();
    this.readNumbering();
    this.readSettings();
    this.readNotes();
    this.readTitle();
    const root = this.xml(docPath);
    const body = root ? kid(root, 'w:body') : undefined;
    if (!body) throw new Error('No document body');
    const finalSect = kid(body, 'w:sectPr');
    this.blocks(
      body.c.filter((c) => c !== finalSect),
      'word/document.xml',
      { push: (...b: Block[]) => this.current.push(...b) } as unknown as Block[],
      false,
    );
    this.endSection(finalSect ?? { n: 'w:sectPr', a: {}, c: [] }, 'word/document.xml');
    if (this.collectedNotes.length) this.model.notes = this.collectedNotes;
    // Default fonts count as asked for too.
    if (this.defaults.rp.font) this.model.fonts.add(this.defaults.rp.font);
    for (const s of this.styles.values()) if (s.rp.font) this.model.fonts.add(s.rp.font);
    return this.model;
  }

  mainPart(): string {
    const ct = this.xml('[Content_Types].xml');
    const main = ct?.c.find((o) => o.n === 'Override' && /wordprocessingml\.document\.main/.test(o.a.ContentType ?? ''));
    const path = main?.a.PartName?.replace(/^\//, '');
    return path && this.files[path] ? path : 'word/document.xml';
  }
}

function readTableBorders(e: El | undefined): Table['borders'] {
  const out: Table['borders'] = {};
  if (!e) return out;
  const map: Array<[string, keyof Table['borders']]> = [
    ['w:top', 'top'],
    ['w:bottom', 'bottom'],
    ['w:left', 'left'],
    ['w:start', 'left'],
    ['w:right', 'right'],
    ['w:end', 'right'],
    ['w:insideH', 'insideH'],
    ['w:insideV', 'insideV'],
  ];
  for (const [tag, side] of map) {
    const b = readBorder(kid(e, tag));
    if (b !== undefined) out[side] = b;
  }
  return out;
}

function hyperlinkOf(instr: string): string | undefined {
  const m = /^HYPERLINK\s+"([^"]+)"/i.exec(instr.trim());
  return m?.[1];
}

function resolvePath(dir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dir + target).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}

export function readDocx(bytes: Uint8Array): DocModel {
  const files = unzipSync(bytes);
  return new Reader(files).read();
}
