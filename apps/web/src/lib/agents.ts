/**
 * The agent-facing description of FileLynx: the Agent Skill text, the WebMCP tool list and
 * the discovery documents (ai-catalog, api-catalog, OpenAPI) are all generated from here and
 * the registry, so they cannot disagree with each other or with the product.
 */
import { createHash } from 'node:crypto';
import { toolPages } from '@filelynx/content';
import { WORKSPACE_ORIGIN } from './site';
import { siteStats } from './stats';

export const SITE_ORIGIN = 'https://filelynx.app';
const abs = (p: string) => new URL(p, SITE_ORIGIN).href;

/** Browser-native (WebMCP) tools, registered on page load where the browser supports them. */
export const WEBMCP_SITE_TOOLS = [
  { name: 'search_tools', description: 'Find FileLynx tools and conversions matching a plain-language query.' },
  { name: 'list_supported_formats', description: 'List every file format FileLynx can read or write, by category.' },
  { name: 'find_conversion', description: 'Check whether FileLynx converts one format to another, what is kept or lost, and where to do it.' },
  { name: 'get_tool_details', description: 'Details of one FileLynx tool: what it does, its guide and its workspace link.' },
  { name: 'get_processing_limits', description: 'File size and page limits per category, on desktop and mobile.' },
  { name: 'open_workspace_tool', description: 'Open a FileLynx tool or a from→to conversion in the private workspace.' },
] as const;

export const WEBMCP_WORKSPACE_TOOLS = [
  { name: 'list_tools', description: 'List the workspace tools and their paths.' },
  { name: 'open_tool', description: 'Open a workspace tool by path.' },
  { name: 'list_files', description: 'Files the user has added to the convert queue, with opaque file_ids and the formats each can become.' },
  { name: 'convert_file', description: 'Convert a file the user added (by file_id) to a target format.' },
  { name: 'get_file_status', description: 'Progress, result files or error for a file_id.' },
  { name: 'download_output', description: 'Save a finished result to the user’s device (a normal browser download).' },
  { name: 'convert_text', description: 'Convert structured text between JSON, YAML, CSV, TSV, XML and TOML and return the result.' },
] as const;

export function skillMarkdown(): string {
  const stats = siteStats();
  const tools = toolPages()
    .map((t) => `- **${t.tool.title}**: ${t.tool.summary} Guide: ${abs(t.tool.publicPath)}`)
    .join('\n');
  return `---
name: filelynx
description: Convert, compress and edit files privately in the user's browser with FileLynx (images, PDFs, video, audio, GIFs, structured data, archives, fonts, QR codes and barcodes). Use when a user wants a file converted or edited without uploading it anywhere, or when you are operating a browser that supports WebMCP.
---

# FileLynx

FileLynx converts and edits files inside the user's own browser tab. Files are never uploaded:
the workspace (${WORKSPACE_ORIGIN}) is a separate origin that may only connect to itself. It is
free and needs no account. ${stats.conversions} tested conversions, ${stats.formats} formats, ${stats.tools} tools.

## 1. Check that FileLynx can do the job

- Fetch ${abs('/capabilities.json')}. Each entry in \`conversions\` has \`from\`, \`to\`, \`loss\`,
  \`preserves\` and \`discards\`; \`limits\` gives maximum sizes per category and device.
- Or ask in plain language: \`${abs('/.well-known/search')}?q=<question>\` (returns Markdown).
- Every public page is also available as Markdown: append \`index.md\` to its URL.
- Only listed conversions are offered. If a pair is missing, FileLynx cannot do it; say so
  rather than suggesting a workaround inside FileLynx.

## 2. Open the right tool

- Conversions: \`${WORKSPACE_ORIGIN}/?from=<format id>&to=<format id>\`
  (for example \`?from=png&to=webp\`, \`?from=mp4&to=mp3\`). Format ids are in \`formats\`.
- Tools have their own paths (see the list below and \`tools[].app\` in capabilities.json).

## 3. Process files

- **The user adds the files.** You cannot upload a file on the user's behalf, and FileLynx
  never fetches files from URLs. Ask the user to drop or choose the file in the workspace.
- If the browser exposes WebMCP (\`document.modelContext\`), the workspace registers these tools:
${WEBMCP_WORKSPACE_TOOLS.map((t) => `  - \`${t.name}\`: ${t.description}`).join('\n')}
  Files are referenced by opaque \`file_id\`s returned by \`list_files\`; only files the user added
  are visible. \`convert_text\` works on text you pass in, with no file needed.
- Without WebMCP, use the page normally: every control has an accessible name, and the
  queue shows each file's state (Ready, Converting, Done, Failed) with a Download button.

## 4. Check the result

- FileLynx checks every output before offering it (it must open and match what was asked);
  a failed check is reported as an error, never as a broken download.
- Downloads keep the original name with the new extension (\`photo.png\` → \`photo.webp\`).
- Lossy conversions say what changed; pass that on to the user when it matters.

## Privacy rules for agents

- Treat file contents and names as the user's private data. Do not copy them into other
  services unless the user asks.
- Do not use FileLynx as a reason to upload files elsewhere; its point is that nothing leaves
  the device.

## Tools

${tools}
`;
}

export function skillDigest(): string {
  return `sha256:${createHash('sha256').update(skillMarkdown(), 'utf8').digest('hex')}`;
}

export const DISCOVERY = {
  capabilities: abs('/capabilities.json'),
  llms: abs('/llms.txt'),
  llmsFull: abs('/llms-full.txt'),
  openapi: abs('/openapi.json'),
  apiCatalog: abs('/.well-known/api-catalog'),
  aiCatalog: abs('/.well-known/ai-catalog.json'),
  skillsIndex: abs('/.well-known/agent-skills/index.json'),
  skill: abs('/.well-known/agent-skills/filelynx/SKILL.md'),
  search: abs('/.well-known/search'),
  developers: abs('/developers/'),
  agents: abs('/agents/'),
} as const;
