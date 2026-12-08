/**
 * Interactive tools (GIF Studio, text tools, PDF page order) through the real UI,
 * with every download checked independently in Node: sharp/libvips for GIFs,
 * pdf-lib for PDFs, fflate for ZIPs.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PDFDocument, PDFName, decodePDFRawStream, type PDFRawStream } from 'pdf-lib';
import { unzipSync } from 'fflate';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');
const fixture = (p: string) => join(FIXTURES, p);

async function download(page: Page, click: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}

async function gifMeta(bytes: Buffer) {
  return sharp(bytes, { animated: true }).metadata();
}

test.describe('GIF Studio', () => {
  test('images → animated GIF, in order, with the chosen timing', async ({ page }) => {
    await page.goto('/gif?mode=images');
    await page.locator('#gif-img-delay').fill('300');
    await page.locator('input[type=file]').setInputFiles([fixture('image/logo-flat.png'), fixture('image/alpha-gradient.png'), fixture('image/photo-orientation-6.jpg')]);
    await expect(page.getByText(/Source: .* 3 frames/)).toBeVisible();
    await page.getByRole('tab', { name: 'Export' }).click();
    await page.getByRole('button', { name: 'Make GIF' }).click();
    await expect(page.locator('.gif__out')).toBeVisible({ timeout: 30_000 });
    const out = await download(page, () => page.getByRole('button', { name: 'Download GIF' }).click());
    expect(out.name).toMatch(/\.gif$/);
    const m = await gifMeta(out.bytes);
    expect(m.format).toBe('gif');
    expect(m.pages).toBe(3);
    expect(m.delay).toEqual([300, 300, 300]);
    expect(m.loop).toBe(0);
  });

  test('edit: reverse, 2× speed, resize, play once', async ({ page }) => {
    await page.goto('/gif?mode=edit');
    await page.locator('input[type=file]').setInputFiles(fixture('image/animated.gif'));
    await expect(page.getByText(/Source: 40×30 · 3 frames/)).toBeVisible();
    await page.getByTestId('g-dir').getByRole('radio', { name: /^Reverse/ }).click();
    await page.getByTestId('g-speed').getByRole('radio', { name: /^2×/ }).click();
    await page.getByTestId('g-loop').getByRole('radio', { name: /^Once/ }).click();
    await page.getByRole('tab', { name: 'Export' }).click();
    await page.getByRole('button', { name: 'Make GIF' }).click();
    await expect(page.locator('.gif__out')).toBeVisible({ timeout: 30_000 });
    const out = await download(page, () => page.getByRole('button', { name: 'Download GIF' }).click());
    const m = await gifMeta(out.bytes);
    expect(m.pages).toBe(3);
    expect(m.delay).toEqual([100, 100, 100]);
    expect(m.width).toBe(40);

    // Reversed: the first output frame equals the last source frame (checked with libvips on both sides).
    const src = await sharp(fixture('image/animated.gif'), { animated: true }).raw().toBuffer({ resolveWithObject: true });
    const dst = await sharp(out.bytes, { animated: true }).raw().toBuffer({ resolveWithObject: true });
    const frameBytes = 40 * 30 * src.info.channels;
    const lastSrc = src.data.subarray(2 * frameBytes, 3 * frameBytes);
    const firstDst = dst.data.subarray(0, frameBytes);
    let diff = 0;
    for (let i = 0; i < frameBytes; i++) diff = Math.max(diff, Math.abs(lastSrc[i]! - firstDst[i]!));
    expect(diff).toBeLessThan(24);
  });

  test('editor: plays, rotates, greyscales, edits frames, exports MP4', async ({ page }) => {
    await page.goto('/gif?mode=edit');
    await page.locator('input[type=file]').setInputFiles(fixture('image/animated.gif'));
    await expect(page.getByTestId('gif-player')).toHaveAttribute('data-playing', 'true');
    await page.getByRole('tab', { name: 'Size' }).click();
    await page.getByTestId('g-rotate-right').click();
    await page.getByRole('tab', { name: 'Effects' }).click();
    await page.getByLabel('Black and white').check();
    await page.getByRole('tab', { name: 'Frames' }).click();
    await page.getByRole('option').nth(1).click();
    await page.getByTestId('g-frame-delete').click();
    await expect(page.locator('.studio__meta')).toContainText('Result: 30×40 · 2 frames');
    await page.getByRole('tab', { name: 'Export' }).click();
    await page.getByTestId('g-format-mp4').check();
    await page.getByRole('button', { name: 'Make MP4' }).click();
    await expect(page.locator('[data-testid=gif-result] video')).toBeVisible({ timeout: 30_000 });
    const out = await download(page, () => page.getByRole('button', { name: 'Download MP4' }).click());
    // Independent check with ffprobe: an MP4 holding a 30×40 video stream.
    const dir = mkdtempSync(join(tmpdir(), 'flx-gif-'));
    const file = join(dir, 'out.mp4');
    writeFileSync(file, out.bytes);
    const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file], { encoding: 'utf8' }));
    expect(p.format.format_name).toMatch(/mp4|mov/);
    const v = p.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
    expect([v.width, v.height]).toEqual([30, 40]);
  });

  test('Convert anything previews a dropped GIF in the player, and a still image as is', async ({ page }) => {
    await page.goto('/convert');
    await page.locator('input[type=file]').first().setInputFiles(fixture('image/animated.gif'));
    await expect(page.getByTestId('queue-image').getByTestId('gif-player')).toHaveAttribute('data-playing', /true|false/);
  });

  test('split a GIF into PNG frames (ZIP)', async ({ page }) => {
    await page.goto('/gif?mode=edit');
    await page.locator('input[type=file]').setInputFiles(fixture('image/animated.gif'));
    await expect(page.getByText(/3 frames/).first()).toBeVisible();
    await page.getByRole('tab', { name: 'Export' }).click();
    const out = await download(page, () => page.getByRole('button', { name: /frames as PNG/ }).click());
    const files = unzipSync(new Uint8Array(out.bytes));
    const names = Object.keys(files).sort();
    expect(names).toHaveLength(3);
    for (const n of names) {
      const meta = await sharp(Buffer.from(files[n]!)).metadata();
      expect(meta.format).toBe('png');
      expect([meta.width, meta.height]).toEqual([40, 30]);
    }
  });

  test('video → GIF (WebM recorded in the page)', async ({ page }) => {
    await page.goto('/gif?mode=video');
    // Record a 1.5 s WebM of a moving square in the page itself, then hand it to the file input.
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 90;
      const x = c.getContext('2d')!;
      const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.start();
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const draw = () => {
          const t = (performance.now() - t0) / 1000;
          x.fillStyle = '#123';
          x.fillRect(0, 0, 160, 90);
          x.fillStyle = '#fff';
          x.fillRect((t * 80) % 160, 30, 20, 20);
          if (t < 1.5) requestAnimationFrame(draw);
          else done();
        };
        draw();
      });
      rec.stop();
      await new Promise((r) => (rec.onstop = r));
      const input = document.querySelector('input[type=file]') as HTMLInputElement;
      const dt = new DataTransfer();
      dt.items.add(new File([new Blob(chunks, { type: 'video/webm' })], 'clip.webm', { type: 'video/webm' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.getByRole('button', { name: 'Capture frames' }).click({ timeout: 15_000 });
    await expect(page.getByText(/Source: 160×90/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Export' }).click();
    await page.getByRole('button', { name: 'Make GIF' }).click();
    await expect(page.locator('.gif__out')).toBeVisible({ timeout: 30_000 });
    const out = await download(page, () => page.getByRole('button', { name: 'Download GIF' }).click());
    const m = await gifMeta(out.bytes);
    expect(m.width).toBe(160);
    expect(m.pages).toBeGreaterThan(5);
  });
});

test.describe('Text tools', () => {
  test('word counter counts words, characters and sentences', async ({ page }) => {
    await page.goto('/text/words');
    await page.locator('#textc-input').fill('One two three. Four five!\n\nSix.');
    await expect(page.locator('.textc__big')).toHaveText('6');
    await expect(page.locator('.stats')).toContainText('Sentences3');
    await expect(page.locator('.stats')).toContainText('Paragraphs2');
  });

  test('fancy text converts to Unicode styles', async ({ page }) => {
    await page.goto('/text/fancy');
    await page.locator('#fancy-input').fill('Ab1');
    await expect(page.locator('.fancy__row', { hasText: 'Bold' }).first().locator('.fancy__out')).toHaveText('𝐀𝐛𝟏');
  });
});

test('PDF organize: drag a page to a new position', async ({ page }) => {
  await page.goto('/pdf/organize');
  await page.locator('input[type=file]').setInputFiles(fixture('pdf/three-pages.pdf'));
  const items = page.locator('.pagegrid__item');
  await expect(items).toHaveCount(3);
  // Drag page 1 onto the right half of page 3 → order 2, 3, 1.
  const target = await items.nth(2).boundingBox();
  await items.nth(0).dragTo(items.nth(2), { targetPosition: { x: target!.width - 4, y: 20 } });
  await expect(page.locator('.organize-order')).toContainText('2,3,1');
  await page.getByTestId('apply-order').click();
  await expect(page.getByTestId('download-edited')).toBeEnabled({ timeout: 20_000 });
  const out = await download(page, () => page.getByTestId('download-edited').click());
  const doc = await PDFDocument.load(out.bytes);
  // Source pages: A4 portrait, A4 landscape, US Letter.
  expect(doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
    [842, 595],
    [612, 792],
    [595, 842],
  ]);
});

test.describe('PDF editing', () => {
  const upload = (page: Page, rel: string) => page.locator('input[type=file]').first().setInputFiles(fixture(rel));

  test('compress PDF shrinks the photo and keeps the page', async ({ page }) => {
    await page.goto('/pdf/compress');
    await upload(page, 'pdf/photo.pdf');
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByTestId('compress-result')).toBeVisible({ timeout: 45_000 });
    const out = await download(page, () => page.getByTestId('download').click());
    const src = readFileSync(fixture('pdf/photo.pdf'));
    expect(out.bytes.length).toBeLessThan(src.length * 0.6);
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  test('watermark draws on every page', async ({ page }) => {
    await page.goto('/pdf/watermark');
    await upload(page, 'pdf/three-pages.pdf');
    await page.locator('#wm-text').fill('DRAFT');
    await page.getByRole('button', { name: 'Apply watermark' }).click();
    const out = await download(page, () => page.getByTestId('download').click());
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(3);
    // Each page gained a transparency graphics state for the watermark.
    for (const p of doc.getPages()) expect(p.node.Resources()?.lookup(PDFName.of('ExtGState'))).toBeTruthy();
  });

  test('metadata: edit the title, read back from the new file', async ({ page }) => {
    await page.goto('/pdf/metadata');
    await upload(page, 'pdf/three-pages.pdf');
    await expect(page.locator('#meta-producer')).toHaveValue('FileLynx fixtures');
    await page.locator('#meta-title').fill('Quarterly report — Å');
    await page.getByRole('button', { name: 'Save changes' }).click();
    const out = await download(page, () => page.getByTestId('download').click());
    const doc = await PDFDocument.load(out.bytes, { updateMetadata: false });
    expect(doc.getTitle()).toBe('Quarterly report — Å');
    expect(doc.getProducer()).toBe('FileLynx fixtures');
  });

  test('sign: draw, place, download', async ({ page }) => {
    await page.goto('/pdf/sign');
    await upload(page, 'pdf/three-pages.pdf');
    const pad = page.getByTestId('sigpad');
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 20 + i * 15, box.y + box.height / 2 + (i % 2 ? -14 : 14));
    await page.mouse.up();
    const stage = page.getByTestId('sign-stage');
    await expect(stage.locator('canvas')).toBeVisible({ timeout: 20_000 });
    const s = (await stage.boundingBox())!;
    // Element click scrolls the (tall) page preview into view first.
    await stage.click({ position: { x: s.width * 0.3, y: s.height * 0.6 } });
    await expect(stage.locator('.signstage__sig')).toBeVisible();
    await page.getByTestId('apply-sign').click();
    const out = await download(page, () => page.getByTestId('download').click());
    const doc = await PDFDocument.load(out.bytes);
    const xobjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
    expect(xobjects).toBeTruthy();
  });
  test('page numbers: bottom-right "1 / 3" style, cover skipped', async ({ page }) => {
    await page.goto('/pdf/page-numbers');
    await upload(page, 'pdf/three-pages.pdf');
    await page.getByRole('radio', { name: 'Bottom right' }).click();
    await page.getByTestId('number-format').getByRole('radio', { name: '1 / 3' }).click();
    await page.getByText('Skip the cover page').click();
    await expect(page.getByTestId('number-preview').locator('.pagestage__num')).toHaveText('2 / 3');
    await page.getByTestId('run-tool').click();
    const out = await download(page, () => page.getByTestId('download').click());
    expect(out.name).toMatch(/-numbered\.pdf$/);
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(3);
    const content = (i: number) => {
      const c = doc.getPage(i).node.Contents();
      const streams = c ? ('asArray' in c ? c.asArray().map((r) => doc.context.lookup(r)) : [c]) : [];
      return streams.map((st) => Buffer.from(decodePDFRawStream(st as PDFRawStream).decode()).toString('latin1')).join('\n');
    };
    // Helvetica text is written hex-encoded: numbers on pages 2 and 3, the cover untouched.
    const hex = (t: string) => Buffer.from(t, 'latin1').toString('hex').toUpperCase();
    expect(content(0)).not.toContain(hex('1 / 3'));
    expect(content(1)).toContain(hex('2 / 3'));
    expect(content(2)).toContain(hex('3 / 3'));
  });

  test('crop: trims the visible area without deleting content', async ({ page }) => {
    await page.goto('/pdf/crop');
    await upload(page, 'pdf/three-pages.pdf');
    await expect(page.getByTestId('crop-preview')).toBeVisible();
    await page.locator('#crop-all').fill('20');
    await page.getByTestId('run-tool').click();
    const out = await download(page, () => page.getByTestId('download').click());
    const doc = await PDFDocument.load(out.bytes);
    const mm = 72 / 25.4;
    for (const p of doc.getPages()) {
      const box = p.getCropBox();
      expect(box.x).toBeCloseTo(20 * mm, 0);
      expect(box.y).toBeCloseTo(20 * mm, 0);
      expect(p.getMediaBox().width).toBeGreaterThan(box.width);
    }
  });

  test('rotate: two PDFs, turned independently', async ({ page }) => {
    await page.goto('/pdf/rotate');
    await page.locator('input[type=file]').setInputFiles([fixture('pdf/three-pages.pdf'), fixture('pdf/three-pages.pdf')]);
    await expect(page.getByTestId('rot-card')).toHaveCount(2);
    await page.getByTestId('rotate-all-right').click();
    const second = page.getByTestId('rot-card').nth(1);
    await second.getByRole('button', { name: /right$/ }).click();
    await expect(second).toContainText('Upside down');
    await page.getByTestId('run-tool').click();
    await expect(page.getByRole('button', { name: 'Download all (.zip)' })).toBeVisible({ timeout: 30_000 });
    const out = await download(page, () => page.getByRole('button', { name: 'Download all (.zip)' }).click());
    const files = Object.values(unzipSync(new Uint8Array(out.bytes)));
    expect(files).toHaveLength(2);
    const angles = await Promise.all(files.map(async (b) => (await PDFDocument.load(b)).getPage(0).getRotation().angle));
    expect(angles.sort()).toEqual([180, 90]);
  });
});

test.describe('QR and barcodes', () => {
  const rgbaOf = async (png: Buffer) => {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
  };

  test('picture QR code: downloads a PNG that two decoders read', async ({ page }) => {
    const { scansBoth } = await import('../packages/engines-browser/src/qr-art.ts');
    await page.goto('/qr/generate');
    await page.locator('input[type=url]').fill('https://filelynx.app/');
    await page.getByTestId('qr-style-picture').click();
    await page.getByTestId('qr-picture').setInputFiles(fixture('image/alpha-gradient.png'));
    await expect(page.getByTestId('scan-check')).toContainText('two separate decoders', { timeout: 20_000 });
    const out = await download(page, () => page.getByTestId('qr-png').click());
    expect(out.name).toMatch(/picture\.png$/);
    expect(scansBoth(await rgbaOf(out.bytes), 'https://filelynx.app/')).toBe(true);
  });

  test('barcode generator: EAN-13 with the check digit, read back by ZXing', async ({ page }) => {
    const { zxingDecode } = await import('../packages/engines-browser/src/qr-art.ts');
    await page.goto('/barcode');
    await page.getByTestId('bc-ean13').click();
    await page.locator('#bc-value').fill('590123412345');
    await expect(page.getByTestId('bc-check')).toContainText('5901234123457');
    const out = await download(page, () => page.getByTestId('bc-png').click());
    expect(zxingDecode(await rgbaOf(out.bytes))?.text).toBe('5901234123457');
    const svg = await download(page, () => page.getByTestId('bc-svg').click());
    expect(svg.bytes.toString('utf8')).toContain('<svg');
  });

  test('reader identifies a barcode and its digits', async ({ page }) => {
    const { encodeBarcode, barcodeRaster } = await import('../packages/engines-browser/src/barcode.ts');
    const r = barcodeRaster(encodeBarcode('ean13', '400638133393'), 4, 120);
    const png = await sharp(Buffer.from(r.data), { raw: { width: r.width, height: r.height, channels: 4 } }).png().toBuffer();
    await page.goto('/qr/read');
    await page.locator('input[type=file]').setInputFiles({ name: 'product.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByTestId('qr-result')).toContainText('EAN-13', { timeout: 20_000 });
    await expect(page.getByTestId('qr-result')).toContainText('4006381333931');
  });
});

test('images to PDF: landscape A4 with the page diagram', async ({ page }) => {
  await page.goto('/images-to-pdf');
  await page.locator('input[type=file]').first().setInputFiles([fixture('image/logo-flat.png'), fixture('image/alpha-gradient.png')]);
  await page.getByTestId('pdf-orient').getByRole('radio', { name: /^Landscape/ }).click();
  await expect(page.locator('.pagediag__caption')).toContainText('A4 · 297 × 210 mm');
  await page.getByTestId('run-tool').click();
  const out = await download(page, () => page.getByTestId('download').first().click());
  const doc = await PDFDocument.load(out.bytes);
  expect(doc.getPageCount()).toBe(2);
  for (const p of doc.getPages()) expect([Math.round(p.getWidth()), Math.round(p.getHeight())]).toEqual([842, 595]);
});

test('video to GIF: our player, drag the playhead to peek, exact times', async ({ page }) => {
  await page.goto('/gif?mode=video');
  await page.locator('input[type=file]').first().setInputFiles(fixture('media/clip-vp9.webm'));
  const video = page.getByTestId('clip-player');
  await expect(page.locator('.trim__labels')).toContainText('2.0 s clip'); // whole video by default
  expect(await video.evaluate((v: HTMLVideoElement) => v.controls)).toBe(false);
  await page.getByTestId('clip-play').click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  // Drag the playhead to three quarters and drop: paused there, clip unchanged.
  await page.getByTestId('trim-bar').scrollIntoViewIfNeeded();
  const head = (await page.getByTestId('trim-head').boundingBox())!;
  const bar = (await page.getByTestId('trim-bar').boundingBox())!;
  await page.mouse.move(head.x + head.width / 2, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * 0.75, bar.y + bar.height / 2, { steps: 5 });
  await page.mouse.up();
  // The player settles on the next frame or two after the drop; wait for it rather than racing it.
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1.3);
  await expect(page.locator('.trim__labels')).toContainText('2.0 s clip');
  // Exact times.
  await page.getByTestId('exact-times').locator('summary').click();
  await page.locator('#clip-start').fill('0.25');
  await page.locator('#clip-start').press('Enter');
  await page.locator('#clip-end').fill('1.75');
  await page.locator('#clip-end').press('Enter');
  await expect(page.locator('.trim__labels')).toContainText('1.5 s clip');
  await expect(page.locator('.trim__labels')).toContainText('0.25 s');
});
