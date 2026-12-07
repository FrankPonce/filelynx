/**
 * Spreadsheet engine (SheetJS Community Edition, Apache-2.0).
 * Reads XLSX, ODS and legacy XLS; writes XLSX and ODS; exchanges with CSV, TSV and JSON.
 * SheetJS CE does not round-trip styles, charts or images — the edges say so.
 */
import {
  ConversionError,
  SheetReadOptionsSchema,
  SheetWriteOptionsSchema,
  getLimits,
  neutralizeRows,
  outputName,
  zipExpandedSize,
} from '@filelynx/core';
import Papa from 'papaparse';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { decodeText } from './data.js';
import type { AdapterFn } from './types.js';

XLSX.set_cptable(cptable);

const MIME: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
};
const WORKBOOKS = new Set(['xlsx', 'ods', 'xls']);

type Cell = string | number | boolean | Date | null;

/** Dates come back as JS Dates; midnight UTC is a calendar date, anything else a timestamp. */
export function isoDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  const iso = d.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.replace('.000Z', 'Z');
}

function cellText(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isoDate(v);
  return String(v);
}

export function readWorkbook(bytes: Uint8Array): XLSX.WorkBook {
  const maxRows = getLimits('office', 'desktop').maxRows ?? 500_000;
  try {
    return XLSX.read(bytes, { type: 'array', cellDates: true, cellFormula: true, cellNF: true, dense: true, sheetRows: maxRows + 1, UTC: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/password|encrypt/i.test(msg)) throw new ConversionError('encrypted', 'This workbook is password-protected.', 'Remove the password in your spreadsheet app, then try again.');
    throw new ConversionError('corrupt_input', 'This spreadsheet could not be read.', 'Try re-saving it from the app that made it.');
  }
}

/** The chosen sheet as rows of cells, plus facts worth telling the user. */
export function sheetRows(wb: XLSX.WorkBook, sheetIndex: number): { name: string; rows: Cell[][]; notes: string[] } {
  const names = wb.SheetNames;
  const name = names[sheetIndex - 1];
  if (!name) {
    throw new ConversionError('invalid_options', `This workbook has ${names.length} sheet${names.length === 1 ? '' : 's'}; there is no sheet ${sheetIndex}.`, `Pick a sheet between 1 and ${names.length}.`);
  }
  const ws = wb.Sheets[name]!;
  const rows = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: false, UTC: true });
  const notes: string[] = [];
  if (names.length > 1) {
    notes.push(`This workbook has ${names.length} sheets (${names.join(', ')}); sheet ${sheetIndex}, “${name}”, was converted. Pick another sheet in the options.`);
  }
  const maxRows = getLimits('office', 'desktop').maxRows ?? 500_000;
  if (rows.length > maxRows) throw new ConversionError('file_too_large', `This sheet has more than ${maxRows.toLocaleString('en')} rows.`);
  return { name, rows: rows.map((r) => r.map((c) => (c === undefined ? null : c))), notes };
}

/** Header row → unique, non-empty keys. */
function headerKeys(row: Cell[]): string[] {
  const seen = new Map<string, number>();
  return row.map((c, i) => {
    const base = cellText(c).trim() || `column_${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

function rowsToJson(rows: Cell[][], header: boolean): unknown {
  const plain = (v: Cell) => (v instanceof Date ? isoDate(v) : v);
  if (!header) return rows.map((r) => r.map(plain));
  const [head = [], ...body] = rows;
  const keys = headerKeys(head);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, plain(r[i] ?? null)])));
}

/** Typed cells from delimited text: canonical numbers, booleans and ISO dates become values; "007" stays text. */
export function typeCell(s: string): Cell {
  if (s === '') return null;
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s)) return Number(s);
  if (s === 'TRUE' || s === 'true') return true;
  if (s === 'FALSE' || s === 'false') return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && isoDate(d) === s) return d;
  }
  return s;
}

function flattenInto(value: unknown, prefix: string, out: Record<string, Cell>): void {
  if (value === null || value === undefined) out[prefix] = null;
  else if (Array.isArray(value)) out[prefix] = JSON.stringify(value);
  else if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) out[prefix] = '{}';
    for (const [k, v] of entries) flattenInto(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (typeof value === 'number' || typeof value === 'boolean') out[prefix] = value;
  else out[prefix] = String(value);
}

export function jsonToRows(text: string): Cell[][] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    throw new ConversionError('corrupt_input', `The JSON is not valid: ${err instanceof Error ? err.message : ''}`);
  }
  const list = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : null;
  if (!list || list.length === 0) throw new ConversionError('invalid_options', 'To make a spreadsheet, the JSON must be an array of objects (or one object).');
  if (list.every((r) => Array.isArray(r))) return (list as unknown[][]).map((r) => r.map((c) => (c !== null && typeof c === 'object' ? JSON.stringify(c) : (c as Cell))));
  const flat = list.map((item) => {
    const out: Record<string, Cell> = {};
    if (item !== null && typeof item === 'object' && !Array.isArray(item)) flattenInto(item, '', out);
    else out.value = item as Cell;
    return out;
  });
  const fields: string[] = [];
  const seen = new Set<string>();
  for (const row of flat) {
    for (const k of Object.keys(row)) {
      if (!seen.has(k)) {
        seen.add(k);
        fields.push(k);
      }
    }
  }
  return [fields, ...flat.map((row) => fields.map((f) => row[f] ?? null))];
}

function workbookFromRows(rows: Cell[][], sheetName: string): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  // Plain strings beginning with "=" stay strings (t: 's') — they are never written as formulas.
  // Dates are written as day serials with a date format (what Excel itself writes), not ISO text cells.
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, UTC: true } as XLSX.AOA2SheetOpts);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return wb;
}

export function writeWorkbook(wb: XLSX.WorkBook, bookType: 'xlsx' | 'ods'): Uint8Array {
  const out = new Uint8Array(XLSX.write(wb, { type: 'array', bookType, compression: true, bookSST: true }) as ArrayBuffer);
  return bookType === 'ods' ? conformOdf(out, 'application/vnd.oasis.opendocument.spreadsheet') : out;
}

/**
 * The OpenDocument spec requires `mimetype` to be the first entry, stored uncompressed,
 * so that tools can identify the file from its first bytes. Repackage to guarantee it.
 */
export function conformOdf(zip: Uint8Array, mimetype: string): Uint8Array {
  const files = unzipSync(zip);
  const ordered: Zippable = { mimetype: [strToU8(mimetype), { level: 0 }] };
  for (const [name, data] of Object.entries(files)) if (name !== 'mimetype') ordered[name] = [data, { level: 6 }];
  return zipSync(ordered);
}

export const sheetAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const limits = getLimits('office', 'desktop');
  if (input.bytes.length > limits.maxInputBytes) throw new ConversionError('file_too_large', `Spreadsheets are limited to ${limits.maxInputBytes / 1048576} MB in the browser.`);
  const { from, to } = edge;
  if ((from === 'xlsx' || from === 'ods') && limits.maxExpandedBytes) {
    const expanded = zipExpandedSize(input.bytes);
    if (expanded !== null && expanded > limits.maxExpandedBytes) throw new ConversionError('resource_limit', 'This workbook expands to more data than the browser can safely handle.');
  }
  ctx.progress(null, 'Reading the spreadsheet');

  let bytes: Uint8Array;
  let ext = to;
  if (WORKBOOKS.has(from) && (to === 'csv' || to === 'tsv' || to === 'json')) {
    const o = SheetReadOptionsSchema.parse(options);
    const { rows, notes } = sheetRows(readWorkbook(input.bytes), o.sheet);
    notes.forEach((n) => ctx.warn(n));
    if (!rows.length) throw new ConversionError('corrupt_input', 'The chosen sheet is empty.');
    if (to === 'json') {
      bytes = new TextEncoder().encode(JSON.stringify(rowsToJson(rows, o.header), null, 2) + '\n');
    } else {
      let text = rows.map((r) => r.map(cellText));
      if (o.safeMode) {
        const r = neutralizeRows(text);
        text = r.rows;
        if (r.changedCells) ctx.warn(`Spreadsheet-safe mode prefixed ${r.changedCells} cell${r.changedCells === 1 ? '' : 's'} starting with = + - @ so spreadsheets do not run them as formulas.`);
      }
      bytes = new TextEncoder().encode(Papa.unparse(text, { delimiter: to === 'tsv' ? '\t' : ',', newline: '\r\n' }) + '\r\n');
    }
  } else if (to === 'xlsx' || to === 'ods') {
    let wb: XLSX.WorkBook;
    if (WORKBOOKS.has(from)) {
      wb = readWorkbook(input.bytes);
    } else {
      const o = SheetWriteOptionsSchema.parse(options);
      const { text, warnings } = decodeText(input.bytes);
      warnings.forEach((w) => ctx.warn(w));
      let rows: Cell[][];
      if (from === 'json') rows = jsonToRows(text);
      else {
        const parsed = Papa.parse<string[]>(text, { delimiter: from === 'tsv' ? '\t' : '', skipEmptyLines: 'greedy' });
        if (parsed.errors.length) ctx.warn(`${parsed.errors.length} parsing issue(s) — first: ${parsed.errors[0]?.message}`);
        rows = parsed.data.map((r) => r.map((c) => (o.detectTypes ? typeCell(c) : c)));
      }
      if (!rows.length) throw new ConversionError('corrupt_input', 'No rows were found in this file.');
      if (rows.length > (limits.maxRows ?? Infinity)) throw new ConversionError('file_too_large', `This file has more than ${limits.maxRows?.toLocaleString('en')} rows.`);
      wb = workbookFromRows(rows, o.sheetName);
    }
    ctx.progress(null, 'Writing the workbook');
    bytes = writeWorkbook(wb, to);
    ext = to;
  } else {
    throw new ConversionError('unsupported_format', `No spreadsheet conversion from ${from} to ${to}.`);
  }
  return [{ name: outputName(input.name, ext), formatId: to, mime: MIME[to] ?? 'application/octet-stream', bytes }];
};
