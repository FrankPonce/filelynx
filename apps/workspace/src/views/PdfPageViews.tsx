import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { useHandoff } from '../lib/handoff';
import { Download, Files, FileText, Link2, Link2Off, RotateCcw, RotateCw, Undo2, X } from 'lucide-react';
import { getEdge, stripExtension } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OutputList, type OutputLike } from '../components/OutputList';
import { PdfThumb, usePdfDoc } from '../components/PdfThumb';
import { Segmented } from '../components/Segmented';
import { Callout } from '../components/bits';
import { downloadBlob, downloadZip } from '../lib/download';
import { useJob } from '../lib/useJob';
import { FileLine, Intake, usePdfIntake } from './PdfEditViews';
import { JobStatusBlock, ToolHeader, acceptPdfs, type PdfFile } from './PdfViews';

type Doc = NonNullable<ReturnType<typeof usePdfDoc>['doc']>;
const PT_PER_MM = 72 / 25.4;
/** The engine refuses a crop that leaves less than 36 pt (about 12.7 mm); keep the UI inside that. */
const MIN_KEEP_MM = 15;

/** A page's displayed size in points (rotation and crop box applied, as PDF.js shows it). */
function usePageSize(doc: Doc | null, n: number) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!doc) return;
    let live = true;
    void doc
      .getPage(Math.min(n, doc.numPages))
      .then((p) => {
        const v = p.getViewport({ scale: 1 });
        if (live) setSize({ w: v.width, h: v.height });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [doc, n]);
  return size;
}

/** All pages, or a typed selection (the input only appears when it is needed). */
function PagesField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const some = value !== 'all';
  return (
    <>
      <Segmented
        label="Pages"
        options={[
          { value: 'all', label: 'All pages', icon: <Files /> },
          { value: 'some', label: 'Some pages', icon: <FileText /> },
        ]}
        value={some ? 'some' : 'all'}
        onChange={(v) => onChange(v === 'all' ? 'all' : some ? value : '1')}
      />
      {some ? (
        <div className="field">
          <label className="field__label" htmlFor={id}>
            Page numbers
          </label>
          <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="1-3, 5" />
        </div>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Page numbers

const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;
type Pos = (typeof POSITIONS)[number];
const posName = (p: Pos) => p.replace('-center', ' centre').replace('-', ' ').replace(/^./, (c) => c.toUpperCase());

type NumFormat = 'n' | 'n-of-total' | 'page-n' | 'page-n-of-total';
function pageLabel(format: NumFormat, n: number, total: number): string {
  return format === 'n-of-total' ? `${n} / ${total}` : format === 'page-n' ? `Page ${n}` : format === 'page-n-of-total' ? `Page ${n} of ${total}` : String(n);
}

/** A small page with the six places a number can go: click one. Arrow keys move between them. */
function PositionPicker({ value, onChange }: { value: Pos; onChange: (p: Pos) => void }) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: KeyboardEvent) => {
    const i = POSITIONS.indexOf(value);
    const col = i % 3;
    const row = Math.floor(i / 3);
    const next =
      e.key === 'ArrowRight' ? row * 3 + Math.min(2, col + 1) : e.key === 'ArrowLeft' ? row * 3 + Math.max(0, col - 1) : e.key === 'ArrowDown' ? 3 + col : e.key === 'ArrowUp' ? col : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(POSITIONS[next]!);
    refs.current[next]?.focus();
  };
  return (
    <div className="field">
      <span className="field__label" id={id}>
        Position: {posName(value).toLowerCase()}
      </span>
      <div className="pospick" role="radiogroup" aria-labelledby={id} onKeyDown={onKey} data-testid="position-picker">
        <span className="pospick__lines" aria-hidden />
        {POSITIONS.map((p, i) => (
          <button
            key={p}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={p === value}
            aria-label={posName(p)}
            title={posName(p)}
            tabIndex={p === value ? 0 : -1}
            className={`pospick__spot pospick__spot--${p}${p === value ? ' is-on' : ''}`}
            onClick={() => onChange(p)}
          />
        ))}
      </div>
    </div>
  );
}

export function PdfPageNumbersView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const [o, setO] = useState({ position: 'bottom-center' as Pos, format: 'n' as NumFormat, start: 1, size: 11, marginMm: 10, skipFirst: false, pages: 'all' });
  const job = useJob();
  const out = job.view.outputs[0] ?? null;
  const { doc: src } = usePdfDoc(pdf?.file ?? null, pdf?.name ?? '');
  const { doc: result } = usePdfDoc(out?.blob ?? null, out?.name ?? '');
  const count = src?.numPages ?? 1;
  const previewPage = o.skipFirst && count > 1 ? 2 : 1;
  const size = usePageSize(src, previewPage);
  const last = o.start + count - 1;
  const set = <K extends keyof typeof o>(k: K, v: (typeof o)[K]) => {
    setO((p) => ({ ...p, [k]: v }));
    if (out) job.reset();
  };
  const label = pageLabel(o.format, o.start + previewPage - 1, last);
  const cq = (pt: number) => `${size ? (pt / size.w) * 100 : 0}cqw`;
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Add page numbers" lede="Number every page, or only some, in the corner or style you choose. The preview shows exactly where the numbers go." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <FileLine pdf={pdf} onReset={() => (setPdf(null), job.reset())} />
            <div className="pdfedit__preview">
              <div className="pagestage" data-testid="number-preview">
                {out && result ? (
                  <PdfThumb key={out.id} doc={result} page={previewPage} width={420} />
                ) : src ? (
                  <>
                    <PdfThumb doc={src} page={previewPage} width={420} />
                    {size ? (
                      <span className={`pagestage__num pagestage__num--${o.position}`} style={{ fontSize: cq(o.size), ['--m' as string]: cq(o.marginMm * PT_PER_MM) }}>
                        {label}
                      </span>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
            <p className="muted small">{out ? `Page ${previewPage} of the numbered PDF.` : `Page ${previewPage}, previewed. Apply to write the numbers into the PDF.`}</p>
            <JobStatusBlock view={job.view} onCancel={job.cancel} label="Numbering" />
          </div>
          <div className="tool__col tool__col--side">
            <PositionPicker value={o.position} onChange={(p) => set('position', p)} />
            <Segmented
              label="Style"
              testId="number-format"
              options={[
                { value: 'n', label: '1' },
                { value: 'n-of-total', label: `1 / ${last}` },
                { value: 'page-n', label: 'Page 1' },
                { value: 'page-n-of-total', label: `Page 1 of ${last}` },
              ]}
              value={o.format}
              onChange={(v) => set('format', v)}
            />
            <div className="field-row">
              <div className="field">
                <label className="field__label" htmlFor="pn-start">
                  First number
                </label>
                <input id="pn-start" className="input" type="number" min={0} max={100000} value={o.start} onChange={(e) => set('start', Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
              </div>
              <label className="check check--field">
                <input type="checkbox" checked={o.skipFirst} onChange={(e) => set('skipFirst', e.target.checked)} />
                <span>Skip the cover page</span>
              </label>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="pn-size">
                Size: {o.size} pt
              </label>
              <input id="pn-size" type="range" min={6} max={48} value={o.size} onChange={(e) => set('size', Number(e.target.value))} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="pn-margin">
                Distance from the edge: {o.marginMm} mm
              </label>
              <input id="pn-margin" type="range" min={2} max={40} value={o.marginMm} onChange={(e) => set('marginMm', Number(e.target.value))} />
            </div>
            <PagesField id="pn-pages" value={o.pages} onChange={(v) => set('pages', v)} />
            <button type="button" className="btn btn--primary" data-testid="run-tool" disabled={job.busy} onClick={() => void job.run(getEdge('pdf.page-numbers')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: pdf.file }], o)}>
              Add page numbers
            </button>
            {out ? (
              <button type="button" className="btn" onClick={() => downloadBlob(out.blob, out.name)} data-testid="download">
                <Download aria-hidden /> Download PDF
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Crop

type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export function PdfCropView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const [c, setC] = useState<Record<Side, number>>({ top: 10, right: 10, bottom: 10, left: 10 });
  const [linked, setLinked] = useState(true);
  const [pages, setPages] = useState('all');
  const job = useJob();
  const out = job.view.outputs[0] ?? null;
  const { doc: src } = usePdfDoc(pdf?.file ?? null, pdf?.name ?? '');
  const { doc: result } = usePdfDoc(out?.blob ?? null, out?.name ?? '');
  const size = usePageSize(src, 1);
  const W = size ? size.w / PT_PER_MM : 210;
  const H = size ? size.h / PT_PER_MM : 297;
  const page = useRef<HTMLDivElement>(null);
  const drag = useRef<Side | null>(null);

  const dim = (s: Side) => (s === 'top' || s === 'bottom' ? H : W);
  const maxFor = (s: Side, cur: Record<Side, number>) => Math.max(0, dim(s) - cur[OPPOSITE[s]] - MIN_KEEP_MM);
  const maxLinked = Math.max(0, Math.floor((Math.min(W, H) - MIN_KEEP_MM) / 2));
  const round = (v: number) => Math.round(v * 2) / 2;

  const setSide = (s: Side, v: number) => {
    if (out) job.reset();
    if (linked) {
      const all = round(Math.min(maxLinked, Math.max(0, v)));
      setC({ top: all, right: all, bottom: all, left: all });
    } else setC((p) => ({ ...p, [s]: round(Math.min(maxFor(s, p), Math.max(0, v))) }));
  };

  const fromPointer = (s: Side, e: RPointerEvent) => {
    const r = page.current!.getBoundingClientRect();
    const v = s === 'top' ? ((e.clientY - r.top) / r.height) * H : s === 'bottom' ? ((r.bottom - e.clientY) / r.height) * H : s === 'left' ? ((e.clientX - r.left) / r.width) * W : ((r.right - e.clientX) / r.width) * W;
    setSide(s, v);
  };

  const onKey = (s: Side) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    // Arrow keys move the edge the way it points on screen.
    const towardsCentre = { top: 'ArrowDown', bottom: 'ArrowUp', left: 'ArrowRight', right: 'ArrowLeft' }[s];
    const outwards = { top: 'ArrowUp', bottom: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[s];
    const d = e.key === towardsCentre ? step : e.key === outwards ? -step : 0;
    if (!d) return;
    e.preventDefault();
    setSide(s, c[s] + d);
  };

  const none = !c.top && !c.right && !c.bottom && !c.left;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Crop PDF" lede="Trim the margins off your pages. Drag the edges on the page or type exact sizes; the crop can be undone later because nothing is deleted." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <FileLine pdf={pdf} onReset={() => (setPdf(null), job.reset())} />
            <div className="pdfedit__preview">
              {out && result ? (
                <div className="pagestage">
                  <PdfThumb key={out.id} doc={result} page={1} width={420} />
                </div>
              ) : (
                <div className="pagestage pagestage--crop" ref={page} data-testid="crop-preview">
                  {src ? <PdfThumb doc={src} page={1} width={420} /> : null}
                  <div className="cropbox" style={{ top: pct(c.top, H), right: pct(c.right, W), bottom: pct(c.bottom, H), left: pct(c.left, W) }}>
                    {SIDES.map((s) => (
                      <div
                        key={s}
                        className={`cropbox__edge cropbox__edge--${s}`}
                        role="slider"
                        tabIndex={0}
                        aria-label={`Trim from the ${s}`}
                        aria-valuemin={0}
                        aria-valuemax={Math.round(linked ? maxLinked : maxFor(s, c))}
                        aria-valuenow={c[s]}
                        aria-valuetext={`${c[s]} millimetres`}
                        onKeyDown={onKey(s)}
                        onPointerDown={(e) => {
                          drag.current = s;
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // Capture only keeps the drag when the pointer leaves the edge.
                          }
                        }}
                        onPointerMove={(e) => {
                          if (drag.current === s) fromPointer(s, e);
                        }}
                        onPointerUp={() => (drag.current = null)}
                        onPointerCancel={() => (drag.current = null)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <p className="muted small">{out ? 'Page 1 of the cropped PDF.' : 'Page 1. Drag an edge to trim it; the shaded area is cut off.'}</p>
            <JobStatusBlock view={job.view} onCancel={job.cancel} label="Cropping" />
          </div>
          <div className="tool__col tool__col--side">
            <button
              type="button"
              className={`btn btn--sm cropsides__link${linked ? ' is-on' : ''}`}
              aria-pressed={linked}
              onClick={() => {
                const next = !linked;
                setLinked(next);
                if (next) setSide('top', c.top);
              }}
            >
              {linked ? <Link2 aria-hidden /> : <Link2Off aria-hidden />}
              {linked ? 'Same on every side' : 'Each side separately'}
            </button>
            {linked ? (
              <div className="field">
                <label className="field__label" htmlFor="crop-all">
                  Trim: {c.top} mm from every side
                </label>
                <input id="crop-all" type="range" min={0} max={maxLinked} step={0.5} value={c.top} onChange={(e) => setSide('top', Number(e.target.value))} />
              </div>
            ) : (
              <fieldset className="cropsides">
                <legend className="field__label">Trim from each side (mm)</legend>
                {SIDES.map((s) => (
                  <label key={s} className={`cropsides__f cropsides__f--${s}`}>
                    <span className="sr-only">{s}</span>
                    <span aria-hidden className="cropsides__tag">
                      {s[0]!.toUpperCase()}
                    </span>
                    <input className="input" type="number" min={0} step={0.5} value={c[s]} onChange={(e) => setSide(s, Number(e.target.value) || 0)} aria-label={`Trim from the ${s}, in millimetres`} />
                  </label>
                ))}
                <span className="cropsides__page" aria-hidden />
              </fieldset>
            )}
            <PagesField id="crop-pages" value={pages} onChange={(v) => (setPages(v), out && job.reset())} />
            <p className="muted small">Content outside the crop is hidden, not deleted. To remove something for good, redact it instead.</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" data-testid="run-tool" disabled={job.busy || none} onClick={() => void job.run(getEdge('pdf.crop')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: pdf.file }], { ...c, pages })}>
                Crop PDF
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => (setC({ top: 0, right: 0, bottom: 0, left: 0 }), job.reset())}>
                <Undo2 aria-hidden /> Reset
              </button>
            </div>
            {out ? (
              <button type="button" className="btn" onClick={() => downloadBlob(out.blob, out.name)} data-testid="download">
                <Download aria-hidden /> Download PDF
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rotate (one or many PDFs)

interface RotItem extends PdfFile {
  /** Accumulated turn in degrees (can go past ±360 so the animation always turns the short way). */
  angle: number;
}
const norm = (a: number) => (((a % 360) + 360) % 360) as 0 | 90 | 180 | 270;
const turnText = (a: number) => (norm(a) === 90 ? 'Quarter turn right' : norm(a) === 180 ? 'Upside down' : norm(a) === 270 ? 'Quarter turn left' : 'Not rotated');

function RotCard({ item, onTurn, onRemove }: { item: RotItem; onTurn: (d: number) => void; onRemove: () => void }) {
  const { doc, error } = usePdfDoc(item.file, item.name);
  return (
    <li className="rotcard" data-testid="rot-card">
      <div className="rotcard__stage">
        <div className="rotcard__page" style={{ transform: `rotate(${item.angle}deg)` }}>
          {doc ? <PdfThumb doc={doc} page={1} width={180} /> : error ? <span className="rotcard__err">Can’t open</span> : null}
        </div>
      </div>
      <p className="rotcard__name" title={item.name}>
        {item.name}
      </p>
      <p className="rotcard__turn muted small">{turnText(item.angle)}</p>
      <div className="rotcard__tools">
        <button type="button" className="btn btn--sm btn--icon" aria-label={`Rotate ${item.name} left`} title="Rotate left" onClick={() => onTurn(-90)}>
          <RotateCcw aria-hidden />
        </button>
        <button type="button" className="btn btn--sm btn--icon" aria-label={`Rotate ${item.name} right`} title="Rotate right" onClick={() => onTurn(90)}>
          <RotateCw aria-hidden />
        </button>
        <button type="button" className="btn btn--ghost btn--sm btn--icon" aria-label={`Remove ${item.name}`} title="Remove" onClick={onRemove}>
          <X aria-hidden />
        </button>
      </div>
    </li>
  );
}

export function PdfRotateView() {
  const [items, setItems] = useState<RotItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [pages, setPages] = useState('all');
  const [results, setResults] = useState<OutputLike[]>([]);
  const job = useJob();
  const add = async (list: File[]) => {
    const r = await acceptPdfs(list);
    setRejected(r.rejected);
    setItems((p) => [...p, ...r.ok.map((f) => ({ ...f, angle: 0 }))]);
    setResults([]);
  };
  useHandoff(add);
  const turn = (id: string | null, d: number) => {
    setItems((p) => p.map((f) => (id === null || f.id === id ? { ...f, angle: f.angle + d } : f)));
    setResults([]);
    job.reset();
  };
  const todo = items.filter((f) => norm(f.angle) !== 0);
  const run = async () => {
    setResults([]);
    const outs: OutputLike[] = [];
    for (const f of todo) {
      const r = await job.run(getEdge('pdf.rotate')!, [{ id: f.id, name: f.name, formatId: 'pdf', blob: f.file }], { angle: norm(f.angle), pages });
      if (!r) return;
      outs.push(...r);
    }
    setResults(outs);
  };
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Rotate PDF" lede="Turn the pages of one PDF or many at once. The thumbnails turn as you click, so you can see each file is the right way up before you save." />
      {items.length === 0 ? (
        <>
          <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" title="Drop PDFs here" hint="One or many" />
          {rejected.length ? <Callout tone="warning">{rejected.join('. ')}.</Callout> : null}
        </>
      ) : (
        <div className="tool">
          <div className="rotbar">
            <span className="field__label">Rotate all</span>
            <button type="button" className="btn" onClick={() => turn(null, -90)} data-testid="rotate-all-left">
              <RotateCcw aria-hidden /> Left
            </button>
            <button type="button" className="btn" onClick={() => turn(null, 90)} data-testid="rotate-all-right">
              <RotateCw aria-hidden /> Right
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => (setItems((p) => p.map((f) => ({ ...f, angle: 0 }))), setResults([]), job.reset())}>
              <Undo2 aria-hidden /> Reset
            </button>
          </div>
          <ul className="rotgrid" aria-label="PDFs to rotate">
            {items.map((f) => (
              <RotCard key={f.id} item={f} onTurn={(d) => turn(f.id, d)} onRemove={() => (setItems((p) => p.filter((x) => x.id !== f.id)), setResults([]))} />
            ))}
          </ul>
          <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" compact title="Add more PDFs" />
          {rejected.length ? <Callout tone="warning" title="Some files were not added">{rejected.join('. ')}.</Callout> : null}
          <div className="rotpages">
            <PagesField id="rot-pages" value={pages} onChange={(v) => (setPages(v), setResults([]))} />
          </div>
          <div className="tool__bar">
            <button type="button" className="btn btn--primary btn--lg" data-testid="run-tool" disabled={job.busy || todo.length === 0} onClick={() => void run()}>
              {todo.length === 0 ? 'Turn a file to rotate it' : `Rotate ${todo.length} PDF${todo.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => (setItems([]), setResults([]), job.reset())}>
              Start over
            </button>
          </div>
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Rotating" />
          {results.length ? (
            <>
              <OutputList outputs={results} />
              {results.length > 1 ? (
                <button type="button" className="btn" onClick={() => void downloadZip(results, `${stripExtension(results[0]!.name)}-and-more-rotated.zip`)}>
                  <Download aria-hidden /> Download all (.zip)
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
