/**
 * Job model and state machine (spec §2.3).
 *
 *   queued -> inspecting -> ready -> processing -> validating -> completed
 *   any non-terminal -> failed | cancelled
 *   cloud path (disabled at launch): ready -> awaiting_consent -> uploading ->
 *     queued_remote -> running_remote -> downloading -> validating
 */
import { z } from 'zod';
import { ERROR_CODES } from './errors.js';

export const JOB_STATES = [
  'queued',
  'inspecting',
  'ready',
  'processing',
  'validating',
  'completed',
  'failed',
  'cancelled',
  'awaiting_consent',
  'uploading',
  'queued_remote',
  'running_remote',
  'downloading',
] as const;

export type JobState = (typeof JOB_STATES)[number];

const TERMINAL: ReadonlySet<JobState> = new Set(['completed', 'failed', 'cancelled']);

const TRANSITIONS: Record<JobState, readonly JobState[]> = {
  queued: ['inspecting'],
  inspecting: ['ready'],
  ready: ['processing', 'awaiting_consent', 'ready'],
  processing: ['validating'],
  validating: ['completed'],
  awaiting_consent: ['uploading', 'ready'],
  uploading: ['queued_remote'],
  queued_remote: ['running_remote'],
  running_remote: ['downloading'],
  downloading: ['validating'],
  // A finished or failed job can be retried or re-targeted from `ready`.
  completed: ['ready'],
  failed: ['ready'],
  cancelled: ['ready'],
};

export function isTerminal(state: JobState): boolean {
  return TERMINAL.has(state);
}

export function canTransition(from: JobState, to: JobState): boolean {
  if (to === 'failed' || to === 'cancelled') return !TERMINAL.has(from);
  return TRANSITIONS[from].includes(to);
}

export function transition(from: JobState, to: JobState): JobState {
  if (!canTransition(from, to)) throw new Error(`Illegal job transition ${from} -> ${to}`);
  return to;
}

/* ---------------- worker message protocol (validated with zod) ---------------- */

export const InputDescriptorSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  formatId: z.string().min(1),
  size: z.number().int().nonnegative(),
});

export const JobRequestSchema = z.object({
  id: z.string().min(1),
  edgeId: z.string().min(1),
  inputs: z.array(InputDescriptorSchema).min(1),
  options: z.record(z.string(), z.unknown()),
  allowCloud: z.literal(false),
});
export type JobRequest = z.infer<typeof JobRequestSchema>;

export const WorkerRunMessageSchema = z.object({
  type: z.literal('run'),
  job: JobRequestSchema,
  /** Input bytes, transferred (not copied) into the worker. */
  buffers: z.array(z.instanceof(ArrayBuffer)),
});
export type WorkerRunMessage = z.infer<typeof WorkerRunMessageSchema>;

export const OutputDescriptorSchema = z.object({
  name: z.string().min(1),
  formatId: z.string().min(1),
  mime: z.string().min(1),
  buffer: z.instanceof(ArrayBuffer),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  pages: z.number().int().positive().optional(),
});
export type OutputDescriptor = z.infer<typeof OutputDescriptorSchema>;

export const WorkerEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), ratio: z.number().min(0).max(1).nullable(), label: z.string().optional() }),
  z.object({ type: z.literal('warning'), message: z.string() }),
  z.object({ type: z.literal('validating') }),
  z.object({ type: z.literal('done'), outputs: z.array(OutputDescriptorSchema), warnings: z.array(z.string()) }),
  z.object({
    type: z.literal('error'),
    error: z.object({ code: z.enum(ERROR_CODES), message: z.string(), hint: z.string() }),
  }),
]);
export type WorkerEvent = z.infer<typeof WorkerEventSchema>;
