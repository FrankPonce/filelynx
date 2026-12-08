import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight, ArrowRight, Star, X } from 'lucide-react';
import { detectFormat, getFormat, readDetectSlices } from '@filelynx/core';
import { DropZone } from '../components/DropZone';
import { CategoryGlyph } from '../components/CategoryGlyph';
import { Sponsor } from '../components/Sponsor';
import { CATEGORIES } from '../lib/categories';
import { handOff } from '../lib/handoff';
import { toggleFavourite, useFavourites, useRecent } from '../lib/prefs';
import { navigate } from '../lib/router';
import { targetsFor, useRuntime } from '../lib/runtime';
import { addFiles } from '../lib/store';

export interface HomeTool {
  href: string;
  label: string;
  icon: ReactNode;
  group: string;
}

interface Dropped {
  file: File;
  formatId: string | null;
}

interface Action {
  label: string;
  href: string;
  /** "queue": add to the converter's queue; "handoff": give the files to the tool. */
  via: 'queue' | 'handoff';
}

const QUICK = ['/pdf/merge', '/?preset=compress', '/qr/generate', '/?from=mp4&to=mp3', '/gif?mode=video', '/text/words'];

/** Only actions that exist and accept these exact files. Mixed batches go to the converter. */
function actionsFor(files: Dropped[], canConvert: boolean): Action[] {
  const formats = [...new Set(files.map((f) => f.formatId))];
  const cat = (id: string | null) => (id ? getFormat(id)?.category : undefined);
  const only = formats.length === 1 ? formats[0]! : null;
  const out: Action[] = [];
  if (only === 'pdf') {
    if (files.length >= 2) out.push({ label: `Merge ${files.length} PDFs`, href: '/pdf/merge', via: 'handoff' }, { label: 'Rotate PDFs', href: '/pdf/rotate', via: 'handoff' });
    else
      out.push(
        { label: 'Compress PDF', href: '/pdf/compress', via: 'handoff' },
        { label: 'Organize pages', href: '/pdf/organize', via: 'handoff' },
        { label: 'Split PDF', href: '/pdf/split', via: 'handoff' },
        { label: 'Rotate PDF', href: '/pdf/rotate', via: 'handoff' },
        { label: 'Add page numbers', href: '/pdf/page-numbers', via: 'handoff' },
        { label: 'Crop PDF', href: '/pdf/crop', via: 'handoff' },
        { label: 'Watermark PDF', href: '/pdf/watermark', via: 'handoff' },
        { label: 'Sign PDF', href: '/pdf/sign', via: 'handoff' },
        { label: 'PDF metadata', href: '/pdf/metadata', via: 'handoff' },
      );
  } else if (only && cat(only) === 'video') {
    out.push({ label: 'Extract audio (MP3)', href: `/?from=${only}&to=mp3`, via: 'queue' }, { label: 'Compress or trim', href: `/?from=${only}&to=${only}`, via: 'queue' });
    if (files.length === 1) out.push({ label: 'Make a GIF', href: '/gif?mode=video', via: 'handoff' });
  } else if (only === 'docx') {
    out.push({ label: 'Word to PDF', href: '/?from=docx&to=pdf', via: 'queue' }, { label: 'To Markdown', href: '/?from=docx&to=md', via: 'queue' });
  } else if (only === 'gif' && files.length === 1) {
    out.push({ label: 'Edit the GIF', href: '/gif?mode=edit', via: 'handoff' });
  } else if (formats.every((f) => cat(f) === 'image')) {
    out.push({ label: 'Scan as a document', href: '/scan', via: 'handoff' }, { label: 'Compress', href: '/?preset=compress', via: 'queue' }, { label: 'Resize', href: '/?preset=resize', via: 'queue' }, { label: 'Images to PDF', href: '/images-to-pdf', via: 'handoff' });
    if (files.length >= 2) out.push({ label: 'Make a GIF', href: '/gif?mode=images', via: 'handoff' });
  }
  if (canConvert) out.unshift({ label: files.length > 1 ? 'Convert them' : 'Convert it', href: '/convert', via: 'queue' });
  return out;
}

export function HomeView({ tools }: { tools: HomeTool[] }) {
  const runtime = useRuntime();
  const recent = useRecent();
  const favs = useFavourites();
  const [dropped, setDropped] = useState<Dropped[] | null>(null);
  const [pageOver, setPageOver] = useState(false);

  const byHref = useMemo(() => new Map(tools.map((t) => [t.href, t])), [tools]);
  const chip = (href: string) => byHref.get(href);

  const onFiles = async (files: File[]) => {
    const list = await Promise.all(
      files.map(async (file) => {
        try {
          const { head, tail } = await readDetectSlices(file);
          return { file, formatId: detectFormat({ name: file.name, size: file.size, head, tail }).formatId };
        } catch {
          return { file, formatId: null };
        }
      }),
    );
    setDropped(list);
  };

  const canConvert = !!dropped?.some((d) => targetsFor(d.formatId, runtime).length > 0);
  const actions = dropped ? actionsFor(dropped, canConvert) : [];
  const go = (a: Action) => {
    const files = dropped!.map((d) => d.file);
    if (a.via === 'queue') void addFiles(files, runtime?.device ?? 'desktop');
    else handOff(files);
    navigate(a.href);
  };

  const formatsLine = dropped
    ? [...new Set(dropped.map((d) => (d.formatId ? (getFormat(d.formatId)?.label ?? d.formatId) : 'unknown')))].join(', ')
    : '';
  const catTools = (groups: string[]) => tools.filter((t) => groups.includes(t.group));

  return (
    <div
      className={`home${pageOver ? ' is-over' : ''}`}
      data-testid="home"
      // The whole page takes files: the strip below is a hint, not the only target.
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setPageOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setPageOver(false);
      }}
      onDrop={(e) => {
        setPageOver(false);
        // The strip already took these files (it handles its own drops first).
        if (e.defaultPrevented || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setPageOver(false);
        void onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="home__head">
        <h1 className="home__title">What are we working on?</h1>
        <p className="home__lede">Everything you do with files, in one place. Nothing leaves your device.</p>
      </header>

      {dropped ? (
        <section className="home__suggest" aria-live="polite" data-testid="home-suggestions">
          <div className="home__suggest-head">
            <p>
              <strong>
                {dropped.length} file{dropped.length === 1 ? '' : 's'}
              </strong>{' '}
              · {formatsLine}
            </p>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDropped(null)}>
              <X aria-hidden /> Clear
            </button>
          </div>
          {actions.length ? (
            <ul className="home__actions">
              {actions.map((a) => (
                <li key={a.label}>
                  <button type="button" className="btn" onClick={() => go(a)}>
                    {a.label}
                    <ArrowRight aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">FileLynx has no tool for {dropped.length === 1 ? 'this file' : 'these files'} yet. Only tested conversions are offered.</p>
          )}
        </section>
      ) : (
        <DropZone strip onFiles={(f) => void onFiles(f)} title="Drop any file to get started" hint="Anywhere on this page. FileLynx detects the real format and shows what it can do." />
      )}

      {/* One wrapping row: favourites, then recent tools (minus anything already shown), then quick actions. */}
      <div className="home__shortcuts">
        {favs.length ? <ChipRow title="Favourites" hrefs={favs} chip={chip} /> : null}
        <ChipRow title="Recent" hrefs={recent.filter((h) => !favs.includes(h) && !QUICK.includes(h)).slice(0, 4)} chip={chip} />
        <ChipRow title="Quick actions" hrefs={QUICK.filter((h) => !favs.includes(h))} chip={chip} />
      </div>

      <section className="home__cats" aria-labelledby="home-cats">
        <h2 className="home__h2" id="home-cats">
          Explore tools
        </h2>
        <ul className="cats">
          <li className="cats__convert">
            <a
              href="/convert"
              className="cat cat--convert"
              onClick={(e) => {
                e.preventDefault();
                navigate('/convert');
              }}
              data-testid="cat-convert"
            >
              <ArrowLeftRight className="catglyph" aria-hidden />
              <span className="cat__title">Convert anything</span>
              <span className="cat__blurb">Drop any file and pick what it should become. Every tested conversion, in one place.</span>
            </a>
          </li>
          {CATEGORIES.map((c) => {
            const n = catTools(c.groups).length;
            const coming = c.status === 'coming' || n === 0;
            return (
              <li key={c.id}>
                <a
                  href={`/tools?c=${c.id}`}
                  className={`cat${coming ? ' is-coming' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/tools?c=${c.id}`);
                  }}
                  data-testid={`cat-${c.id}`}
                >
                  <CategoryGlyph id={c.id} />
                  <span className="cat__title">{c.title}</span>
                  <span className="cat__blurb">{coming ? 'Coming' : `${n} tool${n === 1 ? '' : 's'} · ${c.blurb}`}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <Sponsor placement="home" />
    </div>
  );
}

function ChipRow({ title, hrefs, chip }: { title: string; hrefs: string[]; chip: (h: string) => HomeTool | undefined }) {
  const items = hrefs.map((h) => [h, chip(h)] as const).filter((x): x is readonly [string, HomeTool] => !!x[1]);
  if (!items.length) return null;
  return (
    <section className="chiprow" aria-label={title}>
      <h2 className="home__h2">{title}</h2>
      <ul className="chiprow__list">
        {items.map(([h, t]) => (
          <li key={h}>
            <a
              className="btn chiprow__chip"
              href={h}
              onClick={(e) => {
                e.preventDefault();
                navigate(h);
              }}
            >
              <span className="chiprow__icon" aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FavButton({ href, label, on }: { href: string; label: string; on: boolean }) {
  return (
    <button
      type="button"
      className={`favbtn${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${label} from favourites` : `Add ${label} to favourites`}
      title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavourite(href);
      }}
    >
      <Star aria-hidden />
    </button>
  );
}
