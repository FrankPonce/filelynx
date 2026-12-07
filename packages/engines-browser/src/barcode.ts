/**
 * 1D barcode encoders: Code 128 (sets B and C, auto-switching), EAN-13, UPC-A, EAN-8.
 * Output is a list of modules (true = bar) plus the text as printed (with check digit).
 * Renderers: SVG string, RGBA raster (for checks), PDF (pdf-lib, vector).
 */
import { ConversionError } from '@filelynx/core';
import type { Rgba } from './qr-art.js';

export type BarcodeKind = 'code128' | 'ean13' | 'upca' | 'ean8';

export interface Barcode {
  kind: BarcodeKind;
  modules: boolean[];
  /** Human-readable text, including any computed check digit. */
  text: string;
  /** Module indices of guard bars (drawn longer under EAN/UPC digits). */
  guards: Set<number>;
}

// Code 128 bar/space widths for values 0–106 (106 = stop, 7 elements).
const C128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ');
const START_B = 104;
const START_C = 105;
const CODE_B = 100;
const CODE_C = 99;
const STOP = 106;

function widthsToModules(widths: string, out: boolean[]) {
  let bar = true;
  for (const w of widths) {
    for (let i = 0; i < Number(w); i++) out.push(bar);
    bar = !bar;
  }
}

export function code128Values(text: string): number[] {
  if (!text.length) throw new ConversionError('invalid_options', 'Enter some text for the barcode.');
  if (text.length > 80) throw new ConversionError('invalid_options', 'Code 128 barcodes are limited to 80 characters here; longer ones are hard to scan.');
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new ConversionError('invalid_options', `“${ch}” cannot be encoded in Code 128.`, 'Use letters, digits, spaces and standard ASCII punctuation.');
  }
  const isDigit = (i: number) => i < text.length && text.charCodeAt(i) >= 48 && text.charCodeAt(i) <= 57;
  const run = (i: number) => {
    let n = 0;
    while (isDigit(i + n)) n++;
    return n;
  };
  const vals: number[] = [];
  let set: 'B' | 'C';
  const r0 = run(0);
  if (r0 >= 4 && r0 % 2 === 0) {
    set = 'C';
    vals.push(START_C);
  } else {
    set = 'B';
    vals.push(START_B);
  }
  let i = 0;
  while (i < text.length) {
    if (set === 'C') {
      if (run(i) >= 2) {
        vals.push(Number(text.slice(i, i + 2)));
        i += 2;
      } else {
        vals.push(CODE_B);
        set = 'B';
      }
      continue;
    }
    const r = run(i);
    // Digit pairs halve the width; switch for long runs (or a run that ends the text).
    if (r >= 6 || (r >= 4 && i + r === text.length)) {
      if (r % 2 === 1) {
        vals.push(text.charCodeAt(i) - 32);
        i++;
      }
      vals.push(CODE_C);
      set = 'C';
      continue;
    }
    vals.push(text.charCodeAt(i) - 32);
    i++;
  }
  const check = vals.reduce((sum, v, k) => sum + (k === 0 ? v : v * k), 0) % 103;
  return [...vals, check, STOP];
}

function code128(text: string): Barcode {
  const modules: boolean[] = [];
  for (const v of code128Values(text)) widthsToModules(C128[v]!, modules);
  return { kind: 'code128', modules, text, guards: new Set() };
}

// EAN/UPC digit codes.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map((c) => [...c].map((b) => (b === '0' ? '1' : '0')).join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** GS1 check digit: weights 3,1,3,1… from the rightmost data digit. */
export function gs1Check(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) sum += Number(digits[digits.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

function withCheck(raw: string, dataLen: number, name: string): string {
  const d = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(d)) throw new ConversionError('invalid_options', `${name} uses digits only.`);
  if (d.length === dataLen) return d + gs1Check(d);
  if (d.length === dataLen + 1) {
    if (gs1Check(d.slice(0, -1)) !== Number(d.at(-1))) throw new ConversionError('invalid_options', `The last digit should be ${gs1Check(d.slice(0, -1))} (check digit).`, `Enter ${dataLen} digits and FileLynx adds the check digit, or correct the last digit.`);
    return d;
  }
  throw new ConversionError('invalid_options', `${name} needs ${dataLen} digits (or ${dataLen + 1} with the check digit).`);
}

function bits(s: string, out: boolean[], guards?: Set<number>) {
  for (const b of s) {
    if (guards) guards.add(out.length);
    out.push(b === '1');
  }
}

function ean13(raw: string, kind: BarcodeKind = 'ean13'): Barcode {
  const d = kind === 'upca' ? '0' + withCheck(raw, 11, 'UPC-A') : withCheck(raw, 12, 'EAN-13');
  const modules: boolean[] = [];
  const guards = new Set<number>();
  bits('101', modules, guards);
  const parity = PARITY[Number(d[0])]!;
  for (let i = 1; i <= 6; i++) bits((parity[i - 1] === 'L' ? L : G)[Number(d[i])]!, modules);
  bits('01010', modules, guards);
  for (let i = 7; i <= 12; i++) bits(R[Number(d[i])]!, modules);
  bits('101', modules, guards);
  return { kind, modules, text: kind === 'upca' ? d.slice(1) : d, guards };
}

function ean8(raw: string): Barcode {
  const d = withCheck(raw, 7, 'EAN-8');
  const modules: boolean[] = [];
  const guards = new Set<number>();
  bits('101', modules, guards);
  for (let i = 0; i < 4; i++) bits(L[Number(d[i])]!, modules);
  bits('01010', modules, guards);
  for (let i = 4; i < 8; i++) bits(R[Number(d[i])]!, modules);
  bits('101', modules, guards);
  return { kind: 'ean8', modules, text: d, guards };
}

export function encodeBarcode(kind: BarcodeKind, text: string): Barcode {
  switch (kind) {
    case 'code128':
      return code128(text);
    case 'ean13':
      return ean13(text);
    case 'upca':
      return ean13(text, 'upca');
    case 'ean8':
      return ean8(text);
  }
}

/** Quiet zone in modules on each side (GS1: 11 left / 7 right for EAN-13; 10 is enough for Code 128). */
function quiet(kind: BarcodeKind): [number, number] {
  return kind === 'code128' ? [10, 10] : kind === 'ean8' ? [7, 7] : [11, 7];
}

export interface BarcodeStyle {
  /** Module width in pixels (raster) or user units (SVG). */
  module: number;
  /** Bar height in modules. */
  height: number;
  showText: boolean;
  foreground: string;
  background: string;
}

export function barcodeSvg(b: Barcode, s: BarcodeStyle): string {
  const [ql, qr] = quiet(b.kind);
  const w = (ql + b.modules.length + qr) * s.module;
  const barH = s.height * s.module;
  const textH = s.showText ? s.module * 12 : 0;
  const guardExtra = b.guards.size && s.showText ? s.module * 5 : 0;
  let path = '';
  let i = 0;
  while (i < b.modules.length) {
    if (!b.modules[i]) {
      i++;
      continue;
    }
    let n = 1;
    while (b.modules[i + n] && b.guards.has(i + n) === b.guards.has(i)) n++;
    const h = barH + (b.guards.has(i) ? guardExtra : 0);
    path += `M${(ql + i) * s.module} ${s.module * 2}h${n * s.module}v${h}h-${n * s.module}z`;
    i += n;
  }
  const H = s.module * 2 + barH + textH + s.module * 2;
  const text = s.showText
    ? `<text x="${w / 2}" y="${s.module * 2 + barH + textH * 0.85}" text-anchor="middle" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="${s.module * 9}" fill="${s.foreground}">${escapeXml(b.text)}</text>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" shape-rendering="crispEdges"><rect width="${w}" height="${H}" fill="${s.background}"/><path d="${path}" fill="${s.foreground}"/>${text}</svg>\n`;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Bars only (no text), black on white: used to verify output with a decoder. */
export function barcodeRaster(b: Barcode, modulePx = 3, heightPx = 90): Rgba {
  const [ql, qr] = quiet(b.kind);
  const width = (ql + b.modules.length + qr) * modulePx;
  const height = heightPx + 20;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < b.modules.length; i++) {
    if (!b.modules[i]) continue;
    for (let y = 10; y < 10 + heightPx; y++)
      for (let x = (ql + i) * modulePx; x < (ql + i + 1) * modulePx; x++) {
        const k = (y * width + x) * 4;
        data[k] = data[k + 1] = data[k + 2] = 0;
      }
  }
  return { data, width, height };
}

export async function barcodePdf(b: Barcode, s: Pick<BarcodeStyle, 'height' | 'showText'>, moduleMm = 0.33): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const [ql, qr] = quiet(b.kind);
  const u = (moduleMm / 25.4) * 72;
  const w = (ql + b.modules.length + qr) * u;
  const textH = s.showText ? u * 12 : 0;
  const h = u * 2 + s.height * u + textH + u * 2;
  const doc = await PDFDocument.create();
  doc.setProducer('FileLynx');
  const page = doc.addPage([w, h]);
  page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(1, 1, 1) });
  for (let i = 0; i < b.modules.length; i++) {
    if (!b.modules[i]) continue;
    const extra = b.guards.has(i) && s.showText ? u * 5 : 0;
    page.drawRectangle({ x: (ql + i) * u, y: u * 2 + textH - extra, width: u, height: s.height * u + extra, color: rgb(0, 0, 0) });
  }
  if (s.showText) {
    const font = await doc.embedFont(StandardFonts.Courier);
    const size = u * 9;
    page.drawText(b.text, { x: (w - font.widthOfTextAtSize(b.text, size)) / 2, y: u * 3, size, font, color: rgb(0, 0, 0) });
  }
  return doc.save();
}
