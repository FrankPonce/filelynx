/** Minimal History-API router — the workspace has a handful of fixed views. */
import { useSyncExternalStore } from 'react';

export type ViewId = 'convert' | 'pdf-merge' | 'pdf-split' | 'pdf-organize' | 'images-to-pdf' | 'qr-generate' | 'qr-read' | 'gif' | 'word-count' | 'char-count' | 'fancy-text' | 'pdf-compress' | 'pdf-watermark' | 'pdf-metadata' | 'pdf-sign' | 'barcode' | 'pdf-rotate' | 'pdf-page-numbers' | 'pdf-crop';

export const ROUTES: Record<ViewId, string> = {
  convert: '/',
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
};

function viewFromPath(path: string): ViewId {
  const clean = path.replace(/\/+$/, '') || '/';
  const hit = (Object.entries(ROUTES) as Array<[ViewId, string]>).find(([, p]) => p === clean);
  return hit ? hit[0] : 'convert';
}

const listeners = new Set<() => void>();
window.addEventListener('popstate', () => listeners.forEach((l) => l()));

export function navigate(to: string) {
  if (to === location.pathname + location.search) return;
  history.pushState(null, '', to);
  listeners.forEach((l) => l());
  window.scrollTo({ top: 0 });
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
  return { view: viewFromPath(url.pathname), params: url.searchParams };
}
