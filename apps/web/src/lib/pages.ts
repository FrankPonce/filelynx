import { convertPages, toolPages } from '@filelynx/content';

/** Every indexable page. The sitemap and llms.txt are built from this; nothing else is listed. */
export function indexablePaths(): string[] {
  const statics = ['/', '/tools/', '/formats/', '/pricing/', '/developers/',
    '/agents/', '/desktop/', '/about/', '/privacy/', '/terms/', '/contact/', '/accessibility/', '/licenses/'];
  return [...statics, ...toolPages().map((t) => t.tool.publicPath), ...convertPages().map((p) => `/convert/${p.slug}/`)];
}
