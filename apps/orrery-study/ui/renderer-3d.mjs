/**
 * Offline Three.js 3D WebGL Playful Low-Poly City Diorama Renderer (`REQ-orrery-map-surface-017`, `RFC9-50`).
 *
 * Aesthetic & Honesty Contract ("Strict Data-Backed Delight"):
 * - Warm sunlit Cities: Skylines / SimCity miniature diorama with real directional shadows (PCFSoftShadowMap).
 * - Multi-tier low-poly buildings (podium + tower + roof cap + procedural window facade texture) grounded
 *   strictly in real quantitative encodings (height, color, footprint).
 * - Pairwise-distinct visual anti-conflation (RFC9-24 / RFC9-32 / RFC9-56 / RFC9-57):
 *     * Execution scaffolding (RFC9-32): safety-orange diagonal truss frame reserved exclusively for Execution state.
 *     * Speculative work (RFC9-56): translucent sky-blue hollow wireframe cage + corner blueprint beacons.
 *     * Recent-churn activity cranes (RFC9-26): miniature yellow/steel tower cranes strictly on measured recent churn.
 *     * A -> B diff deltas (RFC9-57): emerald added rise, two-tone gold growth cap, coral shrunk ghost, dashed red deleted lot.
 *     * Unknown / unmapped lots (VIS-2 / RFC9-27): explicit neutral slate-grey hatched lot + `?` height stub, ZERO greenery, ZERO traffic.
 * - Road traffic pulses travel solely along static observed dependency edges (legended as static coupling, never runtime traces)
 *   and illuminate active story hops (separating Observed solid cyan paths from Inferred dashed gold paths).
 * - One-click Pure Data / Schematic Mode (`schematicMode: true`) strips greenery, cranes, and traffic immediately to zero ambient motion.
 * - Automatic graceful fallback to `CityCanvasRenderer` when WebGL is unavailable (`RFC9-46`).
 */
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  OrthographicCamera,
  PCFSoftShadowMap,
  Plane,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { computeLivingCityCues } from '../../../packages/orrery-core/dist/index.js';
import { CityCanvasRenderer, createDefaultCamera } from './renderer.mjs';

const THREE = {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  OrthographicCamera,
  PCFSoftShadowMap,
  Plane,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
};

export { createDefaultCamera };

const LIGHT_PALETTE = {
  sky: 0xd9e8f2,
  ground: 0xd5dfd1,
  slab: 0xe6e0d4,
  roadAsphalt: 0x47515c,
  roadLane: 0xf4efe2,
  sidewalk: 0xd8dce2,
  plinthCapability: 0xf1ece2,
  plinthShared: 0xe5ecf4,
  plinthDocs: 0xf6eedb,
  plinthVault: 0xdbe2ea,
  plinthUnknown: 0xb9c0c9,
  plinthContradiction: 0xf2d6d6,
  plinthRetired: 0xcfd4dc,
  parkLawn: 0x8ec37c,
  treeCanopyA: 0x3f8f4f,
  treeCanopyB: 0x57a860,
  treeCanopyC: 0x2f7541,
  treeTrunk: 0x7c5335,
  craneYellow: 0xf0ad1e,
  craneSteel: 0x374151,
  storyObserved: 0x0284c7,
  storyInferred: 0xd97706,
  proposalWire: 0x0ea5e9,
  executionScaffold: 0xea580c,
  diffAdded: 0x10b981,
  diffGrown: 0xf59e0b,
  diffShrunk: 0xf97316,
  diffDeleted: 0xef4444,
  selectGold: 0x2563eb,
  hoverCyan: 0x0284c7,
  sunColor: 0xfff5e0,
  hemiSky: 0xdff1ff,
  hemiGround: 0xc4b79e,
};

const DARK_PALETTE = {
  sky: 0x0f1726,
  ground: 0x131e2c,
  slab: 0x182436,
  roadAsphalt: 0x222e3e,
  roadLane: 0x64748b,
  sidewalk: 0x2d3b4e,
  plinthCapability: 0x1f2d40,
  plinthShared: 0x1e2e44,
  plinthDocs: 0x2b2920,
  plinthVault: 0x212a38,
  plinthUnknown: 0x2a3340,
  plinthContradiction: 0x3b2026,
  plinthRetired: 0x212730,
  parkLawn: 0x2d5b3e,
  treeCanopyA: 0x3a8552,
  treeCanopyB: 0x4fa366,
  treeCanopyC: 0x2d6b42,
  treeTrunk: 0x6b4b32,
  craneYellow: 0xf5b82e,
  craneSteel: 0x94a3b8,
  storyObserved: 0x38bdf8,
  storyInferred: 0xfbbf24,
  proposalWire: 0x38bdf8,
  executionScaffold: 0xf97316,
  diffAdded: 0x34d399,
  diffGrown: 0xfbbf24,
  diffShrunk: 0xfb923c,
  diffDeleted: 0xf87171,
  selectGold: 0x60a5fa,
  hoverCyan: 0x38bdf8,
  sunColor: 0xe2ecff,
  hemiSky: 0x94a3b8,
  hemiGround: 0x334155,
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function makeWindowFacadeTexture(lit, darkTheme) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle horizontal floor bands + crisp architectural windows
  const cols = 4;
  const rows = 8;
  const padX = 5;
  const padY = 5;
  const cellW = (c.width - padX * (cols + 1)) / cols;
  const cellH = (c.height - padY * (rows + 1)) / rows;
  for (let r = 0; r < rows; r += 1) {
    ctx.fillStyle = darkTheme ? 'rgba(12, 18, 28, 0.22)' : 'rgba(30, 41, 59, 0.08)';
    ctx.fillRect(0, padY + r * (cellH + padY) - 2, c.width, 1.5);
    for (let col = 0; col < cols; col += 1) {
      const x = padX + col * (cellW + padX);
      const y = padY + r * (cellH + padY);
      const warm = lit && ((r * 7 + col * 13) % 3 !== 0);
      if (warm) {
        ctx.fillStyle = darkTheme ? 'rgba(254, 240, 178, 0.92)' : 'rgba(255, 250, 224, 0.88)';
      } else {
        ctx.fillStyle = darkTheme ? 'rgba(15, 23, 42, 0.58)' : 'rgba(51, 65, 85, 0.28)';
      }
      ctx.fillRect(x, y, cellW, cellH);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHatchTexture(darkTheme) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = darkTheme ? '#475569' : '#c2c7ce';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = darkTheme ? '#64748b' : '#9aa2ad';
  ctx.lineWidth = 6;
  for (let i = -64; i < 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 64, 64);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoadStripeTexture(darkTheme) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = darkTheme ? '#1e293b' : '#4a5563';
  ctx.fillRect(0, 0, 64, 64);
  // Crisp curb lines
  ctx.fillStyle = darkTheme ? '#3b4a5e' : '#7b8794';
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillRect(0, 60, 64, 4);
  // Bright dashed center avenue stripe
  ctx.fillStyle = darkTheme ? '#94a3b8' : '#f7f2e4';
  ctx.fillRect(6, 29, 20, 6);
  ctx.fillRect(38, 29, 20, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function parseColorSafe(hex, fallback) {
  try {
    if (typeof hex === 'string' && hex.trim()) {
      return new THREE.Color(hex);
    }
  } catch {
    // fall through
  }
  return new THREE.Color(fallback);
}

function disposeObjectResources(obj, sharedGeos, sharedTexs) {
  if (obj.children && obj.children.length > 0) {
    for (const child of obj.children) {
      disposeObjectResources(child, sharedGeos, sharedTexs);
    }
  }
  if (obj.geometry && !sharedGeos.has(obj.geometry)) {
    obj.geometry.dispose();
  }
  const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
  for (const mat of mats) {
    if (mat.map && !sharedTexs.has(mat.map)) {
      mat.map.dispose();
    }
    mat.dispose();
  }
}

function clearGroup(group, sharedGeos, sharedTexs) {
  for (const child of group.children) {
    disposeObjectResources(child, sharedGeos, sharedTexs);
  }
  group.clear();
}

/**
 * Builds a connected planar street graph from `projection.roads` so every
 * diorama vehicle and story ground courier drives strictly along road asphalt
 * (never cutting through buildings or district plinths).
 */
function buildRoadGraph(roads) {
  const list = Array.isArray(roads) ? roads : [];
  const arterials = list.filter((r) => r && r.kind === 'arterial' && Number(r.width) >= 0.1 && Number(r.depth) >= 0.1);
  const source = arterials.length >= 2 ? arterials : list.filter((r) => r && Number(r.width) >= 0.1 && Number(r.depth) >= 0.1);
  const segments = source.map((r, idx) => {
    const rw = Number(r.width);
    const rd = Number(r.depth);
    const horizontal = rw >= rd;
    return horizontal
      ? { idx, horizontal: true, axis: r.z + rd / 2, min: r.x, max: r.x + rw, halfW: rd / 2 }
      : { idx, horizontal: false, axis: r.x + rw / 2, min: r.z, max: r.z + rd, halfW: rw / 2 };
  });

  const nodes = [];
  const nodeKeyToId = new Map();
  const getOrAddNode = (x, z) => {
    const kx = Math.round(x * 10);
    const kz = Math.round(z * 10);
    const key = `${kx},${kz}`;
    const existing = nodeKeyToId.get(key);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    nodes.push({ id, x, z });
    nodeKeyToId.set(key, id);
    return id;
  };

  // Track which intersection nodes lie on each road segment
  const segNodeSets = segments.map(() => new Set());
  const horiz = segments.filter((s) => s.horizontal);
  const vert = segments.filter((s) => !s.horizontal);

  // T-junction tolerance covers arterial inset/gap to adjacent ring/avenue centerlines
  for (const h of horiz) {
    for (const v of vert) {
      const tolH = Math.max(2.2, v.halfW * 2 + 0.6);
      const tolV = Math.max(2.2, h.halfW * 2 + 0.6);
      if (v.axis >= h.min - tolH && v.axis <= h.max + tolH && h.axis >= v.min - tolV && h.axis <= v.max + tolV) {
        const nid = getOrAddNode(v.axis, h.axis);
        segNodeSets[h.idx].add(nid);
        segNodeSets[v.idx].add(nid);
      }
    }
  }

  const adj = nodes.map(() => []);
  const segSortedNodes = segments.map((seg, idx) => {
    const ids = [...segNodeSets[idx]];
    ids.sort((a, b) => (seg.horizontal ? nodes[a].x - nodes[b].x : nodes[a].z - nodes[b].z));
    for (let i = 1; i < ids.length; i += 1) {
      const u = ids[i - 1];
      const v = ids[i];
      const dist = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
      if (dist > 0.01) {
        adj[u].push({ to: v, w: dist, segIdx: idx });
        adj[v].push({ to: u, w: dist, segIdx: idx });
      }
    }
    return ids;
  });

  // Compute connected span along each road segment so snapped curb points always lie on connected asphalt
  const segConnectedSpans = segments.map((seg, idx) => {
    const ids = segSortedNodes[idx];
    if (ids.length < 2) return null;
    const first = nodes[ids[0]];
    const last = nodes[ids[ids.length - 1]];
    return seg.horizontal ? { lo: first.x, hi: last.x } : { lo: first.z, hi: last.z };
  });

  return { segments, nodes, adj, segSortedNodes, segConnectedSpans };
}

function snapPointToRoadGraph(graph, wx, wz) {
  if (!graph || graph.nodes.length < 2) return null;
  let best = null;
  for (let i = 0; i < graph.segments.length; i += 1) {
    const span = graph.segConnectedSpans[i];
    if (!span) continue;
    const seg = graph.segments[i];
    const px = seg.horizontal ? clamp(wx, span.lo, span.hi) : seg.axis;
    const pz = seg.horizontal ? seg.axis : clamp(wz, span.lo, span.hi);
    const d2 = (px - wx) * (px - wx) + (pz - wz) * (pz - wz);
    if (!best || d2 < best.d2) {
      best = { segIdx: i, x: px, z: pz, coord: seg.horizontal ? px : pz, d2 };
    }
  }
  return best;
}

function findBracketingNodes(graph, snap) {
  const seg = graph.segments[snap.segIdx];
  const ids = graph.segSortedNodes[snap.segIdx];
  if (!ids || ids.length === 0) return [];
  let prev = ids[0];
  let next = ids[ids.length - 1];
  for (const nid of ids) {
    const c = seg.horizontal ? graph.nodes[nid].x : graph.nodes[nid].z;
    if (c <= snap.coord + 1e-4) prev = nid;
    if (c >= snap.coord - 1e-4) {
      next = nid;
      break;
    }
  }
  return prev === next ? [prev] : [prev, next];
}

function routeOnRoadGraph(graph, fromX, fromZ, toX, toZ, y, laneOffset = 0.42) {
  const s = snapPointToRoadGraph(graph, fromX, fromZ);
  const e = snapPointToRoadGraph(graph, toX, toZ);
  if (!s || !e) return null;

  const baseCount = graph.nodes.length;
  const startId = baseCount;
  const endId = baseCount + 1;
  const totalNodes = baseCount + 2;

  const extraEdges = new Map();
  const addExtra = (u, v, w) => {
    if (!extraEdges.has(u)) extraEdges.set(u, []);
    extraEdges.get(u).push({ to: v, w });
  };

  for (const nid of findBracketingNodes(graph, s)) {
    const n = graph.nodes[nid];
    const d = Math.hypot(n.x - s.x, n.z - s.z);
    addExtra(startId, nid, d);
    addExtra(nid, startId, d);
  }
  for (const nid of findBracketingNodes(graph, e)) {
    const n = graph.nodes[nid];
    const d = Math.hypot(n.x - e.x, n.z - e.z);
    addExtra(nid, endId, d);
    addExtra(endId, nid, d);
  }
  if (s.segIdx === e.segIdx) {
    const d = Math.hypot(e.x - s.x, e.z - s.z);
    addExtra(startId, endId, d);
  }

  // Dijkstra on the compact street graph (~20-80 nodes)
  const dist = new Float64Array(totalNodes).fill(Infinity);
  const prev = new Int32Array(totalNodes).fill(-1);
  const visited = new Uint8Array(totalNodes);
  dist[startId] = 0;

  for (let step = 0; step < totalNodes; step += 1) {
    let u = -1;
    let bestD = Infinity;
    for (let i = 0; i < totalNodes; i += 1) {
      if (!visited[i] && dist[i] < bestD) {
        bestD = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endId) break;
    visited[u] = 1;

    if (u < baseCount) {
      for (const edge of graph.adj[u]) {
        const nd = bestD + edge.w;
        if (nd < dist[edge.to]) {
          dist[edge.to] = nd;
          prev[edge.to] = u;
        }
      }
    }
    const ex = extraEdges.get(u);
    if (ex) {
      for (const edge of ex) {
        const nd = bestD + edge.w;
        if (nd < dist[edge.to]) {
          dist[edge.to] = nd;
          prev[edge.to] = u;
        }
      }
    }
  }

  if (!Number.isFinite(dist[endId]) || dist[endId] < 0.8) return null;

  // Reconstruct centerline path and simplify collinear waypoints
  const rawPts = [];
  for (let cur = endId; cur !== -1; cur = prev[cur]) {
    if (cur === startId) rawPts.push({ x: s.x, z: s.z });
    else if (cur === endId) rawPts.push({ x: e.x, z: e.z });
    else rawPts.push({ x: graph.nodes[cur].x, z: graph.nodes[cur].z });
  }
  rawPts.reverse();

  const clean = [];
  for (const pt of rawPts) {
    const prevPt = clean[clean.length - 1];
    if (prevPt && Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z) < 0.05) continue;
    clean.push(pt);
  }
  const simplified = [];
  for (let i = 0; i < clean.length; i += 1) {
    if (i > 0 && i < clean.length - 1) {
      const a = simplified[simplified.length - 1];
      const b = clean[i];
      const c = clean[i + 1];
      const cross = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
      if (cross < 0.05) continue;
    }
    simplified.push(clean[i]);
  }
  if (simplified.length < 2) return null;

  // Offset into right-hand driving lane (`(-dz, dx)` in X-right/Z-down coords)
  const segDirs = [];
  for (let i = 0; i < simplified.length - 1; i += 1) {
    const dx = simplified[i + 1].x - simplified[i].x;
    const dz = simplified[i + 1].z - simplified[i].z;
    const len = Math.hypot(dx, dz) || 1;
    segDirs.push({ nx: -dz / len, nz: dx / len });
  }

  const points = simplified.map((pt, i) => {
    let ox = 0;
    let oz = 0;
    if (i === 0) {
      ox = segDirs[0].nx * laneOffset;
      oz = segDirs[0].nz * laneOffset;
    } else if (i === simplified.length - 1) {
      const last = segDirs[segDirs.length - 1];
      ox = last.nx * laneOffset;
      oz = last.nz * laneOffset;
    } else {
      const n1 = segDirs[i - 1];
      const n2 = segDirs[i];
      // Exact orthogonal miter intersection keeps cars squarely inside the intersection box
      ox = (n1.nx + n2.nx) * laneOffset;
      oz = (n1.nz + n2.nz) * laneOffset;
    }
    return new THREE.Vector3(pt.x + ox, y, pt.z + oz);
  });

  const segLens = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const l = points[i].distanceTo(points[i + 1]);
    segLens.push(l);
    total += l;
  }
  if (total < 0.8) return null;
  return { points, segLens, total };
}

export class City3DRenderer {
  canvas;
  overlayCanvas = null;
  overlayCtx = null;
  fallback2d = null;
  isWebGL = false;
  widthCss = 1;
  heightCss = 1;

  renderer = null;
  scene = null;
  orthoCamera = null;
  sunLight = null;
  hemiLight = null;
  fillLight = null;

  groundMesh = null;
  staticGroup = null;
  buildingsGroup = null;
  dioramaGroup = null;
  overlay3dGroup = null;
  storyGroup = null;
  proposalGroup = null;
  trafficGroup = null;

  pickables = [];
  raycaster = new THREE.Raycaster();
  lastState = null;
  lastProjectionKey = '';
  lastSceneKey = '';
  lastTheme = '';
  livingCues = null;
  roadGraph = null;
  sharedGeos = null;
  sharedTexs = null;

  // Shared reusable geometries & cached textures
  boxGeo = new THREE.BoxGeometry(1, 1, 1);
  coneGeo = new THREE.ConeGeometry(0.58, 1.35, 6);
  sphereGeo = new THREE.IcosahedronGeometry(0.52, 0);
  cylGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.58, 5);
  carGeo = new THREE.BoxGeometry(0.68, 0.34, 0.40);
  packetGeo = new THREE.OctahedronGeometry(0.42, 0);
  roofPrismGeo = new THREE.ConeGeometry(0.74, 0.62, 4);

  textures = {
    lightLit: null,
    lightDim: null,
    darkLit: null,
    darkDim: null,
    hatchLight: null,
    hatchDark: null,
    roadLight: null,
    roadDark: null,
  };

  craneJibs = [];
  trafficVehicles = [];
  storyPackets = [];
  animRaf = 0;
  lastAnimTime = 0;
  elapsedSec = 0;
  resizeObserver = null;

  constructor(canvas) {
    this.canvas = canvas;
    try {
      // Probe WebGL 2 availability on a detached canvas first (matching Three.js 0.187's WebGL 2
      // requirement; `Codex D3`) and immediately release the probe context via `WEBGL_lose_context`
      // (`agy R4-4`) so headless/non-WebGL2 browsers fall back cleanly to CityCanvasRenderer with
      // zero console errors.
      const probeCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
      const probeGl = probeCanvas ? probeCanvas.getContext('webgl2') : null;
      const hasWebGl2 = Boolean(probeGl);
      if (probeGl && typeof probeGl.getExtension === 'function') {
        try {
          probeGl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          // ignore probe context release errors
        }
      }
      if (!hasWebGl2) throw new Error('webgl2-unavailable');
      const glRenderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      glRenderer.shadowMap.enabled = true;
      glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
      glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      glRenderer.toneMappingExposure = 1.06;
      this.renderer = glRenderer;
      this.isWebGL = true;
      if (canvas?.dataset) canvas.dataset.renderer = 'webgl2';

      this.scene = new THREE.Scene();
      this.orthoCamera = new THREE.OrthographicCamera(-20, 20, 15, -15, -400, 600);

      // Warm sunlit diorama lighting rig
      this.hemiLight = new THREE.HemisphereLight(LIGHT_PALETTE.hemiSky, LIGHT_PALETTE.hemiGround, 0.85);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(LIGHT_PALETTE.sunColor, 1.35);
      this.sunLight.position.set(42, 68, 36);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.04;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 260;
      const d = 65;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      this.fillLight = new THREE.DirectionalLight(0xcbe0ff, 0.32);
      this.fillLight.position.set(-36, 28, -30);
      this.scene.add(this.fillLight);

      this.staticGroup = new THREE.Group();
      this.buildingsGroup = new THREE.Group();
      this.dioramaGroup = new THREE.Group();
      this.overlay3dGroup = new THREE.Group();
      this.storyGroup = new THREE.Group();
      this.proposalGroup = new THREE.Group();
      this.trafficGroup = new THREE.Group();

      this.scene.add(
        this.staticGroup,
        this.buildingsGroup,
        this.dioramaGroup,
        this.overlay3dGroup,
        this.storyGroup,
        this.proposalGroup,
        this.trafficGroup,
      );

      // Ground diorama plinth
      const gGeo = new THREE.PlaneGeometry(520, 520);
      const gMat = new THREE.MeshStandardMaterial({
        color: LIGHT_PALETTE.ground,
        roughness: 0.94,
        metalness: 0.0,
      });
      this.groundMesh = new THREE.Mesh(gGeo, gMat);
      this.groundMesh.rotation.x = -Math.PI / 2;
      this.groundMesh.position.y = -0.06;
      this.groundMesh.receiveShadow = true;
      this.scene.add(this.groundMesh);

      // Build procedural offline textures once (zero network fetches)
      this.textures.lightLit = makeWindowFacadeTexture(true, false);
      this.textures.lightDim = makeWindowFacadeTexture(false, false);
      this.textures.darkLit = makeWindowFacadeTexture(true, true);
      this.textures.darkDim = makeWindowFacadeTexture(false, true);
      this.textures.hatchLight = makeHatchTexture(false);
      this.textures.hatchDark = makeHatchTexture(true);
      this.textures.roadLight = makeRoadStripeTexture(false);
      this.textures.roadDark = makeRoadStripeTexture(true);

      this.sharedGeos = new Set([
        this.boxGeo,
        this.coneGeo,
        this.sphereGeo,
        this.cylGeo,
        this.carGeo,
        this.packetGeo,
        this.roofPrismGeo,
      ]);
      this.sharedTexs = new Set(Object.values(this.textures).filter(Boolean));

      // Attach crisp 2D overlay canvas above WebGL canvas for DPR-sharp literal labels & badges
      this.attachLabelOverlay();
      if (typeof ResizeObserver === 'function') {
        this.resizeObserver = new ResizeObserver(() => {
          if (this.syncSizeIfNeeded() && this.lastState && this.renderer && this.orthoCamera) {
            this.syncCamera(this.lastState.camera);
            this.renderer.render(this.scene, this.orthoCamera);
            this.drawLabelOverlay(this.lastState);
          }
        });
        this.resizeObserver.observe(this.canvas);
      }
    } catch {
      // Graceful non-WebGL fallback (RFC9-46)
      this.isWebGL = false;
      this.fallback2d = new CityCanvasRenderer(canvas);
      if (canvas?.dataset) canvas.dataset.renderer = 'canvas2d';
    }
  }

  attachLabelOverlay() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    let ov = parent.querySelector('canvas.orrery-label-overlay');
    if (!ov) {
      ov = document.createElement('canvas');
      ov.className = 'orrery-label-overlay';
      ov.setAttribute('aria-hidden', 'true');
      ov.style.position = 'absolute';
      ov.style.inset = '0';
      ov.style.width = '100%';
      ov.style.height = '100%';
      ov.style.pointerEvents = 'none';
      ov.style.zIndex = '2';
      parent.appendChild(ov);
    }
    this.overlayCanvas = ov;
    this.overlayCtx = ov.getContext('2d');
  }

  syncSizeIfNeeded() {
    if (!this.isWebGL) return false;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    const overlayMismatch =
      !this.overlayCanvas ||
      this.overlayCanvas.width !== targetW ||
      this.overlayCanvas.height !== targetH;
    const webglMismatch =
      this.canvas.width !== targetW ||
      this.canvas.height !== targetH;
    if (cssW !== this.widthCss || cssH !== this.heightCss || overlayMismatch || webglMismatch) {
      if (!this.overlayCanvas) this.attachLabelOverlay();
      this.resize();
      return true;
    }
    return false;
  }

  resize() {
    if (!this.isWebGL && this.fallback2d) {
      this.fallback2d.resize();
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    this.widthCss = Math.max(1, Math.round(rect.width));
    this.heightCss = Math.max(1, Math.round(rect.height));
    if (this.renderer) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(this.widthCss, this.heightCss, false);
    }
    if (this.overlayCanvas && this.overlayCtx) {
      const targetW = Math.round(this.widthCss * dpr);
      const targetH = Math.round(this.heightCss * dpr);
      if (this.overlayCanvas.width !== targetW || this.overlayCanvas.height !== targetH) {
        this.overlayCanvas.width = targetW;
        this.overlayCanvas.height = targetH;
      }
      this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  syncCamera(camera) {
    if (!this.orthoCamera) return;
    const zoom = Math.max(2.5, camera.zoom || 12);
    const halfW = this.widthCss / (2 * zoom);
    const halfH = this.heightCss / (2 * zoom);
    this.orthoCamera.left = -halfW;
    this.orthoCamera.right = halfW;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.near = -400;
    this.orthoCamera.far = 600;
    this.orthoCamera.updateProjectionMatrix();

    // Place orthographic camera along Civ-style yaw/pitch orbit vector
    const dist = 110;
    const pitch = Math.max(0.28, Math.min(Math.PI * 0.495, camera.pitch ?? 0.78));
    const yaw = camera.yaw ?? 0;
    const horiz = dist * Math.cos(pitch);
    const camX = camera.targetX - Math.sin(yaw) * horiz;
    const camY = dist * Math.sin(pitch);
    const camZ = camera.targetZ + Math.cos(yaw) * horiz;

    this.orthoCamera.position.set(camX, camY, camZ);
    this.orthoCamera.lookAt(camera.targetX, 0, camera.targetZ);
    this.orthoCamera.updateMatrixWorld();
  }

  unprojectToGround(clientX, clientY, camera) {
    if (!this.isWebGL && this.fallback2d) {
      return this.fallback2d.unprojectToGround(clientX, clientY, camera);
    }
    this.syncCamera(camera);
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.orthoCamera);
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(groundPlane, out);
    if (hit) {
      return { x: out.x, z: out.z };
    }
    return { x: camera.targetX, z: camera.targetZ };
  }

  hitTest(clientX, clientY) {
    if (!this.isWebGL && this.fallback2d) {
      return this.fallback2d.hitTest(clientX, clientY);
    }
    if (!this.orthoCamera) {
      return { kind: 'none', id: null };
    }
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    // Check moving road vehicles by generous screen-space proximity (16px radius) so small cars are effortless to click!
    let closestVehicle = null;
    let closestVehDist = 16;
    if (this.trafficVehicles.length > 0) {
      for (const v of this.trafficVehicles) {
        if (!v.meta || !v.mesh) continue;
        const scr = this.projectToScreen(v.mesh.position.x, v.mesh.position.y, v.mesh.position.z);
        if (!scr.visible) continue;
        const d = Math.hypot(scr.x - localX, scr.y - localY);
        if (d < closestVehDist) {
          closestVehDist = d;
          closestVehicle = v;
        }
      }
    }

    if (this.pickables.length === 0) {
      return closestVehicle ? { kind: 'vehicle', id: closestVehicle.id, vehicle: closestVehicle.meta } : { kind: 'none', id: null };
    }
    const ndcX = (localX / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -(localY / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.orthoCamera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    const bHit = hits.find((h) => h.object.userData?.kind === 'building' || h.object.userData?.kind === 'proposal-item');

    // Direct click on a road vehicle (within 10px even near a tower base, or 16px when not hitting a building/proposal) wins over empty road/plinth
    if (closestVehicle && (!bHit || closestVehDist <= 10)) {
      return { kind: 'vehicle', id: closestVehicle.id, vehicle: closestVehicle.meta };
    }
    if (hits.length > 0) {
      const pick = bHit ?? hits[0];
      if (pick?.object?.userData?.kind && pick.object.userData.id) {
        return { kind: pick.object.userData.kind, id: pick.object.userData.id };
      }
    }
    return { kind: 'none', id: null };
  }

  getVehiclePosition(vehicleId) {
    if (!vehicleId) return null;
    const v = this.trafficVehicles.find((item) => item.id === vehicleId);
    if (!v || !v.mesh) return null;
    return { x: v.mesh.position.x, z: v.mesh.position.z };
  }

  projectToScreen(wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz);
    v.project(this.orthoCamera);
    return {
      x: (v.x * 0.5 + 0.5) * this.widthCss,
      y: (-v.y * 0.5 + 0.5) * this.heightCss,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  getLivingCues() {
    return this.livingCues;
  }

  rebuildStaticCity(projection, palette, darkTheme) {
    clearGroup(this.staticGroup, this.sharedGeos, this.sharedTexs);

    // Center shadow frustum around city bounds
    const cx = (projection.bounds.minX + projection.bounds.maxX) / 2;
    const cz = (projection.bounds.minZ + projection.bounds.maxZ) / 2;
    const span = Math.max(
      24,
      projection.bounds.maxX - projection.bounds.minX,
      projection.bounds.maxZ - projection.bounds.minZ,
    );
    const halfExtent = Math.max(36, span * 0.72);
    this.sunLight.position.set(cx + halfExtent * 0.85, Math.max(48, halfExtent * 1.15), cz + halfExtent * 0.65);
    this.sunLight.target.position.set(cx, 0, cz);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.shadow.camera.left = -halfExtent;
    this.sunLight.shadow.camera.right = halfExtent;
    this.sunLight.shadow.camera.top = halfExtent;
    this.sunLight.shadow.camera.bottom = -halfExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    // Elevated diorama architectural table slab under city
    const padW = Math.max(32, projection.bounds.maxX - projection.bounds.minX + 10);
    const padD = Math.max(32, projection.bounds.maxZ - projection.bounds.minZ + 10);
    const padMesh = new THREE.Mesh(
      this.boxGeo,
      new THREE.MeshStandardMaterial({
        color: palette.slab,
        roughness: 0.92,
      }),
    );
    padMesh.scale.set(padW, 0.36, padD);
    padMesh.position.set(cx, -0.18, cz);
    padMesh.receiveShadow = true;
    padMesh.castShadow = true;
    this.staticGroup.add(padMesh);

    // Crisp municipal roads with dashed center stripes (CityRoad: { x, z, width, depth, kind })
    const roadTex = darkTheme ? this.textures.roadDark : this.textures.roadLight;
    for (const road of projection.roads || []) {
      const rw = Number(road.width) || 0;
      const rd = Number(road.depth) || 0;
      if (rw < 0.1 || rd < 0.1) continue;
      const horizontal = rw >= rd;
      const len = horizontal ? rw : rd;
      const breadth = horizontal ? rd : rw;
      const tex = roadTex ? roadTex.clone() : null;
      if (tex) {
        tex.needsUpdate = true;
        tex.repeat.set(Math.max(1, Math.round(len / 3.0)), 1);
      }
      const mat = new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : palette.roadAsphalt,
        map: tex,
        roughness: 0.88,
      });
      const rMesh = new THREE.Mesh(this.boxGeo, mat);
      rMesh.scale.set(len, 0.06, breadth);
      rMesh.position.set(road.x + rw / 2, road.kind === 'arterial' ? 0.04 : 0.03, road.z + rd / 2);
      if (!horizontal) {
        rMesh.rotation.y = Math.PI / 2;
      }
      rMesh.receiveShadow = true;
      this.staticGroup.add(rMesh);
    }
    this.roadGraph = buildRoadGraph(projection.roads || []);

    // Raised district plinths & sidewalks (Unknown gets explicit grey hatched pad)
    const hatchTex = darkTheme ? this.textures.hatchDark : this.textures.hatchLight;
    for (const d of projection.districts) {
      const isUnknown =
        d.kind === 'unmapped' ||
        d.kind === 'placement-undeclared' ||
        d.vacantSpec ||
        d.reservedFuture ||
        d.observedCount === 0;
      const baseColor =
        isUnknown
          ? palette.plinthUnknown
          : d.kind === 'contradiction'
            ? palette.plinthContradiction
            : d.kind === 'docs'
              ? palette.plinthDocs
              : d.kind === 'vault'
                ? palette.plinthVault
                : d.kind === 'shared'
                  ? palette.plinthShared
                  : d.kind === 'retired-ghost'
                    ? palette.plinthRetired
                    : palette.plinthCapability;

      // Sidewalk curb plinth
      const curbMesh = new THREE.Mesh(
        this.boxGeo,
        new THREE.MeshStandardMaterial({
          color: palette.sidewalk,
          roughness: 0.88,
        }),
      );
      curbMesh.scale.set(d.width + 0.48, 0.14, d.depth + 0.48);
      curbMesh.position.set(d.x + d.width / 2, 0.07, d.z + d.depth / 2);
      curbMesh.receiveShadow = true;
      this.staticGroup.add(curbMesh);

      const padMat = new THREE.MeshStandardMaterial({
        color: isUnknown ? 0xffffff : baseColor,
        map: isUnknown ? hatchTex : null,
        roughness: 0.86,
        transparent: Boolean(d.reservedFuture || d.retired),
        opacity: d.reservedFuture ? 0.42 : d.retired ? 0.55 : 1.0,
      });
      const plinth = new THREE.Mesh(this.boxGeo, padMat);
      plinth.scale.set(d.width, 0.12, d.depth);
      plinth.position.set(d.x + d.width / 2, 0.15, d.z + d.depth / 2);
      plinth.receiveShadow = true;
      plinth.userData = { kind: 'district', id: d.id };
      this.staticGroup.add(plinth);
      this.pickables.push(plinth);

      // Subtle architectural border outline for vacant/reserved/contradiction districts
      if (isUnknown || d.kind === 'contradiction' || d.unadopted) {
        const edges = new THREE.EdgesGeometry(this.boxGeo);
        const lineMat = new THREE.LineBasicMaterial({
          color: d.kind === 'contradiction' ? palette.diffDeleted : darkTheme ? 0x64748b : 0x64748b,
        });
        const wire = new THREE.LineSegments(edges, lineMat);
        wire.scale.set(d.width + 0.04, 0.16, d.depth + 0.04);
        wire.position.set(d.x + d.width / 2, 0.16, d.z + d.depth / 2);
        this.staticGroup.add(wire);
      }
    }
  }

  rebuildBuildingsAndDiorama(state, palette, darkTheme) {
    const {
      projection,
      selectedBuildingId,
      hoveredBuildingId,
      deltaAddedIds,
      deltaChangedIds,
      timelapseDiff,
      schematicMode,
      morph,
      activeProposal,
      selectedProposalItemId,
      activeStory,
      activeStoryStepIndex,
      activeTrace,
      activeTraceSpanId,
      activePr,
      prFocusMode,
      prShowArcs,
    } = state;

    clearGroup(this.buildingsGroup, this.sharedGeos, this.sharedTexs);
    clearGroup(this.dioramaGroup, this.sharedGeos, this.sharedTexs);
    clearGroup(this.overlay3dGroup, this.sharedGeos, this.sharedTexs);
    clearGroup(this.proposalGroup, this.sharedGeos, this.sharedTexs);
    clearGroup(this.storyGroup, this.sharedGeos, this.sharedTexs);
    clearGroup(this.trafficGroup, this.sharedGeos, this.sharedTexs);
    this.craneJibs = [];
    this.trafficVehicles = [];
    this.storyPackets = [];

    // Rebuild pickables list keeping only district plinths from staticGroup
    this.pickables = this.staticGroup.children.filter((obj) => obj.userData?.kind === 'district');

    // Compute Strict Data-Backed Delight cues (RFC9-26 / RFC9-50)
    const cues = computeLivingCityCues(projection, {
      churnWindowDays: 14,
      deltaAddedIds,
      deltaChangedIds,
      maxTrafficRoutes: 44,
    });
    this.livingCues = cues;
    const recentChurnSet = new Set(cues.recentChurnBuildingIds);

    // Match app.mjs exact data contract: timelapseDiff.byFileId (Map) + morph.progress & morph.fromPositions (Map by fileId)
    const diffByFileId = timelapseDiff?.byFileId instanceof Map ? timelapseDiff.byFileId : null;
    const morphT = morph ? easeOutCubic(morph.progress ?? morph.t ?? 1) : 1;
    const fromPositions = morph?.fromPositions instanceof Map ? morph.fromPositions : null;

    const texLit = darkTheme ? this.textures.darkLit : this.textures.lightLit;
    const texDim = darkTheme ? this.textures.darkDim : this.textures.lightDim;
    const hatchTex = darkTheme ? this.textures.hatchDark : this.textures.hatchLight;

    const buildingPositions = new Map();
    const isSuperseded = projection.evaluation?.freshness === 'superseded';
    const activeLens = projection.lensId || 'architecture';
    const prActive = Boolean(activePr && Array.isArray(activePr.files));
    const prFocusOn = Boolean(prActive && prFocusMode !== false);

    for (const b of projection.buildings) {
      const prev = fromPositions?.get(b.fileId);
      // CityBuilding.x / .z are min-corner parcel coords -> place BoxGeometry center at (x + width/2, z + depth/2)!
      const minX = prev ? lerp(prev.x, b.x, morphT) : b.x;
      const minZ = prev ? lerp(prev.z, b.z, morphT) : b.z;
      const wx = minX + b.width / 2;
      const wz = minZ + b.depth / 2;
      const isDeltaAdded = Boolean(deltaAddedIds?.has(b.fileId) || deltaAddedIds?.has(b.id));
      const targetH = Math.max(0.45, b.height * 0.78);
      const prevH = prev ? Math.max(0.45, (prev.height ?? b.height) * 0.78) : (isDeltaAdded ? 0.1 : targetH);
      const h = lerp(prevH, targetH, morphT);
      const w = Math.max(0.55, b.width * 0.86);
      const d = Math.max(0.55, b.depth * 0.86);

      buildingPositions.set(b.id, { x: wx, y: 0.21 + h, z: wz, w, d, h });

      const prEntry = prActive ? (activePr.byBuildingId?.[b.id] || activePr.byFileId?.[b.fileId] || null) : null;
      const prLens = prEntry ? (prEntry.lensShading?.[activeLens] || prEntry.lensShading?.architecture || null) : null;
      const prBlastCaller = prActive ? (activePr.blastRadiusByBuildingId?.[b.id] || null) : null;
      const isPrBlastHighlighted = Boolean(prBlastCaller && activeLens === 'coupling');

      const isUnknown = prEntry && prLens
        ? prLens.epistemicLabel === 'unknown'
        : b.epistemicLabel === 'unknown' || b.heightUnknown || b.colorUnknown;
      const isSelected = b.id === selectedBuildingId;
      const isHovered = b.id === hoveredBuildingId;
      const diffEntry = diffByFileId?.get(b.fileId);
      const isAdded = Boolean(isDeltaAdded || diffEntry?.kind === 'added');
      const isGrown = diffEntry?.kind === 'grew';
      const isShrunk = diffEntry?.kind === 'shrunk';
      const isDimmedByPr = Boolean(
        prFocusOn && !prEntry && !isPrBlastHighlighted && !isSelected && !isHovered,
      );
      const isDimmedByDiffFocus = Boolean(
        isDimmedByPr ||
        (timelapseDiff?.focusMode && diffEntry && diffEntry.kind === 'unchanged' && !isSelected && !isHovered),
      );

      let baseCol = parseColorSafe(b.color, darkTheme ? 0x64748b : 0x7c8ea0);
      if (prEntry && prLens) {
        if (isUnknown) {
          baseCol = new THREE.Color(darkTheme ? 0xe2e8f0 : 0xf1f5f9);
        } else {
          baseCol = parseColorSafe(prLens.color, baseCol.getHex());
        }
      } else if (isPrBlastHighlighted) {
        baseCol = new THREE.Color(darkTheme ? 0xe879f9 : 0xa21caf);
      } else if (isDimmedByPr) {
        baseCol = new THREE.Color(darkTheme ? 0x334155 : 0x94a3b8);
      } else if (isUnknown) {
        // Never multiply dark color × dark hatch texture (crushes luminance to near-black in dark mode)
        baseCol = new THREE.Color(darkTheme ? 0xe2e8f0 : 0xf1f5f9);
      } else if (isSuperseded) {
        baseCol.lerp(new THREE.Color(0x7c8a9a), 0.28);
      }
      if (!prEntry && isAdded) {
        baseCol.lerp(new THREE.Color(palette.diffAdded), 0.42);
      }

      const settled = !isUnknown && (b.lastCommitDaysAgo === null || b.lastCommitDaysAgo > 14);
      const useFacade = !schematicMode && !isUnknown && !isDimmedByPr && b.resourceKind === 'code' && h >= 0.7;

      const mat = new THREE.MeshStandardMaterial({
        color: baseCol,
        map: isUnknown ? hatchTex : useFacade ? (settled ? texLit : texDim) : null,
        roughness: isUnknown ? 0.85 : b.resourceKind === 'doc' ? 0.75 : 0.62,
        metalness: b.resourceKind === 'code' ? 0.08 : 0.02,
        transparent: isDimmedByDiffFocus,
        opacity: isDimmedByPr ? 0.26 : isDimmedByDiffFocus ? 0.34 : 1.0,
        emissive: isSelected
          ? new THREE.Color(palette.selectGold)
          : isHovered
            ? new THREE.Color(palette.hoverCyan)
            : prEntry && prLens && !isUnknown
              ? parseColorSafe(prLens.color, 0x36809e)
              : isPrBlastHighlighted
                ? new THREE.Color(0xc026d3)
                : isUnknown && darkTheme && !isDimmedByPr
                  ? new THREE.Color(0x334155)
                  : new THREE.Color(0x000000),
        emissiveIntensity: isSelected
          ? 0.32
          : isHovered
            ? 0.18
            : prEntry && !isUnknown
              ? 0.16
              : isPrBlastHighlighted
                ? 0.24
                : isUnknown && darkTheme && !isDimmedByPr
                  ? 0.42
                  : 0,
      });

      // Base podium for larger code buildings in stylized mode
      const baseY = 0.21;
      if (!schematicMode && !isUnknown && b.resourceKind === 'code' && h > 1.35) {
        const podiumH = Math.min(0.45, h * 0.22);
        const podium = new THREE.Mesh(
          this.boxGeo,
          new THREE.MeshStandardMaterial({
            color: baseCol.clone().multiplyScalar(0.86),
            roughness: 0.78,
          }),
        );
        podium.scale.set(w * 1.06, podiumH, d * 1.06);
        podium.position.set(wx, baseY + podiumH / 2, wz);
        podium.castShadow = true;
        podium.receiveShadow = true;
        this.buildingsGroup.add(podium);
      }

      // Main building tower
      const tower = new THREE.Mesh(this.boxGeo, mat);
      tower.scale.set(w, h, d);
      tower.position.set(wx, baseY + h / 2, wz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      tower.userData = { kind: 'building', id: b.id };
      this.buildingsGroup.add(tower);
      this.pickables.push(tower);

      // Subtle slate silhouette outline on Unknown towers in dark mode so individual parcels stay crisp
      if (isUnknown && darkTheme && !isDimmedByDiffFocus) {
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(this.boxGeo),
          new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.42 }),
        );
        outline.scale.set(w + 0.015, h + 0.015, d + 0.015);
        outline.position.set(wx, baseY + h / 2, wz);
        this.buildingsGroup.add(outline);
      }

      // Architectural roof detail tailored per active metric lens (while preserving exact building coordinates!)
      if (!schematicMode && !isUnknown) {
        const activeLens = projection.lensId || 'architecture';
        if (b.resourceKind === 'doc' || b.resourceKind === 'spec') {
          const roof = new THREE.Mesh(
            this.roofPrismGeo,
            new THREE.MeshStandardMaterial({
              color: baseCol.clone().multiplyScalar(0.82),
              roughness: 0.72,
            }),
          );
          roof.scale.set(w * 0.96, 0.55, d * 0.96);
          roof.rotation.y = Math.PI / 4;
          roof.position.set(wx, baseY + h + 0.15, wz);
          roof.castShadow = true;
          this.buildingsGroup.add(roof);
        } else if (b.resourceKind === 'code') {
          if (activeLens === 'coupling' && (b.importDegree ?? 0) >= 5) {
            // Architectural relay mast + beacon on high-coupling hub modules
            const mastH = Math.min(1.6, 0.55 + (b.importDegree ?? 5) * 0.08);
            const mast = new THREE.Mesh(
              this.cylGeo,
              new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.35 }),
            );
            mast.scale.set(0.75, mastH / 0.58, 0.75);
            mast.position.set(wx, baseY + h + mastH / 2, wz);
            this.buildingsGroup.add(mast);
            const beacon = new THREE.Mesh(
              this.sphereGeo,
              new THREE.MeshStandardMaterial({
                color: baseCol,
                emissive: baseCol,
                emissiveIntensity: 0.55,
                roughness: 0.25,
              }),
            );
            beacon.scale.setScalar(0.32);
            beacon.position.set(wx, baseY + h + mastH + 0.12, wz);
            this.buildingsGroup.add(beacon);
          } else if (activeLens === 'loc' && (b.lineCount ?? 0) >= 400) {
            // Stepped monolith spire on large files (>= 400 LOC)
            const spireH = Math.min(1.1, 0.38 + ((b.lineCount ?? 400) / 1600) * 0.65);
            const spire = new THREE.Mesh(
              this.roofPrismGeo,
              new THREE.MeshStandardMaterial({
                color: baseCol.clone().multiplyScalar(1.18),
                roughness: 0.45,
                metalness: 0.18,
              }),
            );
            spire.scale.set(w * 0.68, spireH, d * 0.68);
            spire.rotation.y = Math.PI / 4;
            spire.position.set(wx, baseY + h + spireH * 0.38, wz);
            spire.castShadow = true;
            this.buildingsGroup.add(spire);
          } else if (activeLens === 'verification') {
            // Crisp flat status cap on verified code towers
            const vCap = new THREE.Mesh(
              this.boxGeo,
              new THREE.MeshStandardMaterial({
                color: baseCol.clone().multiplyScalar(1.22),
                roughness: 0.35,
              }),
            );
            vCap.scale.set(w * 0.88, 0.18, d * 0.88);
            vCap.position.set(wx, baseY + h + 0.09, wz);
            this.buildingsGroup.add(vCap);
          } else if (h > 2.2) {
            const cap = new THREE.Mesh(
              this.boxGeo,
              new THREE.MeshStandardMaterial({
                color: baseCol.clone().multiplyScalar(1.12),
                roughness: 0.55,
              }),
            );
            const capH = Math.min(0.42, h * 0.14);
            cap.scale.set(w * 0.64, capH, d * 0.64);
            cap.position.set(wx, baseY + h + capH / 2, wz);
            cap.castShadow = true;
            this.buildingsGroup.add(cap);
          }
        }
      }

      // Two-tone A -> B diff caps (RFC9-57)
      if (!prEntry && isGrown) {
        const capH = Math.max(0.28, h * 0.24);
        const cap = new THREE.Mesh(
          this.boxGeo,
          new THREE.MeshStandardMaterial({ color: palette.diffGrown, roughness: 0.45 }),
        );
        cap.scale.set(w * 1.03, capH, d * 1.03);
        cap.position.set(wx, baseY + h - capH / 2 + 0.02, wz);
        this.overlay3dGroup.add(cap);
      } else if (!prEntry && isShrunk) {
        const ghostH = Math.max(0.32, h * 0.35);
        const ghost = new THREE.Mesh(
          this.boxGeo,
          new THREE.MeshStandardMaterial({
            color: palette.diffShrunk,
            transparent: true,
            opacity: 0.34,
            roughness: 0.4,
          }),
        );
        ghost.scale.set(w * 0.96, ghostH, d * 0.96);
        ghost.position.set(wx, baseY + h + ghostH / 2, wz);
        this.overlay3dGroup.add(ghost);
      }

      // REQ-orrery-map-surface-019: PR Diff building collar & lens-aware delta cap
      if (prEntry && prLens && prEntry.diffKind !== 'deleted') {
        const prCol = parseColorSafe(prLens.color, 0x36809e);
        const collar = new THREE.LineSegments(
          new THREE.EdgesGeometry(this.boxGeo),
          new THREE.LineBasicMaterial({ color: isUnknown ? 0xe11d48 : prCol }),
        );
        collar.scale.set(w + 0.14, h + 0.12, d + 0.14);
        collar.position.set(wx, baseY + h / 2, wz);
        this.overlay3dGroup.add(collar);

        if (prLens.capKind === 'grown-cap' || prLens.capKind === 'hotspot-risk') {
          const capH = Math.max(0.24, Math.min(1.1, h * Math.max(0.18, prLens.capRatio * 0.42)));
          const cap = new THREE.Mesh(
            this.boxGeo,
            new THREE.MeshStandardMaterial({ color: prCol.clone().multiplyScalar(1.22), roughness: 0.38 }),
          );
          cap.scale.set(w * 1.05, capH, d * 1.05);
          cap.position.set(wx, baseY + h + capH / 2, wz);
          this.overlay3dGroup.add(cap);
        } else if (prLens.capKind === 'shrunk-ghost') {
          const ghostH = Math.max(0.32, Math.min(1.2, h * 0.38));
          const ghost = new THREE.Mesh(
            this.boxGeo,
            new THREE.MeshStandardMaterial({ color: palette.diffShrunk, transparent: true, opacity: 0.34, roughness: 0.4 }),
          );
          ghost.scale.set(w * 0.96, ghostH, d * 0.96);
          ghost.position.set(wx, baseY + h + ghostH / 2, wz);
          this.overlay3dGroup.add(ghost);
        } else if (prLens.capKind === 'test-shield' || prLens.capKind === 'coverage-cap') {
          const shieldH = Math.max(0.18, Math.min(0.65, 0.18 + prLens.capRatio * 0.42));
          const shield = new THREE.Mesh(
            this.boxGeo,
            new THREE.MeshStandardMaterial({
              color: prCol.clone().multiplyScalar(1.18),
              emissive: prCol,
              emissiveIntensity: 0.25,
              roughness: 0.3,
            }),
          );
          shield.scale.set(w * 0.92, shieldH, d * 0.92);
          shield.position.set(wx, baseY + h + shieldH / 2, wz);
          this.overlay3dGroup.add(shield);
        } else if (prLens.capKind === 'blast-source') {
          const spireH = Math.min(1.3, 0.48 + prLens.capRatio * 0.75);
          const spire = new THREE.Mesh(
            this.roofPrismGeo,
            new THREE.MeshStandardMaterial({ color: prCol, emissive: prCol, emissiveIntensity: 0.35, roughness: 0.3 }),
          );
          spire.scale.set(w * 0.62, spireH, d * 0.62);
          spire.rotation.y = Math.PI / 4;
          spire.position.set(wx, baseY + h + spireH * 0.4, wz);
          this.overlay3dGroup.add(spire);
        }
      } else if (isPrBlastHighlighted) {
        const blastCollar = new THREE.LineSegments(
          new THREE.EdgesGeometry(this.boxGeo),
          new THREE.LineBasicMaterial({ color: darkTheme ? 0xf0abfc : 0xa21caf }),
        );
        blastCollar.scale.set(w + 0.16, h + 0.14, d + 0.16);
        blastCollar.position.set(wx, baseY + h / 2, wz);
        this.overlay3dGroup.add(blastCollar);
      }

      // Selection / Hover / RFC9-51 Personal Highlight / Pinned crisp glowing collar
      const isPersonalHighlighted = Boolean(
        state.personalHighlightState?.highlightedBuildingIds?.includes(b.id),
      );
      const isPinned = Boolean(state.pinnedFileId && b.fileId === state.pinnedFileId);
      if (isSelected || isHovered || isPersonalHighlighted || isPinned) {
        const ringGeo = new THREE.EdgesGeometry(this.boxGeo);
        const ringColor = isSelected
          ? palette.selectGold
          : isPinned
            ? 0xa855f7
            : isPersonalHighlighted
              ? 0x06b6d4
              : palette.hoverCyan;
        const ring = new THREE.LineSegments(
          ringGeo,
          new THREE.LineBasicMaterial({ color: ringColor }),
        );
        ring.scale.set(w + 0.18, h + 0.16, d + 0.18);
        ring.position.set(wx, baseY + h / 2, wz);
        this.overlay3dGroup.add(ring);
      }

      // RFC9-32 Execution Scaffolding: safety-orange structural truss collar reserved EXCLUSIVELY for Execution work state
      // (retained even in Schematic Mode because Execution state is truth-bearing, pairwise distinct from churn cranes & RFC9-56 wireframes!)
      const hasExecutionInProgress = b.workState?.normalizedWorkState === 'in-progress';
      if (hasExecutionInProgress) {
        const scafEdge = new THREE.EdgesGeometry(this.boxGeo);
        const scafCage = new THREE.LineSegments(
          scafEdge,
          new THREE.LineBasicMaterial({ color: palette.executionScaffold }),
        );
        scafCage.scale.set(w + 0.28, h + 0.22, d + 0.28);
        scafCage.position.set(wx, baseY + h / 2 + 0.04, wz);
        this.overlay3dGroup.add(scafCage);

        const barMat = new THREE.MeshStandardMaterial({ color: palette.executionScaffold, roughness: 0.5 });
        const cornerOffsets = [
          [-w * 0.56, -d * 0.56],
          [w * 0.56, -d * 0.56],
          [-w * 0.56, d * 0.56],
          [w * 0.56, d * 0.56],
        ];
        for (const [ox, oz] of cornerOffsets) {
          const post = new THREE.Mesh(this.boxGeo, barMat);
          post.scale.set(0.08, h + 0.26, 0.08);
          post.position.set(wx + ox, baseY + (h + 0.26) / 2, wz + oz);
          this.overlay3dGroup.add(post);
        }
      }

      // RFC9-26 Recent-Churn Activity Crane (strictly on measured recent churn, stripped in Schematic Mode!)
      if (!schematicMode && recentChurnSet.has(b.id)) {
        this.addActivityCrane(wx + w * 0.56, baseY, wz - d * 0.42, Math.max(1.2, h + 0.65), palette);
      }
    }

    // Deleted A -> B diff ghost lots (RFC9-57; matches app.mjs timelapseDiff.deletedBuildings)
    if (timelapseDiff?.deletedBuildings && Array.isArray(timelapseDiff.deletedBuildings)) {
      for (const slot of timelapseDiff.deletedBuildings) {
        const sw = Math.max(0.6, (slot.width || 1.1) * 0.85);
        const sd = Math.max(0.6, (slot.depth || 1.1) * 0.85);
        const sh = Math.max(0.45, (slot.height || 1.0) * 0.78);
        const wire = new THREE.LineSegments(
          new THREE.EdgesGeometry(this.boxGeo),
          new THREE.LineBasicMaterial({ color: palette.diffDeleted }),
        );
        wire.scale.set(sw, sh, sd);
        wire.position.set(slot.x + (slot.width || 1.1) / 2, 0.21 + sh / 2, slot.z + (slot.depth || 1.1) / 2);
        this.overlay3dGroup.add(wire);
      }
    }

    // REQ-orrery-map-surface-019: PR Added Preview Buildings, Deleted Ghost Wireframes, Test-Delta Arcs & Blast-Radius Arcs
    if (prActive) {
      if (Array.isArray(activePr.addedBuildings)) {
        for (const ab of activePr.addedBuildings) {
          const entry = activePr.byBuildingId?.[ab.buildingId] || activePr.byPath?.[ab.path] || null;
          const lensShade = entry?.lensShading?.[activeLens] || entry?.lensShading?.architecture || null;
          const isUnkAdded = lensShade?.epistemicLabel === 'unknown';
          const col = isUnkAdded
            ? new THREE.Color(darkTheme ? 0xe2e8f0 : 0xf1f5f9)
            : parseColorSafe(lensShade?.color, 0x36809e);
          const sw = Math.max(0.55, ab.width * 0.86);
          const sd = Math.max(0.55, ab.depth * 0.86);
          const sh = Math.max(0.55, ab.height * 0.78);
          const wx = ab.x + ab.width / 2;
          const wz = ab.z + ab.depth / 2;
          const isSel = ab.buildingId === selectedBuildingId;
          const isHov = ab.buildingId === hoveredBuildingId;

          buildingPositions.set(ab.buildingId, { x: wx, y: 0.21 + sh, z: wz, w: sw, d: sd, h: sh });

          const addedMat = new THREE.MeshStandardMaterial({
            color: col,
            map: isUnkAdded ? hatchTex : null,
            roughness: isUnkAdded ? 0.85 : 0.45,
            metalness: 0.08,
            emissive: isSel ? new THREE.Color(palette.selectGold) : isHov ? new THREE.Color(palette.hoverCyan) : isUnkAdded ? new THREE.Color(0x334155) : col,
            emissiveIntensity: isSel ? 0.35 : isHov ? 0.22 : isUnkAdded ? 0.35 : 0.18,
          });
          const tower = new THREE.Mesh(this.boxGeo, addedMat);
          tower.scale.set(sw, sh, sd);
          tower.position.set(wx, 0.21 + sh / 2, wz);
          tower.castShadow = true;
          tower.receiveShadow = true;
          tower.userData = { kind: 'building', id: ab.buildingId };
          this.buildingsGroup.add(tower);
          this.pickables.push(tower);

          const collar = new THREE.LineSegments(
            new THREE.EdgesGeometry(this.boxGeo),
            new THREE.LineBasicMaterial({ color: isUnkAdded ? 0xe11d48 : 0x38bdf8 }),
          );
          collar.scale.set(sw + 0.16, sh + 0.14, sd + 0.16);
          collar.position.set(wx, 0.21 + sh / 2, wz);
          this.overlay3dGroup.add(collar);
        }
      }

      if (Array.isArray(activePr.deletedBuildings)) {
        for (const slot of activePr.deletedBuildings) {
          const sw = Math.max(0.6, (slot.width || 1.1) * 0.85);
          const sd = Math.max(0.6, (slot.depth || 1.1) * 0.85);
          const sh = Math.max(0.45, (slot.height || 1.0) * 0.78);
          const wire = new THREE.LineSegments(
            new THREE.EdgesGeometry(this.boxGeo),
            new THREE.LineBasicMaterial({ color: palette.diffDeleted }),
          );
          wire.scale.set(sw, sh, sd);
          wire.position.set(slot.x + (slot.width || 1.1) / 2, 0.21 + sh / 2, slot.z + (slot.depth || 1.1) / 2);
          this.overlay3dGroup.add(wire);
        }
      }

      if (prShowArcs !== false) {
        // Test-Delta Linkage Arcs (connects PR test buildings to the PR code buildings they cover!)
        if (
          (activeLens === 'maturity' || activeLens === 'verification' || activeLens === 'architecture') &&
          Array.isArray(activePr.testLinkageArcs)
        ) {
          for (const arc of activePr.testLinkageArcs) {
            const fromPos = buildingPositions.get(arc.fromBuildingId);
            const toPos = buildingPositions.get(arc.toBuildingId);
            if (!fromPos || !toPos || arc.fromBuildingId === arc.toBuildingId) continue;
            const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.35, fromPos.z);
            const end = new THREE.Vector3(toPos.x, toPos.y + 0.35, toPos.z);
            const mid = start.clone().lerp(end, 0.5);
            mid.y = Math.max(start.y, end.y) + Math.min(5.2, 1.5 + start.distanceTo(end) * 0.18);
            const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
            const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
            const arcColor = arc.kind === 'direct' ? 0x38bdf8 : 0xa78bfa;
            let line;
            if (arc.kind === 'direct') {
              line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: arcColor, linewidth: 2 }));
            } else {
              line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: arcColor, dashSize: 0.45, gapSize: 0.28 }));
              line.computeLineDistances();
            }
            this.overlay3dGroup.add(line);
          }
        }

        // Coupling Blast-Radius Arcs (PR modified module -> unchanged target-branch caller)
        if (activeLens === 'coupling' && Array.isArray(activePr.blastRadiusCallers)) {
          for (const caller of activePr.blastRadiusCallers) {
            const toPos = buildingPositions.get(caller.buildingId);
            if (!toPos) continue;
            for (const prPath of caller.importedPrPaths || []) {
              const prEntry = activePr.byPath?.[prPath];
              const fromPos = prEntry ? buildingPositions.get(prEntry.buildingId) : null;
              if (!fromPos || prEntry.buildingId === caller.buildingId) continue;
              const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.35, fromPos.z);
              const end = new THREE.Vector3(toPos.x, toPos.y + 0.35, toPos.z);
              const mid = start.clone().lerp(end, 0.5);
              mid.y = Math.max(start.y, end.y) + Math.min(5.5, 1.6 + start.distanceTo(end) * 0.18);
              const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
              const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
              const line = new THREE.Line(
                geo,
                new THREE.LineDashedMaterial({ color: darkTheme ? 0xf0abfc : 0xa21caf, dashSize: 0.4, gapSize: 0.25 }),
              );
              line.computeLineDistances();
              this.overlay3dGroup.add(line);
            }
          }
        }
      }
    }

    // Strict Data-Backed Delight: Earned District Greenery & Pocket Parks (ZERO on Unknown / Schematic Mode!)
    if (!schematicMode) {
      const treeMats = [
        new THREE.MeshStandardMaterial({ color: palette.treeCanopyA, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: palette.treeCanopyB, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: palette.treeCanopyC, roughness: 0.85 }),
      ];
      const trunkMat = new THREE.MeshStandardMaterial({ color: palette.treeTrunk, roughness: 0.92 });
      const lawnMat = new THREE.MeshStandardMaterial({ color: palette.parkLawn, roughness: 0.92 });

      for (const d of projection.districts) {
        const gCue = cues.districtGreenery[d.id];
        if (!gCue || gCue.greeneryTier === 0 || gCue.treeCount <= 0) continue;

        // Place greenery strictly along plaza perimeter margins so building geometry is never obscured
        const marginCorners = [
          [d.x + 0.28, d.z + 0.28],
          [d.x + d.width - 0.28, d.z + 0.28],
          [d.x + 0.28, d.z + d.depth - 0.28],
          [d.x + d.width - 0.28, d.z + d.depth - 0.28],
          [d.x + d.width * 0.5, d.z + 0.24],
          [d.x + d.width * 0.5, d.z + d.depth - 0.24],
          [d.x + 0.24, d.z + d.depth * 0.5],
          [d.x + d.width - 0.24, d.z + d.depth * 0.5],
        ];

        // Subtle pocket-park green border strip inside settled district corners
        const lawnStrip = new THREE.Mesh(this.boxGeo, lawnMat);
        lawnStrip.scale.set(Math.min(2.2, d.width * 0.34), 0.04, Math.min(1.5, d.depth * 0.28));
        lawnStrip.position.set(d.x + d.width - lawnStrip.scale.x / 2 - 0.14, 0.23, d.z + lawnStrip.scale.z / 2 + 0.14);
        lawnStrip.receiveShadow = true;
        this.dioramaGroup.add(lawnStrip);

        const count = Math.min(gCue.treeCount, marginCorners.length);
        for (let i = 0; i < count; i += 1) {
          const [tx, tz] = marginCorners[i];
          const s = 0.95 + hashSeed(`${d.id}:${i}`) * 0.45;
          const trunk = new THREE.Mesh(this.cylGeo, trunkMat);
          trunk.scale.set(s, s, s);
          trunk.position.set(tx, 0.21 + 0.28 * s, tz);
          trunk.castShadow = true;
          this.dioramaGroup.add(trunk);

          const canopy = new THREE.Mesh(
            i % 2 === 0 ? this.coneGeo : this.sphereGeo,
            treeMats[i % treeMats.length],
          );
          canopy.scale.set(s * 0.95, s * 1.05, s * 0.95);
          canopy.position.set(tx, 0.21 + (i % 2 === 0 ? 0.88 : 0.72) * s, tz);
          canopy.castShadow = true;
          this.dioramaGroup.add(canopy);
        }
      }
    }

    // RFC9-56 Speculative / Proposed Work: Translucent sky-blue hollow wireframe cages + wireframe districts + blueprint beacons
    if (activeProposal) {
      if (Array.isArray(activeProposal.wireframeDistricts)) {
        const distWireMat = new THREE.LineBasicMaterial({ color: palette.proposalWire });
        for (const wd of activeProposal.wireframeDistricts) {
          const cage = new THREE.LineSegments(new THREE.EdgesGeometry(this.boxGeo), distWireMat);
          cage.scale.set(Math.max(1, wd.width), 0.32, Math.max(1, wd.depth));
          cage.position.set(wd.x + wd.width / 2, 0.36, wd.z + wd.depth / 2);
          this.proposalGroup.add(cage);
        }
      }
      if (Array.isArray(activeProposal.hollowBuildings)) {
        for (const hb of activeProposal.hollowBuildings) {
          if (hb.status && hb.status !== 'placed') continue;
          const isInProgress = hb.workState === 'in-progress';
          const wireColor = isInProgress ? 0x0ea5e9 : palette.proposalWire;
          const baseOffset = Math.max(0, (hb.baseY ?? 0) * 0.78);
          const topOffset = Math.max(baseOffset + 0.55, (hb.topY ?? (hb.baseY ?? 0) + 1.8) * 0.78);
          const h = Math.max(0.45, topOffset - baseOffset);
          const w = Math.max(0.65, (hb.width || 1.2) * 0.92);
          const d = Math.max(0.65, (hb.depth || 1.2) * 0.92);
          const cx = hb.x + (hb.width || 1.2) / 2;
          const cz = hb.z + (hb.depth || 1.2) / 2;
          const isSel = hb.id === selectedProposalItemId;
          const baseY = 0.21 + baseOffset;

          const glassMat = new THREE.MeshStandardMaterial({
            color: wireColor,
            transparent: true,
            opacity: isSel ? 0.28 : isInProgress ? 0.22 : 0.14,
            roughness: 0.2,
            depthWrite: false,
          });
          const box = new THREE.Mesh(this.boxGeo, glassMat);
          box.scale.set(w, h, d);
          box.position.set(cx, baseY + h / 2, cz);
          box.userData = { kind: 'proposal-item', id: hb.id };
          this.proposalGroup.add(box);
          this.pickables.push(box);

          const cage = new THREE.LineSegments(
            new THREE.EdgesGeometry(this.boxGeo),
            new THREE.LineBasicMaterial({ color: wireColor }),
          );
          cage.scale.set(w + 0.05, h + 0.05, d + 0.05);
          cage.position.set(cx, baseY + h / 2, cz);
          this.proposalGroup.add(cage);

          if (isSel || isInProgress) {
            const beacon = new THREE.Mesh(
              this.packetGeo,
              new THREE.MeshBasicMaterial({ color: wireColor }),
            );
            beacon.scale.setScalar(isSel ? 1.15 : 0.8);
            beacon.position.set(cx, baseY + h + 0.55, cz);
            this.proposalGroup.add(beacon);
          }
        }
      }
    }

    // Static Observed Dependency-Road Traffic Pulses (routed strictly along the municipal road grid; stripped in Schematic Mode, dimmed during active stories)
    const selectedVehicleId = state.selectedVehicleId || null;
    const buildingById = new Map(projection.buildings.map((b) => [b.id, b]));
    const districtById = new Map(projection.districts.map((d) => [d.id, d]));
    const edgeByKey = new Map();
    for (const e of projection.edges || []) {
      edgeByKey.set(`${e.fromId}->${e.toId}`, e);
    }
    const storyActive = Boolean(activeStory && Array.isArray(activeStory.edges) && activeStory.edges.length > 0);
    const traceActive = Boolean(activeTrace && Array.isArray(activeTrace.spans) && activeTrace.spans.length > 0);
    const dimAmbientTraffic = storyActive || traceActive;
    if (!schematicMode && cues.trafficRoutes.length > 0 && this.roadGraph) {
      const vehicleColors = [0x3b82f6, 0x0ea5e9, 0x6366f1, 0x14b8a6, 0xf59e0b];
      const vehicleHexes = ['#3b82f6', '#0ea5e9', '#6366f1', '#14b8a6', '#f59e0b'];
      for (let i = 0; i < cues.trafficRoutes.length; i += 1) {
        const route = cues.trafficRoutes[i];
        const fromPos = buildingPositions.get(route.fromId);
        const toPos = buildingPositions.get(route.toId);
        if (!fromPos || !toPos) continue;
        const path = routeOnRoadGraph(this.roadGraph, fromPos.x, fromPos.z, toPos.x, toPos.z, 0.24, 0.42);
        if (!path) continue;

        const vid = `traffic:${route.edgeId}`;
        const isSelVeh = vid === selectedVehicleId;
        const colInt = vehicleColors[i % vehicleColors.length];
        const colHex = vehicleHexes[i % vehicleHexes.length];
        const fromB = buildingById.get(route.fromId);
        const toB = buildingById.get(route.toId);
        const fromD = fromB ? districtById.get(fromB.districtId) : null;
        const toD = toB ? districtById.get(toB.districtId) : null;
        const rawEdge = edgeByKey.get(`${route.fromId}->${route.toId}`);
        const relation = rawEdge?.relation || 'import';

        const carMat = new THREE.MeshStandardMaterial({
          color: isSelVeh ? 0xfacc15 : colInt,
          roughness: isSelVeh ? 0.22 : 0.4,
          transparent: dimAmbientTraffic && !isSelVeh,
          opacity: dimAmbientTraffic && !isSelVeh ? 0.22 : 1.0,
          emissive: new THREE.Color(isSelVeh ? 0xf59e0b : colInt),
          emissiveIntensity: isSelVeh ? 0.75 : dimAmbientTraffic ? 0.04 : darkTheme ? 0.45 : 0.12,
        });
        const car = new THREE.Mesh(this.carGeo, carMat);
        if (isSelVeh) car.scale.setScalar(1.45);
        car.castShadow = !dimAmbientTraffic || isSelVeh;
        this.trafficGroup.add(car);

        if (isSelVeh) {
          const tracePts = path.points.map((pt) => new THREE.Vector3(pt.x, 0.16, pt.z));
          const traceGeo = new THREE.BufferGeometry().setFromPoints(tracePts);
          const traceLine = new THREE.Line(
            traceGeo,
            new THREE.LineBasicMaterial({ color: 0xf59e0b, linewidth: 2 }),
          );
          this.overlay3dGroup.add(traceLine);
        }

        this.trafficVehicles.push({
          id: vid,
          mesh: car,
          points: path.points,
          segLens: path.segLens,
          total: path.total,
          speed: 2.2 + (i % 4) * 0.45,
          phase: hashSeed(route.edgeId),
          meta: {
            id: vid,
            vehicleKind: 'dependency-traffic',
            title: relation === 'declared-dependency' ? 'Declared Dependency Vehicle' : 'Static Import Vehicle',
            epistemicLabel: 'observed',
            epistemicNote:
              relation === 'declared-dependency'
                ? 'Represents a declared capability dependency — not a live runtime request or trace.'
                : 'Represents an observed static module import — not a live runtime request or trace.',
            relation,
            fromBuildingId: route.fromId,
            toBuildingId: route.toId,
            fromPath: fromB?.path ?? route.fromId,
            toPath: toB?.path ?? route.toId,
            fromLabel: fromB?.label ?? route.fromId,
            toLabel: toB?.label ?? route.toId,
            fromDistrict: fromD?.label ?? 'Unknown',
            toDistrict: toD?.label ?? 'Unknown',
            routeDistance: Number(path.total.toFixed(1)),
            colorHex: colHex,
          },
        });
      }
    }

    // Active RFC9-54 Story Elevated Arcs + Road-Lane Story Packets (Observed solid cyan vs Inferred dashed gold!)
    if (storyActive) {
      for (let ei = 0; ei < activeStory.edges.length; ei += 1) {
        const edge = activeStory.edges[ei];
        const fromPos = buildingPositions.get(edge.fromBuildingId);
        const toPos = buildingPositions.get(edge.toBuildingId);
        if (!fromPos || !toPos) continue;

        const isObserved = edge.epistemicLabel === 'observed';
        const color = isObserved ? palette.storyObserved : palette.storyInferred;
        const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.35, fromPos.z);
        const end = new THREE.Vector3(toPos.x, toPos.y + 0.35, toPos.z);
        const midPt = start.clone().lerp(end, 0.5);
        midPt.y = Math.max(start.y, end.y) + Math.min(5.5, 1.4 + start.distanceTo(end) * 0.18);

        const curve = new THREE.QuadraticBezierCurve3(start, midPt, end);
        const pts = curve.getPoints(28);
        const geo = new THREE.BufferGeometry().setFromPoints(pts);

        let line;
        if (isObserved) {
          line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, linewidth: 2 }));
        } else {
          line = new THREE.Line(
            geo,
            new THREE.LineDashedMaterial({ color, dashSize: 0.55, gapSize: 0.35 }),
          );
          line.computeLineDistances();
        }
        this.storyGroup.add(line);

        const isCurrentHop =
          activeStoryStepIndex !== null &&
          (edge.fromStep === activeStoryStepIndex || edge.toStep === activeStoryStepIndex);
        if (!schematicMode) {
          const packet = new THREE.Mesh(
            this.packetGeo,
            new THREE.MeshBasicMaterial({ color }),
          );
          packet.scale.setScalar(isCurrentHop ? 1.35 : 0.85);
          this.storyGroup.add(packet);
          this.storyPackets.push({
            mesh: packet,
            curve,
            phase: (ei * 0.27) % 1,
            speed: isCurrentHop ? 0.52 : 0.32,
          });

          // Ground road-lane story courier routed strictly along the street network (box vehicle for Observed static edges, distinct octahedron for Inferred hops; RFC9-48)
          const gPath = this.roadGraph
            ? routeOnRoadGraph(this.roadGraph, fromPos.x, fromPos.z, toPos.x, toPos.z, 0.28, 0.42)
            : null;
          if (gPath) {
            const vid = `story:${activeStory.id}:${edge.fromStep}->${edge.toStep}`;
            const isSelVeh = vid === selectedVehicleId;
            const fromB = buildingById.get(edge.fromBuildingId);
            const toB = buildingById.get(edge.toBuildingId);
            const fromD = fromB ? districtById.get(fromB.districtId) : null;
            const toD = toB ? districtById.get(toB.districtId) : null;
            const fromStepObj = activeStory.steps?.find((s) => s.index === edge.fromStep);
            const toStepObj = activeStory.steps?.find((s) => s.index === edge.toStep);
            const courier = new THREE.Mesh(
              isObserved ? this.carGeo : this.packetGeo,
              new THREE.MeshStandardMaterial({
                color: isSelVeh ? 0xfacc15 : color,
                emissive: new THREE.Color(isSelVeh ? 0xf59e0b : color),
                emissiveIntensity: isSelVeh ? 0.85 : isCurrentHop ? 0.75 : 0.4,
                roughness: 0.25,
              }),
            );
            courier.scale.setScalar(isSelVeh ? 1.5 : isCurrentHop ? 1.25 : 0.95);
            this.trafficGroup.add(courier);
            if (isSelVeh) {
              const tracePts = gPath.points.map((pt) => new THREE.Vector3(pt.x, 0.18, pt.z));
              const traceGeo = new THREE.BufferGeometry().setFromPoints(tracePts);
              const traceLine = new THREE.Line(
                traceGeo,
                new THREE.LineBasicMaterial({ color: 0xf59e0b, linewidth: 2 }),
              );
              this.overlay3dGroup.add(traceLine);
            }
            this.trafficVehicles.push({
              id: vid,
              mesh: courier,
              points: gPath.points,
              segLens: gPath.segLens,
              total: gPath.total,
              speed: isCurrentHop ? 5.2 : 3.4,
              phase: (ei * 0.31) % 1,
              meta: {
                id: vid,
                vehicleKind: 'story-courier',
                title: isObserved ? 'Story Propagation Courier' : 'Inferred Story Hop Courier',
                epistemicLabel: isObserved ? 'observed' : 'inferred',
                epistemicNote: isObserved
                  ? 'Active story hop backed by an observed static file import \u2014 not a live runtime trace.'
                  : 'Inferred hop proposed by the story emitter (not backed by a direct static import).',
                relation: edge.relation || (isObserved ? 'observed-file-import' : 'inferred-hop'),
                storyTitle: activeStory.title,
                fromStep: edge.fromStep,
                toStep: edge.toStep,
                fromRawRef: fromStepObj?.rawRef ?? null,
                toRawRef: toStepObj?.rawRef ?? null,
                stepNote: toStepObj?.note || fromStepObj?.note || null,
                fromBuildingId: edge.fromBuildingId,
                toBuildingId: edge.toBuildingId,
                fromPath: fromB?.path ?? edge.fromBuildingId,
                toPath: toB?.path ?? edge.toBuildingId,
                fromLabel: fromB?.label ?? edge.fromBuildingId,
                toLabel: toB?.label ?? edge.toBuildingId,
                fromDistrict: fromD?.label ?? 'Unknown',
                toDistrict: toD?.label ?? 'Unknown',
                routeDistance: Number(gPath.total.toFixed(1)),
                colorHex: isObserved ? '#0284c7' : '#d97706',
              },
            });
          }
        }
      }
    }

    // Active REQ-orrery-map-surface-018 OpenTelemetry OTLP Runtime Trace Replay (elevated arcs + road-lane runtime couriers, distinct from static imports & LLM hops!)
    if (traceActive && Array.isArray(activeTrace.edges)) {
      const spanById = new Map(activeTrace.spans.map((s) => [s.spanId, s]));
      for (let ti = 0; ti < activeTrace.edges.length; ti += 1) {
        const edge = activeTrace.edges[ti];
        const fromPos = buildingPositions.get(edge.fromBuildingId);
        const toPos = buildingPositions.get(edge.toBuildingId);
        if (!fromPos || !toPos) continue;
        const fromSpan = spanById.get(edge.fromSpanId);
        const toSpan = spanById.get(edge.toSpanId);
        const isError = edge.statusCode === 'ERROR';
        const isObserved = edge.epistemicLabel === 'observed';
        const color = isError ? 0xef4444 : isObserved ? 0x10b981 : 0xf59e0b;
        const colHex = isError ? '#ef4444' : isObserved ? '#10b981' : '#f59e0b';
        const isCurrent =
          Boolean(activeTraceSpanId) &&
          (edge.fromSpanId === activeTraceSpanId || edge.toSpanId === activeTraceSpanId);

        if (edge.fromBuildingId !== edge.toBuildingId) {
          const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.42, fromPos.z);
          const end = new THREE.Vector3(toPos.x, toPos.y + 0.42, toPos.z);
          const midPt = start.clone().lerp(end, 0.5);
          midPt.y = Math.max(start.y, end.y) + Math.min(6.0, 1.8 + start.distanceTo(end) * 0.2);
          const curve = new THREE.QuadraticBezierCurve3(start, midPt, end);
          const pts = curve.getPoints(28);
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          let line;
          if (isObserved) {
            line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, linewidth: 2 }));
          } else {
            line = new THREE.Line(
              geo,
              new THREE.LineDashedMaterial({ color, dashSize: 0.5, gapSize: 0.3 }),
            );
            line.computeLineDistances();
          }
          this.storyGroup.add(line);

          if (!schematicMode) {
            const packet = new THREE.Mesh(
              this.sphereGeo,
              new THREE.MeshBasicMaterial({ color }),
            );
            packet.scale.setScalar(isCurrent ? 0.72 : 0.46);
            this.storyGroup.add(packet);
            this.storyPackets.push({
              mesh: packet,
              curve,
              phase: (ti * 0.23) % 1,
              speed: isCurrent ? 0.58 : 0.34,
            });

            const gPath = this.roadGraph
              ? routeOnRoadGraph(this.roadGraph, fromPos.x, fromPos.z, toPos.x, toPos.z, 0.30, 0.42)
              : null;
            if (gPath) {
              const vid = `trace:${activeTrace.id}:${edge.fromSpanId}->${edge.toSpanId}`;
              const isSelVeh = vid === selectedVehicleId;
              const fromB = buildingById.get(edge.fromBuildingId);
              const toB = buildingById.get(edge.toBuildingId);
              const fromD = fromB ? districtById.get(fromB.districtId) : null;
              const toD = toB ? districtById.get(toB.districtId) : null;
              const courier = new THREE.Mesh(
                isObserved ? this.carGeo : this.packetGeo,
                new THREE.MeshStandardMaterial({
                  color: isSelVeh ? 0xfacc15 : color,
                  emissive: new THREE.Color(isSelVeh ? 0xf59e0b : color),
                  emissiveIntensity: isSelVeh ? 0.9 : isCurrent ? 0.8 : 0.48,
                  roughness: 0.22,
                }),
              );
              courier.scale.setScalar(isSelVeh ? 1.55 : isCurrent ? 1.3 : 1.0);
              this.trafficGroup.add(courier);
              if (isSelVeh) {
                const tracePts = gPath.points.map((pt) => new THREE.Vector3(pt.x, 0.19, pt.z));
                const traceLine = new THREE.Line(
                  new THREE.BufferGeometry().setFromPoints(tracePts),
                  new THREE.LineBasicMaterial({ color: 0xf59e0b, linewidth: 2 }),
                );
                this.overlay3dGroup.add(traceLine);
              }
              this.trafficVehicles.push({
                id: vid,
                mesh: courier,
                points: gPath.points,
                segLens: gPath.segLens,
                total: gPath.total,
                speed: isCurrent ? 5.6 : 3.6,
                phase: (ti * 0.29) % 1,
                meta: {
                  id: vid,
                  vehicleKind: 'runtime-trace-courier',
                  title: isError
                    ? 'Runtime Trace Courier (ERROR)'
                    : isObserved
                      ? 'Observed Runtime Trace Courier'
                      : 'Inferred Runtime Trace Courier',
                  epistemicLabel: isObserved ? 'observed' : 'inferred',
                  epistemicNote: edge.disclosure,
                  relation: `${edge.relation} (${edge.durationMs}ms)`,
                  storyTitle: activeTrace.title,
                  fromStep: edge.fromOrderIndex,
                  toStep: edge.toOrderIndex,
                  fromRawRef: fromSpan?.rawRef ?? fromSpan?.name ?? null,
                  toRawRef: toSpan?.rawRef ?? toSpan?.name ?? null,
                  stepNote: toSpan
                    ? `${toSpan.name} — ${toSpan.durationMs}ms (self ${toSpan.selfTimeMs}ms, status ${toSpan.statusCode})`
                    : null,
                  fromBuildingId: edge.fromBuildingId,
                  toBuildingId: edge.toBuildingId,
                  fromPath: fromB?.path ?? edge.fromBuildingId,
                  toPath: toB?.path ?? edge.toBuildingId,
                  fromLabel: fromB?.label ?? edge.fromBuildingId,
                  toLabel: toB?.label ?? edge.toBuildingId,
                  fromDistrict: fromD?.label ?? 'Unknown',
                  toDistrict: toD?.label ?? 'Unknown',
                  routeDistance: Number(gPath.total.toFixed(1)),
                  colorHex: colHex,
                },
              });
            }
          }
        }
      }
    }

    // Observed Static Import / Declared Dependency Links (`linkMode`: selected | cross | all | deps | off; D-6)
    const linkMode = state.linkMode || 'selected';
    if (linkMode !== 'off' && Array.isArray(projection.edges) && projection.edges.length > 0) {
      const focusId = selectedBuildingId || hoveredBuildingId;
      const bMap = new Map(projection.buildings.map((b) => [b.id, b]));
      let drawn = 0;
      for (const edge of projection.edges) {
        if (drawn >= 120) break;
        const isDep = edge.relation === 'declared-dependency';
        if (linkMode === 'deps' && !isDep) continue;
        if (linkMode !== 'deps' && isDep) continue;
        const fromPos = buildingPositions.get(edge.fromId);
        const toPos = buildingPositions.get(edge.toId);
        if (!fromPos || !toPos) continue;
        if (linkMode === 'selected') {
          if (!focusId || (edge.fromId !== focusId && edge.toId !== focusId)) continue;
        } else if (linkMode === 'cross') {
          const fb = bMap.get(edge.fromId);
          const tb = bMap.get(edge.toId);
          if (!fb || !tb || fb.districtId === tb.districtId) continue;
        }
        const outgoing = !focusId || edge.fromId === focusId;
        const color = isDep
          ? (edge.positionalState === 'honored' ? 0x10b981 : 0xd97706)
          : outgoing
            ? palette.storyObserved
            : palette.storyInferred;
        const start = new THREE.Vector3(fromPos.x, fromPos.y + 0.18, fromPos.z);
        const end = new THREE.Vector3(toPos.x, toPos.y + 0.18, toPos.z);
        const midPt = start.clone().lerp(end, 0.5);
        midPt.y = Math.max(start.y, end.y) + Math.min(3.5, 0.7 + start.distanceTo(end) * 0.12);
        const curve = new THREE.QuadraticBezierCurve3(start, midPt, end);
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(18));
        const line = outgoing && (!isDep || edge.positionalState === 'honored')
          ? new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }))
          : (() => {
              const l = new THREE.Line(
                geo,
                new THREE.LineDashedMaterial({ color, dashSize: 0.45, gapSize: 0.28, transparent: true, opacity: 0.75 }),
              );
              l.computeLineDistances();
              return l;
            })();
        this.overlay3dGroup.add(line);
        drawn += 1;
      }
    }
  }

  addActivityCrane(x, baseY, z, mastH, palette) {
    const steelMat = new THREE.MeshStandardMaterial({ color: palette.craneSteel, roughness: 0.48, metalness: 0.45 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: palette.craneYellow, roughness: 0.42, metalness: 0.25 });

    // Vertical tower mast
    const mast = new THREE.Mesh(this.boxGeo, yellowMat);
    mast.scale.set(0.22, mastH, 0.22);
    mast.position.set(x, baseY + mastH / 2, z);
    mast.castShadow = true;
    this.dioramaGroup.add(mast);

    // Operator cab below jib
    const cab = new THREE.Mesh(this.boxGeo, steelMat);
    cab.scale.set(0.36, 0.30, 0.32);
    cab.position.set(x + 0.14, baseY + mastH - 0.24, z);
    cab.castShadow = true;
    this.dioramaGroup.add(cab);

    // Rotating jib pivot at top of mast
    const jibPivot = new THREE.Group();
    jibPivot.position.set(x, baseY + mastH, z);

    const boom = new THREE.Mesh(this.boxGeo, yellowMat);
    boom.scale.set(2.15, 0.16, 0.16);
    boom.position.set(0.62, 0.08, 0);
    boom.castShadow = true;
    jibPivot.add(boom);

    const counterweight = new THREE.Mesh(this.boxGeo, steelMat);
    counterweight.scale.set(0.46, 0.26, 0.30);
    counterweight.position.set(-0.48, 0.10, 0);
    jibPivot.add(counterweight);

    const cableLen = Math.min(1.15, mastH * 0.36);
    const cable = new THREE.Mesh(this.boxGeo, steelMat);
    cable.scale.set(0.05, cableLen, 0.05);
    cable.position.set(1.38, -cableLen / 2, 0);
    jibPivot.add(cable);

    const hook = new THREE.Mesh(this.boxGeo, yellowMat);
    hook.scale.set(0.22, 0.16, 0.22);
    hook.position.set(1.38, -cableLen, 0);
    jibPivot.add(hook);

    const baseAngle = hashSeed(`${x.toFixed(1)}:${z.toFixed(1)}`) * Math.PI * 2;
    jibPivot.rotation.y = baseAngle;
    this.dioramaGroup.add(jibPivot);
    this.craneJibs.push({ pivot: jibPivot, baseAngle, speed: 0.22 + (baseAngle % 0.18) });
  }

  updateAnimatedProps(dtSec, reducedMotion, schematicMode) {
    if (!schematicMode && !reducedMotion) {
      this.elapsedSec += dtSec;
    }

    // Rotate activity crane jibs gently (static when reducedMotion)
    for (const c of this.craneJibs) {
      c.pivot.rotation.y = c.baseAngle + Math.sin(this.elapsedSec * c.speed) * 0.65;
    }

    // Advance tiny low-poly traffic vehicles along municipal road polylines
    for (const v of this.trafficVehicles) {
      let rem = ((v.phase * v.total + this.elapsedSec * v.speed) % v.total + v.total) % v.total;
      let segIdx = v.segLens.length - 1;
      for (let i = 0; i < v.segLens.length; i += 1) {
        if (rem <= v.segLens[i] || i === v.segLens.length - 1) {
          segIdx = i;
          break;
        }
        rem -= v.segLens[i];
      }
      const a = v.points[segIdx];
      const b = v.points[segIdx + 1];
      const len = v.segLens[segIdx];
      const f = len > 0.001 ? clamp(rem / len, 0, 1) : 0;
      v.mesh.position.lerpVectors(a, b, f);
      v.mesh.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    }

    // Advance active story packets along elevated Bezier arcs
    for (const sp of this.storyPackets) {
      const t = ((sp.phase + this.elapsedSec * sp.speed) % 1 + 1) % 1;
      sp.curve.getPoint(t, sp.mesh.position);
      sp.mesh.rotation.y = this.elapsedSec * 2.2;
    }
  }

  drawLabelOverlay(state) {
    const ctx = this.overlayCtx;
    if (!ctx || !this.orthoCamera) return;
    ctx.clearRect(0, 0, this.widthCss, this.heightCss);

    const { projection, theme, selectedBuildingId, hoveredBuildingId, activeStory, activeStoryStepIndex } = state;
    const darkTheme = theme === 'dark';

    // 1. Plain literal district plates (RFC9-29) + explicit `?` Unknown markers with strict non-overlap collision avoidance
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    const drawnBoxes = [];
    const sortedDistricts = [...projection.districts].sort((a, b) => {
      const aPri = a.kind === 'unmapped' || a.kind === 'placement-undeclared' ? 2 : a.buildingCount > 0 ? 1 : 0;
      const bPri = b.kind === 'unmapped' || b.kind === 'placement-undeclared' ? 2 : b.buildingCount > 0 ? 1 : 0;
      if (bPri !== aPri) return bPri - aPri;
      return b.buildingCount - a.buildingCount;
    });

    for (const d of sortedDistricts) {
      const cx = d.x + d.width / 2;
      const cz = d.z + d.depth + 0.55;
      const scr = this.projectToScreen(cx, 0.25, cz);
      if (!scr.visible || scr.x < -80 || scr.x > this.widthCss + 80 || scr.y < -30 || scr.y > this.heightCss + 30) {
        continue;
      }

      const isUnknown = d.kind === 'unmapped' || d.kind === 'placement-undeclared' || d.vacantSpec || d.observedCount === 0;
      const text = isUnknown
        ? `${d.label} · ? (${d.buildingCount})`
        : `${d.label} (${d.buildingCount})`;
      const tw = ctx.measureText(text).width;
      const pillW = tw + 14;
      const pillH = 20;
      const rx = scr.x - pillW / 2;
      const ry = scr.y - pillH / 2;

      const overlaps = drawnBoxes.some(
        (b) => rx < b.x + b.w + 5 && rx + pillW + 5 > b.x && ry < b.y + b.h + 4 && ry + pillH + 4 > b.y,
      );
      if (overlaps) continue;
      drawnBoxes.push({ x: rx, y: ry, w: pillW, h: pillH });

      ctx.fillStyle = darkTheme ? 'rgba(15, 23, 42, 0.84)' : 'rgba(255, 255, 255, 0.88)';
      ctx.strokeStyle = isUnknown
        ? (darkTheme ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.75)')
        : (darkTheme ? 'rgba(71, 85, 105, 0.6)' : 'rgba(148, 163, 184, 0.55)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(rx, ry, pillW, pillH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = darkTheme ? '#e2e8f0' : '#0f172a';
      ctx.fillText(text, rx + 7, ry + pillH / 2 + 0.5);
    }

    // 2. Selected / hovered building crisp floating pill (aligned to actual 0.78 tower height & parcel center!)
    const focusIds = [hoveredBuildingId, selectedBuildingId].filter(Boolean);
    for (const fid of focusIds) {
      const b =
        projection.buildings.find((item) => item.id === fid) ||
        state.activePr?.addedBuildings?.find((item) => item.buildingId === fid);
      if (!b) continue;
      const h = Math.max(0.45, b.height * 0.78);
      const scr = this.projectToScreen(b.x + b.width / 2, 0.21 + h + 0.65, b.z + b.depth / 2);
      if (!scr.visible) continue;
      const prEntry = state.activePr?.byBuildingId?.[fid] || null;
      const activeLens = projection.lensId || 'architecture';
      const prBadge = prEntry?.lensShading?.[activeLens]?.badge;
      const label = prBadge
        ? `${b.label} · ${prBadge}`
        : b.epistemicLabel === 'unknown'
          ? `${b.label} · Unknown`
          : b.label;
      ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(label).width;
      const pillW = tw + 14;
      const pillH = 22;
      const rx = scr.x - pillW / 2;
      const ry = scr.y - pillH;
      ctx.fillStyle = fid === selectedBuildingId ? '#1d4ed8' : '#0f172a';
      ctx.beginPath();
      ctx.roundRect(rx, ry, pillW, pillH, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, rx + 7, ry + pillH / 2 + 0.5);
    }

    // 2b. REQ-orrery-map-surface-019: PR Diff floating badges above PR-touched buildings
    if (state.activePr && Array.isArray(state.activePr.files)) {
      const activeLens = projection.lensId || 'architecture';
      const baseBldgMap = new Map(projection.buildings.map((b) => [b.id, b]));
      const addedBldgMap = new Map((state.activePr.addedBuildings || []).map((ab) => [ab.buildingId, ab]));
      const prBadgesShown = [];
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, monospace';
      for (const pf of state.activePr.files) {
        if (pf.buildingId === selectedBuildingId || pf.buildingId === hoveredBuildingId) continue;
        const b = baseBldgMap.get(pf.buildingId) || addedBldgMap.get(pf.buildingId);
        if (!b) continue;
        const h = Math.max(0.45, b.height * 0.78);
        const scr = this.projectToScreen(b.x + b.width / 2, 0.21 + h + 0.55, b.z + b.depth / 2);
        if (!scr.visible || scr.x < 10 || scr.x > this.widthCss - 10 || scr.y < 14 || scr.y > this.heightCss - 10) continue;
        const shade = pf.lensShading?.[activeLens] || pf.lensShading?.architecture;
        const badgeText = shade?.badge || `${pf.diffKind.toUpperCase()}`;
        const tw = ctx.measureText(badgeText).width;
        const pillW = tw + 10;
        const pillH = 17;
        const rx = scr.x - pillW / 2;
        const ry = scr.y - pillH;
        const collides = prBadgesShown.some(
          (o) => rx < o.x + o.w + 4 && rx + pillW + 4 > o.x && ry < o.y + o.h + 3 && ry + pillH + 3 > o.y,
        );
        if (collides) continue;
        prBadgesShown.push({ x: rx, y: ry, w: pillW, h: pillH });
        ctx.fillStyle = shade?.epistemicLabel === 'unknown' ? '#475569' : (shade?.color || '#36809e');
        ctx.beginPath();
        ctx.roundRect(rx, ry, pillW, pillH, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(badgeText, rx + 5, ry + pillH / 2 + 0.5);
      }
    }

    // 3. Active story step numbered callout pins (reads step.resolution?.buildingId per RenderedStoryStep!)
    if (activeStory && Array.isArray(activeStory.steps)) {
      for (let i = 0; i < activeStory.steps.length; i += 1) {
        const step = activeStory.steps[i];
        const stepBldgId = step.resolution?.buildingId ?? step.buildingId;
        if (!stepBldgId) continue;
        const b = projection.buildings.find((item) => item.id === stepBldgId);
        if (!b) continue;
        const h = Math.max(0.45, b.height * 0.78);
        const scr = this.projectToScreen(b.x + b.width / 2, 0.21 + h + 0.55, b.z + b.depth / 2);
        if (!scr.visible) continue;
        // D-2: activeStoryStepIndex is 1-based (step.index in 1..N)
        const isCurrent = (step.index ?? i + 1) === activeStoryStepIndex;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, isCurrent ? 11 : 8.5, 0, Math.PI * 2);
        ctx.fillStyle = isCurrent ? '#0284c7' : '#0f172a';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px system-ui, sans-serif';
        const num = String(step.index ?? i + 1);
        const nw = ctx.measureText(num).width;
        ctx.fillText(num, scr.x - nw / 2, scr.y + 0.5);
      }
    }

    // 3a. Active OpenTelemetry trace numbered span callout pins (emerald Observed / amber Inferred / crimson Error!)
    if (state.activeTrace && Array.isArray(state.activeTrace.spans)) {
      const seenBldg = new Set();
      // Draw selected span last so it renders cleanly on top
      const orderedSpans = [...state.activeTrace.spans].sort((a, b) =>
        a.spanId === state.activeTraceSpanId ? 1 : b.spanId === state.activeTraceSpanId ? -1 : a.orderIndex - b.orderIndex,
      );
      for (const sp of orderedSpans) {
        if (!sp.buildingId) continue;
        const isCurrent = sp.spanId === state.activeTraceSpanId;
        if (seenBldg.has(sp.buildingId) && !isCurrent) continue;
        seenBldg.add(sp.buildingId);
        const b = projection.buildings.find((item) => item.id === sp.buildingId);
        if (!b) continue;
        const h = Math.max(0.45, b.height * 0.78);
        const scr = this.projectToScreen(b.x + b.width / 2, 0.21 + h + 0.62, b.z + b.depth / 2);
        if (!scr.visible) continue;
        const fillCol =
          sp.statusCode === 'ERROR'
            ? '#dc2626'
            : sp.epistemicLabel === 'observed'
              ? (isCurrent ? '#10b981' : '#0f766e')
              : '#d97706';
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, isCurrent ? 12 : 9, 0, Math.PI * 2);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.strokeStyle = isCurrent ? '#fef08a' : '#ffffff';
        ctx.lineWidth = isCurrent ? 2.6 : 1.8;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px system-ui, sans-serif';
        const num = String(sp.orderIndex);
        const nw = ctx.measureText(num).width;
        ctx.fillText(num, scr.x - nw / 2, scr.y + 0.5);
      }
    }

    // 3b. Selected moving vehicle live tracking reticle on 2D overlay
    if (state.selectedVehicleId && this.trafficVehicles.length > 0) {
      const selV = this.trafficVehicles.find((v) => v.id === state.selectedVehicleId);
      if (selV && selV.mesh) {
        const scr = this.projectToScreen(selV.mesh.position.x, selV.mesh.position.y + 0.35, selV.mesh.position.z);
        if (scr.visible) {
          ctx.beginPath();
          ctx.arc(scr.x, scr.y, 12, 0, Math.PI * 2);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(scr.x, scr.y, 15, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    // 4. RFC9-38 non-truth interpolated transition disclosure ribbon (only during active morphs)
    if (state.morph?.showRibbon && state.morph?.label) {
      const label = String(state.morph.label);
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 24;
      const rx = (this.widthCss - pw) / 2;
      const ry = 10;
      ctx.fillStyle = darkTheme ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(rx, ry, pw, ph, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = darkTheme ? '#e2e8f0' : '#1e293b';
      ctx.fillText(label, rx + 10, ry + ph / 2 + 0.5);
    }
  }

  ensureAnimationLoop(state) {
    const wantsAnim =
      this.isWebGL &&
      !state.schematicMode &&
      !state.reducedMotion &&
      (this.trafficVehicles.length > 0 || this.craneJibs.length > 0 || this.storyPackets.length > 0);

    if (!wantsAnim) {
      if (this.animRaf) {
        cancelAnimationFrame(this.animRaf);
        this.animRaf = 0;
      }
      return;
    }

    if (this.animRaf) return;
    this.lastAnimTime = performance.now();
    const tick = (now) => {
      this.animRaf = 0;
      if (!this.lastState || this.lastState.schematicMode || this.lastState.reducedMotion) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastAnimTime) / 1000));
      this.lastAnimTime = now;
      this.syncSizeIfNeeded();
      this.updateAnimatedProps(dt, false, false);
      this.syncCamera(this.lastState.camera);
      this.renderer.render(this.scene, this.orthoCamera);
      this.drawLabelOverlay(this.lastState);
      this.animRaf = requestAnimationFrame(tick);
    };
    this.animRaf = requestAnimationFrame(tick);
  }

  render(state) {
    if (!this.isWebGL && this.fallback2d) {
      this.fallback2d.render(state);
      return;
    }
    // Always ensure WebGL & DPR label overlay match live canvas layout before rendering frame 1 or after drawer/viewport resize!
    this.syncSizeIfNeeded();
    this.lastState = state;
    const darkTheme = state.theme === 'dark';
    const palette = darkTheme ? DARK_PALETTE : LIGHT_PALETTE;

    if (this.lastTheme !== state.theme) {
      this.lastTheme = state.theme;
      this.scene.background = new THREE.Color(palette.sky);
      this.groundMesh.material.color.setHex(palette.ground);
      this.sunLight.color.setHex(palette.sunColor);
      this.hemiLight.color.setHex(palette.hemiSky);
      this.hemiLight.groundColor.setHex(palette.hemiGround);
      this.lastProjectionKey = '';
    }

    const proj = state.projection;
    const projKey = `${proj.projectionDigest ?? ''}:${proj.viewId}:${proj.lensId ?? ''}:${proj.evaluation?.snapshotRevision ?? ''}:${proj.districts.length}:${proj.roads?.length ?? 0}:${state.theme}`;
    const staticRebuilt = projKey !== this.lastProjectionKey;
    if (staticRebuilt) {
      this.lastProjectionKey = projKey;
      this.rebuildStaticCity(proj, palette, darkTheme);
    }

    // Only rebuild dynamic buildings/diorama when scene data actually changes — NEVER on pure camera pan/zoom/orbit (BF-1 & D-6)!
    const morphProgress = state.morph ? Number((state.morph.progress ?? state.morph.t ?? 1).toFixed(3)) : 1;
    const sceneKey = [
      projKey,
      state.selectedBuildingId ?? '',
      state.hoveredBuildingId ?? '',
      state.selectedDistrictId ?? '',
      state.pinnedFileId ?? '',
      state.linkMode ?? 'selected',
      state.schematicMode ? '1' : '0',
      state.activeStory?.id ?? '',
      state.activeStoryStepIndex ?? '',
      state.activeTrace?.id ?? '',
      state.activeTraceSpanId ?? '',
      state.activePr?.id ?? '',
      state.activePr?.digest ?? '',
      state.prFocusMode === false ? '0' : '1',
      state.prShowArcs === false ? '0' : '1',
      state.activeProposal?.id ?? '',
      state.selectedProposalItemId ?? '',
      state.selectedVehicleId ?? '',
      state.timelapseDiff?.baseIdx ?? '',
      state.timelapseDiff?.targetIdx ?? '',
      state.timelapseDiff?.focusMode ? '1' : '0',
      state.timelapseDiff?.stats?.baseCommit ?? '',
      state.timelapseDiff?.stats?.targetCommit ?? '',
      state.personalHighlightState?.highlightedBuildingIds?.join(',') ?? '',
      state.deltaAddedIds?.size ?? 0,
      state.deltaChangedIds?.size ?? 0,
      morphProgress,
    ].join('|');

    if (staticRebuilt || sceneKey !== this.lastSceneKey) {
      this.lastSceneKey = sceneKey;
      this.rebuildBuildingsAndDiorama(state, palette, darkTheme);
    }
    this.updateAnimatedProps(0, Boolean(state.reducedMotion), Boolean(state.schematicMode));

    this.syncCamera(state.camera);
    this.renderer.render(this.scene, this.orthoCamera);
    this.drawLabelOverlay(state);
    this.ensureAnimationLoop(state);
  }

  pause() {
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = 0;
    }
  }

  dispose() {
    this.pause();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.isWebGL && this.sharedGeos && this.sharedTexs) {
      clearGroup(this.staticGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.buildingsGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.dioramaGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.overlay3dGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.storyGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.proposalGroup, this.sharedGeos, this.sharedTexs);
      clearGroup(this.trafficGroup, this.sharedGeos, this.sharedTexs);
      for (const g of this.sharedGeos) g.dispose();
      for (const t of this.sharedTexs) t.dispose();
      if (this.groundMesh) {
        this.groundMesh.geometry.dispose();
        this.groundMesh.material.dispose();
      }
    }
    if (this.overlayCanvas && this.overlayCanvas.parentElement) {
      this.overlayCanvas.parentElement.removeChild(this.overlayCanvas);
      this.overlayCanvas = null;
      this.overlayCtx = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
