/**
 * Format registry — the single source of truth for what FileLynx can recognise.
 *
 * A format being listed here only means we can *detect* it. Whether it can be
 * read or written is decided by the conversion edges in `edges.ts`.
 * Containers (MP4, ZIP, DOCX) are distinct from the codecs/content inside them.
 */

export type FormatCategory =
  | 'image'
  | 'vector'
  | 'document'
  | 'data'
  | 'text'
  | 'archive'
  | 'office'
  | 'audio'
  | 'video'
  | 'design'
  | 'font';

export interface Format {
  /** Stable identifier used in URLs, edges and telemetry. Never rename. */
  id: string;
  category: FormatCategory;
  label: string;
  /** Long human name for prose. */
  name: string;
  /** Canonical extension first, without the dot. */
  extensions: string[];
  /** Canonical MIME type first. */
  mime: string[];
  /** Whether the file is primarily text (affects detection and previews). */
  textual?: boolean;
}

const f = (format: Format): Format => format;

export const FORMATS = [
  f({ id: 'png', category: 'image', label: 'PNG', name: 'Portable Network Graphics', extensions: ['png'], mime: ['image/png'] }),
  f({ id: 'jpeg', category: 'image', label: 'JPG', name: 'JPEG image', extensions: ['jpg', 'jpeg', 'jpe', 'jfif'], mime: ['image/jpeg'] }),
  f({ id: 'webp', category: 'image', label: 'WebP', name: 'WebP image', extensions: ['webp'], mime: ['image/webp'] }),
  f({ id: 'avif', category: 'image', label: 'AVIF', name: 'AV1 Image File Format', extensions: ['avif'], mime: ['image/avif'] }),
  f({ id: 'gif', category: 'image', label: 'GIF', name: 'Graphics Interchange Format', extensions: ['gif'], mime: ['image/gif'] }),
  f({ id: 'bmp', category: 'image', label: 'BMP', name: 'Windows bitmap', extensions: ['bmp', 'dib'], mime: ['image/bmp', 'image/x-ms-bmp'] }),
  f({ id: 'tiff', category: 'image', label: 'TIFF', name: 'Tagged Image File Format', extensions: ['tif', 'tiff'], mime: ['image/tiff'] }),
  f({ id: 'heic', category: 'image', label: 'HEIC', name: 'High Efficiency Image (HEIF/HEIC)', extensions: ['heic', 'heif', 'hif'], mime: ['image/heic', 'image/heif'] }),
  f({ id: 'ico', category: 'image', label: 'ICO', name: 'Windows icon', extensions: ['ico'], mime: ['image/vnd.microsoft.icon', 'image/x-icon'] }),
  f({ id: 'svg', category: 'vector', label: 'SVG', name: 'Scalable Vector Graphics', extensions: ['svg'], mime: ['image/svg+xml'], textual: true }),
  f({ id: 'psd', category: 'design', label: 'PSD', name: 'Adobe Photoshop document', extensions: ['psd'], mime: ['image/vnd.adobe.photoshop'] }),
  f({ id: 'pdf', category: 'document', label: 'PDF', name: 'Portable Document Format', extensions: ['pdf'], mime: ['application/pdf'] }),
  f({ id: 'txt', category: 'text', label: 'TXT', name: 'Plain text', extensions: ['txt', 'text'], mime: ['text/plain'], textual: true }),
  f({ id: 'md', category: 'text', label: 'Markdown', name: 'Markdown', extensions: ['md', 'markdown'], mime: ['text/markdown'], textual: true }),
  f({ id: 'html', category: 'text', label: 'HTML', name: 'HTML document', extensions: ['html', 'htm'], mime: ['text/html'], textual: true }),
  f({ id: 'csv', category: 'data', label: 'CSV', name: 'Comma-separated values', extensions: ['csv'], mime: ['text/csv'], textual: true }),
  f({ id: 'tsv', category: 'data', label: 'TSV', name: 'Tab-separated values', extensions: ['tsv', 'tab'], mime: ['text/tab-separated-values'], textual: true }),
  f({ id: 'json', category: 'data', label: 'JSON', name: 'JavaScript Object Notation', extensions: ['json'], mime: ['application/json'], textual: true }),
  f({ id: 'yaml', category: 'data', label: 'YAML', name: 'YAML', extensions: ['yaml', 'yml'], mime: ['application/yaml', 'text/yaml'], textual: true }),
  f({ id: 'toml', category: 'data', label: 'TOML', name: "Tom's Obvious Minimal Language", extensions: ['toml'], mime: ['application/toml'], textual: true }),
  f({ id: 'xml', category: 'data', label: 'XML', name: 'Extensible Markup Language', extensions: ['xml'], mime: ['application/xml', 'text/xml'], textual: true }),
  f({ id: 'zip', category: 'archive', label: 'ZIP', name: 'ZIP archive', extensions: ['zip'], mime: ['application/zip'] }),
  f({ id: 'gzip', category: 'archive', label: 'GZIP', name: 'Gzip-compressed data', extensions: ['gz', 'gzip'], mime: ['application/gzip'] }),
  f({ id: 'tar', category: 'archive', label: 'TAR', name: 'Tape archive', extensions: ['tar'], mime: ['application/x-tar'] }),
  f({ id: 'tgz', category: 'archive', label: 'TAR.GZ', name: 'Gzip-compressed tape archive', extensions: ['tgz', 'tar.gz'], mime: ['application/gzip'] }),
  f({ id: '7z', category: 'archive', label: '7Z', name: '7-Zip archive', extensions: ['7z'], mime: ['application/x-7z-compressed'] }),
  f({ id: 'rar', category: 'archive', label: 'RAR', name: 'RAR archive', extensions: ['rar'], mime: ['application/vnd.rar'] }),
  f({ id: 'docx', category: 'office', label: 'DOCX', name: 'Word document', extensions: ['docx'], mime: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] }),
  f({ id: 'xlsx', category: 'office', label: 'XLSX', name: 'Excel workbook', extensions: ['xlsx'], mime: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] }),
  f({ id: 'xls', category: 'office', label: 'XLS', name: 'Excel 97–2003 workbook', extensions: ['xls'], mime: ['application/vnd.ms-excel'] }),
  f({ id: 'pptx', category: 'office', label: 'PPTX', name: 'PowerPoint presentation', extensions: ['pptx'], mime: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] }),
  f({ id: 'odt', category: 'office', label: 'ODT', name: 'OpenDocument text', extensions: ['odt'], mime: ['application/vnd.oasis.opendocument.text'] }),
  f({ id: 'ods', category: 'office', label: 'ODS', name: 'OpenDocument spreadsheet', extensions: ['ods'], mime: ['application/vnd.oasis.opendocument.spreadsheet'] }),
  f({ id: 'epub', category: 'document', label: 'EPUB', name: 'EPUB e-book', extensions: ['epub'], mime: ['application/epub+zip'] }),
  f({ id: 'ttf', category: 'font', label: 'TTF', name: 'TrueType font', extensions: ['ttf'], mime: ['font/ttf'] }),
  f({ id: 'otf', category: 'font', label: 'OTF', name: 'OpenType font (CFF outlines)', extensions: ['otf'], mime: ['font/otf'] }),
  f({ id: 'woff', category: 'font', label: 'WOFF', name: 'Web Open Font Format', extensions: ['woff'], mime: ['font/woff'] }),
  f({ id: 'woff2', category: 'font', label: 'WOFF2', name: 'Web Open Font Format 2', extensions: ['woff2'], mime: ['font/woff2'] }),
  f({ id: 'mp3', category: 'audio', label: 'MP3', name: 'MPEG audio layer III', extensions: ['mp3'], mime: ['audio/mpeg'] }),
  f({ id: 'wav', category: 'audio', label: 'WAV', name: 'Waveform audio', extensions: ['wav'], mime: ['audio/wav', 'audio/x-wav'] }),
  f({ id: 'ogg', category: 'audio', label: 'OGG', name: 'Ogg container', extensions: ['ogg', 'oga', 'opus'], mime: ['audio/ogg'] }),
  f({ id: 'flac', category: 'audio', label: 'FLAC', name: 'Free Lossless Audio Codec', extensions: ['flac'], mime: ['audio/flac'] }),
  f({ id: 'mp4', category: 'video', label: 'MP4', name: 'MPEG-4 container', extensions: ['mp4', 'm4v'], mime: ['video/mp4'] }),
  f({ id: 'm4a', category: 'audio', label: 'M4A', name: 'MPEG-4 audio (AAC)', extensions: ['m4a'], mime: ['audio/mp4', 'audio/x-m4a'] }),
  f({ id: 'mov', category: 'video', label: 'MOV', name: 'QuickTime movie', extensions: ['mov', 'qt'], mime: ['video/quicktime'] }),
  f({ id: 'webm', category: 'video', label: 'WebM', name: 'WebM / Matroska container', extensions: ['webm', 'mkv'], mime: ['video/webm', 'video/x-matroska'] }),
] as const satisfies readonly Format[];

export type FormatId = (typeof FORMATS)[number]['id'];

const byId = new Map<string, Format>(FORMATS.map((fmt) => [fmt.id, fmt]));
const byExt = new Map<string, Format>();
for (const fmt of FORMATS) for (const ext of fmt.extensions) if (!byExt.has(ext)) byExt.set(ext, fmt);

export function getFormat(id: string): Format | undefined {
  return byId.get(id);
}

export function requireFormat(id: string): Format {
  const fmt = byId.get(id);
  if (!fmt) throw new Error(`Unknown format id: ${id}`);
  return fmt;
}

export function formatFromExtension(ext: string): Format | undefined {
  return byExt.get(ext.toLowerCase().replace(/^\./, ''));
}

export function extensionOf(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function canonicalExtension(id: string): string {
  return requireFormat(id).extensions[0] ?? id;
}

export function canonicalMime(id: string): string {
  return requireFormat(id).mime[0] ?? 'application/octet-stream';
}
