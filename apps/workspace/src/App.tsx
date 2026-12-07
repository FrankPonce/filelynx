import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Barcode,
  Braces,
  CaseSensitive,
  Command as CommandIcon,
  Film,
  Clapperboard,
  AudioLines,
  Music,
  Video,
  Crop,
  ListOrdered,
  RotateCw,
  Repeat,
  FileImage,
  FileStack,
  FileText,
  Gauge,
  Info,
  Signature,
  Stamp,
  Hash,
    Images,
  LayoutGrid,
  Lock,
  Minimize2,
  QrCode,
  ScanLine,
  Scaling,
  Scissors,
  SunMoon,
  Trash2,
} from 'lucide-react';
import { probeCapabilities, type RuntimeCapabilities } from '@filelynx/engines-browser';
import { CommandPalette, type Command } from './components/CommandPalette';
import { Lockup } from './components/Logo';
import { ThemeToggle, useTheme } from './components/ThemeToggle';
import { mountAnnouncer } from './lib/announce';
import { navigate, useRoute, type ViewId } from './lib/router';
import { RuntimeContext } from './lib/runtime';
import { registerWebMcp } from './lib/webmcp';
import { conversionCommands, parseIntent } from './lib/intent';
import { getFormat, type CapabilityId } from '@filelynx/core';
import { clearAll, useQueue } from './lib/store';
import { ActivityDock, type DockExtra } from './components/ActivityDock';
import { SlotContext, clearFinished, useActivities, type Slot } from './lib/activity';
import { ConvertView } from './views/ConvertView';

// Tool views load on demand so the converter's first paint doesn't carry PDF.js or QR code.
const ImagesToPdfView = lazy(() => import('./views/ImagesToPdfView').then((m) => ({ default: m.ImagesToPdfView })));
const PdfMergeView = lazy(() => import('./views/PdfViews').then((m) => ({ default: m.PdfMergeView })));
const PdfSplitView = lazy(() => import('./views/PdfViews').then((m) => ({ default: m.PdfSplitView })));
const PdfOrganizeView = lazy(() => import('./views/PdfViews').then((m) => ({ default: m.PdfOrganizeView })));
const QrGenerateView = lazy(() => import('./views/QrViews').then((m) => ({ default: m.QrGenerateView })));
const QrReadView = lazy(() => import('./views/QrViews').then((m) => ({ default: m.QrReadView })));
const PdfCompressView = lazy(() => import('./views/PdfEditViews').then((m) => ({ default: m.PdfCompressView })));
const PdfWatermarkView = lazy(() => import('./views/PdfEditViews').then((m) => ({ default: m.PdfWatermarkView })));
const PdfMetadataView = lazy(() => import('./views/PdfEditViews').then((m) => ({ default: m.PdfMetadataView })));
const PdfSignView = lazy(() => import('./views/PdfEditViews').then((m) => ({ default: m.PdfSignView })));
const PdfRotateView = lazy(() => import('./views/PdfPageViews').then((m) => ({ default: m.PdfRotateView })));
const PdfPageNumbersView = lazy(() => import('./views/PdfPageViews').then((m) => ({ default: m.PdfPageNumbersView })));
const PdfCropView = lazy(() => import('./views/PdfPageViews').then((m) => ({ default: m.PdfCropView })));
const BarcodeView = lazy(() => import('./views/BarcodeViews').then((m) => ({ default: m.BarcodeView })));
const GifStudioView = lazy(() => import('./views/GifStudioView').then((m) => ({ default: m.GifStudioView })));
const WordCounterView = lazy(() => import('./views/TextViews').then((m) => ({ default: m.WordCounterView })));
const FancyTextView = lazy(() => import('./views/TextViews').then((m) => ({ default: m.FancyTextView })));

declare const __PUBLIC_SITE_ORIGIN__: string;

interface NavItem {
  view: ViewId;
  href: string;
  label: string;
  icon: ReactNode;
  group: string;
  keywords: string[];
}

const NAV: NavItem[] = [
  { view: 'convert', href: '/', label: 'Convert anything', icon: <ArrowLeftRight />, group: 'General', keywords: ['convert', 'png', 'jpg', 'webp', 'avif', 'csv', 'json', 'yaml', 'svg', 'tiff', 'heic'] },
  { view: 'convert', href: '/?preset=compress', label: 'Compress images', icon: <Minimize2 />, group: 'Images', keywords: ['compress', 'smaller', 'kb', 'optimize'] },
  { view: 'convert', href: '/?preset=resize', label: 'Resize images', icon: <Scaling />, group: 'Images', keywords: ['resize', 'scale', 'dimensions'] },
  { view: 'convert', href: '/?from=mov&to=mp4', label: 'Video converter', icon: <Video />, group: 'Video & audio', keywords: ['mov to mp4', 'webm to mp4', 'mp4 to webm', 'convert video'] },
  { view: 'convert', href: '/?from=mp4&to=mp4', label: 'Compress video', icon: <Minimize2 />, group: 'Video & audio', keywords: ['compress video', 'smaller video', 'trim video', 'resize video', 'mute video', 'remove audio'] },
  { view: 'convert', href: '/?from=mp4&to=mp3', label: 'Video to MP3', icon: <Music />, group: 'Video & audio', keywords: ['extract audio', 'mp4 to mp3', 'video to audio', 'rip audio'] },
  { view: 'convert', href: '/?from=wav&to=mp3', label: 'Audio converter', icon: <AudioLines />, group: 'Video & audio', keywords: ['wav to mp3', 'mp3 to wav', 'ogg', 'm4a', 'convert audio'] },
  { view: 'images-to-pdf', href: '/images-to-pdf', label: 'Images to PDF', icon: <Images />, group: 'PDF', keywords: ['jpg to pdf', 'png to pdf', 'photos'] },
  { view: 'pdf-merge', href: '/pdf/merge', label: 'Merge PDFs', icon: <FileStack />, group: 'PDF', keywords: ['merge', 'combine', 'join'] },
  { view: 'pdf-split', href: '/pdf/split', label: 'Split PDF', icon: <Scissors />, group: 'PDF', keywords: ['split', 'separate', 'pages'] },
  { view: 'pdf-organize', href: '/pdf/organize', label: 'Organize pages', icon: <LayoutGrid />, group: 'PDF', keywords: ['reorder', 'rearrange', 'move', 'rotate', 'delete', 'extract', 'pages'] },
  { view: 'pdf-rotate', href: '/pdf/rotate', label: 'Rotate PDF', icon: <RotateCw />, group: 'PDF', keywords: ['rotate pdf', 'turn pages', 'sideways', 'upside down', 'landscape'] },
  { view: 'pdf-page-numbers', href: '/pdf/page-numbers', label: 'Add page numbers', icon: <ListOrdered />, group: 'PDF', keywords: ['page numbers', 'number pages', 'pagination', 'page x of y'] },
  { view: 'pdf-crop', href: '/pdf/crop', label: 'Crop PDF', icon: <Crop />, group: 'PDF', keywords: ['crop pdf', 'trim margins', 'cut edges', 'white space'] },
  { view: 'pdf-compress', href: '/pdf/compress', label: 'Compress PDF', icon: <Minimize2 />, group: 'PDF', keywords: ['compress pdf', 'reduce pdf size', 'smaller pdf', 'shrink pdf'] },
  { view: 'pdf-sign', href: '/pdf/sign', label: 'Sign PDF', icon: <Signature />, group: 'PDF', keywords: ['sign', 'signature', 'esign', 'sign document'] },
  { view: 'pdf-watermark', href: '/pdf/watermark', label: 'Watermark PDF', icon: <Stamp />, group: 'PDF', keywords: ['watermark', 'confidential', 'draft', 'stamp'] },
  { view: 'pdf-metadata', href: '/pdf/metadata', label: 'PDF metadata', icon: <Info />, group: 'PDF', keywords: ['metadata', 'title', 'author', 'properties', 'remove metadata'] },
  { view: 'convert', href: '/?from=pdf&to=jpeg', label: 'PDF to image', icon: <FileImage />, group: 'PDF', keywords: ['pdf to jpg', 'pdf to png', 'render'] },
  { view: 'convert', href: '/?from=pdf&to=txt', label: 'PDF to text', icon: <FileText />, group: 'PDF', keywords: ['extract text', 'txt'] },
  { view: 'qr-generate', href: '/qr/generate', label: 'Create QR code', icon: <QrCode />, group: 'QR & barcodes', keywords: ['qr', 'generator', 'wifi', 'vcard', 'link', 'picture qr', 'custom qr', 'qr with image'] },
  { view: 'barcode', href: '/barcode', label: 'Create barcode', icon: <Barcode />, group: 'QR & barcodes', keywords: ['barcode', 'ean', 'upc', 'code 128', 'ean-13', 'product barcode', 'label'] },
  { view: 'qr-read', href: '/qr/read', label: 'Read QR or barcode', icon: <ScanLine />, group: 'QR & barcodes', keywords: ['scan', 'decode', 'reader', 'barcode reader', 'scan barcode', 'ean'] },
  { view: 'gif', href: '/gif?mode=images', label: 'GIF maker', icon: <Film />, group: 'GIF Studio', keywords: ['gif', 'animation', 'animated', 'make gif', 'images to gif'] },
  { view: 'gif', href: '/gif?mode=video', label: 'Video to GIF', icon: <Clapperboard />, group: 'GIF Studio', keywords: ['mp4 to gif', 'webm to gif', 'clip', 'video'] },
  { view: 'gif', href: '/gif?mode=edit', label: 'Edit a GIF', icon: <Repeat />, group: 'GIF Studio', keywords: ['reverse gif', 'gif speed', 'crop gif', 'resize gif', 'caption', 'split gif', 'gif frames'] },
  { view: 'gif', href: '/gif?mode=sprite', label: 'Sprite sheet to GIF', icon: <LayoutGrid />, group: 'GIF Studio', keywords: ['sprite', 'sheet', 'pixel art', 'animation'] },
  { view: 'word-count', href: '/text/words', label: 'Word counter', icon: <Hash />, group: 'Text', keywords: ['word count', 'reading time', 'essay', 'count words'] },
  { view: 'char-count', href: '/text/characters', label: 'Character counter', icon: <Gauge />, group: 'Text', keywords: ['character count', 'letters', 'tweet length', 'sms'] },
  { view: 'fancy-text', href: '/text/fancy', label: 'Fancy text', icon: <CaseSensitive />, group: 'Text', keywords: ['fancy', 'bold text', 'italic', 'instagram bio', 'font', 'unicode'] },
  { view: 'convert', href: '/?from=json&to=json', label: 'Format JSON', icon: <Braces />, group: 'Data', keywords: ['json', 'minify', 'pretty', 'validate'] },
];

export function App() {
  const { view } = useRoute();
  const theme = useTheme();
  const [palette, setPalette] = useState(false);
  const [runtime, setRuntime] = useState<RuntimeCapabilities | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    void probeCapabilities().then(setRuntime);
  }, []);

  // WebMCP: browser agents can list and convert the user's queued files (experimental).
  const runtimeRef = useRef<RuntimeCapabilities | null>(null);
  runtimeRef.current = runtime;
  useEffect(() => registerWebMcp(NAV, () => runtimeRef.current), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = location.pathname + location.search;
  // Tools that are busy (or finished but unseen) stay mounted, hidden, when the user moves on,
  // so their work continues; the dock lists them. Convert and GIF Studio get one slot per
  // address (their settings live in the URL); other tools one slot each.
  const slotKey = view === 'convert' || view === 'gif' ? current : view;
  // Stable identity: tools read it through context, so a new object every render would re-run their effects.
  const currentSlot = useMemo<Slot>(() => ({ key: slotKey, href: current, view }), [slotKey, current, view]);
  const activities = useActivities();
  useEffect(() => clearFinished(currentSlot.key), [currentSlot.key]);
  const slots = useMemo(() => {
    const out: Slot[] = [];
    for (const a of activities) if (a.slot.key !== currentSlot.key && !out.some((x) => x.key === a.slot.key)) out.push(a.slot);
    return [...out, currentSlot];
  }, [activities, currentSlot]);
  const labelFor = useCallback((slot: Slot) => NAV.find((n) => n.href === slot.href)?.label ?? NAV.find((n) => n.view === slot.view)?.label ?? 'Tool', []);
  const queueItems = useQueue((q) => q.items);
  const queueExtra = useMemo<DockExtra[]>(() => {
    if (view === 'convert') return [];
    const busy = queueItems.filter((i) => i.state === 'processing' || i.state === 'validating' || i.requested);
    if (!busy.length) return [];
    const ratio = busy.length === 1 ? (busy[0]!.progress?.ratio ?? null) : null;
    return [{ id: 'convert-queue', href: '/', label: 'Convert', detail: `${busy.length} file${busy.length === 1 ? '' : 's'} converting`, ratio, running: true }];
  }, [queueItems, view]);
  const activeHref = NAV.find((n) => n.href === current)?.href ?? NAV.find((n) => n.view === view)?.href;

  const commands: Command[] = useMemo(() => {
    const caps = new Set<CapabilityId>(runtime?.caps ?? []);
    // Every reachable "X to Y" in the registry; listed only once the user types.
    const conversions: Command[] = conversionCommands(caps).map((c) => ({
      id: `conv:${c.from}>${c.to}`,
      title: c.title,
      group: c.steps > 1 ? `Convert, ${c.steps} steps` : 'Convert',
      keywords: c.keywords,
      icon: <ArrowLeftRight />,
      searchOnly: true,
      run: () => navigate(c.href),
    }));
    return [
      ...NAV.map((n) => ({ id: n.href, title: n.label, group: n.group, keywords: n.keywords, icon: n.icon, run: () => navigate(n.href) })),
      { id: 'theme', title: 'Toggle theme', group: 'Settings', keywords: ['dark', 'light', 'appearance'], icon: <SunMoon />, run: theme.cycle },
      { id: 'clear', title: 'Clear the conversion queue', group: 'Actions', keywords: ['remove', 'reset'], icon: <Trash2 />, run: clearAll },
      ...conversions,
    ];
  }, [theme.cycle, runtime]);

  // A typed sentence ("convert word into markdown", "url to qr") becomes one exact, top-ranked command.
  const intentCommands = useCallback(
    (q: string): Command[] => {
      const intent = parseIntent(q);
      if (!intent) return [];
      const top = { boost: 100, keywords: [q.toLowerCase()] };
      if (intent.kind === 'qr-make') return [{ id: 'intent:qr-make', title: 'Create a QR code', group: 'QR & barcodes', icon: <QrCode />, run: () => navigate('/qr/generate'), ...top }];
      if (intent.kind === 'qr-read') return [{ id: 'intent:qr-read', title: 'Read a QR code from an image', group: 'QR & barcodes', icon: <ScanLine />, run: () => navigate('/qr/read'), ...top }];
      if (intent.kind === 'gif') {
        const nav = NAV.find((n) => n.href === `/gif?mode=${intent.mode}`)!;
        return [{ id: `intent:gif:${intent.mode}`, title: nav.label, group: 'GIF Studio', icon: nav.icon, run: () => navigate(nav.href), ...top }];
      }
      if (intent.kind === 'count') {
        const nav = NAV.find((n) => n.view === (intent.mode === 'characters' ? 'char-count' : 'word-count'))!;
        return [{ id: `intent:count:${intent.mode}`, title: nav.label, group: 'Text', icon: nav.icon, run: () => navigate(nav.href), ...top }];
      }
      if (intent.kind === 'fancy') return [{ id: 'intent:fancy', title: 'Fancy text generator', group: 'Text', icon: <CaseSensitive />, run: () => navigate('/text/fancy'), ...top }];
      if (intent.kind === 'resize') return [{ id: 'intent:resize', title: 'Resize images', group: 'Images', icon: <Scaling />, run: () => navigate('/?preset=resize'), ...top }];
      if (intent.kind === 'compress') {
        if (intent.from === 'pdf') return [];
        return [{ id: 'intent:compress', title: `Compress ${intent.from ? (getFormat(intent.from)?.label ?? 'images') : 'images'}`, group: 'Images', icon: <Minimize2 />, run: () => navigate('/?preset=compress'), ...top }];
      }
      const match = commands.find((c) => c.id === `conv:${intent.from}>${intent.to}`);
      if (match) return [{ ...match, ...top }]; // same id: the palette keeps only this boosted copy
      const from = getFormat(intent.from ?? '')?.label ?? intent.from;
      const to = getFormat(intent.to ?? '')?.label ?? intent.to;
      return [{ id: 'intent:none', title: `${from} to ${to} isn’t available yet`, group: 'Not supported', icon: <ArrowLeftRight />, run: () => navigate('/'), ...top }];
    },
    [commands],
  );

  const groups = [...new Set(NAV.map((n) => n.group))];
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <RuntimeContext.Provider value={runtime}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="app">
        <header className="topbar">
          <div className="topbar__left">
            <a href="/" className="topbar__brand" onClick={(e) => (e.preventDefault(), navigate('/'))} aria-label="FileLynx workspace home">
              <Lockup height={30} />
            </a>
            <span className="topbar__divider" aria-hidden />
            <span className="topbar__product">Workspace</span>
          </div>
          <button type="button" className="topbar__search" onClick={() => setPalette(true)} aria-keyshortcuts="Control+K Meta+K">
            <CommandIcon aria-hidden />
            <span>Search tools…</span>
            <kbd className="kbd">{isMac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <div className="topbar__right">
            <span className="local-badge" title="Files are processed in this browser tab. Nothing is uploaded.">
              <Lock aria-hidden />
              <span>On-device</span>
            </span>
            <ThemeToggle pref={theme.pref} onCycle={theme.cycle} />
            <button type="button" className="btn btn--ghost btn--sm topbar__menu" aria-expanded={navOpen} aria-controls="rail" onClick={() => setNavOpen((o) => !o)}>
              Tools
            </button>
          </div>
        </header>

        <nav id="rail" className={`rail${navOpen ? ' is-open' : ''}`} aria-label="Tools">
          {groups.map((g) => (
            <div key={g} className="rail__group">
              <p className="rail__label">{g}</p>
              <ul>
                {NAV.filter((n) => n.group === g).map((n) => (
                  <li key={n.href}>
                    <a
                      href={n.href}
                      className={`rail__link${activeHref === n.href ? ' is-active' : ''}`}
                      aria-current={activeHref === n.href ? 'page' : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        setNavOpen(false);
                        navigate(n.href);
                      }}
                    >
                      <span className="rail__icon" aria-hidden>
                        {n.icon}
                      </span>
                      {n.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="rail__foot">
            <p>Files stay in this tab and are cleared when you close it. No account, no upload.</p>
            <a href={__PUBLIC_SITE_ORIGIN__} className="rail__site">
              filelynx.app
            </a>
          </div>
        </nav>

        <main id="main" className="main" tabIndex={-1}>
          {slots.map((slot) => (
            <ViewSlot key={slot.key} slot={slot} hidden={slot.key !== currentSlot.key}>
              {renderView(slot)}
            </ViewSlot>
          ))}
        </main>
      </div>
      <ActivityDock currentKey={currentSlot.key} labelFor={labelFor} extra={queueExtra} />
      <div className="sr-only" aria-live="polite" aria-atomic="true" ref={mountAnnouncer} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} dynamic={intentCommands} />
    </RuntimeContext.Provider>
  );
}

/** One tool instance. Hidden slots pause their audio and video so nothing plays out of sight. */
function ViewSlot({ slot, hidden, children }: { slot: Slot; hidden: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hidden) ref.current?.querySelectorAll('video, audio').forEach((m) => (m as HTMLMediaElement).pause());
  }, [hidden]);
  return (
    <SlotContext.Provider value={slot}>
      <div ref={ref} className="viewslot" hidden={hidden}>
        <Suspense fallback={<ViewSkeleton />}>{children}</Suspense>
      </div>
    </SlotContext.Provider>
  );
}

// One params object per address, so a tool's "react to the link" effects run once per
// navigation rather than on every re-render (which would undo the user's own choices).
const paramsCache = new Map<string, URLSearchParams>();
function paramsFor(href: string): URLSearchParams {
  let p = paramsCache.get(href);
  if (!p) paramsCache.set(href, (p = new URL(href, location.origin).searchParams));
  return p;
}

function renderView(slot: Slot): ReactNode {
  const params = paramsFor(slot.href);
  switch (slot.view) {
    case 'convert':
      return <ConvertView params={params} />;
    case 'pdf-merge':
      return <PdfMergeView />;
    case 'pdf-split':
      return <PdfSplitView />;
    case 'pdf-organize':
      return <PdfOrganizeView />;
    case 'images-to-pdf':
      return <ImagesToPdfView />;
    case 'qr-generate':
      return <QrGenerateView />;
    case 'qr-read':
      return <QrReadView />;
    case 'pdf-compress':
      return <PdfCompressView />;
    case 'pdf-watermark':
      return <PdfWatermarkView />;
    case 'pdf-metadata':
      return <PdfMetadataView />;
    case 'pdf-rotate':
      return <PdfRotateView />;
    case 'pdf-page-numbers':
      return <PdfPageNumbersView />;
    case 'pdf-crop':
      return <PdfCropView />;
    case 'pdf-sign':
      return <PdfSignView />;
    case 'barcode':
      return <BarcodeView />;
    case 'gif':
      return <GifStudioView params={params} />;
    case 'word-count':
      return <WordCounterView focus="words" />;
    case 'char-count':
      return <WordCounterView focus="characters" />;
    case 'fancy-text':
      return <FancyTextView />;
  }
}

/** Placeholder while a tool's code loads: the shape of a tool page, no spinner (the lynx loader is for running jobs). */
function ViewSkeleton() {
  return (
    <div className="view view-skeleton" aria-busy="true" aria-label="Loading tool">
      <i className="view-skeleton__eyebrow" />
      <i className="view-skeleton__title" />
      <i className="view-skeleton__lede" />
      <i className="view-skeleton__body" />
    </div>
  );
}
