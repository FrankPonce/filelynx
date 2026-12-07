import { EDGES, getFormat, isPublished } from '@filelynx/core';
import { convertPages } from '@filelynx/content';

/** Direct, published format changes: source format -> target formats. Used by the route picker and matrix. */
export function routeMap(): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};
  for (const e of EDGES) {
    if (!isPublished(e) || e.from === e.to) continue;
    if (!['convert', 'data.convert', 'pdf.to-image', 'pdf.to-text', 'image.to-pdf'].includes(e.action)) continue;
    const sources = e.from === 'image' ? ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff'] : [e.from];
    for (const s of sources) (map[s] ??= new Set()).add(e.to);
  }
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, [...v]]));
}

export const PICKER_ORDER = ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'svg', 'pdf', 'csv', 'tsv', 'json', 'yaml'];
export const TARGET_ORDER = ['jpeg', 'png', 'webp', 'avif', 'pdf', 'txt', 'json', 'csv', 'tsv', 'yaml'];

export const fmtLabel = (id: string) => getFormat(id)?.label ?? id.toUpperCase();

/** "png>jpeg" -> /convert/png-to-jpg/ for pairs that have a page. */
export function pageMap(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of convertPages()) {
    const from = p.edge.from === 'image' ? 'jpeg' : p.edge.from;
    out[`${from}>${p.edge.to}`] = `/convert/${p.slug}/`;
    if (p.edge.action === 'image.to-pdf') out['png>pdf'] = `/convert/${p.slug}/`;
  }
  return out;
}
