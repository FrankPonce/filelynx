/**
 * Tool catalogue — user-facing entry points built on top of edges.
 * Public pages and the command palette are derived from this list; a tool is
 * only published when every edge it depends on is published.
 */
import { getEdge, isPublished } from './edges.js';

export type ToolCategory = 'image' | 'gif' | 'pdf' | 'data' | 'text' | 'qr';

export interface Tool {
  id: string;
  title: string;
  /** Short action label for buttons and the command palette. */
  verb: string;
  summary: string;
  category: ToolCategory;
  /** Path on the public site (main domain). */
  publicPath: string;
  /** Path on the private workspace origin. */
  workspacePath: string;
  edgeIds: string[];
  keywords: string[];
}

export const TOOLS: readonly Tool[] = [
  {
    id: 'image-convert',
    title: 'Image converter',
    verb: 'Convert images',
    summary: 'Convert between PNG, JPG, WebP and AVIF, and read GIF, BMP and TIFF.',
    category: 'image',
    publicPath: '/tools/image-converter/',
    workspacePath: '/',
    edgeIds: ['convert.png.jpeg', 'convert.jpeg.png', 'convert.png.webp', 'convert.webp.png'],
    keywords: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'convert image'],
  },
  {
    id: 'image-compress',
    title: 'Compress image',
    verb: 'Compress images',
    summary: 'Shrink JPG, PNG, WebP and AVIF files by quality or to a target size.',
    category: 'image',
    publicPath: '/tools/compress-image/',
    workspacePath: '/?preset=compress',
    edgeIds: ['image.transform.jpeg', 'image.transform.webp', 'convert.png.jpeg'],
    keywords: ['compress', 'reduce size', 'kb', 'optimize image'],
  },
  {
    id: 'image-resize',
    title: 'Resize image',
    verb: 'Resize images',
    summary: 'Scale images by percentage or fit them inside exact dimensions.',
    category: 'image',
    publicPath: '/tools/resize-image/',
    workspacePath: '/?preset=resize',
    edgeIds: ['image.transform.png', 'image.transform.jpeg'],
    keywords: ['resize', 'scale', 'dimensions', 'width', 'height'],
  },
  {
    id: 'image-to-pdf',
    title: 'Images to PDF',
    verb: 'Make a PDF from images',
    summary: 'Combine JPG, PNG and other images into one PDF, in the order you choose.',
    category: 'pdf',
    publicPath: '/convert/jpg-to-pdf/',
    workspacePath: '/images-to-pdf',
    edgeIds: ['image.to-pdf'],
    keywords: ['jpg to pdf', 'png to pdf', 'images to pdf', 'photo to pdf'],
  },
  {
    id: 'pdf-merge',
    title: 'Merge PDF',
    verb: 'Merge PDFs',
    summary: 'Combine several PDFs into one document in the order you choose.',
    category: 'pdf',
    publicPath: '/pdf/merge/',
    workspacePath: '/pdf/merge',
    edgeIds: ['pdf.merge'],
    keywords: ['merge pdf', 'combine pdf', 'join pdf'],
  },
  {
    id: 'pdf-split',
    title: 'Split PDF',
    verb: 'Split a PDF',
    summary: 'Split a PDF into single pages or custom page ranges.',
    category: 'pdf',
    publicPath: '/pdf/split/',
    workspacePath: '/pdf/split',
    edgeIds: ['pdf.split'],
    keywords: ['split pdf', 'separate pdf pages'],
  },
  {
    id: 'pdf-organize',
    title: 'Organize PDF pages',
    verb: 'Reorder, rotate, extract or delete pages',
    summary: 'Drag pages into a new order, rotate them, extract a selection into a new PDF, or delete pages you do not need.',
    category: 'pdf',
    publicPath: '/pdf/organize/',
    workspacePath: '/pdf/organize',
    edgeIds: ['pdf.rotate', 'pdf.extract', 'pdf.delete'],
    keywords: ['reorder pdf pages', 'rearrange pdf', 'rotate pdf', 'extract pages', 'delete pdf pages'],
  },
  {
    id: 'pdf-compress',
    title: 'Compress PDF',
    verb: 'Make a PDF smaller',
    summary: 'Shrink the photos inside a PDF while text, fonts and drawings stay sharp and searchable.',
    category: 'pdf',
    publicPath: '/tools/compress-pdf/',
    workspacePath: '/pdf/compress',
    edgeIds: ['pdf.compress'],
    keywords: ['compress pdf', 'reduce pdf size', 'pdf compressor', 'smaller pdf'],
  },
  {
    id: 'pdf-sign',
    title: 'Sign PDF',
    verb: 'Add your signature to a PDF',
    summary: 'Draw, type or upload a signature and place it on any page of a PDF.',
    category: 'pdf',
    publicPath: '/tools/sign-pdf/',
    workspacePath: '/pdf/sign',
    edgeIds: ['pdf.sign'],
    keywords: ['sign pdf', 'pdf signature', 'e-sign', 'add signature to pdf'],
  },
  {
    id: 'pdf-watermark',
    title: 'Watermark PDF',
    verb: 'Add a watermark to a PDF',
    summary: 'Stamp text such as CONFIDENTIAL or DRAFT across PDF pages, centred or tiled.',
    category: 'pdf',
    publicPath: '/tools/watermark-pdf/',
    workspacePath: '/pdf/watermark',
    edgeIds: ['pdf.watermark'],
    keywords: ['watermark pdf', 'add watermark', 'confidential stamp', 'draft watermark'],
  },
  {
    id: 'pdf-metadata',
    title: 'PDF metadata editor',
    verb: 'View, edit or remove PDF metadata',
    summary: 'See and change a PDF’s title, author, subject, keywords and producer, or remove them all.',
    category: 'pdf',
    publicPath: '/tools/pdf-metadata/',
    workspacePath: '/pdf/metadata',
    edgeIds: ['pdf.metadata'],
    keywords: ['pdf metadata', 'edit pdf properties', 'remove pdf metadata', 'pdf author'],
  },
  {
    id: 'pdf-to-image',
    title: 'PDF to image',
    verb: 'Turn PDF pages into images',
    summary: 'Render PDF pages to PNG or JPG at the resolution you need.',
    category: 'pdf',
    publicPath: '/convert/pdf-to-jpg/',
    workspacePath: '/?from=pdf&to=jpeg',
    edgeIds: ['convert.pdf.jpeg', 'convert.pdf.png'],
    keywords: ['pdf to jpg', 'pdf to png', 'pdf to image'],
  },
  {
    id: 'pdf-to-text',
    title: 'PDF to text',
    verb: 'Extract text from a PDF',
    summary: 'Pull the embedded text out of a PDF as plain UTF-8 text.',
    category: 'pdf',
    publicPath: '/convert/pdf-to-text/',
    workspacePath: '/?from=pdf&to=txt',
    edgeIds: ['convert.pdf.txt'],
    keywords: ['pdf to text', 'extract text', 'pdf to txt'],
  },
  {
    id: 'qr-generator',
    title: 'QR code generator',
    verb: 'Create a QR code',
    summary: 'Static QR codes for links, text, Wi-Fi, contacts, email, phone and SMS, classic or with your picture. Free, no expiry.',
    category: 'qr',
    publicPath: '/qr-code-generator/',
    workspacePath: '/qr/generate',
    edgeIds: [],
    keywords: ['qr code', 'qr generator', 'wifi qr', 'vcard qr', 'picture qr code', 'qr code with image'],
  },
  {
    id: 'barcode-generator',
    title: 'Barcode generator',
    verb: 'Create a barcode',
    summary: 'Code 128, EAN-13, UPC-A and EAN-8 barcodes as SVG, PNG or PDF, scan-checked before download.',
    category: 'qr',
    publicPath: '/tools/barcode-generator/',
    workspacePath: '/barcode',
    edgeIds: [],
    keywords: ['barcode generator', 'ean-13', 'upc barcode', 'code 128', 'product barcode'],
  },
  {
    id: 'qr-reader',
    title: 'QR code reader',
    verb: 'Read a QR code',
    summary: 'Decode a QR code or barcode (EAN, UPC, Code 128 and more) from an image. Nothing opens automatically.',
    category: 'qr',
    publicPath: '/qr-code-reader/',
    workspacePath: '/qr/read',
    edgeIds: ['qr.decode'],
    keywords: ['qr reader', 'scan qr', 'decode qr', 'barcode reader', 'scan barcode'],
  },
  {
    id: 'data-convert',
    title: 'CSV, JSON & YAML converter',
    verb: 'Convert data files',
    summary: 'Convert between CSV, TSV, JSON and YAML with spreadsheet-safe export.',
    category: 'data',
    publicPath: '/tools/data-converter/',
    workspacePath: '/',
    edgeIds: ['convert.csv.json', 'convert.json.csv', 'convert.json.yaml', 'convert.yaml.json'],
    keywords: ['csv to json', 'json to csv', 'yaml to json', 'json to yaml'],
  },
  {
    id: 'json-format',
    title: 'JSON formatter',
    verb: 'Format or minify JSON',
    summary: 'Validate, pretty-print, sort keys or minify JSON files.',
    category: 'data',
    publicPath: '/tools/json-formatter/',
    workspacePath: '/?from=json&to=json',
    edgeIds: ['data.format.json'],
    keywords: ['json formatter', 'json validator', 'minify json', 'pretty print json'],
  },
  {
    id: 'gif-maker',
    title: 'GIF maker',
    verb: 'Make a GIF from images',
    summary: 'Turn photos, screenshots or drawings into an animated GIF, with timing, size, crop and captions.',
    category: 'gif',
    publicPath: '/tools/gif-maker/',
    workspacePath: '/gif?mode=images',
    edgeIds: [],
    keywords: ['gif maker', 'make a gif', 'images to gif', 'animated gif', 'photo to gif'],
  },
  {
    id: 'video-to-gif',
    title: 'Video to GIF',
    verb: 'Turn a video clip into a GIF',
    summary: 'Cut a clip from MP4, WebM or MOV and turn it into a GIF at the frame rate and size you choose.',
    category: 'gif',
    publicPath: '/tools/video-to-gif/',
    workspacePath: '/gif?mode=video',
    edgeIds: [],
    keywords: ['video to gif', 'mp4 to gif', 'webm to gif', 'mov to gif', 'clip to gif'],
  },
  {
    id: 'gif-editor',
    title: 'GIF editor',
    verb: 'Edit a GIF',
    summary: 'Trim, crop, resize, caption, change the speed or looping of an animated GIF, and make it smaller.',
    category: 'gif',
    publicPath: '/tools/gif-editor/',
    workspacePath: '/gif?mode=edit',
    edgeIds: [],
    keywords: ['gif editor', 'crop gif', 'resize gif', 'compress gif', 'caption gif', 'trim gif'],
  },
  {
    id: 'reverse-gif',
    title: 'Reverse a GIF',
    verb: 'Play a GIF backwards',
    summary: 'Play an animated GIF backwards, or forwards and back again as a boomerang.',
    category: 'gif',
    publicPath: '/tools/reverse-gif/',
    workspacePath: '/gif?mode=edit&preset=reverse',
    edgeIds: [],
    keywords: ['reverse gif', 'gif backwards', 'boomerang gif', 'rewind gif'],
  },
  {
    id: 'gif-speed',
    title: 'Change GIF speed',
    verb: 'Speed up or slow down a GIF',
    summary: 'Make an animated GIF faster or slower, or give every frame the same duration.',
    category: 'gif',
    publicPath: '/tools/change-gif-speed/',
    workspacePath: '/gif?mode=edit&preset=speed',
    edgeIds: [],
    keywords: ['gif speed', 'speed up gif', 'slow down gif', 'gif frame delay'],
  },
  {
    id: 'gif-to-frames',
    title: 'GIF to PNG frames',
    verb: 'Split a GIF into frames',
    summary: 'Extract every frame of an animated GIF as a PNG image, downloaded together as a ZIP.',
    category: 'gif',
    publicPath: '/tools/gif-to-frames/',
    workspacePath: '/gif?mode=edit',
    edgeIds: [],
    keywords: ['gif to png', 'split gif', 'gif frames', 'extract gif frames'],
  },
  {
    id: 'sprite-to-gif',
    title: 'Sprite sheet to GIF',
    verb: 'Animate a sprite sheet',
    summary: 'Slice a sprite sheet into frames by columns and rows and turn it into an animated GIF.',
    category: 'gif',
    publicPath: '/tools/sprite-sheet-to-gif/',
    workspacePath: '/gif?mode=sprite',
    edgeIds: [],
    keywords: ['sprite sheet to gif', 'sprite animation', 'pixel art gif'],
  },
  {
    id: 'word-counter',
    title: 'Word counter',
    verb: 'Count words',
    summary: 'Count words, characters, sentences and paragraphs, with reading and speaking time.',
    category: 'text',
    publicPath: '/tools/word-counter/',
    workspacePath: '/text/words',
    edgeIds: [],
    keywords: ['word counter', 'word count', 'essay word count', 'reading time'],
  },
  {
    id: 'character-counter',
    title: 'Character counter',
    verb: 'Count characters',
    summary: 'Count characters with and without spaces, and check them against limits for posts, titles and SMS.',
    category: 'text',
    publicPath: '/tools/character-counter/',
    workspacePath: '/text/characters',
    edgeIds: [],
    keywords: ['character counter', 'character count', 'letter count', 'tweet length', 'sms length'],
  },
  {
    id: 'fancy-text',
    title: 'Fancy text generator',
    verb: 'Style text with Unicode',
    summary: 'Bold, italic, script, gothic, small caps and more, as copy-paste Unicode text for bios and posts.',
    category: 'text',
    publicPath: '/tools/fancy-text-generator/',
    workspacePath: '/text/fancy',
    edgeIds: [],
    keywords: ['fancy text', 'bold text generator', 'instagram fonts', 'cursive text', 'unicode text'],
  },
];

export function isToolPublished(tool: Tool): boolean {
  return tool.edgeIds.every((id) => {
    const edge = getEdge(id);
    return edge ? isPublished(edge) : false;
  });
}

export function publishedTools(): Tool[] {
  return TOOLS.filter(isToolPublished);
}

export function getTool(id: string): Tool | undefined {
  return TOOLS.find((t) => t.id === id);
}
