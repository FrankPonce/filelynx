import { describe, expect, it } from 'vitest';
import { readFixture } from '@filelynx/test-fixtures';
import { PDFDocument } from 'pdf-lib';
import { ConversionError, getEdge, validateOutput } from '@filelynx/core';
import { pdfLibAdapter } from '../src/pdf.js';
import type { EngineInput } from '../src/types.js';

const ctx = { signal: new AbortController().signal, progress: () => {}, warn: () => {} };
const input = (rel: string, name = rel.split('/').pop()!): EngineInput => ({ name, formatId: 'pdf', bytes: readFixture(rel) });

/** Each fixture page has a distinct MediaBox width, so we can verify order independently of pdf-lib's own copy logic. */
async function pageWidths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => Math.round(p.getWidth()));
}

describe('PDF structure operations (pdf-lib)', () => {
  it('merges in the given order with the right page count', async () => {
    const [out] = await pdfLibAdapter(getEdge('pdf.merge')!, [input('pdf/two-pages.pdf'), input('pdf/three-pages.pdf')], {}, ctx);
    expect(out!.name).toBe('merged.pdf');
    expect(out!.pages).toBe(5);
    expect(validateOutput(out!.bytes, 'pdf').ok).toBe(true);
    // two-pages: A4 portrait x2; three-pages: A4 portrait, A4 landscape, Letter.
    expect(await pageWidths(out!.bytes)).toEqual([595, 595, 595, 842, 612]);
  });

  it('does not modify the original input bytes', async () => {
    const original = readFixture('pdf/three-pages.pdf');
    const copy = original.slice();
    await pdfLibAdapter(getEdge('pdf.rotate')!, [{ name: 'x.pdf', formatId: 'pdf', bytes: original }], { angle: 90 }, ctx);
    expect(original).toEqual(copy);
  });

  it('splits every page into its own file', async () => {
    const outs = await pdfLibAdapter(getEdge('pdf.split')!, [input('pdf/three-pages.pdf')], { mode: 'every-page' }, ctx);
    expect(outs.map((o) => o.name)).toEqual(['three-pages-p1.pdf', 'three-pages-p2.pdf', 'three-pages-p3.pdf']);
    expect(outs.map((o) => o.pages)).toEqual([1, 1, 1]);
    expect(await pageWidths(outs[1]!.bytes)).toEqual([842]);
  });

  it('splits by ranges', async () => {
    const outs = await pdfLibAdapter(getEdge('pdf.split')!, [input('pdf/three-pages.pdf')], { mode: 'ranges', ranges: '1-2, 3' }, ctx);
    expect(outs.map((o) => o.pages)).toEqual([2, 1]);
    expect(outs[0]!.name).toBe('three-pages-p1-2.pdf');
  });

  it('extracts pages in the requested order', async () => {
    const [out] = await pdfLibAdapter(getEdge('pdf.extract')!, [input('pdf/three-pages.pdf')], { pages: '3,1' }, ctx);
    expect(await pageWidths(out!.bytes)).toEqual([612, 595]);
  });

  it('deletes pages and refuses to delete all of them', async () => {
    const [out] = await pdfLibAdapter(getEdge('pdf.delete')!, [input('pdf/three-pages.pdf')], { pages: '2' }, ctx);
    expect(await pageWidths(out!.bytes)).toEqual([595, 612]);
    await expect(pdfLibAdapter(getEdge('pdf.delete')!, [input('pdf/three-pages.pdf')], { pages: 'all' }, ctx)).rejects.toThrow(/every page/);
  });

  it('rotates selected pages only', async () => {
    const [out] = await pdfLibAdapter(getEdge('pdf.rotate')!, [input('pdf/three-pages.pdf')], { angle: 90, pages: '2' }, ctx);
    const doc = await PDFDocument.load(out!.bytes);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0]);
  });

  it('rejects encrypted and corrupt PDFs with specific errors', async () => {
    await expect(pdfLibAdapter(getEdge('pdf.rotate')!, [input('pdf/encrypted.pdf')], {}, ctx)).rejects.toMatchObject({ code: 'encrypted' });
    await expect(pdfLibAdapter(getEdge('pdf.rotate')!, [input('pdf/not-a-pdf.pdf')], {}, ctx)).rejects.toMatchObject({ code: 'corrupt_input' });
  });

  it('validates page ranges against the real page count', async () => {
    await expect(pdfLibAdapter(getEdge('pdf.extract')!, [input('pdf/three-pages.pdf')], { pages: '7' }, ctx)).rejects.toBeInstanceOf(ConversionError);
  });

  it('needs two files to merge', async () => {
    await expect(pdfLibAdapter(getEdge('pdf.merge')!, [input('pdf/three-pages.pdf')], {}, ctx)).rejects.toMatchObject({ code: 'invalid_options' });
  });
});
