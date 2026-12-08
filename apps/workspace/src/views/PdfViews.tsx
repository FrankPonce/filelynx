import { useCallback, useEffect, useMemo, useState } from 'react';
import { useHandoff } from '../lib/handoff';
import { ArrowLeft, ArrowRight, FileArchive, Layers, RotateCcw, RotateCw, Scissors, Square, Trash2, Undo2, FileOutput, Download } from 'lucide-react';
import { detectFormat, formatBytes, getEdge, readDetectSlices, sanitizeFilename, stripExtension } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OrderedList } from '../components/OrderedList';
import { OutputList } from '../components/OutputList';
import { PdfThumb, usePdfDoc } from '../components/PdfThumb';
import { Callout, ErrorCallout, Progress, Warnings, formatMs } from '../components/bits';
import { downloadBlob, downloadZip } from '../lib/download';
import { useJob, type JobView } from '../lib/useJob';

export interface PdfFile {
  id: string;
  name: string;
  file: Blob;
  pages: number | null;
  error: string | null;
}

export async function acceptPdfs(files: File[]): Promise<{ ok: PdfFile[]; rejected: string[] }> {
  const ok: PdfFile[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    const name = sanitizeFilename(file.name);
    const { head, tail } = await readDetectSlices(file);
    const d = detectFormat({ name, size: file.size, head, tail });
    if (d.formatId !== 'pdf') rejected.push(`${name} is not a PDF`);
    else if (d.encrypted) rejected.push(`${name} is encrypted — remove its password first`);
    else ok.push({ id: crypto.randomUUID(), name, file, pages: null, error: null });
  }
  return { ok, rejected };
}

export function JobStatusBlock({ view, onCancel, label }: { view: JobView; onCancel: () => void; label: string }) {
  if (view.status === 'running' || view.status === 'validating') {
    return (
      <div className="jobstatus" aria-live="polite">
        <Progress ratio={view.progress?.ratio ?? null} label={label} />
        <div className="jobstatus__row">
          <span className="muted small">{view.status === 'validating' ? 'Checking the output…' : (view.progress?.label ?? `${label}…`)}</span>
          <button type="button" className="btn btn--sm" onClick={onCancel}>
            <Square aria-hidden />
            Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      {view.error ? <ErrorCallout error={view.error} /> : null}
      {view.status === 'cancelled' ? <Callout tone="info">Cancelled. Nothing was saved.</Callout> : null}
      <Warnings items={view.warnings} />
    </>
  );
}

function PdfListItem({ file, onBroken }: { file: PdfFile; onBroken?: (id: string, broken: boolean) => void }) {
  const { doc, error } = usePdfDoc(file.file, file.name);
  useEffect(() => {
    if (error || doc) onBroken?.(file.id, Boolean(error));
  }, [error, doc, file.id, onBroken]);
  return (
    <div className="olist__file">
      <div className="olist__thumb">{doc ? <PdfThumb doc={doc} page={1} width={56} /> : null}</div>
      <div>
        <p className="olist__name" title={file.name}>
          {file.name}
        </p>
        <p className="muted small">
          {formatBytes(file.file.size)} · {error ? <span className="chip chip--danger">{error}</span> : doc ? `${doc.numPages} page${doc.numPages === 1 ? '' : 's'}` : '…'}
        </p>
      </div>
    </div>
  );
}

export function ToolHeader({ eyebrow, title, lede }: { eyebrow: string; title: string; lede: string }) {
  return (
    <div className="view__intro">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="view__title">{title}</h1>
      <p className="view__lede">{lede}</p>
    </div>
  );
}

/* ---------------------------------- Merge ---------------------------------- */

export function PdfMergeView() {
  const [files, setFiles] = useState<PdfFile[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const job = useJob();
  const add = async (list: File[]) => {
    const r = await acceptPdfs(list);
    setRejected(r.rejected);
    setFiles((f) => [...f, ...r.ok]);
    job.reset();
  };
  useHandoff(add);
  const onBroken = useCallback((id: string, isBroken: boolean) => {
    setBroken((prev) => {
      if (prev.has(id) === isBroken) return prev;
      const next = new Set(prev);
      if (isBroken) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const brokenCount = files.filter((f) => broken.has(f.id)).length;
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Merge PDFs" lede="Combine PDFs in the order you choose. Pages are copied as-is — text stays selectable." />
      {files.length === 0 ? (
        <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" title="Drop PDFs here" hint="Add two or more files" />
      ) : (
        <div className="tool">
          <OrderedList
            label="PDFs to merge, in order"
            items={files}
            onChange={(next) => {
              setFiles(next);
              job.reset();
            }}
            render={(f) => <PdfListItem file={f} onBroken={onBroken} />}
          />
          <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" compact title="Add more PDFs" />
          {rejected.length ? <Callout tone="warning" title="Some files were not added">{rejected.join('. ')}.</Callout> : null}
          {brokenCount ? (
            <Callout tone="warning" title={brokenCount === 1 ? 'One file can’t be opened' : `${brokenCount} files can’t be opened`}>
              Remove {brokenCount === 1 ? 'it' : 'them'} to merge the rest. Damaged PDFs can often be repaired by re-exporting or printing to PDF from the app that made them.
            </Callout>
          ) : null}
          <div className="tool__bar">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={files.length < 2 || brokenCount > 0 || job.busy}
              data-testid="run-tool"
              onClick={() => void job.run(getEdge('pdf.merge')!, files.map((f) => ({ id: f.id, name: f.name, formatId: 'pdf', blob: f.file })), {})}
            >
              <Layers aria-hidden />
              Merge {files.length} PDFs
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => (setFiles([]), job.reset())}>
              Start over
            </button>
          </div>
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Merging" />
          {job.view.status === 'done' ? (
            <>
              <Callout tone="success" title={`Merged into ${job.view.outputs[0]?.pages ?? '?'} pages in ${formatMs(job.view.elapsedMs)}.`}>
                The page count was checked by re-opening the result.
              </Callout>
              <OutputList outputs={job.view.outputs} />
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- Split ---------------------------------- */

export function PdfSplitView() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [mode, setMode] = useState<'every-page' | 'ranges'>('every-page');
  const [ranges, setRanges] = useState('');
  const [rejected, setRejected] = useState<string[]>([]);
  const { doc, error } = usePdfDoc(file?.file ?? null, file?.name ?? '');
  const job = useJob();
  const add = async (list: File[]) => {
    const r = await acceptPdfs(list.slice(0, 1));
    setRejected(r.rejected);
    if (r.ok[0]) setFile(r.ok[0]);
    job.reset();
  };
  useHandoff(add);
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Split a PDF" lede="Save every page as its own PDF, or split by ranges such as 1-3, 4-6." />
      {!file ? (
        <>
          <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" multiple={false} title="Drop a PDF here" />
          {rejected.length ? <Callout tone="warning">{rejected.join('. ')}.</Callout> : null}
        </>
      ) : (
        <div className="tool">
          <div className="tool__file">
            <p className="olist__name">{file.name}</p>
            <p className="muted small">
              {formatBytes(file.file.size)} · {doc ? `${doc.numPages} pages` : error ?? '…'}
            </p>
          </div>
          {error ? <Callout tone="danger">{error}</Callout> : null}
          <fieldset className="segmented">
            <legend className="field__label">Split into</legend>
            <label className={`segmented__opt${mode === 'every-page' ? ' is-on' : ''}`}>
              <input type="radio" name="split-mode" checked={mode === 'every-page'} onChange={() => setMode('every-page')} />
              One PDF per page
            </label>
            <label className={`segmented__opt${mode === 'ranges' ? ' is-on' : ''}`}>
              <input type="radio" name="split-mode" checked={mode === 'ranges'} onChange={() => setMode('ranges')} />
              Custom ranges
            </label>
          </fieldset>
          {mode === 'ranges' ? (
            <div className="field">
              <label className="field__label" htmlFor="split-ranges">
                Ranges — each comma-separated part becomes one PDF
              </label>
              <input id="split-ranges" className="input" placeholder="e.g. 1-3, 4, 5-" value={ranges} onChange={(e) => setRanges(e.target.value)} />
            </div>
          ) : null}
          {doc ? (
            <div className="pagegrid" aria-label="Pages">
              {Array.from({ length: Math.min(doc.numPages, 120) }, (_, i) => (
                <figure key={i} className="pagegrid__item">
                  <PdfThumb doc={doc} page={i + 1} />
                  <figcaption>{i + 1}</figcaption>
                </figure>
              ))}
            </div>
          ) : null}
          <div className="tool__bar">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={job.busy || !doc}
              data-testid="run-tool"
              onClick={() => void job.run(getEdge('pdf.split')!, [{ id: file.id, name: file.name, formatId: 'pdf', blob: file.file }], { mode, ranges })}
            >
              <Scissors aria-hidden />
              Split PDF
            </button>
            {job.view.outputs.length > 1 ? (
              <button type="button" className="btn" onClick={() => void downloadZip(job.view.outputs, `${stripExtension(file.name)}-split.zip`)}>
                <FileArchive aria-hidden />
                Download all (.zip)
              </button>
            ) : null}
            <button type="button" className="btn btn--ghost" onClick={() => (setFile(null), job.reset())}>
              Choose another PDF
            </button>
          </div>
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Splitting" />
          <OutputList outputs={job.view.outputs} />
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Organize -------------------------------- */

export function PdfOrganizeView() {
  const [original, setOriginal] = useState<PdfFile | null>(null);
  const [history, setHistory] = useState<Blob[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [rejected, setRejected] = useState<string[]>([]);
  const current = history[history.length - 1] ?? original?.file ?? null;
  const { doc, error } = usePdfDoc(current, original?.name ?? '');
  const job = useJob();

  // Pending order: display position → page index in the current document. Committed with "Apply order".
  const [order, setOrder] = useState<number[] | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  useEffect(() => {
    setSelected(new Set());
    setOrder(null);
  }, [current]);
  const pageCount = doc ? Math.min(doc.numPages, 200) : 0;
  const view = order ?? Array.from({ length: pageCount }, (_, i) => i);
  const reordered = order !== null && order.some((p, i) => p !== i);

  /** Move the given display positions as a block so they start at `to` (a gap index 0..n). */
  const moveBlock = (positions: number[], to: number) => {
    const set = new Set(positions);
    const moving = view.filter((_, i) => set.has(i));
    const rest = view.filter((_, i) => !set.has(i));
    const before = positions.filter((p) => p < to).length;
    const at = Math.max(0, Math.min(rest.length, to - before));
    const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    setOrder(next);
    setSelected(new Set(moving.map((_, k) => at + k)));
  };
  const nudge = (dir: -1 | 1) => {
    const pos = [...selected].sort((a, b) => a - b);
    if (!pos.length) return;
    const to = dir < 0 ? Math.max(0, pos[0]! - 1) : Math.min(view.length, pos[pos.length - 1]! + 2);
    moveBlock(pos, to);
  };

  const add = async (list: File[]) => {
    const r = await acceptPdfs(list.slice(0, 1));
    setRejected(r.rejected);
    if (r.ok[0]) {
      setOriginal(r.ok[0]);
      setHistory([]);
    }
  };
  useHandoff(add);

  const spec = useMemo(() => [...selected].sort((a, b) => a - b).map((i) => i + 1).join(','), [selected]);
  const orderSpec = view.map((i) => i + 1).join(',');

  const apply = useCallback(
    async (edgeId: string, options: Record<string, unknown>) => {
      if (!original || !current) return;
      const out = await job.run(getEdge(edgeId)!, [{ id: original.id, name: original.name, formatId: 'pdf', blob: current }], options);
      if (out?.[0]) setHistory((h) => [...h, out[0]!.blob]);
    },
    [original, current, job],
  );

  const toggle = (i: number, range: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (range && s.size) {
        const last = Math.max(...s);
        const [a, b] = last < i ? [last, i] : [i, last];
        for (let p = a; p <= b; p++) next.add(p);
      } else if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Organize pages" lede="Drag pages to reorder them, or select pages to rotate, extract or delete. Your original file is never modified." />
      {!original ? (
        <>
          <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" multiple={false} title="Drop a PDF here" />
          {rejected.length ? <Callout tone="warning">{rejected.join('. ')}.</Callout> : null}
        </>
      ) : (
        <div className="tool">
          <div className="organize-bar" role="toolbar" aria-label="Page actions">
            <span className="muted small organize-bar__count">{selected.size ? `${selected.size} selected` : 'Click to select · Shift-click for a range · Drag to reorder'}</span>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || Math.min(...selected) === 0} onClick={() => nudge(-1)} aria-label="Move selected pages earlier">
              <ArrowLeft aria-hidden />
              Earlier
            </button>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || Math.max(...selected) === view.length - 1} onClick={() => nudge(1)} aria-label="Move selected pages later">
              <ArrowRight aria-hidden />
              Later
            </button>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || reordered} onClick={() => void apply('pdf.rotate', { angle: 270, pages: spec })}>
              <RotateCcw aria-hidden />
              Rotate left
            </button>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || reordered} onClick={() => void apply('pdf.rotate', { angle: 90, pages: spec })} data-testid="rotate-right">
              <RotateCw aria-hidden />
              Rotate right
            </button>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || reordered} onClick={() => void apply('pdf.extract', { pages: spec })}>
              <FileOutput aria-hidden />
              Keep only selected
            </button>
            <button type="button" className="btn btn--sm" disabled={!selected.size || job.busy || reordered || selected.size === doc?.numPages} onClick={() => void apply('pdf.delete', { pages: spec })}>
              <Trash2 aria-hidden />
              Delete selected
            </button>
            <span className="organize-bar__spacer" />
            <button type="button" className="btn btn--ghost btn--sm" disabled={!history.length || job.busy} onClick={() => setHistory((h) => h.slice(0, -1))}>
              <Undo2 aria-hidden />
              Undo
            </button>
          </div>
          {reordered ? (
            <div className="organize-order" role="status">
              <span>New page order: {orderSpec}</span>
              <button type="button" className="btn btn--primary btn--sm" disabled={job.busy} onClick={() => void apply('pdf.extract', { pages: orderSpec })} data-testid="apply-order">
                Apply order
              </button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={job.busy} onClick={() => (setOrder(null), setSelected(new Set()))}>
                Reset
              </button>
            </div>
          ) : null}
          {error ? <Callout tone="danger">{error}</Callout> : null}
          {doc ? (
            <div className="pagegrid" aria-label="Pages — select to edit, drag to reorder" onDragEnd={() => (setDragFrom(null), setDropAt(null))}>
              {view.map((page, pos) => (
                <button
                  key={`${history.length}-${page}`}
                  type="button"
                  draggable={!job.busy}
                  className={`pagegrid__item pagegrid__item--select${selected.has(pos) ? ' is-selected' : ''}${dragFrom === pos ? ' is-dragging' : ''}${dropAt === pos ? ' is-drop-before' : ''}${dropAt === pos + 1 && pos === view.length - 1 ? ' is-drop-after' : ''}`}
                  aria-pressed={selected.has(pos)}
                  aria-label={`Page ${page + 1}${page !== pos ? `, now in position ${pos + 1}` : ''}`}
                  onClick={(e) => toggle(pos, e.shiftKey)}
                  onDragStart={(e) => {
                    setDragFrom(pos);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(pos));
                  }}
                  onDragOver={(e) => {
                    if (dragFrom === null) return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    setDropAt(e.clientX > r.left + r.width / 2 ? pos + 1 : pos);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom === null || dropAt === null) return;
                    // Drag a selected page and the whole selection moves with it.
                    const block = selected.has(dragFrom) ? [...selected].sort((a, b) => a - b) : [dragFrom];
                    moveBlock(block, dropAt);
                    setDragFrom(null);
                    setDropAt(null);
                  }}
                >
                  <PdfThumb doc={doc} page={page + 1} />
                  <span className="pagegrid__num">{page !== pos ? `${pos + 1} · was ${page + 1}` : pos + 1}</span>
                </button>
              ))}
            </div>
          ) : null}
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Applying" />
          <div className="tool__bar">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={!history.length || job.busy}
              onClick={() => current && downloadBlob(current, `${stripExtension(original.name)}-edited.pdf`)}
              data-testid="download-edited"
            >
              <Download aria-hidden />
              Download edited PDF
            </button>
            <span className="muted small">{history.length ? `${history.length} change${history.length === 1 ? '' : 's'} applied` : 'No changes yet'}</span>
            <button type="button" className="btn btn--ghost" onClick={() => (setOriginal(null), setHistory([]), job.reset())}>
              Choose another PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
