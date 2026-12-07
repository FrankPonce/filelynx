import { describe, expect, it } from 'vitest';
import {
  buildEmail,
  buildSms,
  buildVCard,
  buildWifi,
  canTransition,
  classifyQrContent,
  escapeWifi,
  neutralizeCell,
  neutralizeRows,
  normalizeUrl,
  parseOptions,
  parsePageRanges,
  parseSplitGroups,
  transition,
  validateOutput,
  WorkerEventSchema,
} from '../src/index.js';

describe('job state machine', () => {
  it('follows the happy path', () => {
    let s = transition('queued', 'inspecting');
    s = transition(s, 'ready');
    s = transition(s, 'processing');
    s = transition(s, 'validating');
    s = transition(s, 'completed');
    expect(s).toBe('completed');
  });
  it('allows cancel/fail from any non-terminal state only', () => {
    expect(canTransition('processing', 'cancelled')).toBe(true);
    expect(canTransition('inspecting', 'failed')).toBe(true);
    expect(canTransition('completed', 'cancelled')).toBe(false);
    expect(canTransition('failed', 'failed')).toBe(false);
  });
  it('rejects skipping validation', () => {
    expect(() => transition('processing', 'completed')).toThrow();
  });
  it('validates worker events', () => {
    expect(WorkerEventSchema.safeParse({ type: 'progress', ratio: null }).success).toBe(true);
    expect(WorkerEventSchema.safeParse({ type: 'progress', ratio: 2 }).success).toBe(false);
    expect(WorkerEventSchema.safeParse({ type: 'error', error: { code: 'nope', message: '', hint: '' } }).success).toBe(false);
  });
});

describe('page ranges', () => {
  it('parses lists, ranges and open ranges', () => {
    expect(parsePageRanges('1-3, 5', 6)).toEqual({ ok: true, pages: [0, 1, 2, 4] });
    expect(parsePageRanges('4-', 6)).toEqual({ ok: true, pages: [3, 4, 5] });
    expect(parsePageRanges('all', 3)).toEqual({ ok: true, pages: [0, 1, 2] });
    expect(parsePageRanges('3-1', 3)).toEqual({ ok: true, pages: [2, 1, 0] });
    expect(parsePageRanges('2,2', 3)).toEqual({ ok: true, pages: [1] });
  });
  it('rejects out-of-range and malformed input with a helpful message', () => {
    const r = parsePageRanges('1-9', 3);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/3 pages/);
    expect(parsePageRanges('abc', 3).ok).toBe(false);
    expect(parsePageRanges('0', 3).ok).toBe(false);
  });
  it('groups split ranges', () => {
    expect(parseSplitGroups('1-2, 3', 3)).toEqual({ ok: true, groups: [[0, 1], [2]] });
  });
});

describe('CSV formula-injection safety', () => {
  it('neutralises formula-like cells but not numbers', () => {
    expect(neutralizeCell('=SUM(A1:A2)').value).toBe("'=SUM(A1:A2)");
    expect(neutralizeCell('@cmd').changed).toBe(true);
    expect(neutralizeCell('+1 555 0100 ext').changed).toBe(true);
    expect(neutralizeCell('-12.5').changed).toBe(false);
    expect(neutralizeCell('+44').changed).toBe(false);
    expect(neutralizeCell('hello').changed).toBe(false);
    expect(neutralizeRows([['=1+1', 'ok'], ['-3', '@x']]).changedCells).toBe(2);
  });
});

describe('QR payloads', () => {
  it('escapes Wi-Fi special characters', () => {
    expect(escapeWifi('a;b,c:d"e\\f')).toBe('a\\;b\\,c\\:d\\"e\\\\f');
    expect(buildWifi({ ssid: 'Cafe;Guest', password: 'p:w', security: 'WPA' })).toBe('WIFI:T:WPA;S:Cafe\\;Guest;P:p\\:w;;');
    expect(buildWifi({ ssid: 'Open', security: 'nopass', hidden: true })).toBe('WIFI:T:nopass;S:Open;H:true;;');
  });
  it('builds a valid vCard 3.0 with escaping', () => {
    const v = buildVCard({ firstName: 'Ada', lastName: 'Lovelace', organization: 'Analytical, Ltd', phone: '+44 20 7946 0000' });
    expect(v.startsWith('BEGIN:VCARD\r\nVERSION:3.0')).toBe(true);
    expect(v).toContain('ORG:Analytical\\, Ltd');
    expect(v).toContain('TEL;TYPE=CELL:+442079460000');
    expect(v.endsWith('END:VCARD')).toBe(true);
  });
  it('builds mailto with %20, SMSTO and normalises URLs', () => {
    expect(buildEmail({ to: 'a@example.com', subject: 'Hi there' })).toBe('mailto:a@example.com?subject=Hi%20there');
    expect(buildSms({ phone: '+1 (555) 010-0000', message: 'yo' })).toBe('SMSTO:+15550100000:yo');
    expect(normalizeUrl('example.com/path')).toEqual({ ok: true, url: 'https://example.com/path' });
    expect(normalizeUrl('javascript:alert(1)').ok).toBe(false);
    expect(normalizeUrl('').ok).toBe(false);
  });
  it('classifies decoded content without opening it', () => {
    expect(classifyQrContent('https://x.org').kind).toBe('url');
    expect(classifyQrContent('WIFI:T:WPA;S:x;;').kind).toBe('wifi');
    expect(classifyQrContent('hello').kind).toBe('text');
  });
});

describe('options and output validation', () => {
  it('applies defaults and rejects invalid values', () => {
    const r = parseOptions('raster', {});
    expect(r.ok && r.options.quality).toBe(0.85);
    expect(parseOptions('raster', { quality: 3 }).ok).toBe(false);
    expect(parseOptions('raster', { background: 'red' }).ok).toBe(false);
  });
  it('rejects outputs whose bytes do not match the promised format', () => {
    const fakeJpeg = new TextEncoder().encode('definitely not a jpeg');
    const r = validateOutput(fakeJpeg, 'jpeg');
    expect(r.ok).toBe(false);
    expect(validateOutput(new TextEncoder().encode('%PDF-1.7\n...\n%%EOF\n'), 'pdf').ok).toBe(true);
    expect(validateOutput(new TextEncoder().encode('%PDF-1.7\n...'), 'pdf').ok).toBe(false);
    expect(validateOutput(new TextEncoder().encode('{"a":1}'), 'json').ok).toBe(true);
    expect(validateOutput(new TextEncoder().encode('{"a":'), 'json').ok).toBe(false);
  });
});
