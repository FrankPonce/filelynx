/**
 * Raster image engine: decode (native, UTIF for TIFF, WASM fallback for AVIF/WebP),
 * transform (resize, rotate, flip, flatten), encode (native canvas, WASM fallback).
 * Runs inside a Web Worker via OffscreenCanvas.
 */
import {
  ConversionError,
  canonicalExtension,
  canonicalMime,
  getLimits,
  outputName,
  parseGif,
  parseImageHeader,
  RasterOptionsSchema,
  type RasterOptions,
} from '@filelynx/core';
import type { AdapterFn, EngineContext, EngineInput, EngineOutput } from './types.js';
import { blobOf, throwIfAborted } from './types.js';
import { ICO_SIZES, encodeBmp, encodeGif, encodeTiff, largestIcoPng, packIco } from './encoders.js';

export type Drawable = ImageBitmap | OffscreenCanvas;

export interface Decoded {
  source: Drawable;
  width: number;
  height: number;
  close(): void;
}

function assertCanvasSupport(): void {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new ConversionError(
      'unsupported_codec',
      'This browser does not support off-screen canvas rendering.',
      'Update your browser (Safari 17+, Chrome, Edge or Firefox) to convert images locally.',
    );
  }
}

function ctx2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new ConversionError('resource_limit', 'Could not allocate a drawing surface.');
  return ctx;
}

function imageDataToCanvas(data: ImageData): OffscreenCanvas {
  const canvas = new OffscreenCanvas(data.width, data.height);
  ctx2d(canvas).putImageData(data, 0, 0);
  return canvas;
}

async function decodeTiff(bytes: Uint8Array, ctx: EngineContext): Promise<Decoded> {
  const UTIF = (await import('utif')).default as {
    decode(buf: ArrayBuffer | Uint8Array): Array<{ width: number; height: number }>;
    decodeImage(buf: ArrayBuffer | Uint8Array, ifd: unknown, ifds?: unknown): void;
    toRGBA8(ifd: unknown): Uint8Array;
  };
  let ifds: Array<{ width: number; height: number }>;
  try {
    ifds = UTIF.decode(bytes);
  } catch {
    throw new ConversionError('corrupt_input', 'This TIFF file could not be read.');
  }
  const first = ifds[0];
  if (!first) throw new ConversionError('corrupt_input', 'This TIFF file contains no images.');
  if (ifds.length > 1) ctx.warn(`This TIFF has ${ifds.length} pages; only the first page was converted.`);
  try {
    UTIF.decodeImage(bytes, first, ifds);
  } catch {
    throw new ConversionError('unsupported_codec', 'This TIFF uses a compression or colour mode FileLynx cannot decode yet.');
  }
  const rgba = UTIF.toRGBA8(first);
  const { width, height } = first;
  if (!width || !height || rgba.length < width * height * 4) {
    throw new ConversionError('unsupported_codec', 'This TIFF variant is not supported yet.');
  }
  const pixels = new Uint8ClampedArray(width * height * 4);
  pixels.set(rgba.subarray(0, width * height * 4));
  const data = new ImageData(pixels, width, height);
  const canvas = imageDataToCanvas(data);
  return { source: canvas, width, height, close: () => {} };
}

async function decodeWithWasm(formatId: string, bytes: Uint8Array): Promise<Decoded | null> {
  try {
    let data: ImageData | null = null;
    if (formatId === 'avif') {
      const mod = await import('@jsquash/avif/decode.js');
      data = (await mod.default(bytes.slice().buffer)) as ImageData | null;
    } else if (formatId === 'webp') {
      const mod = await import('@jsquash/webp/decode.js');
      data = (await mod.default(bytes.slice().buffer)) as ImageData;
    }
    if (!data) return null;
    const canvas = imageDataToCanvas(data);
    return { source: canvas, width: data.width, height: data.height, close: () => {} };
  } catch {
    return null;
  }
}

export async function decodeImage(input: EngineInput, ctx: EngineContext, device: 'desktop' | 'mobile' = 'desktop'): Promise<Decoded> {
  assertCanvasSupport();
  const limits = getLimits('image', device);
  if (input.bytes.length > limits.maxInputBytes) {
    throw new ConversionError('file_too_large', `This image is larger than the ${Math.round(limits.maxInputBytes / 1048576)} MB limit for in-browser conversion.`);
  }
  const header = parseImageHeader(input.formatId, input.bytes);
  const maxPixels = (limits.maxMegapixels ?? 40) * 1_000_000;
  if (header && header.width * header.height > maxPixels) {
    throw new ConversionError(
      'file_too_large',
      `This image is ${(header.width * header.height / 1e6).toFixed(1)} megapixels; the in-browser limit is ${limits.maxMegapixels} MP.`,
      'Resize it in another app first, or use the desktop app when it is available.',
    );
  }
  if (input.formatId === 'gif') {
    const gif = parseGif(input.bytes);
    if (gif?.animated) ctx.warn(`This GIF is animated (${gif.frames} frames). Only the first frame was exported.`);
  } else if (header?.animated && (input.formatId === 'webp' || input.formatId === 'png')) {
    // Animated WebP and APNG decode to their first frame in every engine we use; say so.
    ctx.warn(`This ${input.formatId === 'png' ? 'PNG is an animated PNG (APNG)' : 'WebP is animated'}. Only the first frame was exported.`);
  }

  let decoded: Decoded;
  if (input.formatId === 'tiff') {
    decoded = await decodeTiff(input.bytes, ctx);
  } else {
    try {
      const bitmap = await createImageBitmap(blobOf(input.bytes, canonicalMime(input.formatId)), {
        imageOrientation: 'from-image',
        premultiplyAlpha: 'default',
      });
      decoded = { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      const icoPng = input.formatId === 'ico' ? largestIcoPng(input.bytes) : null;
      const fromIco = icoPng ? await createImageBitmap(blobOf(icoPng, 'image/png')).catch(() => null) : null;
      const fallback = fromIco
        ? { source: fromIco, width: fromIco.width, height: fromIco.height, close: () => fromIco.close() }
        : await decodeWithWasm(input.formatId, input.bytes);
      if (fallback) decoded = fallback;
      else if (input.formatId === 'heic') {
        throw new ConversionError(
          'unsupported_codec',
          'This browser cannot decode HEIC images.',
          'HEIC works in Safari on macOS and iOS today. A built-in HEIC decoder is pending a licensing review.',
        );
      } else {
        throw new ConversionError('corrupt_input', 'The image could not be decoded — it may be damaged or use an unsupported variant.');
      }
    }
  }
  if (decoded.width * decoded.height > maxPixels) {
    decoded.close();
    throw new ConversionError('file_too_large', 'The decoded image exceeds the in-browser pixel limit.');
  }
  return decoded;
}

export interface Geometry {
  width: number;
  height: number;
}

export function computeOutputSize(srcW: number, srcH: number, o: Pick<RasterOptions, 'resize' | 'percent' | 'maxWidth' | 'maxHeight' | 'rotate'>): Geometry {
  let w = srcW;
  let h = srcH;
  if (o.resize === 'percent') {
    w = Math.max(1, Math.round((srcW * o.percent) / 100));
    h = Math.max(1, Math.round((srcH * o.percent) / 100));
  } else if (o.resize === 'fit' && (o.maxWidth || o.maxHeight)) {
    const sx = o.maxWidth ? o.maxWidth / srcW : Infinity;
    const sy = o.maxHeight ? o.maxHeight / srcH : Infinity;
    const s = Math.min(sx, sy, 1); // never upscale in fit mode
    w = Math.max(1, Math.round(srcW * s));
    h = Math.max(1, Math.round(srcH * s));
  }
  const swap = o.rotate === 90 || o.rotate === 270;
  return swap ? { width: h, height: w } : { width: w, height: h };
}

/** Draw the source with rotation/flip/resize, optionally flattening onto a background. */
export function render(
  src: Decoded,
  o: Pick<RasterOptions, 'resize' | 'percent' | 'maxWidth' | 'maxHeight' | 'rotate' | 'flipH' | 'flipV'>,
  background: string | null,
  scale = 1,
): OffscreenCanvas {
  const size = computeOutputSize(src.width, src.height, o);
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const c = ctx2d(canvas);
  if (background) {
    c.fillStyle = background;
    c.fillRect(0, 0, width, height);
  }
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.translate(width / 2, height / 2);
  c.rotate((o.rotate * Math.PI) / 180);
  c.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
  const swap = o.rotate === 90 || o.rotate === 270;
  const dw = swap ? height : width;
  const dh = swap ? width : height;
  c.drawImage(src.source, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/** True when any pixel is not fully opaque. */
export function hasTransparency(src: Decoded): boolean {
  const w = Math.min(src.width, 2048);
  const h = Math.min(src.height, 2048);
  const canvas = new OffscreenCanvas(w, h);
  const c = ctx2d(canvas);
  c.drawImage(src.source, 0, 0, w, h);
  const data = c.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 255) < 255) return true;
  return false;
}

async function nativeEncode(canvas: OffscreenCanvas, mime: string, quality: number): Promise<Blob | null> {
  try {
    const blob = await canvas.convertToBlob({ type: mime, quality });
    // Browsers silently fall back to PNG for unsupported types — check what we actually got.
    return blob.type === mime ? blob : null;
  } catch {
    return null;
  }
}

let webpNativeOk: boolean | null = null;

/** Square, centred, transparent-padded copies of the image for each icon size. */
async function encodeIco(canvas: OffscreenCanvas): Promise<Uint8Array> {
  const largest = Math.min(256, Math.max(canvas.width, canvas.height));
  const sizes = ICO_SIZES.filter((s) => s <= Math.max(16, largest));
  const entries = [];
  for (const size of sizes) {
    const square = new OffscreenCanvas(size, size);
    const c = ctx2d(square);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    const scale = Math.min(size / canvas.width, size / canvas.height);
    const w = Math.max(1, Math.round(canvas.width * scale));
    const h = Math.max(1, Math.round(canvas.height * scale));
    c.drawImage(canvas, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
    const blob = await square.convertToBlob({ type: 'image/png' });
    entries.push({ size, png: new Uint8Array(await blob.arrayBuffer()) });
  }
  return packIco(entries);
}

export async function encodeCanvas(canvas: OffscreenCanvas, formatId: string, quality: number, ctx?: EngineContext): Promise<Uint8Array> {
  const mime = canonicalMime(formatId);
  const pixels = () => {
    const d = ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
    return { data: d.data, width: d.width, height: d.height };
  };
  if (formatId === 'bmp') return encodeBmp(pixels());
  if (formatId === 'tiff') return encodeTiff(pixels());
  if (formatId === 'ico') {
    if (canvas.width !== canvas.height) ctx?.warn('Icons are square: the image was centred on a transparent square.');
    if (Math.max(canvas.width, canvas.height) < 256) ctx?.warn(`The image is smaller than 256 px, so the icon includes sizes up to ${Math.max(canvas.width, canvas.height)} px only.`);
    return encodeIco(canvas);
  }
  if (formatId === 'gif') {
    const { bytes, transparencyFlattened } = encodeGif(pixels());
    ctx?.warn('GIF uses a palette of at most 256 colours, so gradients and photos may show banding.');
    if (transparencyFlattened) ctx?.warn('GIF has no partial transparency: semi-transparent pixels became fully opaque or fully clear.');
    return bytes;
  }
  if (formatId === 'png' || formatId === 'jpeg') {
    const blob = await nativeEncode(canvas, mime, quality);
    if (!blob) throw new ConversionError('unsupported_codec', `This browser could not encode ${formatId.toUpperCase()}.`);
    return new Uint8Array(await blob.arrayBuffer());
  }
  const imageData = () => ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
  if (formatId === 'webp') {
    if (webpNativeOk !== false) {
      const blob = await nativeEncode(canvas, mime, quality);
      webpNativeOk = blob !== null;
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    }
    const { default: encode } = await import('@jsquash/webp/encode.js');
    return new Uint8Array(await encode(imageData(), { quality: Math.round(quality * 100) }));
  }
  if (formatId === 'avif') {
    const { default: encode } = await import('@jsquash/avif/encode.js');
    // jSquash AVIF: quality 0–100 (higher is better), speed 0–10 (higher is faster).
    return new Uint8Array(await encode(imageData(), { quality: Math.round(quality * 100), speed: 7 }));
  }
  throw new ConversionError('unsupported_format', `Encoding ${formatId} is not supported.`);
}

const LOSSY = new Set(['jpeg', 'webp', 'avif']);

/** Best-effort compression to a byte budget: quality search, then dimension reduction. */
async function encodeToTarget(
  src: Decoded,
  o: RasterOptions,
  formatId: string,
  background: string | null,
  target: number,
  ctx: EngineContext,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  let best: { bytes: Uint8Array; width: number; height: number } | null = null;
  let scale = 1;
  for (let round = 0; round < 6; round++) {
    throwIfAborted(ctx.signal);
    const canvas = render(src, o, background, scale);
    if (LOSSY.has(formatId)) {
      let lo = 0.1;
      let hi = Math.min(o.quality, 0.95);
      let fit: Uint8Array | null = null;
      for (let i = 0; i < 7; i++) {
        throwIfAborted(ctx.signal);
        const q = i === 0 ? hi : (lo + hi) / 2;
        const bytes = await encodeCanvas(canvas, formatId, q);
        ctx.progress(null, `Trying quality ${Math.round(q * 100)}…`);
        if (bytes.length <= target) {
          fit = bytes;
          if (i === 0) break;
          lo = q;
        } else hi = q;
        if (hi - lo < 0.03) break;
      }
      if (fit) return { bytes: fit, width: canvas.width, height: canvas.height };
      const smallest = await encodeCanvas(canvas, formatId, 0.1);
      best = { bytes: smallest, width: canvas.width, height: canvas.height };
    } else {
      const bytes = await encodeCanvas(canvas, formatId, 1);
      if (bytes.length <= target) return { bytes, width: canvas.width, height: canvas.height };
      best = { bytes, width: canvas.width, height: canvas.height };
    }
    scale *= 0.8;
  }
  if (!best) throw new ConversionError('internal', 'Compression produced no output.');
  ctx.warn(
    `Could not reach ${Math.round(target / 1024)} KB without making the image unusably small; the smallest result is ${Math.round(best.bytes.length / 1024)} KB.`,
  );
  return best;
}

export const rasterAdapter: AdapterFn = async (edge, inputs, rawOptions, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const o = RasterOptionsSchema.parse(rawOptions);
  const target = edge.to;
  ctx.progress(null, 'Decoding');
  const src = await decodeImage(input, ctx);
  try {
    throwIfAborted(ctx.signal);
    let background: string | null = null;
    if (target === 'jpeg') {
      background = o.background;
      const header = parseImageHeader(input.formatId, input.bytes);
      if ((header?.hasAlpha ?? true) && hasTransparency(src)) {
        ctx.warn(`Transparent areas were filled with ${o.background} because JPG has no transparency.`);
      }
    }
    ctx.progress(null, 'Encoding');
    let result: { bytes: Uint8Array; width: number; height: number };
    if (o.targetBytes) {
      result = await encodeToTarget(src, o, target, background, o.targetBytes, ctx);
    } else {
      const canvas = render(src, o, background);
      result = { bytes: await encodeCanvas(canvas, target, o.quality, ctx), width: canvas.width, height: canvas.height };
    }
    if (edge.from === edge.to && !o.targetBytes && o.resize === 'none' && o.rotate === 0 && result.bytes.length > input.bytes.length) {
      ctx.warn('The re-encoded file is larger than the original. Lower the quality or resize to reduce it.');
    }
    const out: EngineOutput = {
      name: outputName(input.name, canonicalExtension(target)),
      formatId: target,
      mime: canonicalMime(target),
      bytes: result.bytes,
      width: result.width,
      height: result.height,
    };
    return [out];
  } finally {
    src.close();
  }
};
