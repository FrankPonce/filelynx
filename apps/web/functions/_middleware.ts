/**
 * Markdown for agents (content negotiation). For the few pages routed here by
 * public/_routes.json, a request whose Accept header asks for text/markdown gets the
 * pre-built index.md of that page; everything else passes straight through to the static
 * site. Every other page has its Markdown at <url>index.md and advertises it with
 * <link rel="alternate" type="text/markdown">, at no Workers cost.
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

export const onRequest = async (ctx: { request: Request; next: () => Promise<Response>; env: Env }): Promise<Response> => {
  const { request } = ctx;
  const wantsMarkdown = request.method === 'GET' && /\btext\/markdown\b/i.test(request.headers.get('Accept') ?? '');
  if (!wantsMarkdown) {
    const res = await ctx.next();
    const out = new Response(res.body, res);
    out.headers.append('Vary', 'Accept');
    return out;
  }
  const url = new URL(request.url);
  const path = url.pathname.endsWith('/') ? `${url.pathname}index.md` : `${url.pathname}/index.md`;
  const md = await ctx.env.ASSETS.fetch(new URL(path, url.origin));
  if (!md.ok) return ctx.next();
  const text = await md.text();
  return new Response(text, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      // Rough size hint for agents budgeting context: about four characters per token.
      'x-markdown-tokens': String(Math.ceil(text.length / 4)),
      Link: `${LINKS}, <${url.pathname}>; rel="canonical"; type="text/html"`,
    },
  });
};
