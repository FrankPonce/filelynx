/**
 * Titles and meta descriptions for search results. FileLynx's real advantages lead: it is
 * free, needs no sign-up and keeps files on the device. They go first because Google cuts
 * descriptions at roughly 155 characters.
 */
const PROMISE = 'Free, no sign-up, private.';

/** "Free PNG to WebP Converter, No Sign-up, Private" (noun-style names). */
export function converterTitle(from: string, to: string): string {
  return `Free ${from} to ${to} Converter: No Sign-up, Private`;
}

/** "Compress PDF: Free, No Sign-up, Private" (tool names that read as actions). */
export function toolTitle(heading: string): string {
  return `${heading}: Free, No Sign-up, Private`;
}

/** Leads with the promise, then the page's own description (without repeating "Free"). */
export function seoDescription(description: string): string {
  const rest = description.replace(/^(free[,:.]?\s*(and\s+)?(private[,.]?\s*)?)/i, '').trim();
  return `${PROMISE} ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}
