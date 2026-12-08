/**
 * PDF rendering and text extraction with PDF.js (main thread; PDF.js parses in its own worker).
 * Scripting, XFA and remote resources are never enabled.
 */
import {
  ConversionError,
  PdfRenderOptionsSchema,
  PdfTextOptionsSchema,
  canonicalExtension,
  canonicalMime,
  getLimits,
  parsePageRanges,
  sanitizeFilename,
  stripExtension,
} from '@filelynx/core';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { documentToMarkdown, toLines, type Line, type TextRun } from './pdf-markdown.js';
import { encodeCanvas } from './raster.js';
import type { AdapterFn, EngineInput, EngineOutput } from './types.js';
import { throwIfAborted } from './types.js';

export interface PdfJsConfig {
  /** Base URL (same origin) where pdfjs-dist standard_fonts/, cmaps/ and wasm/ are served. */
  assetBase: string;
}

let config: PdfJsConfig = { assetBase: '/vendor/pdfjs/' };
export function configurePdfJs(next: PdfJsConfig): void {
  config = next;
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
  pdfjsPromise ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  })();
  return pdfjsPromise;
}

export async function openPdf(input: EngineInput): Promise<PDFDocumentProxy> {
  const pdfjs = await getPdfJs();
  const limits = getLimits('pdf', 'desktop');
  if (input.bytes.length > limits.maxInputBytes) {
    throw new ConversionError('file_too_large', `This PDF is larger than the ${limits.maxInputBytes / 1048576} MB in-browser limit.`);
  }
  const task = pdfjs.getDocument({
    data: input.bytes.slice(), // PDF.js transfers the buffer; keep the caller's copy intact
    enableXfa: false,
    useSystemFonts: false,
    standardFontDataUrl: `${config.assetBase}standard_fonts/`,
    cMapUrl: `${config.assetBase}cmaps/`,
    wasmUrl: `${config.assetBase}wasm/`,
    stopAtErrors: false,
  });
  try {
    const doc = await task.promise;
    if (limits.maxPages && doc.numPages > limits.maxPages) {
      await doc.loadingTask.destroy();
      throw new ConversionError('file_too_large', `This PDF has ${doc.numPages} pages; the in-browser limit is ${limits.maxPages}.`);
    }
    return doc;
  } catch (err) {
    if (err instanceof ConversionError) throw err;
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    if (name === 'PasswordException') {
      throw new ConversionError('encrypted', `“${sanitizeFilename(input.name)}” is password-protected.`);
    }
    throw new ConversionError('corrupt_input', `“${sanitizeFilename(input.name)}” could not be opened as a PDF.`);
  }
}

const MAX_PAGE_PIXELS = 40_000_000;

export const pdfRenderAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const o = PdfRenderOptionsSchema.parse(options);
  const doc = await openPdf(input);
  try {
    const sel = parsePageRanges(o.pages, doc.numPages);
    if (!sel.ok) throw new ConversionError('invalid_options', sel.error);
    const stem = stripExtension(sanitizeFilename(input.name));
    const outputs: EngineOutput[] = [];
    for (const [n, index] of sel.pages.entries()) {
      throwIfAborted(ctx.signal);
      ctx.progress(n / sel.pages.length, `Rendering page ${index + 1}`);
      const page = await doc.getPage(index + 1);
      let scale = o.dpi / 72;
      let viewport = page.getViewport({ scale });
      if (viewport.width * viewport.height > MAX_PAGE_PIXELS) {
        scale *= Math.sqrt(MAX_PAGE_PIXELS / (viewport.width * viewport.height));
        viewport = page.getViewport({ scale });
        ctx.warn(`Page ${index + 1} was rendered at a lower resolution to stay within memory limits.`);
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const task = page.render({ canvas, viewport, background: o.background });
      const onAbort = () => task.cancel();
      ctx.signal.addEventListener('abort', onAbort, { once: true });
      try {
        await task.promise;
      } finally {
        ctx.signal.removeEventListener('abort', onAbort);
      }
      throwIfAborted(ctx.signal);
      const off = new OffscreenCanvas(canvas.width, canvas.height);
      off.getContext('2d')?.drawImage(canvas, 0, 0);
      canvas.width = 0;
      canvas.height = 0;
      const bytes = await encodeCanvas(off, edge.to, o.quality);
      page.cleanup();
      const digits = String(doc.numPages).length;
      outputs.push({
        name: `${stem}-page-${String(index + 1).padStart(digits, '0')}.${canonicalExtension(edge.to)}`,
        formatId: edge.to,
        mime: canonicalMime(edge.to),
        bytes,
        width: off.width,
        height: off.height,
      });
    }
    return outputs;
  } finally {
    await doc.loadingTask.destroy();
  }
};

export const pdfTextAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const o = PdfTextOptionsSchema.parse(options);
  const doc = await openPdf(input);
  try {
    const parts: string[] = [];
    const empty: number[] = [];
    const markdown = edge.to === 'md';
    const mdPages: Line[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      throwIfAborted(ctx.signal);
      ctx.progress((i - 1) / doc.numPages, `Reading page ${i}`);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      if (markdown) {
        const runs: TextRun[] = [];
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const [a, b, c, d, x, y] = item.transform as number[];
          runs.push({ str: item.str, x: x!, y: y!, size: Math.hypot(c!, d!) || Math.hypot(a!, b!), hasEOL: item.hasEOL });
        }
        const lines = toLines(runs);
        if (!lines.length) empty.push(i);
        mdPages.push(lines);
        page.cleanup();
        continue;
      }
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str;
        if (item.hasEOL) text += '\n';
      }
      text = text.replace(/[ \t]+\n/g, '\n').trim();
      if (!text) empty.push(i);
      parts.push(o.pageSeparators ? `--- Page ${i} ---\n${text}` : text);
      page.cleanup();
    }
    if (empty.length === doc.numPages) {
      throw new ConversionError('no_text_found', 'No embedded text was found in this PDF.');
    }
    if (empty.length) {
      ctx.warn(`Page${empty.length === 1 ? '' : 's'} ${empty.join(', ')} had no embedded text — probably scanned images. OCR is not available yet.`);
    }
    if (markdown) {
      return [
        {
          name: `${stripExtension(sanitizeFilename(input.name))}.md`,
          formatId: 'md',
          mime: 'text/markdown',
          bytes: new TextEncoder().encode(documentToMarkdown(mdPages, o.pageSeparators)),
        },
      ];
    }
    return [
      {
        name: `${stripExtension(sanitizeFilename(input.name))}.txt`,
        formatId: 'txt',
        mime: 'text/plain',
        bytes: new TextEncoder().encode(parts.join('\n\n') + '\n'),
      },
    ];
  } finally {
    await doc.loadingTask.destroy();
  }
};

/** Render a small thumbnail of page `n` (1-based) — used by the PDF tools UI. */
export async function renderThumbnail(doc: PDFDocumentProxy, n: number, maxWidth = 160): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (maxWidth * (globalThis.devicePixelRatio || 1)) / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}
