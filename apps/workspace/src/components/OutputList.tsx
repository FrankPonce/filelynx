import { useEffect, useState } from 'react';
import { CornerDownRight, Download, Eye, EyeOff } from 'lucide-react';
import { formatBytes, getFormat } from '@filelynx/core';
import { MediaViewer } from './MediaViewer';
import { downloadBlob } from '../lib/download';
import { useObjectUrl } from '../lib/useObjectUrl';
import { FormatBadge } from './bits';

export interface OutputLike {
  id: string;
  name: string;
  formatId: string;
  mime: string;
  blob: Blob;
  width?: number;
  height?: number;
  pages?: number;
}

const TEXTUAL = new Set(['txt', 'json', 'csv', 'tsv', 'yaml', 'svg']);
const IMAGE = new Set(['png', 'jpeg', 'webp', 'avif']);

function Thumb({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob);
  return url ? <img className="output__thumb" src={url} alt="" decoding="async" /> : <span className="output__thumb" />;
}

function TextPreview({ blob }: { blob: Blob }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void blob
      .slice(0, 8192)
      .text()
      .then((t) => live && setText(t));
    return () => {
      live = false;
    };
  }, [blob]);
  return (
    <pre className="output__preview" tabIndex={0} aria-label="Output preview">
      {text ?? '…'}
      {blob.size > 8192 ? '\n…' : ''}
    </pre>
  );
}

export function OutputRow({ out, onReuse }: { out: OutputLike; onReuse?: (o: OutputLike) => void }) {
  const [preview, setPreview] = useState(false);
  // Audio and video results open in their own player (waveform for audio) right away.
  const category = getFormat(out.formatId)?.category;
  const media = category === 'audio' ? 'audio' : category === 'video' ? 'video' : null;
  const meta = [formatBytes(out.blob.size), out.width && out.height ? `${out.width} × ${out.height}` : null, out.pages ? `${out.pages} page${out.pages === 1 ? '' : 's'}` : null]
    .filter((m): m is string => Boolean(m));
  return (
    <li className="output">
      <div className="output__main">
        {IMAGE.has(out.formatId) ? <Thumb blob={out.blob} /> : <span className="output__icon"><FormatBadge id={out.formatId} /></span>}
        <div className="output__text">
          <span className="output__name" title={out.name}>
            {out.name}
          </span>
          <span className="output__meta">
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </span>
        </div>
        <div className="output__actions">
          {TEXTUAL.has(out.formatId) ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPreview((p) => !p)} aria-expanded={preview}>
              {preview ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {preview ? 'Hide' : 'Preview'}
            </button>
          ) : null}
          {onReuse ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onReuse(out)} title="Add this result to the queue for another conversion">
              <CornerDownRight aria-hidden />
              Use as input
            </button>
          ) : null}
          <button type="button" className="btn btn--sm" onClick={() => downloadBlob(out.blob, out.name)} data-testid="download">
            <Download aria-hidden />
            Download
          </button>
        </div>
      </div>
      {preview ? <TextPreview blob={out.blob} /> : null}
      {media ? <MediaViewer blob={out.blob} kind={media} label={out.name} /> : null}
    </li>
  );
}

export function OutputList({ outputs, onReuse }: { outputs: OutputLike[]; onReuse?: (o: OutputLike) => void }) {
  if (!outputs.length) return null;
  return (
    <ul className="outputs" aria-label="Results">
      {outputs.map((o) => (
        <OutputRow key={o.id} out={o} {...(onReuse ? { onReuse } : {})} />
      ))}
    </ul>
  );
}
