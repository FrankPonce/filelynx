import type { APIRoute } from 'astro';
import { EDGES, FORMATS, LIMITS, TOOLS, getFormat, isPublished, isToolPublished } from '@filelynx/core';
import { CONVERT_COPY } from '@filelynx/content';
import { WORKSPACE_ORIGIN } from '../lib/site';
import { RASTER_SOURCES, siteStats } from '../lib/stats';

/**
 * Machine-readable catalogue for AI agents and developers: every published format,
 * conversion and tool, with what each keeps and loses, and the in-browser limits.
 * Generated from the same registry the converter uses, at build time.
 */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://filelynx.app');
  const abs = (p: string) => new URL(p, base).href;
  const slugs = new Set(Object.keys(CONVERT_COPY));
  const published = EDGES.filter(isPublished);
  const usedFormats = new Set(published.flatMap((e) => [e.from, e.to]).filter((id) => getFormat(id)));
  const body = {
    schema_version: '1.1',
    name: 'FileLynx',
    publisher: 'Gravital Technologies',
    description: 'File conversion and editing that runs in the browser. Files are processed on the user’s device and never uploaded. Only conversions covered by automated tests are listed.',
    generated: new Date().toISOString().slice(0, 10),
    processing: { location: 'user-device', uploads: false, account_required: false },
    interfaces: {
      web_app: { status: 'available', url: WORKSPACE_ORIGIN },
      llms_txt: { status: 'available', url: abs('/llms.txt') },
      capabilities_json: { status: 'available', url: abs('/capabilities.json') },
      markdown: { status: 'available', how: 'Append index.md to any page URL, or send Accept: text/markdown to the main pages.' },
      llms_full_txt: { status: 'available', url: abs('/llms-full.txt') },
      site_search: { status: 'available', url: abs('/.well-known/search'), how: 'GET ?q=<question>; returns Markdown (Cloudflare Search for Agents).' },
      agent_skill: { status: 'available', url: abs('/.well-known/agent-skills/filelynx/SKILL.md'), index: abs('/.well-known/agent-skills/index.json') },
      webmcp: { status: 'experimental', where: ['https://filelynx.app (discovery tools)', `${WORKSPACE_ORIGIN} (file tools)`], how: 'Registered with document.modelContext.registerTool where the browser supports WebMCP.' },
      ai_catalog: { status: 'available', url: abs('/.well-known/ai-catalog.json') },
      api_catalog: { status: 'available', url: abs('/.well-known/api-catalog'), note: 'Read-only discovery endpoints only; there is no remote file-processing API.' },
      openapi: { status: 'available', url: abs('/openapi.json') },
      local_mcp_server: { status: 'planned' },
      cli: { status: 'planned' },
      http_api: { status: 'planned' },
    },
    totals: siteStats(),
    formats: FORMATS.filter((f) => usedFormats.has(f.id)).map((f) => ({ id: f.id, label: f.label, name: f.name, category: f.category, extensions: f.extensions, mime: f.mime })),
    // Concrete format pairs, counted the same way as totals.conversions: a generic "image"
    // source is expanded to each raster format, and the QR reader is listed under tools.
    conversions: published
      .filter((e) => e.from !== e.to && e.adapter !== 'qr-decode')
      .flatMap((e) => (e.from === 'image' ? RASTER_SOURCES.filter((f) => f !== e.to).map((from) => ({ e, from })) : [{ e, from: e.from }]))
      .filter(({ e, from }) => getFormat(from) && getFormat(e.to))
      .map(({ e, from }) => ({
        id: e.id,
        from,
        to: e.to,
        loss: e.loss,
        preserves: e.preserves,
        discards: e.discards,
        ...(e.seoSlug && slugs.has(e.seoSlug) ? { guide: abs(`/convert/${e.seoSlug}/`) } : {}),
        ...(e.capabilities.length ? { requires_browser_support: e.capabilities } : {}),
      })),
    operations: published
      .filter((e) => e.from === e.to)
      .map((e) => ({ id: e.id, format: e.from, action: e.action, loss: e.loss, preserves: e.preserves, discards: e.discards })),
    tools: TOOLS.filter(isToolPublished).map((t) => ({ id: t.id, title: t.title, summary: t.summary, category: t.category, page: abs(t.publicPath), app: `${WORKSPACE_ORIGIN}${t.workspacePath}` })),
    limits: Object.fromEntries(Object.entries(LIMITS).map(([id, byDevice]) => [id, byDevice])),
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
