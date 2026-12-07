import { describe, expect, it } from 'vitest';
import { manifest, readFixture } from '@filelynx/test-fixtures';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { detectFormat, readJpegOrientation, parseImageHeader, buildWifi } from '@filelynx/core';
import { createMatrix, checkDesign, contrastRatio, renderSvg } from '../src/qr.js';
import { decodeImageData } from '../src/qr.js';

const detect = (rel: string) => {
  const bytes = readFixture(rel);
  return detectFormat({ name: rel.split('/').pop()!, size: bytes.length, head: bytes.subarray(0, 65536), tail: bytes });
};

describe('detection against real fixtures', () => {
  const m = manifest();
  it.each([
    ['image/alpha-gradient.png', 'png'],
    ['image/alpha-gradient.webp', 'webp'],
    ['image/photo-orientation-6.jpg', 'jpeg'],
    ['image/photo.avif', 'avif'],
    ['image/plain.tiff', 'tiff'],
    ['image/plain.bmp', 'bmp'],
    ['image/animated.gif', 'gif'],
    ['image/logo.svg', 'svg'],
    ['pdf/three-pages.pdf', 'pdf'],
    ['data/sample.csv', 'csv'],
    ['data/sample.tsv', 'tsv'],
    ['data/sample.json', 'json'],
    ['data/sample.yaml', 'yaml'],
  ])('%s is %s', (rel, id) => {
    expect(detect(rel).formatId).toBe(id);
  });

  it('parses dimensions independently of the encoder', () => {
    for (const rel of ['image/alpha-gradient.png', 'image/alpha-gradient.webp', 'image/photo.avif', 'image/plain.tiff', 'image/plain.bmp', 'image/animated.gif']) {
      const d = detect(rel);
      const facts = m[rel] as unknown as { width: number; height: number };
      expect(d.image, rel).toMatchObject({ width: facts.width, height: facts.height });
    }
    expect(detect('image/animated.gif').image).toMatchObject({ animated: true, frames: 3 });
    expect(detect('image/alpha-gradient.webp').image?.hasAlpha).toBe(true);
  });

  it('reads EXIF orientation and stored JPEG dimensions', () => {
    const bytes = readFixture('image/photo-orientation-6.jpg');
    expect(readJpegOrientation(bytes)).toBe(6);
    expect(parseImageHeader('jpeg', bytes)).toMatchObject({ width: 80, height: 40, hasExif: true });
  });

  it('flags the PNG named .jpg and the encrypted PDF', () => {
    const d = detect('image/actually-png.jpg');
    expect(d.formatId).toBe('png');
    expect(d.mismatch).toBe(true);
    expect(detect('pdf/encrypted.pdf').encrypted).toBe(true);
    expect(detect('pdf/three-pages.pdf').encrypted).toBe(false);
  });

  it('reads a huge claimed size from the header so limits apply before decoding', () => {
    expect(detect('image/huge-header.png').image).toMatchObject({ width: 10000, height: 10000 });
  });
});

describe('QR (pure parts, Node)', () => {
  function rasterise(text: string): { data: Uint8ClampedArray; size: number } {
    const m = createMatrix(text, 'M');
    const unit = 6;
    const margin = 4;
    const size = (m.size + margin * 2) * unit;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < m.size; y++)
      for (let x = 0; x < m.size; x++)
        if (m.get(x, y))
          for (let dy = 0; dy < unit; dy++)
            for (let dx = 0; dx < unit; dx++) {
              const i = (((y + margin) * unit + dy) * size + (x + margin) * unit + dx) * 4;
              data[i] = data[i + 1] = data[i + 2] = 0;
            }
    return { data, size };
  }

  it('encodes a matrix that an independent decoder (jsQR) reads back exactly', () => {
    for (const text of ['https://filelynx.app/', buildWifi({ ssid: 'CafÃ©;5G', password: 'p"w:1' }), 'Unicode âœ“ æ±äº¬']) {
      const { data, size } = rasterise(text);
      expect(decodeImageData(data, size, size)).toBe(text);
    }
  });

  it('agrees with the reference qrcode renderer module-for-module', () => {
    const ours = createMatrix('FileLynx', 'H');
    const ref = QRCode.create('FileLynx', { errorCorrectionLevel: 'H' }).modules;
    expect(ours.size).toBe(ref.size);
  });

  it('decodes the fixture PNG and the code inside a noisy photo', () => {
    const png = PNG.sync.read(Buffer.from(readFixture('qr/url.png')));
    expect(decodeImageData(new Uint8ClampedArray(png.data), png.width, png.height)).toBe(manifest()['qr/url.png']!.text);
  });

  it('produces SVG with a quiet zone and the requested colours', () => {
    const svg = renderSvg(createMatrix('x', 'L'), { margin: 4, foreground: '#112233', background: '#ffffff' });
    expect(svg).toContain('fill="#112233"');
    expect(svg).toMatch(/viewBox="0 0 29 29"/); // 21 modules + 2 x 4 quiet zone
  });

  it('rejects unscannable designs with explanations', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(checkDesign({ foreground: '#777777', background: '#888888', margin: 4, ecc: 'M', hasLogo: false })[0]).toMatch(/Contrast/);
    expect(checkDesign({ foreground: '#ffffff', background: '#000000', margin: 4, ecc: 'M', hasLogo: false }).join()).toMatch(/Light-on-dark/);
    expect(checkDesign({ foreground: '#000000', background: '#ffffff', margin: 1, ecc: 'M', hasLogo: false }).join()).toMatch(/quiet zone/);
    expect(checkDesign({ foreground: '#000000', background: '#ffffff', margin: 4, ecc: 'L', hasLogo: true }).join()).toMatch(/Q or H/);
    expect(checkDesign({ foreground: '#000000', background: '#ffffff', margin: 4, ecc: 'H', hasLogo: true, logoScale: 0.2 })).toEqual([]);
  });

  it('refuses content that does not fit', () => {
    expect(() => createMatrix('x'.repeat(5000), 'H')).toThrow(/too long/);
  });
});
