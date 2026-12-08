import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useHandoff } from '../lib/handoff';
import { Download, Eraser, PenLine, Trash2, Type as TypeIcon, Upload } from 'lucide-react';
import { formatBytes, getEdge, stripExtension } from '@filelynx/core';
import { readPdfMetadata, type PdfMetadataInfo } from '@filelynx/engines-browser/pdf-edit';
import { DropZone } from '../components/DropZone';
import { PdfThumb, usePdfDoc } from '../components/PdfThumb';
import { Callout } from '../components/bits';
import { downloadBlob } from '../lib/download';
import { useJob } from '../lib/useJob';
import { JobStatusBlock, ToolHeader, acceptPdfs, type PdfFile } from './PdfViews';

/** Shared intake: one PDF, with rejection messages. */
export function usePdfIntake() {
  const [pdf, setPdf] = useState<PdfFile | null>(null);
  const [rejected, setRejected] = useState<string[]>([]);
  const add = async (files: File[]) => {
    const r = await acceptPdfs(files.slice(0, 1));
    setRejected(r.rejected);
    if (r.ok[0]) setPdf(r.ok[0]);
  };
  useHandoff(add);
  return { pdf, setPdf, rejected, add };
}

export function Intake({ add, rejected }: { add: (f: File[]) => Promise<void>; rejected: string[] }) {
  return (
    <>
      <DropZone onFiles={(f) => void add(f)} accept="application/pdf,.pdf" multiple={false} title="Drop a PDF here" />
      {rejected.length ? <Callout tone="warning">{rejected.join('. ')}.</Callout> : null}
    </>
  );
}

export function FileLine({ pdf, onReset }: { pdf: PdfFile; onReset: () => void }) {
  return (
    <div className="pdfedit__file">
      <span className="fmt">PDF</span>
      <span className="pdfedit__name" title={pdf.name}>
        {pdf.name}
      </span>
      <span className="muted small">{formatBytes(pdf.file.size)}</span>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onReset}>
        Choose another PDF
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compress

const LEVELS = [
  { id: 'balanced', label: 'Balanced', detail: 'Photos at about 150 dpi. Good for screens and most printing.' },
  { id: 'strong', label: 'Strong', detail: 'About 110 dpi, lower quality. Smaller email attachments.' },
  { id: 'extreme', label: 'Smallest', detail: 'About 72 dpi. For upload limits; photos visibly softer.' },
] as const;

export function PdfCompressView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const [level, setLevel] = useState<(typeof LEVELS)[number]['id']>('balanced');
  const job = useJob();
  const out = job.view.outputs[0];
  const saved = pdf && out ? 1 - out.blob.size / pdf.file.size : 0;
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Compress PDF" lede="Shrinks the photos inside a PDF. Text, fonts and drawings are left exactly as they are, so it stays sharp and searchable." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool pdfedit">
          <FileLine pdf={pdf} onReset={() => (setPdf(null), job.reset())} />
          <fieldset className="choice">
            <legend className="field__label">Compression</legend>
            {LEVELS.map((l) => (
              <label key={l.id} className={`choice__opt${level === l.id ? ' is-on' : ''}`}>
                <input type="radio" name="level" value={l.id} checked={level === l.id} onChange={() => setLevel(l.id)} />
                <span className="choice__label">{l.label}</span>
                <span className="choice__detail">{l.detail}</span>
              </label>
            ))}
          </fieldset>
          <div className="tool__bar">
            <button type="button" className="btn btn--primary btn--lg" disabled={job.busy} onClick={() => void job.run(getEdge('pdf.compress')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: pdf.file }], { level })}>
              Compress PDF
            </button>
          </div>
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Compressing" />
          {out ? (
            <div className="pdfedit__result" data-testid="compress-result">
              <dl className="sizes">
                <div>
                  <dt>Before</dt>
                  <dd>{formatBytes(pdf.file.size)}</dd>
                </div>
                <div>
                  <dt>After</dt>
                  <dd>{formatBytes(out.blob.size)}</dd>
                </div>
                <div>
                  <dt>Saved</dt>
                  <dd>{saved > 0.005 ? `${Math.round(saved * 100)}%` : 'None'}</dd>
                </div>
              </dl>
              <button type="button" className="btn btn--primary" onClick={() => downloadBlob(out.blob, out.name)} data-testid="download">
                <Download aria-hidden /> Download PDF
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Watermark

export function PdfWatermarkView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const [o, setO] = useState({ text: 'CONFIDENTIAL', size: 56, opacity: 0.18, angle: 45, layout: 'center' as 'center' | 'tile', color: '#000000', pages: 'all' });
  const job = useJob();
  const out = job.view.outputs[0] ?? null;
  const { doc: preview } = usePdfDoc(out?.blob ?? pdf?.file ?? null, pdf?.name ?? '');
  const set = <K extends keyof typeof o>(k: K, v: (typeof o)[K]) => setO((p) => ({ ...p, [k]: v }));
  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Watermark PDF" lede="Stamp text such as CONFIDENTIAL or DRAFT across your pages, once in the middle or tiled." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <FileLine pdf={pdf} onReset={() => (setPdf(null), job.reset())} />
            <div className="pdfedit__preview">{preview ? <PdfThumb key={out?.id ?? 'src'} doc={preview} page={1} width={420} /> : null}</div>
            <p className="muted small">{out ? 'Preview of page 1 with the watermark.' : 'Page 1. Apply the watermark to see it here.'}</p>
            <JobStatusBlock view={job.view} onCancel={job.cancel} label="Watermarking" />
          </div>
          <div className="tool__col tool__col--side">
            <div className="field">
              <label className="field__label" htmlFor="wm-text">
                Text
              </label>
              <input id="wm-text" className="input" maxLength={120} value={o.text} onChange={(e) => set('text', e.target.value)} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="wm-layout">
                Layout
              </label>
              <select id="wm-layout" className="select" value={o.layout} onChange={(e) => set('layout', e.target.value as 'center' | 'tile')}>
                <option value="center">Once, in the middle</option>
                <option value="tile">Tiled across the page</option>
              </select>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="wm-size">
                Size: {o.size} pt
              </label>
              <input id="wm-size" type="range" min={12} max={140} value={o.size} onChange={(e) => set('size', Number(e.target.value))} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="wm-opacity">
                Opacity: {Math.round(o.opacity * 100)}%
              </label>
              <input id="wm-opacity" type="range" min={5} max={100} value={Math.round(o.opacity * 100)} onChange={(e) => set('opacity', Number(e.target.value) / 100)} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="wm-angle">
                Angle: {o.angle}°
              </label>
              <input id="wm-angle" type="range" min={-90} max={90} step={5} value={o.angle} onChange={(e) => set('angle', Number(e.target.value))} />
            </div>
            <div className="field-row">
              <div className="field">
                <label className="field__label" htmlFor="wm-color">
                  Colour
                </label>
                <input id="wm-color" className="input input--color" type="color" value={o.color} onChange={(e) => set('color', e.target.value)} />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="wm-pages">
                  Pages
                </label>
                <input id="wm-pages" className="input" value={o.pages} onChange={(e) => set('pages', e.target.value)} placeholder="all, or 1-3, 5" />
              </div>
            </div>
            <button type="button" className="btn btn--primary" disabled={job.busy || !o.text.trim()} onClick={() => void job.run(getEdge('pdf.watermark')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: pdf.file }], o)}>
              {out ? 'Update watermark' : 'Apply watermark'}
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
// Metadata

const FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'subject', label: 'Subject' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'creator', label: 'Created with (application)' },
  { key: 'producer', label: 'PDF producer' },
] as const;
type FieldKey = (typeof FIELDS)[number]['key'];

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'Not set');

export function PdfMetadataView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const [info, setInfo] = useState<PdfMetadataInfo | null>(null);
  const [form, setForm] = useState<Record<FieldKey, string>>({ title: '', author: '', subject: '', keywords: '', creator: '', producer: '' });
  const [readError, setReadError] = useState<string | null>(null);
  const job = useJob();
  const out = job.view.outputs[0] ?? null;
  const shown = out ?? (pdf ? { blob: pdf.file } : null);

  // Read whichever file is current: the original, or the result once saved (proves what was written).
  useEffect(() => {
    if (!shown) return;
    let live = true;
    setReadError(null);
    void shown.blob.arrayBuffer().then(async (buf) => {
      try {
        const m = await readPdfMetadata(new Uint8Array(buf));
        if (!live) return;
        setInfo(m);
        setForm({ title: m.title, author: m.author, subject: m.subject, keywords: m.keywords, creator: m.creator, producer: m.producer });
      } catch {
        if (live) setReadError('This PDF’s metadata could not be read.');
      }
    });
    return () => {
      live = false;
    };
  }, [shown?.blob]);

  const run = (clearAll: boolean) => pdf && void job.run(getEdge('pdf.metadata')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: out?.blob ?? pdf.file }], { clearAll, ...form });

  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="PDF metadata" lede="See the hidden details stored in a PDF (title, author, the app that made it, dates) and change or remove them." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <FileLine pdf={pdf} onReset={() => (setPdf(null), setInfo(null), job.reset())} />
            {readError ? <Callout tone="danger" title={readError} /> : null}
            {info ? (
              <div className="metaform">
                {FIELDS.map((f) => (
                  <div className="field" key={f.key}>
                    <label className="field__label" htmlFor={`meta-${f.key}`}>
                      {f.label}
                    </label>
                    <input id={`meta-${f.key}`} className="input" value={form[f.key]} maxLength={1000} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} placeholder="Empty" />
                  </div>
                ))}
              </div>
            ) : null}
            <JobStatusBlock view={job.view} onCancel={job.cancel} label="Saving" />
          </div>
          <div className="tool__col tool__col--side">
            {info ? (
              <dl className="stats" data-testid="meta-facts">
                <div>
                  <dt>Pages</dt>
                  <dd>{info.pages}</dd>
                </div>
                <div>
                  <dt>PDF version</dt>
                  <dd>{info.version ?? 'Unknown'}</dd>
                </div>
                <div>
                  <dt>Created</dt>
                  <dd>{fmtDate(info.created)}</dd>
                </div>
                <div>
                  <dt>Modified</dt>
                  <dd>{fmtDate(info.modified)}</dd>
                </div>
                <div>
                  <dt>XMP metadata</dt>
                  <dd>{info.hasXmp ? 'Present' : 'None'}</dd>
                </div>
              </dl>
            ) : null}
            <button type="button" className="btn btn--primary" disabled={job.busy || !info} onClick={() => run(false)}>
              Save changes
            </button>
            <button type="button" className="btn" disabled={job.busy || !info} onClick={() => run(true)}>
              <Eraser aria-hidden /> Remove all metadata
            </button>
            {out ? (
              <>
                <Callout tone="success" title="Saved">
                  The fields shown are read back from the new file.
                </Callout>
                <button type="button" className="btn" onClick={() => downloadBlob(out.blob, out.name || `${stripExtension(pdf.name)}.pdf`)} data-testid="download">
                  <Download aria-hidden /> Download PDF
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sign

type SigMode = 'draw' | 'type' | 'upload';
interface Placement {
  page: number;
  x: number;
  y: number;
  width: number;
}

/** Trim transparent borders and return a PNG data URL plus its aspect ratio. */
function exportSignature(canvas: HTMLCanvasElement): { url: string; aspect: number } | null {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let x0 = width,
    y0 = height,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad);
  y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { url: out.toDataURL('image/png'), aspect: out.width / out.height };
}

function SignaturePad({ onChange }: { onChange: (sig: { url: string; aspect: number } | null) => void }) {
  const [mode, setMode] = useState<SigMode>('draw');
  const [ink, setInk] = useState('#111111');
  const [typed, setTyped] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const W = 900,
    H = 300;

  const clear = useCallback(() => {
    canvas.current?.getContext('2d')!.clearRect(0, 0, W, H);
    onChange(null);
  }, [onChange]);

  const commit = useCallback(() => canvas.current && onChange(exportSignature(canvas.current)), [onChange]);

  useEffect(() => {
    if (mode !== 'type' || !canvas.current) return;
    const ctx = canvas.current.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    if (!typed.trim()) return onChange(null);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 120;
    const font = (s: number) => `italic ${s}px "Segoe Script", "Brush Script MT", "Snell Roundhand", "Apple Chancery", cursive`;
    ctx.font = font(size);
    while (ctx.measureText(typed).width > W - 40 && size > 24) ctx.font = font((size -= 4));
    ctx.fillText(typed, W / 2, H / 2);
    commit();
  }, [typed, ink, mode, commit, onChange]);

  const pos = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const upload = async (file: File) => {
    const bmp = await createImageBitmap(file);
    const ctx = canvas.current!.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, W, H);
    const s = Math.min(W / bmp.width, H / bmp.height);
    ctx.drawImage(bmp, (W - bmp.width * s) / 2, (H - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    // A photo or scan of a signature: make the paper transparent.
    const img = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < img.data.length; i += 4) {
      const lum = 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!;
      if (lum > 200) img.data[i + 3] = 0;
      else img.data[i + 3] = Math.min(img.data[i + 3]!, Math.round(((200 - lum) / 200) * 255 * 1.6));
    }
    ctx.putImageData(img, 0, 0);
    commit();
  };

  return (
    <div className="sigpad">
      <div className="tabs" role="tablist" aria-label="How to create the signature">
        {(
          [
            ['draw', 'Draw', PenLine],
            ['type', 'Type', TypeIcon],
            ['upload', 'Upload', Upload],
          ] as const
        ).map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} className={`tabs__tab${mode === id ? ' is-on' : ''}`} onClick={() => (setMode(id), clear())}>
            <Icon aria-hidden /> {label}
          </button>
        ))}
      </div>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className={`sigpad__canvas${mode === 'draw' ? ' is-draw' : ''}`}
        aria-label={mode === 'draw' ? 'Signature drawing area: draw with the mouse, a finger or a pen' : 'Signature preview'}
        data-testid="sigpad"
        onPointerDown={(e) => {
          if (mode !== 'draw') return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = pos(e);
        }}
        onPointerMove={(e) => {
          if (mode !== 'draw' || !drawing.current) return;
          const p = pos(e);
          const ctx = e.currentTarget.getContext('2d')!;
          ctx.strokeStyle = ink;
          ctx.lineWidth = 4.5 * Math.max(0.6, Math.min(1.2, e.pressure ? e.pressure * 1.6 : 1));
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(drawing.current.x, drawing.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          drawing.current = p;
        }}
        onPointerUp={() => {
          if (mode !== 'draw' || !drawing.current) return;
          drawing.current = null;
          commit();
        }}
      />
      <div className="sigpad__bar">
        {mode === 'type' ? <input className="input" placeholder="Type your name" value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} aria-label="Your name" /> : null}
        {mode === 'upload' ? (
          <label className="btn btn--sm file-btn">
            <Upload aria-hidden /> Choose an image
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
        ) : null}
        <span className="sigpad__inks" role="radiogroup" aria-label="Ink colour">
          {[
            ['#111111', 'Black'],
            ['#1d3f91', 'Blue'],
          ].map(([c, name]) => (
            <button key={c} type="button" role="radio" aria-checked={ink === c} aria-label={name} className={`sigpad__ink sigpad__ink--${name!.toLowerCase()}${ink === c ? ' is-on' : ''}`} onClick={() => setInk(c!)} />
          ))}
        </span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={clear}>
          <Eraser aria-hidden /> Clear
        </button>
      </div>
    </div>
  );
}

export function PdfSignView() {
  const { pdf, setPdf, rejected, add } = usePdfIntake();
  const { doc } = usePdfDoc(pdf?.file ?? null, pdf?.name ?? '');
  const [sig, setSig] = useState<{ url: string; aspect: number } | null>(null);
  const [page, setPage] = useState(1);
  const [width, setWidth] = useState(0.3);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const job = useJob();
  const out = job.view.outputs[0] ?? null;
  const here = placements.find((p) => p.page === page) ?? null;
  const stage = useRef<HTMLDivElement>(null);

  const placeAt = (clientX: number, clientY: number, offset = { dx: 0.5, dy: 0.5 }) => {
    const r = stage.current!.getBoundingClientRect();
    const h = (width * r.width) / (sig?.aspect ?? 3) / r.height;
    const x = Math.min(1 - width, Math.max(0, (clientX - r.left) / r.width - width * offset.dx));
    const y = Math.min(1 - h, Math.max(0, (clientY - r.top) / r.height - h * offset.dy));
    setPlacements((ps) => [...ps.filter((p) => p.page !== page), { page, x, y, width }]);
  };

  useEffect(() => setPlacements((ps) => ps.map((p) => (p.page === page ? { ...p, width } : p))), [width]);

  const pages = doc ? Math.min(doc.numPages, 200) : 0;
  const overlayStyle = useMemo(() => (here ? { left: `${here.x * 100}%`, top: `${here.y * 100}%`, width: `${here.width * 100}%` } : undefined), [here]);

  return (
    <div className="view">
      <ToolHeader eyebrow="PDF" title="Sign PDF" lede="Draw, type or upload your signature and place it on any page. Everything stays on your device." />
      {!pdf ? (
        <Intake add={add} rejected={rejected} />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <FileLine pdf={pdf} onReset={() => (setPdf(null), setPlacements([]), job.reset())} />
            {pages > 1 ? (
              <div className="field">
                <label className="field__label" htmlFor="sign-page">
                  Page {page} of {pages}
                </label>
                <input id="sign-page" type="range" min={1} max={pages} value={page} onChange={(e) => setPage(Number(e.target.value))} />
              </div>
            ) : null}
            {doc ? (
              <div
                ref={stage}
                className={`signstage${sig ? ' is-ready' : ''}`}
                data-testid="sign-stage"
                onClick={(e) => sig && !drag.current && placeAt(e.clientX, e.clientY)}
                onPointerMove={(e) => drag.current && placeAt(e.clientX, e.clientY, { dx: drag.current.dx, dy: drag.current.dy })}
                onPointerUp={() => setTimeout(() => (drag.current = null), 0)}
              >
                <PdfThumb key={page} doc={doc} page={page} width={560} />
                {here && sig ? (
                  <img
                    className="signstage__sig"
                    src={sig.url}
                    alt="Your signature"
                    style={overlayStyle}
                    draggable={false}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      drag.current = { dx: (e.clientX - r.left) / r.width, dy: (e.clientY - r.top) / r.height };
                      stage.current?.setPointerCapture(e.pointerId);
                    }}
                  />
                ) : null}
              </div>
            ) : null}
            <p className="muted small">{sig ? (here ? 'Drag the signature to adjust it, or click elsewhere to move it.' : 'Click on the page where the signature should go.') : 'Create your signature first.'}</p>
          </div>
          <div className="tool__col tool__col--side">
            <SignaturePad onChange={setSig} />
            <div className="field">
              <label className="field__label" htmlFor="sign-width">
                Signature width: {Math.round(width * 100)}% of the page
              </label>
              <input id="sign-width" type="range" min={8} max={60} value={Math.round(width * 100)} onChange={(e) => setWidth(Number(e.target.value) / 100)} />
            </div>
            {placements.length ? (
              <ul className="plain-list signlist" aria-label="Signature placements">
                {placements
                  .slice()
                  .sort((a, b) => a.page - b.page)
                  .map((p) => (
                    <li key={p.page}>
                      <button type="button" className="link" onClick={() => setPage(p.page)}>
                        Page {p.page}
                      </button>
                      <button type="button" className="btn btn--ghost btn--sm" aria-label={`Remove the signature from page ${p.page}`} onClick={() => setPlacements((ps) => ps.filter((x) => x.page !== p.page))}>
                        <Trash2 aria-hidden />
                      </button>
                    </li>
                  ))}
              </ul>
            ) : null}
            <button
              type="button"
              className="btn btn--primary"
              disabled={!sig || !placements.length || job.busy}
              data-testid="apply-sign"
              onClick={() => sig && void job.run(getEdge('pdf.sign')!, [{ id: pdf.id, name: pdf.name, formatId: 'pdf', blob: pdf.file }], { image: sig.url, placements })}
            >
              Sign {placements.length > 1 ? `${placements.length} pages` : 'PDF'}
            </button>
            <JobStatusBlock view={job.view} onCancel={job.cancel} label="Signing" />
            {out ? (
              <button type="button" className="btn" onClick={() => downloadBlob(out.blob, out.name)} data-testid="download">
                <Download aria-hidden /> Download signed PDF
              </button>
            ) : null}
            <p className="field__hint">This adds a picture of your signature, which is what most forms ask for. It is not a certificate-based digital signature.</p>
          </div>
        </div>
      )}
    </div>
  );
}
