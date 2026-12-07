/**
 * Word documents (DOCX) via mammoth (BSD-2-Clause): semantic HTML, Markdown or plain text.
 * mammoth reads document structure (headings, lists, tables, links, images), not page
 * layout — so this is "content conversion", and the edges say what is lost.
 */
import { ConversionError, DocxOptionsSchema, getLimits, outputName, zipExpandedSize } from '@filelynx/core';
import mammoth from 'mammoth';
import { htmlDocument, htmlToMarkdown } from './markup.js';
import type { AdapterFn, EngineContext } from './types.js';

const MIME: Record<string, string> = { html: 'text/html', md: 'text/markdown', txt: 'text/plain' };

function guard(bytes: Uint8Array): void {
  const limits = getLimits('office', 'desktop');
  if (bytes.length > limits.maxInputBytes) throw new ConversionError('file_too_large', `Documents are limited to ${limits.maxInputBytes / 1048576} MB in the browser.`);
  const expanded = zipExpandedSize(bytes);
  if (expanded === null) throw new ConversionError('corrupt_input', 'This DOCX file is damaged or incomplete.', 'Try re-saving it from Word or LibreOffice.');
  if (limits.maxExpandedBytes && expanded > limits.maxExpandedBytes) throw new ConversionError('resource_limit', 'This document expands to more data than the browser can safely handle.');
}

/** mammoth's browser build takes an ArrayBuffer; its Node build (used by tests) takes a Buffer. */
function input(bytes: Uint8Array): { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array } {
  const NodeBuffer = (globalThis as { Buffer?: { from(b: Uint8Array): Uint8Array } }).Buffer;
  return NodeBuffer && typeof window === 'undefined' && typeof self === 'undefined' ? { buffer: NodeBuffer.from(bytes) } : { arrayBuffer: bytes.slice().buffer as ArrayBuffer };
}

/** mammoth reports unrecognised styles one by one; summarise instead of flooding the UI. */
function reportMessages(messages: Array<{ type: string; message: string }>, ctx: EngineContext): void {
  const isStyle = (m: { message: string }) => /Unrecognised (paragraph|run) style/.test(m.message);
  const unknownStyles = messages.filter(isStyle).length;
  if (unknownStyles) ctx.warn(`${unknownStyles} custom Word style${unknownStyles === 1 ? ' was' : 's were'} converted as plain formatting.`);
  const other = messages.filter((m) => m.type === 'warning' && !isStyle(m));
  if (other.length) ctx.warn(`${other.length} part${other.length === 1 ? '' : 's'} of the document could not be represented: ${other[0]?.message}`);
}

function readFailure(err: unknown): never {
  const msg = err instanceof Error ? err.message : '';
  if (/encrypt|password/i.test(msg)) throw new ConversionError('encrypted', 'This document is password-protected.', 'Remove the password in Word, then try again.');
  throw new ConversionError('corrupt_input', 'This Word document could not be read.', 'Try re-saving it as .docx from Word or LibreOffice.');
}

const IMG_TAG = /<img\b[^>]*>/g;

export async function docxToHtmlFragment(bytes: Uint8Array, images: 'embed' | 'drop', ctx: EngineContext): Promise<{ html: string; dropped: number }> {
  let dropped = 0;
  const options =
    images === 'drop'
      ? {
          convertImage: mammoth.images.imgElement(async () => {
            dropped++;
            return { src: '' };
          }),
        }
      : {};
  try {
    const result = await mammoth.convertToHtml(input(bytes) as { arrayBuffer: ArrayBuffer }, options);
    reportMessages(result.messages, ctx);
    return { html: images === 'drop' ? result.value.replace(IMG_TAG, '') : result.value, dropped };
  } catch (err) {
    return readFailure(err);
  }
}

export async function docxToText(bytes: Uint8Array, ctx: EngineContext): Promise<string> {
  try {
    const result = await mammoth.extractRawText(input(bytes) as { arrayBuffer: ArrayBuffer });
    reportMessages(result.messages, ctx);
    return result.value.replace(/\n{3,}/g, '\n\n').trim() + '\n';
  } catch (err) {
    return readFailure(err);
  }
}

export const docxAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const file = inputs[0];
  if (!file) throw new ConversionError('invalid_options', 'No input file.');
  guard(file.bytes);
  const o = DocxOptionsSchema.parse(options);
  ctx.progress(null, 'Reading the document');
  let text: string;
  if (edge.to === 'txt') {
    text = await docxToText(file.bytes, ctx);
  } else if (edge.to === 'html') {
    const { html, dropped } = await docxToHtmlFragment(file.bytes, o.images, ctx);
    if (dropped) ctx.warn(`${dropped} image${dropped === 1 ? ' was' : 's were'} left out, as requested.`);
    const title = /<h1[^>]*>(.*?)<\/h1>/s.exec(html)?.[1]?.replace(/<[^>]+>/g, '') ?? file.name.replace(/\.[^.]+$/, '');
    text = htmlDocument(html, title);
  } else if (edge.to === 'md') {
    const { html, dropped } = await docxToHtmlFragment(file.bytes, 'drop', ctx);
    if (dropped) ctx.warn(`${dropped} image${dropped === 1 ? ' was' : 's were'} left out: Markdown cannot embed images in a single file. Convert to HTML to keep them.`);
    text = htmlToMarkdown(html, { headingStyle: 'atx' });
  } else {
    throw new ConversionError('unsupported_format', `No Word conversion to ${edge.to}.`);
  }
  if (!text.trim()) throw new ConversionError('corrupt_input', 'No text was found in this document.');
  return [{ name: outputName(file.name, edge.to), formatId: edge.to, mime: MIME[edge.to] ?? 'text/plain', bytes: new TextEncoder().encode(text) }];
};
