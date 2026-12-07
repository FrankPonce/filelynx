import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { TrimBar } from './TrimBar';
import { useObjectUrl } from '../lib/useObjectUrl';

/**
 * FileLynx's own media player: play/pause, time, volume, and a progress bar that is also
 * the trim control (drag the ends to choose the clip, drag the playhead to peek). Used for
 * Video → GIF and for every audio/video file in the convert queue.
 */
export function ClipPlayer({
  file,
  duration,
  start,
  end,
  maxLength,
  audio = false,
  onChange,
}: {
  file: File;
  duration: number;
  start: number;
  end: number;
  /** Longest clip the bar allows; defaults to the whole file. */
  maxLength?: number;
  /** Audio files: no picture, just the controls and the bar. */
  audio?: boolean;
  onChange: (start: number, end: number) => void;
}) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  // Created and revoked with the component's lifetime (safe under React's double-mount).
  const url = useObjectUrl(file) ?? undefined;
  const [current, setCurrent] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  useEffect(() => {
    const v = ref.current;
    if (v && Math.abs(v.currentTime - start) > 0.05) v.currentTime = start;
  }, [start]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // A smooth playhead: follow the video every frame while it plays.
    let raf = 0;
    const tick = () => {
      if (!v.paused && (v.currentTime >= end || v.currentTime < start - 0.25)) v.currentTime = start;
      setCurrent(v.currentTime);
      if (!v.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
    };
    // timeupdate keeps the playhead and the loop right when animation frames are paused
    // (a background tab); requestAnimationFrame makes it smooth when the tab is visible.
    const onTime = () => {
      // Loop inside the clip while playing; when paused (peeking) leave the playhead where it is.
      if (!v.paused && (v.currentTime >= end || v.currentTime < start - 0.25)) v.currentTime = start;
      setCurrent(v.currentTime);
    };
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('seeked', onTime);
    v.addEventListener('timeupdate', onTime);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('seeked', onTime);
      v.removeEventListener('timeupdate', onTime);
    };
  }, [start, end]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = muted;
    v.volume = volume;
  }, [muted, volume]);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start;
      void v.play();
    } else v.pause();
  };
  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  return (
    <div
      className="clipplayer"
      onKeyDown={(e) => {
        if (e.key === ' ' && (e.target as HTMLElement).getAttribute('role') !== 'slider') {
          e.preventDefault();
          toggle();
        }
      }}
    >
      {audio ? (
        <audio ref={ref} src={url} preload="auto" data-testid="clip-player" aria-label="Audio preview" />
      ) : (
        <video ref={ref} className="clipplayer__video" src={url} playsInline preload="auto" onClick={toggle} data-testid="clip-player" aria-label="Video preview" />
      )}
      <div className="clipplayer__bar">
        <button type="button" className="btn btn--sm clipplayer__play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play the clip'} data-testid="clip-play">
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <span className="clipplayer__time">
          {fmt(current)} / {fmt(duration)}
        </span>
        <span className="clipplayer__spacer" />
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMuted((m) => !m)} aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'} aria-pressed={muted}>
          {muted || volume === 0 ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </button>
        <input className="clipplayer__volume" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Volume" onChange={(e) => (setVolume(Number(e.target.value)), setMuted(false))} />
      </div>
      <TrimBar
        duration={duration}
        start={start}
        end={end}
        maxLength={maxLength ?? duration}
        current={current}
        onChange={onChange}
        onSeek={(t) => {
          // Peeking: pause, show exactly that moment, and stay paused when released.
          const v = ref.current;
          if (!v) return;
          v.pause();
          v.currentTime = t;
          setCurrent(t);
        }}
      />
    </div>
  );
}

/** Seconds with two decimals; commits on blur or Enter so typing "1." is not rejected midway. */
export function TimeField({ id, label, value, onCommit }: { id: string; label: string; value: number; onCommit: (t: number) => void }) {
  const [text, setText] = useState(value.toFixed(2));
  useEffect(() => setText(value.toFixed(2)), [value]);
  const commit = () => {
    const t = Number(text.replace(',', '.'));
    if (Number.isFinite(t)) onCommit(Math.round(t * 100) / 100);
    else setText(value.toFixed(2));
  };
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </div>
  );
}

