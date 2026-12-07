import type { APIRoute } from 'astro';

/**
 * Every crawler is welcome, including AI search, assistant and training crawlers (founder
 * decision, Dec 2026: FileLynx wants to be found and used by AI agents). The named agents
 * are listed explicitly so no one has to guess whether `*` was meant to include them.
 */
const AI_AGENTS = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'meta-externalagent',
  'Bytespider',
  'Amazonbot',
  'DuckAssistBot',
  'MistralAI-User',
  'cohere-ai',
];

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://filelynx.app');
  // Content Signals (contentsignals.org): public pages may be used for search, as AI input
  // (retrieval, grounding, answers) and for training. Founder decision, Dec 2026.
  const signal = 'Content-Signal: ai-train=yes, search=yes, ai-input=yes';
  const lines = ['User-agent: *', signal, 'Allow: /', ''];
  for (const a of AI_AGENTS) lines.push(`User-agent: ${a}`, signal, 'Allow: /', '');
  lines.push(`Sitemap: ${new URL('/sitemap.xml', base).href}`, `Agentmap: ${new URL('/.well-known/ai-catalog.json', base).href}`, '');
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
