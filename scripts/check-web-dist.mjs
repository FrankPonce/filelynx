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
    // The one allowed outside script: Google AdSense, which also serves Google's consent message.
    else if (/^(https?:)?\/\//i.test(srcAttr) && !srcAttr.startsWith('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-')) fail(file, `third-party script ${srcAttr}`);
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

// ---- Agent discovery documents: present, well formed, and consistent with each other.
const readJson = (rel) => {
  try {
    return JSON.parse(readFileSync(join(dist, rel), 'utf8'));
  } catch (e) {
    problems.push(`${rel}: missing or invalid JSON (${e.message})`);
    return null;
  }
};
const skillsIndex = readJson('.well-known/agent-skills/index.json');
if (skillsIndex) {
  if (skillsIndex.$schema !== 'https://schemas.agentskills.io/discovery/0.2.0/schema.json') problems.push('agent-skills index: unexpected $schema');
  for (const s of skillsIndex.skills ?? []) {
    if (!/^[a-z0-9-]+$/.test(s.name ?? '')) problems.push(`agent-skills index: bad name "${s.name}"`);
    const local = join(dist, new URL(s.url).pathname);
    if (!existsSync(local)) problems.push(`agent-skills index: ${s.url} is not in the build`);
    else {
      const { createHash } = await import('node:crypto');
      const digest = `sha256:${createHash('sha256').update(readFileSync(local)).digest('hex')}`;
      if (digest !== s.digest) problems.push(`agent-skills index: digest of ${s.name} does not match the served file`);
    }
  }
}
const aiCatalog = readJson('.well-known/ai-catalog.json');
if (aiCatalog) {
  if (!aiCatalog.specVersion || !aiCatalog.host?.displayName || !Array.isArray(aiCatalog.entries)) problems.push('ai-catalog: missing specVersion, host or entries');
  for (const e of aiCatalog.entries ?? []) {
    if (!e.identifier?.startsWith('urn:air:filelynx.app:') || !e.displayName || !e.type || !!e.url === !!e.data) problems.push(`ai-catalog: malformed entry ${e.identifier}`);
    const q = e.representativeQueries?.length ?? 0;
    if (q < 2 || q > 5) problems.push(`ai-catalog: ${e.identifier} needs 2–5 representativeQueries`);
  }
}
const apiCatalog = readJson('.well-known/api-catalog');
if (apiCatalog && (!Array.isArray(apiCatalog.linkset) || apiCatalog.linkset.some((l) => !l.anchor))) problems.push('api-catalog: linkset entries need an anchor');
readJson('openapi.json');
if (!existsSync(join(dist, 'index.md')) || !existsSync(join(dist, 'llms-full.txt'))) problems.push('Markdown twins or llms-full.txt missing (scripts/markdown.mjs did not run)');
if (headers && !/^\/\n\s+Link: .*rel="api-catalog"/m.test(headers)) problems.push('_headers: homepage Link header missing');

console.log(`Checked ${html.length} HTML files.`);
if (todos.length) console.log(`${release ? 'ERROR' : 'Note'}: founder placeholders remain in ${todos.length} page(s): ${todos.join(', ')}`);
if (problems.length) {
  console.error(problems.map((p) => `ERROR: ${p}`).join('\n'));
  process.exit(1);
}
if (release && todos.length) process.exit(1);
console.log('OK');
