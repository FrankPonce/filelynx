import { describe, expect, it } from 'vitest';
import { conversionCommands, parseIntent, resolveFormat, withinOneEdit } from '../src/lib/intent';
import { score, type Command } from '../src/components/CommandPalette';

describe('format aliases', () => {
  it.each([
    ['jpg', 'jpeg'],
    ['JPEG', 'jpeg'],
    ['.png', 'png'],
    ['yml', 'yaml'],
    ['word', 'docx'],
    ['excel', 'xlsx'],
    ['tar.gz', 'tgz'],
    ['favicon', 'ico'],
    ['markdown', 'md'],
    ['woff', 'woff'],
  ])('%s → %s', (input, id) => expect(resolveFormat(input)).toBe(id));

  it('returns null for unknown words', () => expect(resolveFormat('banana')).toBeNull());
});

describe('parseIntent', () => {
  it.each([
    ['png to webp', { kind: 'convert', from: 'png', to: 'webp' }],
    ['convert jpg into pdf', { kind: 'convert', from: 'jpeg', to: 'pdf' }],
    ['word -> markdown', { kind: 'convert', from: 'docx', to: 'md' }],
    ['csv 2 xlsx', { kind: 'convert', from: 'csv', to: 'xlsx' }],
    ['url to qr', { kind: 'qr-make' }],
    ['wifi to qr code', { kind: 'qr-make' }],
    ['scan qr', { kind: 'qr-read' }],
    ['compress png', { kind: 'compress', from: 'png' }],
    ['resize photos', { kind: 'resize' }],
    ['mp4 to gif', { kind: 'gif', mode: 'video' }],
    ['video into gif', { kind: 'gif', mode: 'video' }],
    ['images to gif', { kind: 'gif', mode: 'images' }],
    ['gif maker', { kind: 'gif', mode: 'images' }],
    ['reverse a gif', { kind: 'gif', mode: 'edit' }],
    ['gif speed', { kind: 'gif', mode: 'edit' }],
    ['sprite sheet to gif', { kind: 'gif', mode: 'sprite' }],
    ['word count', { kind: 'count', mode: 'words' }],
    ['character counter', { kind: 'count', mode: 'characters' }],
    ['instagram bio font', { kind: 'fancy' }],
    ['png to gif', { kind: 'convert', from: 'png', to: 'gif' }],
  ])('%s', (q, expected) => expect(parseIntent(q)).toEqual(expected));

  it('ignores sentences it cannot map', () => expect(parseIntent('hello there')).toBeNull());
});

describe('conversion commands from the registry', () => {
  const cmds = conversionCommands(new Set());
  it('includes direct edges and multi-step routes', () => {
    expect(cmds.find((c) => c.from === 'png' && c.to === 'webp')?.steps).toBe(1);
    expect(cmds.find((c) => c.from === 'csv' && c.to === 'yaml')?.steps).toBe(2);
    expect(cmds.find((c) => c.from === 'docx' && c.to === 'md')?.href).toBe('/?from=docx&to=md');
  });
  it('never offers a conversion with no path', () => {
    expect(cmds.some((c) => c.from === 'flac')).toBe(false);
  });
});

describe('palette scoring', () => {
  const cmd = (title: string, keywords: string[] = [], extra: Partial<Command> = {}): Command => ({ id: title, title, group: 'Convert', keywords, run: () => {}, ...extra });
  it('matches "png to webp" and ignores filler words', () => {
    expect(score(cmd('PNG to WebP', ['png', 'webp']), 'png to webp')).toBeGreaterThan(0);
    expect(score(cmd('PNG to JPG', ['png', 'jpeg']), 'png to webp')).toBe(0);
  });
  it('tolerates one typo per word', () => {
    expect(withinOneEdit('webpp', 'webp')).toBe(true);
    expect(withinOneEdit('pnd', 'png')).toBe(true);
    expect(withinOneEdit('pdf', 'docx')).toBe(false);
    expect(score(cmd('PNG to WebP', ['png', 'webp']), 'pnd webpp')).toBeGreaterThan(0);
  });
  it('hides search-only commands until the user types', () => {
    expect(score(cmd('PNG to WebP', [], { searchOnly: true }), '')).toBe(0);
    expect(score(cmd('Merge PDFs'), '')).toBe(1);
  });
});
