/**
 * Independent, dependency-free header parsers. Used to describe inputs and to
 * validate engine outputs (dimensions, alpha, animation) without trusting the
 * encoder that produced them.
 */
import { ascii, indexOfAscii, startsWith, u16be, u16le, u24le, u32be, u32le, i32le } from './bytes.js';

export interface ImageHeader {
  width: number;
  height: number;
  hasAlpha?: boolean;
  animated?: boolean;
  frames?: number;
  /** JPEG: number of colour components (4 = CMYK/YCCK). */
  components?: number;
  /** JPEG: whether an EXIF APP1 segment is present. */
  hasExif?: boolean;
  /** PNG: whether textual or EXIF metadata chunks are present. */
  hasMetadata?: boolean;
  pages?: number;
}

export function parsePng(b: Uint8Array): ImageHeader | null {
  if (!startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return null;
  if (ascii(b, 12, 4) !== 'IHDR') return null;
  const width = u32be(b, 16);
  const height = u32be(b, 20);
  const colorType = b[25] ?? 0;
  let hasAlpha = colorType === 4 || colorType === 6;
  let animated = false;
  let hasMetadata = false;
  // Walk chunks (bounded by the bytes we have).
  let o = 8;
  let guard = 0;
  while (o + 8 <= b.length && guard++ < 100_000) {
    const len = u32be(b, o);
    const type = ascii(b, o + 4, 4);
    if (type === 'tRNS') hasAlpha = true;
    if (type === 'acTL') animated = true;
    if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt' || type === 'eXIf') hasMetadata = true;
    if (type === 'IEND') break;
    o += 12 + len;
  }
  return { width, height, hasAlpha, animated, hasMetadata };
}

export function parseJpeg(b: Uint8Array): ImageHeader | null {
  if (!startsWith(b, [0xff, 0xd8, 0xff])) return null;
  let o = 2;
  let hasExif = false;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) {
      o++;
      continue;
    }
    const marker = b[o + 1] ?? 0;
    if (marker === 0xff) {
      o++;
      continue;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      o += 2;
      continue;
    }
    const len = u16be(b, o + 2);
    if (marker === 0xe1 && ascii(b, o + 4, 4) === 'Exif') hasExif = true;
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const height = u16be(b, o + 5);
      const width = u16be(b, o + 7);
      const components = b[o + 9] ?? 0;
      return { width, height, components, hasExif, hasAlpha: false };
    }
    if (marker === 0xda || marker === 0xd9) break;
    o += 2 + len;
  }
  return null;
}

/**
 * Read the EXIF orientation (1–8) from a JPEG. Returns 1 when absent or unreadable.
 * Bounded walk over APP segments; never reads beyond the buffer.
 */
export function readJpegOrientation(b: Uint8Array): number {
  if (!startsWith(b, [0xff, 0xd8])) return 1;
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) return 1;
    const marker = b[o + 1] ?? 0;
    const len = u16be(b, o + 2);
    if (marker === 0xda || marker === 0xd9) return 1;
    if (marker === 0xe1 && ascii(b, o + 4, 6) === 'Exif\u0000\u0000') {
      const tiff = o + 10;
      const le = b[tiff] === 0x49;
      const r16 = (p: number) => (le ? u16le(b, p) : u16be(b, p));
      const r32 = (p: number) => (le ? u32le(b, p) : u32be(b, p));
      const ifd = tiff + r32(tiff + 4);
      const count = r16(ifd);
      for (let i = 0; i < count; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 12 > b.length) break;
        if (r16(e) === 0x0112) {
          const v = r16(e + 8);
          return v >= 1 && v <= 8 ? v : 1;
        }
      }
      return 1;
    }
    o += 2 + len;
  }
  return 1;
}

export function parseGif(b: Uint8Array): ImageHeader | null {
  const sig = ascii(b, 0, 6);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null;
  const width = u16le(b, 6);
  const height = u16le(b, 8);
  const flags = b[10] ?? 0;
  let o = 13;
  if (flags & 0x80) o += 3 * (1 << ((flags & 0x07) + 1));
  let frames = 0;
  let hasAlpha = false;
  let guard = 0;
  while (o < b.length && guard++ < 1_000_000) {
    const block = b[o];
    if (block === 0x3b) break; // trailer
    if (block === 0x21) {
      const label = b[o + 1];
      if (label === 0xf9 && ((b[o + 3] ?? 0) & 0x01)) hasAlpha = true;
      o += 2;
      while (o < b.length && b[o] !== 0) o += 1 + (b[o] ?? 0);
      o += 1;
    } else if (block === 0x2c) {
      frames++;
      const lflags = b[o + 9] ?? 0;
      o += 10;
      if (lflags & 0x80) o += 3 * (1 << ((lflags & 0x07) + 1));
      o += 1; // LZW min code size
      while (o < b.length && b[o] !== 0) o += 1 + (b[o] ?? 0);
      o += 1;
    } else break;
  }
  return { width, height, frames, animated: frames > 1, hasAlpha };
}

export function parseWebp(b: Uint8Array): ImageHeader | null {
  if (ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8 ') {
    // Frame tag (3 bytes) + start code 9d 01 2a then 14-bit dimensions.
    if (!startsWith(b, [0x9d, 0x01, 0x2a], 23)) return null;
    return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff, hasAlpha: false };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = u32le(b, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    const hasAlpha = ((bits >>> 28) & 1) === 1;
    return { width, height, hasAlpha };
  }
  if (chunk === 'VP8X') {
    const flags = b[20] ?? 0;
    return {
      width: u24le(b, 24) + 1,
      height: u24le(b, 27) + 1,
      hasAlpha: (flags & 0x10) !== 0,
      animated: (flags & 0x02) !== 0,
      hasMetadata: (flags & 0x0c) !== 0,
    };
  }
  return null;
}

export function parseBmp(b: Uint8Array): ImageHeader | null {
  if (ascii(b, 0, 2) !== 'BM' || b.length < 26) return null;
  const width = i32le(b, 18);
  const height = i32le(b, 22);
  const bpp = u16le(b, 28);
  return { width: Math.abs(width), height: Math.abs(height), hasAlpha: bpp === 32 };
}

export function parseTiff(b: Uint8Array): ImageHeader | null {
  const le = b[0] === 0x49 && b[1] === 0x49;
  const be = b[0] === 0x4d && b[1] === 0x4d;
  if (!le && !be) return null;
  const r16 = (o: number) => (le ? u16le(b, o) : u16be(b, o));
  const r32 = (o: number) => (le ? u32le(b, o) : u32be(b, o));
  if (r16(2) !== 42) return null;
  let ifd = r32(4);
  let width = 0;
  let height = 0;
  let pages = 0;
  const seen = new Set<number>();
  while (ifd > 0 && ifd + 2 <= b.length && !seen.has(ifd) && pages < 10_000) {
    seen.add(ifd);
    const count = r16(ifd);
    if (pages === 0) {
      for (let i = 0; i < count; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 12 > b.length) break;
        const tag = r16(e);
        const type = r16(e + 2);
        const value = type === 3 ? r16(e + 8) : r32(e + 8);
        if (tag === 256) width = value;
        if (tag === 257) height = value;
      }
    }
    pages++;
    const next = ifd + 2 + count * 12;
    if (next + 4 > b.length) break;
    ifd = r32(next);
  }
  return { width, height, pages, animated: false };
}

/** ISO-BMFF (HEIF/AVIF): find the first `ispe` property for dimensions. */
export function parseIsoBmffImage(b: Uint8Array): ImageHeader | null {
  if (ascii(b, 4, 4) !== 'ftyp') return null;
  const at = indexOfAscii(b, 'ispe');
  if (at < 0) return { width: 0, height: 0 };
  return { width: u32be(b, at + 8), height: u32be(b, at + 12) };
}

export function parseIco(b: Uint8Array): ImageHeader | null {
  if (!startsWith(b, [0, 0, 1, 0])) return null;
  const count = u16le(b, 4);
  let width = 0;
  let height = 0;
  for (let i = 0; i < count && 6 + i * 16 + 16 <= b.length; i++) {
    const w = b[6 + i * 16] || 256;
    const h = b[7 + i * 16] || 256;
    if (w * h > width * height) {
      width = w;
      height = h;
    }
  }
  return { width, height, frames: count, hasAlpha: true };
}

export function parseImageHeader(formatId: string, b: Uint8Array): ImageHeader | null {
  switch (formatId) {
    case 'png':
      return parsePng(b);
    case 'jpeg':
      return parseJpeg(b);
    case 'gif':
      return parseGif(b);
    case 'webp':
      return parseWebp(b);
    case 'bmp':
      return parseBmp(b);
    case 'tiff':
      return parseTiff(b);
    case 'avif':
    case 'heic':
      return parseIsoBmffImage(b);
    case 'ico':
      return parseIco(b);
    default:
      return null;
  }
}
