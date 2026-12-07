/**
 * Output validation — performed before a result is offered for download.
 * Checks the real signature and parses headers independently of the encoder.
 */
import { ascii, lastIndexOfAscii } from './bytes.js';
import { detectFormat } from './detect.js';
import { parseImageHeader, type ImageHeader } from './headers.js';

export type ValidationResult =
  | { ok: true; header?: ImageHeader | null }
  | { ok: false; reason: string };

export function validateOutput(bytes: Uint8Array, expectedFormat: string, name = `output.${expectedFormat}`): ValidationResult {
  if (bytes.length === 0) return { ok: false, reason: 'The output is empty.' };
  if (expectedFormat === 'pdf') {
    if (ascii(bytes, 0, 5) !== '%PDF-') return { ok: false, reason: 'Output is not a PDF.' };
    if (lastIndexOfAscii(bytes.subarray(Math.max(0, bytes.length - 2048)), '%%EOF') < 0) {
      return { ok: false, reason: 'PDF output is truncated.' };
    }
    return { ok: true };
  }
  if (['txt', 'json', 'yaml', 'csv', 'tsv', 'svg', 'md', 'html', 'xml', 'toml'].includes(expectedFormat)) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return { ok: false, reason: 'Text output is not valid UTF-8.' };
    }
    if (expectedFormat === 'json') {
      try {
        JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return { ok: false, reason: 'JSON output does not parse.' };
      }
    }
    if (expectedFormat === 'xml' && !/^\s*</.test(new TextDecoder().decode(bytes.subarray(0, 256)))) {
      return { ok: false, reason: 'XML output does not start with a tag.' };
    }
    return { ok: true };
  }
  const detection = detectFormat({ name, size: bytes.length, head: bytes.subarray(0, 65536), tail: bytes });
  if (detection.formatId !== expectedFormat) {
    return { ok: false, reason: `Expected ${expectedFormat} but the encoder produced ${detection.formatId ?? 'unknown data'}.` };
  }
  const header = parseImageHeader(expectedFormat, bytes);
  if (header && (header.width <= 0 || header.height <= 0)) {
    return { ok: false, reason: 'The image has invalid dimensions.' };
  }
  return { ok: true, header };
}
