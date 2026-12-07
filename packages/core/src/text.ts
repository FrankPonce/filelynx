/**
 * Text utilities: counting and Unicode "fancy text". Pure functions, no DOM,
 * shared by the workspace and (later) the CLI/MCP.
 */

// ---------------------------------------------------------------------------
// Counting

export interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  /** UTF-16 code units, which is what many form fields and APIs actually limit. */
  codeUnits: number;
  bytesUtf8: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  uniqueWords: number;
  avgWordLength: number;
  longestWord: string;
  /** Minutes at 238 words per minute (average adult silent reading, non-fiction). */
  readingMinutes: number;
  /** Minutes at 140 words per minute (typical presentation pace). */
  speakingMinutes: number;
  topWords: Array<{ word: string; count: number }>;
}

const hasSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl;

function graphemes(text: string): string[] {
  if (hasSegmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  return Array.from(text);
}

export function words(text: string): string[] {
  if (hasSegmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text))
      .filter((s) => s.isWordLike)
      .map((s) => s.segment);
  }
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
}

function sentenceCount(text: string): number {
  if (!text.trim()) return 0;
  if (hasSegmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)).filter((s) => /[\p{L}\p{N}]/u.test(s.segment)).length;
  return text.split(/(?<=[.!?])\s+/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
}

/** Short words that dominate any English text and say nothing about it. */
const STOP = new Set(
  'the a an and or but of to in on at for with from by as is are was were be been it its this that these those i you he she we they them his her our your their not no so if then than too very can will just do does did have has had into over about up out what which who when where how all any some'.split(' '),
);

export function textStats(text: string): TextStats {
  const ws = words(text);
  const g = graphemes(text);
  const lower = ws.map((w) => w.toLocaleLowerCase());
  const freq = new Map<string, number>();
  for (const w of lower) if (w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const topWords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));
  const totalLetters = ws.reduce((n, w) => n + graphemes(w).length, 0);
  return {
    words: ws.length,
    characters: g.length,
    charactersNoSpaces: g.filter((c) => !/^\s+$/u.test(c)).length,
    codeUnits: text.length,
    bytesUtf8: new TextEncoder().encode(text).length,
    sentences: sentenceCount(text),
    paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length,
    lines: text ? text.split(/\r\n|\r|\n/).length : 0,
    uniqueWords: new Set(lower).size,
    avgWordLength: ws.length ? totalLetters / ws.length : 0,
    longestWord: ws.reduce((l, w) => (graphemes(w).length > graphemes(l).length ? w : l), ''),
    readingMinutes: ws.length / 238,
    speakingMinutes: ws.length / 140,
    topWords,
  };
}

/** Common length limits. Platforms count differently (X counts links as 23); these are guides. */
export const TEXT_LIMITS: Array<{ id: string; label: string; max: number; unit: 'characters' | 'words' }> = [
  { id: 'sms', label: 'SMS (one message)', max: 160, unit: 'characters' },
  { id: 'x', label: 'X post', max: 280, unit: 'characters' },
  { id: 'meta-title', label: 'Search result title', max: 60, unit: 'characters' },
  { id: 'meta-desc', label: 'Meta description', max: 160, unit: 'characters' },
  { id: 'yt-title', label: 'YouTube title', max: 100, unit: 'characters' },
  { id: 'ig', label: 'Instagram caption', max: 2200, unit: 'characters' },
  { id: 'linkedin', label: 'LinkedIn post', max: 3000, unit: 'characters' },
  { id: 'abstract', label: 'Abstract (typical)', max: 250, unit: 'words' },
];

/** SMS: GSM-7 fits 160 characters; any other character switches the message to UCS-2 (70). */
export function smsSegments(text: string): { encoding: 'GSM-7' | 'UCS-2'; segments: number; perSegment: number } {
  const gsm = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
  if (gsm.test(text)) {
    const ext = (text.match(/[\^{}\\[~\]|€]/g) ?? []).length;
    const len = text.length + ext;
    return { encoding: 'GSM-7', segments: len <= 160 ? (len ? 1 : 0) : Math.ceil(len / 153), perSegment: len <= 160 ? 160 : 153 };
  }
  const len = text.length;
  return { encoding: 'UCS-2', segments: len <= 70 ? 1 : Math.ceil(len / 67), perSegment: len <= 70 ? 70 : 67 };
}

// ---------------------------------------------------------------------------
// Fancy text (Unicode styles)

export interface FancyStyle {
  id: string;
  label: string;
  convert: (text: string) => string;
}

/** Map A–Z, a–z, 0–9 onto a Unicode block, with the letters Unicode placed elsewhere. */
function block(upper: number | null, lower: number | null, digits: number | null, holes: Record<string, number> = {}) {
  return (text: string) =>
    Array.from(text, (ch) => {
      if (holes[ch] !== undefined) return String.fromCodePoint(holes[ch]!);
      const c = ch.codePointAt(0)!;
      if (upper !== null && c >= 65 && c <= 90) return String.fromCodePoint(upper + c - 65);
      if (lower !== null && c >= 97 && c <= 122) return String.fromCodePoint(lower + c - 97);
      if (digits !== null && c >= 48 && c <= 57) return String.fromCodePoint(digits + c - 48);
      return ch;
    }).join('');
}

function table(map: Record<string, string>, fallback?: (c: string) => string) {
  return (text: string) => Array.from(text, (c) => map[c] ?? map[c.toLowerCase()] ?? (fallback ? fallback(c) : c)).join('');
}

function combining(mark: string) {
  return (text: string) => Array.from(text, (c) => (/\s/.test(c) ? c : c + mark)).join('');
}

const SMALL_CAPS: Record<string, string> = Object.fromEntries(
  Array.from('abcdefghijklmnopqrstuvwxyz').map((c, i) => [c, Array.from('ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ')[i]!]),
);

const UPSIDE: Record<string, string> = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'ꓭ', C: 'Ɔ', D: 'ꓷ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ꓘ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ꓤ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ', '8': '8', '9': '6', '0': '0',
  '.': '˙', ',': "'", "'": ',', '"': '„', '!': '¡', '?': '¿', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', _: '‾', '&': '⅋',
};

export const FANCY_STYLES: FancyStyle[] = [
  { id: 'bold', label: 'Bold', convert: block(0x1d400, 0x1d41a, 0x1d7ce) },
  { id: 'italic', label: 'Italic', convert: block(0x1d434, 0x1d44e, null, { h: 0x210e }) },
  { id: 'bold-italic', label: 'Bold italic', convert: block(0x1d468, 0x1d482, null) },
  { id: 'sans-bold', label: 'Sans bold', convert: block(0x1d5d4, 0x1d5ee, 0x1d7ec) },
  { id: 'sans-italic', label: 'Sans italic', convert: block(0x1d608, 0x1d622, null) },
  { id: 'sans-bold-italic', label: 'Sans bold italic', convert: block(0x1d63c, 0x1d656, null) },
  {
    id: 'script',
    label: 'Script',
    convert: block(0x1d49c, 0x1d4b6, null, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }),
  },
  { id: 'bold-script', label: 'Bold script', convert: block(0x1d4d0, 0x1d4ea, null) },
  { id: 'fraktur', label: 'Gothic (Fraktur)', convert: block(0x1d504, 0x1d51e, null, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }) },
  { id: 'bold-fraktur', label: 'Bold gothic', convert: block(0x1d56c, 0x1d586, null) },
  { id: 'double-struck', label: 'Double-struck', convert: block(0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }) },
  { id: 'monospace', label: 'Monospace', convert: block(0x1d670, 0x1d68a, 0x1d7f6) },
  { id: 'circled', label: 'Circled', convert: block(0x24b6, 0x24d0, null, { '0': 0x24ea, '1': 0x2460, '2': 0x2461, '3': 0x2462, '4': 0x2463, '5': 0x2464, '6': 0x2465, '7': 0x2466, '8': 0x2467, '9': 0x2468 }) },
  { id: 'squared', label: 'Squared', convert: (t) => block(0x1f130, 0x1f130, null)(t) },
  { id: 'negative-squared', label: 'Negative squared', convert: (t) => block(0x1f170, 0x1f170, null)(t) },
  {
    id: 'fullwidth',
    label: 'Wide (fullwidth)',
    convert: (t) => Array.from(t, (c) => { const p = c.codePointAt(0)!; return p === 32 ? '　' : p > 32 && p < 127 ? String.fromCodePoint(p + 0xfee0) : c; }).join(''),
  },
  { id: 'small-caps', label: 'Small caps', convert: table(SMALL_CAPS) },
  { id: 'upside-down', label: 'Upside down', convert: (t) => Array.from(table(UPSIDE)(t)).reverse().join('') },
  { id: 'strike', label: 'Strikethrough', convert: combining('̶') },
  { id: 'underline', label: 'Underline', convert: combining('̲') },
];
