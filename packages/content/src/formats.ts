import type { FormatFacts } from './types.js';

/** Short, factual format notes used on convert pages and /formats/. */
export const FORMAT_FACTS: Record<string, FormatFacts> = {
  png: {
    summary: 'PNG is a lossless raster format with full alpha transparency, standard for screenshots, interface graphics, logos and anything with sharp edges or text.',
    goodFor: 'Exact pixels, transparency, screenshots and graphics with flat colour.',
    watchOut: 'Photographs saved as PNG are often several times larger than the same photo as JPG or WebP.',
  },
  jpeg: {
    summary: 'JPEG (JPG) is the lossy photo format nearly every camera, phone, website and app accepts.',
    goodFor: 'Photographs where small files and universal compatibility matter.',
    watchOut: 'No transparency, and every re-save at a lower quality discards a little more detail.',
  },
  webp: {
    summary: 'WebP is a modern web image format from Google that supports lossy and lossless compression and transparency.',
    goodFor: 'Web pages: usually smaller than JPG at similar visual quality, with optional transparency.',
    watchOut: 'Some older desktop software and print workflows still cannot open WebP.',
  },
  avif: {
    summary: 'AVIF stores images with the AV1 video codec, giving very small files for photos at good visual quality, with transparency and HDR support.',
    goodFor: 'The smallest photo files for modern browsers and apps.',
    watchOut: 'Encoding is slow compared with JPG or WebP, and support outside browsers is still uneven.',
  },
  gif: {
    summary: 'GIF is an old palette-based format limited to 256 colours per frame, still common for short animations.',
    goodFor: 'Simple animations and very simple graphics.',
    watchOut: 'Poor for photos (banding from the 256-colour limit); transparency is on/off only.',
  },
  bmp: {
    summary: 'BMP is an uncompressed Windows bitmap format.',
    goodFor: 'Legacy software that requires it.',
    watchOut: 'Files are very large because pixels are stored uncompressed.',
  },
  tiff: {
    summary: 'TIFF is a flexible container used for scans, print and archival images; it can hold several pages and many compression schemes.',
    goodFor: 'Scanning, print production and archiving.',
    watchOut: 'Browsers cannot display TIFF, and unusual TIFF variants are not readable everywhere.',
  },
  svg: {
    summary: 'SVG describes vector graphics as XML: shapes, paths and text that stay sharp at any size.',
    goodFor: 'Logos, icons and illustrations that need to scale.',
    watchOut: 'SVG can contain scripts and links to external files, so it must be treated as untrusted input.',
  },
  pdf: {
    summary: 'PDF is the standard format for fixed-layout documents: pages with text, vector graphics and images that look the same everywhere.',
    goodFor: 'Sharing and printing documents exactly as laid out.',
    watchOut: 'Scanned PDFs are pictures of pages; their text cannot be extracted without OCR.',
  },
  txt: {
    summary: 'Plain text with no formatting. FileLynx writes UTF-8.',
    goodFor: 'Searching, copying, quoting and feeding text into other tools.',
    watchOut: 'Layout, fonts, tables and images are not represented.',
  },
  csv: {
    summary: 'CSV stores a table as lines of comma-separated values; spreadsheets, databases and analytics tools all read it.',
    goodFor: 'Moving tabular data between spreadsheets, databases and scripts.',
    watchOut: 'There is no single CSV standard: delimiters, quoting and encodings vary, and values have no types.',
  },
  tsv: {
    summary: 'TSV is like CSV but separates columns with tab characters, which rarely appear inside values.',
    goodFor: 'Copy-paste between spreadsheets and command-line tools.',
    watchOut: 'Tabs inside values still need quoting, and some tools expect commas.',
  },
  json: {
    summary: 'JSON is the data format of web APIs and configuration: nested objects, arrays, strings, numbers, booleans and null.',
    goodFor: 'APIs, configuration and nested data.',
    watchOut: 'JSON numbers lose precision beyond about 15–17 significant digits in JavaScript-based tools.',
  },
  yaml: {
    summary: 'YAML is a human-friendly configuration language used by Docker Compose, Kubernetes, CI pipelines and many apps.',
    goodFor: 'Hand-edited configuration with comments.',
    watchOut: 'Indentation is significant, and anchors and custom tags can make files behave unexpectedly.',
  },
  ico: {
    summary: 'ICO is the Windows icon format. One file holds the same picture at several sizes, so Windows and browsers can pick the sharpest one.',
    goodFor: 'Website favicons and Windows application icons.',
    watchOut: 'Icons are square and at most 256 × 256 pixels; a wide logo gets padded.',
  },
  xml: {
    summary: 'XML is a markup format for structured data, used by feeds, office files, configuration and many business systems.',
    goodFor: 'Data exchange with systems that expect XML, documents with attributes and nested elements.',
    watchOut: 'XML text has no number or boolean type, and DOCTYPE declarations can be abused, so FileLynx refuses entity declarations.',
  },
  toml: {
    summary: 'TOML is a small, readable configuration format used by Rust (Cargo), Python (pyproject.toml), Hugo and others.',
    goodFor: 'Configuration files that people edit by hand.',
    watchOut: 'TOML has no null value, and tables must be objects; not every JSON document can become TOML.',
  },
  xlsx: {
    summary: 'XLSX is the Excel workbook format since 2007: a ZIP of XML parts holding sheets, formulas, styles and charts.',
    goodFor: 'Spreadsheets with several sheets, real number and date cells, and formulas.',
    watchOut: 'Converting to CSV or JSON keeps values, not formatting; formulas become their last computed results.',
  },
  xls: {
    summary: 'XLS is the older binary Excel format (Excel 97–2003). Many systems still export it.',
    goodFor: 'Opening exports from legacy software.',
    watchOut: 'It has row and column limits (65,536 × 256) and is less widely supported by modern tools than XLSX.',
  },
  ods: {
    summary: 'ODS is the OpenDocument spreadsheet format, native to LibreOffice Calc and an ISO standard.',
    goodFor: 'Open, vendor-neutral spreadsheets.',
    watchOut: 'Formatting does not always look identical in Excel.',
  },
  docx: {
    summary: 'DOCX is the Word document format since 2007: a ZIP of XML describing text, styles, tables, images and page layout.',
    goodFor: 'Documents that are edited and shared in Word or compatible apps.',
    watchOut: 'Its exact page layout depends on fonts and the app that renders it.',
  },
  md: {
    summary: 'Markdown is plain text with light formatting marks (# headings, *emphasis*, lists, tables) that converts cleanly to HTML.',
    goodFor: 'README files, documentation, notes and static websites.',
    watchOut: 'It cannot express colours, fonts or page layout.',
  },
  html: {
    summary: 'HTML is the language of web pages: structured text with headings, links, lists, tables and images.',
    goodFor: 'Publishing on the web and reading in any browser.',
    watchOut: 'Pages can contain scripts and styles; a converted document should be plain, self-contained HTML.',
  },
  ttf: {
    summary: 'TTF is a TrueType font: glyph outlines drawn with quadratic curves, plus metrics, kerning and names.',
    goodFor: 'Installing fonts on Windows, macOS and Linux.',
    watchOut: 'Uncompressed, so larger than web font formats.',
  },
  otf: {
    summary: 'OTF here means OpenType with PostScript (CFF) outlines, common for professional type families.',
    goodFor: 'Desktop publishing and design apps.',
    watchOut: 'It is not interchangeable with TTF without redrawing the outlines.',
  },
  woff: {
    summary: 'WOFF is a font compressed for the web; it wraps the same TrueType or CFF data a desktop font has.',
    goodFor: 'Fonts loaded by websites.',
    watchOut: 'Desktop apps generally cannot install WOFF files directly.',
  },
  zip: {
    summary: 'ZIP is the most widely used archive format, opened natively by Windows, macOS and most phones.',
    goodFor: 'Sending several files as one, everywhere.',
    watchOut: 'Old Windows tools write file names in a legacy code page; FileLynx detects that.',
  },
  tar: {
    summary: 'TAR bundles files with their folder structure, without compression; it is the standard on Linux and macOS.',
    goodFor: 'Packaging folders for Unix systems and backups.',
    watchOut: 'Uncompressed: usually paired with gzip as .tar.gz.',
  },
  tgz: {
    summary: 'TAR.GZ is a TAR archive compressed with gzip, common for software releases and Linux backups.',
    goodFor: 'Compact archives for Linux and macOS.',
    watchOut: 'Windows opens it only with recent versions or extra tools.',
  },
  '7z': {
    summary: '7Z is the 7-Zip archive format, known for strong LZMA compression.',
    goodFor: 'Small archives when everyone involved has 7-Zip.',
    watchOut: 'Not opened natively by every operating system.',
  },
  rar: {
    summary: 'RAR is a proprietary archive format from RARLAB (WinRAR), common for downloads.',
    goodFor: 'Opening files others have sent you.',
    watchOut: 'Only RARLAB tools can create RAR files; converting to ZIP makes them easy to open anywhere.',
  },
};
