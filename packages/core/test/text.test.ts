import { describe, expect, it } from 'vitest';
import { FANCY_STYLES, smsSegments, textStats } from '../src/text.js';

const style = (id: string) => FANCY_STYLES.find((s) => s.id === id)!.convert;

describe('text statistics', () => {
  it('counts words, characters, sentences and paragraphs', () => {
    const s = textStats("Hello world. It's a test!\n\nSecond paragraph here?");
    expect(s.words).toBe(8);
    expect(s.sentences).toBe(3);
    expect(s.paragraphs).toBe(2);
    expect(s.lines).toBe(3);
    expect(s.characters).toBe(49);
    expect(s.charactersNoSpaces).toBe(41);
  });

  it('counts an emoji family and an accented letter as one character each', () => {
    const s = textStats('👨‍👩‍👧 é');
    expect(s.characters).toBe(3);
    expect(s.codeUnits).toBeGreaterThan(3);
    expect(s.bytesUtf8).toBe(new TextEncoder().encode('👨‍👩‍👧 é').length);
  });

  it('handles empty text', () => {
    const s = textStats('');
    expect([s.words, s.characters, s.sentences, s.paragraphs, s.lines]).toEqual([0, 0, 0, 0, 0]);
  });

  it('reading and speaking time follow 238 and 140 wpm', () => {
    const s = textStats('word '.repeat(476));
    expect(s.readingMinutes).toBeCloseTo(2);
    expect(s.speakingMinutes).toBeCloseTo(476 / 140);
  });

  it('top words skip stop words and short words', () => {
    const s = textStats('The lynx sees the lynx. A lynx and a cat.');
    expect(s.topWords[0]).toEqual({ word: 'lynx', count: 3 });
    expect(s.topWords.some((w) => w.word === 'the')).toBe(false);
  });
});

describe('SMS segments', () => {
  it('GSM-7 fits 160, then 153 per part', () => {
    expect(smsSegments('a'.repeat(160))).toMatchObject({ encoding: 'GSM-7', segments: 1 });
    expect(smsSegments('a'.repeat(161))).toMatchObject({ encoding: 'GSM-7', segments: 2 });
    expect(smsSegments('€'.repeat(80))).toMatchObject({ segments: 1 }); // € takes two GSM slots
  });
  it('any other character switches to UCS-2 (70 / 67)', () => {
    expect(smsSegments('hi 😀')).toMatchObject({ encoding: 'UCS-2', segments: 1 });
    expect(smsSegments('ą'.repeat(71))).toMatchObject({ encoding: 'UCS-2', segments: 2 });
  });
});

describe('fancy text', () => {
  it('maps letters and digits to the right Unicode blocks', () => {
    expect(style('bold')('Ab1')).toBe('𝐀𝐛𝟏');
    expect(style('monospace')('Az9')).toBe('𝙰𝚣𝟿');
    expect(style('double-struck')('Rx2')).toBe('ℝ𝕩𝟚');
  });
  it('uses the letters Unicode placed outside the block', () => {
    expect(style('italic')('h')).toBe('ℎ');
    expect(style('script')('BEe')).toBe('ℬℰℯ');
    expect(style('fraktur')('CZ')).toBe('ℭℨ');
  });
  it('leaves punctuation and other scripts alone', () => {
    expect(style('bold')('Hi, мир!')).toBe('𝐇𝐢, мир!');
  });
  it('small caps, upside down, strikethrough, fullwidth, circled', () => {
    expect(style('small-caps')('Lynx')).toBe('ʟʏɴx');
    expect(style('upside-down')('ab!')).toBe('¡qɐ');
    expect(style('strike')('ab c')).toBe('a̶b̶ c̶');
    expect(style('fullwidth')('A1 ')).toBe('Ａ１　');
    expect(style('circled')('a0')).toBe('ⓐ⓪');
  });
  it('every style produces valid, non-empty output for a full alphabet', () => {
    const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789';
    for (const s of FANCY_STYLES) {
      const out = s.convert(all);
      expect(out.length, s.id).toBeGreaterThan(0);
      // No lone surrogates: every astral character was produced whole.
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(out), s.id).toBe(false);
    }
  });
});
