/// <reference lib="webworker" />
/**
 * Engine worker entry. One worker per job: it receives the input bytes
 * (transferred), runs the adapter, validates the outputs and transfers them
 * back. Cancellation = the main thread terminates this worker, which frees all
 * of its memory. The worker has no network code paths.
 */
import { WorkerRunMessageSchema, getEdge, toSerializedError, validateOutput, ConversionError, type WorkerEvent } from '@filelynx/core';
import { loadAdapter } from './adapters.js';
import type { EngineInput } from './types.js';

declare const self: DedicatedWorkerGlobalScope;

function post(event: WorkerEvent, transfer: Transferable[] = []): void {
  self.postMessage(event, transfer);
}

self.addEventListener('message', async (e: MessageEvent<unknown>) => {
  const parsed = WorkerRunMessageSchema.safeParse(e.data);
  if (!parsed.success) {
    post({ type: 'error', error: { code: 'internal', message: 'Malformed job message.', hint: 'Reload the page and try again.' } });
    return;
  }
  const { job, buffers } = parsed.data;
  const warnings: string[] = [];
  try {
    const edge = getEdge(job.edgeId);
    if (!edge || edge.thread !== 'worker') throw new ConversionError('unsupported_format', 'Unknown conversion.');
    const inputs: EngineInput[] = job.inputs.map((d, i) => ({ name: d.name, formatId: d.formatId, bytes: new Uint8Array(buffers[i]!) }));
    const adapter = await loadAdapter(edge.adapter);
    const controller = new AbortController();
    const outputs = await adapter(edge, inputs, job.options, {
      signal: controller.signal,
      progress: (ratio, label) => post({ type: 'progress', ratio: ratio === null ? null : Math.min(1, Math.max(0, ratio)), label }),
      warn: (message) => {
        warnings.push(message);
        post({ type: 'warning', message });
      },
    });
    post({ type: 'validating' });
    for (const out of outputs) {
      const v = validateOutput(out.bytes, out.formatId, out.name);
      if (!v.ok) throw new ConversionError('validation_failed', `Output check failed: ${v.reason}`);
      if (v.header && out.formatId !== 'pdf') {
        out.width ??= v.header.width;
        out.height ??= v.header.height;
      }
    }
    const transfer: ArrayBuffer[] = [];
    const descriptors = outputs.map((o) => {
      const buffer = o.bytes.byteOffset === 0 && o.bytes.byteLength === o.bytes.buffer.byteLength ? (o.bytes.buffer as ArrayBuffer) : (o.bytes.slice().buffer as ArrayBuffer);
      transfer.push(buffer);
      return { name: o.name, formatId: o.formatId, mime: o.mime, buffer, width: o.width, height: o.height, pages: o.pages };
    });
    post({ type: 'done', outputs: descriptors, warnings }, transfer);
  } catch (err) {
    post({ type: 'error', error: toSerializedError(err) });
  }
});
