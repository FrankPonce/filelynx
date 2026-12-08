// Ads switches shared by both apps (config: ads.config.json at the repo root).
//   node scripts/ads.mjs <path/to/_headers> <site|workspace>
// widens that _headers file for what is switched on there: Perch Ads (workspace sidebar, when
// a space id is set) and Google AdSense (when provider is "adsense"). Otherwise it stays strict.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function adsConfig() {
  const c = JSON.parse(readFileSync(join(root, 'ads.config.json'), 'utf8').replace(/^\uFEFF/, '')); // Windows editors may add a BOM
  return { provider: c.provider === 'adsense' ? 'adsense' : 'off', client: String(c.client ?? ''), slots: c.slots ?? {}, perch: c.perchads ?? {} };
}

// Google's ad and consent (Funding Choices) domains. Nothing else is added.
const SCRIPT = ['https://pagead2.googlesyndication.com', 'https://*.googlesyndication.com', 'https://*.google.com', 'https://*.gstatic.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com', 'https://*.googletagservices.com'];
const CONNECT = ['https://*.googlesyndication.com', 'https://*.google.com', 'https://*.gstatic.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com'];
const FRAME = ['https://*.googlesyndication.com', 'https://*.google.com', 'https://*.adtrafficquality.google', 'https://*.doubleclick.net', 'https://*.googleadservices.com'];

// Perch Ads: one script, its ad and view-count API, and the ad images it hosts. No frames, no cookies.
const PERCH = ['https://www.perchads.com'];
const PERCH_IMG = ['https://www.perchads.com', 'https://*.perchads.com'];

function edit(csp, rules) {
  const dirs = csp
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  const out = dirs.map((d) => {
    const [name, ...vals] = d.split(/\s+/);
    const extra = rules[name];
    if (!extra) return d;
    return [name, ...vals.filter((v) => v !== "'none'"), ...extra.filter((x) => !vals.includes(x))].join(' ');
  });
  for (const [name, extra] of Object.entries(rules)) if (!dirs.some((d) => d.startsWith(`${name} `))) out.push(`${name} ${extra.join(' ')}`);
  return out.join('; ');
}

/** The policy with Perch Ads allowed (script, API, images). */
export function widenCspPerch(csp) {
  return edit(csp, { 'script-src': PERCH, 'connect-src': PERCH, 'img-src': PERCH_IMG });
}

/** The same policy with Google AdSense allowed: scripts, ad frames, beacons and ad images. */
export function widenCsp(csp) {
  return edit(csp, { 'script-src': SCRIPT, 'connect-src': CONNECT, 'frame-src': FRAME, 'img-src': ['https:'], 'style-src': ["'unsafe-inline'"] });
}

export function widenHeaders(text, { adsense = true, perch = false } = {}) {
  let out = text.replace(/^(\s*Content-Security-Policy:\s*)(.+)$/gm, (_, k, v) => k + (adsense ? widenCsp(perch ? widenCspPerch(v) : v) : perch ? widenCspPerch(v) : v));
  if (adsense) {
    // AdSense needs ad clicks to open in a tab that can talk back, and the page's origin.
    out = out
      .replace(/^(\s*Cross-Origin-Opener-Policy:\s*)same-origin\s*$/gm, '$1same-origin-allow-popups')
      .replace(/^(\s*Referrer-Policy:\s*)no-referrer\s*$/gm, '$1strict-origin-when-cross-origin');
  }
  return out;
}

/** What each origin needs: Perch Ads lives only in the workspace sidebar. */
export function adsFor(app) {
  const c = adsConfig();
  return { adsense: c.provider === 'adsense', perch: app === 'workspace' && Object.values(c.perch).some(Boolean) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, app = 'site'] = process.argv.slice(2);
  if (!file) {
    console.error('usage: node scripts/ads.mjs <_headers> <site|workspace>');
    process.exit(2);
  }
  const on = adsFor(app);
  if (on.adsense || on.perch) {
    writeFileSync(file, widenHeaders(readFileSync(file, 'utf8'), on));
    console.log(`ads: ${file} allows ${[on.adsense && 'Google AdSense', on.perch && 'Perch Ads'].filter(Boolean).join(' and ')}`);
  } else console.log('ads: off (headers stay strict)');
}
