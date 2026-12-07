import type { APIRoute } from 'astro';
import { DISCOVERY } from '../../lib/agents';
import { WORKSPACE_ORIGIN } from '../../lib/site';

/** Agentic Resource Discovery manifest (ai-catalog): only resources that exist and work today. */
export const GET: APIRoute = () => {
  const id = (ns: string, name: string) => `urn:air:filelynx.app:${ns}:${name}`;
  const body = {
    specVersion: '1.0',
    host: { displayName: 'FileLynx', identifier: 'did:web:filelynx.app', url: 'https://filelynx.app/' },
    entries: [
      {
        identifier: id('catalog', 'capabilities'),
        displayName: 'FileLynx capability catalogue',
        description: 'Every format, tested conversion and tool, with what each keeps and loses and the file limits. Read-only JSON.',
        type: 'application/json',
        url: DISCOVERY.capabilities,
        representativeQueries: ['can FileLynx convert HEIC to JPG', 'which conversions keep transparency', 'what is the maximum PDF size', 'list formats FileLynx supports'],
      },
      {
        identifier: id('skill', 'filelynx'),
        displayName: 'FileLynx Agent Skill',
        description: 'How an agent finds the right FileLynx tool, opens it, works with user-added files through WebMCP and checks results.',
        type: 'text/markdown',
        url: DISCOVERY.skill,
        representativeQueries: ['convert a file without uploading it', 'compress a PDF privately in the browser', 'turn a video into a GIF'],
      },
      {
        identifier: id('webapp', 'workspace'),
        displayName: 'FileLynx workspace',
        description: 'The browser app that processes files locally. Registers WebMCP tools (list_files, convert_file, convert_text…) where supported. Free, no account.',
        type: 'text/html',
        url: `${WORKSPACE_ORIGIN}/`,
        representativeQueries: ['convert PNG to WebP in the browser', 'merge PDFs without uploading', 'make a QR code', 'extract audio from an MP4'],
      },
      {
        identifier: id('api', 'openapi'),
        displayName: 'FileLynx discovery API (OpenAPI)',
        description: 'OpenAPI description of the read-only discovery endpoints: the capability catalogue and site search. FileLynx has no remote file-processing API.',
        type: 'application/vnd.oai.openapi+json',
        url: DISCOVERY.openapi,
        representativeQueries: ['FileLynx API', 'machine-readable list of FileLynx conversions'],
      },
      {
        identifier: id('docs', 'llms-txt'),
        displayName: 'FileLynx llms.txt',
        description: 'A short index of every tool and conversion guide for language models; llms-full.txt has the full text.',
        type: 'text/plain',
        url: DISCOVERY.llms,
        representativeQueries: ['FileLynx documentation', 'FileLynx conversion guides'],
      },
    ],
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
