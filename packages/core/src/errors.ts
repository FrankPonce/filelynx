/** Error taxonomy (spec §4.1). Messages always include a next step, never a stack trace. */

export const ERROR_CODES = [
  'unsupported_format',
  'unsupported_codec',
  'file_too_large',
  'encrypted',
  'corrupt_input',
  'resource_limit',
  'cancelled',
  'network_error',
  'license_disabled',
  'quota_exceeded',
  'validation_failed',
  'no_text_found',
  'no_qr_found',
  'invalid_options',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class ConversionError extends Error {
  readonly code: ErrorCode;
  readonly hint: string;
  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'ConversionError';
    this.code = code;
    this.hint = hint ?? DEFAULT_HINTS[code];
  }
}

export const DEFAULT_HINTS: Record<ErrorCode, string> = {
  unsupported_format: 'Check the list of supported formats, or try exporting the file to a common format first.',
  unsupported_codec: 'This browser cannot decode this file. Try another browser, or convert it on a different device.',
  file_too_large: 'Try a smaller file, reduce its dimensions or page count, or split it first.',
  encrypted: 'Remove the password in the app that created the file, then try again.',
  corrupt_input: 'Try re-exporting it from the app that made it, or downloading it again.',
  resource_limit: 'Your device ran short of memory. Close other tabs or try a smaller file.',
  cancelled: 'The job was cancelled and partial output was discarded.',
  network_error: 'Check your connection. Local conversions do not need the network once the tool has loaded.',
  license_disabled: 'This conversion is not available in this build yet.',
  quota_exceeded: 'You have reached the limit for this capability.',
  validation_failed: 'The result did not pass FileLynx’s output checks, so it was not offered for download.',
  no_text_found: 'This PDF has no embedded text — it is probably a scan. OCR is planned but not available yet.',
  no_qr_found: 'Try a sharper, well-lit image where the code fills more of the frame.',
  invalid_options: 'Adjust the highlighted settings and try again.',
  internal: 'Something went wrong on our side. Try again; if it persists, please report it.',
};

export interface SerializedError {
  code: ErrorCode;
  message: string;
  hint: string;
}

export function toSerializedError(err: unknown): SerializedError {
  if (err instanceof ConversionError) return { code: err.code, message: err.message, hint: err.hint };
  if (err && typeof err === 'object' && 'name' in err && (err as { name: unknown }).name === 'AbortError') {
    return { code: 'cancelled', message: 'Cancelled.', hint: DEFAULT_HINTS.cancelled };
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/out of memory|allocation|RangeError: Array buffer/i.test(message)) {
    return { code: 'resource_limit', message: 'Not enough memory to finish this job.', hint: DEFAULT_HINTS.resource_limit };
  }
  return { code: 'internal', message: 'The conversion failed unexpectedly.', hint: DEFAULT_HINTS.internal };
}
