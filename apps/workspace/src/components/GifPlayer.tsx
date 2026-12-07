import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

export interface PlayerFrame {
  data: ImageData;
  delay: number;
}

/**
 * Plays an animation with each frame's own timing (like a browser shows a GIF), with
 * play/pause, frame stepping and a scrubber. Space toggles playback when focused.
 * Autoplays unless the user prefers reduced motion.
 */
export function GifPlayer({ frames, onIndex }: { frames: PlayerFrame[]; onIndex?: (i: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const total = frames.reduce((t, f) => t + f.delay, 0);

  // Keep the index valid when the frame list changes (an edit can add or remove frames).
  useEffect(() => setIndex((i) => (i < frames.length ? i : 0)), [frames]);

  // Draw the current frame.
  useEffect(() => {
    const f = frames[index];
    const c = canvas.current;
    if (!f || !c) return;
    if (c.width !== f.data.width || c.height !== f.data.height) {
      c.width = f.data.width;
      c.height = f.data.height;
    }
    c.getContext('2d')!.putImageData(f.data, 0, 0);
    onIndex?.(index);
  }, [frames, index, onIndex]);

  // Advance with each frame's own delay.
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const f = frames[index];
    const t = setTimeout(() => setIndex((i) => (i + 1) % frames.length), Math.max(20, f?.delay ?? 100));
    return () => clearTimeout(t);
  }, [playing, index, frames]);

  const step = (d: number) => {
    setPlaying(false);
    setIndex((i) => (i + d + frames.length) % frames.length);
  };
  const elapsed = frames.slice(0, index).reduce((t, f) => t + f.delay, 0);

  return (
    <div
      className="player"
      tabIndex={0}
      aria-label="Animation preview. Space plays or pauses; arrow keys step through frames."
      onKeyDown={(e) => {
        if (e.key === ' ') {
          e.preventDefault();
          setPlaying((p) => !p);
        } else if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'ArrowLeft') step(-1);
      }}
    >
      <div className="player__stage">
        <canvas ref={canvas} className={`player__canvas${(frames[0]?.data.width ?? 999) < 240 ? ' is-small' : ''}`} data-testid="gif-player" data-playing={playing ? 'true' : 'false'} />
      </div>
      <div className="player__bar">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => step(-1)} aria-label="Previous frame">
          <ChevronLeft aria-hidden />
        </button>
        <button type="button" className="btn btn--sm player__play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'} data-testid="gif-play">
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => step(1)} aria-label="Next frame">
          <ChevronRight aria-hidden />
        </button>
        <input
          className="player__scrub"
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={index}
          aria-label="Frame"
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
        />
        <span className="player__time" aria-live="off">
          {index + 1}/{frames.length} · {(elapsed / 1000).toFixed(2)} / {(total / 1000).toFixed(2)} s
        </span>
      </div>
    </div>
  );
}
