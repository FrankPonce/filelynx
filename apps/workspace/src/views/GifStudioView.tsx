import { useCallback, useEffect, useRef, useState } from 'react';
import { GifSession, GifTaskError, type GifInfo } from '@filelynx/engines-browser/gif';
import { DropZone } from '../components/DropZone';
import { Loader } from '../components/Loader';
import { Callout, Progress } from '../components/bits';
import { announce } from '../lib/announce';
import { framesFromImages, framesFromVideo, imageToRgba, openVideo, type VideoMeta } from '../lib/frames';
import { GifEditor, NumberField, defaults } from './GifEditor';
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
        setClip((c) => ({ ...c, start: 0, end: Math.min(v.meta.duration, 5) }));
        setStage({ kind: 'empty' });
      } else {
        setSprite({ file: files[0]!, cols: 4, rows: 4, count: 16, delay: 100 });
      }
    } catch (e) {
      fail(e);
    }
  };

  const extractVideo = async () => {
    if (!video) return;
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
            <VideoPreview el={video.el} at={clip.start} />
            <p className="muted small">
              {video.file.name} · {video.meta.width}×{video.meta.height} · {video.meta.duration.toFixed(1)} s
            </p>
          </div>
          <div className="tool__col tool__col--side">
            <div className="field">
              <label className="field__label" htmlFor="clip-start">
                Start: {clip.start.toFixed(1)} s
              </label>
              <input id="clip-start" type="range" min={0} max={Math.max(0, video.meta.duration - 0.1)} step={0.1} value={clip.start} onChange={(e) => setClip((c) => ({ ...c, start: Number(e.target.value), end: Math.max(Number(e.target.value) + 0.1, Math.min(c.end, Number(e.target.value) + 60)) }))} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="clip-end">
                End: {clip.end.toFixed(1)} s ({(clip.end - clip.start).toFixed(1)} s clip)
              </label>
              <input id="clip-end" type="range" min={clip.start + 0.1} max={Math.min(video.meta.duration, clip.start + 60)} step={0.1} value={clip.end} onChange={(e) => setClip((c) => ({ ...c, end: Number(e.target.value) }))} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="clip-fps">
                Frame rate: {clip.fps} fps
              </label>
              <input id="clip-fps" type="range" min={5} max={30} value={clip.fps} onChange={(e) => setClip((c) => ({ ...c, fps: Number(e.target.value) }))} />
              <p className="field__hint">{Math.ceil((clip.end - clip.start) * clip.fps)} frames. 10–15 fps keeps GIFs small and smooth.</p>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="clip-size">
                Size
              </label>
              <select id="clip-size" className="select" value={clip.maxSide} onChange={(e) => setClip((c) => ({ ...c, maxSide: Number(e.target.value) }))}>
                <option value={320}>Small (320 px)</option>
                <option value={480}>Medium (480 px)</option>
                <option value={640}>Large (640 px)</option>
                <option value={800}>Extra large (800 px)</option>
              </select>
            </div>
            <button type="button" className="btn btn--primary" onClick={() => void extractVideo()}>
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

function VideoPreview({ el, at }: { el: HTMLVideoElement; at: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = ref.current;
      if (!live || !c) return;
      const scale = Math.min(1, 640 / Math.max(el.videoWidth, el.videoHeight));
      c.width = Math.round(el.videoWidth * scale);
      c.height = Math.round(el.videoHeight * scale);
      c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
    };
    el.addEventListener('seeked', draw, { once: true });
    el.currentTime = at;
    return () => {
      live = false;
      el.removeEventListener('seeked', draw);
    };
  }, [el, at]);
  return <canvas ref={ref} className="gif__frame" aria-label="Video frame at the clip start" />;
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
