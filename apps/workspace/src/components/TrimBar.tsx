import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * A video-editor style trim bar: the whole duration as a track, the selected clip between
 * two handles, and a playhead. Drag a handle to trim; click or drag anywhere else on the bar
 * to move the playhead (peek). Handles are sliders for keyboard and screen reader users.
 */
export function TrimBar({
  duration,
  start,
  end,
  maxLength,
  current,
  onChange,
  onSeek,
}: {
  duration: number;
  start: number;
  end: number;
  maxLength: number;
  current: number;
  onChange: (start: number, end: number) => void;
  /** Move the playhead (peek); the player pauses while scrubbing and stays paused on release. */
  onSeek: (t: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: 'start' | 'end' | 'move' | 'head'; offset: number; length: number } | null>(null);
  const [active, setActive] = useState<'start' | 'end' | 'move' | 'head' | null>(null);
  const pct = (t: number) => `${(Math.min(duration, Math.max(0, t)) / Math.max(0.001, duration)) * 100}%`;
  const timeAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * duration * 10) / 10;
  };

  /** Clamp to the file, a 0.1 s minimum and the maximum clip length. */
  const apply = (s: number, e: number, moved: 'start' | 'end' | 'move') => {
    let a = Math.max(0, Math.min(s, duration));
    let b = Math.max(0, Math.min(e, duration));
    if (moved === 'start') {
      a = Math.min(a, b - 0.1);
      b = Math.min(b, a + maxLength);
    } else if (moved === 'end') {
      b = Math.max(b, a + 0.1);
      a = Math.max(a, b - maxLength);
    }
    onChange(Math.round(a * 10) / 10, Math.round(b * 10) / 10);
  };

  useEffect(() => {
    const up = () => {
      drag.current = null;
      setActive(null);
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const t = timeAt(e.clientX);
    if (d.kind === 'head') onSeek(t);
    else if (d.kind === 'start') apply(t, end, 'start');
    else if (d.kind === 'end') apply(start, t, 'end');
    else {
      const s = Math.max(0, Math.min(duration - d.length, t - d.offset));
      apply(s, s + d.length, 'move');
    }
  };

  const grab = (kind: 'start' | 'end' | 'move' | 'head') => (e: PointerEvent) => {
    e.stopPropagation();
    drag.current = { kind, offset: timeAt(e.clientX) - start, length: end - start };
    setActive(kind);
    // Grabbing the playhead pauses straight away, on the frame under it.
    if (kind === 'head') onSeek(current);
    try {
      track.current?.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety (keeps the drag when the pointer leaves the bar); dragging works without it.
    }
  };

  const keys = (which: 'start' | 'end') => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
    if (!d) return;
    e.preventDefault();
    if (which === 'start') apply(start + d, end, 'start');
    else apply(start, end + d, 'end');
  };

  return (
    <div className="trim">
      <div
        ref={track}
        className={`trim__track${active ? ' is-dragging' : ''}`}
        onPointerMove={onMove}
        onPointerDown={(e) => {
          // Anywhere on the bar (except the handles) moves the playhead there, like any progress
          // bar, and keeps following the pointer while it is held down.
          if ((e.target as HTMLElement).closest('.trim__handle, .trim__head')) return;
          onSeek(timeAt(e.clientX));
          grab('head')(e);
        }}
        data-testid="trim-bar"
      >
        <div className="trim__sel" style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }} aria-hidden />
        <div
          className={`trim__head${active === 'head' ? ' is-dragging' : ''}`}
          style={{ left: pct(current) }}
          role="slider"
          tabIndex={0}
          aria-label="Playhead: drag to look through the video"
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(1))}
          aria-valuenow={Math.round(current * 10) / 10}
          aria-valuetext={`${current.toFixed(1)} seconds`}
          onPointerDown={grab('head')}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 1 : 0.1;
            const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
            if (!d) return;
            e.preventDefault();
            onSeek(Math.max(0, Math.min(duration, current + d)));
          }}
          data-testid="trim-head"
        />
        <div
          className="trim__handle trim__handle--start"
          style={{ left: pct(start) }}
          role="slider"
          tabIndex={0}
          aria-label="Clip start"
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(1))}
          aria-valuenow={start}
          aria-valuetext={`${start.toFixed(1)} seconds`}
          onPointerDown={grab('start')}
          onKeyDown={keys('start')}
        />
        <div
          className="trim__handle trim__handle--end"
          style={{ left: pct(end) }}
          role="slider"
          tabIndex={0}
          aria-label="Clip end"
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(1))}
          aria-valuenow={end}
          aria-valuetext={`${end.toFixed(1)} seconds`}
          onPointerDown={grab('end')}
          onKeyDown={keys('end')}
        />
      </div>
      <div className="trim__labels">
        <span>{secs(start)} s</span>
        <span className="trim__len">{secs(end - start)} s clip</span>
        <span>{secs(end)} s</span>
      </div>
    </div>
  );
}

/** One decimal for bar-dragged times, two when a time was typed more precisely. */
function secs(t: number): string {
  return Math.abs(t * 10 - Math.round(t * 10)) < 1e-6 ? t.toFixed(1) : t.toFixed(2);
}
