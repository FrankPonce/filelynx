import { useState } from 'react';
import { useHandoff } from '../lib/handoff';
import { FileText, Images as ImagesIcon, RectangleHorizontal, RectangleVertical, Scan } from 'lucide-react';
import { IMAGE_INPUTS, detectFormat, formatBytes, getEdge, readDetectSlices, sanitizeFilename } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { OrderedList } from '../components/OrderedList';
import { OutputList } from '../components/OutputList';
import { Callout, ErrorCallout, FormatBadge, Progress, Warnings, formatMs } from '../components/bits';
import { useJob } from '../lib/useJob';
import { useObjectUrl } from '../lib/useObjectUrl';
import { PageDiagram } from '../components/PageDiagram';
import { Segmented } from '../components/Segmented';

interface Img {
  id: string;
  name: string;
  file: File;
  formatId: string;
}

function Thumb({ file }: { file: File }) {
  const url = useObjectUrl(file);
  return url ? <img className="olist__img" src={url} alt="" decoding="async" /> : null;
}

export function ImagesToPdfView() {
  const [images, setImages] = useState<Img[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [marginMm, setMargin] = useState(10);
  const job = useJob();

  const add = async (files: File[]) => {
    const ok: Img[] = [];
    const bad: string[] = [];
    for (const file of files) {
      const name = sanitizeFilename(file.name);
      const { head, tail } = await readDetectSlices(file);
      const d = detectFormat({ name, size: file.size, head, tail });
      if (d.formatId && IMAGE_INPUTS.has(d.formatId)) ok.push({ id: crypto.randomUUID(), name, file, formatId: d.formatId });
      else bad.push(`${name} is not a supported image`);
    }
    setRejected(bad);
    setImages((i) => [...i, ...ok].slice(0, 100));
    job.reset();
  };
  useHandoff(add);

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">PDF</p>
        <h1 className="view__title">Images to PDF</h1>
        <p className="view__lede">One image per page, in your order. JPG and PNG are embedded without re-compression.</p>
      </div>
      {images.length === 0 ? (
        <DropZone onFiles={(f) => void add(f)} accept="image/*" title="Drop images here" hint="JPG, PNG, WebP, AVIF, GIF, BMP, TIFF" />
      ) : (
        <div className="tool tool--split">
          <div className="tool__col">
            <OrderedList
              label="Pages, in order"
              items={images}
              onChange={(n) => (setImages(n), job.reset())}
              render={(img) => (
                <div className="olist__file">
                  <div className="olist__thumb">
                    <Thumb file={img.file} />
                  </div>
                  <div>
                    <p className="olist__name" title={img.name}>
                      {img.name}
                    </p>
                    <p className="muted small">
                      <FormatBadge id={img.formatId} /> {formatBytes(img.file.size)}
                    </p>
                  </div>
                </div>
              )}
            />
            <DropZone onFiles={(f) => void add(f)} accept="image/*" compact title="Add more images" />
            {rejected.length ? <Callout tone="warning">{rejected.join('. ')}.</Callout> : null}
          </div>
          <div className="tool__col tool__col--side">
            <PageDiagram file={images[0]?.file ?? null} pageSize={pageSize} orientation={orientation} marginMm={marginMm} />
            <Segmented
              label="Page size"
              testId="pdf-size"
              value={pageSize}
              onChange={setPageSize}
              options={[
                { value: 'a4', label: 'A4', icon: <RectangleVertical /> },
                { value: 'letter', label: 'Letter', title: 'US Letter', icon: <RectangleVertical /> },
                { value: 'fit', label: 'Fit image', title: 'Each page sized to its image', icon: <Scan /> },
              ]}
            />
            {pageSize !== 'fit' ? (
              <Segmented
                label="Orientation"
                testId="pdf-orient"
                value={orientation}
                onChange={setOrientation}
                options={[
                  { value: 'auto', label: 'Auto', title: 'Match each image', icon: <ImagesIcon /> },
                  { value: 'portrait', label: 'Portrait', icon: <RectangleVertical /> },
                  { value: 'landscape', label: 'Landscape', icon: <RectangleHorizontal /> },
                ]}
              />
            ) : null}
            <div className="field">
              <label className="field__label" htmlFor="pdf-margin">
                Margin: {marginMm} mm
              </label>
              <input id="pdf-margin" type="range" min={0} max={30} value={marginMm} onChange={(e) => setMargin(Number(e.target.value))} />
            </div>
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={job.busy}
              data-testid="run-tool"
              onClick={() =>
                void job.run(
                  getEdge('image.to-pdf')!,
                  images.map((i) => ({ id: i.id, name: i.name, formatId: i.formatId, blob: i.file })),
                  { pageSize, orientation, marginMm },
                )
              }
            >
              <FileText aria-hidden />
              Create PDF ({images.length} page{images.length === 1 ? '' : 's'})
            </button>
            {job.busy ? <Progress ratio={job.view.progress?.ratio ?? null} label="Building PDF" /> : null}
            {job.view.error ? <ErrorCallout error={job.view.error} /> : null}
            <Warnings items={job.view.warnings} />
            {job.view.status === 'done' ? <p className="muted small">Built in {formatMs(job.view.elapsedMs)}, output verified</p> : null}
            <OutputList outputs={job.view.outputs} />
          </div>
        </div>
      )}
    </div>
  );
}
