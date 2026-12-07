import type { APIRoute } from 'astro';

/**
 * Search and AI-search crawlers are welcome on the public site. Whether AI *training*
 * crawlers are allowed is a founder decision (spec §10); until then they are allowed,
 * matching the default of most sites — change TRAINING_CRAWLERS to 'disallow' to opt out.
 */
const TRAINING_CRAWLERS = 'allow' as 'allow' | 'disallow';
const TRAINING_AGENTS = ['GPTBot', 'Google-Extended', 'CCBot', 'ClaudeBot', 'Applebot-Extended'];

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://filelynx.app');
  const lines = ['User-agent: *', 'Allow: /', ''];
  if (TRAINING_CRAWLERS === 'disallow') for (const a of TRAINING_AGENTS) lines.push(`User-agent: ${a}`, 'Disallow: /', '');
  lines.push(`Sitemap: ${new URL('/sitemap.xml', base).href}`, '');
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
