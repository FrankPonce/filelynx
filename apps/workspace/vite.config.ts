import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { adsConfig, adsFor, widenHeaders } from '../../scripts/ads.mjs';

const ads = adsConfig();
const adsOn = ads.provider === 'adsense';
const adsHere = adsFor('workspace');

/**
 * Ads from ads.config.json. Google AdSense (when switched on) adds Google's script and the
 * ownership tag to index.html; a Perch Ads space loads its own script in the sidebar. Either way
 * dist/_headers is widened for exactly those domains; with neither, it stays same-origin only.
 */
function adsPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'filelynx-ads',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    transformIndexHtml(html) {
      if (!adsOn) return html;
      return html.replace(
        '<meta name="referrer" content="no-referrer" />',
        `<meta name="referrer" content="strict-origin-when-cross-origin" />\n    <meta name="google-adsense-account" content="${ads.client}" />\n    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ads.client}" crossorigin="anonymous"></script>`,
      );
    },
    closeBundle() {
      const file = join(outDir, '_headers');
      if ((adsHere.adsense || adsHere.perch) && existsSync(file)) writeFileSync(file, widenHeaders(readFileSync(file, 'utf8'), adsHere));
    },
  };
}

/**
 * The workspace is the private processing origin (work.filelynx.app). Bundled code is
 * first-party only; the one outside script it may load is Google AdSense (see adsPlugin).
 */
export default defineConfig(({ mode }) => ({
  plugins: [react(), adsPlugin()],
  build: {
    target: 'es2022',
    sourcemap: true,
    assetsInlineLimit: 0, // keep WASM/worker files as separate, cacheable, CSP-friendly assets
    chunkSizeWarningLimit: 1500,
  },
  worker: { format: 'es' },
  optimizeDeps: {
    // Engine codecs ship WASM that must be resolved relative to their own modules.
    exclude: ['@jsquash/avif', '@jsquash/webp', '@filelynx/engines-browser'],
  },
  define: {
    __ADS__: JSON.stringify({ on: adsOn, client: ads.client, sidebarSlot: ads.slots.workspaceSidebar ?? '', perchSidebar: ads.perch.workspaceSidebar ?? '', perchHome: ads.perch.workspaceHome ?? '' }),
    // Production builds link back to the live site; dev links to the local Astro server.
    __PUBLIC_SITE_ORIGIN__: JSON.stringify(process.env.PUBLIC_SITE_ORIGIN ?? (mode === 'production' ? 'https://filelynx.app' : 'http://localhost:4321')),
  },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } },
  preview: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } },
}));
