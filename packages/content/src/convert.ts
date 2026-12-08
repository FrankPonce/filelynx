import type { ConvertCopy } from './types.js';
import { MORE_COPY } from './convert-more.js';

/**
 * Hand-written copy per converter page, keyed by the edge's seoSlug.
 * Keep every statement true for the current engine; tests check the edge is published.
 */
export const CONVERT_COPY: Record<string, ConvertCopy> = {
  'png-to-jpg': {
    edgeId: 'convert.png.jpeg',
    description: 'Convert PNG to JPG in your browser. Choose the quality and the colour behind transparent areas. Files are not uploaded.',
    intent: 'Use this when a PNG — often a screenshot or an exported photo — is too large to email or upload, or when a form only accepts JPG.',
    notes: [
      'JPG has no transparency. Transparent pixels are filled with the background colour you pick (white by default), and FileLynx warns you when the PNG actually used transparency.',
      'Photos saved as PNG usually shrink a lot as JPG. Screenshots with text can show soft edges around letters; keep those as PNG or use a high quality setting.',
      'Metadata is removed and the image is saved in sRGB.',
    ],
    faq: [
      { q: 'What quality should I use?', a: 'The default of 85% is a good balance for photos. Go to 90–95% for screenshots or images with fine text; go lower only if file size matters more than detail.' },
      { q: 'Can I convert several PNGs at once?', a: 'Yes. Add up to 20 files on desktop, set JPG as the target for all of them, and download the results individually or as one ZIP.' },
      { q: 'Will my PNG be uploaded?', a: 'No. The conversion runs in a worker inside your browser tab. The PNG never leaves your device.' },
    ],
    related: ['jpg-to-png', 'png-to-webp', 'png-to-avif'],
  },
  'jpg-to-png': {
    edgeId: 'convert.jpeg.png',
    description: 'Convert JPG to PNG on your device. The result is lossless from here on and keeps the photo’s orientation. Nothing is uploaded.',
    intent: 'Use this when an editor, slide template or upload form asks for PNG, or when you want to edit an image repeatedly without adding new compression each time you save.',
    notes: [
      'Converting to PNG does not restore detail the JPG already lost; it stops further loss.',
      'The PNG is usually several times larger than the JPG, because PNG stores every pixel exactly.',
      'Phone photos are rotated using their EXIF orientation before saving, so the PNG looks the way the photo did in your gallery. The EXIF data itself is removed.',
    ],
    faq: [
      { q: 'Why is the PNG so much bigger?', a: 'JPG discards detail to save space; PNG keeps every pixel. A 2 MB photo can become a 10–20 MB PNG. If you only need a smaller file, use WebP or AVIF instead.' },
      { q: 'Does the PNG get a transparent background?', a: 'No. A JPG has no transparency to begin with, so the PNG is fully opaque.' },
    ],
    related: ['png-to-jpg', 'jpg-to-webp', 'jpg-to-pdf'],
  },
  'png-to-webp': {
    edgeId: 'convert.png.webp',
    description: 'Convert PNG to WebP in your browser and keep transparency. Smaller images for websites, with adjustable quality. No upload.',
    intent: 'Use this to make images for a website lighter without giving up transparency.',
    notes: [
      'WebP keeps the alpha channel, so logos and cut-outs stay transparent.',
      'Quality applies lossy WebP compression. For graphics with flat colour and text, use a high quality setting to keep edges crisp.',
      'If your browser cannot encode WebP natively, FileLynx uses a bundled WebP encoder (libwebp compiled to WebAssembly), still on your device.',
    ],
    faq: [
      { q: 'How much smaller will it be?', a: 'It depends on the image. Photos often shrink substantially; small flat graphics sometimes barely change. FileLynx shows the exact output size so you can compare.' },
      { q: 'Do all browsers show WebP?', a: 'All current major browsers do. Some older desktop apps and print services still do not, so keep the PNG if you need those.' },
    ],
    related: ['webp-to-png', 'png-to-avif', 'png-to-jpg'],
  },
  'webp-to-png': {
    edgeId: 'convert.webp.png',
    description: 'Convert WebP to PNG on your device for apps that do not open WebP. Transparency is kept. Files never leave your browser.',
    intent: 'Use this when an image saved from a website is a WebP and your editor, slide software or upload form will not accept it.',
    notes: [
      'Transparency is preserved.',
      'Animated WebP: only the first frame is exported, and FileLynx tells you when a file was animated.',
      'PNG is lossless, so the file will usually be larger than the WebP.',
    ],
    faq: [
      { q: 'Why does a downloaded image end in .webp?', a: 'Many websites serve WebP because it is smaller. Converting to PNG gives you a file every image editor can open.' },
      { q: 'Is the quality reduced?', a: 'No further loss is added: PNG stores the decoded pixels exactly.' },
    ],
    related: ['webp-to-jpg', 'png-to-webp', 'avif-to-png'],
  },
  'webp-to-jpg': {
    edgeId: 'convert.webp.jpeg',
    description: 'Convert WebP to JPG in your browser for maximum compatibility. Pick the quality and background colour. No upload, no account.',
    intent: 'Use this when you need a photo from the web in the format that every device, printer and form accepts.',
    notes: [
      'Transparent areas in the WebP are filled with the background colour you choose.',
      'Both formats are lossy, so use a quality of 85% or higher to avoid stacking visible compression.',
    ],
    faq: [
      { q: 'Should I pick JPG or PNG?', a: 'JPG for photos where a small file matters; PNG for graphics, screenshots or anything that needs transparency.' },
      { q: 'Can I convert WebP to JPG on a phone?', a: 'Yes. The workspace works in mobile browsers, with lower size limits (10 MB and 16 megapixels per image).' },
    ],
    related: ['webp-to-png', 'jpg-to-webp', 'avif-to-jpg'],
  },
  'jpg-to-webp': {
    edgeId: 'convert.jpeg.webp',
    description: 'Convert JPG photos to WebP in your browser for faster web pages. Adjustable quality, optional resize and target size. No upload.',
    intent: 'Use this to make photos for a website or online shop smaller, often with no visible difference.',
    notes: [
      'Resize and target-size options let you prepare web-ready images in one step, for example 1600 pixels wide and under 200 KB.',
      'Orientation from the phone’s EXIF data is applied; other metadata, including GPS location, is removed.',
    ],
    faq: [
      { q: 'Does converting to WebP remove location data?', a: 'Yes. Re-encoding drops EXIF metadata, including GPS coordinates.' },
      { q: 'Is WebP better than AVIF?', a: 'AVIF is usually smaller at similar quality but encodes more slowly and is supported by fewer non-browser apps. WebP is the safer default for websites today.' },
    ],
    related: ['webp-to-jpg', 'jpg-to-avif', 'png-to-webp'],
  },
  'avif-to-jpg': {
    edgeId: 'convert.avif.jpeg',
    description: 'Convert AVIF images to JPG on your device so they open in any app. AVIF decoding falls back to a bundled decoder when needed.',
    intent: 'Use this when you have an AVIF image — saved from a website or exported by a camera app — and need something older software understands.',
    notes: [
      'If your browser cannot decode AVIF, FileLynx uses a bundled decoder (libavif/dav1d compiled to WebAssembly), still locally.',
      'HDR and wide-gamut AVIF images are converted to standard-range sRGB, so highlights may look flatter.',
      'Transparency is flattened onto the background colour you pick.',
    ],
    faq: [
      { q: 'Why can’t my photo app open AVIF?', a: 'AVIF is newer than JPG and many desktop apps still do not support it. JPG works everywhere.' },
      { q: 'Will the JPG be bigger?', a: 'Usually yes: AVIF compresses photos more efficiently than JPG.' },
    ],
    related: ['avif-to-png', 'jpg-to-avif', 'webp-to-jpg'],
  },
  'avif-to-png': {
    edgeId: 'convert.avif.png',
    description: 'Convert AVIF to PNG in your browser with transparency intact. Lossless output for editing. Nothing is uploaded.',
    intent: 'Use this when you want to edit an AVIF image without adding more compression, or need transparency in a widely supported format.',
    notes: [
      'Transparency is preserved.',
      'HDR content is mapped to standard-range sRGB.',
      'The PNG will be much larger than the AVIF; that is expected for lossless storage.',
    ],
    faq: [{ q: 'Is AVIF to PNG lossless?', a: 'The PNG stores the decoded AVIF pixels exactly. Detail AVIF compression already removed cannot be recovered.' }],
    related: ['avif-to-jpg', 'png-to-avif', 'webp-to-png'],
  },
  'png-to-avif': {
    edgeId: 'convert.png.avif',
    description: 'Convert PNG to AVIF on your device for very small web images with transparency. Encoding runs locally in a worker.',
    intent: 'Use this when page weight matters most and your audience uses modern browsers.',
    notes: [
      'AVIF keeps transparency.',
      'Encoding AVIF is CPU-intensive: expect a few seconds for large images, longer on phones. The page stays responsive because encoding runs in a background worker.',
      'Very low quality settings can blur fine text and thin lines; check the result before replacing your originals.',
    ],
    faq: [
      { q: 'Why does AVIF take longer than JPG?', a: 'AVIF uses the AV1 video codec’s intra-frame compression, which searches harder for savings. FileLynx uses a balanced speed setting.' },
      { q: 'Where can I use AVIF?', a: 'Current versions of Chrome, Edge, Firefox and Safari display AVIF. Check other apps before relying on it.' },
    ],
    related: ['avif-to-png', 'png-to-webp', 'jpg-to-avif'],
  },
  'jpg-to-avif': {
    edgeId: 'convert.jpeg.avif',
    description: 'Convert JPG to AVIF in your browser for much smaller photos at similar visual quality. Resize and target size included.',
    intent: 'Use this to cut the size of photo-heavy pages, portfolios or shops that target modern browsers.',
    notes: [
      'AVIF often needs a lower quality number than JPG for the same look; compare the output size and preview before deciding.',
      'EXIF orientation is applied and metadata (including GPS) is removed.',
      'Encoding is slower than JPG or WebP and runs in a background worker.',
    ],
    faq: [{ q: 'Is AVIF always smaller than WebP?', a: 'Usually, for photos. For small graphics the difference can be negligible. FileLynx shows the exact size of each result.' }],
    related: ['avif-to-jpg', 'jpg-to-webp', 'png-to-avif'],
  },
  'svg-to-png': {
    edgeId: 'convert.svg.png',
    description: 'Convert SVG to PNG at any width up to 8192 px, with a transparent or solid background. SVG scripts and external links are removed first.',
    intent: 'Use this when you need a logo or icon as a regular image — for a document, a social profile or an app that does not accept SVG.',
    notes: [
      'Choose the output width; height follows the SVG’s aspect ratio. For crisp results on high-density screens, export at two or three times the display size.',
      'Before rendering, FileLynx removes scripts, event handlers, embedded HTML and references to external files or fonts. It tells you when something was removed.',
      'Text in the SVG uses fonts available in your browser; web fonts referenced by the SVG are not fetched.',
    ],
    faq: [
      { q: 'Why does my text look different?', a: 'External fonts are not loaded for privacy and safety. Convert text to outlines in your design tool, or embed the font, before exporting the SVG.' },
      { q: 'Is the background transparent?', a: 'Yes by default. Pick a background colour if the destination does not handle transparency.' },
    ],
    related: ['png-to-webp', 'png-to-jpg', 'png-to-avif'],
  },
  'tiff-to-jpg': {
    edgeId: 'convert.tiff.jpeg',
    description: 'Convert TIFF scans and photos to JPG in your browser. Common TIFF compressions supported; multi-page files export the first page.',
    intent: 'Use this to share scans or archival images that browsers, phones and email clients cannot display.',
    notes: [
      'FileLynx reads common TIFF variants (uncompressed, LZW, PackBits, Deflate and others supported by the UTIF decoder). Unusual variants fail with a clear message instead of a broken image.',
      'Multi-page TIFFs: only the first page is converted, and FileLynx tells you how many pages were skipped.',
      'TIFFs larger than the 25 MB / 40-megapixel desktop limit need resizing in a desktop app first.',
    ],
    faq: [
      { q: 'Can I convert every page of a multi-page TIFF?', a: 'Not yet. Only the first page is exported, and the workspace shows a warning when more pages exist.' },
      { q: 'What happens to 16-bit or CMYK TIFFs?', a: 'They are converted to 8-bit sRGB if the decoder supports the variant; colours from CMYK files may shift because no colour profile is applied.' },
    ],
    related: ['jpg-to-png', 'jpg-to-pdf', 'png-to-jpg'],
  },
  'jpg-to-pdf': {
    edgeId: 'image.to-pdf',
    description: 'Combine JPG, PNG and other images into one PDF, one image per page, in the order you choose. JPG and PNG are embedded without re-compression.',
    intent: 'Use this to turn photos of receipts, scanned pages or a set of images into a single document you can send or print.',
    notes: [
      'Drag to reorder pages before creating the PDF.',
      'JPG and PNG files are placed in the PDF as they are, so there is no extra quality loss. JPGs that need EXIF rotation, CMYK JPGs and other formats (WebP, AVIF, GIF, BMP, TIFF) are converted losslessly to PNG first.',
      'Page size can be A4, US Letter or fitted to each image, with an adjustable margin.',
    ],
    faq: [
      { q: 'Does it work with PNG too?', a: 'Yes, and with WebP, AVIF, GIF, BMP and TIFF. The page is called JPG to PDF because that is what most people search for.' },
      { q: 'Is the text in my scans searchable?', a: 'No. Images are placed as pictures; making them searchable needs OCR, which FileLynx does not offer yet.' },
      { q: 'How many images can I combine?', a: 'Up to 20 files per batch on desktop and 10 on phones, within the 50 MB PDF limit.' },
    ],
    related: ['pdf-to-jpg', 'jpg-to-png', 'tiff-to-jpg'],
  },
  'pdf-to-jpg': {
    edgeId: 'convert.pdf.jpeg',
    description: 'Turn PDF pages into JPG images at 36–300 dpi, for all pages or a selection. Rendered with PDF.js in your browser; nothing is uploaded.',
    intent: 'Use this to share a page as a picture, post a slide on social media, or insert a page into software that only accepts images.',
    notes: [
      'Each selected page becomes its own JPG. Download them one by one or as a ZIP.',
      '144 dpi (the default) is sharp on screens; use 300 dpi for printing. Higher resolutions produce larger files and take longer.',
      'Pages become pictures: text is no longer selectable and links stop working.',
      'PDF JavaScript and XFA forms are never run, and nothing is fetched from the network while rendering.',
    ],
    faq: [
      { q: 'Can I convert only some pages?', a: 'Yes. Enter pages such as 1-3, 7 in the Pages field.' },
      { q: 'What about password-protected PDFs?', a: 'Encrypted PDFs are detected and refused with an explanation. Remove the password first in the app that created the file.' },
      { q: 'JPG or PNG?', a: 'JPG for photos and pages with images; PNG for crisp text, diagrams and transparency-free exact pixels.' },
    ],
    related: ['pdf-to-png', 'pdf-to-text', 'jpg-to-pdf'],
  },
  'pdf-to-png': {
    edgeId: 'convert.pdf.png',
    description: 'Render PDF pages to lossless PNG images at the resolution you choose. Sharp text and diagrams, processed locally in your browser.',
    intent: 'Use this when you need page images with crisp text and line art — for documentation, slides or design reviews.',
    notes: [
      'PNG keeps text edges and diagrams sharp, at the cost of larger files than JPG.',
      'Pages are rendered on a white background.',
      'Each page is capped at 40 megapixels; lower the dpi for very large pages such as posters.',
    ],
    faq: [{ q: 'Why are my PNGs large?', a: 'PNG is lossless. If size matters more than perfect edges, choose JPG or a lower resolution.' }],
    related: ['pdf-to-jpg', 'pdf-to-text', 'png-to-webp'],
  },
  'pdf-to-text': {
    edgeId: 'convert.pdf.txt',
    description: 'Extract the text layer of a PDF as plain UTF-8 text, with optional page markers. Scanned PDFs are detected honestly. Runs locally.',
    intent: 'Use this to copy, search, quote or analyse the text of a PDF without retyping it.',
    notes: [
      'FileLynx extracts text that is stored as text in the PDF. Most PDFs exported from Word, Google Docs or a browser have it.',
      'Scanned PDFs are images of pages. FileLynx reports “no text found” instead of returning an empty file. OCR is not available yet.',
      'Layout is approximate: columns, tables and footnotes may be interleaved.',
    ],
    faq: [
      { q: 'Why is the output empty or “no text found”?', a: 'The PDF contains pictures of text (a scan or a photo). Text recognition (OCR) is needed and is planned but not available.' },
      { q: 'Does it keep formatting?', a: 'No. Output is plain text. Fonts, bold, tables and images are not represented.' },
    ],
    related: ['pdf-to-markdown', 'pdf-to-jpg', 'pdf-to-png'],
  },
  'pdf-to-markdown': {
    edgeId: 'convert.pdf.md',
    description: 'Convert PDF to Markdown in your browser: headings, lists and paragraphs are rebuilt from the text layer. Free, no signup, nothing uploaded.',
    intent: 'Use this to move a PDF into a notes app, a wiki, GitHub or an AI prompt as clean, structured text.',
    notes: [
      'Headings are detected from type that is clearly larger than the body text, up to three levels.',
      'Lines starting with •, – or a number become Markdown lists. Words hyphenated across lines are joined again.',
      'Bold, italics, tables and multi-column layouts are not reconstructed. Scanned PDFs report “no text found”: OCR is not available yet.',
    ],
    faq: [
      { q: 'How is this different from PDF to text?', a: 'PDF to text keeps the raw lines. PDF to Markdown rebuilds headings, lists and paragraphs so the result reads as a document.' },
      { q: 'Is my PDF uploaded?', a: 'No. The PDF is read by pdf.js inside your browser tab.' },
    ],
    related: ['pdf-to-text', 'docx-to-markdown', 'markdown-to-html'],
  },
  'csv-to-json': {
    edgeId: 'convert.csv.json',
    description: 'Convert CSV to JSON in your browser: header rows become keys, delimiters are detected, Unicode and multi-line cells are handled.',
    intent: 'Use this to turn a spreadsheet export into data an API, script or web app can use.',
    notes: [
      'The delimiter (comma, semicolon, tab or pipe) is detected automatically; a UTF-8 byte-order mark from Excel is removed.',
      'Values stay as text by default so codes like 007 or ZIP codes keep their leading zeros. Turn on type detection to get numbers and booleans.',
      'Quoted cells with commas, quotes and line breaks are parsed correctly. Files in Windows-1252 encoding are detected and decoded.',
    ],
    faq: [
      { q: 'What if my CSV has no header row?', a: 'Turn off “Header row” and each row becomes an array of values.' },
      { q: 'How large a CSV can I convert?', a: 'Up to 25 MB and 500,000 rows on desktop (8 MB / 150,000 rows on phones).' },
    ],
    related: ['json-to-csv', 'yaml-to-json', 'json-to-yaml'],
  },
  'json-to-csv': {
    edgeId: 'convert.json.csv',
    description: 'Convert a JSON array to CSV for Excel or Google Sheets. Nested objects become dotted columns, with formula-injection protection on by default.',
    intent: 'Use this to open API data or exports in a spreadsheet.',
    notes: [
      'The input should be an array of objects. Nested objects are flattened into columns such as address.city; arrays are written as JSON text in a single cell.',
      'Spreadsheet-safe mode (on by default) prefixes cells that start with =, +, - or @, so a malicious value cannot run as a formula when the CSV is opened. Turn it off when you need raw values.',
      'Turn on the Excel BOM option if accented characters appear garbled in older Excel versions.',
    ],
    faq: [
      { q: 'Why do some cells start with an apostrophe?', a: 'That is spreadsheet-safe mode protecting against CSV formula injection. Spreadsheets hide the apostrophe and show the text as written.' },
      { q: 'What happens to very large numbers?', a: 'Integers beyond 2^53 lose precision when parsed; FileLynx warns you when it sees them.' },
    ],
    related: ['csv-to-json', 'json-to-yaml', 'yaml-to-json'],
  },
  'yaml-to-json': {
    edgeId: 'convert.yaml.json',
    description: 'Convert YAML to JSON safely in your browser. Anchors and merge keys are expanded, custom tags rejected and alias bombs blocked.',
    intent: 'Use this to feed configuration files (Compose, Kubernetes, CI) into tools and APIs that expect JSON, or to check what a YAML file really contains.',
    notes: [
      'Anchors, aliases and << merge keys are expanded into plain values, so the JSON shows the configuration as programs see it.',
      'Comments cannot exist in JSON and are dropped, with a warning.',
      'For safety FileLynx uses the YAML 1.2 core schema: custom tags such as !!python/object are rejected and alias expansion is capped to stop “billion laughs” files.',
      'A file with several documents separated by --- becomes a JSON array.',
    ],
    faq: [
      { q: 'Why was my file rejected for a custom tag?', a: 'Tags like !!python/object or !Ref are application-specific instructions. FileLynx does not execute or guess them; remove or replace them first.' },
      { q: 'Are yes/no converted to booleans?', a: 'No. Under YAML 1.2 only true and false are booleans; yes and no stay as strings.' },
    ],
    related: ['json-to-yaml', 'json-to-csv', 'csv-to-json'],
  },
  'json-to-yaml': {
    edgeId: 'convert.json.yaml',
    description: 'Convert JSON to clean, readable YAML on your device. Key order and all values are preserved. Choose the indentation.',
    intent: 'Use this to write configuration by hand in YAML when your data starts out as JSON.',
    notes: [
      'All JSON values and types carry over; key order is kept.',
      'Strings that would otherwise read back as numbers, booleans or null — such as "1.0", "true" or "null" — are quoted automatically.',
      'Large integers beyond JavaScript’s safe range are flagged.',
    ],
    faq: [{ q: 'Is the conversion reversible?', a: 'Yes. Converting the YAML back to JSON gives the same data (formatting aside).' }],
    related: ['yaml-to-json', 'json-to-csv', 'csv-to-json'],
  },
  ...MORE_COPY,
};
