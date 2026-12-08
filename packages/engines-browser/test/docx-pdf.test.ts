import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFixture } from '@filelynx/test-fixtures';
import { PDFDocument } from 'pdf-lib';
import { getEdge, isPublished, validateOutput } from '@filelynx/core';
import { convertDocxToPdf } from '../src/docx-pdf/index.js';
import { familyFor, parseFace, woffToSfnt, type FontSource } from '../src/docx-pdf/fonts.js';
import { readDocx } from '../src/docx-pdf/model.js';

const here = dirname(fileURLToPath(import.meta.url));
const fetched: string[] = [];
const fsFonts: FontSource = async (file) => {
  const family = file.split('-')[0]!;
  try {
    const b = await readFile(join(here, '..', 'node_modules', '@fontsource', family, 'files', file));
    fetched.push(file);
    return new Uint8Array(b);
  } catch {
    return null;
  }
};
const ctx = { signal: new AbortController().signal, progress: () => {} };

/** Text per page, in drawing order, read back with pdf.js (the same reader browsers use). */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false });
  const doc = await task.promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    out.push(content.items.map((it) => ('str' in it ? it.str : '')).join(''));
  }
  await task.destroy();
  return out;
}

describe('DOCX → PDF', () => {
  it('is a published edge with a fixture', () => {
    const edge = getEdge('convert.docx.pdf');
    expect(edge && isPublished(edge)).toBe(true);
  });

  it('maps Office fonts to metric-compatible open fonts', () => {
    expect(familyFor('Calibri')).toEqual({ family: 'carlito', exact: true });
    expect(familyFor('Calibri Light').family).toBe('carlito');
    expect(familyFor('Cambria')).toEqual({ family: 'caladea', exact: true });
    expect(familyFor('Arial')).toEqual({ family: 'arimo', exact: true });
    expect(familyFor('Times New Roman')).toEqual({ family: 'tinos', exact: true });
    expect(familyFor('Courier New')).toEqual({ family: 'cousine', exact: true });
    expect(familyFor('Georgia')).toEqual({ family: 'tinos', exact: false });
    expect(familyFor('Some Unknown Font').exact).toBe(false);
  });

  it('reads a WOFF font: Carlito has Calibri’s metrics', async () => {
    const face = parseFace(woffToSfnt((await fsFonts('carlito-latin-400-normal.woff'))!), 'carlito', false, false, 'k');
    expect(face.upm).toBe(2048);
    // Calibri: single line spacing is 1.2207 × the font size.
    expect((face.ascender - face.descender + face.lineGap) / face.upm).toBeCloseTo(1.2207, 3);
    expect(face.glyph('A'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(face.advance(face.glyph(' '.codePointAt(0)!))).toBe(463); // Calibri's space is 463 units
  });

  it('reads the structure: sections, header and footer, lists, merged cells', () => {
    const m = readDocx(readFixture('office/report.docx'));
    expect(m.sections).toHaveLength(1);
    const s = m.sections[0]!;
    expect(s.headers.default).toBeDefined();
    expect(s.footers.default).toBeDefined();
    const paras = s.blocks.filter((b) => b.k === 'p');
    const labels = paras.map((p) => (p.k === 'p' ? p.label?.text : undefined)).filter(Boolean);
    expect(labels).toEqual(['1.', 'a)', '2.']);
    const table = s.blocks.find((b) => b.k === 'table');
    expect(table && table.k === 'table' && table.rows[0]!.header).toBe(true);
    expect(table && table.k === 'table' && table.rows[2]!.cells[0]!.merge).toBe('continue');
  });

  it('converts the sample: valid PDF, selectable text in reading order', async () => {
    fetched.length = 0;
    const r = await convertDocxToPdf(readFixture('office/sample.docx'), fsFonts, ctx);
    expect(validateOutput(r.bytes, 'pdf', 'sample.pdf').ok).toBe(true);
    const text = (await pageTexts(r.bytes)).join('\n');
    for (const s of ['Quarterly report', 'Revenue grew 12% while costs stayed flat.', 'Highlights', 'New office in Tampere', 'Q2', '112', 'example.com']) expect(text).toContain(s);
    // ✓ is in none of the bundled fonts: reported, not silently dropped.
    expect(r.warnings.join(' ')).toMatch(/could not be drawn \(✓\)/);
    // Only the Latin pieces of the fonts the document uses were fetched.
    expect(fetched.every((f) => /-latin(-ext)?-/.test(f))).toBe(true);
  });

  it('lays out a multi-page report: page numbers, repeated table header, page break', async () => {
    const r = await convertDocxToPdf(readFixture('office/report.docx'), fsFonts, ctx);
    const pdf = await PDFDocument.load(r.bytes);
    expect(pdf.getPageCount()).toBe(r.pages);
    expect(r.pages).toBeGreaterThanOrEqual(3);
    expect(pdf.getTitle()).toBe('Annual report');
    const [w, h] = [pdf.getPage(0).getWidth(), pdf.getPage(0).getHeight()];
    expect(Math.round(w)).toBe(595); // docx defaults to A4
    expect(Math.round(h)).toBe(842);
    const pages = await pageTexts(r.bytes);
    pages.forEach((t, i) => {
      expect(t).toContain('Annual report 2026'); // header on every page
      expect(t).toContain(`Page ${i + 1} of ${pages.length}`); // live page numbers
    });
    const all = pages.join('\n');
    expect(all).toContain('Сводка за год.'); // Cyrillic from Carlito's Cyrillic piece
    expect(all).toMatch(/1\.\s*Collect the numbers\s*a\)\s*Check them twice\s*2\.\s*Publish the report/);
    expect(all).toMatch(/Contents\s*\.{10,}\s*7/); // dot leader to a right tab
    // The table continues on a second page with its header row repeated.
    const withTable = pages.filter((t) => t.includes('Region '));
    expect(withTable.length).toBeGreaterThanOrEqual(2);
    for (const t of withTable) expect(t).toMatch(/Region\s*Quarter\s*Revenue/);
    // The page break puts the appendix on the last page alone.
    expect(pages[pages.length - 1]).toContain('Appendix');
    expect(pages[pages.length - 1]).not.toContain('Region 31');
  });

  it('adds clickable links', async () => {
    const r = await convertDocxToPdf(readFixture('office/report.docx'), fsFonts, ctx);
    const raw = new TextDecoder('latin1').decode(r.bytes);
    // Object streams compress most objects; check through pdf.js instead.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = pdfjs.getDocument({ data: r.bytes.slice() });
    const doc = await task.promise;
    const urls: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) for (const a of await (await doc.getPage(i)).getAnnotations()) if (a.url) urls.push(a.url);
    await task.destroy();
    expect(urls).toContain('https://filelynx.app/');
    expect(raw.length).toBeGreaterThan(1000);
  });
});
