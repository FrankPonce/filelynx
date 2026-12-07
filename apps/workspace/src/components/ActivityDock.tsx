import { useState } from 'react';
import { Check, ChevronDown, X, AlertTriangle } from 'lucide-react';
import { dismissActivity, useActivities, type Slot } from '../lib/activity';
import { navigate } from '../lib/router';

export interface DockExtra {
  id: string;
  href: string;
  label: string;
  detail: string;
  ratio: number | null;
  running: boolean;
}

/**
 * Lower-right dock listing work in other tools: running jobs with progress, and finished
 * ones waiting to be looked at. Click one to go back to it. Hidden when there is nothing.
 */
export function ActivityDock({ currentKey, labelFor, extra = [] }: { currentKey: string; labelFor: (slot: Slot) => string; extra?: DockExtra[] }) {
  const all = useActivities().filter((a) => a.slot.key !== currentKey);
  const [open, setOpen] = useState(true);
  const items: DockExtra[] = [
    ...extra,
    ...all.map((a) => ({
      id: a.id,
      href: a.slot.href,
      label: labelFor(a.slot),
      detail: a.state === 'running' ? `${a.label ?? 'Working'}${a.ratio != null ? ` · ${Math.round(a.ratio * 100)}%` : ''}` : a.state === 'done' ? 'Ready. Open to see it.' : 'Failed. Open for details.',
      ratio: a.state === 'running' ? a.ratio : null,
      running: a.state === 'running',
      state: a.state,
    })),
  ];
  if (!items.length) return null;
  const running = items.filter((i) => i.running).length;
  const summary = running ? `${running} job${running === 1 ? '' : 's'} running` : `${items.length} ready`;
  return (
    <aside className={`dock${open ? ' is-open' : ''}`} aria-label="Work in other tools" data-testid="activity-dock">
      <button type="button" className="dock__head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`dock__dot${running ? ' is-running' : ''}`} aria-hidden />
        <span className="dock__summary">{summary}</span>
        <ChevronDown className="dock__chev" aria-hidden />
      </button>
      {open ? (
        <ul className="dock__list">
          {items.map((it) => {
            const state = (it as DockExtra & { state?: string }).state;
            return (
              <li key={it.id} className="dock__item">
                <a
                  className="dock__link"
                  href={it.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(it.href);
                  }}
                >
                  <span className="dock__label">
                    {state === 'done' ? <Check aria-hidden /> : state === 'failed' ? <AlertTriangle aria-hidden /> : null}
                    {it.label}
                  </span>
                  <span className="dock__detail">{it.detail}</span>
                  {it.running ? (
                    <span className={`dock__bar${it.ratio == null ? ' is-indeterminate' : ''}`} aria-hidden>
                      <i style={it.ratio != null ? { width: `${Math.round(it.ratio * 100)}%` } : undefined} />
                    </span>
                  ) : null}
                </a>
                {!it.running && state ? (
                  <button type="button" className="btn btn--ghost btn--icon btn--sm dock__x" aria-label={`Dismiss ${it.label}`} onClick={() => dismissActivity(it.id)}>
                    <X aria-hidden />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </aside>
  );
}
