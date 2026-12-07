import { useEffect, useMemo, useState } from 'react';
import { Loader } from '../components/Loader';
import { ArrowRight, ChevronDown, ChevronUp, FileArchive, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { EDGES, formatBytes, getFormat } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OptionsPanel } from '../components/OptionsPanel';
import { OutputList } from '../components/OutputList';
import { Callout, ErrorCallout, FormatBadge, Progress, StateChip, Warnings, formatMs } from '../components/bits';
import { downloadZip } from '../lib/download';
import { LOSS_LABEL, explainTarget, targetById, targetLabel, targetsFor, useRuntime, type Target } from '../lib/runtime';
import {
  addFiles,
  cancel,
  clearAll,
  getState,
  optionsFor,
  removeItem,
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
    if (t) return t;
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
    if (to && getFormat(to) && !getState().batchTarget) setBatchTarget(to);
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
  const runnable = rows.filter((r) => r.target && (r.item.state === 'ready' || r.item.state === 'failed' || r.item.state === 'cancelled' || (r.item.state === 'completed' && r.item.doneTargetId !== r.target.id)));
  const outputs = items.flatMap((i) => i.outputs);
  const busy = items.some((i) => i.state === 'processing' || i.state === 'validating' || i.requested);

  const onFiles = (files: File[]) => void addFiles(files, runtime?.device ?? 'desktop');

  if (items.length === 0) {
    return (
      <div className="view view--empty">
        <div className="view__intro">
          <p className="eyebrow">{emphasis === 'compress' ? 'Compress images' : emphasis === 'resize' ? 'Resize images' : 'Convert'}</p>
          <h1 className="view__title">
            {emphasis === 'compress' ? 'Make images smaller, privately.' : emphasis === 'resize' ? 'Resize images on your device.' : 'Drop a file. See what it can become.'}
          </h1>
          <p className="view__lede">FileLynx reads the file’s real format, shows only conversions it can actually perform, and processes everything in this browser tab.</p>
        </div>
        <DropZone
          onFiles={onFiles}
          title="Drop files here"
          hint={
            <>
              or paste from the clipboard · up to {runtime?.device === 'mobile' ? 10 : 20} files
            </>
          }
        />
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

function QueueRow({ item, targets, target, selected, onSelect, first, last }: { item: QueueItem; targets: Target[]; target: Target | null; selected: boolean; onSelect: () => void; first: boolean; last: boolean }) {
  const active = item.state === 'processing' || item.state === 'validating';
  const dims = item.detection?.image && item.detection.image.width ? `${item.detection.image.width} × ${item.detection.image.height}` : null;
  const doneTarget = targetById(item.doneTargetId);
  // A finished row whose target has since changed is ready to run again; its old results stay visible.
  const stale = item.state === 'completed' && target !== null && doneTarget?.id !== target.id;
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
                onChange={(e) => setOverride(item.id, e.target.value)}
                data-testid="target-select"
              >
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {targetLabel(t)}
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
