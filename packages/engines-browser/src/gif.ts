/**
 * GIF Studio engine: animated GIF decode (gifuct-js), frame operations on plain
 * RGBA buffers, and encode (gifenc). No DOM: runs in a worker and in Node tests.
 *
 * An animation is a list of full-canvas, already-composited RGBA frames, so every
 * operation (reverse, crop, resize, speed…) is a simple array transform and the
 * encoder decides how to store it efficiently.
 */
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { decompressFrames, parseGIF, type ParsedFrame } from 'gifuct-js';

export interface AnimFrame {
  rgba: Uint8ClampedArray;
  /** Display time in milliseconds. */
  delay: number;
}

export interface Anim {
  width: number;
  height: number;
  frames: AnimFrame[];
  /** 0 = loop forever, n = play n + 1 times (the NETSCAPE repeat count). -1 = play once, no loop block. */
  loop: number;
}

export interface GifLimits {
  maxSide: number;
  maxFrames: number;
  /** width × height × frames. */
  maxTotalPixels: number;
}

export const GIF_LIMITS: { desktop: GifLimits; mobile: GifLimits } = {
  desktop: { maxSide: 2048, maxFrames: 600, maxTotalPixels: 80_000_000 },
  mobile: { maxSide: 1280, maxFrames: 300, maxTotalPixels: 24_000_000 },
};

/** Browsers show delays under 20 ms as 100 ms, so shorter delays make a GIF slower, not faster. */
export const MIN_DELAY_MS = 20;

export class GifError extends Error {
  readonly code: 'not-gif' | 'too-large' | 'empty' | 'invalid';
  constructor(code: GifError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

export function checkLimits(width: number, height: number, frames: number, limits: GifLimits = GIF_LIMITS.desktop): void {
  if (width < 1 || height < 1 || frames < 1) throw new GifError('empty', 'The animation has no frames.');
  if (width > limits.maxSide || height > limits.maxSide) throw new GifError('too-large', `Frames can be at most ${limits.maxSide} pixels on each side in the browser. Resize first.`);
  if (frames > limits.maxFrames) throw new GifError('too-large', `At most ${limits.maxFrames} frames. Trim the clip, lower the frame rate or skip frames.`);
  if (width * height * frames > limits.maxTotalPixels) throw new GifError('too-large', 'This animation is too large to edit in the browser. Make it smaller or shorter first.');
}

// ---------------------------------------------------------------------------
// Decode

export function decodeAnimatedGif(bytes: Uint8Array, limits: GifLimits = GIF_LIMITS.desktop): Anim {
  if (bytes.length < 13 || String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!) !== 'GIF') throw new GifError('not-gif', 'This file is not a GIF.');
  let parsed;
  try {
    parsed = parseGIF(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  } catch {
    throw new GifError('invalid', 'This GIF is damaged and could not be read.');
  }
  const width = parsed.lsd.width;
  const height = parsed.lsd.height;
  let raw: ParsedFrame[];
  try {
    raw = decompressFrames(parsed, true);
  } catch {
    throw new GifError('invalid', 'This GIF is damaged and could not be read.');
  }
  checkLimits(width, height, raw.length, limits);

  // Loop count from the NETSCAPE2.0 application extension; absent = play once.
  let loop = -1;
  for (const f of parsed.frames) {
    if ('application' in f && /NETSCAPE|ANIMEXTS/.test(f.application.id)) {
      const b = f.application.blocks;
      if (b.length >= 3 && b[0] === 1) loop = b[1]! | (b[2]! << 8);
    }
  }

  const canvas = new Uint8ClampedArray(width * height * 4);
  const frames: AnimFrame[] = [];
  for (const f of raw) {
    const { left, top, width: fw, height: fh } = f.dims;
    // Disposal 3 restores what was there before this frame, so keep a copy.
    const before = f.disposalType === 3 ? canvas.slice() : null;
    for (let y = 0; y < fh; y++) {
      const cy = top + y;
      if (cy < 0 || cy >= height) continue;
      for (let x = 0; x < fw; x++) {
        const cx = left + x;
        if (cx < 0 || cx >= width) continue;
        const s = (y * fw + x) * 4;
        if (f.patch[s + 3] === 0) continue; // transparent pixel: previous content shows through
        const d = (cy * width + cx) * 4;
        canvas[d] = f.patch[s]!;
        canvas[d + 1] = f.patch[s + 1]!;
        canvas[d + 2] = f.patch[s + 2]!;
        canvas[d + 3] = 255;
      }
    }
    frames.push({ rgba: canvas.slice(), delay: normaliseDelay(f.delay) });
    if (f.disposalType === 2) {
      for (let y = Math.max(0, top); y < Math.min(height, top + fh); y++) canvas.fill(0, (y * width + Math.max(0, left)) * 4, (y * width + Math.min(width, left + fw)) * 4);
    } else if (before) canvas.set(before);
  }
  return { width, height, frames, loop };
}

/** gifuct-js reports centiseconds × 10. 0 or 10 ms means "as fast as possible", which browsers show at 100 ms. */
function normaliseDelay(ms: number): number {
  return !ms || ms < MIN_DELAY_MS ? 100 : ms;
}

// ---------------------------------------------------------------------------
// Operations (pure: return a new Anim, never mutate the input)

export function trim(a: Anim, start: number, end: number): Anim {
  const s = clampInt(start, 0, a.frames.length - 1);
  const e = clampInt(end, s, a.frames.length - 1);
  return { ...a, frames: a.frames.slice(s, e + 1) };
}

export function reverse(a: Anim): Anim {
  return { ...a, frames: [...a.frames].reverse() };
}

/** Forward then backward, without repeating the first and last frames. */
export function boomerang(a: Anim): Anim {
  if (a.frames.length < 3) return { ...a, frames: [...a.frames, ...[...a.frames].reverse()] };
  return { ...a, frames: [...a.frames, ...a.frames.slice(1, -1).reverse()] };
}

/** factor 2 = twice as fast. Delays are rounded to whole centiseconds, as GIF stores them. */
export function speed(a: Anim, factor: number): { anim: Anim; clamped: boolean } {
  let clamped = false;
  const frames = a.frames.map((f) => {
    const d = roundCs(f.delay / factor);
    if (d < MIN_DELAY_MS) clamped = true;
    return { ...f, delay: Math.max(MIN_DELAY_MS, d) };
  });
  return { anim: { ...a, frames }, clamped };
}

export function setDelay(a: Anim, ms: number): Anim {
  const delay = Math.max(MIN_DELAY_MS, roundCs(ms));
  return { ...a, frames: a.frames.map((f) => ({ ...f, delay })) };
}

/** Keep every nth frame; the dropped frames' time is added to the kept one so the duration stays the same. */
export function skipFrames(a: Anim, every: number): Anim {
  const n = Math.max(1, Math.floor(every));
  if (n === 1) return a;
  const frames: AnimFrame[] = [];
  for (let i = 0; i < a.frames.length; i += n) {
    const group = a.frames.slice(i, i + n);
    frames.push({ rgba: group[0]!.rgba, delay: group.reduce((t, f) => t + f.delay, 0) });
  }
  return { ...a, frames };
}

export function setLoop(a: Anim, loop: number): Anim {
  return { ...a, loop };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function crop(a: Anim, r: Rect): Anim {
  const x = clampInt(r.x, 0, a.width - 1);
  const y = clampInt(r.y, 0, a.height - 1);
  const w = clampInt(r.width, 1, a.width - x);
  const h = clampInt(r.height, 1, a.height - y);
  if (x === 0 && y === 0 && w === a.width && h === a.height) return a;
  const frames = a.frames.map((f) => {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let row = 0; row < h; row++) out.set(f.rgba.subarray(((y + row) * a.width + x) * 4, ((y + row) * a.width + x + w) * 4), row * w * 4);
    return { ...f, rgba: out };
  });
  return { ...a, width: w, height: h, frames };
}

export function resize(a: Anim, width: number, height: number): Anim {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w === a.width && h === a.height) return a;
  return { ...a, width: w, height: h, frames: a.frames.map((f) => ({ ...f, rgba: resample(f.rgba, a.width, a.height, w, h) })) };
}

/**
 * Separable resampling with a tent filter widened by the scale factor, on
 * premultiplied alpha: a proper area average when shrinking, bilinear when enlarging.
 */
export function resample(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray {
  const pre = new Float32Array(sw * sh * 4);
  for (let i = 0; i < sw * sh; i++) {
    const a = src[i * 4 + 3]! / 255;
    pre[i * 4] = src[i * 4]! * a;
    pre[i * 4 + 1] = src[i * 4 + 1]! * a;
    pre[i * 4 + 2] = src[i * 4 + 2]! * a;
    pre[i * 4 + 3] = src[i * 4 + 3]!;
  }
  const horiz = pass(pre, sw, sh, dw, true);
  const both = pass(horiz, dw, sh, dh, false);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let i = 0; i < dw * dh; i++) {
    const a = both[i * 4 + 3]!;
    const k = a > 0 ? 255 / a : 0;
    out[i * 4] = both[i * 4]! * k;
    out[i * 4 + 1] = both[i * 4 + 1]! * k;
    out[i * 4 + 2] = both[i * 4 + 2]! * k;
    out[i * 4 + 3] = a;
  }
  return out;
}

function pass(src: Float32Array, w: number, h: number, size: number, horizontal: boolean): Float32Array {
  const srcLen = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const outW = horizontal ? size : w;
  const out = new Float32Array((horizontal ? size * h : w * size) * 4);
  const scale = size / srcLen;
  const support = scale < 1 ? 1 / scale : 1;
  // Precompute weights per output position.
  const taps: { start: number; weights: number[] }[] = [];
  for (let o = 0; o < size; o++) {
    const center = (o + 0.5) / scale - 0.5;
    const start = Math.max(0, Math.floor(center - support) + 1);
    const end = Math.min(srcLen - 1, Math.ceil(center + support) - 1);
    const weights: number[] = [];
    let sum = 0;
    for (let s = start; s <= end; s++) {
      const wgt = Math.max(0, 1 - Math.abs(s - center) / support);
      weights.push(wgt);
      sum += wgt;
    }
    if (sum === 0) {
      const nearest = clampInt(Math.round(center), 0, srcLen - 1);
      taps.push({ start: nearest, weights: [1] });
    } else taps.push({ start, weights: weights.map((x) => x / sum) });
  }
  for (let line = 0; line < lines; line++) {
    for (let o = 0; o < size; o++) {
      const { start, weights } = taps[o]!;
      let r = 0,
        g = 0,
        b = 0,
        al = 0;
      for (let k = 0; k < weights.length; k++) {
        const s = start + k;
        const si = (horizontal ? line * w + s : s * w + line) * 4;
        const wt = weights[k]!;
        r += src[si]! * wt;
        g += src[si + 1]! * wt;
        b += src[si + 2]! * wt;
        al += src[si + 3]! * wt;
      }
      const di = (horizontal ? line * outW + o : o * outW + line) * 4;
      out[di] = r;
      out[di + 1] = g;
      out[di + 2] = b;
      out[di + 3] = al;
    }
  }
  return out;
}

/** Draw an RGBA layer of the same size over every frame (used for captions). */
export function overlay(a: Anim, layer: Uint8ClampedArray): Anim {
  if (layer.length !== a.width * a.height * 4) throw new GifError('invalid', 'The caption layer does not match the frame size.');
  return {
    ...a,
    frames: a.frames.map((f) => {
      const out = f.rgba.slice();
      for (let i = 0; i < out.length; i += 4) {
        const la = layer[i + 3]! / 255;
        if (la === 0) continue;
        const fa = out[i + 3]! / 255;
        const oa = la + fa * (1 - la);
        for (let c = 0; c < 3; c++) out[i + c] = (layer[i + c]! * la + out[i + c]! * fa * (1 - la)) / oa;
        out[i + 3] = oa * 255;
      }
      return { ...f, rgba: out };
    }),
  };
}

/** Rotate clockwise by 90, 180 or 270 degrees. */
export function rotate(a: Anim, deg: 0 | 90 | 180 | 270): Anim {
  if (!deg) return a;
  const { width: w, height: h } = a;
  const [nw, nh] = deg === 180 ? [w, h] : [h, w];
  return {
    ...a,
    width: nw,
    height: nh,
    frames: a.frames.map((f) => {
      const out = new Uint8ClampedArray(nw * nh * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const [nx, ny] = deg === 90 ? [h - 1 - y, x] : deg === 180 ? [w - 1 - x, h - 1 - y] : [y, w - 1 - x];
          out.set(f.rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (ny * nw + nx) * 4);
        }
      return { ...f, rgba: out };
    }),
  };
}

export function flip(a: Anim, horizontal: boolean, vertical: boolean): Anim {
  if (!horizontal && !vertical) return a;
  const { width: w, height: h } = a;
  return {
    ...a,
    frames: a.frames.map((f) => {
      const out = new Uint8ClampedArray(f.rgba.length);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const sx = horizontal ? w - 1 - x : x;
          const sy = vertical ? h - 1 - y : y;
          out.set(f.rgba.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4), (y * w + x) * 4);
        }
      return { ...f, rgba: out };
    }),
  };
}

export interface Effects {
  /** −100…100 */
  brightness?: number;
  /** −100…100 */
  contrast?: number;
  /** −100…100 (−100 = greyscale) */
  saturation?: number;
  /** −180…180 degrees */
  hue?: number;
  grayscale?: boolean;
  sepia?: boolean;
  invert?: boolean;
}

export function hasEffects(e: Effects | undefined): boolean {
  return !!e && !!(e.brightness || e.contrast || e.saturation || e.hue || e.grayscale || e.sepia || e.invert);
}

/** Per-pixel colour adjustments; alpha is untouched. */
export function applyEffects(a: Anim, e: Effects): Anim {
  if (!hasEffects(e)) return a;
  const b = (e.brightness ?? 0) * 2.55;
  const c = (e.contrast ?? 0) / 100;
  const cf = c >= 0 ? 1 + c * 2 : 1 + c; // up to 3× contrast, down to flat
  const sat = 1 + (e.saturation ?? 0) / 100;
  const hr = ((e.hue ?? 0) * Math.PI) / 180;
  const cosH = Math.cos(hr);
  const sinH = Math.sin(hr);
  // Hue rotation matrix in RGB (luminance-preserving approximation).
  const m = [
    0.213 + cosH * 0.787 - sinH * 0.213, 0.715 - cosH * 0.715 - sinH * 0.715, 0.072 - cosH * 0.072 + sinH * 0.928,
    0.213 - cosH * 0.213 + sinH * 0.143, 0.715 + cosH * 0.285 + sinH * 0.14, 0.072 - cosH * 0.072 - sinH * 0.283,
    0.213 - cosH * 0.213 - sinH * 0.787, 0.715 - cosH * 0.715 + sinH * 0.715, 0.072 + cosH * 0.928 + sinH * 0.072,
  ];
  return {
    ...a,
    frames: a.frames.map((f) => {
      const out = f.rgba.slice();
      for (let i = 0; i < out.length; i += 4) {
        let r = out[i]!,
          g = out[i + 1]!,
          bl = out[i + 2]!;
        if (e.hue) [r, g, bl] = [m[0]! * r + m[1]! * g + m[2]! * bl, m[3]! * r + m[4]! * g + m[5]! * bl, m[6]! * r + m[7]! * g + m[8]! * bl];
        if (e.saturation || e.grayscale) {
          const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
          const s = e.grayscale ? 0 : sat;
          r = l + (r - l) * s;
          g = l + (g - l) * s;
          bl = l + (bl - l) * s;
        }
        if (e.sepia) [r, g, bl] = [0.393 * r + 0.769 * g + 0.189 * bl, 0.349 * r + 0.686 * g + 0.168 * bl, 0.272 * r + 0.534 * g + 0.131 * bl];
        if (c) {
          r = (r - 128) * cf + 128;
          g = (g - 128) * cf + 128;
          bl = (bl - 128) * cf + 128;
        }
        if (b) {
          r += b;
          g += b;
          bl += b;
        }
        if (e.invert) [r, g, bl] = [255 - r, 255 - g, 255 - bl];
        out[i] = r;
        out[i + 1] = g;
        out[i + 2] = bl;
      }
      return { ...f, rgba: out };
    }),
  };
}

/** Rebuild the frame list from (source index, delay) pairs: delete, duplicate, reorder, retime. */
export function pickFrames(a: Anim, list: Array<{ index: number; delay: number }>): Anim {
  const frames = list.filter((p) => p.index >= 0 && p.index < a.frames.length).map((p) => ({ rgba: a.frames[p.index]!.rgba, delay: Math.max(MIN_DELAY_MS, roundCs(p.delay)) }));
  if (!frames.length) throw new GifError('empty', 'Keep at least one frame.');
  return { ...a, frames };
}

/** Overlay only on frames [start, end] (inclusive, indices of the current list). */
export function overlayRange(a: Anim, layer: Uint8ClampedArray, start: number, end: number): Anim {
  const lit = overlay(a, layer);
  return { ...a, frames: a.frames.map((f, i) => (i >= start && i <= end ? lit.frames[i]! : f)) };
}

/** Slice a sprite sheet into frames, left to right, top to bottom. */
export function fromSpriteSheet(rgba: Uint8ClampedArray, width: number, height: number, cols: number, rows: number, opts: { count?: number; delay?: number } = {}): Anim {
  const c = Math.max(1, Math.floor(cols));
  const r = Math.max(1, Math.floor(rows));
  const fw = Math.floor(width / c);
  const fh = Math.floor(height / r);
  if (fw < 1 || fh < 1) throw new GifError('invalid', 'Too many columns or rows for this image.');
  const count = Math.min(c * r, Math.max(1, opts.count ?? c * r));
  const sheet: Anim = { width, height, frames: [{ rgba, delay: 0 }], loop: 0 };
  const frames: AnimFrame[] = [];
  for (let i = 0; i < count; i++) {
    const cell = crop(sheet, { x: (i % c) * fw, y: Math.floor(i / c) * fh, width: fw, height: fh });
    frames.push({ rgba: cell.frames[0]!.rgba, delay: Math.max(MIN_DELAY_MS, roundCs(opts.delay ?? 100)) });
  }
  return { width: fw, height: fh, frames, loop: 0 };
}

export function duration(a: Anim): number {
  return a.frames.reduce((t, f) => t + f.delay, 0);
}

// ---------------------------------------------------------------------------
// Encode

export interface EncodeOptions {
  /** 2–256 colours per frame. Fewer colours make smaller files. */
  colors?: number;
  /**
   * Store only what changed between frames (unchanged pixels become transparent).
   * Usually halves the file size for screen recordings and video. Tolerance is the
   * per-channel difference treated as "unchanged" (0 = exact).
   */
  optimize?: boolean;
  tolerance?: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

export function encodeAnimatedGif(a: Anim, opts: EncodeOptions = {}): Uint8Array {
  const steps = encodeSteps(a, opts);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** Same as encodeAnimatedGif, but yields to the event loop between frames so a worker can receive "cancel". */
export async function encodeAnimatedGifAsync(a: Anim, opts: EncodeOptions = {}): Promise<Uint8Array> {
  const steps = encodeSteps(a, opts);
  let r = steps.next();
  while (!r.done) {
    await yieldToLoop();
    if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    r = steps.next();
  }
  return r.value;
}

function yieldToLoop(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

function* encodeSteps(a: Anim, opts: EncodeOptions): Generator<void, Uint8Array, void> {
  checkLimits(a.width, a.height, a.frames.length, { maxSide: 4096, maxFrames: 2000, maxTotalPixels: 400_000_000 });
  const colors = clampInt(opts.colors ?? 256, 2, 256);
  const tolerance = clampInt(opts.tolerance ?? 0, 0, 64);
  const hasAlpha = a.frames.some((f) => hasTransparency(f.rgba));
  // Frame differencing needs transparency for itself, so it is only used for opaque animations.
  const diff = (opts.optimize ?? true) && !hasAlpha && a.frames.length > 1;
  const gif = GIFEncoder();
  // Source colour last stored at each pixel. Comparing against the source (not the quantised
  // output) means palette rounding never counts as "changed", and drift stays within the tolerance.
  const ref = new Uint8ClampedArray(a.width * a.height * 4);
  const n = a.frames.length;

  for (let i = 0; i < n; i++) {
    if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const f = a.frames[i]!;
    const delay = Math.max(MIN_DELAY_MS, roundCs(f.delay));
    const common = { delay, first: i === 0, repeat: a.loop };

    if (hasAlpha) {
      const palette = quantize(f.rgba, colors, { format: 'rgba4444', oneBitAlpha: true });
      const index = applyPalette(f.rgba, palette, 'rgba4444');
      const t = palette.findIndex((c) => c[3] === 0);
      // dispose 2: clear to transparent before the next frame, so holes do not show the previous frame.
      gif.writeFrame(index, a.width, a.height, { palette, ...common, dispose: 2, ...(t >= 0 ? { transparent: true, transparentIndex: t } : {}) });
    } else if (!diff || i === 0) {
      const palette = quantize(f.rgba, colors, { format: 'rgb565' });
      const index = applyPalette(f.rgba, palette, 'rgb565');
      gif.writeFrame(index, a.width, a.height, { palette, ...common, dispose: 1 });
      if (diff) ref.set(f.rgba);
    } else {
      // Mark unchanged pixels transparent; the viewer keeps showing the previous frame there.
      const work = f.rgba.slice();
      let changed = 0;
      for (let p = 0; p < work.length; p += 4) {
        if (Math.abs(work[p]! - ref[p]!) <= tolerance && Math.abs(work[p + 1]! - ref[p + 1]!) <= tolerance && Math.abs(work[p + 2]! - ref[p + 2]!) <= tolerance) work[p + 3] = 0;
        else {
          work[p + 3] = 255;
          ref[p] = work[p]!;
          ref[p + 1] = work[p + 1]!;
          ref[p + 2] = work[p + 2]!;
          changed++;
        }
      }
      if (changed === 0) {
        // Identical frame: a single transparent pixel keeps the timing.
        const palette = [
          [0, 0, 0, 0],
          [0, 0, 0, 255],
        ];
        gif.writeFrame(new Uint8Array(a.width * a.height), a.width, a.height, { palette, ...common, dispose: 1, transparent: true, transparentIndex: 0 });
      } else {
        const palette = quantize(work, Math.min(256, colors + 1), { format: 'rgba4444', oneBitAlpha: true });
        const index = applyPalette(work, palette, 'rgba4444');
        const t = palette.findIndex((c) => c[3] === 0);
        gif.writeFrame(index, a.width, a.height, { palette, ...common, dispose: 1, ...(t >= 0 ? { transparent: true, transparentIndex: t } : {}) });
      }
    }
    opts.onProgress?.((i + 1) / n);
    yield;
  }
  gif.finish();
  return gif.bytes();
}

function hasTransparency(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 128) return true;
  return false;
}

function roundCs(ms: number): number {
  return Math.round(ms / 10) * 10;
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));
}

// ---------------------------------------------------------------------------
// Edit plan: everything the studio can change, applied in a fixed order.

export interface EditPlan {
  /** Explicit frame list (source indices with delays): replaces trim when present. */
  frames?: Array<{ index: number; delay: number }>;
  trim?: { start: number; end: number };
  crop?: Rect;
  rotate?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
  resize?: { width: number; height: number };
  effects?: Effects;
  /** Applied after crop, rotation and resize; must match the output size. */
  overlay?: Uint8ClampedArray;
  /** Show the overlay only on frames [start, end] of the edited list (inclusive). */
  overlayRange?: [number, number];
  skipEvery?: number;
  direction?: 'forward' | 'reverse' | 'boomerang';
  /** Replace every delay with this value (ms)… */
  delay?: number;
  /** …or multiply the speed. */
  speed?: number;
  loop?: number;
}

export function applyPlan(a: Anim, plan: EditPlan): { anim: Anim; warnings: string[] } {
  const warnings: string[] = [];
  let out = a;
  if (plan.frames?.length) out = pickFrames(out, plan.frames);
  else if (plan.trim) out = trim(out, plan.trim.start, plan.trim.end);
  if (plan.crop) out = crop(out, plan.crop);
  if (plan.rotate) out = rotate(out, plan.rotate);
  if (plan.flipH || plan.flipV) out = flip(out, !!plan.flipH, !!plan.flipV);
  if (plan.resize) out = resize(out, plan.resize.width, plan.resize.height);
  if (plan.effects) out = applyEffects(out, plan.effects);
  if (plan.overlay) out = plan.overlayRange ? overlayRange(out, plan.overlay, plan.overlayRange[0], plan.overlayRange[1]) : overlay(out, plan.overlay);
  if (plan.skipEvery && plan.skipEvery > 1) out = skipFrames(out, plan.skipEvery);
  if (plan.delay) out = setDelay(out, plan.delay);
  else if (plan.speed && plan.speed !== 1) {
    const r = speed(out, plan.speed);
    out = r.anim;
    if (r.clamped) warnings.push('Some frames hit the 20 ms minimum. Browsers play shorter delays more slowly, so the GIF cannot go faster without skipping frames.');
  }
  if (plan.direction === 'reverse') out = reverse(out);
  else if (plan.direction === 'boomerang') out = boomerang(out);
  if (plan.loop !== undefined) out = setLoop(out, plan.loop);
  return { anim: out, warnings };
}
