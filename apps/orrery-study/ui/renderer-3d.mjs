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
  sunColor: 0xdbeafe,
  hemiSky: 0x64748b,
  hemiGround: 0x1e293b,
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
  ctx.fillStyle = darkTheme ? '#333b46' : '#c2c7ce';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = darkTheme ? '#4b5563' : '#9aa2ad';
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

  constructor(canvas) {
    this.canvas = canvas;
    try {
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
    } catch {
      // Graceful non-WebGL fallback (RFC9-46)
      this.isWebGL = false;
      this.fallback2d = new CityCanvasRenderer(canvas);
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
    if (!this.orthoCamera || this.pickables.length === 0) {
      return { kind: 'none', id: null };
    }
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.orthoCamera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    if (hits.length > 0) {
      // Prefer buildings & proposals over district plinths when overlapping
      const bHit = hits.find((h) => h.object.userData?.kind === 'building' || h.object.userData?.kind === 'proposal-item');
      const pick = bHit ?? hits[0];
      if (pick?.object?.userData?.kind && pick.object.userData.id) {
        return { kind: pick.object.userData.kind, id: pick.object.userData.id };
      }
    }
    return { kind: 'none', id: null };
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

      const isUnknown = b.epistemicLabel === 'unknown' || b.heightUnknown || b.colorUnknown;
      const isSelected = b.id === selectedBuildingId;
      const isHovered = b.id === hoveredBuildingId;
      const diffEntry = diffByFileId?.get(b.fileId);
      const isAdded = Boolean(isDeltaAdded || diffEntry?.kind === 'added');
      const isGrown = diffEntry?.kind === 'grew';
      const isShrunk = diffEntry?.kind === 'shrunk';
      const isDimmedByDiffFocus = Boolean(
        timelapseDiff?.focusMode && diffEntry && diffEntry.kind === 'unchanged' && !isSelected && !isHovered,
      );

      let baseCol = parseColorSafe(b.color, darkTheme ? 0x64748b : 0x7c8ea0);
      if (isUnknown) {
        baseCol = new THREE.Color(darkTheme ? 0x6b7280 : 0x9aa3ae);
      } else if (isSuperseded) {
        baseCol.lerp(new THREE.Color(0x7c8a9a), 0.28);
      }
      if (isAdded) {
        baseCol.lerp(new THREE.Color(palette.diffAdded), 0.42);
      }

      const settled = !isUnknown && (b.lastCommitDaysAgo === null || b.lastCommitDaysAgo > 14);
      const useFacade = !schematicMode && !isUnknown && b.resourceKind === 'code' && h >= 0.7;

      const mat = new THREE.MeshStandardMaterial({
        color: baseCol,
        map: isUnknown ? hatchTex : useFacade ? (settled ? texLit : texDim) : null,
        roughness: isUnknown ? 0.92 : b.resourceKind === 'doc' ? 0.75 : 0.62,
        metalness: b.resourceKind === 'code' ? 0.08 : 0.02,
        transparent: isDimmedByDiffFocus,
        opacity: isDimmedByDiffFocus ? 0.34 : 1.0,
        emissive: isSelected
          ? new THREE.Color(palette.selectGold)
          : isHovered
            ? new THREE.Color(palette.hoverCyan)
            : new THREE.Color(0x000000),
        emissiveIntensity: isSelected ? 0.32 : isHovered ? 0.18 : 0,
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

      // Architectural roof detail (tiered penthouse on tall code towers, sloped civic roof on docs)
      if (!schematicMode && !isUnknown) {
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
        } else if (b.resourceKind === 'code' && h > 2.2) {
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

      // Two-tone A -> B diff caps (RFC9-57)
      if (isGrown) {
        const capH = Math.max(0.28, h * 0.24);
        const cap = new THREE.Mesh(
          this.boxGeo,
          new THREE.MeshStandardMaterial({ color: palette.diffGrown, roughness: 0.45 }),
        );
        cap.scale.set(w * 1.03, capH, d * 1.03);
        cap.position.set(wx, baseY + h - capH / 2 + 0.02, wz);
        this.overlay3dGroup.add(cap);
      } else if (isShrunk) {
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

    // Static Observed Dependency-Road Traffic Pulses (stripped in Schematic Mode, dimmed during active stories so story propagation leads the eye!)
    const storyActive = Boolean(activeStory && Array.isArray(activeStory.edges) && activeStory.edges.length > 0);
    if (!schematicMode && cues.trafficRoutes.length > 0) {
      const vehicleColors = [0x3b82f6, 0x0ea5e9, 0x6366f1, 0x14b8a6, 0xf59e0b];
      for (let i = 0; i < cues.trafficRoutes.length; i += 1) {
        const route = cues.trafficRoutes[i];
        const fromPos = buildingPositions.get(route.fromId);
        const toPos = buildingPositions.get(route.toId);
        if (!fromPos || !toPos) continue;
        // Orthogonal L-shaped road path between buildings
        const p0 = new THREE.Vector3(fromPos.x, 0.24, fromPos.z);
        const mid = new THREE.Vector3(toPos.x, 0.24, fromPos.z);
        const p1 = new THREE.Vector3(toPos.x, 0.24, toPos.z);
        const seg1 = p0.distanceTo(mid);
        const seg2 = mid.distanceTo(p1);
        if (seg1 + seg2 < 0.8) continue;

        const carMat = new THREE.MeshStandardMaterial({
          color: vehicleColors[i % vehicleColors.length],
          roughness: 0.4,
          transparent: storyActive,
          opacity: storyActive ? 0.24 : 1.0,
          emissive: new THREE.Color(vehicleColors[i % vehicleColors.length]),
          emissiveIntensity: storyActive ? 0.04 : darkTheme ? 0.45 : 0.12,
        });
        const car = new THREE.Mesh(this.carGeo, carMat);
        car.castShadow = !storyActive;
        this.trafficGroup.add(car);
        this.trafficVehicles.push({
          mesh: car,
          p0,
          mid,
          p1,
          seg1,
          seg2,
          total: seg1 + seg2,
          speed: 2.2 + (i % 4) * 0.45,
          phase: hashSeed(route.edgeId),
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

          // Ground road-lane story courier: box vehicle for Observed static edges, distinct octahedron for Inferred hops (RFC9-48 non-color carrier!)
          const gp0 = new THREE.Vector3(fromPos.x, 0.28, fromPos.z);
          const gmid = new THREE.Vector3(toPos.x, 0.28, fromPos.z);
          const gp1 = new THREE.Vector3(toPos.x, 0.28, toPos.z);
          const gseg1 = gp0.distanceTo(gmid);
          const gseg2 = gmid.distanceTo(gp1);
          if (gseg1 + gseg2 >= 0.6) {
            const courier = new THREE.Mesh(
              isObserved ? this.carGeo : this.packetGeo,
              new THREE.MeshStandardMaterial({
                color,
                emissive: new THREE.Color(color),
                emissiveIntensity: isCurrentHop ? 0.75 : 0.4,
                roughness: 0.25,
              }),
            );
            courier.scale.setScalar(isCurrentHop ? 1.25 : 0.95);
            this.trafficGroup.add(courier);
            this.trafficVehicles.push({
              mesh: courier,
              p0: gp0,
              mid: gmid,
              p1: gp1,
              seg1: gseg1,
              seg2: gseg2,
              total: gseg1 + gseg2,
              speed: isCurrentHop ? 5.2 : 3.4,
              phase: (ei * 0.31) % 1,
            });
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

    // Advance tiny low-poly traffic vehicles along orthogonal static dependency roads
    for (const v of this.trafficVehicles) {
      const dist = ((v.phase * v.total + this.elapsedSec * v.speed) % v.total + v.total) % v.total;
      if (dist <= v.seg1 && v.seg1 > 0.001) {
        const f = dist / v.seg1;
        v.mesh.position.lerpVectors(v.p0, v.mid, f);
        v.mesh.rotation.y = -Math.atan2(v.mid.z - v.p0.z, v.mid.x - v.p0.x);
      } else {
        const f = v.seg2 > 0.001 ? (dist - v.seg1) / v.seg2 : 0;
        v.mesh.position.lerpVectors(v.mid, v.p1, f);
        v.mesh.rotation.y = -Math.atan2(v.p1.z - v.mid.z, v.p1.x - v.mid.x);
      }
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
      const b = projection.buildings.find((item) => item.id === fid);
      if (!b) continue;
      const h = Math.max(0.45, b.height * 0.78);
      const scr = this.projectToScreen(b.x + b.width / 2, 0.21 + h + 0.65, b.z + b.depth / 2);
      if (!scr.visible) continue;
      const label = b.epistemicLabel === 'unknown' ? `${b.label} · Unknown` : b.label;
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
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    if (cssW !== this.widthCss || cssH !== this.heightCss || !this.overlayCanvas) {
      if (!this.overlayCanvas) this.attachLabelOverlay();
      this.resize();
    }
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
    const projKey = `${proj.projectionDigest ?? ''}:${proj.viewId}:${proj.evaluation?.snapshotRevision ?? ''}:${proj.districts.length}:${proj.roads?.length ?? 0}:${state.theme}`;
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
      state.activeProposal?.id ?? '',
      state.selectedProposalItemId ?? '',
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
