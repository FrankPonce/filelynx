/**
 * Workspace Home: the launcher at the root, file-first suggestions that only offer real
 * actions, handing dropped files to the chosen tool, favourites and recent tools (local only),
 * and deep links that still skip Home.
 */
import { expect, test } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');
const fixture = (p: string) => join(FIXTURES, p);

test('root opens Home without the sidebar; deep links skip it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.locator('#rail')).toBeHidden();
  await expect(page.getByTestId('cat-documents')).toContainText('tools');
  await expect(page.getByTestId('cat-3d')).toContainText('Coming');

  await page.goto('/?from=png&to=webp');
  await expect(page.getByRole('heading', { name: 'PNG to WebP' })).toBeVisible();
  await expect(page.getByTestId('home')).toHaveCount(0);
});

test('two PDFs dropped on Home go straight into Merge', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles([fixture('pdf/three-pages.pdf'), fixture('pdf/three-pages.pdf')]);
  const suggest = page.getByTestId('home-suggestions');
  await expect(suggest).toContainText('2 files');
  await expect(suggest).toContainText('PDF');
  await suggest.getByRole('button', { name: /Merge 2 PDFs/ }).click();
  await expect(page).toHaveURL(/\/pdf\/merge$/);
  // The handed-over files are already in the list: Merge is ready to run.
  await expect(page.getByTestId('run-tool')).toBeEnabled();
});

test('an image dropped on Home offers only image actions, and Convert fills the queue', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles(fixture('image/logo-flat.png'));
  const suggest = page.getByTestId('home-suggestions');
  await expect(suggest.getByRole('button', { name: /Images to PDF/ })).toBeVisible();
  await expect(suggest.getByRole('button', { name: /Merge/ })).toHaveCount(0);
  await suggest.getByRole('button', { name: /Convert it/ }).click();
  await expect(page.getByTestId('queue-row')).toBeVisible();
});

test('favourites and recent tools are remembered locally', async ({ page }) => {
  await page.goto('/pdf/crop');
  await page.locator('#rail').getByRole('button', { name: 'Add Crop PDF to favourites' }).first().click();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Favourites' })).toContainText('Crop PDF');
  await page.goto('/pdf/split');
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Recent' })).toContainText('Split PDF');
});

test('a category opens its page with only that category expanded in the sidebar', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('cat-documents').click();
  await expect(page).toHaveURL(/\/tools\?c=documents$/);
  await expect(page.getByTestId('category-view')).toContainText('Merge PDFs');
  const rail = page.locator('#rail');
  await expect(rail.getByRole('button', { name: 'Documents', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(rail.getByRole('button', { name: 'Images', exact: true })).toHaveAttribute('aria-expanded', 'false');
  // Opening a tool from another category moves the open section with you.
  await page.goto('/qr/generate');
  await expect(rail.getByRole('button', { name: 'Create', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(rail.getByRole('button', { name: 'Documents', exact: true })).toHaveAttribute('aria-expanded', 'false');
});

test('categories split by format: Video & audio > MP4 lists MP4 tools and conversions', async ({ page }) => {
  await page.goto('/tools?c=video-audio');
  const view = page.getByTestId('category-view');
  await expect(view.getByRole('tab', { name: /MP4/ })).toHaveAttribute('aria-selected', 'true');
  await view.getByRole('tab', { name: /MP3/ }).click();
  await expect(page).toHaveURL(/f=mp3$/);
  await expect(view.getByRole('link', { name: 'Trim MP3' })).toBeVisible();
  await expect(view.getByRole('link', { name: 'MP3 to WAV' })).toBeVisible();
  // The sidebar stays short: Video & audio is open with its cross-format tools, no format rows.
  const rail = page.locator('#rail');
  await expect(rail.getByRole('button', { name: 'Video & audio', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(rail.getByRole('link', { name: 'Audio converter' })).toBeVisible();
  await view.getByRole('link', { name: 'MP3 to WAV' }).click();
  await expect(page).toHaveURL(/from=mp3&to=wav/);
});

test('sidebar categories collapse and expand', async ({ page }) => {
  await page.goto('/tools?c=documents');
  const rail = page.locator('#rail');
  const head = rail.getByRole('button', { name: 'Documents', exact: true });
  await expect(rail.getByRole('link', { name: 'Scan a document' })).toBeVisible();
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(rail.getByRole('link', { name: 'Scan a document' })).toBeHidden();
  await head.click();
  await expect(rail.getByRole('link', { name: 'Scan a document' })).toBeVisible();
});
