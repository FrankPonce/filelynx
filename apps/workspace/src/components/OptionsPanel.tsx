import { useId, type ReactNode } from 'react';
import { parseOptions, type ConversionEdge } from '@filelynx/core';
import { FlipHorizontal2, FlipVertical2, Image as ImageIcon, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { Segmented } from './Segmented';

type Values = Record<string, unknown>;

interface Props {
  edge: ConversionEdge;
  values: Values;
  onChange: (patch: Values) => void;
  emphasis?: 'compress' | 'resize' | null;
}

function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="check__label">{label}</span>
        {hint ? <span className="check__hint">{hint}</span> : null}
      </span>
    </label>
  );
}

function num(v: string): number | undefined {
  const n = Number(v);
  return v.trim() === '' || !Number.isFinite(n) ? undefined : n;
}

export function OptionsPanel({ edge, values, onChange, emphasis }: Props) {
  const id = useId();
  const parsed = parseOptions(edge.optionsSchemaId, values);
  const v = (parsed.ok ? parsed.options : values) as Values;
  const error = parsed.ok ? null : parsed.error;
  const lossy = ['jpeg', 'webp', 'avif'].includes(edge.to);

  const body = (() => {
    switch (edge.optionsSchemaId) {
      case 'raster': {
        const resize = (v.resize as string) ?? 'none';
        const targetKb = typeof values.targetBytes === 'number' ? Math.round((values.targetBytes as number) / 1024) : '';
        const compress = (
          <Field label="Target size (optional)" htmlFor={`${id}-target`} hint="Best effort: FileLynx lowers quality, then dimensions, until the file fits.">
            <div className="input-affix">
              <input
                id={`${id}-target`}
                className="input"
                inputMode="numeric"
                placeholder="e.g. 200"
                value={targetKb}
                onChange={(e) => {
                  const kb = num(e.target.value);
                  onChange({ targetBytes: kb ? Math.round(kb * 1024) : undefined });
                }}
              />
              <span className="input-affix__unit">KB</span>
            </div>
          </Field>
        );
        const resizeFields = (
          <>
            <Field label="Size" htmlFor={`${id}-resize`}>
              <select id={`${id}-resize`} className="select" value={resize} onChange={(e) => onChange({ resize: e.target.value })}>
                <option value="none">Keep original dimensions</option>
                <option value="percent">Scale by percentage</option>
                <option value="fit">Fit within width × height</option>
              </select>
            </Field>
            {resize === 'percent' ? (
              <Field label={`Scale — ${v.percent as number}%`} htmlFor={`${id}-pct`}>
                <input id={`${id}-pct`} type="range" min={5} max={200} step={5} value={v.percent as number} onChange={(e) => onChange({ percent: Number(e.target.value) })} />
              </Field>
            ) : null}
            {resize === 'fit' ? (
              <div className="field-row">
                <Field label="Max width" htmlFor={`${id}-w`}>
                  <input id={`${id}-w`} className="input" inputMode="numeric" placeholder="px" value={(values.maxWidth as number | undefined) ?? ''} onChange={(e) => onChange({ maxWidth: num(e.target.value) })} />
                </Field>
                <Field label="Max height" htmlFor={`${id}-h`}>
                  <input id={`${id}-h`} className="input" inputMode="numeric" placeholder="px" value={(values.maxHeight as number | undefined) ?? ''} onChange={(e) => onChange({ maxHeight: num(e.target.value) })} />
                </Field>
              </div>
            ) : null}
          </>
        );
        return (
          <>
            {emphasis === 'resize' ? resizeFields : null}
            {emphasis === 'compress' ? compress : null}
            {lossy ? (
              <Field label={`Quality: ${Math.round((v.quality as number) * 100)}`} htmlFor={`${id}-q`} hint={values.targetBytes ? 'Upper bound when a target size is set.' : 'Lower is smaller; 75–85 is a good balance.'}>
                <input id={`${id}-q`} type="range" min={10} max={100} step={1} value={Math.round((v.quality as number) * 100)} onChange={(e) => onChange({ quality: Number(e.target.value) / 100 })} />
              </Field>
            ) : null}
            {edge.to === 'jpeg' ? (
              <Field label="Background for transparent areas" htmlFor={`${id}-bg`} hint="JPG cannot store transparency.">
                <div className="color-field">
                  <input id={`${id}-bg`} type="color" value={v.background as string} onChange={(e) => onChange({ background: e.target.value })} />
                  <code>{v.background as string}</code>
                </div>
              </Field>
            ) : null}
            {emphasis !== 'resize' ? resizeFields : null}
            <Segmented
              label="Rotate"
              testId="opt-rotate"
              value={Number(v.rotate) as 0 | 90 | 180 | 270}
              onChange={(r) => onChange({ rotate: r })}
              options={[
                { value: 0, label: 'None', icon: <ImageIcon /> },
                { value: 90, label: '90°', title: 'Clockwise', icon: <RotateCw /> },
                { value: 180, label: '180°', icon: <Undo2 /> },
                { value: 270, label: '90°', title: 'Counter-clockwise', icon: <RotateCcw /> },
              ]}
            />
            <div className="field">
              <span className="field__label">Flip</span>
              <div className="btn-row">
                <button type="button" className={`btn btn--sm${v.flipH ? ' is-on' : ''}`} aria-pressed={Boolean(v.flipH)} onClick={() => onChange({ flipH: !v.flipH })}>
                  <FlipHorizontal2 aria-hidden /> Horizontal
                </button>
                <button type="button" className={`btn btn--sm${v.flipV ? ' is-on' : ''}`} aria-pressed={Boolean(v.flipV)} onClick={() => onChange({ flipV: !v.flipV })}>
                  <FlipVertical2 aria-hidden /> Vertical
                </button>
              </div>
            </div>
            {emphasis !== 'compress' ? compress : null}
          </>
        );
      }
      case 'svg-raster':
        return (
          <>
            <Field label="Output width" htmlFor={`${id}-sw`} hint="Height follows the SVG’s aspect ratio.">
              <div className="input-affix">
                <input id={`${id}-sw`} className="input" inputMode="numeric" value={(values.width as number | undefined) ?? (v.width as number)} onChange={(e) => onChange({ width: num(e.target.value) })} />
                <span className="input-affix__unit">px</span>
              </div>
            </Field>
            {edge.to !== 'jpeg' ? (
              <Check label="Transparent background" checked={v.background === 'transparent'} onChange={(b) => onChange({ background: b ? 'transparent' : '#ffffff' })} />
            ) : null}
            {lossy ? (
              <Field label={`Quality: ${Math.round((v.quality as number) * 100)}`} htmlFor={`${id}-sq`}>
                <input id={`${id}-sq`} type="range" min={10} max={100} value={Math.round((v.quality as number) * 100)} onChange={(e) => onChange({ quality: Number(e.target.value) / 100 })} />
              </Field>
            ) : null}
          </>
        );
      case 'pdf-render':
        return (
          <>
            <Field label="Resolution" htmlFor={`${id}-dpi`}>
              <select id={`${id}-dpi`} className="select" value={String(v.dpi)} onChange={(e) => onChange({ dpi: Number(e.target.value) })}>
                <option value="72">72 dpi — screen preview</option>
                <option value="144">144 dpi — sharp on screens</option>
                <option value="200">200 dpi — documents</option>
                <option value="300">300 dpi — print</option>
              </select>
            </Field>
            <Field label="Pages" htmlFor={`${id}-pages`} hint="“all”, or ranges like 1-3, 5">
              <input id={`${id}-pages`} className="input" value={(values.pages as string | undefined) ?? 'all'} onChange={(e) => onChange({ pages: e.target.value })} />
            </Field>
            {lossy ? (
              <Field label={`Quality: ${Math.round((v.quality as number) * 100)}`} htmlFor={`${id}-pq`}>
                <input id={`${id}-pq`} type="range" min={10} max={100} value={Math.round((v.quality as number) * 100)} onChange={(e) => onChange({ quality: Number(e.target.value) / 100 })} />
              </Field>
            ) : null}
          </>
        );
      case 'pdf-text':
        return <Check label="Mark page breaks" hint="Adds “--- Page N ---” between pages." checked={Boolean(v.pageSeparators)} onChange={(b) => onChange({ pageSeparators: b })} />;
      case 'csv-json':
        return (
          <>
            <Check label="First row is a header" checked={Boolean(v.header)} onChange={(b) => onChange({ header: b })} />
            <Check label="Detect numbers and booleans" hint="Off keeps every value exactly as written (e.g. 0042 stays text)." checked={Boolean(v.dynamicTyping)} onChange={(b) => onChange({ dynamicTyping: b })} />
            {edge.from === 'csv' ? (
              <Field label="Delimiter" htmlFor={`${id}-delim`}>
                <select id={`${id}-delim`} className="select" value={v.delimiter as string} onChange={(e) => onChange({ delimiter: e.target.value })}>
                  <option value="auto">Detect automatically</option>
                  <option value=",">Comma ,</option>
                  <option value=";">Semicolon ;</option>
                  <option value={'\t'}>Tab</option>
                  <option value="|">Pipe |</option>
                </select>
              </Field>
            ) : null}
            <Check label="Pretty-print JSON" checked={Boolean(v.pretty)} onChange={(b) => onChange({ pretty: b })} />
          </>
        );
      case 'json-csv':
      case 'csv-csv':
        return (
          <>
            <Check
              label="Spreadsheet-safe export"
              hint="Prefixes cells starting with = + - @ with an apostrophe so Excel or Sheets will not run them as formulas. Turn off for a raw export."
              checked={Boolean(v.safeMode)}
              onChange={(b) => onChange({ safeMode: b })}
            />
            {edge.optionsSchemaId === 'json-csv' ? <Check label="Add UTF-8 BOM" hint="Helps older Excel versions detect UTF-8." checked={Boolean(v.bom)} onChange={(b) => onChange({ bom: b })} /> : null}
          </>
        );
      case 'json-yaml':
      case 'yaml-json':
        return (
          <Field label="Indentation" htmlFor={`${id}-ind`}>
            <select id={`${id}-ind`} className="select" value={String(v.indent)} onChange={(e) => onChange({ indent: Number(e.target.value) })}>
              {edge.optionsSchemaId === 'yaml-json' ? <option value="0">Minified</option> : null}
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
            </select>
          </Field>
        );
      case 'data-format':
        return (
          <>
            <Field label="Mode" htmlFor={`${id}-mode`}>
              <select id={`${id}-mode`} className="select" value={v.mode as string} onChange={(e) => onChange({ mode: e.target.value })}>
                <option value="pretty">Pretty-print</option>
                <option value="minify">Minify</option>
              </select>
            </Field>
            {v.mode === 'pretty' ? (
              <Field label="Indentation" htmlFor={`${id}-fi`}>
                <select id={`${id}-fi`} className="select" value={String(v.indent)} onChange={(e) => onChange({ indent: Number(e.target.value) })}>
                  <option value="2">2 spaces</option>
                  <option value="4">4 spaces</option>
                </select>
              </Field>
            ) : null}
            <Check label="Sort keys alphabetically" checked={Boolean(v.sortKeys)} onChange={(b) => onChange({ sortKeys: b })} />
          </>
        );
      case 'sheet-read':
        return (
          <>
            <Field label="Sheet" htmlFor={`${id}-sheet`} hint="Workbooks can hold several sheets; FileLynx converts one at a time.">
              <input id={`${id}-sheet`} className="input" type="number" min={1} max={1000} value={String(v.sheet ?? 1)} onChange={(e) => onChange({ sheet: num(e.target.value) ?? 1 })} />
            </Field>
            <Check label="First row is a header" checked={Boolean(v.header)} onChange={(b) => onChange({ header: b })} />
            {edge.to !== 'json' ? (
              <Check
                label="Spreadsheet-safe export"
                hint="Prefixes cells starting with = + - @ so spreadsheets will not run them as formulas."
                checked={Boolean(v.safeMode)}
                onChange={(b) => onChange({ safeMode: b })}
              />
            ) : null}
          </>
        );
      case 'sheet-write':
        return ['xlsx', 'ods', 'xls'].includes(edge.from) ? (
          <p className="muted small">Every sheet, value and formula is carried over.</p>
        ) : (
          <>
            <Field label="Sheet name" htmlFor={`${id}-sn`}>
              <input id={`${id}-sn`} className="input" maxLength={31} value={String(v.sheetName ?? 'Sheet1')} onChange={(e) => onChange({ sheetName: e.target.value })} />
            </Field>
            {edge.from !== 'json' ? (
              <Check label="Store numbers and dates as values" hint="Off keeps every cell as text exactly as written." checked={Boolean(v.detectTypes)} onChange={(b) => onChange({ detectTypes: b })} />
            ) : null}
          </>
        );
      case 'docx':
        return edge.to === 'html' ? (
          <Check label="Keep images" hint="Images are embedded in the HTML file itself." checked={v.images !== 'drop'} onChange={(b) => onChange({ images: b ? 'embed' : 'drop' })} />
        ) : (
          <p className="muted small">No settings for this conversion.</p>
        );
      case 'md-html':
        return <Check label="Complete web page" hint="Off writes just the HTML fragment, for pasting into another page." checked={Boolean(v.fullDocument)} onChange={(b) => onChange({ fullDocument: b })} />;
      case 'xml-json':
        return (
          <>
            <Check label="Keep attributes" hint="Written as keys starting with @." checked={Boolean(v.attributes)} onChange={(b) => onChange({ attributes: b })} />
            <Check label="Pretty-print JSON" checked={Boolean(v.pretty)} onChange={(b) => onChange({ pretty: b })} />
          </>
        );
      case 'json-xml':
        return (
          <Field label="Root element" htmlFor={`${id}-root`} hint="Used when the JSON has no single top-level key.">
            <input id={`${id}-root`} className="input" value={String(v.rootName ?? 'root')} onChange={(e) => onChange({ rootName: e.target.value })} />
          </Field>
        );
      case 'vectorize':
        return (
          <>
            <Field label="Style" htmlFor={`${id}-vp`}>
              <select id={`${id}-vp`} className="select" value={v.preset as string} onChange={(e) => onChange({ preset: e.target.value })}>
                <option value="illustration">Illustration (flat colours)</option>
                <option value="photo">Photo (smoother, fewer shapes)</option>
                <option value="logo">Logo (black and white)</option>
              </select>
            </Field>
            <Field label={`Detail: ${v.detail}`} htmlFor={`${id}-vd`} hint="Lower is simpler and lighter; higher keeps small shapes.">
              <input id={`${id}-vd`} type="range" min={1} max={5} step={1} value={Number(v.detail)} onChange={(e) => onChange({ detail: Number(e.target.value) })} />
            </Field>
          </>
        );
      case 'media': {
        const video = ['mp4', 'mov', 'webm'].includes(edge.to);
        return (
          <>
            <div className="field-row">
              <Field label="Start (seconds)" htmlFor={`${id}-ms`}>
                <input id={`${id}-ms`} className="input" type="number" min={0} step={0.1} inputMode="decimal" value={Number(v.trimStart) || ''} placeholder="0" onChange={(e) => onChange({ trimStart: num(e.target.value) ?? 0 })} data-testid="media-start" />
              </Field>
              <Field label="End (seconds)" htmlFor={`${id}-me`}>
                <input id={`${id}-me`} className="input" type="number" min={0} step={0.1} inputMode="decimal" value={Number(v.trimEnd) || ''} placeholder="End" onChange={(e) => onChange({ trimEnd: num(e.target.value) ?? 0 })} data-testid="media-end" />
              </Field>
            </div>
            <Field label="Quality" htmlFor={`${id}-mq`} hint={video ? 'Lower quality makes a smaller file when the video has to be re-encoded.' : 'Lower quality makes a smaller file.'}>
              <select id={`${id}-mq`} className="select" value={v.quality as string} onChange={(e) => onChange({ quality: e.target.value })} data-testid="media-quality">
                <option value="high">High</option>
                <option value="medium">Medium (smaller)</option>
                <option value="low">Low (smallest)</option>
              </select>
            </Field>
            {video ? (
              <>
                <Field label="Maximum height" htmlFor={`${id}-mh`}>
                  <select id={`${id}-mh`} className="select" value={String(v.maxHeight)} onChange={(e) => onChange({ maxHeight: Number(e.target.value) })} data-testid="media-height">
                    <option value="0">Keep the original size</option>
                    <option value="2160">2160p (4K)</option>
                    <option value="1440">1440p</option>
                    <option value="1080">1080p</option>
                    <option value="720">720p</option>
                    <option value="480">480p</option>
                    <option value="360">360p</option>
                  </select>
                </Field>
                <Check label="Remove the audio" checked={Boolean(v.removeAudio)} onChange={(c) => onChange({ removeAudio: c })} hint="Keep only the video, for silent clips or background loops." />
              </>
            ) : null}
          </>
        );
      }
      default:
        return <p className="muted small">No settings for this conversion.</p>;
    }
  })();

  return (
    <div className="options">
      {body}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
