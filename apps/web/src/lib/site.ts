import type { ConversionEdge } from '@filelynx/core';
import adsConfig from '../../../../ads.config.json';

export const SITE_NAME = 'FileLynx';

/** Who operates FileLynx. Used by the privacy notice, terms, contact and about pages. */
export const OPERATOR = {
  name: 'Frank Ponce',
  address: 'Yo-kylä 21A, 20540 Turku, Finland',
  businessId: '3671652-9',
  email: 'support@filelynx.app',
  site: 'https://frankponce.dev/',
} as const;
/** Publication date of the current privacy notice and terms. Change it with any material edit. */
export const LEGAL_UPDATED = '8 December 2026';
// `astro dev` points at the local workspace dev server; builds default to production.
const DEFAULT_WORKSPACE = import.meta.env.DEV ? 'http://localhost:5173' : 'https://work.filelynx.app';
export const WORKSPACE_ORIGIN = (import.meta.env.PUBLIC_WORKSPACE_ORIGIN ?? DEFAULT_WORKSPACE).replace(/\/$/, '');

/**
 * Advertising: the public site's inline slot and, in the workspace build, the sidebar slot.
 * Set in ads.config.json at the repo root (shared with the workspace build).
 * "adsense" turns on, together: Google's AdSense script, Google's certified consent message
 * for EEA/UK/Swiss visitors (published in AdSense → Privacy & messaging), the "Privacy and
 * cookie settings" link and the advertising section of the privacy notice. Keep it "off"
 * until AdSense has approved the site and the consent message is published.
 */
export type AdProvider = 'off' | 'house' | 'adsense';
const requested = (import.meta.env.PUBLIC_AD_PROVIDER ?? adsConfig.provider ?? 'off').toLowerCase();
if (!['off', 'house', 'adsense'].includes(requested)) {
  throw new Error(`PUBLIC_AD_PROVIDER="${requested}" is not implemented. Allowed: off, house, adsense. See docs/DECISIONS.md.`);
}
export const AD_PROVIDER = requested as AdProvider;
export const ADSENSE_CLIENT = adsConfig.client;
/** AdSense ad unit for the inline slot on guide pages (empty until created in AdSense). */
export const ADSENSE_SITE_SLOT = adsConfig.slots.siteInline;
/** Perch Ads space in the workspace sidebar (cookie-free; live when set). */
export const PERCH_SIDEBAR = adsConfig.perchads?.workspaceSidebar ?? '';
/** Does the workspace load any outside ad code? (Perch Ads, or AdSense once on.) */
export const WORKSPACE_ADS = AD_PROVIDER === 'adsense' || !!PERCH_SIDEBAR;

export function workspaceUrl(path = '/'): string {
  return `${WORKSPACE_ORIGIN}${path}`;
}

export const NAV = [
  { href: '/tools/', label: 'Tools' },
  { href: '/formats/', label: 'Formats' },
  { href: '/agents/', label: 'Agents' },
  { href: '/developers/', label: 'Developers' },
  { href: '/pricing/', label: 'Pricing' },
];

/** Which engine actually performs an edge — shown on pages so the claim is checkable. */
export function engineFor(edge: ConversionEdge): string {
  switch (edge.adapter) {
    case 'raster':
      if (edge.to === 'avif' || edge.from === 'avif' || edge.to === 'webp' || edge.from === 'webp') return 'Browser image codecs, with libwebp / libavif compiled to WebAssembly where the browser lacks them';
      if (edge.to === 'gif') return 'The browser’s image decoder, then gifenc (palette quantisation and GIF encoding)';
      if (edge.to === 'tiff' || edge.from === 'tiff') return 'UTIF (TIFF) and the browser’s canvas';
      if (edge.to === 'bmp' || edge.to === 'ico') return `The browser’s image decoder and FileLynx’s own ${edge.to.toUpperCase()} writer`;
      return 'The browser’s built-in image decoder and canvas encoder';
    case 'vectorize':
      return 'VTracer (visioncortex), compiled to WebAssembly';
    case 'sheet':
      return 'SheetJS Community Edition';
    case 'docx':
      return edge.to === 'md' ? 'mammoth (Word to HTML), then turndown (HTML to Markdown)' : 'mammoth';
    case 'docx-pdf':
      return 'FileLynx’s own Word layout engine and PDF writer (pdf-lib), with Carlito, Caladea, Arimo, Tinos and Cousine fonts';
    case 'markup':
      return edge.from === 'md' ? 'marked (GitHub-flavoured Markdown)' : edge.to === 'md' ? 'turndown with GitHub-flavoured tables' : 'The browser’s HTML parser (inert: no scripts run)';
    case 'font':
      return 'FileLynx’s own WOFF codec';
    case 'archive':
      return edge.from === '7z' || edge.from === 'rar' ? 'libarchive (compiled to WebAssembly), then fflate' : 'FileLynx’s own ZIP and TAR readers, fflate';
    case 'svg-raster':
      return 'FileLynx SVG sanitiser, then the browser’s SVG renderer';
    case 'image-pdf':
      return 'pdf-lib';
    case 'pdf-render':
    case 'pdf-text':
      return 'PDF.js (Mozilla)';
    case 'pdf-lib':
      return 'pdf-lib';
    case 'data':
      if (edge.from === 'yaml' || edge.to === 'yaml') return 'yaml (eemeli/yaml), YAML 1.2 core schema';
      if (edge.from === 'xml' || edge.to === 'xml') return 'fast-xml-parser (entity declarations refused)';
      if (edge.from === 'toml' || edge.to === 'toml') return 'smol-toml (TOML 1.0)';
      return 'Papa Parse';
    case 'qr-decode':
      return 'jsQR';
    default:
      return 'FileLynx';
  }
}

export const LOSS_TEXT: Record<ConversionEdge['loss'], string> = {
  lossless: 'Lossless',
  lossy: 'Lossy, adjustable',
  structural: 'Changes structure',
  inference: 'AI-generated',
};
