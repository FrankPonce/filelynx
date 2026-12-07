/**
 * Raster → SVG tracing with VTracer (visioncortex, MIT) compiled to WebAssembly.
 * Classic computer-vision path tracing on the CPU — no machine learning, no network.
 */
import { ConversionError, VectorizeOptionsSchema, outputName, type VectorizeOptions } from '@filelynx/core';
import { decodeImage } from './raster.js';
import type { AdapterFn } from './types.js';
import { throwIfAborted } from './types.js';

/** Tracing time grows with pixel count; beyond this the image is scaled down first. */
export const VECTORIZE_MAX_SIDE = 2000;

type VtracerConfig = {
  binary: boolean;
  mode: 'spline' | 'polygon' | 'pixel';
  hierarchical: 'stacked' | 'cutout';
  cornerThreshold: number;
  lengthThreshold: number;
  maxIterations: number;
  spliceThreshold: number;
  filterSpeckle: number;
  colorPrecision: number;
  layerDifference: number;
  pathPrecision: number;
};

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * VTracer's presets, with detail mapped onto speckle filtering and colour layering.
 * vtracer-wasm hands these straight to VTracer's *converter* config, whose units differ
 * from the documented CLI: angles are radians, colour precision is bits *lost* (8 − precision)
 * and speckle size is an area (side²). Verified by tracing a known logo in the unit tests.
 */
export function vtracerConfig(o: VectorizeOptions): VtracerConfig {
  const i = o.detail - 1; // detail 1 (simplest) … 5 (most detailed)
  const speckle = [16, 10, 4, 2, 1][i]!;
  const precision = [5, 6, 7, 8, 8][i]!;
  const layer = [48, 32, 16, 10, 6][i]!;
  const cfg = (s: number, p: number, l: number, corner: number): VtracerConfig => ({
    binary: false,
    mode: 'spline',
    hierarchical: 'stacked',
    cornerThreshold: rad(corner),
    lengthThreshold: 4,
    maxIterations: 10,
    spliceThreshold: rad(45),
    filterSpeckle: s * s,
    colorPrecision: 8 - p,
    layerDifference: l,
    pathPrecision: 2,
  });
  if (o.preset === 'photo') return cfg(speckle + 6, precision, layer + 16, 180);
  if (o.preset === 'logo') return { ...cfg(speckle, 8, 16, 60), binary: true };
  return cfg(speckle, precision, layer, 60);
}

type Vtracer = { to_svg(pixels: Uint8Array, width: number, height: number, config: VtracerConfig): string };
let ready: Promise<Vtracer> | null = null;

async function loadVtracer(): Promise<Vtracer> {
  ready ??= (async () => {
    const mod = await import('vtracer-wasm');
    const url = (await import('vtracer-wasm/vtracer.wasm?url')).default;
    await mod.default({ module_or_path: url });
    return mod as unknown as Vtracer;
  })();
  return ready;
}

export function traceSvg(vt: Vtracer, rgba: Uint8Array, width: number, height: number, o: VectorizeOptions): string {
  const svg = vt.to_svg(rgba, width, height, vtracerConfig(o));
  if (!/^<\?xml|^<svg/.test(svg.trimStart())) throw new ConversionError('internal', 'Tracing produced no SVG.');
  return svg;
}

export const vectorizeAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const o = VectorizeOptionsSchema.parse(options);
  ctx.progress(null, 'Decoding');
  const src = await decodeImage(input, ctx);
  try {
    const scale = Math.min(1, VECTORIZE_MAX_SIDE / Math.max(src.width, src.height));
    const width = Math.max(1, Math.round(src.width * scale));
    const height = Math.max(1, Math.round(src.height * scale));
    if (scale < 1) ctx.warn(`The image was scaled to ${width} × ${height} before tracing; SVG output is resolution-independent anyway.`);
    const canvas = new OffscreenCanvas(width, height);
    const c = canvas.getContext('2d');
    if (!c) throw new ConversionError('resource_limit', 'Could not allocate a drawing surface.');
    if (o.preset === 'logo') {
      // Binary tracing reads luminance; transparent areas should count as background (white).
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, width, height);
    }
    c.drawImage(src.source, 0, 0, width, height);
    const data = c.getImageData(0, 0, width, height).data;
    throwIfAborted(ctx.signal);
    ctx.progress(null, 'Loading the tracer');
    const vt = await loadVtracer();
    ctx.progress(null, 'Tracing shapes');
    const svg = traceSvg(vt, new Uint8Array(data.buffer), width, height, o);
    const paths = (svg.match(/<path\b/g) ?? []).length;
    if (paths > 20_000) ctx.warn(`The SVG has ${paths.toLocaleString('en')} shapes. Lower the detail for a lighter file.`);
    return [{ name: outputName(input.name, 'svg'), formatId: 'svg', mime: 'image/svg+xml', bytes: new TextEncoder().encode(svg), width, height }];
  } finally {
    src.close();
  }
};
