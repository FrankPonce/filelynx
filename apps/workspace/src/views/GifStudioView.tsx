import { useCallback, useEffect, useRef, useState } from 'react';
import { GIF_LIMITS, GifSession, GifTaskError, type GifInfo } from '@filelynx/engines-browser/gif';
import { DropZone } from '../components/DropZone';
import { Loader } from '../components/Loader';
import { Callout, Progress } from '../components/bits';
import { announce } from '../lib/announce';
import { useActivity } from '../lib/activity';
import { framesFromImages, framesFromVideo, imageToRgba, openVideo, planClip, type VideoMeta } from '../lib/frames';
import { GifEditor, NumberField, defaults } from './GifEditor';
import { Segmented } from '../components/Segmented';
import { TrimBar } from '../components/TrimBar';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { navigate } from '../lib/router';
import { useRuntime } from '../lib/runtime';

export type GifMode = 'images' | 'video' | 'edit' | 'sprite';

const MODES: Array<{ id: GifMode; label: string; title: string; lede: string }> = [
  { id: 'images', label: 'Images', title: 'GIF maker', lede: 'Turn photos, screenshots or drawings into an animated GIF.' },
  { id: 'video', label: 'Video', title: 'Video to GIF', lede: 'Cut a clip from MP4, WebM or MOV and turn it into a GIF.' },
  { id: 'edit', label: 'Edit a GIF', title: 'GIF editor', lede: 'Speed up, reverse, crop, resize, caption, trim or split a GIF into frames.' },
  { id: 'sprite', label: 'Sprite sheet', title: 'Sprite sheet to GIF', lede: 'Slice a sprite sheet into frames and animate it.' },
];

type Stage = { kind: 'empty' } | { kind: 'loading'; ratio: number | null; label: string } | { kind: 'ready'; info: GifInfo; name: string } | { kind: 'error'; message: string };

export function GifStudioView({ params }: { params: URLSearchParams }) {
  const runtime = useRuntime();
  const mode = (MODES.find((m) => m.id === params.get('mode'))?.id ?? 'images') as GifMode;
  const meta = MODES.find((m) => m.id === mode)!;
  const session = useRef<GifSession | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'empty' });
  const [error, setError] = useState<string | null>(null);
  const editorBusy = useRef(false);

  // Video intake state (choose the clip before extracting frames).
  const [video, setVideo] = useState<{ file: File; meta: VideoMeta; el: HTMLVideoElement; dispose: () => void } | null>(null);
  const [clip, setClip] = useState({ start: 0, end: 5, fps: 12, maxSide: 480 });
  const [imgOpts, setImgOpts] = useState({ delay: 500, maxSide: 800, background: '#ffffff' as string | null });
  const [sprite, setSprite] = useState<{ file: File; cols: number; rows: number; count: number; delay: number } | null>(null);

  const mobile = runtime?.device === 'mobile';
  const limits = mobile ? GIF_LIMITS.mobile : GIF_LIMITS.desktop;
  // Capturing a long clip takes a while: keep running (and show in the dock) if the user wanders off.
  useActivity(
    stage.kind === 'loading' ? 'running' : stage.kind === 'ready' ? 'done' : stage.kind === 'error' ? 'failed' : 'idle',
    stage.kind === 'loading' ? stage.ratio : null,
    stage.kind === 'loading' ? stage.label : undefined,
  );
  // Checked live, before capture: a clip over the limits would only fail after every frame was read.
  const plan = video ? planClip({ width: video.meta.width, height: video.meta.height }, clip, limits) : null;
  useEffect(() => {
    session.current = new GifSession(mobile);
    return () => session.current?.dispose();
  }, [mobile]);

  useEffect(() => () => video?.dispose(), [video]);

  const reset = useCallback(() => {
    setStage({ kind: 'empty' });
    setError(null);
    setVideo(null);
    setSprite(null);
    session.current?.dispose();
    session.current = new GifSession(mobile);
  }, [mobile]);

  const loaded = (info: GifInfo, name: string) => {
    setStage({ kind: 'ready', info, name });
    announce(`Loaded ${info.frames} frames, ${info.width} by ${info.height} pixels`);
  };

  const fail = (e: unknown) => {
    if (e instanceof GifTaskError && e.cancelled) return setStage({ kind: 'empty' });
    setStage({ kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong.' });
  };

  // ---- Intake per mode
  const onFiles = async (files: File[]) => {
    setError(null);
    const gs = session.current!;
    try {
      if (mode === 'edit') {
        const f = files[0]!;
        setStage({ kind: 'loading', ratio: null, label: 'Reading GIF' });
        loaded(await gs.loadGif(new Uint8Array(await f.arrayBuffer())), baseName(f.name));
      } else if (mode === 'images') {
        setStage({ kind: 'loading', ratio: 0, label: 'Reading images' });
        const r = await framesFromImages(files, { ...imgOpts, onProgress: (ratio) => setStage({ kind: 'loading', ratio, label: 'Reading images' }) });
        if (!r.frames.length) throw new Error('None of these files could be opened as images in this browser.');
        if (r.failed.length) setError(`Skipped ${r.failed.length} file(s) this browser cannot open: ${r.failed.slice(0, 3).join(', ')}`);
        loaded(await gs.loadFrames(r.width, r.height, r.frames), baseName(files[0]!.name));
      } else if (mode === 'video') {
        const f = files[0]!;
        setStage({ kind: 'loading', ratio: null, label: 'Opening video' });
        const v = await openVideo(f);
        setVideo({ file: f, meta: v.meta, el: v.video, dispose: v.dispose });
        // Default to the whole video, up to the 60 s clip limit.
        setClip((c) => ({ ...c, start: 0, end: Math.round(Math.min(v.meta.duration, 60) * 10) / 10 }));
        setStage({ kind: 'empty' });
      } else {
        setSprite({ file: files[0]!, cols: 4, rows: 4, count: 16, delay: 100 });
      }
    } catch (e) {
      fail(e);
    }
  };

  const extractVideo = async () => {
    if (!video || plan?.over) return;
    const gs = session.current!;
    const ctrl = new AbortController();
    cancelRef.current = () => ctrl.abort();
    try {
      setStage({ kind: 'loading', ratio: 0, label: 'Capturing frames' });
      const r = await framesFromVideo(video.el, { ...clip, signal: ctrl.signal, onProgress: (ratio) => setStage({ kind: 'loading', ratio, label: 'Capturing frames' }) });
      loaded(await gs.loadFrames(r.width, r.height, r.frames), baseName(video.file.name));
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setStage({ kind: 'empty' });
      else fail(e);
    } finally {
      cancelRef.current = null;
    }
  };

  const sliceSprite = async () => {
    if (!sprite) return;
    try {
      setStage({ kind: 'loading', ratio: null, label: 'Slicing sprite sheet' });
      const img = await imageToRgba(sprite.file);
      loaded(await session.current!.loadSprite(img.rgba, img.width, img.height, sprite.cols, sprite.rows, sprite.count, sprite.delay), baseName(sprite.file.name));
    } catch (e) {
      fail(e);
    }
  };

  const cancelRef = useRef<(() => void) | null>(null);

  const info = stage.kind === 'ready' ? stage.info : null;

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">GIF Studio</p>
        <h1 className="view__title">{meta.title}</h1>
        <p className="view__lede">{meta.lede} Runs in this tab; nothing is uploaded.</p>
      </div>

      <div className="tabs" role="tablist" aria-label="Start from">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            className={`tabs__tab${mode === m.id ? ' is-on' : ''}`}
            onClick={() => {
              reset();
              navigate(`/gif?mode=${m.id}`);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      {stage.kind === 'loading' ? (
        <div className="gif__loading" aria-live="polite">
          <Loader size={72} label={stage.label} />
          <p className="muted">{stage.label}…</p>
          <Progress ratio={stage.ratio} label={stage.label} />
          {cancelRef.current ? (
            <button type="button" className="btn btn--sm" onClick={() => cancelRef.current?.()}>
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}

      {stage.kind === 'error' ? (
        <>
          <Callout tone="danger" title={stage.message} />
          <button type="button" className="btn" onClick={reset}>
            Start again
          </button>
        </>
      ) : null}

      {stage.kind === 'empty' && !video && !sprite ? (
        <div className="gif__intake">
          {mode === 'images' ? (
            <div className="field-row">
              <div className="field">
                <label className="field__label" htmlFor="gif-img-delay">
                  Time per image: {imgOpts.delay} ms
                </label>
                <input id="gif-img-delay" type="range" min={20} max={3000} step={10} value={imgOpts.delay} onChange={(e) => setImgOpts((o) => ({ ...o, delay: Number(e.target.value) }))} />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="gif-img-size">
                  Size
                </label>
                <select id="gif-img-size" className="select" value={imgOpts.maxSide} onChange={(e) => setImgOpts((o) => ({ ...o, maxSide: Number(e.target.value) }))}>
                  <option value={320}>Small (320 px)</option>
                  <option value={480}>Medium (480 px)</option>
                  <option value={800}>Large (800 px)</option>
                  <option value={1200}>Extra large (1200 px)</option>
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="gif-img-bg">
                  Background
                </label>
                <select id="gif-img-bg" className="select" value={imgOpts.background ?? 'transparent'} onChange={(e) => setImgOpts((o) => ({ ...o, background: e.target.value === 'transparent' ? null : e.target.value }))}>
                  <option value="#ffffff">White</option>
                  <option value="#000000">Black</option>
                  <option value="transparent">Transparent</option>
                </select>
              </div>
            </div>
          ) : null}
          <DropZone
            onFiles={(f) => void onFiles(f)}
            multiple={mode === 'images'}
            accept={mode === 'video' ? 'video/*' : mode === 'edit' ? 'image/gif' : 'image/*'}
            title={mode === 'images' ? 'Drop images here, in order' : mode === 'video' ? 'Drop a video here' : mode === 'edit' ? 'Drop a GIF here' : 'Drop a sprite sheet here'}
            hint={mode === 'images' ? 'PNG, JPG, WebP, AVIF, GIF. Frames follow the order you add them.' : mode === 'video' ? 'MP4, WebM or MOV, if this browser can play it. Up to 60 seconds per clip.' : mode === 'edit' ? 'Animated or still GIF' : 'One image with equal-sized cells'}
          />
        </div>
      ) : null}

      {video && stage.kind === 'empty' ? (
        <div className="tool tool--split">
          <div className="tool__col">
            <ClipPlayer file={video.file} duration={video.meta.duration} start={clip.start} end={clip.end} onChange={(start, end) => setClip((c) => ({ ...c, start, end }))} />
            <p className="muted small clipinfo">
              <span className="clipinfo__name" title={video.file.name}>
                {video.file.name}
              </span>
              <span>
                {video.meta.width}×{video.meta.height} · {video.meta.duration.toFixed(1)} s
              </span>
            </p>
          </div>
          <div className="tool__col tool__col--side">
            <details className="disclosure" data-testid="exact-times">
              <summary>Exact times</summary>
              <div className="disclosure__body">
                <div className="field-row">
                  <TimeField
                    id="clip-start"
                    label="Start (s)"
                    value={clip.start}
                    onCommit={(t) => setClip((c) => ({ ...c, start: Math.max(0, Math.min(t, c.end - 0.1)), end: Math.min(c.end, Math.max(0, Math.min(t, c.end - 0.1)) + 60) }))}
                  />
                  <TimeField
                    id="clip-end"
                    label="End (s)"
                    value={clip.end}
                    onCommit={(t) => setClip((c) => ({ ...c, end: Math.min(video.meta.duration, Math.max(t, c.start + 0.1), c.start + 60) }))}
                  />
                </div>
                <p className="field__hint">
                  {(clip.end - clip.start).toFixed(2)} s clip of {video.meta.duration.toFixed(2)} s. Up to 60 s per GIF.
                </p>
              </div>
            </details>
            <div className="field">
              <label className="field__label" htmlFor="clip-fps">
                Frame rate: {clip.fps} fps
              </label>
              <input id="clip-fps" type="range" min={5} max={30} value={clip.fps} onChange={(e) => setClip((c) => ({ ...c, fps: Number(e.target.value) }))} />
              <p className="field__hint" data-testid="clip-frames">
                {plan?.frames ?? 0} of up to {limits.maxFrames} frames. 10–15 fps keeps GIFs small and smooth.
              </p>
            </div>
            <Segmented
              label="Size (longest side)"
              value={clip.maxSide}
              onChange={(v) => setClip((c) => ({ ...c, maxSide: v }))}
              options={[
                { value: 320, label: '320 px', title: 'Small' },
                { value: 480, label: '480 px', title: 'Medium' },
                { value: 640, label: '640 px', title: 'Large' },
                { value: 800, label: '800 px', title: 'Extra large' },
              ]}
            />
            {plan?.over ? (
              <div className="clipwarn" data-testid="clip-too-long">
                <Callout tone="warning" title={`${plan.frames} frames is too many for one GIF here`}>
                  {plan.frames > limits.maxFrames ? `The limit is ${limits.maxFrames} frames` : 'At this size the frames would not fit in memory'}. Pick one:
                </Callout>
                <div className="btn-row">
                  {plan.maxFps >= 5 ? (
                    <button type="button" className="btn btn--sm" onClick={() => setClip((c) => ({ ...c, fps: plan.maxFps }))}>
                      Use {plan.maxFps} fps
                    </button>
                  ) : null}
                  {plan.maxLength >= 0.5 ? (
                    <button type="button" className="btn btn--sm" onClick={() => setClip((c) => ({ ...c, end: Math.round((c.start + plan.maxLength) * 10) / 10 }))}>
                      Shorten to {plan.maxLength.toFixed(1)} s
                    </button>
                  ) : null}
                  {clip.maxSide > 320 && plan.frames <= limits.maxFrames ? (
                    <button type="button" className="btn btn--sm" onClick={() => setClip((c) => ({ ...c, maxSide: c.maxSide > 640 ? 640 : c.maxSide > 480 ? 480 : 320 }))}>
                      Make it smaller
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            <button type="button" className="btn btn--primary" disabled={!!plan?.over} onClick={() => void extractVideo()}>
              Capture frames
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
              Choose another video
            </button>
          </div>
        </div>
      ) : null}

      {sprite && stage.kind === 'empty' ? (
        <div className="tool tool--split">
          <div className="tool__col">
            <SpritePreview file={sprite.file} cols={sprite.cols} rows={sprite.rows} />
          </div>
          <div className="tool__col tool__col--side">
            <div className="field-row">
              <NumberField id="sp-cols" label="Columns" value={sprite.cols} min={1} max={64} onChange={(v) => setSprite((p) => p && { ...p, cols: v, count: v * p.rows })} />
              <NumberField id="sp-rows" label="Rows" value={sprite.rows} min={1} max={64} onChange={(v) => setSprite((p) => p && { ...p, rows: v, count: p.cols * v })} />
            </div>
            <NumberField id="sp-count" label="Frames to use" value={sprite.count} min={1} max={sprite.cols * sprite.rows} onChange={(v) => setSprite((p) => p && { ...p, count: v })} />
            <NumberField id="sp-delay" label="Time per frame (ms)" value={sprite.delay} min={20} max={5000} onChange={(v) => setSprite((p) => p && { ...p, delay: v })} />
            <button type="button" className="btn btn--primary" onClick={() => void sliceSprite()}>
              Slice into frames
            </button>
          </div>
        </div>
      ) : null}

      {error ? <Callout tone="warning" title={error} /> : null}
      {info && stage.kind === 'ready' && session.current ? (
        <GifEditor key={`${stage.name}-${info.frames}-${info.width}`} session={session.current} info={info} name={stage.name} initial={defaults(info, params.get('preset'))} busyRef={editorBusy} onReset={reset} />
      ) : null}
    </div>
  );
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'animation';
}

/**
 * The chosen video in our own player (the same on every platform). The trim bar is the
 * progress bar: the playhead moves along it, clicking seeks, and its handles choose the clip.
 * Playback loops the clip with sound, so what you hear and see is what becomes the GIF.
 */
function ClipPlayer({ file, duration, start, end, onChange }: { file: File; duration: number; start: number; end: number; onChange: (start: number, end: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [url] = useState(() => URL.createObjectURL(file));
  const [current, setCurrent] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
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
      <video ref={ref} className="clipplayer__video" src={url} playsInline preload="auto" onClick={toggle} data-testid="clip-player" aria-label="Video preview" />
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
        maxLength={60}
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
function TimeField({ id, label, value, onCommit }: { id: string; label: string; value: number; onCommit: (t: number) => void }) {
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

function SpritePreview({ file, cols, rows }: { file: File; cols: number; rows: number }) {
  const [url] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="sprite" data-cols={cols} data-rows={rows}>
      <img src={url} alt="Sprite sheet" className="sprite__img" />
      <SpriteGrid cols={cols} rows={rows} />
    </div>
  );
}

/** Grid lines drawn as an SVG so no inline styles are needed (strict CSP). */
function SpriteGrid({ cols, rows }: { cols: number; rows: number }) {
  const lines = [];
  for (let c = 1; c < cols; c++) lines.push(<line key={`c${c}`} x1={(c / cols) * 100} x2={(c / cols) * 100} y1={0} y2={100} />);
  for (let r = 1; r < rows; r++) lines.push(<line key={`r${r}`} y1={(r / rows) * 100} y2={(r / rows) * 100} x1={0} x2={100} />);
  return (
    <svg className="sprite__grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {lines}
    </svg>
  );
}
