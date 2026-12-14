import {
  captureLayoutBaseline,
  compileStory,
  computeViewTransition,
  parseStoryShorthand,
  projectCity,
  resolveSourceCoordinate
} from "../../../packages/orrery-core/dist/index.js";
import {
  CityCanvasRenderer,
  createDefaultCamera
} from "./renderer.mjs";
const VIEW_LIST = [
  { id: "home-capability", key: "1", label: "Home" },
  { id: "lines-of-code", key: "2", label: "LOC" },
  { id: "code-maturity", key: "3", label: "Maturity" },
  { id: "dependency-cluster", key: "4", label: "Imports" },
  { id: "directory-anatomy", key: "5", label: "Crates" }
];
function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
class OrreryStudyApp {
  mode;
  headSnapshot;
  headHomeBaseline = null;
  snapshot;
  timelapse = null;
  timelapseOpen = false;
  timelapseIndex = 0;
  timelapsePlaying = false;
  timelapseTimer = 0;
  deltaAddedIds = new Set();
  deltaChangedIds = new Set();
  linkMode = "selected";
  projection;
  viewId = "home-capability";
  lensId = "architecture";
  includeDocs = true;
  includeVaults = true;
  includeTests = false;
  surfaceMode = window.innerWidth <= 520 ? "table" : "3d";
  theme = "light";
  drawerOpen = window.innerWidth > 520;
  drawerTab = "inspect";
  camera;
  homeCamera = null;
  renderer;
  selectedBuildingId = null;
  hoveredBuildingId = null;
  selectedDistrictId = null;
  pinnedFileId = null;
  pinnedOrigin = null;
  lastTransition = null;
  stories = [];
  activeStoryInput = null;
  activeStory = null;
  activeStoryStepIndex = null;
  composerDraft = [
    "1. core/engine/src/engine.rs:584 # Engine::commit acquires inner lock",
    "2. core/engine/src/commit.rs:328 # Inner::attempt_inner constructs Event",
    "3. core/engine/src/journal.rs:234 # Event::digest computes SHA-256",
    "4. core/engine/src/outbox.rs:348 # forward_events publishes EventStream",
    "5. core/projection/src/projection.rs:660 # decoupled consumer (Inferred hop)"
  ].join("\n");
  composerTitle = "Custom file:line_number trace";
  tableFilter = "";
  tableSortKey = "lineCount";
  tableSortAsc = false;
  morph = null;
  morphRaf = 0;
  toastTimer = 0;
  // DOM refs
  root;
  canvasEl;
  topbarEl;
  contextStripEl;
  stage3dEl;
  stageTableEl;
  pinOverlayEl;
  legendMiniEl;
  storyTransportEl;
  cameraBarEl;
  drawerEl;
  drawerTabsEl;
  drawerBodyEl;
  toastEl;
  timelapseBarEl;
  liveRegionEl;
  jumpInputEl;
  constructor(root) {
    this.root = root;
    const domMode = document.documentElement.dataset.orreryMode;
    this.mode = domMode === "live" || window.__ORRERY_BOOTSTRAP__?.mode === "live" ? "live" : "offline";
    this.basePath = (document.documentElement.dataset.orreryBase || "").replace(/\/+$/u, "");
  }
  async init() {
    if (this.mode === "live") {
      const [snapRes, storiesRes, tlRes] = await Promise.all([
        fetch(`${this.basePath}/api/snapshot`),
        fetch(`${this.basePath}/api/stories`),
        fetch(`${this.basePath}/api/timelapse`).catch(() => null)
      ]);
      this.headSnapshot = await snapRes.json();
      this.snapshot = this.headSnapshot;
      const storiesPayload = await storiesRes.json();
      this.stories = storiesPayload.stories.map((s) => s.input);
      if (storiesPayload.activeStoryId) {
        this.activeStoryInput = this.stories.find((s) => s.id === storiesPayload.activeStoryId) ?? null;
      }
      if (tlRes && tlRes.ok) {
        this.timelapse = await tlRes.json();
        this.timelapseIndex = Math.max(0, (this.timelapse?.frames?.length ?? 1) - 1);
      }
    } else {
      let boot = window.__ORRERY_BOOTSTRAP__;
      if (!boot) {
        const el = document.getElementById("orrery-bootstrap");
        if (el?.textContent) {
          boot = JSON.parse(el.textContent);
        }
      }
      if (!boot?.snapshot) throw new Error("Missing offline snapshot bootstrap");
      this.headSnapshot = boot.snapshot;
      this.snapshot = this.headSnapshot;
      this.stories = [...boot.presets ?? []];
      if (boot.timelapse) {
        this.timelapse = boot.timelapse;
        this.timelapseIndex = Math.max(0, (this.timelapse?.frames?.length ?? 1) - 1);
      }
    }
    this.headHomeBaseline = captureLayoutBaseline(
      projectCity(this.headSnapshot, { viewId: "home-capability", includeDocs: true, includeVaults: true, includeTests: false })
    );
    this.buildShellDom();
    this.recomputeProjection(false);
    this.camera = createDefaultCamera(this.projection, "civ");
    this.homeCamera = { ...this.camera };
    this.renderer = new CityCanvasRenderer(this.canvasEl);
    this.bindCanvasEvents();
    this.bindKeyboardEvents();
    if (this.mode === "live") {
      this.connectSse();
    }
    window.__ORRERY_DEBUG__ = {
      getState: () => {
        const samplePaths = [
          "core/engine/src/commit.rs",
          "core/engine/src/engine.rs",
          "core/engine/src/load.rs",
          "core/projection/src/projection.rs"
        ];
        const sampleCoords = {};
        for (const p of samplePaths) {
          const b = this.projection.buildings.find((x) => x.path === p);
          if (b) sampleCoords[p] = { x: b.x, z: b.z, h: b.height, district: b.districtLabel };
        }
        const sel = this.projection.buildings.find((b) => b.id === this.selectedBuildingId);
        const pin = this.projection.buildings.find((b) => b.fileId === this.pinnedFileId);
        return {
          viewId: this.viewId,
          lensId: this.lensId,
          surfaceMode: this.surfaceMode,
          theme: this.theme,
          cameraMode: this.camera.mode,
          cameraZoom: this.camera.zoom,
          cameraYaw: this.camera.yaw,
          cameraTargetX: this.camera.targetX,
          cameraTargetZ: this.camera.targetZ,
          linkMode: this.linkMode,
          timelapseOpen: this.timelapseOpen,
          timelapseFrame: this.timelapseOpen && this.timelapse ? this.timelapse.frames[this.timelapseIndex]?.day ?? null : null,
          timelapseTotalFrames: this.timelapse?.frames?.length ?? 0,
          totalBuildings: this.projection.buildings.length,
          districtCount: this.projection.districts.length,
          selectedPath: sel?.path ?? null,
          pinnedPath: pin?.path ?? null,
          activeStoryTitle: this.activeStory?.title ?? null,
          activeStoryResolved: this.activeStory?.resolvedStepCount ?? 0,
          activeStoryUnresolved: this.activeStory?.unresolvedStepCount ?? 0,
          projectionDigest: this.projection.projectionDigest,
          sampleCoords
        };
      }
    };
    this.renderAll();
  }
  buildShellDom() {
    document.documentElement.setAttribute("data-theme", this.theme);
    this.root.innerHTML = `
      <a class="skip-link" href="#main-stage">Skip to main content</a>
      <div class="shell">
        <header class="topbar" id="topbar"></header>
        <div class="context-strip" id="context-strip" role="region" aria-label="Evaluation context"></div>
        <div class="workspace">
          <main class="stage" id="main-stage" tabindex="-1">
            <div id="stage-3d" style="position:relative;flex:1 1 auto;min-height:0;">
              <canvas id="city-canvas" aria-label="Orrery 3D codebase city"></canvas>
              <div class="stage-top-left" id="pin-overlay"></div>
              <div class="camera-bar" id="camera-bar"></div>
              <div class="stage-bottom-left" id="legend-mini"></div>
              <div class="story-transport" id="story-transport" style="display:none;"></div>
            </div>
            <div class="table-stage" id="stage-table" style="display:none;"></div>
            <div class="toast" id="toast" style="display:none;" role="status"></div>
          </main>
          <aside class="drawer" id="drawer" aria-label="Inspector and stories">
            <div class="drawer-tabs" id="drawer-tabs" role="tablist"></div>
            <div class="drawer-body" id="drawer-body"></div>
          </aside>
        </div>
        <div class="timelapse-bar" id="timelapse-bar" style="display:none;" role="region" aria-label="Historical timelapse scrubber"></div>
        <div class="sr-only" id="live-region" aria-live="polite"></div>
      </div>
    `;
    this.topbarEl = this.root.querySelector("#topbar");
    this.contextStripEl = this.root.querySelector("#context-strip");
    this.stage3dEl = this.root.querySelector("#stage-3d");
    this.stageTableEl = this.root.querySelector("#stage-table");
    this.canvasEl = this.root.querySelector("#city-canvas");
    this.pinOverlayEl = this.root.querySelector("#pin-overlay");
    this.cameraBarEl = this.root.querySelector("#camera-bar");
    this.legendMiniEl = this.root.querySelector("#legend-mini");
    this.storyTransportEl = this.root.querySelector("#story-transport");
    this.drawerEl = this.root.querySelector("#drawer");
    this.drawerTabsEl = this.root.querySelector("#drawer-tabs");
    this.drawerBodyEl = this.root.querySelector("#drawer-body");
    this.toastEl = this.root.querySelector("#toast");
    this.timelapseBarEl = this.root.querySelector("#timelapse-bar");
    this.liveRegionEl = this.root.querySelector("#live-region");
    this.renderTopbar();
  }
  announce(msg) {
    this.liveRegionEl.textContent = "";
    setTimeout(() => {
      this.liveRegionEl.textContent = msg;
    }, 10);
  }
  showToast(msg, isError = false) {
    window.clearTimeout(this.toastTimer);
    this.toastEl.textContent = msg;
    this.toastEl.className = isError ? "toast error" : "toast";
    this.toastEl.style.display = "block";
    this.announce(msg);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.style.display = "none";
    }, 4500);
  }
  recomputeProjection(animate, label) {
    const prev = this.projection;
    const useBaseline = this.timelapseOpen && this.viewId === "home-capability" ? this.headHomeBaseline : void 0;
    const next = projectCity(this.snapshot, {
      viewId: this.viewId,
      lensId: this.lensId,
      includeDocs: this.includeDocs,
      includeTests: this.includeTests,
      includeVaults: this.includeVaults,
      layoutBaseline: useBaseline ?? void 0
    });
    if (prev && animate && (this.viewId !== prev.viewId || prev.evaluation.snapshotRevision !== next.evaluation.snapshotRevision)) {
      if (this.viewId !== prev.viewId) {
        this.lastTransition = computeViewTransition(prev, next, this.pinnedFileId);
        if (this.pinnedFileId !== null) {
          const oldPinned = prev.buildings.find((b) => b.fileId === this.pinnedFileId);
          if (oldPinned) this.pinnedOrigin = { x: oldPinned.x, z: oldPinned.z };
        }
      }
      if (!prefersReducedMotion() && this.surfaceMode === "3d") {
        const fromPositions = new Map(prev.buildings.map((b) => [b.fileId, { x: b.x, z: b.z, height: b.height }]));
        for (const b of next.buildings) {
          if (!fromPositions.has(b.fileId)) {
            fromPositions.set(b.fileId, { x: b.x, z: b.z, height: 0.1 });
          }
        }
        this.startMorph(fromPositions, label || `${prev.viewId} -> ${next.viewId}`);
      } else {
        this.morph = null;
      }
    } else if (prev && this.viewId === prev.viewId) {
      this.morph = null;
    }
    this.projection = next;
    if (this.activeStoryInput !== null) {
      this.activeStory = compileStory(this.snapshot, this.projection, this.activeStoryInput);
    } else {
      this.activeStory = null;
    }
  }
  stopTimelapsePlayback() {
    this.timelapsePlaying = false;
    window.clearInterval(this.timelapseTimer);
    this.timelapseTimer = 0;
  }
  setTimelapseFrame(idx, animate = true) {
    if (!this.timelapse || !this.timelapse.frames.length) return;
    const clamped = Math.max(0, Math.min(this.timelapse.frames.length - 1, idx));
    const prevFrame = clamped > 0 ? this.timelapse.frames[clamped - 1] : null;
    const frame = this.timelapse.frames[clamped];
    this.timelapseIndex = clamped;
    this.snapshot = frame.isLatest ? this.headSnapshot : frame.snapshot;

    // Compute deterministic per-day arrival / modification delta sets.
    this.deltaAddedIds = new Set();
    this.deltaChangedIds = new Set();
    if (prevFrame) {
      const prevById = new Map(prevFrame.snapshot.files.map((f) => [f.id, f]));
      for (const f of frame.snapshot.files) {
        const old = prevById.get(f.id);
        if (!old) this.deltaAddedIds.add(f.id);
        else if (old.lineCount !== f.lineCount || old.commitCount !== f.commitCount) this.deltaChangedIds.add(f.id);
      }
    } else {
      for (const f of frame.snapshot.files) this.deltaAddedIds.add(f.id);
    }

    this.recomputeProjection(animate, `Timelapse: ${frame.day} (#${frame.commitNumber})`);
    this.renderAll();
  }
  toggleTimelapse() {
    if (!this.timelapse || !this.timelapse.frames.length) {
      this.showToast("Timelapse dataset unavailable.", true);
      return;
    }
    if (this.timelapseOpen) {
      this.stopTimelapsePlayback();
      this.timelapseOpen = false;
      this.deltaAddedIds = new Set();
      this.deltaChangedIds = new Set();
      this.snapshot = this.headSnapshot;
      this.recomputeProjection(true, "Return to Live HEAD");
      this.renderAll();
      return;
    }
    this.timelapseOpen = true;
    this.setTimelapseFrame(0, true);
  }
  toggleTimelapsePlay() {
    if (!this.timelapse || !this.timelapse.frames.length) return;
    if (this.timelapsePlaying) {
      this.stopTimelapsePlayback();
      this.renderTimelapseBar();
      return;
    }
    if (this.timelapseIndex >= this.timelapse.frames.length - 1) {
      this.setTimelapseFrame(0, false);
    }
    this.timelapsePlaying = true;
    this.renderTimelapseBar();
    this.timelapseTimer = window.setInterval(() => {
      if (this.timelapseIndex >= this.timelapse.frames.length - 1) {
        this.stopTimelapsePlayback();
        this.renderTimelapseBar();
        return;
      }
      this.setTimelapseFrame(this.timelapseIndex + 1, true);
    }, prefersReducedMotion() ? 750 : 950);
  }
  startMorph(fromPositions, label) {
    window.cancelAnimationFrame(this.morphRaf);
    const start = performance.now();
    const duration = 420;
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      this.morph = progress < 1 ? { fromPositions, progress, label } : null;
      this.drawCanvas();
      if (progress < 1) {
        this.morphRaf = window.requestAnimationFrame(step);
      }
    };
    this.morph = { fromPositions, progress: 0, label };
    this.morphRaf = window.requestAnimationFrame(step);
  }
  switchView(nextView, nextLens) {
    const leavingHome = this.viewId === "home-capability" && nextView !== "home-capability";
    if (leavingHome) {
      this.homeCamera = { ...this.camera };
    }
    const prevView = this.viewId;
    this.viewId = nextView;
    if (nextLens !== void 0) this.lensId = nextLens;
    this.recomputeProjection(prevView !== nextView, `${prevView} -> ${nextView}`);
    if (nextView === "home-capability" && prevView !== "home-capability" && this.homeCamera) {
      this.camera = { ...this.homeCamera };
      this.pinnedOrigin = null;
    } else if (prevView !== nextView) {
      const freshCam = createDefaultCamera(this.projection, this.camera.mode);
      this.camera.targetX = freshCam.targetX;
      this.camera.targetZ = freshCam.targetZ;
      this.camera.zoom = freshCam.zoom;
    }
    this.announce(
      this.projection.isHomeGeography ? `Home Geography active (${this.lensId} lens). ${this.projection.buildings.length} parcels.` : `${this.projection.viewTitle}. Temporary analytical layout. Press H for Home.`
    );
    this.renderAll();
  }
  focusBuilding(building, openInspector = true) {
    this.selectedBuildingId = building.id;
    this.selectedDistrictId = null;
    this.camera.targetX = building.x + building.width * 0.5;
    this.camera.targetZ = building.z + building.depth * 0.5;
    this.camera.zoom = Math.max(this.camera.zoom, 13.5);
    if (openInspector) {
      this.drawerOpen = true;
      if (this.drawerTab === "legend") this.drawerTab = "inspect";
    }
    this.renderAll();
  }
  handleJumpRef(rawRef) {
    const trimmed = rawRef.trim();
    if (!trimmed) return;
    const res = resolveSourceCoordinate(this.snapshot, this.projection, trimmed);
    if (res.status === "resolved" && res.buildingId !== null) {
      const b = this.projection.buildings.find((x) => x.id === res.buildingId);
      if (b) {
        this.focusBuilding(b, true);
        this.drawerTab = "inspect";
        this.showToast(res.detail, false);
        return;
      }
    }
    const low = trimmed.toLowerCase();
    const dist = this.projection.districts.find(
      (d) => d.capabilityId?.toLowerCase() === low || d.label.toLowerCase().includes(low)
    );
    if (dist) {
      this.selectedDistrictId = dist.id;
      this.selectedBuildingId = null;
      this.camera.targetX = dist.x + dist.width * 0.5;
      this.camera.targetZ = dist.z + dist.depth * 0.5;
      this.drawerOpen = true;
      this.drawerTab = "inspect";
      this.showToast(`Focused district: ${dist.label}`);
      this.renderAll();
      return;
    }
    this.showToast(res.detail, true);
  }
  activateStory(input, announceToast = true) {
    this.activeStoryInput = input;
    this.activeStory = compileStory(this.snapshot, this.projection, input);
    const firstResolved = this.activeStory.steps.find((s) => s.resolution.status === "resolved");
    this.activeStoryStepIndex = firstResolved ? firstResolved.index : this.activeStory.steps[0]?.index ?? null;
    const resolvedBldgs = this.activeStory.steps.map((s) => s.resolution.status === "resolved" && s.resolution.buildingId ? this.projection.buildings.find((x) => x.id === s.resolution.buildingId) : void 0).filter((b) => b !== void 0);
    if (resolvedBldgs.length > 0) {
      this.selectedBuildingId = resolvedBldgs[0].id;
      const minX = Math.min(...resolvedBldgs.map((b) => b.x));
      const maxX = Math.max(...resolvedBldgs.map((b) => b.x + b.width));
      const minZ = Math.min(...resolvedBldgs.map((b) => b.z));
      const maxZ = Math.max(...resolvedBldgs.map((b) => b.z + b.depth));
      const span = Math.max(14, maxX - minX, maxZ - minZ);
      this.camera.targetX = (minX + maxX) * 0.5;
      this.camera.targetZ = (minZ + maxZ) * 0.5;
      this.camera.zoom = Math.max(6.2, Math.min(18, 560 / (span * 1.3)));
    }
    this.drawerOpen = true;
    this.drawerTab = "stories";
    if (announceToast) {
      this.showToast(
        `Story active: "${this.activeStory.title}" (${this.activeStory.resolvedStepCount}/${this.activeStory.steps.length} steps resolved)`
      );
    }
    this.renderAll();
  }
  clearStory() {
    this.activeStoryInput = null;
    this.activeStory = null;
    this.activeStoryStepIndex = null;
    if (this.mode === "live") {
      void fetch(`${this.basePath}/api/stories/active`, { method: "DELETE" }).catch(() => {
      });
    }
    this.renderAll();
  }
  selectStoryStep(stepIndex) {
    if (!this.activeStory) return;
    const step = this.activeStory.steps.find((s) => s.index === stepIndex);
    if (!step) return;
    this.activeStoryStepIndex = step.index;
    if (step.resolution.status === "resolved" && step.resolution.buildingId) {
      const b = this.projection.buildings.find((x) => x.id === step.resolution.buildingId);
      if (b) {
        this.selectedBuildingId = b.id;
        this.camera.targetX = b.x + b.width * 0.5;
        this.camera.targetZ = b.z + b.depth * 0.5;
      }
    } else {
      this.showToast(`Step ${step.index} unresolved: ${step.resolution.detail}`, true);
    }
    this.renderAll();
  }
  async submitShorthandStory() {
    const text = this.composerDraft.trim();
    if (!text) {
      this.showToast("Enter at least one file:line_number line.", true);
      return;
    }
    if (this.mode === "live") {
      const res = await fetch(`${this.basePath}/api/stories/shorthand`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: this.composerTitle.trim() || "Live LLM Story",
          text,
          author: "interactive-composer",
          model: "manual-or-llm"
        })
      });
      const payload = await res.json();
      if (!res.ok || !payload.rendered) {
        this.showToast(payload.error || "Failed to render story", true);
        return;
      }
      const parsed2 = parseStoryShorthand(text, { title: this.composerTitle, author: "interactive-composer" });
      const stored2 = { ...parsed2, id: payload.rendered.id };
      if (!this.stories.some((s) => s.id === stored2.id)) this.stories.unshift(stored2);
      this.activateStory(stored2, true);
      return;
    }
    const parsed = parseStoryShorthand(text, {
      title: this.composerTitle.trim() || "Offline Story",
      author: "offline-composer"
    });
    if (parsed.steps.length === 0) {
      this.showToast("No parseable file:line_number lines found.", true);
      return;
    }
    const compiled = compileStory(this.snapshot, this.projection, parsed);
    const stored = { ...parsed, id: compiled.id };
    if (!this.stories.some((s) => s.id === stored.id)) this.stories.unshift(stored);
    this.activateStory(stored, true);
  }
  connectSse() {
    const es = new EventSource(`${this.basePath}/api/events`);
    es.addEventListener("story", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.input) {
          const existingIdx = this.stories.findIndex((s) => s.id === data.input.id);
          if (existingIdx >= 0) this.stories[existingIdx] = data.input;
          else this.stories.unshift(data.input);
          this.activateStory(data.input, true);
        }
      } catch {
      }
    });
    es.addEventListener("story-cleared", () => {
      this.activeStoryInput = null;
      this.activeStory = null;
      this.activeStoryStepIndex = null;
      this.renderAll();
    });
    es.addEventListener("view", (ev) => {
      try {
        const cfg = JSON.parse(ev.data);
        if (typeof cfg.includeDocs === "boolean") this.includeDocs = cfg.includeDocs;
        if (typeof cfg.includeTests === "boolean") this.includeTests = cfg.includeTests;
        if (typeof cfg.includeVaults === "boolean") this.includeVaults = cfg.includeVaults;
        if (cfg.viewId) this.switchView(cfg.viewId, cfg.lensId);
      } catch {
      }
    });
  }
  bindCanvasEvents() {
    const activePointers = new Map(); // pointerId -> { x, y }
    let rotateMode = false;
    let moved = false;
    let hadMultiTouch = false;
    let lastX = 0;
    let lastY = 0;
    let panAnchorWorld = null;
    let pinchLastDist = 0;
    let pinchAnchorWorld = null;

    const getPinchMetrics = () => {
      const pts = [...activePointers.values()];
      const a = pts[0];
      const b = pts[1];
      return {
        midX: (a.x + b.x) * 0.5,
        midY: (a.y + b.y) * 0.5,
        dist: Math.max(8, Math.hypot(b.x - a.x, b.y - a.y))
      };
    };

    this.canvasEl.addEventListener("contextmenu", (e) => e.preventDefault());
    // Prevent browser native middle-click autoscroll / auxclick paste so middle-drag rotates cleanly.
    this.canvasEl.addEventListener("mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    this.canvasEl.addEventListener("auxclick", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    // Prevent iOS Safari native page-zoom gesture from hijacking canvas pinch.
    this.canvasEl.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });
    this.canvasEl.addEventListener("gesturechange", (e) => e.preventDefault(), { passive: false });
    this.canvasEl.addEventListener("touchmove", (e) => {
      if (e.touches.length >= 2) e.preventDefault();
    }, { passive: false });

    this.canvasEl.addEventListener("pointerdown", (e) => {
      if (e.button === 1) e.preventDefault();
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        this.canvasEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic event lacks capture support.
      }
      if (activePointers.size === 1) {
        moved = false;
        hadMultiTouch = false;
        // Left-click / 1-finger = 1:1 ground pan; Middle-click (or Right/Alt-drag) = rotate.
        rotateMode = e.button === 1 || e.button === 2 || e.altKey;
        lastX = e.clientX;
        lastY = e.clientY;
        panAnchorWorld = !rotateMode ? this.renderer.unprojectToGround(e.clientX, e.clientY, this.camera) : null;
        this.canvasEl.style.cursor = rotateMode ? "move" : "grabbing";
      } else if (activePointers.size === 2) {
        hadMultiTouch = true;
        moved = true;
        rotateMode = false;
        panAnchorWorld = null;
        const m = getPinchMetrics();
        pinchLastDist = m.dist;
        pinchAnchorWorld = this.renderer.unprojectToGround(m.midX, m.midY, this.camera);
      }
    });

    this.canvasEl.addEventListener("pointermove", (e) => {
      if (!activePointers.has(e.pointerId)) {
        if (activePointers.size === 0 && e.pointerType !== "touch") {
          const hit = this.renderer.hitTest(e.clientX, e.clientY);
          const nextHover = hit.kind === "building" ? hit.id : null;
          if (nextHover !== this.hoveredBuildingId) {
            this.hoveredBuildingId = nextHover;
            this.canvasEl.style.cursor = nextHover ? "pointer" : "grab";
            this.drawCanvas();
          }
        }
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Multi-touch pinch-to-zoom + midpoint pan (works on iOS & Android!).
      if (activePointers.size >= 2) {
        const m = getPinchMetrics();
        if (pinchLastDist > 0 && pinchAnchorWorld) {
          const ratio = m.dist / pinchLastDist;
          this.camera.zoom = Math.max(3.2, Math.min(52, this.camera.zoom * ratio));
          const nowMidWorld = this.renderer.unprojectToGround(m.midX, m.midY, this.camera);
          this.camera.targetX += pinchAnchorWorld.x - nowMidWorld.x;
          this.camera.targetZ += pinchAnchorWorld.z - nowMidWorld.z;
        }
        pinchLastDist = m.dist;
        pinchAnchorWorld = this.renderer.unprojectToGround(m.midX, m.midY, this.camera);
        this.drawCanvas();
        return;
      }

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (rotateMode) {
        this.camera.yaw += dx * 6.5e-3;
        if (this.camera.mode !== "plan") {
          this.camera.pitch = Math.max(0.42, Math.min(1.42, this.camera.pitch + dy * 5e-3));
        }
      } else if (panAnchorWorld) {
        const nowWorld = this.renderer.unprojectToGround(e.clientX, e.clientY, this.camera);
        this.camera.targetX += panAnchorWorld.x - nowWorld.x;
        this.camera.targetZ += panAnchorWorld.z - nowWorld.z;
      }
      this.drawCanvas();
    });

    const onPointerEnd = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.delete(e.pointerId);
      try {
        this.canvasEl.releasePointerCapture(e.pointerId);
      } catch {
      }
      if (activePointers.size === 1) {
        // Cleanly re-anchor single-finger pan when lifting the second pinch finger (zero jump!).
        const rem = [...activePointers.values()][0];
        lastX = rem.x;
        lastY = rem.y;
        rotateMode = false;
        pinchLastDist = 0;
        pinchAnchorWorld = null;
        panAnchorWorld = this.renderer.unprojectToGround(rem.x, rem.y, this.camera);
        return;
      }
      if (activePointers.size === 0) {
        panAnchorWorld = null;
        pinchLastDist = 0;
        pinchAnchorWorld = null;
        this.canvasEl.style.cursor = "grab";
        if (!moved && !hadMultiTouch && (e.button === 0 || e.pointerType === "touch")) {
          const hit = this.renderer.hitTest(e.clientX, e.clientY);
          if (hit.kind === "building" && hit.id) {
            this.selectedBuildingId = hit.id;
            this.selectedDistrictId = null;
            this.drawerOpen = true;
            if (this.drawerTab === "legend") this.drawerTab = "inspect";
            this.renderAll();
          } else if (hit.kind === "district" && hit.id) {
            this.selectedDistrictId = hit.id;
            this.selectedBuildingId = null;
            this.drawerOpen = true;
            this.drawerTab = "inspect";
            this.renderAll();
          }
        }
      }
    };

    this.canvasEl.addEventListener("pointerup", onPointerEnd);
    this.canvasEl.addEventListener("pointercancel", onPointerEnd);

    this.canvasEl.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        // Civ / Maps zoom-to-cursor: keep exact ground point under pointer stationary!
        const before = this.renderer.unprojectToGround(e.clientX, e.clientY, this.camera);
        const factor = e.deltaY > 0 ? 0.89 : 1.12;
        this.camera.zoom = Math.max(3.2, Math.min(52, this.camera.zoom * factor));
        const after = this.renderer.unprojectToGround(e.clientX, e.clientY, this.camera);
        this.camera.targetX += before.x - after.x;
        this.camera.targetZ += before.z - after.z;
        this.drawCanvas();
      },
      { passive: false }
    );
    window.addEventListener("resize", () => {
      this.drawCanvas();
    });
  }
  bindKeyboardEvents() {
    window.addEventListener("keydown", (e) => {
      const target = e.target;
      const inEditable = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (e.key === "Escape") {
        if (inEditable) {
          target.blur();
          return;
        }
        if (this.activeStory !== null) {
          this.clearStory();
          return;
        }
        if (this.selectedBuildingId !== null || this.selectedDistrictId !== null) {
          this.selectedBuildingId = null;
          this.selectedDistrictId = null;
          this.renderAll();
        }
        return;
      }
      if (inEditable) return;
      if (e.key === "/") {
        e.preventDefault();
        this.jumpInputEl?.focus();
        this.jumpInputEl?.select();
        return;
      }
      if (e.key === "1") return this.switchView("home-capability");
      if (e.key === "2") return this.switchView("lines-of-code");
      if (e.key === "3") return this.switchView("code-maturity");
      if (e.key === "4") return this.switchView("dependency-cluster");
      if (e.key === "5") return this.switchView("directory-anatomy");
      if (e.key === "h" || e.key === "H") return this.switchView("home-capability");
      if (e.key === "t" || e.key === "T") {
        this.surfaceMode = this.surfaceMode === "3d" ? "table" : "3d";
        this.announce(this.surfaceMode === "table" ? "Tabular surface active." : "3D city canvas active.");
        this.renderAll();
        return;
      }
      if (e.key === "i" || e.key === "I") {
        this.drawerOpen = true;
        this.drawerTab = "inspect";
        this.renderAll();
        return;
      }
      if (e.key === "s" || e.key === "S") {
        if (!e.shiftKey && this.surfaceMode === "3d" && document.activeElement === this.canvasEl) {
        }
        this.drawerOpen = true;
        this.drawerTab = "stories";
        this.renderAll();
        return;
      }
      if (e.key === "l" || e.key === "L") {
        this.drawerOpen = true;
        this.drawerTab = "legend";
        this.renderAll();
        return;
      }
      if (e.key === "p" || e.key === "P") {
        const b = this.projection.buildings.find((x) => x.id === this.selectedBuildingId);
        if (b) {
          if (this.pinnedFileId === b.fileId) {
            this.pinnedFileId = null;
            this.pinnedOrigin = null;
            this.showToast(`Unpinned ${b.label}`);
          } else {
            this.pinnedFileId = b.fileId;
            this.pinnedOrigin = { x: b.x, z: b.z };
            this.showToast(`Pinned ${b.path} across view switches`);
          }
          this.renderAll();
        }
        return;
      }
      if (e.key === "f" || e.key === "F") {
        const b = this.projection.buildings.find((x) => x.fileId === this.pinnedFileId) || this.projection.buildings.find((x) => x.id === this.selectedBuildingId);
        if (b) this.focusBuilding(b, false);
        return;
      }
      if (e.key === "[" && this.activeStory) {
        const cur = this.activeStoryStepIndex ?? 1;
        this.selectStoryStep(cur <= 1 ? this.activeStory.steps.length : cur - 1);
        return;
      }
      if (e.key === "]" && this.activeStory) {
        const cur = this.activeStoryStepIndex ?? 0;
        this.selectStoryStep(cur >= this.activeStory.steps.length ? 1 : cur + 1);
        return;
      }
      if (e.key === "," && this.timelapseOpen) {
        this.stopTimelapsePlayback();
        this.setTimelapseFrame(this.timelapseIndex - 1, true);
        return;
      }
      if (e.key === "." && this.timelapseOpen) {
        this.stopTimelapsePlayback();
        this.setTimelapseFrame(this.timelapseIndex + 1, true);
        return;
      }
      if (this.surfaceMode === "3d") {
        // Screen-aligned Civ ground pan (respects current camera yaw).
        const step = e.shiftKey ? 9 : 3.6;
        const cosY = Math.cos(this.camera.yaw);
        const sinY = Math.sin(this.camera.yaw);
        if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
          this.camera.targetX -= sinY * step;
          this.camera.targetZ -= cosY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowDown") {
          this.camera.targetX += sinY * step;
          this.camera.targetZ += cosY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
          this.camera.targetX -= cosY * step;
          this.camera.targetZ += sinY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
          this.camera.targetX += cosY * step;
          this.camera.targetZ -= sinY * step;
          this.drawCanvas();
        } else if (e.key === "q" || e.key === "Q") {
          this.camera.yaw -= Math.PI * 0.25;
          this.drawCanvas();
        } else if (e.key === "e" || e.key === "E") {
          this.camera.yaw += Math.PI * 0.25;
          this.drawCanvas();
        } else if (e.key === "+" || e.key === "=") {
          this.camera.zoom = Math.min(52, this.camera.zoom * 1.18);
          this.drawCanvas();
        } else if (e.key === "-") {
          this.camera.zoom = Math.max(3.2, this.camera.zoom * 0.85);
          this.drawCanvas();
        } else if (e.key === "0") {
          this.camera = createDefaultCamera(this.projection, this.camera.mode);
          this.drawCanvas();
        }
      }
    });
  }
  renderTopbar() {
    const viewButtons = VIEW_LIST.map(
      (v) => `<button type="button" data-view="${v.id}" aria-pressed="${this.viewId === v.id}" title="Press ${v.key}">${v.key} ${esc(v.label)}</button>`
    ).join("");
    const homeLensHtml = this.viewId === "home-capability" ? `<div class="seg" role="group" aria-label="Home lens">
            <button type="button" data-lens="architecture" aria-pressed="${this.lensId === "architecture"}">Arch</button>
            <button type="button" data-lens="maturity" aria-pressed="${this.lensId === "maturity"}">Maturity</button>
          </div>` : "";
    this.topbarEl.innerHTML = `
      <div class="brand">
        <span>Orrery</span>
        <span class="rev-chip">${esc(this.snapshot.projectId)}@${esc(this.snapshot.evaluation.snapshotRevision.slice(0, 7))}</span>
      </div>
      <div class="seg" role="group" aria-label="City topology views">${viewButtons}</div>
      ${homeLensHtml}
      <form class="jump-form" id="jump-form">
        <label class="sr-only" for="jump-input">Jump to file:line_number or capability</label>
        <input class="jump-input" id="jump-input" type="text" placeholder="/ file:line_number (e.g. core/engine/src/commit.rs:328)" />
        <button class="btn" type="submit">Go</button>
      </form>
      <div class="toolbar-group">
        <button type="button" class="btn ${this.includeDocs ? "btn-active" : ""}" id="toggle-docs" aria-pressed="${this.includeDocs}">Docs</button>
        <button type="button" class="btn ${this.includeVaults ? "btn-active" : ""}" id="toggle-vaults" aria-pressed="${this.includeVaults}">Vaults</button>
        <button type="button" class="btn ${this.includeTests ? "btn-active" : ""}" id="toggle-tests" aria-pressed="${this.includeTests}">Tests</button>
        ${this.timelapse ? `<button type="button" class="btn ${this.timelapseOpen ? "btn-primary" : ""}" id="toggle-timelapse" aria-pressed="${this.timelapseOpen}">Timelapse</button>` : ""}
        <div class="seg" role="group" aria-label="Surface mode">
          <button type="button" data-surface="3d" aria-pressed="${this.surfaceMode === "3d"}" title="Press T">3D</button>
          <button type="button" data-surface="table" aria-pressed="${this.surfaceMode === "table"}" title="Press T">Table</button>
        </div>
        <button type="button" class="btn" id="toggle-theme" title="Toggle Daylight Maquette / Dark Blueprint">${this.theme === "light" ? "Dark" : "Light"}</button>
        <button type="button" class="btn" id="toggle-drawer">${this.drawerOpen ? "Hide Panel" : "Panel"}</button>
      </div>
    `;
    this.jumpInputEl = this.topbarEl.querySelector("#jump-input");
    this.topbarEl.querySelector("#jump-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleJumpRef(this.jumpInputEl.value);
    });
    this.topbarEl.querySelectorAll("button[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchView(btn.dataset.view));
    });
    this.topbarEl.querySelectorAll("button[data-lens]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchView("home-capability", btn.dataset.lens));
    });
    this.topbarEl.querySelector("#toggle-docs").addEventListener("click", () => {
      this.includeDocs = !this.includeDocs;
      this.recomputeProjection(false);
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-vaults").addEventListener("click", () => {
      this.includeVaults = !this.includeVaults;
      this.recomputeProjection(false);
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-tests").addEventListener("click", () => {
      this.includeTests = !this.includeTests;
      this.recomputeProjection(false);
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-timelapse")?.addEventListener("click", () => {
      this.toggleTimelapse();
    });
    this.topbarEl.querySelectorAll("button[data-surface]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.surfaceMode = btn.dataset.surface;
        this.renderAll();
      });
    });
    this.topbarEl.querySelector("#toggle-theme").addEventListener("click", () => {
      this.theme = this.theme === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", this.theme);
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-drawer").addEventListener("click", () => {
      this.drawerOpen = !this.drawerOpen;
      this.renderAll();
    });
  }
  renderContextStrip() {
    const p = this.projection;
    const a = p.aggregates;
    this.contextStripEl.className = p.isHomeGeography ? "context-strip" : "context-strip analytical";
    const left = p.isHomeGeography ? `<strong>${esc(p.viewTitle)}</strong>
         <span>as-of <span class="mono">${esc(p.evaluation.asOfInstant.slice(0, 10))}</span></span>
         <span>${a.totalBuildings} parcels \xB7 ${a.observedBuildings} Observed \xB7 ${a.unknownBuildings} Unknown${a.vacantCapabilities > 0 ? ` \xB7 ${a.vacantCapabilities} vacant specs` : ""}${a.vaultCollapsedFiles > 0 ? ` \xB7 ${a.vaultCollapsedFiles} in ${a.vaultBuildings} vaults` : ""}</span>` : `<strong>${esc(p.analyticalMarker)}</strong>`;
    const right = p.isHomeGeography ? `<span class="mono">${esc(p.layoutVersion)} \xB7 ${this.mode === "live" ? "SSE live" : "offline snapshot"}</span>` : `<span>${a.totalBuildings} parcels (${a.observedBuildings} Observed \xB7 ${a.unknownBuildings} Unknown)</span>
         <button type="button" class="btn btn-primary" id="btn-return-home">Return to Home (H)</button>`;
    this.contextStripEl.innerHTML = `<div class="context-left">${left}</div><div class="context-right">${right}</div>`;
    this.contextStripEl.querySelector("#btn-return-home")?.addEventListener("click", () => this.switchView("home-capability"));
  }
  renderStageChrome() {
    this.cameraBarEl.innerHTML = `
      <div class="seg" role="group" aria-label="Building links">
        <button type="button" data-links="selected" aria-pressed="${this.linkMode === "selected"}" title="Imports/importers of selected or hovered building">Links: Sel</button>
        <button type="button" data-links="cross" aria-pressed="${this.linkMode === "cross"}" title="Cross-district static imports">Cross</button>
        <button type="button" data-links="all" aria-pressed="${this.linkMode === "all"}" title="All observed static imports">All</button>
        <button type="button" data-links="deps" aria-pressed="${this.linkMode === "deps"}" title="Home capability declared dependencies (honored vs not-honored)">Deps</button>
        <button type="button" data-links="off" aria-pressed="${this.linkMode === "off"}">Off</button>
      </div>
      <div class="seg" role="group" aria-label="Camera projection">
        <button type="button" data-cam="civ" aria-pressed="${this.camera.mode === "civ"}" title="Orthogonal Civilization-style grid view">Civ</button>
        <button type="button" data-cam="iso" aria-pressed="${this.camera.mode === "iso"}" title="45-degree isometric view">ISO</button>
        <button type="button" data-cam="perspective" aria-pressed="${this.camera.mode === "perspective"}" title="Perspective 3D view">3D</button>
        <button type="button" data-cam="plan" aria-pressed="${this.camera.mode === "plan"}" title="Top-down blueprint">Plan</button>
      </div>
      <div class="seg" role="group" aria-label="Zoom">
        <button type="button" id="btn-zoom-in" aria-label="Zoom in" title="Zoom in (+)">+</button>
        <button type="button" id="btn-zoom-out" aria-label="Zoom out" title="Zoom out (-)">−</button>
      </div>
      <button type="button" class="btn" id="btn-cam-reset" title="Reset camera (0)">Reset</button>
    `;
    this.cameraBarEl.querySelector("#btn-zoom-in").addEventListener("click", () => {
      this.camera.zoom = Math.min(52, this.camera.zoom * 1.25);
      this.drawCanvas();
    });
    this.cameraBarEl.querySelector("#btn-zoom-out").addEventListener("click", () => {
      this.camera.zoom = Math.max(3.2, this.camera.zoom * 0.8);
      this.drawCanvas();
    });
    this.cameraBarEl.querySelectorAll("button[data-links]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.linkMode = btn.dataset.links;
        this.drawCanvas();
        this.renderStageChrome();
      });
    });
    this.cameraBarEl.querySelectorAll("button[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.cam;
        const fresh = createDefaultCamera(this.projection, mode);
        this.camera = { ...this.camera, mode, yaw: fresh.yaw, pitch: fresh.pitch };
        this.drawCanvas();
        this.renderStageChrome();
      });
    });
    this.cameraBarEl.querySelector("#btn-cam-reset").addEventListener("click", () => {
      this.camera = createDefaultCamera(this.projection, this.camera.mode);
      this.drawCanvas();
    });
    const pinnedB = this.pinnedFileId ? this.projection.buildings.find((b) => b.fileId === this.pinnedFileId) : null;
    if (pinnedB) {
      this.pinOverlayEl.innerHTML = `
        <div class="pin-pill">
          <strong>Pinned:</strong> <span class="mono">${esc(pinnedB.label)}</span>
          <span>in ${esc(pinnedB.districtLabel)}</span>
          <button type="button" class="btn" id="btn-pin-focus">Focus (F)</button>
          <button type="button" class="btn" id="btn-pin-clear">Unpin</button>
        </div>
      `;
      this.pinOverlayEl.querySelector("#btn-pin-focus").addEventListener("click", () => this.focusBuilding(pinnedB, false));
      this.pinOverlayEl.querySelector("#btn-pin-clear").addEventListener("click", () => {
        this.pinnedFileId = null;
        this.pinnedOrigin = null;
        this.renderAll();
      });
    } else {
      this.pinOverlayEl.innerHTML = "";
    }
    const hEntry = this.projection.legend.entries.find((e) => e.channel === "height");
    const cEntry = this.projection.legend.entries.find((e) => e.channel === "color");
    const pEntry = this.projection.legend.entries.find((e) => e.channel === "proximity");
    const stopsHtml = (cEntry?.paletteStops ?? []).slice(0, 6).map(
      (s) => `<span><span class="swatch ${s.label.includes("Unknown") ? "swatch-hatch" : ""}" style="background:${esc(s.color)}"></span> ${esc(s.label)}</span>`
    ).join("");
    this.legendMiniEl.innerHTML = `
      <div><strong>Height:</strong> ${esc(hEntry?.title.replace(/^Block height — /u, "") ?? "")}</div>
      <div><strong>Proximity:</strong> ${esc(pEntry?.title.replace(/^Proximity — /u, "") ?? "")}</div>
      <div class="legend-mini-row">${stopsHtml}</div>
      ${this.projection.isHomeGeography ? `<div style="margin-top:4px;color:var(--muted);font-size:11px;">1) Containment inside border \xB7 2) Relatedness across arterial \xB7 3) Residual adjacency = no meaning (RFC9-9(a)).</div>` : ""}
    `;
    if (this.activeStory !== null) {
      const curIdx = this.activeStoryStepIndex ?? 1;
      const curStep = this.activeStory.steps.find((s) => s.index === curIdx) ?? this.activeStory.steps[0];
      const epClass = curStep.resolution.status !== "resolved" ? "badge-error" : curStep.anchorEpistemic === "observed" ? "badge-observed" : "badge-unknown";
      const epText = curStep.resolution.status !== "resolved" ? curStep.resolution.status : "Observed anchor";
      this.storyTransportEl.style.display = "flex";
      this.storyTransportEl.innerHTML = `
        <button type="button" class="btn" id="st-prev" title="Previous step ([)">\u25C0</button>
        <span class="mono"><strong>${curStep.index}/${this.activeStory.steps.length}</strong> ${esc(curStep.rawRef)}</span>
        <span class="badge ${epClass}">${esc(epText)}</span>
        <button type="button" class="btn" id="st-next" title="Next step (])">\u25B6</button>
        <button type="button" class="btn" id="st-clear" title="Clear story (Esc)">Clear</button>
      `;
      this.storyTransportEl.querySelector("#st-prev").addEventListener("click", () => {
        this.selectStoryStep(curStep.index <= 1 ? this.activeStory.steps.length : curStep.index - 1);
      });
      this.storyTransportEl.querySelector("#st-next").addEventListener("click", () => {
        this.selectStoryStep(curStep.index >= this.activeStory.steps.length ? 1 : curStep.index + 1);
      });
      this.storyTransportEl.querySelector("#st-clear").addEventListener("click", () => this.clearStory());
    } else {
      this.storyTransportEl.style.display = "none";
    }
  }
  renderTableSurface() {
    const q = this.tableFilter.trim().toLowerCase();
    const rows = [...this.projection.tableRows].filter((r) => {
      if (!q) return true;
      return r.path.toLowerCase().includes(q) || r.districtLabel.toLowerCase().includes(q) || r.epistemicLabel.toLowerCase().includes(q) || r.colorBand.toLowerCase().includes(q);
    });
    const sortDir = this.tableSortAsc ? 1 : -1;
    rows.sort((a, b) => {
      const aPin = this.pinnedFileId && a.buildingId === `bldg:${this.pinnedFileId}` ? 1 : 0;
      const bPin = this.pinnedFileId && b.buildingId === `bldg:${this.pinnedFileId}` ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      if (this.tableSortKey === "lineCount") return ((a.lineCount ?? -1) - (b.lineCount ?? -1)) * sortDir;
      if (this.tableSortKey === "commitCount") return ((a.commitCount ?? -1) - (b.commitCount ?? -1)) * sortDir;
      const av = String(a[this.tableSortKey]);
      const bv = String(b[this.tableSortKey]);
      return (av < bv ? -1 : av > bv ? 1 : 0) * sortDir;
    });
    const trs = rows.map((r) => {
      const isSel = r.buildingId === this.selectedBuildingId;
      const isPin = this.pinnedFileId !== null && r.buildingId === `bldg:${this.pinnedFileId}`;
      const badgeCls = r.epistemicLabel === "observed" ? "badge-observed" : "badge-unknown";
      return `<tr data-bid="${esc(r.buildingId)}" class="${isSel ? "selected-row" : ""} ${isPin ? "pinned-row" : ""}" tabindex="0">
          <td class="mono">${isPin ? "PIN \xB7 " : ""}${esc(r.path)}</td>
          <td>${esc(r.districtLabel)}</td>
          <td>${esc(r.resourceKind)}${r.vaultMemberCount ? ` (x${r.vaultMemberCount})` : ""}</td>
          <td><span class="badge ${badgeCls}">${esc(r.epistemicLabel)}${r.unknownReason ? ` \xB7 ${esc(r.unknownReason)}` : ""}</span></td>
          <td class="mono">${r.lineCount ?? "Unknown"}</td>
          <td class="mono">${r.commitCount ?? "Unknown"}</td>
          <td>${esc(r.testLinkage)}</td>
          <td>${esc(r.colorBand)}</td>
        </tr>`;
    }).join("");
    this.stageTableEl.innerHTML = `
      <div class="table-controls">
        <label class="sr-only" for="table-filter">Filter table rows</label>
        <input id="table-filter" class="jump-input" style="max-width:300px;" type="search" value="${esc(this.tableFilter)}" placeholder="Filter paths, districts, Unknown..." />
        <span>Showing <strong>${rows.length}</strong> / ${this.projection.tableRows.length} parcels (1:1 parity with 3D; RFC9-46)</span>
        <button type="button" class="btn" id="btn-back-3d">Switch to 3D (T)</button>
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th data-sort="path">Path</th>
            <th data-sort="districtLabel">District / Zone</th>
            <th>Kind</th>
            <th data-sort="epistemicLabel">Epistemic</th>
            <th data-sort="lineCount">LOC</th>
            <th data-sort="commitCount">Commits</th>
            <th>Test Linkage</th>
            <th>Color Band</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    `;
    const filterInput = this.stageTableEl.querySelector("#table-filter");
    filterInput.addEventListener("input", () => {
      this.tableFilter = filterInput.value;
      this.renderTableSurface();
    });
    this.stageTableEl.querySelector("#btn-back-3d").addEventListener("click", () => {
      this.surfaceMode = "3d";
      this.renderAll();
    });
    this.stageTableEl.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (this.tableSortKey === key) this.tableSortAsc = !this.tableSortAsc;
        else {
          this.tableSortKey = key;
          this.tableSortAsc = key === "path" || key === "districtLabel";
        }
        this.renderTableSurface();
      });
    });
    this.stageTableEl.querySelectorAll("tbody tr").forEach((tr) => {
      const selectRow = () => {
        this.selectedBuildingId = tr.dataset.bid || null;
        this.selectedDistrictId = null;
        this.drawerOpen = true;
        this.drawerTab = "inspect";
        this.renderDrawer();
        this.renderTableSurface();
      };
      tr.addEventListener("click", selectRow);
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectRow();
        }
      });
    });
  }
  renderDrawer() {
    this.drawerEl.className = this.drawerOpen ? "drawer" : "drawer collapsed";
    if (!this.drawerOpen) return;
    const tabs = [
      { id: "inspect", label: "Inspect (I)" },
      { id: "stories", label: `Stories (S)${this.activeStory ? " \xB7 1" : ""}` },
      { id: "legend", label: "Legend (L)" }
    ];
    this.drawerTabsEl.innerHTML = tabs.map(
      (t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${this.drawerTab === t.id}">${esc(t.label)}</button>`
    ).join("");
    this.drawerTabsEl.querySelectorAll("button[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.drawerTab = btn.dataset.tab;
        this.renderDrawer();
      });
    });
    if (this.drawerTab === "inspect") this.renderInspectTab();
    else if (this.drawerTab === "stories") this.renderStoriesTab();
    else this.renderLegendTab();
  }
  renderInspectTab() {
    const b = this.projection.buildings.find((x) => x.id === this.selectedBuildingId);
    const d = this.projection.districts.find((x) => x.id === this.selectedDistrictId);
    if (b) {
      const file = this.snapshot.files.find((f) => f.id === b.fileId);
      const importedBy = this.snapshot.files.filter((f) => f.imports.includes(b.path)).map((f) => f.path);
      const isPinned = this.pinnedFileId === b.fileId;
      const epCls = b.epistemicLabel === "observed" ? "badge-observed" : "badge-unknown";
      const cohortHtml = isPinned && this.lastTransition?.pinnedSummary ? `<div class="section-card">
              <h3>Cross-View Cohort Dispersion (${esc(this.lastTransition.fromViewId)} -> ${esc(this.lastTransition.toViewId)})</h3>
              <div style="font-size:12px;margin-bottom:4px;">Moved <strong>${this.lastTransition.pinnedSummary.distanceMoved}u</strong> from <em>${esc(this.lastTransition.pinnedSummary.fromDistrictLabel)}</em> to <em>${esc(this.lastTransition.pinnedSummary.toDistrictLabel)}</em>.</div>
              <div style="font-size:11.5px;color:var(--muted);">Where its ${this.lastTransition.pinnedSummary.siblingCount} previous-district siblings landed:</div>
              <ul style="margin:4px 0 0 16px;padding:0;font-size:11.5px;">
                ${this.lastTransition.pinnedSummary.cohortDispersion.map((c) => `<li>${esc(c.districtLabel)}: <strong>${c.count}</strong></li>`).join("")}
              </ul>
            </div>` : "";
      this.drawerBodyEl.innerHTML = `
        <div class="section-card">
          <h3>
            <span class="mono">${esc(b.label)}</span>
            <span class="badge ${epCls}">${esc(b.epistemicLabel)}${b.unknownReason ? ` \xB7 ${esc(b.unknownReason)}` : ""}</span>
          </h3>
          <div class="mono" style="color:var(--muted);margin-bottom:8px;word-break:break-all;">${esc(b.path)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <button type="button" class="btn ${isPinned ? "btn-active" : ""}" id="ins-pin">${isPinned ? "Unpin (P)" : "Pin Building (P)"}</button>
            <button type="button" class="btn" id="ins-focus">Center (F)</button>
          </div>
          <dl class="kv-grid">
            <dt>District</dt><dd>${esc(b.districtLabel)}</dd>
            <dt>Placement</dt><dd class="mono">${esc(b.placementKind)} (${esc(b.mappingSource)})</dd>
            <dt>Crate / Group</dt><dd class="mono">${esc(b.crateOrGroup)}</dd>
            <dt>Resource</dt><dd>${esc(b.resourceKind)} \xB7 ${esc(b.language)}${b.vaultMemberCount ? ` (${b.vaultMemberCount} collapsed files)` : ""}</dd>
            <dt>Lines</dt><dd class="mono">${b.lineCount ?? "Unknown"}</dd>
            <dt>Git History</dt><dd class="mono">${b.commitCount ?? "Unknown"} commits \xB7 ${b.lastCommitDaysAgo !== null ? `${b.lastCommitDaysAgo}d before as-of` : "Unknown"}</dd>
            <dt>Test Linkage</dt><dd class="mono">${esc(b.testLinkage)} (static; not executed pass/fail)</dd>
            <dt>Static Imports</dt><dd class="mono">${b.importCount} out \xB7 ${b.importedByCount} in</dd>
          </dl>
        </div>
        ${cohortHtml}
        <div class="section-card">
          <h3>Explain This Encoding (RFC9-3 / RFC9-26)</h3>
          <dl class="kv-grid">
            <dt>Height</dt><dd>${esc(b.explanation.heightReason)} <span class="mono" style="color:var(--muted);">(${esc(b.explanation.heightChannelId)})</span></dd>
            <dt>Color</dt><dd>${esc(b.explanation.colorReason)} <span class="mono" style="color:var(--muted);">(${esc(b.explanation.colorChannelId)})</span></dd>
            <dt>Proximity</dt><dd>${esc(b.explanation.proximityReason)}</dd>
            <dt>Silhouette</dt><dd>${esc(b.explanation.resourceKindReason)}</dd>
          </dl>
        </div>
        ${b.specCitations.length > 0 ? `<div class="section-card"><h3>Observed Spec Citations</h3><div class="mono" style="font-size:11px;">${b.specCitations.map(esc).join("<br/>")}</div></div>` : ""}
        ${file && file.imports.length > 0 ? `<div class="section-card"><h3>Static Imports (${file.imports.length})</h3><div class="link-list">${file.imports.map((p) => `<button type="button" class="link-item" data-jump="${esc(p)}">${esc(p)}</button>`).join("")}</div></div>` : ""}
        ${importedBy.length > 0 ? `<div class="section-card"><h3>Imported By (${importedBy.length})</h3><div class="link-list">${importedBy.map((p) => `<button type="button" class="link-item" data-jump="${esc(p)}">${esc(p)}</button>`).join("")}</div></div>` : ""}
      `;
      this.drawerBodyEl.querySelector("#ins-pin").addEventListener("click", () => {
        if (this.pinnedFileId === b.fileId) {
          this.pinnedFileId = null;
          this.pinnedOrigin = null;
        } else {
          this.pinnedFileId = b.fileId;
          this.pinnedOrigin = { x: b.x, z: b.z };
        }
        this.renderAll();
      });
      this.drawerBodyEl.querySelector("#ins-focus").addEventListener("click", () => this.focusBuilding(b, false));
      this.drawerBodyEl.querySelectorAll("button[data-jump]").forEach((btn) => {
        btn.addEventListener("click", () => this.handleJumpRef(btn.dataset.jump));
      });
      return;
    }
    if (d) {
      const members = this.projection.buildings.filter((x) => x.districtId === d.id);
      this.drawerBodyEl.innerHTML = `
        <div class="section-card">
          <h3>${esc(d.label)} ${d.vacantSpec ? '<span class="badge badge-unknown">? Vacant Spec</span>' : ""}</h3>
          <p style="margin:0 0 8px 0;font-size:12px;color:var(--muted);">${esc(d.placementNote)}</p>
          <dl class="kv-grid">
            <dt>District Kind</dt><dd class="mono">${esc(d.kind)}</dd>
            <dt>Parcels</dt><dd>${d.buildingCount} (${d.observedCount} Observed \xB7 ${d.unknownCount} Unknown)</dd>
            ${d.sharedContributionCount > 0 ? `<dt>Shared (RFC9-21)</dt><dd>${d.sharedContributionCount} multi-capability file(s), counted once at project scope</dd>` : ""}
          </dl>
        </div>
        <div class="section-card">
          <h3>Parcels in District (${members.length})</h3>
          <div class="link-list">
            ${members.length > 0 ? members.map(
        (m) => `<button type="button" class="link-item" data-select="${esc(m.id)}">${esc(m.path)} (${m.lineCount ?? "?"} LOC)</button>`
      ).join("") : '<div style="color:var(--muted);font-size:12px;">Zero mapped code modules \u2014 marked Unknown vacancy (RFC9-39).</div>'}
          </div>
        </div>
      `;
      this.drawerBodyEl.querySelectorAll("button[data-select]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const hit = this.projection.buildings.find((x) => x.id === btn.dataset.select);
          if (hit) this.focusBuilding(hit, true);
        });
      });
      return;
    }
    const a = this.projection.aggregates;
    const topLandmarks = [...this.projection.buildings].filter((x) => x.resourceKind === "code" && x.lineCount !== null).sort((x, y) => (y.lineCount ?? 0) - (x.lineCount ?? 0)).slice(0, 8);
    this.drawerBodyEl.innerHTML = `
      <div class="section-card">
        <h3>${esc(this.snapshot.projectName)} \xB7 Snapshot Summary</h3>
        <dl class="kv-grid">
          <dt>Revision</dt><dd class="mono">${esc(this.snapshot.evaluation.snapshotRevision)}</dd>
          <dt>As-Of Instant</dt><dd class="mono">${esc(this.snapshot.evaluation.asOfInstant)}</dd>
          <dt>Parcels</dt><dd>${a.totalBuildings} (${a.observedBuildings} Observed \xB7 ${a.unknownBuildings} Unknown)</dd>
          <dt>Vacant Specs</dt><dd>${a.vacantCapabilities} unbuilt/unmapped capabilities (RFC9-39)</dd>
          <dt>Vault Corpora</dt><dd>${a.vaultCollapsedFiles} bulk files collapsed into ${a.vaultBuildings} vaults</dd>
          <dt>Secrets (SEC-5)</dt><dd>${esc(this.projection.secretDisclosure.label)}</dd>
        </dl>
      </div>
      <div class="section-card">
        <h3>Largest Code Landmarks</h3>
        <div class="link-list">
          ${topLandmarks.map(
      (m) => `<button type="button" class="link-item" data-select="${esc(m.id)}">${esc(m.path)} \xB7 ${m.lineCount} LOC</button>`
    ).join("")}
        </div>
      </div>
      <div class="section-card">
        <h3>Quick Start Stories (file:line_number)</h3>
        <div class="link-list">
          ${this.stories.slice(0, 3).map((s) => `<button type="button" class="link-item" data-run-story="${esc(s.id ?? s.title)}">\u25B6 ${esc(s.title)}</button>`).join("")}
        </div>
      </div>
    `;
    this.drawerBodyEl.querySelectorAll("button[data-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hit = this.projection.buildings.find((x) => x.id === btn.dataset.select);
        if (hit) this.focusBuilding(hit, true);
      });
    });
    this.drawerBodyEl.querySelectorAll("button[data-run-story]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hit = this.stories.find((s) => (s.id ?? s.title) === btn.dataset.runStory);
        if (hit) this.activateStory(hit, true);
      });
    });
  }
  renderStoriesTab() {
    const presetButtons = this.stories.map((s) => {
      const active = this.activeStory?.id === s.id;
      return `<button type="button" class="btn btn-wrap ${active ? "btn-primary" : ""}" style="width:100%;" data-story-id="${esc(s.id ?? s.title)}">${active ? "\u25CF " : "\u25B6 "}${esc(s.title)}</button>`;
    }).join("");
    let activeStoryHtml = "";
    if (this.activeStory) {
      const st = this.activeStory;
      const edgeByTo = new Map(st.edges.map((e) => [e.toStep, e]));
      const stepCards = st.steps.map((step) => {
        const inEdge = edgeByTo.get(step.index);
        const isCur = this.activeStoryStepIndex === step.index;
        const unresolved = step.resolution.status !== "resolved";
        const edgeBadge = inEdge ? `<span class="badge ${inEdge.epistemicLabel === "observed" ? "badge-observed" : inEdge.epistemicLabel === "inferred" ? "badge-inferred" : "badge-error"}">${esc(inEdge.fromStep)}->${esc(inEdge.toStep)} ${esc(inEdge.basis)}</span>` : "";
        return `
            <button type="button" class="story-step-btn ${isCur ? "active" : ""} ${unresolved ? "unresolved" : ""}" data-step-idx="${step.index}">
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
                <span class="mono"><strong>${step.index}.</strong> ${esc(step.rawRef)}</span>
                ${edgeBadge}
              </div>
              ${step.symbol ? `<div class="mono" style="font-size:11px;color:var(--accent);">${esc(step.symbol)}</div>` : ""}
              ${unresolved ? `<div style="font-size:11.5px;color:var(--err-ink);"><strong>${esc(step.resolution.status)}:</strong> ${esc(step.resolution.detail)}</div>` : `<div style="font-size:11px;color:var(--muted);">${esc(step.resolution.districtLabel)}</div>`}
              ${step.note ? `<div style="font-size:11.5px;"><span class="badge badge-inferred">Inferred note</span> ${esc(step.note)}</div>` : ""}
            </button>
          `;
      }).join("");
      activeStoryHtml = `
        <div class="section-card">
          <h3>
            <span>${esc(st.title)}</span>
            <button type="button" class="btn" id="btn-clear-story">Clear</button>
          </h3>
          ${st.summary ? `<p style="margin:0 0 6px 0;font-size:12px;">${esc(st.summary)}</p>` : ""}
          ${st.revisionSkewWarning ? `<div class="badge badge-error" style="white-space:normal;margin-bottom:6px;">${esc(st.revisionSkewWarning)}</div>` : ""}
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
            <span class="badge badge-observed">${st.resolvedStepCount}/${st.steps.length} resolved</span>
            <span class="badge badge-observed">${st.observedEdgeCount} Observed imports</span>
            <span class="badge badge-inferred">${st.inferredEdgeCount} Inferred hops</span>
            ${st.unresolvedEdgeCount > 0 ? `<span class="badge badge-error">${st.unresolvedEdgeCount} Broken</span>` : ""}
          </div>
          <div style="font-size:11px;color:var(--muted);margin-bottom:8px;">${esc(st.provenance.epistemicNote)}</div>
          <div style="display:flex;flex-direction:column;gap:5px;">${stepCards}</div>
        </div>
      `;
    }
    const origin = this.mode === "live" ? `${window.location.origin}${this.basePath}` : "http://127.0.0.1:4173";
    const curlExample = `curl -s -X POST "${origin}/api/stories/shorthand?title=Agent+Trace" \\
  -H "Content-Type: text/plain" \\
  --data-binary $'core/engine/src/engine.rs:584 # Engine::commit\\ncore/engine/src/commit.rs:328 # Inner::attempt_inner'`;
    this.drawerBodyEl.innerHTML = `
      <div class="section-card">
        <h3>Verified Ontological Stories</h3>
        <div style="display:flex;flex-direction:column;gap:5px;">${presetButtons}</div>
      </div>
      ${activeStoryHtml}
      <div class="section-card">
        <h3>Emit file:line_number Story (RFC9-53 / RFC9-54)</h3>
        <input id="story-title-input" class="jump-input" style="margin-bottom:6px;" value="${esc(this.composerTitle)}" aria-label="Story title" />
        <textarea id="story-shorthand-input" class="code-area" aria-label="file:line_number shorthand steps">${esc(this.composerDraft)}</textarea>
        <div style="display:flex;gap:6px;margin-top:6px;">
          <button type="button" class="btn btn-primary" id="btn-render-story">Render Story</button>
        </div>
        <details style="margin-top:8px;">
          <summary style="cursor:pointer;font-size:11.5px;color:var(--muted);">LLM / curl endpoint example</summary>
          <pre class="mono" style="white-space:pre-wrap;font-size:10.5px;background:var(--surface);padding:6px;border-radius:4px;border:1px solid var(--border);margin:6px 0 0 0;">${esc(curlExample)}</pre>
        </details>
      </div>
    `;
    this.drawerBodyEl.querySelectorAll("button[data-story-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = this.stories.find((s) => (s.id ?? s.title) === btn.dataset.storyId);
        if (found) this.activateStory(found, true);
      });
    });
    this.drawerBodyEl.querySelector("#btn-clear-story")?.addEventListener("click", () => this.clearStory());
    this.drawerBodyEl.querySelectorAll("button[data-step-idx]").forEach((btn) => {
      btn.addEventListener("click", () => this.selectStoryStep(Number.parseInt(btn.dataset.stepIdx, 10)));
    });
    const titleInput = this.drawerBodyEl.querySelector("#story-title-input");
    const areaInput = this.drawerBodyEl.querySelector("#story-shorthand-input");
    titleInput.addEventListener("input", () => {
      this.composerTitle = titleInput.value;
    });
    areaInput.addEventListener("input", () => {
      this.composerDraft = areaInput.value;
    });
    this.drawerBodyEl.querySelector("#btn-render-story").addEventListener("click", () => {
      void this.submitShorthandStory();
    });
  }
  renderLegendTab() {
    const cards = this.projection.legend.entries.map((entry) => {
      const stops = entry.paletteStops ? `<div class="legend-mini-row" style="margin-top:6px;">${entry.paletteStops.map(
        (s) => `<span><span class="swatch ${s.label.includes("Unknown") ? "swatch-hatch" : ""}" style="background:${esc(s.color)}"></span> ${esc(s.label)}</span>`
      ).join("")}</div>` : "";
      return `
          <div class="section-card">
            <h3>${esc(entry.title)}</h3>
            <p style="margin:0 0 6px 0;font-size:12px;">${esc(entry.legendSummary)}</p>
            <dl class="kv-grid">
              <dt>Channel ID</dt><dd class="mono">${esc(entry.id)}</dd>
              <dt>Metric</dt><dd class="mono">${esc(entry.sourceMetric)}</dd>
              <dt>Unknown</dt><dd>${esc(entry.unknownBehavior)}</dd>
              <dt>Freshness</dt><dd>${esc(entry.freshnessBehavior)}</dd>
            </dl>
            ${stops}
          </div>
        `;
    }).join("");
    const bl = this.projection.aggregates.declaredDependencyBacklog;
    const backlogCard = this.projection.isHomeGeography ? `<div class="section-card">
          <h3>Declared-Dependency Adjacency Backlog (RFC9-15(b)(4))</h3>
          <dl class="kv-grid">
            <dt>Honored (arterial contact)</dt><dd class="mono">${bl.honored}</dd>
            <dt>Refresh-clearable</dt><dd class="mono">${bl.refreshClearable}</dd>
            <dt>Structurally unhonorable</dt><dd class="mono">${bl.structurallyUnhonorable}</dd>
            <dt>Unknown endpoint</dt><dd class="mono">${bl.unknown}</dd>
          </dl>
        </div>` : "";
    this.drawerBodyEl.innerHTML = `${cards}${backlogCard}`;
  }
  renderTimelapseBar() {
    if (!this.timelapseOpen || !this.timelapse || !this.timelapse.frames.length) {
      this.timelapseBarEl.style.display = "none";
      return;
    }
    const frames = this.timelapse.frames;
    const frame = frames[this.timelapseIndex] || frames[frames.length - 1];
    this.timelapseBarEl.style.display = "flex";
    const statusBadge = frame.isLatest
      ? `<span class="badge badge-observed">HEAD · ${esc(frame.snapshot.evaluation.snapshotRevision.slice(0, 7))}</span>`
      : `<span class="badge badge-inferred">Observed · Superseded by ${esc(frame.supersededBy.slice(0, 7))}</span>`;
    this.timelapseBarEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:5px;">
        <button type="button" class="btn" id="tl-prev" title="Previous day (,)">\u25C0</button>
        <button type="button" class="btn btn-primary" id="tl-play">${this.timelapsePlaying ? "Pause" : "Play"}</button>
        <button type="button" class="btn" id="tl-next" title="Next day (.)">\u25B6</button>
      </div>
      <input type="range" class="timelapse-slider" id="tl-slider" min="0" max="${frames.length - 1}" value="${this.timelapseIndex}" aria-label="Historical day keyframe" />
      <div class="timelapse-meta">
        <strong class="mono">${esc(frame.day)}</strong>
        <span class="mono">#${frame.commitNumber}/${this.timelapse.totalCommits}</span>
        <span>${frame.codeFilesCount} code · ${frame.codeLoc.toLocaleString()} LOC · ${frame.snapshot.capabilities.length} specs</span>
        ${statusBadge}
        <span class="badge badge-observed">+${this.deltaAddedIds.size} new</span>
        <span class="badge badge-inferred">\u0394${this.deltaChangedIds.size} mod</span>
        <button type="button" class="btn" id="tl-exit">Live HEAD</button>
      </div>
    `;
    this.timelapseBarEl.querySelector("#tl-prev").addEventListener("click", () => {
      this.stopTimelapsePlayback();
      this.setTimelapseFrame(this.timelapseIndex - 1, true);
    });
    this.timelapseBarEl.querySelector("#tl-next").addEventListener("click", () => {
      this.stopTimelapsePlayback();
      this.setTimelapseFrame(this.timelapseIndex + 1, true);
    });
    this.timelapseBarEl.querySelector("#tl-play").addEventListener("click", () => this.toggleTimelapsePlay());
    this.timelapseBarEl.querySelector("#tl-slider").addEventListener("input", (e) => {
      this.stopTimelapsePlayback();
      this.setTimelapseFrame(Number.parseInt(e.target.value, 10), true);
    });
    this.timelapseBarEl.querySelector("#tl-exit").addEventListener("click", () => this.toggleTimelapse());
  }
  drawCanvas() {
    if (this.surfaceMode !== "3d" || !this.renderer) return;
    this.renderer.render({
      projection: this.projection,
      camera: this.camera,
      theme: this.theme,
      linkMode: this.linkMode,
      selectedBuildingId: this.selectedBuildingId,
      hoveredBuildingId: this.hoveredBuildingId,
      selectedDistrictId: this.selectedDistrictId,
      pinnedFileId: this.pinnedFileId,
      pinnedOrigin: this.pinnedOrigin,
      deltaAddedIds: this.timelapseOpen ? this.deltaAddedIds : null,
      deltaChangedIds: this.timelapseOpen ? this.deltaChangedIds : null,
      activeStory: this.activeStory,
      activeStoryStepIndex: this.activeStoryStepIndex,
      morph: this.morph
    });
  }
  renderAll() {
    this.renderTopbar();
    this.renderContextStrip();
    this.renderTimelapseBar();
    this.stage3dEl.style.display = this.surfaceMode === "3d" ? "block" : "none";
    this.stageTableEl.style.display = this.surfaceMode === "table" ? "block" : "none";
    if (this.surfaceMode === "3d") {
      this.renderStageChrome();
      this.drawCanvas();
    } else {
      this.renderTableSurface();
    }
    this.renderDrawer();
  }
}
const mount = document.getElementById("app");
if (mount) {
  const app = new OrreryStudyApp(mount);
  void app.init();
}
