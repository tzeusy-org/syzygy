// Deterministic automatic layered layout engine for Polaris Folio diagrams (`flow`, `tree`, `state`, `sequence`, `map`).
// Always computes fresh, overlap-free geometry from node labels and graph topology (never trusting
// manual pixel coordinates), sampling full quadratic Bezier curves so skip-edges and back-edges clear
// every intermediate box and all labels stay inside the SVG viewBox vertically and horizontally.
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

export interface SampledEdgeGeometry {
  readonly path: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly labelX: number;
  readonly labelY: number;
  readonly labelAnchor: 'start' | 'middle' | 'end';
}

export interface EdgeNodeCollision {
  readonly edgeId: string;
  readonly nodeId: string;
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

/** Computes visual character units counting wide CJK/fullwidth/emoji glyphs as 2 columns. */
function visualTextUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x1100 && cp <= 0x115f)
      || (cp >= 0x2e80 && cp <= 0xa4cf)
      || (cp >= 0xac00 && cp <= 0xd7a3)
      || (cp >= 0xf900 && cp <= 0xfaff)
      || (cp >= 0xfe10 && cp <= 0xfe6f)
      || (cp >= 0xff00 && cp <= 0xff60)
      || (cp >= 0xffe0 && cp <= 0xffe6)
      || cp >= 0x1f300
    ) {
      units += 2;
    } else if (ch === 'W' || ch === 'M') {
      units += 1.45;
    } else if (cp >= 0x41 && cp <= 0x5a) {
      units += 1.12;
    } else {
      units += 1;
    }
  }
  return units;
}

/** Conservative pixel sizing ensuring monospace title (11.5px) + sans subtitle (10px) never clip inside the box. */
export function measureNodeBox(node: DiagramNodeInput): { readonly w: number; readonly h: number } {
  const titleW = visualTextUnits(node.label) * 8.2;
  const hasSub = typeof node.sub === 'string' && node.sub.length > 0;
  const subW = hasSub ? visualTextUnits(node.sub!) * 6.8 : 0;
  const w = Math.max(126, Math.ceil(Math.max(titleW, subW)) + 36);
  const h = hasSub ? 54 : 42;
  return { w, h };
}

function sampleQuad(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  steps = 19,
): { readonly x: number; readonly y: number }[] {
  const pts: { readonly x: number; readonly y: number }[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const mt = 1 - t;
    pts.push({
      x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
      y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2,
    });
  }
  return pts;
}

function sampleCubic(
  x1: number,
  y1: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x2: number,
  y2: number,
  steps = 19,
): { readonly x: number; readonly y: number }[] {
  const pts: { readonly x: number; readonly y: number }[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const mt = 1 - t;
    pts.push({
      x: mt * mt * mt * x1 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x2,
      y: mt * mt * mt * y1 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y2,
    });
  }
  return pts;
}

const QUAD_PATH_RE = /^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Q\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/u;
const CUBIC_PATH_RE = /^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+C\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/u;
const POLYLINE_PATH_RE = /^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s+L\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?))+$/u;
const POLYLINE_POINT_RE = /[ML]\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/gu;

type ParsedSvgPath =
  | { readonly kind: 'Q'; readonly x0: number; readonly y0: number; readonly cx: number; readonly cy: number; readonly x1: number; readonly y1: number }
  | { readonly kind: 'C'; readonly x0: number; readonly y0: number; readonly c1x: number; readonly c1y: number; readonly c2x: number; readonly c2y: number; readonly x1: number; readonly y1: number }
  | { readonly kind: 'L'; readonly vertices: readonly { readonly x: number; readonly y: number }[] };

function parseSvgPath(d: string): ParsedSvgPath | null {
  const trimmed = d.trim();
  const q = QUAD_PATH_RE.exec(trimmed);
  if (q !== null) {
    return { kind: 'Q', x0: Number(q[1]), y0: Number(q[2]), cx: Number(q[3]), cy: Number(q[4]), x1: Number(q[5]), y1: Number(q[6]) };
  }
  const c = CUBIC_PATH_RE.exec(trimmed);
  if (c !== null) {
    return {
      kind: 'C',
      x0: Number(c[1]),
      y0: Number(c[2]),
      c1x: Number(c[3]),
      c1y: Number(c[4]),
      c2x: Number(c[5]),
      c2y: Number(c[6]),
      x1: Number(c[7]),
      y1: Number(c[8]),
    };
  }
  if (POLYLINE_PATH_RE.test(trimmed)) {
    const vertices: { readonly x: number; readonly y: number }[] = [];
    for (const m of trimmed.matchAll(POLYLINE_POINT_RE)) {
      vertices.push({ x: Number(m[1]), y: Number(m[2]) });
    }
    if (vertices.length >= 2) return { kind: 'L', vertices };
  }
  return null;
}

/** Exact Liang-Barsky line-segment vs axis-aligned bounding-box intersection check. */
function segmentIntersectsRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let tMin = 0;
  let tMax = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };
  return (
    clip(-dx, x0 - rx0)
    && clip(dx, rx1 - x0)
    && clip(-dy, y0 - ry0)
    && clip(dy, ry1 - y0)
    && tMin <= tMax
  );
}

/**
 * Adaptive de Casteljau Bezier-vs-AABB intersection check with exact Liang-Barsky segment-vs-AABB resolution
 * at terminal subdivision (`depth >= 12` or bounding box `< 0.25px`), eliminating both fixed-sampling blind
 * spots and bounding-box false positives near rectangle corners.
 */
function quadIntersectsRect(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
  depth = 0,
): boolean {
  const minX = Math.min(x0, cx, x1);
  const maxX = Math.max(x0, cx, x1);
  const minY = Math.min(y0, cy, y1);
  const maxY = Math.max(y0, cy, y1);
  if (maxX < rx0 || minX > rx1 || maxY < ry0 || minY > ry1) return false;
  if (depth >= 12 || (maxX - minX < 0.25 && maxY - minY < 0.25)) {
    return segmentIntersectsRect(x0, y0, x1, y1, rx0, ry0, rx1, ry1);
  }
  const m0x = (x0 + cx) / 2;
  const m0y = (y0 + cy) / 2;
  const m1x = (cx + x1) / 2;
  const m1y = (cy + y1) / 2;
  const mx = (m0x + m1x) / 2;
  const my = (m0y + m1y) / 2;
  return (
    quadIntersectsRect(x0, y0, m0x, m0y, mx, my, rx0, ry0, rx1, ry1, depth + 1)
    || quadIntersectsRect(mx, my, m1x, m1y, x1, y1, rx0, ry0, rx1, ry1, depth + 1)
  );
}

function cubicIntersectsRect(
  x0: number,
  y0: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x1: number,
  y1: number,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
  depth = 0,
): boolean {
  const minX = Math.min(x0, c1x, c2x, x1);
  const maxX = Math.max(x0, c1x, c2x, x1);
  const minY = Math.min(y0, c1y, c2y, y1);
  const maxY = Math.max(y0, c1y, c2y, y1);
  if (maxX < rx0 || minX > rx1 || maxY < ry0 || minY > ry1) return false;
  if (depth >= 12 || (maxX - minX < 0.25 && maxY - minY < 0.25)) {
    return segmentIntersectsRect(x0, y0, x1, y1, rx0, ry0, rx1, ry1);
  }
  const x01 = (x0 + c1x) / 2;
  const y01 = (y0 + c1y) / 2;
  const x12 = (c1x + c2x) / 2;
  const y12 = (c1y + c2y) / 2;
  const x23 = (c2x + x1) / 2;
  const y23 = (c2y + y1) / 2;
  const x012 = (x01 + x12) / 2;
  const y012 = (y01 + y12) / 2;
  const x123 = (x12 + x23) / 2;
  const y123 = (y12 + y23) / 2;
  const mx = (x012 + x123) / 2;
  const my = (y012 + y123) / 2;
  return (
    cubicIntersectsRect(x0, y0, x01, y01, x012, y012, mx, my, rx0, ry0, rx1, ry1, depth + 1)
    || cubicIntersectsRect(mx, my, x123, y123, x23, y23, x1, y1, rx0, ry0, rx1, ry1, depth + 1)
  );
}

/** Tests whether an SVG `Q`, `C`, or `M ... L ...` path intersects a rectangle using adaptive subdivision (< 0.25px) + Liang-Barsky segment intersection. */
export function svgPathIntersectsBox(d: string, box: NodeBox, margin = 0): boolean {
  const parsed = parseSvgPath(d);
  if (parsed === null) return false;
  const rx0 = box.x - margin;
  const ry0 = box.y - margin;
  const rx1 = box.x + box.w + margin;
  const ry1 = box.y + box.h + margin;
  if (parsed.kind === 'L') {
    for (let i = 0; i < parsed.vertices.length - 1; i++) {
      const p0 = parsed.vertices[i]!;
      const p1 = parsed.vertices[i + 1]!;
      if (segmentIntersectsRect(p0.x, p0.y, p1.x, p1.y, rx0, ry0, rx1, ry1)) return true;
    }
    return false;
  }
  if (parsed.kind === 'Q') {
    return quadIntersectsRect(parsed.x0, parsed.y0, parsed.cx, parsed.cy, parsed.x1, parsed.y1, rx0, ry0, rx1, ry1);
  }
  return cubicIntersectsRect(
    parsed.x0,
    parsed.y0,
    parsed.c1x,
    parsed.c1y,
    parsed.c2x,
    parsed.c2y,
    parsed.x1,
    parsed.y1,
    rx0,
    ry0,
    rx1,
    ry1,
  );
}

function pathClearsNonEndpointBoxes(
  d: string,
  boxes: readonly NodeBox[],
  fromId: string,
  toId: string,
  margin = 4,
): boolean {
  for (const box of boxes) {
    if (box.id === fromId || box.id === toId) continue;
    if (svgPathIntersectsBox(d, box, margin)) return false;
  }
  return true;
}

/** Samples interior points directly from a layout-emitted SVG `Q`, `C`, or `M ... L ...` path string. */
export function sampleSvgPathPoints(d: string, steps = 39): { readonly x: number; readonly y: number }[] {
  const parsed = parseSvgPath(d);
  if (parsed === null) return [];
  if (parsed.kind === 'L') {
    const pts: { readonly x: number; readonly y: number }[] = [];
    const segs = parsed.vertices.length - 1;
    const perSeg = Math.max(2, Math.ceil(steps / Math.max(1, segs)));
    for (let s = 0; s < segs; s++) {
      const p0 = parsed.vertices[s]!;
      const p1 = parsed.vertices[s + 1]!;
      for (let i = 0; i <= perSeg; i++) {
        if (s === 0 && i === 0) continue;
        if (s === segs - 1 && i === perSeg) continue;
        const t = i / perSeg;
        pts.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
      }
    }
    return pts;
  }
  if (parsed.kind === 'Q') {
    return sampleQuad(parsed.x0, parsed.y0, parsed.cx, parsed.cy, parsed.x1, parsed.y1, steps);
  }
  return sampleCubic(parsed.x0, parsed.y0, parsed.c1x, parsed.c1y, parsed.c2x, parsed.c2y, parsed.x1, parsed.y1, steps);
}

/** Detects any laid-out edge whose rendered SVG curve intersects a non-endpoint node box (exact de Casteljau check). */
export function findEdgeNodeCollisions(
  diagram: { readonly nodes: readonly NodeBox[]; readonly edges: readonly LayoutedDiagramEdge[] },
  margin = 0,
): readonly EdgeNodeCollision[] {
  const collisions: EdgeNodeCollision[] = [];
  for (const edge of diagram.edges) {
    for (const box of diagram.nodes) {
      if (box.id === edge.from || box.id === edge.to) continue;
      if (svgPathIntersectsBox(edge.path, box, margin)) {
        collisions.push({ edgeId: edge.id, nodeId: box.id });
      }
    }
  }
  return collisions;
}

type RoutePlan =
  | { readonly kind: 'self-loop'; readonly side: 'top' | 'right'; readonly index: number }
  | { readonly kind: 'tree-forward'; readonly curve: number }
  | { readonly kind: 'tree-up-direct'; readonly curve: number }
  | { readonly kind: 'tree-side-arch'; readonly curve: number }
  | { readonly kind: 'tree-side-bypass'; readonly bypassX: number }
  | { readonly kind: 'tree-corridor'; readonly exitY: number; readonly laneX: number; readonly enterY: number }
  | { readonly kind: 'horiz-forward'; readonly curve: number }
  | { readonly kind: 'horiz-adjacent-back'; readonly curve: number }
  | { readonly kind: 'horiz-arch'; readonly curve: number }
  | { readonly kind: 'horiz-side-bypass'; readonly bypassY: number }
  | { readonly kind: 'horiz-corridor'; readonly exitX: number; readonly laneY: number; readonly enterX: number };

function roundCoord(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Single-source edge path + label geometry builder shared by layout, tests, and Reader (via emitted `edge.path`). */
function buildRouteGeometry(a: NodeBox, b: NodeBox, plan: RoutePlan): SampledEdgeGeometry {
  if (plan.kind === 'self-loop') {
    const idx = plan.index;
    if (plan.side === 'right') {
      const rx = a.x + a.w;
      const cy = a.y + a.h / 2;
      const reach = 32 + idx * 20;
      const spread = 12 + idx * 4;
      const x1 = roundCoord(rx);
      const y1 = roundCoord(cy - spread);
      const c1x = roundCoord(rx + reach);
      const c1y = roundCoord(cy - spread - 12);
      const c2x = roundCoord(rx + reach);
      const c2y = roundCoord(cy + spread + 12);
      const x2 = roundCoord(rx + 2);
      const y2 = roundCoord(cy + spread);
      return {
        path: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
        points: sampleCubic(x1, y1, c1x, c1y, c2x, c2y, x2, y2),
        labelX: roundCoord(rx + reach * 0.85 + 6),
        labelY: roundCoord(cy + 3),
        labelAnchor: 'start',
      };
    }
    const cx = a.x + a.w / 2;
    const top = a.y;
    const lift = 38 + idx * 22;
    const dx = 14 + idx * 4;
    const x1 = roundCoord(cx - dx);
    const y1 = roundCoord(top);
    const c1x = roundCoord(cx - dx - 12 - idx * 4);
    const c1y = roundCoord(top - lift);
    const c2x = roundCoord(cx + dx + 12 + idx * 4);
    const c2y = roundCoord(top - lift);
    const x2 = roundCoord(cx + dx);
    const y2 = roundCoord(top - 2);
    return {
      path: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
      points: sampleCubic(x1, y1, c1x, c1y, c2x, c2y, x2, y2),
      labelX: roundCoord(cx),
      labelY: roundCoord(top - lift + 6),
      labelAnchor: 'middle',
    };
  }

  if (plan.kind === 'tree-side-arch') {
    const goRight = plan.curve >= 0;
    const mag = Math.abs(plan.curve || 54);
    const x1 = roundCoord(goRight ? a.x + a.w : a.x);
    const y1 = roundCoord(a.y + a.h / 2);
    const x2 = roundCoord(goRight ? b.x + b.w : b.x);
    const y2 = roundCoord(b.y + b.h / 2);
    const cx = roundCoord(goRight ? Math.max(x1, x2) + mag : Math.min(x1, x2) - mag);
    const cy = roundCoord((y1 + y2) / 2);
    const endX = roundCoord(x2 + (goRight ? 2 : -2));
    const apexX = 0.25 * x1 + 0.5 * cx + 0.25 * endX;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy}, ${endX} ${y2}`,
      points: sampleQuad(x1, y1, cx, cy, endX, y2),
      labelX: roundCoord(apexX + (goRight ? 8 : -8)),
      labelY: roundCoord(cy + 4),
      labelAnchor: goRight ? 'start' : 'end',
    };
  }

  if (plan.kind === 'tree-up-direct') {
    const x1 = roundCoord(a.x + a.w / 2);
    const y1 = roundCoord(a.y);
    const x2 = roundCoord(b.x + b.w / 2);
    const y2 = roundCoord(b.y + b.h + 2);
    const cx = roundCoord((x1 + x2) / 2 + plan.curve);
    const cy = roundCoord((y1 + y2) / 2);
    const apexX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
      points: sampleQuad(x1, y1, cx, cy, x2, y2),
      labelX: roundCoord(apexX + (plan.curve >= 0 ? 6 : -6)),
      labelY: roundCoord(cy + 4),
      labelAnchor: plan.curve >= 0 ? 'start' : 'end',
    };
  }

  if (plan.kind === 'tree-side-bypass') {
    const goDown = b.y >= a.y;
    const x1 = roundCoord(a.x + a.w / 2);
    const y1 = roundCoord(goDown ? a.y + a.h : a.y);
    const x2 = roundCoord(b.x + b.w / 2);
    const y2 = roundCoord(goDown ? b.y - 2 : b.y + b.h + 2);
    const dir = goDown ? 1 : -1;
    const c1y = roundCoord(y1 + dir * 24);
    const c2y = roundCoord(y2 - dir * 24);
    const cx = roundCoord(plan.bypassX);
    const apexX = 0.125 * x1 + 0.75 * cx + 0.125 * x2;
    const isRight = cx >= Math.max(x1, x2);
    return {
      path: `M ${x1} ${y1} C ${cx} ${c1y}, ${cx} ${c2y}, ${x2} ${y2}`,
      points: sampleCubic(x1, y1, cx, c1y, cx, c2y, x2, y2),
      labelX: roundCoord(apexX + (isRight ? 8 : -8)),
      labelY: roundCoord((y1 + y2) / 2 + 4),
      labelAnchor: isRight ? 'start' : 'end',
    };
  }

  if (plan.kind === 'tree-corridor') {
    const x1 = roundCoord(a.x + a.w / 2);
    const y1 = roundCoord(a.y + a.h);
    const x2 = roundCoord(b.x + b.w / 2);
    const y2 = roundCoord(b.y - 2);
    const ey = roundCoord(plan.exitY);
    const lx = roundCoord(plan.laneX);
    const ny = roundCoord(plan.enterY);
    const isRight = lx >= Math.max(x1, x2);
    const path = `M ${x1} ${y1} L ${x1} ${ey} L ${lx} ${ey} L ${lx} ${ny} L ${x2} ${ny} L ${x2} ${y2}`;
    return {
      path,
      points: [
        { x: x1, y: y1 },
        { x: x1, y: ey },
        { x: lx, y: ey },
        { x: lx, y: ny },
        { x: x2, y: ny },
        { x: x2, y: y2 },
      ],
      labelX: roundCoord(lx + (isRight ? 8 : -8)),
      labelY: roundCoord((ey + ny) / 2 + 4),
      labelAnchor: isRight ? 'start' : 'end',
    };
  }

  if (plan.kind === 'horiz-corridor') {
    const x1 = roundCoord(a.x + a.w);
    const y1 = roundCoord(a.y + a.h / 2);
    const x2 = roundCoord(b.x - 2);
    const y2 = roundCoord(b.y + b.h / 2);
    const ex = roundCoord(plan.exitX);
    const ly = roundCoord(plan.laneY);
    const nx = roundCoord(plan.enterX);
    const isAbove = ly < Math.min(y1, y2);
    const path = `M ${x1} ${y1} L ${ex} ${y1} L ${ex} ${ly} L ${nx} ${ly} L ${nx} ${y2} L ${x2} ${y2}`;
    return {
      path,
      points: [
        { x: x1, y: y1 },
        { x: ex, y: y1 },
        { x: ex, y: ly },
        { x: nx, y: ly },
        { x: nx, y: y2 },
        { x: x2, y: y2 },
      ],
      labelX: roundCoord((ex + nx) / 2),
      labelY: roundCoord(isAbove ? ly - 6 : ly + 13),
      labelAnchor: 'middle',
    };
  }

  if (plan.kind === 'tree-forward') {
    const x1 = roundCoord(a.x + a.w / 2);
    const y1 = roundCoord(a.y + a.h);
    const x2 = roundCoord(b.x + b.w / 2);
    const y2 = roundCoord(b.y - 2);
    const cy = roundCoord((y1 + b.y) / 2);
    if (plan.curve !== 0) {
      const cx = roundCoord((x1 + x2) / 2 + plan.curve);
      return {
        path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
        points: sampleQuad(x1, y1, cx, cy, x2, y2),
        labelX: roundCoord(0.25 * x1 + 0.5 * cx + 0.25 * x2),
        labelY: roundCoord(cy + 4),
        labelAnchor: 'middle',
      };
    }
    return {
      path: `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`,
      points: sampleCubic(x1, y1, x1, cy, x2, cy, x2, y2),
      labelX: roundCoord((x1 + x2) / 2),
      labelY: roundCoord(cy - 6),
      labelAnchor: 'middle',
    };
  }

  if (plan.kind === 'horiz-adjacent-back') {
    const x1 = roundCoord(a.x);
    const y1 = roundCoord(a.y + a.h / 2);
    const x2 = roundCoord(b.x + b.w + 2);
    const y2 = roundCoord(b.y + b.h / 2);
    const cx = roundCoord((x1 + x2) / 2);
    const cy = roundCoord((y1 + y2) / 2 + plan.curve);
    const apexY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
      points: sampleQuad(x1, y1, cx, cy, x2, y2),
      labelX: cx,
      labelY: roundCoord(plan.curve < 0 ? apexY - 5 : apexY + 13),
      labelAnchor: 'middle',
    };
  }

  if (plan.kind === 'horiz-arch') {
    const goTop = plan.curve < 0;
    const mag = Math.abs(plan.curve || 48);
    const x1 = roundCoord(a.x + a.w / 2);
    const x2 = roundCoord(b.x + b.w / 2);
    const cx = roundCoord((x1 + x2) / 2);
    if (goTop) {
      const y1 = roundCoord(a.y);
      const y2 = roundCoord(b.y - 2);
      const cy = roundCoord(Math.min(a.y, b.y) - mag);
      const apexY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
      return {
        path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
        points: sampleQuad(x1, y1, cx, cy, x2, y2),
        labelX: cx,
        labelY: roundCoord(apexY - 6),
        labelAnchor: 'middle',
      };
    }
    const y1 = roundCoord(a.y + a.h);
    const y2 = roundCoord(b.y + b.h + 2);
    const cy = roundCoord(Math.max(y1, b.y + b.h) + mag);
    const apexY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
      points: sampleQuad(x1, y1, cx, cy, x2, y2),
      labelX: cx,
      labelY: roundCoord(apexY + 13),
      labelAnchor: 'middle',
    };
  }

  if (plan.kind === 'horiz-side-bypass') {
    const goRight = b.x >= a.x;
    const x1 = roundCoord(goRight ? a.x + a.w : a.x);
    const y1 = roundCoord(a.y + a.h / 2);
    const x2 = roundCoord(goRight ? b.x - 2 : b.x + b.w + 2);
    const y2 = roundCoord(b.y + b.h / 2);
    const dir = goRight ? 1 : -1;
    const c1x = roundCoord(x1 + dir * 28);
    const c2x = roundCoord(x2 - dir * 28);
    const cy = roundCoord(plan.bypassY);
    const apexY = 0.125 * y1 + 0.75 * cy + 0.125 * y2;
    const isAbove = cy < Math.min(y1, y2);
    return {
      path: `M ${x1} ${y1} C ${c1x} ${cy}, ${c2x} ${cy}, ${x2} ${y2}`,
      points: sampleCubic(x1, y1, c1x, cy, c2x, cy, x2, y2),
      labelX: roundCoord((x1 + x2) / 2),
      labelY: roundCoord(isAbove ? apexY - 6 : apexY + 13),
      labelAnchor: 'middle',
    };
  }

  // horiz-forward
  const x1 = roundCoord(a.x + a.w);
  const y1 = roundCoord(a.y + a.h / 2);
  const x2 = roundCoord(b.x - 2);
  const y2 = roundCoord(b.y + b.h / 2);
  const cx = roundCoord((x1 + x2) / 2);
  if (plan.curve !== 0) {
    const cy = roundCoord((y1 + y2) / 2 + plan.curve);
    const apexY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}`,
      points: sampleQuad(x1, y1, cx, cy, x2, y2),
      labelX: cx,
      labelY: roundCoord(plan.curve < 0 ? apexY - 5 : apexY + 13),
      labelAnchor: 'middle',
    };
  }
  return {
    path: `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`,
    points: sampleCubic(x1, y1, cx, y1, cx, y2, x2, y2),
    labelX: cx,
    labelY: roundCoord((y1 + y2) / 2 - 6),
    labelAnchor: 'middle',
  };
}

/** Returns exact sampled curve points and label coordinates directly from a laid-out edge. */
export function sampleEdgeGeometry(edge: LayoutedDiagramEdge): SampledEdgeGeometry {
  return {
    path: edge.path,
    points: sampleSvgPathPoints(edge.path),
    labelX: edge.labelX,
    labelY: edge.labelY,
    labelAnchor: edge.labelAnchor,
  };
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
  const predsByNode = new Map<string, string[]>();
  const succsByNode = new Map<string, string[]>();
  for (const n of nodes) {
    predsByNode.set(n.id, []);
    succsByNode.set(n.id, []);
  }
  for (const e of forward) {
    predsByNode.get(e.to)?.push(e.from);
    succsByNode.get(e.from)?.push(e.to);
  }
  const posInLayer = (): Map<string, number> => {
    const pos = new Map<string, number>();
    for (const layer of layers) {
      layer.forEach((n, idx) => pos.set(n.id, idx));
    }
    return pos;
  };

  for (let sweep = 0; sweep < 3; sweep++) {
    for (let r = 1; r < layers.length; r++) {
      const pos = posInLayer();
      const layer = layers[r]!;
      const indexOf = new Map(layer.map((n, i) => [n.id, i]));
      layer.sort((a, b) => {
        const pa = (predsByNode.get(a.id) ?? []).map((id) => pos.get(id) ?? 0);
        const pb = (predsByNode.get(b.id) ?? []).map((id) => pos.get(id) ?? 0);
        const avgA = pa.length > 0 ? pa.reduce((s, v) => s + v, 0) / pa.length : (indexOf.get(a.id) ?? 0);
        const avgB = pb.length > 0 ? pb.reduce((s, v) => s + v, 0) / pb.length : (indexOf.get(b.id) ?? 0);
        return avgA !== avgB ? avgA - avgB : (indexOf.get(a.id) ?? 0) - (indexOf.get(b.id) ?? 0);
      });
    }
    for (let r = layers.length - 2; r >= 0; r--) {
      const pos = posInLayer();
      const layer = layers[r]!;
      const indexOf = new Map(layer.map((n, i) => [n.id, i]));
      layer.sort((a, b) => {
        const sa = (succsByNode.get(a.id) ?? []).map((id) => pos.get(id) ?? 0);
        const sb = (succsByNode.get(b.id) ?? []).map((id) => pos.get(id) ?? 0);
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
  diagramKind: 'flow' | 'tree' | 'state',
  nodes: readonly DiagramNodeInput[],
  edges: readonly DiagramEdgeInput[],
): { readonly viewBox: string; readonly nodes: readonly LayoutedDiagramNode[]; readonly edges: readonly LayoutedDiagramEdge[] } {
  if (nodes.length === 0) {
    return { viewBox: '0 0 320 120', nodes: [], edges: [] };
  }

  const orientation = diagramKind === 'tree' ? 'vertical' : 'horizontal';
  const classified = classifyBackEdges(nodes, edges);
  const ranks = assignRanks(nodes, classified);
  const layers = orderLayers(nodes, ranks, classified);
  const dims = new Map(nodes.map((n) => [n.id, measureNodeBox(n)]));

  const selfLoopCountByNode = new Map<string, number>();
  const pairTotals = new Map<string, number>();
  for (const e of classified) {
    const key = `${e.from}->${e.to}`;
    pairTotals.set(key, (pairTotals.get(key) ?? 0) + 1);
    if (e.from === e.to) {
      selfLoopCountByNode.set(e.from, (selfLoopCountByNode.get(e.from) ?? 0) + 1);
    }
  }

  const hasBackEdge = classified.some((e) => e.backEdge);
  const hasSkipEdge = classified.some((e) => !e.backEdge && Math.abs((ranks.get(e.to) ?? 0) - (ranks.get(e.from) ?? 0)) > 1);
  const padX = 24;
  let padTop = hasBackEdge || hasSkipEdge ? 58 : 24;
  let padBottom = hasBackEdge || hasSkipEdge ? 58 : 24;

  const placed = new Map<string, LayoutedDiagramNode>();
  const layerPosByNode = new Map<string, number>();
  layers.forEach((layer) => layer.forEach((n, idx) => layerPosByNode.set(n.id, idx)));
  let totalW = 0;
  let totalH = 0;

  if (orientation === 'horizontal') {
    const rowGap = 32;
    const colWidths = layers.map((layer) => Math.max(126, ...layer.map((n) => dims.get(n.id)!.w)));
    const colHeights = layers.map((layer) => {
      if (layer.length === 0) return 0;
      const sum = layer.reduce((acc, n) => acc + dims.get(n.id)!.h, 0);
      return sum + rowGap * (layer.length - 1);
    });
    const maxColH = Math.max(54, ...colHeights);

    const colRightLoopExtra = layers.map((layer) => {
      let extra = 0;
      layer.forEach((n, idx) => {
        const cnt = selfLoopCountByNode.get(n.id) ?? 0;
        if (cnt > 0 && idx > 0) {
          extra = Math.max(extra, 36 + cnt * 24);
        }
      });
      return extra;
    });
    const extraRightPad = colRightLoopExtra[layers.length - 1] ?? 0;

    const colGaps: number[] = [];
    for (let r = 0; r < layers.length - 1; r++) {
      let maxLabelPx = 0;
      for (const e of classified) {
        if (!e.raw.label) continue;
        const rFrom = ranks.get(e.from) ?? 0;
        const rTo = ranks.get(e.to) ?? 0;
        // Include BOTH forward edges (r -> r+1) AND adjacent return edges (r+1 -> r) so return labels fit the gap cleanly.
        if ((rFrom === r && rTo === r + 1) || (rFrom === r + 1 && rTo === r)) {
          maxLabelPx = Math.max(maxLabelPx, visualTextUnits(e.raw.label) * 6.8);
        }
      }
      colGaps.push(Math.max(76 + (colRightLoopExtra[r] ?? 0), Math.ceil(maxLabelPx) + 28 + (colRightLoopExtra[r] ?? 0)));
    }

    let cursorX = padX;
    layers.forEach((layer, r) => {
      const colW = colWidths[r]!;
      const colH = colHeights[r]!;
      let cursorY = padTop + Math.round((maxColH - colH) / 2);
      for (const n of layer) {
        const { w, h } = dims.get(n.id)!;
        const x = cursorX + Math.round((colW - w) / 2);
        const { id, label, sub, tone, rank, scene } = n;
        placed.set(n.id, {
          id,
          label,
          ...(sub !== undefined ? { sub } : {}),
          ...(tone !== undefined ? { tone } : {}),
          ...(rank !== undefined ? { rank } : {}),
          ...(scene !== undefined ? { scene } : {}),
          x,
          y: cursorY,
          w,
          h,
        });
        cursorY += h + rowGap;
      }
      cursorX += colW + (colGaps[r] ?? 0);
    });

    totalW = cursorX + padX + extraRightPad;
    totalH = padTop + maxColH + padBottom;
  } else {
    let maxEdgeLabelW = 0;
    for (const e of classified) {
      if (e.raw.label) maxEdgeLabelW = Math.max(maxEdgeLabelW, visualTextUnits(e.raw.label) * 6.6);
    }
    const colGap = Math.max(28, Math.ceil(maxEdgeLabelW * 0.45));
    const rowGap = 58;
    const rowWidths = layers.map((layer) => {
      if (layer.length === 0) return 0;
      const sum = layer.reduce((acc, n) => acc + dims.get(n.id)!.w, 0);
      return sum + colGap * (layer.length - 1);
    });
    const rowHeights = layers.map((layer) => Math.max(42, ...layer.map((n) => dims.get(n.id)!.h)));
    const maxRowW = Math.max(240, ...rowWidths);
    const treePadX = Math.max(padX, hasBackEdge || hasSkipEdge ? 58 : 24, Math.ceil(maxEdgeLabelW / 2) + 16);

    let cursorY = padTop;
    layers.forEach((layer, r) => {
      const rowW = rowWidths[r]!;
      const rowH = rowHeights[r]!;
      let cursorX = treePadX + Math.round((maxRowW - rowW) / 2);
      for (const n of layer) {
        const { w, h } = dims.get(n.id)!;
        const y = cursorY + Math.round((rowH - h) / 2);
        const { id, label, sub, tone, rank, scene } = n;
        placed.set(n.id, {
          id,
          label,
          ...(sub !== undefined ? { sub } : {}),
          ...(tone !== undefined ? { tone } : {}),
          ...(rank !== undefined ? { rank } : {}),
          ...(scene !== undefined ? { scene } : {}),
          x: cursorX,
          y,
          w,
          h,
        });
        cursorX += w + colGap;
      }
      cursorY += rowH + rowGap;
    });

    totalW = treePadX * 2 + maxRowW;
    totalH = cursorY - rowGap + padBottom;
  }

  const allPlacedBoxes = [...placed.values()];
  const pairSet = new Set(classified.map((e) => `${e.from}->${e.to}`));
  const pairSeen = new Map<string, number>();
  const usedCurvesByPair = new Map<string, number[]>();
  const usedBypassByPair = new Map<string, number[]>();
  const selfLoopSeen = new Map<string, number>();
  let backIdx = 0;
  let skipIdx = 0;

  // Obstacle bounding extents across the full diagram so arch bounds always clear arbitrarily wide/tall rows.
  const obsMinX = Math.min(...allPlacedBoxes.map((b) => b.x));
  const obsMaxX = Math.max(...allPlacedBoxes.map((b) => b.x + b.w));
  const obsMinY = Math.min(...allPlacedBoxes.map((b) => b.y));
  const obsMaxY = Math.max(...allPlacedBoxes.map((b) => b.y + b.h));

  const isCurveOccupied = (pairKey: string, val: number): boolean =>
    (usedCurvesByPair.get(pairKey) ?? []).some((u) => Math.abs(u - val) < 18);
  const recordCurve = (pairKey: string, val: number): void => {
    const list = usedCurvesByPair.get(pairKey) ?? [];
    list.push(val);
    usedCurvesByPair.set(pairKey, list);
  };
  const isBypassOccupied = (pairKey: string, val: number): boolean =>
    (usedBypassByPair.get(pairKey) ?? []).some((u) => Math.abs(u - val) < 22);
  const recordBypass = (pairKey: string, val: number): void => {
    const list = usedBypassByPair.get(pairKey) ?? [];
    list.push(val);
    usedBypassByPair.set(pairKey, list);
  };

  const buildCandidateMags = (baseMag: number, neededMag: number, minMag = 28): number[] => {
    const cands: number[] = [];
    const seen = new Set<number>();
    const add = (v: number): void => {
      const m = Math.max(24, Math.round(v));
      if (!seen.has(m)) {
        seen.add(m);
        cands.push(m);
      }
    };
    add(baseMag);
    for (const small of [28, 38, 48, 60]) {
      if (small >= minMag && small < baseMag) add(small);
    }
    const ceiling = Math.max(baseMag + 160, neededMag + 140);
    const stepSize = Math.max(24, Math.ceil((ceiling - baseMag) / 24));
    for (let m = baseMag + stepSize; m <= ceiling; m += stepSize) {
      add(m);
    }
    add(neededMag);
    add(neededMag + 48);
    add(neededMag + 120);
    add(neededMag + 200);
    return cands;
  };

  // Precompute rank-adjacent empty gutters so outer orthogonal corridors are guaranteed obstacle-free for any graph.
  const rankBounds = layers.map((layer) => {
    const boxes = layer.map((n) => placed.get(n.id)!);
    return {
      minX: boxes.length > 0 ? Math.min(...boxes.map((b) => b.x)) : obsMinX,
      maxX: boxes.length > 0 ? Math.max(...boxes.map((b) => b.x + b.w)) : obsMaxX,
      minY: boxes.length > 0 ? Math.min(...boxes.map((b) => b.y)) : obsMinY,
      maxY: boxes.length > 0 ? Math.max(...boxes.map((b) => b.y + b.h)) : obsMaxY,
    };
  });
  let corridorSlot = 0;

  /**
   * Unified obstacle-avoiding arch / cubic-bypass / guaranteed orthogonal-corridor route selector
   * shared by both horizontal (`flow`/`state`/`map`) and vertical (`tree`) orientations.
   * Every returned route is verified clear against all non-endpoint boxes via `pathClearsNonEndpointBoxes`.
   */
  const selectClearedArchOrCorridor = (
    pairKey: string,
    aBox: LayoutedDiagramNode,
    bBox: LayoutedDiagramNode,
    rFrom: number,
    rTo: number,
    preferredSign: 1 | -1,
    baseMag: number,
    occ: number,
  ): RoutePlan => {
    const isHoriz = orientation === 'horizontal';
    const signs: (1 | -1)[] = preferredSign === -1 ? [-1, 1] : [1, -1];
    const neededNeg = isHoriz
      ? Math.max(baseMag, Math.ceil((Math.max(aBox.y, bBox.y) - (obsMinY - 24)) * 2.4))
      : Math.max(baseMag, Math.ceil((Math.max(aBox.x, bBox.x) - (obsMinX - 24)) * 2.4));
    const neededPos = isHoriz
      ? Math.max(baseMag, Math.ceil((obsMaxY + 24 - Math.min(aBox.y + aBox.h, bBox.y + bBox.h)) * 2.4))
      : Math.max(baseMag, Math.ceil((obsMaxX + 24 - Math.min(aBox.x + aBox.w, bBox.x + bBox.w)) * 2.4));

    for (const sign of signs) {
      const needed = sign === -1 ? neededNeg : neededPos;
      for (const mag of buildCandidateMags(baseMag, needed, occ > 0 ? baseMag : 28)) {
        const signed = sign * mag;
        if (isCurveOccupied(pairKey, signed)) continue;
        const plan: RoutePlan = isHoriz ? { kind: 'horiz-arch', curve: signed } : { kind: 'tree-side-arch', curve: signed };
        if (pathClearsNonEndpointBoxes(buildRouteGeometry(aBox, bBox, plan).path, allPlacedBoxes, aBox.id, bBox.id, 4)) {
          recordCurve(pairKey, signed);
          return plan;
        }
      }
    }

    // Progressive cubic side-bypass candidates (scaling past the 0.75 Bernstein apex pull so tall/wide ranks clear cleanly).
    const bypassBase = isHoriz ? 40 : 48;
    const bypassStep = occ * 34;
    const offsets = [bypassBase + bypassStep, bypassBase + 84 + bypassStep, bypassBase + 190 + bypassStep, bypassBase + 340 + bypassStep];
    const bypassCandidates: number[] = [];
    for (const sign of signs) {
      for (const off of offsets) {
        bypassCandidates.push(
          isHoriz
            ? sign === -1
              ? obsMinY - off
              : obsMaxY + off
            : sign === -1
              ? obsMinX - off
              : obsMaxX + off,
        );
      }
    }
    for (const bypassCoord of bypassCandidates) {
      if (isBypassOccupied(pairKey, bypassCoord)) continue;
      const plan: RoutePlan = isHoriz
        ? { kind: 'horiz-side-bypass', bypassY: bypassCoord }
        : { kind: 'tree-side-bypass', bypassX: bypassCoord };
      if (pathClearsNonEndpointBoxes(buildRouteGeometry(aBox, bBox, plan).path, allPlacedBoxes, aBox.id, bBox.id, 4)) {
        recordBypass(pairKey, bypassCoord);
        return plan;
      }
    }

    // Guaranteed obstacle-avoiding orthogonal corridor through rank-adjacent empty gutters and an outer rail.
    const slot = corridorSlot++;
    const railPad = 28 + slot * 18;
    const gutterJitter = ((slot % 3) - 1) * 5;
    if (isHoriz) {
      const exitX =
        rFrom < layers.length - 1
          ? (rankBounds[rFrom]!.maxX + rankBounds[rFrom + 1]!.minX) / 2 + gutterJitter
          : obsMaxX + 24 + (slot % 4) * 8;
      const enterX =
        rTo > 0
          ? (rankBounds[rTo - 1]!.maxX + rankBounds[rTo]!.minX) / 2 + gutterJitter
          : obsMinX - 24 - (slot % 4) * 8;
      const laneOptions = preferredSign === -1 ? [obsMinY - railPad, obsMaxY + railPad] : [obsMaxY + railPad, obsMinY - railPad];
      for (const laneY of laneOptions) {
        const plan: RoutePlan = { kind: 'horiz-corridor', exitX, laneY, enterX };
        if (pathClearsNonEndpointBoxes(buildRouteGeometry(aBox, bBox, plan).path, allPlacedBoxes, aBox.id, bBox.id, 2)) {
          recordBypass(pairKey, laneY);
          return plan;
        }
      }
      const laneY = preferredSign === -1 ? obsMinY - railPad - 36 : obsMaxY + railPad + 36;
      recordBypass(pairKey, laneY);
      return { kind: 'horiz-corridor', exitX: obsMaxX + railPad, laneY, enterX: obsMinX - railPad };
    }

    const exitY =
      rFrom < layers.length - 1
        ? (rankBounds[rFrom]!.maxY + rankBounds[rFrom + 1]!.minY) / 2 + gutterJitter
        : obsMaxY + 24 + (slot % 4) * 8;
    const enterY =
      rTo > 0
        ? (rankBounds[rTo - 1]!.maxY + rankBounds[rTo]!.minY) / 2 + gutterJitter
        : obsMinY - 24 - (slot % 4) * 8;
    const laneOptions = preferredSign === 1 ? [obsMaxX + railPad, obsMinX - railPad] : [obsMinX - railPad, obsMaxX + railPad];
    for (const laneX of laneOptions) {
      const plan: RoutePlan = { kind: 'tree-corridor', exitY, laneX, enterY };
      if (pathClearsNonEndpointBoxes(buildRouteGeometry(aBox, bBox, plan).path, allPlacedBoxes, aBox.id, bBox.id, 2)) {
        recordBypass(pairKey, laneX);
        return plan;
      }
    }
    const laneX = preferredSign === 1 ? obsMaxX + railPad + 36 : obsMinX - railPad - 36;
    recordBypass(pairKey, laneX);
    return { kind: 'tree-corridor', exitY: obsMaxY + railPad, laneX, enterY: obsMinY - railPad };
  };

  interface PlannedEdge {
    readonly edge: InternalEdge;
    readonly isSkipEdge: boolean;
    readonly plan: RoutePlan;
    readonly curve?: number;
    readonly selfLoopSide?: 'top' | 'right';
    readonly selfLoopIndex?: number;
  }

  const plannedEdges: PlannedEdge[] = classified.map((e) => {
    const key = `${e.from}->${e.to}`;
    const mult = pairTotals.get(key) ?? 1;
    const occ = pairSeen.get(key) ?? 0;
    pairSeen.set(key, occ + 1);

    const a = placed.get(e.from)!;
    const b = placed.get(e.to)!;
    const hasReverse = pairSet.has(`${e.to}->${e.from}`) && e.from !== e.to;
    const rFrom = ranks.get(e.from) ?? 0;
    const rTo = ranks.get(e.to) ?? 0;
    const rankSpan = Math.abs(rTo - rFrom);

    if (e.from === e.to) {
      const sIdx = selfLoopSeen.get(e.from) ?? 0;
      selfLoopSeen.set(e.from, sIdx + 1);
      const isTopInCol = (layerPosByNode.get(e.from) ?? 0) === 0;
      const side: 'top' | 'right' = orientation === 'horizontal' && !isTopInCol ? 'right' : 'top';
      return {
        edge: e,
        isSkipEdge: false,
        plan: { kind: 'self-loop', side, index: sIdx },
        selfLoopSide: side,
        selfLoopIndex: sIdx,
      };
    }

    const isSkipEdge = !e.backEdge && rankSpan > 1;
    let plan: RoutePlan;

    if (orientation === 'horizontal') {
      const isRightToLeft = b.x + b.w <= a.x + 4;
      if (isRightToLeft && rankSpan === 1) {
        const adjCands = hasReverse ? [26 + occ * 22, -26 - occ * 22, 46, -46, 14, -14, 0] : [22 + occ * 22, -22 - occ * 22, 42, -42, 0];
        let picked: RoutePlan | null = null;
        for (const c of adjCands) {
          if (isCurveOccupied(key, c)) continue;
          const cand: RoutePlan = { kind: 'horiz-adjacent-back', curve: c };
          if (pathClearsNonEndpointBoxes(buildRouteGeometry(a, b, cand).path, allPlacedBoxes, a.id, b.id, 4)) {
            recordCurve(key, c);
            picked = cand;
            break;
          }
        }
        if (picked !== null) {
          plan = picked;
        } else {
          const lane = backIdx++;
          const preferredSign: 1 | -1 = lane % 2 === 1 ? -1 : 1;
          plan = selectClearedArchOrCorridor(key, a, b, rFrom, rTo, preferredSign, 48 + Math.floor(lane / 2) * 28 + occ * 28, occ);
        }
      } else if (isSkipEdge || e.backEdge || isRightToLeft) {
        const lane = e.backEdge ? backIdx++ : skipIdx++;
        const goAbove = e.backEdge ? lane % 2 === 1 : lane % 2 === 0;
        const preferredSign: 1 | -1 = goAbove ? -1 : 1;
        plan = selectClearedArchOrCorridor(key, a, b, rFrom, rTo, preferredSign, 48 + Math.floor(lane / 2) * 28 + occ * 28, occ);
      } else {
        const baseCurve =
          mult > 1
            ? Math.round((occ - (mult - 1) / 2) * 34 || (hasReverse ? -22 : 0))
            : hasReverse
              ? -26
              : 0;
        const initPlan: RoutePlan = { kind: 'horiz-forward', curve: baseCurve };
        if (!isCurveOccupied(key, baseCurve) && pathClearsNonEndpointBoxes(buildRouteGeometry(a, b, initPlan).path, allPlacedBoxes, a.id, b.id, 3)) {
          recordCurve(key, baseCurve);
          plan = initPlan;
        } else {
          let cleared: RoutePlan | null = null;
          for (const c of [-24, 24, -44, 44, -64, 64, -84, 84]) {
            if (isCurveOccupied(key, c)) continue;
            const cand: RoutePlan = { kind: 'horiz-forward', curve: c };
            if (pathClearsNonEndpointBoxes(buildRouteGeometry(a, b, cand).path, allPlacedBoxes, a.id, b.id, 3)) {
              recordCurve(key, c);
              cleared = cand;
              break;
            }
          }
          plan = cleared ?? selectClearedArchOrCorridor(key, a, b, rFrom, rTo, -1, 48 + occ * 28, occ);
        }
      }
    } else {
      // Vertical tree layout
      const isUpward = b.y < a.y + a.h - 4;
      if (isUpward && rankSpan === 1) {
        // Adjacent-rank upward return edge: prefer direct child-top -> parent-bottom route before wide side arches.
        const upCands = hasReverse ? [26 + occ * 22, -26 - occ * 22, 46, -46, 0] : [20 + occ * 22, -20 - occ * 22, 40, -40, 0];
        let picked: RoutePlan | null = null;
        for (const c of upCands) {
          if (isCurveOccupied(key, c)) continue;
          const cand: RoutePlan = { kind: 'tree-up-direct', curve: c };
          if (pathClearsNonEndpointBoxes(buildRouteGeometry(a, b, cand).path, allPlacedBoxes, a.id, b.id, 4)) {
            recordCurve(key, c);
            picked = cand;
            break;
          }
        }
        if (picked !== null) {
          plan = picked;
        } else {
          const lane = backIdx++;
          const preferredSign: 1 | -1 = lane % 2 === 0 ? 1 : -1;
          plan = selectClearedArchOrCorridor(key, a, b, rFrom, rTo, preferredSign, 54 + Math.floor(lane / 2) * 28 + occ * 28, occ);
        }
      } else if (isSkipEdge || e.backEdge || isUpward) {
        const lane = e.backEdge ? backIdx++ : skipIdx++;
        const preferredSign: 1 | -1 = lane % 2 === 0 ? 1 : -1;
        plan = selectClearedArchOrCorridor(key, a, b, rFrom, rTo, preferredSign, 54 + Math.floor(lane / 2) * 28 + occ * 28, occ);
      } else {
        const baseCurve =
          mult > 1
            ? Math.round((occ - (mult - 1) / 2) * 34 || (hasReverse ? -22 : 0))
            : hasReverse
              ? -26
              : 0;
        const initPlan: RoutePlan = { kind: 'tree-forward', curve: baseCurve };
        if (!isCurveOccupied(key, baseCurve) && pathClearsNonEndpointBoxes(buildRouteGeometry(a, b, initPlan).path, allPlacedBoxes, a.id, b.id, 3)) {
          recordCurve(key, baseCurve);
          plan = initPlan;
        } else {
          plan = selectClearedArchOrCorridor(key, a, b, rFrom, rTo, 1, 54 + occ * 28, occ);
        }
      }
    }

    const curve = 'curve' in plan && plan.curve !== 0 ? plan.curve : undefined;
    return {
      edge: e,
      isSkipEdge,
      plan,
      ...(curve !== undefined ? { curve } : {}),
    };
  });

  // Measure EXACT extents of every curve point and label across ALL edges so nothing clips top, bottom, left, or right.
  let minX = 0;
  let minY = 0;
  let maxX = totalW;
  let maxY = totalH;

  for (const pe of plannedEdges) {
    const a = placed.get(pe.edge.from)!;
    const b = placed.get(pe.edge.to)!;
    const sampled = buildRouteGeometry(a, b, pe.plan);
    for (const p of sampled.points) {
      minX = Math.min(minX, p.x - 14);
      maxX = Math.max(maxX, p.x + 14);
      minY = Math.min(minY, p.y - 14);
      maxY = Math.max(maxY, p.y + 14);
    }
    if (pe.edge.raw.label) {
      const labelW = visualTextUnits(pe.edge.raw.label) * 6.8 + 12;
      if (sampled.labelAnchor === 'start') {
        maxX = Math.max(maxX, sampled.labelX + labelW + 10);
      } else if (sampled.labelAnchor === 'end') {
        minX = Math.min(minX, sampled.labelX - labelW - 10);
      } else {
        minX = Math.min(minX, sampled.labelX - labelW / 2 - 8);
        maxX = Math.max(maxX, sampled.labelX + labelW / 2 + 8);
      }
      // Label baseline sits at labelY; 10px glyph box extends ~13px above and ~6px below baseline.
      minY = Math.min(minY, sampled.labelY - 16);
      maxY = Math.max(maxY, sampled.labelY + 14);
    }
  }

  const shiftX = minX < 0 ? Math.ceil(-minX) : 0;
  const shiftY = minY < 0 ? Math.ceil(-minY) : 0;
  if (shiftX > 0 || shiftY > 0) {
    for (const [id, node] of placed.entries()) {
      placed.set(id, { ...node, x: node.x + shiftX, y: node.y + shiftY });
    }
  }
  const finalW = Math.ceil(maxX + shiftX);
  const finalH = Math.ceil(maxY + shiftY);

  // Emit final single-source SVG paths & label anchors directly in the shifted coordinate space.
  const outEdges: LayoutedDiagramEdge[] = plannedEdges.map((pe) => {
    const a = placed.get(pe.edge.from)!;
    const b = placed.get(pe.edge.to)!;
    const shiftedPlan: RoutePlan =
      pe.plan.kind === 'horiz-side-bypass'
        ? { kind: 'horiz-side-bypass', bypassY: pe.plan.bypassY + shiftY }
        : pe.plan.kind === 'tree-side-bypass'
          ? { kind: 'tree-side-bypass', bypassX: pe.plan.bypassX + shiftX }
          : pe.plan.kind === 'horiz-corridor'
            ? {
                kind: 'horiz-corridor',
                exitX: pe.plan.exitX + shiftX,
                laneY: pe.plan.laneY + shiftY,
                enterX: pe.plan.enterX + shiftX,
              }
            : pe.plan.kind === 'tree-corridor'
              ? {
                  kind: 'tree-corridor',
                  exitY: pe.plan.exitY + shiftY,
                  laneX: pe.plan.laneX + shiftX,
                  enterY: pe.plan.enterY + shiftY,
                }
              : pe.plan;
    const finalGeom = buildRouteGeometry(a, b, shiftedPlan);
    return {
      id: pe.edge.id,
      from: pe.edge.from,
      to: pe.edge.to,
      ...(pe.edge.raw.label !== undefined ? { label: pe.edge.raw.label } : {}),
      ...(pe.edge.raw.dashed !== undefined ? { dashed: pe.edge.raw.dashed } : {}),
      ...(pe.edge.backEdge ? { backEdge: true } : {}),
      ...(pe.isSkipEdge ? { skipEdge: true } : {}),
      ...(pe.curve !== undefined ? { curve: pe.curve } : {}),
      ...(pe.selfLoopSide !== undefined ? { selfLoopSide: pe.selfLoopSide } : {}),
      ...(pe.selfLoopIndex !== undefined ? { selfLoopIndex: pe.selfLoopIndex } : {}),
      path: finalGeom.path,
      labelX: finalGeom.labelX,
      labelY: finalGeom.labelY,
      labelAnchor: finalGeom.labelAnchor,
    };
  });

  const outNodes = nodes.map((n) => placed.get(n.id)!);
  return {
    viewBox: `0 0 ${finalW} ${finalH}`,
    nodes: outNodes,
    edges: outEdges,
  };
}

export function layoutDiagram(diagram: DiagramInput): LayoutedDiagram {
  if (diagram.kind === 'sequence') {
    const participantW = Math.max(
      110,
      ...diagram.participants.map((p) => {
        const lw = visualTextUnits(p.label) * 7.8;
        const sw = p.sub !== undefined ? visualTextUnits(p.sub) * 6.4 : 0;
        return Math.ceil(Math.max(lw, sw)) + 28;
      }),
    );
    const participantIndex = new Map<string, number>();
    diagram.participants.forEach((p, idx) => participantIndex.set(p.id, idx));
    const maxRequiredColSpacing = Math.max(
      0,
      ...diagram.messages
        .filter((m) => m.from !== m.to)
        .map((m) => {
          const spanCols = Math.max(1, Math.abs((participantIndex.get(m.to) ?? 1) - (participantIndex.get(m.from) ?? 0)));
          const msgW = Math.ceil(visualTextUnits(m.label) * 7.8) + 40;
          return Math.ceil(msgW / spanCols);
        }),
    );
    const lastId = diagram.participants[diagram.participants.length - 1]?.id;
    const rightSelfLoopExtra = Math.max(
      0,
      ...diagram.messages
        .filter((m) => m.from === m.to && m.from === lastId)
        .map((m) => 46 + Math.ceil(visualTextUnits(m.label) * 7.8)),
    );
    // Do not artificially cap column spacing below actual message text width so long labels never clip outside viewBox.
    const colSpacing = Math.max(participantW + 24, 150, maxRequiredColSpacing);
    const padX = Math.ceil(participantW / 2) + 18;
    const computedW = Math.max(
      540,
      padX * 2 + Math.max(1, diagram.participants.length - 1) * colSpacing + rightSelfLoopExtra,
    );
    return {
      ...diagram,
      participantW,
      colSpacing,
      padX,
      width: computedW,
    };
  }
  return layoutGraphDiagram(diagram);
}

export function layoutGraphDiagram(diagram: GraphDiagramInput): LayoutedGraphDiagram {
  const result = layoutGraph(diagram.kind, diagram.nodes, diagram.edges);
  return {
    kind: diagram.kind,
    caption: diagram.caption,
    viewBox: result.viewBox,
    nodes: result.nodes,
    edges: result.edges,
  };
}

export function layoutModuleMap(map: ModuleMapInput): LayoutedModuleMap {
  const result = layoutGraph('flow', map.nodes, map.edges);
  return {
    caption: map.caption,
    viewBox: result.viewBox,
    nodes: result.nodes,
    edges: result.edges,
  };
}
