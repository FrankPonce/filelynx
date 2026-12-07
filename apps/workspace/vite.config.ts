import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The workspace is the private processing origin (work.filelynx.app).
 * No third-party scripts, fonts, analytics or ads are ever bundled here.
 */
export default defineConfig(({ mode }) => ({
  plugins: [react()],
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
    // Production builds link back to the live site; dev links to the local Astro server.
    __PUBLIC_SITE_ORIGIN__: JSON.stringify(process.env.PUBLIC_SITE_ORIGIN ?? (mode === 'production' ? 'https://filelynx.app' : 'http://localhost:4321')),
  },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } },
  preview: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } },
}));
