import type { ConversionEdge } from '@filelynx/core';

export interface EngineInput {
  name: string;
  formatId: string;
  bytes: Uint8Array;
}

export interface EngineOutput {
  name: string;
  formatId: string;
  mime: string;
  bytes: Uint8Array;
  width?: number;
  height?: number;
  pages?: number;
}

export interface EngineContext {
  signal: AbortSignal;
  /** ratio is null when progress is not measurable (indeterminate). */
  progress(ratio: number | null, label?: string): void;
  warn(message: string): void;
}

export type AdapterFn = (
  edge: ConversionEdge,
  inputs: EngineInput[],
  options: Record<string, unknown>,
  ctx: EngineContext,
) => Promise<EngineOutput[]>;

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
}

/** Copy into a fresh ArrayBuffer-backed Uint8Array (needed for Blob/transfer typing). */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer) {
    return bytes.buffer;
  }
  return bytes.slice().buffer as ArrayBuffer;
}

export function blobOf(bytes: Uint8Array, type: string): Blob {
  return new Blob([toArrayBuffer(bytes)], { type });
}
