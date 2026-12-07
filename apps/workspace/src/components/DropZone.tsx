import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

interface Props {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  hint?: ReactNode;
  compact?: boolean;
  /** Listen for clipboard paste on the whole document while mounted. */
  acceptPaste?: boolean;
  children?: ReactNode;
}

/**
 * File intake: picker, drag-and-drop and clipboard paste. Keyboard users reach
 * the native picker through the visible button. Files never leave this origin.
 */
export function DropZone({ onFiles, accept, multiple = true, title = 'Drop files here', hint, compact, acceptPaste = true, children }: Props) {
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
      className={`dropzone${over ? ' is-over' : ''}${compact ? ' dropzone--compact' : ''}`}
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
        <span className="dropzone__icon" aria-hidden>
          <Upload />
        </span>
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
