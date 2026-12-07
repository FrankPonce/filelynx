/** ZIP bundling of outputs (fflate), bounded by the batch memory limit. */
import { BATCH_LIMITS, ConversionError, uniqueNames } from '@filelynx/core';
import { zipSync, type Zippable } from 'fflate';

const STORED = new Set(['png', 'jpeg', 'webp', 'avif', 'gif', 'pdf', 'zip']);

export function zipOutputs(files: Array<{ name: string; formatId: string; bytes: Uint8Array }>): Uint8Array {
  const total = files.reduce((n, f) => n + f.bytes.length, 0);
  const max = BATCH_LIMITS.desktop.maxZipBytes;
  if (total > max) {
    throw new ConversionError('file_too_large', `These files add up to more than ${Math.round(max / 1048576)} MB — download them individually.`);
  }
  const names = uniqueNames(files.map((f) => f.name));
  const entries: Zippable = {};
  files.forEach((f, i) => {
    // Already-compressed formats are stored; text is deflated.
    entries[names[i]!] = [f.bytes, { level: STORED.has(f.formatId) ? 0 : 6 }];
  });
  return zipSync(entries, { mtime: new Date() });
}
