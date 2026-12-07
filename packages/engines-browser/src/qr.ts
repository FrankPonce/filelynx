/**
 * QR generation (qrcode matrix -> our own SVG/PNG/PDF renderers) and decoding (jsQR).
 * Every generated design is decoded again before it is offered (scan validation).
 */
import { ConversionError, canonicalExtension, outputName, QrDecodeOptionsSchema } from '@filelynx/core';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { decodeImage } from './raster.js';
import type { AdapterFn } from './types.js';

export type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export interface QrDesign {
  text: string;
  ecc: ErrorCorrection;
  /** Quiet zone in modules. 4 is the standard; we never allow less than 2. */
  margin: number;
  foreground: string;
  background: string;
  /** Output edge length in pixels for raster output. */
  size: number;
  /** Optional centred logo (raster), drawn on a background-coloured pad. */
  logo?: ImageBitmap | null;
  /** Logo edge as a fraction of the symbol width. */
  logoScale?: number;
}

export interface QrMatrix {
  size: number;
  get(x: number, y: number): boolean;
  /** Finder, separator, timing, alignment and format/version modules: these must stay solid. */
  isFunction(x: number, y: number): boolean;
}

export function createMatrix(text: string, ecc: ErrorCorrection): QrMatrix {
  if (!text) throw new ConversionError('invalid_options', 'Enter some content for the QR code.');
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(text, { errorCorrectionLevel: ecc });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    throw new ConversionError(
      'invalid_options',
      /too big|amount of data/i.test(msg) ? 'This content is too long for a QR code at this error-correction level.' : 'This content cannot be encoded as a QR code.',
      'Shorten the content or choose a lower error-correction level.',
    );
  }
  const { size, data } = qr.modules;
  const reserved = (qr.modules as unknown as { reservedBit: Uint8Array }).reservedBit;
  return { size, get: (x, y) => data[y * size + x] === 1, isFunction: (x, y) => reserved[y * size + x] === 1 };
}

/* ---------------- colour checks ---------------- */

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new ConversionError('invalid_options', `“${hex}” is not a colour like #112233.`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Returns a list of blocking problems with a design (empty when acceptable). */
export function checkDesign(d: Pick<QrDesign, 'foreground' | 'background' | 'margin' | 'ecc' | 'logoScale'> & { hasLogo: boolean }): string[] {
  const problems: string[] = [];
  const ratio = contrastRatio(d.foreground, d.background);
  if (ratio < 4) problems.push(`Contrast is too low (${ratio.toFixed(1)}:1). Use at least 4:1 so phones can scan it.`);
  if (luminance(hexToRgb(d.foreground)) > luminance(hexToRgb(d.background))) {
    problems.push('Light-on-dark codes are not read by many scanners. Use a darker foreground than background.');
  }
  if (d.margin < 2) problems.push('The quiet zone must be at least 2 modules wide (4 is recommended).');
  if (d.hasLogo) {
    if (d.ecc === 'L' || d.ecc === 'M') problems.push('Logos need error correction Q or H so the covered modules can be recovered.');
    const max = d.ecc === 'H' ? 0.24 : 0.18;
    if ((d.logoScale ?? 0.2) > max) problems.push(`At level ${d.ecc} the logo can cover at most ${Math.round(max * 100)}% of the width.`);
  }
  return problems;
}

/* ---------------- renderers ---------------- */

export function renderSvg(m: QrMatrix, d: Pick<QrDesign, 'margin' | 'foreground' | 'background'>, logoDataUrl?: string, logoScale = 0.2): string {
  const dim = m.size + d.margin * 2;
  let path = '';
  for (let y = 0; y < m.size; y++) {
    let x = 0;
    while (x < m.size) {
      if (!m.get(x, y)) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < m.size && m.get(x + run, y)) run++;
      path += `M${x + d.margin} ${y + d.margin}h${run}v1h-${run}z`;
      x += run;
    }
  }
  let logo = '';
  if (logoDataUrl) {
    const s = dim * logoScale;
    const o = (dim - s) / 2;
    const pad = s * 0.08;
    logo =
      `<rect x="${o - pad}" y="${o - pad}" width="${s + 2 * pad}" height="${s + 2 * pad}" fill="${d.background}"/>` +
      `<image href="${logoDataUrl}" x="${o}" y="${o}" width="${s}" height="${s}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim * 10}" height="${dim * 10}" shape-rendering="crispEdges">` +
    `<rect width="${dim}" height="${dim}" fill="${d.background}"/>` +
    `<path d="${path}" fill="${d.foreground}"/>${logo}</svg>\n`
  );
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function drawToContext(c: Ctx2D, m: QrMatrix, d: QrDesign, px: number): void {
  const dim = m.size + d.margin * 2;
  const unit = px / dim;
  c.fillStyle = d.background;
  c.fillRect(0, 0, px, px);
  c.fillStyle = d.foreground;
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; x++) {
      if (!m.get(x, y)) continue;
      // Integer-aligned edges avoid hairline gaps between modules.
      const x0 = Math.round((x + d.margin) * unit);
      const y0 = Math.round((y + d.margin) * unit);
      const x1 = Math.round((x + d.margin + 1) * unit);
      const y1 = Math.round((y + d.margin + 1) * unit);
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
  if (d.logo) {
    const s = px * (d.logoScale ?? 0.2);
    const o = (px - s) / 2;
    const pad = s * 0.08;
    c.fillStyle = d.background;
    c.fillRect(o - pad, o - pad, s + 2 * pad, s + 2 * pad);
    const ratio = d.logo.width / d.logo.height;
    const lw = ratio >= 1 ? s : s * ratio;
    const lh = ratio >= 1 ? s / ratio : s;
    c.drawImage(d.logo, o + (s - lw) / 2, o + (s - lh) / 2, lw, lh);
  }
}

/** Render to an OffscreenCanvas at an integer module size (crisp) close to the requested size. */
export function renderCanvas(m: QrMatrix, d: QrDesign): OffscreenCanvas {
  const dim = m.size + d.margin * 2;
  const unit = Math.max(1, Math.round(d.size / dim));
  const px = unit * dim;
  const canvas = new OffscreenCanvas(px, px);
  const c = canvas.getContext('2d');
  if (!c) throw new ConversionError('resource_limit', 'Could not allocate a canvas.');
  drawToContext(c, m, d, px);
  return canvas;
}

/** Decode the rendered design with jsQR (no inversion) and confirm it round-trips exactly. */
export function validateRender(canvas: OffscreenCanvas, expected: string): boolean {
  const c = canvas.getContext('2d');
  if (!c) return false;
  const { data, width, height } = c.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
  return result?.data === expected;
}

export async function renderPdf(m: QrMatrix, d: Pick<QrDesign, 'margin' | 'foreground' | 'background'>, sizeMm = 60): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setProducer('FileLynx');
  const pt = (sizeMm / 25.4) * 72;
  const page = doc.addPage([pt, pt]);
  const dim = m.size + d.margin * 2;
  const u = pt / dim;
  const toRgb = (hex: string) => {
    const [r, g, b] = hexToRgb(hex);
    return rgb(r / 255, g / 255, b / 255);
  };
  page.drawRectangle({ x: 0, y: 0, width: pt, height: pt, color: toRgb(d.background) });
  const fg = toRgb(d.foreground);
  for (let y = 0; y < m.size; y++) {
    let x = 0;
    while (x < m.size) {
      if (!m.get(x, y)) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < m.size && m.get(x + run, y)) run++;
      page.drawRectangle({ x: (x + d.margin) * u, y: pt - (y + d.margin + 1) * u, width: run * u, height: u, color: fg });
      x += run;
    }
  }
  return doc.save();
}

/* ---------------- decoding ---------------- */

export function decodeImageData(data: Uint8ClampedArray, width: number, height: number): string | null {
  return jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

export const qrDecodeAdapter: AdapterFn = async (_edge, inputs, options, ctx) => {
  QrDecodeOptionsSchema.parse(options);
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input image.');
  const decoded = await decodeImage(input, ctx);
  try {
    // Try a downscaled pass first (fast, and helps with noisy photos), then full size.
    const attempts = [1600, 4000];
    for (const maxDim of attempts) {
      const s = Math.min(1, maxDim / Math.max(decoded.width, decoded.height));
      const w = Math.max(1, Math.round(decoded.width * s));
      const h = Math.max(1, Math.round(decoded.height * s));
      const canvas = new OffscreenCanvas(w, h);
      const c = canvas.getContext('2d');
      if (!c) throw new ConversionError('resource_limit', 'Could not allocate a canvas.');
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, w, h);
      c.drawImage(decoded.source, 0, 0, w, h);
      const pixels = c.getImageData(0, 0, w, h).data;
      let text = decodeImageData(pixels, w, h);
      let format = 'qr';
      if (text === null) {
        // Not a QR code jsQR can find: try ZXing, which also reads EAN, UPC, Code 128,
        // Code 39, ITF, Data Matrix, PDF417, Aztec… Loaded only when needed.
        const { zxingDecode } = await import('./qr-art.js');
        const z = zxingDecode({ data: pixels, width: w, height: h });
        if (z) {
          text = z.text;
          format = z.format.toLowerCase().replace(/_/g, '-');
        }
      }
      if (text !== null) {
        return [
          {
            // The suffix names the symbology, e.g. -qr or -ean-13; the reader shows it.
            name: outputName(input.name, canonicalExtension('txt'), `-${format}`),
            formatId: 'txt',
            mime: 'text/plain',
            bytes: new TextEncoder().encode(text),
          },
        ];
      }
      if (s === 1) break;
    }
  } finally {
    decoded.close();
  }
  throw new ConversionError('no_qr_found', 'No QR code or barcode was found in this image.');
};
