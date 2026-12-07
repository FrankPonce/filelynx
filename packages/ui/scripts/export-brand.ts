/** Writes the brand SVGs to packages/ui/brand/ for design review and app icons. */
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faviconSvg, lockupSvg, markSvg } from '../src/logo.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'brand');
writeFileSync(join(out, 'filelynx-mark.svg'), markSvg('#0b0d10') + '\n');
writeFileSync(join(out, 'filelynx-mark-white.svg'), markSvg('#f2f4f7') + '\n');
writeFileSync(join(out, 'filelynx-lockup.svg'), lockupSvg('#0b0d10') + '\n');
writeFileSync(join(out, 'filelynx-lockup-white.svg'), lockupSvg('#f2f4f7') + '\n');
writeFileSync(join(out, 'favicon.svg'), faviconSvg() + '\n');
console.log('brand assets written to', out);
