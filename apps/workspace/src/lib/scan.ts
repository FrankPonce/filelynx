/**
 * Document scanning, on the device: find a page's four corners in a photo, straighten it
 * (perspective transform), and make it look scanned (auto levels, greyscale, or adaptive
 * black-and-white). Pure functions on RGBA buffers, no DOM, so they run in tests and workers.
 */

export interface Pt {
  x: number;
  y: number;
}
/** Corners in reading order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

export interface Rgba {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const lum = (d: Uint8ClampedArray, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** Otsu's threshold on a 0–255 histogram. */
function otsu(hist: Uint32Array, total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let t = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]!;
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      t = i;
    }
  }
  return t;
}

/** A rectangle inset from the image edges: the fallback when no page stands out. */
export function insetQuad(width: number, height: number, inset = 0.06): Quad {
  const dx = width * inset;
  const dy = height * inset;
  return [
    { x: dx, y: dy },
    { x: width - dx, y: dy },
    { x: width - dx, y: height - dy },
    { x: dx, y: height - dy },
  ];
}

/**
 * Find the page: on a downscaled greyscale copy, separate paper from background with Otsu's
 * threshold, keep the largest bright region that touches the centre area, and take its
 * extreme points as corners. Paper on a darker surface works best; the user can always drag
 * the corners. Returns null when nothing convincing is found.
 */
export function detectCorners(img: Rgba): Quad | null {
  const scale = Math.min(1, 320 / Math.max(img.width, img.height));
  const w = Math.max(8, Math.round(img.width * scale));
  const h = Math.max(8, Math.round(img.height * scale));
  const g = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale));
      const v = Math.round(lum(img.data, (sy * img.width + sx) * 4));
      g[y * w + x] = v;
      hist[v]!++;
    }
  }
  const t = otsu(hist, w * h);
  // Largest 4-connected bright component.
  const label = new Int32Array(w * h).fill(-1);
  const stack: number[] = [];
  let bestSize = 0;
  let bestId = -1;
  let id = 0;
  for (let p = 0; p < w * h; p++) {
    if (label[p] !== -1 || g[p]! <= t) continue;
    let size = 0;
    stack.push(p);
    label[p] = id;
    while (stack.length) {
      const q = stack.pop()!;
      size++;
      const qx = q % w;
      const qy = (q - qx) / w;
      const nb = [qx > 0 ? q - 1 : -1, qx < w - 1 ? q + 1 : -1, qy > 0 ? q - w : -1, qy < h - 1 ? q + w : -1];
      for (const n of nb) {
        if (n >= 0 && label[n] === -1 && g[n]! > t) {
          label[n] = id;
          stack.push(n);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
    id++;
  }
  // A page should cover a fair part of the frame but not all of it.
  if (bestId < 0 || bestSize < w * h * 0.12 || bestSize > w * h * 0.985) return null;
  let tl = { x: 0, y: 0, s: Infinity };
  let br = { x: 0, y: 0, s: -Infinity };
  let tr = { x: 0, y: 0, s: -Infinity };
  let bl = { x: 0, y: 0, s: Infinity };
  for (let p = 0; p < w * h; p++) {
    if (label[p] !== bestId) continue;
    const x = p % w;
    const y = (p - x) / w;
    if (x + y < tl.s) tl = { x, y, s: x + y };
    if (x + y > br.s) br = { x, y, s: x + y };
    if (x - y > tr.s) tr = { x, y, s: x - y };
    if (x - y < bl.s) bl = { x, y, s: x - y };
  }
  const up = (p: { x: number; y: number }): Pt => ({ x: Math.min(img.width, (p.x + 0.5) / scale), y: Math.min(img.height, (p.y + 0.5) / scale) });
  const quad: Quad = [up(tl), up(tr), up(br), up(bl)];
  return quadArea(quad) > img.width * img.height * 0.1 ? quad : null;
}

export function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const p = q[i]!;
    const n = q[(i + 1) % 4]!;
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Output size from the quad's side lengths (the page's real proportions), capped. */
export function outputSize(q: Quad, maxSide = 3000): { width: number; height: number } {
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let width = Math.max(d(q[0], q[1]), d(q[3], q[2]));
  let height = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const s = Math.min(1, maxSide / Math.max(width, height));
  width = Math.max(1, Math.round(width * s));
  height = Math.max(1, Math.round(height * s));
  return { width, height };
}

/**
 * The 3×3 homography (as 8 numbers, h33 = 1) mapping each `from` corner onto its `to` corner,
 * solved by Gaussian elimination.
 */
export function homography(from: Quad, to: Quad): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    [b[c], b[piv]] = [b[piv]!, b[c]!];
    const div = A[c]![c]!;
    if (Math.abs(div) < 1e-12) throw new Error('The corners do not form a page.');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / div;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  return b.map((v, i) => v / A[i]![i]!);
}

export function applyH(h: number[], x: number, y: number): Pt {
  const w = h[6]! * x + h[7]! * y + 1;
  return { x: (h[0]! * x + h[1]! * y + h[2]!) / w, y: (h[3]! * x + h[4]! * y + h[5]!) / w };
}

/** Straighten: map the quad to an upright rectangle (bilinear sampling, white outside). */
export function warp(img: Rgba, quad: Quad, size = outputSize(quad)): Rgba {
  const { width, height } = size;
  const dst: Quad = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 },
  ];
  const h = homography(dst, quad); // output pixel → source position
  const out = new Uint8ClampedArray(width * height * 4);
  const src = img.data;
  const sw = img.width;
  const sh = img.height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = applyH(h, x, y);
      const o = (y * width + x) * 4;
      const x0 = Math.floor(p.x);
      const y0 = Math.floor(p.y);
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
        continue;
      }
      const fx = p.x - x0;
      const fy = p.y - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c]! * (1 - fx) + src[i10 + c]! * fx;
        const bot = src[i01 + c]! * (1 - fx) + src[i11 + c]! * fx;
        out[o + c] = top * (1 - fy) + bot * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

export type ScanLook = 'color' | 'gray' | 'bw';

/** Make it look scanned. Returns a new buffer. */
export function enhance(img: Rgba, look: ScanLook): Rgba {
  const { width, height } = img;
  const n = width * height;
  const out = new Uint8ClampedArray(img.data);
  if (look === 'bw') {
    // Adaptive (Bradley) threshold with an integral image: even, crisp paper under uneven light.
    const g = new Float64Array(n);
    for (let i = 0; i < n; i++) g[i] = lum(img.data, i * 4);
    const ii = new Float64Array((width + 1) * (height + 1));
    for (let y = 1; y <= height; y++) {
      let row = 0;
      for (let x = 1; x <= width; x++) {
        row += g[(y - 1) * width + (x - 1)]!;
        ii[y * (width + 1) + x] = ii[(y - 1) * (width + 1) + x]! + row;
      }
    }
    const r = Math.max(4, Math.round(Math.max(width, height) / 32));
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height, y + r + 1);
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(width, x + r + 1);
        const area = (x1 - x0) * (y1 - y0);
        const sum = ii[y1 * (width + 1) + x1]! - ii[y0 * (width + 1) + x1]! - ii[y1 * (width + 1) + x0]! + ii[y0 * (width + 1) + x0]!;
        const v = g[y * width + x]! * area < sum * 0.85 ? 0 : 255;
        const o = (y * width + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = v;
      }
    }
    return { data: out, width, height };
  }
  // Auto levels per channel (1st–99th percentile), which turns grey paper white.
  const lo = [0, 0, 0];
  const hi = [255, 255, 255];
  for (let c = 0; c < 3; c++) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[img.data[i * 4 + c]!]!++;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v]!;
      if (acc >= n * 0.01) {
        lo[c] = v;
        break;
      }
    }
    acc = 0;
    for (let v = 255; v >= 0; v--) {
      acc += hist[v]!;
      if (acc >= n * 0.02) {
        hi[c] = v;
        break;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    for (let c = 0; c < 3; c++) {
      const span = Math.max(1, hi[c]! - lo[c]!);
      out[o + c] = ((img.data[o + c]! - lo[c]!) / span) * 255;
    }
    if (look === 'gray') {
      const v = lum(out, o);
      out[o] = out[o + 1] = out[o + 2] = v;
    }
  }
  return { data: out, width, height };
}

/** Rotate a buffer by a quarter turn clockwise. */
export function rotate90(img: Rgba): Rgba {
  const { width, height } = img;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = (x * height + (height - 1 - y)) * 4;
      out[d] = img.data[s]!;
      out[d + 1] = img.data[s + 1]!;
      out[d + 2] = img.data[s + 2]!;
      out[d + 3] = img.data[s + 3]!;
    }
  }
  return { data: out, width: height, height: width };
}
