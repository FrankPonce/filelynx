/**
 * PDF structure operations with pdf-lib (worker-safe, pure JS):
 * merge, split, extract, delete, rotate, images -> PDF.
 */
import {
  ConversionError,
  ImagePdfOptionsSchema,
  PdfRotateOptionsSchema,
  PdfPagesOptionsSchema,
  PdfSplitOptionsSchema,
  PdfCompressOptionsSchema,
  PdfWatermarkOptionsSchema,
  PdfMetadataOptionsSchema,
  PdfSignOptionsSchema,
  PdfPageNumbersOptionsSchema,
  PdfCropOptionsSchema,
  getLimits,
  outputName,
  parsePageRanges,
  parseSplitGroups,
  readJpegOrientation,
  stripExtension,
  sanitizeFilename,
  parseJpeg,
} from '@filelynx/core';
import { PDFDocument, degrees, type PDFPage } from 'pdf-lib';
import { decodeImage, encodeCanvas, render } from './raster.js';
import type { AdapterFn, EngineContext, EngineInput, EngineOutput } from './types.js';
import { addPageNumbers, canvasRecoder, compressImages, cropPages, placeSignature, setMetadata, watermark } from './pdf-edit.js';
import { throwIfAborted } from './types.js';

export async function loadPdf(input: EngineInput): Promise<PDFDocument> {
  const limits = getLimits('pdf', 'desktop');
  if (input.bytes.length > limits.maxInputBytes) {
    throw new ConversionError('file_too_large', `“${sanitizeFilename(input.name)}” is larger than the ${limits.maxInputBytes / 1048576} MB in-browser PDF limit.`);
  }
  let doc: PDFDocument;
  let pages: number;
  try {
    doc = await PDFDocument.load(input.bytes, { ignoreEncryption: false, updateMetadata: false });
    // pdf-lib parses leniently; touching the page tree proves the structure is usable.
    pages = doc.getPageCount();
    doc.getPages();
  } catch (err) {
    const name = err instanceof Error ? err.name + err.message : String(err);
    if (/encrypt/i.test(name)) {
      throw new ConversionError('encrypted', `“${sanitizeFilename(input.name)}” is password-protected or encrypted.`);
    }
    throw new ConversionError('corrupt_input', `“${sanitizeFilename(input.name)}” could not be read as a PDF.`);
  }
  if (pages === 0) throw new ConversionError('corrupt_input', `“${sanitizeFilename(input.name)}” has no pages.`);
  if (limits.maxPages && pages > limits.maxPages) {
    throw new ConversionError('file_too_large', `“${sanitizeFilename(input.name)}” has ${pages} pages; the in-browser limit is ${limits.maxPages}.`);
  }
  return doc;
}

async function save(doc: PDFDocument, name: string, opts: { stamp?: boolean } = {}): Promise<EngineOutput> {
  // The metadata editor writes exactly what the user chose; every other action stamps the producer.
  if (opts.stamp !== false) {
    doc.setProducer('FileLynx');
    doc.setCreator('FileLynx (filelynx.app)');
  }
  const bytes = await doc.save({ useObjectStreams: true });
  // Independent re-parse: proves the output loads and reports its real page count.
  const check = await PDFDocument.load(bytes);
  return { name, formatId: 'pdf', mime: 'application/pdf', bytes, pages: check.getPageCount() };
}

async function copyInto(target: PDFDocument, src: PDFDocument, indices: number[]): Promise<PDFPage[]> {
  const pages = await target.copyPages(src, indices);
  pages.forEach((p) => target.addPage(p));
  return pages;
}

function pagesOrThrow(spec: string, total: number): number[] {
  const r = parsePageRanges(spec, total);
  if (!r.ok) throw new ConversionError('invalid_options', r.error);
  return r.pages;
}

export const pdfLibAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const first = inputs[0];
  if (!first) throw new ConversionError('invalid_options', 'No input file.');
  const stem = stripExtension(sanitizeFilename(first.name));

  switch (edge.action) {
    case 'pdf.merge': {
      if (inputs.length < 2) throw new ConversionError('invalid_options', 'Add at least two PDFs to merge.');
      const out = await PDFDocument.create();
      let total = 0;
      for (const [i, input] of inputs.entries()) {
        throwIfAborted(ctx.signal);
        ctx.progress(i / inputs.length, `Adding ${sanitizeFilename(input.name)}`);
        const src = await loadPdf(input);
        total += src.getPageCount();
        const limit = getLimits('pdf', 'desktop').maxPages ?? Infinity;
        if (total > limit) throw new ConversionError('file_too_large', `The merged document would exceed ${limit} pages.`);
        await copyInto(out, src, src.getPageIndices());
      }
      ctx.progress(1, 'Saving');
      return [await save(out, 'merged.pdf')];
    }
    case 'pdf.split': {
      const o = PdfSplitOptionsSchema.parse(options);
      const src = await loadPdf(first);
      const total = src.getPageCount();
      let groups: number[][];
      if (o.mode === 'every-page') groups = src.getPageIndices().map((i) => [i]);
      else {
        const r = parseSplitGroups(o.ranges, total);
        if (!r.ok) throw new ConversionError('invalid_options', r.error);
        groups = r.groups;
      }
      const outputs: EngineOutput[] = [];
      for (const [i, group] of groups.entries()) {
        throwIfAborted(ctx.signal);
        ctx.progress(i / groups.length, `Writing part ${i + 1} of ${groups.length}`);
        const doc = await PDFDocument.create();
        await copyInto(doc, src, group);
        const label =
          group.length === 1 ? `p${(group[0] ?? 0) + 1}` : `p${(group[0] ?? 0) + 1}-${(group[group.length - 1] ?? 0) + 1}`;
        outputs.push(await save(doc, `${stem}-${label}.pdf`));
      }
      return outputs;
    }
    case 'pdf.extract':
    case 'pdf.delete': {
      const o = PdfPagesOptionsSchema.parse(options);
      const src = await loadPdf(first);
      const total = src.getPageCount();
      const selected = pagesOrThrow(o.pages, total);
      let keep = selected;
      if (edge.action === 'pdf.delete') {
        const drop = new Set(selected);
        keep = src.getPageIndices().filter((i) => !drop.has(i));
        if (keep.length === 0) throw new ConversionError('invalid_options', 'You cannot delete every page.');
      }
      const doc = await PDFDocument.create();
      await copyInto(doc, src, keep);
      return [await save(doc, outputName(first.name, 'pdf', edge.action === 'pdf.delete' ? '-edited' : '-extract'))];
    }
    case 'pdf.rotate': {
      const o = PdfRotateOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      const targets = pagesOrThrow(o.pages, doc.getPageCount());
      for (const i of targets) {
        const page = doc.getPage(i);
        page.setRotation(degrees((page.getRotation().angle + o.angle) % 360));
      }
      return [await save(doc, outputName(first.name, 'pdf', '-rotated'))];
    }
    case 'pdf.compress': {
      const o = PdfCompressOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      ctx.progress(0, 'Re-encoding photos');
      const report = await compressImages(doc, o.level, canvasRecoder, (r) => ctx.progress(r * 0.9, 'Re-encoding photos'), ctx.signal);
      const out = await save(doc, outputName(first.name, 'pdf', '-compressed'));
      if (out.bytes.length >= first.bytes.length * 0.97) {
        ctx.warn(
          report.images === 0
            ? 'This PDF has no photos to compress; its size comes from text, fonts or vector graphics, which are kept as they are. Your original is unchanged.'
            : 'This PDF is already compact: re-encoding its images would not make it meaningfully smaller. Your original is unchanged.',
        );
        return [{ ...out, bytes: first.bytes, pages: doc.getPageCount() }];
      }
      if (report.skipped) ctx.warn(`${report.recoded} of ${report.images} images were re-encoded; the others were already small or use a colour format kept as is.`);
      return [out];
    }
    case 'pdf.watermark': {
      const o = PdfWatermarkOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      await watermark(doc, o, pagesOrThrow(o.pages, doc.getPageCount()));
      return [await save(doc, outputName(first.name, 'pdf', '-watermarked'))];
    }
    case 'pdf.metadata': {
      const o = PdfMetadataOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      for (const w of setMetadata(doc, o)) ctx.warn(w);
      return [await save(doc, outputName(first.name, 'pdf', o.clearAll ? '-clean' : ''), { stamp: false })];
    }
    case 'pdf.page-numbers': {
      const o = PdfPageNumbersOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      await addPageNumbers(doc, o, pagesOrThrow(o.pages, doc.getPageCount()));
      return [await save(doc, outputName(first.name, 'pdf', '-numbered'))];
    }
    case 'pdf.crop': {
      const o = PdfCropOptionsSchema.parse(options);
      if (!o.top && !o.right && !o.bottom && !o.left) throw new ConversionError('invalid_options', 'Choose how much to crop from at least one side.');
      const doc = await loadPdf(first);
      cropPages(doc, o, pagesOrThrow(o.pages, doc.getPageCount()));
      return [await save(doc, outputName(first.name, 'pdf', '-cropped'))];
    }
    case 'pdf.sign': {
      const o = PdfSignOptionsSchema.parse(options);
      const doc = await loadPdf(first);
      await placeSignature(doc, o);
      return [await save(doc, outputName(first.name, 'pdf', '-signed'))];
    }
    default:
      throw new ConversionError('unsupported_format', `Unsupported PDF action ${edge.action}.`);
  }
};

const PT_PER_MM = 72 / 25.4;
const PAGE_SIZES: Record<'a4' | 'letter', [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** Images -> PDF. JPEG/PNG are embedded as-is (no re-compression) unless EXIF orientation needs applying. */
export const imagePdfAdapter: AdapterFn = async (_edge, inputs, options, ctx) => {
  const o = ImagePdfOptionsSchema.parse(options);
  if (inputs.length === 0) throw new ConversionError('invalid_options', 'Add at least one image.');
  const doc = await PDFDocument.create();
  for (const [i, input] of inputs.entries()) {
    throwIfAborted(ctx.signal);
    ctx.progress(i / inputs.length, `Adding ${sanitizeFilename(input.name)}`);
    const image = await embedImage(doc, input, ctx);
    const iw = image.width * 0.75; // CSS px at 96 dpi -> PDF points
    const ih = image.height * 0.75;
    let pw: number;
    let ph: number;
    if (o.pageSize === 'fit') {
      const m = o.marginMm * PT_PER_MM;
      pw = iw + 2 * m;
      ph = ih + 2 * m;
    } else {
      const [a, b] = PAGE_SIZES[o.pageSize];
      const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && iw > ih);
      [pw, ph] = landscape ? [b, a] : [a, b];
    }
    const margin = o.marginMm * PT_PER_MM;
    const page = doc.addPage([pw, ph]);
    const maxW = pw - 2 * margin;
    const maxH = ph - 2 * margin;
    const s = Math.min(maxW / iw, maxH / ih, o.pageSize === 'fit' ? 1 : Infinity);
    const w = iw * s;
    const h = ih * s;
    page.drawImage(image.embedded, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  ctx.progress(1, 'Saving');
  const name = inputs.length === 1 ? outputName(inputs[0]!.name, 'pdf') : 'images.pdf';
  return [await save(doc, name)];
};

async function embedImage(doc: PDFDocument, input: EngineInput, ctx: EngineContext) {
  try {
    if (input.formatId === 'jpeg' && readJpegOrientation(input.bytes) === 1 && (parseJpeg(input.bytes)?.components ?? 3) !== 4) {
      const embedded = await doc.embedJpg(input.bytes);
      return { embedded, width: embedded.width, height: embedded.height };
    }
    if (input.formatId === 'png') {
      const embedded = await doc.embedPng(input.bytes);
      return { embedded, width: embedded.width, height: embedded.height };
    }
  } catch {
    // Fall through to re-encoding via the raster engine (e.g. unusual PNG variants).
  }
  const decoded = await decodeImage(input, ctx);
  try {
    const canvas = render(decoded, { resize: 'none', percent: 100, rotate: 0, flipH: false, flipV: false }, null);
    const png = await encodeCanvas(canvas, 'png', 1);
    const embedded = await doc.embedPng(png);
    return { embedded, width: embedded.width, height: embedded.height };
  } finally {
    decoded.close();
  }
}
