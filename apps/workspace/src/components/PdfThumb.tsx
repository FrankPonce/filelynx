import { useEffect, useRef, useState } from 'react';
import { openPdf, renderThumbnail } from '@filelynx/engines-browser/pdfjs';

type Doc = Awaited<ReturnType<typeof openPdf>>;

/** Opens a PDF once with PDF.js and exposes its page count; destroys it on unmount. */
export function usePdfDoc(file: Blob | null, name: string) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    let live = true;
    let opened: Doc | null = null;
    setDoc(null);
    setError(null);
    void (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        opened = await openPdf({ name, formatId: 'pdf', bytes });
        if (live) setDoc(opened);
        else void opened.loadingTask.destroy();
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Could not open this PDF.');
      }
    })();
    return () => {
      live = false;
      if (opened) void opened.loadingTask.destroy();
    };
  }, [file, name]);
  return { doc, error };
}

/** Renders one page thumbnail lazily (only when scrolled into view). */
export function PdfThumb({ doc, page, width = 132, rotation = 0 }: { doc: Doc; page: number; width?: number; rotation?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.3);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let done = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (done || !entries.some((e) => e.isIntersecting)) return;
        done = true;
        io.disconnect();
        void renderThumbnail(doc, page, width)
          .then((canvas) => {
            canvas.className = 'pdfthumb__canvas';
            canvas.setAttribute('aria-hidden', 'true');
            setRatio(canvas.height / canvas.width);
            el.replaceChildren(canvas);
          })
          .catch(() => el.classList.add('is-error'));
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [doc, page, width]);
  return <div ref={host} className="pdfthumb" style={{ aspectRatio: `1 / ${ratio}`, transform: rotation ? `rotate(${rotation}deg)` : undefined }} />;
}
