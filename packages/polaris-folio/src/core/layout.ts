// Deterministic automatic layout engine for Polaris Folio diagrams (`flow`, `tree`, `state`, `map`).
// Eliminates manual pixel coordinates from LLM-authored editions while guaranteeing zero node overlaps
// and generous label space across DAGs, trees, and cyclic state machines.
import type {
  DiagramEdgeInput,
  DiagramInput,
  DiagramNodeInput,
  GraphDiagramInput,
  LayoutedDiagram,
  LayoutedDiagramEdge,
  LayoutedDiagramNode,
  LayoutedGraphDiagram,
  LayoutedModuleMap,
  ModuleMapInput,
} from './edition.js';

export interface NodeBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface NodeOverlap {
  readonly a: string;
  readonly b: string;
}

/** Detects any intersecting pair of node rectangles (inclusive of a small margin when requested). */
export function findNodeOverlaps(nodes: readonly NodeBox[], margin = 0): readonly NodeOverlap[] {
  const overlaps: NodeOverlap[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]!;
      const sepX = a.x + a.w + margin <= b.x || b.x + b.w + margin <= a.x;
      const sepY = a.y + a.h + margin <= b.y || b.y + b.h + margin <= a.y;
      if (!sepX && !sepY) overlaps.push({ a: a.id, b: b.id });
    }
  }
  return overlaps;
}

const hasExplicitGeometry = (nodes: readonly DiagramNodeInput[]): boolean =>
  nodes.length > 0 && nodes.every((n) =>
    typeof n.x === 'number' && Number.isFinite(n.x)
    && typeof n.y === 'number' && Number.isFinite(n.y)
    && typeof n.w === 'number' && Number.isFinite(n.w) && n.w > 0
    && typeof n.h === 'number' && Number.isFinite(n.h) && n.h > 0);

/** Conservative pixel sizing ensuring monospace title (11.5px) + sans subtitle (10px) never clip inside the box. */
export function measureNodeBox(node: DiagramNodeInput): { readonly w: number; readonly h: number } {
  const titleW = node.label.length * 8.2;
  const hasSub = typeof node.sub === 'string' && node.sub.length > 0;
  const subW = hasSub ? node.sub!.length * 6.6 : 0;
  const w = Math.max(126, Math.ceil(Math.max(titleW, subW)) + 34);
  const h = hasSub ? 54 : 42;
  return { w, h };
}

interface InternalEdge {
  readonly index: number;
  readonly id: string;
  readonly raw: DiagramEdgeInput;
  readonly from: string;
  readonly to: string;
  readonly backEdge: boolean;
}

/** DFS feedback-arc identification so cyclic state machines become DAGs for rank assignment. */
function classifyBackEdges(nodes: readonly DiagramNodeInput[], edges: readonly DiagramEdgeInput[]): InternalEdge[] {
  const adj = new Map<string, number[]>();
  for (const n of nodes) adj.set(n.id, []);
  edges.forEach((e, index) => {
    adj.get(e.from)?.push(index);
  });

  const color = new Map<string, 0 | 1 | 2>();
  for (const n of nodes) color.set(n.id, 0);
  const backSet = new Set<number>();

  const dfs = (u: string): void => {
    color.set(u, 1);
    for (const ei of adj.get(u) ?? []) {
      const v = edges[ei]!.to;
      const state = color.get(v) ?? 0;
      if (state === 1) {
        backSet.add(ei);
      } else if (state === 0) {
        dfs(v);
      }
    }
    color.set(u, 2);
  };

  // Start DFS from zero-indegree roots first so natural entry points sit at rank 0.
  const indeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (const e of edges) {
    if (e.from !== e.to) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  }
  const ordered = [...nodes].sort((a, b) => (indeg.get(a.id) ?? 0) - (indeg.get(b.id) ?? 0));
  for (const n of ordered) {
    if (color.get(n.id) === 0) dfs(n.id);
  }

  return edges.map((raw, index) => ({
    index,
    id: typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id : `e-${index}`,
    raw,
    from: raw.from,
    to: raw.to,
    backEdge: backSet.has(index) || raw.from === raw.to,
  }));
}

/** Longest-path topological ranking over the forward (non-back) edges. */
function assignRanks(nodes: readonly DiagramNodeInput[], edges: readonly InternalEdge[]): Map<string, number> {
  const rank = new Map<string, number>();
  const preds = new Map<string, string[]>();
  const maxRank = nodes.length;
  for (const n of nodes) {
    const initial =
      typeof n.rank === 'number' && Number.isInteger(n.rank) && n.rank >= 0
        ? Math.min(n.rank, maxRank)
        : 0;
    rank.set(n.id, initial);
    preds.set(n.id, []);
  }
  const forward = edges.filter((e) => !e.backEdge);
  for (const e of forward) {
    preds.get(e.to)?.push(e.from);
  }

  // Relax up to |V| iterations (guaranteed to converge on a DAG).
  for (let iter = 0; iter < nodes.length; iter++) {
    let changed = false;
    for (const e of forward) {
      const nextRank = (rank.get(e.from) ?? 0) + 1;
      if (nextRank > (rank.get(e.to) ?? 0)) {
        rank.set(e.to, nextRank);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Pull isolated source nodes forward toward their immediate children when helpful (keeping explicit rank hints).
  for (const n of nodes) {
    if (typeof n.rank === 'number') continue;
    if ((preds.get(n.id)?.length ?? 0) === 0) {
      const outs = forward.filter((e) => e.from === n.id);
      if (outs.length > 0) {
        const minChild = Math.min(...outs.map((e) => rank.get(e.to) ?? 1));
        if (minChild > 1) rank.set(n.id, minChild - 1);
      }
    }
  }
  return rank;
}

/** Orders nodes inside each rank using 3 forward/backward barycenter sweeps to reduce edge crossings. */
function orderLayers(
  nodes: readonly DiagramNodeInput[],
  ranks: ReadonlyMap<string, number>,
  edges: readonly InternalEdge[],
): DiagramNodeInput[][] {
  const maxRank = Math.max(0, ...ranks.values());
  const layers: DiagramNodeInput[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (const n of nodes) {
    layers[ranks.get(n.id) ?? 0]!.push(n);
  }

  const forward = edges.filter((e) => !e.backEdge);
  const posInLayer = (): Map<string, number> => {
    const pos = new Map<string, number>();
    for (const layer of layers) {
      layer.forEach((n, idx) => pos.set(n.id, idx));
    }
    return pos;
  };

  for (let sweep = 0; sweep < 3; sweep++) {
    // Forward pass: sort by average predecessor position.
    for (let r = 1; r < layers.length; r++) {
      const pos = posInLayer();
      const layer = layers[r]!;
      const indexOf = new Map(layer.map((n, i) => [n.id, i]));
      layer.sort((a, b) => {
        const pa = forward.filter((e) => e.to === a.id).map((e) => pos.get(e.from) ?? 0);
        const pb = forward.filter((e) => e.to === b.id).map((e) => pos.get(e.from) ?? 0);
        const avgA = pa.length > 0 ? pa.reduce((s, v) => s + v, 0) / pa.length : (indexOf.get(a.id) ?? 0);
        const avgB = pb.length > 0 ? pb.reduce((s, v) => s + v, 0) / pb.length : (indexOf.get(b.id) ?? 0);
        return avgA !== avgB ? avgA - avgB : (indexOf.get(a.id) ?? 0) - (indexOf.get(b.id) ?? 0);
      });
    }
    // Backward pass: sort by average successor position.
    for (let r = layers.length - 2; r >= 0; r--) {
      const pos = posInLayer();
      const layer = layers[r]!;
      const indexOf = new Map(layer.map((n, i) => [n.id, i]));
      layer.sort((a, b) => {
        const sa = forward.filter((e) => e.from === a.id).map((e) => pos.get(e.to) ?? 0);
        const sb = forward.filter((e) => e.from === b.id).map((e) => pos.get(e.to) ?? 0);
        const avgA = sa.length > 0 ? sa.reduce((s, v) => s + v, 0) / sa.length : (indexOf.get(a.id) ?? 0);
        const avgB = sb.length > 0 ? sb.reduce((s, v) => s + v, 0) / sb.length : (indexOf.get(b.id) ?? 0);
        return avgA !== avgB ? avgA - avgB : (indexOf.get(a.id) ?? 0) - (indexOf.get(b.id) ?? 0);
      });
    }
  }
  return layers;
}

/** Auto-lays out a graph (`flow` / `state` / `map` left-to-right, `tree` top-to-bottom). */
function layoutGraph(
  orientation: 'horizontal' | 'vertical',
  nodes: readonly DiagramNodeInput[],
  edges: readonly DiagramEdgeInput[],
  explicitViewBox?: string,
): { readonly viewBox: string; readonly nodes: readonly LayoutedDiagramNode[]; readonly edges: readonly LayoutedDiagramEdge[] } {
  if (hasExplicitGeometry(nodes)) {
    const outNodes: LayoutedDiagramNode[] = nodes.map((n) => ({
      ...n,
      x: n.x!,
      y: n.y!,
      w: n.w!,
      h: n.h!,
    }));
    const outEdges: LayoutedDiagramEdge[] = edges.map((e, i) => {
      const safeCurve = typeof e.curve === 'number' && Number.isFinite(e.curve) ? e.curve : undefined;
      return {
        ...e,
        id: typeof e.id === 'string' && e.id.trim().length > 0 ? e.id : `e-${i}`,
        ...(safeCurve !== undefined ? { curve: safeCurve } : { curve: undefined }),
      };
    });
    const maxX = Math.max(320, ...outNodes.map((n) => n.x + n.w + 16));
    const maxY = Math.max(120, ...outNodes.map((n) => n.y + n.h + 16));
    return {
      viewBox: explicitViewBox ?? `0 0 ${Math.ceil(maxX)} ${Math.ceil(maxY)}`,
      nodes: outNodes,
      edges: outEdges,
    };
  }

  if (nodes.length === 0) {
    return { viewBox: '0 0 320 120', nodes: [], edges: [] };
  }

  const classified = classifyBackEdges(nodes, edges);
  const ranks = assignRanks(nodes, classified);
  const layers = orderLayers(nodes, ranks, classified);
  const dims = new Map(nodes.map((n) => [n.id, measureNodeBox(n)]));

  const hasBackEdge = classified.some((e) => e.backEdge);
  const hasSkipEdge = classified.some((e) => !e.backEdge && Math.abs((ranks.get(e.to) ?? 0) - (ranks.get(e.from) ?? 0)) > 1);
  const padX = 22;
  const padTop = hasBackEdge || hasSkipEdge ? 54 : 22;
  const padBottom = hasBackEdge || hasSkipEdge ? 54 : 22;

  const placed = new Map<string, LayoutedDiagramNode>();
  let totalW = 0;
  let totalH = 0;

  if (orientation === 'horizontal') {
    const rowGap = 28;
    const colWidths = layers.map((layer) => Math.max(122, ...layer.map((n) => dims.get(n.id)!.w)));
    const colHeights = layers.map((layer) => {
      if (layer.length === 0) return 0;
      const sum = layer.reduce((acc, n) => acc + dims.get(n.id)!.h, 0);
      return sum + rowGap * (layer.length - 1);
    });
    const maxColH = Math.max(54, ...colHeights);

    // Compute per-gap width sized to fit any edge label spanning adjacent ranks.
    const colGaps: number[] = [];
    for (let r = 0; r < layers.length - 1; r++) {
      let maxLabelPx = 0;
      for (const e of classified) {
        if (e.backEdge || !e.raw.label) continue;
        const rFrom = ranks.get(e.from) ?? 0;
        const rTo = ranks.get(e.to) ?? 0;
        if (rFrom === r && rTo === r + 1) {
          maxLabelPx = Math.max(maxLabelPx, e.raw.label.length * 6.4);
        }
      }
      colGaps.push(Math.max(76, Math.ceil(maxLabelPx) + 26));
    }

    let cursorX = padX;
    layers.forEach((layer, r) => {
      const colW = colWidths[r]!;
      const colH = colHeights[r]!;
      let cursorY = padTop + Math.round((maxColH - colH) / 2);
      for (const n of layer) {
        const { w, h } = dims.get(n.id)!;
        const x = cursorX + Math.round((colW - w) / 2);
        placed.set(n.id, { ...n, x, y: cursorY, w, h });
        cursorY += h + rowGap;
      }
      cursorX += colW + (colGaps[r] ?? 0);
    });

    totalW = cursorX + padX;
    totalH = padTop + maxColH + padBottom;
  } else {
    // Vertical top-to-bottom layout (`tree`).
    const colGap = 24;
    const rowGap = 54;
    const rowWidths = layers.map((layer) => {
      if (layer.length === 0) return 0;
      const sum = layer.reduce((acc, n) => acc + dims.get(n.id)!.w, 0);
      return sum + colGap * (layer.length - 1);
    });
    const rowHeights = layers.map((layer) => Math.max(42, ...layer.map((n) => dims.get(n.id)!.h)));
    const maxRowW = Math.max(240, ...rowWidths);

    let cursorY = padTop;
    layers.forEach((layer, r) => {
      const rowW = rowWidths[r]!;
      const rowH = rowHeights[r]!;
      let cursorX = padX + Math.round((maxRowW - rowW) / 2);
      for (const n of layer) {
        const { w, h } = dims.get(n.id)!;
        const y = cursorY + Math.round((rowH - h) / 2);
        placed.set(n.id, { ...n, x: cursorX, y, w, h });
        cursorX += w + colGap;
      }
      cursorY += rowH + rowGap;
    });

    totalW = padX * 2 + maxRowW;
    totalH = cursorY - rowGap + padBottom;
  }

  // Assign curved offsets for parallel bidirectional edges, rank-skipping edges, and back-edges.
  const pairSet = new Set(classified.map((e) => `${e.from}->${e.to}`));
  let backIdx = 0;
  let skipIdx = 0;
  const outEdges: LayoutedDiagramEdge[] = classified.map((e) => {
    const hasReverse = pairSet.has(`${e.to}->${e.from}`) && e.from !== e.to;
    const rankSpan = (ranks.get(e.to) ?? 0) - (ranks.get(e.from) ?? 0);
    let curve = typeof e.raw.curve === 'number' && Number.isFinite(e.raw.curve) ? e.raw.curve : undefined;
    if (curve === undefined) {
      if (e.backEdge) {
        curve = backIdx % 2 === 0 ? 44 : -44;
        backIdx += 1;
      } else if (hasReverse) {
        curve = -22;
      } else if (rankSpan > 1) {
        curve = skipIdx % 2 === 0 ? -34 : 34;
        skipIdx += 1;
      }
    }
    return {
      ...e.raw,
      id: e.id,
      ...(e.backEdge ? { backEdge: true } : {}),
      ...(curve !== undefined ? { curve } : {}),
    };
  });

  const outNodes = nodes.map((n) => placed.get(n.id)!);
  return {
    viewBox: `0 0 ${Math.ceil(totalW)} ${Math.ceil(totalH)}`,
    nodes: outNodes,
    edges: outEdges,
  };
}

export function layoutDiagram(diagram: DiagramInput): LayoutedDiagram {
  if (diagram.kind === 'sequence') {
    const maxParticipantW = Math.max(
      110,
      ...diagram.participants.map((p) => {
        const lw = p.label.length * 7.8;
        const sw = p.sub !== undefined ? p.sub.length * 6.2 : 0;
        return Math.ceil(Math.max(lw, sw)) + 28;
      }),
    );
    const maxMsgW = Math.max(
      0,
      ...diagram.messages
        .filter((m) => m.from !== m.to)
        .map((m) => Math.ceil(m.label.length * 6.4) + 28),
    );
    const lastId = diagram.participants[diagram.participants.length - 1]?.id;
    const rightSelfLoopExtra = Math.max(
      0,
      ...diagram.messages
        .filter((m) => m.from === m.to && m.from === lastId)
        .map((m) => 46 + Math.ceil(m.label.length * 6.8)),
    );
    const colSpacing = Math.max(maxParticipantW + 24, Math.min(260, Math.max(150, maxMsgW)));
    const padX = Math.ceil(maxParticipantW / 2) + 18;
    const computedW = Math.max(
      540,
      padX * 2 + Math.max(1, diagram.participants.length - 1) * colSpacing + rightSelfLoopExtra,
    );
    return {
      ...diagram,
      width: diagram.width ?? computedW,
    };
  }
  return layoutGraphDiagram(diagram);
}

export function layoutGraphDiagram(diagram: GraphDiagramInput): LayoutedGraphDiagram {
  const orientation = diagram.kind === 'tree' ? 'vertical' : 'horizontal';
  const result = layoutGraph(orientation, diagram.nodes, diagram.edges, diagram.viewBox);
  return {
    kind: diagram.kind,
    caption: diagram.caption,
    viewBox: result.viewBox,
    nodes: result.nodes,
    edges: result.edges,
  };
}

export function layoutModuleMap(map: ModuleMapInput): LayoutedModuleMap {
  const result = layoutGraph('horizontal', map.nodes, map.edges, map.viewBox);
  return {
    caption: map.caption,
    viewBox: result.viewBox,
    nodes: result.nodes,
    edges: result.edges,
  };
}
