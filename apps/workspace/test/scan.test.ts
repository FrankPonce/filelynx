import { describe, expect, it } from 'vitest';
import { applyH, detectCorners, enhance, homography, insetQuad, outputSize, rotate90, warp, type Quad, type Rgba } from '../src/lib/scan';

/** A dark desk with a white page (the given quad) and a black square "word" printed on the page. */
function photo(width: number, height: number, page: Quad): Rgba {
  const data = new Uint8ClampedArray(width * height * 4);
  const inside = (x: number, y: number) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = page[i]!;
      const b = page[(i + 1) % 4]!;
      const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      const s = Math.sign(cross);
      if (s !== 0) {
        if (sign === 0) sign = s;
        else if (s !== sign) return false;
      }
    }
    return true;
  };
  // Page coordinates (0–1) of the printed mark, mapped into the photo.
  const toPhoto = homography(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    page,
  );
  const fromPhoto = homography(page, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ]);
  void toPhoto;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      let v = 40; // desk
      if (inside(x, y)) {
        const p = applyH(fromPhoto, x, y);
        v = p.x > 0.3 && p.x < 0.5 && p.y > 0.3 && p.y < 0.4 ? 20 : 225; // ink on slightly grey paper
      }
      data[o] = data[o + 1] = data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}

const PAGE: Quad = [
  { x: 70, y: 40 },
  { x: 330, y: 60 },
  { x: 350, y: 380 },
  { x: 50, y: 360 },
];

describe('document scanner', () => {
  it('finds the four corners of a page on a dark surface', () => {
    const q = detectCorners(photo(400, 420, PAGE));
    expect(q).not.toBeNull();
    q!.forEach((p, i) => {
      expect(Math.abs(p.x - PAGE[i]!.x)).toBeLessThan(8);
      expect(Math.abs(p.y - PAGE[i]!.y)).toBeLessThan(8);
    });
  });

  it('returns null when nothing stands out (a blank frame)', () => {
    const blank = { data: new Uint8ClampedArray(200 * 200 * 4).fill(128), width: 200, height: 200 };
    expect(detectCorners(blank)).toBeNull();
  });

  it('a page that fills the whole frame is detected as the frame', () => {
    const q = detectCorners(photo(200, 200, insetQuad(200, 200, 0)));
    expect(q).not.toBeNull();
  });

  it('solves a homography that maps each corner exactly', () => {
    const to: Quad = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 140 },
      { x: 0, y: 140 },
    ];
    const h = homography(PAGE, to);
    PAGE.forEach((p, i) => {
      const m = applyH(h, p.x, p.y);
      expect(m.x).toBeCloseTo(to[i]!.x, 6);
      expect(m.y).toBeCloseTo(to[i]!.y, 6);
    });
  });

  it('straightens the page: the printed mark lands where it is on paper', () => {
    const img = photo(400, 420, PAGE);
    const size = outputSize(PAGE);
    const flat = warp(img, PAGE, size);
    expect(flat.width).toBe(size.width);
    const px = (fx: number, fy: number) => flat.data[(Math.round(fy * (flat.height - 1)) * flat.width + Math.round(fx * (flat.width - 1))) * 4]!;
    expect(px(0.4, 0.35)).toBeLessThan(60); // ink
    expect(px(0.8, 0.8)).toBeGreaterThan(200); // paper
    expect(px(0.02, 0.02)).toBeGreaterThan(200); // no desk left in the corners
  });

  it('black-and-white mode gives pure ink on pure white', () => {
    const flat = warp(photo(400, 420, PAGE), PAGE);
    const bw = enhance(flat, 'bw');
    const values = new Set<number>();
    for (let i = 0; i < bw.data.length; i += 4) values.add(bw.data[i]!);
    expect([...values].sort((a, b) => a - b)).toEqual([0, 255]);
  });

  it('colour mode turns grey paper white', () => {
    const flat = warp(photo(400, 420, PAGE), PAGE);
    const c = enhance(flat, 'color');
    const mid = (Math.round(flat.height * 0.8) * flat.width + Math.round(flat.width * 0.8)) * 4;
    expect(flat.data[mid]).toBeLessThan(240);
    expect(c.data[mid]).toBeGreaterThan(245);
  });

  it('rotates a quarter turn', () => {
    const r = rotate90({ data: new Uint8ClampedArray(2 * 1 * 4).fill(255), width: 2, height: 1 });
    expect([r.width, r.height]).toEqual([1, 2]);
  });
});
