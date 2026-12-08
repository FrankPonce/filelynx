/**
 * Fonts for DOCX → PDF, without a font engine: open fonts metrically compatible with the
 * Office fonts (Carlito = Calibri, Caladea = Cambria, Arimo = Arial, Tinos = Times New Roman,
 * Cousine = Courier New), so lines break where Word breaks them. Fontsource ships each font
 * split by script (latin, latin-ext, cyrillic...); only the pieces a document uses are fetched,
 * typically 20–60 KB each. A few hundred lines here replace fontkit (about 330 KB gzipped).
 */
import { unzlibSync } from 'fflate';
import { PDFHexString, PDFString, type PDFDocument, type PDFRef } from 'pdf-lib';

export type FamilyId = 'carlito' | 'caladea' | 'arimo' | 'tinos' | 'cousine';

/** Google Fonts subsets, in the order a missing character is looked for. */
const SUBSETS: Array<[string, string]> = [
  ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
  ['latin-ext', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['cyrillic', 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'],
  ['cyrillic-ext', 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F'],
  ['greek', 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF'],
  ['greek-ext', 'U+1F00-1FFF'],
  ['vietnamese', 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB'],
];
const RANGES = SUBSETS.map(([name, spec]) => ({
  name,
  ranges: spec.split(',').map((r) => {
    const [a, b] = r.slice(2).split('-');
    return [parseInt(a!, 16), parseInt(b ?? a!, 16)] as const;
  }),
}));
/** Subsets each family ships (Caladea is Latin only). */
const FAMILY_SUBSETS: Record<FamilyId, string[]> = {
  carlito: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'vietnamese'],
  caladea: ['latin', 'latin-ext'],
  arimo: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'vietnamese'],
  tinos: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'vietnamese'],
  cousine: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'vietnamese'],
};

function subsetsFor(cp: number): string[] {
  return RANGES.filter((s) => s.ranges.some(([a, b]) => cp >= a && cp <= b)).map((s) => s.name);
}

/* ------------------------------------------------------------------ Office font → open font */

const MATCH: Array<[RegExp, FamilyId, boolean]> = [
  // [pattern, family, metric-compatible]
  [/^calibri/i, 'carlito', true],
  [/^carlito/i, 'carlito', true],
  [/^cambria/i, 'caladea', true],
  [/^caladea/i, 'caladea', true],
  [/^(arial|helvetica|liberation sans|arimo)\b/i, 'arimo', true],
  [/^(times new roman|times|liberation serif|tinos)\b/i, 'tinos', true],
  [/^(courier new|courier|liberation mono|cousine)\b/i, 'cousine', true],
  [/^(consolas|lucida console|menlo|monaco|source code|fira code|jetbrains mono)/i, 'cousine', false],
  [/^(georgia|garamond|book antiqua|palatino|baskerville|century|bookman|constantia|sitka|minion|merriweather|noto serif|pt serif|charter|serif)/i, 'tinos', false],
  [/^(aptos|segoe|corbel|candara|verdana|tahoma|trebuchet|gill sans|century gothic|franklin|open sans|roboto|lato|helvetica neue|inter|noto sans|source sans|montserrat|poppins|sans)/i, 'arimo', false],
];

export function familyFor(name: string | undefined): { family: FamilyId; exact: boolean } {
  const n = (name ?? '').trim();
  for (const [re, family, exact] of MATCH) if (re.test(n)) return { family, exact };
  return { family: 'arimo', exact: false };
}

/* ------------------------------------------------------------------ sfnt parsing */

export interface Face {
  key: string;
  family: FamilyId;
  bold: boolean;
  italic: boolean;
  upm: number;
  /** hhea metrics in font units (descender negative). */
  ascender: number;
  descender: number;
  lineGap: number;
  capHeight: number;
  italicAngle: number;
  fixed: boolean;
  bbox: [number, number, number, number];
  psName: string;
  sfnt: Uint8Array;
  glyph(cp: number): number;
  advance(gid: number): number;
  /** Glyphs drawn so far, with the text each stands for (for copy and paste). */
  used: Map<number, string>;
}

/** WOFF 1.0 → plain TrueType, keeping only the tables a PDF viewer needs. */
const KEEP = new Set(['head', 'hhea', 'maxp', 'loca', 'glyf', 'hmtx', 'cmap', 'post', 'name', 'OS/2', 'cvt ', 'fpgm', 'prep', 'gasp']);
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (v.getUint32(0) !== 0x774f4646) return woff; // already sfnt
  const flavor = v.getUint32(4);
  const n = v.getUint16(12);
  const tables: Array<{ tag: string; checksum: number; data: Uint8Array }> = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    const tag = String.fromCharCode(woff[o]!, woff[o + 1]!, woff[o + 2]!, woff[o + 3]!);
    if (!KEEP.has(tag)) continue;
    const off = v.getUint32(o + 4);
    const comp = v.getUint32(o + 8);
    const orig = v.getUint32(o + 12);
    const raw = woff.subarray(off, off + comp);
    tables.push({ tag, checksum: v.getUint32(o + 16), data: comp < orig ? unzlibSync(raw) : raw });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const count = tables.length;
  let pow = 1;
  while (pow * 2 <= count) pow *= 2;
  let size = 12 + count * 16;
  for (const t of tables) size += (t.data.length + 3) & ~3;
  const out = new Uint8Array(size);
  const w = new DataView(out.buffer);
  w.setUint32(0, flavor);
  w.setUint16(4, count);
  w.setUint16(6, pow * 16);
  w.setUint16(8, Math.log2(pow));
  w.setUint16(10, count * 16 - pow * 16);
  let at = 12 + count * 16;
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[o + k] = t.tag.charCodeAt(k);
    w.setUint32(o + 4, t.checksum);
    w.setUint32(o + 8, at);
    w.setUint32(o + 12, t.data.length);
    out.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });
  return out;
}

function readCmap(v: DataView, base: number): Map<number, number> {
  const map = new Map<number, number>();
  const n = v.getUint16(base + 2);
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < n; i++) {
    const p = v.getUint16(base + 4 + i * 8);
    const e = v.getUint16(base + 6 + i * 8);
    const off = v.getUint32(base + 8 + i * 8);
    const fmt = v.getUint16(base + off);
    const score = p === 3 && e === 10 && fmt === 12 ? 4 : p === 0 && fmt === 12 ? 3 : p === 3 && e === 1 && fmt === 4 ? 2 : p === 0 && fmt === 4 ? 1 : 0;
    if (score > bestScore) [best, bestScore] = [base + off, score];
  }
  if (best < 0 || bestScore === 0) return map;
  const fmt = v.getUint16(best);
  if (fmt === 4) {
    const segX2 = v.getUint16(best + 6);
    const ends = best + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const offsets = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = v.getUint16(ends + s * 2);
      const start = v.getUint16(starts + s * 2);
      const delta = v.getInt16(deltas + s * 2);
      const ro = v.getUint16(offsets + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g: number;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const at = offsets + s * 2 + ro + (c - start) * 2;
          g = v.getUint16(at);
          if (g !== 0) g = (g + delta) & 0xffff;
        }
        if (g) map.set(c, g);
      }
    }
  } else if (fmt === 12) {
    const groups = v.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const o = best + 16 + i * 12;
      const s = v.getUint32(o);
      const e = v.getUint32(o + 4);
      const g = v.getUint32(o + 8);
      for (let c = s; c <= e; c++) map.set(c, g + (c - s));
    }
  }
  return map;
}

function readName(v: DataView, base: number, id: number): string | null {
  const count = v.getUint16(base + 2);
  const strings = base + v.getUint16(base + 4);
  for (let i = 0; i < count; i++) {
    const r = base + 6 + i * 12;
    if (v.getUint16(r + 6) !== id) continue;
    const p = v.getUint16(r);
    const len = v.getUint16(r + 8);
    const off = strings + v.getUint16(r + 10);
    let s = '';
    if (p === 3 || p === 0) for (let k = 0; k < len; k += 2) s += String.fromCharCode(v.getUint16(off + k));
    else for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint8(off + k));
    if (s) return s;
  }
  return null;
}

export function parseFace(sfnt: Uint8Array, family: FamilyId, bold: boolean, italic: boolean, key: string): Face {
  const v = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const dir = new Map<string, number>();
  const n = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    dir.set(String.fromCharCode(sfnt[o]!, sfnt[o + 1]!, sfnt[o + 2]!, sfnt[o + 3]!), v.getUint32(o + 8));
  }
  const t = (tag: string) => {
    const at = dir.get(tag);
    if (at === undefined) throw new Error(`Font table ${tag} missing`);
    return at;
  };
  const head = t('head');
  const hhea = t('hhea');
  const hmtx = t('hmtx');
  const upm = v.getUint16(head + 18);
  const bbox: [number, number, number, number] = [v.getInt16(head + 36), v.getInt16(head + 38), v.getInt16(head + 40), v.getInt16(head + 42)];
  const nH = v.getUint16(hhea + 34);
  const advances = new Uint16Array(nH);
  for (let i = 0; i < nH; i++) advances[i] = v.getUint16(hmtx + i * 4);
  const os2 = dir.get('OS/2');
  const post = dir.get('post');
  const nameT = dir.get('name');
  const cmap = readCmap(v, t('cmap'));
  const ascender = v.getInt16(hhea + 4);
  const capHeight = os2 !== undefined && v.getUint16(os2) >= 2 ? v.getInt16(os2 + 88) : Math.round(ascender * 0.7);
  return {
    key,
    family,
    bold,
    italic,
    upm,
    ascender,
    descender: v.getInt16(hhea + 6),
    lineGap: v.getInt16(hhea + 8),
    capHeight,
    italicAngle: post !== undefined ? v.getInt32(post + 4) / 65536 : 0,
    fixed: post !== undefined ? v.getUint32(post + 12) !== 0 : false,
    bbox,
    psName: ((nameT !== undefined && readName(v, nameT, 6)) || `${family}-${bold ? 'Bold' : 'Regular'}${italic ? 'Italic' : ''}`).replace(/[^A-Za-z0-9-]/g, ''),
    sfnt,
    glyph: (cp) => cmap.get(cp) ?? 0,
    advance: (gid) => advances[Math.min(gid, nH - 1)] ?? 0,
    used: new Map(),
  };
}

/* ------------------------------------------------------------------ loading */

/** Fetches one Fontsource file by name, e.g. "carlito-latin-400-normal.woff". */
export type FontSource = (file: string) => Promise<Uint8Array | null>;

export class FontLibrary {
  private faces = new Map<string, Face | null>();
  readonly missing = new Set<string>();
  constructor(private source: FontSource) {}

  private fileFor(family: FamilyId, subset: string, bold: boolean, italic: boolean): string {
    return `${family}-${subset}-${bold ? 700 : 400}-${italic ? 'italic' : 'normal'}.woff`;
  }

  private async load(family: FamilyId, subset: string, bold: boolean, italic: boolean): Promise<Face | null> {
    const file = this.fileFor(family, subset, bold, italic);
    if (this.faces.has(file)) return this.faces.get(file)!;
    let face: Face | null = null;
    try {
      const bytes = await this.source(file);
      if (bytes) face = parseFace(woffToSfnt(bytes), family, bold, italic, file);
    } catch {
      face = null;
    }
    this.faces.set(file, face);
    return face;
  }

  private loaded(family: FamilyId, subset: string, bold: boolean, italic: boolean): Face | null {
    return this.faces.get(this.fileFor(family, subset, bold, italic)) ?? null;
  }

  /** Fetch every font piece the given text needs, before layout (which is synchronous). */
  async prepare(family: FamilyId, bold: boolean, italic: boolean, text: string): Promise<void> {
    await this.load(family, 'latin', bold, italic);
    const need = new Set<string>();
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      if (cp < 0x80) continue;
      for (const s of subsetsFor(cp)) need.add(s);
    }
    for (const s of need) {
      if (FAMILY_SUBSETS[family].includes(s)) await this.load(family, s, bold, italic);
      else await this.load('arimo', s, bold, italic);
    }
  }

  /** The face that draws this character: the family's own pieces, then Arimo. */
  faceFor(family: FamilyId, bold: boolean, italic: boolean, cp: number): Face | null {
    const tries: Array<[FamilyId, string]> = [];
    const subs = cp < 0x80 ? ['latin'] : subsetsFor(cp);
    for (const s of subs) tries.push([family, s]);
    for (const s of subs) tries.push(['arimo', s]);
    for (const [f, s] of tries) {
      const face = this.loaded(f, s, bold, italic);
      if (face && face.glyph(cp)) return face;
    }
    return null;
  }

  /** The face whose metrics set the line height for a run. */
  base(family: FamilyId, bold: boolean, italic: boolean): Face | null {
    return this.loaded(family, 'latin', bold, italic) ?? this.loaded('arimo', 'latin', bold, italic);
  }
}

/* ------------------------------------------------------------------ PDF embedding */

const hex4 = (n: number) => n.toString(16).padStart(4, '0');

function utf16Hex(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) out += hex4(s.charCodeAt(i));
  return out;
}

/** Embed a face as a Type 0 / CIDFontType2 font with Identity-H encoding and a ToUnicode map. */
export function embedFace(pdf: PDFDocument, face: Face, tag: string): PDFRef {
  const ctx = pdf.context;
  const k = 1000 / face.upm;
  const name = `${tag}+${face.psName}`;
  const fontFile = ctx.register(ctx.flateStream(face.sfnt, { Length1: face.sfnt.length }));
  const flags = (face.fixed ? 1 : 0) | (face.family === 'tinos' || face.family === 'caladea' ? 2 : 0) | 4 | (face.italic ? 64 : 0);
  const descriptor = ctx.register(
    ctx.obj({
      Type: 'FontDescriptor',
      FontName: name,
      Flags: flags,
      FontBBox: face.bbox.map((n) => Math.round(n * k)),
      ItalicAngle: face.italicAngle,
      Ascent: Math.round(face.ascender * k),
      Descent: Math.round(face.descender * k),
      CapHeight: Math.round(face.capHeight * k),
      StemV: face.bold ? 120 : 80,
      FontFile2: fontFile,
    }),
  );
  const gids = [...face.used.keys()].sort((a, b) => a - b);
  const widths: Array<number | number[]> = [];
  for (const g of gids) widths.push(g, [Math.round(face.advance(g) * k)]);
  const cid = ctx.register(
    ctx.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: name,
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
      FontDescriptor: descriptor,
      W: widths,
      CIDToGIDMap: 'Identity',
    }),
  );
  let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for (let i = 0; i < gids.length; i += 100) {
    const chunk = gids.slice(i, i + 100);
    cmap += `${chunk.length} beginbfchar\n`;
    for (const g of chunk) cmap += `<${hex4(g)}> <${utf16Hex(face.used.get(g) || ' ')}>\n`;
    cmap += 'endbfchar\n';
  }
  cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  const toUnicode = ctx.register(ctx.flateStream(cmap));
  return ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUnicode }));
}

export function glyphHex(gids: number[]): PDFHexString {
  return PDFHexString.of(gids.map(hex4).join(''));
}
