import type { APIRoute } from 'astro';
import { indexablePaths } from '../lib/pages';

// No <lastmod>: we do not have a truthful per-page modification date yet (spec §10).
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://filelynx.app');
  const urls = [...new Set(indexablePaths())].map((p) => `  <url><loc>${new URL(p, base).href}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
