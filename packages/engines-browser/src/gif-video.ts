/**
 * Animation → MP4/WebM with Mediabunny and WebCodecs (GIF Studio export). Video has no
 * transparency, so transparent pixels are composited onto white; H.264 needs even
 * dimensions, so an odd last row/column is trimmed. Each GIF frame becomes one video
 * frame with its own duration, so timing is exact.
 */
import type { Anim } from './gif.js';

const PREFERRED = { mp4: ['avc', 'vp9', 'av1', 'hevc'], webm: ['vp9', 'vp8', 'av1'] } as const;

export async function animToVideo(
  a: Anim,
  container: 'mp4' | 'webm',
  quality: 'high' | 'medium' | 'low',
  repeat: number,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; mime: string; codec: string; width: number; height: number }> {
  const mb = await import('mediabunny');
  const width = a.width - (a.width % 2);
  const height = a.height - (a.height % 2);
  if (width < 2 || height < 2) throw new Error('The animation is too small to save as video (at least 2 × 2 pixels).');
  let codec: string | null = null;
  for (const c of PREFERRED[container]) {
    if (await mb.canEncodeVideo(c, { width, height })) {
      codec = c;
      break;
    }
  }
  if (!codec) throw new Error(`This browser has no ${container.toUpperCase()} video encoder. Try ${container === 'mp4' ? 'WebM' : 'MP4'}, or Chrome/Edge.`);
  const output = new mb.Output({
    format: container === 'mp4' ? new mb.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mb.WebMOutputFormat(),
    target: new mb.BufferTarget(),
  });
  const source = new mb.VideoSampleSource({ codec: codec as 'avc', bitrate: quality === 'high' ? mb.QUALITY_HIGH : quality === 'medium' ? mb.QUALITY_MEDIUM : mb.QUALITY_LOW });
  output.addVideoTrack(source);
  await output.start();

  const times = Math.max(1, Math.min(20, Math.round(repeat)));
  const total = a.frames.length * times;
  const buf = new Uint8ClampedArray(width * height * 4);
  let t = 0;
  let done = 0;
  for (let r = 0; r < times; r++) {
    for (const f of a.frames) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      // Copy rows (dropping an odd last column/row) and flatten transparency onto white.
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const s = (y * a.width + x) * 4;
          const d = (y * width + x) * 4;
          const al = f.rgba[s + 3]! / 255;
          buf[d] = f.rgba[s]! * al + 255 * (1 - al);
          buf[d + 1] = f.rgba[s + 1]! * al + 255 * (1 - al);
          buf[d + 2] = f.rgba[s + 2]! * al + 255 * (1 - al);
          buf[d + 3] = 255;
        }
      }
      const duration = f.delay / 1000;
      const sample = new mb.VideoSample(buf, { format: 'RGBA', codedWidth: width, codedHeight: height, timestamp: t, duration });
      await source.add(sample, done === 0 ? { keyFrame: true } : undefined);
      sample.close();
      t += duration;
      onProgress?.(++done / total);
    }
  }
  source.close();
  await output.finalize();
  const bytes = new Uint8Array((output.target as InstanceType<typeof mb.BufferTarget>).buffer!);
  return { bytes, mime: container === 'mp4' ? 'video/mp4' : 'video/webm', codec, width, height };
}
