/**
 * filelynx.app on Workers Static Assets. Static files are served directly by Cloudflare
 * (free, no Worker invocation); only the paths listed in wrangler.jsonc `run_worker_first`
 * reach this script, which adds Markdown content negotiation (Accept: text/markdown).
 * Same behaviour as the former Pages Function in functions/_middleware.ts.
 */
interface Env {
  ASSETS: { fetch: (req: Request | URL | string) => Promise<Response> };
}

const LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
  '</agents/>; rel="service-doc"; type="text/html"',
  '</capabilities.json>; rel="describedby"; type="application/json"',
  '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"',
].join(', ');

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const wantsMarkdown = request.method === 'GET' && /\btext\/markdown\b/i.test(request.headers.get('Accept') ?? '');
    if (!wantsMarkdown) {
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res);
      out.headers.set('Vary', 'Accept');
      return out;
    }
    const url = new URL(request.url);
    const path = url.pathname.endsWith('/') ? `${url.pathname}index.md` : `${url.pathname}/index.md`;
    const md = await env.ASSETS.fetch(new URL(path, url.origin));
    if (!md.ok) return env.ASSETS.fetch(request);
    const text = await md.text();
    return new Response(text, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        Vary: 'Accept',
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
        'x-markdown-tokens': String(Math.ceil(text.length / 4)),
        Link: `${LINKS}, <${url.pathname}>; rel="canonical"; type="text/html"`,
      },
    });
  },
};
