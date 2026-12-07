/**
 * PDF editing operations on a loaded pdf-lib document: compress embedded photos,
 * watermark, metadata and visual signatures. DOM-free: image re-encoding is injected
 * (OffscreenCanvas in the worker, a stub in Node tests).
 */
import { ConversionError, type PdfCropOptions, type PdfMetadataOptions, type PdfPageNumbersOptions, type PdfSignOptions, type PdfWatermarkOptions } from '@filelynx/core';
import {
  PDFArray,
  type PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  rgb,
  type PDFPage,
} from 'pdf-lib';

// ---------------------------------------------------------------------------
// Compress

export type CompressLevel = 'balanced' | 'strong' | 'extreme';
export const COMPRESS_LEVELS: Record<CompressLevel, { dpi: number; quality: number; recodeRaw: boolean }> = {
  balanced: { dpi: 150, quality: 0.75, recodeRaw: false },
  strong: { dpi: 110, quality: 0.6, recodeRaw: true },
  extreme: { dpi: 72, quality: 0.45, recodeRaw: true },
};

export type RecodeSource = { kind: 'jpeg'; bytes: Uint8Array; width: number; height: number } | { kind: 'raw'; pixels: Uint8Array; width: number; height: number; channels: 1 | 3 };
/** Re-encodes an image as JPEG at most maxSide pixels on its long side. Returns null if it cannot. */
export type Recoder = (src: RecodeSource, target: { maxSide: number; quality: number }) => Promise<{ bytes: Uint8Array; width: number; height: number } | null>;

export interface CompressReport {
  images: number;
  recoded: number;
  skipped: number;
}

function colourChannels(doc: PDFDocument, cs: unknown): 1 | 3 | null {
  if (cs instanceof PDFName) return cs === PDFName.of('DeviceRGB') ? 3 : cs === PDFName.of('DeviceGray') ? 1 : null;
  if (cs instanceof PDFArray && cs.size() === 2 && cs.get(0) === PDFName.of('ICCBased')) {
    const ref = cs.get(1);
    const stream = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
    const n = stream instanceof PDFRawStream ? stream.dict.get(PDFName.of('N')) : null;
    if (n instanceof PDFNumber) return n.asNumber() === 3 ? 3 : n.asNumber() === 1 ? 1 : null;
  }
  return null;
}

/** Re-encode embedded photos. Text, fonts and vectors are never touched. */
export async function compressImages(doc: PDFDocument, level: CompressLevel, recode: Recoder, onProgress?: (r: number) => void, signal?: AbortSignal): Promise<CompressReport> {
  const cfg = COMPRESS_LEVELS[level];
  // Cap image resolution relative to the largest page: no image needs more pixels than
  // the page at the target dpi.
  const maxPagePt = Math.max(...doc.getPages().map((p) => Math.max(p.getWidth(), p.getHeight())));
  const maxSide = Math.max(256, Math.ceil((maxPagePt / 72) * cfg.dpi));
  const images = doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) as Array<[PDFRef, PDFRawStream]>;
  const report: CompressReport = { images: images.length, recoded: 0, skipped: 0 };
  let done = 0;
  for (const [ref, stream] of images) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    onProgress?.(done++ / Math.max(1, images.length));
    const d = stream.dict;
    const num = (k: string) => {
      const v = d.get(PDFName.of(k));
      return v instanceof PDFNumber ? v.asNumber() : NaN;
    };
    const width = num('Width');
    const height = num('Height');
    const bpc = num('BitsPerComponent');
    const filter = d.get(PDFName.of('Filter'));
    const filterName = filter instanceof PDFName ? filter : filter instanceof PDFArray && filter.size() === 1 ? filter.get(0) : null;
    const channels = colourChannels(doc, d.get(PDFName.of('ColorSpace')));
    // Anything unusual is left exactly as it is.
    if (!channels || bpc !== 8 || !(width > 0) || !(height > 0) || d.has(PDFName.of('ImageMask')) || d.has(PDFName.of('Mask')) || d.has(PDFName.of('Decode'))) {
      report.skipped++;
      continue;
    }
    let src: RecodeSource | null = null;
    if (filterName === PDFName.of('DCTDecode')) src = { kind: 'jpeg', bytes: stream.contents, width, height };
    else if (filterName === PDFName.of('FlateDecode') && cfg.recodeRaw && !d.has(PDFName.of('DecodeParms')) && width * height >= 250_000) {
      const pixels = decodePDFRawStream(stream).decode();
      if (pixels.length === width * height * channels) src = { kind: 'raw', pixels, width, height, channels };
    }
    if (!src) {
      report.skipped++;
      continue;
    }
    const out = await recode(src, { maxSide, quality: cfg.quality });
    // Keep the original unless the new version is meaningfully smaller.
    if (!out || out.bytes.length >= stream.contents.length * 0.9) {
      report.skipped++;
      continue;
    }
    const nd = d.clone(doc.context);
    nd.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
    nd.set(PDFName.of('Width'), PDFNumber.of(out.width));
    nd.set(PDFName.of('Height'), PDFNumber.of(out.height));
    nd.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
    nd.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
    nd.set(PDFName.of('Length'), PDFNumber.of(out.bytes.length));
    nd.delete(PDFName.of('DecodeParms'));
    doc.context.assign(ref, PDFRawStream.of(nd, out.bytes));
    report.recoded++;
  }
  onProgress?.(1);
  return report;
}

/** Worker/browser recoder: createImageBitmap + OffscreenCanvas, high-quality downscale, JPEG out. */
export const canvasRecoder: Recoder = async (src, target) => {
  if (typeof OffscreenCanvas === 'undefined') return null;
  let bitmap: ImageBitmap | ImageData;
  if (src.kind === 'jpeg') {
    try {
      bitmap = await createImageBitmap(new Blob([src.bytes.slice().buffer as ArrayBuffer], { type: 'image/jpeg' }));
    } catch {
      return null; // e.g. CMYK JPEG the browser cannot decode: keep the original
    }
  } else {
    const rgba = new Uint8ClampedArray(src.width * src.height * 4);
    for (let i = 0, j = 0; i < src.width * src.height; i++) {
      if (src.channels === 3) {
        rgba[i * 4] = src.pixels[j++]!;
        rgba[i * 4 + 1] = src.pixels[j++]!;
        rgba[i * 4 + 2] = src.pixels[j++]!;
      } else {
        const g = src.pixels[j++]!;
        rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g;
      }
      rgba[i * 4 + 3] = 255;
    }
    bitmap = new ImageData(rgba, src.width, src.height);
  }
  const scale = Math.min(1, target.maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  if (bitmap instanceof ImageData) {
    const full = new OffscreenCanvas(src.width, src.height);
    full.getContext('2d')!.putImageData(bitmap, 0, 0);
    ctx.drawImage(full, 0, 0, w, h);
  } else {
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: target.quality });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: w, height: h };
};

// ---------------------------------------------------------------------------
// Watermark

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export async function watermark(doc: PDFDocument, o: PdfWatermarkOptions, pages: number[]): Promise<void> {
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  try {
    font.encodeText(o.text);
  } catch {
    throw new ConversionError('invalid_options', 'Watermark text can use Western European characters only for now.', 'Use letters, numbers and common punctuation (no emoji or non-Latin scripts).');
  }
  const color = hexToRgb(o.color);
  const tw = font.widthOfTextAtSize(o.text, o.size);
  const th = font.heightAtSize(o.size, { descender: false });
  for (const i of pages) {
    const page = doc.getPage(i);
    const box = page.getMediaBox();
    // Compensate for the page's /Rotate so the watermark looks the same on every page.
    const angle = o.angle + page.getRotation().angle;
    const a = (angle * Math.PI) / 180;
    const drawCentred = (cx: number, cy: number) => {
      // pdf-lib rotates around the text origin (baseline, left); offset so the text centre lands on (cx, cy).
      const x = cx - (tw / 2) * Math.cos(a) + (th / 2) * Math.sin(a);
      const y = cy - (tw / 2) * Math.sin(a) - (th / 2) * Math.cos(a);
      page.drawText(o.text, { x, y, size: o.size, font, color, opacity: o.opacity, rotate: degrees(angle) });
    };
    if (o.layout === 'center') drawCentred(box.x + box.width / 2, box.y + box.height / 2);
    else {
      const stepX = tw + o.size * 2;
      const stepY = o.size * 4;
      const diag = Math.hypot(box.width, box.height);
      for (let gy = -diag; gy <= diag; gy += stepY)
        for (let gx = -diag; gx <= diag; gx += stepX) {
          const offset = (Math.round(gy / stepY) % 2) * (stepX / 2);
          const cx = box.x + box.width / 2 + gx + offset;
          const cy = box.y + box.height / 2 + gy;
          if (cx < box.x - tw || cx > box.x + box.width + tw || cy < box.y - tw || cy > box.y + box.height + tw) continue;
          drawCentred(cx, cy);
        }
    }
  }
}

// ---------------------------------------------------------------------------
// Metadata

const META_KEYS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'] as const;

function infoDict(doc: PDFDocument): PDFDict {
  return (doc as unknown as { getInfoDict(): PDFDict }).getInfoDict();
}

export interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  created: string | null;
  modified: string | null;
  pages: number;
  version: string | null;
  hasXmp: boolean;
}

export async function readPdfMetadata(bytes: Uint8Array): Promise<PdfMetadataInfo> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
  return {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
    created: doc.getCreationDate()?.toISOString() ?? null,
    modified: doc.getModificationDate()?.toISOString() ?? null,
    pages: doc.getPageCount(),
    version: /%PDF-(\d\.\d)/.exec(head)?.[1] ?? null,
    hasXmp: doc.catalog.has(PDFName.of('Metadata')),
  };
}

/** Returns warnings to show the user. */
export function setMetadata(doc: PDFDocument, o: PdfMetadataOptions): string[] {
  const info = infoDict(doc);
  const hadXmp = doc.catalog.has(PDFName.of('Metadata'));
  // The XMP copy would contradict (or keep) what the user changed, so it always goes.
  doc.catalog.delete(PDFName.of('Metadata'));
  if (o.clearAll) {
    for (const key of info.keys()) info.delete(key);
    return [];
  }
  const values: Record<(typeof META_KEYS)[number], string> = { Title: o.title, Author: o.author, Subject: o.subject, Keywords: o.keywords, Creator: o.creator, Producer: o.producer };
  for (const k of META_KEYS) {
    const v = values[k].trim();
    if (v) info.set(PDFName.of(k), PDFHexString.fromText(v));
    else info.delete(PDFName.of(k));
  }
  doc.setModificationDate(new Date());
  return hadXmp ? ['The document’s XMP metadata was removed so it cannot contradict your changes.'] : [];
}

// ---------------------------------------------------------------------------
// Visual signature

export function decodePngDataUrl(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Place the signature where the user put it on the page *as displayed* (respecting /Rotate). */
export async function placeSignature(doc: PDFDocument, o: PdfSignOptions): Promise<void> {
  let img;
  try {
    img = await doc.embedPng(decodePngDataUrl(o.image));
  } catch {
    throw new ConversionError('invalid_options', 'The signature image could not be read.', 'Draw, type or upload the signature again.');
  }
  const total = doc.getPageCount();
  for (const p of o.placements) {
    if (p.page > total) throw new ConversionError('invalid_options', `Page ${p.page} does not exist — this document has ${total} pages.`);
    const page: PDFPage = doc.getPage(p.page - 1);
    const { x: x0, y: y0, width: W, height: H } = page.getMediaBox();
    const r = ((page.getRotation().angle % 360) + 360) % 360;
    const [VW, VH] = r % 180 === 0 ? [W, H] : [H, W];
    const left = p.x * VW;
    const top = p.y * VH;
    const sw = p.width * VW;
    const sh = (sw * img.height) / img.width;
    // Visual box → user space, rotating the image so it reads upright.
    const placement =
      r === 90
        ? { x: x0 + top + sh, y: y0 + left, rotate: 90 }
        : r === 180
          ? { x: x0 + W - left, y: y0 + top + sh, rotate: 180 }
          : r === 270
            ? { x: x0 + W - top - sh, y: y0 + H - left, rotate: 270 }
            : { x: x0 + left, y: y0 + H - top - sh, rotate: 0 };
    page.drawImage(img, { x: placement.x, y: placement.y, width: sw, height: sh, rotate: degrees(placement.rotate) });
  }
}

// ---------------------------------------------------------------------------
// Page numbers

const PT_PER_MM = 72 / 25.4;

export function pageLabel(format: PdfPageNumbersOptions['format'], n: number, total: number): string {
  switch (format) {
    case 'n-of-total':
      return `${n} / ${total}`;
    case 'page-n':
      return `Page ${n}`;
    case 'page-n-of-total':
      return `Page ${n} of ${total}`;
    default:
      return String(n);
  }
}

/** Numbers are placed on the page as displayed (respecting /Rotate), so they always read upright. */
export async function addPageNumbers(doc: PDFDocument, o: PdfPageNumbersOptions, pages: number[]): Promise<void> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const total = doc.getPageCount();
  const last = o.start + total - 1;
  for (const i of pages) {
    if (o.skipFirst && i === 0) continue;
    const page = doc.getPage(i);
    const text = pageLabel(o.format, o.start + i, last);
    const tw = font.widthOfTextAtSize(text, o.size);
    const th = font.heightAtSize(o.size, { descender: false });
    const { x: x0, y: y0, width: W, height: H } = page.getCropBox();
    const r = ((page.getRotation().angle % 360) + 360) % 360;
    const [VW, VH] = r % 180 === 0 ? [W, H] : [H, W];
    const m = o.marginMm * PT_PER_MM;
    const [vy, va] = o.position.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right'];
    // Position in the displayed page (origin top-left), then mapped into page space.
    const vx = va === 'left' ? m : va === 'right' ? VW - m - tw : (VW - tw) / 2;
    const vyTop = vy === 'top' ? m : VH - m - th; // top of the text box
    const baseVy = vyTop + th; // baseline, measured from the top
    const map = (X: number, Y: number) =>
      r === 90 ? { x: x0 + Y, y: y0 + X, rotate: 90 } : r === 180 ? { x: x0 + W - X, y: y0 + Y, rotate: 180 } : r === 270 ? { x: x0 + W - Y, y: y0 + H - X, rotate: 270 } : { x: x0 + X, y: y0 + H - Y, rotate: 0 };
    const p = map(vx, baseVy);
    page.drawText(text, { x: p.x, y: p.y, size: o.size, font, color: rgb(0.1, 0.1, 0.1), rotate: degrees(p.rotate) });
  }
}

// ---------------------------------------------------------------------------
// Crop

/** Set the CropBox, trimming the given millimetres from each displayed side. Nothing is deleted. */
export function cropPages(doc: PDFDocument, o: PdfCropOptions, pages: number[]): void {
  for (const i of pages) {
    const page = doc.getPage(i);
    const { x, y, width: W, height: H } = page.getCropBox();
    const r = ((page.getRotation().angle % 360) + 360) % 360;
    const mm = (v: number) => v * PT_PER_MM;
    // Displayed sides → page-space sides (left, bottom, right, top in page coordinates).
    const [L, B, R, T] =
      r === 90 ? [mm(o.top), mm(o.left), mm(o.bottom), mm(o.right)] : r === 180 ? [mm(o.right), mm(o.top), mm(o.left), mm(o.bottom)] : r === 270 ? [mm(o.bottom), mm(o.right), mm(o.top), mm(o.left)] : [mm(o.left), mm(o.bottom), mm(o.right), mm(o.top)];
    const w = W - L - R;
    const h = H - B - T;
    if (w < 36 || h < 36) throw new ConversionError('invalid_options', `The crop leaves less than 1.3 cm of page ${i + 1}.`, 'Use smaller crop margins.');
    page.setCropBox(x + L, y + B, w, h);
  }
}
