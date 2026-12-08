import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipPlayer, TimeField } from '../components/ClipPlayer';
import { ImagePreview } from '../components/ImagePreview';
import { handOff } from '../lib/handoff';
import { navigate } from '../lib/router';
import { Loader } from '../components/Loader';
import { ArrowRight, ChevronDown, ChevronUp, FileArchive, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { EDGES, formatBytes, getFormat } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OptionsPanel } from '../components/OptionsPanel';
import { OutputList } from '../components/OutputList';
import { Callout, ErrorCallout, FormatBadge, Progress, StateChip, Warnings, formatMs } from '../components/bits';
import { downloadZip } from '../lib/download';
import { LOSS_LABEL, explainTarget, targetLabel, targetsFor, useRuntime, type Target } from '../lib/runtime';
import {
  addFiles,
  cancel,
  clearAll,
  getState,
  optionsFor,
  removeItem,
  runKey,
  setTrim,
  reorder,
  requestRun,
  reuseOutput,
  setBatchTarget,
  setNotice,
  setOptions,
  setOverride,
  useQueue,
  type QueueItem,
} from '../lib/store';

const INPUT_FORMATS = [...new Set(EDGES.filter((e) => e.status === 'verified').flatMap((e) => (e.from === 'image' ? [] : [e.from])))];

function resolveTarget(item: QueueItem, targets: Target[], batchTarget: string | null): Target | null {
  if (item.targetOverride) {
    const t = targets.find((x) => x.id === item.targetOverride);
    if (t) return t;
  }
  if (batchTarget) {
    const t = targets.find((x) => x.to === batchTarget && x.final.from !== x.final.to) ?? targets.find((x) => x.to === batchTarget);
    // A file that cannot become the chosen format is left for the user to decide, never
    // silently converted to something else.
    return t ?? null;
  }
  return targets[0] ?? null;
}

export function ConvertView({ params }: { params: URLSearchParams }) {
  const runtime = useRuntime();
  const items = useQueue((s) => s.items);
  const batchTarget = useQueue((s) => s.batchTarget);
  const notice = useQueue((s) => s.notice);
  const options = useQueue((s) => s.options);
  const [selected, setSelected] = useState<string | null>(null);
  const preset = params.get('preset');
  const emphasis = preset === 'compress' || preset === 'resize' ? preset : null;

  // Deep links from the public site: ?from=pdf&to=jpeg preselects the target.
  useEffect(() => {
    const to = params.get('to');
    // An explicit link (from the public site or a tool) always wins over an earlier choice.
    if (to && getFormat(to)) setBatchTarget(to);
  }, [params]);

  const rows = useMemo(
    () =>
      items.map((item) => {
        const targets = targetsFor(item.formatId, runtime, item.detection?.flavor);
        return { item, targets, target: resolveTarget(item, targets, batchTarget) };
      }),
    [items, runtime, batchTarget],
  );

  const batchOptions = useMemo(() => {
    const set = new Map<string, number>();
    for (const r of rows) for (const t of new Set(r.targets.map((e) => e.to))) set.set(t, (set.get(t) ?? 0) + 1);
    return [...set.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const focus = rows.find((r) => r.item.id === selected) ?? rows.find((r) => r.target) ?? null;
  const focusTarget = focus?.target ?? null;
  const focusEdge = focusTarget?.final ?? null;
  const explained = focusTarget ? explainTarget(focusTarget) : null;
  const runnable = rows.filter((r) => r.target && (r.item.state === 'ready' || r.item.state === 'failed' || r.item.state === 'cancelled' || (r.item.state === 'completed' && r.item.doneKey !== runKey(r.target, r.item))));
  const outputs = items.flatMap((i) => i.outputs);
  const busy = items.some((i) => i.state === 'processing' || i.state === 'validating' || i.requested);

  const onFiles = (files: File[]) => void addFiles(files, runtime?.device ?? 'desktop');

  if (items.length === 0) {
    const intro = introFor(preset, params.get('from'), params.get('to'));
    return (
      <div className="view view--empty">
        <div className="view__intro">
          <p className="eyebrow">{intro.eyebrow}</p>
          <h1 className="view__title">{intro.title}</h1>
          <p className="view__lede">{intro.lede}</p>
        </div>
        <DropZone
          onFiles={onFiles}
          title={intro.drop}
          accept={intro.accept}
          hint={
            <>
              or paste from the clipboard · up to {runtime?.device === 'mobile' ? 10 : 20} files
            </>
          }
        />
        {intro.generic ? (
        <div className="supported">
          <p className="supported__label">Reads</p>
          <div className="supported__list">
            {INPUT_FORMATS.map((f) => (
              <FormatBadge key={f} id={f} />
            ))}
            <span className="fmt fmt--muted" title="HEIC decoding depends on your browser (Safari today).">
              HEIC*
            </span>
          </div>
        </div>
        ) : null}
        {notice ? <Callout tone="warning">{notice}</Callout> : null}
      </div>
    );
  }

  return (
    <div className="convert">
      <div className="convert__main">
        <div className="toolbar" role="toolbar" aria-label="Queue actions">
          <div className="toolbar__group">
            <label className="toolbar__label" htmlFor="batch-target">
              Convert all to
            </label>
            <select
              id="batch-target"
              className="select select--inline"
              value={batchTarget ?? ''}
              onChange={(e) => {
                setBatchTarget(e.target.value || null);
                for (const it of getState().items) setOverride(it.id, null);
              }}
            >
              <option value="">Per file</option>
              {batchOptions.map(([to, count]) => (
                <option key={to} value={to}>
                  {getFormat(to)?.label ?? to}
                  {count < rows.length ? ` (${count} of ${rows.length} files)` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar__group toolbar__group--end">
            {outputs.length > 1 ? (
              <button type="button" className="btn btn--sm" onClick={() => void downloadZip(outputs).catch((e: Error) => setNotice(e.message))}>
                <FileArchive aria-hidden />
                Download all (.zip)
              </button>
            ) : null}
            <button type="button" className="btn btn--ghost btn--sm" onClick={clearAll}>
              <Trash2 aria-hidden />
              Clear
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={runnable.length === 0}
              onClick={() => runnable.forEach((r) => r.target && requestRun(r.item.id, r.target.id))}
              data-testid="convert-all"
            >
              <Play aria-hidden />
              {busy ? 'Converting…' : runnable.length > 1 ? `Convert ${runnable.length} files` : 'Convert'}
            </button>
          </div>
        </div>

        {notice ? (
          <Callout tone="warning">
            {notice}{' '}
            <button type="button" className="link-btn" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </Callout>
        ) : null}

        <ol className="queue" aria-label="Files">
          {rows.map(({ item, targets, target }, index) => (
            <QueueRow
              key={item.id}
              item={item}
              targets={targets}
              target={target}
              selected={focus?.item.id === item.id}
              onSelect={() => setSelected(item.id)}
              first={index === 0}
              last={index === rows.length - 1}
            />
          ))}
        </ol>
        <DropZone onFiles={onFiles} compact title="Add more files" acceptPaste />
      </div>

      <aside className="convert__side" aria-label="Output settings">
        {focusTarget && focusEdge && explained && focus ? (
          <>
            <div className="side-head">
              <p className="eyebrow">Output</p>
              <div className="side-route">
                <FormatBadge id={focus.item.formatId} />
                {focusTarget.via.map((f) => (
                  <span key={f} className="side-route__via">
                    <ArrowRight aria-hidden className="side-route__arrow" />
                    <FormatBadge id={f} />
                  </span>
                ))}
                <ArrowRight aria-hidden className="side-route__arrow" />
                <FormatBadge id={focusTarget.to} />
                <span className={`chip chip--${focusTarget.loss === 'lossless' ? 'success' : 'warning'}`}>{LOSS_LABEL[focusTarget.loss]}</span>
              </div>
              {focusTarget.via.length ? (
                <p className="side-file">No direct conversion exists, so FileLynx converts in {focusTarget.edges.length} steps. Each step’s output is checked before the next begins.</p>
              ) : null}
              <p className="side-file" title={focus.item.name}>
                Settings for <strong>{focus.item.name}</strong>
                {rows.length > 1 ? ' and every file using this conversion' : ''}
              </p>
            </div>
            <OptionsPanel edge={focusEdge} values={options[focusEdge.optionsSchemaId] ?? optionsFor(focusEdge.optionsSchemaId)} onChange={(p) => setOptions(focusEdge.optionsSchemaId, p)} emphasis={emphasis} />
            <div className="explain">
              <p className="explain__title">What carries over</p>
              <ul className="explain__list explain__list--keep">
                {explained.preserves.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <p className="explain__title">What changes or is lost</p>
              <ul className="explain__list explain__list--lose">
                {explained.discards.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              {explained.blocker ? <Callout tone="warning">{explained.blocker}</Callout> : null}
            </div>
          </>
        ) : (
          <div className="side-empty">
            <p className="eyebrow">Output</p>
            <p className="muted">Settings appear here once a file has a conversion available.</p>
          </div>
        )}
        <p className="side-privacy">Processed locally in this tab. Nothing is uploaded.</p>
      </aside>
    </div>
  );
}

/** Outputs another tool makes, offered in the same list so nobody has to know where they live. */
const OTHER_TOOLS = [
  { value: 'tool:video-gif', label: 'GIF (opens GIF Studio: pick the clip, size and speed)', href: '/gif?mode=video' },
  { value: 'tool:gif-edit', label: 'Edit the GIF (opens GIF Studio)', href: '/gif?mode=edit' },
];
function otherTools(id: string | undefined, category: string | undefined, animated: boolean) {
  if (category === 'video') return OTHER_TOOLS.filter((t) => t.value === 'tool:video-gif');
  if (id === 'gif' && animated) return OTHER_TOOLS.filter((t) => t.value === 'tool:gif-edit');
  return [];
}

function QueueRow({ item, targets, target, selected, onSelect, first, last }: { item: QueueItem; targets: Target[]; target: Target | null; selected: boolean; onSelect: () => void; first: boolean; last: boolean }) {
  const active = item.state === 'processing' || item.state === 'validating';
  const dims = item.detection?.image && item.detection.image.width ? `${item.detection.image.width} × ${item.detection.image.height}` : null;
  // A finished row whose target or settings have since changed is ready to run again; its old results stay visible.
  const stale = item.state === 'completed' && target !== null && item.doneKey !== runKey(target, item);
  const batchTarget = useQueue((s) => s.batchTarget);
  const incompatible = !target && targets.length > 0 && batchTarget !== null;
  const unsupported = item.state !== 'queued' && item.state !== 'inspecting' && targets.length === 0;
  const fmt = item.formatId ? getFormat(item.formatId) : null;

  return (
    <li className={`qrow${selected ? ' is-selected' : ''}`} data-state={item.state} data-testid="queue-row" onFocusCapture={onSelect} onClick={onSelect}>
      <div className="qrow__head">
        <FormatBadge id={item.formatId} />
        <div className="qrow__file">
          <span className="qrow__name" title={item.name}>
            {item.name}
          </span>
          <span className="qrow__meta">
            <span>{formatBytes(item.size)}</span>
            {dims ? <span>{dims}</span> : null}
            {item.detection?.image?.animated ? <span>Animated</span> : null}
            {item.detection?.encrypted ? <span>Encrypted</span> : null}
          </span>
        </div>
        <div className="qrow__target">
          {targets.length > 0 ? (
            <>
              <ArrowRight aria-hidden className="qrow__arrow" />
              <select
                className="select select--inline"
                aria-label={`Output format for ${item.name}`}
                value={target?.id ?? ''}
                disabled={active}
                onChange={(e) => {
                  const tool = OTHER_TOOLS.find((t) => t.value === e.target.value);
                  if (!tool) return setOverride(item.id, e.target.value);
                  // Another tool does this one (video to GIF lives in GIF Studio): hand the file over.
                  handOff([item.file]);
                  navigate(tool.href);
                }}
                data-testid="target-select"
              >
                {incompatible ? (
                  <option value="" disabled>
                    Can’t become {getFormat(batchTarget)?.label ?? batchTarget}: pick a format
                  </option>
                ) : null}
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {targetLabel(t)}
                  </option>
                ))}
                {otherTools(fmt?.id, fmt?.category, !!item.detection?.image?.animated).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>
        <div className="qrow__status">
          <StateChip state={stale ? 'ready' : item.state} />
        </div>
        <div className="qrow__actions">
          {active || item.requested ? (
            <button type="button" className="btn btn--sm" onClick={() => cancel(item.id)} data-testid="cancel">
              <Square aria-hidden />
              Cancel
            </button>
          ) : target && item.state !== 'queued' && item.state !== 'inspecting' && (item.state !== 'completed' || stale) ? (
            <button type="button" className="btn btn--sm" onClick={() => requestRun(item.id, target.id)}>
              {item.state === 'failed' || item.state === 'cancelled' ? <RotateCcw aria-hidden /> : <Play aria-hidden />}
              {item.state === 'failed' || item.state === 'cancelled' ? 'Retry' : 'Convert'}
            </button>
          ) : null}
          <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Move ${item.name} up`} disabled={first} onClick={() => reorder(item.id, -1)}>
            <ChevronUp aria-hidden />
          </button>
          <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Move ${item.name} down`} disabled={last} onClick={() => reorder(item.id, 1)}>
            <ChevronDown aria-hidden />
          </button>
          <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Remove ${item.name}`} onClick={() => removeItem(item.id)}>
            <X aria-hidden />
          </button>
        </div>
      </div>

      {/* The source preview is for choosing the clip: it closes once the file is queued or converting,
          and stays closed while its result (with its own player) is current. */}
      {selected && target?.final.optionsSchemaId === 'media' && !active && !item.requested && (item.state !== 'completed' || stale) ? <QueueMedia item={item} /> : null}
      {selected && fmt?.category === 'image' && !active && !item.requested && (item.state !== 'completed' || stale) ? <ImagePreview file={item.file} animated={!!item.detection?.image?.animated} /> : null}
      {!selected && item.trim && (item.trim.start > 0.01 || item.trim.end < item.trim.duration - 0.05) ? (
        <p className="qrow__trimnote">
          Keeps {item.trim.start.toFixed(1)}–{item.trim.end.toFixed(1)} s of {item.trim.duration.toFixed(1)} s
        </p>
      ) : null}
      {active ? (
        <div className="qrow__job">
          <Loader label={item.state === 'validating' ? 'Checking the output' : 'Converting'} size={64} />
          <div className="qrow__job-progress">
            <Progress ratio={item.progress?.ratio ?? null} label={item.state === 'validating' ? 'Checking output' : (item.progress?.label ?? 'Processing')} />
            {item.progress?.label ? <p className="qrow__progress-label">{item.state === 'validating' ? 'Checking the output…' : item.progress.label}</p> : null}
          </div>
        </div>
      ) : null}

      {unsupported ? (
        <Callout tone="info" title={fmt ? `${fmt.label} files can’t be converted here yet.` : 'FileLynx doesn’t recognise this file.'}>
          {fmt
            ? `FileLynx only offers conversions it has tested. ${fmt.name} support is on the roadmap.`
            : 'It may be damaged, encrypted, or a format we don’t read. Try exporting it to a common format such as PDF, PNG or CSV.'}
        </Callout>
      ) : null}
      <Warnings items={item.warnings} />
      {item.error ? <ErrorCallout error={item.error} /> : null}
      {item.outputs.length ? (
        <>
          <p className="qrow__done">
            {stale ? 'Previous result: ' : ''}
            {item.outputs.length === 1 ? 'Converted' : `${item.outputs.length} files converted`} in {formatMs(item.elapsedMs)}, output verified
          </p>
          <OutputList outputs={item.outputs} onReuse={(o) => void reuseOutput(o as never)} />
        </>
      ) : null}
    </li>
  );
}

interface Intro {
  eyebrow: string;
  title: string;
  lede: string;
  drop: string;
  accept?: string;
  /** Only the plain "Convert anything" entry lists every readable format. */
  generic: boolean;
}

/** Each sidebar entry and public-site deep link gets its own intro instead of the generic one. */
function introFor(preset: string | null, from: string | null, to: string | null): Intro {
  if (preset === 'compress') {
    return { eyebrow: 'Images', title: 'Compress images', lede: 'Make JPG, PNG, WebP and AVIF files smaller by quality, or to a target size such as 200 KB. Everything stays in this tab.', drop: 'Drop images here', accept: 'image/*', generic: false };
  }
  if (preset === 'resize') {
    return { eyebrow: 'Images', title: 'Resize images', lede: 'Scale by a percentage or fit inside exact dimensions without distorting them. Everything stays in this tab.', drop: 'Drop images here', accept: 'image/*', generic: false };
  }
  if (from === 'pdf' && (to === 'jpeg' || to === 'png')) {
    return { eyebrow: 'PDF', title: 'PDF to image', lede: 'Turn every page, or the pages you choose, into JPG or PNG images at the resolution you need.', drop: 'Drop a PDF here', accept: 'application/pdf,.pdf', generic: false };
  }
  if (from === 'pdf' && to === 'txt') {
    return { eyebrow: 'PDF', title: 'PDF to text', lede: 'Extract the text of a PDF as plain UTF-8 text, page by page. Scanned PDFs have no text to extract.', drop: 'Drop a PDF here', accept: 'application/pdf,.pdf', generic: false };
  }
  if (from === 'docx' && to === 'pdf') {
    return { eyebrow: 'Documents', title: 'Word to PDF', lede: 'Lay out Word documents as PDFs in this tab: page size, fonts, tables, images, headers and page numbers. Nothing is uploaded.', drop: 'Drop Word documents here', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', generic: false };
  }
  if (from === 'json' && to === 'json') {
    return { eyebrow: 'Data', title: 'Format JSON', lede: 'Validate, pretty-print, sort the keys of, or minify JSON. Syntax errors are shown with their position.', drop: 'Drop a JSON file here', accept: '.json,application/json', generic: false };
  }
  const f = from ? getFormat(from) : undefined;
  const t = to ? getFormat(to) : undefined;
  if (f && t && from === to && f.category === 'video') {
    return { eyebrow: 'Video', title: 'Compress video', lede: 'Make videos smaller, shorter, lower resolution or silent. MP4, MOV and WebM; everything stays in this tab.', drop: 'Drop videos here', accept: 'video/*,.mp4,.mov,.webm', generic: false };
  }
  if (f && t) {
    const accept = [...f.extensions.map((e) => `.${e}`), ...f.mime].join(',');
    return { eyebrow: 'Convert', title: `${f.label} to ${t.label}`, lede: `Drop ${f.label} files and they convert to ${t.label} in this tab. Nothing is uploaded.`, drop: `Drop ${f.label} files here`, accept, generic: false };
  }
  return {
    eyebrow: 'Convert',
    title: 'Drop a file. See what it can become.',
    lede: 'FileLynx reads the file’s real format, shows only conversions it can actually perform, and processes everything in this browser tab.',
    drop: 'Drop files here',
    generic: true,
  };
}

/**
 * The selected audio/video file, opened in FileLynx's player: its progress bar is the trim
 * bar for this file only (each file in the queue keeps its own clip).
 */
function QueueMedia({ item }: { item: QueueItem }) {
  const audio = getFormat(item.formatId ?? '')?.category === 'audio';
  const [duration, setDuration] = useState(item.trim?.duration ?? 0);
  const [failed, setFailed] = useState(false);
  const probe = useRef(false);
  useEffect(() => {
    if (duration || probe.current) return;
    probe.current = true;
    const el = document.createElement(audio ? 'audio' : 'video');
    const url = URL.createObjectURL(item.file);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      if (d > 0) {
        setDuration(d);
        if (!item.trim) setTrim(item.id, 0, Math.round(d * 100) / 100, d);
      } else setFailed(true);
      URL.revokeObjectURL(url);
    };
    el.onerror = () => {
      setFailed(true);
      URL.revokeObjectURL(url);
    };
    el.src = url;
  }, [audio, duration, item.file, item.id, item.trim]);
  if (failed) return <p className="qrow__trimnote">This browser cannot preview this file, so it will be converted whole.</p>;
  if (!duration || !item.trim) return <div className="qrow__media qrow__media--loading" aria-busy="true" />;
  const { start, end } = item.trim;
  return (
    <div className={`qrow__media${audio ? ' qrow__media--audio' : ''}`} data-testid="queue-media" onClick={(e) => e.stopPropagation()}>
      <ClipPlayer file={item.file} duration={duration} audio={audio} start={start} end={end} onChange={(s, e) => setTrim(item.id, s, e, duration)} />
      <details className="disclosure">
        <summary>Exact times</summary>
        <div className="disclosure__body">
          <div className="field-row">
            <TimeField id={`${item.id}-ts`} label="Start (s)" value={start} onCommit={(t) => setTrim(item.id, Math.max(0, Math.min(t, end - 0.1)), end, duration)} />
            <TimeField id={`${item.id}-te`} label="End (s)" value={end} onCommit={(t) => setTrim(item.id, start, Math.min(duration, Math.max(t, start + 0.1)), duration)} />
          </div>
        </div>
      </details>
    </div>
  );
}
