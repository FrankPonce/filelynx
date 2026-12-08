// Ads switch shared by both apps (config: ads.config.json at the repo root).
//   node scripts/ads.mjs <path/to/_headers>   widens that _headers file for Google AdSense
//                                            when provider is "adsense"; otherwise leaves it strict.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function adsConfig() {
  const c = JSON.parse(readFileSync(join(root, 'ads.config.json'), 'utf8').replace(/^\uFEFF/, '')); // Windows editors may add a BOM
  return { provider: c.provider === 'adsense' ? 'adsense' : 'off', client: String(c.client ?? ''), slots: c.slots ?? {} };
}

// Google's ad and consent (Funding Choices) domains. Nothing else is added.
const SCRIPT = ['https://pagead2.googlesyndication.com', 'https://*.googlesyndication.com', 'https://*.google.com', 'https://*.gstatic.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com', 'https://*.googletagservices.com'];
const CONNECT = ['https://*.googlesyndication.com', 'https://*.google.com', 'https://*.gstatic.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com'];
const FRAME = ['https://*.googlesyndication.com', 'https://*.google.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com'];

/** The same policy with Google AdSense allowed: scripts, ad frames, beacons and ad images. */
export function widenCsp(csp) {
  const dirs = csp.split(';').map((d) => d.trim()).filter(Boolean);
  const out = dirs.map((d) => {
    const [name, ...vals] = d.split(/\s+/);
    const add = (list) => [name, ...vals.filter((v) => v !== "'none'"), ...list.filter((x) => !vals.includes(x))].join(' ');
    if (name === 'script-src') return add(SCRIPT);
    if (name === 'connect-src') return add(CONNECT);
    if (name === 'frame-src') return add(FRAME);
    if (name === 'img-src') return add(['https:']);
    if (name === 'style-src') return add(["'unsafe-inline'"]);
    return d;
  });
  if (!dirs.some((d) => d.startsWith('frame-src'))) out.push(`frame-src ${FRAME.join(' ')}`);
  return out.join('; ');
}

export function widenHeaders(text) {
  return text
    .replace(/^(\s*Content-Security-Policy:\s*)(.+)$/gm, (_, k, v) => k + widenCsp(v))
    .replace(/^(\s*Cross-Origin-Opener-Policy:\s*)same-origin\s*$/gm, '$1same-origin-allow-popups')
    .replace(/^(\s*Referrer-Policy:\s*)no-referrer\s*$/gm, '$1strict-origin-when-cross-origin');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node scripts/ads.mjs <_headers>');
    process.exit(2);
  }
  const { provider } = adsConfig();
  if (provider === 'adsense') {
    writeFileSync(file, widenHeaders(readFileSync(file, 'utf8')));
    console.log(`ads: ${file} allows Google AdSense`);
  } else console.log('ads: off (headers stay strict)');
}
