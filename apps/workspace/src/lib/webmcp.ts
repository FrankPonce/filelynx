/**
 * WebMCP (experimental): FileLynx's workspace actions as structured tools for browser agents.
 * Registered only where the browser provides document.modelContext (or the older
 * navigator.modelContext). Safety model:
 *  - Agents see only files the user added to the queue, by opaque file_id; there is no path,
 *    URL fetching or filesystem access, and nothing is uploaded (the CSP forbids it anyway).
 *  - convert_text processes text the agent passes in, locally, and returns the result.
 *  - download_output triggers an ordinary browser download the user can see.
 */
import { EDGES, getFormat, isPublished, parseOptions, type ConversionEdge } from '@filelynx/core';
import { runJob, type RuntimeCapabilities } from '@filelynx/engines-browser';
import { downloadBlob } from './download';
import { navigate } from './router';
import { getState, requestRun, setOptions } from './store';
import { targetLabel, targetsFor } from './runtime';

interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

type ModelContext = { registerTool: (tool: ToolSpec, opts?: { signal?: AbortSignal }) => unknown };

const ok = (value: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value });
const fail = (message: string) => ({ content: [{ type: 'text', text: message }], isError: true });

const TEXT_FORMATS = ['json', 'yaml', 'csv', 'tsv', 'xml', 'toml'];
const MAX_TEXT = 2_000_000;

export function registerWebMcp(nav: Array<{ href: string; label: string; group: string }>, runtime: () => RuntimeCapabilities | null): () => void {
  const mc = ((document as unknown as { modelContext?: ModelContext }).modelContext ?? (navigator as unknown as { modelContext?: ModelContext }).modelContext) as ModelContext | undefined;
  if (!mc || typeof mc.registerTool !== 'function') return () => undefined;
  const ctrl = new AbortController();

  const fileView = () =>
    getState().items.map((i) => ({
      file_id: i.id,
      name: i.name,
      format: i.formatId,
      size_bytes: i.size,
      state: i.state,
      can_become: targetsFor(i.formatId, runtime(), i.detection?.flavor).map((t) => ({ format: t.to, label: targetLabel(t) })),
    }));

  const tools: ToolSpec[] = [
    {
      name: 'list_tools',
      description: 'List the FileLynx workspace tools with their paths (for open_tool).',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ok(nav.map((n) => ({ path: n.href, label: n.label, group: n.group }))),
    },
    {
      name: 'open_tool',
      description: 'Open a workspace tool by path, e.g. "/pdf/merge" or "/?from=png&to=webp". The user adds files there.',
      inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      execute: async (a) => {
        const path = String(a.path ?? '');
        if (!path.startsWith('/') || path.startsWith('//')) return fail('Give a path inside the workspace, starting with "/".');
        navigate(path);
        return ok({ opened: path });
      },
    },
    {
      name: 'list_files',
      description: 'Files the user has added to the convert queue: opaque file_id, name, detected format, state and the formats each can become. Only files the user added are visible.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ok({ files: fileView(), note: 'To add files, ask the user to drop or choose them in the workspace. Agents cannot upload files.' }),
    },
    {
      name: 'convert_file',
      description: 'Convert a queued file (file_id from list_files) to a target format id from its can_become list. Options are the conversion settings shown in the workspace, e.g. {"quality": 0.8} for images (0.05–1). Invalid options are rejected with the reason.',
      inputSchema: { type: 'object', properties: { file_id: { type: 'string' }, to: { type: 'string' }, options: { type: 'object' } }, required: ['file_id', 'to'] },
      execute: async (a) => {
        const item = getState().items.find((i) => i.id === a.file_id);
        if (!item) return fail('No queued file with that file_id. Call list_files.');
        const target = targetsFor(item.formatId, runtime(), item.detection?.flavor).find((t) => t.to === a.to);
        if (!target) return fail(`This file cannot become "${String(a.to)}". Check can_become in list_files.`);
        if (a.options && typeof a.options === 'object') {
          const parsed = parseOptions(target.final.optionsSchemaId, a.options as Record<string, unknown>);
          if (!parsed.ok) return fail(`Invalid options: ${parsed.error}`);
          setOptions(target.final.optionsSchemaId, a.options as Record<string, unknown>);
        }
        requestRun(item.id, target.id);
        return ok({ file_id: item.id, to: target.to, status: 'started', next: 'Poll get_file_status until state is completed or failed.' });
      },
    },
    {
      name: 'get_file_status',
      description: 'State, progress, results (output_id, name, size) or error for a queued file.',
      inputSchema: { type: 'object', properties: { file_id: { type: 'string' } }, required: ['file_id'] },
      execute: async (a) => {
        const i = getState().items.find((x) => x.id === a.file_id);
        if (!i) return fail('No queued file with that file_id.');
        return ok({
          file_id: i.id,
          state: i.state,
          progress: i.progress?.ratio ?? null,
          outputs: i.outputs.map((o) => ({ output_id: o.id, name: o.name, format: o.formatId, size_bytes: o.blob.size })),
          warnings: i.warnings,
          error: i.error ? { code: i.error.code, message: i.error.message, hint: i.error.hint } : null,
        });
      },
    },
    {
      name: 'download_output',
      description: 'Save a finished result (output_id from get_file_status) to the user’s device as a normal browser download.',
      inputSchema: { type: 'object', properties: { output_id: { type: 'string' } }, required: ['output_id'] },
      execute: async (a) => {
        const out = getState()
          .items.flatMap((i) => i.outputs)
          .find((o) => o.id === a.output_id);
        if (!out) return fail('No result with that output_id.');
        downloadBlob(out.blob, out.name);
        return ok({ downloaded: out.name, size_bytes: out.blob.size });
      },
    },
    {
      name: 'convert_text',
      description: `Convert structured text between ${TEXT_FORMATS.join(', ')} locally and return the result as text.`,
      inputSchema: {
        type: 'object',
        properties: { input: { type: 'string', description: 'The text to convert' }, from: { type: 'string', enum: TEXT_FORMATS }, to: { type: 'string', enum: TEXT_FORMATS } },
        required: ['input', 'from', 'to'],
      },
      execute: async (a) => {
        const input = String(a.input ?? '');
        if (input.length > MAX_TEXT) return fail('Input is too large for this tool (2 MB). Use the workspace with a file instead.');
        const edge: ConversionEdge | undefined = EDGES.find((e) => e.from === a.from && e.to === a.to && e.adapter === 'data' && isPublished(e));
        if (!edge) return fail(`No tested conversion from ${String(a.from)} to ${String(a.to)}.`);
        const parsed = parseOptions(edge.optionsSchemaId, {});
        if (!parsed.ok) return fail(parsed.error);
        const ext = getFormat(edge.from)?.extensions[0] ?? edge.from;
        const result = await runJob({
          edge,
          inputs: [{ id: 'webmcp', name: `input.${ext}`, formatId: edge.from, blob: new Blob([input], { type: 'text/plain' }) }],
          options: parsed.options,
          signal: ctrl.signal,
          onEvent: () => undefined,
        }).catch((e: unknown) => e);
        if (result instanceof Error || !result || !('outputs' in (result as object))) {
          const err = result as { error?: { message?: string } };
          return fail(err?.error?.message ?? 'The conversion failed.');
        }
        const out = (result as { outputs: Array<{ bytes: Uint8Array }> }).outputs[0];
        return ok({ from: edge.from, to: edge.to, output: new TextDecoder().decode(out?.bytes ?? new Uint8Array()) });
      },
    },
  ];

  for (const t of tools) {
    try {
      const r = mc.registerTool(t, { signal: ctrl.signal }) as Promise<unknown> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => undefined);
    } catch {
      // A browser that rejects a tool must not break the app.
    }
  }
  return () => ctrl.abort();
}
