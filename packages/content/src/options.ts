import type { CommonError, OptionDoc } from './types.js';

/** What each options schema lets the user control, as shown on public pages. Must match packages/core/src/options.ts. */
export const OPTION_DOCS: Record<string, OptionDoc[]> = {
  raster: [
    { name: 'Quality', detail: 'For JPG, WebP and AVIF output. Defaults to 85%; lower values give smaller files with more visible compression.' },
    { name: 'Resize', detail: 'Keep the original size, scale by a percentage, or fit inside a maximum width and height without changing the aspect ratio.' },
    { name: 'Target file size', detail: 'Best effort: FileLynx lowers quality first, then dimensions, until the file fits or it reports that it could not.' },
    { name: 'Rotate and flip', detail: 'Rotate in 90° steps and flip horizontally or vertically.' },
    { name: 'Background colour', detail: 'Used when transparent areas have to be flattened, for example when saving as JPG.' },
  ],
  'svg-raster': [
    { name: 'Width', detail: 'Output width in pixels, 16 to 8192 (default 1024). Height follows the SVG’s aspect ratio.' },
    { name: 'Background', detail: 'Transparent by default for PNG and WebP; pick a colour to fill behind the drawing.' },
    { name: 'Quality', detail: 'For JPG and WebP output.' },
  ],
  'image-pdf': [
    { name: 'Page size', detail: 'A4, US Letter, or each page sized to fit its image.' },
    { name: 'Orientation', detail: 'Match each image automatically, or force portrait or landscape.' },
    { name: 'Margin', detail: '0 to 50 mm around each image (default 10 mm).' },
  ],
  'pdf-render': [
    { name: 'Resolution', detail: '36 to 300 dpi (default 144). 300 dpi suits printing; 72–150 dpi suits screens.' },
    { name: 'Pages', detail: 'All pages, or a selection such as 1-3, 5.' },
    { name: 'Quality', detail: 'For JPG output.' },
  ],
  'pdf-text': [{ name: 'Page separators', detail: 'Mark where each page starts in the text output (on by default).' }],
  'csv-json': [
    { name: 'Header row', detail: 'On by default: the first row supplies the keys of each JSON object. Off: each row becomes an array.' },
    { name: 'Type detection', detail: 'Off by default so values such as 007 or 1e5 stay exactly as written. Turn it on to emit numbers and booleans.' },
    { name: 'Delimiter', detail: 'Detected automatically (comma, semicolon, tab or pipe), or set it explicitly.' },
  ],
  'json-csv': [
    { name: 'Spreadsheet-safe mode', detail: 'On by default: cells starting with =, +, - or @ get a leading apostrophe so Excel and Sheets do not run them as formulas.' },
    { name: 'Excel BOM', detail: 'Adds a UTF-8 byte-order mark so older Excel versions read accented characters correctly.' },
  ],
  'json-yaml': [{ name: 'Indent', detail: '2 to 8 spaces.' }],
  'yaml-json': [{ name: 'Indent', detail: '0 (minified) to 8 spaces.' }],
  'data-format': [
    { name: 'Mode', detail: 'Pretty-print with an indent of your choice, or minify.' },
    { name: 'Sort keys', detail: 'Sort object keys alphabetically at every level.' },
  ],
  'sheet-read': [
    { name: 'Sheet', detail: 'Which sheet to export (1 = the first). FileLynx tells you how many sheets the workbook has and their names.' },
    { name: 'First row is a header', detail: 'On by default: for JSON, the first row becomes the object keys.' },
    { name: 'Spreadsheet-safe export', detail: 'For CSV: cells starting with = + - @ get an apostrophe so another spreadsheet will not run them as formulas.' },
  ],
  'sheet-write': [
    { name: 'Sheet name', detail: 'Up to 31 characters, without \\ / ? * [ ] : (the rules Excel uses).' },
    { name: 'Store numbers and dates as values', detail: 'On by default: 12.5 becomes a number and 2024-01-15 a date. Text such as 007 always stays text.' },
  ],
  'docx-pdf': [{ name: 'No settings needed', detail: 'Page size, margins, fonts and spacing come from the document itself. Office fonts are drawn with open fonts of the same letter widths.' }],
  docx: [{ name: 'Keep images', detail: 'For HTML: embed the document’s images inside the HTML file (on by default). Markdown never includes images.' }],
  'md-html': [{ name: 'Complete web page', detail: 'On: a full HTML document with a title and simple, readable styling. Off: only the HTML fragment, for pasting into another page.' }],
  'html-md': [{ name: 'Heading style', detail: 'ATX headings (# Title) by default.' }],
  'xml-json': [
    { name: 'Keep attributes', detail: 'Attributes become keys starting with @; element text that sits next to attributes is stored under #text.' },
    { name: 'Pretty-print', detail: 'Indent the JSON for reading, or write it on one line.' },
  ],
  'json-xml': [{ name: 'Root element', detail: 'Name of the outer element when the JSON has no single top-level key (default: root).' }],
  'toml-json': [{ name: 'Indent', detail: '0 (one line) to 8 spaces.' }],
  'json-toml': [{ name: 'No settings needed', detail: 'Objects become tables and arrays of objects become arrays of tables automatically.' }],
  'csv-csv': [{ name: 'Spreadsheet-safe export', detail: 'Off by default. When on, cells starting with = + - @ get an apostrophe so spreadsheets will not run them as formulas.' }],
  'html-txt': [{ name: 'No settings needed', detail: 'Visible text is extracted in reading order; scripts and styles are ignored.' }],
  font: [{ name: 'No settings needed', detail: 'Repackaging is lossless. FileLynx detects whether the font has TrueType or CFF outlines and offers the matching output.' }],
  archive: [{ name: 'No settings needed', detail: 'Every file is repacked as it is. Already-compressed files (images, video, PDFs, archives) are stored without recompression.' }],
  vectorize: [
    { name: 'Style', detail: 'Illustration keeps flat colours, Photo smooths more and uses fewer shapes, Logo traces in black and white.' },
    { name: 'Detail', detail: '1 to 5. Lower ignores small specks and makes a lighter SVG; higher keeps small shapes and more colour steps.' },
  ],
};

/** Errors people actually hit, per family, with the fix. */
export type ErrorFamily = 'image' | 'svg' | 'pdf-render' | 'pdf-text' | 'image-pdf' | 'data' | 'sheet' | 'docx' | 'markup' | 'vectorize' | 'font' | 'archive';

export const COMMON_ERRORS: Record<ErrorFamily, CommonError[]> = {
  sheet: [
    { problem: '“This workbook is password-protected”', fix: 'Remove the password in Excel or LibreOffice (File → Info → Protect workbook), save, and try again.' },
    { problem: 'Formulas show old values', fix: 'FileLynx uses the results stored in the file. Open and save the workbook in your spreadsheet app so it recalculates, then convert again.' },
    { problem: 'Only one sheet was converted', fix: 'CSV and JSON hold one table. Pick the sheet number in the options, or convert each sheet in turn.' },
  ],
  docx: [
    { problem: '“This Word document could not be read”', fix: 'The file may be an old .doc (Word 97–2003) or damaged. Save it as .docx from Word or LibreOffice and try again.' },
    { problem: 'The layout looks different', fix: 'FileLynx converts the content and structure (headings, lists, tables), not the page layout. That is what makes the result clean HTML or Markdown.' },
  ],
  markup: [
    { problem: 'Some formatting is missing in Markdown', fix: 'Markdown has no colours, columns or font sizes. Headings, emphasis, lists, links, tables and code are kept.' },
    { problem: 'Scripts were removed', fix: 'Scripts, styles and forms are dropped on purpose: they are not content, and they are not safe to carry over.' },
  ],
  vectorize: [
    { problem: 'The SVG file is huge', fix: 'Photos produce thousands of shapes. Lower the detail, choose the Photo style, or keep photos as raster images.' },
    { problem: 'Small text turns into blobs', fix: 'Tracing works best on clean, high-contrast artwork. Start from the largest, sharpest version of the image you have.' },
  ],
  font: [
    { problem: '“This font has PostScript (CFF) outlines”', fix: 'A WOFF can contain either TrueType or CFF outlines. FileLynx unpacks it to the matching format: TTF or OTF.' },
    { problem: 'The font will not install', fix: 'Web fonts are sometimes subsets with only a few characters. Check the font’s licence too: some web licences do not allow desktop use.' },
  ],
  archive: [
    { problem: '“This archive is password-protected”', fix: 'Extract it with its password in another app first; FileLynx never guesses passwords.' },
    { problem: 'Some entries were skipped', fix: 'Links, device files and paths that would escape the archive (such as ../) are never copied, for safety. Regular files are always kept.' },
    { problem: 'Split archives (.part1.rar, .z01)', fix: 'Multi-part archives are not supported in the browser yet. Combine them with the app that created them.' },
  ],
  image: [
    { problem: '“The image could not be decoded”', fix: 'The file is damaged or uses a variant the browser cannot read. Re-export it from the app that made it, or download it again.' },
    { problem: 'The file is renamed, not converted', fix: 'FileLynx reads the real format from the file’s bytes. If a .jpg is really a PNG, it says so and converts from the real format.' },
    { problem: 'Image too large', fix: 'In-browser limits are 25 MB and 40 megapixels on desktop (10 MB / 16 MP on phones). Resize the image first or use a desktop app.' },
  ],
  svg: [
    { problem: 'Text renders in a different font', fix: 'External and web fonts are not loaded for safety. Convert text to outlines in your design tool before exporting the SVG.' },
    { problem: 'Embedded images are missing', fix: 'Images linked from other servers are removed. Embed them in the SVG as data instead.' },
  ],
  'pdf-render': [
    { problem: '“This PDF is password-protected”', fix: 'Remove the password in the app that created the PDF (or with your PDF reader’s print-to-PDF), then try again.' },
    { problem: 'Page too large to render', fix: 'Very large pages are capped at 40 megapixels per page. Lower the resolution.' },
  ],
  'pdf-text': [
    { problem: '“No text found”', fix: 'The PDF is probably a scan, so its pages are pictures. OCR is not available in FileLynx yet.' },
    { problem: 'Columns or tables come out jumbled', fix: 'PDFs store text as positioned fragments, not paragraphs. Complex layouts may need manual clean-up.' },
  ],
  'image-pdf': [{ problem: 'An image is skipped', fix: 'Only image files are accepted. HEIC photos work only in browsers that can open HEIC (currently Safari).' }],
  data: [
    { problem: '“The JSON is not valid”', fix: 'FileLynx reports the position of the syntax error. A common cause is a trailing comma or a single-quoted string.' },
    { problem: 'Accented characters look wrong in Excel', fix: 'Turn on the Excel BOM option when exporting CSV, or import the file with UTF-8 encoding.' },
    { problem: 'Large numbers changed', fix: 'Integers above 9,007,199,254,740,991 cannot be represented exactly; FileLynx warns you when it detects them.' },
  ],
};
