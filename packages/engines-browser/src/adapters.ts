/** Lazy adapter registry — each engine is a separate chunk, loaded on actual intent. */
import type { AdapterId } from '@filelynx/core';
import type { AdapterFn } from './types.js';

export async function loadAdapter(id: AdapterId): Promise<AdapterFn> {
  switch (id) {
    case 'raster':
      return (await import('./raster.js')).rasterAdapter;
    case 'svg-raster':
      return (await import('./svg.js')).svgRasterAdapter;
    case 'image-pdf':
      return (await import('./pdf.js')).imagePdfAdapter;
    case 'pdf-lib':
      return (await import('./pdf.js')).pdfLibAdapter;
    case 'pdf-render':
      return (await import('./pdfjs.js')).pdfRenderAdapter;
    case 'pdf-text':
      return (await import('./pdfjs.js')).pdfTextAdapter;
    case 'data':
      return (await import('./data.js')).dataAdapter;
    case 'sheet':
      return (await import('./sheet.js')).sheetAdapter;
    case 'docx':
      return (await import('./docx.js')).docxAdapter;
    case 'docx-pdf':
      return (await import('./docx-pdf/index.js')).docxPdfAdapter;
    case 'markup':
      return (await import('./markup.js')).markupAdapter;
    case 'vectorize':
      return (await import('./vectorize.js')).vectorizeAdapter;
    case 'font':
      return (await import('./fonts.js')).fontAdapter;
    case 'archive':
      return (await import('./archive.js')).archiveAdapter;
    case 'media':
      return (await import('./media.js')).mediaAdapter;
    case 'qr-decode':
      return (await import('./qr.js')).qrDecodeAdapter;
  }
}
