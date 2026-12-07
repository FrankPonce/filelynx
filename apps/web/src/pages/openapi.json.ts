import type { APIRoute } from 'astro';
import { DISCOVERY, SITE_ORIGIN } from '../lib/agents';

/** OpenAPI 3.1 description of FileLynx's real, read-only HTTP endpoints. */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      {
        openapi: '3.1.0',
        info: {
          title: 'FileLynx discovery API',
          version: '1.0.0',
          description: 'Read-only endpoints for discovering what FileLynx can do. FileLynx processes files in the user’s browser; there is no endpoint that accepts files.',
        },
        servers: [{ url: SITE_ORIGIN }],
        externalDocs: { url: DISCOVERY.agents },
        paths: {
          '/capabilities.json': {
            get: {
              operationId: 'getCapabilities',
              summary: 'Every format, tested conversion and tool, with limits',
              responses: { '200': { description: 'Capability catalogue', content: { 'application/json': { schema: { type: 'object', required: ['formats', 'conversions', 'tools', 'limits'], properties: { formats: { type: 'array' }, conversions: { type: 'array' }, operations: { type: 'array' }, tools: { type: 'array' }, limits: { type: 'object' } } } } } } },
            },
          },
          '/.well-known/search': {
            get: {
              operationId: 'searchSite',
              summary: 'Search FileLynx documentation in natural language (Cloudflare Search for Agents)',
              parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' }, description: 'The question, e.g. "can FileLynx compress PDFs without uploading?"' }],
              responses: { '200': { description: 'Relevant passages as Markdown', content: { 'text/markdown': { schema: { type: 'string' } } } } },
            },
          },
        },
      },
      null,
      2,
    ),
    { headers: { 'Content-Type': 'application/vnd.oai.openapi+json' } },
  );
