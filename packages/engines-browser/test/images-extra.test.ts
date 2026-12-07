import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFixture } from '@filelynx/test-fixtures';
import { detectFormat, parseImageHeader, VectorizeOptionsSchema } from '@filelynx/core';
import sharp from 'sharp';
import { encodeBmp, encodeGif, largestIcoPng, packIco } from '../src/encoders.js';
import { traceSvg, vtracerConfig } from '../src/vectorize.js';

/** 4×2 test image: opaque red, green, blue, white on top; a transparent and a 50% black pixel below. */
function sample(alpha: boolean): { data: Uint8Array; width: number; height: number } {
  const px = [
    [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255],
    [0, 0, 0, alpha ? 0 : 255], [0, 0, 0, alpha ? 128 : 255], [10, 20, 30, 255], [200, 100, 50, 255],
  ];
  return { data: new Uint8Array(px.flat()), width: 4, height: 2 };
}

const detect = (bytes: Uint8Array, name: string) => detectFormat({ name, size: bytes.length, head: bytes, tail: bytes }).formatId;

describe('BMP encoder', () => {
  it('writes a 24-bit bottom-up bitmap for opaque images, pixel-exact', () => {
    const bmp = encodeBmp(sample(false));
    expect(detect(bmp, 'x.bmp')).toBe('bmp');
    expect(parseImageHeader('bmp', bmp)).toMatchObject({ width: 4, height: 2 });
    expect(bmp[28]).toBe(24);
    // Row 0 of the image is stored last (bottom-up); first pixel there is red in BGR order.
    const rowSize = 12;
    const top = 54 + rowSize;
    expect([...bmp.subarray(top, top + 3)]).toEqual([0, 0, 255]);
  });

  it('keeps transparency with a 32-bit BITMAPV4 alpha mask', () => {
    const bmp = encodeBmp(sample(true));
    expect(bmp[28]).toBe(32);
    expect(new DataView(bmp.buffer).getUint32(14, true)).toBe(108);
    // Bottom row is stored first: pixel (0,1) has alpha 0, pixel (1,1) alpha 128.
    expect(bmp[14 + 108 + 3]).toBe(0);
    expect(bmp[14 + 108 + 7]).toBe(128);
  });
});

describe('GIF encoder', () => {
  it('produces a GIF that an independent decoder reads with the right size and colours', async () => {
    const { bytes } = encodeGif(sample(false));
    expect(detect(bytes, 'x.gif')).toBe('gif');
    const { data, info } = await sharp(Buffer.from(bytes)).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([4, 2]);
    expect([...data.subarray(0, 3)]).toEqual([255, 0, 0]);
    expect([...data.subarray(8, 11)]).toEqual([0, 0, 255]);
  });

  it('marks fully transparent pixels transparent and reports partial transparency', async () => {
    const { bytes, transparencyFlattened } = encodeGif(sample(true));
    expect(transparencyFlattened).toBe(true);
    const { data } = await sharp(Buffer.from(bytes)).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
    expect(data[4 * 4 + 3]).toBe(0);
  });
});

describe('ICO', () => {
  it('packs several PNG sizes that Windows-style readers can pick from', async () => {
    const pngs = await Promise.all([16, 32, 48].map(async (s) => ({ size: s, png: new Uint8Array(await sharp({ create: { width: s, height: s, channels: 4, background: '#ff0000' } }).png().toBuffer()) })));
    const ico = packIco(pngs);
    expect(detect(ico, 'favicon.ico')).toBe('ico');
    expect(new DataView(ico.buffer).getUint16(4, true)).toBe(3);
    const largest = largestIcoPng(ico)!;
    expect((await sharp(Buffer.from(largest)).metadata()).width).toBe(48);
  });

  it('finds the largest PNG entry in the fixture icon', async () => {
    const png = largestIcoPng(readFixture('image/favicon.ico'))!;
    expect((await sharp(Buffer.from(png)).metadata()).width).toBe(48);
  });
});

describe('vectorizing with VTracer', () => {
  async function loadTracer() {
    const require = createRequire(import.meta.url);
    const pkg = dirname(require.resolve('vtracer-wasm/package.json'));
    const mod = (await import('vtracer-wasm')) as unknown as { initSync(m: { module: BufferSource }): void; to_svg: (...a: never[]) => string };
    mod.initSync({ module: readFileSync(join(pkg, 'vtracer.wasm')) });
    return mod as unknown as Parameters<typeof traceSvg>[0];
  }

  it('traces a flat logo into an SVG that renders back to the same shapes and colours', async () => {
    const vt = await loadTracer();
    const { data, info } = await sharp(Buffer.from(readFixture('image/logo-flat.png'))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const svg = traceSvg(vt, new Uint8Array(data), info.width, info.height, VectorizeOptionsSchema.parse({}));
    expect(svg).toMatch(/<svg[^>]*width="240"[^>]*height="160"/);
    expect((svg.match(/<path\b/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // Render the SVG independently and sample the centre of each shape.
    const { data: px } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...px.subarray((y * 240 + x) * 3, (y * 240 + x) * 3 + 3)];
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) <= 24);
    expect(near(at(60, 80), [0xe6, 0x39, 0x46])).toBe(true); // rectangle
    expect(near(at(170, 60), [0x1d, 0x35, 0x57])).toBe(true); // circle
    expect(near(at(180, 140), [0x2a, 0x9d, 0x8f])).toBe(true); // triangle
    // Corners stay corners: the rectangle's corner region is red, not rounded off to white.
    expect(near(at(14, 14), [0xe6, 0x39, 0x46])).toBe(true);
    expect(near(at(106, 146), [0xe6, 0x39, 0x46])).toBe(true);
    // Outside every shape stays background (transparent → white here).
    expect(near(at(120, 5), [255, 255, 255])).toBe(true);
  });

  it('logo preset traces black and white only', () => {
    expect(vtracerConfig(VectorizeOptionsSchema.parse({ preset: 'logo' })).binary).toBe(true);
    expect(vtracerConfig(VectorizeOptionsSchema.parse({ detail: 1 })).filterSpeckle).toBeGreaterThan(vtracerConfig(VectorizeOptionsSchema.parse({ detail: 5 })).filterSpeckle);
  });
});
