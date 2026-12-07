// Post-build: write a Markdown version of every public page next to its HTML (index.md),
// and llms-full.txt from the same output, so HTML, Markdown and llms-full never disagree.
// Agents get Markdown by appending index.md to a URL, from <link rel="alternate">, or by
// sending Accept: text/markdown to the pages listed in public/_routes.json.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const ORIGIN = 'https://filelynx.app';
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const pages = walk(dist).filter((f) => f.endsWith('index.html'));

const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
td.use(gfm);
// Decoration and controls carry no content for a reader: drop them.
td.remove(['script', 'style', 'noscript', 'svg', 'canvas', 'button', 'form', 'select', 'input', 'template', 'iframe', 'nav']);
td.remove((node) => node.nodeType === 1 && (node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('hidden') || node.classList?.contains('sr-only')));
td.addRule('absolute-links', {
  filter: (node) => node.nodeName === 'A' && node.getAttribute('href'),
  replacement: (content, node) => {
    const text = content.trim();
    if (!text) return '';
    const href = new URL(node.getAttribute('href'), ORIGIN).href;
    return `[${text}](${href})`;
  },
});
// Definition lists (the facts box on tool pages) as "**Label:** value" lines.
td.addRule('dt', { filter: 'dt', replacement: (content) => `\n**${content.trim()}:** ` });
td.addRule('dd', { filter: 'dd', replacement: (content) => `${content.trim()}\n` });
td.addRule('images', { filter: 'img', replacement: (_c, node) => (node.getAttribute('alt') ? `![${node.getAttribute('alt')}](${new URL(node.getAttribute('src'), ORIGIN).href})` : '') });

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const full = [];
let count = 0;
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  if (/<meta name="robots" content="noindex"/.test(html)) continue;
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1];
  if (!main) continue;
  const title = decode(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? 'FileLynx');
  const description = decode(/<meta name="description" content="([^"]*)"/i.exec(html)?.[1] ?? '');
  const rel = relative(dist, dirname(file)).replace(/\\/g, '/');
  const url = `${ORIGIN}/${rel ? `${rel}/` : ''}`;
  const body = td
    .turndown(main)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const md = `${/^# /m.test(body) ? '' : `# ${title}\n\n`}${body}\n\n---\n\n${description ? `${description}\n\n` : ''}Source: ${url}\n`;
  writeFileSync(join(dirname(file), 'index.md'), md);
  full.push(md);
  count++;
}

const head = readFileSync(join(dist, 'llms.txt'), 'utf8').split('\n## ')[0].trim();
writeFileSync(join(dist, 'llms-full.txt'), `${head}\n\nThe full text of every public FileLynx page, generated from the same build as the site.\n\n${full.join('\n\n')}`);
console.log(`markdown: ${count} pages → index.md, llms-full.txt (${Math.round(full.join('').length / 1024)} KB)`);
