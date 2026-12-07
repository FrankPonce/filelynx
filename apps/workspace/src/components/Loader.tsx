import { LOADER_FRAMES, LOADER_VIEWBOX } from '@filelynx/ui';

/** The lynx leaping between documents. Animation is pure CSS (.lynx-loader in base.css). */
export function Loader({ label = 'Loading', size = 96 }: { label?: string; size?: number }) {
  return (
    <svg className="lynx-loader" viewBox={LOADER_VIEWBOX} role="img" aria-label={label} width={size}>
      {LOADER_FRAMES.map((d, i) => (
        <path key={i} d={d} fill="currentColor" fillRule="evenodd" />
      ))}
    </svg>
  );
}
