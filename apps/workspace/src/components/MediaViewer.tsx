import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useObjectUrl } from '../lib/useObjectUrl';

// Peaks are measured finely, then grouped into as many bars as fit (about one per 6 px).
const BARS = 480;
/** Decoding the whole file for a waveform is skipped above this size (the player still works). */
const MAX_WAVEFORM_BYTES = 80 * 1024 * 1024;

/** Peak level per bar, 0–1, from the decoded audio. Null when the browser cannot decode it. */
function useWaveform(blob: Blob): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    if (blob.size > MAX_WAVEFORM_BYTES) return;
    let live = true;
    void (async () => {
      try {
        // An offline context decodes without needing a user gesture or an audio device.
        const ctx = new OfflineAudioContext(1, 1, 44_100);
        const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
        const data = audio.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / BARS));
        // Loudness (RMS) per slice, not the peak: mastered music hits the peak almost
        // everywhere, which draws a flat block. RMS follows verses, drops and fades.
        const out: number[] = [];
        for (let b = 0; b < BARS; b++) {
          let sum = 0;
          let n = 0;
          for (let i = b * step, end = Math.min(data.length, i + step); i < end; i += 2) {
            const v = data[i]!;
            sum += v * v;
            n++;
          }
          out.push(n ? Math.sqrt(sum / n) : 0);
        }
        // Stretch between the quiet and loud ends of this file (5th–98th percentile), then a
        // gentle curve, so dynamics read clearly without one spike flattening everything else.
        const sorted = [...out].sort((a, b) => a - b);
        const lo = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
        const hi = Math.max(lo + 1e-6, sorted[Math.floor(sorted.length * 0.98)] ?? 1);
        const shaped = out.map((x) => {
          const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
          return x < 1e-4 ? 0.04 : 0.1 + 0.9 * Math.pow(t, 1.35);
        });
        if (live) setPeaks(shaped);
      } catch {
        // No waveform (no audio track, or a codec the browser cannot decode): plain bar instead.
      }
    })();
    return () => {
      live = false;
    };
  }, [blob]);
  return peaks;
}

/**
 * Player for a finished audio or video result: our own controls, and a waveform you can click
 * or drag to seek (a plain progress bar when there is no audio to draw).
 */
export function MediaViewer({ blob, kind, label }: { blob: Blob; kind: 'audio' | 'video'; label: string }) {
  const url = useObjectUrl(blob);
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const peaks = useWaveform(blob);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const dragging = useRef(false);

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    if (!g) return;
    const style = getComputedStyle(c);
    const played = style.color;
    const rest = style.getPropertyValue('--wave-rest').trim() || 'rgba(128,128,128,0.45)';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const ratio = duration ? time / duration : 0;
    if (peaks) {
      const n = Math.max(24, Math.floor(w / 6));
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        const from = Math.floor((i / n) * peaks.length);
        const to = Math.max(from + 1, Math.floor(((i + 1) / n) * peaks.length));
        let p = 0;
        for (let k = from; k < to; k++) p = Math.max(p, peaks[k]!);
        const bh = Math.max(3, p * (h - 4));
        g.fillStyle = (i + 0.5) / n <= ratio ? played : rest;
        g.fillRect(Math.round(i * bw + bw * 0.18), Math.round((h - bh) / 2), Math.max(2, Math.round(bw * 0.64)), Math.round(bh));
      }
    } else {
      g.fillStyle = rest;
      g.fillRect(0, h / 2 - 1.5, w, 3);
      g.fillStyle = played;
      g.fillRect(0, h / 2 - 1.5, w * ratio, 3);
    }
    // Playhead: a slim line.
    g.fillStyle = played;
    g.fillRect(Math.min(w - 2, w * ratio), 0, 2, h);
  }, [peaks, time, duration]);

  useEffect(draw, [draw]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    const m = media.current;
    if (!m) return;
    let raf = 0;
    const tick = () => {
      setTime(m.currentTime);
      if (!m.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
      setTime(m.currentTime);
    };
    const onMeta = () => setDuration(Number.isFinite(m.duration) ? m.duration : 0);
    const onTime = () => setTime(m.currentTime);
    m.addEventListener('play', onPlay);
    m.addEventListener('pause', onPause);
    m.addEventListener('ended', onPause);
    m.addEventListener('loadedmetadata', onMeta);
    m.addEventListener('durationchange', onMeta);
    m.addEventListener('timeupdate', onTime);
    return () => {
      cancelAnimationFrame(raf);
      m.removeEventListener('play', onPlay);
      m.removeEventListener('pause', onPause);
      m.removeEventListener('ended', onPause);
      m.removeEventListener('loadedmetadata', onMeta);
      m.removeEventListener('durationchange', onMeta);
      m.removeEventListener('timeupdate', onTime);
    };
  }, [url]);

  useEffect(() => {
    if (media.current) media.current.muted = muted;
  }, [muted]);

  const toggle = () => {
    const m = media.current;
    if (!m) return;
    if (m.paused) void m.play();
    else m.pause();
  };
  const seekTo = (t: number) => {
    const m = media.current;
    if (!m || !duration) return;
    m.currentTime = Math.max(0, Math.min(duration, t));
    setTime(m.currentTime);
  };
  const fromPointer = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    seekTo(((e.clientX - r.left) / r.width) * duration);
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const d = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    if (d) {
      e.preventDefault();
      seekTo(time + d);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
  };
  const fmt = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;

  return (
    <div className={`viewer viewer--${kind}`} data-testid="media-viewer">
      {kind === 'video' ? (
        <video ref={media} className="viewer__video" src={url} playsInline preload="metadata" onClick={toggle} aria-label={`${label}: video`} />
      ) : (
        <audio ref={media} src={url} preload="metadata" aria-label={`${label}: audio`} />
      )}
      <div className="viewer__row">
        <button type="button" className="btn btn--sm btn--icon" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} data-testid="viewer-play">
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <canvas
          ref={canvas}
          className="viewer__wave"
          role="slider"
          tabIndex={0}
          aria-label={`Position in ${label}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
          onKeyDown={onKey}
          onPointerDown={(e) => {
            dragging.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Capture only keeps the drag when the pointer leaves the bar.
            }
            fromPointer(e);
          }}
          onPointerMove={(e) => dragging.current && fromPointer(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        />
        <span className="viewer__time">
          {fmt(time)} / {fmt(duration)}
        </span>
        <button type="button" className="btn btn--ghost btn--sm btn--icon" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted}>
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </button>
      </div>
    </div>
  );
}
