import { describe, expect, it } from 'vitest';
import { detectFormat, sanitizeFilename, uniqueNames, outputName } from '../src/index.js';

const enc = new TextEncoder();
function det(name: string, bytes: Uint8Array) {
  return detectFormat({ name, size: bytes.length, head: bytes, tail: bytes });
}
const PNG_1x1 = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('detectFormat', () => {
  it('detects PNG by signature and parses IHDR', () => {
    const d = det('a.png', PNG_1x1);
    expect(d.formatId).toBe('png');
    expect(d.confidence).toBe('signature');
    expect(d.image).toMatchObject({ width: 3, height: 2, hasAlpha: true });
    expect(d.mismatch).toBe(false);
  });

  it('flags an extension mismatch (PNG named .jpg)', () => {
    const d = det('photo.jpg', PNG_1x1);
    expect(d.formatId).toBe('png');
    expect(d.mismatch).toBe(true);
    expect(d.note).toMatch(/named \.jpg/);
  });

  it('does not trust the extension alone', () => {
    const d = det('evil.png', enc.encode('MZ\u0000\u0000 not an image'));
    expect(d.formatId).not.toBe('png');
  });

  it('detects JPEG, GIF, WebP, PDF and ISO-BMFF brands', () => {
    expect(det('x', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])).formatId).toBe('jpeg');
    expect(det('x', enc.encode('GIF89a\u0001\u0000\u0001\u0000\u0000\u0000\u0000;')).formatId).toBe('gif');
    expect(det('x', enc.encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')).formatId).toBe('webp');
    expect(det('x', enc.encode('%PDF-1.7\n%%EOF')).formatId).toBe('pdf');
    const ftyp = (brand: string) => Uint8Array.from([0, 0, 0, 24, ...enc.encode('ftyp'), ...enc.encode(brand), 0, 0, 0, 0, ...enc.encode('mif1')]);
    expect(det('x', ftyp('heic')).formatId).toBe('heic');
    expect(det('x', ftyp('avif')).formatId).toBe('avif');
    expect(det('x', ftyp('isom')).formatId).toBe('mp4');
    expect(det('x', ftyp('qt  ')).formatId).toBe('mov');
  });

  it('detects encrypted PDFs from the trailer', () => {
    const pdf = enc.encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<</Root 1 0 R/Encrypt 5 0 R>>\n%%EOF');
    const d = det('locked.pdf', pdf);
    expect(d.formatId).toBe('pdf');
    expect(d.encrypted).toBe(true);
  });

  it('sniffs JSON, CSV, TSV, YAML, SVG and plain text conservatively', () => {
    expect(det('d.json', enc.encode('{"a": [1, 2]}')).formatId).toBe('json');
    expect(det('d.txt', enc.encode('[1,2,3]')).formatId).toBe('json');
    expect(det('d.csv', enc.encode('a,b,c\n1,2,3\n4,5,6\n')).formatId).toBe('csv');
    expect(det('d.dat', enc.encode('a\tb\n1\t2\n3\t4\n')).formatId).toBe('tsv');
    expect(det('d.yml', enc.encode('name: test\nitems:\n  - 1\n')).formatId).toBe('yaml');
    expect(det('d', enc.encode('---\nname: x\nlist:\n  - a\n')).formatId).toBe('yaml');
    expect(det('logo', enc.encode('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>')).formatId).toBe('svg');
    expect(det('n.txt', enc.encode('Hello there. Just some words.')).formatId).toBe('txt');
  });

  it('treats a .txt that contains CSV as compatible, not a mismatch', () => {
    const d = det('export.txt', enc.encode('a,b\n1,2\n3,4\n'));
    expect(d.mismatch).toBe(false);
  });

  it('reports empty files', () => {
    const d = det('empty.png', new Uint8Array());
    expect(d.formatId).toBeNull();
    expect(d.note).toMatch(/empty/);
  });

  it('classifies ZIP-based office containers by entry names', () => {
    // Minimal ZIP: one local header "word/document.xml" + central directory + EOCD (no data).
    const name = enc.encode('word/document.xml');
    const local = new Uint8Array(30 + name.length);
    local.set([0x50, 0x4b, 0x03, 0x04]);
    local[26] = name.length;
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    central.set([0x50, 0x4b, 0x01, 0x02]);
    central[28] = name.length;
    central.set(name, 46);
    const eocd = new Uint8Array(22);
    eocd.set([0x50, 0x4b, 0x05, 0x06]);
    eocd[10] = 1;
    eocd[12] = central.length;
    eocd[16] = local.length;
    const zip = new Uint8Array([...local, ...central, ...eocd]);
    expect(det('report.docx', zip).formatId).toBe('docx');
    expect(det('report.zip', zip).formatId).toBe('docx');
  });
});

describe('filenames', () => {
  it('strips paths, controls and bidi overrides', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('C:\\Users\\x\\photo.jpg')).toBe('photo.jpg');
    expect(sanitizeFilename('invoice\u202Egpj.exe')).toBe('invoicegpj.exe');
    expect(sanitizeFilename('a<b>:c?.png')).toBe('a_b__c_.png');
    expect(sanitizeFilename('')).toBe('file');
    expect(sanitizeFilename('x'.repeat(300) + '.png').length).toBeLessThanOrEqual(120);
  });
  it('builds output names and makes them unique', () => {
    expect(outputName('holiday.heic', 'jpg')).toBe('holiday.jpg');
    expect(uniqueNames(['a.png', 'a.png', 'A.png', 'b.png'])).toEqual(['a.png', 'a (2).png', 'A (3).png', 'b.png']);
  });
});
