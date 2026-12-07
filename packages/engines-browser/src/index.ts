// Entry point kept deliberately light: heavy engines load lazily through the adapter
// registry. QR and PDF.js helpers used directly by UI views live behind subpath exports
// ('@filelynx/engines-browser/qr', '/pdfjs', '/bundle') so views can be code-split.
export * from './types.js';
export * from './runner.js';
export * from './capabilities.js';
