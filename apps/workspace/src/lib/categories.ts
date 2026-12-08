/**
 * The ten categories (same taxonomy as the public site's pillars and docs/ROADMAP.md). Each
 * workspace tool belongs to one through its sidebar group, so Home and the sidebar can never
 * list different tools. Categories with nothing shipped are marked "coming".
 */
export interface Category {
  id: string;
  title: string;
  blurb: string;
  /** Sidebar groups whose tools belong here. */
  groups: string[];
  status: 'live' | 'coming';
}

export const CATEGORIES: Category[] = [
  { id: 'documents', title: 'Documents', blurb: 'PDF and document tools', groups: ['PDF', 'Documents'], status: 'live' },
  { id: 'images', title: 'Images', blurb: 'Convert, compress, GIFs', groups: ['Images', 'GIF Studio'], status: 'live' },
  { id: 'video-audio', title: 'Video & audio', blurb: 'Convert, trim, extract', groups: ['Video & audio'], status: 'live' },
  { id: '3d', title: '3D & CAD', blurb: 'View, convert, optimise', groups: [], status: 'coming' },
  { id: 'text', title: 'Text', blurb: 'Count, style, check', groups: ['Text'], status: 'live' },
  { id: 'data', title: 'Data & code', blurb: 'Convert, format, validate', groups: ['Data'], status: 'live' },
  { id: 'files', title: 'File management', blurb: 'Archives and fonts', groups: ['Files'], status: 'live' },
  { id: 'create', title: 'Create', blurb: 'QR codes and barcodes', groups: ['QR & barcodes'], status: 'live' },
  { id: 'privacy', title: 'Privacy', blurb: 'Encrypt, redact, clean', groups: [], status: 'coming' },
  { id: 'transfer', title: 'Transfer', blurb: 'Share and send files', groups: [], status: 'coming' },
];
