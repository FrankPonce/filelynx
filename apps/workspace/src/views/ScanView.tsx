import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Camera, Download, FileText, Maximize, RotateCw, ScanSearch, Trash2, X } from 'lucide-react';
import { getEdge } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OutputList, type OutputLike } from '../components/OutputList';
import { Segmented } from '../components/Segmented';
import { Callout } from '../components/bits';
import { downloadZip } from '../lib/download';
import { useHandoff } from '../lib/handoff';
import { useJob } from '../lib/useJob';
import { detectCorners, enhance, insetQuad, outputSize, rotate90, warp, type Quad, type Rgba, type ScanLook } from '../lib/scan';
import { JobStatusBlock, ToolHeader } from './PdfViews';

/** Photos are scaled to this before scanning: plenty for A4 at ~250 dpi, and memory-safe. */
const MAX_SOURCE = 3000;
const PREVIEW_SIDE = 900;

interface Page {
  id: string;
  name: string;
  src: Rgba;
  quad: Quad;
  look: ScanLook;
  turns: number;
  detected: boolean;
}

function toCanvas(img: Rgba): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

function fromSource(source: CanvasImageSource, w: number, h: number): Rgba {
  const s = Math.min(1, MAX_SOURCE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(source, 0, 0, c.width, c.height);
  return { data: g.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height };
}

function makePage(src: Rgba, name: string): Page {
  const found = detectCorners(src);
  return { id: crypto.randomUUID(), name, src, quad: found ?? insetQuad(src.width, src.height), look: 'color', turns: 0, detected: !!found };
}

/** Straightened, cleaned, rotated page at a given maximum size. */
function render(p: Page, maxSide: number): Rgba {
  let out = enhance(warp(p.src, p.quad, outputSize(p.quad, maxSide)), p.look);
  for (let i = 0; i < p.turns % 4; i++) out = rotate90(out);
  return out;
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the page.'))), type, q));

export function ScanView() {
  const [pages, setPages] = useState<Page[]>([]);
  const [current, setCurrent] = useState(0);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<OutputLike[]>([]);
  const job = useJob();
  const page = pages[current] ?? null;

  const addPhotos = async (files: File[]) => {
    setError(null);
    const added: Page[] = [];
    for (const f of files) {
      try {
        const bmp = await createImageBitmap(f);
        added.push(makePage(fromSource(bmp, bmp.width, bmp.height), f.name.replace(/\.[^.]+$/, '')));
        bmp.close();
      } catch {
        setError(`“${f.name}” could not be opened as a photo in this browser.`);
      }
    }
    if (added.length) {
      setPages((p) => [...p, ...added]);
      setCurrent((c) => (pages.length ? pages.length : c));
      reset();
    }
  };
  useHandoff(addPhotos);

  const reset = () => {
    job.reset();
    setImages([]);
  };
  const update = (patch: Partial<Page>) => {
    setPages((ps) => ps.map((p, i) => (i === current ? { ...p, ...patch } : p)));
    reset();
  };

  const exportAll = async (as: 'pdf' | 'images') => {
    setError(null);
    try {
      const outs: OutputLike[] = [];
      for (const [i, p] of pages.entries()) {
        const canvas = toCanvas(render(p, MAX_SOURCE));
        const png = p.look === 'bw';
        const blob = await toBlob(canvas, png ? 'image/png' : 'image/jpeg', 0.9);
        outs.push({ id: p.id, name: `scan-${String(i + 1).padStart(2, '0')}.${png ? 'png' : 'jpg'}`, formatId: png ? 'png' : 'jpeg', mime: blob.type, blob });
      }
      if (as === 'images') {
        setImages(outs);
        return;
      }
      await job.run(
        getEdge('image.to-pdf')!,
        outs.map((o) => ({ id: o.id, name: o.name, formatId: o.formatId, blob: o.blob })),
        { pageSize: 'fit', orientation: 'auto', marginMm: 0 },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The scan could not be saved.');
    }
  };

  return (
    <div className="view">
      <ToolHeader eyebrow="Documents" title="Scan a document" lede="Photograph a page or use your camera. FileLynx finds the edges, straightens the page and makes it look scanned. Nothing leaves your device." />
      {error ? <Callout tone="warning">{error}</Callout> : null}
      {camera ? <CameraCapture onShot={(img) => (setPages((p) => [...p, makePage(img, `photo-${p.length + 1}`)]), setCurrent(pages.length), reset())} onClose={() => setCamera(false)} count={pages.length} /> : null}

      {!pages.length && !camera ? (
        <div className="scan__start">
          <button type="button" className="btn btn--primary btn--lg" onClick={() => setCamera(true)} data-testid="scan-camera">
            <Camera aria-hidden /> Use the camera
          </button>
          <DropZone onFiles={(f) => void addPhotos(f)} accept="image/*" title="Or drop photos of pages" hint="JPG, PNG, HEIC where your browser can open it. Several pages make one PDF." />
        </div>
      ) : null}

      {page && !camera ? (
        <>
          <div className="tool tool--split">
            <div className="tool__col">
              <CornerEditor page={page} onQuad={(quad) => update({ quad })} />
              <p className="muted small">
                {page.detected ? 'Edges found automatically. Drag a corner to adjust.' : 'No clear page edge found: drag the four corners onto the page’s corners.'}
              </p>
            </div>
            <div className="tool__col tool__col--side">
              <PreviewPane page={page} />
              <Segmented
                label="Look"
                value={page.look}
                onChange={(look) => update({ look })}
                testId="scan-look"
                options={[
                  { value: 'color', label: 'Colour', title: 'White paper, true colours' },
                  { value: 'gray', label: 'Greyscale' },
                  { value: 'bw', label: 'Black & white', title: 'Crisp text, like a scanner' },
                ]}
              />
              <div className="btn-row">
                <button type="button" className="btn btn--sm" onClick={() => update({ turns: page.turns + 1 })}>
                  <RotateCw aria-hidden /> Rotate
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    const q = detectCorners(page.src);
                    update({ quad: q ?? insetQuad(page.src.width, page.src.height), detected: !!q });
                  }}
                >
                  <ScanSearch aria-hidden /> Detect edges
                </button>
                <button type="button" className="btn btn--sm" onClick={() => update({ quad: insetQuad(page.src.width, page.src.height, 0) })}>
                  <Maximize aria-hidden /> Whole photo
                </button>
              </div>
            </div>
          </div>

          <ol className="scan__pages" aria-label="Pages">
            {pages.map((p, i) => (
              <li key={p.id} className={`scan__page${i === current ? ' is-current' : ''}`}>
                <button type="button" className="scan__pagebtn" onClick={() => setCurrent(i)} aria-label={`Page ${i + 1}`} aria-current={i === current ? 'true' : undefined}>
                  <Thumb page={p} />
                  <span>{i + 1}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon btn--sm"
                  aria-label={`Remove page ${i + 1}`}
                  onClick={() => {
                    setPages((ps) => ps.filter((x) => x.id !== p.id));
                    setCurrent((c) => Math.max(0, Math.min(c, pages.length - 2)));
                    reset();
                  }}
                >
                  <Trash2 aria-hidden />
                </button>
              </li>
            ))}
          </ol>

          <div className="scan__add">
            <button type="button" className="btn" onClick={() => setCamera(true)}>
              <Camera aria-hidden /> Add with camera
            </button>
            <DropZone onFiles={(f) => void addPhotos(f)} accept="image/*" compact title="Add photos" />
          </div>

          <div className="tool__bar">
            <button type="button" className="btn btn--primary btn--lg" disabled={job.busy} onClick={() => void exportAll('pdf')} data-testid="run-tool">
              <FileText aria-hidden /> Save as PDF ({pages.length} page{pages.length === 1 ? '' : 's'})
            </button>
            <button type="button" className="btn btn--lg" disabled={job.busy} onClick={() => void exportAll('images')}>
              <Download aria-hidden /> Save as images
            </button>
          </div>
          <JobStatusBlock view={job.view} onCancel={job.cancel} label="Making the PDF" />
          {job.view.status === 'done' ? <OutputList outputs={job.view.outputs} /> : null}
          {images.length ? (
            <>
              <OutputList outputs={images} />
              {images.length > 1 ? (
                <button type="button" className="btn" onClick={() => void downloadZip(images, 'scans.zip')}>
                  <Download aria-hidden /> Download all (.zip)
                </button>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The photo with the page outline; each corner is a draggable, keyboard-movable handle. */
function CornerEditor({ page, onQuad }: { page: Page; onQuad: (q: Quad) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string>();
  const drag = useRef<number | null>(null);
  useEffect(() => {
    let u: string | undefined;
    let live = true;
    void toBlob(toCanvas(page.src), 'image/jpeg', 0.85).then((b) => {
      if (!live) return;
      u = URL.createObjectURL(b);
      setUrl(u);
    });
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [page.src]);
  const { width: W, height: H } = page.src;
  const move = (i: number, x: number, y: number) => {
    const q = page.quad.map((p) => ({ ...p })) as Quad;
    q[i] = { x: Math.max(0, Math.min(W, x)), y: Math.max(0, Math.min(H, y)) };
    onQuad(q);
  };
  const fromPointer = (e: RPointerEvent) => {
    const r = host.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const names = ['Top-left', 'Top-right', 'Bottom-right', 'Bottom-left'];
  return (
    <div
      ref={host}
      className="scanedit"
      style={{ aspectRatio: `${W} / ${H}` }}
      onPointerMove={(e) => {
        if (drag.current === null) return;
        const p = fromPointer(e);
        move(drag.current, p.x, p.y);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      data-testid="scan-editor"
    >
      {url ? <img src={url} alt="" className="scanedit__img" draggable={false} /> : null}
      <svg className="scanedit__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <polygon points={page.quad.map((p) => `${p.x},${p.y}`).join(' ')} />
      </svg>
      {page.quad.map((p, i) => (
        <button
          key={i}
          type="button"
          className="scanedit__handle"
          style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}
          aria-label={`${names[i]} corner. Arrow keys move it.`}
          onPointerDown={(e) => {
            drag.current = i;
            try {
              host.current?.setPointerCapture(e.pointerId);
            } catch {
              // Capture only keeps the drag when the pointer leaves the photo.
            }
          }}
          onKeyDown={(e) => {
            const step = (e.shiftKey ? 20 : 4) * (W / 800);
            const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (!d) return;
            e.preventDefault();
            move(i, p.x + d[0]!, p.y + d[1]!);
          }}
        />
      ))}
    </div>
  );
}

/** Live result, recomputed shortly after the corners or settings stop changing. */
function PreviewPane({ page }: { page: Page }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const c = toCanvas(render(page, PREVIEW_SIDE));
        c.className = 'scanprev__canvas';
        host.current?.replaceChildren(c);
      } catch {
        host.current?.replaceChildren();
      }
    }, 120);
    return () => clearTimeout(t);
  }, [page]);
  return (
    <figure className="scanprev">
      <div ref={host} className="scanprev__frame" data-testid="scan-preview" />
      <figcaption className="muted small">Result</figcaption>
    </figure>
  );
}

function Thumb({ page }: { page: Page }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const c = toCanvas(render(page, 160));
        host.current?.replaceChildren(c);
      } catch {
        host.current?.replaceChildren();
      }
    }, 200);
    return () => clearTimeout(t);
  }, [page]);
  return <div ref={host} className="scan__thumb" aria-hidden />;
}

/** Live camera (rear camera on phones). Frames never leave the page. */
function CameraCapture({ onShot, onClose, count }: { onShot: (img: Rgba) => void; onClose: () => void; count: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        }
      } catch (e) {
        const name = (e as { name?: string })?.name;
        setError(name === 'NotAllowedError' ? 'Camera access was not allowed. Allow it in your browser’s site settings, or drop photos instead.' : 'No camera is available here. Drop photos of the pages instead.');
      }
    })();
    return () => {
      live = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    onShot(fromSource(v, v.videoWidth, v.videoHeight));
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
  };
  return (
    <div className="camera" data-testid="scan-camera-view">
      {error ? (
        <Callout tone="warning">{error}</Callout>
      ) : (
        <div className={`camera__stage${flash ? ' is-flash' : ''}`}>
          <video ref={video} className="camera__video" playsInline muted aria-label="Camera preview" />
        </div>
      )}
      <div className="camera__bar">
        <span className="muted small">{count ? `${count} page${count === 1 ? '' : 's'} captured` : 'Fill the frame with the page, on a darker surface.'}</span>
        {!error ? (
          <button type="button" className="btn btn--primary btn--lg camera__shutter" onClick={shoot}>
            <Camera aria-hidden /> Capture page
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onClose}>
          <X aria-hidden /> {count ? 'Done' : 'Close'}
        </button>
      </div>
    </div>
  );
}
