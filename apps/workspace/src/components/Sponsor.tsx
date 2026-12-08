import { ArrowUpRight } from 'lucide-react';

/**
 * Sponsorship slots in the workspace: a small card pinned to the bottom of the sidebar and a
 * horizontal card on Home. First-party only: content is text plus a link, rendered by
 * FileLynx; no advertiser script ever runs in the workspace (its CSP forbids it anyway).
 *
 * Each slot is configured at build time: VITE_SPONSOR_SIDEBAR / VITE_SPONSOR_HOME =
 * "house" (FileLynx's own promotions, the default) or "off". Third-party sponsors would be
 * added here as vetted text cards once a provider and its policies are approved.
 */
export type SponsorPlacement = 'sidebar' | 'home';

interface Promo {
  label: string;
  title: string;
  body: string;
  cta: string;
  href: string;
}

// House promotions: true statements about FileLynx itself, linking to its own pages.
const HOUSE: Promo[] = [
  {
    label: 'From FileLynx',
    title: 'Built for AI agents',
    body: 'Agents can find and use FileLynx tools through WebMCP, an Agent Skill and Markdown pages.',
    cta: 'How it works',
    href: 'https://filelynx.app/agents/',
  },
  {
    label: 'From FileLynx',
    title: 'Every tool, explained',
    body: 'Guides for every conversion: what is kept, what is lost, and the limits.',
    cta: 'Browse the guides',
    href: 'https://filelynx.app/tools/',
  },
];

const env = import.meta.env as Record<string, string | undefined>;
const MODE: Record<SponsorPlacement, 'house' | 'off'> = {
  sidebar: env.VITE_SPONSOR_SIDEBAR === 'off' ? 'off' : 'house',
  home: env.VITE_SPONSOR_HOME === 'off' ? 'off' : 'house',
};

// Chosen once per page load: switching tools or finishing a job never refreshes it.
const pick = HOUSE[Math.floor(Math.random() * HOUSE.length)]!;

/** Paid customers would see no sponsorship. There are no accounts yet, so this is always false. */
const adFree = false;

export function Sponsor({ placement }: { placement: SponsorPlacement }) {
  if (adFree || MODE[placement] === 'off') return null;
  const p = placement === 'home' ? HOUSE.find((h) => h !== pick) ?? pick : pick;
  return (
    <aside className={`sponsor sponsor--${placement}`} aria-label={p.label}>
      <p className="sponsor__label">{p.label}</p>
      <div className="sponsor__body">
        <p className="sponsor__title">{p.title}</p>
        <p className="sponsor__text">{p.body}</p>
      </div>
      <a className="sponsor__cta" href={p.href} target="_blank" rel="noopener">
        {p.cta}
        <ArrowUpRight aria-hidden />
      </a>
    </aside>
  );
}
