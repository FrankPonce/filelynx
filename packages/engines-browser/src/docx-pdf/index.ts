/**
 * Word (DOCX) → PDF on the device. Reads the document (model.ts), fetches only the fonts it
 * uses (fonts.ts), lays it out like Word (layout.ts) and writes a PDF with real, selectable
 * text. No LibreOffice: the whole converter is a few hundred KB, fonts included.
 */
import { ConversionError, getLimits, outputName, zipExpandedSize } from '@filelynx/core';
import { PDFDocument, PDFString, rgb, beginText, endText, setFillingRgbColor, setFontAndSize, setTextMatrix, showText, pushGraphicsState, popGraphicsState, type PDFImage, type PDFName, type PDFPage, type PDFRef } from 'pdf-lib';
import type { AdapterFn, EngineContext } from '../types.js';
import { throwIfAborted } from '../types.js';
import { FontLibrary, embedFace, familyFor, glyphHex, type Face, type FontSource } from './fonts.js';
import { collectText, layoutDocument, type Op, type Page } from './layout.js';
import { readDocx, type DocModel } from './model.js';

/** Font files ship with the app (self-hosted, same origin); each is fetched only if used. */
const FONT_URLS = import.meta.glob('../../node_modules/@fontsource/{carlito,caladea,arimo,tinos,cousine}/files/*-{400,700}-{normal,italic}.woff', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const byFile = new Map(Object.entries(FONT_URLS).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]));

export const browserFonts: FontSource = async (file) => {
  const url = byFile.get(file);
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
};

function guard(bytes: Uint8Array): void {
  const limits = getLimits('office', 'desktop');
  if (bytes.length > limits.maxInputBytes) throw new ConversionError('file_too_large', `Documents are limited to ${limits.maxInputBytes / 1048576} MB in the browser.`);
  const expanded = zipExpandedSize(bytes);
  if (expanded === null) throw new ConversionError('corrupt_input', 'This DOCX file is damaged or incomplete.', 'Try re-saving it from Word or LibreOffice.');
  if (limits.maxExpandedBytes && expanded > limits.maxExpandedBytes) throw new ConversionError('resource_limit', 'This document expands to more data than the browser can safely handle.');
}

const color = (hex: string) => {
  const n = parseInt(/^[0-9a-f]{6}$/i.test(hex) ? hex : '000000', 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** PNG and JPEG embed directly; GIF, BMP, WebP and TIFF are redrawn as PNG where the browser can. */
async function embedImages(pdf: PDFDocument, model: DocModel, keys: Set<string>, warn: (m: string) => void): Promise<Map<string, PDFImage>> {
  const out = new Map<string, PDFImage>();
  let skipped = 0;
  for (const key of keys) {
    const img = model.images.get(key);
    if (!img) continue;
    const b = img.bytes;
    try {
      if (b[0] === 0x89 && b[1] === 0x50) out.set(key, await pdf.embedPng(b));
      else if (b[0] === 0xff && b[1] === 0xd8) out.set(key, await pdf.embedJpg(b));
      else {
        const png = await redrawAsPng(b, img.ext);
        if (png) out.set(key, await pdf.embedPng(png));
        else skipped++;
      }
    } catch {
      skipped++;
    }
  }
  if (skipped) warn(`${skipped} image${skipped === 1 ? ' is' : 's are'} in a format the browser cannot draw (such as EMF or WMF) and ${skipped === 1 ? 'is' : 'are'} left as an empty frame.`);
  return out;
}

async function redrawAsPng(bytes: Uint8Array, ext: string): Promise<Uint8Array | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  const type = ext === 'gif' ? 'image/gif' : ext === 'bmp' ? 'image/bmp' : ext === 'webp' ? 'image/webp' : ext === 'tif' || ext === 'tiff' ? 'image/tiff' : ext === 'svg' ? 'image/svg+xml' : '';
  if (!type) return null;
  try {
    const bmp = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer], { type }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

function draw(pdf: PDFDocument, p: PDFPage, page: Page, fontRefs: Map<Face, PDFRef>, images: Map<string, PDFImage>): void {
  const h = page.h;
  const names = new Map<Face, PDFName>();
  const fontName = (face: Face) => {
    let n = names.get(face);
    if (!n) {
      n = p.node.newFontDictionary('F', fontRefs.get(face)!);
      names.set(face, n);
    }
    return n;
  };
  const run = (op: Op) => {
    switch (op.k) {
      case 'glyphs': {
        const c = color(op.color);
        const { red, green, blue } = c as unknown as { red: number; green: number; blue: number };
        p.pushOperators(pushGraphicsState(), beginText(), setFillingRgbColor(red, green, blue), setFontAndSize(fontName(op.face), op.size), setTextMatrix(1, 0, 0, 1, op.x, h - op.y), showText(glyphHex(op.gids)), endText(), popGraphicsState());
        break;
      }
      case 'line':
        p.drawLine({ start: { x: op.x1, y: h - op.y1 }, end: { x: op.x2, y: h - op.y2 }, thickness: op.w, color: color(op.color) });
        break;
      case 'rect':
        p.drawRectangle({ x: op.x, y: h - op.y - op.h, width: op.w, height: op.h, color: color(op.fill) });
        break;
      case 'img': {
        const img = images.get(op.key);
        if (img) p.drawImage(img, { x: op.x, y: h - op.y - op.h, width: op.w, height: op.h });
        else p.drawRectangle({ x: op.x, y: h - op.y - op.h, width: op.w, height: op.h, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.5 });
        break;
      }
      case 'link': {
        if (!/^(https?:|mailto:)/i.test(op.url)) break;
        const annot = pdf.context.register(
          pdf.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: [op.x, h - op.y - op.h, op.x + op.w, h - op.y],
            Border: [0, 0, 0],
            A: { Type: 'Action', S: 'URI', URI: PDFString.of(op.url) },
          }),
        );
        p.node.addAnnot(annot);
        break;
      }
    }
  };
  page.under.forEach(run);
  page.ops.forEach(run);
  page.over.forEach(run);
}

export interface DocxPdfResult {
  bytes: Uint8Array;
  pages: number;
  warnings: string[];
}

/** The whole conversion, independent of the engine plumbing (used by tests with a file-system font source). */
export async function convertDocxToPdf(bytes: Uint8Array, source: FontSource, ctx: Pick<EngineContext, 'progress' | 'signal'>): Promise<DocxPdfResult> {
  let model: DocModel;
  try {
    model = readDocx(bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt|password/i.test(msg)) throw new ConversionError('encrypted', 'This document is password-protected.', 'Remove the password in Word, then try again.');
    throw new ConversionError('corrupt_input', 'This Word document could not be read.', 'Try re-saving it as .docx from Word or LibreOffice.');
  }
  throwIfAborted(ctx.signal);
  ctx.progress(0.15, 'Loading fonts');
  const fonts = new FontLibrary(source);
  for (const t of collectText(model).values()) await fonts.prepare(t.family, t.bold, t.italic, t.text);
  if (!fonts.base('arimo', false, false) && !fonts.base('carlito', false, false) && !fonts.base('tinos', false, false)) {
    // Make sure at least one font loaded; without fonts there is nothing to draw with.
    await fonts.prepare('arimo', false, false, 'a');
  }
  throwIfAborted(ctx.signal);
  ctx.progress(0.4, 'Laying out pages');
  const missing = new Set<string>();
  const pages = layoutDocument({ fonts, model, missing, field: () => '1' });
  throwIfAborted(ctx.signal);
  ctx.progress(0.7, 'Writing the PDF');

  const pdf = await PDFDocument.create();
  pdf.setProducer('FileLynx (on-device)');
  pdf.setCreator('FileLynx');
  if (model.title) pdf.setTitle(model.title);
  const faces = new Set<Face>();
  const imageKeys = new Set<string>();
  for (const pg of pages) for (const list of [pg.under, pg.ops, pg.over]) for (const op of list) {
    if (op.k === 'glyphs') faces.add(op.face);
    else if (op.k === 'img') imageKeys.add(op.key);
  }
  const fontRefs = new Map<Face, PDFRef>();
  let n = 0;
  for (const face of faces) {
    const tag = String.fromCharCode(...[...(n++).toString(26).padStart(6, '0')].map((c) => 65 + parseInt(c, 26)));
    fontRefs.set(face, embedFace(pdf, face, tag));
  }
  const warnings: string[] = [];
  const images = await embedImages(pdf, model, imageKeys, (m) => warnings.push(m));
  for (const pg of pages) draw(pdf, pdf.addPage([pg.w, pg.h]), pg, fontRefs, images);
  const out = await pdf.save({ useObjectStreams: true });

  // Honest notes about what could not be reproduced exactly.
  const substituted = [...model.fonts].filter((f) => !familyFor(f).exact);
  if (substituted.length) warnings.push(`Fonts replaced with similar open fonts: ${substituted.slice(0, 4).join(', ')}${substituted.length > 4 ? '…' : ''}. Line breaks can differ slightly from Word.`);
  if (missing.size) warnings.push(`${missing.size} character${missing.size === 1 ? '' : 's'} could not be drawn (${[...missing].slice(0, 8).join(' ')}): the fonts here do not include ${missing.size === 1 ? 'it' : 'them'}.`);
  warnings.push(...model.warnings);
  return { bytes: out, pages: pages.length, warnings };
}

export const docxPdfAdapter: AdapterFn = async (edge, inputs, _options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  guard(input.bytes);
  ctx.progress(0.05, 'Reading the document');
  const r = await convertDocxToPdf(input.bytes, browserFonts, ctx);
  for (const w of r.warnings) ctx.warn(w);
  return [{ name: outputName(input.name, edge.to), formatId: 'pdf', mime: 'application/pdf', bytes: r.bytes, pages: r.pages }];
};
