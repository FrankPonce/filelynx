import type { APIRoute } from 'astro';
import { skillMarkdown } from '../../../../lib/agents';

/** The FileLynx Agent Skill (agentskills.io format), generated from the registry. */
export const GET: APIRoute = () => new Response(skillMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
