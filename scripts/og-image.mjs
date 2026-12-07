// Renders apps/web/public/og/default.png (1200×630) from the brand lockup.
// Run: node scripts/og-image.mjs  — sharp is a build-only dev dependency of test-fixtures.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(root, 'packages/test-fixtures/package.json'));
const sharp = require('sharp');

const lockup = readFileSync(resolve(root, 'packages/ui/brand/filelynx-lockup-white.svg'), 'utf8');
const viewBox = /viewBox="([^"]+)"/.exec(lockup)[1].split(/\s+/).map(Number);
const inner = lockup.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

const W = 1200;
const H = 630;
const scale = 300 / viewBox[2];
const grid = [];
for (let x = 0; x <= W; x += 48) grid.push(`<path d="M${x} 0V${H}" />`);
for (let y = 0; y <= H; y += 48) grid.push(`<path d="M0 ${y}H${W}" />`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="fade" cx="0.3" cy="0.35" r="0.8">
      <stop offset="0" stop-color="#000000" stop-opacity="0" />
      <stop offset="1" stop-color="#000000" stop-opacity="1" />
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#000000" />
  <g transform="translate(96 96) scale(${scale})">${inner}</g>
  <text fill="#ffffff" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="64" font-weight="900" letter-spacing="-0.5"><tspan x="96" y="380">CONVERT.</tspan><tspan x="96" y="448">ANYTHING.</tspan></text>
  <text x="96" y="506" fill="#a3a3a3" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="28">Images, documents, spreadsheets and fonts, converted on your device. Nothing uploaded.</text>
  <text x="96" y="566" fill="#8a8a8a" font-family="Consolas, Menlo, monospace" font-size="20" letter-spacing="1.2">FILELYNX.APP</text>
</svg>`;

const out = resolve(root, 'apps/web/public/og/default.png');
mkdirSync(dirname(out), { recursive: true });
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out);
console.log('wrote', out);
