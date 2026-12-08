/**
 * Conversion queue store. Holds *references* to File objects (never copies),
 * output Blobs and job state. External store + useSyncExternalStore keeps
 * React renders cheap and lets the scheduler live outside components.
 */
import { useSyncExternalStore } from 'react';
import {
  BATCH_LIMITS,
  CONCURRENCY,
  canTransition,
  detectFormat,
  formatBytes,
  getFormat,
  parseOptions,
  readDetectSlices,
  sanitizeFilename,
  type Detection,
  type JobState,
  type SerializedError,
} from '@filelynx/core';
import { JobFailed, runJob } from '@filelynx/engines-browser';
import { announce } from './announce';
import { targetById, type Target } from './runtime';

export interface OutputItem {
  id: string;
  name: string;
  formatId: string;
  mime: string;
  blob: Blob;
  width?: number;
  height?: number;
  pages?: number;
}

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  size: number;
  detection: Detection | null;
  formatId: string | null;
  state: JobState;
  /** Target (edge or route id) chosen for this file; null = follow the batch target. */
  targetOverride: string | null;
  requested: boolean;
  progress: { ratio: number | null; label?: string } | null;
  warnings: string[];
  error: SerializedError | null;
  outputs: OutputItem[];
  elapsedMs: number | null;
  /** Target that produced the current outputs. */
  doneTargetId: string | null;
  /** Target plus the settings that produced the current outputs; a different key means they are stale. */
  doneKey: string | null;
  /** Audio/video only: the part of this file to keep, chosen on its own trim bar (seconds). */
  trim: { start: number; end: number; duration: number } | null;
}

export interface QueueState {
  items: QueueItem[];
  /** Batch target: an edge id per source format, chosen by "Convert all to". */
  batchTarget: string | null;
  options: Record<string, Record<string, unknown>>;
  notice: string | null;
}

let state: QueueState = { items: [], batchTarget: null, options: {}, notice: null };
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();

function emit() {
  for (const l of listeners) l();
}

function set(updater: (s: QueueState) => QueueState) {
  state = updater(state);
  emit();
}

function patch(id: string, fn: (item: QueueItem) => Partial<QueueItem>) {
  set((s) => ({ ...s, items: s.items.map((it) => (it.id === id ? { ...it, ...fn(it) } : it)) }));
}

function move(id: string, to: JobState, extra: Partial<QueueItem> = {}) {
  patch(id, (it) => {
    if (it.state !== to && !canTransition(it.state, to)) return {};
    return { state: to, ...extra };
  });
}

export function getState(): QueueState {
  return state;
}

export function useQueue<T>(selector: (s: QueueState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selector(state),
  );
}

/* ---------------- files in ---------------- */

export async function addFiles(files: Iterable<File>, device: 'desktop' | 'mobile' = 'desktop'): Promise<void> {
  const limits = BATCH_LIMITS[device];
  const incoming = [...files];
  const room = limits.maxFiles - state.items.length;
  if (room <= 0) {
    setNotice(`The queue holds up to ${limits.maxFiles} files. Remove some to add more.`);
    return;
  }
  const accepted = incoming.slice(0, room);
  if (incoming.length > room) setNotice(`Only ${room} more file${room === 1 ? '' : 's'} fit in the queue (limit ${limits.maxFiles}).`);
  const total = state.items.reduce((n, i) => n + i.size, 0) + accepted.reduce((n, f) => n + f.size, 0);
  if (total > limits.maxTotalBytes) {
    setNotice(`Queued files can total at most ${formatBytes(limits.maxTotalBytes)} at once. Convert or remove some first.`);
    return;
  }
  const newItems: QueueItem[] = accepted.map((file) => ({
    id: crypto.randomUUID(),
    file,
    name: sanitizeFilename(file.name),
    size: file.size,
    detection: null,
    formatId: null,
    state: 'queued',
    targetOverride: null,
    requested: false,
    progress: null,
    warnings: [],
    error: null,
    outputs: [],
    elapsedMs: null,
    doneTargetId: null,
    doneKey: null,
    trim: null,
  }));
  set((s) => ({ ...s, items: [...s.items, ...newItems] }));
  for (const item of newItems) void inspect(item.id);
}

async function inspect(id: string) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  move(id, 'inspecting');
  try {
    const { head, tail } = await readDetectSlices(item.file);
    const detection = detectFormat({ name: item.name, size: item.size, head, tail });
    const warnings: string[] = [];
    if (detection.note) warnings.push(detection.note);
    move(id, 'ready', { detection, formatId: detection.formatId, warnings });
    const label = detection.formatId ? (getFormat(detection.formatId)?.label ?? detection.formatId) : 'an unknown format';
    announce(`${item.name} added — detected as ${label}.`);
  } catch {
    move(id, 'ready', { detection: null, formatId: null, warnings: ['The file could not be read.'] });
  }
}

export function setNotice(notice: string | null) {
  set((s) => ({ ...s, notice }));
}

export function removeItem(id: string) {
  controllers.get(id)?.abort();
  controllers.delete(id);
  set((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }));
}

export function clearAll() {
  for (const c of controllers.values()) c.abort();
  controllers.clear();
  set((s) => ({ ...s, items: [], notice: null }));
}

export function reorder(id: string, delta: number) {
  set((s) => {
    const idx = s.items.findIndex((i) => i.id === id);
    const to = idx + delta;
    if (idx < 0 || to < 0 || to >= s.items.length) return s;
    const items = [...s.items];
    const [it] = items.splice(idx, 1);
    items.splice(to, 0, it!);
    return { ...s, items };
  });
}

/* ---------------- targets & options ---------------- */

export function setBatchTarget(targetFormat: string | null) {
  set((s) => ({ ...s, batchTarget: targetFormat }));
}

export function setOverride(id: string, targetId: string | null) {
  patch(id, () => ({ targetOverride: targetId }));
}

export function setOptions(schemaId: string, values: Record<string, unknown>) {
  set((s) => ({ ...s, options: { ...s.options, [schemaId]: { ...(s.options[schemaId] ?? {}), ...values } } }));
}

export function optionsFor(schemaId: string): Record<string, unknown> {
  return state.options[schemaId] ?? {};
}

/** Identifies a run: the target, the user's settings for its final step and this file's trim. */
export function runKey(target: Target, item?: QueueItem): string {
  const final = target.edges[target.edges.length - 1]!;
  const trim = final.optionsSchemaId === 'media' && item?.trim ? `|${item.trim.start}-${item.trim.end}` : '';
  return `${target.id}|${JSON.stringify(optionsFor(final.optionsSchemaId))}${trim}`;
}

export function setTrim(id: string, start: number, end: number, duration: number) {
  patch(id, () => ({ trim: { start, end, duration } }));
}

/** Media options for one file: the shared settings plus that file's own trim. */
function withTrim(item: QueueItem, schemaId: string, options: Record<string, unknown>): Record<string, unknown> {
  if (schemaId !== 'media') return options;
  const t = item.trim;
  // No trim chosen, or the whole file: keep everything (0 = from the start / to the end).
  if (!t) return { ...options, trimStart: 0, trimEnd: 0 };
  return { ...options, trimStart: t.start > 0.01 ? t.start : 0, trimEnd: t.end < t.duration - 0.05 ? t.end : 0 };
}

/* ---------------- running ---------------- */

// Heavy jobs run one at a time: big decode buffers, WASM codecs, or (media) a whole file in memory plus encoders.
const HEAVY = new Set(['raster', 'svg-raster', 'pdf-render', 'pdf-text', 'image-pdf', 'pdf-lib', 'media', 'vectorize', 'archive', 'docx-pdf']);

function running(): QueueItem[] {
  return state.items.filter((i) => i.state === 'processing' || i.state === 'validating');
}

export function requestRun(id: string, targetId: string) {
  patch(id, () => ({ requested: true, targetOverride: targetId }));
  const item = state.items.find((i) => i.id === id);
  if (item && (item.state === 'completed' || item.state === 'failed' || item.state === 'cancelled')) {
    move(id, 'ready', { error: null, outputs: [], progress: null, elapsedMs: null, doneTargetId: null, doneKey: null });
  }
  schedule();
}

function isHeavy(target: Target): boolean {
  return target.edges.some((e) => HEAVY.has(e.adapter));
}

export function cancel(id: string) {
  const c = controllers.get(id);
  if (c) c.abort();
  else patch(id, () => ({ requested: false }));
}

function schedule() {
  const active = running();
  const heavyActive = active.filter((i) => {
    const t = targetById(i.targetOverride);
    return t ? isHeavy(t) : false;
  }).length;
  const lightActive = active.length - heavyActive;
  for (const item of state.items) {
    if (!item.requested || item.state !== 'ready' || !item.targetOverride) continue;
    const target = targetById(item.targetOverride);
    if (!target) continue;
    const heavy = isHeavy(target);
    if (heavy && heavyActive >= CONCURRENCY.heavy) continue;
    if (!heavy && lightActive >= CONCURRENCY.light) continue;
    void execute(item.id, target);
    return schedule();
  }
}

async function execute(id: string, target: Target) {
  const item = state.items.find((i) => i.id === id);
  if (!item || !item.formatId) return;
  // Only the final step is user-configurable; intermediate steps run with their defaults.
  const stepOptions: Record<string, unknown>[] = [];
  for (const [i, edge] of target.edges.entries()) {
    const isFinal = i === target.edges.length - 1;
    const parsed = parseOptions(edge.optionsSchemaId, isFinal ? withTrim(item, edge.optionsSchemaId, optionsFor(edge.optionsSchemaId)) : {});
    if (!parsed.ok) {
      move(id, 'failed', { requested: false, error: { code: 'invalid_options', message: parsed.error, hint: 'Adjust the settings and try again.' } });
      return;
    }
    stepOptions.push(parsed.options);
  }
  const controller = new AbortController();
  controllers.set(id, controller);
  move(id, 'processing', { requested: false, progress: { ratio: null }, warnings: item.detection?.note ? [item.detection.note] : [], error: null });
  const steps = target.edges.length;
  const started = performance.now();
  try {
    let current: { name: string; formatId: string; blob: Blob } = { name: item.name, formatId: item.formatId, blob: item.file };
    let produced: OutputItem[] = [];
    for (const [i, edge] of target.edges.entries()) {
      const stepLabel = steps > 1 ? `Step ${i + 1} of ${steps}: ${getFormat(edge.from === 'image' ? current.formatId : edge.from)?.label ?? edge.from} → ${getFormat(edge.to)?.label ?? edge.to}` : undefined;
      if (stepLabel) patch(id, () => ({ progress: { ratio: i / steps, label: stepLabel } }));
      const result = await runJob({
        edge,
        inputs: [{ id: `${id}:${i}`, name: current.name, formatId: current.formatId, blob: current.blob }],
        options: stepOptions[i]!,
        signal: controller.signal,
        onEvent: (e) => {
          if (e.type === 'progress') {
            const ratio = e.ratio === null ? (steps > 1 ? i / steps : null) : (i + e.ratio) / steps;
            const label = stepLabel ?? e.label;
            patch(id, () => ({ progress: { ratio, ...(label ? { label } : {}) } }));
          }
          if (e.type === 'warning') patch(id, (it) => ({ warnings: [...it.warnings, e.message] }));
          if (e.type === 'validating' && i === steps - 1) move(id, 'validating');
        },
      });
      produced = result.outputs.map((o) => ({
        id: crypto.randomUUID(),
        name: o.name,
        formatId: o.formatId,
        mime: o.mime,
        blob: new Blob([o.bytes.slice().buffer as ArrayBuffer], { type: o.mime }),
        ...(o.width ? { width: o.width } : {}),
        ...(o.height ? { height: o.height } : {}),
        ...(o.pages ? { pages: o.pages } : {}),
      }));
      const next = produced[0];
      if (i < steps - 1) {
        // Routes only chain single-output steps (enforced by the router).
        if (!next || produced.length !== 1) throw new JobFailed({ code: 'internal', message: 'An intermediate step produced an unexpected result.', hint: 'Try a direct conversion instead.' });
        current = { name: next.name, formatId: next.formatId, blob: next.blob };
      }
    }
    if (state.items.find((i) => i.id === id)?.state === 'processing') move(id, 'validating');
    move(id, 'completed', { outputs: produced, elapsedMs: Math.round(performance.now() - started), progress: null, doneTargetId: target.id, doneKey: runKey(target, item) });
    announce(`${item.name} converted to ${getFormat(target.to)?.label ?? target.to}.`);
  } catch (err) {
    const error = err instanceof JobFailed ? err.error : { code: 'internal' as const, message: 'The conversion failed.', hint: 'Try again.' };
    if (error.code === 'cancelled') {
      move(id, 'cancelled', { progress: null, outputs: [] });
      announce(`${item.name}: cancelled.`);
    } else {
      move(id, 'failed', { progress: null, error, outputs: [] });
      announce(`${item.name} failed: ${error.message}`);
    }
  } finally {
    controllers.delete(id);
    schedule();
  }
}

/** Use an output as a new input (chain another transformation). */
export async function reuseOutput(output: OutputItem) {
  await addFiles([new File([output.blob], output.name, { type: output.mime })]);
}
