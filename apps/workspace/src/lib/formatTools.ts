/**
 * Categories split by file format: pick "Video & audio", then "MP4", and see everything
 * FileLynx can do with an MP4 (compress it, turn it into MP3, WebM, a GIF...).
 *
 * Built from two honest sources only: the sidebar's dedicated tools, and the conversion
 * edges this browser can actually run (targetsFor). Formats with nothing to offer are left out.
 */
import { getFormat } from '@filelynx/core';
import type { RuntimeCapabilities } from '@filelynx/engines-browser';
import { targetsFor } from './runtime';

export interface ToolLink<I> {
  href: string;
  label: string;
  icon: I | null;
  /** 'tool': a dedicated tool; 'convert': turns the file into another format. */
  kind: 'tool' | 'convert';
  /** For conversions, the output format's label (MP3, WebM...). */
  to?: string;
}

export interface FormatTools<I> {
  id: string;
  label: string;
  tools: ToolLink<I>[];
}

/** Formats under each category, most-searched first. */
export const CATEGORY_FORMATS: Record<string, string[]> = {
  documents: ['pdf', 'docx', 'pptx', 'odt', 'epub'],
  images: ['jpeg', 'png', 'heic', 'webp', 'gif', 'svg', 'avif', 'tiff', 'bmp', 'ico', 'psd'],
  'video-audio': ['mp4', 'mov', 'webm', 'mp3', 'wav', 'm4a', 'flac', 'ogg'],
  text: ['txt', 'md', 'html'],
  data: ['csv', 'json', 'xlsx', 'yaml', 'xml', 'tsv', 'toml', 'xls', 'ods'],
  files: ['zip', 'rar', '7z', 'tar', 'tgz', 'gzip', 'ttf', 'otf', 'woff', 'woff2'],
};

const PDF_TOOLS = ['/pdf/merge', '/pdf/split', '/pdf/organize', '/pdf/compress', '/pdf/rotate', '/pdf/crop', '/pdf/page-numbers', '/pdf/sign', '/pdf/watermark', '/pdf/metadata'];
const PHOTO = new Set(['jpeg', 'png', 'webp', 'heic']);
const VIDEO = new Set(['mp4', 'mov', 'webm']);

/** Dedicated tools (sidebar hrefs) that take this format as it is. */
function dedicated(format: string, hasImageTransform: boolean): string[] {
  if (format === 'pdf') return PDF_TOOLS;
  if (format === 'gif') return ['/gif?mode=edit'];
  if (VIDEO.has(format)) return ['/gif?mode=video'];
  const out: string[] = [];
  if (hasImageTransform) out.push('/?preset=compress', '/?preset=resize');
  if (PHOTO.has(format)) out.push('/images-to-pdf', '/scan', '/gif?mode=images', '/qr/read');
  return out;
}

export function formatsFor<I>(
  categoryId: string,
  nav: ReadonlyArray<{ href: string; label: string; icon: I }>,
  runtime: RuntimeCapabilities | null,
  icons: { convert: I; compress: I; trim: I },
): FormatTools<I>[] {
  const byHref = new Map(nav.map((n) => [n.href, n]));
  const out: FormatTools<I>[] = [];
  for (const id of CATEGORY_FORMATS[categoryId] ?? []) {
    const fmt = getFormat(id);
    if (!fmt) continue;
    const direct = targetsFor(id, runtime).filter((t) => t.edges.length === 1);
    const hasImageTransform = direct.some((t) => t.final.action === 'image.transform');
    const tools: ToolLink<I>[] = [];
    for (const href of dedicated(id, hasImageTransform)) {
      const n = byHref.get(href);
      if (n) tools.push({ href, label: n.label, icon: n.icon, kind: 'tool' });
    }
    for (const t of direct) {
      const href = `/?from=${id}&to=${t.to}`;
      const to = getFormat(t.to)?.label ?? t.to;
      if (t.final.action === 'image.transform') continue; // covered by Compress and Resize
      if (t.to === id) {
        // Same format: what the step does, in plain words.
        const audio = fmt.category === 'audio';
        const label = t.final.action === 'data.format' ? `Format ${fmt.label}` : audio ? `Trim ${fmt.label}` : `Compress ${fmt.label}`;
        tools.push({ href, label, icon: byHref.get(href)?.icon ?? (audio ? icons.trim : icons.compress), kind: 'tool' });
        continue;
      }
      const label = t.final.action === 'pdf.to-text' && t.to === 'txt' ? `${fmt.label} to text` : t.final.action === 'image.vectorize' ? `${fmt.label} to ${to} (trace)` : `${fmt.label} to ${to}`;
      tools.push({ href, label, icon: icons.convert, kind: 'convert', to });
    }
    if (tools.length) out.push({ id, label: fmt.label, tools });
  }
  return out;
}

/** The format a route is about, when it names one (?from=mp4) or only one format offers it. */
export function formatOfRoute<I>(formats: FormatTools<I>[], current: string, from: string | null): string | null {
  if (from && formats.some((f) => f.id === from)) return from;
  const hits = formats.filter((f) => f.tools.some((t) => t.href === current));
  return hits.length === 1 ? hits[0]!.id : null;
}
