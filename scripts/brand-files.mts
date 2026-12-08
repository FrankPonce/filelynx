// Writes the standalone brand files (packages/ui/brand) and favicons from logo.ts.
// Run: node --experimental-strip-types scripts/brand-files.mts
import { writeFileSync, copyFileSync } from 'node:fs';
import { faviconSvg, lockupSvg, markSvg } from '../packages/ui/src/logo.ts';
const dir = 'packages/ui/brand/';
writeFileSync(dir + 'filelynx-mark.svg', markSvg('#000000'));
writeFileSync(dir + 'filelynx-mark-white.svg', markSvg('#ffffff'));
writeFileSync(dir + 'filelynx-lockup.svg', lockupSvg('#000000'));
writeFileSync(dir + 'filelynx-lockup-white.svg', lockupSvg('#ffffff'));
writeFileSync(dir + 'favicon.svg', faviconSvg());
// Fixed black on transparent, for the raster favicons (scripts/brand-icons.mjs).
writeFileSync(dir + 'favicon-black.svg', faviconSvg('#000000'));
for (const app of ['apps/web/public/favicon.svg', 'apps/workspace/public/favicon.svg']) copyFileSync(dir + 'favicon.svg', app);
console.log('brand files written');
