/**
 * Automated accessibility checks (axe-core, WCAG 2.2 A/AA rules) on the workspace's main
 * screens, empty and with a file loaded. Automated rules catch a subset of problems; they
 * do not replace testing with assistive technology.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');

async function audit(page: Page) {
  // Entrance animations fade content in; sample colours only once they have settled.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = r.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.nodes.length}× — ` +
      v.nodes
        .slice(0, 3)
        .map((n) => `${n.target.join(' ')} ${n.html.slice(0, 90)} :: ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 170)}`)
        .join(' | '),
  );
  expect(summary, summary.join('\n')).toEqual([]);
}

const SCREENS = ['/', '/convert', '/?preset=compress', '/pdf/merge', '/pdf/crop', '/pdf/rotate', '/qr/generate', '/barcode', '/gif?mode=video', '/text/words', '/scan'];

for (const path of SCREENS) {
  test(`axe: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    await audit(page);
  });
}

test('axe: convert queue with a file', async ({ page }) => {
  await page.goto('/convert');
  await page.locator('input[type=file]').first().setInputFiles(join(FIXTURES, 'image/logo-flat.png'));
  await expect(page.getByTestId('queue-row')).toBeVisible();
  await audit(page);
});

test('axe: page numbers with a PDF', async ({ page }) => {
  await page.goto('/pdf/page-numbers');
  await page.locator('input[type=file]').first().setInputFiles(join(FIXTURES, 'pdf/three-pages.pdf'));
  await expect(page.getByTestId('position-picker')).toBeVisible();
  await audit(page);
});
