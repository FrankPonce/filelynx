// Traces brand artwork (white on black rasters) into SVG paths with VTracer, the same
// engine FileLynx uses for PNG → SVG. Writes packages/ui/src/brand-paths.ts.
//   node scripts/trace-brand.mjs <logo.webp> <loader.gif>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'packages/engines-browser/package.json'));
const sharp = createRequire(join(root, 'package.json'))('sharp');
const vt = await import(pathToFileURL(require.resolve('vtracer-wasm')).href);
vt.initSync({ module: readFileSync(join(dirname(require.resolve('vtracer-wasm/package.json')), 'vtracer.wasm')) });

const [logoPath, gifPath] = process.argv.slice(2);
const rad = (d) => (d * Math.PI) / 180;
// Converter units (see packages/engines-browser/src/vectorize.ts): radians, bits lost, speckle area.
const config = (mode) => ({ binary: true, mode, hierarchical: 'stacked', cornerThreshold: rad(50), lengthThreshold: 3, maxIterations: 10, spliceThreshold: rad(45), filterSpeckle: 36, colorPrecision: 0, layerDifference: 16, pathPrecision: 1 });

/** Trace white-on-black artwork: invert so the shapes are dark, trace, keep path data only. */
async function trace(input, region, mode = 'spline') {
  let img = sharp(input).flatten({ background: '#000' }).greyscale();
  if (region) img = img.extract(region);
  const { data: grey, info } = await img.negate({ alpha: false }).threshold(128).raw().toBuffer({ resolveWithObject: true });
  // Expand 1-channel greyscale to the RGBA layout VTracer expects.
  const data = new Uint8Array(info.width * info.height * 4);
  for (let p = 0; p < info.width * info.height; p++) {
    const v = grey[p * info.channels];
    data.set([v, v, v, 255], p * 4);
  }
  const svg = vt.to_svg(data, info.width, info.height, config(mode));
  const paths = [...svg.matchAll(/<path d="([^"]+)"[^>]*?(?:transform="translate\(([-\d.]+),([-\d.]+)\)")?\s*\/>/g)]
    .map((m) => ({ d: m[1], tx: Number(m[2] ?? 0), ty: Number(m[3] ?? 0) }));
  // VTracer emits paths relative to a translate(); bake the offset into absolute coordinates.
  const abs = paths.map(({ d, tx, ty }) => bake(d, tx, ty));
  return { width: info.width, height: info.height, d: abs.join(' ') };
}

function bake(d, tx, ty) {
  let i = 0;
  return d.replace(/-?\d*\.?\d+/g, (n) => {
    const v = Number(n) + (i++ % 2 === 0 ? tx : ty);
    return String(Math.round(v * 10) / 10);
  });
}

/** Columns that contain any light pixel, grouped into runs: the mark and the wordmark. */
async function bounds(input) {
  const { data, info } = await sharp(input).flatten({ background: '#000' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const cols = [];
  for (let x = 0; x < info.width; x++) {
    let on = false;
    for (let y = 0; y < info.height && !on; y++) on = data[y * info.width + x] > 128;
    cols.push(on);
  }
  const runs = [];
  for (let x = 0; x < cols.length; x++) {
    if (cols[x] && (x === 0 || !cols[x - 1])) runs.push({ start: x, end: x });
    if (cols[x]) runs[runs.length - 1].end = x;
  }
  let top = info.height;
  let bottom = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[y * info.width + x] > 128) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return { runs: runs.filter((r) => r.end - r.start > 20), top, bottom, width: info.width };
}

const b = await bounds(logoPath);
const pad = 2;
const mark = b.runs[0];
const word = { start: b.runs[1].start, end: b.runs[b.runs.length - 1].end };
const h = b.bottom - b.top + 1 + pad * 2;
const markRegion = { left: mark.start - pad, top: b.top - pad, width: mark.end - mark.start + 1 + pad * 2, height: h };
const wordRegion = { left: word.start - pad, top: b.top - pad, width: word.end - word.start + 1 + pad * 2, height: h };
const markSvg = await trace(logoPath, markRegion, 'polygon');
const wordSvg = await trace(logoPath, wordRegion, 'polygon');
const gap = wordRegion.left - (markRegion.left + markRegion.width);

// Loader frames: polygon mode keeps them small; each frame is one compound path.
const meta = await sharp(gifPath, { animated: true }).metadata();
const frames = [];
for (let i = 0; i < meta.pages; i++) frames.push((await trace(await sharp(gifPath, { page: i }).png().toBuffer(), null, 'polygon')).d);

const out = `/**
 * Brand artwork traced from the founder's raster originals with VTracer
 * (scripts/trace-brand.mjs). Do not edit by hand — re-run the script.
 */

/** The lynx-in-a-document mark. */
export const MARK_VIEWBOX = '0 0 ${markSvg.width} ${markSvg.height}';
export const MARK_D = ${JSON.stringify(markSvg.d)};

/** "FILE / LYNX" wordmark, positioned to sit right of the mark. */
export const WORDMARK_D = ${JSON.stringify(wordSvg.d)};
export const WORDMARK_OFFSET_X = ${markSvg.width + gap};
export const LOCKUP_VIEWBOX = '0 0 ${markSvg.width + gap + wordSvg.width} ${markSvg.height}';

/** Loader: the lynx leaps out of one document into another. ${frames.length} frames, ${meta.delay?.[0] ?? 160} ms each. */
export const LOADER_VIEWBOX = '0 0 ${meta.width} ${meta.pageHeight}';
export const LOADER_FRAME_MS = ${meta.delay?.[0] ?? 160};
export const LOADER_FRAMES: readonly string[] = ${JSON.stringify(frames, null, 2)};
`;
writeFileSync(join(root, 'packages/ui/src/brand-paths.ts'), out);
console.log(`mark ${markSvg.width}×${markSvg.height} (${markSvg.d.length} chars), wordmark ${wordSvg.width}×${wordSvg.height} (${wordSvg.d.length}), loader ${frames.length} frames (${frames.reduce((n, f) => n + f.length, 0)} chars)`);
