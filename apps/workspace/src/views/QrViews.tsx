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
  const preview = useRef<HTMLCanvasElement>(null);
  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const content = useMemo(() => payload(kind, form), [kind, form]);
  const problems = useMemo(() => checkDesign({ foreground: fg, background: bg, margin, ecc, hasLogo: Boolean(logo), logoScale }), [fg, bg, margin, ecc, logo, logoScale]);

  const result = useMemo(() => {
    if (!content.ok || problems.length) return null;
    try {
      const matrix = createMatrix(content.text, ecc);
      const canvas = renderCanvas(matrix, { text: content.text, ecc, margin, foreground: fg, background: bg, size, logo: logo?.bitmap ?? null, logoScale });
      const scans = validateRender(canvas, content.text);
      return { matrix, canvas, scans, error: null as string | null };
    } catch (e) {
      return { matrix: null, canvas: null, scans: false, error: e instanceof Error ? e.message : 'Could not create the code.' };
    }
  }, [content, ecc, margin, fg, bg, size, logo, logoScale, problems]);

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
                  <select id="qr-ecc" className="select" value={ecc} onChange={(e) => setEcc(e.target.value as ErrorCorrection)}>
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
            <button type="button" className="btn btn--primary" disabled={!ready} data-testid="qr-png" onClick={() => result?.canvas && void result.canvas.convertToBlob({ type: 'image/png' }).then((b) => downloadBlob(b, `${fileStem}.png`))}>
              <Download aria-hidden />
              PNG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready}
              data-testid="qr-svg"
              onClick={() => content.ok && result?.matrix && downloadBlob(new Blob([renderSvg(result.matrix, { margin, foreground: fg, background: bg }, logo?.dataUrl, logoScale)], { type: 'image/svg+xml' }), `${fileStem}.svg`)}
            >
              <Download aria-hidden />
              SVG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready || Boolean(logo)}
              title={logo ? 'PDF export does not include logos yet' : undefined}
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

/* ---------------------------------- Read ---------------------------------- */

export function QrReadView() {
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
    if (out?.[0]) setText(await out[0].blob.text());
  };

  const info = text !== null ? classifyQrContent(text) : null;
  const safeUrl = info?.kind === 'url' && text ? normalizeUrl(text) : null;

  return (
    <div className="view">
      <div className="view__intro">
        <p className="eyebrow">QR code</p>
        <h1 className="view__title">Read a QR code</h1>
        <p className="view__lede">Decode a QR code from a photo or screenshot. The content is shown as text first — nothing is opened automatically.</p>
      </div>
      <DropZone onFiles={(f) => void add(f)} accept="image/*" multiple={false} title={name ? 'Drop another image' : 'Drop an image with a QR code'} compact={Boolean(name)} />
      {rejected ? <Callout tone="warning">{rejected}</Callout> : null}
      {job.busy ? <Progress ratio={null} label="Looking for a QR code" /> : null}
      {job.view.error ? <ErrorCallout error={job.view.error} /> : null}
      {text !== null && info ? (
        <div className="decoded" data-testid="qr-result">
          <div className="decoded__head">
            <span className="chip chip--accent">{info.summary}</span>
            <span className="muted small">from {name}</span>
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
