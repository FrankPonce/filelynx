import type { APIRoute } from 'astro';
import { convertPages, toolPages } from '@filelynx/content';
import { AD_PROVIDER } from '../lib/site';

/** Plain navigation aid for language-model tools (llmstxt.org format). Not a ranking signal. */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://filelynx.app');
  const abs = (p: string) => new URL(p, base).href;
  const lines = [
    '# FileLynx',
    '',
    '> Private file conversion that runs in the browser. Files are processed on the user’s device and are not uploaded. Only conversions covered by automated tests are offered.',
    '',
    AD_PROVIDER === 'adsense'
      ? 'FileLynx is a Gravital Technologies product. The public site explains the tools; files are opened only in a separate workspace origin, which has no code that uploads them. Both sites show Google ads.'
      : 'FileLynx is a Gravital Technologies product. The public site explains the tools; files are opened only in a separate workspace origin that loads no third-party code.',
    '',
    '## Tools',
    ...toolPages().map((t) => `- [${t.tool.title}](${abs(t.tool.publicPath)}): ${t.description}`),
    '',
    '## Conversions',
    ...convertPages().map((p) => `- [${p.fromLabel} to ${p.toLabel}](${abs(`/convert/${p.slug}/`)}): ${p.description}`),
    '',
    '## About',
    `- [Machine-readable catalogue (JSON)](${abs('/capabilities.json')}): every format, tested conversion and tool, with what each keeps and loses`,
    `- [For AI agents and developers](${abs('/developers/')})`,
    `- [Supported formats](${abs('/formats/')})`,
    `- [Privacy](${abs('/privacy/')})`,
    `- [Pricing](${abs('/pricing/')})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
