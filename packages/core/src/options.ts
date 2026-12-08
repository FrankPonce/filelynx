/** Option schemas per edge (`optionsSchemaId`). Defaults are applied by parsing. */
import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #ffffff');

export const RasterOptionsSchema = z.object({
  quality: z.number().min(0.05).max(1).default(0.85),
  background: hexColor.default('#ffffff'),
  resize: z.enum(['none', 'percent', 'fit']).default('none'),
  percent: z.number().min(1).max(400).default(100),
  maxWidth: z.number().int().min(1).max(16384).optional(),
  maxHeight: z.number().int().min(1).max(16384).optional(),
  rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  flipH: z.boolean().default(false),
  flipV: z.boolean().default(false),
  /** Compress to a target size: iterative quality/dimension search, best effort. */
  targetBytes: z.number().int().min(1024).max(50 * 1024 * 1024).optional(),
});
export type RasterOptions = z.infer<typeof RasterOptionsSchema>;

export const SvgRasterOptionsSchema = z.object({
  width: z.number().int().min(16).max(8192).default(1024),
  background: z.union([hexColor, z.literal('transparent')]).default('transparent'),
  quality: z.number().min(0.05).max(1).default(0.9),
});
export type SvgRasterOptions = z.infer<typeof SvgRasterOptionsSchema>;

export const ImagePdfOptionsSchema = z.object({
  pageSize: z.enum(['fit', 'a4', 'letter']).default('a4'),
  orientation: z.enum(['auto', 'portrait', 'landscape']).default('auto'),
  marginMm: z.number().min(0).max(50).default(10),
});
export type ImagePdfOptions = z.infer<typeof ImagePdfOptionsSchema>;

export const PdfMergeOptionsSchema = z.object({});
export const PdfSplitOptionsSchema = z.object({
  mode: z.enum(['every-page', 'ranges']).default('every-page'),
  ranges: z.string().max(2000).default(''),
});
export type PdfSplitOptions = z.infer<typeof PdfSplitOptionsSchema>;
export const PdfPagesOptionsSchema = z.object({ pages: z.string().max(2000).default('all') });
export const PdfRotateOptionsSchema = z.object({
  angle: z.union([z.literal(90), z.literal(180), z.literal(270)]).default(90),
  pages: z.string().max(2000).default('all'),
});
export const PdfCompressOptionsSchema = z.object({
  /** balanced ≈ 150 dpi / q 0.75, strong ≈ 110 dpi / q 0.6, extreme ≈ 72 dpi / q 0.45 for embedded photos. */
  level: z.enum(['balanced', 'strong', 'extreme']).default('balanced'),
});
export const PdfWatermarkOptionsSchema = z.object({
  text: z.string().trim().min(1).max(120),
  size: z.number().int().min(8).max(200).default(56),
  opacity: z.number().min(0.05).max(1).default(0.18),
  angle: z.number().int().min(-90).max(90).default(45),
  layout: z.enum(['center', 'tile']).default('center'),
  color: hexColor.default('#000000'),
  pages: z.string().max(2000).default('all'),
});
const metaField = z.string().max(1000);
export const PdfMetadataOptionsSchema = z.object({
  /** Remove every document-information field and the XMP metadata stream. Ignores the fields below. */
  clearAll: z.boolean().default(false),
  title: metaField.default(''),
  author: metaField.default(''),
  subject: metaField.default(''),
  keywords: metaField.default(''),
  creator: metaField.default(''),
  producer: metaField.default(''),
});
export const PdfSignPlacementSchema = z.object({
  /** 1-based page number. */
  page: z.number().int().min(1),
  /** Top-left corner of the signature, as a fraction of the page (0–1, from the top-left). */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** Width as a fraction of the page width. */
  width: z.number().min(0.02).max(1),
});
export const PdfSignOptionsSchema = z.object({
  /** The signature as a PNG data URL (transparent background), at most ~2 MB. */
  image: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(2_800_000),
  placements: z.array(PdfSignPlacementSchema).min(1).max(200),
});
export const PdfPageNumbersOptionsSchema = z.object({
  position: z.enum(['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left']).default('bottom-center'),
  format: z.enum(['n', 'n-of-total', 'page-n', 'page-n-of-total']).default('n'),
  start: z.number().int().min(0).max(100_000).default(1),
  size: z.number().int().min(6).max(48).default(11),
  marginMm: z.number().min(2).max(40).default(10),
  /** Leave the first page unnumbered (cover pages); numbering still counts it. */
  skipFirst: z.boolean().default(false),
  pages: z.string().max(2000).default('all'),
});
export type PdfPageNumbersOptions = z.infer<typeof PdfPageNumbersOptionsSchema>;
export const PdfCropOptionsSchema = z.object({
  /** Millimetres to remove from each side, as the page is displayed. */
  top: z.number().min(0).max(500).default(0),
  right: z.number().min(0).max(500).default(0),
  bottom: z.number().min(0).max(500).default(0),
  left: z.number().min(0).max(500).default(0),
  pages: z.string().max(2000).default('all'),
});
export type PdfCropOptions = z.infer<typeof PdfCropOptionsSchema>;
export type PdfWatermarkOptions = z.infer<typeof PdfWatermarkOptionsSchema>;
export type PdfMetadataOptions = z.infer<typeof PdfMetadataOptionsSchema>;
export type PdfSignOptions = z.infer<typeof PdfSignOptionsSchema>;
export const MediaOptionsSchema = z
  .object({
    /** Seconds from the start; 0 keeps the beginning. */
    trimStart: z.number().min(0).max(86_400).default(0),
    /** Seconds; 0 keeps everything up to the end. */
    trimEnd: z.number().min(0).max(86_400).default(0),
    /** Encoder quality when re-encoding (Mediabunny's QUALITY_HIGH/MEDIUM/LOW). */
    quality: z.enum(['high', 'medium', 'low']).default('high'),
    /** Largest output height in pixels for video; 0 keeps the original size. */
    maxHeight: z.union([z.literal(0), z.literal(2160), z.literal(1440), z.literal(1080), z.literal(720), z.literal(480), z.literal(360)]).default(0),
    removeAudio: z.boolean().default(false),
  })
  .refine((o) => !o.trimEnd || o.trimEnd > o.trimStart, { message: 'The end time must be after the start time.', path: ['trimEnd'] });
export type MediaOptions = z.infer<typeof MediaOptionsSchema>;
export const PdfRenderOptionsSchema = z.object({
  dpi: z.number().int().min(36).max(300).default(144),
  pages: z.string().max(2000).default('all'),
  background: hexColor.default('#ffffff'),
  quality: z.number().min(0.05).max(1).default(0.9),
});
export type PdfRenderOptions = z.infer<typeof PdfRenderOptionsSchema>;
export const PdfTextOptionsSchema = z.object({ pageSeparators: z.boolean().default(true) });

export const CsvJsonOptionsSchema = z.object({
  header: z.boolean().default(true),
  dynamicTyping: z.boolean().default(false),
  delimiter: z.enum(['auto', ',', ';', '\t', '|']).default('auto'),
  pretty: z.boolean().default(true),
});
export const JsonCsvOptionsSchema = z.object({
  safeMode: z.boolean().default(true),
  bom: z.boolean().default(false),
});
export const CsvCsvOptionsSchema = z.object({ safeMode: z.boolean().default(false) });
export const JsonYamlOptionsSchema = z.object({ indent: z.number().int().min(2).max(8).default(2) });
export const YamlJsonOptionsSchema = z.object({ indent: z.number().int().min(0).max(8).default(2) });
export const DataFormatOptionsSchema = z.object({
  mode: z.enum(['pretty', 'minify']).default('pretty'),
  indent: z.number().int().min(1).max(8).default(2),
  sortKeys: z.boolean().default(false),
});
export const QrDecodeOptionsSchema = z.object({});

export const XmlJsonOptionsSchema = z.object({
  attributes: z.boolean().default(true),
  pretty: z.boolean().default(true),
});
export const JsonXmlOptionsSchema = z.object({
  rootName: z.string().regex(/^[A-Za-z_][\w.-]*$/, 'Use a valid XML element name').max(64).default('root'),
  pretty: z.boolean().default(true),
});
export const TomlJsonOptionsSchema = z.object({ indent: z.number().int().min(0).max(8).default(2) });
export const JsonTomlOptionsSchema = z.object({});

/** Reading a workbook: which sheet (1-based) and how dates are written. */
export const SheetReadOptionsSchema = z.object({
  sheet: z.number().int().min(1).max(1000).default(1),
  header: z.boolean().default(true),
  safeMode: z.boolean().default(true),
});
export const SheetWriteOptionsSchema = z.object({
  sheetName: z.string().min(1).max(31).regex(/^[^\\/?*[\]:]+$/, 'Sheet names cannot contain \\ / ? * [ ] :').default('Sheet1'),
  detectTypes: z.boolean().default(true),
});
export const DocxOptionsSchema = z.object({ images: z.enum(['embed', 'drop']).default('embed') });
export const DocxPdfOptionsSchema = z.object({});
export const MdHtmlOptionsSchema = z.object({ fullDocument: z.boolean().default(true) });
export const HtmlMdOptionsSchema = z.object({ headingStyle: z.enum(['atx', 'setext']).default('atx') });
export const HtmlTxtOptionsSchema = z.object({});
export const VectorizeOptionsSchema = z.object({
  preset: z.enum(['illustration', 'photo', 'logo']).default('illustration'),
  detail: z.number().int().min(1).max(5).default(3),
});
export type VectorizeOptions = z.infer<typeof VectorizeOptionsSchema>;
export const FontOptionsSchema = z.object({});
export const ArchiveOptionsSchema = z.object({});

export const OPTION_SCHEMAS = {
  raster: RasterOptionsSchema,
  'svg-raster': SvgRasterOptionsSchema,
  'image-pdf': ImagePdfOptionsSchema,
  'pdf-merge': PdfMergeOptionsSchema,
  'pdf-split': PdfSplitOptionsSchema,
  'pdf-pages': PdfPagesOptionsSchema,
  'pdf-rotate': PdfRotateOptionsSchema,
  'pdf-compress': PdfCompressOptionsSchema,
  media: MediaOptionsSchema,
  'pdf-page-numbers': PdfPageNumbersOptionsSchema,
  'pdf-crop': PdfCropOptionsSchema,
  'pdf-watermark': PdfWatermarkOptionsSchema,
  'pdf-metadata': PdfMetadataOptionsSchema,
  'pdf-sign': PdfSignOptionsSchema,
  'pdf-render': PdfRenderOptionsSchema,
  'pdf-text': PdfTextOptionsSchema,
  'csv-json': CsvJsonOptionsSchema,
  'json-csv': JsonCsvOptionsSchema,
  'csv-csv': CsvCsvOptionsSchema,
  'json-yaml': JsonYamlOptionsSchema,
  'yaml-json': YamlJsonOptionsSchema,
  'data-format': DataFormatOptionsSchema,
  'qr-decode': QrDecodeOptionsSchema,
  'xml-json': XmlJsonOptionsSchema,
  'json-xml': JsonXmlOptionsSchema,
  'toml-json': TomlJsonOptionsSchema,
  'json-toml': JsonTomlOptionsSchema,
  'sheet-read': SheetReadOptionsSchema,
  'sheet-write': SheetWriteOptionsSchema,
  docx: DocxOptionsSchema,
  'docx-pdf': DocxPdfOptionsSchema,
  'md-html': MdHtmlOptionsSchema,
  'html-md': HtmlMdOptionsSchema,
  'html-txt': HtmlTxtOptionsSchema,
  vectorize: VectorizeOptionsSchema,
  font: FontOptionsSchema,
  archive: ArchiveOptionsSchema,
} as const;

export type OptionsSchemaId = keyof typeof OPTION_SCHEMAS;

export function parseOptions(schemaId: string, input: unknown): { ok: true; options: Record<string, unknown> } | { ok: false; error: string } {
  const schema = (OPTION_SCHEMAS as Record<string, z.ZodType>)[schemaId];
  if (!schema) return { ok: false, error: `Unknown options schema ${schemaId}` };
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.') || 'options'}: ${first.message}` : 'Invalid options' };
  }
  return { ok: true, options: result.data as Record<string, unknown> };
}
