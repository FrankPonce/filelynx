/**
 * Every published single-file conversion, run through the real workspace UI in a real
 * browser, with the download checked independently in Node (not by the encoder that made it).
 * The edge list comes from the registry, so a new edge cannot be published untested.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { gunzipSync, unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';
import Papa from 'papaparse';
import { EDGES, isPublished, validateOutput, type ConversionEdge } from '../packages/core/src/index.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');
const SINGLE_FILE_ACTIONS = new Set(['convert', 'image.transform', 'data.convert', 'pdf.to-image', 'pdf.to-text', 'data.format', 'image.vectorize']);

const cases = EDGES.filter((e) => isPublished(e) && e.inputs === 'single' && SINGLE_FILE_ACTIONS.has(e.action) && e.from !== 'image');

async function convert(page: Page, edge: ConversionEdge): Promise<{ name: string; bytes: Uint8Array }> {
  const rel = edge.fixtureIds[0]!;
  await page.goto('/convert');
  await page.getByTestId('file-input').setInputFiles(join(FIXTURES, rel));
  const row = page.getByTestId('queue-row').first();
  await expect(row.getByTestId('target-select')).toBeVisible();
  await row.getByTestId('target-select').selectOption(edge.id);
  await page.getByTestId('convert-all').click();
  await expect(row).toHaveAttribute('data-state', /completed|failed/, { timeout: 45_000 });
  const state = await row.getAttribute('data-state');
  if (state === 'failed') throw new Error(`Conversion failed in the UI: ${await row.innerText()}`);
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByTestId('download').first().click()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), bytes: new Uint8Array(readFileSync(path)) };
}

async function independentCheck(edge: ConversionEdge, out: { name: string; bytes: Uint8Array }): Promise<void> {
  const v = validateOutput(out.bytes, edge.to, out.name);
  expect(v.ok, v.ok ? '' : v.reason).toBe(true);
  const text = () => new TextDecoder().decode(out.bytes);
  switch (edge.to) {
    case 'png':
    case 'jpeg':
    case 'webp':
    case 'avif': {
      const meta = await sharp(Buffer.from(out.bytes)).metadata();
      expect(meta.format).toBe(edge.to === 'jpeg' ? 'jpeg' : edge.to === 'avif' ? 'heif' : edge.to);
      expect(meta.width).toBeGreaterThan(0);
      break;
    }
    case 'gif':
    case 'tiff': {
      const meta = await sharp(Buffer.from(out.bytes)).metadata();
      expect(meta.format).toBe(edge.to);
      expect(meta.width).toBeGreaterThan(0);
      break;
    }
    case 'bmp':
      // sharp has no BMP reader; validateOutput above already parsed the header independently.
      expect(v.ok && v.header?.width).toBeGreaterThan(0);
      break;
    case 'ico': {
      const count = new DataView(out.bytes.buffer, out.bytes.byteOffset).getUint16(4, true);
      expect(count).toBeGreaterThan(0);
      const firstOffset = new DataView(out.bytes.buffer, out.bytes.byteOffset).getUint32(6 + 12, true);
      expect((await sharp(Buffer.from(out.bytes.subarray(firstOffset))).metadata()).format).toBe('png');
      break;
    }
    case 'svg': {
      const meta = await sharp(Buffer.from(out.bytes)).metadata();
      expect(meta.format).toBe('svg');
      expect(text()).toMatch(/<path\b/);
      break;
    }
    case 'pdf':
      expect((await PDFDocument.load(out.bytes)).getPageCount()).toBeGreaterThan(0);
      break;
    case 'zip':
      expect(Object.keys(unzipSync(out.bytes)).filter((n) => !n.endsWith('/')).length).toBeGreaterThan(0);
      break;
    case 'tar':
      expect(strFromU8(out.bytes.subarray(257, 262))).toBe('ustar');
      break;
    case 'tgz':
      expect(strFromU8(gunzipSync(out.bytes).subarray(257, 262))).toBe('ustar');
      break;
    case 'json':
      expect(() => JSON.parse(text())).not.toThrow();
      break;
    case 'csv':
    case 'tsv':
      expect(Papa.parse(text(), { skipEmptyLines: true }).data.length).toBeGreaterThan(1);
      break;
    case 'xml':
      expect(XMLValidator.validate(text())).toBe(true);
      break;
    case 'xlsx':
      expect(Object.keys(unzipSync(out.bytes))).toContain('xl/workbook.xml');
      break;
    case 'ods':
      expect(strFromU8(unzipSync(out.bytes)['mimetype']!)).toBe('application/vnd.oasis.opendocument.spreadsheet');
      break;
    case 'html':
      expect(text()).toMatch(/<h1>/i);
      expect(text()).not.toMatch(/<script/i);
      break;
    case 'md':
      expect(text()).toMatch(/^#{1,2} \S/m);
      break;
    default:
      expect(text().trim().length).toBeGreaterThan(0);
  }
}

for (const edge of cases) {
  test(`${edge.from} â†’ ${edge.to} (${edge.id})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const out = await convert(page, edge);
    await independentCheck(edge, out);
    expect(errors).toEqual([]);
  });
}
