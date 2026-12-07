/**
 * Structured data engine: CSV/TSV <-> JSON, CSV <-> TSV, JSON <-> YAML, JSON formatting.
 * Pure functions on text so they are unit-testable in Node and runnable in a worker.
 */
import {
  ConversionError,
  CsvCsvOptionsSchema,
  CsvJsonOptionsSchema,
  DataFormatOptionsSchema,
  JsonCsvOptionsSchema,
  JsonYamlOptionsSchema,
  YamlJsonOptionsSchema,
  XmlJsonOptionsSchema,
  JsonXmlOptionsSchema,
  TomlJsonOptionsSchema,
  getLimits,
  neutralizeRows,
  outputName,
} from '@filelynx/core';
import Papa from 'papaparse';
import YAML from 'yaml';
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import type { AdapterFn, EngineOutput } from './types.js';

export interface TextResult {
  text: string;
  warnings: string[];
}

/** Decode bytes as text, honouring UTF-8/UTF-16 BOMs and reporting invalid bytes. */
export function decodeText(bytes: Uint8Array): TextResult {
  const warnings: string[] = [];
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
  else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes);
      warnings.push('The file is not valid UTF-8; it was read as Windows-1252 (Western European).');
    }
  }
  return { text: text.replace(/^\uFEFF/, ''), warnings };
}

function jsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    throw new ConversionError('corrupt_input', `The JSON is not valid: ${msg.replace(/^JSON\.parse: /, '')}`, 'Fix the syntax error at the position shown, or check that the file is complete.');
  }
}

/** Integers beyond 2^53 lose precision in JavaScript; warn instead of silently changing them. */
export function precisionWarning(text: string): string | null {
  const big = text.match(/(?<![\w."])-?\d{16,}(?![\w.])/g);
  if (!big) return null;
  const unsafe = big.filter((n) => !Number.isSafeInteger(Number(n)));
  return unsafe.length
    ? `${unsafe.length} large number${unsafe.length === 1 ? '' : 's'} (e.g. ${unsafe[0]}) exceed JavaScript precision and may be rounded.`
    : null;
}

export function csvToJson(text: string, opts: Partial<ReturnType<typeof CsvJsonOptionsSchema.parse>> & { forceDelimiter?: string } = {}): TextResult {
  const o = CsvJsonOptionsSchema.parse(opts);
  const delimiter = opts.forceDelimiter ?? (o.delimiter === 'auto' ? '' : o.delimiter);
  const result = Papa.parse<Record<string, unknown> | unknown[]>(text, {
    header: o.header,
    dynamicTyping: o.dynamicTyping,
    delimiter,
    skipEmptyLines: 'greedy',
  });
  const warnings: string[] = [];
  const maxRows = getLimits('data', 'desktop').maxRows ?? Infinity;
  if (result.data.length > maxRows) throw new ConversionError('file_too_large', `This file has more than ${maxRows.toLocaleString('en')} rows.`);
  if (result.errors.length) {
    const sample = result.errors.slice(0, 3).map((e) => `row ${(e.row ?? 0) + 1}: ${e.message}`);
    warnings.push(`${result.errors.length} parsing issue${result.errors.length === 1 ? '' : 's'} — ${sample.join('; ')}`);
  }
  if (result.data.length === 0) throw new ConversionError('corrupt_input', 'No rows were found in this file.');
  if (o.header && result.meta.fields) {
    const dupes = result.meta.fields.filter((f, i, all) => all.indexOf(f) !== i);
    if (dupes.length) warnings.push(`Duplicate column names were renamed: ${[...new Set(dupes)].join(', ')}.`);
  }
  return { text: JSON.stringify(result.data, null, o.pretty ? 2 : 0) + '\n', warnings };
}

function flatten(value: unknown, prefix: string, out: Record<string, string>): void {
  if (value === null || value === undefined) {
    out[prefix] = '';
  } else if (Array.isArray(value)) {
    out[prefix] = JSON.stringify(value);
  } else if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) out[prefix] = '{}';
    for (const [k, v] of entries) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out[prefix] = String(value);
  }
}

export function jsonToCsv(text: string, delimiter: string, opts: Partial<ReturnType<typeof JsonCsvOptionsSchema.parse>> = {}): TextResult {
  const o = JsonCsvOptionsSchema.parse(opts);
  const warnings: string[] = [];
  const precision = precisionWarning(text);
  if (precision) warnings.push(precision);
  const value = jsonParse(text);
  let rows: string[][];
  let fields: string[];
  const list = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : null;
  if (!list) throw new ConversionError('invalid_options', 'To make a table, the JSON must be an array of objects (or a single object).');
  if (list.length === 0) throw new ConversionError('corrupt_input', 'The JSON array is empty.');
  if (list.every((r) => Array.isArray(r))) {
    rows = (list as unknown[][]).map((r) => r.map((c) => (c !== null && typeof c === 'object' ? JSON.stringify(c) : c == null ? '' : String(c))));
    fields = [];
  } else {
    const flat = list.map((item) => {
      const out: Record<string, string> = {};
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) flatten(item, '', out);
      else out.value = item == null ? '' : String(item);
      return out;
    });
    const seen = new Set<string>();
    fields = [];
    for (const row of flat) {
      for (const k of Object.keys(row)) {
        if (!seen.has(k)) {
          seen.add(k);
          fields.push(k);
        }
      }
    }
    // A key that is null in one row and an object in another: keep only the nested columns.
    fields = fields.filter((f) => !(fields.some((g) => g.startsWith(`${f}.`)) && flat.every((row) => !row[f])));
    rows = flat.map((row) => fields.map((f) => row[f] ?? ''));
  }
  if (o.safeMode) {
    const r = neutralizeRows(rows);
    rows = r.rows;
    if (r.changedCells) {
      warnings.push(`Spreadsheet-safe mode prefixed ${r.changedCells} cell${r.changedCells === 1 ? '' : 's'} starting with = + - @ with an apostrophe so spreadsheets do not run them as formulas. Turn it off for a raw export.`);
    }
  }
  const csv = Papa.unparse({ fields, data: rows }, { delimiter, newline: '\r\n', quotes: false });
  return { text: (o.bom ? '﻿' : '') + csv + '\r\n', warnings };
}

export function csvToCsv(text: string, from: string, to: string, opts: Partial<ReturnType<typeof CsvCsvOptionsSchema.parse>> = {}): TextResult {
  const o = CsvCsvOptionsSchema.parse(opts);
  const parsed = Papa.parse<string[]>(text, { header: false, delimiter: from, skipEmptyLines: 'greedy' });
  const warnings: string[] = [];
  if (parsed.errors.length) warnings.push(`${parsed.errors.length} parsing issue(s) — first: ${parsed.errors[0]?.message}`);
  let rows = parsed.data;
  if (o.safeMode) {
    const r = neutralizeRows(rows);
    rows = r.rows;
    if (r.changedCells) warnings.push(`Spreadsheet-safe mode changed ${r.changedCells} cell(s).`);
  }
  return { text: Papa.unparse(rows, { delimiter: to, newline: '\r\n' }) + '\r\n', warnings };
}

export function jsonToYaml(text: string, opts: Partial<ReturnType<typeof JsonYamlOptionsSchema.parse>> = {}): TextResult {
  const o = JsonYamlOptionsSchema.parse(opts);
  const warnings: string[] = [];
  const precision = precisionWarning(text);
  if (precision) warnings.push(precision);
  const value = jsonParse(text);
  return { text: YAML.stringify(value, { indent: o.indent, lineWidth: 0, aliasDuplicateObjects: false }), warnings };
}

export function yamlToJson(text: string, opts: Partial<ReturnType<typeof YamlJsonOptionsSchema.parse>> = {}): TextResult {
  const o = YamlJsonOptionsSchema.parse(opts);
  const warnings: string[] = [];
  // Core schema only: no custom or language-specific tags, and a bounded alias count (billion-laughs guard).
  // `<<` merge keys are resolved: they are ubiquitous in real configs (Compose, CI) even though YAML 1.2 dropped them.
  const docs = YAML.parseAllDocuments(text, { schema: 'core', merge: true, uniqueKeys: true, prettyErrors: true });
  const list = Array.isArray(docs) ? docs : [docs];
  const values: unknown[] = [];
  for (const doc of list) {
    if (doc.errors.length) {
      throw new ConversionError('corrupt_input', `The YAML is not valid: ${doc.errors[0]?.message.split('\n')[0]}`);
    }
    const tagWarning = doc.warnings.find((w) => /tag/i.test(w.message));
    if (tagWarning) {
      throw new ConversionError('invalid_options', `Custom YAML tags are not supported for safety: ${tagWarning.message.split('\n')[0]}`);
    }
    try {
      values.push(doc.toJS({ maxAliasCount: 100 }));
    } catch (err) {
      throw new ConversionError('resource_limit', `The YAML uses too many aliases to expand safely (${err instanceof Error ? err.message : ''}).`);
    }
  }
  if (values.length === 0) throw new ConversionError('corrupt_input', 'The YAML file is empty.');
  if (/(^|\s)#/m.test(text)) warnings.push('YAML comments are not representable in JSON and were dropped.');
  const out = values.length === 1 ? values[0] : values;
  if (values.length > 1) warnings.push(`The file has ${values.length} YAML documents; they were combined into a JSON array.`);
  return { text: JSON.stringify(out, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v), o.indent || undefined) + '\n', warnings };
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((k) => [k, sortDeep((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

export function formatJson(text: string, opts: Partial<ReturnType<typeof DataFormatOptionsSchema.parse>> = {}): TextResult {
  const o = DataFormatOptionsSchema.parse(opts);
  const warnings: string[] = [];
  const precision = precisionWarning(text);
  if (precision) warnings.push(precision);
  let value = jsonParse(text);
  if (o.sortKeys) value = sortDeep(value);
  const out = o.mode === 'minify' ? JSON.stringify(value) : JSON.stringify(value, null, o.indent);
  return { text: out + (o.mode === 'minify' ? '' : '\n'), warnings };
}

/* ---------- XML ---------- */

/** DOCTYPE internal subsets can declare entities (billion laughs, external entities). Refuse them. */
function assertSafeXml(text: string): void {
  if (/<!DOCTYPE[^>[]*\[/i.test(text) || /<!ENTITY/i.test(text)) {
    throw new ConversionError('invalid_options', 'This XML declares its own entities in a DOCTYPE, which FileLynx refuses for safety.', 'Remove the DOCTYPE declaration and try again.');
  }
}

export function xmlToJson(text: string, opts: Partial<ReturnType<typeof XmlJsonOptionsSchema.parse>> = {}): TextResult {
  const o = XmlJsonOptionsSchema.parse(opts);
  assertSafeXml(text);
  const valid = XMLValidator.validate(text);
  if (valid !== true) {
    throw new ConversionError('corrupt_input', `The XML is not valid: ${valid.err.msg} (line ${valid.err.line}).`);
  }
  const parser = new XMLParser({
    ignoreAttributes: !o.attributes,
    attributeNamePrefix: '@',
    textNodeName: '#text',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    ignoreDeclaration: true,
    ignorePiTags: true,
    processEntities: true,
    htmlEntities: false,
  });
  const warnings: string[] = [];
  if (/<!--/.test(text)) warnings.push('XML comments are not representable in JSON and were dropped.');
  const value = parser.parse(text) as unknown;
  return { text: JSON.stringify(value, null, o.pretty ? 2 : 0) + '\n', warnings };
}

const XML_NAME = /^[A-Za-z_][\w.-]*$/;

/** Make every key a valid XML element name (keeping @attributes and #text), reporting changes. */
function xmlSafeKeys(value: unknown, renamed: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((v) => xmlSafeKeys(v, renamed));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => {
        if (k === '#text' || (k.startsWith('@') && XML_NAME.test(k.slice(1))) || XML_NAME.test(k)) return [k, xmlSafeKeys(v, renamed)];
        const safe = (/^[A-Za-z_]/.test(k) ? '' : '_') + k.replace(/[^\w.-]/g, '_');
        renamed.add(k);
        return [safe, xmlSafeKeys(v, renamed)];
      }),
    );
  }
  return value;
}

export function jsonToXml(text: string, opts: Partial<ReturnType<typeof JsonXmlOptionsSchema.parse>> = {}): TextResult {
  const o = JsonXmlOptionsSchema.parse(opts);
  const warnings: string[] = [];
  const precision = precisionWarning(text);
  if (precision) warnings.push(precision);
  const value = jsonParse(text);
  const renamed = new Set<string>();
  let doc: Record<string, unknown>;
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && XML_NAME.test(Object.keys(value)[0]!)) {
    doc = xmlSafeKeys(value, renamed) as Record<string, unknown>;
  } else if (Array.isArray(value)) {
    doc = { [o.rootName]: { item: xmlSafeKeys(value, renamed) } };
  } else {
    doc = { [o.rootName]: xmlSafeKeys(value, renamed) };
  }
  if (renamed.size) warnings.push(`${renamed.size} key${renamed.size === 1 ? ' is' : 's are'} not valid XML names and ${renamed.size === 1 ? 'was' : 'were'} adjusted (e.g. “${[...renamed][0]}”).`);
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: '@',
    textNodeName: '#text',
    format: o.pretty,
    indentBy: '  ',
    suppressEmptyNode: true,
    processEntities: true,
  });
  const body = builder.build(doc) as string;
  return { text: `<?xml version="1.0" encoding="UTF-8"?>\n${body.trim()}\n`, warnings };
}

/* ---------- TOML ---------- */

export function tomlToJson(text: string, opts: Partial<ReturnType<typeof TomlJsonOptionsSchema.parse>> = {}): TextResult {
  const o = TomlJsonOptionsSchema.parse(opts);
  let value: unknown;
  try {
    value = parseToml(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : 'Invalid TOML';
    throw new ConversionError('corrupt_input', `The TOML is not valid: ${msg}`);
  }
  const warnings: string[] = [];
  if (/(^|\s)#/m.test(text)) warnings.push('TOML comments are not representable in JSON and were dropped.');
  const json = JSON.stringify(value, (_k, v: unknown) => (v instanceof Date ? (v as Date & { toISOString(): string }).toISOString() : v), o.indent || undefined);
  return { text: json + '\n', warnings };
}

function dropNulls(value: unknown, count: { n: number }): unknown {
  if (Array.isArray(value)) return value.filter((v) => (v === null ? (count.n++, false) : true)).map((v) => dropNulls(v, count));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => (v === null ? (count.n++, false) : true))
        .map(([k, v]) => [k, dropNulls(v, count)]),
    );
  }
  return value;
}

export function jsonToToml(text: string): TextResult {
  const warnings: string[] = [];
  const precision = precisionWarning(text);
  if (precision) warnings.push(precision);
  const value = jsonParse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ConversionError('invalid_options', 'TOML needs an object (key/value table) at the top level, not an array or a single value.');
  }
  const count = { n: 0 };
  const clean = dropNulls(value, count);
  if (count.n) warnings.push(`${count.n} null value${count.n === 1 ? ' was' : 's were'} left out: TOML has no null.`);
  try {
    return { text: stringifyToml(clean as Record<string, unknown>) + '\n', warnings };
  } catch (err) {
    throw new ConversionError('invalid_options', `This JSON cannot be written as TOML: ${err instanceof Error ? err.message : ''}`);
  }
}

const MIME: Record<string, string> = {
  xml: 'application/xml',
  toml: 'application/toml',
  json: 'application/json',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  yaml: 'application/yaml',
  txt: 'text/plain',
};
const DELIM: Record<string, string> = { csv: ',', tsv: '\t' };

export const dataAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const limit = getLimits('data', 'desktop').maxInputBytes;
  if (input.bytes.length > limit) throw new ConversionError('file_too_large', `Data files are limited to ${limit / 1048576} MB in the browser.`);
  const decoded = decodeText(input.bytes);
  decoded.warnings.forEach((w) => ctx.warn(w));
  ctx.progress(null, 'Converting');
  const { from, to } = edge;
  let result: TextResult;
  if (edge.action === 'data.format') result = formatJson(decoded.text, options);
  else if ((from === 'csv' || from === 'tsv') && to === 'json') result = csvToJson(decoded.text, { ...options, forceDelimiter: from === 'tsv' ? '\t' : undefined });
  else if (from === 'json' && (to === 'csv' || to === 'tsv')) result = jsonToCsv(decoded.text, DELIM[to]!, options);
  else if ((from === 'csv' || from === 'tsv') && (to === 'csv' || to === 'tsv')) result = csvToCsv(decoded.text, DELIM[from]!, DELIM[to]!, options);
  else if (from === 'json' && to === 'yaml') result = jsonToYaml(decoded.text, options);
  else if (from === 'yaml' && to === 'json') result = yamlToJson(decoded.text, options);
  else if (from === 'xml' && to === 'json') result = xmlToJson(decoded.text, options);
  else if (from === 'json' && to === 'xml') result = jsonToXml(decoded.text, options);
  else if (from === 'toml' && to === 'json') result = tomlToJson(decoded.text, options);
  else if (from === 'json' && to === 'toml') result = jsonToToml(decoded.text);
  else throw new ConversionError('unsupported_format', `No data conversion from ${from} to ${to}.`);
  result.warnings.forEach((w) => ctx.warn(w));
  const ext = to === 'yaml' ? 'yaml' : to;
  const suffix = edge.action === 'data.format' ? (options.mode === 'minify' ? '.min' : '.formatted') : '';
  const out: EngineOutput = {
    name: outputName(input.name, ext, suffix),
    formatId: to,
    mime: MIME[to] ?? 'text/plain',
    bytes: new TextEncoder().encode(result.text),
  };
  return [out];
};
