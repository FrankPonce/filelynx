/**
 * Deterministic route finding over verified edges. Prefers a direct edge, then
 * the cheapest bounded multi-step path (max 3 hops, no cycles). Lossy and
 * structural steps cost more, so we never pick DOCX -> PDF -> DOCX style
 * round-trips when something better exists.
 */
import {
  EDGES,
  edgeAcceptsFormat,
  isEdgeAvailable,
  type ConversionEdge,
  type EdgeFilter,
  type LossProfile,
} from './edges.js';

export interface Route {
  edges: ConversionEdge[];
  cost: number;
  loss: LossProfile;
  /** Intermediate formats, in order (excluding source and target). */
  via: string[];
}

export interface RouteOptions extends EdgeFilter {
  maxHops?: number;
  /** Avoid any step that drops transparency (e.g. through JPEG). */
  preserveTransparency?: boolean;
}

const LOSS_COST: Record<LossProfile, number> = { lossless: 1, lossy: 2, structural: 2.5, inference: 8 };
const LOSS_RANK: Record<LossProfile, number> = { lossless: 0, lossy: 1, structural: 2, inference: 3 };

function stepCost(edge: ConversionEdge): number {
  // Lossy encoders cost a little extra so lossless intermediates (PNG) win ties.
  const lossyEncode = ['jpeg', 'webp', 'avif'].includes(edge.to) && edge.from !== edge.to ? 0.5 : 0;
  return LOSS_COST[edge.loss] + lossyEncode + (edge.thread === 'main' ? 0.1 : 0) + (edge.mode === 'browser' ? 0 : edge.mode === 'native' ? 0.5 : 5);
}

function routable(edge: ConversionEdge): boolean {
  return (
    edge.outputs === 'single' &&
    edge.from !== edge.to &&
    edge.action !== 'qr.decode' &&
    // Text extraction after a synthetic PDF would only ever produce nothing.
    edge.action !== 'pdf.to-text' &&
    edge.action !== 'data.format'
  );
}

function worstLoss(edges: ConversionEdge[]): LossProfile {
  return edges.reduce<LossProfile>((acc, e) => (LOSS_RANK[e.loss] > LOSS_RANK[acc] ? e.loss : acc), 'lossless');
}

/**
 * All cheapest routes from `from`, keyed by target format. Bounded BFS-style
 * relaxation (small graph, so exhaustive search within maxHops is fine).
 */
export function routesFrom(from: string, opts: RouteOptions = {}): Map<string, Route> {
  const maxHops = Math.min(opts.maxHops ?? 3, 3);
  const best = new Map<string, Route>();
  const candidates = EDGES.filter((e) => isEdgeAvailable(e, opts));

  type State = { format: string; edges: ConversionEdge[]; cost: number; visited: Set<string> };
  let frontier: State[] = [{ format: from, edges: [], cost: 0, visited: new Set([from]) }];

  for (let hop = 0; hop < maxHops; hop++) {
    const next: State[] = [];
    for (const state of frontier) {
      for (const edge of candidates) {
        if (!edgeAcceptsFormat(edge, state.format)) continue;
        // Decoding a QR code or reformatting JSON is a tool, not a format conversion.
        if (edge.action === 'qr.decode' || edge.action === 'data.format') continue;
        const isFirst = state.edges.length === 0;
        // Non-routable edges (multi-output, decode actions) may only be a final, direct step.
        if (!routable(edge) && !(isFirst && edge.from !== edge.to)) continue;
        if (edge.from === edge.to) continue;
        if (state.visited.has(edge.to)) continue;
        if (opts.preserveTransparency && edge.to === 'jpeg') continue;
        const edges = [...state.edges, edge];
        const cost = state.cost + stepCost(edge);
        const existing = best.get(edge.to);
        if (!existing || cost < existing.cost) {
          best.set(edge.to, {
            edges,
            cost,
            loss: worstLoss(edges),
            via: edges.slice(0, -1).map((e) => e.to),
          });
        }
        if (routable(edge)) next.push({ format: edge.to, edges, cost, visited: new Set([...state.visited, edge.to]) });
      }
    }
    frontier = next;
  }
  best.delete(from);
  return best;
}

export function findRoute(from: string, to: string, opts: RouteOptions = {}): Route | null {
  return routesFrom(from, opts).get(to) ?? null;
}
