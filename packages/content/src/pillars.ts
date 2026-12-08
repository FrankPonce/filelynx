/**
 * The ten pillars of the homepage index (see docs/ROADMAP.md, "Information architecture").
 * `links` may only reference published tools or conversion pages; tests enforce it.
 * `demo` rows illustrate real, shipped operations: no timings or sizes are claimed.
 * Pillars with nothing shipped say so (`status: 'planned'`) and show no demo.
 */
export interface PillarDemoRow {
  from: string;
  to: string;
  input: string;
  output: string;
  note: string;
}

export interface Pillar {
  id: string;
  title: string;
  /** Short label on the right of the row. */
  tag: string;
  /** Format tiles shown on the row (FormatTile labels). */
  tiles: string[];
  status: 'live' | 'partial' | 'planned';
  intro: string;
  demo: PillarDemoRow[];
  /** Tool ids or conversion slugs (resolved with resolveLink). */
  links: string[];
  /** Planned, not shipped. Plain names, no promises of dates. */
  coming: string[];
  /** Workspace path for the "Open" button; omitted when nothing is live. */
  workspacePath?: string;
}

export const PILLARS: Pillar[] = [
  {
    id: 'documents',
    title: 'Documents',
    tag: 'PDF, Office, OCR',
    tiles: ['PDF', 'DOCX', 'MD'],
    status: 'live',
    intro: 'Compress, sign, watermark, merge, split and reorder PDFs, edit their metadata, and convert Word documents to clean HTML or Markdown.',
    demo: [
      { from: 'PDF', to: 'PDF', input: 'contract.pdf + annex.pdf', output: 'contract-merged.pdf', note: 'Merged, pages in your order' },
      { from: 'PDF', to: 'PDF', input: 'brochure.pdf', output: 'brochure-compressed.pdf', note: 'Photos re-encoded, text untouched' },
      { from: 'PDF', to: 'PDF', input: 'lease.pdf', output: 'lease-signed.pdf', note: 'Signature placed on page 4' },
      { from: 'DOCX', to: 'MD', input: 'brief.docx', output: 'brief.md', note: 'Headings, lists and tables kept' },
    ],
    links: ['pdf-compress', 'pdf-sign', 'pdf-merge', 'pdf-split', 'pdf-organize', 'pdf-rotate', 'pdf-page-numbers', 'pdf-crop', 'pdf-watermark', 'pdf-metadata', 'jpg-to-pdf', 'pdf-to-jpg', 'pdf-to-text', 'pdf-to-markdown', 'docx-to-pdf', 'docx-to-markdown', 'docx-to-html', 'markdown-to-html'],
    coming: ['Unlock with your password', 'OCR', 'Fill forms', 'Edit PDF text', 'Certificate signatures'],
    workspacePath: '/pdf/merge',
  },
  {
    id: 'images',
    title: 'Images',
    tag: 'Convert, shrink, animate',
    tiles: ['PNG', 'JPG', 'WEBP', 'GIF'],
    status: 'live',
    intro: 'Convert between every common image format, compress to a target size, resize, trace to SVG, and make or edit animated GIFs.',
    demo: [
      { from: 'PNG', to: 'WEBP', input: 'hero.png', output: 'hero.webp', note: 'Smaller, transparency kept' },
      { from: 'JPG', to: 'JPG', input: 'photo.jpg', output: 'photo-200kb.jpg', note: 'Compressed to fit 200 KB' },
      { from: 'PNG', to: 'SVG', input: 'logo.png', output: 'logo.svg', note: 'Traced to vector shapes' },
      { from: 'PNG', to: 'GIF', input: '12 frames', output: 'loop.gif', note: 'Animated in GIF Studio' },
    ],
    links: ['image-convert', 'image-compress', 'image-resize', 'gif-maker', 'gif-editor', 'png-to-svg', 'png-to-webp', 'jpg-to-png'],
    coming: ['Background remover', 'Passport photo maker', 'Favicon pack', 'Before/after comparison', 'Colour palette extractor'],
    workspacePath: '/',
  },
  {
    id: 'video-audio',
    title: 'Video & audio',
    tag: 'Clips, GIFs, sound',
    tiles: ['MP4', 'GIF'],
    status: 'live',
    intro: 'Convert MP4, MOV and WebM, extract the audio as MP3, WAV, M4A or OGG, trim, compress, resize or mute, and turn clips into GIFs, all with your browser’s own codecs.',
    demo: [
      { from: 'MP4', to: 'MP3', input: 'interview.mp4', output: 'interview.mp3', note: 'Audio extracted, video dropped' },
      { from: 'MOV', to: 'MP4', input: 'iphone-clip.mov', output: 'iphone-clip.mp4', note: 'Streams copied, no re-encoding' },
      { from: 'MP4', to: 'MP4', input: 'demo.mp4', output: 'demo-compressed.mp4', note: '720p, audio removed' },
      { from: 'MP4', to: 'GIF', input: 'screen-recording.mp4', output: 'demo.gif', note: '6 s clip at 12 fps' },
    ],
    links: ['video-to-gif', 'gif-speed', 'reverse-gif'],
    coming: ['Merge audio and video', 'Volume and fades', 'Video speed', 'Screen recorder', 'Images to video'],
    workspacePath: '/',
  },
  {
    id: '3d',
    title: '3D & CAD',
    tag: 'View, convert, optimise',
    tiles: ['STL', 'OBJ', 'GLB'],
    status: 'planned',
    intro: 'A 3D viewer and converter for STL, OBJ, PLY, glTF/GLB, FBX and 3MF, running in your browser and loaded only when you open it.',
    demo: [],
    links: [],
    coming: ['3D model viewer', 'STL ⇄ OBJ ⇄ GLB', 'Polygon reducer', 'Model to rotating GIF', 'SVG to STL'],
  },
  {
    id: 'text',
    title: 'Text',
    tag: 'Count, style, check',
    tiles: ['TXT'],
    status: 'live',
    intro: 'Count words and characters against real limits, and turn text into Unicode styles that paste anywhere.',
    demo: [
      { from: 'TXT', to: 'TXT', input: 'essay draft', output: '1,248 words', note: 'Reading time, sentences, limits' },
      { from: 'TXT', to: 'TXT', input: 'bio text', output: '𝐁𝐨𝐥𝐝 / 𝓢𝓬𝓻𝓲𝓹𝓽', note: '20 Unicode styles' },
    ],
    links: ['word-counter', 'character-counter', 'fancy-text'],
    coming: ['Case converter', 'Text compare', 'Find and replace', 'Spell and grammar check'],
    workspacePath: '/text/words',
  },
  {
    id: 'data',
    title: 'Data & code',
    tag: 'Tables and config',
    tiles: ['JSON', 'CSV', 'XLSX', 'YAML'],
    status: 'live',
    intro: 'Move tables and configuration between CSV, JSON, YAML, XML, TOML and Excel or LibreOffice workbooks, with spreadsheet-safe exports.',
    demo: [
      { from: 'XLSX', to: 'CSV', input: 'q3-sales.xlsx', output: 'q3-sales.csv', note: 'Sheet 2 of 3, formula-safe' },
      { from: 'CSV', to: 'JSON', input: 'customers.csv', output: 'customers.json', note: 'Header row becomes keys' },
      { from: 'YAML', to: 'JSON', input: 'compose.yaml', output: 'compose.json', note: 'Validated, YAML 1.2' },
    ],
    links: ['data-convert', 'json-format', 'xlsx-to-csv', 'csv-to-xlsx', 'xml-to-json', 'json-to-yaml'],
    coming: ['JSON viewer', 'CSV and Excel viewer', 'Data diff', 'Spreadsheet cleaner'],
    workspacePath: '/',
  },
  {
    id: 'files',
    title: 'File management',
    tag: 'Archives and inspection',
    tiles: ['ZIP', '7Z', 'RAR'],
    status: 'live',
    intro: 'Open ZIP, TAR, 7Z and RAR archives and repack them, with unsafe paths refused. Every file’s real format is detected from its bytes.',
    demo: [
      { from: 'RAR', to: 'ZIP', input: 'assets.rar', output: 'assets.zip', note: 'Repacked, opens anywhere' },
      { from: 'ZIP', to: 'TGZ', input: 'site.zip', output: 'site.tar.gz', note: 'For Linux servers' },
    ],
    links: ['rar-to-zip', '7z-to-zip', 'zip-to-tar-gz', 'tar-gz-to-zip'],
    coming: ['File inspector and hashes', 'Duplicate finder', 'Bulk renamer', 'Archive viewer'],
    workspacePath: '/',
  },
  {
    id: 'create',
    title: 'Create',
    tag: 'QR codes, barcodes, fonts',
    tiles: ['QR', 'WOFF'],
    status: 'live',
    intro: 'Make QR codes (classic or with your picture) and barcodes, each checked by an independent decoder before download, read codes from images, and package fonts for the web.',
    demo: [
      { from: 'QR', to: 'SVG', input: 'Wi-Fi details', output: 'wifi-qr.svg', note: 'Scan-checked before download' },
      { from: 'QR', to: 'PNG', input: 'menu link + photo', output: 'menu-qr.png', note: 'Picture QR, two decoders agree' },
      { from: 'TXT', to: 'SVG', input: '590123412345', output: 'ean-13.svg', note: 'Check digit added, scan-checked' },
      { from: 'TTF', to: 'WOFF', input: 'brand.ttf', output: 'brand.woff', note: 'Lossless web font' },
    ],
    links: ['qr-generator', 'barcode-generator', 'qr-reader', 'ttf-to-woff', 'sprite-to-gif'],
    coming: ['Camera scanning', 'Signature maker', 'Invoice generator', 'Résumé builder', 'Logo studio'],
    workspacePath: '/qr/generate',
  },
  {
    id: 'privacy',
    title: 'Privacy',
    tag: 'Encrypt, redact, clean',
    tiles: ['PDF', 'JPG'],
    status: 'planned',
    intro: 'Every FileLynx tool already runs without uploading. Dedicated privacy tools are next: remove hidden metadata, encrypt files and redact PDFs for real.',
    demo: [],
    links: [],
    coming: ['Metadata and GPS remover', 'File encryption', 'PDF redaction', 'Content Credentials inspector', 'Face blur'],
  },
  {
    id: 'transfer',
    title: 'Transfer',
    tag: 'Share, then expire',
    tiles: ['ZIP'],
    status: 'planned',
    intro: 'Temporary, expiring links and direct device-to-device sharing, for when a file has to leave your computer. Opt-in, never permanent hosting.',
    demo: [],
    links: [],
    coming: ['Temporary links (up to 24 h)', 'Device-to-device transfer', 'Optional end-to-end encryption'],
  },
];
