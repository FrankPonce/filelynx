import { EDGES, TOOLS, getFormat, isPublished, isToolPublished } from '@filelynx/core';

/** Raster formats a generic "image" edge (e.g. images → PDF) actually starts from. */
export const RASTER_SOURCES = ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff'];

/**
 * Headline numbers, computed from the registry at build time so they can never drift
 * from what the converter does. A "conversion" is a tested format-to-format pair:
 * same-format transforms and the QR reader (which reads codes, not converts) are excluded.
 */
export function siteStats(): { conversions: number; formats: number; tools: number } {
  const pairs = new Set<string>();
  const formats = new Set<string>();
  for (const e of EDGES) {
    if (!isPublished(e) || e.adapter === 'qr-decode') continue;
    for (const from of e.from === 'image' ? RASTER_SOURCES : [e.from]) {
      if (from === e.to || !getFormat(from) || !getFormat(e.to)) continue;
      pairs.add(`${from}>${e.to}`);
      formats.add(from).add(e.to);
    }
  }
  return { conversions: pairs.size, formats: formats.size, tools: TOOLS.filter(isToolPublished).length };
}
