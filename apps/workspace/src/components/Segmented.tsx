import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface Segment<T extends string | number> {
  value: T;
  label: string;
  /** Longer description, shown as a tooltip and read by screen readers. */
  title?: string;
  icon?: ReactNode;
}

/**
 * A row of mutually exclusive buttons (a radio group): every choice visible, one click to
 * pick. Arrow keys move the selection, as with native radios.
 */
export function Segmented<T extends string | number>({ label, options, value, onChange, testId }: { label: string; options: Segment<T>[]; value: T; onChange: (v: T) => void; testId?: string }) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (index + d + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div className="field">
      <span className="field__label" id={id}>
        {label}
      </span>
      <div className="seg" role="radiogroup" aria-labelledby={id} onKeyDown={onKey} data-testid={testId}>
        {options.map((o, i) => (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            title={o.title}
            aria-label={o.title ? `${o.label}: ${o.title}` : undefined}
            className={`seg__opt${o.value === value ? ' is-on' : ''}`}
            onClick={() => onChange(o.value)}
          >
            {o.icon ? <span className="seg__icon" aria-hidden>{o.icon}</span> : null}
            <span>{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
