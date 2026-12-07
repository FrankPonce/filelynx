/**
 * Picture QR codes: a photo or logo shows through the code, and every data module is a
 * small solid dot at its centre (where decoders sample). Finder, timing, alignment and
 * format modules stay fully solid. The dot size is raised step by step until two
 * independent decoders (jsQR and ZXing) read the result, so a code that does not scan
 * is never returned. Pure RGBA in, RGBA out: runs in the browser and in Node tests.
 */
import jsQR from 'jsqr';
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from '@zxing/library';
import type { QrMatrix } from './qr.js';

export { BarcodeFormat };

export interface Rgba {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface PictureQrOptions {
  /** Dot edge as a fraction of the module (0.3–1; 1 = a plain QR code over the picture). */
  dot: number;
  /** Quiet zone in modules (plain light colour; scanners need it). */
  margin: number;
  /** Pixels per module (integer; output edge = (size + 2 × margin) × unit). */
  unit: number;
  dark: [number, number, number];
  light: [number, number, number];
  shape: 'square' | 'round';
  /**
   * 0–1: how much the picture is lightened under light modules and darkened under dark
   * ones, inside each module. Helps busy photos scan without hiding them.
   */
  tone: number;
}

/** Cover-fit the picture into a square of `side` pixels (centre crop), nearest-neighbour from a box-filtered source. */
function coverSample(img: Rgba, side: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(side * side * 4);
  const scale = Math.max(side / img.width, side / img.height);
  const ox = (img.width * scale - side) / 2;
  const oy = (img.height * scale - side) / 2;
  const step = Math.max(1, Math.floor(1 / scale)); // box filter when shrinking
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x + ox) / scale));
      const sy = Math.min(img.height - 1, Math.floor((y + oy) / scale));
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        n = 0;
      for (let dy = 0; dy < step && sy + dy < img.height; dy++)
        for (let dx = 0; dx < step && sx + dx < img.width; dx++) {
          const i = ((sy + dy) * img.width + sx + dx) * 4;
          r += img.data[i]!;
          g += img.data[i + 1]!;
          b += img.data[i + 2]!;
          a += img.data[i + 3]!;
          n++;
        }
      const o = (y * side + x) * 4;
      // Composite transparent pictures onto white.
      const al = a / n / 255;
      out[o] = (r / n) * al + 255 * (1 - al);
      out[o + 1] = (g / n) * al + 255 * (1 - al);
      out[o + 2] = (b / n) * al + 255 * (1 - al);
      out[o + 3] = 255;
    }
  }
  return out;
}

export function renderPictureQr(m: QrMatrix, img: Rgba, o: PictureQrOptions): Rgba {
  const unit = Math.max(3, Math.round(o.unit));
  const dim = m.size + o.margin * 2;
  const side = dim * unit;
  const codeSide = m.size * unit;
  const data = new Uint8ClampedArray(side * side * 4);
  // Quiet zone: plain light colour.
  for (let i = 0; i < data.length; i += 4) {
    data[i] = o.light[0];
    data[i + 1] = o.light[1];
    data[i + 2] = o.light[2];
    data[i + 3] = 255;
  }
  const pic = coverSample(img, codeSide);
  const off = o.margin * unit;
  const dotPx = Math.max(1, Math.min(unit, Math.round(o.dot * unit)));
  const inset = (unit - dotPx) / 2;
  const r2 = (dotPx / 2) ** 2;
  const put = (x: number, y: number, c: [number, number, number]) => {
    const i = (y * side + x) * 4;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
  };
  for (let my = 0; my < m.size; my++) {
    for (let mx = 0; mx < m.size; mx++) {
      const dark = m.get(mx, my);
      const colour = dark ? o.dark : o.light;
      const solid = m.isFunction(mx, my) || o.dot >= 1;
      for (let py = 0; py < unit; py++) {
        for (let px = 0; px < unit; px++) {
          const X = off + mx * unit + px;
          const Y = off + my * unit + py;
          const inDot = solid
            ? true
            : o.shape === 'round'
              ? (px + 0.5 - unit / 2) ** 2 + (py + 0.5 - unit / 2) ** 2 <= r2
              : px >= inset && px < inset + dotPx && py >= inset && py < inset + dotPx;
          if (inDot) {
            put(X, Y, colour);
            continue;
          }
          // Picture pixel, nudged towards the module's colour by `tone`.
          const s = ((my * unit + py) * codeSide + mx * unit + px) * 4;
          const t = o.tone * 0.55;
          put(X, Y, [pic[s]! + (colour[0] - pic[s]!) * t, pic[s + 1]! + (colour[1] - pic[s + 1]!) * t, pic[s + 2]! + (colour[2] - pic[s + 2]!) * t]);
        }
      }
    }
  }
  return { data, width: side, height: side };
}

/** Decode with ZXing (independent of jsQR). */
export function zxingDecode(img: Rgba, formats?: BarcodeFormat[]): { text: string; format: string } | null {
  const lum = new Uint8ClampedArray(img.width * img.height);
  for (let i = 0; i < lum.length; i++) lum[i] = (img.data[i * 4]! * 299 + img.data[i * 4 + 1]! * 587 + img.data[i * 4 + 2]! * 114) / 1000;
  // ZXing-js's finder-pattern detector misses perfectly crisp synthetic codes, so after a
  // normal attempt it retries in PURE_BARCODE mode, which is made for exactly that: an
  // upright, clean, rendered code with a quiet zone.
  for (const pure of [false, true]) {
    const reader = new MultiFormatReader();
    const hints = new Map<DecodeHintType, unknown>([[DecodeHintType.TRY_HARDER, true]]);
    if (formats) hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
    if (pure) hints.set(DecodeHintType.PURE_BARCODE, true);
    try {
      const r = reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, img.width, img.height))), hints);
      return { text: r.getText(), format: BarcodeFormat[r.getBarcodeFormat()] ?? String(r.getBarcodeFormat()) };
    } catch {
      // try the next mode
    }
  }
  return null;
}

/** Both decoders must return exactly the encoded text. */
export function scansBoth(img: Rgba, expected: string): boolean {
  const a = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
  if (a?.data !== expected) return false;
  return zxingDecode(img, [BarcodeFormat.QR_CODE])?.text === expected;
}

/**
 * Render with the requested dot size, then grow the dots until the code scans reliably.
 * Reliability check: it must decode at full size *and* at a small size (like a distant
 * phone camera), with both decoders.
 */
export function pictureQrThatScans(m: QrMatrix, img: Rgba, o: PictureQrOptions, text: string): { image: Rgba; dot: number; raised: boolean } | null {
  const steps = [o.dot, 0.42, 0.5, 0.58, 0.66, 0.75, 0.85, 1].filter((d, i, a) => d >= o.dot && a.indexOf(d) === i).sort((a, b) => a - b);
  for (const dot of steps) {
    const image = renderPictureQr(m, img, { ...o, dot });
    const small = renderPictureQr(m, img, { ...o, dot, unit: Math.max(3, Math.min(o.unit, 4)) });
    if (scansBoth(image, text) && scansBoth(small, text)) return { image, dot, raised: dot > o.dot };
  }
  return null;
}
