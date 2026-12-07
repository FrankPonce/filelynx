/**
 * Main-thread handle on a GIF Studio session worker. One request runs at a time;
 * cancel() stops the running render between frames without losing the source.
 */
import type { GifInfo, GifRequest, GifResponse, WireEncode, WirePlan } from './gif-protocol.js';

export type { GifInfo, WireEncode, WirePlan } from './gif-protocol.js';
export { GIF_LIMITS, MIN_DELAY_MS, type Effects, type Rect } from './gif.js';

type Pending = { resolve: (r: GifResponse) => void; reject: (e: Error) => void; onProgress?: (ratio: number) => void };

export class GifTaskError extends Error {
  readonly cancelled: boolean;
  constructor(message: string, cancelled: boolean) {
    super(message);
    this.cancelled = cancelled;
  }
}

/** Distributive Omit, so each request variant keeps its own fields. */
type RequestBody = GifRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

export class GifSession {
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, Pending>();

  constructor(mobile: boolean) {
    this.worker = new Worker(new URL('./gif-worker.ts', import.meta.url), { type: 'module', name: 'filelynx-gif' });
    this.worker.onmessage = (e: MessageEvent<GifResponse>) => {
      const msg = e.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      if (msg.type === 'progress') return p.onProgress?.(msg.ratio);
      this.pending.delete(msg.id);
      if (msg.type === 'error') p.reject(new GifTaskError(msg.message, msg.cancelled));
      else p.resolve(msg);
    };
    this.worker.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new GifTaskError(e.message || 'The GIF engine stopped unexpectedly.', false));
      this.pending.clear();
    };
    // Rejected only if the session is closed before the worker answers: nothing to do then.
    this.send({ type: 'init', mobile }).catch(() => undefined);
  }

  private send<T extends GifResponse['type']>(req: RequestBody, transfer: Transferable[] = [], onProgress?: (r: number) => void): Promise<Extract<GifResponse, { type: T }>> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: GifResponse) => void, reject, onProgress });
      this.worker.postMessage({ ...req, id } as GifRequest, transfer);
    });
  }

  async loadGif(bytes: Uint8Array): Promise<GifInfo> {
    return (await this.send<'loaded'>({ type: 'load-gif', bytes }, [bytes.buffer])).info;
  }

  async loadFrames(width: number, height: number, frames: { rgba: ArrayBuffer; delay: number }[]): Promise<GifInfo> {
    return (await this.send<'loaded'>({ type: 'load-frames', width, height, frames }, frames.map((f) => f.rgba))).info;
  }

  async loadSprite(rgba: ArrayBuffer, width: number, height: number, cols: number, rows: number, count?: number, delay?: number): Promise<GifInfo> {
    return (await this.send<'loaded'>({ type: 'load-sprite', rgba, width, height, cols, rows, count, delay }, [rgba])).info;
  }

  async frame(index: number, maxSide: number): Promise<ImageData> {
    const r = await this.send<'frame'>({ type: 'frame', index, maxSide });
    return new ImageData(new Uint8ClampedArray(r.rgba), r.width, r.height);
  }

  async render(plan: WirePlan, encode: WireEncode, onProgress?: (ratio: number) => void): Promise<{ blob: Blob; info: GifInfo; warnings: string[] }> {
    const transfer = plan.overlay ? [plan.overlay] : [];
    const r = await this.send<'rendered'>({ type: 'render', plan, encode }, transfer, onProgress);
    return { blob: new Blob([r.bytes], { type: 'image/gif' }), info: r.info, warnings: r.warnings };
  }

  async framesZip(plan: WirePlan, baseName: string, onProgress?: (ratio: number) => void): Promise<{ blob: Blob; count: number }> {
    const transfer = plan.overlay ? [plan.overlay] : [];
    const r = await this.send<'zipped'>({ type: 'frames-zip', plan, baseName }, transfer, onProgress);
    return { blob: new Blob([r.bytes], { type: 'application/zip' }), count: r.count };
  }

  /** Apply a plan (scaled to the preview size) to the preview copy; frames for the player. */
  async preview(plan: WirePlan): Promise<{ width: number; height: number; frames: { data: ImageData; delay: number }[]; warnings: string[] }> {
    const transfer = plan.overlay ? [plan.overlay] : [];
    const r = await this.send<'previewed'>({ type: 'preview', plan }, transfer);
    return { width: r.width, height: r.height, warnings: r.warnings, frames: r.frames.map((f) => ({ data: new ImageData(new Uint8ClampedArray(f.rgba), r.width, r.height), delay: f.delay })) };
  }

  async thumbs(maxSide: number): Promise<ImageData[]> {
    const r = await this.send<'thumbs'>({ type: 'thumbs', maxSide });
    return r.frames.map((b) => new ImageData(new Uint8ClampedArray(b), r.width, r.height));
  }

  async renderVideo(plan: WirePlan, container: 'mp4' | 'webm', quality: 'high' | 'medium' | 'low', repeat: number, onProgress?: (ratio: number) => void): Promise<{ blob: Blob; codec: string; width: number; height: number }> {
    const transfer = plan.overlay ? [plan.overlay] : [];
    const r = await this.send<'video'>({ type: 'render-video', plan, container, quality, repeat }, transfer, onProgress);
    return { blob: new Blob([r.bytes], { type: r.mime }), codec: r.codec, width: r.width, height: r.height };
  }

  cancel(): void {
    this.worker.postMessage({ type: 'cancel', id: 0 } satisfies GifRequest);
  }

  dispose(): void {
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new GifTaskError('Closed', true));
    this.pending.clear();
  }
}
