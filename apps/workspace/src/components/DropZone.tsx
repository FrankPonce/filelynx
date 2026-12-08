import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

interface Props {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  hint?: ReactNode;
  compact?: boolean;
  /** One horizontal strip (illustration, text, button): for pages where the drop zone is not the main content. */
  strip?: boolean;
  /** Listen for clipboard paste on the whole document while mounted. */
  acceptPaste?: boolean;
  children?: ReactNode;
}

/**
 * File intake: picker, drag-and-drop and clipboard paste. Keyboard users reach
 * the native picker through the visible button. Files never leave this origin.
 */
export function DropZone({ onFiles, accept, multiple = true, title = 'Drop files here', hint, compact, strip, acceptPaste = true, children }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const id = useId();

  const take = useCallback(
    (list: FileList | File[] | null | undefined) => {
      const files = list ? Array.from(list).filter((f) => f.size >= 0) : [];
      if (files.length) onFiles(multiple ? files : files.slice(0, 1));
    },
    [onFiles, multiple],
  );

  useEffect(() => {
    if (!acceptPaste) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, [contenteditable]') !== null)) return;
      const files = e.clipboardData ? Array.from(e.clipboardData.files) : [];
      if (files.length) {
        e.preventDefault();
        take(files);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [acceptPaste, take]);

  return (
    <div
      className={`dropzone${over ? ' is-over' : ''}${compact ? ' dropzone--compact' : ''}${strip ? ' dropzone--strip' : ''}`}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      <div className="dropzone__inner">
        {compact ? (
          <span className="dropzone__icon" aria-hidden>
            <Upload />
          </span>
        ) : (
          <DropArt />
        )}
        <p className="dropzone__title" id={`${id}-title`}>
          {over ? 'Release to add' : title}
        </p>
        {hint ? <p className="dropzone__hint">{hint}</p> : null}
        <div className="dropzone__actions">
          <button type="button" className="btn btn--lg" onClick={() => input.current?.click()} aria-describedby={`${id}-title`}>
            Choose {multiple ? 'files' : 'a file'}
          </button>
          {children}
        </div>
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={title}
          accept={accept}
          multiple={multiple}
          data-testid="file-input"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

/**
 * Three pages with the logo's folded corner and a plus. They fan out when the pointer is over
 * the zone or a file is dragged onto it (CSS, no JavaScript animation; still under reduced motion).
 */
function DropArt() {
  const sheet = 'M0 0H27L38 11V50H0Z';
  const fold = 'M27 0V11H38';
  return (
    <svg className="dropart" viewBox="0 0 128 84" aria-hidden>
      <g className="dropart__sheet dropart__sheet--l" transform="translate(30 22)">
        <path d={sheet} />
        <path d={fold} className="dropart__fold" />
      </g>
      <g className="dropart__sheet dropart__sheet--r" transform="translate(60 22)">
        <path d={sheet} />
        <path d={fold} className="dropart__fold" />
      </g>
      <g className="dropart__sheet dropart__sheet--front" transform="translate(45 16)">
        <path d={sheet} />
        <path d={fold} className="dropart__fold" />
        <path d="M19 22V40M10 31H28" className="dropart__plus" />
      </g>
    </svg>
  );
}
