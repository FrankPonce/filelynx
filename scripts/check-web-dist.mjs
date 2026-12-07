// Audits the built public site (apps/web/dist).
//   node scripts/check-web-dist.mjs            CSP / privacy invariants (CI)
//   node scripts/check-web-dist.mjs --release  also fails on founder placeholders
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps/web/dist');
const release = process.argv.includes('--release');
const workspaceOrigin = process.env.PUBLIC_WORKSPACE_ORIGIN ?? 'https://work.filelynx.app';

if (!existsSync(dist)) {
  console.error('apps/web/dist not found — run `pnpm --filter @filelynx/web build` first.');
  process.exit(2);
}

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const files = walk(dist);
const html = files.filter((f) => f.endsWith('.html'));
const problems = [];
const todos = [];
const fail = (file, msg) => problems.push(`${relative(dist, file)}: ${msg}`);

for (const file of html) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    const isData = /type=["']?application\/ld\+json/i.test(attrs);
    const srcAttr = /\ssrc=["']([^"']+)/i.exec(attrs)?.[1];
    if (isData) continue;
    if (!srcAttr) fail(file, 'inline <script> (blocked by script-src \'self\')');
    else if (/^(https?:)?\/\//i.test(srcAttr)) fail(file, `third-party script ${srcAttr}`);
  }
  if (/<style[\s>]/i.test(src)) fail(file, 'inline <style> (blocked by style-src \'self\')');
  if (/\sstyle=["']/i.test(src)) fail(file, 'style="" attribute (blocked by style-src \'self\')');
  for (const m of src.matchAll(/<link\b[^>]*href=["']((?:https?:)?\/\/[^"']+)["'][^>]*>/gi)) {
    if (!/rel=["']?canonical/i.test(m[0])) fail(file, `external <link> ${m[1]}`);
  }
  for (const m of src.matchAll(/<(img|iframe|source|video|audio)\b[^>]*src=["']((?:https?:)?\/\/[^"']+)/gi)) fail(file, `external <${m[1]}> ${m[2]}`);
  if (/<input[^>]*type=["']?file/i.test(src)) fail(file, 'file input on the public origin');
  for (const m of src.matchAll(/<form\b[^>]*action=["']([^"']+)/gi)) {
    if (!m[1].startsWith(workspaceOrigin) && !m[1].startsWith('/')) fail(file, `form posts to ${m[1]}`);
  }
  const n = (src.match(/data-founder-todo/g) ?? []).length;
  if (n) todos.push(`${relative(dist, file)} (${n})`);
}

for (const f of files.filter((f) => f.endsWith('.css'))) {
  if (/@import\s+url\(["']?https?:/i.test(readFileSync(f, 'utf8'))) fail(f, 'remote @import');
  if (/url\(["']?https?:/i.test(readFileSync(f, 'utf8'))) fail(f, 'remote url() in CSS');
  // The minifier keeps only the last of a prefixed/unprefixed pair; Chrome ignores the -webkit- one.
  const css = readFileSync(f, 'utf8');
  if (/-webkit-backdrop-filter/.test(css) && !/(^|[^-])backdrop-filter:/.test(css)) fail(f, 'only -webkit-backdrop-filter survived minification (glass disappears in Chrome)');
}

const headers = existsSync(join(dist, '_headers')) ? readFileSync(join(dist, '_headers'), 'utf8') : '';
if (!headers) problems.push('_headers missing from dist');
else if (!headers.includes(`form-action 'self' ${workspaceOrigin}`)) problems.push(`_headers form-action does not allow ${workspaceOrigin}`);

console.log(`Checked ${html.length} HTML files.`);
if (todos.length) console.log(`${release ? 'ERROR' : 'Note'}: founder placeholders remain in ${todos.length} page(s): ${todos.join(', ')}`);
if (problems.length) {
  console.error(problems.map((p) => `ERROR: ${p}`).join('\n'));
  process.exit(1);
}
if (release && todos.length) process.exit(1);
console.log('OK');
