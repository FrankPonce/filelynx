/**
 * Bounded ZIP container inspection. Reads only the End-Of-Central-Directory
 * record and central directory entry *names* — never decompresses content,
 * never follows paths. Used to tell DOCX/XLSX/PPTX/ODF/EPUB apart from plain ZIP.
 */
import { ascii, indexOfAscii, lastIndexOfAscii, startsWith, u16le, u32le } from './bytes.js';

export interface ZipListing {
  entries: string[];
  truncated: boolean;
  totalEntries: number;
}

const MAX_NAMES = 2_000;

/**
 * @param tail the last bytes of the file (ideally >= 64 KiB + 22)
 * @param fileSize total size of the file in bytes
 */
export function listZipEntries(tail: Uint8Array, fileSize: number): ZipListing | null {
  // EOCD signature PK\x05\x06
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0 && i >= tail.length - 65_557; i--) {
    if (startsWith(tail, [0x50, 0x4b, 0x05, 0x06], i)) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const totalEntries = u16le(tail, eocd + 10);
  const cdSize = u32le(tail, eocd + 12);
  const cdOffset = u32le(tail, eocd + 16);
  const tailStart = fileSize - tail.length;
  const cdStartInTail = cdOffset - tailStart;
  if (cdStartInTail < 0 || cdStartInTail + cdSize > tail.length) {
    return { entries: [], truncated: true, totalEntries };
  }
  const entries: string[] = [];
  let o = cdStartInTail;
  while (o + 46 <= tail.length && entries.length < Math.min(totalEntries, MAX_NAMES)) {
    if (!startsWith(tail, [0x50, 0x4b, 0x01, 0x02], o)) break;
    const nameLen = u16le(tail, o + 28);
    const extraLen = u16le(tail, o + 30);
    const commentLen = u16le(tail, o + 32);
    entries.push(ascii(tail, o + 46, nameLen));
    o += 46 + nameLen + extraLen + commentLen;
  }
  return { entries, truncated: entries.length < totalEntries, totalEntries };
}

/** Name of the first local file entry, from the head of the file. */
export function firstZipEntryName(head: Uint8Array): string | null {
  if (!startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return null;
  const nameLen = u16le(head, 26);
  return ascii(head, 30, nameLen);
}

/** For ODF/EPUB the first entry is an uncompressed `mimetype` file. */
export function zipMimetypeEntry(head: Uint8Array): string | null {
  if (firstZipEntryName(head) !== 'mimetype') return null;
  const nameLen = u16le(head, 26);
  const extraLen = u16le(head, 28);
  const size = u32le(head, 18);
  const start = 30 + nameLen + extraLen;
  return ascii(head, start, Math.min(size, 100));
}

export function classifyZip(head: Uint8Array, tail: Uint8Array | undefined, size: number): string {
  const mimetype = zipMimetypeEntry(head);
  if (mimetype) {
    if (mimetype === 'application/epub+zip') return 'epub';
    if (mimetype === 'application/vnd.oasis.opendocument.text') return 'odt';
    if (mimetype === 'application/vnd.oasis.opendocument.spreadsheet') return 'ods';
  }
  const names = new Set<string>();
  const first = firstZipEntryName(head);
  if (first) names.add(first);
  if (tail) {
    const listing = listZipEntries(tail, size);
    listing?.entries.forEach((n) => names.add(n));
  }
  const has = (prefix: string) => [...names].some((n) => n.startsWith(prefix));
  // OpenDocument written without `mimetype` first (non-conformant but common): the manifest says what it is.
  if (names.has('META-INF/manifest.xml') && names.has('content.xml')) {
    if (indexOfAscii(head, 'opendocument.spreadsheet') >= 0) return 'ods';
    if (indexOfAscii(head, 'opendocument.text') >= 0) return 'odt';
  }
  if (names.has('[Content_Types].xml') || has('word/') || has('xl/') || has('ppt/')) {
    if (has('word/')) return 'docx';
    if (has('xl/')) return 'xlsx';
    if (has('ppt/')) return 'pptx';
  }
  return 'zip';
}

/** True when the PDF trailer region references an /Encrypt dictionary. */
export function pdfLooksEncrypted(tail: Uint8Array | undefined, head: Uint8Array): boolean {
  if (tail && lastIndexOfAscii(tail, '/Encrypt') >= 0) return true;
  return lastIndexOfAscii(head, '/Encrypt') >= 0;
}

/**
 * Sum of the uncompressed sizes declared in the central directory — a zip-bomb
 * guard before any library inflates the archive. Returns null when the
 * directory cannot be read; ZIP64 placeholders count as "too large to trust".
 */
export function zipExpandedSize(bytes: Uint8Array): number | null {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 65_557; i--) {
    if (startsWith(bytes, [0x50, 0x4b, 0x05, 0x06], i)) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const total = u16le(bytes, eocd + 10);
  let o = u32le(bytes, eocd + 16);
  let sum = 0;
  for (let n = 0; n < total; n++) {
    if (o + 46 > bytes.length || !startsWith(bytes, [0x50, 0x4b, 0x01, 0x02], o)) return null;
    const size = u32le(bytes, o + 24);
    if (size === 0xffffffff) return Number.MAX_SAFE_INTEGER;
    sum += size;
    o += 46 + u16le(bytes, o + 28) + u16le(bytes, o + 30) + u16le(bytes, o + 32);
  }
  return sum;
}
