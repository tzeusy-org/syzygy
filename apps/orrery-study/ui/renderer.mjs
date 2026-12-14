const LIGHT_THEME = {
  ground: "#f2efe9",
  gridLine: "rgba(130, 118, 100, 0.14)",
  arterial: "#dcd5c8",
  arterialStripe: "rgba(255, 252, 245, 0.72)",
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
  storySolid: "#1f648a",
  storyReverse: "#3d7c68",
  storyInferred: "#b8621b",
  storySameFile: "#6d3be6",
  hatchLight: "rgba(255, 255, 255, 0.34)",
  hatchDark: "rgba(30, 36, 42, 0.34)"
};
const DARK_THEME = {
  ground: "#071012",
  gridLine: "rgba(120, 165, 175, 0.10)",
  arterial: "#0e1d22",
  arterialStripe: "rgba(140, 176, 184, 0.25)",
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
  storySolid: "#78e1d1",
  storyReverse: "#88d4a6",
  storyInferred: "#f3c56f",
  storySameFile: "#b98eff",
  hatchLight: "rgba(255, 255, 255, 0.24)",
  hatchDark: "rgba(7, 16, 18, 0.55)"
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
function createDefaultCamera(projection, mode = "iso") {
  const cx = (projection.bounds.minX + projection.bounds.maxX) / 2;
  const cz = (projection.bounds.minZ + projection.bounds.maxZ) / 2;
  const spanX = Math.max(12, projection.bounds.maxX - projection.bounds.minX);
  const spanZ = Math.max(12, projection.bounds.maxZ - projection.bounds.minZ);
  const span = Math.max(spanX, spanZ);
  return {
    yaw: mode === "plan" ? 0 : -Math.PI * 0.25,
    pitch: mode === "plan" ? Math.PI * 0.495 : mode === "perspective" ? 0.6 : 0.62,
    zoom: Math.max(5.5, Math.min(28, 820 / (span * 1.32))),
    targetX: cx,
    targetZ: cz,
    mode
  };
}
class CityCanvasRenderer {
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
  render(state) {
    this.resize();
    const ctx = this.ctx;
    const { projection, camera, theme, activeStory } = state;
    const tokens = theme === "dark" ? DARK_THEME : LIGHT_THEME;
    this.hitPolys = [];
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
    for (const road of projection.roads) {
      if (road.kind !== "arterial") continue;
      const pts = [
        this.projectPoint(road.x, 0.01, road.z, camera),
        this.projectPoint(road.x + road.width, 0.01, road.z, camera),
        this.projectPoint(road.x + road.width, 0.01, road.z + road.depth, camera),
        this.projectPoint(road.x, 0.01, road.z + road.depth, camera)
      ];
      this.drawPoly(pts, tokens.arterial, null);
      const isHoriz = road.width >= road.depth;
      const m1 = isHoriz ? this.projectPoint(road.x + 0.8, 0.02, road.z + road.depth * 0.5, camera) : this.projectPoint(road.x + road.width * 0.5, 0.02, road.z + 0.8, camera);
      const m2 = isHoriz ? this.projectPoint(road.x + road.width - 0.8, 0.02, road.z + road.depth * 0.5, camera) : this.projectPoint(road.x + road.width * 0.5, 0.02, road.z + road.depth - 0.8, camera);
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
      const fill = d.kind === "unmapped" ? tokens.apronUnmappedFill : d.kind === "docs" ? tokens.apronDocFill : d.kind === "vault" ? tokens.apronVaultFill : d.kind === "shared" ? tokens.apronSharedFill : tokens.apronFill;
      const stroke = isSelected ? tokens.focusRing : d.kind === "unmapped" ? tokens.apronUnmappedStroke : tokens.apronStroke;
      const dash = d.kind === "unmapped" || d.annexOf !== null ? [6, 4] : void 0;
      this.drawPoly(pts, fill, stroke, isSelected ? 2.2 : d.kind === "unmapped" ? 1.8 : 1.1, dash);
      this.hitPolys.push({ kind: "district", id: d.id, pts });
      if (d.vacantSpec) {
        const padV = Math.min(0.9, d.width * 0.16);
        const vx = d.x + padV;
        const vz = d.z + padV;
        const vw = Math.max(1.2, d.width - padV * 2);
        const vd = Math.max(1.2, d.depth - padV * 2);
        const vPts = [
          this.projectPoint(vx, 0.12, vz, camera),
          this.projectPoint(vx + vw, 0.12, vz, camera),
          this.projectPoint(vx + vw, 0.12, vz + vd, camera),
          this.projectPoint(vx, 0.12, vz + vd, camera)
        ];
        this.drawPoly(vPts, tokens.vacantFill, tokens.vacantStroke, 1.3, [4, 3]);
        this.drawHatchPolygon(vPts, tokens.hatchDark, 7);
      }
    }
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
    const storyBuildingIds = /* @__PURE__ */ new Set();
    const storyStepsByBuilding = /* @__PURE__ */ new Map();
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
    const morphT = state.morph ? easeOutCubic(state.morph.progress) : 1;
    const resolvedBuildings = projection.buildings.map((b) => {
      const prev = state.morph?.fromPositions.get(b.fileId);
      const x = prev ? prev.x + (b.x - prev.x) * morphT : b.x;
      const z = prev ? prev.z + (b.z - prev.z) * morphT : b.z;
      const height = prev ? prev.height + (b.height - prev.height) * morphT : b.height;
      const centerDepth = this.projectPoint(x + b.width * 0.5, 0, z + b.depth * 0.5, camera).depth;
      return { b, x, z, height, centerDepth };
    });
    resolvedBuildings.sort((a, b) => a.centerDepth - b.centerDepth);
    const renderedPosById = /* @__PURE__ */ new Map();
    const camDirX = -Math.sin(camera.yaw);
    const camDirZ = Math.cos(camera.yaw);
    for (const item of resolvedBuildings) {
      const { b, x, z, height } = item;
      renderedPosById.set(b.id, { x, z, w: b.width, d: b.depth, h: height });
      const isSelected = state.selectedBuildingId === b.id;
      const isHovered = state.hoveredBuildingId === b.id;
      const isPinned = state.pinnedFileId === b.fileId;
      const isStoryMember = storyBuildingIds.has(b.id);
      const dimmedByStory = activeStory !== null && !isStoryMember && !isSelected && !isPinned;
      const shPts = [
        this.projectPoint(x + 0.22, 0.05, z + 0.22, camera),
        this.projectPoint(x + b.width + 0.22, 0.05, z + 0.22, camera),
        this.projectPoint(x + b.width + 0.22, 0.05, z + b.depth + 0.22, camera),
        this.projectPoint(x + 0.22, 0.05, z + b.depth + 0.22, camera)
      ];
      this.drawPoly(shPts, tokens.shadow, null);
      const baseHex = dimmedByStory ? tokens.clayDim : b.color;
      const desat = b.freshness === "stale" || b.freshness === "broken" ? 0.8 : dimmedByStory ? 0.72 : 0;
      const b0 = this.projectPoint(x, 0.05, z, camera);
      const b1 = this.projectPoint(x + b.width, 0.05, z, camera);
      const b2 = this.projectPoint(x + b.width, 0.05, z + b.depth, camera);
      const b3 = this.projectPoint(x, 0.05, z + b.depth, camera);
      const t0 = this.projectPoint(x, height + 0.05, z, camera);
      const t1 = this.projectPoint(x + b.width, height + 0.05, z, camera);
      const t2 = this.projectPoint(x + b.width, height + 0.05, z + b.depth, camera);
      const t3 = this.projectPoint(x, height + 0.05, z + b.depth, camera);
      const topColor = shadeHex(baseHex, theme === "dark" ? 1.12 : 1.08, desat);
      const sunlitSide = shadeHex(baseHex, theme === "dark" ? 0.88 : 0.9, desat);
      const shadedSide = shadeHex(baseHex, theme === "dark" ? 0.68 : 0.74, desat);
      const edgeStroke = isSelected ? tokens.focusRing : isPinned ? tokens.pinRing : isHovered ? tokens.focusRing : shadeHex(baseHex, theme === "dark" ? 0.52 : 0.62, desat);
      const strokeW = isSelected || isPinned ? 2.1 : isHovered ? 1.6 : 0.75;
      const faces = [];
      if (camDirZ >= 0) faces.push({ pts: [b3, b2, t2, t3], fill: sunlitSide });
      else faces.push({ pts: [b0, b1, t1, t0], fill: sunlitSide });
      if (camDirX >= 0) faces.push({ pts: [b1, b2, t2, t1], fill: shadedSide });
      else faces.push({ pts: [b0, b3, t3, t0], fill: shadedSide });
      for (const face of faces) {
        this.drawPoly(face.pts, face.fill, edgeStroke, strokeW * 0.85);
        if (b.epistemicLabel === "unknown" || b.heightUnknown || b.colorUnknown) {
          this.drawHatchPolygon(face.pts, tokens.hatchDark, 5.5);
        }
      }
      const roofPts = [t0, t1, t2, t3];
      this.drawPoly(roofPts, topColor, edgeStroke, strokeW);
      if (b.epistemicLabel === "unknown" || b.heightUnknown || b.colorUnknown) {
        this.drawHatchPolygon(roofPts, tokens.hatchDark, 5.5);
      }
      const isCivic = b.resourceKind === "doc" || b.resourceKind === "spec" || b.resourceKind === "ontology";
      const isVault = b.resourceKind === "vault";
      if (isCivic || isVault) {
        const inset = 0.2;
        const r0 = this.projectPoint(x + inset, height + 0.16, z + inset, camera);
        const r1 = this.projectPoint(x + b.width - inset, height + 0.16, z + inset, camera);
        const r2 = this.projectPoint(x + b.width - inset, height + 0.16, z + b.depth - inset, camera);
        const r3 = this.projectPoint(x + inset, height + 0.16, z + b.depth - inset, camera);
        this.drawPoly([r0, r1, r2, r3], shadeHex(baseHex, 1.18, desat), edgeStroke, 0.85);
      } else if (height >= 4.2 && !b.heightUnknown) {
        const inset = 0.24;
        const c0 = this.projectPoint(x + inset, height + 0.28, z + inset, camera);
        const c1 = this.projectPoint(x + b.width - inset, height + 0.28, z + inset, camera);
        const c2 = this.projectPoint(x + b.width - inset, height + 0.28, z + b.depth - inset, camera);
        const c3 = this.projectPoint(x + inset, height + 0.28, z + b.depth - inset, camera);
        this.drawPoly([c0, c1, c2, c3], shadeHex(baseHex, 1.16, desat), edgeStroke, 0.7);
      }
      if (isSelected || isPinned) {
        const ringPad = 0.24;
        const hPts = [
          this.projectPoint(x - ringPad, 0.08, z - ringPad, camera),
          this.projectPoint(x + b.width + ringPad, 0.08, z - ringPad, camera),
          this.projectPoint(x + b.width + ringPad, 0.08, z + b.depth + ringPad, camera),
          this.projectPoint(x - ringPad, 0.08, z + b.depth + ringPad, camera)
        ];
        this.drawPoly(hPts, null, isSelected ? tokens.focusRing : tokens.pinRing, 2.4);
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
        const pStart = this.projectPoint(fromPos.x + fromPos.w * 0.5, fromPos.h + 0.35, fromPos.z + fromPos.d * 0.5, camera);
        const pEnd = this.projectPoint(toPos.x + toPos.w * 0.5, toPos.h + 0.35, toPos.z + toPos.d * 0.5, camera);
        const span = Math.hypot(toPos.x - fromPos.x, toPos.z - fromPos.z);
        const liftH = Math.max(fromPos.h, toPos.h) + Math.min(9.5, 2.6 + span * 0.16);
        const pMid = this.projectPoint(
          (fromPos.x + toPos.x + fromPos.w) * 0.5,
          liftH,
          (fromPos.z + toPos.z + fromPos.d) * 0.5,
          camera
        );
        const strokeColor = edge.basis === "observed-file-import" ? tokens.storySolid : edge.basis === "observed-reverse-import" ? tokens.storyReverse : tokens.storyInferred;
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isFocusedEdge ? 3.6 : 2.5;
        if (edge.epistemicLabel === "inferred") {
          ctx.setLineDash([8, 5]);
        }
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.quadraticCurveTo(pMid.x, pMid.y, pEnd.x, pEnd.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const t = 0.55;
        const cx = (1 - t) * (1 - t) * pStart.x + 2 * (1 - t) * t * pMid.x + t * t * pEnd.x;
        const cy = (1 - t) * (1 - t) * pStart.y + 2 * (1 - t) * t * pMid.y + t * t * pEnd.y;
        const tx = 2 * (1 - t) * (pMid.x - pStart.x) + 2 * t * (pEnd.x - pMid.x);
        const ty = 2 * (1 - t) * (pMid.y - pStart.y) + 2 * t * (pEnd.y - pMid.y);
        const ang = Math.atan2(ty, tx);
        const sz = isFocusedEdge ? 8 : 6.5;
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * sz, cy + Math.sin(ang) * sz);
        ctx.lineTo(cx + Math.cos(ang + 2.45) * sz, cy + Math.sin(ang + 2.45) * sz);
        ctx.lineTo(cx + Math.cos(ang - 2.45) * sz, cy + Math.sin(ang - 2.45) * sz);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    const placedBoxes = [];
    const collides = (box) => placedBoxes.some(
      (o) => box.x < o.x + o.w + 4 && box.x + box.w + 4 > o.x && box.y < o.y + o.h + 3 && box.y + box.h + 3 > o.y
    );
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
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = opts.fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, cx, cy + 0.5);
      ctx.restore();
      return true;
    };
    if (activeStory !== null) {
      for (const [bId, steps] of storyStepsByBuilding.entries()) {
        const pos = renderedPosById.get(bId);
        if (!pos) continue;
        const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.2, pos.z + pos.d * 0.5, camera);
        const top = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 2.4, pos.z + pos.d * 0.5, camera);
        const isCurrent = steps.some((s) => s.index === state.activeStoryStepIndex);
        const nums = steps.map((s) => s.index).join(",");
        const sample = steps[0];
        const tag = `${nums} \xB7 ${sample.label}`;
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
    for (const b of projection.buildings) {
      if (storyBuildingIds.has(b.id)) continue;
      if (b.id !== state.selectedBuildingId && b.fileId !== state.pinnedFileId && b.id !== state.hoveredBuildingId) continue;
      const pos = renderedPosById.get(b.id);
      if (!pos) continue;
      const roof = this.projectPoint(pos.x + pos.w * 0.5, pos.h + 0.2, pos.z + pos.d * 0.5, camera);
      const prefix = b.fileId === state.pinnedFileId ? "PIN \xB7 " : "";
      const suffix = b.resourceKind === "vault" && b.vaultMemberCount ? ` (x${b.vaultMemberCount})` : "";
      drawPill(roof.x, roof.y - 22, `${prefix}${b.label}${suffix}`, {
        bg: b.id === state.selectedBuildingId ? tokens.focusRing : tokens.labelBg,
        fg: b.id === state.selectedBuildingId ? "#ffffff" : tokens.labelFg,
        border: b.fileId === state.pinnedFileId ? tokens.pinRing : tokens.focusRing,
        force: b.id === state.selectedBuildingId,
        pinTo: roof
      });
    }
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
    const districtLabelOrder = [...projection.districts].sort((a, b) => {
      const score = (d) => d.kind === "unmapped" ? 1e3 : d.vacantSpec ? 10 : d.buildingCount;
      return score(b) - score(a);
    });
    for (const d of districtLabelOrder) {
      const anchor = this.projectPoint(d.x + d.width * 0.5, 0.2, d.z + d.depth + 0.35, camera);
      const labelText = d.vacantSpec ? `${d.label} \xB7 ? 0 code` : d.kind === "unmapped" ? `Unmapped (${d.buildingCount}) \xB7 ? Unknown` : `${d.label} (${d.buildingCount})`;
      drawPill(anchor.x, anchor.y, labelText, {
        bg: tokens.labelBg,
        fg: tokens.labelFg,
        border: d.kind === "unmapped" ? tokens.apronUnmappedStroke : tokens.labelBorder,
        font: "600 10.5px ui-sans-serif, system-ui, -apple-system, sans-serif"
      });
    }
    if (state.morph !== null && state.morph.progress < 1) {
      drawPill(this.widthCss * 0.5, 22, `${state.morph.label} (transition \u2014 not a truth frame)`, {
        bg: tokens.labelBg,
        fg: tokens.labelFg,
        border: tokens.focusRing,
        force: true
      });
    }
  }
}
export {
  CityCanvasRenderer,
  createDefaultCamera
};
