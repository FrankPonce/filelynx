import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, ImagePlus, ShieldCheck, ShieldAlert, X } from 'lucide-react';
import {
  buildEmail,
  buildPhone,
  buildSms,
  buildVCard,
  buildWifi,
  classifyQrContent,
  detectFormat,
  getEdge,
  normalizeUrl,
  readDetectSlices,
  sanitizeFilename,
  IMAGE_INPUTS,
  type QrKind,
} from '@filelynx/core';
import { checkDesign, createMatrix, renderCanvas, renderPdf, renderSvg, validateRender, type ErrorCorrection } from '@filelynx/engines-browser/qr';
import { pictureQrThatScans, type Rgba } from '@filelynx/engines-browser/qr-art';
import { DropZone } from '../components/DropZone';
import { Callout, ErrorCallout, Progress } from '../components/bits';
import { downloadBlob } from '../lib/download';
import { useJob } from '../lib/useJob';

const KINDS: Array<{ id: QrKind; label: string }> = [
  { id: 'url', label: 'Link' },
  { id: 'text', label: 'Text' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'vcard', label: 'Contact' },
  { id: 'email', label: 'Email' },
  { id: 'phone', label: 'Phone' },
  { id: 'sms', label: 'SMS' },
];

type Form = Record<string, string | boolean>;

function payload(kind: QrKind, f: Form): { ok: true; text: string } | { ok: false; error: string } {
  const s = (k: string) => String(f[k] ?? '');
  try {
    switch (kind) {
      case 'url': {
        const r = normalizeUrl(s('url'));
        return r.ok ? { ok: true, text: r.url } : r;
      }
      case 'text':
        return s('text') ? { ok: true, text: s('text') } : { ok: false, error: 'Enter some text.' };
      case 'wifi':
        return { ok: true, text: buildWifi({ ssid: s('ssid'), password: s('password'), security: (s('security') || 'WPA') as 'WPA', hidden: Boolean(f.hidden) }) };
      case 'vcard':
        if (!s('firstName') && !s('lastName') && !s('organization')) return { ok: false, error: 'Enter a name or organisation.' };
        return { ok: true, text: buildVCard({ firstName: s('firstName'), lastName: s('lastName'), organization: s('organization'), title: s('title'), phone: s('phone'), email: s('email'), url: s('url2') }) };
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s('to'))) return { ok: false, error: 'Enter a valid email address.' };
        return { ok: true, text: buildEmail({ to: s('to'), subject: s('subject'), body: s('body') }) };
      case 'phone':
        return s('phone').replace(/\D/g, '').length >= 3 ? { ok: true, text: buildPhone(s('phone')) } : { ok: false, error: 'Enter a phone number.' };
      case 'sms':
        return s('phone').replace(/\D/g, '').length >= 3 ? { ok: true, text: buildSms({ phone: s('phone'), message: s('message') }) } : { ok: false, error: 'Enter a phone number.' };
    }
  } catch (e) {
    const issue = (e as { issues?: Array<{ message: string }> }).issues?.[0]?.message;
    return { ok: false, error: issue ?? 'Check the fields.' };
  }
}

function Input({ label, name, form, set, type = 'text', placeholder, multiline }: { label: string; name: string; form: Form; set: (k: string, v: string | boolean) => void; type?: string; placeholder?: string; multiline?: boolean }) {
  const id = `qr-${name}`;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea id={id} className="textarea" value={String(form[name] ?? '')} placeholder={placeholder} onChange={(e) => set(name, e.target.value)} />
      ) : (
        <input id={id} className="input" type={type} value={String(form[name] ?? '')} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(e) => set(name, e.target.value)} />
      )}
    </div>
  );
}

export function QrGenerateView() {
  const [kind, setKind] = useState<QrKind>('url');
  const [form, setForm] = useState<Form>({ url: '', security: 'WPA' });
  const [ecc, setEcc] = useState<ErrorCorrection>('M');
  const [fg, setFg] = useState('#0b0d10');
  const [bg, setBg] = useState('#ffffff');
  const [margin, setMargin] = useState(4);
  const [size, setSize] = useState(1024);
  const [logo, setLogo] = useState<{ bitmap: ImageBitmap; dataUrl: string } | null>(null);
  const [logoScale, setLogoScale] = useState(0.2);
  const [style, setStyle] = useState<'classic' | 'picture'>('classic');
  const [picture, setPicture] = useState<{ rgba: Rgba; url: string } | null>(null);
  const [dot, setDot] = useState(0.4);
  const [shape, setShape] = useState<'square' | 'round'>('square');
  const [tone, setTone] = useState(0.5);
  const preview = useRef<HTMLCanvasElement>(null);
  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const content = useMemo(() => payload(kind, form), [kind, form]);
  const pictureMode = style === 'picture';
  const problems = useMemo(
    () => checkDesign({ foreground: fg, background: bg, margin, ecc: pictureMode ? 'H' : ecc, hasLogo: !pictureMode && Boolean(logo), logoScale }),
    [fg, bg, margin, ecc, logo, logoScale, pictureMode],
  );

  const result = useMemo(() => {
    if (!content.ok || problems.length) return null;
    if (pictureMode) {
      if (!picture) return { matrix: null, canvas: null, scans: false, dotUsed: dot, raised: false, error: 'Add a picture to place behind the code.' as string | null };
      try {
        // Picture codes always use error correction H. The preview renders at a moderate
        // size for speed; the PNG download is rendered and checked again at full size.
        const matrix = createMatrix(content.text, 'H');
        const dim = matrix.size + margin * 2;
        const unit = Math.max(4, Math.min(12, Math.round(size / dim)));
        const out = pictureQrThatScans(matrix, picture.rgba, { dot, margin, unit, dark: rgbOf(fg), light: rgbOf(bg), shape, tone }, content.text);
        if (!out) return { matrix, canvas: null, scans: false, dotUsed: dot, raised: false, error: 'This picture is too busy to scan even with large dots. Try a calmer picture or more contrast.' as string | null };
        return { matrix, canvas: toCanvas(out.image), scans: true, dotUsed: out.dot, raised: out.raised, error: null as string | null };
      } catch (e) {
        return { matrix: null, canvas: null, scans: false, dotUsed: dot, raised: false, error: e instanceof Error ? e.message : 'Could not create the code.' };
      }
    }
    try {
      const matrix = createMatrix(content.text, ecc);
      const canvas = renderCanvas(matrix, { text: content.text, ecc, margin, foreground: fg, background: bg, size, logo: logo?.bitmap ?? null, logoScale });
      const scans = validateRender(canvas, content.text);
      return { matrix, canvas, scans, dotUsed: 1, raised: false, error: null as string | null };
    } catch (e) {
      return { matrix: null, canvas: null, scans: false, dotUsed: 1, raised: false, error: e instanceof Error ? e.message : 'Could not create the code.' };
    }
  }, [content, ecc, margin, fg, bg, size, logo, logoScale, problems, pictureMode, picture, dot, shape, tone]);

  /** Picture PNG at full size, verified again; falls back to the preview render if it cannot be. */
  const downloadPicturePng = () => {
    if (!content.ok || !picture || !result?.matrix) return;
    const dim = result.matrix.size + margin * 2;
    const unit = Math.max(4, Math.round(size / dim));
    const full = pictureQrThatScans(result.matrix, picture.rgba, { dot: result.dotUsed, margin, unit, dark: rgbOf(fg), light: rgbOf(bg), shape, tone }, content.text);
    const canvas = full ? toCanvas(full.image) : result.canvas;
    void canvas?.convertToBlob({ type: 'image/png' }).then((b) => downloadBlob(b, `${fileStem}-picture.png`));
  };

  useEffect(() => {
    const el = preview.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    if (result?.canvas) {
      el.width = result.canvas.width;
      el.height = result.canvas.height;
      ctx.drawImage(result.canvas, 0, 0);
    } else {
      el.width = 1;
      el.height = 1;
      ctx.clearRect(0, 0, 1, 1);
    }
  }, [result]);

  const ready = Boolean(result?.canvas && result.scans && content.ok);
  const fileStem = 'filelynx-qr';

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">QR code</p>
        <h1 className="view__title">Create a QR code</h1>
        <p className="view__lede">Static codes: the content is stored in the code itself. Free, no account, no redirect, never expires.</p>
      </div>
      <div className="tool tool--split qr">
        <div className="tool__col">
          <div className="tabs" role="tablist" aria-label="Content type">
            {KINDS.map((k) => (
              <button key={k.id} type="button" role="tab" aria-selected={kind === k.id} className={`tabs__tab${kind === k.id ? ' is-on' : ''}`} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <div className="qr__form" role="tabpanel">
            {kind === 'url' ? <Input label="Web address" name="url" form={form} set={set} type="url" placeholder="https://example.com" /> : null}
            {kind === 'text' ? <Input label="Text" name="text" form={form} set={set} multiline /> : null}
            {kind === 'wifi' ? (
              <>
                <Input label="Network name (SSID)" name="ssid" form={form} set={set} />
                <div className="field">
                  <label className="field__label" htmlFor="qr-security">
                    Security
                  </label>
                  <select id="qr-security" className="select" value={String(form.security)} onChange={(e) => set('security', e.target.value)}>
                    <option value="WPA">WPA / WPA2 / WPA3</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">None (open network)</option>
                  </select>
                </div>
                {form.security !== 'nopass' ? <Input label="Password" name="password" form={form} set={set} /> : null}
                <label className="check">
                  <input type="checkbox" checked={Boolean(form.hidden)} onChange={(e) => set('hidden', e.target.checked)} />
                  <span className="check__label">Hidden network</span>
                </label>
                <p className="field__hint">The password is stored in the image itself. Anyone who scans or sees the code can read it.</p>
              </>
            ) : null}
            {kind === 'vcard' ? (
              <>
                <div className="field-row">
                  <Input label="First name" name="firstName" form={form} set={set} />
                  <Input label="Last name" name="lastName" form={form} set={set} />
                </div>
                <Input label="Organisation" name="organization" form={form} set={set} />
                <Input label="Job title" name="title" form={form} set={set} />
                <Input label="Phone" name="phone" form={form} set={set} type="tel" />
                <Input label="Email" name="email" form={form} set={set} type="email" />
                <Input label="Website" name="url2" form={form} set={set} type="url" />
              </>
            ) : null}
            {kind === 'email' ? (
              <>
                <Input label="To" name="to" form={form} set={set} type="email" />
                <Input label="Subject" name="subject" form={form} set={set} />
                <Input label="Message" name="body" form={form} set={set} multiline />
              </>
            ) : null}
            {kind === 'phone' ? <Input label="Phone number" name="phone" form={form} set={set} type="tel" placeholder="+358 40 123 4567" /> : null}
            {kind === 'sms' ? (
              <>
                <Input label="Phone number" name="phone" form={form} set={set} type="tel" />
                <Input label="Message" name="message" form={form} set={set} multiline />
              </>
            ) : null}
          </div>

          <details className="disclosure" open>
            <summary>Design</summary>
            <div className="disclosure__body">
              <div className="tabs" role="tablist" aria-label="Style">
                {(
                  [
                    ['classic', 'Classic'],
                    ['picture', 'Picture'],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={style === id} className={`tabs__tab${style === id ? ' is-on' : ''}`} onClick={() => setStyle(id)} data-testid={`qr-style-${id}`}>
                    {label}
                  </button>
                ))}
              </div>
              {pictureMode ? (
                <div className="qr__picture">
                  <div className="field">
                    <span className="field__label">Picture</span>
                    <div className="logo-row">
                      {picture ? <img src={picture.url} alt="Selected picture" className="logo-row__img" /> : null}
                      <label className="btn btn--sm file-btn">
                        <ImagePlus aria-hidden />
                        {picture ? 'Change picture' : 'Add picture'}
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          data-testid="qr-picture"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file || file.size > 20 * 1024 * 1024) return;
                            const bmp = await createImageBitmap(file);
                            // Keep a modest working copy: the code samples it per module anyway.
                            const s = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
                            const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)));
                            const cx = c.getContext('2d')!;
                            cx.drawImage(bmp, 0, 0, c.width, c.height);
                            bmp.close();
                            const id = cx.getImageData(0, 0, c.width, c.height);
                            setPicture({ rgba: { data: id.data, width: c.width, height: c.height }, url: URL.createObjectURL(await c.convertToBlob({ type: 'image/png' })) });
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="field">
                    <label className="field__label" htmlFor="qr-dot">
                      Dot size: {Math.round(dot * 100)}%
                    </label>
                    <input id="qr-dot" type="range" min={0.3} max={1} step={0.02} value={dot} onChange={(e) => setDot(Number(e.target.value))} />
                    <p className="field__hint">Smaller dots show more of the picture. FileLynx enlarges them automatically if the code would not scan.</p>
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label className="field__label" htmlFor="qr-shape">
                        Dot shape
                      </label>
                      <select id="qr-shape" className="select" value={shape} onChange={(e) => setShape(e.target.value as 'square' | 'round')}>
                        <option value="square">Square</option>
                        <option value="round">Round</option>
                      </select>
                    </div>
                    <div className="field">
                      <label className="field__label" htmlFor="qr-tone">
                        Contrast boost: {Math.round(tone * 100)}%
                      </label>
                      <input id="qr-tone" type="range" min={0} max={1} step={0.05} value={tone} onChange={(e) => setTone(Number(e.target.value))} />
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="field-row">
                <div className="field">
                  <label className="field__label" htmlFor="qr-fg">
                    Foreground
                  </label>
                  <div className="color-field">
                    <input id="qr-fg" type="color" value={fg} onChange={(e) => setFg(e.target.value)} />
                    <code>{fg}</code>
                  </div>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="qr-bg">
                    Background
                  </label>
                  <div className="color-field">
                    <input id="qr-bg" type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
                    <code>{bg}</code>
                  </div>
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label className="field__label" htmlFor="qr-ecc">
                    Error correction
                  </label>
                  <select id="qr-ecc" className="select" value={pictureMode ? 'H' : ecc} disabled={pictureMode} onChange={(e) => setEcc(e.target.value as ErrorCorrection)}>
                    <option value="L">L — 7% (smallest)</option>
                    <option value="M">M — 15% (default)</option>
                    <option value="Q">Q — 25%</option>
                    <option value="H">H — 30% (for logos)</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="qr-margin">
                    Quiet zone: {margin} modules
                  </label>
                  <input id="qr-margin" type="range" min={2} max={8} value={margin} onChange={(e) => setMargin(Number(e.target.value))} />
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="qr-size">
                  PNG size — about {size} px
                </label>
                <input id="qr-size" type="range" min={256} max={4096} step={128} value={size} onChange={(e) => setSize(Number(e.target.value))} />
              </div>
              {pictureMode ? null : (
              <div className="field">
                <span className="field__label">Logo (optional)</span>
                {logo ? (
                  <div className="logo-row">
                    <img src={logo.dataUrl} alt="Selected logo" className="logo-row__img" />
                    <input aria-label="Logo size" type="range" min={0.1} max={0.24} step={0.01} value={logoScale} onChange={(e) => setLogoScale(Number(e.target.value))} />
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLogo(null)}>
                      <X aria-hidden />
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="btn btn--sm file-btn">
                    <ImagePlus aria-hidden />
                    Add logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || file.size > 2 * 1024 * 1024) return;
                        const bitmap = await createImageBitmap(file);
                        const c = new OffscreenCanvas(Math.min(256, bitmap.width), Math.round((Math.min(256, bitmap.width) * bitmap.height) / bitmap.width));
                        c.getContext('2d')?.drawImage(bitmap, 0, 0, c.width, c.height);
                        const blob = await c.convertToBlob({ type: 'image/png' });
                        const dataUrl = await new Promise<string>((r) => {
                          const fr = new FileReader();
                          fr.onload = () => r(String(fr.result));
                          fr.readAsDataURL(blob);
                        });
                        if (ecc === 'L' || ecc === 'M') setEcc('H');
                        setLogo({ bitmap, dataUrl });
                      }}
                    />
                  </label>
                )}
              </div>
              )}
            </div>
          </details>
        </div>

        <div className="tool__col tool__col--side qr__preview-col">
          <div className={`qr__preview${ready ? '' : ' is-empty'}`}>
            <canvas ref={preview} aria-label={ready ? 'QR code preview' : 'QR code preview (empty)'} role="img" data-testid="qr-preview" />
            {!ready ? <p className="qr__placeholder">{content.ok ? (problems[0] ?? result?.error ?? 'Checking…') : content.error}</p> : null}
          </div>
          {content.ok && !problems.length && result?.canvas ? (
            result.scans ? (
              <p className="scan-ok" data-testid="scan-check">
                <ShieldCheck aria-hidden /> Scan check passed — decoded independently and matched exactly.
                {pictureMode ? ` Checked with two separate decoders${result.raised ? `; dots enlarged to ${Math.round(result.dotUsed * 100)}% so it scans reliably` : ''}.` : null}
              </p>
            ) : (
              <p className="scan-bad" data-testid="scan-check">
                <ShieldAlert aria-hidden /> This design did not scan reliably. Increase contrast, raise error correction or shrink the logo.
              </p>
            )
          ) : null}
          {problems.length ? (
            <Callout tone="warning" title="Adjust the design">
              <ul className="plain-list">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Callout>
          ) : null}
          <div className="qr__downloads">
            <button
              type="button"
              className="btn btn--primary"
              disabled={!ready}
              data-testid="qr-png"
              onClick={() => (pictureMode ? downloadPicturePng() : result?.canvas && void result.canvas.convertToBlob({ type: 'image/png' }).then((b) => downloadBlob(b, `${fileStem}.png`)))}
            >
              <Download aria-hidden />
              PNG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready || pictureMode}
              title={pictureMode ? 'Picture QR codes are PNG only' : undefined}
              data-testid="qr-svg"
              onClick={() => content.ok && result?.matrix && downloadBlob(new Blob([renderSvg(result.matrix, { margin, foreground: fg, background: bg }, logo?.dataUrl, logoScale)], { type: 'image/svg+xml' }), `${fileStem}.svg`)}
            >
              <Download aria-hidden />
              SVG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready || Boolean(logo) || pictureMode}
              title={pictureMode ? 'Picture QR codes are PNG only' : logo ? 'PDF export does not include logos yet' : undefined}
              onClick={() => result?.matrix && void renderPdf(result.matrix, { margin, foreground: fg, background: bg }).then((b) => downloadBlob(new Blob([b.slice().buffer as ArrayBuffer], { type: 'application/pdf' }), `${fileStem}.pdf`))}
            >
              <Download aria-hidden />
              PDF
            </button>
          </div>
          {content.ok ? (
            <p className="qr__content" title={content.text}>
              <span className="eyebrow">Encodes</span>
              <code>{content.text.length > 160 ? `${content.text.slice(0, 160)}…` : content.text}</code>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toCanvas(img: Rgba): OffscreenCanvas {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

/* ---------------------------------- Read ---------------------------------- */

const SYMBOLOGY: Record<string, string> = {
  'ean-13': 'EAN-13',
  'ean-8': 'EAN-8',
  'upc-a': 'UPC-A',
  'upc-e': 'UPC-E',
  'code-128': 'Code 128',
  'code-39': 'Code 39',
  'code-93': 'Code 93',
  itf: 'ITF',
  codabar: 'Codabar',
  'data-matrix': 'Data Matrix',
  'pdf-417': 'PDF417',
  aztec: 'Aztec',
};

export function QrReadView() {
  const [symbology, setSymbology] = useState('qr');
  const job = useJob();
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);

  const add = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const clean = sanitizeFilename(file.name);
    const { head, tail } = await readDetectSlices(file);
    const d = detectFormat({ name: clean, size: file.size, head, tail });
    setText(null);
    setCopied(false);
    if (!d.formatId || !IMAGE_INPUTS.has(d.formatId)) {
      setRejected(`${clean} is not a supported image.`);
      return;
    }
    setRejected(null);
    setName(clean);
    const out = await job.run(getEdge('qr.decode')!, [{ id: 'qr', name: clean, formatId: d.formatId, blob: file }], {});
    if (out?.[0]) {
      // The engine names the symbology in the file name suffix (-qr, -ean-13, -code-128…).
      const known = ['qr-code', 'qr', ...Object.keys(SYMBOLOGY)].sort((a, b) => b.length - a.length);
      setSymbology(known.find((k) => out[0]!.name.endsWith(`-${k}.txt`)) ?? 'qr');
      setText(await out[0].blob.text());
    }
  };

  const isQr = symbology === 'qr' || symbology === 'qr-code';
  const info = text !== null ? (isQr ? classifyQrContent(text) : { kind: 'text' as const, summary: SYMBOLOGY[symbology] ?? symbology.toUpperCase() }) : null;
  const safeUrl = info?.kind === 'url' && text ? normalizeUrl(text) : null;

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">QR code</p>
        <h1 className="view__title">Read a QR code or barcode</h1>
        <p className="view__lede">Decode a QR code or a product barcode (EAN, UPC, Code 128 and more) from a photo or screenshot. The content is shown as text first; nothing opens automatically.</p>
      </div>
      <DropZone onFiles={(f) => void add(f)} accept="image/*" multiple={false} title={name ? 'Drop another image' : 'Drop an image with a QR code or barcode'} compact={Boolean(name)} />
      {rejected ? <Callout tone="warning">{rejected}</Callout> : null}
      {job.busy ? <Progress ratio={null} label="Looking for a code" /> : null}
      {job.view.error ? <ErrorCallout error={job.view.error} /> : null}
      {text !== null && info ? (
        <div className="decoded" data-testid="qr-result">
          <div className="decoded__head">
            <span className="chip chip--accent">{info.summary}</span>
            <span className="muted small">{isQr ? 'QR code' : 'Barcode'} from {name}</span>
          </div>
          <pre className="decoded__text">{text}</pre>
          <div className="decoded__actions">
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                void navigator.clipboard.writeText(text).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            {safeUrl?.ok ? (
              <a className="btn btn--sm" href={safeUrl.url} target="_blank" rel="noopener noreferrer nofollow">
                <ExternalLink aria-hidden />
                Open link
              </a>
            ) : null}
          </div>
          {safeUrl?.ok ? (
            <p className="muted small">
              Check the address before opening it: <strong>{new URL(safeUrl.url).hostname}</strong>. FileLynx cannot tell whether a link is safe.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
