import { LOCKUP_ASPECT, LOCKUP_VIEWBOX, MARK_ASPECT, MARK_D, MARK_VIEWBOX, WORDMARK_D, WORDMARK_OFFSET_X } from '@filelynx/ui';

export function LynxMark({ size = 24, title }: { size?: number; title?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} width={size * MARK_ASPECT} height={size} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d={MARK_D} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

export function Lockup({ height = 28, title = 'FileLynx' }: { height?: number; title?: string }) {
  return (
    <svg viewBox={LOCKUP_VIEWBOX} height={height} width={height * LOCKUP_ASPECT} role="img" aria-label={title}>
      <path d={MARK_D} fill="currentColor" fillRule="evenodd" />
      <path transform={`translate(${WORDMARK_OFFSET_X} 0)`} d={WORDMARK_D} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
