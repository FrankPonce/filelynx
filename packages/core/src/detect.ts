/**
 * Content-based format detection. Inspects magic bytes and bounded structure,
 * never trusts the extension alone, and never executes anything in the file.
 */
import { ascii, startsWith } from './bytes.js';
import { extensionOf, formatFromExtension, getFormat } from './formats.js';
import { parseImageHeader, type ImageHeader } from './headers.js';
import { classifyZip, pdfLooksEncrypted } from './zip.js';

/** How many bytes callers should read from the start and end of a file. */
export const DETECT_HEAD_BYTES = 64 * 1024;
export const DETECT_TAIL_BYTES = 66 * 1024;

export type DetectionConfidence = 'signature' | 'structure' | 'heuristic' | 'extension' | 'none';

export interface DetectInput {
  name: string;
  size: number;
  head: Uint8Array;
  /** Last bytes of the file; needed for ZIP-based office formats and PDF encryption. */
  tail?: Uint8Array;
}

export interface Detection {
  formatId: string | null;
  confidence: DetectionConfidence;
  /** Format implied by the file extension, if any. */
  extensionFormatId: string | null;
  /** True when content and extension disagree in a way worth telling the user. */
  mismatch: boolean;
  encrypted?: boolean;
  image?: ImageHeader | null;
  /** Fonts: outline flavour inside a WOFF/WOFF2 wrapper ('ttf' = TrueType, 'otf' = CFF). */
  flavor?: 'ttf' | 'otf';
  /** Human-readable note for the UI, e.g. "Looks like a scanned PDF". */
  note?: string;
}

function ftypBrand(head: Uint8Array): { major: string; compatible: string[] } | null {
  if (ascii(head, 4, 4) !== 'ftyp') return null;
  const size = Math.min(
    head.length,
    ((head[0] ?? 0) << 24) | ((head[1] ?? 0) << 16) | ((head[2] ?? 0) << 8) | (head[3] ?? 0),
  );
  const major = ascii(head, 8, 4);
  const compatible: string[] = [];
  for (let o = 16; o + 4 <= size; o += 4) compatible.push(ascii(head, o, 4));
  return { major, compatible };
}

/** UTF-16LE needle search: OLE directory entries store stream names as UTF-16. */
function hasUtf16(b: Uint8Array, text: string): boolean {
  const needle: number[] = [];
  for (const ch of text) needle.push(ch.charCodeAt(0), 0);
  outer: for (let i = 0; i + needle.length <= b.length; i++) {
    for (let j = 0; j < needle.length; j++) if (b[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** Legacy Office files share the OLE2 container; the stream names say which app wrote it. */
function classifyOle(b: Uint8Array): string | null {
  if (hasUtf16(b, 'Workbook') || hasUtf16(b, 'Book')) return 'xls';
  return null;
}

function detectBinary(input: DetectInput): string | null {
  const b = input.head;
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return 'wav';
  if (ascii(b, 0, 2) === 'BM' && b.length > 26 && (b[14] === 12 || b[14] === 40 || b[14] === 56 || b[14] === 108 || b[14] === 124)) return 'bmp';
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff';
  if (startsWith(b, [0x00, 0x00, 0x01, 0x00]) && b.length > 6 && (b[4] ?? 0) + (b[5] ?? 0) > 0) return 'ico';
  if (ascii(b, 0, 4) === '8BPS') return 'psd';
  if (ascii(b, 0, 4) === 'wOFF') return 'woff';
  if (ascii(b, 0, 4) === 'wOF2') return 'woff2';
  if (ascii(b, 0, 4) === 'OTTO') return 'otf';
  if ((startsWith(b, [0x00, 0x01, 0x00, 0x00]) || ascii(b, 0, 4) === 'true') && b.length >= 12 && ((b[4] ?? 0) << 8 | (b[5] ?? 0)) > 0 && ((b[4] ?? 0) << 8 | (b[5] ?? 0)) < 256) return 'ttf';
  if (b.length > 262 && ascii(b, 257, 5) === 'ustar') return 'tar';
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return classifyOle(b);
  if (ascii(b, 0, 5) === '%PDF-') return 'pdf';
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06])) {
    return classifyZip(b, input.tail, input.size);
  }
  if (startsWith(b, [0x1f, 0x8b])) return /\.(tgz|tar\.gz)$/i.test(input.name) ? 'tgz' : 'gzip';
  if (startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return '7z';
  if (ascii(b, 0, 4) === 'Rar!') return 'rar';
  if (ascii(b, 0, 4) === 'OggS') return 'ogg';
  if (ascii(b, 0, 4) === 'fLaC') return 'flac';
  if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0 && b[1] !== 0xff)) {
    // MPEG audio frame sync; exclude JPEG (FF D8) handled above.
    if (ascii(b, 0, 3) === 'ID3' || ((b[1] ?? 0) & 0x06) !== 0) return 'mp3';
  }
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return 'webm';
  const ftyp = ftypBrand(b);
  if (ftyp) {
    const brands = [ftyp.major, ...ftyp.compatible];
    if (brands.includes('avif') || brands.includes('avis')) return 'avif';
    if (['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'].includes(ftyp.major)) return 'heic';
    if (ftyp.major === 'qt  ') return 'mov';
    if (ftyp.major === 'M4A ' || ftyp.major === 'M4B ') return 'm4a';
    return 'mp4';
  }
  return null;
}

/** Decode the head as UTF-8, or return null if it is clearly binary. */
export function decodeTextHead(head: Uint8Array): string | null {
  const sample = head.subarray(0, Math.min(head.length, 16 * 1024));
  for (const byte of sample) if (byte === 0) return null;
  try {
    // Allow a truncated multi-byte sequence at the very end of the sample.
    const text = new TextDecoder('utf-8', { fatal: false }).decode(sample);
    const replacement = (text.match(/�/g) ?? []).length;
    if (replacement > 2) return null;
    let control = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 9 || (c > 13 && c < 32)) control++;
    }
    if (control > text.length * 0.02) return null;
    return text.replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
}

function delimiterScore(lines: string[], delim: string): number {
  const counts = lines.map((l) => {
    let n = 0;
    let quoted = false;
    for (const ch of l) {
      if (ch === '"') quoted = !quoted;
      else if (ch === delim && !quoted) n++;
    }
    return n;
  });
  const first = counts[0] ?? 0;
  if (first === 0) return 0;
  const consistent = counts.filter((c) => c === first).length;
  return consistent / counts.length >= 0.8 ? first : 0;
}

function detectText(text: string, complete: boolean, extFormat: string | null): { id: string; confidence: DetectionConfidence } {
  const t = text.trimStart();
  const lower = t.slice(0, 512).toLowerCase();
  if (lower.startsWith('<svg') || (lower.startsWith('<?xml') && lower.includes('<svg')) || (lower.startsWith('<!doctype svg'))) {
    return { id: 'svg', confidence: 'structure' };
  }
  if (lower.startsWith('<!doctype html') || lower.startsWith('<html')) return { id: 'html', confidence: 'structure' };
  if (lower.startsWith('<?xml') || /^<[a-z_][\w.-]*(\s|>)/i.test(t)) {
    if (lower.includes('<svg')) return { id: 'svg', confidence: 'structure' };
    return { id: 'xml', confidence: 'heuristic' };
  }
  if (t.startsWith('{') || t.startsWith('[')) {
    if (complete) {
      try {
        JSON.parse(text);
        return { id: 'json', confidence: 'structure' };
      } catch {
        /* fall through: maybe JSON Lines or malformed JSON */
      }
    }
    if (extFormat === 'json' || !complete) return { id: 'json', confidence: 'heuristic' };
  }
  if (extFormat === 'yaml' || extFormat === 'md' || extFormat === 'txt' || extFormat === 'xml' || extFormat === 'toml') {
    return { id: extFormat, confidence: 'extension' };
  }
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0).slice(0, 20);
  if (lines.length >= 2) {
    const tab = delimiterScore(lines, '\t');
    const comma = delimiterScore(lines, ',');
    const semi = delimiterScore(lines, ';');
    if (tab > 0 && tab >= comma) return { id: 'tsv', confidence: 'heuristic' };
    if (comma > 0 || semi > 0) return { id: 'csv', confidence: 'heuristic' };
  }
  if (extFormat === 'csv' || extFormat === 'tsv') return { id: extFormat, confidence: 'extension' };
  if (t.startsWith('---') || (lines.length >= 2 && lines.filter((l) => /^\s*[\w"'-]+\s*:(\s|$)/.test(l) || /^\s*-\s/.test(l)).length / lines.length > 0.7)) {
    return { id: 'yaml', confidence: 'heuristic' };
  }
  if (/^#{1,6}\s/m.test(t) && extFormat === 'md') return { id: 'md', confidence: 'heuristic' };
  return { id: 'txt', confidence: 'heuristic' };
}

/** Formats that are interchangeable labels for the same content family. */
const COMPATIBLE: Record<string, string[]> = {
  txt: ['csv', 'tsv', 'json', 'yaml', 'md', 'xml', 'html', 'svg', 'toml'],
  csv: ['tsv', 'txt'],
  tsv: ['csv', 'txt'],
  xml: ['svg', 'html'],
  mp4: ['mov', 'm4a'],
  mov: ['mp4'],
  m4a: ['mp4'],
  zip: ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'epub'],
  gzip: ['tgz'],
  tgz: ['gzip'],
};

export function detectFormat(input: DetectInput): Detection {
  const ext = extensionOf(input.name);
  const extFormat = ext ? (formatFromExtension(ext)?.id ?? null) : null;

  if (input.size === 0 || input.head.length === 0) {
    return { formatId: null, confidence: 'none', extensionFormatId: extFormat, mismatch: false, note: 'The file is empty.' };
  }

  let formatId = detectBinary(input);
  let confidence: DetectionConfidence = formatId ? 'signature' : 'none';

  if (!formatId) {
    const text = decodeTextHead(input.head);
    if (text !== null) {
      const complete = input.head.length >= input.size;
      const result = detectText(text, complete, extFormat);
      formatId = result.id;
      confidence = result.confidence;
    }
  }

  const detection: Detection = { formatId, confidence, extensionFormatId: extFormat, mismatch: false };

  if (formatId && extFormat && formatId !== extFormat) {
    const family = COMPATIBLE[formatId] ?? [];
    const reverse = COMPATIBLE[extFormat] ?? [];
    // A .txt that parses as CSV is not alarming; a .jpg that is actually a PNG is worth a note.
    if (!family.includes(extFormat) && !reverse.includes(formatId)) detection.mismatch = true;
    // Textual heuristics defer to an explicit, compatible extension.
    if (confidence === 'heuristic' && reverse.includes(formatId)) {
      detection.formatId = extFormat;
      detection.confidence = 'extension';
    }
  }

  // Many encoders write the generic "isom" brand for audio-only MP4 too; trust a .m4a name there.
  if (detection.formatId === 'mp4' && extFormat === 'm4a') {
    detection.formatId = 'm4a';
    detection.mismatch = false;
  }

  const finalId = detection.formatId;
  if (finalId && getFormat(finalId)?.category === 'image') {
    detection.image = parseImageHeader(finalId, input.head);
  }
  if (finalId === 'pdf') detection.encrypted = pdfLooksEncrypted(input.tail, input.head);
  if (finalId === 'woff' || finalId === 'woff2') detection.flavor = ascii(input.head, 4, 4) === 'OTTO' ? 'otf' : 'ttf';
  if (detection.mismatch && finalId && extFormat) {
    detection.note = `This file is named .${ext} but its contents are ${getFormat(finalId)?.label ?? finalId}. FileLynx will treat it as ${getFormat(finalId)?.label ?? finalId}.`;
  }
  return detection;
}

/** Read the head/tail slices of a Blob for detection without loading the whole file. */
export async function readDetectSlices(file: Blob): Promise<{ head: Uint8Array; tail: Uint8Array }> {
  const head = new Uint8Array(await file.slice(0, DETECT_HEAD_BYTES).arrayBuffer());
  const tailStart = Math.max(0, file.size - DETECT_TAIL_BYTES);
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  return { head, tail };
}
