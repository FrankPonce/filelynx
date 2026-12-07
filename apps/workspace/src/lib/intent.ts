/**
 * Command-palette intelligence without an LLM: format aliases, "X to Y" parsing and
 * conversion commands derived from the live registry (direct edges and routes).
 */
import { FORMATS, conversionTargets, formatFromExtension, getFormat, routesFrom, type CapabilityId } from '@filelynx/core';

/** Words people type → registry format ids. */
const ALIASES: Record<string, string> = {
  jpg: 'jpeg', jpe: 'jpeg', jfif: 'jpeg', jpeg: 'jpeg',
  tif: 'tiff', yml: 'yaml', markdown: 'md', text: 'txt', plaintext: 'txt', htm: 'html', web: 'html', webpage: 'html',
  word: 'docx', doc: 'docx', excel: 'xlsx', spreadsheet: 'xlsx', sheet: 'xlsx', libreoffice: 'ods', calc: 'ods',
  'tar.gz': 'tgz', targz: 'tgz', tarball: 'tgz', gz: 'tgz',
  icon: 'ico', favicon: 'ico', vector: 'svg', bitmap: 'bmp', truetype: 'ttf', opentype: 'otf',
  sevenzip: '7z', '7-zip': '7z', winrar: 'rar', toml: 'toml', xml: 'xml', ndjson: 'json',
};

export function resolveFormat(token: string): string | null {
  const t = token.trim().toLowerCase().replace(/^\./, '').replace(/\s+files?$/, '');
  if (!t) return null;
  if (ALIASES[t]) return ALIASES[t]!;
  if (getFormat(t)) return t;
  const byExt = formatFromExtension(t);
  if (byExt) return byExt.id;
  const byLabel = FORMATS.find((f) => f.label.toLowerCase() === t);
  return byLabel?.id ?? null;
}

export interface Intent {
  kind: 'convert' | 'qr-make' | 'qr-read' | 'compress' | 'resize' | 'gif' | 'count' | 'fancy';
  /** For gif: which studio mode. For count: words or characters. */
  mode?: string;
  from?: string;
  to?: string;
}

const SEP = /\s*(?:\bto\b|\binto\b|\bas\b|->|→|=>|\b2\b)\s*/;

/** Understands "png to webp", "convert pdf into jpg", "url to qr", "scan qr", "compress png". */
export function parseIntent(raw: string): Intent | null {
  const q = raw.trim().toLowerCase().replace(/^(convert|change|turn|make|transform)\s+/, '');
  if (!q) return null;
  if (/^(scan|read|decode)\s+(a\s+)?qr|^qr( code)?\s+(to|into)\s+(text|txt|link|url)/.test(q)) return { kind: 'qr-read' };
  if (/(^|\s)(url|link|text|wifi|wi-fi|contact|vcard|email|phone|sms)\s+(to|into)\s+qr|^(make|create|generate)\s+(a\s+)?qr|^qr( code)? (generator|maker)/.test(q)) return { kind: 'qr-make' };
  // GIF Studio and text tools come before compress/resize so "resize a gif" opens the GIF editor.
  if (/^(video|mp4|webm|mov|movie|clip|screen ?recording)s?\s+(to|into|->|2)\s+(an?\s+)?gif/.test(q)) return { kind: 'gif', mode: 'video' };
  if (/^(images?|photos?|pictures?|pics|frames|screenshots?)\s+(to|into|->|2)\s+(an?\s+)?(animated\s+)?gif|^(gif|animated gif|animation)\s+(maker|creator|generator)|^(an?\s+)?(animated\s+)?gif$/.test(q)) return { kind: 'gif', mode: 'images' };
  if (/^(reverse|speed up|slow down|crop|resize|caption|edit|split|trim|optimi[sz]e|compress|loop)\s+(an?\s+|the\s+|my\s+)?gifs?\b|^gif\s+(editor|speed|reverser|frames|splitter|to frames|cropper|resizer|compressor)/.test(q)) return { kind: 'gif', mode: 'edit' };
  if (/^sprite\s*sheets?/.test(q)) return { kind: 'gif', mode: 'sprite' };
  if (/^(count\s+)?(words?|word count(er)?)$|word count|reading time|essay length/.test(q)) return { kind: 'count', mode: 'words' };
  if (/^(count\s+)?(characters?|chars?|letters?)$|character count|char count|tweet length/.test(q)) return { kind: 'count', mode: 'characters' };
  if (/fancy (text|font)|bold text|italic text|(instagram|bio) (bio )?font|cool text|text styles?/.test(q)) return { kind: 'fancy' };
  const compress = /^(compress|shrink|reduce|optimi[sz]e)\s+(.+)$/.exec(q);
  if (compress) return { kind: 'compress', from: resolveFormat(compress[2]!.replace(/^(an?|the)\s+/, '').replace(/s$/, '')) ?? undefined };
  if (/^(resize|scale)\b/.test(q)) return { kind: 'resize' };
  const parts = q.split(SEP).filter(Boolean);
  if (parts.length === 2) {
    const from = resolveFormat(parts[0]!);
    const to = resolveFormat(parts[1]!);
    if (from && to) return { kind: 'convert', from, to };
  }
  return null;
}

export interface ConversionCommand {
  from: string;
  to: string;
  steps: number;
  title: string;
  keywords: string[];
  href: string;
}

const aliasesFor = (id: string): string[] => [id, ...Object.entries(ALIASES).filter(([, v]) => v === id).map(([k]) => k), ...(getFormat(id)?.extensions ?? [])];

/** Every reachable "X to Y" in the registry, including multi-step routes. */
export function conversionCommands(caps: ReadonlySet<CapabilityId>): ConversionCommand[] {
  const filter = { capabilities: caps };
  const out: ConversionCommand[] = [];
  for (const fmt of FORMATS) {
    const direct = conversionTargets(fmt.id, filter).filter((e) => e.to !== fmt.id && e.from !== 'image');
    const targets = new Map<string, number>(direct.map((e) => [e.to, 1]));
    for (const [to, route] of routesFrom(fmt.id, filter)) if (!targets.has(to) && to !== fmt.id) targets.set(to, route.edges.length);
    for (const [to, steps] of targets) {
      const fromLabel = fmt.label;
      const toLabel = getFormat(to)?.label ?? to;
      out.push({
        from: fmt.id,
        to,
        steps,
        title: `${fromLabel} to ${toLabel}`,
        keywords: [...aliasesFor(fmt.id), ...aliasesFor(to), 'convert'],
        href: `/?from=${fmt.id}&to=${to}`,
      });
    }
  }
  return out;
}

/** Damerau-free Levenshtein ≤ 1, for one-typo tolerance ("pnd" → "png", "webpp" → "webp"). */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
