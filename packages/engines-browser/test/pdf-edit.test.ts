import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { PDFDocument, PDFName, type PDFNumber, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { readFixture } from '@filelynx/test-fixtures';
import { addPageNumbers, compressImages, cropPages, pageLabel, placeSignature, readPdfMetadata, setMetadata, watermark, type Recoder } from '../src/pdf-edit.js';

/** A real recoder for Node: libvips resizes and re-encodes, like the browser canvas does. */
const sharpRecoder: Recoder = async (src, target) => {
  const input = src.kind === 'jpeg' ? sharp(Buffer.from(src.bytes)) : sharp(Buffer.from(src.pixels), { raw: { width: src.width, height: src.height, channels: src.channels } });
  const { data, info } = await input
    .resize({ width: target.maxSide, height: target.maxSide, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: Math.round(target.quality * 100) })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), width: info.width, height: info.height };
};

const images = (doc: PDFDocument) => doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).map(([, o]) => o as PDFRawStream);

/** Decoded content streams of a page, joined. */
function contentOf(doc: PDFDocument, index: number): string {
  const page = doc.getPage(index);
  const contents = page.node.Contents();
  const streams = contents ? ('asArray' in contents ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents]) : [];
  return streams
    .map((s) => {
      return new TextDecoder('latin1').decode(decodePDFRawStream(s as PDFRawStream).decode());
    })
    .join('\n');
}

describe('compress PDF', () => {
  it('re-encodes the embedded photo smaller and keeps the text', async () => {
    const src = readFixture('pdf/photo.pdf');
    const doc = await PDFDocument.load(src);
    const report = await compressImages(doc, 'balanced', sharpRecoder);
    expect(report).toMatchObject({ images: 1, recoded: 1 });
    const out = await doc.save({ useObjectStreams: true });
    expect(out.length).toBeLessThan(src.length * 0.5);

    const back = await PDFDocument.load(out);
    const [img] = images(back);
    const w = (img!.dict.get(PDFName.of('Width')) as PDFNumber).asNumber();
    // A4 long side 842 pt at 150 dpi ≈ 1754 px, below the 2400 px original.
    expect(w).toBeLessThanOrEqual(1754);
    const meta = await sharp(Buffer.from(img!.contents)).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(w);
    // Text operators are untouched.
    expect(contentOf(back, 0)).toContain('Tj');
  });

  it('stronger levels give smaller files', async () => {
    const sizes: number[] = [];
    for (const level of ['balanced', 'strong', 'extreme'] as const) {
      const doc = await PDFDocument.load(readFixture('pdf/photo.pdf'));
      await compressImages(doc, level, sharpRecoder);
      sizes.push((await doc.save()).length);
    }
    expect(sizes[1]).toBeLessThan(sizes[0]!);
    expect(sizes[2]).toBeLessThan(sizes[1]!);
  });

  it('leaves a PDF without photos alone', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    expect(await compressImages(doc, 'extreme', sharpRecoder)).toMatchObject({ images: 0, recoded: 0 });
  });
});

describe('watermark', () => {
  it('draws semi-transparent text on the chosen pages only', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    await watermark(doc, { text: 'CONFIDENTIAL', size: 56, opacity: 0.2, angle: 45, layout: 'center', color: '#000000', pages: '1,3' }, [0, 2]);
    const back = await PDFDocument.load(await doc.save());
    expect(contentOf(back, 0)).toMatch(/CONFIDENTIAL|<[0-9A-F]+> Tj/);
    expect(contentOf(back, 0)).toContain('gs'); // opacity via an ExtGState
    expect(contentOf(back, 1)).not.toContain('gs');
    expect(contentOf(back, 2)).toContain('gs');
  });

  it('tiles across the page', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    await watermark(doc, { text: 'DRAFT', size: 24, opacity: 0.15, angle: 30, layout: 'tile', color: '#336699', pages: 'all' }, [0]);
    const tj = (contentOf(await PDFDocument.load(await doc.save()), 0).match(/Tj/g) ?? []).length;
    expect(tj).toBeGreaterThan(10);
  });

  it('refuses characters the standard font cannot draw', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    await expect(watermark(doc, { text: '機密', size: 56, opacity: 0.2, angle: 45, layout: 'center', color: '#000000', pages: 'all' }, [0])).rejects.toThrow(/Western European/);
  });
});

describe('metadata', () => {
  it('reads, edits (Unicode) and removes the XMP copy', async () => {
    const before = await readPdfMetadata(readFixture('pdf/three-pages.pdf'));
    expect(before).toMatchObject({ producer: 'FileLynx fixtures', pages: 3 });
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'), { updateMetadata: false });
    doc.catalog.set(PDFName.of('Metadata'), doc.context.obj({}));
    const warnings = setMetadata(doc, { clearAll: false, title: 'Ålesund report — 2026', author: 'Ada', subject: '', keywords: 'q3, sales', creator: '', producer: 'Custom' });
    expect(warnings.join()).toMatch(/XMP/);
    const after = await readPdfMetadata(await doc.save());
    expect(after).toMatchObject({ title: 'Ålesund report — 2026', author: 'Ada', subject: '', keywords: 'q3, sales', producer: 'Custom', hasXmp: false });
  });

  it('removes everything', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'), { updateMetadata: false });
    setMetadata(doc, { clearAll: true, title: '', author: '', subject: '', keywords: '', creator: '', producer: '' });
    const after = await readPdfMetadata(await doc.save());
    expect(after).toMatchObject({ title: '', author: '', producer: '', created: null, modified: null, hasXmp: false });
  });
});

describe('visual signature', () => {
  const png = async () => `data:image/png;base64,${(await sharp({ create: { width: 200, height: 80, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer()).toString('base64')}`;
  /** pdf-lib draws an image as: translate cm, rotate cm, scale cm, skew cm, Do. */
  const placement = (content: string) => {
    const block = content.slice(content.lastIndexOf('q', content.indexOf(' Do')));
    const cms = [...block.matchAll(/([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) cm/g)].map((m) => m.slice(1).map(Number));
    const [t, r, sc] = cms;
    return { x: t![4]!, y: t![5]!, cos: r![0]!, sin: r![1]!, w: sc![0]!, h: sc![3]! };
  };

  it('places the signature at the clicked spot on an upright page', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    // Page 1 is A4 portrait (595.28 × 841.89). Top-left at 10% / 80%, 30% of the width.
    await placeSignature(doc, { image: await png(), placements: [{ page: 1, x: 0.1, y: 0.8, width: 0.3 }] });
    const m = placement(contentOf(await PDFDocument.load(await doc.save()), 0));
    const sw = 0.3 * 595.28;
    const sh = sw * (80 / 200);
    expect(m.cos).toBeCloseTo(1, 6); // upright
    expect(m.w).toBeCloseTo(sw, 1);
    expect(m.h).toBeCloseTo(sh, 1);
    expect(m.x).toBeCloseTo(0.1 * 595.28, 1);
    expect(m.y).toBeCloseTo(841.89 - 0.8 * 841.89 - sh, 1); // measured from the bottom
  });

  it('stays upright on a page rotated 90°', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    doc.getPage(0).setRotation(degrees(90));
    await placeSignature(doc, { image: await png(), placements: [{ page: 1, x: 0.1, y: 0.1, width: 0.3 }] });
    const m = placement(contentOf(await PDFDocument.load(await doc.save()), 0));
    // The page shows rotated 90° clockwise, so the image is rotated 90° counter-clockwise in page space.
    expect(m.cos).toBeCloseTo(0, 6);
    expect(m.sin).toBeCloseTo(1, 6);
    // Displayed 841.89 wide: 10% from the left of the display is y = 84.19 in page space,
    // 10% from the top (of 595.28) plus the image height is x.
    const sw = 0.3 * 841.89;
    const sh = sw * (80 / 200);
    expect(m.y).toBeCloseTo(0.1 * 841.89, 1);
    expect(m.x).toBeCloseTo(0.1 * 595.28 + sh, 1);
  });

  it('rejects a page that does not exist', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    await expect(placeSignature(doc, { image: await png(), placements: [{ page: 9, x: 0, y: 0, width: 0.2 }] })).rejects.toThrow(/does not exist/);
  });
});

describe('page numbers', () => {
  it('formats labels', () => {
    expect(pageLabel('n', 3, 12)).toBe('3');
    expect(pageLabel('n-of-total', 3, 12)).toBe('3 / 12');
    expect(pageLabel('page-n', 3, 12)).toBe('Page 3');
    expect(pageLabel('page-n-of-total', 3, 12)).toBe('Page 3 of 12');
  });

  it('numbers every page from the chosen start, skipping the cover when asked', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    await addPageNumbers(doc, { position: 'bottom-center', format: 'n-of-total', start: 5, size: 11, marginMm: 10, skipFirst: true, pages: 'all' }, [0, 1, 2]);
    const back = await PDFDocument.load(await doc.save());
    const hex = (t: string) => Buffer.from(t, 'latin1').toString('hex').toUpperCase();
    expect(contentOf(back, 0)).not.toContain(hex('5 / 7'));
    expect(contentOf(back, 1)).toContain(hex('6 / 7'));
    expect(contentOf(back, 2)).toContain(hex('7 / 7'));
  });
});

describe('crop', () => {
  it('sets the crop box in millimetres from each displayed side', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    cropPages(doc, { top: 10, right: 20, bottom: 30, left: 40, pages: '1' }, [0]);
    const box = (await PDFDocument.load(await doc.save())).getPage(0).getCropBox();
    const mm = 72 / 25.4;
    expect(box.x).toBeCloseTo(40 * mm, 1);
    expect(box.y).toBeCloseTo(30 * mm, 1);
    expect(box.width).toBeCloseTo(595.28 - 60 * mm, 1);
    expect(box.height).toBeCloseTo(841.89 - 40 * mm, 1);
  });

  it('maps displayed sides on a page rotated 90°', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    doc.getPage(0).setRotation(degrees(90));
    // Displayed top 10 mm → page left; displayed left 40 mm → page bottom.
    cropPages(doc, { top: 10, right: 0, bottom: 0, left: 40, pages: '1' }, [0]);
    const box = (await PDFDocument.load(await doc.save())).getPage(0).getCropBox();
    const mm = 72 / 25.4;
    expect(box.x).toBeCloseTo(10 * mm, 1);
    expect(box.y).toBeCloseTo(40 * mm, 1);
  });

  it('refuses a crop that leaves almost nothing', async () => {
    const doc = await PDFDocument.load(readFixture('pdf/three-pages.pdf'));
    expect(() => cropPages(doc, { top: 150, right: 0, bottom: 150, left: 0, pages: '1' }, [0])).toThrow(/less than/);
  });
});
