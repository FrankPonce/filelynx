/**
 * Turning images and video into RGBA frames on the main thread. Decoding uses the
 * browser's own decoders (createImageBitmap, <video>), so it supports exactly what
 * this browser supports and nothing is sent anywhere.
 */

export interface RawFrame {
  rgba: ArrayBuffer;
  delay: number;
}

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser cannot draw images (canvas unavailable).');
  return { c, ctx };
}

export function fitInside(w: number, h: number, maxSide: number): { width: number; height: number } {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/**
 * Images → frames, all the size of the first image (fitted inside maxSide).
 * Other images are scaled to fit and centred ("contain") on the background.
 */
export async function framesFromImages(
  files: File[],
  opts: { maxSide: number; delay: number; background: string | null; onProgress?: (r: number) => void },
): Promise<{ width: number; height: number; frames: RawFrame[]; failed: string[] }> {
  const bitmaps: { name: string; bmp: ImageBitmap }[] = [];
  const failed: string[] = [];
  for (const f of files) {
    try {
      bitmaps.push({ name: f.name, bmp: await createImageBitmap(f) });
    } catch {
      failed.push(f.name);
    }
  }
  if (!bitmaps.length) return { width: 0, height: 0, frames: [], failed };
  const first = bitmaps[0]!.bmp;
  const { width, height } = fitInside(first.width, first.height, opts.maxSide);
  const { ctx } = canvas2d(width, height);
  const frames: RawFrame[] = [];
  bitmaps.forEach(({ bmp }, i) => {
    ctx.clearRect(0, 0, width, height);
    if (opts.background) {
      ctx.fillStyle = opts.background;
      ctx.fillRect(0, 0, width, height);
    }
    const s = Math.min(width / bmp.width, height / bmp.height);
    const dw = bmp.width * s;
    const dh = bmp.height * s;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, (width - dw) / 2, (height - dh) / 2, dw, dh);
    frames.push({ rgba: ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer, delay: opts.delay });
    bmp.close();
    opts.onProgress?.((i + 1) / bitmaps.length);
  });
  return { width, height, frames, failed };
}

export async function imageToRgba(file: File): Promise<{ rgba: ArrayBuffer; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const { ctx } = canvas2d(bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return { rgba: ctx.getImageData(0, 0, bmp.width, bmp.height).data.buffer as ArrayBuffer, width: bmp.width, height: bmp.height };
}

export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
}

/** Load a video file into a muted, detached <video> element and read its size and duration. */
export async function openVideo(file: File): Promise<{ video: HTMLVideoElement; meta: VideoMeta; dispose: () => void }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  const dispose = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('This browser cannot play this video format. Try MP4 (H.264) or WebM.'));
    });
    // Some files report Infinity until the end is seeked once.
    if (!Number.isFinite(video.duration)) {
      video.currentTime = 1e7;
      await once(video, 'seeked');
      video.currentTime = 0;
      await once(video, 'seeked');
    }
  } catch (e) {
    dispose();
    throw e;
  }
  return { video, meta: { duration: video.duration, width: video.videoWidth, height: video.videoHeight }, dispose };
}

function once(el: HTMLMediaElement, ev: string, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      el.removeEventListener(ev, done);
      reject(new Error('The video did not respond while seeking. It may be damaged or use an unsupported codec.'));
    }, timeoutMs);
    function done() {
      clearTimeout(t);
      el.removeEventListener(ev, done);
      resolve();
    }
    el.addEventListener(ev, done);
  });
}

/** Sample frames by seeking: exact timestamps, independent of playback speed. */
/** The capture times framesFromVideo uses: one every 1/fps from start, stopping before end. */
export function captureTimes(start: number, end: number, fps: number): number[] {
  const times: number[] = [];
  const step = 1 / fps;
  for (let t = start; t < end - 1e-6; t += step) times.push(t);
  return times;
}

export interface ClipPlan {
  frames: number;
  width: number;
  height: number;
  /** Over the frame-count or memory limit: capture would fail at the end, so do not start. */
  over: boolean;
  /** Highest frame rate (1–30) that fits this clip length, or 0 if none does. */
  maxFps: number;
  /** Longest clip (seconds, one decimal) that fits at this frame rate. */
  maxLength: number;
}

/** Checks a video clip against the GIF limits before any frame is captured. */
export function planClip(
  video: { width: number; height: number },
  clip: { start: number; end: number; fps: number; maxSide: number },
  limits: { maxFrames: number; maxTotalPixels: number },
): ClipPlan {
  const { width, height } = fitInside(video.width, video.height, clip.maxSide);
  const fits = (start: number, end: number, fps: number) => {
    const n = captureTimes(start, end, fps).length;
    return n <= limits.maxFrames && n * width * height <= limits.maxTotalPixels;
  };
  const frames = captureTimes(clip.start, clip.end, clip.fps).length;
  let maxFps = 0;
  for (let f = 30; f >= 1; f--) if (fits(clip.start, clip.end, f)) {
    maxFps = f;
    break;
  }
  const perSecond = Math.min(limits.maxFrames, Math.floor(limits.maxTotalPixels / (width * height)));
  let maxLength = Math.floor((perSecond / clip.fps) * 10) / 10;
  while (maxLength > 0.1 && !fits(clip.start, clip.start + maxLength, clip.fps)) maxLength = Math.round((maxLength - 0.1) * 10) / 10;
  return { frames, width, height, over: !fits(clip.start, clip.end, clip.fps), maxFps, maxLength };
}

export async function framesFromVideo(
  video: HTMLVideoElement,
  opts: { start: number; end: number; fps: number; maxSide: number; signal?: AbortSignal; onProgress?: (r: number) => void },
): Promise<{ width: number; height: number; frames: RawFrame[] }> {
  const { width, height } = fitInside(video.videoWidth, video.videoHeight, opts.maxSide);
  const { ctx } = canvas2d(width, height);
  const delay = Math.round(1000 / opts.fps / 10) * 10;
  const times = captureTimes(opts.start, opts.end, opts.fps);
  const frames: RawFrame[] = [];
  for (let i = 0; i < times.length; i++) {
    if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const t = Math.min(times[i]!, Math.max(0, video.duration - 0.001));
    if (Math.abs(video.currentTime - t) > 1e-4) {
      video.currentTime = t;
      await once(video, 'seeked');
    }
    ctx.drawImage(video, 0, 0, width, height);
    frames.push({ rgba: ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer, delay });
    opts.onProgress?.((i + 1) / times.length);
  }
  return { width, height, frames };
}

export type CaptionPosition = 'top' | 'bottom' | 'center';

/**
 * Caption layer: bold white text with a dark outline, sized relative to the frame,
 * wrapped to the width. Returned as RGBA the size of the output frame.
 */
export function captionLayer(text: string, width: number, height: number, position: CaptionPosition, scale = 1, color = '#ffffff', outline = true): ArrayBuffer | null {
  const clean = text.trim();
  if (!clean) return null;
  const { ctx } = canvas2d(width, height);
  const size = Math.max(10, Math.round(Math.min(width, height) * 0.11 * scale));
  ctx.font = `800 ${size}px "Figtree Variable", Figtree, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // Word wrap.
  const maxW = width * 0.92;
  const lines: string[] = [];
  for (const para of clean.split(/\n/)) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxW && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
  }
  const lh = size * 1.15;
  const block = lh * lines.length;
  const pad = size * 0.5;
  const top = position === 'top' ? pad + lh / 2 : position === 'bottom' ? height - pad - block + lh / 2 : (height - block) / 2 + lh / 2;
  ctx.lineWidth = Math.max(2, size / 7);
  // Outline in the opposite tone of the text, so it reads on any background.
  const n = parseInt(color.slice(1), 16);
  const light = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140;
  ctx.strokeStyle = light ? 'rgba(0,0,0,0.9)' : 'rgba(255,255,255,0.9)';
  ctx.fillStyle = color;
  lines.forEach((l, i) => {
    if (outline) ctx.strokeText(l, width / 2, top + i * lh);
    ctx.fillText(l, width / 2, top + i * lh);
  });
  return ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer;
}
