import { selectPrBuildingVisualState, selectPrVisualOverlayState } from "../../../packages/orrery-core/dist/index.js";

const LIGHT_THEME = {
  ground: "#f2efe9",
  gridLine: "rgba(130, 118, 100, 0.13)",
  arterial: "#dcd5c8",
  arterialCurb: "#c7beb0",
  arterialStripe: "rgba(255, 252, 245, 0.78)",
  collector: "#e5dfd4",
  apronFill: "#eae4d8",
  apronStroke: "#c4baaa",
  apronSharedFill: "#e4e2ec",
  apronUnmappedFill: "#e6e1d9",
  apronUnmappedStroke: "#8d7a64",
  apronDocFill: "#efe6d5",
  apronVaultFill: "#dfe5e9",
  vacantFill: "#dedbd4",
  vacantStroke: "#787f88",
  clayDim: "#d9d4ca",
  shadow: "rgba(42, 36, 28, 0.16)",
  labelBg: "rgba(252, 250, 246, 0.94)",
  labelFg: "#1b2228",
  labelBorder: "rgba(120, 112, 98, 0.45)",
  focusRing: "#6d3be6",
  pinRing: "#d9532f",
  linkOut: "#1f6fa8",
  linkIn: "#c7741a",
  linkCross: "rgba(31, 111, 168, 0.34)",
  linkIntra: "rgba(95, 112, 128, 0.22)",
  depHonored: "#2a8468",
  depNotHonored: "#c57a1c",
  deltaAdded: "#109b72",
  deltaGrew: "#df8b16",
  deltaChanged: "#c48836",
  deltaShrunk: "#d13a67",
  deltaShrunkFill: "rgba(209, 58, 103, 0.14)",
  deltaDeleted: "#c93245",
  deltaDeletedFill: "rgba(201, 50, 69, 0.11)",
  deltaDeletedBack: "rgba(201, 50, 69, 0.34)",
  storySolid: "#1f648a",
  storyReverse: "#3d7c68",
  storyInferred: "#b8621b",
  storySameFile: "#6d3be6",
  hatchLight: "rgba(255, 255, 255, 0.34)",
  hatchDark: "rgba(30, 36, 42, 0.34)",
  reservedFutureFill: "rgba(222, 215, 202, 0.34)",
  reservedFutureStroke: "rgba(155, 145, 128, 0.42)",
  propProposedStroke: "#0d84a6",
  propProposedFill: "rgba(13, 132, 166, 0.085)",
  propProposedBack: "rgba(13, 132, 166, 0.30)",
  propProgressStroke: "#c77416",
  propProgressFill: "rgba(199, 116, 22, 0.095)",
  propProgressBack: "rgba(199, 116, 22, 0.32)"
};

const DARK_THEME = {
  ground: "#071012",
  gridLine: "rgba(120, 165, 175, 0.09)",
  arterial: "#0e1d22",
  arterialCurb: "#1c333b",
  arterialStripe: "rgba(140, 176, 184, 0.28)",
  collector: "#0b171b",
  apronFill: "#102126",
  apronStroke: "#294248",
  apronSharedFill: "#171c2b",
  apronUnmappedFill: "#181c20",
  apronUnmappedStroke: "#a89056",
  apronDocFill: "#1d1b15",
  apronVaultFill: "#121d24",
  vacantFill: "#192024",
  vacantStroke: "#8a949e",
  clayDim: "#1c2b30",
  shadow: "rgba(0, 0, 0, 0.42)",
  labelBg: "rgba(12, 24, 27, 0.94)",
  labelFg: "#dfe9e7",
  labelBorder: "rgba(62, 102, 112, 0.65)",
  focusRing: "#b98eff",
  pinRing: "#f3c56f",
  linkOut: "#78e1d1",
  linkIn: "#f3c56f",
  linkCross: "rgba(120, 225, 209, 0.30)",
  linkIntra: "rgba(140, 176, 184, 0.16)",
  depHonored: "#78e1d1",
  depNotHonored: "#f3c56f",
  deltaAdded: "#44e6b4",
  deltaGrew: "#f7bc45",
  deltaChanged: "#f3c56f",
  deltaShrunk: "#ff6b98",
  deltaShrunkFill: "rgba(255, 107, 152, 0.16)",
  deltaDeleted: "#ff5c72",
  deltaDeletedFill: "rgba(255, 92, 114, 0.13)",
  deltaDeletedBack: "rgba(255, 92, 114, 0.36)",
  storySolid: "#78e1d1",
  storyReverse: "#88d4a6",
  storyInferred: "#f3c56f",
  storySameFile: "#b98eff",
  hatchLight: "rgba(255, 255, 255, 0.24)",
  hatchDark: "rgba(7, 16, 18, 0.55)",
  reservedFutureFill: "rgba(16, 33, 38, 0.34)",
  reservedFutureStroke: "rgba(56, 88, 96, 0.42)",
  propProposedStroke: "#5de2f5",
  propProposedFill: "rgba(93, 226, 245, 0.085)",
  propProposedBack: "rgba(93, 226, 245, 0.28)",
  propProgressStroke: "#f5bc5b",
  propProgressFill: "rgba(245, 188, 91, 0.095)",
  propProgressBack: "rgba(245, 188, 91, 0.30)"
};

function parseHex(hex) {
  const clean = hex.replace("#", "");
  const n = Number.parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}

function shadeHex(hex, factor, desaturate = 0) {
  let [r, g, b] = parseHex(hex);
  if (desaturate > 0) {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = r + (lum - r) * desaturate;
    g = g + (lum - g) * desaturate;
    b = b + (lum - b) * desaturate;
  }
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
}

function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

/**
 * Default camera uses Civilization-style orthogonal tactical framing (`civ`):
 * crisp north-south / east-west municipal avenues with a comfortable ~46° tilt.
 */
export function createDefaultCamera(projection, mode = "civ") {
  const cx = (projection.bounds.minX + projection.bounds.maxX) / 2;
  const cz = (projection.bounds.minZ + projection.bounds.maxZ) / 2;
  const spanX = Math.max(12, projection.bounds.maxX - projection.bounds.minX);
  const spanZ = Math.max(12, projection.bounds.maxZ - projection.bounds.minZ);
  const span = Math.max(spanX, spanZ);
  return {
    yaw: mode === "civ" || mode === "plan" ? 0 : mode === "perspective" ? -Math.PI * 0.20 : -Math.PI * 0.25,
    pitch: mode === "plan" ? Math.PI * 0.495 : mode === "civ" ? 0.80 : mode === "perspective" ? 0.56 : 0.62,
    zoom: Math.max(7.2, Math.min(34, 1180 / (span * 1.15))),
    targetX: cx,
    targetZ: cz,
    mode
  };
}

export class CityCanvasRenderer {
  canvas;
  ctx;
  hitPolys = [];
  widthCss = 1;
  heightCss = 1;

  constructor(canvas) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      throw new Error("Could not acquire 2D rendering context");
    }
    this.ctx = ctx;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    this.widthCss = Math.max(1, Math.round(rect.width));
    this.heightCss = Math.max(1, Math.round(rect.height));
    const targetW = Math.round(this.widthCss * dpr);
    const targetH = Math.round(this.heightCss * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    for (let i = this.hitPolys.length - 1; i >= 0; i -= 1) {
      const poly = this.hitPolys[i];
      if (pointInPolygon(px, py, poly.pts)) {
        return { kind: poly.kind, id: poly.id };
      }
    }
    return { kind: "none", id: null };
  }

  projectPoint(wx, wy, wz, camera) {
    const dx = wx - camera.targetX;
    const dz = wz - camera.targetZ;
    const cosY = Math.cos(camera.yaw);
    const sinY = Math.sin(camera.yaw);
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const cosP = Math.cos(camera.pitch);
    const sinP = Math.sin(camera.pitch);
    const cy = wy * cosP - rz * sinP;
    const depth = wy * sinP + rz * cosP;
    let scale = camera.zoom;
    if (camera.mode === "perspective") {
      const camDist = 115;
      const denom = Math.max(18, camDist - depth);
      scale = camera.zoom * camDist / denom;
    }
    return {
      x: this.widthCss * 0.5 + rx * scale,
      y: this.heightCss * 0.52 - cy * scale,
      depth
    };
  }

  /**
   * Exact inverse projection from CSS client coordinates onto the y=0 ground
   * plane so Civ-style left-drag panning and wheel zoom-to-cursor stay 1:1
   * glued to the exact map spot under the pointer.
   */
  unprojectToGround(clientX, clientY, camera) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const sinP = Math.max(0.18, Math.sin(camera.pitch));
    const cosP = Math.cos(camera.pitch);
    const cosY = Math.cos(camera.yaw);
    const sinY = Math.sin(camera.yaw);

    // Orthographic exact inverse (also seeds perspective iteration).
    let rx = (sx - this.widthCss * 0.5) / camera.zoom;
    let rz = (sy - this.heightCss * 0.52) / (camera.zoom * sinP);

    if (camera.mode === "perspective") {
      const camDist = 115;
      for (let iter = 0; iter < 4; iter += 1) {
        const depth = rz * cosP;
        const scale = camera.zoom * camDist / Math.max(18, camDist - depth);
        rx = (sx - this.widthCss * 0.5) / scale;
        rz = (sy - this.heightCss * 0.52) / (scale * sinP);
      }
    }

    const dx = rx * cosY + rz * sinY;
    const dz = -rx * sinY + rz * cosY;
    return {
      x: camera.targetX + dx,
      z: camera.targetZ + dz
    };
  }

  drawHatchPolygon(pts, strokeColor, spacing = 6) {
    const ctx = this.ctx;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX - minX < 3 || maxY - minY < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.15;
    const h = maxY - minY;
    ctx.beginPath();
    for (let x = minX - h; x <= maxX + h; x += spacing) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x + h, maxY);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawPoly(pts, fill, stroke, lineWidth = 1, dash) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill !== null) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke !== null) {
      ctx.save();
      if (dash && dash.length > 0) ctx.setLineDash([...dash]);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawElevatedArc(fromPos, toPos, camera, opts) {
    const ctx = this.ctx;
    const pStart = this.projectPoint(fromPos.x + fromPos.w * 0.5, fromPos.h + 0.32, fromPos.z + fromPos.d * 0.5, camera);
    const pEnd = this.projectPoint(toPos.x + toPos.w * 0.5, toPos.h + 0.32, toPos.z + toPos.d * 0.5, camera);
    const span = Math.hypot(toPos.x - fromPos.x, toPos.z - fromPos.z);
    const liftH = Math.max(fromPos.h, toPos.h) + Math.min(9.5, (opts.liftBase ?? 2.4) + span * 0.14);
    const pMid = this.projectPoint(
      (fromPos.x + toPos.x + fromPos.w) * 0.5,
      liftH,
      (fromPos.z + toPos.z + fromPos.d) * 0.5,
      camera
    );

    ctx.save();
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = opts.width;
    if (opts.dash && opts.dash.length > 0) ctx.setLineDash(opts.dash);
    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.quadraticCurveTo(pMid.x, pMid.y, pEnd.x, pEnd.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (opts.chevron) {
      const t = 0.56;
      const cx = (1 - t) * (1 - t) * pStart.x + 2 * (1 - t) * t * pMid.x + t * t * pEnd.x;
      const cy = (1 - t) * (1 - t) * pStart.y + 2 * (1 - t) * t * pMid.y + t * t * pEnd.y;
      const tx = 2 * (1 - t) * (pMid.x - pStart.x) + 2 * t * (pEnd.x - pMid.x);
      const ty = 2 * (1 - t) * (pMid.y - pStart.y) + 2 * t * (pEnd.y - pMid.y);
      const ang = Math.atan2(ty, tx);
      const sz = opts.chevronSize ?? 6.5;
      ctx.fillStyle = opts.color;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * sz, cy + Math.sin(ang) * sz);
      ctx.lineTo(cx + Math.cos(ang + 2.45) * sz, cy + Math.sin(ang + 2.45) * sz);
      ctx.lineTo(cx + Math.cos(ang - 2.45) * sz, cy + Math.sin(ang - 2.45) * sz);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Renders an unmistakable hollow 3D wireframe cuboid for proposed or
   * in-progress estimated work (RFC9-40, RFC9-42, VIS-2): back edges faint
   * dashed for see-through depth, ultra-light glass tint on front panes,
   * crisp dashed front wireframe + CAD vertex nodes — never solid, never green.
   */
  drawHollowBox(hb, camera, tokens, isSelected) {
    const ctx = this.ctx;
    const isProg = hb.workState === "in-progress";
    const stroke = isSelected ? tokens.focusRing : isProg ? tokens.propProgressStroke : tokens.propProposedStroke;
    const fill = isProg ? tokens.propProgressFill : tokens.propProposedFill;
    const backStroke = isProg ? tokens.propProgressBack : tokens.propProposedBack;
    const dash = isProg ? [4, 2.5] : [6, 3.5];

    const b0 = this.projectPoint(hb.x, hb.baseY, hb.z, camera);
    const b1 = this.projectPoint(hb.x + hb.width, hb.baseY, hb.z, camera);
    const b2 = this.projectPoint(hb.x + hb.width, hb.baseY, hb.z + hb.depth, camera);
    const b3 = this.projectPoint(hb.x, hb.baseY, hb.z + hb.depth, camera);
    const t0 = this.projectPoint(hb.x, hb.topY, hb.z, camera);
    const t1 = this.projectPoint(hb.x + hb.width, hb.topY, hb.z, camera);
    const t2 = this.projectPoint(hb.x + hb.width, hb.topY, hb.z + hb.depth, camera);
    const t3 = this.projectPoint(hb.x, hb.topY, hb.z + hb.depth, camera);

    const isFront = (p0, p1, p3) =>
      (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x) < -1e-4;

    const walls = [
      { pts: [b3, b2, t2, t3], edges: [[b3, b2], [b2, t2], [t2, t3], [t3, b3]] }, // +Z
      { pts: [b1, b0, t0, t1], edges: [[b1, b0], [b0, t0], [t0, t1], [t1, b1]] }, // -Z
      { pts: [b2, b1, t1, t2], edges: [[b2, b1], [b1, t1], [t1, t2], [t2, b2]] }, // +X
      { pts: [b0, b3, t3, t0], edges: [[b0, b3], [b3, t3], [t3, t0], [t0, b0]] }  // -X
    ];
    const frontWalls = [];
    const backWalls = [];
    for (const w of walls) {
      if (isFront(w.pts[0], w.pts[1], w.pts[3])) frontWalls.push(w);
      else backWalls.push(w);
    }

    // 1. Back hidden wireframe edges (faint dashed interior ribs).
    ctx.save();
    ctx.strokeStyle = backStroke;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([3, 3.5]);
    ctx.beginPath();
    for (const bw of backWalls) {
      for (const [pA, pB] of bw.edges) {
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
      }
    }
    ctx.stroke();
    ctx.restore();

    // 2. Ultra-light translucent glass tint on front panes + roof (always clearly hollow!).
    for (const fw of frontWalls) {
      this.drawPoly(fw.pts, fill, null);
    }
    this.drawPoly([t0, t1, t2, t3], fill, null);

    // 3. Subtle diagonal blueprint construction X-hairline on the largest front wall.
    if (frontWalls.length > 0 && hb.topY - hb.baseY >= 0.8) {
      const fw = frontWalls[0];
      ctx.save();
      ctx.strokeStyle = backStroke;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(fw.pts[0].x, fw.pts[0].y);
      ctx.lineTo(fw.pts[2].x, fw.pts[2].y);
      ctx.moveTo(fw.pts[1].x, fw.pts[1].y);
      ctx.lineTo(fw.pts[3].x, fw.pts[3].y);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Crisp dashed front wireframe edges + roof outline + transition collar seam.
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isSelected ? 2.6 : 1.75;
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (const fw of frontWalls) {
      for (const [pA, pB] of fw.edges) {
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
      }
    }
    // Roof wireframe perimeter
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.lineTo(t3.x, t3.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Collar ring at baseY for modify-file extensions separating Observed solid below from Estimated hollow above.
    if (hb.kind === "modify-file") {
      this.drawPoly([b0, b1, b2, b3], null, stroke, isSelected ? 2.4 : 1.6);
    }

    // CAD wireframe vertex nodes at the 4 top corners.
    ctx.save();
    ctx.fillStyle = stroke;
    for (const corner of [t0, t1, t2, t3]) {
      ctx.beginPath();
      ctx.arc(corner.x, corner.y, isSelected ? 2.8 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const hull = [b0, b1, b2, b3, t0, t1, t2, t3];
    const minPx = Math.min(...hull.map((p) => p.x));
    const maxPx = Math.max(...hull.map((p) => p.x));
    const minPy = Math.min(...hull.map((p) => p.y));
    const maxPy = Math.max(...hull.map((p) => p.y));
    this.hitPolys.push({
      kind: "proposal-item",
      id: hb.id,
      pts: [
        { x: minPx, y: minPy },
        { x: maxPx, y: minPy },
        { x: maxPx, y: maxPy },
        { x: minPx, y: maxPy }
      ]
    });
  }
  drawDiffGhostBox(box, camera, stroke, fill, backStroke, isDeleted = false) {
    const ctx = this.ctx;
    const b0 = this.projectPoint(box.x, box.baseY, box.z, camera);
    const b1 = this.projectPoint(box.x + box.width, box.baseY, box.z, camera);
    const b2 = this.projectPoint(box.x + box.width, box.baseY, box.z + box.depth, camera);
    const b3 = this.projectPoint(box.x, box.baseY, box.z + box.depth, camera);
    const t0 = this.projectPoint(box.x, box.topY, box.z, camera);
    const t1 = this.projectPoint(box.x + box.width, box.topY, box.z, camera);
    const t2 = this.projectPoint(box.x + box.width, box.topY, box.z + box.depth, camera);
    const t3 = this.projectPoint(box.x, box.topY, box.z + box.depth, camera);
    const isFront = (p0, p1, p3) =>
      (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x) < -1e-4;
    const walls = [
      { pts: [b3, b2, t2, t3], edges: [[b3, b2], [b2, t2], [t2, t3], [t3, b3]] },
      { pts: [b1, b0, t0, t1], edges: [[b1, b0], [b0, t0], [t0, t1], [t1, b1]] },
      { pts: [b2, b1, t1, t2], edges: [[b2, b1], [b1, t1], [t1, t2], [t2, b2]] },
      { pts: [b0, b3, t3, t0], edges: [[b0, b3], [b3, t3], [t3, t0], [t0, b0]] }
    ];
    const frontWalls = [];
    const backWalls = [];
    for (const w of walls) {
      if (isFront(w.pts[0], w.pts[1], w.pts[3])) frontWalls.push(w);
      else backWalls.push(w);
    }
    ctx.save();
    ctx.strokeStyle = backStroke;
    ctx.lineWidth = 0.9;
    ctx.setLineDash([2.5, 3]);
    ctx.beginPath();
    for (const bw of backWalls) {
      for (const [pA, pB] of bw.edges) {
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
      }
    }
    ctx.stroke();
    ctx.restore();
    for (const fw of frontWalls) this.drawPoly(fw.pts, fill, null);
    this.drawPoly([t0, t1, t2, t3], fill, null);
    if (isDeleted && frontWalls.length > 0) {
      const fw = frontWalls[0];
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.0;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(fw.pts[0].x, fw.pts[0].y);
      ctx.lineTo(fw.pts[2].x, fw.pts[2].y);
      ctx.moveTo(fw.pts[1].x, fw.pts[1].y);
      ctx.lineTo(fw.pts[3].x, fw.pts[3].y);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isDeleted ? 1.8 : 1.6;
    ctx.setLineDash([4.5, 3]);
    ctx.beginPath();
    for (const fw of frontWalls) {
      for (const [pA, pB] of fw.edges) {
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
      }
    }
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.lineTo(t3.x, t3.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  drawSolidSegment(x, z, width, depth, baseY, topY, hexColor, theme, desat, edgeStroke, strokeW, isSideFrontFacing, hatchColor = null) {
    const b0 = this.projectPoint(x, baseY, z, this._curCam);
    const b1 = this.projectPoint(x + width, baseY, z, this._curCam);
    const b2 = this.projectPoint(x + width, baseY, z + depth, this._curCam);
    const b3 = this.projectPoint(x, baseY, z + depth, this._curCam);
    const t0 = this.projectPoint(x, topY, z, this._curCam);
    const t1 = this.projectPoint(x + width, topY, z, this._curCam);
    const t2 = this.projectPoint(x + width, topY, z + depth, this._curCam);
    const t3 = this.projectPoint(x, topY, z + depth, this._curCam);
    const topColor = shadeHex(hexColor, theme === "dark" ? 1.12 : 1.08, desat);
    const sideSouth = shadeHex(hexColor, theme === "dark" ? 0.90 : 0.93, desat);
    const sideWest = shadeHex(hexColor, theme === "dark" ? 0.80 : 0.84, desat);
    const sideEast = shadeHex(hexColor, theme === "dark" ? 0.72 : 0.78, desat);
    const sideNorth = shadeHex(hexColor, theme === "dark" ? 0.66 : 0.72, desat);
    const candidateFaces = [
      { pts: [b3, b2, t2, t3], fill: sideSouth },
      { pts: [b1, b0, t0, t1], fill: sideNorth },
      { pts: [b2, b1, t1, t2], fill: sideEast },
      { pts: [b0, b3, t3, t0], fill: sideWest }
    ];
    for (const face of candidateFaces) {
      if (!isSideFrontFacing(face.pts[0], face.pts[1], face.pts[3])) continue;
      this.drawPoly(face.pts, face.fill, edgeStroke, strokeW * 0.85);
      if (hatchColor) this.drawHatchPolygon(face.pts, hatchColor, 5.5);
    }
    const roofPts = [t0, t1, t2, t3];
    this.drawPoly(roofPts, topColor, edgeStroke, strokeW);
    if (hatchColor) this.drawHatchPolygon(roofPts, hatchColor, 5.5);
    return { b0, b1, b2, b3, t0, t1, t2, t3 };
  }

  render(state) {
    this.resize();
    const ctx = this.ctx;
    const {
      projection,
      camera,
      theme,
      activeStory,
      activeProposal = null,
      activePr = null,
      activeTrace = null,
      activeTraceSpanId = null,
      prFocusMode = true,
      prShowArcs = true
    } = state;
    const linkMode = state.linkMode || "selected";
    const tokens = theme === "dark" ? DARK_THEME : LIGHT_THEME;
    this.hitPolys = [];

    // 1. Drafting ground plane.
    ctx.fillStyle = tokens.ground;
    ctx.fillRect(0, 0, this.widthCss, this.heightCss);
    const pad = 16;
    const gMinX = Math.floor((projection.bounds.minX - pad) / 4) * 4;
    const gMaxX = Math.ceil((projection.bounds.maxX + pad) / 4) * 4;
    const gMinZ = Math.floor((projection.bounds.minZ - pad) / 4) * 4;
    const gMaxZ = Math.ceil((projection.bounds.maxZ + pad) / 4) * 4;
    ctx.strokeStyle = tokens.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = gMinX; x <= gMaxX; x += 4) {
      const a = this.projectPoint(x, 0, gMinZ, camera);
      const b = this.projectPoint(x, 0, gMaxZ, camera);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let z = gMinZ; z <= gMaxZ; z += 4) {
      const a = this.projectPoint(gMinX, 0, z, camera);
      const b = this.projectPoint(gMaxX, 0, z, camera);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // 2. Clean two-pass municipal arterial road network (asphalt first, then centerlines so intersections stay crisp).
    const arterials = projection.roads.filter((r) => r.kind === "arterial");
    for (const road of arterials) {
      const pts = [
        this.projectPoint(road.x, 0.01, road.z, camera),
        this.projectPoint(road.x + road.width, 0.01, road.z, camera),
        this.projectPoint(road.x + road.width, 0.01, road.z + road.depth, camera),
        this.projectPoint(road.x, 0.01, road.z + road.depth, camera)
      ];
      this.drawPoly(pts, tokens.arterial, tokens.arterialCurb, 0.6);
    }
    // Draw crisp dashed centerlines cleanly inset from intersection ends.
    for (const road of arterials) {
      const isHoriz = road.width >= road.depth;
      const inset = 1.2;
      if (isHoriz && road.width > inset * 2.5) {
        const m1 = this.projectPoint(road.x + inset, 0.02, road.z + road.depth * 0.5, camera);
        const m2 = this.projectPoint(road.x + road.width - inset, 0.02, road.z + road.depth * 0.5, camera);
        ctx.save();
        ctx.strokeStyle = tokens.arterialStripe;
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(m1.x, m1.y);
        ctx.lineTo(m2.x, m2.y);
        ctx.stroke();
        ctx.restore();
      } else if (!isHoriz && road.depth > inset * 2.5) {
        const m1 = this.projectPoint(road.x + road.width * 0.5, 0.02, road.z + inset, camera);
        const m2 = this.projectPoint(road.x + road.width * 0.5, 0.02, road.z + road.depth - inset, camera);
        ctx.save();
        ctx.strokeStyle = tokens.arterialStripe;
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(m1.x, m1.y);
        ctx.lineTo(m2.x, m2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. District aprons / zoning pads.
    const sortedDistricts = [...projection.districts].sort((a, b) => {
      const da = this.projectPoint(a.x + a.width * 0.5, 0, a.z + a.depth * 0.5, camera).depth;
      const db = this.projectPoint(b.x + b.width * 0.5, 0, b.z + b.depth * 0.5, camera).depth;
      return da - db;
    });

    for (const d of sortedDistricts) {
      const pts = [
        this.projectPoint(d.x, 0.03, d.z, camera),
        this.projectPoint(d.x + d.width, 0.03, d.z, camera),
        this.projectPoint(d.x + d.width, 0.03, d.z + d.depth, camera),
        this.projectPoint(d.x, 0.03, d.z + d.depth, camera)
      ];
      const isSelected = state.selectedDistrictId === d.id;
      const isFuture = d.reservedFuture === true;
      const isGhost = d.kind === "retired-ghost";
      const isUnadopted = d.kind === "unadopted-draft";
      const isConflict = d.kind === "contradiction";
      const isPlacementUndeclared = d.kind === "placement-undeclared";
      const fill = isFuture || isGhost ? tokens.reservedFutureFill
        : isUnadopted ? "rgba(0,0,0,0)"
        : d.kind === "unmapped" || isPlacementUndeclared ? tokens.apronUnmappedFill
        : isConflict ? "rgba(191, 90, 70, 0.12)"
        : d.kind === "docs" ? tokens.apronDocFill
        : d.kind === "vault" ? tokens.apronVaultFill
        : d.kind === "shared" ? tokens.apronSharedFill
        : tokens.apronFill;
      const stroke = isSelected ? tokens.focusRing
        : isFuture || isGhost ? tokens.reservedFutureStroke
        : isUnadopted ? tokens.propProposedStroke
        : isConflict ? tokens.deltaDeleted
        : d.kind === "unmapped" || isPlacementUndeclared ? tokens.apronUnmappedStroke
        : tokens.apronStroke;
      const dash = isFuture || isGhost ? [5, 5]
        : isUnadopted ? [4, 4]
        : isConflict ? [8, 3]
        : d.kind === "unmapped" || isPlacementUndeclared || d.annexOf !== null ? [6, 4]
        : void 0;
      this.drawPoly(pts, fill, stroke, isSelected ? 2.2 : isFuture || isGhost ? 1.0 : d.kind === "unmapped" || isConflict || isPlacementUndeclared ? 1.8 : 1.1, dash);
      if (!isFuture) {
        this.hitPolys.push({ kind: "district", id: d.id, pts });
      }

      // RFC9-39: Vacant unbuilt capabilities render an explicit hatched foundation pad
      // placed in the NEXT FREE parcel slot so it never sits underneath spec.md/README.md!
      if (d.vacantSpec) {
        let vx, vz, vw, vd;
        if (d.buildingCount === 0) {
          const padV = Math.min(1.0, d.width * 0.18);
          vx = d.x + padV;
          vz = d.z + padV;
          vw = Math.max(1.5, d.width - padV * 2);
          vd = Math.max(1.4, d.depth - padV * 2);
        } else {
          // Place beside existing civic spec parcel (next parcel column in 2-col block).
          const slotCol = Math.min(d.cols - 1, d.buildingCount % d.cols);
          const slotRow = Math.floor(d.buildingCount / d.cols);
          const ox = slotCol * (1.6 + 0.45) + Math.floor(slotCol / 2) * (1.05 - 0.45);
          const oz = slotRow * (1.6 + 0.45) + Math.floor(slotRow / 2) * (1.05 - 0.45);
          vx = Math.min(d.x + d.width - 1.9, d.x + 1.25 + ox);
          vz = Math.min(d.z + d.depth - 1.9, d.z + 1.25 + oz);
          vw = 1.54;
          vd = 1.54;
        }
        const vPts = [
          this.projectPoint(vx, 0.10, vz, camera),
          this.projectPoint(vx + vw, 0.10, vz, camera),
          this.projectPoint(vx + vw, 0.10, vz + vd, camera),
          this.projectPoint(vx, 0.10, vz + vd, camera)
        ];
        this.drawPoly(vPts, tokens.vacantFill, tokens.vacantStroke, 1.3, [4, 3]);
        this.drawHatchPolygon(vPts, tokens.hatchDark, 6.5);
      }
    }

    // 4. Collector streets inside 2x2 urban blocks.
    for (const road of projection.roads) {
      if (road.kind !== "collector") continue;
      const pts = [
        this.projectPoint(road.x, 0.04, road.z, camera),
        this.projectPoint(road.x + road.width, 0.04, road.z, camera),
        this.projectPoint(road.x + road.width, 0.04, road.z + road.depth, camera),
        this.projectPoint(road.x, 0.04, road.z + road.depth, camera)
      ];
      this.drawPoly(pts, tokens.collector, null);
    }

    // 4b. Proposed / In-Progress Wireframe District Pads (RFC9-40, RFC9-42).
    if (activeProposal !== null && activeProposal.wireframeDistricts.length > 0) {
      for (const wf of activeProposal.wireframeDistricts) {
        const isProg = wf.workState === "in-progress";
        const wfStroke = isProg ? tokens.propProgressStroke : tokens.propProposedStroke;
        const wfFill = isProg ? tokens.propProgressFill : tokens.propProposedFill;
        const pts = [
          this.projectPoint(wf.x, 0.045, wf.z, camera),
          this.projectPoint(wf.x + wf.width, 0.045, wf.z, camera),
          this.projectPoint(wf.x + wf.width, 0.045, wf.z + wf.depth, camera),
          this.projectPoint(wf.x, 0.045, wf.z + wf.depth, camera)
        ];
        this.drawPoly(pts, wfFill, wfStroke, 1.9, isProg ? [5, 3] : [7, 4]);
      }
    }

    // 5. Compute Spotlight sets (Story Spotlight OR Selected-Building Link Spotlight).
    const storyBuildingIds = new Set();
    const storyStepsByBuilding = new Map();
    if (activeStory !== null) {
      for (const step of activeStory.steps) {
        if (step.resolution.status === "resolved" && step.resolution.buildingId !== null) {
          storyBuildingIds.add(step.resolution.buildingId);
          const list = storyStepsByBuilding.get(step.resolution.buildingId);
          if (list) list.push(step);
          else storyStepsByBuilding.set(step.resolution.buildingId, [step]);
        }
      }
    }

    // Active building link focus set when no story is running and linkMode === "selected".
    const linkFocusId = activeStory === null && linkMode === "selected"
      ? (state.selectedBuildingId || state.hoveredBuildingId)
      : null;
    const linkConnectedIds = new Set();
    const focusedOutEdges = [];
    const focusedInEdges = [];
    if (linkFocusId !== null) {
      linkConnectedIds.add(linkFocusId);
      for (const e of projection.edges) {
        if (e.relation !== "observed-import") continue;
        if (e.fromId === linkFocusId) {
          focusedOutEdges.push(e);
          linkConnectedIds.add(e.toId);
        } else if (e.toId === linkFocusId) {
          focusedInEdges.push(e);
          linkConnectedIds.add(e.fromId);
        }
      }
    }
    const dimUnconnectedSelection =
      activeStory === null &&
      linkMode === "selected" &&
      state.selectedBuildingId !== null &&
      linkConnectedIds.size > 1;

    // 6. Interpolate building coordinates during labelled topology/timelapse morph,
    // and merge standalone hollow proposed outlines into unified painter's depth order!
    const morphT = state.morph ? easeOutCubic(state.morph.progress) : 1;
    const crownsByTargetId = new Map();
    const standaloneHollows = [];
    if (activeProposal !== null) {
      for (const hb of activeProposal.hollowBuildings) {
        if (hb.status !== "placed") continue;
        if (hb.kind === "modify-file" && hb.targetBuildingId) {
          const list = crownsByTargetId.get(hb.targetBuildingId);
          if (list) list.push(hb);
          else crownsByTargetId.set(hb.targetBuildingId, [hb]);
        } else {
          standaloneHollows.push(hb);
        }
      }
    }

    const renderQueue = projection.buildings.map((b) => {
      const prev = state.morph?.fromPositions.get(b.fileId);
      const x = prev ? prev.x + (b.x - prev.x) * morphT : b.x;
      const z = prev ? prev.z + (b.z - prev.z) * morphT : b.z;
      const height = prev ? prev.height + (b.height - prev.height) * morphT : b.height;
      const centerDepth = this.projectPoint(x + b.width * 0.5, 0, z + b.depth * 0.5, camera).depth;
      return { kind: "solid", b, x, z, height, centerDepth };
    });
    const tlDiff = state.timelapseDiff || null;
    if (tlDiff?.deletedBuildings?.length) {
      for (const del of tlDiff.deletedBuildings) {
        const centerDepth = this.projectPoint(del.x + del.width * 0.5, 0, del.z + del.depth * 0.5, camera).depth;
        renderQueue.push({ kind: "deleted-ghost", del, centerDepth });
      }
    }
    for (const hb of standaloneHollows) {
      const centerDepth = this.projectPoint(hb.x + hb.width * 0.5, 0, hb.z + hb.depth * 0.5, camera).depth;
      renderQueue.push({ kind: "hollow", hb, centerDepth });
    }
    renderQueue.sort((a, b) => a.centerDepth - b.centerDepth);

    // Pre-index active trace spans by buildingId ONCE per frame (O(spans) instead of O(buildings * spans); `Codex R2-2 S-trace-idx`).
    const traceSpanByBuildingId = activeTrace ? new Map() : null;
    if (traceSpanByBuildingId && Array.isArray(activeTrace.spans)) {
      for (const sp of activeTrace.spans) {
        if (!sp?.buildingId) continue;
        if (!traceSpanByBuildingId.has(sp.buildingId) || sp.spanId === activeTraceSpanId) {
          traceSpanByBuildingId.set(sp.buildingId, sp);
        }
      }
    }

    const renderedPosById = new Map();
    this._curCam = camera;
    // Exact 2D screen-space back-face test for outward-oriented side quads [p0, p1, p2, p3]:
    // works identically across all 360° yaw angles, pitches, and perspective/orthographic cameras.
    const isSideFrontFacing = (p0, p1, p3) =>
      (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x) < -1e-4;

    for (const item of renderQueue) {
      if (item.kind === "deleted-ghost") {
        const del = item.del;
        const topY = Math.max(0.85, del.height) + 0.05;
        this.drawDiffGhostBox(
          { x: del.x, z: del.z, width: del.width, depth: del.depth, baseY: 0.05, topY },
          camera,
          tokens.deltaDeleted,
          tokens.deltaDeletedFill,
          tokens.deltaDeletedBack,
          true
        );
        const pad = 0.22;
        const fp = [
          this.projectPoint(del.x - pad, 0.07, del.z - pad, camera),
          this.projectPoint(del.x + del.width + pad, 0.07, del.z - pad, camera),
          this.projectPoint(del.x + del.width + pad, 0.07, del.z + del.depth + pad, camera),
          this.projectPoint(del.x - pad, 0.07, del.z + del.depth + pad, camera)
        ];
        this.drawPoly(fp, null, tokens.deltaDeleted, 1.5, [4, 3]);
        continue;
      }
      if (item.kind === "hollow") {
        const hb = item.hb;
        renderedPosById.set(hb.id, { x: hb.x, z: hb.z, w: hb.width, d: hb.depth, h: hb.topY, districtId: hb.districtId });
        this.drawHollowBox(hb, camera, tokens, state.selectedProposalItemId === hb.id);
        continue;
      }
      const { b, x, z, height } = item;
      renderedPosById.set(b.id, { x, z, w: b.width, d: b.depth, h: height, districtId: b.districtId });

      const diffEntry = tlDiff?.byFileId?.get(b.fileId) ?? null;
      const isSelected = state.selectedBuildingId === b.id;
      const isHovered = state.hoveredBuildingId === b.id;
      const isPinned = state.pinnedFileId === b.fileId;
      const isPersonalHighlight =
        !isSelected &&
        !isPinned &&
        Boolean(state.personalHighlightState?.highlightedBuildingIds?.includes(b.id));
      const isSuperseded = b.freshness === "superseded";
      const isStoryMember = storyBuildingIds.has(b.id);
      const isLinkNeighbor = linkConnectedIds.has(b.id);
      const prVisB = selectPrBuildingVisualState(
        activePr,
        b.id,
        b.fileId,
        projection.lensId || "architecture",
        prFocusMode,
        isSelected,
        isHovered
      );
      const prEntryForB = prVisB.prEntry;
      const prLensForB = prVisB.prLens;
      const isPrBlastHighlighted = prVisB.isBlastHighlighted;
      const dimmedByStory = activeStory !== null && !isStoryMember && !isSelected && !isPinned;
      const dimmedByLinkFocus = dimUnconnectedSelection && !isLinkNeighbor && !isPinned;
      const dimmedByDiffFocus = Boolean(tlDiff?.focusMode) && diffEntry === null && !isSelected && !isPinned && !isHovered && !isStoryMember;
      const dimmed = dimmedByStory || dimmedByLinkFocus || dimmedByDiffFocus || prVisB.isDimmedByPr;

      const shPts = [
        this.projectPoint(x + 0.22, 0.05, z + 0.22, camera),
        this.projectPoint(x + b.width + 0.22, 0.05, z + 0.22, camera),
        this.projectPoint(x + b.width + 0.22, 0.05, z + b.depth + 0.22, camera),
        this.projectPoint(x + 0.22, 0.05, z + b.depth + 0.22, camera)
      ];
      this.drawPoly(shPts, tokens.shadow, null);

      const isUnknownB = prEntryForB && prLensForB
        ? prVisB.isUnknown
        : b.epistemicLabel === "unknown" || b.heightUnknown || b.colorUnknown;
      const hatchColor = isUnknownB ? (theme === "dark" ? tokens.hatchLight : tokens.hatchDark) : null;
      const isDiffAdded = diffEntry?.kind === "added";
      const isDiffGrew = diffEntry?.kind === "grew";
      const isDiffShrunk = diffEntry?.kind === "shrunk";
      const isDiffTouched = diffEntry?.kind === "touched";

      const baseHex = prEntryForB && prLensForB
        ? (isUnknownB ? (theme === "dark" ? "#64748b" : "#cbd5e1") : prLensForB.color)
        : isPrBlastHighlighted ? (theme === "dark" ? "#e879f9" : "#a21caf")
        : isDiffAdded ? tokens.deltaAdded
        : dimmed ? tokens.clayDim
        : b.color;
      // RFC9-25: saturation/chroma drop (`desat = 0.8`) is reserved EXCLUSIVELY for `stale` freshness;
      // selection/diff focus dimming uses neutral clayDim fill and outline contrast instead of stealing saturation.
      const desat = b.freshness === "stale" ? 0.8 : 0;

      const edgeStroke = isSelected ? tokens.focusRing
        : isPinned ? tokens.pinRing
        : isHovered ? tokens.focusRing
        : prEntryForB && isUnknownB ? "#e11d48"
        : prEntryForB && prLensForB ? prLensForB.color
        : isPrBlastHighlighted ? "#c026d3"
        : isDiffAdded ? shadeHex(tokens.deltaAdded, theme === "dark" ? 1.35 : 0.72, 0)
        : isDiffGrew ? tokens.deltaGrew
        : isDiffShrunk ? tokens.deltaShrunk
        : isDiffTouched ? tokens.deltaChanged
        : shadeHex(baseHex, theme === "dark" ? 0.52 : 0.62, desat);
      const strokeW = isSelected || isPinned ? 2.1 : (prEntryForB && isUnknownB) ? 1.85 : isHovered || diffEntry || prEntryForB || isPrBlastHighlighted ? 1.55 : 0.75;

      // RFC9-24 / RFC9-41: Superseded evaluations render visibly ghosted (translucent 0.78 alpha + dashed roof collar),
      // pairwise distinct from stale desaturation, RFC9-56 wireframes, RFC9-32 scaffolding, and A -> B diff caps!
      if (isSuperseded) {
        this.ctx.save();
        this.ctx.globalAlpha = 0.78;
      }

      let corners;
      if (isDiffGrew && diffEntry.prevHeight > 0.05 && height > 0.55) {
        // Two-tone split tower: unchanged lower mass (keeping RFC9-25 freshness-owned saturation!) + vivid amber growth cap showing +LOC delta!
        const minCap = Math.min(height * 0.44, 0.52);
        const splitH = Math.max(0.28, Math.min(diffEntry.prevHeight, height - minCap));
        const baseDesat = desat;
        const basePartHex = tlDiff?.focusMode ? tokens.clayDim : b.color;
        const baseStroke = shadeHex(basePartHex, theme === "dark" ? 0.55 : 0.65, baseDesat);
        const lower = this.drawSolidSegment(x, z, b.width, b.depth, 0.05, splitH + 0.05, basePartHex, theme, baseDesat, baseStroke, 0.8, isSideFrontFacing, hatchColor);
        const capStroke = isSelected || isPinned ? edgeStroke : shadeHex(tokens.deltaGrew, theme === "dark" ? 1.3 : 0.72, 0);
        const upper = this.drawSolidSegment(x, z, b.width, b.depth, splitH + 0.05, height + 0.05, tokens.deltaGrew, theme, 0, capStroke, Math.max(strokeW, 1.35), isSideFrontFacing, null);
        // Crisp horizontal growth seam collar at splitH
        this.drawPoly([lower.t0, lower.t1, lower.t2, lower.t3], null, tokens.deltaGrew, 1.6);
        corners = { b0: lower.b0, b1: lower.b1, b2: lower.b2, b3: lower.b3, t0: upper.t0, t1: upper.t1, t2: upper.t2, t3: upper.t3 };
      } else {
        corners = this.drawSolidSegment(x, z, b.width, b.depth, 0.05, height + 0.05, baseHex, theme, desat, edgeStroke, strokeW, isSideFrontFacing, hatchColor);
      }
      const { b0, b1, b2, b3, t0, t1, t2, t3 } = corners;
      if (isSuperseded) {
        this.ctx.restore();
        this.drawPoly([t0, t1, t2, t3], null, tokens.labelBorder, 1.15, [4, 3]);
      }
      if (isPersonalHighlight) {
        // RFC9-51 / RFC6-3: non-truth-bearing personal interaction highlight ring around search/cross-surface hit
        const hp = 0.24;
        const hPts = [
          this.projectPoint(x - hp, 0.08, z - hp, camera),
          this.projectPoint(x + b.width + hp, 0.08, z - hp, camera),
          this.projectPoint(x + b.width + hp, 0.08, z + b.depth + hp, camera),
          this.projectPoint(x - hp, 0.08, z + b.depth + hp, camera)
        ];
        this.drawPoly(hPts, null, tokens.focusRing, 1.7, [3, 3]);
      }

      // Shrunk file: render dashed rose/crimson ghost cap showing the removed height above current roof!
      if (isDiffShrunk && diffEntry.prevHeight > 0.1) {
        const ghostTop = Math.max(diffEntry.prevHeight, height + 0.55) + 0.05;
        this.drawDiffGhostBox(
          { x, z, width: b.width, depth: b.depth, baseY: height + 0.05, topY: ghostTop },
          camera,
          tokens.deltaShrunk,
          tokens.deltaShrunkFill,
          tokens.deltaDeletedBack,
          false
        );
      }

      const isCivic = b.resourceKind === "doc" || b.resourceKind === "spec" || b.resourceKind === "ontology";
      const isVault = b.resourceKind === "vault";
      const roofHighlightHex = isDiffAdded ? tokens.deltaAdded : isDiffGrew ? tokens.deltaGrew : baseHex;
      if (isCivic || isVault) {
        // Flush architectural inset roof detail (zero floating gap at oblique angles).
        const inset = 0.22;
        const r0 = this.projectPoint(x + inset, height + 0.055, z + inset, camera);
        const r1 = this.projectPoint(x + b.width - inset, height + 0.055, z + inset, camera);
        const r2 = this.projectPoint(x + b.width - inset, height + 0.055, z + b.depth - inset, camera);
        const r3 = this.projectPoint(x + inset, height + 0.055, z + b.depth - inset, camera);
        this.drawPoly([r0, r1, r2, r3], shadeHex(roofHighlightHex, 1.18, desat), edgeStroke, 0.8);
      } else if (height >= 4.2 && !b.heightUnknown) {
        const inset = 0.24;
        const c0 = this.projectPoint(x + inset, height + 0.055, z + inset, camera);
        const c1 = this.projectPoint(x + b.width - inset, height + 0.055, z + inset, camera);
        const c2 = this.projectPoint(x + b.width - inset, height + 0.055, z + b.depth - inset, camera);
        const c3 = this.projectPoint(x + inset, height + 0.055, z + b.depth - inset, camera);
        this.drawPoly([c0, c1, c2, c3], shadeHex(roofHighlightHex, 1.16, isDiffAdded || isDiffGrew ? 0 : desat), edgeStroke, 0.7);
      }

      // Draw any attached modify-file hollow outline crown/sleeve cleanly atop this solid building!
      const attachedCrowns = crownsByTargetId.get(b.id);
      if (attachedCrowns) {
        for (const crown of attachedCrowns) {
          const syncedCrown = { ...crown, x, z, width: b.width, depth: b.depth };
          renderedPosById.set(crown.id, { x, z, w: b.width, d: b.depth, h: syncedCrown.topY, districtId: b.districtId });
          this.drawHollowBox(syncedCrown, camera, tokens, state.selectedProposalItemId === crown.id);
        }
      }

      // Base ring for Selected / Pinned / Timelapse Diff / PR Changed / OTLP Trace Span.
      const traceSpanMatch = traceSpanByBuildingId ? (traceSpanByBuildingId.get(b.id) ?? null) : null;
      const isDeltaAdded = isDiffAdded || (state.deltaAddedIds?.has(b.fileId) ?? false);
      const isDeltaChanged = !isDeltaAdded && (Boolean(diffEntry) || (state.deltaChangedIds?.has(b.fileId) ?? false));
      if (isSelected || isPinned || isDeltaAdded || isDeltaChanged || prEntryForB || isPrBlastHighlighted || traceSpanMatch) {
        const ringPad = 0.25;
        const hPts = [
          this.projectPoint(x - ringPad, 0.08, z - ringPad, camera),
          this.projectPoint(x + b.width + ringPad, 0.08, z - ringPad, camera),
          this.projectPoint(x + b.width + ringPad, 0.08, z + b.depth + ringPad, camera),
          this.projectPoint(x - ringPad, 0.08, z + b.depth + ringPad, camera)
        ];
        const prColor = isUnknownB ? "#e11d48" : (prLensForB?.color || tokens.deltaChanged);
        const ringCol = isSelected ? tokens.focusRing
          : traceSpanMatch ? (traceSpanMatch.spanId === activeTraceSpanId ? tokens.focusRing : tokens.storySolid)
          : prEntryForB ? prColor
          : isPrBlastHighlighted ? "#c026d3"
          : isPinned ? tokens.pinRing
          : isDeltaAdded ? tokens.deltaAdded
          : isDiffShrunk ? tokens.deltaShrunk
          : isDiffGrew ? tokens.deltaGrew
          : tokens.deltaChanged;
        this.drawPoly(hPts, null, ringCol, isSelected || isPinned || prEntryForB || traceSpanMatch ? 2.4 : 2.1);
      }

      const hull = [b0, b1, b2, b3, t0, t1, t2, t3];
      const minPx = Math.min(...hull.map((p) => p.x));
      const maxPx = Math.max(...hull.map((p) => p.x));
      const minPy = Math.min(...hull.map((p) => p.y));
      const maxPy = Math.max(...hull.map((p) => p.y));
      this.hitPolys.push({
        kind: "building",
        id: b.id,
        pts: [
          { x: minPx, y: minPy },
          { x: maxPx, y: minPy },
          { x: maxPx, y: maxPy },
          { x: minPx, y: maxPy }
        ]
      });
    }

    // 7. Pinned-building ghost origin trail across topology switch.
    if (state.pinnedFileId !== null && state.pinnedOrigin !== null) {
      const pinnedB = projection.buildings.find((b) => b.fileId === state.pinnedFileId);
      if (pinnedB !== void 0) {
        const pos = renderedPosById.get(pinnedB.id);
        if (pos !== void 0) {
          const dist = Math.hypot(pos.x - state.pinnedOrigin.x, pos.z - state.pinnedOrigin.z);
          if (dist > 0.5) {
            const pFrom = this.projectPoint(state.pinnedOrigin.x + pos.w * 0.5, 0.2, state.pinnedOrigin.z + pos.d * 0.5, camera);
            const pTo = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.4, pos.z + pos.d * 0.5, camera);
            ctx.save();
            ctx.strokeStyle = tokens.pinRing;
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(pFrom.x, pFrom.y);
            ctx.quadraticCurveTo((pFrom.x + pTo.x) * 0.5, Math.min(pFrom.y, pTo.y) - 36, pTo.x, pTo.y);
            ctx.stroke();
            ctx.fillStyle = tokens.pinRing;
            ctx.beginPath();
            ctx.arc(pFrom.x, pFrom.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
    }

    // 8a. RFC9-9(a) / RFC9-9(b): Home Geography ALWAYS preserves the declared-dependency edge channel
    // (honored vs not-honored vs unknown) unless explicitly suppressed for that region, plus RFC9-6
    // `succeeds` edges and RFC9-19/19(a) `multi-capability-presence` links.
    const distById = new Map(projection.districts.map((d) => [d.id, d]));
    const suppressedRegions = new Set(projection.suppressedDeclaredDependencyRegions ?? []);
    const isSuppressedEndpoint = (endpointId) => {
      if (suppressedRegions.has("*") || suppressedRegions.has(endpointId)) return true;
      const bareCap = endpointId.replace(/^district:cap:/u, "");
      return suppressedRegions.has(bareCap);
    };
    if (projection.isHomeGeography) {
      const depProminent = linkMode === "deps";
      for (const e of projection.edges) {
        if (e.relation === "declared-dependency") {
          if (isSuppressedEndpoint(e.fromId) || isSuppressedEndpoint(e.toId)) continue;
          const fd = distById.get(e.fromId);
          const td = distById.get(e.toId);
          if (!fd || !td) continue;
          const isHonored = e.positionalState === "honored";
          const isUnknown = e.positionalState === "unknown";
          this.drawElevatedArc(
            { x: fd.x, z: fd.z, w: fd.width, d: fd.depth, h: 0.6 },
            { x: td.x, z: td.z, w: td.width, d: td.depth, h: 0.6 },
            camera,
            {
              color: isHonored ? tokens.depHonored : isUnknown ? "#6e747d" : tokens.depNotHonored,
              width: depProminent ? (isHonored ? 2.4 : 1.7) : (isHonored ? 1.5 : 1.1),
              dash: isHonored ? void 0 : isUnknown ? [2, 4] : [6, 5],
              chevron: !isUnknown,
              chevronSize: depProminent ? 5.5 : 4.2,
              liftBase: isHonored ? 1.8 : 3.0
            }
          );
        } else if (e.relation === "succeeds") {
          const fd = distById.get(e.fromId);
          const td = distById.get(e.toId);
          if (!fd || !td) continue;
          this.drawElevatedArc(
            { x: fd.x, z: fd.z, w: fd.width, d: fd.depth, h: 0.8 },
            { x: td.x, z: td.z, w: td.width, d: td.depth, h: 0.8 },
            camera,
            {
              color: tokens.pinRing,
              width: 1.8,
              dash: [4, 4],
              chevron: true,
              chevronSize: 5.0,
              liftBase: 2.2
            }
          );
        } else if (e.relation === "multi-capability-presence") {
          const fromPos = renderedPosById.get(e.fromId);
          const td = distById.get(e.toId);
          if (!fromPos || !td) continue;
          this.drawElevatedArc(
            fromPos,
            { x: td.x, z: td.z, w: td.width, d: td.depth, h: 0.6 },
            camera,
            {
              color: tokens.linkCross,
              width: 1.35,
              dash: [5, 4],
              chevron: false,
              liftBase: 2.2
            }
          );
        }
      }
    } else if (projection.viewId === "component-architecture") {
      for (const e of projection.edges) {
        if (e.relation !== "multi-capability-presence") continue;
        const fromPos = renderedPosById.get(e.fromId);
        const td = distById.get(e.toId);
        if (!fromPos || !td) continue;
        this.drawElevatedArc(
          fromPos,
          { x: td.x, z: td.z, w: td.width, d: td.depth, h: 0.6 },
          camera,
          {
            color: e.epistemicLabel === "unknown" ? tokens.depNotHonored : tokens.linkCross,
            width: 1.5,
            dash: e.epistemicLabel === "unknown" ? [5, 4] : void 0,
            chevron: true,
            chevronSize: 4.5,
            liftBase: 2.4
          }
        );
      }
    }

    // 8b. Interactive Building-to-Building Links (when no story is overriding).
    if (activeStory === null && linkMode !== "off") {
      if (linkMode === "selected" && linkFocusId !== null) {
        for (const e of focusedOutEdges) {
          const fromPos = renderedPosById.get(e.fromId);
          const toPos = renderedPosById.get(e.toId);
          if (fromPos && toPos) {
            this.drawElevatedArc(fromPos, toPos, camera, {
              color: tokens.linkOut,
              width: 2.3,
              chevron: true,
              chevronSize: 6.5,
              liftBase: 2.3
            });
          }
        }
        for (const e of focusedInEdges) {
          const fromPos = renderedPosById.get(e.fromId);
          const toPos = renderedPosById.get(e.toId);
          if (fromPos && toPos) {
            this.drawElevatedArc(fromPos, toPos, camera, {
              color: tokens.linkIn,
              width: 2.2,
              dash: [6, 3],
              chevron: true,
              chevronSize: 6.2,
              liftBase: 2.9
            });
          }
        }
      } else if (linkMode === "cross" || linkMode === "all") {
        for (const e of projection.edges) {
          if (e.relation !== "observed-import") continue;
          const fromPos = renderedPosById.get(e.fromId);
          const toPos = renderedPosById.get(e.toId);
          if (!fromPos || !toPos) continue;
          const crossDistrict = fromPos.districtId !== toPos.districtId;
          if (linkMode === "cross" && !crossDistrict) continue;
          this.drawElevatedArc(fromPos, toPos, camera, {
            color: crossDistrict ? tokens.linkCross : tokens.linkIntra,
            width: crossDistrict ? 1.45 : 0.9,
            chevron: false,
            liftBase: crossDistrict ? 2.6 : 1.5
          });
        }
      }
    }

    // 9. Elevated 3D LLM Story Sky-Bridges & Vertical Line Pins (RFC9-54).
    if (activeStory !== null) {
      const stepByIndex = new Map(activeStory.steps.map((s) => [s.index, s]));
      for (const edge of activeStory.edges) {
        if (edge.fromBuildingId === null || edge.toBuildingId === null) continue;
        const fromPos = renderedPosById.get(edge.fromBuildingId);
        const toPos = renderedPosById.get(edge.toBuildingId);
        if (fromPos === void 0 || toPos === void 0) continue;
        const isFocusedEdge = state.activeStoryStepIndex !== null && (edge.fromStep === state.activeStoryStepIndex || edge.toStep === state.activeStoryStepIndex);
        if (edge.basis === "same-file-jump") {
          const fromStep = stepByIndex.get(edge.fromStep);
          const toStep = stepByIndex.get(edge.toStep);
          const y1 = Math.max(0.4, (fromStep?.resolution.lineRatio ?? 0.3) * fromPos.h);
          const y2 = Math.max(0.4, (toStep?.resolution.lineRatio ?? 0.8) * toPos.h);
          const p1 = this.projectPoint(fromPos.x + fromPos.w * 0.5, y1, fromPos.z + fromPos.d * 0.5, camera);
          const p2 = this.projectPoint(toPos.x + toPos.w * 0.5, y2, toPos.z + toPos.d * 0.5, camera);
          ctx.save();
          ctx.strokeStyle = tokens.storySameFile;
          ctx.lineWidth = isFocusedEdge ? 3.2 : 2.2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(p1.x + 26, (p1.y + p2.y) * 0.5, p2.x, p2.y);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        const strokeColor = edge.basis === "observed-file-import" ? tokens.storySolid
          : edge.basis === "observed-reverse-import" ? tokens.storyReverse
          : tokens.storyInferred;
        this.drawElevatedArc(fromPos, toPos, camera, {
          color: strokeColor,
          width: isFocusedEdge ? 3.6 : 2.5,
          dash: edge.epistemicLabel === "inferred" ? [8, 5] : void 0,
          chevron: true,
          chevronSize: isFocusedEdge ? 8 : 6.5,
          liftBase: 2.6
        });
      }
    }

    // 9b. Estimated Blueprint Dependency Arcs for Proposed / In-Progress Work (Inferred).
    if (activeProposal !== null && activeProposal.estimatedLinks.length > 0) {
      const linkColor = activeProposal.workState === "in-progress" ? tokens.propProgressStroke : tokens.propProposedStroke;
      for (const link of activeProposal.estimatedLinks) {
        const fromPos = renderedPosById.get(link.fromId);
        const toPos = renderedPosById.get(link.toId);
        if (!fromPos || !toPos) continue;
        this.drawElevatedArc(fromPos, toPos, camera, {
          color: linkColor,
          width: 1.7,
          dash: [5, 4],
          chevron: true,
          chevronSize: 5.5,
          liftBase: 2.2
        });
      }
    }

    // 9c. Canvas2D Fallback Spatial Parity for Active PR Diff & OTLP Runtime Traces (`RFC9-46`, `Codex D4 + Simpl #8`).
    if (activePr !== null) {
      const prVis = selectPrVisualOverlayState(activePr, projection.lensId || "architecture", prShowArcs);
      for (const ab of prVis.addedBuildings) {
        const topY = Math.max(1.2, ab.height || 2.0);
        const abEntry = activePr.byBuildingId?.[ab.buildingId] || activePr.byPath?.[ab.path] || null;
        const abLens = abEntry?.lensShading?.[projection.lensId || "architecture"] || abEntry?.lensShading?.architecture || null;
        const isUnkAdded = abLens?.epistemicLabel === "unknown";
        const prTint = isUnkAdded
          ? (theme === "dark" ? "#64748b" : "#cbd5e1")
          : (abLens?.color || "#36809e");
        const isFront = (p0, p1, p3) =>
          (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x) < -1e-4;
        const edgeCol = state.selectedBuildingId === ab.buildingId
          ? tokens.focusRing
          : isUnkAdded ? "#e11d48" : "#0f3d56";
        // Parity with WebGL (`Claude`, `RFC9-46`): Unknown PR-added buildings receive explicit hatching + rose `#e11d48` outline!
        const addedHatch = isUnkAdded ? (theme === "dark" ? tokens.hatchLight : tokens.hatchDark) : null;
        const { b0, b1, b2, b3, t0, t1, t2, t3 } = this.drawSolidSegment(
          ab.x,
          ab.z,
          ab.width,
          ab.depth,
          0.05,
          topY,
          prTint,
          theme,
          0,
          edgeCol,
          isUnkAdded ? 1.85 : 1.4,
          isFront,
          addedHatch
        );
        if (isUnkAdded) {
          const ringPad = 0.22;
          const uPts = [
            this.projectPoint(ab.x - ringPad, 0.08, ab.z - ringPad, camera),
            this.projectPoint(ab.x + ab.width + ringPad, 0.08, ab.z - ringPad, camera),
            this.projectPoint(ab.x + ab.width + ringPad, 0.08, ab.z + ab.depth + ringPad, camera),
            this.projectPoint(ab.x - ringPad, 0.08, ab.z + ab.depth + ringPad, camera)
          ];
          this.drawPoly(uPts, null, "#e11d48", 2.1);
        }
        renderedPosById.set(ab.buildingId, {
          x: ab.x,
          z: ab.z,
          w: ab.width,
          d: ab.depth,
          h: topY,
          districtId: ab.districtId
        });
        const hullPts = [b0, b1, b2, b3, t0, t1, t2, t3];
        this.hitPolys.push({
          kind: "building",
          id: ab.buildingId,
          pts: [
            { x: Math.min(...hullPts.map((p) => p.x)), y: Math.min(...hullPts.map((p) => p.y)) },
            { x: Math.max(...hullPts.map((p) => p.x)), y: Math.min(...hullPts.map((p) => p.y)) },
            { x: Math.max(...hullPts.map((p) => p.x)), y: Math.max(...hullPts.map((p) => p.y)) },
            { x: Math.min(...hullPts.map((p) => p.x)), y: Math.max(...hullPts.map((p) => p.y)) }
          ]
        });
      }
      // Deleted PR building ghost wireframes matching WebGL (`RFC9-46`, `Codex D4`).
      for (const slot of prVis.deletedBuildings) {
        const sw = Math.max(0.6, (slot.width || 1.1) * 0.85);
        const sd = Math.max(0.6, (slot.depth || 1.1) * 0.85);
        const sh = Math.max(0.45, (slot.height || 1.0) * 0.78);
        const ox = slot.x + ((slot.width || 1.1) - sw) * 0.5;
        const oz = slot.z + ((slot.depth || 1.1) - sd) * 0.5;
        const b0 = this.projectPoint(ox, 0.05, oz, camera);
        const b1 = this.projectPoint(ox + sw, 0.05, oz, camera);
        const b2 = this.projectPoint(ox + sw, 0.05, oz + sd, camera);
        const b3 = this.projectPoint(ox, 0.05, oz + sd, camera);
        const t0 = this.projectPoint(ox, sh, oz, camera);
        const t1 = this.projectPoint(ox + sw, sh, oz, camera);
        const t2 = this.projectPoint(ox + sw, sh, oz + sd, camera);
        const t3 = this.projectPoint(ox, sh, oz + sd, camera);
        ctx.save();
        ctx.strokeStyle = tokens.deltaDeleted;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        const drawSeg = (p, q) => {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        };
        for (const [p, q] of [
          [b0, b1], [b1, b2], [b2, b3], [b3, b0],
          [t0, t1], [t1, t2], [t2, t3], [t3, t0],
          [b0, t0], [b1, t1], [b2, t2], [b3, t3]
        ]) {
          drawSeg(p, q);
        }
        ctx.restore();
      }
      // Lens-matched PR test-linkage & blast-radius arcs from shared `selectPrVisualOverlayState` (`Codex D4`).
      for (const arc of prVis.testLinkageArcs) {
        const fromPos = renderedPosById.get(arc.fromBuildingId);
        const toPos = renderedPosById.get(arc.toBuildingId);
        if (!fromPos || !toPos) continue;
        this.drawElevatedArc(fromPos, toPos, camera, {
          color: arc.kind === "direct" ? "#3b73a3" : "#4f829c",
          width: 2.0,
          dash: arc.kind === "direct" ? void 0 : [5, 3],
          chevron: true,
          chevronSize: 5.5,
          liftBase: 2.3
        });
      }
      for (const arc of prVis.blastRadiusArcs) {
        const fromPos = renderedPosById.get(arc.fromBuildingId);
        const toPos = renderedPosById.get(arc.toBuildingId);
        if (!fromPos || !toPos) continue;
        this.drawElevatedArc(fromPos, toPos, camera, {
          color: "#c026d3",
          width: 2.1,
          dash: [6, 3],
          chevron: true,
          chevronSize: 5.8,
          liftBase: 2.8
        });
      }
    }

    if (activeTrace !== null) {
      const spanById = new Map((activeTrace.spans || []).map((sp) => [sp.spanId, sp]));
      for (const edge of activeTrace.edges || []) {
        const fromSp = spanById.get(edge.fromSpanId);
        const toSp = spanById.get(edge.toSpanId);
        if (!fromSp?.buildingId || !toSp?.buildingId || fromSp.buildingId === toSp.buildingId) continue;
        const fromPos = renderedPosById.get(fromSp.buildingId);
        const toPos = renderedPosById.get(toSp.buildingId);
        if (!fromPos || !toPos) continue;
        const isActiveEdge = fromSp.spanId === activeTraceSpanId || toSp.spanId === activeTraceSpanId;
        this.drawElevatedArc(fromPos, toPos, camera, {
          color: edge.epistemicLabel === "inferred" ? tokens.storyInferred : tokens.storySolid,
          width: isActiveEdge ? 3.2 : 2.1,
          dash: edge.epistemicLabel === "inferred" ? [6, 4] : void 0,
          chevron: true,
          chevronSize: isActiveEdge ? 7 : 5.5,
          liftBase: 2.6
        });
      }
    }

    // 10. Priority-ranked 2D screen-space labels with greedy AABB collision avoidance.
    const placedBoxes = [];
    const collides = (box) => placedBoxes.some((o) => box.x < o.x + o.w + 4 && box.x + box.w + 4 > o.x && box.y < o.y + o.h + 3 && box.y + box.h + 3 > o.y);
    const drawPill = (cx, cy, text, opts) => {
      ctx.font = opts.font || "600 11px ui-sans-serif, system-ui, -apple-system, sans-serif";
      const tw = ctx.measureText(text).width;
      const w = Math.ceil(tw + 12);
      const h = 20;
      const box = { x: Math.round(cx - w * 0.5), y: Math.round(cy - h * 0.5), w, h };
      if (box.x < 4 || box.x + box.w > this.widthCss - 4 || box.y < 4 || box.y + box.h > this.heightCss - 4) {
        if (!opts.force) return false;
      }
      if (!opts.force && collides(box)) return false;
      placedBoxes.push(box);
      if (opts.pinTo) {
        ctx.save();
        ctx.strokeStyle = opts.border;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(opts.pinTo.x, opts.pinTo.y);
        ctx.lineTo(cx, box.y + box.h);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = opts.bg;
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = opts.dash ? 1.5 : 1.25;
      if (opts.dash) ctx.setLineDash(opts.dash);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = opts.fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, cx, cy + 0.5);
      ctx.restore();
      return true;
    };

    // Priority 1b: Active Proposed / In-Progress Hollow Work Labels (RFC9-40).
    if (activeProposal !== null) {
      for (const hb of activeProposal.hollowBuildings) {
        if (hb.status !== "placed") continue;
        const pos = renderedPosById.get(hb.id);
        if (!pos) continue;
        const isSelProp = state.selectedProposalItemId === hb.id;
        const isProg = hb.workState === "in-progress";
        const accent = isSelProp ? tokens.focusRing : isProg ? tokens.propProgressStroke : tokens.propProposedStroke;
        const top = this.projectPoint(pos.x + pos.w * 0.5, hb.topY + 0.4, pos.z + pos.d * 0.5, camera);
        const tag = hb.kind === "modify-file"
          ? `${hb.label} (est)`
          : `~${hb.estimatedLines ?? "?"}L · ${hb.label}`;
        drawPill(top.x, top.y - 12, tag, {
          bg: tokens.labelBg,
          fg: accent,
          border: accent,
          dash: [4, 2.5],
          font: "700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace",
          force: isSelProp,
          pinTo: top
        });
      }
      for (const wf of activeProposal.wireframeDistricts) {
        if (wf.isExistingVacant) continue;
        const isProg = wf.workState === "in-progress";
        const accent = isProg ? tokens.propProgressStroke : tokens.propProposedStroke;
        const anchor = this.projectPoint(wf.x + wf.width * 0.5, 0.2, wf.z + wf.depth + 0.35, camera);
        drawPill(anchor.x, anchor.y, wf.label, {
          bg: tokens.labelBg,
          fg: accent,
          border: accent,
          dash: [5, 3],
          font: "700 10.5px ui-sans-serif, system-ui, -apple-system, sans-serif"
        });
      }
    }

    // Priority 1c: Active PR Changed-File & OTLP Trace Span Beacons (Canvas2D fallback parity; `Codex R2-1 D8`, `Claude`).
    // Cap full text pills at 10, AND stamp a compact `?` marker on every remaining Unknown PR building so >10 Unknown files stay visibly marked!
    if (activePr !== null) {
      const prFiles = activePr.files || [];
      for (let pi = 0; pi < prFiles.length; pi += 1) {
        const entry = prFiles[pi];
        const pos = renderedPosById.get(entry.buildingId);
        if (!pos) continue;
        const shade = entry.lensShading?.[projection.lensId || "architecture"] || entry.lensShading?.architecture;
        const isUnk = shade?.epistemicLabel === "unknown";
        const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.35, pos.z + pos.d * 0.5, camera);
        if (pi < 10 || entry.buildingId === state.selectedBuildingId) {
          const shortName = entry.path.split("/").pop() || entry.path;
          drawPill(roof.x, roof.y - 12, `${shade?.badge || entry.diffKind} · ${shortName}`, {
            bg: tokens.labelBg,
            fg: tokens.labelFg,
            border: isUnk ? "#e11d48" : (shade?.color || tokens.deltaChanged),
            font: "700 10px ui-monospace, SFMono-Regular, Menlo, monospace",
            force: entry.buildingId === state.selectedBuildingId,
            pinTo: roof
          });
        } else if (isUnk) {
          drawPill(roof.x, roof.y - 10, "?", {
            bg: tokens.labelBg,
            fg: "#e11d48",
            border: "#e11d48",
            font: "700 10px ui-monospace, SFMono-Regular, Menlo, monospace",
            force: true,
            pinTo: roof
          });
        }
      }
    }
    if (activeTrace !== null) {
      for (const sp of activeTrace.spans || []) {
        if (!sp.buildingId) continue;
        const isCur = sp.spanId === activeTraceSpanId;
        if (!isCur && sp.orderIndex > 8) continue;
        const pos = renderedPosById.get(sp.buildingId);
        if (!pos) continue;
        const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.4, pos.z + pos.d * 0.5, camera);
        drawPill(roof.x, roof.y - (isCur ? 18 : 10), `#${sp.orderIndex} ${sp.name}`, {
          bg: isCur ? tokens.focusRing : tokens.labelBg,
          fg: isCur ? (theme === "dark" ? "#071012" : "#ffffff") : tokens.labelFg,
          border: isCur ? "#ffffff" : tokens.storySolid,
          font: "700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace",
          force: isCur,
          pinTo: roof
        });
      }
    }

    // Priority 1: Active Story Beacons.
    if (activeStory !== null) {
      for (const [bId, steps] of storyStepsByBuilding.entries()) {
        const pos = renderedPosById.get(bId);
        if (!pos) continue;
        const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.2, pos.z + pos.d * 0.5, camera);
        const top = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 2.4, pos.z + pos.d * 0.5, camera);
        const isCurrent = steps.some((s) => s.index === state.activeStoryStepIndex);
        const nums = steps.map((s) => s.index).join(",");
        const tag = `${nums} · ${steps[0].label}`;
        drawPill(top.x, top.y - 6, tag, {
          bg: isCurrent ? tokens.focusRing : tokens.storySolid,
          fg: theme === "dark" ? "#071012" : "#ffffff",
          border: isCurrent ? "#ffffff" : tokens.storySolid,
          font: "700 11px ui-monospace, SFMono-Regular, Menlo, monospace",
          force: isCurrent,
          pinTo: roof
        });
      }
    }

    // Priority 2: Selected / Pinned / Hovered building + direct link neighbors.
    for (const b of projection.buildings) {
      if (storyBuildingIds.has(b.id)) continue;
      const isPrimary = b.id === state.selectedBuildingId || b.fileId === state.pinnedFileId || b.id === state.hoveredBuildingId;
      const isConnectedNeighbor = dimUnconnectedSelection && linkConnectedIds.has(b.id);
      if (!isPrimary && !isConnectedNeighbor) continue;
      const pos = renderedPosById.get(b.id);
      if (!pos) continue;
      const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.2, pos.z + pos.d * 0.5, camera);
      const prefix = b.fileId === state.pinnedFileId ? "PIN · " : "";
      const suffix = b.resourceKind === "vault" && b.vaultMemberCount ? ` (x${b.vaultMemberCount})` : "";
      drawPill(roof.x, roof.y - (isPrimary ? 22 : 14), `${prefix}${b.label}${suffix}`, {
        bg: b.id === state.selectedBuildingId ? tokens.focusRing : tokens.labelBg,
        fg: b.id === state.selectedBuildingId ? (theme === "dark" ? "#071012" : "#ffffff") : tokens.labelFg,
        border: b.fileId === state.pinnedFileId ? tokens.pinRing : isPrimary ? tokens.focusRing : tokens.linkOut,
        force: b.id === state.selectedBuildingId,
        pinTo: roof
      });
    }

    // Priority 2.5: Top timelapse delta callouts (crisp +NEW / +LOC / -LOC / DEL badges on largest changed files).
    if (tlDiff && activeStory === null) {
      const callouts = [];
      for (const b of projection.buildings) {
        const de = tlDiff.byFileId.get(b.fileId);
        if (!de) continue;
        const pos = renderedPosById.get(b.id);
        if (!pos) continue;
        const mag = Math.abs(de.deltaLoc || 0) + (de.kind === "added" ? 500 : de.kind === "shrunk" ? 200 : 50);
        const tag = de.kind === "added"
          ? `+${b.label}${b.lineCount ? ` (+${b.lineCount}L)` : ""}`
          : de.kind === "grew"
            ? `${b.label} +${de.deltaLoc}L`
            : de.kind === "shrunk"
              ? `${b.label} ${de.deltaLoc}L`
              : `${b.label} \u0394`;
        const border = de.kind === "added" ? tokens.deltaAdded : de.kind === "shrunk" ? tokens.deltaShrunk : tokens.deltaGrew;
        const topY = de.kind === "shrunk" ? Math.max(de.prevHeight, pos.h + 0.55) : pos.h;
        callouts.push({ mag, x: pos.x + pos.w * 0.5, y: topY + 0.3, z: pos.z + pos.d * 0.5, tag, border });
      }
      for (const del of tlDiff.deletedBuildings || []) {
        callouts.push({
          mag: Math.abs(del.prevLoc || 0) + 450,
          x: del.x + del.width * 0.5,
          y: Math.max(0.85, del.height) + 0.35,
          z: del.z + del.depth * 0.5,
          tag: `\u2212${del.label} (DEL)`,
          border: tokens.deltaDeleted
        });
      }
      callouts.sort((a, b) => b.mag - a.mag);
      for (const co of callouts.slice(0, 8)) {
        const pt = this.projectPoint(co.x, co.y, co.z, camera);
        drawPill(pt.x, pt.y - 10, co.tag, {
          bg: tokens.labelBg,
          fg: tokens.labelFg,
          border: co.border,
          font: "600 10px ui-monospace, SFMono-Regular, Menlo, monospace"
        });
      }
    }

    // Priority 3: Vault counts + District placards.
    for (const b of projection.buildings) {
      if (b.resourceKind !== "vault" || !b.vaultMemberCount) continue;
      const pos = renderedPosById.get(b.id);
      if (!pos) continue;
      const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.25, pos.z + pos.d * 0.5, camera);
      drawPill(roof.x, roof.y - 8, `VAULT x${b.vaultMemberCount}`, {
        bg: tokens.labelBg,
        fg: tokens.labelFg,
        border: tokens.apronStroke,
        font: "600 10px ui-monospace, SFMono-Regular, Menlo, monospace"
      });
    }

    const districtLabelOrder = [...projection.districts]
      .filter((d) => d.reservedFuture !== true)
      .sort((a, b) => {
        const score = (d) => d.kind === "unmapped" ? 1000 : d.vacantSpec ? 10 : d.buildingCount;
        return score(b) - score(a);
      });
    for (const d of districtLabelOrder) {
      const anchor = this.projectPoint(d.x + d.width * 0.5, 0.2, d.z + d.depth + 0.35, camera);
      const countShown = d.capabilityId !== null && typeof d.memberCount === "number" ? d.memberCount : d.buildingCount;
      const sharedSuffix = d.sharedContributionCount > 0 ? ` · ${d.sharedContributionCount} shared` : "";
      const labelText = d.vacantSpec ? `${d.label} · ? 0 code`
        : d.kind === "unadopted-draft" ? `${d.label}`
        : d.kind === "retired-ghost" ? `${d.label}`
        : d.kind === "contradiction" ? `${d.label} (${d.buildingCount}) · ! Conflict`
        : d.kind === "placement-undeclared" ? `${d.label} (${d.buildingCount}) · ? Unknown`
        : d.kind === "unmapped" ? `Unmapped (${d.buildingCount}) · ? Unknown`
        : `${d.label} (${countShown}${sharedSuffix})`;
      drawPill(anchor.x, anchor.y, labelText, {
        bg: tokens.labelBg,
        fg: tokens.labelFg,
        border: d.kind === "unmapped" || d.kind === "placement-undeclared" ? tokens.apronUnmappedStroke
          : d.kind === "contradiction" ? tokens.deltaDeleted
          : d.kind === "unadopted-draft" ? tokens.propProposedStroke
          : tokens.labelBorder,
        font: "600 10.5px ui-sans-serif, system-ui, -apple-system, sans-serif"
      });
    }

    // Priority 4: RFC9-38 transition disclosure ribbon (EVERY interpolated transition frame is explicitly labelled as not a truth claim!).
    if (state.morph !== null && state.morph.progress < 1) {
      drawPill(this.widthCss * 0.5, 22, state.morph.label, {
        bg: tokens.labelBg,
        fg: tokens.labelFg,
        border: tokens.focusRing,
        force: true
      });
    }
  }
}
