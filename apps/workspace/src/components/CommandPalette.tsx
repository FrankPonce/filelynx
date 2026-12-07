import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { withinOneEdit } from '../lib/intent';

export interface Command {
  id: string;
  title: string;
  group: string;
  keywords?: string[];
  icon?: ReactNode;
  run: () => void;
  /** Only listed once the user types (e.g. the hundreds of "X to Y" conversions). */
  searchOnly?: boolean;
  /** Added to the match score (intent results go first). */
  boost?: number;
}

/**
 * Each typed term must match somewhere: prefix of a word scores highest, then substring,
 * then a one-typo match against a word. Terms like "to" and "into" are ignored.
 */
export function score(cmd: Command, q: string): number {
  if (!q) return cmd.searchOnly ? 0 : 1;
  const hay = [cmd.title, cmd.group, ...(cmd.keywords ?? [])].join(' ').toLowerCase();
  const words = hay.split(/[^a-z0-9.+#]+/).filter(Boolean);
  const title = cmd.title.toLowerCase();
  const terms = q.toLowerCase().split(/\s+/).filter((t) => t && !['to', 'into', 'as', 'a', 'the', 'convert', '->', '→'].includes(t));
  if (!terms.length) return 0;
  let s = cmd.boost ?? 0;
  for (const t of terms) {
    if (words.some((w) => w.startsWith(t))) s += title.includes(t) ? 4 : 3;
    else if (hay.includes(t)) s += 2;
    else if (t.length >= 3 && words.some((w) => withinOneEdit(t, w))) s += 1;
    else return 0;
  }
  return s;
}

/** Ctrl/Cmd+K command palette: modal dialog with a combobox and listbox. */
export function CommandPalette({ open, onClose, commands, dynamic }: { open: boolean; onClose: () => void; commands: Command[]; dynamic?: (q: string) => Command[] }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  const results = useMemo(() => {
    const extra = q.trim() && dynamic ? dynamic(q) : [];
    const seen = new Set<string>();
    return [...extra, ...commands]
      .map((c) => ({ c, s: score(c, q) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((r) => r.c)
      .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
      .slice(0, 50);
  }, [commands, dynamic, q]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      restore.current = document.activeElement as HTMLElement | null;
      setQ('');
      setActive(0);
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    } else if (!open && d.open) {
      d.close();
      restore.current?.focus?.();
    }
  }, [open]);

  useEffect(() => setActive(0), [q]);

  const runAt = (i: number) => {
    const cmd = results[i];
    if (!cmd) return;
    onClose();
    // Let the dialog close before running, so focus moves to the new view.
    requestAnimationFrame(() => cmd.run());
  };

  let lastGroup = '';
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Command palette"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="palette__box">
        <div className="palette__search">
          <Search aria-hidden />
          <input
            ref={input}
            className="palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
            aria-autocomplete="list"
            placeholder="Try “png to webp”, “merge pdf” or “url to qr”…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runAt(active);
              }
            }}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <ul id="palette-list" role="listbox" className="palette__list" aria-label="Results">
          {results.length === 0 ? <li className="palette__empty">Nothing matches. Try “jpg to pdf”, “compress png” or “scan qr”.</li> : null}
          {results.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <li key={c.id} role="presentation">
                {header && !q ? <p className="palette__group" aria-hidden>{header}</p> : null}
                <div
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === active}
                  className={`palette__item${i === active ? ' is-active' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => runAt(i)}
                >
                  <span className="palette__icon" aria-hidden>
                    {c.icon}
                  </span>
                  <span className="palette__title">{c.title}</span>
                  <span className="palette__meta">{c.group}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
