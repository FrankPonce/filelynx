import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react';

export interface Ordered {
  id: string;
  name: string;
}

/** Re-orderable list: drag with a mouse, or use the up/down buttons from the keyboard. */
export function OrderedList<T extends Ordered>({
  items,
  onChange,
  render,
  label,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T, index: number) => ReactNode;
  label: string;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    onChange(next);
  };
  return (
    <ol className="olist" aria-label={label}>
      {items.map((item, i) => (
        <li
          key={item.id}
          className={`olist__item${drag === item.id ? ' is-dragging' : ''}`}
          draggable
          onDragStart={(e) => {
            setDrag(item.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/x-filelynx-id', item.id);
          }}
          onDragEnd={() => setDrag(null)}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            const from = items.findIndex((x) => x.id === drag);
            if (from !== i) move(from, i);
          }}
          data-testid="ordered-item"
        >
          <span className="olist__grip" aria-hidden>
            <GripVertical />
          </span>
          <span className="olist__index" aria-hidden>
            {i + 1}
          </span>
          <div className="olist__body">{render(item, i)}</div>
          <div className="olist__actions">
            <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Move ${item.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
              <ChevronUp aria-hidden />
            </button>
            <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Move ${item.name} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
              <ChevronDown aria-hidden />
            </button>
            <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={`Remove ${item.name}`} onClick={() => onChange(items.filter((x) => x.id !== item.id))}>
              <X aria-hidden />
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}
