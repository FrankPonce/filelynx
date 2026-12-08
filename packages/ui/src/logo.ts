/**
 * FileLynx brand marks. Geometry comes from brand-paths.ts, traced from the founder's
 * artwork (scripts/trace-brand.mjs). Everything renders in currentColor so it follows
 * the theme: white on black by default, black on white in the light theme.
 */
import { LOADER_FRAMES, LOADER_FRAME_MS, LOADER_VIEWBOX, LOCKUP_VIEWBOX, MARK_D, MARK_VIEWBOX, WORDMARK_D, WORDMARK_OFFSET_X } from './brand-paths.ts';

export { LOADER_FRAMES, LOADER_FRAME_MS, LOADER_VIEWBOX, LOCKUP_VIEWBOX, MARK_D, MARK_VIEWBOX, WORDMARK_D, WORDMARK_OFFSET_X };

const dims = (viewBox: string) => {
  const [, , w = 1, h = 1] = viewBox.split(' ').map(Number);
  return { w, h };
};
export const MARK_ASPECT = dims(MARK_VIEWBOX).w / dims(MARK_VIEWBOX).h;
export const LOCKUP_ASPECT = dims(LOCKUP_VIEWBOX).w / dims(LOCKUP_VIEWBOX).h;

export function markSvg(color = 'currentColor'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}"><path d="${MARK_D}" fill="${color}" fill-rule="evenodd"/></svg>`;
}

export function lockupSvg(color = 'currentColor'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOCKUP_VIEWBOX}"><path d="${MARK_D}" fill="${color}" fill-rule="evenodd"/><path transform="translate(${WORDMARK_OFFSET_X} 0)" d="${WORDMARK_D}" fill="${color}" fill-rule="evenodd"/></svg>`;
}

/**
 * Favicon: the mark on a transparent square, with a little breathing room. Black by default
 * (search results draw favicons on a light circle); white in dark browser UI via
 * prefers-color-scheme. `color` fixes one colour, for the PNG/ICO files.
 */
export function faviconSvg(color?: string): string {
  const { w, h } = dims(MARK_VIEWBOX);
  const size = Math.ceil(Math.max(w, h) * 1.1);
  const dx = (size - w) / 2;
  const dy = (size - h) / 2;
  const style = color ? '' : '<style>path{fill:#000}@media (prefers-color-scheme:dark){path{fill:#fff}}</style>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${style}<path transform="translate(${dx} ${dy})" d="${MARK_D}"${color ? ` fill="${color}"` : ''} fill-rule="evenodd"/></svg>`;
}

/**
 * The lynx leaping from one document into another. Frames are cycled by CSS
 * (`.lynx-loader` in base.css), so it works without JavaScript and under a strict CSP.
 */
export function loaderSvg(label = 'Loading'): string {
  const frames = LOADER_FRAMES.map((d) => `<path d="${d}" fill="currentColor" fill-rule="evenodd"/>`).join('');
  return `<svg class="lynx-loader" viewBox="${LOADER_VIEWBOX}" role="img" aria-label="${label}">${frames}</svg>`;
}
