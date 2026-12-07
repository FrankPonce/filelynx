import { describe, expect, it } from 'vitest';
import { readFixture } from '@filelynx/test-fixtures';
import Papa from 'papaparse';
import YAML from 'yaml';
import { ConversionError, getEdge } from '@filelynx/core';
import { csvToCsv, csvToJson, dataAdapter, decodeText, formatJson, jsonToCsv, jsonToYaml, yamlToJson } from '../src/data.js';

const text = (rel: string) => decodeText(readFixture(rel)).text;
const ctx = () => {
  const warnings: string[] = [];
  return { warnings, ctx: { signal: new AbortController().signal, progress: () => {}, warn: (w: string) => warnings.push(w) } };
};

describe('CSV -> JSON', () => {
  it('preserves Unicode, quotes, multi-line cells and strips the BOM', () => {
    const out = JSON.parse(csvToJson(text('data/sample.csv')).text) as Array<Record<string, string>>;
    expect(out).toHaveLength(4);
    expect(Object.keys(out[0]!)).toEqual(['id', 'name', 'city', 'notes', 'amount']);
    expect(out[0]!.name).toBe('Äiti Mäkinen');
    expect(out[0]!.notes).toBe('Says "hei", then leaves');
    expect(out[1]!.city).toBe('東京');
    expect(out[1]!.notes).toBe('Line one\nLine two');
    expect(out[2]!.name).toBe('Zoë 🦊');
    expect(out[2]!.city).toBe('Paris, FR');
    expect(out[3]!.city).toBe('');
    // No type coercion by default: values stay exactly as written.
    expect(out[0]!.amount).toBe('12.50');
  });

  it('infers types only when asked', () => {
    const out = JSON.parse(csvToJson(text('data/sample.csv'), { dynamicTyping: true }).text) as Array<Record<string, unknown>>;
    expect(out[1]!.amount).toBe(-3);
  });

  it('reads TSV', () => {
    const out = JSON.parse(csvToJson(text('data/sample.tsv'), { forceDelimiter: '\t' } as never).text);
    expect(out).toEqual([{ id: '1', name: 'Åsa', score: '9.5' }, { id: '2', name: 'Björn', score: '7' }]);
  });
});

describe('JSON -> CSV', () => {
  it('flattens nested objects and keeps arrays as JSON text', () => {
    const r = jsonToCsv(text('data/sample.json'), ',', { safeMode: false });
    const parsed = Papa.parse<string[]>(r.text.trim(), { header: false }).data;
    expect(parsed[0]).toEqual(['id', 'name', 'tags', 'address.city', 'address.zip', 'active', 'note', 'big']);
    expect(parsed[1]).toEqual(['1', 'Ada', '["math","engines"]', 'London', 'NW1', 'true', '', '']);
    expect(parsed[3]![1]).toBe('Émilie 🦊');
    expect(parsed[2]![6]).toBe('@risk');
  });

  it('neutralises formula injection in safe mode and reports it', () => {
    const r = jsonToCsv(JSON.stringify([{ a: '=1+1', b: '-5', c: '@SUM(A1)' }]), ',', { safeMode: true });
    const parsed = Papa.parse<string[]>(r.text.trim()).data;
    expect(parsed[1]).toEqual(["'=1+1", '-5', "'@SUM(A1)"]);
    expect(r.warnings.join(' ')).toMatch(/prefixed 2 cells/);
  });

  it('warns about integers beyond IEEE-754 precision', () => {
    const r = jsonToCsv(text('data/sample.json'), ',', {});
    expect(r.warnings.join(' ')).toMatch(/exceed JavaScript precision/);
  });

  it('round-trips CSV -> JSON -> CSV without losing values', () => {
    const json = csvToJson(text('data/sample.csv')).text;
    const csv = jsonToCsv(json, ',', { safeMode: false }).text;
    const again = JSON.parse(csvToJson(csv).text);
    expect(again).toEqual(JSON.parse(json));
  });

  it('rejects JSON that is not tabular, with a useful message', () => {
    expect(() => jsonToCsv('42', ',')).toThrow(ConversionError);
    expect(() => jsonToCsv(text('data/malformed.json'), ',')).toThrow(/not valid/);
  });
});

describe('CSV <-> TSV', () => {
  it('converts delimiters and preserves every cell', () => {
    const tsv = csvToCsv(text('data/sample.csv'), ',', '\t').text;
    const a = Papa.parse<string[]>(text('data/sample.csv'), { skipEmptyLines: 'greedy' }).data;
    const b = Papa.parse<string[]>(tsv, { delimiter: '\t', skipEmptyLines: 'greedy' }).data;
    expect(b).toEqual(a);
  });
});

describe('JSON <-> YAML', () => {
  it('round-trips JSON through YAML', () => {
    const src = { a: 1, b: [true, null, 'x: y'], c: { d: 'multi\nline' } };
    const yaml = jsonToYaml(JSON.stringify(src)).text;
    expect(YAML.parse(yaml)).toEqual(src);
    expect(JSON.parse(yamlToJson(yaml).text)).toEqual(src);
  });

  it('expands merge keys and anchors and drops comments with a warning', () => {
    const r = yamlToJson(text('data/sample.yaml'));
    const out = JSON.parse(r.text);
    expect(out.service).toEqual({ retries: 3, timeout: 30, name: 'filelynx', ports: [80, 443], enabled: true });
    expect(Object.keys(out.service)).not.toContain('<<');
    expect(r.warnings.join(' ')).toMatch(/comments/);
  });

  it('quotes strings that would otherwise read back as other types', () => {
    const src = { a: '1.0', b: 'true', c: 'null', d: '007', e: 'plain' };
    const yaml = jsonToYaml(JSON.stringify(src)).text;
    expect(yaml).not.toMatch(/^a: 1\.0$/m);
    expect(JSON.parse(yamlToJson(yaml).text)).toEqual(src);
  });

  it('refuses alias bombs and custom tags', () => {
    expect(() => yamlToJson(text('data/bomb.yaml'))).toThrow(ConversionError);
    expect(() => yamlToJson(text('data/custom-tag.yaml'))).toThrow(/tag/i);
  });
});

describe('JSON formatting', () => {
  it('pretty-prints, minifies and sorts keys', () => {
    expect(formatJson('{"b":1,"a":{"d":2,"c":3}}', { mode: 'minify', sortKeys: true }).text).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(formatJson('[1,2]', { mode: 'pretty', indent: 2 }).text).toBe('[\n  1,\n  2\n]\n');
  });
  it('reports syntax errors instead of producing output', () => {
    expect(() => formatJson('{"a":')).toThrow(ConversionError);
  });
});

describe('dataAdapter', () => {
  it('runs a registry edge end to end and names the output', async () => {
    const { ctx: c } = ctx();
    const [out] = await dataAdapter(getEdge('convert.csv.json')!, [{ name: 'people.csv', formatId: 'csv', bytes: readFixture('data/sample.csv') }], {}, c);
    expect(out!.name).toBe('people.json');
    expect(out!.mime).toBe('application/json');
    expect(JSON.parse(new TextDecoder().decode(out!.bytes))).toHaveLength(4);
  });

  it('decodes UTF-16 and falls back from invalid UTF-8 with a warning', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0xe4, 0x00]);
    expect(decodeText(utf16).text).toBe('aä');
    const latin1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9]);
    const r = decodeText(latin1);
    expect(r.text).toBe('café');
    expect(r.warnings).toHaveLength(1);
  });
});
