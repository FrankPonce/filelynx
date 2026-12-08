/**
 * Public content model. Pages are produced only by joining hand-written copy with
 * *published* registry entries, so an unverified conversion can never get a page.
 */
import { EDGES, LIMITS, TOOLS, getEdge, getFormat, isPublished, isToolPublished, type ConversionEdge, type Tool } from '@filelynx/core';
import { CONVERT_COPY } from './convert.js';
import { FORMAT_FACTS } from './formats.js';
import { COMMON_ERRORS, OPTION_DOCS } from './options.js';
import { TOOL_COPY } from './tools.js';
import type { CommonError, ConvertCopy, Faq, FormatFacts, OptionDoc, ToolCopy } from './types.js';

export * from './types.js';
export * from './pillars.js';
export { CONVERT_COPY, FORMAT_FACTS, OPTION_DOCS, COMMON_ERRORS, TOOL_COPY };

export interface ConvertPage extends ConvertCopy {
  slug: string;
  edge: ConversionEdge;
  /** Display labels, e.g. PNG / JPG. */
  fromLabel: string;
  toLabel: string;
  fromFacts?: FormatFacts;
  toFacts?: FormatFacts;
  options: OptionDoc[];
  errors: CommonError[];
  /** Human-readable limits for this route (desktop / phone). */
  limits: string[];
  /** Workspace path + query that opens this route directly. */
  workspacePath: string;
}

export interface ToolPage extends ToolCopy {
  tool: Tool;
}

const MiB = 1024 * 1024;

function errorFamily(edge: ConversionEdge): keyof typeof COMMON_ERRORS {
  switch (edge.adapter) {
    case 'svg-raster':
      return 'svg';
    case 'pdf-render':
      return 'pdf-render';
    case 'pdf-text':
      return 'pdf-text';
    case 'image-pdf':
      return 'image-pdf';
    case 'data':
      return 'data';
    case 'docx-pdf':
      return 'docx';
    case 'sheet':
    case 'docx':
    case 'markup':
    case 'vectorize':
    case 'font':
    case 'archive':
      return edge.adapter;
    default:
      return 'image';
  }
}

export function describeLimits(edge: ConversionEdge): string[] {
  const l = LIMITS[edge.limitsId];
  const one = (d: (typeof l)['desktop']) =>
    [`${Math.round(d.maxInputBytes / MiB)} MB per file`, d.maxMegapixels ? `${d.maxMegapixels} megapixels` : null, d.maxPages ? `${d.maxPages} pages` : null, d.maxRows ? `${d.maxRows.toLocaleString('en-US')} rows` : null]
      .filter(Boolean)
      .join(', ');
  return [`Desktop: ${one(l.desktop)}.`, `Phones and tablets: ${one(l.mobile)}.`];
}

function workspacePathFor(edge: ConversionEdge): string {
  if (edge.action === 'image.to-pdf') return '/images-to-pdf';
  const from = edge.from === 'image' ? '' : `from=${edge.from}&`;
  return `/?${from}to=${edge.to}`;
}

const label = (id: string) => getFormat(id)?.label ?? id.toUpperCase();

export function convertPages(): ConvertPage[] {
  return Object.entries(CONVERT_COPY).flatMap(([slug, copy]) => {
    const edge = getEdge(copy.edgeId);
    if (!edge || !isPublished(edge)) return [];
    const from = slug.split('-to-')[0] === 'jpg' ? 'jpeg' : edge.from === 'image' ? 'jpeg' : edge.from;
    return [
      {
        ...copy,
        slug,
        edge,
        fromLabel: label(from),
        toLabel: label(edge.to),
        ...(FORMAT_FACTS[from] ? { fromFacts: FORMAT_FACTS[from] } : {}),
        ...(FORMAT_FACTS[edge.to] ? { toFacts: FORMAT_FACTS[edge.to] } : {}),
        options: OPTION_DOCS[edge.optionsSchemaId] ?? [],
        errors: COMMON_ERRORS[errorFamily(edge)],
        limits: describeLimits(edge),
        workspacePath: workspacePathFor(edge),
      },
    ];
  });
}

export function getConvertPage(slug: string): ConvertPage | undefined {
  return convertPages().find((p) => p.slug === slug);
}

export function toolPages(): ToolPage[] {
  return TOOLS.filter(isToolPublished).flatMap((tool) => {
    const copy = TOOL_COPY[tool.id];
    return copy ? [{ ...copy, tool }] : [];
  });
}

export function getToolPage(id: string): ToolPage | undefined {
  return toolPages().find((p) => p.tool.id === id);
}

/** Verified edges with an SEO slug but no page yet — reported in the conversion matrix, never published. */
export function unpublishedSlugs(): string[] {
  const pages = new Set(Object.keys(CONVERT_COPY));
  return EDGES.filter((e) => e.seoSlug && isPublished(e) && !pages.has(e.seoSlug)).map((e) => e.seoSlug!);
}

/** Resolve a related link (convert slug or tool id) to a title and public path. */
export function resolveLink(ref: string): { title: string; href: string; route?: { from: string; to: string } } | null {
  const page = getConvertPage(ref);
  if (page) return { title: `${page.fromLabel} to ${page.toLabel}`, href: `/convert/${page.slug}/`, route: { from: page.fromLabel, to: page.toLabel } };
  const tool = toolPages().find((t) => t.tool.id === ref);
  if (tool) return { title: tool.tool.title, href: tool.tool.publicPath };
  return null;
}

export const HOME_FAQ: Faq[] = [
  { q: 'Are my files uploaded?', a: 'No. Every tool on FileLynx today runs in your browser, in a separate workspace at work.filelynx.app that has no ads, analytics or third-party scripts. Files are read into memory, converted and discarded when you close the tab.' },
  { q: 'Is FileLynx free?', a: 'Yes. All current tools are free with no account and no watermark. Paid features would be optional cloud tools that cannot run in a browser; none exist yet.' },
  { q: 'Why does FileLynx only offer some conversions for my file?', a: 'FileLynx reads the real format from the file’s contents and only offers conversions that have passed automated tests with real sample files. It does not rename files or pretend a conversion worked.' },
  { q: 'What are the size limits?', a: 'On desktop, images up to 25 MB and 40 megapixels, PDFs up to 50 MB and 200 pages, and data files up to 25 MB. Phones have lower limits because they have less memory.' },
  { q: 'Does it work offline?', a: 'Once a tool has loaded, conversions do not need the network. A desktop app for large files and offline batches is in development.' },
  { q: 'Who makes FileLynx?', a: 'FileLynx is a Gravital Technologies product, made by Frank Ponce in Turku, Finland. See the About page for more.' },
];
