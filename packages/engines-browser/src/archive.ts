/**
 * Archives: ZIP, TAR and TAR.GZ are read here (exact UTF-8 / CP437 names); 7Z and RAR through
 * libarchive (BSD-2, via libarchive-wasm, MIT). Writes ZIP (fflate), TAR (POSIX ustar) and TAR.GZ. Entries are repacked
 * byte-for-byte; only the container changes. Encrypted archives are refused, not guessed at.
 */
import { ConversionError, getLimits, outputName } from '@filelynx/core';
import { gunzipSync, gzipSync, inflateSync, zipSync, type Zippable } from 'fflate';
import type { AdapterFn, EngineContext } from './types.js';
import { throwIfAborted } from './types.js';

export interface Entry {
  path: string;
  data: Uint8Array;
  mtime: Date;
  dir: boolean;
}

const MIME: Record<string, string> = { zip: 'application/zip', tar: 'application/x-tar', tgz: 'application/gzip' };
const EXT: Record<string, string> = { zip: 'zip', tar: 'tar', tgz: 'tar.gz' };

/** Archive paths are never trusted: no absolute paths, no "..", no backslashes, no control characters. */
export function safePath(raw: string): string | null {
  const parts = raw
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p !== '' && p !== '.');
  if (parts.some((p) => p === '..')) return null;
  const clean = parts.map((p) => p.replace(/[\u0000-\u001f]/g, '_')).join('/');
  return clean || null;
}

/* ---------- reading ZIP and TAR ourselves (exact UTF-8 names) ---------- */

const utf8 = new TextDecoder('utf-8', { fatal: true });
// IBM code page 437, the default for ZIP names without the UTF-8 flag (Windows Explorer, old tools).
const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

function decodeName(raw: Uint8Array, utf8Flag: boolean): string {
  if (utf8Flag) return new TextDecoder().decode(raw);
  // Many tools write UTF-8 without setting the flag; prefer it whenever the bytes are valid UTF-8.
  try {
    return utf8.decode(raw);
  } catch {
    let s = '';
    for (const b of raw) s += b < 0x80 ? String.fromCharCode(b) : CP437_HIGH[b - 0x80];
    return s;
  }
}

interface Budget {
  expanded: number;
  entries: number;
}

function spend(budget: Budget, bytes: number): void {
  const limits = getLimits('archive', 'desktop');
  budget.expanded += bytes;
  budget.entries += 1;
  if (budget.entries > (limits.maxEntries ?? 20_000)) throw new ConversionError('resource_limit', `This archive has more than ${limits.maxEntries} entries.`);
  if (budget.expanded > (limits.maxExpandedBytes ?? Infinity)) throw new ConversionError('resource_limit', 'This archive expands to more data than the browser can safely handle.');
}

function dosTime(date: number, time: number): Date {
  return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
}

/** ZIP via the central directory: stored and deflated entries; encryption and ZIP64 are refused. */
export function readZip(bytes: Uint8Array, ctx: EngineContext): Entry[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ConversionError('corrupt_input', 'This ZIP file is damaged or incomplete (no central directory).');
  const count = v.getUint16(eocd + 10, true);
  let o = v.getUint32(eocd + 16, true);
  if (count === 0xffff || o === 0xffffffff) throw new ConversionError('file_too_large', 'ZIP64 archives (over 4 GB or 65,535 entries) are not supported in the browser.');
  const entries: Entry[] = [];
  const budget: Budget = { expanded: 0, entries: 0 };
  let skipped = 0;
  for (let n = 0; n < count; n++) {
    throwIfAborted(ctx.signal);
    if (o + 46 > bytes.length || v.getUint32(o, true) !== 0x02014b50) throw new ConversionError('corrupt_input', 'This ZIP file’s directory is damaged.');
    const flags = v.getUint16(o + 8, true);
    const method = v.getUint16(o + 10, true);
    const mtime = dosTime(v.getUint16(o + 14, true), v.getUint16(o + 12, true));
    const compSize = v.getUint32(o + 20, true);
    const size = v.getUint32(o + 24, true);
    const nameLen = v.getUint16(o + 28, true);
    const extraLen = v.getUint16(o + 30, true);
    const commentLen = v.getUint16(o + 32, true);
    const externalAttr = v.getUint32(o + 38, true);
    const localOffset = v.getUint32(o + 42, true);
    const rawName = bytes.subarray(o + 46, o + 46 + nameLen);
    o += 46 + nameLen + extraLen + commentLen;
    if (flags & 1) throw new ConversionError('encrypted', 'This archive is password-protected.', 'Extract it with its password in another app first.');
    const name = decodeName(rawName, (flags & 0x800) !== 0);
    const isLink = ((externalAttr >>> 16) & 0o170000) === 0o120000;
    const path = safePath(name);
    if (!path || isLink) {
      skipped++;
      continue;
    }
    if (name.endsWith('/')) {
      entries.push({ path: path + '/', data: new Uint8Array(0), mtime, dir: true });
      continue;
    }
    spend(budget, size);
    if (localOffset + 30 > bytes.length || v.getUint32(localOffset, true) !== 0x04034b50) throw new ConversionError('corrupt_input', `“${path}” could not be found in the archive.`);
    const start = localOffset + 30 + v.getUint16(localOffset + 26, true) + v.getUint16(localOffset + 28, true);
    const payload = bytes.subarray(start, start + compSize);
    let data: Uint8Array;
    if (method === 0) data = payload.slice();
    else if (method === 8) {
      try {
        data = inflateSync(payload, { out: new Uint8Array(size) });
      } catch {
        throw new ConversionError('corrupt_input', `“${path}” is damaged inside the archive.`);
      }
    } else throw new ConversionError('unsupported_codec', `“${path}” uses a ZIP compression method (${method}) FileLynx cannot read yet.`);
    if (data.length !== size) throw new ConversionError('corrupt_input', `“${path}” has the wrong size inside the archive.`);
    entries.push({ path, data, mtime, dir: false });
  }
  if (skipped) ctx.warn(`${skipped} entr${skipped === 1 ? 'y was' : 'ies were'} skipped: links or unsafe paths (such as “../”) are never copied.`);
  return entries;
}

function tarString(b: Uint8Array): string {
  const end = b.indexOf(0);
  return new TextDecoder().decode(end >= 0 ? b.subarray(0, end) : b);
}
function tarOctal(b: Uint8Array): number {
  const s = tarString(b).trim();
  return s ? parseInt(s, 8) : 0;
}

/** POSIX ustar with pax ("x") and GNU long-name ("L") headers; links and devices are skipped. */
export function readTar(bytes: Uint8Array, ctx: EngineContext): Entry[] {
  const entries: Entry[] = [];
  const budget: Budget = { expanded: 0, entries: 0 };
  let skipped = 0;
  let longName: string | null = null;
  let o = 0;
  while (o + 512 <= bytes.length) {
    throwIfAborted(ctx.signal);
    const h = bytes.subarray(o, o + 512);
    if (h.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i]!;
    if (sum !== tarOctal(h.subarray(148, 156))) throw new ConversionError('corrupt_input', 'This TAR archive is damaged (bad header checksum).');
    const size = tarOctal(h.subarray(124, 136));
    const type = String.fromCharCode(h[156]!);
    const data = bytes.subarray(o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      const path = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(new TextDecoder().decode(data))?.[1];
      if (path) longName = path;
      continue;
    }
    if (type === 'L') {
      longName = tarString(data);
      continue;
    }
    if (type === 'g') continue;
    const prefix = tarString(h.subarray(345, 500));
    const name = longName ?? (prefix ? `${prefix}/${tarString(h.subarray(0, 100))}` : tarString(h.subarray(0, 100)));
    longName = null;
    const mtime = new Date(tarOctal(h.subarray(136, 148)) * 1000);
    const path = safePath(name);
    if (!path || (type !== '0' && type !== '\0' && type !== '5' && type !== '7')) {
      skipped++;
      continue;
    }
    if (type === '5') {
      entries.push({ path: path + '/', data: new Uint8Array(0), mtime, dir: true });
      continue;
    }
    spend(budget, size);
    if (data.length !== size) throw new ConversionError('corrupt_input', 'This TAR archive is truncated.');
    entries.push({ path, data: data.slice(), mtime, dir: false });
  }
  if (skipped) ctx.warn(`${skipped} entr${skipped === 1 ? 'y was' : 'ies were'} skipped: links, special files or unsafe paths (such as “../”) are never copied.`);
  return entries;
}

export function readTgz(bytes: Uint8Array, ctx: EngineContext): Entry[] {
  // The gzip trailer states the uncompressed size (mod 2^32): check it before inflating.
  const declared = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4, 4).getUint32(0, true);
  const limit = getLimits('archive', 'desktop').maxExpandedBytes ?? Infinity;
  if (declared > limit) throw new ConversionError('resource_limit', 'This archive expands to more data than the browser can safely handle.');
  let tar: Uint8Array;
  try {
    tar = gunzipSync(bytes);
  } catch {
    throw new ConversionError('corrupt_input', 'This TAR.GZ file is damaged or incomplete.');
  }
  if (tar.length > limit) throw new ConversionError('resource_limit', 'This archive expands to more data than the browser can safely handle.');
  return readTar(tar, ctx);
}

/** Pick a reader by signature: ZIP/TAR/TAR.GZ natively, 7Z/RAR through libarchive. */
export async function readAny(bytes: Uint8Array, ctx: EngineContext, load = libarchive): Promise<Entry[]> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const isTar = bytes.length > 262 && String.fromCharCode(...bytes.subarray(257, 262)) === 'ustar';
  let entries: Entry[];
  if (isZip) entries = readZip(bytes, ctx);
  else if (isGzip) entries = readTgz(bytes, ctx);
  else if (isTar) entries = readTar(bytes, ctx);
  else return readArchive(bytes, ctx, load);
  if (!entries.some((e) => !e.dir)) throw new ConversionError('corrupt_input', 'This archive contains no files.');
  return entries;
}

/* ---------- reading 7Z and RAR (libarchive) ---------- */

type LibArchive = typeof import('libarchive-wasm');
let mod: Promise<unknown> | null = null;

async function libarchive(): Promise<{ lib: LibArchive; wasm: unknown }> {
  const lib = (await import('libarchive-wasm')) as LibArchive;
  mod ??= (async () => {
    const url = (await import('libarchive-wasm/dist/libarchive.wasm?url')).default;
    return lib.libarchiveWasm({ locateFile: () => url } as never);
  })();
  return { lib, wasm: await mod };
}

const SIGNATURES = (b: Uint8Array) =>
  (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0x1f && b[1] === 0x8b) || (b[0] === 0x37 && b[1] === 0x7a) || (b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72) || String.fromCharCode(...b.subarray(257, 262)) === 'ustar';

export async function readArchive(bytes: Uint8Array, ctx: EngineContext, load = libarchive): Promise<Entry[]> {
  // Never hand arbitrary bytes to the WASM reader: a malformed input can trap the module.
  if (!SIGNATURES(bytes)) throw new ConversionError('corrupt_input', 'This file is not a ZIP, TAR, TAR.GZ, 7Z or RAR archive.');
  const { lib, wasm } = await load();
  const limits = getLimits('archive', 'desktop');
  const reader = new lib.ArchiveReader(wasm as never, new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const entries: Entry[] = [];
  let expanded = 0;
  let skipped = 0;
  let garbled = 0;
  try {
    for (const entry of reader.entries()) {
      throwIfAborted(ctx.signal);
      if (entries.length >= (limits.maxEntries ?? 20_000)) throw new ConversionError('resource_limit', `This archive has more than ${limits.maxEntries} entries.`);
      const rawPath = entry.getPathname() ?? '';
      // libarchive in WASM has no iconv: names it could not convert come back empty or with '*'.
      if (!rawPath || /\*/.test(rawPath)) garbled++;
      const path = safePath(rawPath);
      const type = entry.getFiletype();
      if (!path) {
        skipped++;
        continue;
      }
      if (type === 'Directory') {
        entries.push({ path: path + '/', data: new Uint8Array(0), mtime: new Date(), dir: true });
        continue;
      }
      if (type !== 'File') {
        skipped++; // symlinks, devices, fifos: never followed or recreated
        continue;
      }
      if (entry.isEncrypted()) throw new ConversionError('encrypted', 'This archive is password-protected.', 'Extract it with its password in another app first.');
      expanded += entry.getSize();
      if (expanded > (limits.maxExpandedBytes ?? Infinity)) throw new ConversionError('resource_limit', 'This archive expands to more data than the browser can safely handle.');
      let data: Uint8Array;
      try {
        const raw = entry.readData();
        data = raw ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice() : new Uint8Array(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/encrypt|passphrase|password/i.test(msg)) throw new ConversionError('encrypted', 'This archive is password-protected.', 'Extract it with its password in another app first.');
        throw new ConversionError('corrupt_input', `“${path}” could not be read from the archive.`);
      }
      // libarchive-wasm reports milliseconds; ZIP can only store 1980–2099.
      const ms = entry.getModificationTime?.() ?? 0;
      const mtime = ms > 315532800000 && ms < 4102444800000 ? new Date(ms) : new Date();
      entries.push({ path, data, mtime, dir: false });
      ctx.progress(null, `Reading ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`);
    }
  } catch (err) {
    if (err instanceof ConversionError) throw err;
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt|passphrase|password/i.test(msg)) throw new ConversionError('encrypted', 'This archive is password-protected.', 'Extract it with its password in another app first.');
    throw new ConversionError('corrupt_input', 'This archive could not be read. It may be damaged, incomplete or split into parts.');
  } finally {
    reader.free();
  }
  if (skipped) ctx.warn(`${skipped} entr${skipped === 1 ? 'y was' : 'ies were'} skipped: links, special files or unsafe paths (such as “../”) are never copied.`);
  if (garbled) ctx.warn(`${garbled} file name${garbled === 1 ? '' : 's'} in this archive use${garbled === 1 ? 's' : ''} characters FileLynx could not read; the contents are intact but the name${garbled === 1 ? ' was' : 's were'} simplified.`);
  if (!entries.some((e) => !e.dir)) throw new ConversionError('corrupt_input', 'This archive contains no files.');
  return entries;
}

/* ---------- writing ---------- */

export function writeZip(entries: Entry[]): Uint8Array {
  const files: Zippable = {};
  for (const e of entries) {
    if (e.dir) {
      // Keep empty folders: a zero-length entry whose name ends in "/" is a directory in every unzip tool.
      if (!entries.some((other) => other !== e && other.path.startsWith(e.path))) files[e.path] = [new Uint8Array(0), { level: 0, mtime: e.mtime }];
      continue;
    }
    // Already-compressed payloads are stored; everything else is deflated.
    const stored = /\.(zip|gz|tgz|7z|rar|jpe?g|png|webp|avif|gif|mp4|mov|webm|mp3|ogg|flac|woff2?|pdf|docx|xlsx|pptx)$/i.test(e.path);
    files[e.path] = [e.data, { level: stored ? 0 : 6, mtime: e.mtime }];
  }
  return zipSync(files);
}

function octal(n: number, width: number): string {
  return n.toString(8).padStart(width - 1, '0') + '\0';
}

/** POSIX ustar. Long names use the 155-byte prefix field; anything longer is refused. */
export function writeTar(entries: Entry[]): Uint8Array {
  const enc = new TextEncoder();
  const blocks: Uint8Array[] = [];
  for (const e of entries) {
    const header = new Uint8Array(512);
    let name = e.path;
    let prefix = '';
    if (enc.encode(name).length > 100) {
      const cut = name.lastIndexOf('/', name.length - 2);
      prefix = name.slice(0, cut);
      name = name.slice(cut + 1);
      if (cut < 0 || enc.encode(name).length > 100 || enc.encode(prefix).length > 155) {
        throw new ConversionError('unsupported_format', `The path “${e.path}” is too long for a TAR archive.`);
      }
    }
    const put = (s: string, o: number, len: number) => header.set(enc.encode(s).subarray(0, len), o);
    put(name, 0, 100);
    put(e.dir ? '0000755\0' : '0000644\0', 100, 8);
    put('0000000\0', 108, 8);
    put('0000000\0', 116, 8);
    put(octal(e.dir ? 0 : e.data.length, 12), 124, 12);
    put(octal(Math.floor(e.mtime.getTime() / 1000), 12), 136, 12);
    put('        ', 148, 8);
    header[156] = e.dir ? 0x35 : 0x30; // '5' dir, '0' file
    put('ustar\0', 257, 6);
    put('00', 263, 2);
    put(prefix, 345, 155);
    let sum = 0;
    for (const b of header) sum += b;
    put(octal(sum, 7) + ' ', 148, 8);
    blocks.push(header);
    if (!e.dir && e.data.length) {
      blocks.push(e.data);
      const padding = (512 - (e.data.length % 512)) % 512;
      if (padding) blocks.push(new Uint8Array(padding));
    }
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const b of blocks) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

export const archiveAdapter: AdapterFn = async (edge, inputs, _options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const max = getLimits('archive', 'desktop').maxInputBytes;
  if (input.bytes.length > max) throw new ConversionError('file_too_large', `Archives are limited to ${max / 1048576} MB in the browser.`);
  ctx.progress(null, 'Opening the archive');
  const entries = await readAny(input.bytes, ctx);
  ctx.progress(null, 'Writing the new archive');
  let bytes: Uint8Array;
  if (edge.to === 'zip') bytes = writeZip(entries);
  else if (edge.to === 'tar') bytes = writeTar(entries);
  else if (edge.to === 'tgz') bytes = gzipSync(writeTar(entries), { level: 6 });
  else throw new ConversionError('unsupported_format', `No archive conversion to ${edge.to}.`);
  const base = input.name.replace(/\.tar\.gz$/i, '.tgz');
  return [{ name: outputName(base, EXT[edge.to]!), formatId: edge.to, mime: MIME[edge.to]!, bytes }];
};
