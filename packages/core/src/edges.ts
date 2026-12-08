/**
 * Conversion edges — directed, explicitly enumerated transformations.
 *
 * An edge only exists when an adapter really implements it. `status` says how
 * much evidence we have; only `verified` edges whose license review is done and
 * which have fixtures are published (tool pages, sitemap, format selectors).
 * The e2e suite iterates over every verified edge, so a `verified` claim here is
 * backed by an automated test (see docs/CONVERSION_MATRIX.md).
 */

export type ExecutionMode = 'browser' | 'native' | 'cloud-cpu' | 'cloud-gpu';
export type SupportStatus = 'experimental' | 'verified' | 'disabled';
export type LossProfile = 'lossless' | 'lossy' | 'structural' | 'inference';
export type Thread = 'worker' | 'main';

export type AdapterId =
  | 'raster'
  | 'svg-raster'
  | 'image-pdf'
  | 'pdf-lib'
  | 'pdf-render'
  | 'pdf-text'
  | 'data'
  | 'sheet'
  | 'docx'
  | 'docx-pdf'
  | 'markup'
  | 'vectorize'
  | 'font'
  | 'archive'
  | 'media'
  | 'qr-decode';

export type ActionId =
  | 'convert'
  | 'image.transform'
  | 'image.to-pdf'
  | 'pdf.merge'
  | 'pdf.split'
  | 'pdf.rotate'
  | 'pdf.extract'
  | 'pdf.delete'
  | 'pdf.compress'
  | 'pdf.watermark'
  | 'pdf.metadata'
  | 'pdf.sign'
  | 'pdf.page-numbers'
  | 'pdf.crop'
  | 'media.convert'
  | 'media.transform'
  | 'pdf.to-image'
  | 'pdf.to-text'
  | 'data.convert'
  | 'data.format'
  | 'qr.decode'
  | 'image.vectorize';

/** Runtime capability predicates; evaluated by the workspace before offering an edge. */
export type CapabilityId =
  | 'decode:avif'
  | 'decode:heic'
  | 'decode:webp'
  | 'encode:webp'
  | 'encode:avif'
  | 'offscreen-canvas'
  /** WebCodecs audio + video encoders/decoders (all media edges). */
  | 'webcodecs'
  /** An AAC audio encoder (M4A output). Chrome on Windows/macOS and Safari have one; Linux Chrome and Firefox do not. */
  | 'encode:aac';

export type LimitsId = 'image' | 'pdf' | 'data' | 'qr' | 'office' | 'archive' | 'media';

export interface ConversionEdge {
  id: string;
  from: string;
  to: string;
  action: ActionId;
  adapter: AdapterId;
  thread: Thread;
  mode: ExecutionMode;
  status: SupportStatus;
  loss: LossProfile;
  optionsSchemaId: string;
  limitsId: LimitsId;
  licenseReviewed: boolean;
  fixtureIds: string[];
  inputs: 'single' | 'multiple';
  outputs: 'single' | 'multiple';
  capabilities: CapabilityId[];
  /** Short user-facing description of what survives and what does not. */
  preserves: string[];
  discards: string[];
  /** Public SEO slug under /convert/ when this edge has its own page. */
  seoSlug?: string;
  /** Only offered when the detected input flavour matches (e.g. WOFF holding TrueType → TTF). */
  requiresFlavor?: 'ttf' | 'otf';
  /** Reason an edge is not verified/published; shown in the conversion matrix. */
  blocker?: string;
}

const RASTER_SOURCES = ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico', 'heic'] as const;
const RASTER_TARGETS = ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico'] as const;
/** Re-encoding in the same format (resize/compress) is offered only where it is useful and safe. */
const TRANSFORMABLE = new Set(['png', 'jpeg', 'webp', 'avif']);

const DECODE_CAP: Record<string, CapabilityId[]> = {
  // AVIF and WebP decode natively or through the bundled WASM decoder; HEIC has no bundled decoder.
  heic: ['decode:heic'],
};
/** AVIF/WebP encoding falls back to bundled WASM encoders when the browser cannot encode natively. */
const ENCODE_CAP: Record<string, CapabilityId[]> = {};

const RASTER_FIXTURE: Record<string, string> = {
  png: 'image/alpha-gradient.png',
  jpeg: 'image/photo-orientation-6.jpg',
  webp: 'image/alpha-gradient.webp',
  avif: 'image/photo.avif',
  gif: 'image/animated.gif',
  bmp: 'image/plain.bmp',
  tiff: 'image/plain.tiff',
  ico: 'image/favicon.ico',
};

const SEO_RASTER = new Set([
  'png->jpeg', 'jpeg->png', 'png->webp', 'webp->png', 'webp->jpeg', 'jpeg->webp',
  'avif->jpeg', 'avif->png', 'png->avif', 'jpeg->avif', 'gif->png', 'bmp->png', 'tiff->jpeg', 'tiff->png', 'heic->jpeg', 'heic->png',
  'png->ico', 'jpeg->ico', 'ico->png', 'png->gif', 'jpeg->gif', 'webp->gif', 'gif->jpeg', 'png->bmp', 'jpeg->bmp', 'bmp->jpeg',
  'png->tiff', 'jpeg->tiff', 'webp->avif', 'avif->webp', 'gif->webp',
]);

function rasterLoss(from: string, to: string): LossProfile {
  if (to === 'png' || to === 'bmp' || to === 'tiff') return 'lossless';
  return from === to ? 'lossy' : 'lossy';
}

function rasterNotes(from: string, to: string): { preserves: string[]; discards: string[] } {
  const preserves = ['Pixel dimensions (unless you resize)', 'Orientation (applied to the pixels)'];
  const discards = ['EXIF, XMP and other metadata (removed by re-encoding)'];
  if (to === 'jpeg') discards.push('Transparency — flattened onto the background colour you choose');
  else if (to === 'gif') discards.push('Partial transparency — GIF pixels are fully opaque or fully clear');
  else preserves.push('Transparency');
  if (to === 'gif') discards.push('Colour depth — reduced to a 256-colour palette');
  else if (to === 'ico') discards.push('Original size — icons are square, up to 256 × 256, with several sizes inside');
  else if (to !== 'png' && to !== 'bmp' && to !== 'tiff') discards.push('Some image detail (lossy compression, adjustable with quality)');
  if (from === 'gif') discards.push('Animation — only the first frame is exported');
  if (from === 'tiff') discards.push('Additional TIFF pages — only the first page is exported');
  discards.push('Embedded colour profiles are not preserved; output is sRGB');
  return { preserves, discards };
}

function slug(from: string, to: string): string {
  const name = (id: string) => (id === 'jpeg' ? 'jpg' : id);
  return `${name(from)}-to-${name(to)}`;
}

function buildRasterEdges(): ConversionEdge[] {
  const edges: ConversionEdge[] = [];
  for (const from of RASTER_SOURCES) {
    for (const to of RASTER_TARGETS) {
      const key = `${from}->${to}`;
      const same = from === to;
      if (same && !TRANSFORMABLE.has(from)) continue;
      const heic = from === 'heic';
      const fixture = RASTER_FIXTURE[from];
      edges.push({
        id: same ? `image.transform.${from}` : `convert.${from}.${to}`,
        from,
        to,
        action: same ? 'image.transform' : 'convert',
        adapter: 'raster',
        thread: 'worker',
        mode: 'browser',
        status: heic ? 'experimental' : 'verified',
        loss: rasterLoss(from, to),
        optionsSchemaId: 'raster',
        limitsId: 'image',
        licenseReviewed: true,
        fixtureIds: fixture ? [fixture] : [],
        inputs: 'single',
        outputs: 'single',
        capabilities: [...(DECODE_CAP[from] ?? []), ...(ENCODE_CAP[to] ?? [])],
        ...rasterNotes(from, to),
        ...(SEO_RASTER.has(key) ? { seoSlug: slug(from, to) } : {}),
        ...(heic
          ? {
              blocker:
                'Works only where the browser decodes HEIC natively (Safari). A bundled HEIC decoder (libheif/libde265, LGPL-3.0, HEVC patent exposure) needs a founder legal decision before shipping.',
            }
          : {}),
      });
    }
  }
  return edges;
}

// ---------------------------------------------------------------- audio & video (Mediabunny + WebCodecs)
const VIDEO_FORMATS = ['mp4', 'mov', 'webm'] as const;
const AUDIO_FORMATS = ['mp3', 'wav', 'ogg', 'm4a'] as const;
const MEDIA_FIXTURE: Record<string, string> = {
  mp4: 'media/clip-h264.mp4',
  mov: 'media/clip-h264.mov',
  webm: 'media/clip-vp9.webm',
  mp3: 'media/tone.mp3',
  wav: 'media/tone.wav',
  ogg: 'media/tone.ogg',
  m4a: 'media/tone.m4a',
};
const SEO_MEDIA = new Set(['mp4-mp3', 'mov-mp4', 'mp4-webm', 'webm-mp4', 'mp4-wav', 'mov-mp3', 'webm-mp3', 'wav-mp3', 'm4a-mp3', 'ogg-mp3', 'mp3-wav', 'mp4-m4a']);
const mediaSlug = (from: string, to: string) => `${from === 'jpeg' ? 'jpg' : from}-to-${to}`;

function mediaNotes(from: string, to: string): { preserves: string[]; discards: string[]; loss: LossProfile } {
  const fromVideo = (VIDEO_FORMATS as readonly string[]).includes(from);
  const toVideo = (VIDEO_FORMATS as readonly string[]).includes(to);
  if (from === to) {
    return toVideo
      ? { loss: 'lossy', preserves: ['Video and audio, trimmed or resized as you choose'], discards: ['Some detail when compressing or resizing (re-encoded)', 'Audio, if you remove it'] }
      : { loss: 'lossy', preserves: ['The audio between your start and end times'], discards: ['Everything outside the trimmed range'] };
  }
  if (fromVideo && toVideo) {
    return {
      loss: 'lossy',
      preserves: ['Video and audio tracks', 'Streams the target supports are copied without re-encoding'],
      discards: ['Subtitle and data tracks', 'Some detail where re-encoding is needed'],
    };
  }
  if (fromVideo) {
    return { loss: to === 'wav' ? 'structural' : 'lossy', preserves: ['The audio track'], discards: ['The video', to === 'wav' ? 'Nothing else: WAV stores the decoded audio uncompressed' : 'Some audio detail (re-encoded)'] };
  }
  return {
    loss: to === 'wav' ? 'lossless' : 'lossy',
    preserves: ['The audio, at its original sample rate and channels'],
    discards: [to === 'wav' ? 'Nothing: WAV stores the decoded audio uncompressed (the file is larger)' : 'Some audio detail (re-encoded)', 'Cover art and some tags'],
  };
}

function buildMediaEdges(): ConversionEdge[] {
  const edges: ConversionEdge[] = [];
  const all = [...VIDEO_FORMATS, ...AUDIO_FORMATS] as string[];
  for (const from of all) {
    const fromVideo = (VIDEO_FORMATS as readonly string[]).includes(from);
    const targets = fromVideo ? all : (AUDIO_FORMATS as readonly string[]);
    for (const to of targets) {
      const same = from === to;
      const notes = mediaNotes(from, to);
      edges.push({
        ...{ mode: 'browser' as const, licenseReviewed: true },
        id: same ? `media.transform.${from}` : `media.${from}.${to}`,
        from,
        to,
        action: same ? 'media.transform' : 'media.convert',
        adapter: 'media',
        thread: 'worker',
        status: 'verified',
        loss: notes.loss,
        optionsSchemaId: 'media',
        limitsId: 'media',
        fixtureIds: [MEDIA_FIXTURE[from]!],
        inputs: 'single',
        outputs: 'single',
        capabilities: to === 'm4a' ? ['webcodecs', 'encode:aac'] : ['webcodecs'],
        preserves: notes.preserves,
        discards: notes.discards,
        ...(SEO_MEDIA.has(`${from}-${to}`) ? { seoSlug: mediaSlug(from, to) } : {}),
      });
    }
  }
  return edges;
}

const base = {
  mode: 'browser' as const,
  licenseReviewed: true,
  capabilities: [] as CapabilityId[],
};

const SHEET_DISCARDS = ['Cell styles, colours, column widths and merged cells', 'Charts, images, comments and macros'];

export const EDGES: readonly ConversionEdge[] = [
  ...buildRasterEdges(),
  ...buildMediaEdges(),
  ...(['png', 'jpeg', 'webp'] as const).map(
    (to): ConversionEdge => ({
      ...base,
      id: `convert.svg.${to}`,
      from: 'svg',
      to,
      action: 'convert',
      adapter: 'svg-raster',
      thread: 'main',
      status: 'verified',
      // Rasterising is the dominant loss; lossy encoding on top is penalised in routing.
      loss: 'structural',
      optionsSchemaId: 'svg-raster',
      limitsId: 'image',
      fixtureIds: ['image/logo.svg'],
      inputs: 'single',
      outputs: 'single',
      preserves: ['Shapes, colours and text rendered at the size you pick', ...(to === 'jpeg' ? [] : ['Transparency'])],
      discards: [
        'Vector editability — output is pixels',
        'Scripts, external images, fonts and links (removed for safety before rendering)',
        ...(to === 'jpeg' ? ['Transparency — flattened onto the background colour'] : []),
      ],
      seoSlug: slug('svg', to),
    }),
  ),
  {
    ...base,
    id: 'image.to-pdf',
    from: 'image',
    to: 'pdf',
    action: 'image.to-pdf',
    adapter: 'image-pdf',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'image-pdf',
    limitsId: 'pdf',
    fixtureIds: ['image/alpha-gradient.png', 'image/photo-orientation-6.jpg'],
    inputs: 'multiple',
    outputs: 'single',
    preserves: ['JPEG and PNG image data embedded without re-compression', 'Page order as arranged'],
    discards: ['Image metadata', 'Other formats are converted to PNG before embedding'],
    seoSlug: 'jpg-to-pdf',
  },
  {
    ...base,
    id: 'pdf.merge',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.merge',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-merge',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf', 'pdf/two-pages.pdf'],
    inputs: 'multiple',
    outputs: 'single',
    preserves: ['Page content, selectable text, images and page rotation'],
    discards: ['Bookmarks/outlines, form fields and document-level JavaScript are not carried over', 'Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.split',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.split',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-split',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'multiple',
    preserves: ['Page content, selectable text and images'],
    discards: ['Bookmarks, form fields and digital signatures'],
  },
  {
    ...base,
    id: 'pdf.extract',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.extract',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-pages',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Selected pages in the order you choose'],
    discards: ['Unselected pages', 'Bookmarks, form fields and digital signatures'],
  },
  {
    ...base,
    id: 'pdf.delete',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.delete',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-pages',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All remaining pages'],
    discards: ['The pages you delete', 'Bookmarks, form fields and digital signatures'],
  },
  {
    ...base,
    id: 'pdf.rotate',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.rotate',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-rotate',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Page content; only the page rotation flag changes'],
    discards: ['Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.compress',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.compress',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossy',
    optionsSchemaId: 'pdf-compress',
    limitsId: 'pdf',
    fixtureIds: ['pdf/photo.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Text, fonts and vector graphics, untouched', 'Page layout and links'],
    discards: ['Detail in embedded photos (re-encoded at a lower resolution and quality)', 'Digital signatures become invalid'],
    capabilities: ['offscreen-canvas'],
  },
  {
    ...base,
    id: 'pdf.watermark',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.watermark',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-watermark',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All page content, with the watermark drawn on top'],
    discards: ['Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.metadata',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.metadata',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-metadata',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All pages and content'],
    discards: ['The metadata you change or remove', 'Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.page-numbers',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.page-numbers',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-page-numbers',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All page content, with page numbers drawn on top'],
    discards: ['Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.crop',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.crop',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-crop',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Everything inside the crop; the cropped-off area is hidden, not deleted, so it can be restored'],
    discards: ['The visible area outside the crop', 'Digital signatures become invalid'],
  },
  {
    ...base,
    id: 'pdf.sign',
    from: 'pdf',
    to: 'pdf',
    action: 'pdf.sign',
    adapter: 'pdf-lib',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'pdf-sign',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All page content, with your signature image placed on top'],
    discards: ['Existing digital signatures become invalid', 'This is a visual signature, not a cryptographic one'],
  },
  ...(['png', 'jpeg', 'webp'] as const).map(
    (to): ConversionEdge => ({
      ...base,
      id: `convert.pdf.${to}`,
      from: 'pdf',
      to,
      action: 'pdf.to-image',
      adapter: 'pdf-render',
      thread: 'main',
      status: to === 'webp' ? 'experimental' : 'verified',
      loss: 'structural',
      optionsSchemaId: 'pdf-render',
      limitsId: 'pdf',
      fixtureIds: ['pdf/three-pages.pdf'],
      inputs: 'single',
      outputs: 'multiple',
      preserves: ['The visual appearance of each selected page at the chosen resolution'],
      discards: ['Selectable text, links, form fields and vector sharpness — pages become pictures'],
      ...(to === 'webp' ? {} : { seoSlug: slug('pdf', to) }),
    }),
  ),
  {
    ...base,
    id: 'convert.pdf.txt',
    from: 'pdf',
    to: 'txt',
    action: 'pdf.to-text',
    adapter: 'pdf-text',
    thread: 'main',
    status: 'verified',
    loss: 'structural',
    optionsSchemaId: 'pdf-text',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf', 'pdf/scanned.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Text that is stored as text in the PDF'],
    discards: ['Layout, fonts, images and tables', 'Text inside scanned images (needs OCR, not yet available)'],
    seoSlug: 'pdf-to-text',
  },
  {
    ...base,
    id: 'convert.pdf.md',
    from: 'pdf',
    to: 'md',
    action: 'pdf.to-text',
    adapter: 'pdf-text',
    thread: 'main',
    status: 'verified',
    loss: 'structural',
    optionsSchemaId: 'pdf-text',
    limitsId: 'pdf',
    fixtureIds: ['pdf/three-pages.pdf', 'pdf/scanned.pdf'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Text stored as text in the PDF', 'Headings (from larger type), bulleted and numbered lists, and paragraphs'],
    discards: ['Bold and italics, tables, columns, images and links', 'Text inside scanned images (needs OCR, not yet available)'],
    seoSlug: 'pdf-to-markdown',
  },
  ...vectorizeEdges(),
  ...dataEdges(),
  ...sheetEdges(),
  ...fontEdges(),
  ...archiveEdges(),
  ...documentEdges(),
  {
    ...base,
    id: 'qr.decode',
    from: 'image',
    to: 'txt',
    action: 'qr.decode',
    adapter: 'qr-decode',
    thread: 'worker',
    status: 'verified',
    loss: 'structural',
    optionsSchemaId: 'qr-decode',
    limitsId: 'qr',
    fixtureIds: ['qr/url.png'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['The text stored in the QR code'],
    discards: ['Everything else in the image'],
  },
];

function dataEdges(): ConversionEdge[] {
  const pairs: Array<[string, string, LossProfile, string, string[], string[]]> = [
    ['csv', 'json', 'structural', 'csv-json', ['All rows and columns; Unicode text'], ['Numbers and dates stay as text unless you enable type detection']],
    ['tsv', 'json', 'structural', 'csv-json', ['All rows and columns; Unicode text'], ['Numbers and dates stay as text unless you enable type detection']],
    ['json', 'csv', 'structural', 'json-csv', ['Arrays of objects as rows; nested values flattened to dotted columns'], ['JSON types (everything becomes text)', 'Nested arrays are written as JSON text in a cell']],
    ['json', 'tsv', 'structural', 'json-csv', ['Arrays of objects as rows; nested values flattened to dotted columns'], ['JSON types (everything becomes text)']],
    ['csv', 'tsv', 'lossless', 'csv-csv', ['Every cell value'], ['Original quoting style']],
    ['tsv', 'csv', 'lossless', 'csv-csv', ['Every cell value'], ['Original quoting style']],
    ['json', 'yaml', 'lossless', 'json-yaml', ['All values and types'], ['Key order is kept; formatting is regenerated']],
    ['yaml', 'json', 'structural', 'yaml-json', ['All values and types representable in JSON'], ['Comments (dropped)', 'Anchors, aliases and << merge keys are expanded into plain values', 'Custom tags (rejected for safety)']],
    ['xml', 'json', 'structural', 'xml-json', ['Elements, attributes (as @-prefixed keys) and text'], ['Comments and processing instructions', 'Namespace declarations are kept as plain attributes', 'DOCTYPE entity declarations (rejected for safety)']],
    ['json', 'xml', 'structural', 'json-xml', ['Objects as elements, @-prefixed keys as attributes, arrays as repeated elements'], ['JSON types (XML text has no number or boolean type)']],
    ['toml', 'json', 'lossless', 'toml-json', ['All values, tables and arrays of tables'], ['Comments', 'Dates become ISO 8601 strings']],
    ['json', 'toml', 'structural', 'json-toml', ['Objects as tables, arrays, strings, numbers and booleans'], ['null values (TOML has no null; they are left out and reported)']],
  ];
  const edges: ConversionEdge[] = pairs.map(([from, to, loss, options, preserves, discards]) => ({
    ...base,
    id: `convert.${from}.${to}`,
    from,
    to,
    action: 'data.convert',
    adapter: 'data',
    thread: 'worker',
    status: 'verified',
    loss,
    optionsSchemaId: options,
    limitsId: 'data',
    fixtureIds: [to === 'toml' || to === 'xml' ? 'data/config.json' : `data/sample.${from}`],
    inputs: 'single',
    outputs: 'single',
    preserves,
    discards,
    seoSlug: `${from}-to-${to}`,
  }));
  edges.push({
    ...base,
    id: 'data.format.json',
    from: 'json',
    to: 'json',
    action: 'data.format',
    adapter: 'data',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'data-format',
    limitsId: 'data',
    fixtureIds: ['data/sample.json'],
    inputs: 'single',
    outputs: 'single',
    preserves: ['All values'],
    discards: ['Original whitespace', 'Precision of numbers beyond IEEE-754 doubles (reported when detected)'],
  });
  return edges;
}

function vectorizeEdges(): ConversionEdge[] {
  return (['png', 'jpeg', 'webp', 'bmp', 'gif'] as const).map((from) => ({
    ...base,
    id: `vectorize.${from}`,
    from,
    to: 'svg',
    action: 'image.vectorize',
    adapter: 'vectorize',
    thread: 'worker',
    status: 'verified',
    loss: 'structural',
    optionsSchemaId: 'vectorize',
    limitsId: 'image',
    fixtureIds: [from === 'png' ? 'image/logo-flat.png' : RASTER_FIXTURE[from]!],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Shapes and colours, traced into scalable paths', 'Sharp edges at any size'],
    discards: ['Fine texture and noise (simplified into flat colour regions)', 'Photographic detail — tracing suits logos, icons and illustrations best'],
    ...(from === 'png' || from === 'jpeg' ? { seoSlug: `${from === 'jpeg' ? 'jpg' : from}-to-svg` } : {}),
  }));
}

function fontEdges(): ConversionEdge[] {
  const f = (from: string, to: string, fixture: string, seo?: string, requiresFlavor?: 'ttf' | 'otf'): ConversionEdge => ({
    ...base,
    id: `convert.${from}.${to}`,
    from,
    to,
    action: 'convert',
    adapter: 'font',
    // Main thread: wawoff2's Emscripten glue does not recognise module workers (no importScripts)
    // and never initialises there. Repacking a font takes milliseconds.
    thread: 'main',
    // WOFF2 edges stay unpublished: the only working WOFF2 WASM builds (fonteditor-core, wawoff2) use
    // Emscripten embind, which calls new Function() — blocked by the workspace CSP (no 'unsafe-eval').
    status: from === 'woff2' || to === 'woff2' ? 'experimental' : 'verified',
    ...(from === 'woff2' || to === 'woff2' ? { blocker: 'Needs an eval-free WOFF2 codec (own Brotli + glyf transform implementation); current WASM builds require unsafe-eval.' } : {}),
    loss: 'lossless',
    optionsSchemaId: 'font',
    limitsId: 'office',
    fixtureIds: [fixture],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Every glyph, outline, metric, kerning table and font name — only the packaging changes'],
    discards: to === 'woff2' ? ['Nothing; WOFF2 compresses some tables with reversible transforms'] : ['Nothing'],
    ...(seo ? { seoSlug: seo } : {}),
    ...(requiresFlavor ? { requiresFlavor } : {}),
  });
  return [
    f('ttf', 'woff2', 'font/sample.ttf', 'ttf-to-woff2'),
    f('ttf', 'woff', 'font/sample.ttf', 'ttf-to-woff'),
    f('otf', 'woff2', 'font/sample.otf', 'otf-to-woff2'),
    f('otf', 'woff', 'font/sample.otf', 'otf-to-woff'),
    f('woff2', 'ttf', 'font/sample.woff2', 'woff2-to-ttf', 'ttf'),
    f('woff2', 'otf', 'font/sample-cff.woff2', 'woff2-to-otf', 'otf'),
    f('woff', 'ttf', 'font/sample.woff', 'woff-to-ttf', 'ttf'),
    f('woff', 'otf', 'font/sample-cff.woff', 'woff-to-otf', 'otf'),
    f('woff', 'woff2', 'font/sample.woff', 'woff-to-woff2'),
    f('woff2', 'woff', 'font/sample.woff2', 'woff2-to-woff'),
  ];
}

function archiveEdges(): ConversionEdge[] {
  const a = (from: string, to: string, seo?: string): ConversionEdge => ({
    ...base,
    id: `convert.${from}.${to}`,
    from,
    to,
    action: 'convert',
    adapter: 'archive',
    thread: 'worker',
    status: 'verified',
    loss: 'lossless',
    optionsSchemaId: 'archive',
    limitsId: 'archive',
    fixtureIds: [`archive/sample.${from === 'tgz' ? 'tar.gz' : from}`],
    inputs: 'single',
    outputs: 'single',
    preserves: ['Every file, byte for byte, with its folder structure and modification time'],
    discards: [
      'Symbolic links and special files (never copied, for safety)',
      'File permissions and owners',
      ...(from === 'zip' || from === '7z' || from === 'rar' ? ['Archive comments'] : []),
      ...(from === '7z' || from === 'rar' ? ['Some non-English file names may be simplified (you are told when this happens); file contents are never changed'] : []),
    ],
    ...(seo ? { seoSlug: seo } : {}),
  });
  return [
    a('zip', 'tgz', 'zip-to-tar-gz'),
    a('zip', 'tar', 'zip-to-tar'),
    a('tar', 'zip', 'tar-to-zip'),
    a('tgz', 'zip', 'tar-gz-to-zip'),
    a('tar', 'tgz'),
    a('tgz', 'tar'),
    a('7z', 'zip', '7z-to-zip'),
    a('rar', 'zip', 'rar-to-zip'),
  ];
}

function sheetEdges(): ConversionEdge[] {
  const e = (from: string, to: string, loss: LossProfile, preserves: string[], discards: string[], seo?: string): ConversionEdge => ({
    ...base,
    id: `convert.${from}.${to}`,
    from,
    to,
    action: 'data.convert',
    adapter: 'sheet',
    thread: 'worker',
    status: 'verified',
    loss,
    optionsSchemaId: ['csv', 'tsv', 'json'].includes(to) ? 'sheet-read' : 'sheet-write',
    limitsId: 'office',
    fixtureIds: [['xlsx', 'ods', 'xls'].includes(from) ? `office/sample.${from}` : `data/sample.${from}`],
    inputs: 'single',
    outputs: 'single',
    preserves,
    discards,
    ...(seo ? { seoSlug: seo } : {}),
  });
  const edges: ConversionEdge[] = [];
  for (const from of ['xlsx', 'ods', 'xls']) {
    edges.push(e(from, 'csv', 'structural', ['Cell values of the chosen sheet; dates as ISO 8601; formula results'], ['Other sheets (choose which sheet to export)', 'Formulas (their last calculated values are kept)', ...SHEET_DISCARDS], `${from}-to-csv`));
    edges.push(e(from, 'json', 'structural', ['Rows as objects keyed by the header row; numbers stay numbers; dates as ISO 8601'], ['Formulas (values are kept)', ...SHEET_DISCARDS], `${from}-to-json`));
  }
  edges.push(e('xls', 'xlsx', 'structural', ['Every sheet, cell value, number format and formula'], SHEET_DISCARDS, 'xls-to-xlsx'));
  edges.push(e('ods', 'xlsx', 'structural', ['Every sheet, cell value and formula'], SHEET_DISCARDS, 'ods-to-xlsx'));
  edges.push(e('xlsx', 'ods', 'structural', ['Every sheet, cell value and formula'], SHEET_DISCARDS, 'xlsx-to-ods'));
  edges.push(e('csv', 'xlsx', 'lossless', ['Every cell; numbers and dates become real spreadsheet values'], ['Nothing in the data; Excel may display long numbers in scientific notation'], 'csv-to-xlsx'));
  edges.push(e('tsv', 'xlsx', 'lossless', ['Every cell; numbers and dates become real spreadsheet values'], ['Nothing in the data'], 'tsv-to-xlsx'));
  edges.push(e('json', 'xlsx', 'structural', ['Arrays of objects as rows; nested values flattened to dotted columns'], ['JSON nesting (flattened)'], 'json-to-xlsx'));
  edges.push(e('csv', 'ods', 'lossless', ['Every cell; numbers and dates become real spreadsheet values'], ['Nothing in the data'], 'csv-to-ods'));
  return edges;
}

function documentEdges(): ConversionEdge[] {
  const doc = (from: string, to: string, adapter: AdapterId, thread: Thread, optionsSchemaId: string, preserves: string[], discards: string[], fixture: string, seo?: string): ConversionEdge => ({
    ...base,
    id: `convert.${from}.${to}`,
    from,
    to,
    action: 'convert',
    adapter,
    thread,
    status: 'verified',
    loss: 'structural',
    optionsSchemaId,
    limitsId: 'office',
    fixtureIds: [fixture],
    inputs: 'single',
    outputs: 'single',
    preserves,
    discards,
    ...(seo ? { seoSlug: seo } : {}),
  });
  const docxLost = ['Page layout, fonts, colours, headers, footers and footnote placement', 'Comments and tracked changes'];
  return [
    doc('docx', 'html', 'docx', 'worker', 'docx', ['Headings, paragraphs, bold and italic, lists, tables, links and images'], docxLost, 'office/sample.docx', 'docx-to-html'),
    doc('docx', 'md', 'docx', 'main', 'docx', ['Headings, paragraphs, bold and italic, lists, tables and links'], [...docxLost, 'Images (Markdown cannot embed them in one file)'], 'office/sample.docx', 'docx-to-markdown'),
    doc('docx', 'txt', 'docx', 'worker', 'docx', ['All text, in reading order'], ['All formatting, tables become plain lines, images'], 'office/sample.docx', 'docx-to-txt'),
    doc(
      'docx',
      'pdf',
      'docx-pdf',
      'worker',
      'docx-pdf',
      ['Page size and margins, fonts (or metric-compatible equivalents), bold, italic, underline and colour, line spacing, alignment, tabs, lists, tables with borders and shading, images, headers and footers with page numbers, links; text stays selectable'],
      ['Floating text boxes and shapes (placed in line), charts and SmartArt, multiple columns, tracked changes (shown accepted), comments', 'Footnotes are gathered at the end of the document'],
      'office/sample.docx',
      'docx-to-pdf',
    ),
    doc('md', 'html', 'markup', 'worker', 'md-html', ['Headings, emphasis, lists, tables, code blocks and links (GitHub-flavoured Markdown)'], ['Nothing; raw HTML in the Markdown is kept as written'], 'text/sample.md', 'markdown-to-html'),
    doc('html', 'md', 'markup', 'main', 'html-md', ['Headings, emphasis, lists, tables, links and code'], ['Scripts, styles, forms and layout', 'Anything Markdown cannot express (colours, columns)'], 'text/sample.html', 'html-to-markdown'),
    doc('html', 'txt', 'markup', 'main', 'html-txt', ['Visible text, in reading order'], ['All markup, scripts and styles'], 'text/sample.html', 'html-to-txt'),
  ];
}

/* ------------------------------------------------------------------------ */

const edgeById = new Map(EDGES.map((e) => [e.id, e]));

export function getEdge(id: string): ConversionEdge | undefined {
  return edgeById.get(id);
}

/** Pseudo-format `image` matches any raster format the raster adapter can decode. */
export const IMAGE_INPUTS = new Set<string>(['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico', 'heic']);

export function edgeAcceptsFormat(edge: ConversionEdge, formatId: string): boolean {
  if (edge.from === 'image') return IMAGE_INPUTS.has(formatId);
  return edge.from === formatId;
}

export function isPublished(edge: ConversionEdge): boolean {
  return edge.status === 'verified' && edge.licenseReviewed && edge.fixtureIds.length > 0;
}

export interface EdgeFilter {
  includeExperimental?: boolean;
  capabilities?: ReadonlySet<CapabilityId>;
}

export function isEdgeAvailable(edge: ConversionEdge, filter: EdgeFilter = {}): boolean {
  if (edge.status === 'disabled') return false;
  if (edge.status === 'experimental' && !filter.includeExperimental) {
    // Experimental edges may still run when the runtime proves the capability (e.g. Safari HEIC).
    if (edge.capabilities.length === 0 || !filter.capabilities) return false;
  }
  if (filter.capabilities) {
    for (const cap of edge.capabilities) if (!filter.capabilities.has(cap)) return false;
  }
  return true;
}

/** Edges that can start from this format, filtered by runtime capabilities. */
export function edgesFrom(formatId: string, filter: EdgeFilter = {}): ConversionEdge[] {
  return EDGES.filter((e) => edgeAcceptsFormat(e, formatId) && isEdgeAvailable(e, filter));
}

/** Conversion edges (format changes) available for a format — used by the target selector. */
export function conversionTargets(formatId: string, filter: EdgeFilter = {}): ConversionEdge[] {
  return edgesFrom(formatId, filter).filter(
    (e) => e.action === 'convert' || e.action === 'image.transform' || e.action === 'data.convert' || e.action === 'pdf.to-image' || e.action === 'pdf.to-text' || e.action === 'data.format' || e.action === 'image.vectorize' || e.action === 'media.convert' || e.action === 'media.transform',
  );
}

export function publishedEdges(): ConversionEdge[] {
  return EDGES.filter(isPublished);
}
