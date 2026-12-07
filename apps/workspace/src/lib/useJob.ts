/** Single-job state for the dedicated tool views (merge, split, QR read …). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseOptions, type ConversionEdge, type SerializedError } from '@filelynx/core';
import { JobFailed, runJob, type RunInput } from '@filelynx/engines-browser';
import type { OutputLike } from '../components/OutputList';
import { announce } from './announce';
import { useActivity } from './activity';

export type JobStatus = 'idle' | 'running' | 'validating' | 'done' | 'failed' | 'cancelled';

export interface JobView {
  status: JobStatus;
  progress: { ratio: number | null; label?: string } | null;
  warnings: string[];
  error: SerializedError | null;
  outputs: OutputLike[];
  elapsedMs: number | null;
}

const IDLE: JobView = { status: 'idle', progress: null, warnings: [], error: null, outputs: [], elapsedMs: null };

export function useJob() {
  const [view, setView] = useState<JobView>(IDLE);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const run = useCallback(async (edge: ConversionEdge, inputs: RunInput[], rawOptions: Record<string, unknown>): Promise<OutputLike[] | null> => {
    const parsed = parseOptions(edge.optionsSchemaId, rawOptions);
    if (!parsed.ok) {
      setView({ ...IDLE, status: 'failed', error: { code: 'invalid_options', message: parsed.error, hint: 'Adjust the settings and try again.' } });
      return null;
    }
    ctrl.current?.abort();
    const controller = new AbortController();
    ctrl.current = controller;
    setView({ ...IDLE, status: 'running', progress: { ratio: null } });
    try {
      const result = await runJob({
        edge,
        inputs,
        options: parsed.options,
        signal: controller.signal,
        onEvent: (e) => {
          if (e.type === 'progress') setView((v) => ({ ...v, progress: { ratio: e.ratio, ...(e.label ? { label: e.label } : {}) } }));
          if (e.type === 'warning') setView((v) => ({ ...v, warnings: [...v.warnings, e.message] }));
          if (e.type === 'validating') setView((v) => ({ ...v, status: 'validating' }));
        },
      });
      const outputs: OutputLike[] = result.outputs.map((o) => ({
        id: crypto.randomUUID(),
        name: o.name,
        formatId: o.formatId,
        mime: o.mime,
        blob: new Blob([o.bytes.slice().buffer as ArrayBuffer], { type: o.mime }),
        ...(o.width ? { width: o.width } : {}),
        ...(o.height ? { height: o.height } : {}),
        ...(o.pages ? { pages: o.pages } : {}),
      }));
      setView({ status: 'done', progress: null, warnings: result.warnings, error: null, outputs, elapsedMs: result.elapsedMs });
      announce(`Done — ${outputs.length} file${outputs.length === 1 ? '' : 's'} ready.`);
      return outputs;
    } catch (err) {
      const error = err instanceof JobFailed ? err.error : { code: 'internal' as const, message: 'The job failed.', hint: 'Try again.' };
      setView((v) => ({ ...v, status: error.code === 'cancelled' ? 'cancelled' : 'failed', progress: null, error: error.code === 'cancelled' ? null : error, outputs: [] }));
      announce(error.code === 'cancelled' ? 'Cancelled.' : `Failed: ${error.message}`);
      return null;
    } finally {
      if (ctrl.current === controller) ctrl.current = null;
    }
  }, []);

  const cancel = useCallback(() => ctrl.current?.abort(), []);
  const reset = useCallback(() => setView(IDLE), []);

  const busy = view.status === 'running' || view.status === 'validating';
  // Keeps the tool alive and listed in the dock while it works, if the user switches tools.
  useActivity(busy ? 'running' : view.status === 'done' ? 'done' : view.status === 'failed' ? 'failed' : 'idle', view.progress?.ratio ?? null, view.status === 'validating' ? 'Checking the result' : view.progress?.label);

  return { view, run, cancel, reset, busy };
}
