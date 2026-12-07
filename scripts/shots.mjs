// Captures real screenshots of the workspace for the public site's hero.
// Needs the workspace dev server (pnpm dev:workspace) on WORKSPACE_URL.
// Run: node scripts/shots.mjs   → apps/web/public/shots/workspace-{light,dark}.webp
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(resolve(root, 'packages/test-fixtures/package.json'))('sharp');
const url = process.env.WORKSPACE_URL ?? 'http://localhost:5173/';
const fx = (p) => readFileSync(resolve(root, 'packages/test-fixtures/generated', p));
const outDir = resolve(root, 'apps/web/public/shots');
mkdirSync(outDir, { recursive: true });

// Phone-sized stand-in photos (illustrations, rendered here) so sizes and dimensions are
// realistic. Every result in the screenshot is a real conversion run by the workspace.
async function photo([sky1, sky2, far, near, ground], seed) {
  const W = 4032;
  const H = 3024;
  const ridge = (y, amp, freq, phase) => {
    let d = `M0 ${H}L0 ${y}`;
    for (let x = 0; x <= W; x += 48) d += `L${x} ${(y + Math.sin(x / freq + phase) * amp + Math.sin(x / (freq * 0.37) + phase * 2) * amp * 0.35).toFixed(1)}`;
    return `${d}L${W} ${H}Z`;
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient>
    <radialGradient id="sun" cx="0.68" cy="0.42" r="0.22"><stop offset="0" stop-color="#fff6e0" stop-opacity="0.95"/><stop offset="1" stop-color="#fff6e0" stop-opacity="0"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#s)"/><rect width="${W}" height="${H}" fill="url(#sun)"/>
    <path d="${ridge(H * 0.55, 160, 520, seed)}" fill="${far}"/>
    <path d="${ridge(H * 0.66, 120, 380, seed + 1.7)}" fill="${near}"/>
    <path d="${ridge(H * 0.8, 60, 300, seed + 3.1)}" fill="${ground}"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
}

const files = [
  { name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: await photo(['#7fa6c9', '#f2c9a0', '#6d7f93', '#3f5566', '#22323c'], 0.4), to: /^WebP/ },
  { name: 'IMG_2042.jpg', mimeType: 'image/jpeg', buffer: await photo(['#9fc3d6', '#e8efe9', '#7c9a8a', '#4b6b5a', '#2b4036'], 2.2), to: /^WebP/ },
  { name: 'quarterly-report.pdf', mimeType: 'application/pdf', buffer: fx('pdf/two-pages.pdf'), to: /^(TXT|Text)/ },
  { name: 'customers.csv', mimeType: 'text/csv', buffer: fx('data/sample.csv'), to: /^JSON/ },
];

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
  // The theme ignores the OS setting (white on black by default); light is opted into.
  if (scheme === 'light') await ctx.addInitScript(() => localStorage.setItem('filelynx.theme', 'light'));
  const page = await ctx.newPage();
  await page.goto(url);
  await page.locator('input[type=file]').first().setInputFiles(files.map(({ name, mimeType, buffer }) => ({ name, mimeType, buffer })));
  await page.locator('.queue > li').nth(files.length - 1).waitFor();
  for (const f of files) {
    const select = page.getByLabel(`Output format for ${f.name}`);
    const value = await select.evaluate((el, src) => {
      const re = new RegExp(src);
      return [...el.options].find((o) => re.test(o.textContent.trim()))?.value ?? null;
    }, f.to.source);
    if (!value) throw new Error(`no target matching ${f.to} for ${f.name}`);
    await select.selectOption(value);
  }
  await page.getByTestId('convert-all').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="convert-all"]')?.textContent?.includes('Converting'), null, { timeout: 60_000 });
  await page.waitForTimeout(600);
  if (process.env.SHOTS_DEBUG) await page.screenshot({ path: process.env.SHOTS_DEBUG });
  await page.locator('.queue > li').first().click({ position: { x: 40, y: 20 }, timeout: 5000 });
  await page.mouse.move(0, 899);
  await page.waitForTimeout(500);
  const png = await page.screenshot();
  const out = resolve(outDir, `workspace-${scheme}.webp`);
  await sharp(png).webp({ quality: 84, effort: 6 }).toFile(out);
  console.log('wrote', out);
  await ctx.close();
}
await browser.close();
