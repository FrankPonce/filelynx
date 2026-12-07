import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { BarcodeFormat } from '@zxing/library';
import { PDFDocument } from 'pdf-lib';
import { createMatrix } from '../src/qr.js';
import { pictureQrThatScans, renderPictureQr, scansBoth, zxingDecode, type PictureQrOptions, type Rgba } from '../src/qr-art.js';
import { barcodePdf, barcodeRaster, barcodeSvg, code128Values, encodeBarcode, gs1Check } from '../src/barcode.js';

function picture(kind: 'gradient' | 'photo' | 'dark' | 'stripes' | 'logo', w = 320, h = 240): Rgba {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = ((x * 7919 + y * 104729) % 61) - 30;
      let r = 0,
        g = 0,
        b = 0,
        a = 255;
      if (kind === 'gradient') [r, g, b] = [60 + (x / w) * 180, 120, 220 - (y / h) * 160];
      if (kind === 'photo') [r, g, b] = [90 + (x / w) * 120 + n, 140 + n, 80 + (y / h) * 120 + n];
      if (kind === 'dark') [r, g, b] = [20 + n / 2, 25 + n / 2, 40 + n / 2];
      if (kind === 'stripes') [r, g, b] = Math.floor(x / 7) % 2 ? [0, 0, 0] : [255, 255, 255];
      if (kind === 'logo') {
        const inside = (x - w / 2) ** 2 + (y - h / 2) ** 2 < (h / 3) ** 2;
        [r, g, b, a] = inside ? [200, 30, 40, 255] : [0, 0, 0, 0];
      }
      data.set([r, g, b, a], i);
    }
  return { data, width: w, height: h };
}

const base: PictureQrOptions = { dot: 0.36, margin: 4, unit: 10, dark: [0, 0, 0], light: [255, 255, 255], shape: 'square', tone: 0.5 };

describe('picture QR codes', () => {
  const text = 'https://filelynx.app/qr-code-generator/';
  it.each(['gradient', 'photo', 'dark', 'stripes', 'logo'] as const)('%s picture scans in jsQR and ZXing', (kind) => {
    const m = createMatrix(text, 'H');
    const r = pictureQrThatScans(m, picture(kind), base, text);
    expect(r, kind).not.toBeNull();
    expect(scansBoth(r!.image, text)).toBe(true);
    expect(r!.dot).toBeLessThanOrEqual(1);
  });

  it('round dots also scan', () => {
    const m = createMatrix(text, 'H');
    expect(pictureQrThatScans(m, picture('photo'), { ...base, shape: 'round' }, text)).not.toBeNull();
  });

  it('the picture really shows through (not hidden behind the dots)', () => {
    const m = createMatrix(text, 'H');
    const pic = renderPictureQr(m, picture('gradient'), base);
    const plain = renderPictureQr(m, picture('gradient'), { ...base, dot: 1 });
    // Compare pixel colours: a picture QR differs from the plain one on a large share of pixels.
    let differ = 0;
    for (let i = 0; i < pic.data.length; i += 4) if (Math.abs(pic.data[i]! - plain.data[i]!) + Math.abs(pic.data[i + 2]! - plain.data[i + 2]!) > 60) differ++;
    expect(differ / (pic.width * pic.height)).toBeGreaterThan(0.35);
  });

  it('dot size 1 is a plain QR code that scans', () => {
    const m = createMatrix(text, 'M');
    expect(scansBoth(renderPictureQr(m, picture('photo'), { ...base, dot: 1 }), text)).toBe(true);
  });

  it('keeps the quiet zone plain', () => {
    const m = createMatrix(text, 'H');
    const img = renderPictureQr(m, picture('dark'), base);
    for (let x = 0; x < img.width; x += 7) expect(Array.from(img.data.slice(x * 4, x * 4 + 3))).toEqual([255, 255, 255]);
  });
});

describe('barcodes (verified with ZXing)', () => {
  const decode = (raster: Rgba, f: BarcodeFormat) => zxingDecode(raster, [f]);

  it.each(['FileLynx-2026', 'A', 'hello world!', '1234567890', 'AB12345678', '123', 'X9876543210Y', '~{}|'])('Code 128 “%s”', (text) => {
    const b = encodeBarcode('code128', text);
    expect(decode(barcodeRaster(b), BarcodeFormat.CODE_128)?.text).toBe(text);
  });

  it('Code 128 uses digit pairs for long numbers (narrower)', () => {
    const digits = code128Values('12345678901234').length;
    const letters = code128Values('ABCDEFGHIJKLMN').length;
    expect(digits).toBeLessThan(letters);
  });

  it('rejects characters Code 128 cannot hold', () => {
    expect(() => encodeBarcode('code128', 'naïve')).toThrow(/cannot be encoded/);
  });

  it.each([
    ['ean13', '400638133393', '4006381333931', BarcodeFormat.EAN_13],
    ['ean13', '5901234123457', '5901234123457', BarcodeFormat.EAN_13],
    ['upca', '03600029145', '036000291452', BarcodeFormat.UPC_A],
    ['ean8', '9638507', '96385074', BarcodeFormat.EAN_8],
  ] as const)('%s %s → %s', (kind, input, expected, format) => {
    const b = encodeBarcode(kind, input);
    expect(b.text).toBe(expected);
    expect(decode(barcodeRaster(b), format)?.text).toBe(expected);
  });

  it('check digits follow GS1 and wrong ones are refused', () => {
    expect(gs1Check('400638133393')).toBe(1);
    expect(() => encodeBarcode('ean13', '4006381333932')).toThrow(/should be 1/);
    expect(() => encodeBarcode('ean13', '12345')).toThrow(/12 digits/);
  });

  it('SVG and PDF outputs are well formed', async () => {
    const b = encodeBarcode('ean13', '590123412345');
    const svg = barcodeSvg(b, { module: 2, height: 60, showText: true, foreground: '#000000', background: '#ffffff' });
    expect(svg).toMatch(/^<\?xml[\s\S]*<svg[\s\S]*5901234123457[\s\S]*<\/svg>/);
    const pdf = await PDFDocument.load(await barcodePdf(b, { height: 60, showText: true }));
    expect(pdf.getPageCount()).toBe(1);
  });

  it('jsQR does not mistake a barcode for a QR code', () => {
    const r = barcodeRaster(encodeBarcode('code128', 'test'));
    expect(jsQR(r.data, r.width, r.height)).toBeNull();
  });
});
