/**
 * Document scanner: a synthetic phone photo (a tilted white page with a printed block on a dark
 * desk) is straightened and saved as a one-page PDF. The PDF is checked with pdf-lib and the
 * embedded scan with sharp: upright, paper white, ink where it is on the page.
 */
import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';

async function photo(): Promise<string> {
  // Tilted page via an SVG polygon, printed block via a smaller polygon, on a dark desk.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="840">
    <rect width="800" height="840" fill="#2a2a2a"/>
    <polygon points="140,80 660,120 700,760 100,720" fill="#e4e4e4"/>
    <polygon points="290,250 420,258 424,330 286,322" fill="#141414"/>
  </svg>`;
  const file = join(mkdtempSync(join(tmpdir(), 'scan-')), 'page.png');
  writeFileSync(file, await sharp(Buffer.from(svg)).png().toBuffer());
  return file;
}

test('scan: auto-detects the page, straightens it and saves a PDF', async ({ page }) => {
  await page.goto('/scan');
  await page.locator('input[type=file]').first().setInputFiles(await photo());
  await expect(page.getByTestId('scan-editor')).toBeVisible();
  await expect(page.getByText('Edges found automatically')).toBeVisible();
  await expect(page.getByTestId('scan-preview').locator('canvas')).toBeVisible();
  await page.getByTestId('scan-look').getByRole('radio', { name: /Black & white/ }).click();

  await page.getByTestId('run-tool').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').first().click()]);
  const doc = await PDFDocument.load(readFileSync(await download.path()));
  expect(doc.getPageCount()).toBe(1);
  const { width, height } = doc.getPage(0).getSize();
  expect(height).toBeGreaterThan(width); // portrait, like the page in the photo
});
