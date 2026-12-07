// @ts-check
import { defineConfig } from 'astro/config';

/**
 * Public site: fully static, no framework islands. Styles are emitted as files
 * (never inlined) and the only scripts are same-origin files in /js, so the
 * production CSP can stay at script-src 'self' / style-src 'self'.
 */
export default defineConfig({
  site: process.env.PUBLIC_SITE_ORIGIN ?? 'https://filelynx.app',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never', assets: 'assets' },
  compressHTML: true,
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0 },
  },
});
