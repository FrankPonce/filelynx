/**
 * Conservative starting guardrails (spec §4.3). These are engineering defaults,
 * not measured guarantees. Enforced on decoded size/pages/entries as well as bytes.
 */
import type { LimitsId } from './edges.js';

export type DeviceClass = 'desktop' | 'mobile';

export interface Limits {
  maxInputBytes: number;
  maxMegapixels?: number;
  maxPages?: number;
  maxRows?: number;
  maxExpandedBytes?: number;
  maxEntries?: number;
}

const MiB = 1024 * 1024;

export const LIMITS: Record<LimitsId, Record<DeviceClass, Limits>> = {
  image: {
    desktop: { maxInputBytes: 25 * MiB, maxMegapixels: 40 },
    mobile: { maxInputBytes: 10 * MiB, maxMegapixels: 16 },
  },
  pdf: {
    desktop: { maxInputBytes: 50 * MiB, maxPages: 200 },
    mobile: { maxInputBytes: 20 * MiB, maxPages: 75 },
  },
  data: {
    desktop: { maxInputBytes: 25 * MiB, maxRows: 500_000 },
    mobile: { maxInputBytes: 8 * MiB, maxRows: 150_000 },
  },
  office: {
    desktop: { maxInputBytes: 25 * MiB, maxRows: 500_000, maxExpandedBytes: 200 * MiB },
    mobile: { maxInputBytes: 10 * MiB, maxRows: 150_000, maxExpandedBytes: 80 * MiB },
  },
  archive: {
    desktop: { maxInputBytes: 200 * MiB, maxExpandedBytes: 600 * MiB, maxEntries: 20_000 },
    mobile: { maxInputBytes: 60 * MiB, maxExpandedBytes: 200 * MiB, maxEntries: 5_000 },
  },
  // Media is read into memory and the result is built in memory too.
  media: {
    desktop: { maxInputBytes: 500 * MiB },
    mobile: { maxInputBytes: 120 * MiB },
  },
  qr: {
    desktop: { maxInputBytes: 15 * MiB, maxMegapixels: 24 },
    mobile: { maxInputBytes: 8 * MiB, maxMegapixels: 12 },
  },
};

/**
 * Queued files are references to files on disk, read one at a time when processed (heavy
 * jobs never run in parallel), so the queue total is a sanity bound, not a memory budget.
 * It must stay above every per-format input limit, or a single allowed file (a 500 MB
 * video) would be refused by the queue: a test enforces that.
 */
export const BATCH_LIMITS: Record<DeviceClass, { maxFiles: number; maxTotalBytes: number; maxZipBytes: number }> = {
  desktop: { maxFiles: 20, maxTotalBytes: 1024 * MiB, maxZipBytes: 200 * MiB },
  mobile: { maxFiles: 10, maxTotalBytes: 240 * MiB, maxZipBytes: 60 * MiB },
};

/** Concurrency defaults (spec §4.2). */
export const CONCURRENCY = { heavy: 1, light: 2 } as const;

export function getLimits(id: LimitsId, device: DeviceClass): Limits {
  return LIMITS[id][device];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unit]}`;
}
