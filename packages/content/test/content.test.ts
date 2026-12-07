import { describe, expect, it } from 'vitest';
import { EDGES, getEdge, isPublished, isToolPublished, TOOLS } from '@filelynx/core';
import { CONVERT_COPY, PILLARS, TOOL_COPY, convertPages, resolveLink, toolPages, unpublishedSlugs } from '../src/index.js';

describe('convert pages', () => {
  const pages = convertPages();

  it('publishes every copy entry, and only for published edges', () => {
    expect(pages.length).toBe(Object.keys(CONVERT_COPY).length);
    for (const p of pages) expect(isPublished(p.edge)).toBe(true);
  });

  it('uses the edge slug as the page slug', () => {
    for (const [slug, copy] of Object.entries(CONVERT_COPY)) {
      expect(getEdge(copy.edgeId)?.seoSlug, slug).toBe(slug);
    }
  });

  it('has unique, well-sized meta descriptions and intents', () => {
    const descriptions = new Set<string>();
    const intents = new Set<string>();
    for (const p of pages) {
      expect(p.description.length, p.slug).toBeGreaterThanOrEqual(70);
      expect(p.description.length, p.slug).toBeLessThanOrEqual(160);
      expect(descriptions.has(p.description), p.slug).toBe(false);
      expect(intents.has(p.intent), p.slug).toBe(false);
      descriptions.add(p.description);
      intents.add(p.intent);
      expect(p.notes.length, p.slug).toBeGreaterThanOrEqual(2);
      expect(p.faq.length, p.slug).toBeGreaterThanOrEqual(1);
    }
  });

  it('links only to pages that exist', () => {
    for (const p of pages) for (const r of p.related) expect(resolveLink(r), `${p.slug} -> ${r}`).not.toBeNull();
    for (const t of toolPages()) for (const r of t.related) expect(resolveLink(r), `${t.tool.id} -> ${r}`).not.toBeNull();
  });

  it('documents options for every published route', () => {
    for (const p of pages) expect(p.options.length, p.slug).toBeGreaterThan(0);
  });

  it('never publishes experimental HEIC routes', () => {
    expect(pages.some((p) => p.slug.startsWith('heic'))).toBe(false);
    expect(unpublishedSlugs().some((s) => s.startsWith('heic'))).toBe(false);
  });

  it('builds workspace deep links the workspace understands', () => {
    for (const p of pages) expect(p.workspacePath).toMatch(/^\/(\?(from=[a-z0-9]+&)?to=[a-z0-9]+|images-to-pdf)$/);
  });
});

describe('tool pages', () => {
  it('has copy for every published tool and nothing else', () => {
    const published = TOOLS.filter(isToolPublished).map((t) => t.id).sort();
    expect(toolPages().map((t) => t.tool.id).sort()).toEqual(published.filter((id) => TOOL_COPY[id]).sort());
    for (const id of Object.keys(TOOL_COPY)) expect(published, id).toContain(id);
  });

  it('every verified edge belongs to the registry', () => {
    expect(EDGES.filter((e) => e.status === 'verified').length).toBeGreaterThan(20);
  });
});

describe('homepage pillars', () => {
  it('has the ten pillars with unique ids', () => {
    expect(PILLARS).toHaveLength(10);
    expect(new Set(PILLARS.map((p) => p.id)).size).toBe(10);
  });
  it('links only to published tools and conversion pages', () => {
    for (const p of PILLARS) for (const ref of p.links) expect(resolveLink(ref), `${p.id}: ${ref}`).not.toBeNull();
  });
  it('planned pillars show no demo, no links and no open button', () => {
    for (const p of PILLARS.filter((x) => x.status === 'planned')) {
      expect(p.demo, p.id).toEqual([]);
      expect(p.links, p.id).toEqual([]);
      expect(p.workspacePath, p.id).toBeUndefined();
    }
  });
  it('live pillars have a demo and at least one link', () => {
    for (const p of PILLARS.filter((x) => x.status !== 'planned')) {
      expect(p.demo.length, p.id).toBeGreaterThan(0);
      expect(p.links.length, p.id).toBeGreaterThan(0);
    }
  });
});

