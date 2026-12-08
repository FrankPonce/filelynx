/**
 * Recent tools and favourites, stored only in this browser (localStorage). No account, nothing
 * sent anywhere. Entries are workspace paths such as "/pdf/merge" or "/?from=png&to=webp".
 */
import { useSyncExternalStore } from 'react';

const RECENT = 'filelynx.recent';
const FAVS = 'filelynx.favourites';
const MAX_RECENT = 6;

const listeners = new Set<() => void>();
const cache = new Map<string, string[]>();

function read(key: string): string[] {
  if (!cache.has(key)) {
    let v: string[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(raw)) v = raw.filter((x): x is string => typeof x === 'string' && x.startsWith('/')).slice(0, 50);
    } catch {
      // Unavailable or corrupt storage: start empty.
    }
    cache.set(key, v);
  }
  return cache.get(key)!;
}

function write(key: string, v: string[]) {
  cache.set(key, v);
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Private mode or full storage: keep it for this session only.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useRecent(): string[] {
  return useSyncExternalStore(subscribe, () => read(RECENT));
}
export function useFavourites(): string[] {
  return useSyncExternalStore(subscribe, () => read(FAVS));
}

export function recordRecent(href: string) {
  const cur = read(RECENT);
  if (cur[0] === href) return;
  write(RECENT, [href, ...cur.filter((h) => h !== href)].slice(0, MAX_RECENT));
}

export function toggleFavourite(href: string) {
  const cur = read(FAVS);
  write(FAVS, cur.includes(href) ? cur.filter((h) => h !== href) : [...cur, href]);
}
