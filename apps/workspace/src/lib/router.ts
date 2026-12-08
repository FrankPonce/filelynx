/** Minimal History-API router — the workspace has a handful of fixed views. */
import { useSyncExternalStore } from 'react';

export type ViewId = 'home' | 'convert' | 'pdf-merge' | 'pdf-split' | 'pdf-organize' | 'images-to-pdf' | 'qr-generate' | 'qr-read' | 'gif' | 'word-count' | 'char-count' | 'fancy-text' | 'pdf-compress' | 'pdf-watermark' | 'pdf-metadata' | 'pdf-sign' | 'barcode' | 'pdf-rotate' | 'pdf-page-numbers' | 'pdf-crop' | 'scan' | 'category';

export const ROUTES: Record<ViewId, string> = {
  home: '/',
  convert: '/convert',
  'pdf-merge': '/pdf/merge',
  'pdf-split': '/pdf/split',
  'pdf-organize': '/pdf/organize',
  'images-to-pdf': '/images-to-pdf',
  'qr-generate': '/qr/generate',
  'qr-read': '/qr/read',
  gif: '/gif',
  'word-count': '/text/words',
  'char-count': '/text/characters',
  'fancy-text': '/text/fancy',
  'pdf-compress': '/pdf/compress',
  'pdf-watermark': '/pdf/watermark',
  'pdf-metadata': '/pdf/metadata',
  'pdf-sign': '/pdf/sign',
  barcode: '/barcode',
  'pdf-rotate': '/pdf/rotate',
  'pdf-page-numbers': '/pdf/page-numbers',
  'pdf-crop': '/pdf/crop',
  scan: '/scan',
  category: '/tools',
};

function viewFromPath(path: string, params?: URLSearchParams): ViewId {
  const clean = path.replace(/\/+$/, '') || '/';
  // The root is Home, except links that open the converter ready to go (?from, ?to, ?preset).
  if (clean === '/' && params && (params.has('from') || params.has('to') || params.has('preset'))) return 'convert';
  const hit = (Object.entries(ROUTES) as Array<[ViewId, string]>).find(([, p]) => p === clean);
  return hit ? hit[0] : 'convert';
}

const listeners = new Set<() => void>();
window.addEventListener('popstate', () => listeners.forEach((l) => l()));

/** `replace` swaps the address without a new history entry or scrolling (tabs, filters). */
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === location.pathname + location.search) return;
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  listeners.forEach((l) => l());
  if (!opts.replace) window.scrollTo({ top: 0 });
}

export function useRoute(): { view: ViewId; params: URLSearchParams } {
  const key = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => location.pathname + location.search,
  );
  const url = new URL(key, location.origin);
  return { view: viewFromPath(url.pathname, url.searchParams), params: url.searchParams };
}
