import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { getFormat, type JobState, type SerializedError } from '@filelynx/core';

export function FormatBadge({ id }: { id: string | null | undefined }) {
  const label = id ? (getFormat(id)?.label ?? id.toUpperCase()) : '???';
  return (
    <span className="fmt" data-format={id ?? 'unknown'}>
      {label}
    </span>
  );
}

export function Progress({ ratio, label }: { ratio: number | null | undefined; label?: string }) {
  const determinate = typeof ratio === 'number';
  return (
    <div
      className={`progress${determinate ? '' : ' progress--indeterminate'}`}
      role="progressbar"
      aria-label={label ?? 'Working'}
      aria-valuemin={determinate ? 0 : undefined}
      aria-valuemax={determinate ? 100 : undefined}
      aria-valuenow={determinate ? Math.round(ratio * 100) : undefined}
    >
      <span className="progress__bar" style={determinate ? { width: `${Math.max(2, ratio * 100)}%` } : undefined} />
    </div>
  );
}

const STATE_LABEL: Record<JobState, string> = {
  queued: 'Queued',
  inspecting: 'Inspecting',
  ready: 'Ready',
  processing: 'Processing',
  validating: 'Checking output',
  completed: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
  awaiting_consent: 'Needs approval',
  uploading: 'Uploading',
  queued_remote: 'Queued',
  running_remote: 'Processing',
  downloading: 'Downloading',
};

export function StateChip({ state }: { state: JobState }) {
  const tone = state === 'completed' ? 'success' : state === 'failed' ? 'danger' : state === 'processing' || state === 'validating' ? 'accent' : '';
  return <span className={`chip${tone ? ` chip--${tone}` : ''}`}>{STATE_LABEL[state]}</span>;
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children?: ReactNode }) {
  const Icon = tone === 'warning' ? AlertTriangle : tone === 'danger' ? XCircle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div className={`callout callout--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon className="callout__icon" aria-hidden />
      <div className="callout__body">
        {title ? <p className="callout__title">{title}</p> : null}
        {children ? <div className="callout__text">{children}</div> : null}
      </div>
    </div>
  );
}

export function ErrorCallout({ error }: { error: SerializedError }) {
  return (
    <Callout tone="danger" title={error.message}>
      {error.hint}
    </Callout>
  );
}

export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="warnings">
      {items.map((w, i) => (
        <li key={i}>
          <AlertTriangle aria-hidden />
          <span>{w}</span>
        </li>
      ))}
    </ul>
  );
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel-section">
      <header className="panel-section__head">
        <h2 className="panel-section__title">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function formatMs(ms: number | null | undefined): string {
  if (ms == null) return '';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}
