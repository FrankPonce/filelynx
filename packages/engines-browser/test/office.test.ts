import { describe, expect, it } from 'vitest';
import { readFixture } from '@filelynx/test-fixtures';
import { ConversionError, detectFormat, getEdge, isPublished, validateOutput } from '@filelynx/core';
import Papa from 'papaparse';
import { unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';
import { DOMParser as LinkedomParser } from 'linkedom';
import { readWorkbook, sheetAdapter, sheetRows, typeCell } from '../src/sheet.js';
import { docxAdapter } from '../src/docx.js';
import { markupAdapter, htmlToText } from '../src/markup.js';
import { dataAdapter } from '../src/data.js';
import type { EngineInput, EngineOutput } from '../src/types.js';

const warnings: string[] = [];
const ctx = { signal: new AbortController().signal, progress: () => {}, warn: (m: string) => void warnings.push(m) };
const input = (rel: string, formatId: string): EngineInput => ({ name: rel.split('/').pop()!, formatId, bytes: readFixture(rel) });
const text = (o: EngineOutput) => new TextDecoder().decode(o.bytes);

async function run(edgeId: string, rel: string, formatId: string, options: Record<string, unknown> = {}): Promise<EngineOutput> {
  const edge = getEdge(edgeId);
  if (!edge) throw new Error(`no edge ${edgeId}`);
  const adapter = edge.adapter === 'sheet' ? sheetAdapter : edge.adapter === 'docx' ? docxAdapter : edge.adapter === 'markup' ? markupAdapter : dataAdapter;
  const [out] = await adapter(edge, [input(rel, formatId)], options, ctx);
  expect(out).toBeDefined();
  const v = validateOutput(out!.bytes, out!.formatId, out!.name);
  expect(v.ok, v.ok ? '' : v.reason).toBe(true);
  return out!;
}

/** Read a cell grid straight from the OOXML parts — independent of SheetJS. */
function xlsxCells(bytes: Uint8Array): { shared: string[]; sheet: string } {
  const files = unzipSync(bytes);
  const shared = files['xl/sharedStrings.xml'] ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]!) : [];
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
  return { shared, sheet };
}

describe('format detection for office fixtures', () => {
  it.each([
    ['office/sample.xlsx', 'xlsx'],
    ['office/sample.ods', 'ods'],
    ['office/sample.xls', 'xls'],
    ['office/sample.docx', 'docx'],
    ['data/sample.toml', 'toml'],
    ['data/sample.xml', 'xml'],
  ])('%s is detected as %s', (rel, id) => {
    const bytes = readFixture(rel);
    const d = detectFormat({ name: rel.split('/').pop()!, size: bytes.length, head: bytes.subarray(0, 65536), tail: bytes.subarray(Math.max(0, bytes.length - 67584)) });
    expect(d.formatId).toBe(id);
  });

  it('identifies a renamed legacy workbook by content', () => {
    const bytes = readFixture('office/sample.xls');
    expect(detectFormat({ name: 'report.dat', size: bytes.length, head: bytes.subarray(0, 65536), tail: bytes }).formatId).toBe('xls');
  });
});

describe('spreadsheets (SheetJS)', () => {
  it.each(['xlsx', 'ods', 'xls'])('%s → CSV keeps every row, Unicode, ISO dates and formula results', async (from) => {
    warnings.length = 0;
    const out = await run(`convert.${from}.csv`, `office/sample.${from}`, from);
    const rows = Papa.parse<string[]>(text(out), { skipEmptyLines: true }).data;
    expect(rows[0]).toEqual(['id', 'name', 'city', 'joined', 'score', 'double']);
    expect(rows).toHaveLength(5);
    expect(rows[1]).toEqual(['1', 'Äiti Mäkinen', 'Helsinki', '2024-01-15', '12.5', '25']);
    expect(rows[2]![1]).toBe('山田 太郎');
    expect(rows[3]![1]).toBe('Zoë 🦊');
    expect(warnings.some((w) => w.includes('2 sheets'))).toBe(true);
  });

  it('XLSX → JSON keeps numbers as numbers and keys from the header row', async () => {
    const out = await run('convert.xlsx.json', 'office/sample.xlsx', 'xlsx');
    const rows = JSON.parse(text(out)) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({ id: 1, name: 'Äiti Mäkinen', city: 'Helsinki', joined: '2024-01-15', score: 12.5, double: 25 });
    expect(rows[3]!.joined).toBeNull();
  });

  it('can export the second sheet, and rejects a sheet that does not exist', async () => {
    const out = await run('convert.xlsx.csv', 'office/sample.xlsx', 'xlsx', { sheet: 2 });
    expect(text(out).split('\r\n')[1]).toBe('total,53.5');
    await expect(run('convert.xlsx.csv', 'office/sample.xlsx', 'xlsx', { sheet: 9 })).rejects.toBeInstanceOf(ConversionError);
  });

  it('XLS → XLSX keeps both sheets and their values', async () => {
    const out = await run('convert.xls.xlsx', 'office/sample.xls', 'xls');
    const files = unzipSync(out.bytes);
    expect(Object.keys(files)).toContain('xl/worksheets/sheet2.xml');
    const { shared } = xlsxCells(out.bytes);
    expect(shared).toEqual(expect.arrayContaining(['Äiti Mäkinen', '山田 太郎', 'Zoë 🦊', 'total']));
  });

  it('CSV → XLSX stores numbers as numbers, keeps "007"-style text and never writes formulas', async () => {
    const out = await run('convert.csv.xlsx', 'data/sample.csv', 'csv');
    const { shared, sheet } = xlsxCells(out.bytes);
    expect(shared).toContain('Äiti Mäkinen');
    // The =HYPERLINK cell must be a string, not a formula.
    expect(sheet).not.toMatch(/<f>/);
    expect(shared.some((s) => s.startsWith('=HYPERLINK'))).toBe(true);
    // 12.50 becomes the number 12.5 (a <v> with no t="s").
    expect(sheet).toMatch(/<c r="E2"[^>]*><v>12.5<\/v><\/c>/);
    expect(typeCell('007')).toBe('007');
    expect(typeCell('12.50')).toBe(12.5);
    expect(typeCell('2024-02-30')).toBe('2024-02-30');
  });

  it('CSV dates become real spreadsheet dates that read back as the same calendar day', async () => {
    const edge = getEdge('convert.csv.xlsx')!;
    const [out] = await sheetAdapter(edge, [{ name: 'd.csv', formatId: 'csv', bytes: new TextEncoder().encode('day,n\n2024-01-15,1\n1999-12-31,2\n') }], {}, ctx);
    // Day serials, independent of SheetJS: 2024-01-15 = 45306, 1999-12-31 = 36525.
    expect(xlsxCells(out!.bytes).sheet).toMatch(/<c r="A2"[^>]*><v>45306<\/v>/);
    expect(xlsxCells(out!.bytes).sheet).toMatch(/<c r="A3"[^>]*><v>36525<\/v>/);
    const back = sheetRows(readWorkbook(out!.bytes), 1).rows;
    expect(back[1]![0] instanceof Date ? (back[1]![0] as Date).toISOString().slice(0, 10) : back[1]![0]).toBe('2024-01-15');
  });

  it('XLSX → ODS writes a real OpenDocument spreadsheet', async () => {
    const out = await run('convert.xlsx.ods', 'office/sample.xlsx', 'xlsx');
    const files = unzipSync(out.bytes);
    expect(strFromU8(files['mimetype']!)).toBe('application/vnd.oasis.opendocument.spreadsheet');
    // Conformance: mimetype is the first entry, stored uncompressed (method 0).
    expect(strFromU8(out.bytes.subarray(30, 38))).toBe('mimetype');
    expect(out.bytes[8]).toBe(0);
    expect(strFromU8(files['content.xml']!)).toContain('Äiti Mäkinen');
  });

  it('JSON → XLSX flattens nested objects into dotted columns', async () => {
    const out = await run('convert.json.xlsx', 'data/sample.json', 'json');
    expect(xlsxCells(out.bytes).shared).toEqual(expect.arrayContaining(['address.city', 'London', 'Émilie 🦊']));
  });
});

describe('Word documents (mammoth)', () => {
  it('DOCX → HTML keeps headings, emphasis, lists, tables and links', async () => {
    const html = text(await run('convert.docx.html', 'office/sample.docx', 'docx'));
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<title>Quarterly report</title>');
    expect(html).toContain('<h1>Quarterly report</h1>');
    expect(html).toContain('<strong>12%</strong>');
    expect(html).toContain('<em>flat</em>');
    expect(html).toMatch(/<li>Hiring: 3 engineers — Ünïcödé ✓<\/li>/);
    expect(html).toMatch(/<table>[\s\S]*Q2[\s\S]*112[\s\S]*<\/table>/);
    expect(html).toContain('href="https://example.com/report"');
    expect(html).not.toMatch(/<script/i);
  });

  it('DOCX → Markdown produces headings, bold, a list and a GFM table', async () => {
    const md = text(await run('convert.docx.md', 'office/sample.docx', 'docx'));
    expect(md).toMatch(/^# Quarterly report$/m);
    expect(md).toMatch(/^## Highlights$/m);
    expect(md).toContain('**12%**');
    expect(md).toMatch(/^- New office in Tampere$/m);
    expect(md).toMatch(/\| Quarter \| Revenue \|\n\| -+ \| -+ \|/);
    expect(md).toMatch(/\| Q2 +\| 112 +\|/);
    expect(md).not.toMatch(/^\|\s+\|\s+\|$/m);
    expect(md).toContain('[example.com](https://example.com/report)');
  });

  it('DOCX → TXT returns the text in reading order', async () => {
    const t = text(await run('convert.docx.txt', 'office/sample.docx', 'docx'));
    const order = ['Quarterly report', 'Revenue grew 12%', 'Highlights', 'New office in Tampere', 'Q2', 'Details at example.com'].map((s) => t.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('rejects a file that is not a real DOCX', async () => {
    await expect(docxAdapter(getEdge('convert.docx.html')!, [{ name: 'x.docx', formatId: 'docx', bytes: readFixture('data/sample.csv') }], {}, ctx)).rejects.toBeInstanceOf(ConversionError);
  });
});

describe('Markdown and HTML', () => {
  it('Markdown → HTML renders GFM tables, code and links in a complete document', async () => {
    const html = text(await run('convert.md.html', 'text/sample.md', 'md'));
    expect(html).toContain('<title>Release notes</title>');
    expect(html).toContain('<h1>Release notes</h1>');
    expect(html).toMatch(/<table>[\s\S]*XLSX[\s\S]*<\/table>/);
    expect(html).toContain('<code class="language-js">');
    expect(html).toContain('<a href="https://example.com/docs">the docs</a>');
  });

  it('HTML → Markdown drops scripts and styles and keeps structure', async () => {
    const md = text(await run('convert.html.md', 'text/sample.html', 'html'));
    expect(md).not.toMatch(/alert|font:16px/);
    expect(md).toMatch(/^# Release notes$/m);
    expect(md).toContain('**2.0**');
    expect(md).toMatch(/\| XLSX \| yes \|/);
    expect(md).toContain('[the docs](https://example.com/docs)');
  });

  it('HTML → text keeps visible text only, in order', () => {
    const html = new TextDecoder().decode(readFixture('text/sample.html'));
    const t = htmlToText(html, (h) => new LinkedomParser().parseFromString(h, 'text/html') as unknown as Document);
    expect(t).not.toMatch(/alert|font:16px/);
    expect(t).toMatch(/^Release notes$/m);
    expect(t).toMatch(/^- Spreadsheets$/m);
    expect(t.indexOf('Changes')).toBeLessThan(t.indexOf('the docs'));
  });
});

describe('XML and TOML', () => {
  it('XML → JSON keeps elements, attributes and repeated elements', async () => {
    const json = JSON.parse(text(await run('convert.xml.json', 'data/sample.xml', 'xml'))) as { catalog: { book: Array<Record<string, unknown>> } };
    expect(json.catalog.book).toHaveLength(2);
    expect(json.catalog.book[0]).toMatchObject({ '@id': 'b1', title: 'Ada & the Engine', price: { '@currency': 'EUR', '#text': '12.50' } });
    expect(json.catalog.book[1]!.title).toBe('Mäkinen 🦊');
  });

  it('refuses XML that declares entities (billion laughs)', async () => {
    await expect(run('convert.xml.json', 'data/billion-laughs.xml', 'xml')).rejects.toBeInstanceOf(ConversionError);
  });

  it('JSON → XML produces well-formed XML with safe element names', async () => {
    const xml = text(await run('convert.json.xml', 'data/sample.json', 'json'));
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<root>/);
    expect(xml).toContain('<name>Émilie 🦊</name>');
  });

  it('TOML → JSON keeps tables, arrays of tables and dates', async () => {
    const json = JSON.parse(text(await run('convert.toml.json', 'data/sample.toml', 'toml'))) as Record<string, unknown>;
    expect(json).toMatchObject({ title: 'FileLynx', enabled: true, server: { host: '0.0.0.0', ports: [80, 443] } });
    expect(json.users).toEqual([{ name: 'Ada', admin: true }, { name: 'Grace', admin: false }]);
    expect(String(json.released)).toMatch(/^2026-01-15/);
  });

  it('JSON → TOML needs an object at the top and reports dropped nulls', async () => {
    await expect(run('convert.json.toml', 'data/sample.json', 'json')).rejects.toBeInstanceOf(ConversionError);
    const edge = getEdge('convert.json.toml')!;
    warnings.length = 0;
    const [out] = await dataAdapter(edge, [{ name: 'c.json', formatId: 'json', bytes: new TextEncoder().encode('{"a":1,"b":null,"t":{"x":[1,2]}}') }], {}, ctx);
    expect(new TextDecoder().decode(out!.bytes)).toMatch(/a = 1[\s\S]*\[t\][\s\S]*x = \[ 1, 2 \]/);
    expect(warnings.some((w) => w.includes('null'))).toBe(true);
  });
});

describe('registry', () => {
  it('publishes every new edge with a fixture', () => {
    for (const id of ['convert.xlsx.csv', 'convert.docx.md', 'convert.md.html', 'convert.xml.json', 'convert.toml.json', 'convert.csv.xlsx']) {
      expect(isPublished(getEdge(id)!)).toBe(true);
    }
  });
});
