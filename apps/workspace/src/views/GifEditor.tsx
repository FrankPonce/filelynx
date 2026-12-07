import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowRightLeft, Ban, Copy, Crop, Infinity as InfinityIcon, RectangleHorizontal, RectangleVertical, Repeat, Repeat1, Square, Snail, Rabbit, Gauge, Download, FlipHorizontal2, FlipVertical2, FolderArchive, RotateCcw, RotateCw, Trash2, X } from 'lucide-react';
import { formatBytes, sanitizeFilename } from '@filelynx/core';
import { GifTaskError, type Effects, type GifInfo, type GifSession, type WirePlan } from '@filelynx/engines-browser/gif';
import { GifPlayer, type PlayerFrame } from '../components/GifPlayer';
import { Segmented } from '../components/Segmented';
import { Loader } from '../components/Loader';
import { Callout, Progress, Warnings, formatMs } from '../components/bits';
import { announce } from '../lib/announce';
import { downloadBlob } from '../lib/download';
import { captionLayer, type CaptionPosition } from '../lib/frames';

type Tab = 'timing' | 'size' | 'effects' | 'text' | 'frames' | 'export';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'timing', label: 'Timing' },
  { id: 'size', label: 'Size' },
  { id: 'effects', label: 'Effects' },
  { id: 'text', label: 'Text' },
  { id: 'frames', label: 'Frames' },
  { id: 'export', label: 'Export' },
];

interface FrameRef {
  index: number;
  delay: number;
}

export interface Settings {
  start: number;
  end: number;
  /** Explicit frame list once frames are edited; replaces start/end. */
  frames: FrameRef[] | null;
  speed: number;
  fixedDelay: number;
  direction: 'forward' | 'reverse' | 'boomerang';
  loop: number;
  crop: 'none' | 'square' | '16:9' | '4:5' | '9:16' | 'custom';
  cropRect: { x: number; y: number; width: number; height: number };
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  width: number;
  effects: Effects;
  caption: { text: string; position: CaptionPosition; scale: number; color: string; outline: boolean; from: number; to: number };
  format: 'gif' | 'mp4' | 'webm';
  colors: number;
  optimize: boolean;
  skip: number;
  quality: 'high' | 'medium' | 'low';
  repeat: number;
}

export function defaults(info: GifInfo, preset?: string | null): Settings {
  return {
    start: 0,
    end: info.frames - 1,
    frames: null,
    speed: preset === 'speed' ? 2 : 1,
    fixedDelay: 0,
    direction: preset === 'reverse' ? 'reverse' : 'forward',
    loop: 0,
    crop: 'none',
    cropRect: { x: 0, y: 0, width: info.width, height: info.height },
    rotate: 0,
    flipH: false,
    flipV: false,
    width: 0,
    effects: {},
    caption: { text: '', position: 'bottom', scale: 1, color: '#ffffff', outline: true, from: 0, to: Number.MAX_SAFE_INTEGER },
    format: 'gif',
    colors: 256,
    optimize: true,
    skip: 1,
    quality: 'high',
    repeat: 1,
  };
}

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
    case '9:16':
      return center(9, 16);
    case 'custom': {
      const x = Math.min(Math.max(0, s.cropRect.x), w - 1);
      const y = Math.min(Math.max(0, s.cropRect.y), h - 1);
      return { x, y, width: Math.max(1, Math.min(s.cropRect.width || w, w - x)), height: Math.max(1, Math.min(s.cropRect.height || h, h - y)) };
    }
    default:
      return null;
  }
}

/** Output geometry at a given scale (1 = full size, previewScale for the player). */
export function geometry(s: Settings, info: GifInfo, scale: number) {
  const crop = cropFor(s, info.width, info.height);
  const cw = crop?.width ?? info.width;
  const ch = crop?.height ?? info.height;
  const [rw, rh] = s.rotate % 180 ? [ch, cw] : [cw, ch];
  const fullW = s.width && s.width < rw ? s.width : rw;
  const fullH = Math.max(1, Math.round((rh * fullW) / rw));
  const sc = (n: number) => Math.max(1, Math.round(n * scale));
  return {
    crop: crop ? { x: Math.round(crop.x * scale), y: Math.round(crop.y * scale), width: sc(crop.width), height: sc(crop.height) } : null,
    rotatedW: sc(rw),
    outW: sc(fullW),
    outH: sc(fullH),
    fullW,
    fullH,
  };
}

function baseList(s: Settings, info: GifInfo): FrameRef[] {
  if (s.frames) return s.frames;
  const out: FrameRef[] = [];
  for (let i = s.start; i <= s.end; i++) out.push({ index: i, delay: info.delays[i] ?? 100 });
  return out;
}

export function buildPlan(s: Settings, info: GifInfo, scale: number): WirePlan {
  const g = geometry(s, info, scale);
  const list = baseList(s, info);
  const caption = s.caption.text.trim() ? captionLayer(s.caption.text, g.outW, g.outH, s.caption.position, s.caption.scale, s.caption.color, s.caption.outline) : null;
  const from = Math.max(0, s.caption.from);
  const to = Math.min(list.length - 1, s.caption.to);
  return {
    ...(s.frames ? { frames: s.frames } : { trim: { start: s.start, end: s.end } }),
    crop: g.crop ?? undefined,
    rotate: s.rotate || undefined,
    flipH: s.flipH || undefined,
    flipV: s.flipV || undefined,
    resize: g.outW !== g.rotatedW ? { width: g.outW, height: g.outH } : undefined,
    effects: Object.values(s.effects).some(Boolean) ? s.effects : undefined,
    overlay: caption ?? undefined,
    overlayRange: caption && (from > 0 || to < list.length - 1) ? [from, to] : undefined,
    skipEvery: s.skip,
    direction: s.direction,
    delay: s.fixedDelay || undefined,
    speed: s.fixedDelay ? undefined : s.speed,
    loop: s.loop,
  };
}

export function GifEditor({ session, info, name, initial, busyRef, onReset }: { session: GifSession; info: GifInfo; name: string; initial: Settings; busyRef?: React.MutableRefObject<boolean>; onReset: () => void }) {
  const [s, setS] = useState<Settings>(initial);
  const [tab, setTab] = useState<Tab>('timing');
  const [preview, setPreview] = useState<PlayerFrame[]>([]);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [updating, setUpdating] = useState(false);
  const [thumbs, setThumbs] = useState<ImageData[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState<{ ratio: number | null; label: string } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; kind: 'gif' | 'mp4' | 'webm'; width: number; height: number; frames?: number; duration?: number; codec?: string; warnings: string[]; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const scale = info.previewScale ?? 1;
  const list = useMemo(() => baseList(s, info), [s, info]);
  const g = geometry(s, info, 1);

  // Live preview: re-render the edited animation at preview size shortly after each change.
  useEffect(() => {
    let live = true;
    setUpdating(true);
    const t = setTimeout(() => {
      session
        .preview(buildPlan(s, info, scale))
        .then((r) => {
          if (!live) return;
          setPreview(r.frames);
          setPreviewWarnings(r.warnings);
          setError(null);
        })
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'The preview could not be made.'))
        .finally(() => live && setUpdating(false));
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [s, info, scale, session]);

  useEffect(() => {
    // A closed session (Start over) rejects pending requests; thumbnails are simply not needed then.
    if (tab === 'frames' && !thumbs) session.thumbs(72).then(setThumbs, () => undefined);
  }, [tab, thumbs, session]);

  // A finished export no longer matches once settings change.
  useEffect(() => {
    setResult((r) => {
      if (r) URL.revokeObjectURL(r.url);
      return null;
    });
  }, [s]);
  useEffect(() => () => (result ? URL.revokeObjectURL(result.url) : undefined), [result]);

  useEffect(() => {
    if (busyRef) busyRef.current = !!busy;
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [busy, busyRef]);

  const exportNow = async () => {
    setError(null);
    const label = s.format === 'gif' ? 'Making GIF' : `Making ${s.format.toUpperCase()}`;
    setBusy({ ratio: 0, label });
    const t0 = performance.now();
    const title = document.title;
    const onProgress = (ratio: number) => {
      setBusy({ ratio, label });
      document.title = `${Math.round(ratio * 100)}% · GIF Studio`;
    };
    try {
      const plan = buildPlan(s, info, 1);
      if (s.format === 'gif') {
        const r = await session.render(plan, { colors: s.colors, optimize: s.optimize, tolerance: s.optimize ? 2 : 0 }, onProgress);
        setResult({ blob: r.blob, url: URL.createObjectURL(r.blob), kind: 'gif', width: r.info.width, height: r.info.height, frames: r.info.frames, duration: r.info.duration, warnings: r.warnings, ms: performance.now() - t0 });
      } else {
        const r = await session.renderVideo(plan, s.format, s.quality, s.repeat, onProgress);
        setResult({ blob: r.blob, url: URL.createObjectURL(r.blob), kind: s.format, width: r.width, height: r.height, codec: r.codec, warnings: [], ms: performance.now() - t0 });
      }
      announce('Export ready');
    } catch (e) {
      if (!(e instanceof GifTaskError && e.cancelled)) setError(e instanceof Error ? e.message : 'The export failed.');
    } finally {
      document.title = title;
      setBusy(null);
    }
  };

  const zipFrames = async () => {
    setBusy({ ratio: 0, label: 'Exporting frames' });
    try {
      const { blob } = await session.framesZip(buildPlan(s, info, 1), sanitizeFilename(name), (ratio) => setBusy({ ratio, label: 'Exporting frames' }));
      downloadBlob(blob, `${sanitizeFilename(name)}-frames.zip`);
    } catch (e) {
      if (!(e instanceof GifTaskError && e.cancelled)) setError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  };

  // Frame list editing (Frames tab).
  const editFrames = (fn: (l: FrameRef[]) => FrameRef[]) => setS((p) => ({ ...p, frames: fn(baseList(p, info)) }));
  const sel = Math.min(selected, list.length - 1);
  const outFrames = Math.ceil(list.length / Math.max(1, s.skip)) * (s.direction === 'boomerang' ? 2 : 1);
  const outDuration = preview.reduce((t, f) => t + f.delay, 0);

  return (
    <div className="studio">
      <div className="studio__main">
        <div className="studio__player">
          {preview.length ? <GifPlayer frames={preview} /> : <div className="player player--loading" aria-busy="true" />}
          {updating ? <span className="studio__updating">Updating preview…</span> : null}
        </div>
        <p className="muted small studio__meta">
          Source: {info.width}×{info.height} · {info.frames} frames · {formatMs(info.duration)}
          <span aria-hidden> → </span>
          Result: {g.fullW}×{g.fullH} · {outFrames} frames · {formatMs(outDuration)}
        </p>
        <Warnings items={previewWarnings} />
        {busy ? (
          <div className="studio__busy">
            <Loader size={56} label={busy.label} />
            <div className="studio__busy-text">
              <p>{busy.label}…</p>
              <Progress ratio={busy.ratio} label={busy.label} />
            </div>
            <button type="button" className="btn btn--sm" onClick={() => session.cancel()}>
              Cancel
            </button>
          </div>
        ) : null}
        {result ? (
          <div className="gif__result" data-testid="gif-result">
            {result.kind === 'gif' ? <img className="gif__out" src={result.url} alt="Your GIF" /> : <video className="gif__out" src={result.url} controls loop muted playsInline aria-label="Your video" />}
            <p>
              <strong>{formatBytes(result.blob.size)}</strong> · {result.kind.toUpperCase()} · {result.width}×{result.height}
              {result.frames ? ` · ${result.frames} frames` : ''}
              {result.duration ? ` · ${formatMs(result.duration)}` : ''}
              {result.codec ? ` · ${result.codec.toUpperCase()}` : ''} · made in {formatMs(result.ms)}
            </p>
            <Warnings items={result.warnings} />
            <div className="gif__actions">
              <button type="button" className="btn btn--primary" onClick={() => downloadBlob(result.blob, `${sanitizeFilename(name)}.${result.kind}`)}>
                <Download aria-hidden /> Download {result.kind.toUpperCase()}
              </button>
            </div>
          </div>
        ) : null}
        {error ? <Callout tone="danger" title={error} /> : null}
      </div>

      <div className="studio__panel">
        <div className="studio__tabs" role="tablist" aria-label="Edit">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`studio__tab${tab === t.id ? ' is-on' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="studio__body" role="tabpanel">
          {tab === 'timing' ? (
            <>
              {s.frames ? (
                <p className="field__hint">
                  You edited individual frames, so trimming is done in the Frames tab.{' '}
                  <button type="button" className="link" onClick={() => set('frames', null)}>
                    Reset frames
                  </button>
                </p>
              ) : (
                <div className="field-row">
                  <NumberField id="g-start" label="First frame" value={s.start + 1} min={1} max={s.end + 1} onChange={(v) => set('start', v - 1)} />
                  <NumberField id="g-end" label="Last frame" value={s.end + 1} min={s.start + 1} max={info.frames} onChange={(v) => set('end', v - 1)} />
                </div>
              )}
              <Segmented
                label="Speed"
                testId="g-speed"
                value={s.fixedDelay ? 'fixed' : String(s.speed)}
                onChange={(v) => (v === 'fixed' ? setS((p) => ({ ...p, fixedDelay: p.fixedDelay || 100 })) : setS((p) => ({ ...p, fixedDelay: 0, speed: Number(v) })))}
                options={[
                  { value: '0.25', label: '¼×', title: 'Quarter speed (slow motion)', icon: <Snail /> },
                  { value: '0.5', label: '½×', title: 'Half speed' },
                  { value: '0.75', label: '¾×', title: 'Three-quarter speed' },
                  { value: '1', label: '1×', title: 'Original speed' },
                  { value: '1.5', label: '1.5×', title: 'One and a half times faster' },
                  { value: '2', label: '2×', title: 'Twice as fast' },
                  { value: '3', label: '3×', title: 'Three times as fast' },
                  { value: '4', label: '4×', title: 'Four times as fast', icon: <Rabbit /> },
                  { value: 'fixed', label: 'Custom', title: 'Same time for every frame', icon: <Gauge /> },
                ]}
              />
              {s.fixedDelay ? <NumberField id="g-delay" label="Time per frame (ms)" value={s.fixedDelay} min={20} max={10000} onChange={(v) => set('fixedDelay', v)} /> : null}
              <Segmented
                label="Direction"
                testId="g-dir"
                value={s.direction}
                onChange={(v) => set('direction', v)}
                options={[
                  { value: 'forward', label: 'Forward', icon: <ArrowRight /> },
                  { value: 'reverse', label: 'Reverse', icon: <ArrowLeft /> },
                  { value: 'boomerang', label: 'Boomerang', title: 'Forward, then back', icon: <ArrowRightLeft /> },
                ]}
              />
              <Segmented
                label="Looping"
                testId="g-loop"
                value={s.loop}
                onChange={(v) => set('loop', v)}
                options={[
                  { value: 0, label: 'Forever', icon: <InfinityIcon /> },
                  { value: -1, label: 'Once', icon: <Repeat1 /> },
                  { value: 1, label: '2×', title: 'Play twice', icon: <Repeat /> },
                  { value: 2, label: '3×', title: 'Play 3 times' },
                  { value: 4, label: '5×', title: 'Play 5 times' },
                ]}
              />
            </>
          ) : null}

          {tab === 'size' ? (
            <>
              <Segmented
                label="Crop"
                testId="g-crop"
                value={s.crop}
                onChange={(v) => set('crop', v)}
                options={[
                  { value: 'none', label: 'None', icon: <Ban /> },
                  { value: 'square', label: '1:1', title: 'Square', icon: <Square /> },
                  { value: '16:9', label: '16:9', title: 'Wide', icon: <RectangleHorizontal /> },
                  { value: '9:16', label: '9:16', title: 'Story', icon: <RectangleVertical /> },
                  { value: '4:5', label: '4:5', title: 'Portrait', icon: <RectangleVertical /> },
                  { value: 'custom', label: 'Custom', title: 'Custom rectangle', icon: <Crop /> },
                ]}
              />
              {s.crop === 'custom' ? (
                <div className="field-row field-row--4">
                  {(['x', 'y', 'width', 'height'] as const).map((k) => (
                    <NumberField key={k} id={`g-crop-${k}`} label={k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'width' ? 'Width' : 'Height'} value={s.cropRect[k]} min={k === 'width' || k === 'height' ? 1 : 0} max={k === 'x' || k === 'width' ? info.width : info.height} onChange={(v) => setS((p) => ({ ...p, cropRect: { ...p.cropRect, [k]: v } }))} />
                  ))}
                </div>
              ) : null}
              <div className="field">
                <span className="field__label">Rotate and flip</span>
                <div className="btn-row">
                  <button type="button" className="btn btn--sm" onClick={() => set('rotate', (((s.rotate + 270) % 360) as Settings['rotate']))} aria-label="Rotate left">
                    <RotateCcw aria-hidden />
                  </button>
                  <button type="button" className="btn btn--sm" onClick={() => set('rotate', (((s.rotate + 90) % 360) as Settings['rotate']))} aria-label="Rotate right" data-testid="g-rotate-right">
                    <RotateCw aria-hidden />
                  </button>
                  <button type="button" className={`btn btn--sm${s.flipH ? ' is-on' : ''}`} aria-pressed={s.flipH} onClick={() => set('flipH', !s.flipH)} aria-label="Flip horizontally">
                    <FlipHorizontal2 aria-hidden />
                  </button>
                  <button type="button" className={`btn btn--sm${s.flipV ? ' is-on' : ''}`} aria-pressed={s.flipV} onClick={() => set('flipV', !s.flipV)} aria-label="Flip vertically">
                    <FlipVertical2 aria-hidden />
                  </button>
                  <span className="muted small">{s.rotate ? `${s.rotate}°` : ''}</span>
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="g-width">
                  Width
                </label>
                <select id="g-width" className="select" value={s.width} onChange={(e) => set('width', Number(e.target.value))}>
                  <option value={0}>Keep ({geometry({ ...s, width: 0 }, info, 1).fullW} px)</option>
                  {[1200, 800, 640, 480, 400, 320, 240, 160, 128].filter((w) => w < geometry({ ...s, width: 0 }, info, 1).fullW).map((w) => (
                    <option key={w} value={w}>
                      {w} px
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}

          {tab === 'effects' ? (
            <>
              {(
                [
                  ['brightness', 'Brightness', -100, 100],
                  ['contrast', 'Contrast', -100, 100],
                  ['saturation', 'Saturation', -100, 100],
                  ['hue', 'Hue', -180, 180],
                ] as const
              ).map(([k, label, min, max]) => (
                <div className="field" key={k}>
                  <label className="field__label" htmlFor={`g-fx-${k}`}>
                    {label}: {s.effects[k] ?? 0}
                    {k === 'hue' ? '°' : ''}
                  </label>
                  <input id={`g-fx-${k}`} type="range" min={min} max={max} value={s.effects[k] ?? 0} onChange={(e) => setS((p) => ({ ...p, effects: { ...p.effects, [k]: Number(e.target.value) } }))} />
                </div>
              ))}
              <div className="check-row">
                {(
                  [
                    ['grayscale', 'Black and white'],
                    ['sepia', 'Sepia'],
                    ['invert', 'Invert'],
                  ] as const
                ).map(([k, label]) => (
                  <label className="check" key={k}>
                    <input type="checkbox" checked={!!s.effects[k]} onChange={(e) => setS((p) => ({ ...p, effects: { ...p.effects, [k]: e.target.checked } }))} />
                    <span className="check__label">{label}</span>
                  </label>
                ))}
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => set('effects', {})}>
                Reset effects
              </button>
            </>
          ) : null}

          {tab === 'text' ? (
            <>
              <div className="field">
                <label className="field__label" htmlFor="g-caption">
                  Caption
                </label>
                <textarea id="g-caption" className="textarea" rows={2} maxLength={140} value={s.caption.text} onChange={(e) => setS((p) => ({ ...p, caption: { ...p.caption, text: e.target.value } }))} placeholder="Type your caption" />
              </div>
              <div className="field-row">
                <div className="field">
                  <label className="field__label" htmlFor="g-cap-pos">
                    Position
                  </label>
                  <select id="g-cap-pos" className="select" value={s.caption.position} onChange={(e) => setS((p) => ({ ...p, caption: { ...p.caption, position: e.target.value as CaptionPosition } }))}>
                    <option value="top">Top</option>
                    <option value="center">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="g-cap-color">
                    Colour
                  </label>
                  <input id="g-cap-color" className="input input--color" type="color" value={s.caption.color} onChange={(e) => setS((p) => ({ ...p, caption: { ...p.caption, color: e.target.value } }))} />
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="g-cap-size">
                  Size: {Math.round(s.caption.scale * 100)}%
                </label>
                <input id="g-cap-size" type="range" min={0.4} max={2} step={0.05} value={s.caption.scale} onChange={(e) => setS((p) => ({ ...p, caption: { ...p.caption, scale: Number(e.target.value) } }))} />
              </div>
              <label className="check">
                <input type="checkbox" checked={s.caption.outline} onChange={(e) => setS((p) => ({ ...p, caption: { ...p.caption, outline: e.target.checked } }))} />
                <span className="check__label">Outline (readable on any background)</span>
              </label>
              <div className="field-row">
                <NumberField id="g-cap-from" label="From frame" value={Math.min(s.caption.from, list.length - 1) + 1} min={1} max={list.length} onChange={(v) => setS((p) => ({ ...p, caption: { ...p.caption, from: v - 1 } }))} />
                <NumberField id="g-cap-to" label="To frame" value={Math.min(s.caption.to, list.length - 1) + 1} min={1} max={list.length} onChange={(v) => setS((p) => ({ ...p, caption: { ...p.caption, to: v - 1 } }))} />
              </div>
            </>
          ) : null}

          {tab === 'frames' ? (
            <>
              <p className="field__hint">Select a frame to delete, duplicate, move or retime it. Changes play in the preview straight away.</p>
              <div className="framestrip" role="listbox" aria-label="Frames">
                {list.map((f, i) => (
                  <button key={`${i}-${f.index}`} type="button" role="option" aria-selected={i === sel} className={`framestrip__item${i === sel ? ' is-on' : ''}`} onClick={() => setSelected(i)}>
                    {thumbs?.[f.index] ? <Thumb data={thumbs[f.index]!} /> : <span className="framestrip__ph" />}
                    <span className="framestrip__label">
                      {i + 1} · {f.delay} ms
                    </span>
                  </button>
                ))}
              </div>
              {list[sel] ? (
                <div className="framestrip__tools">
                  <NumberField id="g-frame-delay" label={`Frame ${sel + 1}: time (ms)`} value={list[sel]!.delay} min={20} max={10000} onChange={(v) => editFrames((l) => l.map((f, i) => (i === sel ? { ...f, delay: v } : f)))} />
                  <div className="btn-row">
                    <button type="button" className="btn btn--sm" disabled={sel === 0} onClick={() => (editFrames((l) => swap(l, sel, sel - 1)), setSelected(sel - 1))} aria-label="Move frame earlier">
                      <ArrowLeft aria-hidden />
                    </button>
                    <button type="button" className="btn btn--sm" disabled={sel === list.length - 1} onClick={() => (editFrames((l) => swap(l, sel, sel + 1)), setSelected(sel + 1))} aria-label="Move frame later">
                      <ArrowRight aria-hidden />
                    </button>
                    <button type="button" className="btn btn--sm" onClick={() => editFrames((l) => [...l.slice(0, sel + 1), { ...l[sel]! }, ...l.slice(sel + 1)])}>
                      <Copy aria-hidden /> Duplicate
                    </button>
                    <button type="button" className="btn btn--sm" disabled={list.length < 2} onClick={() => (editFrames((l) => l.filter((_, i) => i !== sel)), setSelected(Math.max(0, sel - 1)))} data-testid="g-frame-delete">
                      <Trash2 aria-hidden /> Delete
                    </button>
                  </div>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => editFrames((l) => l.map((f) => ({ ...f, delay: list[sel]!.delay })))}>
                    Use {list[sel]!.delay} ms for every frame
                  </button>
                  {s.frames ? (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => set('frames', null)}>
                      Reset frames
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {tab === 'export' ? (
            <>
              <fieldset className="choice choice--row">
                <legend className="field__label">Format</legend>
                {(
                  [
                    ['gif', 'GIF', 'Plays everywhere, 256 colours'],
                    ['mp4', 'MP4', 'Far smaller, full colour, no transparency'],
                    ['webm', 'WebM', 'Small, for the web'],
                  ] as const
                ).map(([id, label, detail]) => (
                  <label key={id} className={`choice__opt${s.format === id ? ' is-on' : ''}`}>
                    <input type="radio" name="g-format" value={id} checked={s.format === id} onChange={() => set('format', id)} data-testid={`g-format-${id}`} />
                    <span className="choice__label">{label}</span>
                    <span className="choice__detail">{detail}</span>
                  </label>
                ))}
              </fieldset>
              {s.format === 'gif' ? (
                <>
                  <Segmented
                    label="Colours per frame"
                    value={s.colors}
                    onChange={(v) => set('colors', v)}
                    options={[
                      { value: 256, label: '256', title: 'Best quality' },
                      { value: 128, label: '128' },
                      { value: 64, label: '64' },
                      { value: 32, label: '32', title: 'Smallest file' },
                    ]}
                  />
                  <Segmented
                    label="Keep frames"
                    value={s.skip}
                    onChange={(v) => set('skip', v)}
                    options={[
                      { value: 1, label: 'All' },
                      { value: 2, label: 'Every 2nd' },
                      { value: 3, label: 'Every 3rd' },
                      { value: 4, label: 'Every 4th' },
                    ]}
                  />
                  <label className="check">
                    <input type="checkbox" checked={s.optimize} onChange={(e) => set('optimize', e.target.checked)} />
                    <span className="check__label">Store only what changes between frames</span>
                  </label>
                </>
              ) : (
                <>
                  <Segmented
                    label="Quality"
                    value={s.quality}
                    onChange={(v) => set('quality', v)}
                    options={[
                      { value: 'high', label: 'High' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'low', label: 'Low', title: 'Smallest file' },
                    ]}
                  />
                  <NumberField id="g-repeat" label="Play the animation this many times in the video" value={s.repeat} min={1} max={20} onChange={(v) => set('repeat', v)} />
                  <p className="field__hint">Videos have no transparency: transparent areas become white.</p>
                </>
              )}
              <button type="button" className="btn btn--primary" disabled={!!busy || !preview.length} onClick={() => void exportNow()}>
                Make {s.format.toUpperCase()}
              </button>
              <button type="button" className="btn" disabled={!!busy} onClick={() => void zipFrames()}>
                <FolderArchive aria-hidden /> Download frames as PNG (ZIP)
              </button>
            </>
          ) : null}
        </div>
        <button type="button" className="btn btn--ghost btn--sm studio__reset" onClick={onReset}>
          <X aria-hidden /> Start over
        </button>
      </div>
    </div>
  );
}

function swap<T>(l: T[], a: number, b: number): T[] {
  const out = l.slice();
  [out[a], out[b]] = [out[b]!, out[a]!];
  return out;
}

function Thumb({ data }: { data: ImageData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = data.width;
    c.height = data.height;
    c.getContext('2d')!.putImageData(data, 0, 0);
  }, [data]);
  return <canvas ref={ref} className="framestrip__thumb" aria-hidden />;
}

export function NumberField({ id, label, value, min, max, onChange }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const commit = useCallback((raw: string) => {
    const v = Number(raw);
    if (Number.isFinite(v) && raw.trim() !== '') onChange(Math.min(max, Math.max(min, Math.round(v))));
  }, [min, max, onChange]);
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => commit(e.target.value)} />
    </div>
  );
}
