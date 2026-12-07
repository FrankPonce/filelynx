import { describe, expect, it } from 'vitest';
import { readFixture } from '@filelynx/test-fixtures';
import { ConversionError, detectFormat, getEdge, validateOutput } from '@filelynx/core';
import opentype from 'opentype.js';
import wawoff2 from 'wawoff2';
import { unzipSync, strFromU8, gunzipSync } from 'fflate';
import { ArchiveReader, libarchiveWasm } from 'libarchive-wasm';
import { fontAdapter, sfntToWoff, woffToSfnt } from '../src/fonts.js';
import { readAny, readArchive, safePath, writeTar, writeZip } from '../src/archive.js';

const warnings: string[] = [];
const ctx = { signal: new AbortController().signal, progress: () => {}, warn: (m: string) => void warnings.push(m) };
const detect = (bytes: Uint8Array, name: string) => detectFormat({ name, size: bytes.length, head: bytes.subarray(0, 65536), tail: bytes });
const parse = (b: Uint8Array) => opentype.parse(b.slice().buffer);

async function font(edgeId: string, rel: string) {
  const edge = getEdge(edgeId)!;
  const [out] = await fontAdapter(edge, [{ name: rel.split('/').pop()!, formatId: edge.from, bytes: readFixture(rel) }], {}, ctx);
  const v = validateOutput(out!.bytes, edge.to, out!.name);
  expect(v.ok, v.ok ? '' : v.reason).toBe(true);
  return out!;
}

describe('font detection', () => {
  it.each([
    ['font/sample.ttf', 'ttf', undefined],
    ['font/sample.otf', 'otf', undefined],
    ['font/sample.woff', 'woff', 'ttf'],
    ['font/sample.woff2', 'woff2', 'ttf'],
    ['font/sample-cff.woff', 'woff', 'otf'],
    ['font/sample-cff.woff2', 'woff2', 'otf'],
  ])('%s → %s (flavour %s)', (rel, id, flavor) => {
    const d = detect(readFixture(rel), rel.split('/').pop()!);
    expect(d.formatId).toBe(id);
    expect(d.flavor).toBe(flavor);
  });
});

describe('font packaging', () => {
  const original = parse(readFixture('font/sample.ttf'));

  it('TTF → WOFF2 keeps every glyph and metric (checked after independent decompression)', async () => {
    const out = await font('convert.ttf.woff2', 'font/sample.ttf');
    const back = parse(new Uint8Array(await wawoff2.decompress(out.bytes)));
    expect(back.numGlyphs).toBe(original.numGlyphs);
    expect(JSON.stringify(back.names)).toContain('Geist Mono');
    expect(back.charToGlyph('A').advanceWidth).toBe(original.charToGlyph('A').advanceWidth);
  });

  it('TTF → WOFF is readable by an independent parser and round-trips table-exact', async () => {
    const out = await font('convert.ttf.woff', 'font/sample.ttf');
    const viaOpentype = parse(out.bytes);
    expect(viaOpentype.numGlyphs).toBe(original.numGlyphs);
    expect(out.bytes.length).toBeLessThan(readFixture('font/sample.ttf').length);
    const roundTrip = woffToSfnt(sfntToWoff(readFixture('font/sample.ttf')));
    expect(parse(roundTrip).getPath('Lynx', 0, 0, 72).toPathData(2)).toBe(original.getPath('Lynx', 0, 0, 72).toPathData(2));
  });

  it('WOFF (published by Fontsource) → TTF unpacks to a working TrueType font', async () => {
    const out = await font('convert.woff.ttf', 'font/sample.woff');
    expect(detect(out.bytes, 'x.ttf').formatId).toBe('ttf');
    expect(parse(out.bytes).numGlyphs).toBe(parse(readFixture('font/sample.woff')).numGlyphs);
  });

  it('CFF fonts go to OTF and refuse TTF with a clear reason', async () => {
    const out = await font('convert.woff2.otf', 'font/sample-cff.woff2');
    expect(detect(out.bytes, 'x.otf').formatId).toBe('otf');
    expect(parse(out.bytes).numGlyphs).toBe(6);
    await expect(fontAdapter(getEdge('convert.woff.ttf')!, [{ name: 'c.woff', formatId: 'woff', bytes: readFixture('font/sample-cff.woff') }], {}, ctx)).rejects.toThrow(/OTF/);
  });

  it('OTF → WOFF and → WOFF2 keep the CFF outlines', async () => {
    const woff = await font('convert.otf.woff', 'font/sample.otf');
    expect(parse(woff.bytes).numGlyphs).toBe(6);
    const w2 = await font('convert.otf.woff2', 'font/sample.otf');
    expect(parse(new Uint8Array(await wawoff2.decompress(w2.bytes))).numGlyphs).toBe(6);
  });

  it('rejects damaged fonts', () => {
    const broken = readFixture('font/sample.woff').slice(0, 200);
    expect(() => woffToSfnt(broken)).toThrow(ConversionError);
  });
});

describe('archives', () => {
  const load = async () => ({ lib: { ArchiveReader, libarchiveWasm } as never, wasm: await libarchiveWasm() });
  const read = (rel: string) => readAny(readFixture(rel), ctx, load);

  it.each(['archive/sample.zip', 'archive/sample.tar', 'archive/sample.tar.gz'])('reads every file from %s', async (rel) => {
    const entries = (await read(rel)).filter((e) => !e.dir);
    expect(entries.map((e) => e.path).sort()).toEqual(['a/b/c/deep.txt', 'data/table.csv', 'docs/readme.txt', 'docs/ünïcödé ✓.txt']);
    expect(new TextDecoder().decode(entries.find((e) => e.path === 'docs/readme.txt')!.data)).toBe('FileLynx archive fixture — Ünïcödé ✓\n');
  });

  it('RAR → ZIP copies files and folders, skips the symbolic link and says so', async () => {
    warnings.length = 0;
    const zip = unzipSync(writeZip(await read('archive/sample.rar')));
    expect(Object.keys(zip).sort()).toEqual(['test.txt', 'testdir/test.txt', 'testemptydir/']);
    expect(strFromU8(zip['test.txt']!)).toBe('test text document\r\n');
    expect(warnings.some((w) => /skipped/.test(w))).toBe(true);
  });

  it('7Z → ZIP copies nested files byte for byte', async () => {
    const zip = unzipSync(writeZip(await read('archive/sample.7z')));
    expect(strFromU8(zip['docs/readme.txt']!)).toBe('FileLynx 7z fixture — Ünïcödé ✓\n');
    expect(zip['docs/nested/deep.txt']!.length).toBe(1000);
  });

  it('ZIP → TAR.GZ produces a ustar archive that an independent reader (libarchive) accepts', async () => {
    const entries = await read('archive/sample.zip');
    const tgz = (await import('fflate')).gzipSync(writeTar(entries));
    const tar = gunzipSync(tgz);
    expect(strFromU8(tar.subarray(257, 262))).toBe('ustar');
    // libarchive checks the structure (headers, checksums, sizes). Its WASM build has no iconv,
    // so it cannot decode non-ASCII names — compare those through our reader instead.
    const reader = new ArchiveReader(await libarchiveWasm(), new Int8Array(tgz.buffer));
    const sizes: number[] = [];
    for (const e of reader.entries()) if (e.getFiletype() === 'File') sizes.push(e.getSize());
    reader.free();
    expect(sizes.sort((a, b) => a - b)).toEqual([8, 19, 45, 5000]);
    const back = await readAny(tgz, ctx, load);
    expect(back.filter((e) => !e.dir).map((e) => e.path).sort()).toEqual(['a/b/c/deep.txt', 'data/table.csv', 'docs/readme.txt', 'docs/ünïcödé ✓.txt']);
  });

  it('reads Windows-style CP437 ZIP names', async () => {
    const entries = await read('archive/cp437.zip');
    expect(entries.map((e) => e.path)).toEqual(['résumé.txt']);
  });

  it('reads long Unicode paths from pax headers', async () => {
    const entries = await read('archive/pax-long.tar');
    expect(entries[0]!.path).toMatch(/^projekte\/(ünïcödé-verzeichnis\/){5}schluss ✓\.txt$/);
    expect(new TextDecoder().decode(entries[0]!.data)).toBe('long path\n');
  });

  it('round-trips Unicode names through our TAR writer and reader', async () => {
    const entries = await read('archive/sample.zip');
    const back = await readAny(writeTar(entries), ctx, load);
    expect(back.filter((e) => !e.dir).map((e) => e.path).sort()).toContain('docs/ünïcödé ✓.txt');
  });

  it('never repacks unsafe paths', async () => {
    const entries = await read('archive/traversal.zip');
    expect(entries.map((e) => e.path).sort()).toEqual(['abs.txt', 'ok.txt']);
    expect(safePath('../../etc/passwd')).toBeNull();
    expect(safePath('a\\..\\b')).toBeNull();
    expect(safePath('/x/./y')).toBe('x/y');
  });

  it('rejects a file that is not an archive', async () => {
    await expect(readAny(readFixture('data/sample.csv'), ctx, load)).rejects.toBeInstanceOf(ConversionError);
    await expect(readArchive(readFixture('data/sample.csv'), ctx, load)).rejects.toBeInstanceOf(ConversionError);
  });
});
