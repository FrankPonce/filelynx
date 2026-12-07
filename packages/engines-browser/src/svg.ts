/**
 * SVG -> raster, main thread. Defence in depth:
 *  1. Sanitise with an allowlist-minded DOM walk (no scripts, event handlers,
 *     foreignObject, external references or CSS imports).
 *  2. Render through an <img> from a Blob URL — the browser's "SVG as image"
 *     mode never runs scripts and never fetches external resources.
 */
import {
  ConversionError,
  SvgRasterOptionsSchema,
  canonicalExtension,
  canonicalMime,
  getLimits,
  outputName,
} from '@filelynx/core';
import { encodeCanvas } from './raster.js';
import type { AdapterFn } from './types.js';
import { throwIfAborted } from './types.js';

const FORBIDDEN_ELEMENTS = new Set([
  'script', 'foreignobject', 'iframe', 'embed', 'object', 'audio', 'video', 'canvas', 'handler', 'listener', 'set',
]);
const SAFE_DATA_IMAGE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;

export interface SanitizeReport {
  svg: string;
  removedElements: number;
  removedAttributes: number;
  width: number;
  height: number;
}

function parseLength(value: string | null): number | null {
  if (!value) return null;
  const m = /^\s*([\d.]+)\s*(px)?\s*$/.exec(value);
  return m ? Number(m[1]) : null;
}

export function sanitizeSvg(source: string): SanitizeReport {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) {
    throw new ConversionError('corrupt_input', 'This SVG could not be parsed.', 'Check that the file is complete, well-formed SVG.');
  }
  let removedElements = 0;
  let removedAttributes = 0;
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const name = child.localName.toLowerCase();
      if (FORBIDDEN_ELEMENTS.has(name)) {
        child.remove();
        removedElements++;
        continue;
      }
      walk(child);
    }
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      const v = attr.value.trim();
      const isHref = n === 'href' || n === 'xlink:href' || n.endsWith(':href');
      const externalUrl = /url\(\s*['"]?\s*(?!#)/i.test(v);
      if (
        n.startsWith('on') ||
        (isHref && !v.startsWith('#') && !SAFE_DATA_IMAGE.test(v)) ||
        (n === 'style' && (externalUrl || /@import|expression\(/i.test(v))) ||
        (n !== 'style' && externalUrl)
      ) {
        el.removeAttribute(attr.name);
        removedAttributes++;
      }
    }
    if (el.localName.toLowerCase() === 'style' && el.textContent) {
      const css = el.textContent;
      const cleaned = css.replace(/@import[^;]+;?/gi, '').replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none');
      if (cleaned !== css) {
        el.textContent = cleaned;
        removedAttributes++;
      }
    }
  };
  walk(root);
  for (const attr of Array.from(root.attributes)) {
    if (attr.name.toLowerCase().startsWith('on')) {
      root.removeAttribute(attr.name);
      removedAttributes++;
    }
  }

  // Intrinsic size: width/height attributes, else viewBox, else 300x150 (browser default).
  let width = parseLength(root.getAttribute('width'));
  let height = parseLength(root.getAttribute('height'));
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if ((!width || !height) && vb && vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0) {
    if (!width && !height) {
      width = vb[2]!;
      height = vb[3]!;
    } else if (width) height = (width * vb[3]!) / vb[2]!;
    else if (height) width = (height * vb[2]!) / vb[3]!;
  }
  width ||= 300;
  height ||= 150;
  // Explicit size so the <img> rasterises at a definite aspect ratio.
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return { svg: new XMLSerializer().serializeToString(root), removedElements, removedAttributes, width, height };
}

async function loadImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  const done = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new ConversionError('corrupt_input', 'The SVG could not be rendered.'));
    signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
  });
  img.src = url;
  await done;
  return img;
}

export const svgRasterAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const input = inputs[0];
  if (!input) throw new ConversionError('invalid_options', 'No input file.');
  const o = SvgRasterOptionsSchema.parse(options);
  const limit = getLimits('image', 'desktop').maxInputBytes;
  if (input.bytes.length > limit) throw new ConversionError('file_too_large', 'This SVG is too large to render in the browser.');
  const text = new TextDecoder().decode(input.bytes);
  const report = sanitizeSvg(text);
  if (report.removedElements || report.removedAttributes) {
    ctx.warn(`For safety, ${report.removedElements} element(s) and ${report.removedAttributes} attribute(s) with scripts or external references were removed before rendering.`);
  }
  const width = o.width;
  const height = Math.max(1, Math.round((o.width * report.height) / report.width));
  if (width * height > (getLimits('image', 'desktop').maxMegapixels ?? 40) * 1e6) {
    throw new ConversionError('file_too_large', 'That output size is too large. Choose a smaller width.');
  }
  const url = URL.createObjectURL(new Blob([report.svg], { type: 'image/svg+xml' }));
  try {
    const img = await loadImage(url, ctx.signal);
    throwIfAborted(ctx.signal);
    const canvas = new OffscreenCanvas(width, height);
    const c = canvas.getContext('2d');
    if (!c) throw new ConversionError('resource_limit', 'Could not allocate a canvas.');
    const bg = edge.to === 'jpeg' ? (o.background === 'transparent' ? '#ffffff' : o.background) : o.background;
    if (bg !== 'transparent') {
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
    }
    c.drawImage(img, 0, 0, width, height);
    const bytes = await encodeCanvas(canvas, edge.to, o.quality);
    return [
      {
        name: outputName(input.name, canonicalExtension(edge.to)),
        formatId: edge.to,
        mime: canonicalMime(edge.to),
        bytes,
        width,
        height,
      },
    ];
  } finally {
    URL.revokeObjectURL(url);
  }
};
