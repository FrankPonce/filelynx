import type { APIRoute } from 'astro';
import { DISCOVERY } from '../../lib/agents';

/**
 * RFC 9727 API catalogue (application/linkset+json; the Content-Type is set in public/_headers
 * because this file has no extension). Lists only real, operational HTTP resources: the
 * read-only capability catalogue and Cloudflare's site search. There is no remote
 * file-processing API; files are processed in the user's browser.
 */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      {
        linkset: [
          {
            anchor: DISCOVERY.capabilities,
            'service-desc': [{ href: DISCOVERY.openapi, type: 'application/vnd.oai.openapi+json' }],
            'service-doc': [{ href: DISCOVERY.developers, type: 'text/html' }],
          },
          {
            anchor: DISCOVERY.search,
            'service-desc': [{ href: DISCOVERY.openapi, type: 'application/vnd.oai.openapi+json' }],
            'service-doc': [{ href: DISCOVERY.search, type: 'text/markdown' }],
          },
        ],
      },
      null,
      2,
    ),
    { headers: { 'Content-Type': 'application/linkset+json' } },
  );
