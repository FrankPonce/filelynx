/**
 * Main-thread job runner. Worker adapters get a dedicated worker per job
 * (terminated on completion or cancel); main-thread adapters (SVG, PDF.js) run
 * here and are validated with the same checks.
 */
import {
  ConversionError,
  WorkerEventSchema,
  toSerializedError,
  validateOutput,
  type ConversionEdge,
  type SerializedError,
} from '@filelynx/core';
import { loadAdapter } from './adapters.js';
import type { EngineInput, EngineOutput } from './types.js';

export interface RunInput {
  id: string;
  name: string;
  formatId: string;
  blob: Blob;
}

export type RunEvent =
  | { type: 'progress'; ratio: number | null; label?: string }
  | { type: 'warning'; message: string }
  | { type: 'validating' };

export interface RunResult {
  outputs: EngineOutput[];
  warnings: string[];
  elapsedMs: number;
}

export class JobFailed extends Error {
  readonly error: SerializedError;
  constructor(error: SerializedError) {
    super(error.message);
    this.error = error;
  }
}

export interface RunOptions {
  edge: ConversionEdge;
  inputs: RunInput[];
  options: Record<string, unknown>;
  signal: AbortSignal;
  onEvent?: (e: RunEvent) => void;
  jobId?: string;
}

export function createEngineWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'filelynx-engine' });
}

export async function runJob(opts: RunOptions): Promise<RunResult> {
  const started = performance.now();
  if (opts.signal.aborted) throw new JobFailed(toSerializedError(new DOMException('Cancelled', 'AbortError')));
  const result = opts.edge.thread === 'worker' ? await runInWorker(opts) : await runOnMain(opts);
  return { ...result, elapsedMs: performance.now() - started };
}

async function runOnMain(opts: RunOptions): Promise<Omit<RunResult, 'elapsedMs'>> {
  const warnings: string[] = [];
  try {
    const inputs: EngineInput[] = await Promise.all(
      opts.inputs.map(async (i) => ({ name: i.name, formatId: i.formatId, bytes: new Uint8Array(await i.blob.arrayBuffer()) })),
    );
    const adapter = await loadAdapter(opts.edge.adapter);
    const outputs = await adapter(opts.edge, inputs, opts.options, {
      signal: opts.signal,
      progress: (ratio, label) => opts.onEvent?.({ type: 'progress', ratio, label }),
      warn: (message) => {
        warnings.push(message);
        opts.onEvent?.({ type: 'warning', message });
      },
    });
    if (opts.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    opts.onEvent?.({ type: 'validating' });
    for (const out of outputs) {
      const v = validateOutput(out.bytes, out.formatId, out.name);
      if (!v.ok) throw new ConversionError('validation_failed', `Output check failed: ${v.reason}`);
    }
    return { outputs, warnings };
  } catch (err) {
    throw new JobFailed(toSerializedError(err));
  }
}

function runInWorker(opts: RunOptions): Promise<Omit<RunResult, 'elapsedMs'>> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const worker = createEngineWorker();
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      opts.signal.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => finish(() => reject(new JobFailed(toSerializedError(new DOMException('Cancelled', 'AbortError')))));
    opts.signal.addEventListener('abort', onAbort, { once: true });

    worker.addEventListener('error', (e) => {
      e.preventDefault();
      finish(() => reject(new JobFailed({ code: 'internal', message: 'The conversion engine crashed.', hint: 'Try again; if it repeats, the file may be too large for this device.' })));
    });
    worker.addEventListener('messageerror', () =>
      finish(() => reject(new JobFailed({ code: 'internal', message: 'The engine sent an unreadable message.', hint: 'Reload and try again.' }))),
    );
    worker.addEventListener('message', (e: MessageEvent<unknown>) => {
      const parsed = WorkerEventSchema.safeParse(e.data);
      if (!parsed.success) {
        finish(() => reject(new JobFailed({ code: 'internal', message: 'Unexpected engine response.', hint: 'Reload and try again.' })));
        return;
      }
      const ev = parsed.data;
      switch (ev.type) {
        case 'progress':
          opts.onEvent?.({ type: 'progress', ratio: ev.ratio, ...(ev.label ? { label: ev.label } : {}) });
          break;
        case 'warning':
          opts.onEvent?.({ type: 'warning', message: ev.message });
          break;
        case 'validating':
          opts.onEvent?.({ type: 'validating' });
          break;
        case 'done':
          finish(() =>
            resolve({
              outputs: ev.outputs.map((o) => ({
                name: o.name,
                formatId: o.formatId,
                mime: o.mime,
                bytes: new Uint8Array(o.buffer),
                ...(o.width ? { width: o.width } : {}),
                ...(o.height ? { height: o.height } : {}),
                ...(o.pages ? { pages: o.pages } : {}),
              })),
              warnings: ev.warnings,
            }),
          );
          break;
        case 'error':
          finish(() => reject(new JobFailed(ev.error)));
          break;
      }
    });

    void (async () => {
      try {
        const buffers = await Promise.all(opts.inputs.map((i) => i.blob.arrayBuffer()));
        if (settled) return;
        worker.postMessage(
          {
            type: 'run',
            job: {
              id: opts.jobId ?? crypto.randomUUID(),
              edgeId: opts.edge.id,
              inputs: opts.inputs.map((i) => ({ id: i.id, name: i.name, formatId: i.formatId, size: i.blob.size })),
              options: opts.options,
              allowCloud: false,
            },
            buffers,
          },
          buffers,
        );
      } catch (err) {
        finish(() => reject(new JobFailed(toSerializedError(err))));
      }
    })();
  });
}
