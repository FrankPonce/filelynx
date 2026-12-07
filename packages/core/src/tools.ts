/**
 * Tool catalogue — user-facing entry points built on top of edges.
 * Public pages and the command palette are derived from this list; a tool is
 * only published when every edge it depends on is published.
 */
import { getEdge, isPublished } from './edges.js';

export type ToolCategory = 'image' | 'pdf' | 'data' | 'qr';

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
    verb: 'Rotate, extract or delete pages',
    summary: 'Rotate pages, extract a selection into a new PDF, or delete pages you do not need.',
    category: 'pdf',
    publicPath: '/pdf/organize/',
    workspacePath: '/pdf/organize',
    edgeIds: ['pdf.rotate', 'pdf.extract', 'pdf.delete'],
    keywords: ['rotate pdf', 'extract pages', 'delete pdf pages', 'reorder pdf'],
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
    summary: 'Static QR codes for links, text, Wi-Fi, contacts, email, phone and SMS. Free, no expiry.',
    category: 'qr',
    publicPath: '/qr-code-generator/',
    workspacePath: '/qr/generate',
    edgeIds: [],
    keywords: ['qr code', 'qr generator', 'wifi qr', 'vcard qr'],
  },
  {
    id: 'qr-reader',
    title: 'QR code reader',
    verb: 'Read a QR code',
    summary: 'Decode a QR code from an image. The content is shown as text — nothing opens automatically.',
    category: 'qr',
    publicPath: '/qr-code-reader/',
    workspacePath: '/qr/read',
    edgeIds: ['qr.decode'],
    keywords: ['qr reader', 'scan qr', 'decode qr'],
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
