import type { ReactNode } from 'react';
import { CategoryGlyph } from '../components/CategoryGlyph';
import { CATEGORIES } from '../lib/categories';
import { formatsFor, type ToolLink } from '../lib/formatTools';
import { navigate } from '../lib/router';
import { useFavourites } from '../lib/prefs';
import { useRuntime } from '../lib/runtime';
import { FavButton } from './HomeView';

type NavTool = { href: string; label: string; icon: ReactNode; group: string };

/**
 * One category, opened from Home. Pick a format (PDF, MP4...) to see everything FileLynx can
 * do with it; tools that take no single format sit above. The sidebar mirrors this.
 */
export function CategoryView({ id, format, tools, icons }: { id: string; format: string | null; tools: NavTool[]; icons: { convert: ReactNode; compress: ReactNode; trim: ReactNode } }) {
  const favs = useFavourites();
  const runtime = useRuntime();
  const cat = CATEGORIES.find((c) => c.id === id);
  if (!cat) {
    return (
      <div className="view">
        <p className="muted">
          No such category.{' '}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
          >
            Back to Home
          </a>
        </p>
      </div>
    );
  }
  const items = tools.filter((t) => cat.groups.includes(t.group));
  const formats = formatsFor(cat.id, tools, runtime, icons);
  const covered = new Set(formats.flatMap((f) => f.tools.map((t) => t.href)));
  const general = items.filter((t) => !covered.has(t.href));
  const chosen = formats.find((f) => f.id === format) ?? formats[0];
  const count = new Set([...items.map((t) => t.href), ...covered]).size;
  const own = chosen?.tools.filter((t) => t.kind === 'tool') ?? [];
  const converts = chosen?.tools.filter((t) => t.kind === 'convert') ?? [];
  const inNav = new Set(tools.map((t) => t.href));

  const card = (t: { href: string; label: string; icon: ReactNode }) => (
    <li key={t.href} className="catview__item">
      <a
        className="catview__card"
        href={t.href}
        onClick={(e) => {
          e.preventDefault();
          navigate(t.href);
        }}
      >
        <span className="catview__icon" aria-hidden>
          {t.icon}
        </span>
        <span className="catview__label">{t.label}</span>
      </a>
      {inNav.has(t.href) ? <FavButton href={t.href} label={t.label} on={favs.includes(t.href)} /> : null}
    </li>
  );

  return (
    <div className="view catview" data-testid="category-view">
      <header className="catview__head">
        <CategoryGlyph id={cat.id} />
        <div>
          <h1 className="catview__title">{cat.title}</h1>
          <p className="catview__lede">{count ? `${count} tools and conversions · ${cat.blurb}` : 'Coming. Tools appear here when they pass automated tests with real files.'}</p>
        </div>
      </header>

      {general.length ? <ul className="catview__grid catview__general">{general.map(card)}</ul> : null}

      {chosen ? (
        <section className="catview__formats" aria-labelledby="catview-fmt">
          <h2 className="catview__h2" id="catview-fmt">
            Pick a format
          </h2>
          <div className="fmtpicker" role="tablist" aria-label="Formats">
            {formats.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                id={`fmt-tab-${f.id}`}
                aria-selected={f.id === chosen.id}
                aria-controls="fmt-panel"
                tabIndex={f.id === chosen.id ? 0 : -1}
                className={`fmtpicker__tab${f.id === chosen.id ? ' is-on' : ''}`}
                onClick={() => navigate(`/tools?c=${cat.id}&f=${f.id}`, { replace: true })}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                  e.preventDefault();
                  const i = formats.indexOf(f) + (e.key === 'ArrowRight' ? 1 : -1);
                  const next = formats[(i + formats.length) % formats.length]!;
                  navigate(`/tools?c=${cat.id}&f=${next.id}`, { replace: true });
                  requestAnimationFrame(() => document.getElementById(`fmt-tab-${next.id}`)?.focus());
                }}
              >
                {f.label}
                <span className="fmtpicker__count">{f.tools.length}</span>
              </button>
            ))}
          </div>
          <div id="fmt-panel" role="tabpanel" aria-labelledby={`fmt-tab-${chosen.id}`} className="fmtpanel" key={chosen.id}>
            {own.length ? (
              <>
                <h3 className="catview__h3">Tools for {chosen.label}</h3>
                <ul className="catview__grid">{own.map(card)}</ul>
              </>
            ) : null}
            {converts.length ? (
              <>
                <h3 className="catview__h3">Convert {chosen.label} to</h3>
                <ul className="fmtpanel__to">
                  {converts.map((t: ToolLink<ReactNode>) => (
                    <li key={t.href}>
                      <a
                        className="btn fmtpanel__chip"
                        href={t.href}
                        aria-label={t.label}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(t.href);
                        }}
                      >
                        {t.to}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
