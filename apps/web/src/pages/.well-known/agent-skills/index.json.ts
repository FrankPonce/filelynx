import type { APIRoute } from 'astro';
import { DISCOVERY, skillDigest } from '../../../lib/agents';

/** Agent Skills discovery index (cloudflare/agent-skills-discovery-rfc v0.2.0). The digest is of the served SKILL.md. */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      {
        $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
        skills: [
          {
            name: 'filelynx',
            type: 'skill-md',
            description: 'Convert, compress and edit files privately in the user’s browser with FileLynx: discovery, deep links, WebMCP tools and output checks.',
            url: DISCOVERY.skill,
            digest: skillDigest(),
          },
        ],
      },
      null,
      2,
    ),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
