/**
 * Font containers: TTF/OTF (sfnt) ⇄ WOFF ⇄ WOFF2. These are *packaging* conversions:
 * the glyph outlines, metrics and names are unchanged. WOFF 1.0 is implemented here
 * (zlib per table, W3C WOFF spec); WOFF2 uses Google's woff2 via fonteditor-core (MIT).
 * TTF ⇄ OTF outline conversion (TrueType ⇄ CFF curves) is deliberately not offered.
 */
import { ConversionError, getLimits, outputName } from '@filelynx/core';
import { unzlibSync, zlibSync } from 'fflate';
import type { AdapterFn } from './types.js';

const MIME: Record<string, string> = { ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };

const tag = (b: Uint8Array, o: number) => String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);
const pad4 = (n: number) => (n + 3) & ~3;

/** sfnt flavor from the first four bytes: TrueType outlines (ttf) or CFF (otf). */
export function sfntFlavor(bytes: Uint8Array): 'ttf' | 'otf' | null {
  const t = tag(bytes, 0);
  if (t === 'OTTO') return 'otf';
  if (t === 'true' || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)) return 'ttf';
  return null;
}

interface Table {
  tag: string;
  checksum: number;
  data: Uint8Array;
}

function readSfnt(bytes: Uint8Array): { flavor: number; tables: Table[] } {
  if (bytes.length < 12 || !sfntFlavor(bytes)) throw new ConversionError('corrupt_input', 'This is not a TrueType or OpenType font.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numTables = v.getUint16(4);
  if (numTables === 0 || numTables > 512 || 12 + numTables * 16 > bytes.length) throw new ConversionError('corrupt_input', 'The font’s table directory is damaged.');
  const tables: Table[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    const offset = v.getUint32(o + 8);
    const length = v.getUint32(o + 12);
    if (offset + length > bytes.length) throw new ConversionError('corrupt_input', `The font table “${tag(bytes, o)}” runs past the end of the file.`);
    tables.push({ tag: tag(bytes, o), checksum: v.getUint32(o + 4), data: bytes.subarray(offset, offset + length) });
  }
  return { flavor: v.getUint32(0), tables };
}

function writeSfnt(flavor: number, tables: Table[]): Uint8Array {
  const sorted = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const n = sorted.length;
  const entrySelector = Math.floor(Math.log2(n));
  const searchRange = 2 ** entrySelector * 16;
  const headerSize = 12 + n * 16;
  const total = headerSize + sorted.reduce((s, t) => s + pad4(t.data.length), 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, flavor);
  v.setUint16(4, n);
  v.setUint16(6, searchRange);
  v.setUint16(8, entrySelector);
  v.setUint16(10, n * 16 - searchRange);
  let offset = headerSize;
  sorted.forEach((t, i) => {
    const o = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[o + k] = t.tag.charCodeAt(k);
    v.setUint32(o + 4, t.checksum);
    v.setUint32(o + 8, offset);
    v.setUint32(o + 12, t.data.length);
    out.set(t.data, offset);
    offset += pad4(t.data.length);
  });
  return out;
}

/** WOFF 1.0: each table zlib-compressed when that makes it smaller. */
export function sfntToWoff(bytes: Uint8Array): Uint8Array {
  const { flavor, tables } = readSfnt(bytes);
  const sorted = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const packed = sorted.map((t) => {
    const z = zlibSync(t.data, { level: 9 });
    return { ...t, stored: z.length < t.data.length ? z : t.data };
  });
  const headerSize = 44 + packed.length * 20;
  const total = headerSize + packed.reduce((s, t) => s + pad4(t.stored.length), 0);
  const sfntSize = 12 + packed.length * 16 + packed.reduce((s, t) => s + pad4(t.data.length), 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x774f4646); // 'wOFF'
  v.setUint32(4, flavor);
  v.setUint32(8, total);
  v.setUint16(12, packed.length);
  v.setUint32(16, sfntSize);
  v.setUint16(20, 1); // version 1.0 of this WOFF
  let offset = headerSize;
  packed.forEach((t, i) => {
    const o = 44 + i * 20;
    for (let k = 0; k < 4; k++) out[o + k] = t.tag.charCodeAt(k);
    v.setUint32(o + 4, offset);
    v.setUint32(o + 8, t.stored.length);
    v.setUint32(o + 12, t.data.length);
    v.setUint32(o + 16, t.checksum);
    out.set(t.stored, offset);
    offset += pad4(t.stored.length);
  });
  return out;
}

export function woffToSfnt(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 44 || tag(bytes, 0) !== 'wOFF') throw new ConversionError('corrupt_input', 'This is not a WOFF font.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flavor = v.getUint32(4);
  const numTables = v.getUint16(12);
  if (44 + numTables * 20 > bytes.length) throw new ConversionError('corrupt_input', 'The WOFF table directory is damaged.');
  const limit = getLimits('office', 'desktop').maxExpandedBytes ?? 200 * 1048576;
  let expanded = 0;
  const tables: Table[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 44 + i * 20;
    const offset = v.getUint32(o + 4);
    const compLength = v.getUint32(o + 8);
    const origLength = v.getUint32(o + 12);
    expanded += origLength;
    if (offset + compLength > bytes.length || expanded > limit) throw new ConversionError('corrupt_input', 'The WOFF file is damaged or expands too far.');
    const stored = bytes.subarray(offset, offset + compLength);
    let data: Uint8Array;
    try {
      data = compLength < origLength ? unzlibSync(stored, { out: new Uint8Array(origLength) }) : stored;
    } catch {
      throw new ConversionError('corrupt_input', `The WOFF table “${tag(bytes, o)}” could not be decompressed.`);
    }
    if (data.length !== origLength) throw new ConversionError('corrupt_input', `The WOFF table “${tag(bytes, o)}” has the wrong size.`);
    tables.push({ tag: tag(bytes, o), checksum: v.getUint32(o + 16), data });
  }
  return writeSfnt(flavor, tables);
}

async function woff2() {
  const { woff2Compress, woff2Decompress } = await import('./woff2.js');
  return { compress: woff2Compress, decompress: woff2Decompress };
}

export const fontAdapter: AdapterFn = async (edge, inputs, _options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const max = getLimits('office', 'desktop').maxInputBytes;
  if (input.bytes.length > max) throw new ConversionError('file_too_large', `Fonts are limited to ${max / 1048576} MB in the browser.`);
  ctx.progress(null, 'Repacking the font');
  const { from, to } = edge;
  // Unpack to a plain sfnt first.
  let sfnt: Uint8Array;
  if (from === 'woff') sfnt = woffToSfnt(input.bytes);
  else if (from === 'woff2') {
    try {
      sfnt = new Uint8Array(await (await woff2()).decompress(input.bytes));
    } catch {
      throw new ConversionError('corrupt_input', 'This WOFF2 font could not be decompressed.');
    }
  } else sfnt = input.bytes;
  const flavor = sfntFlavor(sfnt);
  if (!flavor) throw new ConversionError('corrupt_input', 'This font file is damaged.');
  if ((to === 'ttf' || to === 'otf') && flavor !== to) {
    throw new ConversionError(
      'unsupported_format',
      flavor === 'otf' ? 'This font has PostScript (CFF) outlines, so it unpacks to OTF, not TTF.' : 'This font has TrueType outlines, so it unpacks to TTF, not OTF.',
      `Choose ${flavor.toUpperCase()} as the output.`,
    );
  }
  let bytes: Uint8Array;
  if (to === 'woff') bytes = sfntToWoff(sfnt);
  else if (to === 'woff2') bytes = new Uint8Array(await (await woff2()).compress(sfnt));
  else bytes = sfnt;
  return [{ name: outputName(input.name, to), formatId: to, mime: MIME[to] ?? 'application/octet-stream', bytes }];
};
