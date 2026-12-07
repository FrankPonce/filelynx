import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  applyPlan,
  applyEffects,
  flip,
  hasEffects,
  overlayRange,
  pickFrames,
  rotate,
  boomerang,
  crop,
  decodeAnimatedGif,
  duration,
  encodeAnimatedGif,
  fromSpriteSheet,
  resample,
  resize,
  reverse,
  skipFrames,
  speed,
  type Anim,
} from '../src/gif.js';

/** A w×h animation of n solid frames whose red channel encodes the frame number, with a moving white square. */
function makeAnim(n: number, w = 40, h = 30, delay = 100): Anim {
  const frames = Array.from({ length: n }, (_, i) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) rgba.set([i * 40, 60, 120, 255], p * 4);
    // 6×6 white square moving right by 4 px per frame.
    for (let y = 10; y < 16 && y < h; y++) for (let x = i * 4; x < i * 4 + 6 && x < w; x++) rgba.set([255, 255, 255, 255], (y * w + x) * 4);
    return { rgba, delay };
  });
  return { width: w, height: h, frames, loop: 0 };
}

const redOf = (a: Anim, i: number) => a.frames[i]!.rgba[0]!;
const near = (a: number, b: number, tol = 8) => Math.abs(a - b) <= tol;

describe('animated GIF encode → independent decode (sharp/libvips)', () => {
  it.each([true, false])('keeps frames, size, delays and loop (optimize=%s)', async (optimize) => {
    const anim = makeAnim(5, 40, 30, 120);
    const bytes = encodeAnimatedGif(anim, { optimize });
    const meta = await sharp(Buffer.from(bytes), { animated: true }).metadata();
    expect(meta.format).toBe('gif');
    expect(meta.pages).toBe(5);
    expect(meta.width).toBe(40);
    expect(meta.pageHeight).toBe(30);
    expect(meta.delay).toEqual([120, 120, 120, 120, 120]);
    expect(meta.loop).toBe(0);

    // Pixel check on every frame via libvips: background red channel and the moving square.
    const { data, info } = await sharp(Buffer.from(bytes), { animated: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < 5; i++) {
      const base = i * 30 * info.width * 4;
      expect(near(data[base + (0 * 40 + 39) * 4]!, i * 40)).toBe(true); // top-right corner: background
      const sq = base + (12 * 40 + i * 4 + 2) * 4;
      expect(data[sq]).toBeGreaterThan(240); // inside the square: white
      expect(data[sq + 2]).toBeGreaterThan(240);
    }
  });

  it('frame differencing makes a mostly static animation much smaller', () => {
    const anim = makeAnim(1, 120, 90);
    // 20 frames where only a small square moves over a fixed noisy background.
    const bg = new Uint8ClampedArray(120 * 90 * 4);
    for (let p = 0; p < 120 * 90; p++) bg.set([(p * 37) % 256, (p * 91) % 256, (p * 13) % 256, 255], p * 4);
    anim.frames = Array.from({ length: 20 }, (_, i) => {
      const rgba = bg.slice();
      for (let y = 40; y < 50; y++) for (let x = i * 5; x < i * 5 + 10; x++) rgba.set([255, 255, 255, 255], (y * 120 + x) * 4);
      return { rgba, delay: 50 };
    });
    const plain = encodeAnimatedGif(anim, { optimize: false }).length;
    const optimized = encodeAnimatedGif(anim, { optimize: true }).length;
    expect(optimized).toBeLessThan(plain * 0.6);
  });

  it('round-trips through its own decoder with play-once and transparency', async () => {
    const anim = makeAnim(3, 10, 10);
    anim.loop = -1;
    anim.frames[1]!.rgba.fill(0, 0, 40); // first 10 pixels transparent
    const bytes = encodeAnimatedGif(anim);
    const back = decodeAnimatedGif(bytes);
    expect(back.frames).toHaveLength(3);
    expect(back.loop).toBe(-1);
    expect(back.frames[1]!.rgba[3]).toBe(0); // transparent pixel survives (dispose 2, not the previous frame)
    expect(back.frames[2]!.rgba[3]).toBe(255);
    const meta = await sharp(Buffer.from(bytes), { animated: true }).metadata();
    expect(meta.pages).toBe(3);
  });

  it('refuses non-GIF input and oversize animations', () => {
    expect(() => decodeAnimatedGif(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toThrow(/not a GIF/);
    const big = encodeAnimatedGif(makeAnim(3, 40, 30));
    expect(() => decodeAnimatedGif(big, { maxSide: 20, maxFrames: 10, maxTotalPixels: 1e9 })).toThrow(/at most 20 pixels/);
  });
});

describe('frame operations', () => {
  it('reverse and boomerang', () => {
    const a = makeAnim(4);
    expect([0, 1, 2, 3].map((i) => redOf(reverse(a), i))).toEqual([120, 80, 40, 0]);
    const b = boomerang(a);
    expect(b.frames.map((_, i) => redOf(b, i))).toEqual([0, 40, 80, 120, 80, 40]);
  });

  it('speed rounds to centiseconds and clamps at 20 ms with a flag', () => {
    const a = makeAnim(2, 4, 4, 100);
    expect(speed(a, 2).anim.frames[0]!.delay).toBe(50);
    const fast = speed(a, 10);
    expect(fast.anim.frames[0]!.delay).toBe(20);
    expect(fast.clamped).toBe(true);
  });

  it('skipping frames keeps the total duration', () => {
    const a = makeAnim(7, 4, 4, 30);
    const s = skipFrames(a, 3);
    expect(s.frames).toHaveLength(3);
    expect(duration(s)).toBe(duration(a));
  });

  it('crop takes the exact pixels', () => {
    const a = makeAnim(2, 40, 30);
    const c = crop(a, { x: 0, y: 10, width: 6, height: 6 });
    expect([c.width, c.height]).toEqual([6, 6]);
    expect(Array.from(c.frames[0]!.rgba.slice(0, 4))).toEqual([255, 255, 255, 255]);
  });

  it('resampling averages when shrinking and keeps flat colour exact', () => {
    // 2×1 black/white → 1×1 grey.
    const half = resample(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, 1, 1);
    expect(near(half[0]!, 128, 2)).toBe(true);
    const r = resize(makeAnim(1, 40, 30), 20, 15);
    expect([r.width, r.height]).toEqual([20, 15]);
    expect(r.frames[0]!.rgba.slice(-4)).toEqual(new Uint8ClampedArray([0, 60, 120, 255]));
  });

  it('transparent pixels do not bleed colour when resizing', () => {
    // Red opaque next to transparent green: result must stay pure red where visible.
    const out = resample(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 0]), 2, 1, 1, 1);
    expect(out[0]).toBe(255);
    expect(out[1]).toBe(0);
  });

  it('sprite sheets slice left to right, top to bottom', () => {
    const w = 4,
      h = 2;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba[i * 4] = i * 10;
    const a = fromSpriteSheet(rgba, w, h, 2, 2, { count: 3, delay: 80 });
    expect([a.width, a.height, a.frames.length]).toEqual([2, 1, 3]);
    expect(a.frames.map((f) => f.rgba[0])).toEqual([0, 20, 40]);
    expect(a.frames[0]!.delay).toBe(80);
  });

  it('applies a full edit plan in order', () => {
    const { anim, warnings } = applyPlan(makeAnim(6, 40, 30, 100), { trim: { start: 1, end: 4 }, resize: { width: 20, height: 15 }, direction: 'reverse', speed: 2, loop: 3 });
    expect(anim.frames).toHaveLength(4);
    expect(redOf(anim, 0)).toBe(160);
    expect(anim.width).toBe(20);
    expect(anim.frames[0]!.delay).toBe(50);
    expect(anim.loop).toBe(3);
    expect(warnings).toEqual([]);
  });
});

describe('GIF Studio v2 operations', () => {
  /** 3×2 frame with distinct corner colours: TL red, TR green, BL blue, BR white. */
  const corners = (): Anim => {
    const rgba = new Uint8ClampedArray(3 * 2 * 4);
    const set = (x: number, y: number, c: number[]) => rgba.set([...c, 255], (y * 3 + x) * 4);
    set(0, 0, [255, 0, 0]);
    set(2, 0, [0, 255, 0]);
    set(0, 1, [0, 0, 255]);
    set(2, 1, [255, 255, 255]);
    return { width: 3, height: 2, frames: [{ rgba, delay: 100 }], loop: 0 };
  };
  const px = (a: Anim, x: number, y: number) => Array.from(a.frames[0]!.rgba.slice((y * a.width + x) * 4, (y * a.width + x) * 4 + 3));

  it('rotates clockwise 90/180/270 with the right corners', () => {
    const r90 = rotate(corners(), 90);
    expect([r90.width, r90.height]).toEqual([2, 3]);
    expect(px(r90, 1, 0)).toEqual([255, 0, 0]); // top-left → top-right
    expect(px(r90, 0, 0)).toEqual([0, 0, 255]); // bottom-left → top-left
    const r180 = rotate(corners(), 180);
    expect(px(r180, 2, 1)).toEqual([255, 0, 0]);
    const r270 = rotate(corners(), 270);
    expect(px(r270, 0, 2)).toEqual([255, 0, 0]); // top-left → bottom-left
  });

  it('flips horizontally and vertically', () => {
    expect(px(flip(corners(), true, false), 2, 0)).toEqual([255, 0, 0]);
    expect(px(flip(corners(), false, true), 0, 1)).toEqual([255, 0, 0]);
  });

  it('effects: grayscale, invert, brightness, sepia', () => {
    expect(px(applyEffects(corners(), { invert: true }), 0, 0)).toEqual([0, 255, 255]);
    const g = px(applyEffects(corners(), { grayscale: true }), 0, 0);
    expect(g[0]).toBe(g[1]);
    expect(g[1]).toBe(g[2]);
    expect(px(applyEffects(corners(), { brightness: 100 }), 0, 1)[0]).toBe(255);
    const sep = px(applyEffects(corners(), { sepia: true }), 2, 1);
    expect(sep[0]).toBeGreaterThan(sep[2]!); // warm tone
    expect(hasEffects({})).toBe(false);
  });

  it('frame lists delete, duplicate, reorder and retime', () => {
    const a = makeAnim(4, 4, 4, 100);
    const p = pickFrames(a, [
      { index: 3, delay: 500 },
      { index: 0, delay: 100 },
      { index: 0, delay: 100 },
    ]);
    expect(p.frames.map((f) => f.rgba[0])).toEqual([120, 0, 0]);
    expect(p.frames[0]!.delay).toBe(500);
    expect(() => pickFrames(a, [])).toThrow(/at least one/);
  });

  it('captions can cover a frame range only', () => {
    const a = makeAnim(3, 4, 4, 100);
    const layer = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    const r = overlayRange(a, layer, 1, 1);
    expect(r.frames[0]!.rgba[0]).toBe(0);
    expect(r.frames[1]!.rgba[0]).toBe(255);
    expect(r.frames[2]!.rgba[0]).toBe(80);
  });

  it('full plan: frames, crop, rotate, effects, caption range', () => {
    const { anim } = applyPlan(makeAnim(5, 40, 30, 100), {
      frames: [
        { index: 4, delay: 200 },
        { index: 2, delay: 200 },
      ],
      crop: { x: 0, y: 0, width: 20, height: 30 },
      rotate: 90,
      effects: { grayscale: true },
    });
    expect([anim.width, anim.height, anim.frames.length]).toEqual([30, 20, 2]);
    const f = anim.frames[0]!.rgba;
    expect(f[0]).toBe(f[1]);
  });
});
