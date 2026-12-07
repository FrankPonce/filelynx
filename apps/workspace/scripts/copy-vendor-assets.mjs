/**
 * Copies PDF.js runtime data (standard fonts, CMaps, WASM decoders) into
 * public/vendor/pdfjs so they are served from the workspace origin itself —
 * never from a CDN. Re-run on install/upgrade; the folder is git-ignored.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'engines-browser', 'package.json'));
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor', 'pdfjs');
if (existsSync(target)) rmSync(target, { recursive: true });
mkdirSync(target, { recursive: true });
for (const dir of ['standard_fonts', 'cmaps', 'wasm']) {
  const src = join(pdfjsRoot, dir);
  if (existsSync(src)) cpSync(src, join(target, dir), { recursive: true });
}
console.log('PDF.js assets copied to', target);

// WOFF2 (Google woff2 → WebAssembly, packaged by fonteditor-core, MIT).
const fontEditorRoot = dirname(dirname(require.resolve('fonteditor-core'))); // lib/main.js → package root
const woff2Target = join(dirname(target), 'woff2');
mkdirSync(woff2Target, { recursive: true });
cpSync(join(fontEditorRoot, 'woff2', 'woff2.wasm'), join(woff2Target, 'woff2.wasm'));
console.log('WOFF2 wasm copied to', woff2Target);
