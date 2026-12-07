/** Filename hygiene: what we display and what we name outputs. */

const MAX_NAME = 120;

/**
 * Sanitise a user-supplied filename for display and for download names.
 * Removes path components, control and bidi-override characters, and characters
 * that are invalid on common filesystems.
 */
export function sanitizeFilename(name: string, fallback = 'file'): string {
  let base = name.split(/[\\/]/).pop() ?? '';
  base = base
    .normalize('NFC')
    // C0/C1 controls and Unicode bidi/format controls that can disguise extensions.
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!base) base = fallback;
  if (base.length > MAX_NAME) {
    const dot = base.lastIndexOf('.');
    const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : '';
    base = base.slice(0, MAX_NAME - ext.length) + ext;
  }
  return base;
}

export function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function outputName(inputName: string, extension: string, suffix = ''): string {
  const stem = stripExtension(sanitizeFilename(inputName)) || 'file';
  return `${stem}${suffix}.${extension}`;
}

/** Make names unique within a set (for ZIP bundles): `a.png`, `a (2).png`, ... */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return n;
    const stem = stripExtension(n);
    const ext = n.slice(stem.length);
    let candidate = `${stem} (${count + 1})${ext}`;
    while (seen.has(candidate.toLowerCase())) candidate = `${stem} (${count + 2})${ext}`;
    seen.set(candidate.toLowerCase(), 1);
    return candidate;
  });
}
