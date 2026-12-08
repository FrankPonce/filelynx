/** Runtime capabilities, probed once at start-up and shared across views. */
import { createContext, useContext } from 'react';
import type { RuntimeCapabilities } from '@filelynx/engines-browser';
import { conversionTargets, getEdge, getFormat, routesFrom, type CapabilityId, type ConversionEdge, type LossProfile } from '@filelynx/core';

export const RuntimeContext = createContext<RuntimeCapabilities | null>(null);

export function useRuntime(): RuntimeCapabilities | null {
  return useContext(RuntimeContext);
}

/**
 * Something a file can become: one direct edge, or a bounded multi-step route
 * (e.g. CSV → JSON → YAML). The id is the edge ids joined with '>'.
 */
export interface Target {
  id: string;
  to: string;
  edges: ConversionEdge[];
  /** The step whose settings the user controls (the last one). */
  final: ConversionEdge;
  loss: LossProfile;
  /** Intermediate formats, in order. */
  via: string[];
  status: ConversionEdge['status'];
}

const LOSS_RANK: Record<LossProfile, number> = { lossless: 0, lossy: 1, structural: 2, inference: 3 };

export function makeTarget(edges: ConversionEdge[]): Target {
  const final = edges[edges.length - 1]!;
  return {
    id: edges.map((e) => e.id).join('>'),
    to: final.to,
    edges,
    final,
    loss: edges.reduce<LossProfile>((acc, e) => (LOSS_RANK[e.loss] > LOSS_RANK[acc] ? e.loss : acc), 'lossless'),
    via: edges.slice(0, -1).map((e) => e.to),
    status: edges.some((e) => e.status === 'experimental') ? 'experimental' : final.status,
  };
}

export function targetById(id: string | null | undefined): Target | null {
  if (!id) return null;
  const edges = id.split('>').map((part) => getEdge(part));
  if (edges.length === 0 || edges.some((e) => !e)) return null;
  return makeTarget(edges as ConversionEdge[]);
}

/**
 * Targets offered for a detected format: direct verified edges first, then routes to
 * formats no direct edge reaches. HEIC is offered as explicitly experimental and the
 * browser has to prove it can decode it.
 */
/** Font flavour (TrueType vs CFF) survives repackaging, so every flavour-specific step must match. */
function flavorOk(t: Target, flavor: string | undefined): boolean {
  if (!flavor) return true;
  return t.edges.every((e) => !e.requiresFlavor || e.requiresFlavor === flavor);
}

export function targetsFor(formatId: string | null, runtime: RuntimeCapabilities | null, flavor?: string): Target[] {
  if (!formatId) return [];
  const caps = new Set<CapabilityId>(runtime?.caps ?? []);
  if (formatId === 'heic') caps.add('decode:heic');
  const filter = { capabilities: caps, includeExperimental: formatId === 'heic' };
  const direct = conversionTargets(formatId, filter)
    .map((e) => makeTarget([e]))
    .filter((t) => flavorOk(t, flavor));
  const reached = new Set(direct.map((t) => t.to));
  const routed: Target[] = [];
  for (const [to, route] of routesFrom(formatId, filter)) {
    if (reached.has(to) || to === formatId) continue;
    const target = makeTarget(route.edges);
    if (flavorOk(target, flavor)) routed.push(target);
  }
  routed.sort((a, b) => (getFormat(a.to)?.label ?? a.to).localeCompare(getFormat(b.to)?.label ?? b.to));
  return [...direct, ...routed];
}

export function targetLabel(t: Target): string {
  const edge = t.final;
  const to = getFormat(edge.to)?.label ?? edge.to;
  let label = to;
  if (t.edges.length === 1) {
    if (edge.action === 'image.transform') label = `${to} (same format, resize or compress)`;
    else if (edge.action === 'media.transform') label = getFormat(edge.to)?.category === 'audio' ? `${to} (same format, trim)` : `${to} (same format: trim, compress, resize or remove audio)`;
    else if (edge.action === 'pdf.to-image') label = `${to} (one image per page)`;
    else if (edge.action === 'pdf.to-text') label = edge.to === 'md' ? 'Markdown (.md): headings, lists, paragraphs' : 'Text (.txt)';
    else if (edge.action === 'data.format') label = 'JSON (format or minify)';
    else if (edge.action === 'image.to-pdf') label = `${to} (one page per image)`;
  } else {
    label = `${to} via ${t.via.map((f) => getFormat(f)?.label ?? f).join(', ')}`;
  }
  if (t.status === 'experimental') label += ' (experimental)';
  return label;
}

/** Union of what the steps discard; what is kept is what the final step keeps. */
export function explainTarget(t: Target): { preserves: string[]; discards: string[]; blocker?: string } {
  const discards = [...new Set(t.edges.flatMap((e) => e.discards))];
  const blocker = t.edges.find((e) => e.blocker)?.blocker;
  return { preserves: t.final.preserves, discards, ...(blocker ? { blocker } : {}) };
}

export const LOSS_LABEL: Record<LossProfile, string> = {
  lossless: 'Lossless',
  lossy: 'Lossy',
  structural: 'Changes structure',
  inference: 'AI-generated',
};
