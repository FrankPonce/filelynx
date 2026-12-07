/**
 * Encoders the browser has no native API for: BMP, TIFF, GIF and ICO.
 * Pure functions over RGBA pixels so they are unit-testable in Node.
 */
import { GIFEncoder, applyPalette, quantize } from 'gifenc';

export interface Rgba {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

function opaque(img: Rgba): boolean {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i]! < 255) return false;
  return true;
}

/**
 * Windows bitmap. Opaque images use classic 24-bit BI_RGB (read everywhere);
 * images with transparency use 32-bit BITMAPV4 with an alpha mask.
 */
export function encodeBmp(img: Rgba): Uint8Array {
  const { width: w, height: h, data } = img;
  const alpha = !opaque(img);
  const bpp = alpha ? 32 : 24;
  const rowSize = Math.ceil((w * bpp) / 32) * 4;
  const headerSize = alpha ? 108 : 40;
  const offset = 14 + headerSize;
  const size = offset + rowSize * h;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  v.setUint32(2, size, true);
  v.setUint32(10, offset, true);
  v.setUint32(14, headerSize, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true); // positive: bottom-up rows
  v.setUint16(26, 1, true);
  v.setUint16(28, bpp, true);
  v.setUint32(30, alpha ? 3 : 0, true); // BI_BITFIELDS : BI_RGB
  v.setUint32(34, rowSize * h, true);
  v.setInt32(38, 2835, true); // 72 dpi
  v.setInt32(42, 2835, true);
  if (alpha) {
    v.setUint32(54, 0x00ff0000, true); // R mask
    v.setUint32(58, 0x0000ff00, true); // G
    v.setUint32(62, 0x000000ff, true); // B
    v.setUint32(66, 0xff000000, true); // A
    v.setUint32(70, 0x73524742, true); // 'sRGB'
  }
  for (let y = 0; y < h; y++) {
    const row = offset + (h - 1 - y) * rowSize;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = row + x * (bpp / 8);
      out[d] = data[s + 2]!;
      out[d + 1] = data[s + 1]!;
      out[d + 2] = data[s]!;
      if (alpha) out[d + 3] = data[s + 3]!;
    }
  }
  return out;
}

/** Baseline uncompressed RGBA TIFF (one page), via UTIF. */
export async function encodeTiff(img: Rgba): Promise<Uint8Array> {
  const UTIF = (await import('utif')).default as { encodeImage(rgba: ArrayBuffer | Uint8Array, w: number, h: number, metadata?: Record<string, unknown>): ArrayBuffer };
  const rgba = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength).slice();
  return new Uint8Array(UTIF.encodeImage(rgba, img.width, img.height));
}

/**
 * GIF: 256-colour palette chosen from the image, with one fully transparent index
 * when the image has transparency (GIF has no partial transparency).
 */
export function encodeGif(img: Rgba): { bytes: Uint8Array; transparencyFlattened: boolean } {
  const pixels = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  const hasAlpha = !opaque(img);
  let partial = false;
  if (hasAlpha) {
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i]! > 0 && pixels[i]! < 255) {
        partial = true;
        break;
      }
    }
  }
  const palette = quantize(pixels, 256, { format: hasAlpha ? 'rgba4444' : 'rgb565', oneBitAlpha: hasAlpha });
  const index = applyPalette(pixels, palette, hasAlpha ? 'rgba4444' : 'rgb565');
  const transparentIndex = hasAlpha ? palette.findIndex((c: number[]) => c[3] === 0) : -1;
  const gif = GIFEncoder();
  gif.writeFrame(index, img.width, img.height, {
    palette,
    ...(transparentIndex >= 0 ? { transparent: true, transparentIndex } : {}),
  });
  gif.finish();
  return { bytes: gif.bytes(), transparencyFlattened: partial };
}

/**
 * Windows icon containing several sizes, each stored as PNG (supported since Vista,
 * and by every browser). `pngs` must be square, ≤ 256 px.
 */
export function packIco(entries: Array<{ size: number; png: Uint8Array }>): Uint8Array {
  const sorted = [...entries].sort((a, b) => a.size - b.size);
  const header = 6 + 16 * sorted.length;
  const total = header + sorted.reduce((n, e) => n + e.png.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0, true);
  v.setUint16(2, 1, true); // type: icon
  v.setUint16(4, sorted.length, true);
  let offset = header;
  sorted.forEach((e, i) => {
    const o = 6 + i * 16;
    out[o] = e.size >= 256 ? 0 : e.size;
    out[o + 1] = e.size >= 256 ? 0 : e.size;
    out[o + 2] = 0; // palette
    out[o + 3] = 0;
    v.setUint16(o + 4, 1, true); // planes
    v.setUint16(o + 6, 32, true); // bpp
    v.setUint32(o + 8, e.png.length, true);
    v.setUint32(o + 12, offset, true);
    out.set(e.png, offset);
    offset += e.png.length;
  });
  return out;
}

/** The largest image in an ICO, if it is PNG-encoded (the common modern case). */
export function largestIcoPng(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 6 || bytes[2] !== 1 || bytes[3] !== 0) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = v.getUint16(4, true);
  let best: { size: number; offset: number; length: number } | null = null;
  for (let i = 0; i < count && 6 + i * 16 + 16 <= bytes.length; i++) {
    const o = 6 + i * 16;
    const size = bytes[o] || 256;
    const length = v.getUint32(o + 8, true);
    const offset = v.getUint32(o + 12, true);
    if (offset + length > bytes.length) continue;
    const isPng = bytes[offset] === 0x89 && bytes[offset + 1] === 0x50;
    if (isPng && (!best || size > best.size)) best = { size, offset, length };
  }
  return best ? bytes.subarray(best.offset, best.offset + best.length) : null;
}

export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;
