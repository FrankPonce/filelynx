import { useEffect, useMemo, useState } from 'react';
import { Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { barcodePdf, barcodeRaster, barcodeSvg, encodeBarcode, type BarcodeKind } from '@filelynx/engines-browser/barcode';
import { BarcodeFormat, zxingDecode } from '@filelynx/engines-browser/qr-art';
import { Callout } from '../components/bits';
import { downloadBlob } from '../lib/download';

const KINDS: Array<{ id: BarcodeKind; label: string; hint: string; placeholder: string; format: BarcodeFormat }> = [
  { id: 'code128', label: 'Code 128', hint: 'Letters, digits and punctuation. For labels, shipping and inventory.', placeholder: 'SKU-2026-0042', format: BarcodeFormat.CODE_128 },
  { id: 'ean13', label: 'EAN-13', hint: '12 digits; the 13th (check digit) is added for you. Retail products worldwide.', placeholder: '590123412345', format: BarcodeFormat.EAN_13 },
  { id: 'upca', label: 'UPC-A', hint: '11 digits; the check digit is added for you. Retail products in North America.', placeholder: '03600029145', format: BarcodeFormat.UPC_A },
  { id: 'ean8', label: 'EAN-8', hint: '7 digits; the check digit is added for you. Small packages.', placeholder: '9638507', format: BarcodeFormat.EAN_8 },
];

export function BarcodeView() {
  const [kind, setKind] = useState<BarcodeKind>('code128');
  const [value, setValue] = useState('');
  const [height, setHeight] = useState(60);
  const [moduleSize, setModuleSize] = useState(3);
  const [showText, setShowText] = useState(true);
  const meta = KINDS.find((k) => k.id === kind)!;

  const result = useMemo(() => {
    if (!value.trim()) return null;
    try {
      const b = encodeBarcode(kind, value.trim());
      // Independent check: decode the rendered bars with ZXing, exact match required.
      const scanned = zxingDecode(barcodeRaster(b), [meta.format]);
      return { b, scans: scanned?.text === b.text, error: null as string | null };
    } catch (e) {
      return { b: null, scans: false, error: e instanceof Error ? e.message : 'This value cannot be encoded.' };
    }
  }, [kind, value, meta.format]);

  const svg = result?.b ? barcodeSvg(result.b, { module: moduleSize, height, showText, foreground: '#000000', background: '#ffffff' }) : null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!svg) return setUrl(null);
    const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg]);

  const ready = Boolean(result?.b && result.scans && svg);
  const stem = `barcode-${kind}-${(result?.b?.text ?? 'code').replace(/[^\w-]+/g, '_').slice(0, 40)}`;

  const png = async () => {
    if (!url) return;
    const img = new Image();
    img.src = url;
    await img.decode();
    // Integer scale keeps every bar edge on a pixel boundary.
    const scale = 2;
    const c = new OffscreenCanvas(img.naturalWidth * scale, img.naturalHeight * scale);
    const cx = c.getContext('2d')!;
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, 0, 0, c.width, c.height);
    downloadBlob(await c.convertToBlob({ type: 'image/png' }), `${stem}.png`);
  };

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">Barcode</p>
        <h1 className="view__title">Barcode generator</h1>
        <p className="view__lede">Code 128, EAN-13, UPC-A and EAN-8, as sharp SVG, PNG or PDF. Every barcode is scanned by an independent decoder before you can download it.</p>
      </div>
      <div className="tool tool--split">
        <div className="tool__col">
          <div className="tabs" role="tablist" aria-label="Barcode type">
            {KINDS.map((k) => (
              <button key={k.id} type="button" role="tab" aria-selected={kind === k.id} className={`tabs__tab${kind === k.id ? ' is-on' : ''}`} onClick={() => setKind(k.id)} data-testid={`bc-${k.id}`}>
                {k.label}
              </button>
            ))}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="bc-value">
              {kind === 'code128' ? 'Text' : 'Digits'}
            </label>
            <input id="bc-value" className="input" value={value} placeholder={meta.placeholder} inputMode={kind === 'code128' ? 'text' : 'numeric'} autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} />
            <p className="field__hint">{meta.hint}</p>
          </div>
          <div className="field-row">
            <div className="field">
              <label className="field__label" htmlFor="bc-height">
                Bar height: {height} modules
              </label>
              <input id="bc-height" type="range" min={20} max={150} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="bc-module">
                Bar width: {moduleSize} px per module
              </label>
              <input id="bc-module" type="range" min={1} max={8} value={moduleSize} onChange={(e) => setModuleSize(Number(e.target.value))} />
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} />
            <span className="check__label">Show the text under the bars</span>
          </label>
        </div>
        <div className="tool__col tool__col--side">
          <div className={`barcode__preview${ready ? '' : ' is-empty'}`}>
            {url && result?.b ? <img src={url} alt={`${meta.label} barcode for ${result.b.text}`} data-testid="bc-preview" /> : <p className="muted small">{result?.error ?? 'Enter a value to create a barcode.'}</p>}
          </div>
          {result?.b ? (
            result.scans ? (
              <p className="scan-ok" data-testid="bc-check">
                <ShieldCheck aria-hidden /> Scan check passed: decoded independently as {result.b.text}.
              </p>
            ) : (
              <p className="scan-bad" data-testid="bc-check">
                <ShieldAlert aria-hidden /> This barcode did not scan back correctly, so it cannot be downloaded.
              </p>
            )
          ) : null}
          {result?.error ? <Callout tone="warning" title={result.error} /> : null}
          <div className="qr__downloads">
            <button type="button" className="btn btn--primary" disabled={!ready} onClick={() => svg && downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${stem}.svg`)} data-testid="bc-svg">
              <Download aria-hidden /> SVG
            </button>
            <button type="button" className="btn" disabled={!ready} onClick={() => void png()} data-testid="bc-png">
              <Download aria-hidden /> PNG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready}
              onClick={() => result?.b && void barcodePdf(result.b, { height, showText }).then((b) => downloadBlob(new Blob([b.slice().buffer as ArrayBuffer], { type: 'application/pdf' }), `${stem}.pdf`))}
              data-testid="bc-pdf"
            >
              <Download aria-hidden /> PDF
            </button>
          </div>
          <p className="field__hint">For print, use SVG or PDF: they stay sharp at any size. Keep the white margins on both sides; scanners need them.</p>
        </div>
      </div>
    </div>
  );
}
