import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FolderArchive, RotateCcw, X } from 'lucide-react';
import { formatBytes, sanitizeFilename } from '@filelynx/core';
import { GifSession, GifTaskError, type GifInfo, type WirePlan } from '@filelynx/engines-browser/gif';
import { DropZone } from '../components/DropZone';
import { Loader } from '../components/Loader';
import { Callout, Progress, Warnings, formatMs } from '../components/bits';
import { announce } from '../lib/announce';
import { downloadBlob } from '../lib/download';
import { captionLayer, framesFromImages, framesFromVideo, imageToRgba, openVideo, type CaptionPosition, type VideoMeta } from '../lib/frames';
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

interface Settings {
  start: number;
  end: number;
  speed: number;
  fixedDelay: number; // 0 = keep
  direction: 'forward' | 'reverse' | 'boomerang';
  loop: number; // 0 forever, -1 once, n
  width: number; // output width (0 = keep)
  crop: 'none' | 'square' | '16:9' | '4:5' | 'custom';
  cropRect: { x: number; y: number; width: number; height: number };
  caption: string;
  captionPos: CaptionPosition;
  colors: number;
  optimize: boolean;
  skip: number;
}

const DEFAULTS: Settings = {
  start: 0,
  end: 0,
  speed: 1,
  fixedDelay: 0,
  direction: 'forward',
  loop: 0,
  width: 0,
  crop: 'none',
  cropRect: { x: 0, y: 0, width: 0, height: 0 },
  caption: '',
  captionPos: 'bottom',
  colors: 256,
  optimize: true,
  skip: 1,
};

function cropFor(s: Settings, w: number, h: number) {
  const center = (aw: number, ah: number) => {
    const scale = Math.min(w / aw, h / ah);
    const cw = Math.round(aw * scale);
    const ch = Math.round(ah * scale);
    return { x: Math.round((w - cw) / 2), y: Math.round((h - ch) / 2), width: cw, height: ch };
  };
  switch (s.crop) {
    case 'square':
      return center(1, 1);
    case '16:9':
      return center(16, 9);
    case '4:5':
      return center(4, 5);
    case 'custom': {
      const x = Math.min(Math.max(0, s.cropRect.x), w - 1);
      const y = Math.min(Math.max(0, s.cropRect.y), h - 1);
      return { x, y, width: Math.max(1, Math.min(s.cropRect.width || w, w - x)), height: Math.max(1, Math.min(s.cropRect.height || h, h - y)) };
    }
    default:
      return null;
  }
}

export function GifStudioView({ params }: { params: URLSearchParams }) {
  const runtime = useRuntime();
  const mode = (MODES.find((m) => m.id === params.get('mode'))?.id ?? 'images') as GifMode;
  const meta = MODES.find((m) => m.id === mode)!;
  const session = useRef<GifSession | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'empty' });
  const [s, setS] = useState<Settings>(() => ({ ...DEFAULTS, direction: params.get('preset') === 'reverse' ? 'reverse' : 'forward', speed: params.get('preset') === 'speed' ? 2 : 1 }));
  const [result, setResult] = useState<{ blob: Blob; url: string; info: GifInfo; warnings: string[]; ms: number } | null>(null);
  const [busy, setBusy] = useState<{ ratio: number | null; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);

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
  useEffect(() => () => (result ? URL.revokeObjectURL(result.url) : undefined), [result]);

  const reset = useCallback(() => {
    setStage({ kind: 'empty' });
    setResult(null);
    setError(null);
    setVideo(null);
    setSprite(null);
    setS({ ...DEFAULTS });
    session.current?.dispose();
    session.current = new GifSession(mobile);
  }, [mobile]);

  const loaded = (info: GifInfo, name: string) => {
    setStage({ kind: 'ready', info, name });
    setS((p) => ({ ...p, start: 0, end: info.frames - 1, cropRect: { x: 0, y: 0, width: info.width, height: info.height } }));
    setFrameIndex(0);
    setResult(null);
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

  // ---- Frame preview (scrubber)
  const info = stage.kind === 'ready' ? stage.info : null;
  useEffect(() => {
    if (!info || !canvas.current) return;
    let live = true;
    void session.current!.frame(frameIndex, 480).then((img) => {
      if (!live || !canvas.current) return;
      canvas.current.width = img.width;
      canvas.current.height = img.height;
      canvas.current.getContext('2d')!.putImageData(img, 0, 0);
    });
    return () => {
      live = false;
    };
  }, [info, frameIndex]);

  // ---- Output geometry
  const geometry = useMemo(() => {
    if (!info) return null;
    const crop = cropFor(s, info.width, info.height);
    const cw = crop?.width ?? info.width;
    const ch = crop?.height ?? info.height;
    const outW = s.width && s.width < cw ? s.width : cw;
    const outH = Math.max(1, Math.round((ch * outW) / cw));
    return { crop, outW, outH };
  }, [info, s]);

  const plan = (): WirePlan => {
    const g = geometry!;
    return {
      trim: { start: s.start, end: s.end },
      crop: g.crop ?? undefined,
      resize: g.outW !== (g.crop?.width ?? info!.width) ? { width: g.outW, height: g.outH } : undefined,
      overlay: captionLayer(s.caption, g.outW, g.outH, s.captionPos) ?? undefined,
      skipEvery: s.skip,
      direction: s.direction,
      delay: s.fixedDelay || undefined,
      speed: s.fixedDelay ? undefined : s.speed,
      loop: s.loop,
    };
  };

  const render = async () => {
    if (!info) return;
    setError(null);
    setBusy({ ratio: 0, label: 'Making GIF' });
    const t0 = performance.now();
    const prevTitle = document.title;
    try {
      const r = await session.current!.render(plan(), { colors: s.colors, optimize: s.optimize, tolerance: s.optimize ? 2 : 0 }, (ratio) => {
        setBusy({ ratio, label: 'Making GIF' });
        document.title = `${Math.round(ratio * 100)}% · GIF Studio`;
      });
      setResult({ ...r, url: URL.createObjectURL(r.blob), ms: performance.now() - t0 });
      announce(`GIF ready: ${formatBytes(r.blob.size)}`);
    } catch (e) {
      if (!(e instanceof GifTaskError && e.cancelled)) setError(e instanceof Error ? e.message : 'The GIF could not be made.');
    } finally {
      document.title = prevTitle;
      setBusy(null);
    }
  };

  const zipFrames = async () => {
    if (!info || stage.kind !== 'ready') return;
    setBusy({ ratio: 0, label: 'Exporting frames' });
    try {
      const { blob } = await session.current!.framesZip(plan(), sanitizeFilename(stage.name), (ratio) => setBusy({ ratio, label: 'Exporting frames' }));
      downloadBlob(blob, `${sanitizeFilename(stage.name)}-frames.zip`);
    } catch (e) {
      if (!(e instanceof GifTaskError && e.cancelled)) setError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  };

  // Warn before leaving mid-job: the work exists only in this tab.
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [busy]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const outFrames = info ? Math.ceil((s.end - s.start + 1) / Math.max(1, s.skip)) * (s.direction === 'boomerang' ? 2 : 1) : 0;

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

      {info && stage.kind === 'ready' ? (
        <div className="tool tool--split gif">
          <div className="tool__col">
            <figure className="gif__stage">
              {busy ? (
                <div className="gif__busy">
                  <Loader size={64} label={busy.label} />
                  <Progress ratio={busy.ratio} label={busy.label} />
                  <button type="button" className="btn btn--sm" onClick={() => session.current?.cancel()}>
                    Cancel
                  </button>
                </div>
              ) : result ? (
                <img className="gif__out" src={result.url} alt="Your GIF" />
              ) : (
                <canvas ref={canvas} className="gif__frame" aria-label={`Frame ${frameIndex + 1} of ${info.frames}`} />
              )}
            </figure>
            {!result && !busy ? (
              <div className="field">
                <label className="field__label" htmlFor="gif-scrub">
                  Frame {frameIndex + 1} of {info.frames} · {info.delays[frameIndex]} ms
                </label>
                <input id="gif-scrub" type="range" min={0} max={info.frames - 1} value={frameIndex} onChange={(e) => setFrameIndex(Number(e.target.value))} />
              </div>
            ) : null}
            <p className="muted small">
              Source: {info.width}×{info.height} · {info.frames} frames · {formatMs(info.duration)} · {info.loop === 0 ? 'loops forever' : info.loop < 0 ? 'plays once' : `repeats ${info.loop}×`}
            </p>
            {result ? (
              <div className="gif__result">
                <p>
                  <strong>{formatBytes(result.blob.size)}</strong> · {result.info.width}×{result.info.height} · {result.info.frames} frames · {formatMs(result.info.duration)} · made in {formatMs(result.ms)}
                </p>
                <Warnings items={result.warnings} />
                <div className="gif__actions">
                  <button type="button" className="btn btn--primary" onClick={() => downloadBlob(result.blob, `${sanitizeFilename(stage.name)}.gif`)}>
                    <Download aria-hidden /> Download GIF
                  </button>
                  <button type="button" className="btn" onClick={() => setResult(null)}>
                    <RotateCcw aria-hidden /> Keep editing
                  </button>
                </div>
              </div>
            ) : null}
            {error ? <Callout tone="danger" title={error} /> : null}
          </div>

          <div className="tool__col tool__col--side gif__panel">
            <fieldset className="gif__group">
              <legend>Timing</legend>
              <div className="field-row">
                <NumberField id="g-start" label="First frame" value={s.start + 1} min={1} max={s.end + 1} onChange={(v) => set('start', v - 1)} />
                <NumberField id="g-end" label="Last frame" value={s.end + 1} min={s.start + 1} max={info.frames} onChange={(v) => set('end', v - 1)} />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="g-speed">
                  Speed
                </label>
                <select id="g-speed" className="select" value={s.fixedDelay ? 'fixed' : String(s.speed)} onChange={(e) => (e.target.value === 'fixed' ? setS((p) => ({ ...p, fixedDelay: 100 })) : setS((p) => ({ ...p, fixedDelay: 0, speed: Number(e.target.value) })))}>
                  <option value="0.25">0.25× (slow motion)</option>
                  <option value="0.5">0.5×</option>
                  <option value="0.75">0.75×</option>
                  <option value="1">Original</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                  <option value="3">3×</option>
                  <option value="4">4×</option>
                  <option value="fixed">Same time for every frame…</option>
                </select>
              </div>
              {s.fixedDelay ? <NumberField id="g-delay" label="Time per frame (ms)" value={s.fixedDelay} min={20} max={10000} onChange={(v) => set('fixedDelay', v)} /> : null}
              <div className="field">
                <label className="field__label" htmlFor="g-dir">
                  Direction
                </label>
                <select id="g-dir" className="select" value={s.direction} onChange={(e) => set('direction', e.target.value as Settings['direction'])}>
                  <option value="forward">Forward</option>
                  <option value="reverse">Reverse</option>
                  <option value="boomerang">Boomerang (forward, then back)</option>
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="g-loop">
                  Looping
                </label>
                <select id="g-loop" className="select" value={s.loop} onChange={(e) => set('loop', Number(e.target.value))}>
                  <option value={0}>Loop forever</option>
                  <option value={-1}>Play once</option>
                  <option value={1}>Play twice</option>
                  <option value={2}>Play 3 times</option>
                </select>
              </div>
            </fieldset>

            <fieldset className="gif__group">
              <legend>Size</legend>
              <div className="field">
                <label className="field__label" htmlFor="g-crop">
                  Crop
                </label>
                <select id="g-crop" className="select" value={s.crop} onChange={(e) => set('crop', e.target.value as Settings['crop'])}>
                  <option value="none">No crop</option>
                  <option value="square">Square (1:1), centred</option>
                  <option value="16:9">Wide (16:9), centred</option>
                  <option value="4:5">Portrait (4:5), centred</option>
                  <option value="custom">Custom rectangle…</option>
                </select>
              </div>
              {s.crop === 'custom' ? (
                <div className="field-row field-row--4">
                  {(['x', 'y', 'width', 'height'] as const).map((k) => (
                    <NumberField key={k} id={`g-crop-${k}`} label={k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'width' ? 'Width' : 'Height'} value={s.cropRect[k]} min={k === 'width' || k === 'height' ? 1 : 0} max={k === 'x' || k === 'width' ? info.width : info.height} onChange={(v) => setS((p) => ({ ...p, cropRect: { ...p.cropRect, [k]: v } }))} />
                  ))}
                </div>
              ) : null}
              <div className="field">
                <label className="field__label" htmlFor="g-width">
                  Width
                </label>
                <select id="g-width" className="select" value={s.width} onChange={(e) => set('width', Number(e.target.value))}>
                  <option value={0}>Keep ({geometry?.crop?.width ?? info.width} px)</option>
                  {[1200, 800, 640, 480, 320, 240, 128].filter((w) => w < (geometry?.crop?.width ?? info.width)).map((w) => (
                    <option key={w} value={w}>
                      {w} px
                    </option>
                  ))}
                </select>
              </div>
              <p className="field__hint">
                Output: {geometry?.outW}×{geometry?.outH} px, about {outFrames} frames
              </p>
            </fieldset>

            <fieldset className="gif__group">
              <legend>Caption</legend>
              <div className="field">
                <label className="field__label" htmlFor="g-caption">
                  Text
                </label>
                <textarea id="g-caption" className="textarea" rows={2} maxLength={140} value={s.caption} onChange={(e) => set('caption', e.target.value)} placeholder="Optional" />
              </div>
              {s.caption ? (
                <div className="field">
                  <label className="field__label" htmlFor="g-cap-pos">
                    Position
                  </label>
                  <select id="g-cap-pos" className="select" value={s.captionPos} onChange={(e) => set('captionPos', e.target.value as CaptionPosition)}>
                    <option value="top">Top</option>
                    <option value="center">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
              ) : null}
            </fieldset>

            <details className="disclosure">
              <summary>File size</summary>
              <div className="disclosure__body">
                <div className="field">
                  <label className="field__label" htmlFor="g-colors">
                    Colours per frame
                  </label>
                  <select id="g-colors" className="select" value={s.colors} onChange={(e) => set('colors', Number(e.target.value))}>
                    <option value={256}>256 (best quality)</option>
                    <option value={128}>128</option>
                    <option value={64}>64</option>
                    <option value={32}>32 (smallest)</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="g-skip">
                    Keep every
                  </label>
                  <select id="g-skip" className="select" value={s.skip} onChange={(e) => set('skip', Number(e.target.value))}>
                    <option value={1}>Frame (all)</option>
                    <option value={2}>2nd frame</option>
                    <option value={3}>3rd frame</option>
                    <option value={4}>4th frame</option>
                  </select>
                  <p className="field__hint">Skipped frames’ time goes to the kept ones, so the length stays the same.</p>
                </div>
                <label className="check">
                  <input type="checkbox" checked={s.optimize} onChange={(e) => set('optimize', e.target.checked)} />
                  <span>Store only what changes between frames</span>
                </label>
              </div>
            </details>

            <button type="button" className="btn btn--primary" disabled={!!busy} onClick={() => void render()}>
              {result ? 'Update GIF' : 'Make GIF'}
            </button>
            <button type="button" className="btn" disabled={!!busy} onClick={() => void zipFrames()}>
              <FolderArchive aria-hidden /> Download frames as PNG (ZIP)
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
              <X aria-hidden /> Start over
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'animation';
}

function NumberField({ id, label, value, min, max, onChange }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Math.round(v))));
        }}
      />
    </div>
  );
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
