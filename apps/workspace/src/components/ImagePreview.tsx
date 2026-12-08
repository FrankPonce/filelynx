import { useEffect, useState } from 'react';
import { GifPlayer, type PlayerFrame } from './GifPlayer';

/** Big enough to judge the image, small enough that a long animation stays light on memory. */
const MAX_SIDE = 480;
const MAX_FRAMES = 400;

interface Decoded {
  frames: PlayerFrame[];
}

/** Frames of an animated image (GIF, animated WebP), decoded on this device with WebCodecs. */
async function decodeFrames(file: File, signal: { cancelled: boolean }): Promise<Decoded | null> {
  const Decoder = (globalThis as { ImageDecoder?: typeof ImageDecoder }).ImageDecoder;
  if (!Decoder || !(await Decoder.isTypeSupported(file.type || 'image/gif'))) return null;
  const decoder = new Decoder({ data: await file.arrayBuffer(), type: file.type || 'image/gif' });
  try {
    await decoder.tracks.ready;
    const count = Math.min(decoder.tracks.selectedTrack?.frameCount ?? 1, MAX_FRAMES);
    if (count < 2) return null;
    const frames: PlayerFrame[] = [];
    let canvas: OffscreenCanvas | null = null;
    for (let i = 0; i < count; i++) {
      if (signal.cancelled) return null;
      const { image } = await decoder.decode({ frameIndex: i });
      const k = Math.min(1, MAX_SIDE / Math.max(image.displayWidth, image.displayHeight));
      const w = Math.max(1, Math.round(image.displayWidth * k));
      const h = Math.max(1, Math.round(image.displayHeight * k));
      canvas ??= new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(image, 0, 0, w, h);
      frames.push({ data: ctx.getImageData(0, 0, w, h), delay: Math.max(20, Math.round((image.duration ?? 100_000) / 1000)) });
      image.close();
    }
    return { frames };
  } finally {
    decoder.close();
  }
}

/**
 * The selected image in the convert queue: animations play in FileLynx's player (with the
 * frame bar), still images show as they are. Browsers without WebCodecs still animate a GIF
 * natively in the <img>.
 */
export function ImagePreview({ file, animated }: { file: File; animated: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<PlayerFrame[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  useEffect(() => {
    if (!animated) return;
    const signal = { cancelled: false };
    decodeFrames(file, signal).then(
      (d) => !signal.cancelled && d && setFrames(d.frames),
      () => undefined, // fall back to the <img>, which animates on its own
    );
    return () => {
      signal.cancelled = true;
    };
  }, [file, animated]);

  if (failed) return <p className="qrow__trimnote">This browser cannot preview this image. It can still be converted.</p>;
  return (
    <div className="qrow__media qrow__image" data-testid="queue-image" onClick={(e) => e.stopPropagation()}>
      {frames ? <GifPlayer frames={frames} /> : url ? <img src={url} alt="" decoding="async" onError={() => setFailed(true)} /> : null}
    </div>
  );
}
