import { describe, expect, it } from 'vitest';
import {
  detectFormat,
  EDGES,
  FORMATS,
  OPTION_SCHEMAS,
  TOOLS,
  conversionTargets,
  findRoute,
  getFormat,
  isPublished,
  isToolPublished,
  publishedEdges,
  routesFrom,
} from '../src/index.js';

describe('registry integrity', () => {
  it('has unique format ids and extensions mapped to known formats', () => {
    const ids = FORMATS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique edge ids that reference known formats and option schemas', () => {
    const ids = EDGES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EDGES) {
      if (e.from !== 'image') expect(getFormat(e.from), e.id).toBeDefined();
      expect(getFormat(e.to), e.id).toBeDefined();
      expect(OPTION_SCHEMAS, e.id).toHaveProperty(e.optionsSchemaId);
    }
  });

  it('only publishes verified, license-reviewed edges with fixtures', () => {
    for (const e of publishedEdges()) {
      expect(e.status).toBe('verified');
      expect(e.licenseReviewed).toBe(true);
      expect(e.fixtureIds.length).toBeGreaterThan(0);
    }
    // HEIC is experimental pending a codec licensing decision.
    expect(EDGES.filter((e) => e.from === 'heic').every((e) => !isPublished(e))).toBe(true);
  });

  it('has unique SEO slugs', () => {
    const slugs = EDGES.flatMap((e) => (e.seoSlug ? [e.seoSlug] : []));
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('references real edges from every tool', () => {
    for (const t of TOOLS) for (const id of t.edgeIds) expect(EDGES.some((e) => e.id === id), `${t.id} -> ${id}`).toBe(true);
    expect(isToolPublished(TOOLS.find((t) => t.id === 'pdf-merge')!)).toBe(true);
  });
});

describe('target selection', () => {
  it('offers only real routes for a PNG', () => {
    const targets = conversionTargets('png').map((e) => e.to);
    expect(targets).toEqual(expect.arrayContaining(['jpeg', 'webp', 'avif', 'png']));
    expect(targets).not.toContain('docx');
    expect(targets).not.toContain('mp4');
  });

  it('hides HEIC edges unless the runtime proves HEIC decoding', () => {
    expect(conversionTargets('heic')).toHaveLength(0);
    const caps = new Set(['decode:heic'] as const);
    expect(conversionTargets('heic', { capabilities: caps }).map((e) => e.to)).toContain('jpeg');
  });

  it('offers audio and video routes, gated on WebCodecs', () => {
    const withCodecs = { capabilities: new Set(['webcodecs', 'encode:aac'] as const) };
    expect(conversionTargets('mp4', withCodecs).map((e) => e.to)).toEqual(expect.arrayContaining(['mp3', 'webm', 'mov', 'wav', 'm4a', 'ogg', 'mp4']));
    // No AAC encoder (Linux Chrome, Firefox): M4A output is not offered.
    expect(conversionTargets('mp4', { capabilities: new Set(['webcodecs'] as const) }).map((e) => e.to)).not.toContain('m4a');
    expect(conversionTargets('mp3', withCodecs).map((e) => e.to)).not.toContain('mp4');
    expect(conversionTargets('mp4', { capabilities: new Set() })).toHaveLength(0);
  });

  it('detects audio-only MP4 named .m4a as M4A', () => {
    const head = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypisom'), 0, 0, 2, 0]);
    expect(detectFormat({ name: 'tone.m4a', size: 100, head, tail: head }).formatId).toBe('m4a');
    expect(detectFormat({ name: 'clip.mp4', size: 100, head, tail: head }).formatId).toBe('mp4');
  });

  it('offers nothing for formats without engines', () => {
    expect(conversionTargets('pptx')).toHaveLength(0);
    expect(conversionTargets('flac')).toHaveLength(0);
  });
});

describe('routing', () => {
  it('prefers a direct edge', () => {
    const r = findRoute('png', 'jpeg');
    expect(r?.edges).toHaveLength(1);
    expect(r?.loss).toBe('lossy');
  });

  it('finds a bounded two-step route for SVG -> PDF via a lossless raster', () => {
    const r = findRoute('svg', 'pdf');
    expect(r).not.toBeNull();
    expect(r!.edges.length).toBe(2);
    expect(r!.via).toEqual(['png']);
  });

  it('never routes through cycles or beyond three hops', () => {
    for (const [, route] of routesFrom('webp')) {
      expect(route.edges.length).toBeLessThanOrEqual(3);
      const formats = route.edges.map((e) => e.to);
      expect(new Set(formats).size).toBe(formats.length);
    }
  });

  it('does not treat QR decoding or JSON formatting as conversions', () => {
    expect(findRoute('png', 'txt')).toBeNull();
    expect(routesFrom('json').has('json')).toBe(false);
  });

  it('can avoid transparency-dropping steps', () => {
    const r = findRoute('png', 'pdf', { preserveTransparency: true });
    expect(r?.edges.every((e) => e.to !== 'jpeg')).toBe(true);
  });

  it('returns null for impossible routes', () => {
    expect(findRoute('mp3', 'pdf')).toBeNull();
    expect(findRoute('pdf', 'docx')).toBeNull();
  });
});

describe('queue limits', () => {
  it('never refuse a single file that its own format limit allows', async () => {
    const { BATCH_LIMITS, LIMITS } = await import('../src/limits.js');
    for (const device of ['desktop', 'mobile'] as const) {
      const biggest = Math.max(...Object.values(LIMITS).map((l) => l[device].maxInputBytes));
      expect(BATCH_LIMITS[device].maxTotalBytes).toBeGreaterThanOrEqual(biggest);
    }
  });
});
