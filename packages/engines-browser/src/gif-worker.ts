/// <reference lib="webworker" />
/**
 * GIF Studio session worker. It holds the source animation for the life of the
 * studio, so the page never keeps hundreds of full frames on the main thread.
 * Messages are handled one at a time; "cancel" is honoured between frames.
 */
import { zipSync } from 'fflate';
import {
  GIF_LIMITS,
  GifError,
  applyPlan,
  checkLimits,
  decodeAnimatedGif,
  duration,
  encodeAnimatedGifAsync,
  fromSpriteSheet,
  resample,
  resize,
  type Anim,
  type EditPlan,
  type EncodeOptions,
  type GifLimits,
} from './gif.js';
import type { GifInfo, GifRequest, GifResponse } from './gif-protocol.js';

declare const self: DedicatedWorkerGlobalScope;

let source: Anim | null = null;
/** Downscaled copy for the live preview (the player), kept in step with `source`. */
let preview: Anim | null = null;
let previewScale = 1;

/** Preview size: at most 480 px, and at most ~40 M pixels across all frames. */
function makePreview(a: Anim) {
  const byArea = Math.sqrt(40_000_000 / Math.max(1, a.frames.length * a.width * a.height));
  previewScale = Math.min(1, 480 / Math.max(a.width, a.height), byArea);
  preview = previewScale < 1 ? resize(a, Math.max(1, Math.round(a.width * previewScale)), Math.max(1, Math.round(a.height * previewScale))) : a;
}
let limits: GifLimits = GIF_LIMITS.desktop;
let cancelled = false;

const post = (msg: GifResponse, transfer: Transferable[] = []) => self.postMessage(msg, transfer);

function info(a: Anim): GifInfo {
  return { width: a.width, height: a.height, frames: a.frames.length, delays: a.frames.map((f) => f.delay), loop: a.loop, duration: duration(a), previewScale };
}

self.onmessage = async (e: MessageEvent<GifRequest>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }
  const signal = { get aborted() { return cancelled; } } as AbortSignal;
  try {
    switch (msg.type) {
      case 'init':
        limits = msg.mobile ? GIF_LIMITS.mobile : GIF_LIMITS.desktop;
        post({ type: 'ok', id: msg.id });
        break;
      case 'load-gif':
        source = decodeAnimatedGif(msg.bytes, limits);
        makePreview(source);
        post({ type: 'loaded', id: msg.id, info: info(source) });
        break;
      case 'load-frames':
        checkLimits(msg.width, msg.height, msg.frames.length, limits);
        source = { width: msg.width, height: msg.height, frames: msg.frames.map((f) => ({ rgba: new Uint8ClampedArray(f.rgba), delay: f.delay })), loop: 0 };
        makePreview(source);
        post({ type: 'loaded', id: msg.id, info: info(source) });
        break;
      case 'load-sprite': {
        const a = fromSpriteSheet(new Uint8ClampedArray(msg.rgba), msg.width, msg.height, msg.cols, msg.rows, { count: msg.count, delay: msg.delay });
        checkLimits(a.width, a.height, a.frames.length, limits);
        source = a;
        makePreview(source);
        post({ type: 'loaded', id: msg.id, info: info(source) });
        break;
      }
      case 'frame': {
        if (!source) throw new GifError('empty', 'Nothing loaded.');
        const f = source.frames[Math.min(source.frames.length - 1, Math.max(0, msg.index))]!;
        const scale = Math.min(1, msg.maxSide / Math.max(source.width, source.height));
        const w = Math.max(1, Math.round(source.width * scale));
        const h = Math.max(1, Math.round(source.height * scale));
        const rgba = scale < 1 ? resample(f.rgba, source.width, source.height, w, h) : f.rgba.slice();
        post({ type: 'frame', id: msg.id, width: w, height: h, rgba: rgba.buffer as ArrayBuffer }, [rgba.buffer as ArrayBuffer]);
        break;
      }
      case 'render': {
        cancelled = false;
        if (!source) throw new GifError('empty', 'Nothing loaded.');
        const plan: EditPlan = { ...msg.plan, overlay: msg.plan.overlay ? new Uint8ClampedArray(msg.plan.overlay) : undefined };
        const { anim, warnings } = applyPlan(source, plan);
        const opts: EncodeOptions = { ...msg.encode, signal, onProgress: (ratio) => post({ type: 'progress', id: msg.id, ratio }) };
        const bytes = await encodeAnimatedGifAsync(anim, opts);
        post({ type: 'rendered', id: msg.id, bytes: bytes.buffer as ArrayBuffer, info: info(anim), warnings }, [bytes.buffer as ArrayBuffer]);
        break;
      }
      case 'preview': {
        if (!preview) throw new GifError('empty', 'Nothing loaded.');
        const { anim, warnings } = applyPlan(preview, { ...msg.plan, overlay: msg.plan.overlay ? new Uint8ClampedArray(msg.plan.overlay) : undefined });
        // Always copy: unedited frames share buffers with the cached preview, and transferring
        // them would detach that cache. Preview frames are small, so copying is cheap.
        const frames = anim.frames.map((f) => ({ rgba: f.rgba.slice().buffer as ArrayBuffer, delay: f.delay }));
        const transfer = frames.map((f) => f.rgba);
        post({ type: 'previewed', id: msg.id, width: anim.width, height: anim.height, frames, warnings }, transfer);
        break;
      }
      case 'thumbs': {
        if (!source) throw new GifError('empty', 'Nothing loaded.');
        const s = Math.min(1, msg.maxSide / Math.max(source.width, source.height));
        const w = Math.max(1, Math.round(source.width * s));
        const h = Math.max(1, Math.round(source.height * s));
        const frames = source.frames.map((f) => (s < 1 ? resample(f.rgba, source!.width, source!.height, w, h) : f.rgba.slice()).buffer as ArrayBuffer);
        post({ type: 'thumbs', id: msg.id, width: w, height: h, frames }, frames);
        break;
      }
      case 'render-video': {
        cancelled = false;
        if (!source) throw new GifError('empty', 'Nothing loaded.');
        const { anim } = applyPlan(source, { ...msg.plan, overlay: msg.plan.overlay ? new Uint8ClampedArray(msg.plan.overlay) : undefined });
        const { animToVideo } = await import('./gif-video.js');
        const r = await animToVideo(anim, msg.container, msg.quality, msg.repeat, (ratio) => post({ type: 'progress', id: msg.id, ratio }), signal);
        post({ type: 'video', id: msg.id, bytes: r.bytes.buffer as ArrayBuffer, mime: r.mime, codec: r.codec, width: r.width, height: r.height }, [r.bytes.buffer as ArrayBuffer]);
        break;
      }
      case 'frames-zip': {
        cancelled = false;
        if (!source) throw new GifError('empty', 'Nothing loaded.');
        const { anim } = applyPlan(source, { ...msg.plan, overlay: msg.plan.overlay ? new Uint8ClampedArray(msg.plan.overlay) : undefined });
        const canvas = new OffscreenCanvas(anim.width, anim.height);
        const ctx = canvas.getContext('2d')!;
        const files: Record<string, [Uint8Array, { level: 0 }]> = {};
        const digits = String(anim.frames.length).length;
        for (let i = 0; i < anim.frames.length; i++) {
          if (cancelled) throw new DOMException('Cancelled', 'AbortError');
          const f = anim.frames[i]!;
          ctx.putImageData(new ImageData(new Uint8ClampedArray(f.rgba), anim.width, anim.height), 0, 0);
          const png = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
          // PNG is already compressed: store it.
          files[`${msg.baseName}-${String(i + 1).padStart(digits, '0')}-${f.delay}ms.png`] = [png, { level: 0 }];
          post({ type: 'progress', id: msg.id, ratio: (i + 1) / anim.frames.length });
        }
        const zip = zipSync(files);
        post({ type: 'zipped', id: msg.id, bytes: zip.buffer as ArrayBuffer, count: anim.frames.length }, [zip.buffer as ArrayBuffer]);
        break;
      }
    }
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    post({ type: 'error', id: msg.id, message: aborted ? 'Cancelled' : err instanceof Error ? err.message : 'Something went wrong.', cancelled: aborted, code: err instanceof GifError ? err.code : undefined });
  }
};
