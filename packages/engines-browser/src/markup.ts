/**
 * Markup engine: Markdown → HTML (marked, MIT), HTML → Markdown (turndown + GFM tables, MIT),
 * HTML → plain text. HTML parsing uses the browser's inert DOMParser (no scripts run,
 * nothing loads), so the HTML edges run on the main thread.
 */
import { ConversionError, HtmlMdOptionsSchema, MdHtmlOptionsSchema, getLimits, outputName } from '@filelynx/core';
import { marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from '@joplin/turndown-plugin-gfm';
import { decodeText } from './data.js';
import type { AdapterFn } from './types.js';

const MIME: Record<string, string> = { html: 'text/html', md: 'text/markdown', txt: 'text/plain' };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** A complete, readable HTML document around a fragment. No scripts, no external resources. */
export function htmlDocument(fragment: string, title: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title.trim() || 'Document')}</title>
<style>
body { max-width: 46rem; margin: 3rem auto; padding: 0 1.25rem; font: 16px/1.6 system-ui, sans-serif; color: #111; }
table { border-collapse: collapse; } th, td { border: 1px solid #ccc; padding: .35rem .6rem; text-align: left; }
img { max-width: 100%; height: auto; } pre { overflow-x: auto; background: #f4f4f4; padding: .75rem; } code { font-family: ui-monospace, monospace; }
</style>
</head>
<body>
${fragment.trim()}
</body>
</html>
`;
}

export function markdownToHtml(md: string, fullDocument = true): string {
  const fragment = marked.parse(md, { gfm: true, async: false }) as string;
  if (!fullDocument) return fragment;
  const title = /^#\s+(.+)$/m.exec(md)?.[1] ?? 'Document';
  return htmlDocument(fragment, title);
}

/** A table with no <th> (as Word writes them) uses its first row as the header, so GFM gets a real header row. */
function promoteHeaderRows(html: string): string {
  return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (table) => {
    if (/<th\b/i.test(table)) return table;
    return table.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/i, (row) => row.replace(/<td\b/gi, '<th').replace(/<\/td>/gi, '</th>'));
  });
}

export function htmlToMarkdown(html: string, opts: { headingStyle?: 'atx' | 'setext' } = {}): string {
  const td = new TurndownService({
    headingStyle: opts.headingStyle ?? 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });
  td.use(gfm);
  // One space after the marker ("- item"), not turndown's default padding to four columns.
  td.addRule('compactListItem', {
    filter: 'li',
    replacement(content, node) {
      const parent = node.parentNode as Element | null;
      const ordered = parent?.nodeName === 'OL';
      const index = ordered && parent ? Array.prototype.indexOf.call(parent.children, node) + Number(parent.getAttribute('start') ?? 1) : 0;
      const marker = ordered ? `${index}. ` : '- ';
      const body = content.replace(/^\n+/, '').replace(/\n+$/, '\n').replace(/\n(?=.)/g, `\n${' '.repeat(marker.length)}`);
      return marker + body + (node.nextSibling && !body.endsWith('\n') ? '\n' : '');
    },
  });
  td.remove(['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'form', 'button', 'select', 'textarea', 'input', 'head', 'title', 'meta', 'link', 'template', 'canvas']);
  td.remove((node) => node.nodeName.toLowerCase() === 'svg');
  return td.turndown(promoteHeaderRows(html)).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'TR', 'BLOCKQUOTE', 'PRE', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'HR', 'ADDRESS', 'DETAILS', 'SUMMARY']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'IFRAME', 'OBJECT', 'SVG', 'CANVAS']);

/** Visible text in reading order: blocks on their own lines, list items marked, table cells tab-separated. */
export function htmlToText(html: string, parse: (html: string) => Document): string {
  const doc = parse(html);
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      out.push((node.textContent ?? '').replace(/\s+/g, ' '));
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') return void out.push('\n');
    const block = BLOCK.has(tag);
    if (block) out.push('\n');
    if (tag === 'LI') out.push('- ');
    for (const child of Array.from(el.childNodes)) {
      walk(child);
      if ((child as Element).tagName?.toUpperCase() === 'TD' || (child as Element).tagName?.toUpperCase() === 'TH') out.push('\t');
    }
    if (block) out.push('\n');
  };
  walk(doc.body ?? doc.documentElement);
  return (
    out
      .join('')
      .split('\n')
      .map((l) => l.replace(/[ \t]+$/g, '').replace(/^ +/, ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n'
  );
}

export const markupAdapter: AdapterFn = async (edge, inputs, options, ctx) => {
  const file = inputs[0];
  if (!file) throw new ConversionError('invalid_options', 'No input file.');
  const limit = getLimits('data', 'desktop').maxInputBytes;
  if (file.bytes.length > limit) throw new ConversionError('file_too_large', `Text documents are limited to ${limit / 1048576} MB in the browser.`);
  const { text, warnings } = decodeText(file.bytes);
  warnings.forEach((w) => ctx.warn(w));
  ctx.progress(null, 'Converting');
  let out: string;
  const key = `${edge.from}>${edge.to}`;
  if (key === 'md>html') {
    out = markdownToHtml(text, MdHtmlOptionsSchema.parse(options).fullDocument);
  } else if (key === 'html>md') {
    if (/<script\b/i.test(text)) ctx.warn('Scripts and styles in the HTML were removed.');
    out = htmlToMarkdown(text, HtmlMdOptionsSchema.parse(options));
  } else if (key === 'html>txt') {
    if (typeof DOMParser === 'undefined') throw new ConversionError('unsupported_format', 'HTML parsing is not available here.');
    out = htmlToText(text, (h) => new DOMParser().parseFromString(h, 'text/html'));
  } else {
    throw new ConversionError('unsupported_format', `No conversion from ${edge.from} to ${edge.to}.`);
  }
  if (!out.trim()) throw new ConversionError('corrupt_input', 'No content was found to convert.');
  return [{ name: outputName(file.name, edge.to), formatId: edge.to, mime: MIME[edge.to] ?? 'text/plain', bytes: new TextEncoder().encode(out) }];
};
