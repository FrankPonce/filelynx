import { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ADS, fillAd } from '../lib/ads';

/**
 * Sponsorship slots in the workspace: a small card pinned to the bottom of the sidebar and a
 * horizontal card on Home. House promotions are text plus a link, rendered by FileLynx.
 * With ads set up in ads.config.json, the sidebar slot shows a Perch Ads space or a Google
 * AdSense unit instead; Home always keeps a house promotion.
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

/**
 * A Perch Ads space: 235×120 across the full sidebar, a 728×60 sticky bar at the foot of Home. Perch's script
 * builds the ad next to its own <script> tag, so the tag is created here with createElement
 * (React would not run it).
 */
function PerchUnit({ space, placement }: { space: string; placement: SponsorPlacement }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || host.querySelector('script')) return;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.perchads.com/embed.js';
    s.dataset.space = space;
    host.appendChild(s);
  }, [space]);
  return (
    <aside className={placement === 'home' ? 'sponsor sponsor--perch-home' : 'sponsor sponsor--sidebar sponsor--perch'} aria-label="Advertisement">
      {/* The slim Home bar is only as tall as the ad, so its label is the short form. */}
      <p className="sponsor__label">{placement === 'home' ? 'Ad' : 'Advertisement'}</p>
      <div ref={ref} className="sponsor__perch" />
    </aside>
  );
}

/** A Google AdSense unit (sidebar only), clearly labelled. */
function AdUnit({ slot }: { slot: string }) {
  const ref = useRef<HTMLModElement>(null);
  useEffect(() => fillAd(ref.current), []);
  return (
    <aside className="sponsor sponsor--sidebar sponsor--ad" aria-label="Advertisement">
      <p className="sponsor__label">Advertisement</p>
      <ins ref={ref} className="adsbygoogle sponsor__ad" data-ad-client={ADS.client} data-ad-slot={slot} data-ad-format="rectangle" data-full-width-responsive="false" />
    </aside>
  );
}

export function Sponsor({ placement }: { placement: SponsorPlacement }) {
  if (adFree || MODE[placement] === 'off') return null;
  if (placement === 'sidebar' && ADS.perchSidebar) return <PerchUnit space={ADS.perchSidebar} placement="sidebar" />;
  if (placement === 'home' && ADS.perchHome) return <PerchUnit space={ADS.perchHome} placement="home" />;
  if (placement === 'sidebar' && ADS.on && ADS.sidebarSlot) return <AdUnit slot={ADS.sidebarSlot} />;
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
