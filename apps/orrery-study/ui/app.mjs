import {
  applyDeterministicClassifier,
  applyTimelapseFrameDelta,
  buildClassifierTabularRows,
  buildSampleOntologicalOtlpTrace,
  buildSampleOntologicalPrDiff,
  buildSampleOntologicalPrLcov,
  buildScreenedCommitProvenance,
  buildTimelapseSnapshotEnvelope,
  buildTransitionFrameDisclosure,
  captureLayoutBaseline,
  captureTimelapseGridLock,
  compileOtlpTrace,
  compilePullRequestDiff,
  compileProposedWork,
  compileStory,
  computeHistoricalDiff,
  computeTimelapseMilestones,
  computeViewTransition,
  DEFAULT_MIN_CLASSIFICATION_BAR,
  evaluateClassificationCoverage,
  evaluatePersonalHighlightState,
  evaluateVis4CoverageBarUpdate,
  isDeltaTimelapseDataset,
  parseStoryShorthand,
  projectCity,
  resolveSourceCoordinate,
  revisionsMatchStrict,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  validateProposedWorkInput
} from "../../../packages/orrery-core/dist/index.js";
import {
  City3DRenderer,
  createDefaultCamera
} from "./renderer-3d.mjs";
import { highlightCodeLine } from "./syntax.mjs";
// Compile-time flag injected by apps/orrery-study/build-study.mjs via esbuild `define`
// (`true` for standalone offline Check-7-clean HTML, `false` for live loopback dist/app.js).
const SAFE_RELATIVE_BACK_HREF_RE = /^(?:\.\.\/)*[A-Za-z0-9._\/-]+(?:#[A-Za-z0-9._:~%-]+)?$/u;
function sanitizeBackHref(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(trimmed)) {
    return null;
  }
  if (!SAFE_RELATIVE_BACK_HREF_RE.test(trimmed)) return null;
  const pathPart = trimmed.split("#", 1)[0];
  if (pathPart.includes("//")) return null;
  const segments = pathPart.split("/");
  let seenNonParent = false;
  let hasConcreteSegment = false;
  let parentCount = 0;
  for (const seg of segments) {
    if (seg === "..") {
      if (seenNonParent) return null;
      parentCount += 1;
    } else {
      seenNonParent = true;
      if (seg.length > 0 && seg !== ".") hasConcreteSegment = true;
    }
  }
  if (!hasConcreteSegment || parentCount > 4) return null;
  return trimmed;
}
function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function readResponseContextVersion(res) {
  try {
    const v = res?.headers?.get?.("x-orrery-context-version");
    return v !== null && v !== undefined && String(v).trim() !== "" ? String(v).trim() : null;
  } catch {
    return null;
  }
}
function readResponseDaemonNonce(res) {
  try {
    const v = res?.headers?.get?.("x-orrery-daemon-nonce");
    return v !== null && v !== undefined && String(v).trim() !== "" ? String(v).trim() : null;
  } catch {
    return null;
  }
}
/**
 * Single shared PR coverage-provenance text formatter (`Codex R2-1 S5 / D7`, `agy R2-1 D-3`, `Claude R2-1`).
 * Never renders `"Unknown%"` and always carries explicit `gate-backed` vs `unverified / non-green` provenance (RFC9-33).
 */
function formatPrCoverageText(pct, covered, total, gateBacked, status = null) {
  if (pct !== null && pct !== undefined && Number.isFinite(pct)) {
    const prov = gateBacked ? "gate-backed" : "unverified / non-green";
    const linesStr =
      typeof covered === "number" && typeof total === "number" ? `${covered}/${total} lines · ` : "";
    return `${pct}% (${linesStr}${prov})`;
  }
  if (status === "no-executable-lines") return "no executable lines";
  return "Unknown (missing-evidence)";
}
function renderFreshnessProvenanceBadge(prov) {
  if (!prov) return "";
  if (prov.freshness === "broken") {
    return `<span class="badge badge-error">Observed \xB7 HEAD (BROKEN)</span>`;
  }
  if (prov.freshness === "stale") {
    return `<span class="badge badge-warn">Observed \xB7 HEAD (STALE)</span>`;
  }
  if (prov.freshness === "superseded") {
    return `<span class="badge badge-superseded">Observed \xB7 Superseded by ${esc((prov.supersededBy || "").slice(0, 7))}</span>`;
  }
  return `<span class="badge badge-observed">Observed \xB7 HEAD</span>`;
}
function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
class OrreryStudyApp {
  mode;
  daemonNonce = null;
  liveContextVersion = null;
  liveOverlayVersion = null;
  liveOverlayVersionNonce = null;
  liveContextGen = 0;
  appliedRefreshSeq = 0;
  prActionSeq = 0;
  refreshInFlightCount = 0;
  pendingOverlayResync = false;
  get refreshInFlight() {
    return this.refreshInFlightCount > 0;
  }
  set refreshInFlight(v) {
    this.refreshInFlightCount = v ? Math.max(1, this.refreshInFlightCount) : 0;
  }
  hasDefaultClassifier = false;
  timelapseStaleNotice = false;
  rawSnapshot = null;
  headSnapshot;
  headHomeBaseline = null;
  snapshot;
  classifierSpec = null;
  defaultClassifierSpec = null;
  minClassificationBar = DEFAULT_MIN_CLASSIFICATION_BAR;
  classificationCoverage = null;
  timelapse = null;
  timelapseOpen = false;
  timelapseIndex = 0;
  timelapsePlaying = false;
  timelapseTimer = 0;
  timelapseSpeed = 1; // 0.25x, 0.5x, 1x (default 1200ms), 2x, 4x
  timelapseCadence = "1"; // "1" | "5" | "15" | "day"
  timelapseBaselineIndex = null; // null = compare vs prev step; number = pinned Timepoint A
  timelapseDiffFocus = true; // dim unchanged buildings so diffs pop visually
  timelapseDiff = null;
  timelapseSnapCache = new Map();
  timelapseReplayCursor = null;
  timelapseUnionSnapshot = null;
  timelapseBarInitialized = false;
  tlGlobalPointerUpBound = false;
  tlPopoverVisible = false;
  tlPopoverHovered = false;
  tlScrubbing = false;
  tlPopoverHideTimer = 0;
  lastFocusTriggerEl = null;
  pendingConfirmation = null;
  crossSurfaceHighlights = [];
  personalHighlightState = null;
  tlHoverIndex = null;
  timelapseGridCache = new Map();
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
  schematicMode = false;
  instanceName = null;
  backHref = null;
  backLabel = "Orrery";
  timelapseMilestones = [];
  drawerOpen = false;
  drawerTab = "inspect";
  camera;
  homeCamera = null;
  renderer;
  selectedBuildingId = null;
  hoveredBuildingId = null;
  selectedDistrictId = null;
  selectedVehicle = null;
  hoveredVehicleId = null;
  traces = [];
  activeTrace = null;
  activeTraceSpanId = null;
  tracePlayheadMs = 0;
  tracePlaying = false;
  traceSpeed = 1;
  tracePlayRaf = 0;
  tracePlayLastTs = 0;
  tracePanelMinimized = false;
  tracePanelHeightPx = 248;
  otlpDraft = "";
  tempoUrlDraft = __ORRERY_OFFLINE_ONLY__ ? "" : "http://127.0.0.1:3200";
  tempoTraceIdDraft = "";
  prs = [];
  gitRefs = [];
  hasTargetRepo = false;
  activePr = null;
  activePrRawInput = null;
  prFocusMode = true;
  prShowArcs = true;
  prFileFilter = "all";
  prBaseRefDraft = "main";
  prHeadRefDraft = "HEAD";
  prTitleDraft = "";
  prUrlDraft = "";
  prLcovDraft = "";
  pinnedFileId = null;
  pinnedOrigin = null;
  lastTransition = null;
  stories = [];
  activeStoryInput = null;
  activeStory = null;
  activeStoryStepIndex = null;
  declaredProviders = [];
  proposals = [];
  activeProposalInput = null;
  activeProposal = null;
  selectedProposalItemId = null;
  proposalComposerDraft = JSON.stringify(
    {
      title: "Estimated: Cache & WAL Compaction",
      workState: "proposed",
      exclusivityGroup: "storage-options",
      author: "interactive-estimator",
      items: [
        {
          kind: "new-file",
          path: "core/sqlitestore/src/wal_compactor.rs",
          nearPath: "core/sqlitestore/src/db.rs",
          estimatedLines: 360,
          confidence: "medium",
          rationale: "Background WAL checkpoint coordinator (Inferred estimate).",
          estimatedImports: ["core/sqlitestore/src/db.rs"]
        },
        {
          kind: "modify-file",
          path: "core/engine/src/commit.rs",
          estimatedDeltaLines: 175,
          confidence: "high",
          rationale: "Emit compaction hints after durable commit."
        }
      ]
    },
    null,
    2
  );
  inspectedLine = 1;
  sourceCache = new Map();
  inFlightExcerpts = new Set();
  annotationsByRef = new Map();
  showAnnotations = true;
  storyOverlayMinimized = false;
  storyOverlayExpanded = false;
  storyOverlayWidth = 520;
  storyOverlayHeight = 390;
  annotatingRef = null;
  inspectSourceOpen = true;
  cameraAnimRaf = 0;
  cameraGoal = null;
  composerDraft = [
    "1. core/engine/src/engine.rs:651 # Engine::commit acquires inner lock",
    "2. core/engine/src/commit.rs:382 # Inner::attempt_inner constructs Event",
    "3. core/engine/src/journal.rs:353 # Event::digest computes SHA-256",
    "4. core/engine/src/outbox.rs:348 # forward_events publishes EventStream",
    "5. core/projection/src/projection.rs:698 # decoupled consumer (Inferred hop)"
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
  vehicleCardEl;
  flamegraphPanelEl;
  prReviewBarEl;
  cameraBarEl;
  drawerResizerEl;
  drawerEl;
  drawerTabsEl;
  drawerBodyEl;
  drawerWidthPx = 380;
  toastEl;
  timelapseBarEl;
  liveRegionEl;
  jumpInputEl;
  constructor(root) {
    this.root = root;
    const domMode = document.documentElement.dataset.orreryMode;
    this.mode = __ORRERY_OFFLINE_ONLY__
      ? "offline"
      : (domMode === "live" || window.__ORRERY_BOOTSTRAP__?.mode === "live" ? "live" : "offline");
    this.basePath = (document.documentElement.dataset.orreryBase || "").replace(/\/+$/u, "");
    this.csrfToken = "";
  }
  apiFetch(path, init = {}) {
    if (!__ORRERY_OFFLINE_ONLY__) {
      const headers = { ...(init.headers || {}) };
      if (this.csrfToken) headers["X-Orrery-Csrf"] = this.csrfToken;
      return fetch(`${this.basePath}${path}`, { credentials: "same-origin", ...init, headers });
    }
    return Promise.reject(new Error("Live daemon API unavailable in offline standalone mode."));
  }
  renderAuthBootstrapGate(errMsg = "") {
    if (!__ORRERY_OFFLINE_ONLY__) {
      this.root.innerHTML = `
      <main style="max-width:460px;margin:80px auto;padding:24px;border:1px solid var(--border,#ccc);border-radius:10px;background:var(--surface,#fff);color:var(--ink,#1b2228);font-family:system-ui,sans-serif;">
        <h2 style="margin:0 0 8px;">Owner Session Required (SEC-1 / RFC5-4)</h2>
        <p style="margin:0 0 14px;font-size:13px;color:var(--muted,#53606b);">Enter the owner-attended bootstrap token from the daemon state directory (browser-bootstrap.token) to establish an HttpOnly browser session via POST /api/auth/session.</p>
        ${errMsg ? `<p role="alert" style="color:var(--err-ink,#8f2419);font-size:12.5px;margin:0 0 10px;">${esc(errMsg)}</p>` : ""}
        <form id="auth-bootstrap-form" style="display:flex;gap:8px;">
          <label class="sr-only" for="auth-bootstrap-input">Owner bootstrap token</label>
          <input id="auth-bootstrap-input" type="password" autocomplete="off" placeholder="Bootstrap token" style="flex:1;padding:8px;" required />
          <button type="submit" id="auth-bootstrap-submit" class="btn btn-primary">Establish Session</button>
        </form>
      </main>
    `;
      this.root.querySelector("#auth-bootstrap-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const submitBtn = this.root.querySelector("#auth-bootstrap-submit");
        if (submitBtn instanceof HTMLButtonElement) {
          if (submitBtn.disabled) return;
          submitBtn.disabled = true;
          submitBtn.textContent = "Verifying...";
        }
        const tok = this.root.querySelector("#auth-bootstrap-input")?.value?.trim() || "";
        try {
          const res = await fetch(`${this.basePath}/api/auth/session`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bootstrapToken: tok })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            this.renderAuthBootstrapGate(data.error || "Invalid bootstrap token.");
            return;
          }
          this.csrfToken = data.csrfToken || "";
          await this.init();
        } catch {
          this.renderAuthBootstrapGate("Unable to reach daemon session endpoint.");
        }
      });
    }
  }
  async init() {
    if (!__ORRERY_OFFLINE_ONLY__ && this.mode === "live") {
      // RFC5-4: verify established HttpOnly browser session & fetch per-session CSRF token before reading data!
      const sessRes = await this.apiFetch("/api/auth/session");
      if (!sessRes.ok) {
        this.renderAuthBootstrapGate();
        return;
      }
      const sessData = await sessRes.json().catch(() => ({}));
      this.csrfToken = sessData.csrfToken || this.csrfToken;
      const [snapRes, storiesRes, tlRes, annRes, propRes, clsRes, authRes, healthRes, tracesRes, prsRes] = await Promise.all([
        this.apiFetch("/api/snapshot"),
        this.apiFetch("/api/stories"),
        this.apiFetch("/api/timelapse").catch(() => null),
        this.apiFetch("/api/annotations").catch(() => null),
        this.apiFetch("/api/proposals").catch(() => null),
        this.apiFetch("/api/classifier").catch(() => null),
        this.apiFetch("/api/authority").catch(() => null),
        this.apiFetch("/api/health").catch(() => null),
        this.apiFetch("/api/traces").catch(() => null),
        this.apiFetch("/api/prs").catch(() => null)
      ]);
      if (prsRes && prsRes.ok) {
        const prsPayload = await prsRes.json().catch(() => ({}));
        this.prs = Array.isArray(prsPayload?.prs) ? prsPayload.prs : [];
        this.gitRefs = Array.isArray(prsPayload?.gitRefs) ? prsPayload.gitRefs : [];
        this.hasTargetRepo = Boolean(prsPayload?.hasTargetRepo);
        if (this.gitRefs.length > 0) {
          const mainRef = this.gitRefs.find((r) => r.name === "main" || r.name === "master" || r.name === "origin/main");
          if (mainRef) this.prBaseRefDraft = mainRef.name;
          const headCandidate = this.gitRefs.find((r) => r.name !== this.prBaseRefDraft);
          if (headCandidate) this.prHeadRefDraft = headCandidate.name;
        }
        if (prsPayload?.activePr) {
          this.activePr = prsPayload.activePr;
        }
      }
      if (tracesRes && tracesRes.ok) {
        const tracesPayload = await tracesRes.json().catch(() => ({}));
        this.traces = Array.isArray(tracesPayload?.traces) ? tracesPayload.traces : [];
        if (tracesPayload?.activeTrace) {
          this.activeTrace = tracesPayload.activeTrace;
          this.activeTraceSpanId = this.activeTrace.spans?.[0]?.spanId ?? null;
          this.tracePlayheadMs = this.activeTrace.spans?.[0]?.startMs ?? 0;
        }
      }
      if (healthRes && healthRes.ok) {
        const healthPayload = await healthRes.json().catch(() => ({}));
        this.devNoAuth = Boolean(healthPayload?.devNoAuth);
        if (typeof healthPayload?.instanceName === "string" && healthPayload.instanceName.trim()) {
          this.instanceName = healthPayload.instanceName.trim();
          document.title = `${this.instanceName} — 3D Codebase City`;
        }
      }
      if (authRes && authRes.ok) {
        const authPayload = await authRes.json().catch(() => ({}));
        this.declaredProviders = Array.isArray(authPayload?.declaredProviders) ? authPayload.declaredProviders : [];
      }
      this.headSnapshot = await snapRes.json();
      this.liveContextVersion = readResponseContextVersion(snapRes);
      const initNonce = readResponseDaemonNonce(snapRes);
      if (initNonce) {
        this.daemonNonce = initNonce;
        this.liveOverlayVersionNonce = initNonce;
      }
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
      if (annRes && annRes.ok) {
        const annPayload = await annRes.json();
        for (const [k, list] of Object.entries(annPayload?.annotations || {})) {
          if (Array.isArray(list)) this.annotationsByRef.set(k, list);
        }
      }
      if (propRes && propRes.ok) {
        const propPayload = await propRes.json();
        this.proposals = (propPayload.proposals || []).map((p) => p.input);
        if (propPayload.activeProposalId) {
          this.activeProposalInput = this.proposals.find((p) => p.id === propPayload.activeProposalId) ?? null;
        }
      }
      if (clsRes && clsRes.ok) {
        const clsPayload = await clsRes.json();
        this.minClassificationBar = clsPayload.minClassificationBar ?? DEFAULT_MIN_CLASSIFICATION_BAR;
        this.classifierSpec = clsPayload.classifier ?? null;
        this.defaultClassifierSpec = clsPayload.hasDefaultClassifier === false ? null : (clsPayload.classifier ?? null);
        this.hasDefaultClassifier =
          typeof clsPayload.hasDefaultClassifier === "boolean"
            ? clsPayload.hasDefaultClassifier
            : Boolean(clsPayload.classifier);
        this.classificationCoverage = clsPayload.coverage ?? evaluateClassificationCoverage(this.headSnapshot, this.minClassificationBar);
      } else {
        this.classificationCoverage = evaluateClassificationCoverage(this.headSnapshot, this.minClassificationBar);
      }
      // Check X-Orrery-Context-Version across ALL sibling responses (including annotations & 404 timelapse; `agy R2-2 M2`, `Codex R2-2 D4`).
      const siblingVers = [tlRes, clsRes, storiesRes, propRes, prsRes, tracesRes, annRes]
        .filter((r) => r && (r.ok || r.status === 404))
        .map((r) => readResponseContextVersion(r))
        .filter((v) => v !== null);
      if (this.liveContextVersion !== null && siblingVers.some((v) => v !== this.liveContextVersion)) {
        this._needsPostInitReconcile = true;
      }
    } else {
      let boot = window.__ORRERY_BOOTSTRAP__;
      if (!boot) {
        const el = document.getElementById("orrery-bootstrap");
        if (el?.textContent) {
          if (el.dataset.encoding === "gzip-base64") {
            if (typeof DecompressionStream === "undefined") {
              throw new Error("Offline gzip bootstrap requires browser DecompressionStream support.");
            }
            const bin = atob(el.textContent.trim());
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
            const ds = new DecompressionStream("gzip");
            const stream = new Blob([bytes]).stream().pipeThrough(ds);
            const jsonText = await new Response(stream).text();
            boot = JSON.parse(jsonText);
          } else {
            boot = JSON.parse(el.textContent);
          }
        }
      }
      if (!boot?.snapshot && !boot?.rawSnapshot) throw new Error("Missing offline snapshot bootstrap");
      this.classifierSpec = boot.classifierSpec ?? null;
      this.defaultClassifierSpec = boot.classifierSpec ?? null;
      this.hasDefaultClassifier = Boolean(boot.classifierSpec);
      this.minClassificationBar = boot.minClassificationBar ?? DEFAULT_MIN_CLASSIFICATION_BAR;
      this.rawSnapshot = boot.rawSnapshot ?? boot.snapshot;
      this.headSnapshot = boot.snapshot ?? (
        this.classifierSpec
          ? applyDeterministicClassifier(this.rawSnapshot, this.classifierSpec, {
              minBar: this.minClassificationBar,
              enforceBar: false,
            }).snapshot
          : this.rawSnapshot
      );
      this.snapshot = this.headSnapshot;
      this.classificationCoverage = evaluateClassificationCoverage(
        this.headSnapshot,
        this.minClassificationBar,
        this.classifierSpec ? { id: this.classifierSpec.id, kind: this.classifierSpec.kind, digest: null } : void 0
      );
      this.stories = [...boot.presets ?? []];
      this.proposals = [...boot.presetProposals ?? []];
      if (boot.timelapse) {
        this.timelapse = boot.timelapse;
        this.timelapseIndex = Math.max(0, (this.timelapse?.frames?.length ?? 1) - 1);
      }
      if (boot.sourceExcerpts) {
        const headRev = this.headSnapshot.evaluation.snapshotRevision;
        const projId = this.headSnapshot.projectId || "";
        for (const [key, excerpt] of Object.entries(boot.sourceExcerpts)) {
          this.sourceCache.set(`${projId}@${headRev}:${key}:`, { status: "ok", excerpt });
        }
      }
      this.backHref = sanitizeBackHref(boot.backHref);
      if (typeof boot.backLabel === "string" && boot.backLabel.trim()) {
        this.backLabel = boot.backLabel.trim();
      }
    }
    this.seedRepoAwareDrafts();
    this.headHomeBaseline = captureLayoutBaseline(
      projectCity(this.headSnapshot, { viewId: "home-capability", includeDocs: true, includeVaults: true, includeTests: false })
    );
    this.recomputeTimelapseMilestones();
    this.buildShellDom();
    this.recomputeProjection(false);
    this.camera = createDefaultCamera(this.projection, "iso");
    this.homeCamera = { ...this.camera };
    this.renderer = new City3DRenderer(this.canvasEl);
    this.bindCanvasEvents();
    this.bindKeyboardEvents();
    if (!__ORRERY_OFFLINE_ONLY__ && this.mode === "live") {
      this.connectSse();
      if (this._needsPostInitReconcile) {
        this._needsPostInitReconcile = false;
        void this.refreshLiveContext({ source: "init-reconcile" });
      }
    }
    window.__ORRERY_DEBUG__ = {
      getState: () => {
        const samplePaths =
          this.snapshot?.projectId === "ontological"
            ? [
                "core/engine/src/commit.rs",
                "core/engine/src/engine.rs",
                "core/engine/src/load.rs",
                "core/projection/src/projection.rs"
              ]
            : this.projection.buildings.slice(0, 4).map((x) => x.path);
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
          timelapseCommitNumber: this.timelapseOpen && this.timelapse ? this.timelapse.frames[this.timelapseIndex]?.commitNumber ?? null : null,
          timelapseTotalFrames: this.timelapse?.frames?.length ?? 0,
          timelapseSpeed: this.timelapseSpeed,
          timelapseCadence: this.timelapseCadence,
          timelapseBaselineIndex: this.timelapseBaselineIndex,
          timelapseDiffStats: this.timelapseOpen ? this.timelapseDiff?.stats ?? null : null,
          timelapsePopoverVisible: this.tlPopoverVisible,
          totalBuildings: this.projection.buildings.length,
          districtCount: this.projection.districts.length,
          selectedPath: sel?.path ?? null,
          pinnedPath: pin?.path ?? null,
          activeStoryTitle: this.activeStory?.title ?? null,
          activeStoryStepIndex: this.activeStoryStepIndex,
          activeStoryResolved: this.activeStory?.resolvedStepCount ?? 0,
          activeStoryUnresolved: this.activeStory?.unresolvedStepCount ?? 0,
          storyOverlayVisible: this.activeStory !== null && !this.storyOverlayMinimized,
          activeTraceId: this.activeTrace?.id ?? null,
          activeTraceSpanCount: this.activeTrace?.spanCount ?? 0,
          activeTraceSpanId: this.activeTraceSpanId ?? null,
          flamegraphVisible: Boolean(this.activeTrace && !this.tracePanelMinimized),
          activePrId: this.activePr?.id ?? null,
          activePrFileCount: this.activePr?.summary?.totalChangedFiles ?? 0,
          activePrStaticTestedPct: this.activePr?.summary?.staticTestedFilePct ?? null,
          activePrExecutedDiffCoveragePct: this.activePr?.summary?.executedDiffCoveragePct ?? null,
          activePrBlastCallerCount: this.activePr?.summary?.impactedCallerCount ?? 0,
          activeProposalTitle: this.activeProposal?.title ?? null,
          activeProposalHollowCount: this.activeProposal?.summaryStats?.placedHollowBuildings ?? 0,
          activeProposalWireframeDistricts: this.activeProposal?.wireframeDistricts?.length ?? 0,
          bounds: this.projection.bounds,
          roadCount: this.projection.roads.length,
          minClassificationBar: this.minClassificationBar,
          classificationCoverage: this.classificationCoverage,
          showAnnotations: this.showAnnotations,
          annotationCount: [...this.annotationsByRef.values()].reduce((acc, list) => acc + list.length, 0),
          sourceCacheSize: this.sourceCache.size,
          projectionDigest: this.projection.projectionDigest,
          pendingConfirmation: this.pendingConfirmation ? { ...this.pendingConfirmation } : null,
          personalHighlightCount: this.personalHighlightState?.highlightedBuildingIds?.length ?? 0,
          drawerOpen: this.drawerOpen,
          drawerTab: this.drawerTab,
          instanceName: this.instanceName ?? `orrery-${this.snapshot.projectId}`,
          backHref: this.backHref,
          backLabel: this.backLabel,
          schematicMode: this.schematicMode,
          isWebGL: Boolean(this.renderer?.isWebGL),
          livingCues: this.renderer?.getLivingCues?.() ?? null,
          milestoneCount: this.timelapseMilestones.length,
          sampleCoords
        };
      },
      applyCrossSurfaceHighlights: (hl) => this.applyCrossSurfaceHighlights(hl),
      setPendingConfirmation: (conf) => {
        this.pendingConfirmation = conf;
        this.renderContextStrip();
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
              <canvas id="city-canvas" role="img" aria-label="Orrery 3D codebase city"></canvas>
              <div class="stage-top-left" id="pin-overlay"></div>
              <div class="camera-bar" id="camera-bar"></div>
              <div class="stage-bottom-left" id="legend-mini"></div>
              <div class="story-transport" id="story-transport" style="display:none;"></div>
              <div class="vehicle-inspector-card" id="vehicle-card" style="display:none;" role="region" aria-label="Selected vehicle details"></div>
              <div class="flamegraph-panel" id="flamegraph-panel" style="display:none;" role="region" aria-label="OpenTelemetry trace flamegraph"></div>
              <div class="pr-review-bar" id="pr-review-bar" style="display:none;" role="region" aria-label="Pull request review bar"></div>
            </div>
            <div class="table-stage" id="stage-table" style="display:none;"></div>
            <div class="toast" id="toast" style="display:none;" role="status"></div>
          </main>
          <div class="drawer-resizer collapsed" id="drawer-resizer" role="separator" aria-orientation="vertical" aria-label="Drag to resize side panel" title="Drag to resize panel (double-click to reset)" tabindex="0"></div>
          <aside class="drawer collapsed" id="drawer" aria-label="Inspector and stories">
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
    this.vehicleCardEl = this.root.querySelector("#vehicle-card");
    this.flamegraphPanelEl = this.root.querySelector("#flamegraph-panel");
    this.prReviewBarEl = this.root.querySelector("#pr-review-bar");
    this.drawerResizerEl = this.root.querySelector("#drawer-resizer");
    this.drawerEl = this.root.querySelector("#drawer");
    this.drawerTabsEl = this.root.querySelector("#drawer-tabs");
    this.drawerBodyEl = this.root.querySelector("#drawer-body");
    this.bindDrawerResizer();
    this.toastEl = this.root.querySelector("#toast");
    this.toastEl.addEventListener("mouseenter", () => {
      window.clearTimeout(this.toastTimer);
    });
    this.toastEl.addEventListener("mouseleave", () => {
      if (this.toastEl.style.display !== "none") {
        window.clearTimeout(this.toastTimer);
        this.toastTimer = window.setTimeout(() => {
          this.toastEl.style.display = "none";
        }, 1800);
      }
    });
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
    }, 4800);
  }
  clearTimelapseCaches() {
    this.timelapseSnapCache.clear();
    this.timelapseReplayCursor = null;
    this.timelapseUnionSnapshot = null;
    this.timelapseGridCache.clear();
  }
  reconstructTimelapseSnapshot(idx) {
    if (!this.timelapse || !this.timelapse.frames?.length) return this.headSnapshot;
    const clamped = Math.max(0, Math.min(this.timelapse.frames.length - 1, idx));
    const frame = this.timelapse.frames[clamped];
    // Use HEAD shortcut ONLY when frame identity actually matches current headSnapshot (`Codex R2-2 D1`)!
    const headRev =
      this.headSnapshot?.evaluation?.snapshotFullSha || this.headSnapshot?.evaluation?.snapshotRevision || "";
    const frameRev = frame?.sha || frame?.shortSha || "";
    if (frame.isLatest && headRev && frameRev && revisionsMatchStrict(headRev, frameRev)) {
      return this.headSnapshot;
    }
    if (this.timelapseSnapCache.has(clamped)) return this.timelapseSnapCache.get(clamped);

    let snap;
    if (isDeltaTimelapseDataset(this.timelapse)) {
      // Fast incremental cursor replay using canonical core `applyTimelapseFrameDelta` (`Codex R2-2 S-frame`).
      let cursor = this.timelapseReplayCursor;
      if (!cursor || cursor.idx > clamped) {
        cursor = { idx: -1, caps: new Map(), files: new Map() };
      }
      for (let i = cursor.idx + 1; i <= clamped; i += 1) {
        applyTimelapseFrameDelta(cursor.caps, cursor.files, this.timelapse.frames[i]);
        cursor.idx = i;
      }
      this.timelapseReplayCursor = cursor;
      const rawSnap = buildTimelapseSnapshotEnvelope(
        this.timelapse,
        frame,
        clamped,
        cursor.caps.values(),
        cursor.files.values(),
      );
      snap = this.classifierSpec
        ? applyDeterministicClassifier(rawSnap, this.classifierSpec, { minBar: this.minClassificationBar, enforceBar: false }).snapshot
        : rawSnap;
    } else {
      snap = frame.snapshot;
    }
    // Keep cache bounded (~64 snapshots) so scrubbing stays instant without growing memory.
    if (this.timelapseSnapCache.size > 64) {
      const oldestKey = this.timelapseSnapCache.keys().next().value;
      this.timelapseSnapCache.delete(oldestKey);
    }
    this.timelapseSnapCache.set(clamped, snap);
    return snap;
  }
  getTimelapseUnionSnapshot() {
    if (this.timelapseUnionSnapshot) return this.timelapseUnionSnapshot;
    if (!this.timelapse || !this.timelapse.frames?.length) return this.headSnapshot;
    if (!isDeltaTimelapseDataset(this.timelapse)) return null;
    const capById = new Map();
    const fileById = new Map();
    for (const f of this.timelapse.frames) {
      if (f.capsUpsert) {
        for (const cap of f.capsUpsert) capById.set(cap.id, cap);
      }
      if (f.upserts) {
        for (const patch of f.upserts) {
          const prev = fileById.get(patch.id);
          const merged = prev ? { ...prev, ...patch } : { ...patch };
          if (merged.declaredPlacements === null) delete merged.declaredPlacements;
          fileById.set(patch.id, merged);
        }
      }
    }
    // Overlay latest headSnapshot so all HEAD metadata & classifier labels match identically.
    for (const cap of this.headSnapshot.capabilities) capById.set(cap.id, cap);
    const headEpoch = this.timelapse.frames[this.timelapse.frames.length - 1]?.epoch ?? 0;
    const mergedFiles = [...fileById.values()].map((f) => ({
      ...f,
      lastCommitDaysAgo: f.lastEpoch !== null && f.lastEpoch !== void 0
        ? Math.max(0, Math.round((headEpoch - f.lastEpoch) / 86400))
        : null
    }));
    const rawUnion = {
      ...this.headSnapshot,
      capabilities: [...capById.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      files: mergedFiles.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    };
    const classifiedUnion = this.classifierSpec
      ? applyDeterministicClassifier(rawUnion, this.classifierSpec, { minBar: this.minClassificationBar, enforceBar: false }).snapshot
      : rawUnion;
    // Also merge exact headSnapshot files (e.g. test files if tests toggled on).
    const finalFileMap = new Map(classifiedUnion.files.map((f) => [f.id, f]));
    for (const hf of this.headSnapshot.files) finalFileMap.set(hf.id, hf);
    this.timelapseUnionSnapshot = {
      ...classifiedUnion,
      files: [...finalFileMap.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    };
    return this.timelapseUnionSnapshot;
  }
  getTimelapseFixedGrid() {
    if (!this.timelapse || !this.timelapse.frames?.length) return void 0;
    const key = `${this.viewId}:${this.lensId}:${this.includeDocs}:${this.includeTests}:${this.includeVaults}`;
    if (this.timelapseGridCache.has(key)) return this.timelapseGridCache.get(key);
    let sampleSnapshots;
    if (isDeltaTimelapseDataset(this.timelapse)) {
      if (this.viewId === "home-capability" || this.viewId === "directory-anatomy") {
        sampleSnapshots = [this.getTimelapseUnionSnapshot()];
      } else {
        // REQ-013: include union snapshot + day-end + peak-file-count + peak-LOC intra-day commits so analytical grid lock covers intra-day spikes!
        const peakFilesByDay = new Map();
        const peakLocByDay = new Map();
        for (const f of this.timelapse.frames) {
          const curF = peakFilesByDay.get(f.day);
          if (!curF || (f.codeFilesCount ?? 0) > (curF.codeFilesCount ?? 0)) peakFilesByDay.set(f.day, f);
          const curL = peakLocByDay.get(f.day);
          if (!curL || (f.codeLoc ?? 0) > (curL.codeLoc ?? 0)) peakLocByDay.set(f.day, f);
        }
        const sampleIdxSet = new Set();
        for (const f of this.timelapse.frames) {
          if (f.isDayEnd || f.isLatest) sampleIdxSet.add(f.frameIndex);
        }
        for (const f of peakFilesByDay.values()) sampleIdxSet.add(f.frameIndex);
        for (const f of peakLocByDay.values()) sampleIdxSet.add(f.frameIndex);
        const sampleIdxs = [...sampleIdxSet].sort((a, b) => a - b);
        sampleSnapshots = [
          this.getTimelapseUnionSnapshot(),
          ...sampleIdxs.map((i) => this.reconstructTimelapseSnapshot(i)),
        ];
      }
    } else {
      sampleSnapshots = this.timelapse.frames.map((f) => (f.isLatest ? this.headSnapshot : f.snapshot));
    }
    const lock = captureTimelapseGridLock(sampleSnapshots, {
      viewId: this.viewId,
      lensId: this.lensId,
      includeDocs: this.includeDocs,
      includeTests: this.includeTests,
      includeVaults: this.includeVaults
    });
    this.timelapseGridCache.set(key, lock);
    return lock;
  }
  getTimelapseDayIndices() {
    if (!this.timelapse?.frames?.length) return [];
    const list = [];
    for (let i = 0; i < this.timelapse.frames.length; i += 1) {
      const f = this.timelapse.frames[i];
      if (f.isDayEnd || f.isLatest || !isDeltaTimelapseDataset(this.timelapse)) {
        list.push(i);
      }
    }
    return list;
  }
  getNextTimelapseIndex(fromIdx, dir = 1) {
    if (!this.timelapse?.frames?.length) return 0;
    const maxIdx = this.timelapse.frames.length - 1;
    if (this.timelapseCadence === "milestones") {
      const mIndices = this.timelapseMilestones.map((m) => m.index);
      if (mIndices.length === 0) return Math.max(0, Math.min(maxIdx, fromIdx + dir));
      if (dir > 0) {
        const next = mIndices.find((i) => i > fromIdx);
        return next !== void 0 ? next : maxIdx;
      }
      for (let k = mIndices.length - 1; k >= 0; k -= 1) {
        if (mIndices[k] < fromIdx) return mIndices[k];
      }
      return mIndices[0] ?? 0;
    }
    if (this.timelapseCadence === "day") {
      const days = this.getTimelapseDayIndices();
      if (dir > 0) {
        const next = days.find((i) => i > fromIdx);
        return next !== void 0 ? next : maxIdx;
      }
      for (let k = days.length - 1; k >= 0; k -= 1) {
        if (days[k] < fromIdx) return days[k];
      }
      return days[0] ?? 0;
    }
    const step = Math.max(1, Number.parseInt(this.timelapseCadence, 10) || 1);
    return Math.max(0, Math.min(maxIdx, fromIdx + dir * step));
  }
  getTimelapseStepDelayMs() {
    // 1x = 1200ms (calm, readable); 0.25x = 3600ms; 0.5x = 2000ms; 2x = 600ms; 4x = 250ms.
    const table = { 0.25: 3600, 0.5: 2000, 1: 1200, 2: 600, 4: 250 };
    const base = table[this.timelapseSpeed] ?? 1200;
    return prefersReducedMotion() ? Math.max(base, 1200) : base;
  }
  restoreFocusToTrigger() {
    if (this.lastFocusTriggerEl && typeof this.lastFocusTriggerEl.focus === "function" && document.contains(this.lastFocusTriggerEl)) {
      this.lastFocusTriggerEl.focus();
    }
    this.lastFocusTriggerEl = null;
  }
  applyCrossSurfaceHighlights(highlights) {
    // RFC6-3 / RFC9-51: strictly non-truth-bearing personal interaction highlight synchronized across surfaces.
    this.crossSurfaceHighlights = Array.isArray(highlights) ? highlights : [];
    if (this.projection) {
      this.personalHighlightState = evaluatePersonalHighlightState(this.projection, {
        selectedEntityIds: [this.selectedBuildingId, this.selectedDistrictId].filter(Boolean),
        searchQuery: this.tableFilter,
        crossSurfaceHighlights: this.crossSurfaceHighlights,
      });
    }
    this.renderAll();
  }
  computeTimelapseDiff() {
    if (!this.timelapseOpen || !this.timelapse?.frames?.length || !this.projection) {
      this.timelapseDiff = null;
      this.deltaAddedIds = new Set();
      this.deltaChangedIds = new Set();
      return;
    }
    const curIdx = this.timelapseIndex;
    const pinnedBase = this.timelapseBaselineIndex;
    const baseIdx = pinnedBase !== null
      ? pinnedBase
      : curIdx > 0 ? this.getNextTimelapseIndex(curIdx, -1) : null;
    const curFrame = this.timelapse.frames[curIdx];
    const baseFrame = baseIdx !== null ? this.timelapse.frames[baseIdx] : null;

    let baseProj = null;
    if (baseIdx !== null && baseIdx !== curIdx) {
      const baseSnap = this.reconstructTimelapseSnapshot(baseIdx);
      const fixedGrid = this.getTimelapseFixedGrid();
      baseProj = projectCity(baseSnap, {
        viewId: this.viewId,
        lensId: this.lensId,
        includeDocs: this.includeDocs,
        includeTests: this.includeTests,
        includeVaults: this.includeVaults,
        fixedGrid
      });
    } else if (baseIdx === curIdx) {
      baseProj = this.projection;
    }

    const coreDiff = computeHistoricalDiff(baseProj, this.projection, {
      baseCommitNumber: baseFrame?.commitNumber ?? null,
      targetCommitNumber: curFrame?.commitNumber ?? null,
      supersededBy: curFrame?.isLatest ? null : (curFrame?.supersededBy ?? this.timelapse.headRevision ?? null),
    });
    const byFileId = new Map(Object.entries(coreDiff.byFileId));
    const deletedBuildings = coreDiff.deletedBuildings.map((old) => ({ ...old, prevLoc: old.lineCount }));
    this.deltaAddedIds = new Set(coreDiff.entries.filter((e) => e.kind === "added").map((e) => e.fileId));
    this.deltaChangedIds = new Set(coreDiff.entries.filter((e) => e.kind !== "added" && e.kind !== "deleted").map((e) => e.fileId));
    const hasAnyDiff = coreDiff.entries.length > 0;
    this.timelapseDiff = {
      focusMode: this.timelapseDiffFocus && hasAnyDiff && baseIdx !== curIdx,
      baseIdx,
      targetIdx: curIdx,
      byFileId,
      deletedBuildings,
      tabularRows: coreDiff.tabularRows,
      visualAntiConflation: coreDiff.visualAntiConflation,
      stats: coreDiff.stats,
      provenanceTarget: curFrame
        ? buildScreenedCommitProvenance(curFrame, {
            repoWebUrl: this.timelapse.repoWebUrl ?? null,
            compareBaseSha: baseFrame?.sha ?? null,
            headRevision: this.timelapse.headRevision ?? null,
            latestFreshness: this.headSnapshot?.evaluation?.freshness,
          })
        : null,
    };
  }
  recomputeProjection(animate, label) {
    const prev = this.projection;
    const fixedGrid = this.timelapseOpen ? this.getTimelapseFixedGrid() : void 0;
    const next = projectCity(this.snapshot, {
      viewId: this.viewId,
      lensId: this.lensId,
      includeDocs: this.includeDocs,
      includeTests: this.includeTests,
      includeVaults: this.includeVaults,
      fixedGrid
    });
    // REQ-014 S1 (RFC9-48): automatically cancel any pending governed-write confirmation when evaluation or layout version changes!
    if (this.pendingConfirmation) {
      const nextEvalId = `${next.evaluation.snapshotRevision}@${next.evaluation.asOfInstant}`;
      const nextLayoutVer = next.layoutVersion ?? "v1";
      if (
        this.pendingConfirmation.evaluationId !== nextEvalId ||
        this.pendingConfirmation.layoutVersion !== nextLayoutVer
      ) {
        const cancelledLabel = this.pendingConfirmation.label;
        this.pendingConfirmation = null;
        this.announce(`Cancelled pending confirmation (${cancelledLabel}) because evaluation or layout version changed.`);
      }
    }
    this.personalHighlightState = evaluatePersonalHighlightState(next, {
      selectedEntityIds: [this.selectedBuildingId, this.selectedDistrictId].filter(Boolean),
      searchQuery: this.tableFilter,
      crossSurfaceHighlights: this.crossSurfaceHighlights,
    });
    const viewChanged = this.viewId !== prev?.viewId;
    const lensChanged = this.lensId !== prev?.lensId;
    if (prev && animate && (viewChanged || lensChanged || prev.evaluation.snapshotRevision !== next.evaluation.snapshotRevision)) {
      if (viewChanged) {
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
        // RFC9-38 / RFC9-50: every interpolated transition frame carries a canonical non-truth disclosure label!
        const transLabel = this.timelapseOpen && this.timelapse?.frames?.length
          ? buildTransitionFrameDisclosure(
              this.timelapseDiff?.stats?.baseCommit ?? this.timelapseIndex,
              this.timelapse.frames[this.timelapseIndex]?.commitNumber ?? this.timelapseIndex + 1,
              false,
            ).label
          : `${label || `${prev.viewId} -> ${next.viewId}`} (transition — not a truth claim; RFC9-38)`;
        this.startMorph(fromPositions, transLabel, true);
      } else {
        this.morph = null;
      }
    } else if (prev && this.viewId === prev.viewId) {
      this.morph = null;
    }
    this.projection = next;
    if (this.timelapseOpen) {
      this.computeTimelapseDiff();
    } else {
      this.timelapseDiff = null;
    }
    if (this.activeStoryInput !== null) {
      this.activeStory = compileStory(this.snapshot, this.projection, this.activeStoryInput);
    } else {
      this.activeStory = null;
    }
    if (this.activeProposalInput !== null) {
      this.activeProposal = compileProposedWork(this.snapshot, this.projection, this.activeProposalInput);
    } else {
      this.activeProposal = null;
    }
    if (this.activePrRawInput !== null) {
      this.activePr = compilePullRequestDiff(this.snapshot, this.projection, this.activePrRawInput, {
        classifier: this.classifierSpec ?? null
      });
    } else if (this.activePr && this.mode === "live" && viewChanged) {
      void this.refreshActivePrFromServer();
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
    const frame = this.timelapse.frames[clamped];
    this.timelapseIndex = clamped;
    this.snapshot = this.reconstructTimelapseSnapshot(clamped);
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
      this.timelapseBaselineIndex = null;
      this.timelapseDiff = null;
      this.deltaAddedIds = new Set();
      this.deltaChangedIds = new Set();
      this.tlPopoverVisible = false;
      this.snapshot = this.headSnapshot;
      this.recomputeProjection(true, "Return to Live HEAD");
      this.renderAll();
      return;
    }
    this.timelapseOpen = true;
    this.timelapseBaselineIndex = null;
    this.setTimelapseFrame(0, false);
  }
  startTimelapseInterval() {
    window.clearInterval(this.timelapseTimer);
    this.timelapseTimer = window.setInterval(() => {
      if (!this.timelapse || !Array.isArray(this.timelapse.frames) || this.timelapseIndex >= this.timelapse.frames.length - 1) {
        this.stopTimelapsePlayback();
        this.renderTimelapseBar();
        return;
      }
      const nextIdx = this.getNextTimelapseIndex(this.timelapseIndex, 1);
      if (nextIdx === this.timelapseIndex) {
        this.stopTimelapsePlayback();
        this.renderTimelapseBar();
        return;
      }
      this.setTimelapseFrame(nextIdx, true);
    }, this.getTimelapseStepDelayMs());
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
    this.startTimelapseInterval();
  }
  startMorph(fromPositions, label, showRibbon = false) {
    window.cancelAnimationFrame(this.morphRaf);
    let start = performance.now();
    const duration = showRibbon ? 360 : 260;
    const step = (now) => {
      if (now < start) start = now;
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      this.morph = progress < 1 ? { fromPositions, progress, label, showRibbon } : null;
      this.drawCanvas();
      if (progress < 1) {
        this.morphRaf = window.requestAnimationFrame(step);
      }
    };
    this.morph = { fromPositions, progress: 0, label, showRibbon };
    this.morphRaf = window.requestAnimationFrame(step);
  }
  cancelCameraAnim() {
    if (this.cameraAnimRaf) {
      window.cancelAnimationFrame(this.cameraAnimRaf);
      this.cameraAnimRaf = 0;
    }
    this.cameraGoal = null;
  }
  animateCameraTo(next, durationMs = 220) {
    const base = this.cameraGoal ?? this.camera;
    this.cancelCameraAnim();
    const goal = {
      targetX: next.targetX ?? base.targetX,
      targetZ: next.targetZ ?? base.targetZ,
      zoom: next.zoom ?? base.zoom,
      yaw: next.yaw ?? base.yaw,
      pitch: next.pitch ?? base.pitch,
      mode: next.mode ?? base.mode
    };
    this.camera.mode = goal.mode;
    if (prefersReducedMotion() || this.surfaceMode !== "3d" || durationMs <= 0) {
      this.camera = { ...goal };
      this.cameraGoal = null;
      this.drawCanvas();
      return;
    }
    const from = { ...this.camera };
    const TAU = Math.PI * 2;
    let dYaw = (goal.yaw - from.yaw) % TAU;
    if (dYaw > Math.PI) dYaw -= TAU;
    if (dYaw < -Math.PI) dYaw += TAU;
    const dist =
      Math.hypot(goal.targetX - from.targetX, goal.targetZ - from.targetZ) +
      Math.abs(goal.zoom - from.zoom) +
      Math.abs(dYaw) * 10 +
      Math.abs(goal.pitch - from.pitch) * 10;
    if (dist < 0.02) {
      this.camera = { ...goal };
      this.cameraGoal = null;
      this.drawCanvas();
      return;
    }
    this.cameraGoal = { ...goal };
    let start = performance.now();
    const tick = (now) => {
      if (now < start) start = now;
      const t = Math.max(0, Math.min(1, (now - start) / durationMs));
      const ease = 1 - (1 - t) ** 3;
      this.camera.targetX = from.targetX + (goal.targetX - from.targetX) * ease;
      this.camera.targetZ = from.targetZ + (goal.targetZ - from.targetZ) * ease;
      this.camera.zoom = from.zoom + (goal.zoom - from.zoom) * ease;
      this.camera.yaw = from.yaw + dYaw * ease;
      this.camera.pitch = from.pitch + (goal.pitch - from.pitch) * ease;
      this.drawCanvas();
      if (t < 1) {
        this.cameraAnimRaf = window.requestAnimationFrame(tick);
      } else {
        this.camera = { ...goal };
        this.cameraAnimRaf = 0;
        this.cameraGoal = null;
        this.drawCanvas();
      }
    };
    this.cameraAnimRaf = window.requestAnimationFrame(tick);
  }
  switchView(nextView, nextLens) {
    const leavingHome = this.viewId === "home-capability" && nextView !== "home-capability";
    if (leavingHome) {
      this.homeCamera = { ...this.camera };
    }
    const prevView = this.viewId;
    const prevLens = this.lensId;
    this.viewId = nextView;
    if (nextLens !== void 0) this.lensId = nextLens;
    const clusteringChanged = prevView !== nextView;
    const lensChanged = prevLens !== this.lensId;
    if (clusteringChanged) this.selectedVehicle = null;
    this.recomputeProjection(
      clusteringChanged || lensChanged,
      clusteringChanged ? `${prevView} -> ${nextView}` : `Metric: ${this.lensId}`
    );
    if (nextView === "home-capability" && clusteringChanged && this.homeCamera) {
      this.pinnedOrigin = null;
      this.animateCameraTo(this.homeCamera, 240);
    } else if (clusteringChanged) {
      const freshCam = createDefaultCamera(this.projection, this.camera.mode);
      this.animateCameraTo({ targetX: freshCam.targetX, targetZ: freshCam.targetZ, zoom: freshCam.zoom }, 240);
    }
    this.announce(
      this.projection.isHomeGeography
        ? `Home Geography (${this.lensId} metric; coordinates preserved). ${this.projection.buildings.length} parcels.`
        : `${this.projection.viewTitle}. ${clusteringChanged ? "Re-clustered layout — press H for Home." : "Metric updated in place."}`
    );
    this.renderAll();
  }
  focusBuilding(building, openInspector = true) {
    this.selectedBuildingId = building.id;
    this.selectedDistrictId = null;
    if (openInspector) {
      this.drawerOpen = true;
      if (this.drawerTab === "legend") this.drawerTab = "inspect";
    }
    this.renderAll();
    this.animateCameraTo({
      targetX: building.x + building.width * 0.5,
      targetZ: building.z + building.depth * 0.5,
      zoom: Math.max(this.camera.zoom, 13.5)
    }, 220);
  }
  refKeyFor(path, line) {
    return `${path}:${line && line > 0 ? line : 1}`;
  }
  snapshotRevIdentity(snap = this.snapshot) {
    return snap?.evaluation?.snapshotFullSha || snap?.evaluation?.snapshotRevision || "";
  }
  captureOpContext() {
    return {
      projectId: this.headSnapshot?.projectId || this.snapshot?.projectId || "",
      contextGen: this.liveContextGen,
      revIdentity: this.snapshotRevIdentity(this.snapshot),
    };
  }
  isSameProjectOp(op) {
    return (this.headSnapshot?.projectId || this.snapshot?.projectId || "") === op.projectId;
  }
  isExactOpContext(op) {
    return (
      this.isSameProjectOp(op) &&
      this.liveContextGen === op.contextGen &&
      this.snapshotRevIdentity(this.snapshot) === op.revIdentity
    );
  }
  /**
   * Single shared reply guard for delayed live requests (`Claude Simpl #4`, `Codex D2`):
   * - Refuses applying state mutations whenever project, revision, or `liveContextGen` drifted (or `extraStillCurrent` is false).
   * - Reports request errors whenever the user is still viewing the same project (so a concurrent same-project background refresh
   *   never silently swallows a validation/network error toast, while foreign-project errors stay suppressed).
   */
  applyLiveRequestReply(op, { ok, errorMessage, onSuccess, onError, extraStillCurrent = true }) {
    if (!ok) {
      if (!this.isSameProjectOp(op)) return false;
      if (onError) onError(errorMessage);
      else if (errorMessage) this.showToast(errorMessage, true);
      return false;
    }
    if (!this.isExactOpContext(op) || !extraStillCurrent) return false;
    onSuccess?.();
    return true;
  }
  canAdmitOverlayVersion(version, nonce = this.daemonNonce) {
    if (typeof version !== "number" || !Number.isFinite(version)) return true;
    if (this.liveOverlayVersion === null) return true;
    const sameDaemon = !nonce || !this.liveOverlayVersionNonce || nonce === this.liveOverlayVersionNonce;
    if (!sameDaemon) return true;
    return version >= this.liveOverlayVersion;
  }
  recordLiveOverlayVersion(version, nonce = this.daemonNonce) {
    if (typeof version !== "number" || !Number.isFinite(version)) return;
    if (nonce && this.liveOverlayVersionNonce && nonce !== this.liveOverlayVersionNonce) {
      this.liveOverlayVersionNonce = nonce;
      this.liveOverlayVersion = version;
      return;
    }
    if (nonce && !this.liveOverlayVersionNonce) this.liveOverlayVersionNonce = nonce;
    this.liveOverlayVersion = Math.max(this.liveOverlayVersion ?? 0, version);
  }
  getCachedExcerpt(path, line, endLine = null) {
    const projId = this.snapshot?.projectId || "";
    const rev = this.snapshotRevIdentity(this.snapshot);
    const shortRev = this.snapshot?.evaluation?.snapshotRevision || rev;
    const normLine = line && line > 0 ? line : 1;
    const normEnd = endLine && endLine >= normLine ? endLine : "";
    return (
      this.sourceCache.get(`${projId}@${rev}:${path}:${normLine}:${normEnd}`) ??
      (shortRev !== rev ? this.sourceCache.get(`${projId}@${shortRev}:${path}:${normLine}:${normEnd}`) : null) ??
      null
    );
  }
  ensureSourceExcerpt(path, line, endLine = null) {
    if (!path) return;
    const projId = this.snapshot?.projectId || "";
    const rev = this.snapshotRevIdentity(this.snapshot);
    const normLine = line && line > 0 ? line : 1;
    const normEnd = endLine && endLine >= normLine ? endLine : null;
    const cacheKey = `${projId}@${rev}:${path}:${normLine}:${normEnd ?? ""}`;
    if (this.sourceCache.has(cacheKey) || this.inFlightExcerpts.has(cacheKey)) return;
    if (this.mode !== "live") {
      this.sourceCache.set(cacheKey, {
        status: "error",
        error: "Offline snapshot embeds excerpts for preset story steps. Run the live server for full repository source lookup."
      });
      return;
    }
    // Bind in-flight source lookup to `${projId}@${rev}` (NOT `liveContextGen`) so same-revision classifier or
    // freshness refreshes keep the reply instead of stranding "Loading observed source..." (`Claude R2-2`, `Codex R2-2 M2`)!
    const opScopeKey = `${projId}@${rev}`;
    const isStillSameTarget = () => `${this.snapshot?.projectId || ""}@${this.snapshotRevIdentity(this.snapshot)}` === opScopeKey;
    this.inFlightExcerpts.add(cacheKey);
    const qs = new URLSearchParams({ path, line: String(normLine), rev });
    if (normEnd !== null) qs.set("endLine", String(normEnd));
    void this.apiFetch(`/api/source?${qs.toString()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!isStillSameTarget()) return;
        if (!res.ok) {
          this.sourceCache.set(cacheKey, { status: "error", error: data.error || `HTTP ${res.status}` });
        } else {
          this.sourceCache.set(cacheKey, { status: "ok", excerpt: data });
        }
      })
      .catch((err) => {
        if (!isStillSameTarget()) return;
        this.sourceCache.set(cacheKey, { status: "error", error: err instanceof Error ? err.message : String(err) });
      })
      .finally(() => {
        this.inFlightExcerpts.delete(cacheKey);
        if (!isStillSameTarget()) return;
        if (this.surfaceMode === "3d") this.renderStageChrome();
        else this.renderTableSurface();
        if (this.drawerOpen && this.drawerTab === "inspect") this.renderInspectTab();
      });
  }
  async saveAnnotation(refKey, rawText) {
    const text = String(rawText ?? "").trim();
    if (!refKey || !text) return;
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/annotations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ref: refKey, text, author: "reviewer" })
        });
        const data = await res.json().catch(() => ({}));
        const applied = this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "Failed to save annotation",
          onSuccess: () => {
            if (typeof data.overlayVersion === "number") {
              this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
            }
            this.annotationsByRef.set(refKey, data.entries || []);
          }
        });
        if (!applied) return;
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
        return;
      }
    } else {
      // SEC-5: screen offline annotations fail-closed too!
      if (!screenTextFailClosed(refKey).ok) {
        this.showToast("Sealed secret-excluded path (SEC-5): annotation refused.", true);
        return;
      }
      const screenedText = screenTextFailClosed(text);
      const list = [...(this.annotationsByRef.get(refKey) || [])];
      list.push({
        id: `ann:${Date.now().toString(36)}`,
        ref: refKey,
        author: "reviewer",
        text: screenedText.ok ? screenedText.text : SEC5_WITHHELD_PLACEHOLDER,
        createdAt: new Date().toISOString()
      });
      this.annotationsByRef.set(refKey, list);
    }
    this.annotatingRef = null;
    this.showAnnotations = true;
    this.showToast(`Annotated ${refKey}`);
    this.renderAll();
  }
  renderCodeWindowHtml(excerptEntry, opts = {}) {
    const { compact = false, hideMetaBar = false, refKey = "", fallbackLine = 1 } = opts;
    if (!excerptEntry) {
      return `<div class="code-meta-bar"><span>Loading observed source...</span></div>`;
    }
    if (excerptEntry.status === "error") {
      return `<div class="code-meta-bar"><span style="color:var(--err-ink);">${esc(excerptEntry.error)}</span></div>`;
    }
    const ex = excerptEntry.excerpt;
    if (ex.outOfRange) {
      return `<div class="code-meta-bar"><span style="color:var(--err-ink);">${esc(ex.detail || `Line ${ex.requestedLine} exceeds observed line count (${ex.totalLines}) at ${ex.revision}.`)}</span></div>`;
    }
    const userAnns = refKey ? this.annotationsByRef.get(refKey) || [] : [];
    const targetNum = ex.highlightLine ?? fallbackLine;
    const targetEnd = ex.highlightEndLine ?? targetNum;
    const fnBadge = ex.enclosingSymbol
      ? `<strong>${esc(ex.enclosingSymbol)}</strong> · L${ex.fnStartLine}–${ex.fnEndLine}`
      : `L${ex.startLine}–${ex.endLine}`;
    const linesHtml = ex.lines.map((ln) => {
      const inFn = ex.fnStartLine !== null && ex.fnEndLine !== null && ln.num >= ex.fnStartLine && ln.num <= ex.fnEndLine;
      const isTarget = ex.highlightLine !== null && ln.num >= ex.highlightLine && ln.num <= targetEnd;
      const cls = `code-line${inFn ? " in-fn" : ""}${isTarget ? " is-target" : ""}`;
      const annRibbon = this.showAnnotations && ln.num === targetNum && userAnns.length > 0
        ? userAnns.map(
            (a) => `<div class="code-inline-ann"><strong>${esc(a.author)}:</strong> ${esc(a.text)}</div>`
          ).join("")
        : "";
      return `${annRibbon}<div class="${cls}" data-line="${ln.num}"><span class="code-ln">${isTarget ? "\u25B8 " : ""}${ln.num}</span><span class="code-txt">${highlightCodeLine(ln.text, ex.language)}</span></div>`;
    }).join("");
    const metaBar = hideMetaBar ? "" : `
      <div class="code-meta-bar">
        <span class="mono">${fnBadge}</span>
        <span>${esc(ex.language)} · Observed @ <span class="mono">${esc(ex.revision.slice(0, 7))}</span>${ex.outOfRange ? " · line past EOF" : ""}</span>
      </div>`;
    return `
      ${metaBar}
      <div class="code-win${compact ? " compact" : ""}" role="region" aria-label="Source code window for ${esc(ex.path)}" tabindex="0">${linesHtml}</div>
    `;
  }
  centerCodeWindows(container) {
    if (!container) return;
    container.querySelectorAll(".code-win").forEach((win) => {
      const target = win.querySelector(".code-line.is-target");
      if (target) {
        const offset = Math.max(0, target.offsetTop - Math.floor(win.clientHeight * 0.42));
        win.scrollTop = offset;
      }
    });
  }
  handleJumpRef(rawRef) {
    const trimmed = rawRef.trim();
    if (!trimmed) return;
    const res = resolveSourceCoordinate(this.snapshot, this.projection, trimmed);
    if (res.status === "resolved" && res.buildingId !== null) {
      const b = this.projection.buildings.find((x) => x.id === res.buildingId);
      if (b) {
        this.inspectedLine = res.ref?.line ?? 1;
        this.ensureSourceExcerpt(b.path, this.inspectedLine, res.ref?.endLine ?? null);
        this.drawerTab = "inspect";
        this.focusBuilding(b, true);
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
      this.drawerOpen = true;
      this.drawerTab = "inspect";
      this.showToast(`Focused district: ${dist.label}`);
      this.renderAll();
      this.animateCameraTo({
        targetX: dist.x + dist.width * 0.5,
        targetZ: dist.z + dist.depth * 0.5
      }, 220);
      return;
    }
    this.showToast(res.detail, true);
  }
  activateStory(input, announceToast = true) {
    this.activeStoryInput = input;
    this.activeStory = compileStory(this.snapshot, this.projection, input);
    this.storyOverlayMinimized = false;
    this.annotatingRef = null;
    const firstResolved = this.activeStory.steps.find((s) => s.resolution.status === "resolved");
    this.activeStoryStepIndex = firstResolved ? firstResolved.index : this.activeStory.steps[0]?.index ?? null;
    if (firstResolved && firstResolved.resolution.ref?.path) {
      this.ensureSourceExcerpt(firstResolved.resolution.ref.path, firstResolved.resolution.ref.line ?? 1);
    }
    const resolvedBldgs = this.activeStory.steps.map((s) => s.resolution.status === "resolved" && s.resolution.buildingId ? this.projection.buildings.find((x) => x.id === s.resolution.buildingId) : void 0).filter((b) => b !== void 0);
    let camGoal = null;
    if (resolvedBldgs.length > 0) {
      this.selectedBuildingId = resolvedBldgs[0].id;
      const minX = Math.min(...resolvedBldgs.map((b) => b.x));
      const maxX = Math.max(...resolvedBldgs.map((b) => b.x + b.width));
      const minZ = Math.min(...resolvedBldgs.map((b) => b.z));
      const maxZ = Math.max(...resolvedBldgs.map((b) => b.z + b.depth));
      const span = Math.max(14, maxX - minX, maxZ - minZ);
      camGoal = {
        targetX: (minX + maxX) * 0.5,
        targetZ: (minZ + maxZ) * 0.5,
        zoom: Math.max(6.2, Math.min(18, 560 / (span * 1.3)))
      };
    }
    this.drawerOpen = true;
    this.drawerTab = "stories";
    if (announceToast) {
      this.showToast(
        `Story active: "${this.activeStory.title}" (${this.activeStory.resolvedStepCount}/${this.activeStory.steps.length} steps resolved)`
      );
    }
    this.renderAll();
    if (camGoal) this.animateCameraTo(camGoal, 240);
  }
  clearStory() {
    this.activeStoryInput = null;
    this.activeStory = null;
    this.activeStoryStepIndex = null;
    if (this.mode === "live") {
      void this.apiFetch("/api/stories/active", { method: "DELETE" }).catch(() => {
      });
    }
    this.renderAll();
  }
  selectStoryStep(stepIndex) {
    if (!this.activeStory) return;
    const step = this.activeStory.steps.find((s) => s.index === stepIndex);
    if (!step) return;
    this.activeStoryStepIndex = step.index;
    this.annotatingRef = null;
    let camGoal = null;
    if (step.resolution.status === "resolved" && step.resolution.buildingId) {
      if (step.resolution.ref?.path) {
        this.ensureSourceExcerpt(step.resolution.ref.path, step.resolution.ref.line ?? 1, step.resolution.ref.endLine ?? null);
      }
      const b = this.projection.buildings.find((x) => x.id === step.resolution.buildingId);
      if (b) {
        this.selectedBuildingId = b.id;
        this.inspectedLine = step.resolution.ref?.line ?? 1;
        camGoal = { targetX: b.x + b.width * 0.5, targetZ: b.z + b.depth * 0.5 };
      }
    } else {
      this.showToast(`Step ${step.index} unresolved: ${step.resolution.detail}`, true);
    }
    this.renderAll();
    if (camGoal) this.animateCameraTo(camGoal, 220);
  }
  async submitShorthandStory() {
    const text = this.composerDraft.trim();
    if (!text) {
      this.showToast("Enter at least one file:line_number line.", true);
      return;
    }
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/stories/shorthand", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: this.composerTitle.trim() || "Live LLM Story",
            text,
            author: "interactive-composer"
          })
        });
        const payload = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: Boolean(res.ok && payload.rendered),
          errorMessage: payload.error || "Failed to render story",
          onSuccess: () => {
            if (typeof payload.overlayVersion === "number") {
              this.recordLiveOverlayVersion(payload.overlayVersion, readResponseDaemonNonce(res));
            }
            const parsed2 = parseStoryShorthand(text, { title: this.composerTitle, author: "interactive-composer" });
            const stored2 = { ...parsed2, id: payload.rendered.id };
            if (!this.stories.some((s) => s.id === stored2.id)) this.stories.unshift(stored2);
            this.activateStory(stored2, true);
          }
        });
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
      }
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
    if (__ORRERY_OFFLINE_ONLY__) return;
    const es = new EventSource(`${this.basePath}/api/events`);
    // Unified reconnect/restart reconciliation via daemonNonce + contextVersion + overlayVersion + active IDs (`Codex R2-2 D3`, `Claude R2-2`).
    es.addEventListener("state-sync", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        const srvNonce = typeof data?.daemonNonce === "string" && data.daemonNonce.trim() ? data.daemonNonce.trim() : null;
        const srvVer = data?.contextVersion !== undefined ? String(data.contextVersion) : null;
        const srvOv = typeof data?.overlayVersion === "number" ? data.overlayVersion : null;
        const srvRev = typeof data?.snapshotRevision === "string" ? data.snapshotRevision : null;
        const srvProj = typeof data?.projectId === "string" ? data.projectId : null;
        const srvFresh = typeof data?.freshness === "string" ? data.freshness : null;
        const nonceDrifted = Boolean(srvNonce && this.daemonNonce !== null && srvNonce !== this.daemonNonce);
        if (srvNonce && this.daemonNonce === null) this.daemonNonce = srvNonce;
        // Scope overlay/context version tracking strictly to `daemonNonce`: when the daemon restarts with a
        // new nonce, clear the old daemon's high-water overlay counter so restarted version 0/1 settles in ONE refresh (`Claude Blocker #2`, `Codex D3`)!
        if (nonceDrifted) {
          this.liveOverlayVersion = null;
          this.liveOverlayVersionNonce = srvNonce;
          this.liveContextVersion = null;
        }
        if (typeof data?.hasDefaultClassifier === "boolean") this.hasDefaultClassifier = data.hasDefaultClassifier;
        const verDrifted = srvVer !== null && this.liveContextVersion !== null && srvVer !== String(this.liveContextVersion);
        const ovDrifted =
          srvOv !== null &&
          this.liveOverlayVersion !== null &&
          (!srvNonce || !this.liveOverlayVersionNonce || srvNonce === this.liveOverlayVersionNonce) &&
          srvOv !== this.liveOverlayVersion;
        if (srvOv !== null && this.liveOverlayVersion === null) {
          this.liveOverlayVersion = srvOv;
          this.liveOverlayVersionNonce = srvNonce ?? this.daemonNonce;
        }
        const revDrifted = Boolean(srvRev && srvRev !== this.headSnapshot?.evaluation?.snapshotRevision);
        const projDrifted = Boolean(srvProj && srvProj !== this.headSnapshot?.projectId);
        const freshDrifted = Boolean(srvFresh && srvFresh !== this.headSnapshot?.evaluation?.freshness);
        const storyIdDrifted =
          "activeStoryId" in (data || {}) && (data.activeStoryId ?? null) !== (this.activeStoryInput?.id ?? null);
        const propIdDrifted =
          "activeProposalId" in (data || {}) && (data.activeProposalId ?? null) !== (this.activeProposalInput?.id ?? null);
        const traceIdDrifted =
          "activeTraceId" in (data || {}) && (data.activeTraceId ?? null) !== (this.activeTrace?.id ?? null);
        const prIdDrifted =
          "activePrId" in (data || {}) && (data.activePrId ?? null) !== (this.activePr?.id ?? null);
        if (
          nonceDrifted ||
          verDrifted ||
          ovDrifted ||
          revDrifted ||
          projDrifted ||
          freshDrifted ||
          storyIdDrifted ||
          propIdDrifted ||
          traceIdDrifted ||
          prIdDrifted
        ) {
          void this.refreshLiveContext({ source: "state-sync", meta: data, animate: false, notify: false });
        }
      } catch {
      }
    });
    const noteOverlaySse = (data) => {
      const evNonce = typeof data?.daemonNonce === "string" && data.daemonNonce.trim() ? data.daemonNonce.trim() : this.daemonNonce;
      if (typeof data?.overlayVersion === "number") {
        if (!this.canAdmitOverlayVersion(data.overlayVersion, evNonce)) {
          return false;
        }
        this.recordLiveOverlayVersion(data.overlayVersion, evNonce);
      }
      const curProj = this.headSnapshot?.projectId || this.snapshot?.projectId || null;
      if (data?.projectId && curProj && data.projectId !== curProj) {
        // Refuse mutating current project collections with foreign-project SSE overlays; resync cleanly (`Codex D1`, `Claude Blocker #4`).
        this.pendingOverlayResync = true;
        if (this.refreshInFlightCount === 0) {
          void this.refreshLiveContext({ source: "sse-project-mismatch", animate: false, notify: false });
        }
        return false;
      }
      if (this.refreshInFlightCount > 0) {
        this.pendingOverlayResync = true;
      }
      return true;
    };
    es.addEventListener("story", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (!noteOverlaySse(data)) return;
        if (data.input) {
          const existingIdx = this.stories.findIndex((s) => s.id === data.input.id);
          if (existingIdx >= 0) this.stories[existingIdx] = data.input;
          else this.stories.unshift(data.input);
          this.activateStory(data.input, true);
        }
      } catch {
      }
    });
    es.addEventListener("story-cleared", (ev) => {
      try {
        const data = JSON.parse(ev.data || "{}");
        if (!noteOverlaySse(data)) return;
        if (typeof data?.deletedId === "string") {
          this.stories = this.stories.filter((s) => s.id !== data.deletedId);
        }
        const nextActiveId = data?.activeStoryId ?? null;
        if (nextActiveId === null || (this.activeStoryInput && this.activeStoryInput.id !== nextActiveId)) {
          this.activeStoryInput = nextActiveId ? (this.stories.find((s) => s.id === nextActiveId) ?? null) : null;
          this.activeStory = this.activeStoryInput ? compileStory(this.snapshot, this.projection, this.activeStoryInput) : null;
          this.activeStoryStepIndex = this.activeStory?.steps?.[0]?.index ?? null;
        }
      } catch {
        this.activeStoryInput = null;
        this.activeStory = null;
        this.activeStoryStepIndex = null;
      }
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
    es.addEventListener("annotation", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (!noteOverlaySse(data)) return;
        if (data?.ref && Array.isArray(data.entries)) {
          this.annotationsByRef.set(data.ref, data.entries);
          if (this.surfaceMode === "3d") this.renderStageChrome();
          if (this.drawerOpen) this.renderDrawer();
        }
      } catch {
      }
    });
    es.addEventListener("proposal", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (!noteOverlaySse(data)) return;
        if (data?.input) {
          const idx = this.proposals.findIndex((p) => p.id === data.input.id);
          if (idx >= 0) this.proposals[idx] = data.input;
          else this.proposals.unshift(data.input);
          this.activateProposal(data.input, true);
        }
      } catch {
      }
    });
    es.addEventListener("proposal-cleared", (ev) => {
      try {
        const data = JSON.parse(ev.data || "{}");
        if (!noteOverlaySse(data)) return;
        if (typeof data?.deletedId === "string") {
          this.proposals = this.proposals.filter((p) => p.id !== data.deletedId);
        }
        const nextActiveId = data?.activeProposalId ?? null;
        if (nextActiveId === null || (this.activeProposalInput && this.activeProposalInput.id !== nextActiveId)) {
          this.activeProposalInput = nextActiveId ? (this.proposals.find((p) => p.id === nextActiveId) ?? null) : null;
          this.activeProposal = this.activeProposalInput ? compileProposedWork(this.snapshot, this.projection, this.activeProposalInput) : null;
          this.selectedProposalItemId = null;
        }
      } catch {
        this.activeProposalInput = null;
        this.activeProposal = null;
        this.selectedProposalItemId = null;
      }
      this.renderAll();
    });
    es.addEventListener("classifier", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data?.minClassificationBar === "number") this.minClassificationBar = data.minClassificationBar;
        this.classifierSpec = data?.classifier ?? null;
        if (typeof data?.hasDefaultClassifier === "boolean") this.hasDefaultClassifier = data.hasDefaultClassifier;
        if (data?.coverage) this.classificationCoverage = data.coverage;
        void this.refreshLiveContext({ source: "classifier", meta: data });
      } catch {
      }
    });
    es.addEventListener("trace", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (!noteOverlaySse(data)) return;
        if (data?.trace) {
          this.upsertAndActivateTrace(data.trace, false);
        }
      } catch {
      }
    });
    es.addEventListener("trace-cleared", (ev) => {
      try {
        const data = JSON.parse(ev.data || "{}");
        if (!noteOverlaySse(data)) return;
        if (typeof data?.deletedId === "string") {
          this.traces = this.traces.filter((t) => t.id !== data.deletedId);
        }
        const nextActiveId = data?.activeTraceId ?? null;
        if (nextActiveId === null || (this.activeTrace && this.activeTrace.id !== nextActiveId)) {
          this.stopTracePlayback();
          this.activeTrace = nextActiveId ? (this.traces.find((t) => t.id === nextActiveId) ?? null) : null;
          this.activeTraceSpanId = this.activeTrace?.spans?.[0]?.spanId ?? null;
        }
      } catch {
        this.stopTracePlayback();
        this.activeTrace = null;
        this.activeTraceSpanId = null;
      }
      this.renderAll();
    });
    es.addEventListener("pr-diff", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (!noteOverlaySse(data)) return;
        if (data?.pr) {
          this.upsertAndActivatePr(data.pr, false);
        }
      } catch {
      }
    });
    es.addEventListener("pr-diff-cleared", (ev) => {
      try {
        const data = JSON.parse(ev.data || "{}");
        if (!noteOverlaySse(data)) return;
        if (typeof data?.deletedId === "string") {
          this.prs = this.prs.filter((p) => p.id !== data.deletedId);
        }
        const nextActiveId = data?.activePrId ?? null;
        if (nextActiveId === null || (this.activePr && this.activePr.id !== nextActiveId)) {
          this.activePr = nextActiveId ? (this.prs.find((p) => p.id === nextActiveId) ?? null) : null;
          this.activePrRawInput = null;
        }
      } catch {
        this.activePr = null;
        this.activePrRawInput = null;
      }
      this.renderAll();
    });
    es.addEventListener("snapshot-refreshed", (ev) => {
      try {
        const data = JSON.parse(ev.data);
        void this.refreshLiveContext({ source: "snapshot-refreshed", meta: data, animate: true, notify: true });
      } catch {
      }
    });
  }
  recomputeTimelapseMilestones() {
    if (!this.timelapse || !Array.isArray(this.timelapse.frames) || this.timelapse.frames.length === 0) {
      this.timelapseMilestones = [];
      return;
    }
    const inputs = this.timelapse.frames.map((frame, index) => {
      const caps = Array.isArray(frame.capsUpsert) ? frame.capsUpsert : [];
      return {
        index,
        sha: frame.sha || frame.shortSha || String(index),
        shortSha: frame.shortSha || (frame.sha || "").slice(0, 7),
        date: frame.day || (frame.iso || "").slice(0, 10),
        subject: frame.subject || "",
        author: frame.author || "",
        addedLoc: frame.insertions ?? 0,
        removedLoc: frame.deletions ?? 0,
        tags: Array.isArray(frame.tags) ? frame.tags : [],
        newDistrictIds: caps.map((c) => c.id),
        newDistrictLabels: caps.map((c) => c.name || c.id),
      };
    });
    this.timelapseMilestones = computeTimelapseMilestones(inputs, { maxPeakCommits: 6 });
  }
  /**
   * Single unified live context replacement operation shared by SSE `snapshot-refreshed`,
   * SSE `state-sync`, SSE `classifier`, and live classifier-mode switches (`Codex D1/D2/D3`, `Claude Blocker #4 + Simpl #3`).
   * - Validates `X-Orrery-Context-Version` coherence across every sibling response (retrying on mid-transition batches).
   * - Always replaces ALL project collections coherently on `projectChanged` (zero source-project leakage), keeps
   *   `liveOverlayVersion` monotonic, and schedules ONE bounded follow-up resync if any SSE overlay/annotation arrived mid-fetch.
   * - Stages baseline, milestones, and projection BEFORE mutating `this.*` (rolling back cleanly on render/commit failure).
   */
  async refreshLiveContext(opts = {}) {
    if (__ORRERY_OFFLINE_ONLY__ || this.mode !== "live") return;
    const retryCount = opts._retryCount || 0;
    const resyncDepth = opts._resyncDepth || 0;
    const seq = (this.liveRefreshSeq = (this.liveRefreshSeq || 0) + 1);
    this.refreshInFlightCount += 1;
    let mutated = false;
    let syncBackup = null;
    let batchOverlayVer = null;
    let scheduleFollowUpResync = false;
    try {
      const [snapRes, tlRes, clsRes, storiesRes, propRes, prsRes, tracesRes, annRes] = await Promise.all([
        this.apiFetch("/api/snapshot"),
        this.apiFetch("/api/timelapse").catch(() => null),
        this.apiFetch("/api/classifier").catch(() => null),
        this.apiFetch("/api/stories").catch(() => null),
        this.apiFetch("/api/proposals").catch(() => null),
        this.apiFetch("/api/prs").catch(() => null),
        this.apiFetch("/api/traces").catch(() => null),
        this.apiFetch("/api/annotations").catch(() => null),
      ]);
      if (!snapRes || !snapRes.ok) return;

      const snapCtxVer = readResponseContextVersion(snapRes);
      const snapNonce = readResponseDaemonNonce(snapRes) ?? (typeof opts.meta?.daemonNonce === "string" && opts.meta.daemonNonce.trim() ? opts.meta.daemonNonce.trim() : null);
      if (snapCtxVer !== null) {
        const siblings = [tlRes, clsRes, storiesRes, propRes, prsRes, tracesRes, annRes];
        const mismatched = siblings.some((r) => {
          if (!r || (!r.ok && r.status !== 404)) return false;
          const v = readResponseContextVersion(r);
          const n = readResponseDaemonNonce(r);
          if (snapNonce && n && n !== snapNonce) return true;
          return v !== null && v !== snapCtxVer;
        });
        if (mismatched) {
          if (retryCount < 2) {
            return await this.refreshLiveContext({ ...opts, _retryCount: retryCount + 1 });
          }
          return;
        }
      }

      const [nextSnap, tlData, clsPayload, storiesPayload, propPayload, prsPayload, trPayload, annPayload] = await Promise.all([
        snapRes.json(),
        tlRes && tlRes.ok ? tlRes.json().catch(() => null) : Promise.resolve(null),
        clsRes && clsRes.ok ? clsRes.json().catch(() => null) : Promise.resolve(null),
        storiesRes && storiesRes.ok ? storiesRes.json().catch(() => null) : Promise.resolve(null),
        propRes && propRes.ok ? propRes.json().catch(() => null) : Promise.resolve(null),
        prsRes && prsRes.ok ? prsRes.json().catch(() => null) : Promise.resolve(null),
        tracesRes && tracesRes.ok ? tracesRes.json().catch(() => null) : Promise.resolve(null),
        annRes && annRes.ok ? annRes.json().catch(() => null) : Promise.resolve(null),
      ]);

      if (seq < this.appliedRefreshSeq) return;
      if (tlData && tlData.projectId && nextSnap?.projectId && tlData.projectId !== nextSnap.projectId) {
        if (retryCount < 2) {
          return await this.refreshLiveContext({ ...opts, _retryCount: retryCount + 1 });
        }
        return;
      }

      // Require overlay-version coherence across ALL fetched overlay endpoints so a stale v2 annotations
      // payload can never overwrite a v3 annotation while recording live version 3 (`Codex D3`)!
      const endpointOvVersions = [
        storiesPayload?.overlayVersion,
        propPayload?.overlayVersion,
        prsPayload?.overlayVersion,
        trPayload?.overlayVersion,
        annPayload?.overlayVersion,
      ].filter((v) => typeof v === "number" && Number.isFinite(v));
      if (endpointOvVersions.length > 1) {
        const minOv = Math.min(...endpointOvVersions);
        const maxOv = Math.max(...endpointOvVersions);
        if (minOv !== maxOv) {
          if (retryCount < 2) {
            return await this.refreshLiveContext({ ...opts, _retryCount: retryCount + 1 });
          }
          return;
        }
      }
      batchOverlayVer =
        endpointOvVersions.length > 0
          ? endpointOvVersions[0]
          : (typeof opts.meta?.overlayVersion === "number" ? opts.meta.overlayVersion : null);

      const prevCtxVer = this.liveContextVersion;
      const ctxVerChanged = snapCtxVer !== null && prevCtxVer !== null && snapCtxVer !== prevCtxVer;
      const prevProjectId = this.headSnapshot?.projectId ?? this.snapshot?.projectId ?? null;
      const projectChanged = Boolean(prevProjectId && nextSnap?.projectId && nextSnap.projectId !== prevProjectId);
      const daemonRestarted = Boolean(snapNonce && this.daemonNonce !== null && snapNonce !== this.daemonNonce);
      const fastReturnSameProject =
        !projectChanged &&
        ctxVerChanged &&
        Number.isFinite(Number(snapCtxVer)) &&
        Number.isFinite(Number(prevCtxVer)) &&
        Number(snapCtxVer) - Number(prevCtxVer) >= 2;

      // Stage ALL pure computations BEFORE touching `this.*` (`Codex D1 + Simpl #7`, `Claude Simpl #2`)!
      const nextHeadHomeBaseline = captureLayoutBaseline(
        projectCity(nextSnap, { viewId: "home-capability", includeDocs: true, includeVaults: true, includeTests: false })
      );
      const previewProj = projectCity(nextSnap, {
        viewId: this.viewId,
        lensId: this.lensId,
        includeDocs: this.includeDocs,
        includeVaults: this.includeVaults,
        includeTests: this.includeTests,
      });

      // Check whether this same-daemon refresh batch is older than already-applied live SSE overlays (`Codex R5 F8`):
      // if so, still apply fresh snapshot/timelapse/classifier updates, preserve newer overlay collections,
      // and trigger one bounded follow-up resync instead of overwriting v3 overlays with a v2 batch!
      const staleSameDaemonOverlayBatch =
        !daemonRestarted &&
        !projectChanged &&
        typeof batchOverlayVer === "number" &&
        !this.canAdmitOverlayVersion(batchOverlayVer, snapNonce ?? this.daemonNonce);
      const resetMissingCollections = projectChanged || daemonRestarted;

      let nextStories = resetMissingCollections ? [] : this.stories;
      let nextActiveStoryInput = resetMissingCollections ? null : this.activeStoryInput;
      let nextActiveStory = resetMissingCollections ? null : this.activeStory;
      if (!staleSameDaemonOverlayBatch && storiesPayload && Array.isArray(storiesPayload.stories)) {
        nextStories = storiesPayload.stories.map((s) => s.input ?? s);
        if (storiesPayload.activeStoryId) {
          nextActiveStoryInput = nextStories.find((s) => s.id === storiesPayload.activeStoryId) ?? null;
          nextActiveStory = nextActiveStoryInput ? compileStory(nextSnap, previewProj, nextActiveStoryInput) : null;
        } else {
          nextActiveStoryInput = null;
          nextActiveStory = null;
        }
      }

      let nextProposals = resetMissingCollections ? [] : this.proposals;
      let nextActiveProposalInput = resetMissingCollections ? null : this.activeProposalInput;
      let nextActiveProposal = resetMissingCollections ? null : this.activeProposal;
      if (!staleSameDaemonOverlayBatch && propPayload && Array.isArray(propPayload.proposals)) {
        nextProposals = propPayload.proposals.map((p) => p.input ?? p);
        if (propPayload.activeProposalId) {
          nextActiveProposalInput = nextProposals.find((p) => p.id === propPayload.activeProposalId) ?? null;
          nextActiveProposal = nextActiveProposalInput ? compileProposedWork(nextSnap, previewProj, nextActiveProposalInput) : null;
        } else {
          nextActiveProposalInput = null;
          nextActiveProposal = null;
        }
      }

      // Re-check refresh ordering immediately before synchronous commit (a newer refresh may have committed while awaiting!).
      if (seq < this.appliedRefreshSeq) return;

      // Capture synchronous-commit rollback state IMMEDIATELY before mutation (never before async fetch!),
      // including transient selection/hover/pin pointers, so a failed overlapping C NEVER rolls a committed B back to A (`Codex D1`, `Claude`)!
      syncBackup = {
        appliedRefreshSeq: this.appliedRefreshSeq,
        liveContextVersion: this.liveContextVersion,
        liveOverlayVersion: this.liveOverlayVersion,
        liveOverlayVersionNonce: this.liveOverlayVersionNonce,
        liveContextGen: this.liveContextGen,
        daemonNonce: this.daemonNonce,
        headSnapshot: this.headSnapshot,
        headHomeBaseline: this.headHomeBaseline,
        snapshot: this.snapshot,
        projection: this.projection,
        classifierSpec: this.classifierSpec,
        defaultClassifierSpec: this.defaultClassifierSpec,
        hasDefaultClassifier: this.hasDefaultClassifier,
        minClassificationBar: this.minClassificationBar,
        classificationCoverage: this.classificationCoverage,
        instanceName: this.instanceName,
        selectedBuildingId: this.selectedBuildingId,
        selectedDistrictId: this.selectedDistrictId,
        hoveredBuildingId: this.hoveredBuildingId,
        selectedVehicle: this.selectedVehicle,
        hoveredVehicleId: this.hoveredVehicleId,
        pinnedFileId: this.pinnedFileId,
        pinnedOrigin: this.pinnedOrigin,
        lastTransition: this.lastTransition,
        stories: this.stories,
        activeStoryInput: this.activeStoryInput,
        activeStory: this.activeStory,
        activeStoryStepIndex: this.activeStoryStepIndex,
        proposals: this.proposals,
        activeProposalInput: this.activeProposalInput,
        activeProposal: this.activeProposal,
        selectedProposalItemId: this.selectedProposalItemId,
        prs: this.prs,
        gitRefs: this.gitRefs,
        hasTargetRepo: this.hasTargetRepo,
        activePr: this.activePr,
        activePrRawInput: this.activePrRawInput,
        traces: this.traces,
        activeTrace: this.activeTrace,
        activeTraceSpanId: this.activeTraceSpanId,
        annotationsByRef: new Map(this.annotationsByRef),
        sourceCache: new Map(this.sourceCache),
        composerDraft: this.composerDraft,
        proposalComposerDraft: this.proposalComposerDraft,
        timelapse: this.timelapse,
        timelapseOpen: this.timelapseOpen,
        timelapseIndex: this.timelapseIndex,
        timelapseBaselineIndex: this.timelapseBaselineIndex,
        timelapseDiff: this.timelapseDiff,
        timelapseStaleNotice: this.timelapseStaleNotice,
        timelapseMilestones: this.timelapseMilestones,
        camera: this.camera,
        homeCamera: this.homeCamera,
      };

      mutated = true;
      this.appliedRefreshSeq = seq;
      this.liveContextVersion = snapCtxVer ?? this.liveContextVersion;
      if (snapNonce) {
        this.daemonNonce = snapNonce;
      }
      if (daemonRestarted) {
        // Fresh daemon restart: adopt the new daemon's overlay version cleanly without clamping to old daemon's max (`Claude Blocker #2`, `Codex D3`)!
        this.liveOverlayVersionNonce = snapNonce;
        this.liveOverlayVersion = typeof batchOverlayVer === "number" ? batchOverlayVer : null;
      } else if (typeof batchOverlayVer === "number") {
        this.recordLiveOverlayVersion(batchOverlayVer, snapNonce ?? this.daemonNonce);
      }
      this.liveContextGen += 1;

      const prevSelectedSha =
        this.timelapseOpen && !projectChanged ? (this.timelapse?.frames?.[this.timelapseIndex]?.sha ?? null) : null;
      const prevBaselineSha =
        this.timelapseOpen && !projectChanged && this.timelapseBaselineIndex !== null
          ? (this.timelapse?.frames?.[this.timelapseBaselineIndex]?.sha ?? null)
          : null;
      const prevRevIdentity = this.snapshotRevIdentity(this.headSnapshot);
      const nextRevIdentity = this.snapshotRevIdentity(nextSnap);
      if (projectChanged || prevRevIdentity !== nextRevIdentity) {
        this.sourceCache.clear();
      }
      this.headSnapshot = nextSnap;
      this.headHomeBaseline = nextHeadHomeBaseline;

      if (projectChanged) {
        this.selectedBuildingId = null;
        this.selectedDistrictId = null;
        this.hoveredBuildingId = null;
        this.selectedVehicle = null;
        this.hoveredVehicleId = null;
        this.pinnedFileId = null;
        this.pinnedOrigin = null;
        this.lastTransition = null;
        this.timelapseBaselineIndex = null;
        this.timelapseDiff = null;
        this.timelapseStaleNotice = false;
        this.annotationsByRef.clear();
        this.classifierSpec = null;
        this.defaultClassifierSpec = null;
        this.hasDefaultClassifier = false;
        this.classificationCoverage = evaluateClassificationCoverage(nextSnap, this.minClassificationBar);
        this.instanceName =
          typeof opts.meta?.instanceName === "string" && opts.meta.instanceName.trim()
            ? opts.meta.instanceName.trim()
            : null;
      }

      if (!staleSameDaemonOverlayBatch && annPayload && annPayload.annotations && typeof annPayload.annotations === "object") {
        this.annotationsByRef.clear();
        for (const [k, list] of Object.entries(annPayload.annotations)) {
          if (Array.isArray(list)) this.annotationsByRef.set(k, list);
        }
      } else if (fastReturnSameProject || daemonRestarted) {
        this.annotationsByRef.clear();
      }

      if (clsPayload) {
        this.minClassificationBar = clsPayload.minClassificationBar ?? this.minClassificationBar;
        this.classifierSpec = clsPayload.classifier ?? null;
        this.hasDefaultClassifier =
          typeof clsPayload.hasDefaultClassifier === "boolean"
            ? clsPayload.hasDefaultClassifier
            : Boolean(clsPayload.classifier);
        if (clsPayload.hasDefaultClassifier === false) {
          this.defaultClassifierSpec = null;
        } else if (clsPayload.classifier) {
          this.defaultClassifierSpec = clsPayload.classifier;
        } else if (!clsPayload.hasDefaultClassifier) {
          this.defaultClassifierSpec = null;
        }
        if (clsPayload.coverage) this.classificationCoverage = clsPayload.coverage;
      }

      this.stories = nextStories;
      this.activeStoryInput = nextActiveStoryInput;
      this.activeStory = nextActiveStory;
      if (!nextActiveStory) this.activeStoryStepIndex = null;

      this.proposals = nextProposals;
      this.activeProposalInput = nextActiveProposalInput;
      this.activeProposal = nextActiveProposal;
      if (!nextActiveProposal) this.selectedProposalItemId = null;

      if (!staleSameDaemonOverlayBatch && prsPayload) {
        this.prs = Array.isArray(prsPayload.prs) ? prsPayload.prs : [];
        this.gitRefs = Array.isArray(prsPayload.gitRefs) ? prsPayload.gitRefs : [];
        this.hasTargetRepo = Boolean(prsPayload.hasTargetRepo);
        if (prsPayload.activePr !== undefined) this.activePr = prsPayload.activePr;
      } else if (resetMissingCollections) {
        this.prs = [];
        this.gitRefs = [];
        this.hasTargetRepo = false;
        this.activePr = null;
        this.activePrRawInput = null;
      }

      if (!staleSameDaemonOverlayBatch && trPayload) {
        this.traces = Array.isArray(trPayload.traces) ? trPayload.traces : [];
        if (trPayload.activeTrace !== undefined) this.activeTrace = trPayload.activeTrace;
      } else if (resetMissingCollections) {
        // On project switch OR daemon restart with failed `/api/traces`, never retain dead prior daemon's active trace (`Codex R5 F15`)!
        this.traces = [];
        this.activeTrace = null;
        this.activeTraceSpanId = null;
      }

      this.clearTimelapseCaches();
      let rolledOutOfWindow = false;
      let baselineRolledOut = false;
      let shouldStopTimelapse = false;
      this.timelapseStaleNotice = false;
      if (tlData && Array.isArray(tlData.frames) && tlData.frames.length > 0) {
        if (projectChanged || !this.timelapseOpen) {
          shouldStopTimelapse = true;
        }
        this.timelapse = tlData;
        this.timelapseUnionSnapshot = null;
        this.timelapseGridCache.clear();
        this.timelapseBarInitialized = false;
        this.recomputeTimelapseMilestones();
        const maxIdx = Math.max(0, tlData.frames.length - 1);
        if (projectChanged || !this.timelapseOpen) {
          this.timelapseOpen = false;
          this.timelapseBaselineIndex = null;
          this.timelapseIndex = maxIdx;
        } else {
          if (prevSelectedSha) {
            const foundIdx = tlData.frames.findIndex((f) => f.sha === prevSelectedSha);
            if (foundIdx >= 0) {
              this.timelapseIndex = foundIdx;
            } else {
              shouldStopTimelapse = true;
              this.timelapseIndex = 0;
              rolledOutOfWindow = true;
            }
          } else {
            this.timelapseIndex = Math.min(this.timelapseIndex, maxIdx);
          }
          if (prevBaselineSha) {
            const baseIdx = tlData.frames.findIndex((f) => f.sha === prevBaselineSha);
            if (baseIdx >= 0) {
              this.timelapseBaselineIndex = baseIdx;
            } else {
              this.timelapseBaselineIndex = null;
              baselineRolledOut = true;
            }
          } else {
            this.timelapseBaselineIndex = null;
          }
          this.snapshot = this.reconstructTimelapseSnapshot(this.timelapseIndex);
        }
      } else if (projectChanged || (tlRes && tlRes.status === 404)) {
        shouldStopTimelapse = true;
        this.timelapse = null;
        this.timelapseOpen = false;
        this.timelapseBaselineIndex = null;
        this.timelapseDiff = null;
        this.timelapseUnionSnapshot = null;
        this.timelapseGridCache.clear();
        this.timelapseBarInitialized = false;
        this.timelapseMilestones = [];
      } else if (this.timelapseOpen && this.timelapse?.frames?.length) {
        this.timelapseStaleNotice = true;
        this.snapshot = this.reconstructTimelapseSnapshot(this.timelapseIndex);
      }
      if (!this.timelapseOpen) {
        this.snapshot = nextSnap;
      }
      this.recomputeProjection(Boolean(opts.animate || projectChanged), opts.animate ? "Live instance refresh" : undefined);
      if (shouldStopTimelapse || projectChanged) {
        // Run timer/draft side effects only AFTER projection succeeds so failed projection rolls back cleanly (`Codex R5 F15`)!
        this.stopTimelapsePlayback();
      }
      if (projectChanged) {
        this.stopTracePlayback();
        this.seedRepoAwareDrafts();
      }
      if (projectChanged && this.projection) {
        this.camera = createDefaultCamera(this.projection, this.camera?.mode || "iso");
        this.homeCamera = { ...this.camera };
      }
      this.renderAll();
      if (this.timelapseStaleNotice) {
        this.showToast("Timelapse history endpoint temporarily unavailable — showing preserved frame.", true);
      } else if (rolledOutOfWindow) {
        this.showToast("Selected commit rolled outside declared history range.");
      } else if (baselineRolledOut) {
        this.showToast("Pinned comparison baseline rolled outside declared history range (reverted to previous step).");
      } else if (opts.notify) {
        const rawRev = opts.meta?.snapshotRevision || nextSnap?.evaluation?.snapshotRevision || "";
        const rev = rawRev === "[SEC-5 withheld]" ? rawRev : rawRev.slice(0, 7);
        const freshnessTag = nextSnap?.evaluation?.freshness === "broken" ? " (BROKEN)" : "";
        this.showToast(`Live refresh: ${this.instanceName || nextSnap.projectId} @ ${rev}${freshnessTag}`);
        this.announce(`Instance refreshed to revision ${rev}${freshnessTag}.`);
      }

      const ovDriftForSameDaemon =
        typeof batchOverlayVer === "number" &&
        this.liveOverlayVersion !== null &&
        (!this.liveOverlayVersionNonce || !this.daemonNonce || this.liveOverlayVersionNonce === this.daemonNonce) &&
        this.liveOverlayVersion > batchOverlayVer;
      if ((this.pendingOverlayResync || ovDriftForSameDaemon || staleSameDaemonOverlayBatch) && resyncDepth < 2) {
        scheduleFollowUpResync = true;
      }
    } catch {
      if (mutated && syncBackup) {
        Object.assign(this, syncBackup);
        try {
          this.showToast("Live refresh failed — preserved previous view.", true);
        } catch {
        }
      }
    } finally {
      this.refreshInFlightCount = Math.max(0, this.refreshInFlightCount - 1);
      // Even when a refresh failed (e.g. 503 during a concurrent foreign-project SSE event),
      // trigger ONE bounded follow-up resync once no refresh remains in flight (`Claude`, `Codex D3`)!
      const needsRetryAfterExit =
        (scheduleFollowUpResync || (this.pendingOverlayResync && this.refreshInFlightCount === 0)) && resyncDepth < 2;
      if (needsRetryAfterExit) {
        this.pendingOverlayResync = false;
        void this.refreshLiveContext({ source: "overlay-resync", animate: false, notify: false, _resyncDepth: resyncDepth + 1 });
      }
    }
  }
  async updateMinClassificationBar(nextBar, adoptionRef = "") {
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/settings/classification-bar", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minBar: nextBar, adoptionRef })
        });
        const data = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "VIS-4 adoption required to change minimum classification bar",
          onError: (msg) => {
            this.showToast(msg, true);
            this.renderAll();
          },
          onSuccess: () => {
            this.minClassificationBar = data.minClassificationBar;
            this.classificationCoverage = data.coverage;
            this.renderAll();
          }
        });
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
      }
      return;
    }
    const barCheck = evaluateVis4CoverageBarUpdate({
      currentMinBar: this.minClassificationBar,
      requestedMinBar: nextBar,
      adoptionRef
    });
    if (!barCheck.ok) {
      this.showToast(barCheck.reason, true);
      this.renderAll();
      return;
    }
    this.minClassificationBar = barCheck.nextMinBar;
    this.classificationCoverage = evaluateClassificationCoverage(
      this.headSnapshot,
      this.minClassificationBar,
      this.classifierSpec ? { id: this.classifierSpec.id, kind: this.classifierSpec.kind, digest: null } : void 0
    );
    this.renderAll();
  }
  async toggleClassifierMode(mode) {
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/classifier", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode })
        });
        const data = await res.json().catch(() => ({}));
        let shouldRefresh = false;
        this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "Classifier mode switch failed",
          onSuccess: () => {
            this.classifierSpec = data.classifier ?? null;
            this.classificationCoverage = data.coverage;
            shouldRefresh = true;
          }
        });
        if (!shouldRefresh) return;
        await this.refreshLiveContext({ source: "classifier" });
        if (!this.isSameProjectOp(op)) return;
        const pct = ((this.classificationCoverage?.coverageRatio ?? 0) * 100).toFixed(1);
        this.showToast(
          mode === "header-only"
            ? `Raw headers only: ${pct}% classified (${this.classificationCoverage?.meetsBar ? "passes" : "fails"} ${(this.minClassificationBar * 100).toFixed(0)}% bar)`
            : `Deterministic classifier active: ${pct}% classified (0 LLM tokens/commit)`
        );
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
      }
      return;
    }
    if (mode === "header-only" && this.rawSnapshot) {
      this.classifierSpec = null;
      this.headSnapshot = this.rawSnapshot;
    } else if (this.defaultClassifierSpec && this.rawSnapshot) {
      this.classifierSpec = this.defaultClassifierSpec;
      this.headSnapshot = applyDeterministicClassifier(this.rawSnapshot, this.defaultClassifierSpec, {
        minBar: this.minClassificationBar,
        enforceBar: false
      }).snapshot;
    }
    if (!this.timelapseOpen) this.snapshot = this.headSnapshot;
    this.classificationCoverage = evaluateClassificationCoverage(
      this.headSnapshot,
      this.minClassificationBar,
      this.classifierSpec ? { id: this.classifierSpec.id, kind: this.classifierSpec.kind, digest: null } : void 0
    );
    this.clearTimelapseCaches();
    if (this.timelapseOpen) {
      this.snapshot = this.reconstructTimelapseSnapshot(this.timelapseIndex);
    }
    this.recomputeProjection(false);
    this.renderAll();
  }
  activateProposal(input, announceToast = true) {
    this.activeProposalInput = input;
    this.activeProposal = compileProposedWork(this.snapshot, this.projection, input);
    this.selectedBuildingId = null;
    this.selectedDistrictId = null;
    const placed = this.activeProposal.hollowBuildings.filter((h) => h.status === "placed");
    this.selectedProposalItemId = placed[0]?.id ?? null;
    let camGoal = null;
    if (placed.length > 0) {
      const minX = Math.min(...placed.map((h) => h.x));
      const maxX = Math.max(...placed.map((h) => h.x + h.width));
      const minZ = Math.min(...placed.map((h) => h.z));
      const maxZ = Math.max(...placed.map((h) => h.z + h.depth));
      const span = Math.max(16, maxX - minX, maxZ - minZ);
      camGoal = {
        targetX: (minX + maxX) * 0.5,
        targetZ: (minZ + maxZ) * 0.5,
        zoom: Math.max(6.0, Math.min(16, 560 / (span * 1.35)))
      };
    }
    this.drawerOpen = true;
    this.drawerTab = "proposed";
    if (announceToast) {
      const st = this.activeProposal.summaryStats;
      this.showToast(
        `Hollow outline active (${this.activeProposal.workState}, Inferred): "${this.activeProposal.title}" — ${st.placedHollowBuildings} outline(s), +${st.totalEstimatedAddedLines} est. LOC`
      );
    }
    this.renderAll();
    if (camGoal) this.animateCameraTo(camGoal, 240);
  }
  clearProposal() {
    this.activeProposalInput = null;
    this.activeProposal = null;
    this.selectedProposalItemId = null;
    if (this.mode === "live") {
      void this.apiFetch("/api/proposals/active", { method: "DELETE" }).catch(() => {
      });
    }
    this.renderAll();
  }
  focusProposalItem(itemId) {
    if (!this.activeProposal) return;
    const item = this.activeProposal.hollowBuildings.find((h) => h.id === itemId);
    if (!item || item.status !== "placed") return;
    this.selectedProposalItemId = item.id;
    this.selectedBuildingId = null;
    this.selectedDistrictId = null;
    this.drawerOpen = true;
    this.drawerTab = "proposed";
    this.renderAll();
    this.animateCameraTo({
      targetX: item.x + item.width * 0.5,
      targetZ: item.z + item.depth * 0.5,
      zoom: Math.max(this.camera.zoom, 13.0)
    }, 220);
  }
  async submitProposalJson() {
    let parsed;
    try {
      parsed = JSON.parse(this.proposalComposerDraft || "{}");
    } catch (err) {
      this.showToast(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`, true);
      return;
    }
    const checked = validateProposedWorkInput(parsed);
    if (!checked.ok) {
      this.showToast(checked.error, true);
      return;
    }
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/proposals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(checked.input)
        });
        const payload = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: Boolean(res.ok && payload.rendered),
          errorMessage: payload.error || "Failed to render proposed work",
          onSuccess: () => {
            if (typeof payload.overlayVersion === "number") {
              this.recordLiveOverlayVersion(payload.overlayVersion, readResponseDaemonNonce(res));
            }
            const stored = { ...checked.input, id: payload.rendered.id };
            const idx = this.proposals.findIndex((p) => p.id === stored.id);
            if (idx >= 0) this.proposals[idx] = stored;
            else this.proposals.unshift(stored);
            this.activateProposal(stored, true);
          }
        });
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
      }
      return;
    }
    const compiled = compileProposedWork(this.snapshot, this.projection, checked.input);
    const stored = { ...checked.input, id: compiled.id };
    const idx = this.proposals.findIndex((p) => p.id === stored.id);
    if (idx >= 0) this.proposals[idx] = stored;
    else this.proposals.unshift(stored);
    this.activateProposal(stored, true);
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
      this.cancelCameraAnim();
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
          const nextHoverVeh = hit.kind === "vehicle" ? hit.id : null;
          if (nextHover !== this.hoveredBuildingId || nextHoverVeh !== this.hoveredVehicleId) {
            this.hoveredBuildingId = nextHover;
            this.hoveredVehicleId = nextHoverVeh;
            this.canvasEl.style.cursor = nextHover || nextHoverVeh ? "pointer" : "grab";
            if (nextHover !== null || nextHoverVeh === null) this.drawCanvas();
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
          if (hit.kind === "vehicle" && hit.vehicle) {
            this.selectedVehicle = hit.vehicle;
            this.renderStageChrome();
            this.drawCanvas();
          } else if (hit.kind === "proposal-item" && hit.id) {
            this.selectedVehicle = null;
            this.selectedProposalItemId = hit.id;
            this.selectedBuildingId = null;
            this.selectedDistrictId = null;
            this.drawerOpen = true;
            this.drawerTab = "proposed";
            this.renderAll();
          } else if (hit.kind === "building" && hit.id) {
            this.selectedVehicle = null;
            this.selectedProposalItemId = null;
            if (this.activeStory) {
              const matchedStep = this.activeStory.steps.find(
                (s) => s.resolution.status === "resolved" && s.resolution.buildingId === hit.id
              );
              if (matchedStep) {
                this.drawerOpen = true;
                this.drawerTab = "stories";
                this.storyOverlayMinimized = false;
                this.selectStoryStep(matchedStep.index);
                return;
              }
            }
            this.selectedBuildingId = hit.id;
            this.selectedDistrictId = null;
            this.inspectedLine = 1;
            const b = this.projection.buildings.find((x) => x.id === hit.id);
            if (b && b.resourceKind !== "vault") {
              this.ensureSourceExcerpt(b.path, 1);
            }
            this.drawerOpen = true;
            if (this.drawerTab === "legend" || this.drawerTab === "proposed") this.drawerTab = "inspect";
            this.renderAll();
          } else if (hit.kind === "district" && hit.id) {
            this.selectedVehicle = null;
            this.selectedProposalItemId = null;
            this.selectedDistrictId = hit.id;
            this.selectedBuildingId = null;
            this.drawerOpen = true;
            this.drawerTab = "inspect";
            this.renderAll();
          } else if (hit.kind === "none" && this.selectedVehicle) {
            this.selectedVehicle = null;
            this.renderStageChrome();
            this.drawCanvas();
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
        this.cancelCameraAnim();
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
          this.restoreFocusToTrigger();
          return;
        }
        if (this.activeTrace !== null) {
          this.clearActiveTrace();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.activePr !== null) {
          this.clearActivePr();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.activeProposal !== null) {
          this.clearProposal();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.pendingConfirmation !== null) {
          this.pendingConfirmation = null;
          this.announce("Cancelled pending governed-write confirmation.");
          this.renderContextStrip();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.tlPopoverVisible) {
          this.tlPopoverVisible = false;
          const pop = this.timelapseBarEl.querySelector("#tl-commit-popover");
          if (pop) pop.className = "tl-commit-popover";
          this.restoreFocusToTrigger();
          return;
        }
        if (this.selectedVehicle !== null) {
          this.selectedVehicle = null;
          this.renderStageChrome();
          this.drawCanvas();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.selectedBuildingId !== null || this.selectedDistrictId !== null) {
          this.selectedBuildingId = null;
          this.selectedDistrictId = null;
          this.renderAll();
          this.restoreFocusToTrigger();
          return;
        }
        if (this.drawerOpen) {
          this.drawerOpen = false;
          this.renderAll();
          this.restoreFocusToTrigger();
        }
        return;
      }
      if (inEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        this.jumpInputEl?.focus();
        this.jumpInputEl?.select();
        return;
      }
      if (e.key === "e" || e.key === "E") {
        // RFC9-3 / RFC9-48: 'E' opens surface-local "Explain this encoding" (Legend / Inspect encoding panel)!
        this.lastFocusTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.drawerOpen = true;
        this.drawerTab = this.selectedBuildingId ? "inspect" : "legend";
        this.announce("Explain this encoding opened (RFC9-3).");
        this.renderAll();
        return;
      }
      if (e.key === "1") return this.switchView(this.viewId, "architecture");
      if (e.key === "2") return this.switchView(this.viewId, "loc");
      if (e.key === "3") return this.switchView(this.viewId, "maturity");
      if (e.key === "4") return this.switchView(this.viewId, "verification");
      if (e.key === "5") return this.switchView(this.viewId, "coupling");
      if (e.key === "h" || e.key === "H") return this.switchView("home-capability", this.lensId);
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
        this.schematicMode = !this.schematicMode;
        if (this.schematicMode) this.selectedVehicle = null;
        this.announce(this.schematicMode ? "Pure Data / Schematic Mode enabled (zero ambient motion)." : "Living-city diorama cues enabled.");
        this.showToast(this.schematicMode ? "Pure Data / Schematic Mode" : "Living-City Diorama Mode");
        this.renderAll();
        return;
      }
      if (e.key === "g" || e.key === "G") {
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
      if (e.key === "o" || e.key === "O") {
        this.drawerOpen = true;
        this.drawerTab = "proposed";
        this.renderAll();
        return;
      }
      if (e.key === "b" || e.key === "B") {
        this.drawerOpen = true;
        this.drawerTab = "pr";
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
      if (e.key === "[" && this.activeTrace && !this.activeStory) {
        this.stepActiveTrace(-1);
        return;
      }
      if (e.key === "]" && this.activeTrace && !this.activeStory) {
        this.stepActiveTrace(1);
        return;
      }
      if ((e.key === "m" || e.key === "M") && this.timelapse?.frames?.length) {
        e.preventDefault();
        const wasClosed = !this.timelapseOpen;
        if (wasClosed) {
          this.toggleTimelapse();
        }
        this.stopTimelapsePlayback();
        let targetIdx;
        if (wasClosed && this.timelapseMilestones.length > 0) {
          targetIdx = e.shiftKey
            ? this.timelapseMilestones[this.timelapseMilestones.length - 1].index
            : this.timelapseMilestones[0].index;
        } else {
          const prevCadence = this.timelapseCadence;
          this.timelapseCadence = "milestones";
          targetIdx = this.getNextTimelapseIndex(this.timelapseIndex, e.shiftKey ? -1 : 1);
          this.timelapseCadence = prevCadence;
        }
        this.setTimelapseFrame(targetIdx, true);
        this.showCommitPopover(this.timelapseIndex, false);
        const ms = this.timelapseMilestones.find((m) => m.index === targetIdx);
        if (ms) this.announce(`Milestone: ${ms.label} (${ms.date})`);
        return;
      }
      if (e.key === "," && this.timelapseOpen) {
        this.stopTimelapsePlayback();
        this.setTimelapseFrame(this.getNextTimelapseIndex(this.timelapseIndex, -1), true);
        return;
      }
      if (e.key === "." && this.timelapseOpen) {
        this.stopTimelapsePlayback();
        this.setTimelapseFrame(this.getNextTimelapseIndex(this.timelapseIndex, 1), true);
        return;
      }
      if (this.surfaceMode === "3d") {
        // Screen-aligned Civ ground pan (respects current camera yaw).
        const step = e.shiftKey ? 9 : 3.6;
        const cosY = Math.cos(this.camera.yaw);
        const sinY = Math.sin(this.camera.yaw);
        if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
          this.cancelCameraAnim();
          this.camera.targetX -= sinY * step;
          this.camera.targetZ -= cosY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowDown") {
          this.cancelCameraAnim();
          this.camera.targetX += sinY * step;
          this.camera.targetZ += cosY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
          this.cancelCameraAnim();
          this.camera.targetX -= cosY * step;
          this.camera.targetZ += sinY * step;
          this.drawCanvas();
        } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
          this.cancelCameraAnim();
          this.camera.targetX += cosY * step;
          this.camera.targetZ -= sinY * step;
          this.drawCanvas();
        } else if (e.key === "q" || e.key === "Q") {
          const curYaw = this.cameraGoal?.yaw ?? this.camera.yaw;
          this.animateCameraTo({ yaw: curYaw - Math.PI * 0.25 }, 180);
        } else if (e.key === "r" || e.key === "R") {
          const curYaw = this.cameraGoal?.yaw ?? this.camera.yaw;
          this.animateCameraTo({ yaw: curYaw + Math.PI * 0.25 }, 180);
        } else if (e.key === "+" || e.key === "=") {
          const curZoom = this.cameraGoal?.zoom ?? this.camera.zoom;
          this.animateCameraTo({ zoom: Math.min(52, curZoom * 1.2) }, 140);
        } else if (e.key === "-") {
          const curZoom = this.cameraGoal?.zoom ?? this.camera.zoom;
          this.animateCameraTo({ zoom: Math.max(3.2, curZoom * 0.84) }, 140);
        } else if (e.key === "0") {
          this.animateCameraTo(createDefaultCamera(this.projection, this.camera.mode), 220);
        }
      }
    });
  }
  renderTopbar() {
    const metricList = [
      { id: "architecture", key: "1", label: "Arch", title: "Height = LOC, Color = Language / Role (Press 1; keeps clusters fixed)" },
      { id: "loc", key: "2", label: "Hotspots", title: "Height = LOC, Color = Churn / Hotspots (Press 2; keeps clusters fixed)" },
      { id: "maturity", key: "3", label: "Maturity", title: "Height = Maturity Depth, Color = Structural Maturity Band (Press 3; keeps clusters fixed)" },
      { id: "verification", key: "4", label: "Verify", title: "Height = LOC, Color = Executed Verification Status (Press 4; keeps clusters fixed)" },
      { id: "coupling", key: "5", label: "Coupling", title: "Height = Import Degree, Color = Fan-In Core vs Fan-Out Orchestrator vs Bidirectional Hub (Press 5; keeps clusters fixed)" }
    ];
    const hasRustFiles = (this.snapshot?.files || []).some((f) => f.language === "rust");
    const clusterList = [
      { id: "home-capability", label: "Capabilities (Home)" },
      { id: "directory-anatomy", label: hasRustFiles ? "Crates / Dirs" : "Packages / Dirs" },
      { id: "dependency-cluster", label: "Import Clusters" },
      { id: "component-architecture", label: "Components" }
    ];
    const metricButtons = metricList.map(
      (m) => `<button type="button" data-lens="${m.id}" aria-pressed="${this.lensId === m.id}" title="${esc(m.title)}">${m.key} ${esc(m.label)}</button>`
    ).join("");
    const clusterOptions = clusterList.map(
      (c) => `<option value="${c.id}" ${this.viewId === c.id ? "selected" : ""}>Cluster: ${esc(c.label)}</option>`
    ).join("");
    const sampleCodeFile = this.snapshot?.files?.find((f) => f.resourceKind === "code")?.path || "src/index.ts";
    const backLinkHtml = this.backHref
      ? `<a class="btn back-link" href="${esc(this.backHref)}" title="Back to ${esc(this.backLabel)}" style="text-decoration:none;color:var(--ink);display:inline-flex;align-items:center;gap:4px;">&larr; ${esc(this.backLabel)}</a>`
      : "";
    this.topbarEl.innerHTML = `
      ${backLinkHtml}
      <div class="brand">
        <span>${esc(this.instanceName || `orrery-${this.snapshot.projectId}`)}</span>
        <span class="rev-chip">${esc(this.snapshot.evaluation.snapshotRevision.slice(0, 7))}</span>
      </div>
      <div class="seg" role="group" aria-label="Building metric lens (preserves clusters)">${metricButtons}</div>
      <label class="sr-only" for="cluster-select">City spatial clustering</label>
      <select id="cluster-select" class="btn" style="padding:4px 8px;font-size:12px;font-weight:600;" title="Spatial clustering axis (default: Capabilities Home — press H to return)">${clusterOptions}</select>
      <form class="jump-form" id="jump-form">
        <label class="sr-only" for="jump-input">Jump to file:line_number or capability</label>
        <input class="jump-input" id="jump-input" type="text" placeholder="/ file:line_number (e.g. ${esc(sampleCodeFile)}:1)" />
        <button class="btn" type="submit">Go</button>
      </form>
      <div class="toolbar-group">
        <button type="button" class="btn ${this.includeDocs ? "btn-active" : ""}" id="toggle-docs" aria-pressed="${this.includeDocs}">Docs</button>
        <button type="button" class="btn ${this.includeVaults ? "btn-active" : ""}" id="toggle-vaults" aria-pressed="${this.includeVaults}">Vaults</button>
        <button type="button" class="btn ${this.includeTests ? "btn-active" : ""}" id="toggle-tests" aria-pressed="${this.includeTests}">Tests</button>
        ${this.timelapse ? `<button type="button" class="btn ${this.timelapseOpen ? "btn-primary" : ""}" id="toggle-timelapse" aria-pressed="${this.timelapseOpen}">Timelapse</button>` : ""}
        <button type="button" class="btn ${this.activeTrace ? "btn-primary" : ""}" id="toggle-traces" aria-pressed="${Boolean(this.activeTrace)}" title="OpenTelemetry OTLP Trace & Floating Flamegraph (REQ-018)">Traces${this.activeTrace ? " \xB7 1" : ""}</button>
        <button type="button" class="btn ${this.activePr ? "btn-primary" : ""}" id="toggle-prs" aria-pressed="${Boolean(this.activePr)}" title="Pull Request Diff & Test-Delta Review (B; REQ-019)">PR${this.activePr ? ` \xB7 ${this.activePr.summary.totalChangedFiles}` : ""}</button>
        <div class="seg" role="group" aria-label="Surface mode">
          <button type="button" data-surface="3d" aria-pressed="${this.surfaceMode === "3d"}" title="Press T">3D</button>
          <button type="button" data-surface="table" aria-pressed="${this.surfaceMode === "table"}" title="Press T">Table</button>
        </div>
        <button type="button" class="btn ${this.schematicMode ? "btn-primary" : ""}" id="toggle-schematic" aria-pressed="${this.schematicMode}" title="Pure Data / Schematic Mode — strip greenery, cranes, and traffic (S)">${this.schematicMode ? "Schematic" : "Diorama"}</button>
        <button type="button" class="btn" id="toggle-theme" title="Toggle Light / Dark Palette">${this.theme === "light" ? "Dark" : "Light"}</button>
        <button type="button" class="btn" id="toggle-drawer">${this.drawerOpen ? "Hide Panel" : "Panel"}</button>
      </div>
    `;
    this.jumpInputEl = this.topbarEl.querySelector("#jump-input");
    this.topbarEl.querySelector("#jump-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleJumpRef(this.jumpInputEl.value);
    });
    this.topbarEl.querySelectorAll("button[data-lens]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchView(this.viewId, btn.dataset.lens));
    });
    this.topbarEl.querySelector("#cluster-select")?.addEventListener("change", (e) => {
      const nextCluster = e.target.value;
      if (nextCluster) this.switchView(nextCluster, this.lensId);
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
    this.topbarEl.querySelector("#toggle-traces")?.addEventListener("click", () => {
      if (this.activeTrace) {
        this.clearActiveTrace();
      } else {
        this.openDefaultOrSampleTrace();
      }
    });
    this.topbarEl.querySelector("#toggle-prs")?.addEventListener("click", () => {
      this.drawerOpen = true;
      this.drawerTab = "pr";
      if (!this.activePr && this.prs.length === 0 && !this.hasTargetRepo) {
        this.loadSamplePr();
      } else {
        this.renderAll();
      }
    });
    this.topbarEl.querySelectorAll("button[data-surface]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.surfaceMode = btn.dataset.surface;
        this.renderAll();
      });
    });
    this.topbarEl.querySelector("#toggle-schematic")?.addEventListener("click", () => {
      this.schematicMode = !this.schematicMode;
      if (this.schematicMode) this.selectedVehicle = null;
      this.announce(this.schematicMode ? "Pure Data / Schematic Mode enabled (zero ambient motion)." : "Living-city diorama cues enabled.");
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-theme").addEventListener("click", () => {
      this.theme = this.theme === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", this.theme);
      this.renderAll();
    });
    this.topbarEl.querySelector("#toggle-drawer").addEventListener("click", (ev) => {
      if (!this.drawerOpen) {
        this.lastFocusTriggerEl = ev.currentTarget instanceof HTMLElement ? ev.currentTarget : null;
      }
      this.drawerOpen = !this.drawerOpen;
      this.renderAll();
      if (!this.drawerOpen) this.restoreFocusToTrigger();
    });
  }
  renderContextStrip() {
    const p = this.projection;
    const a = p.aggregates;
    const cov = this.classificationCoverage;
    const covNotApplicable = Boolean(cov && (cov.applicable === false || cov.totalCodeFiles === 0));
    const covPct = cov ? (cov.coverageRatio * 100).toFixed(1) : "0.0";
    const barPct = Math.round(this.minClassificationBar * 100);
    const covBadgeHtml = cov ? (
      covNotApplicable
        ? `<span class="badge badge-unknown" id="cls-bar-badge" title="No code files observed in snapshot (VIS-2: never rendered as 100% green)">Domains N/A (0 code files)</span>`
        : `
      <span class="badge ${cov.meetsBar ? "badge-observed" : "badge-error"}" id="cls-bar-badge" title="${cov.meetsBar ? "Meets minimum domain classification bar" : "Below minimum bar — submit a deterministic rule-based classifier"}">
        Domains ${covPct}% (${cov.classifiedCodeFiles}/${cov.totalCodeFiles}) ${cov.meetsBar ? "\u2265" : "<"} ${barPct}%
      </span>
      <label class="sr-only" for="min-bar-select">Minimum domain classification bar</label>
      <select id="min-bar-select" class="btn" style="padding:2px 5px;font-size:11px;" title="Minimum classified domains bar">
        ${[80, 85, 90, 95, 100].map((v) => `<option value="${v / 100}" ${Math.round(this.minClassificationBar * 100) === v ? "selected" : ""}>Bar ${v}%</option>`).join("")}
      </select>
      ${this.hasDefaultClassifier ? `<button type="button" class="btn ${this.classifierSpec ? "btn-active" : ""}" id="btn-toggle-classifier" style="padding:2px 6px;font-size:11px;" title="Compare checked-in deterministic rules vs raw header citations">${this.classifierSpec ? "Rules" : "Raw headers"}</button>` : ""}
    `) : "";
    const declaredRange = this.timelapse?.declaredCommitRange;
    const declaredRangeBadgeHtml =
      declaredRange && declaredRange.omittedOlderCommits > 0
        ? `<span class="badge badge-unknown" id="declared-history-badge" title="Declared commit-range history (RFC9-49 / RFC9-57; zero silent downsampling)">History: last ${declaredRange.capturedCommits}/${declaredRange.totalAvailableCommits} (${declaredRange.omittedOlderCommits} older omitted)</span>`
        : "";
    const hiddenBannerHtml = p.hiddenItems && p.hiddenItems.hiddenCount > 0 && p.hiddenItems.persistentBanner
      ? `<span class="badge badge-warn" id="hidden-items-banner" title="Personal filter active (RFC9-13)">${esc(p.hiddenItems.persistentBanner)}</span>`
      : "";
    // Persistent broken/stale freshness disclosure badge (survives reload & temporary toast dismissal; `agy R2-1 D-1`, `Codex R2-1 D4`).
    const headFreshness = this.headSnapshot?.evaluation?.freshness || p.evaluation?.freshness || "fresh";
    const headSourceLabel = this.headSnapshot?.evaluation?.sourceLabel || p.evaluation?.sourceLabel || "";
    const freshnessBadgeHtml =
      headFreshness === "broken"
        ? `<span class="badge badge-error" id="freshness-badge" role="status" title="${esc(headSourceLabel)}">Freshness: BROKEN · last-good preserved</span>`
        : headFreshness === "stale"
          ? `<span class="badge badge-warn" id="freshness-badge" role="status" title="${esc(headSourceLabel)}">Freshness: STALE</span>`
          : "";
    const historyFidelity =
      this.timelapse?.gitHistoryFidelity ||
      this.headSnapshot?.evaluation?.gitHistoryFidelity ||
      p.evaluation?.gitHistoryFidelity ||
      null;
    const historyFidelityBadgeHtml =
      historyFidelity === "unknown"
        ? `<span class="badge badge-unknown" id="history-fidelity-badge" role="status" title="Git history completeness probe failed; clone completeness is Unknown (VIS-2)">History completeness: Unknown</span>`
        : "";
    const canvasFallbackBannerHtml =
      this.surfaceMode === "3d" && this.renderer && this.renderer.isWebGL === false && (this.activePr || this.activeTrace)
        ? `<span class="badge badge-unknown" id="canvas2d-overlay-notice" role="status" title="Canvas2D fallback renders simplified spatial markers; open Table for full co-equal parity">Canvas2D fallback · <button type="button" class="btn btn-mini" id="btn-canvas2d-table" style="padding:0 5px;font-size:10.5px;">Open Table</button></span>`
        : "";
    this.contextStripEl.className = p.isHomeGeography ? "context-strip" : "context-strip analytical";
    const left = p.isHomeGeography ? `<strong>${esc(p.viewTitle)}</strong>
         <span>as-of <span class="mono">${esc(p.evaluation.asOfInstant.slice(0, 10))}</span></span>
         <span>${a.totalBuildings} parcels \xB7 ${a.observedBuildings} Observed \xB7 ${a.unknownBuildings} Unknown${a.vacantCapabilities > 0 ? ` \xB7 ${a.vacantCapabilities} vacant specs` : ""}${a.vaultCollapsedFiles > 0 ? ` \xB7 ${a.vaultCollapsedFiles} in ${a.vaultBuildings} vaults` : ""}</span>${freshnessBadgeHtml}${historyFidelityBadgeHtml}${declaredRangeBadgeHtml}${hiddenBannerHtml}${canvasFallbackBannerHtml}` : `<strong>${esc(p.analyticalMarker)}</strong>${freshnessBadgeHtml}${historyFidelityBadgeHtml}${declaredRangeBadgeHtml}${hiddenBannerHtml}${canvasFallbackBannerHtml}`;
    const providerBadgeHtml = this.declaredProviders.length > 0
      ? `<span class="badge badge-observed" title="SEC-2 / RFC5-14 declared egress providers">Providers: ${esc(this.declaredProviders.map((pr) => `${pr.label} (${pr.declaredBy})`).join(", "))}</span>`
      : `<span class="badge badge-unknown" title="SEC-2 / RFC5-14: no declared egress provider — LLM inference degrades to Unknown (unconsented-source-or-provider)">Egress: none declared (Unknown)</span>`;
    const pendingConfHtml = this.pendingConfirmation
      ? `<form id="pending-conf-form" class="badge badge-warn" style="display:inline-flex;align-items:center;gap:5px;" role="alert">
           <span>Confirm ${esc(this.pendingConfirmation.label)} (VIS-4):</span>
           <label class="sr-only" for="pending-conf-ref">Recorded VIS-4 adoptionRef</label>
           <input id="pending-conf-ref" type="text" placeholder="A-545" style="width:76px;padding:1px 4px;font-size:11px;" />
           <button type="submit" class="btn btn-primary btn-mini">Confirm</button>
           <button type="button" class="btn btn-mini" id="pending-conf-cancel">Cancel</button>
         </form>`
      : "";
    const right = p.isHomeGeography ? `${pendingConfHtml}${covBadgeHtml}${providerBadgeHtml}<span class="mono">${esc(p.layoutVersion)} \xB7 ${this.mode === "live" ? "SSE live" : "offline"}</span>` : `${pendingConfHtml}<span>${a.totalBuildings} parcels (${a.observedBuildings} Observed \xB7 ${a.unknownBuildings} Unknown)</span>
         <button type="button" class="btn btn-primary" id="btn-return-home">Return to Home (H)</button>`;
    this.contextStripEl.innerHTML = `<div class="context-left">${left}</div><div class="context-right">${right}</div>`;
    this.contextStripEl.querySelector("#btn-return-home")?.addEventListener("click", () => this.switchView("home-capability"));
    this.contextStripEl.querySelector("#min-bar-select")?.addEventListener("change", (e) => {
      const val = Number.parseFloat(e.target.value);
      if (Number.isFinite(val)) {
        this.lastFocusTriggerEl = e.target instanceof HTMLElement ? e.target : null;
        this.pendingConfirmation = {
          kind: "coverage-bar-update",
          label: `coverage bar -> ${Math.round(val * 100)}%`,
          evaluationId: `${this.projection.evaluation.snapshotRevision}@${this.projection.evaluation.asOfInstant}`,
          layoutVersion: this.projection.layoutVersion ?? "v1",
          requestedMinBar: val,
        };
        this.renderContextStrip();
        this.contextStripEl.querySelector("#pending-conf-ref")?.focus();
      }
    });
    this.contextStripEl.querySelector("#pending-conf-form")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const conf = this.pendingConfirmation;
      const refInput = this.contextStripEl.querySelector("#pending-conf-ref");
      const ref = refInput instanceof HTMLInputElement ? refInput.value.trim() : "";
      this.pendingConfirmation = null;
      if (conf) void this.updateMinClassificationBar(conf.requestedMinBar, ref);
      this.restoreFocusToTrigger();
    });
    this.contextStripEl.querySelector("#pending-conf-cancel")?.addEventListener("click", () => {
      this.pendingConfirmation = null;
      this.renderContextStrip();
      this.restoreFocusToTrigger();
    });
    this.contextStripEl.querySelector("#btn-toggle-classifier")?.addEventListener("click", () => {
      void this.toggleClassifierMode(this.classifierSpec ? "header-only" : "default-rules");
    });
    this.contextStripEl.querySelector("#btn-canvas2d-table")?.addEventListener("click", () => {
      this.surfaceMode = "table";
      this.renderAll();
    });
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
        <button type="button" data-cam="iso" aria-pressed="${this.camera.mode === "iso"}" title="Isometric 3D diorama view">Isometric</button>
        <button type="button" data-cam="civ" aria-pressed="${this.camera.mode === "civ"}" title="Orthogonal Civilization-style grid view">Civ</button>
        <button type="button" data-cam="perspective" aria-pressed="${this.camera.mode === "perspective"}" title="Low-angle street view">Street</button>
        <button type="button" data-cam="plan" aria-pressed="${this.camera.mode === "plan"}" title="Top-down plan view">Top-Down</button>
      </div>
      <div class="seg" role="group" aria-label="Zoom">
        <button type="button" id="btn-zoom-in" aria-label="Zoom in" title="Zoom in (+)">+</button>
        <button type="button" id="btn-zoom-out" aria-label="Zoom out" title="Zoom out (-)">−</button>
      </div>
      <button type="button" class="btn" id="btn-cam-reset" title="Reset camera (0)">Reset</button>
    `;
    this.cameraBarEl.querySelector("#btn-zoom-in").addEventListener("click", () => {
      const curZoom = this.cameraGoal?.zoom ?? this.camera.zoom;
      this.animateCameraTo({ zoom: Math.min(52, curZoom * 1.25) }, 150);
    });
    this.cameraBarEl.querySelector("#btn-zoom-out").addEventListener("click", () => {
      const curZoom = this.cameraGoal?.zoom ?? this.camera.zoom;
      this.animateCameraTo({ zoom: Math.max(3.2, curZoom * 0.8) }, 150);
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
        this.animateCameraTo({ mode, yaw: fresh.yaw, pitch: fresh.pitch }, 200);
        this.renderStageChrome();
      });
    });
    this.cameraBarEl.querySelector("#btn-cam-reset").addEventListener("click", () => {
      this.animateCameraTo(createDefaultCamera(this.projection, this.camera.mode), 220);
    });
    const pinnedB = this.pinnedFileId ? this.projection.buildings.find((b) => b.fileId === this.pinnedFileId) : null;
    const pinHtml = pinnedB ? `
        <div class="pin-pill">
          <strong>Pinned:</strong> <span class="mono">${esc(pinnedB.label)}</span>
          <span>in ${esc(pinnedB.districtLabel)}</span>
          <button type="button" class="btn" id="btn-pin-focus">Focus (F)</button>
          <button type="button" class="btn" id="btn-pin-clear">Unpin</button>
        </div>
      ` : "";

    let overlayHtml = "";
    let curStoryStep = null;
    let curRefKey = "";
    if (this.activeStory !== null) {
      const curIdx = this.activeStoryStepIndex ?? 1;
      curStoryStep = this.activeStory.steps.find((s) => s.index === curIdx) ?? this.activeStory.steps[0];
      const inEdge = this.activeStory.edges.find((e) => e.toStep === curStoryStep.index) ?? null;
      const stepPath = curStoryStep.resolution.ref?.path || null;
      const stepResolved = curStoryStep.resolution.status === "resolved" && Boolean(stepPath);
      const stepLine = curStoryStep.resolution.ref?.line ?? 1;
      curRefKey = stepResolved ? this.refKeyFor(stepPath, stepLine) : curStoryStep.rawRef;
      const excerptEntry = stepResolved ? this.getCachedExcerpt(stepPath, stepLine) : null;
      if (stepResolved && !excerptEntry) {
        this.ensureSourceExcerpt(stepPath, stepLine);
      }
      const detectedSym = excerptEntry?.status === "ok" ? excerptEntry.excerpt.enclosingSymbol : null;
      const headingSym = curStoryStep.symbol || detectedSym || curStoryStep.rawRef;
      const edgeBadge = inEdge
        ? `<span class="badge ${inEdge.epistemicLabel === "observed" ? "badge-observed" : inEdge.epistemicLabel === "inferred" ? "badge-inferred" : "badge-error"}">${esc(inEdge.fromStep)}\u2192${esc(inEdge.toStep)} ${esc(inEdge.basis)}</span>`
        : `<span class="badge ${stepResolved ? "badge-observed" : "badge-error"}">${stepResolved ? "Entry step" : esc(curStoryStep.resolution.status)}</span>`;
      const userAnns = this.annotationsByRef.get(curRefKey) || [];

      if (this.storyOverlayMinimized) {
        overlayHtml = `
          <div class="pin-pill" style="border-color:var(--accent);" id="story-overlay-min">
            <strong>Step ${curStoryStep.index}/${this.activeStory.steps.length}:</strong>
            <span class="mono">${esc(headingSym)}</span>
            <button type="button" class="btn btn-primary" id="so-expand">Show Code</button>
          </div>
        `;
      } else {
        const noteHtml = this.showAnnotations && curStoryStep.note
          ? `<div class="story-overlay-note"><span class="badge badge-inferred" style="margin-right:5px;">Inferred note</span>${esc(curStoryStep.note)}</div>`
          : "";
        const extraAnnsHtml = !stepResolved && this.showAnnotations && userAnns.length > 0
          ? `<div class="user-ann-list">${userAnns.map((a) => `<div class="user-ann-item"><strong>${esc(a.author)}:</strong><span>${esc(a.text)}</span></div>`).join("")}</div>`
          : "";
        const annFormHtml = this.annotatingRef === curRefKey
          ? `<form class="ann-form" id="so-ann-form">
               <label class="sr-only" for="so-ann-input">Add annotation for ${esc(curRefKey)}</label>
               <input id="so-ann-input" class="jump-input" type="text" maxlength="600" placeholder="Add note for ${esc(curRefKey)}..." autocomplete="off" />
               <button type="submit" class="btn btn-primary">Save</button>
               <button type="button" class="btn" id="so-ann-cancel">Cancel</button>
             </form>`
          : "";
        const codeHtml = stepResolved
          ? this.renderCodeWindowHtml(excerptEntry, { compact: false, hideMetaBar: true, refKey: curRefKey, fallbackLine: stepLine })
          : `<div class="code-meta-bar" style="padding:10px;"><span style="color:var(--err-ink);"><strong>${esc(curStoryStep.resolution.status)}:</strong> ${esc(curStoryStep.resolution.detail)}</span></div>`;
        const fnMeta = excerptEntry?.status === "ok"
          ? `L${excerptEntry.excerpt.fnStartLine}\u2013${excerptEntry.excerpt.fnEndLine} \xB7 ${esc(excerptEntry.excerpt.language)} @ ${esc(excerptEntry.excerpt.revision.slice(0, 7))}`
          : "";

        overlayHtml = `
          <section class="story-overlay-card" id="story-overlay-card" style="width:${this.storyOverlayWidth}px;height:${this.storyOverlayHeight}px;" aria-label="Active story function and source overlay">
            <div class="story-overlay-head">
              <div class="story-overlay-top">
                <div class="story-overlay-title">
                  <span class="badge badge-observed">${curStoryStep.index}/${this.activeStory.steps.length}</span>
                  <span class="story-overlay-sym" title="${esc(headingSym)}">${esc(headingSym)}</span>
                </div>
                <div class="story-overlay-actions">
                  <button type="button" class="btn btn-mini" id="so-prev" title="Previous step ([)">\u25C0</button>
                  <button type="button" class="btn btn-mini" id="so-next" title="Next step (])">\u25B6</button>
                  <button type="button" class="btn btn-mini ${this.showAnnotations ? "btn-active" : ""}" id="so-toggle-notes" aria-pressed="${this.showAnnotations}" title="Toggle annotations">Notes</button>
                  <button type="button" class="btn btn-mini" id="so-add-note" title="Attach annotation to this line">+ Note</button>
                  <button type="button" class="btn btn-mini" id="so-size-toggle" title="${this.storyOverlayExpanded ? "Restore compact size" : "Expand code window"}">${this.storyOverlayExpanded ? "\u2921" : "\u2922"}</button>
                  <button type="button" class="btn btn-mini" id="so-minimize" title="Minimize code overlay">\u2212</button>
                </div>
              </div>
              <div class="story-overlay-sub">
                <span style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;">
                  <span class="mono">${esc(curStoryStep.rawRef)}</span>
                  ${edgeBadge}
                  ${userAnns.length > 0 ? `<span class="badge badge-inferred">${userAnns.length} note${userAnns.length === 1 ? "" : "s"}</span>` : ""}
                </span>
                ${fnMeta ? `<span class="mono" style="font-size:10.5px;">${fnMeta}</span>` : ""}
              </div>
            </div>
            ${noteHtml}
            ${extraAnnsHtml}
            ${annFormHtml}
            ${codeHtml}
            <div class="story-resize-grip" id="so-resize-grip" title="Drag to resize code window" aria-hidden="true">
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M10 1L1 10M10 5L5 10M10 9L9 10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
            </div>
          </section>
        `;
      }
    }

    const propPillHtml = this.activeProposal !== null ? `
        <div class="pin-pill" id="proposal-stage-pill" style="max-width:390px;flex-wrap:wrap;border-style:dashed;border-color:${this.activeProposal.workState === "in-progress" ? "#c77416" : "#0d84a6"};">
          <span class="badge badge-inferred">${this.activeProposal.workState === "in-progress" ? "In-Progress" : "Proposed"} \xB7 Hollow</span>
          <strong style="font-size:11.5px;">${esc(this.activeProposal.title)}</strong>
          <span class="mono">+${this.activeProposal.summaryStats.totalEstimatedAddedLines}L \xB7 @${esc(this.activeProposal.provenance.baseRevision.slice(0, 7))}</span>
          <button type="button" class="btn" id="btn-prop-clear">Clear</button>
        </div>
      ` : "";

    this.pinOverlayEl.innerHTML = `${pinHtml}${propPillHtml}${overlayHtml}`;
    if (this.activeProposal !== null) {
      this.pinOverlayEl.querySelector("#btn-prop-clear")?.addEventListener("click", () => this.clearProposal());
    }
    if (pinnedB) {
      this.pinOverlayEl.querySelector("#btn-pin-focus").addEventListener("click", () => this.focusBuilding(pinnedB, false));
      this.pinOverlayEl.querySelector("#btn-pin-clear").addEventListener("click", () => {
        this.pinnedFileId = null;
        this.pinnedOrigin = null;
        this.renderAll();
      });
    }
    if (this.activeStory !== null && curStoryStep) {
      const cardEl = this.pinOverlayEl.querySelector("#story-overlay-card");
      cardEl?.addEventListener("pointerdown", (e) => e.stopPropagation());
      this.pinOverlayEl.querySelector("#so-expand")?.addEventListener("click", (ev) => {
        this.lastFocusTriggerEl = ev.currentTarget instanceof HTMLElement ? ev.currentTarget : null;
        this.storyOverlayMinimized = false;
        this.renderStageChrome();
        if (this.drawerOpen && this.drawerTab === "stories") this.renderStoriesTab();
      });
      this.pinOverlayEl.querySelector("#so-minimize")?.addEventListener("click", () => {
        this.storyOverlayMinimized = true;
        this.renderStageChrome();
        if (this.drawerOpen && this.drawerTab === "stories") this.renderStoriesTab();
        const expBtn = this.pinOverlayEl.querySelector("#so-expand");
        if (expBtn instanceof HTMLElement) expBtn.focus();
        else this.restoreFocusToTrigger();
      });
      this.pinOverlayEl.querySelector("#so-prev")?.addEventListener("click", () => {
        this.selectStoryStep(curStoryStep.index <= 1 ? this.activeStory.steps.length : curStoryStep.index - 1);
      });
      this.pinOverlayEl.querySelector("#so-next")?.addEventListener("click", () => {
        this.selectStoryStep(curStoryStep.index >= this.activeStory.steps.length ? 1 : curStoryStep.index + 1);
      });
      this.pinOverlayEl.querySelector("#so-toggle-notes")?.addEventListener("click", () => {
        this.showAnnotations = !this.showAnnotations;
        this.renderStageChrome();
        if (this.drawerOpen && this.drawerTab === "inspect") this.renderInspectTab();
      });
      this.pinOverlayEl.querySelector("#so-add-note")?.addEventListener("click", () => {
        this.annotatingRef = this.annotatingRef === curRefKey ? null : curRefKey;
        this.renderStageChrome();
        this.pinOverlayEl.querySelector("#so-ann-input")?.focus();
      });
      this.pinOverlayEl.querySelector("#so-ann-cancel")?.addEventListener("click", () => {
        this.annotatingRef = null;
        this.renderStageChrome();
      });
      this.pinOverlayEl.querySelector("#so-ann-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = this.pinOverlayEl.querySelector("#so-ann-input")?.value || "";
        void this.saveAnnotation(curRefKey, val);
      });
      this.pinOverlayEl.querySelector("#so-size-toggle")?.addEventListener("click", () => {
        this.storyOverlayExpanded = !this.storyOverlayExpanded;
        this.storyOverlayWidth = this.storyOverlayExpanded ? Math.min(760, Math.max(580, window.innerWidth - 430)) : 520;
        this.storyOverlayHeight = this.storyOverlayExpanded ? Math.min(580, Math.max(460, window.innerHeight - 180)) : 390;
        this.renderStageChrome();
      });
      const gripEl = this.pinOverlayEl.querySelector("#so-resize-grip");
      if (gripEl && cardEl) {
        gripEl.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const startX = ev.clientX;
          const startY = ev.clientY;
          const startW = cardEl.getBoundingClientRect().width;
          const startH = cardEl.getBoundingClientRect().height;
          const maxW = Math.max(380, window.innerWidth - 410);
          const maxH = Math.max(240, window.innerHeight - 150);
          const onMove = (mv) => {
            const nextW = Math.round(Math.max(340, Math.min(maxW, startW + (mv.clientX - startX))));
            const nextH = Math.round(Math.max(210, Math.min(maxH, startH + (mv.clientY - startY))));
            this.storyOverlayWidth = nextW;
            this.storyOverlayHeight = nextH;
            cardEl.style.width = `${nextW}px`;
            cardEl.style.height = `${nextH}px`;
          };
          const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
        });
      }
      this.centerCodeWindows(this.pinOverlayEl);
    }
    const hEntry = this.projection.legend.entries.find((e) => e.channel === "height");
    const cEntry = this.projection.legend.entries.find((e) => e.channel === "color");
    const pEntry = this.projection.legend.entries.find((e) => e.channel === "proximity");
    const stopsHtml = (cEntry?.paletteStops ?? []).slice(0, 6).map(
      (s) => `<span><span class="swatch ${s.label.includes("Unknown") ? "swatch-hatch" : ""}" style="background:${esc(s.color)}"></span> ${esc(s.label)}</span>`
    ).join("");
    const arrowLegendHtml = this.renderArrowLegendHtml();
    const diffLegendHtml = this.timelapseOpen ? `
      <div class="legend-arrows" id="legend-timelapse-diff">
        <strong>Diff:</strong>
        <span><span class="swatch" style="background:${this.theme === "dark" ? "#44e6b4" : "#109b72"}"></span> Added</span>
        <span><span class="swatch" style="background:${this.theme === "dark" ? "#f7bc45" : "#df8b16"}"></span> Grew (+LOC cap)</span>
        <span><span class="swatch" style="background:transparent;border:1.5px dashed ${this.theme === "dark" ? "#ff6b98" : "#d13a67"}"></span> Shrunk (cut cap)</span>
        <span><span class="swatch" style="background:transparent;border:1.5px dashed ${this.theme === "dark" ? "#ff5c72" : "#c93245"}"></span> Deleted (ghost)</span>
      </div>
    ` : "";
    const hlLegendHtml = this.personalHighlightState && (this.personalHighlightState.highlightedBuildingIds.length > 0 || this.personalHighlightState.crossSurfaceHighlights.length > 0)
      ? `<div style="margin-top:4px;color:var(--muted);font-size:10.5px;">${esc(this.personalHighlightState.legendLabel)} (${this.personalHighlightState.highlightedBuildingIds.length} highlighted)</div>`
      : "";
    this.legendMiniEl.innerHTML = `
      <div><strong>Height:</strong> ${esc(hEntry?.title.replace(/^Block height — /u, "") ?? "")}</div>
      <div><strong>Proximity:</strong> ${esc(pEntry?.title.replace(/^Proximity — /u, "") ?? "")}</div>
      <div class="legend-mini-row">${stopsHtml}</div>
      ${diffLegendHtml}
      ${arrowLegendHtml}
      ${hlLegendHtml}
      ${this.projection.isHomeGeography ? `<div style="margin-top:4px;color:var(--muted);font-size:10.5px;">1) Containment inside border \xB7 2) Relatedness across arterial \xB7 3) Residual adjacency = no meaning (RFC9-9(a)).</div>` : ""}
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
    this.renderVehicleCard();
    this.renderFlamegraphPanel();
  }
  stopTracePlayback() {
    this.tracePlaying = false;
    if (this.tracePlayRaf) {
      window.cancelAnimationFrame(this.tracePlayRaf);
      this.tracePlayRaf = 0;
    }
  }
  upsertAndActivateTrace(compiledTrace, focusFirst = true) {
    if (!compiledTrace || !Array.isArray(compiledTrace.spans) || compiledTrace.spans.length === 0) return;
    this.stopTracePlayback();
    this.activeStory = null;
    this.activeStoryInput = null;
    this.activeStoryStepIndex = null;
    const idx = this.traces.findIndex((t) => t.id === compiledTrace.id);
    if (idx >= 0) this.traces[idx] = compiledTrace;
    else this.traces.unshift(compiledTrace);
    this.activeTrace = compiledTrace;
    this.tracePanelMinimized = false;
    const firstSpan = compiledTrace.spans[0];
    this.activeTraceSpanId = firstSpan?.spanId ?? null;
    this.tracePlayheadMs = firstSpan?.startMs ?? 0;
    this.showToast(
      `${compiledTrace.syntheticSample ? "[Synthetic sample] " : ""}${compiledTrace.title} — ${compiledTrace.spanCount} spans (${compiledTrace.mappedObservedCount} Observed, ${compiledTrace.mappedInferredCount} Inferred, ${compiledTrace.externalUnmappedCount} External)`
    );
    this.renderAll();
    if (focusFirst && firstSpan) {
      this.selectTraceSpan(firstSpan.spanId, true);
    }
  }
  openDefaultOrSampleTrace() {
    if (this.traces.length > 0) {
      this.upsertAndActivateTrace(this.traces[0], true);
      return;
    }
    if (this.snapshot?.projectId === "ontological") {
      const sample = compileOtlpTrace(this.snapshot, this.projection, buildSampleOntologicalOtlpTrace(), {
        title: "Sample OTLP Trace: Engine::commit \u2192 SQLite \u2192 Outbox \u2192 Projection",
        sourceLabel: "Synthetic OTLP sample trace (demonstration)",
        syntheticSample: true
      });
      this.upsertAndActivateTrace(sample, true);
      return;
    }
    this.drawerOpen = true;
    this.drawerTab = "stories";
    this.showToast("Paste an OTLP JSON trace or pull a Tempo traceId in the Stories & Traces panel.");
    this.renderAll();
  }
  clearActiveTrace() {
    this.stopTracePlayback();
    this.activeTrace = null;
    this.activeTraceSpanId = null;
    if (this.mode === "live") {
      void this.apiFetch("/api/traces/active", { method: "DELETE" }).catch(() => {
      });
    }
    this.renderAll();
  }
  selectTraceSpan(spanId, panCamera = true) {
    if (!this.activeTrace) return;
    const sp = this.activeTrace.spans.find((s) => s.spanId === spanId);
    if (!sp) return;
    this.activeTraceSpanId = sp.spanId;
    this.tracePlayheadMs = sp.startMs;
    if (sp.buildingId) {
      const b = this.projection.buildings.find((item) => item.id === sp.buildingId);
      if (b) {
        this.selectedBuildingId = b.id;
        this.selectedDistrictId = null;
        this.inspectedLine = sp.line ?? 1;
        if (b.resourceKind !== "vault") this.ensureSourceExcerpt(b.path, this.inspectedLine);
        if (panCamera) {
          this.animateCameraTo({
            targetX: b.x + b.width * 0.5,
            targetZ: b.z + b.depth * 0.5,
            zoom: Math.max(this.camera.zoom, 13.5)
          }, 220);
        }
      }
    }
    this.renderFlamegraphPanel();
    this.drawCanvas();
    if (this.drawerOpen && this.drawerTab === "inspect") this.renderInspectTab();
  }
  stepActiveTrace(delta) {
    if (!this.activeTrace || !this.activeTrace.spans.length) return;
    this.stopTracePlayback();
    const spans = this.activeTrace.spans;
    const curIdx = Math.max(0, spans.findIndex((s) => s.spanId === this.activeTraceSpanId));
    const nextIdx = (curIdx + delta + spans.length) % spans.length;
    this.selectTraceSpan(spans[nextIdx].spanId, true);
  }
  setTracePlayhead(ms, panCamera = false) {
    if (!this.activeTrace || !this.activeTrace.spans.length) return;
    const clamped = Math.max(0, Math.min(this.activeTrace.totalDurationMs, ms));
    this.tracePlayheadMs = clamped;
    const activeAtMs = this.activeTrace.spans.filter((s) => s.startMs <= clamped && s.endMs >= clamped);
    let chosen = null;
    if (activeAtMs.length > 0) {
      activeAtMs.sort((a, b) => b.depth - a.depth || b.startMs - a.startMs);
      chosen = activeAtMs[0];
    } else {
      const started = this.activeTrace.spans.filter((s) => s.startMs <= clamped);
      chosen = started[started.length - 1] ?? this.activeTrace.spans[0];
    }
    const spanChanged = Boolean(chosen && chosen.spanId !== this.activeTraceSpanId);
    if (chosen && spanChanged) {
      this.activeTraceSpanId = chosen.spanId;
      if (chosen.buildingId) {
        const b = this.projection.buildings.find((item) => item.id === chosen.buildingId);
        if (b) {
          this.selectedBuildingId = b.id;
          this.inspectedLine = chosen.line ?? 1;
          if (panCamera) {
            this.animateCameraTo({ targetX: b.x + b.width * 0.5, targetZ: b.z + b.depth * 0.5 }, 200);
          }
        }
      }
    }
    const phEl = this.flamegraphPanelEl?.querySelector("#fg-playhead");
    const scEl = this.flamegraphPanelEl?.querySelector("#fg-scrubber");
    const tmEl = this.flamegraphPanelEl?.querySelector("#fg-playhead-label");
    const pct = this.activeTrace.totalDurationMs > 0 ? (clamped / this.activeTrace.totalDurationMs) * 100 : 0;
    if (phEl) phEl.style.left = `${pct.toFixed(2)}%`;
    if (scEl && document.activeElement !== scEl) scEl.value = String(Math.round(pct * 10));
    if (tmEl) {
      tmEl.textContent = this.activeTrace.totalDurationUnknown
        ? "Timing Unknown"
        : `${clamped.toFixed(1)}ms / ${this.activeTrace.totalDurationMs.toFixed(1)}ms`;
    }
    if (spanChanged) {
      this.renderFlamegraphPanel();
      this.drawCanvas();
    }
  }
  toggleTracePlayback() {
    if (!this.activeTrace) return;
    if (this.tracePlaying) {
      this.stopTracePlayback();
      this.renderFlamegraphPanel();
      return;
    }
    if (prefersReducedMotion()) {
      this.stepActiveTrace(1);
      return;
    }
    this.tracePlaying = true;
    if (this.tracePlayheadMs >= this.activeTrace.totalDurationMs - 0.05) {
      this.tracePlayheadMs = 0;
    }
    this.tracePlayLastTs = performance.now();
    this.renderFlamegraphPanel();
    const tick = (now) => {
      if (!this.tracePlaying || !this.activeTrace) return;
      const dtSec = Math.min(0.08, Math.max(0.001, (now - this.tracePlayLastTs) / 1000));
      this.tracePlayLastTs = now;
      const traceMsPerSec = (this.activeTrace.totalDurationMs / 6.0) * this.traceSpeed;
      const nextMs = this.tracePlayheadMs + dtSec * traceMsPerSec;
      if (nextMs >= this.activeTrace.totalDurationMs) {
        this.setTracePlayhead(this.activeTrace.totalDurationMs, true);
        this.stopTracePlayback();
        this.renderFlamegraphPanel();
        return;
      }
      this.setTracePlayhead(nextMs, true);
      this.tracePlayRaf = window.requestAnimationFrame(tick);
    };
    this.tracePlayRaf = window.requestAnimationFrame(tick);
  }
  async submitOtlpJsonText(rawText, titleHint) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      this.showToast("Invalid OTLP JSON syntax.", true);
      return;
    }
    if (this.mode === "live") {
      const op = this.captureOpContext();
      try {
        const res = await this.apiFetch("/api/traces/otlp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trace: parsed, title: titleHint || undefined })
        });
        const data = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "OTLP trace submission failed",
          onSuccess: () => {
            if (typeof data.overlayVersion === "number") {
              this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
            }
            this.upsertAndActivateTrace(data.trace, true);
          }
        });
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
      }
      return;
    }
    try {
      const compiled = compileOtlpTrace(this.snapshot, this.projection, parsed, {
        ...(titleHint ? { title: titleHint } : {}),
        sourceLabel: "Imported OTLP JSON (local)"
      });
      this.upsertAndActivateTrace(compiled, true);
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : String(err), true);
    }
  }
  async submitTempoImport(traceId, tempoUrl) {
    if (__ORRERY_OFFLINE_ONLY__ || this.mode !== "live") {
      this.showToast("Tempo pull requires live Orrery daemon mode; paste OTLP JSON in offline mode.", true);
      return;
    }
    const op = this.captureOpContext();
    try {
      const res = await this.apiFetch("/api/traces/tempo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traceId: String(traceId || "").trim(), tempoUrl: String(tempoUrl || "").trim() })
      });
      const data = await res.json().catch(() => ({}));
      this.applyLiveRequestReply(op, {
        ok: res.ok,
        errorMessage: data.error || "Tempo import failed",
        onSuccess: () => {
          if (typeof data.overlayVersion === "number") {
            this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
          }
          this.upsertAndActivateTrace(data.trace, true);
        }
      });
    } catch (err) {
      this.applyLiveRequestReply(op, {
        ok: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      });
    }
  }
  renderFlamegraphPanel() {
    if (!this.flamegraphPanelEl) return;
    const t = this.activeTrace;
    if (!t || this.surfaceMode !== "3d") {
      this.flamegraphPanelEl.style.display = "none";
      this.stage3dEl?.style.setProperty("--fg-offset", "0px");
      return;
    }
    this.flamegraphPanelEl.style.display = "flex";
    this.flamegraphPanelEl.className = this.tracePanelMinimized ? "flamegraph-panel minimized" : "flamegraph-panel";
    if (!this.tracePanelMinimized) {
      this.flamegraphPanelEl.style.height = `${this.tracePanelHeightPx}px`;
      this.stage3dEl?.style.setProperty("--fg-offset", `${this.tracePanelHeightPx + 14}px`);
    } else {
      this.stage3dEl?.style.setProperty("--fg-offset", "52px");
    }
    const selSpan = t.spans.find((s) => s.spanId === this.activeTraceSpanId) ?? t.spans[0];
    // Pre-group spans by depth in ONE O(N) pass instead of rescanning the full span array per depth (`Codex Simpl #10`).
    const spansByDepth = new Map();
    let maxDepth = 0;
    for (const sp of t.spans) {
      if (sp.depth > maxDepth) maxDepth = sp.depth;
      let list = spansByDepth.get(sp.depth);
      if (!list) {
        list = [];
        spansByDepth.set(sp.depth, list);
      }
      list.push(sp);
    }
    // Keep visual bar scaling >= 0.01 purely in the renderer while showing `Unknown` when all spans lack timing (`Codex E11`, `VIS-2`).
    const totalTimingUnknown = t.totalDurationUnknown === true;
    const totalMs = Math.max(0.01, t.totalDurationMs);
    const displayTotalMs = typeof t.totalDurationMs === "number" && Number.isFinite(t.totalDurationMs) ? t.totalDurationMs : 0;
    const playPct = Math.max(0, Math.min(100, (this.tracePlayheadMs / totalMs) * 100));

    let rowsHtml = "";
    for (let d = 0; d <= maxDepth; d += 1) {
      const depthSpans = spansByDepth.get(d) || [];
      const barsHtml = depthSpans.map((sp) => {
        const leftPct = Math.max(0, Math.min(98.5, (sp.startMs / totalMs) * 100));
        const widthPct = Math.max(1.8, Math.min(100 - leftPct, (sp.durationMs / totalMs) * 100));
        const tierCls = sp.statusCode === "ERROR"
          ? "status-error"
          : sp.mappingTier === "observed-code-location"
            ? "tier-observed"
            : sp.mappingTier === "inferred-symbol-match"
              ? "tier-inferred"
              : "tier-external";
        const isSel = selSpan && sp.spanId === selSpan.spanId;
        const prefix = sp.statusCode === "ERROR" ? "! " : sp.mappingTier === "external-unmapped" ? "[ext] " : `${sp.orderIndex}. `;
        const durLabel = sp.timingUnknown ? "Unknown" : `${sp.durationMs}ms`;
        const titleTiming = sp.timingUnknown ? "timing Unknown" : `${sp.durationMs}ms (self ${sp.selfTimeMs}ms)`;
        return `<button type="button" class="flame-bar ${tierCls} ${isSel ? "active" : ""}" data-span-id="${esc(sp.spanId)}" style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;" title="${esc(`${sp.name} · ${titleTiming} · ${sp.mappingTier}`)}">
          <span style="overflow:hidden;text-overflow:ellipsis;">${esc(prefix + sp.name)}</span>
          <span style="opacity:0.85;font-size:9.5px;flex:0 0 auto;">${esc(durLabel)}</span>
        </button>`;
      }).join("");
      rowsHtml += `<div class="flamegraph-row">${barsHtml}</div>`;
    }

    const tierBadge = (sp) => {
      if (sp.mappingTier === "observed-code-location") return `<span class="badge badge-observed">Observed \xB7 code.filepath</span>`;
      if (sp.mappingTier === "inferred-symbol-match") return `<span class="badge badge-inferred">Inferred \xB7 symbol match</span>`;
      return `<span class="badge badge-unknown">External / Unmapped</span>`;
    };
    const attrRows = Object.entries(selSpan.attributes || {}).map(
      ([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`
    ).join("");
    const eventsHtml = selSpan.events?.length
      ? `<div style="margin-top:4px;"><strong>Events (${selSpan.events.length}):</strong>${selSpan.events.map((ev) => `<div style="margin-top:3px;padding:4px 6px;border:1px solid var(--border);border-radius:4px;background:var(--surface-2);"><span class="mono" style="font-weight:600;">${ev.timingUnknown ? "@Unknown" : `@${ev.offsetMs}ms`} ${esc(ev.name)}</span>${Object.entries(ev.attributes || {}).map(([k, v]) => `<div class="mono" style="font-size:10px;color:var(--muted);">${esc(k)}: ${esc(v)}</div>`).join("")}</div>`).join("")}</div>`
      : "";

    const rulerHtml = totalTimingUnknown
      ? `<span>Timing Unknown</span><span>—</span><span>—</span><span>—</span><span>Unknown</span>`
      : `<span>0.0ms</span><span>${(totalMs * 0.25).toFixed(1)}ms</span><span>${(totalMs * 0.5).toFixed(1)}ms</span><span>${(totalMs * 0.75).toFixed(1)}ms</span><span>${totalMs.toFixed(1)}ms</span>`;
    const playheadLabelText = totalTimingUnknown
      ? "Timing Unknown"
      : `${this.tracePlayheadMs.toFixed(1)}ms / ${displayTotalMs.toFixed(1)}ms`;
    const bodyHtml = this.tracePanelMinimized ? "" : `
      <div class="flamegraph-body">
        <div class="flamegraph-tracks-wrap">
          <div class="flamegraph-ruler">
            ${rulerHtml}
          </div>
          <div class="flamegraph-grid" id="fg-grid">
            ${rowsHtml}
            <div class="flame-playhead" id="fg-playhead" style="left:${playPct.toFixed(2)}%;"></div>
          </div>
          <div class="flame-scrubber-row">
            <span class="mono" id="fg-playhead-label">${playheadLabelText}</span>
            <input type="range" id="fg-scrubber" min="0" max="1000" value="${Math.round(playPct * 10)}" aria-label="Scrub trace timeline" />
            <span>${t.mappedObservedCount} Obs \xB7 ${t.mappedInferredCount} Inf \xB7 ${t.externalUnmappedCount} Ext${t.sec5WithheldCount > 0 ? ` \xB7 ${t.sec5WithheldCount} SEC-5 redacted` : ""}</span>
          </div>
        </div>
        <div class="flame-inspector">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong class="mono" style="font-size:11.5px;">${selSpan.orderIndex}. ${esc(selSpan.name)}</strong>
            <span style="display:flex;gap:4px;flex-wrap:wrap;">
              ${selSpan.statusCode === "ERROR" ? `<span class="badge badge-error">ERROR</span>` : `<span class="badge badge-observed">${esc(selSpan.statusCode)}</span>`}
              ${tierBadge(selSpan)}
            </span>
          </div>
          <div style="color:var(--muted);font-size:10.5px;">
            ${selSpan.timingUnknown
              ? `Timing <strong>Unknown</strong> (missing/invalid span timestamps) \xB7 Kind <strong>${esc(selSpan.kind)}</strong>`
              : `Start <strong>${selSpan.startMs}ms</strong> \xB7 Total <strong>${selSpan.durationMs}ms</strong> (${selSpan.percentOfTrace}%) \xB7 Self <strong>${selSpan.selfTimeMs}ms</strong> \xB7 Kind <strong>${esc(selSpan.kind)}</strong>`}
          </div>
          ${selSpan.statusMessage ? `<div class="badge badge-error" style="white-space:normal;">${esc(selSpan.statusMessage)}</div>` : ""}
          <div>
            ${selSpan.buildingId
              ? `<button type="button" class="vehicle-route-link" id="fg-open-source">${esc(selSpan.rawRef || selSpan.filePath)}</button> <span style="color:var(--muted);font-size:10px;">(${esc(selSpan.districtLabel)})</span>`
              : `<span style="color:var(--muted);">${esc(selSpan.mappingBasis)}</span>`}
          </div>
          ${attrRows ? `<table class="flame-attr-table"><tbody>${attrRows}</tbody></table>` : `<div style="color:var(--muted);font-size:10.5px;">No attributes on this span.</div>`}
          ${eventsHtml}
        </div>
      </div>
    `;

    this.flamegraphPanelEl.innerHTML = `
      ${this.tracePanelMinimized ? "" : `<div class="flamegraph-resize-top" id="fg-resize-top" title="Drag to resize flamegraph"></div>`}
      <div class="flamegraph-head">
        <div class="flamegraph-head-left">
          <strong>${esc(t.title)}</strong>
          <span class="badge ${t.syntheticSample ? "badge-warn" : "badge-observed"}">${t.syntheticSample ? "Synthetic sample trace" : "Observed OTLP Trace"}</span>
          <span class="mono" style="font-size:10px;color:var(--muted);">trace:${esc(t.traceId.slice(0, 12))}</span>
        </div>
        <div class="flamegraph-head-right">
          <button type="button" class="btn btn-primary" id="fg-play">${this.tracePlaying ? "\u23F8 Pause" : "\u25B6 Play Trace"}</button>
          <button type="button" class="btn" id="fg-prev" title="Previous span ([)">\u25C0</button>
          <button type="button" class="btn" id="fg-next" title="Next span (])">\u25B6</button>
          <select id="fg-speed" class="btn" style="padding:2px 5px;font-size:11px;" aria-label="Trace playback speed">
            ${[0.5, 1, 2].map((sp) => `<option value="${sp}" ${this.traceSpeed === sp ? "selected" : ""}>${sp}\xD7</option>`).join("")}
          </select>
          <button type="button" class="btn" id="fg-min">${this.tracePanelMinimized ? "Expand" : "Minimize"}</button>
          <button type="button" class="btn" id="fg-close" title="Close trace (Esc)">\xD7</button>
        </div>
      </div>
      ${bodyHtml}
    `;

    this.flamegraphPanelEl.querySelector("#fg-play")?.addEventListener("click", () => this.toggleTracePlayback());
    this.flamegraphPanelEl.querySelector("#fg-prev")?.addEventListener("click", () => this.stepActiveTrace(-1));
    this.flamegraphPanelEl.querySelector("#fg-next")?.addEventListener("click", () => this.stepActiveTrace(1));
    this.flamegraphPanelEl.querySelector("#fg-speed")?.addEventListener("change", (e) => {
      const v = Number.parseFloat(e.target.value);
      if (Number.isFinite(v) && v > 0) this.traceSpeed = v;
    });
    this.flamegraphPanelEl.querySelector("#fg-min")?.addEventListener("click", () => {
      this.tracePanelMinimized = !this.tracePanelMinimized;
      this.renderFlamegraphPanel();
    });
    this.flamegraphPanelEl.querySelector("#fg-close")?.addEventListener("click", () => this.clearActiveTrace());
    this.flamegraphPanelEl.querySelectorAll("button[data-span-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.stopTracePlayback();
        this.selectTraceSpan(btn.dataset.spanId, true);
      });
    });
    this.flamegraphPanelEl.querySelector("#fg-scrubber")?.addEventListener("input", (e) => {
      this.stopTracePlayback();
      const val = Number.parseFloat(e.target.value) / 1000;
      this.setTracePlayhead(val * totalMs, true);
    });
    this.flamegraphPanelEl.querySelector("#fg-open-source")?.addEventListener("click", () => {
      if (!selSpan.buildingId) return;
      const b = this.projection.buildings.find((item) => item.id === selSpan.buildingId);
      if (!b) return;
      this.selectedBuildingId = b.id;
      this.selectedDistrictId = null;
      this.inspectedLine = selSpan.line ?? 1;
      if (b.resourceKind !== "vault") this.ensureSourceExcerpt(b.path, this.inspectedLine);
      this.drawerOpen = true;
      this.drawerTab = "inspect";
      this.focusBuilding(b, true);
    });
    const resizeTop = this.flamegraphPanelEl.querySelector("#fg-resize-top");
    if (resizeTop) {
      resizeTop.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const startY = ev.clientY;
        const startH = this.flamegraphPanelEl.getBoundingClientRect().height || this.tracePanelHeightPx;
        const onMove = (mv) => {
          const maxH = Math.max(220, Math.round(window.innerHeight * 0.62));
          const nextH = Math.max(150, Math.min(maxH, Math.round(startH + (startY - mv.clientY))));
          this.tracePanelHeightPx = nextH;
          this.flamegraphPanelEl.style.height = `${nextH}px`;
          this.stage3dEl?.style.setProperty("--fg-offset", `${nextH + 14}px`);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }
  }
  renderVehicleCard() {
    if (!this.vehicleCardEl) return;
    const v = this.selectedVehicle;
    if (!v || this.schematicMode) {
      this.vehicleCardEl.style.display = "none";
      return;
    }
    const isStory = v.vehicleKind === "story-courier";
    const isInferred = v.epistemicLabel === "inferred";
    const epBadgeClass = isInferred ? "badge-inferred" : "badge-observed";
    const epBadgeText = isInferred ? "Inferred" : "Observed";
    const hopMeta = isStory
      ? `<span class="badge">${esc(`Step ${v.fromStep} \u2192 ${v.toStep}`)}</span>`
      : "";
    const storyLine = isStory && v.storyTitle
      ? `<div class="vehicle-meta-row"><strong>Story:</strong> <span>${esc(v.storyTitle)}</span></div>`
      : "";
    const noteLine = isStory && v.stepNote
      ? `<p class="vehicle-note" style="color:var(--ink);">\u201C${esc(v.stepNote)}\u201D</p>`
      : "";
    this.vehicleCardEl.style.display = "flex";
    this.vehicleCardEl.innerHTML = `
      <div class="vehicle-card-head">
        <div class="vehicle-card-title">
          <span class="vehicle-swatch ${isInferred ? "diamond" : ""}" style="background:${esc(v.colorHex || "#3b82f6")}"></span>
          <span>${esc(v.title)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:5px;">
          <span class="badge ${epBadgeClass}">${esc(epBadgeText)}</span>
          <button type="button" class="btn" id="veh-close" aria-label="Close vehicle details" style="padding:1px 6px;font-size:12px;">\xD7</button>
        </div>
      </div>
      ${storyLine}
      <div class="vehicle-route-box">
        <div class="vehicle-route-row">
          <span class="vehicle-route-tag">From</span>
          <div>
            <button type="button" class="vehicle-route-link" id="veh-from-link">${esc(v.fromRawRef || v.fromPath)}</button>
            <span style="color:var(--muted);font-size:10px;"> (${esc(v.fromDistrict)})</span>
          </div>
        </div>
        <div class="vehicle-route-row">
          <span class="vehicle-route-tag">To</span>
          <div>
            <button type="button" class="vehicle-route-link" id="veh-to-link">${esc(v.toRawRef || v.toPath)}</button>
            <span style="color:var(--muted);font-size:10px;"> (${esc(v.toDistrict)})</span>
          </div>
        </div>
      </div>
      <div class="vehicle-meta-row">
        ${hopMeta}
        <span class="badge">${esc(v.relation)}</span>
        <span>Road route: ${esc(String(v.routeDistance))}u</span>
      </div>
      ${noteLine}
      <p class="vehicle-note">${esc(v.epistemicNote)}</p>
      <div class="vehicle-actions">
        <button type="button" class="btn" id="veh-inspect-from">Inspect Origin</button>
        <button type="button" class="btn" id="veh-inspect-to">Inspect Target</button>
        <button type="button" class="btn" id="veh-locate">Locate Car</button>
      </div>
    `;
    const inspectBuilding = (bId) => {
      const b = this.projection?.buildings?.find((item) => item.id === bId);
      if (!b) return;
      this.selectedBuildingId = b.id;
      this.selectedDistrictId = null;
      this.inspectedLine = 1;
      if (b.resourceKind !== "vault") this.ensureSourceExcerpt(b.path, 1);
      this.drawerOpen = true;
      this.drawerTab = "inspect";
      this.focusBuilding(b, false);
      this.renderAll();
    };
    this.vehicleCardEl.querySelector("#veh-close")?.addEventListener("click", () => {
      this.selectedVehicle = null;
      this.renderVehicleCard();
      this.drawCanvas();
    });
    this.vehicleCardEl.querySelector("#veh-from-link")?.addEventListener("click", () => inspectBuilding(v.fromBuildingId));
    this.vehicleCardEl.querySelector("#veh-inspect-from")?.addEventListener("click", () => inspectBuilding(v.fromBuildingId));
    this.vehicleCardEl.querySelector("#veh-to-link")?.addEventListener("click", () => inspectBuilding(v.toBuildingId));
    this.vehicleCardEl.querySelector("#veh-inspect-to")?.addEventListener("click", () => inspectBuilding(v.toBuildingId));
    this.vehicleCardEl.querySelector("#veh-locate")?.addEventListener("click", () => {
      const pos = this.renderer?.getVehiclePosition?.(v.id);
      if (pos) {
        this.animateCameraTo({ targetX: pos.x, targetZ: pos.z, zoom: Math.max(this.camera.zoom, 16) }, 220);
      }
    });
  }
  renderTableSurface() {
    // RFC9-48 (`Codex R2-1 D9`): capture semantic keyboard focus identity BEFORE replacing table DOM!
    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevFilter = this.stageTableEl.querySelector("#table-filter");
    const restoreFilterFocus = prevFilter !== null && activeEl === prevFilter;
    const prevSelStart = restoreFilterFocus ? prevFilter.selectionStart : null;
    const prevSelEnd = restoreFilterFocus ? prevFilter.selectionEnd : null;
    let semanticFocusSelector = null;
    if (!restoreFilterFocus && activeEl && this.stageTableEl.contains(activeEl)) {
      if (activeEl.matches("th[data-sort]")) {
        semanticFocusSelector = `th[data-sort="${CSS.escape(activeEl.dataset.sort || "")}"]`;
      } else if (activeEl.matches(".data-table tbody tr[data-bid]")) {
        semanticFocusSelector = `.data-table tbody tr[data-bid="${CSS.escape(activeEl.dataset.bid || "")}"]`;
      } else if (activeEl.matches(".pr-parity-table tbody tr[data-pr-path]")) {
        semanticFocusSelector = `.pr-parity-table tbody tr[data-pr-path="${CSS.escape(activeEl.dataset.prPath || "")}"]`;
      } else if (activeEl.matches(".trace-parity-table tbody tr[data-trace-span-id]")) {
        semanticFocusSelector = `.trace-parity-table tbody tr[data-trace-span-id="${CSS.escape(activeEl.dataset.traceSpanId || "")}"]`;
      } else if (activeEl.matches(".story-parity-table tbody tr[data-story-step]")) {
        semanticFocusSelector = `.story-parity-table tbody tr[data-story-step="${CSS.escape(activeEl.dataset.storyStep || "")}"]`;
      } else if (activeEl.matches(".proposal-parity-table tbody tr[data-prop-row]")) {
        semanticFocusSelector = `.proposal-parity-table tbody tr[data-prop-row="${CSS.escape(activeEl.dataset.propRow || "")}"]`;
      } else if (activeEl.id) {
        semanticFocusSelector = `#${CSS.escape(activeEl.id)}`;
      }
    }

    this.personalHighlightState = evaluatePersonalHighlightState(this.projection, {
      selectedEntityIds: [this.selectedBuildingId, this.selectedDistrictId].filter(Boolean),
      searchQuery: this.tableFilter,
      crossSurfaceHighlights: this.crossSurfaceHighlights,
    });
    const hlSet = new Set(this.personalHighlightState.highlightedBuildingIds);
    const bldgById = new Map(this.projection.buildings.map((b) => [b.id, b]));
    const fileByPath = new Map(this.snapshot.files.map((f) => [f.path, f]));

    const q = this.tableFilter.trim().toLowerCase();
    const rows = [...this.projection.tableRows].filter((r) => {
      if (!q) return true;
      return (
        r.path.toLowerCase().includes(q) ||
        r.districtLabel.toLowerCase().includes(q) ||
        r.epistemicLabel.toLowerCase().includes(q) ||
        r.colorBand.toLowerCase().includes(q) ||
        (r.unknownReason || "").toLowerCase().includes(q)
      );
    });
    const sortDir = this.tableSortAsc ? 1 : -1;
    rows.sort((a, b) => {
      const aPin = this.pinnedFileId && a.buildingId === `bldg:${this.pinnedFileId}` ? 1 : 0;
      const bPin = this.pinnedFileId && b.buildingId === `bldg:${this.pinnedFileId}` ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      if (this.tableSortKey === "lineCount") return ((a.lineCount ?? -1) - (b.lineCount ?? -1)) * sortDir;
      if (this.tableSortKey === "commitCount") return ((a.commitCount ?? -1) - (b.commitCount ?? -1)) * sortDir;
      const av = String(a[this.tableSortKey] ?? "");
      const bv = String(b[this.tableSortKey] ?? "");
      return (av < bv ? -1 : av > bv ? 1 : 0) * sortDir;
    });
    const trs = rows.map((r) => {
      const b = bldgById.get(r.buildingId);
      const snapFile = fileByPath.get(r.path);
      const isSel = r.buildingId === this.selectedBuildingId;
      const isPin = this.pinnedFileId !== null && r.buildingId === `bldg:${this.pinnedFileId}`;
      const isHl = hlSet.has(r.buildingId);
      const badgeCls = r.epistemicLabel === "observed" ? "badge-observed" : r.epistemicLabel === "inferred" ? "badge-inferred" : "badge-unknown";
      const freshness = r.freshness ?? b?.freshness ?? this.projection.evaluation.freshness;
      const freshnessBadgeCls = freshness === "superseded" ? "badge-superseded" : freshness === "fresh" ? "badge-observed" : "badge-unknown";
      // RFC2-25: NEVER fabricate renderingTier for untiered Unknown/Inferred parcels!
      const tier = b?.renderingTier ?? "—";
      const challengeStr = b?.renderingTier === "suspended" ? "challenge-pending" : "—";
      const siblingStr = b?.placementKind === "unadopted-draft" ? "unadopted-draft" : "—";
      const evidenceLinks = [
        ...(b?.specCitations || []),
        ...(b?.resolutionRoute ? [b.resolutionRoute] : []),
        ...(b?.declarationDraftingRoute ? [b.declarationDraftingRoute] : []),
        ...(b?.adjudicationRoute ? [b.adjudicationRoute] : []),
      ];
      const evidenceStr = evidenceLinks.length > 0 ? evidenceLinks.join(", ") : "—";
      const ws = snapFile?.workState
        ? `${snapFile.workState.normalizedWorkState ?? "state-undetermined"} / ${snapFile.workState.reconciliationChainState ?? "unrecorded"}`
        : "—";
      return `<tr data-bid="${esc(r.buildingId)}" class="${isSel ? "selected-row" : ""} ${isPin ? "pinned-row" : ""} ${isHl ? "highlighted-row" : ""}" tabindex="0">
          <td class="mono">${isPin ? "PIN \xB7 " : ""}${esc(r.path)}</td>
          <td>${esc(r.districtLabel)}</td>
          <td>${esc(r.resourceKind)}${r.vaultMemberCount ? ` (x${r.vaultMemberCount})` : ""}</td>
          <td><span class="badge ${badgeCls}">${esc(r.epistemicLabel)}${r.unknownReason ? ` \xB7 ${esc(r.unknownReason)}` : ""}</span></td>
          <td class="mono">${esc(tier)}</td>
          <td><span class="badge ${freshnessBadgeCls}">${esc(freshness)}</span></td>
          <td class="mono">${esc(challengeStr)}</td>
          <td class="mono">${esc(siblingStr)}</td>
          <td class="mono">${esc(evidenceStr)}</td>
          <td class="mono">${esc(ws)}</td>
          <td class="mono">${r.lineCount ?? "Unknown"}</td>
          <td class="mono">${r.commitCount ?? "Unknown"}</td>
          <td>${esc(r.testLinkage)}</td>
          <td>${esc(r.colorBand)}</td>
        </tr>`;
    }).join("");
    const storySectionHtml = this.activeStory
      ? `<section class="parity-section" aria-label="Active Story Tabular Parity">
          <h4>Active Story: ${esc(this.activeStory.title)} (${esc(this.activeStory.baseEvaluationId)})</h4>
          <p class="muted">${esc(this.activeStory.personalHighlightLegend)}</p>
          <table class="parity-table story-parity-table">
            <thead><tr><th>#</th><th>Ref</th><th>Status</th><th>Anchor Epistemic</th><th>Incoming Hop(s)</th><th>Runtime Flow</th><th>Screened Source Context</th><th>Note (Inferred)</th></tr></thead>
            <tbody>${(this.activeStory.tabularRows || []).map((sr) => {
              const stepObj = this.activeStory.steps.find((st) => st.index === sr.stepIndex);
              let snippetSummary = "—";
              if (stepObj?.resolution?.status === "resolved" && stepObj.resolution.ref?.path) {
                const ln = stepObj.resolution.ref.line ?? 1;
                const exEntry = this.getCachedExcerpt(stepObj.resolution.ref.path, ln);
                if (!exEntry) this.ensureSourceExcerpt(stepObj.resolution.ref.path, ln, stepObj.resolution.ref.endLine ?? null);
                if (exEntry?.status === "ok" && exEntry.excerpt?.lines?.length) {
                  const targetLineObj = exEntry.excerpt.lines.find((l) => l.num === ln) ?? exEntry.excerpt.lines[0];
                  snippetSummary = `${exEntry.excerpt.enclosingSymbol ? `${exEntry.excerpt.enclosingSymbol}: ` : ""}${targetLineObj.text.trim().slice(0, 96)}`;
                } else if (exEntry?.status === "error") {
                  snippetSummary = exEntry.error;
                }
              }
              const hopsText = (sr.incomingEdges && sr.incomingEdges.length > 0)
                ? sr.incomingEdges.map((e) => `${e.fromStepId}->${sr.stepId}: ${e.basis} (${e.epistemicLabel})`).join("; ")
                : "start";
              return `<tr data-story-step="${sr.stepIndex}" tabindex="0">
                <td class="mono">${sr.stepIndex}</td>
                <td class="mono">${esc(sr.ref)}</td>
                <td>${esc(sr.resolutionStatus)}</td>
                <td>${esc(sr.anchorEpistemic)}</td>
                <td>${esc(hopsText)}</td>
                <td>${esc(sr.runtimeFlowStatus ?? "unmeasured-runtime-flow")}</td>
                <td class="mono">${esc(snippetSummary)}</td>
                <td>${esc(sr.note ?? "")}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </section>`
      : "";
    const classifierRows = this.classificationCoverage
      ? buildClassifierTabularRows(this.classificationCoverage, this.classifierSpec)
      : [];
    const classifierSectionHtml = classifierRows.length > 0
      ? `<section class="parity-section" aria-label="Classifier Diagnostics Tabular Parity">
          <h4>Classifier Coverage &amp; Unmapped Diagnostics (RFC9-55 / RFC9-46)</h4>
          <table class="parity-table">
            <thead><tr><th>Group</th><th>Classified / Total</th><th>Unclassified</th><th>Bar Status</th><th>Sample Paths</th></tr></thead>
            <tbody>${classifierRows.map((cr) => `<tr>
              <td class="mono">${esc(cr.group)}</td>
              <td class="mono">${cr.rowKind === "coverage-summary" ? (cr.totalCodeFiles === 0 ? "0/0 (N/A)" : `${cr.classifiedCodeFiles}/${cr.totalCodeFiles} (${((cr.coverageRatio ?? 0) * 100).toFixed(1)}%)`) : "-"}</td>
              <td class="mono">${cr.unclassifiedCodeFiles}</td>
              <td>${cr.totalCodeFiles === 0 ? "N/A (0 code files)" : cr.meetsBar ? `Passes >= ${(cr.minBar * 100).toFixed(0)}%` : `Below ${(cr.minBar * 100).toFixed(0)}% bar`}</td>
              <td class="mono">${esc(cr.samplePaths.join(", "))}</td>
            </tr>`).join("")}</tbody>
          </table>
        </section>`
      : "";
    const proposalSectionHtml = this.activeProposal
      ? `<section class="parity-section" aria-label="Speculative Work Estimates Tabular Parity">
          <h4>Speculative Work Overlay (Non-Solid Inferred · Context: ${esc(this.activeProposal.scenarioContext)} · Base: ${esc(this.activeProposal.baseEvaluationId)})</h4>
          <p class="muted">${esc(this.activeProposal.provenance.epistemicNote)} · Author: ${esc(this.activeProposal.provenance.author)}${this.activeProposal.provenance.model ? ` (${esc(this.activeProposal.provenance.model)})` : ""}</p>
          <table class="parity-table proposal-parity-table">
            <thead><tr><th>Kind</th><th>Target</th><th>Tag</th><th>Exclusivity Group</th><th>VIS-6 Storage</th><th>Epistemic</th><th>Est. LOC / Delta</th><th>Detail</th></tr></thead>
            <tbody>${(this.activeProposal.tabularRows || []).map((pr) => `<tr data-prop-row="${esc(pr.id)}" tabindex="0">
              <td>${esc(pr.itemKind)}</td>
              <td class="mono">${esc(pr.pathOrCapability)}</td>
              <td>${esc(pr.statusTag)}</td>
              <td class="mono">${esc(pr.exclusivityGroup ?? "—")}</td>
              <td class="mono">${esc(pr.storageScope === "governed-map" ? ".syzygy/map/**" : ".syzygy/local/")}</td>
              <td>${esc(pr.epistemicLabel)} (non-solid)</td>
              <td class="mono">${pr.estimatedLines ?? "-"} / ${pr.estimatedDeltaLines ?? "-"}</td>
              <td>${esc(pr.detail)}</td>
            </tr>`).join("")}</tbody>
          </table>
        </section>`
      : "";
    const activeScenarioCtx = this.activeProposal
      ? "proposed"
      : this.projection.evaluation.freshness === "superseded"
        ? "historical"
        : "base";
    const declaredDepEdges = this.projection.edges.filter((e) => e.relation === "declared-dependency");
    const nonDepEdgeCounts = new Map();
    for (const e of this.projection.edges) {
      if (e.relation !== "declared-dependency") {
        nonDepEdgeCounts.set(e.relation, (nonDepEdgeCounts.get(e.relation) ?? 0) + 1);
      }
    }
    const nonDepSummary = [...nonDepEdgeCounts.entries()].map(([rel, cnt]) => `${rel}: ${cnt}`).join(", ");
    // RFC9-46 / RFC9-15(b): read exact recorded backlog partition from projection.aggregates.declaredDependencyBacklog (matching 3D Legend tab)!
    const backlogPartition = this.projection.aggregates?.declaredDependencyBacklog ?? null;
    const edgesBacklogSectionHtml = `<section class="parity-section" aria-label="Edges and Declared-Dependency Backlog Partition">
        <h4>Edges &amp; RFC9-9(b) / RFC9-15(b) Backlog Partition (Scenario Context: ${esc(activeScenarioCtx)})</h4>
        <p class="muted">
          Total edges: <strong>${this.projection.edges.length}</strong> · Declared-dependency edges: <strong>${declaredDepEdges.length}</strong>${nonDepSummary ? ` · Other edges: ${esc(nonDepSummary)}` : ""} ·
          Backlog partition: ${backlogPartition
            ? `honored: <strong>${backlogPartition.honored}</strong>, refresh-clearable: <strong>${backlogPartition.refreshClearable}</strong>, structurally-unhonorable: <strong>${backlogPartition.structurallyUnhonorable}</strong>, unknown: <strong>${backlogPartition.unknown}</strong>`
            : `<strong>unrecorded</strong> (never fabricated as 0; RFC9-15(b))`}
        </p>
        ${declaredDepEdges.length > 0
          ? `<table class="parity-table"><thead><tr><th>From</th><th>To</th><th>Positional State (RFC9-9(b))</th><th>Backlog Partition</th><th>Evidence Paths</th></tr></thead><tbody>${declaredDepEdges.map((ed) => `<tr>
              <td class="mono">${esc(ed.fromId)}</td>
              <td class="mono">${esc(ed.toId)}</td>
              <td>${esc(ed.positionalState ?? "unknown")}</td>
              <td>${esc(ed.backlogCategory ?? "—")}</td>
              <td class="mono">${esc((ed.evidencePaths || []).join("; "))}</td>
            </tr>`).join("")}</tbody></table>`
          : `<p class="muted">No declared-dependency edges in current projection.</p>`}
      </section>`;
    const diffSectionHtml = this.timelapseOpen && this.timelapseDiff
      ? `<section class="parity-section" aria-label="Historical A to B Diff and External Forge Provenance">
          <h4>Historical A \u2192 B Visual Diff &amp; Provenance (RFC9-57 / RFC9-46)</h4>
          ${this.timelapse?.declaredCommitRange && this.timelapse.declaredCommitRange.omittedOlderCommits > 0 ? `<p class="muted" id="table-declared-range"><strong>Declared history scope (RFC9-49 / RFC9-57):</strong> commits #${this.timelapse.frames[0]?.commitNumber ?? 1}..#${this.timelapse.frames[this.timelapse.frames.length - 1]?.commitNumber ?? this.timelapse.totalCommits} of ${this.timelapse.declaredCommitRange.totalAvailableCommits} (${this.timelapse.declaredCommitRange.omittedOlderCommits} older commits omitted; zero silent downsampling).</p>` : ""}
          ${this.timelapseDiff.provenanceTarget ? `<p class="muted">
            Commit <strong>#${this.timelapseDiff.provenanceTarget.commitNumber}</strong>
            (<span class="mono">${esc(this.timelapseDiff.provenanceTarget.shortSha)}</span> · ${esc(this.timelapseDiff.provenanceTarget.day)}) ·
            ${renderFreshnessProvenanceBadge(this.timelapseDiff.provenanceTarget)}
            ${this.timelapseDiff.provenanceTarget.commitLink ? ` · <a href="${esc(this.timelapseDiff.provenanceTarget.commitLink.url)}" target="_blank" rel="noopener noreferrer" title="External forge URL (unreachability never falsifies internal graph)">External forge commit \u2197</a>` : ""}
            ${this.timelapseDiff.provenanceTarget.compareLink ? ` · <a href="${esc(this.timelapseDiff.provenanceTarget.compareLink.url)}" target="_blank" rel="noopener noreferrer" title="External forge compare URL (unreachability never falsifies internal graph)">External forge A..B compare \u2197</a>` : ""}
          </p>` : ""}
          <p class="muted">
            +${this.timelapseDiff.stats.added} added · \u2191${this.timelapseDiff.stats.grew} grew · \u2193${this.timelapseDiff.stats.shrunk} shrunk · \u2212${this.timelapseDiff.stats.deleted} deleted · \u0394${this.timelapseDiff.stats.touched} touched (${(this.timelapseDiff.tabularRows || []).length} total rows)
          </p>
          ${(this.timelapseDiff.tabularRows || []).length > 0
            ? `<table class="parity-table"><thead><tr><th>Path</th><th>District</th><th>Epistemic</th><th>Diff Kind</th><th>Prev LOC</th><th>Cur LOC</th><th>Delta</th><th>Visual Channel</th></tr></thead><tbody>${(this.timelapseDiff.tabularRows || []).map((dr) => `<tr>
                <td class="mono">${esc(dr.path)}</td>
                <td>${esc(dr.districtLabel)}</td>
                <td>${esc(dr.epistemicLabel)}${dr.unknownReason ? ` \xB7 ${esc(dr.unknownReason)}` : ""}</td>
                <td>${esc(dr.diffKind)}</td>
                <td class="mono">${dr.prevLoc ?? "Unknown"}</td>
                <td class="mono">${dr.curLoc ?? "Unknown"}</td>
                <td class="mono">${dr.deltaLoc === null ? "Unknown" : dr.deltaLoc > 0 ? `+${dr.deltaLoc}` : dr.deltaLoc}</td>
                <td class="mono">${esc(dr.visualTreatment)}</td>
              </tr>`).join("")}</tbody></table>`
            : `<p class="muted">Zero file-level geometry differences between pinned timepoints.</p>`}
        </section>`
      : "";
    const prBaseStatus = this.activePr?.baseEvaluation?.targetRevisionStatus || "matched";
    const prBaseRev = (this.activePr?.baseEvaluation?.snapshotRevision || "").slice(0, 12);
    const prBaseNote = this.activePr?.baseEvaluation?.targetRevisionNote || null;
    const prBaseWarningHtml =
      this.activePr && prBaseStatus !== "matched"
        ? `<p class="badge badge-unknown pr-base-warning" role="status" style="display:block;margin:6px 0;padding:6px 8px;white-space:normal;">
            <strong>${prBaseStatus === "mismatch" ? "Base Revision Mismatch" : "Base Revision Unspecified"}</strong>
            (effective base snapshot <span class="mono">${esc(prBaseRev || "unknown")}</span>):
            ${esc(prBaseNote || "Target-branch merge-base did not match the loaded snapshot.")}
          </p>`
        : "";
    const prSectionHtml = this.activePr
      ? `<section class="parity-section" aria-label="Active Pull Request Diff and Test-Delta Tabular Parity">
          <h4>Active Pull Request: ${this.activePr.metadata.number ? `#${this.activePr.metadata.number} ` : ""}${esc(this.activePr.metadata.title)} (${esc(this.activePr.metadata.baseRef)} \u2190 ${esc(this.activePr.metadata.headRef)}) · Base <span class="mono">${esc(prBaseRev || "unknown")}</span></h4>
          ${prBaseWarningHtml}
          <p class="muted">
            <span class="pr-delta-add">+${this.activePr.summary.totalAdditions}</span> / <span class="pr-delta-del">-${this.activePr.summary.totalDeletions}</span> \xB7
            ${this.activePr.summary.totalChangedFiles} file(s) (${this.activePr.summary.addedFiles} added, ${this.activePr.summary.modifiedFiles} modified, ${this.activePr.summary.deletedFiles} deleted) \xB7
            Static Test Delta: <strong>${this.activePr.summary.staticTestedFilePct !== null ? `${this.activePr.summary.staticTestedFilePct}%` : "N/A"}</strong> (${this.activePr.summary.testedDirectFiles + this.activePr.summary.testedSuiteFiles}/${this.activePr.summary.changedCodeFiles} code files) \xB7
            Executed Diff Coverage: <strong>${this.activePr.summary.coverageAttached && this.activePr.summary.executedDiffCoveragePct !== null ? `${this.activePr.summary.executedDiffCoveragePct}% (${this.activePr.summary.totalCoveredChangedLines}/${this.activePr.summary.totalChangedExecutableLines} lines · ${this.activePr.summary.coverageGateBacked ? "gate-backed" : "unverified / non-green"})` : "Unknown (missing-evidence)"}</strong> \xB7
            Blast Radius: <strong>${this.activePr.summary.blastRadiusUnknown ? "Unknown (base mismatch)" : `${this.activePr.summary.impactedCallerCount} unchanged caller(s)`}</strong>
            ${this.activePr.metadata.externalUrl ? ` \xB7 <a href="${esc(this.activePr.metadata.externalUrl.url)}" target="_blank" rel="noopener noreferrer">External forge PR \u2197</a>` : ""}
          </p>
          <p class="muted" style="font-size:11px;">${esc(this.activePr.summary.sec5DisclosureLabel)}${this.activePr.summary.parseFailureCount ? ` \xB7 VIS-2 disclosure: ${this.activePr.summary.parseFailureCount} file(s) failed static parsing (linkage Unknown).` : ""}</p>
          <table class="parity-table pr-parity-table">
            <thead><tr><th>Path</th><th>District</th><th>Status</th><th>+/-</th><th>Static Test Delta</th><th>Linked PR Tests</th><th>Executed Diff Cov</th><th>Blast Callers</th><th>Epistemic</th></tr></thead>
            <tbody>${(this.activePr.tabularRows || []).map((prRow) => {
              const useVerifyEpistemic = this.lensId === "verification";
              const effEpistemic = useVerifyEpistemic && prRow.verificationEpistemicLabel ? prRow.verificationEpistemicLabel : prRow.epistemicLabel;
              const effReason = useVerifyEpistemic && prRow.verificationEpistemicLabel ? prRow.verificationUnknownReason : prRow.unknownReason;
              const covTag = prRow.coverageProvenance === "gate-backed" ? " (gate)" : prRow.coverageProvenance === "unverified-executed" ? " (unverified)" : "";
              return `<tr data-pr-path="${esc(prRow.path)}" tabindex="0">
              <td class="mono">${esc(prRow.path)}</td>
              <td>${esc(prRow.districtLabel)}</td>
              <td>${esc(prRow.diffKind)}</td>
              <td class="mono"><span class="pr-delta-add">+${prRow.additions}</span>/<span class="pr-delta-del">-${prRow.deletions}</span></td>
              <td>${esc(prRow.staticTestDelta)}${prRow.parseFailed ? " (parse failed)" : ""}</td>
              <td class="mono">${prRow.linkedPrTestPaths.length > 0 ? esc(prRow.linkedPrTestPaths.join(", ")) : "\u2014"}</td>
              <td class="mono">${prRow.diffCoveragePct !== null ? `${prRow.diffCoveragePct}% (${prRow.coveredChangedLines}/${prRow.changedExecutableLines})${covTag}` : prRow.executedCoverageStatus === "no-executable-lines" ? "no exec lines" : "Unknown"}</td>
              <td class="mono">${this.activePr.summary.blastRadiusUnknown ? "Unknown" : prRow.blastRadiusCallerCount}</td>
              <td>${esc(effEpistemic)}${effReason ? ` \xB7 ${esc(effReason)}` : ""}${prRow.parseFailed ? " \xB7 parse-failed" : ""}</td>
            </tr>`;
            }).join("")}</tbody>
          </table>
        </section>`
      : "";
    const traceSectionHtml = this.activeTrace
      ? `<section class="parity-section" aria-label="Active Runtime Trace Tabular Parity">
          <h4>Active Runtime Trace (OTLP · REQ-018 / RFC9-46): ${esc(this.activeTrace.title)}</h4>
          <p class="muted">
            Trace <span class="mono">${esc(this.activeTrace.traceId)}</span> · Service: <strong>${esc(this.activeTrace.serviceName)}</strong> ·
            ${this.activeTrace.spanCount} span(s) · ${this.activeTrace.totalDurationUnknown ? "Timing Unknown" : `${this.activeTrace.totalDurationMs}ms total`} ·
            <strong>${this.activeTrace.mappedObservedCount}</strong> Observed / <strong>${this.activeTrace.mappedInferredCount}</strong> Inferred / <strong>${this.activeTrace.externalUnmappedCount}</strong> External ·
            ${this.activeTrace.errorSpanCount} error span(s) · ${esc(this.activeTrace.provenanceDisclosure)}
          </p>
          <table class="parity-table trace-parity-table">
            <thead><tr><th>#</th><th>Span</th><th>Status</th><th>Start (ms)</th><th>Duration / Self (ms)</th><th>Mapping Tier</th><th>Epistemic</th><th>Location</th><th>District</th></tr></thead>
            <tbody>${(this.activeTrace.tabularRows || []).map((trRow) => `<tr data-trace-span-id="${esc(trRow.spanId)}" class="${trRow.spanId === this.activeTraceSpanId ? "selected-row" : ""}" tabindex="0">
              <td class="mono">${trRow.orderIndex}</td>
              <td class="mono">${"&nbsp;&nbsp;".repeat(Math.min(trRow.depth, 8))}${esc(trRow.name)}</td>
              <td>${esc(trRow.statusCode)}</td>
              <td class="mono">${trRow.timingUnknown ? "Unknown" : trRow.startMs}</td>
              <td class="mono">${trRow.timingUnknown ? "Unknown" : `${trRow.durationMs} / ${trRow.selfTimeMs}`}</td>
              <td>${esc(trRow.mappingTier)}</td>
              <td>${esc(trRow.epistemicLabel)}</td>
              <td class="mono">${esc(trRow.location)}</td>
              <td>${esc(trRow.districtLabel)}</td>
            </tr>`).join("")}</tbody>
          </table>
        </section>`
      : "";
    const personalHighlightBannerHtml = this.personalHighlightState && (this.personalHighlightState.highlightedBuildingIds.length > 0 || this.personalHighlightState.crossSurfaceHighlights.length > 0)
      ? `<div class="muted" style="font-size:11.5px;padding:4px 0;">${esc(this.personalHighlightState.legendLabel)} · ${this.personalHighlightState.highlightedBuildingIds.length} highlighted parcel(s) (alters zero epistemic labels, freshness, or counts).</div>`
      : "";
    const providersSectionHtml = `<section class="parity-section" aria-label="SEC-2 Declared Egress Providers">
        <h4>SEC-2 Declared Egress Providers (RFC5-14 / RFC5-15)</h4>
        ${this.declaredProviders.length > 0
          ? `<table class="parity-table"><thead><tr><th>Provider ID</th><th>Label</th><th>Declared By</th></tr></thead><tbody>${this.declaredProviders.map((pr) => `<tr><td class="mono">${esc(pr.id)}</td><td>${esc(pr.label)}</td><td class="mono">${esc(pr.declaredBy)}</td></tr>`).join("")}</tbody></table>`
          : `<p class="muted">No declared egress providers configured — LLM inference degrades fail-closed to Unknown (<code>unconsented-source-or-provider</code>).</p>`}
      </section>`;
    const sortAria = (key) => (this.tableSortKey === key ? (this.tableSortAsc ? "ascending" : "descending") : "none");
    this.stageTableEl.innerHTML = `
      <div class="table-controls">
        <label class="sr-only" for="table-filter">Filter table rows</label>
        <input id="table-filter" class="jump-input" style="max-width:300px;" type="search" value="${esc(this.tableFilter)}" placeholder="Filter paths, districts, Unknown..." />
        <span>Showing <strong>${rows.length}</strong> / ${this.projection.tableRows.length} parcels (1:1 parity with 3D; RFC9-46)</span>
        <button type="button" class="btn" id="btn-back-3d">Switch to 3D (T)</button>
      </div>
      ${personalHighlightBannerHtml}
      ${!this.timelapseOpen && this.timelapse?.declaredCommitRange && this.timelapse.declaredCommitRange.omittedOlderCommits > 0 ? `<div class="muted" id="table-declared-range" style="font-size:11.5px;padding:4px 0;"><strong>Declared history scope (RFC9-49 / RFC9-57):</strong> commits #${this.timelapse.frames[0]?.commitNumber ?? 1}..#${this.timelapse.frames[this.timelapse.frames.length - 1]?.commitNumber ?? this.timelapse.totalCommits} of ${this.timelapse.declaredCommitRange.totalAvailableCommits} (${this.timelapse.declaredCommitRange.omittedOlderCommits} older commits omitted; zero silent downsampling).</div>` : ""}
      <table class="data-table">
        <thead>
          <tr>
            <th data-sort="path" tabindex="0" role="button" aria-sort="${sortAria("path")}">Path</th>
            <th data-sort="districtLabel" tabindex="0" role="button" aria-sort="${sortAria("districtLabel")}">District / Zone</th>
            <th>Kind</th>
            <th data-sort="epistemicLabel" tabindex="0" role="button" aria-sort="${sortAria("epistemicLabel")}">Epistemic</th>
            <th>Tier</th>
            <th>Freshness</th>
            <th>Challenge</th>
            <th>Sibling</th>
            <th>Evidence / Route</th>
            <th>Work State</th>
            <th data-sort="lineCount" tabindex="0" role="button" aria-sort="${sortAria("lineCount")}">LOC</th>
            <th data-sort="commitCount" tabindex="0" role="button" aria-sort="${sortAria("commitCount")}">Commits</th>
            <th>Test Linkage</th>
            <th>Color Band</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
      ${edgesBacklogSectionHtml}
      ${prSectionHtml}
      ${traceSectionHtml}
      ${diffSectionHtml}
      ${storySectionHtml}
      ${proposalSectionHtml}
      ${classifierSectionHtml}
      ${providersSectionHtml}
    `;
    const filterInput = this.stageTableEl.querySelector("#table-filter");
    if (restoreFilterFocus && filterInput instanceof HTMLInputElement) {
      filterInput.focus();
      if (prevSelStart !== null && prevSelEnd !== null) {
        try {
          filterInput.setSelectionRange(prevSelStart, prevSelEnd);
        } catch {
          // Ignore selection range errors on unsupported input types.
        }
      }
    } else if (semanticFocusSelector) {
      const targetEl = this.stageTableEl.querySelector(semanticFocusSelector);
      if (targetEl instanceof HTMLElement) targetEl.focus();
    }
    filterInput.addEventListener("input", () => {
      this.tableFilter = filterInput.value;
      this.renderTableSurface();
    });
    this.stageTableEl.querySelector("#btn-back-3d").addEventListener("click", () => {
      this.surfaceMode = "3d";
      this.renderAll();
    });
    this.stageTableEl.querySelectorAll("th[data-sort]").forEach((th) => {
      const toggleSort = (restoreFocus) => {
        const key = th.dataset.sort;
        if (this.tableSortKey === key) this.tableSortAsc = !this.tableSortAsc;
        else {
          this.tableSortKey = key;
          this.tableSortAsc = key === "path" || key === "districtLabel";
        }
        this.renderTableSurface();
        if (restoreFocus) {
          const nextTh = this.stageTableEl.querySelector(`th[data-sort="${key}"]`);
          if (nextTh instanceof HTMLElement) nextTh.focus();
        }
      };
      th.addEventListener("click", () => toggleSort(false));
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleSort(true);
        }
      });
    });
    // Scope strictly to `.data-table tbody tr` so parity sections have dedicated keyboard handlers (RFC9-48)!
    this.stageTableEl.querySelectorAll(".data-table tbody tr").forEach((tr) => {
      const selectRow = (restoreFocus) => {
        const bid = tr.dataset.bid || null;
        this.selectedBuildingId = bid;
        this.selectedDistrictId = null;
        this.drawerOpen = true;
        this.drawerTab = "inspect";
        this.renderDrawer();
        this.renderTableSurface();
        if (restoreFocus && bid) {
          const nextTr = this.stageTableEl.querySelector(`.data-table tbody tr[data-bid="${CSS.escape(bid)}"]`);
          if (nextTr instanceof HTMLElement) nextTr.focus();
        }
      };
      tr.addEventListener("click", () => selectRow(false));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectRow(true);
        }
      });
    });
    this.stageTableEl.querySelectorAll(".trace-parity-table tbody tr[data-trace-span-id]").forEach((tr) => {
      const activateSpan = (restoreFocus) => {
        const sid = tr.dataset.traceSpanId;
        if (!sid) return;
        this.selectTraceSpan(sid, false);
        this.renderTableSurface();
        if (restoreFocus) {
          const nextTr = this.stageTableEl.querySelector(`.trace-parity-table tbody tr[data-trace-span-id="${CSS.escape(sid)}"]`);
          if (nextTr instanceof HTMLElement) nextTr.focus();
        }
      };
      tr.addEventListener("click", () => activateSpan(false));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateSpan(true);
        }
      });
    });
    this.stageTableEl.querySelectorAll(".story-parity-table tbody tr[data-story-step]").forEach((tr) => {
      const activateStep = (restoreFocus) => {
        const stepIdx = Number.parseInt(tr.dataset.storyStep || "", 10);
        if (!Number.isFinite(stepIdx)) return;
        this.selectStoryStep(stepIdx);
        if (restoreFocus) {
          const nextTr = this.stageTableEl.querySelector(`.story-parity-table tbody tr[data-story-step="${stepIdx}"]`);
          if (nextTr instanceof HTMLElement) nextTr.focus();
        }
      };
      tr.addEventListener("click", () => activateStep(false));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateStep(true);
        }
      });
    });
    this.stageTableEl.querySelectorAll(".proposal-parity-table tbody tr[data-prop-row]").forEach((tr) => {
      const focusItem = (restoreFocus) => {
        const pid = tr.dataset.propRow;
        if (!pid) return;
        this.focusProposalItem(pid);
        if (restoreFocus) {
          const nextTr = this.stageTableEl.querySelector(`.proposal-parity-table tbody tr[data-prop-row="${CSS.escape(pid)}"]`);
          if (nextTr instanceof HTMLElement) nextTr.focus();
        }
      };
      tr.addEventListener("click", () => focusItem(false));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          focusItem(true);
        }
      });
    });
    this.stageTableEl.querySelectorAll(".pr-parity-table tbody tr[data-pr-path]").forEach((tr) => {
      const focusPath = (restoreFocus) => {
        const p = tr.dataset.prPath;
        if (!p) return;
        this.focusPrFile(p, true);
        if (restoreFocus) {
          const nextTr = this.stageTableEl.querySelector(`.pr-parity-table tbody tr[data-pr-path="${CSS.escape(p)}"]`);
          if (nextTr instanceof HTMLElement) nextTr.focus();
        }
      };
      tr.addEventListener("click", () => focusPath(false));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          focusPath(true);
        }
      });
    });
  }
  bindDrawerResizer() {
    if (!this.drawerResizerEl || !this.drawerEl) return;
    try {
      const saved = Number(window.localStorage?.getItem("orrery.drawerWidthPx"));
      if (Number.isFinite(saved) && saved >= 260 && saved <= 1200) {
        this.drawerWidthPx = saved;
      }
    } catch {
      // ignore storage errors
    }
    const applyWidth = (rawPx) => {
      const maxPx = Math.max(380, Math.round(window.innerWidth * 0.72));
      const next = Math.max(260, Math.min(maxPx, Math.round(rawPx)));
      this.drawerWidthPx = next;
      this.drawerEl.style.width = `${next}px`;
      this.drawerResizerEl.setAttribute("aria-valuenow", String(next));
      try {
        window.localStorage?.setItem("orrery.drawerWidthPx", String(next));
      } catch {
        // ignore storage errors
      }
      if (this.renderer && typeof this.renderer.resize === "function") {
        this.renderer.resize();
        this.drawCanvas();
      }
    };
    this.drawerEl.style.width = `${this.drawerWidthPx}px`;
    let dragging = false;
    let startX = 0;
    let startWidth = this.drawerWidthPx;
    this.drawerResizerEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || window.innerWidth <= 900) return;
      dragging = true;
      startX = e.clientX;
      startWidth = this.drawerEl.getBoundingClientRect().width || this.drawerWidthPx;
      this.drawerResizerEl.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      try {
        this.drawerResizerEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      e.preventDefault();
    });
    this.drawerResizerEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = startX - e.clientX;
      applyWidth(startWidth + dx);
    });
    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      this.drawerResizerEl.classList.remove("dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      if (e && typeof e.pointerId === "number") {
        try {
          this.drawerResizerEl.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };
    this.drawerResizerEl.addEventListener("pointerup", finishDrag);
    this.drawerResizerEl.addEventListener("pointercancel", finishDrag);
    this.drawerResizerEl.addEventListener("dblclick", () => applyWidth(380));
    this.drawerResizerEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        applyWidth(this.drawerWidthPx + 24);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        applyWidth(this.drawerWidthPx - 24);
      } else if (e.key === "Home") {
        e.preventDefault();
        applyWidth(380);
      }
    });
  }
  renderDrawer() {
    this.drawerEl.className = this.drawerOpen ? "drawer" : "drawer collapsed";
    if (this.drawerResizerEl) {
      this.drawerResizerEl.className = this.drawerOpen ? "drawer-resizer" : "drawer-resizer collapsed";
    }
    if (!this.drawerOpen) return;
    if (this.drawerWidthPx) {
      this.drawerEl.style.width = `${this.drawerWidthPx}px`;
    }
    const tabs = [
      { id: "inspect", label: "Inspect (I)" },
      { id: "pr", label: `PRs (B)${this.activePr ? " \xB7 1" : ""}` },
      { id: "stories", label: `Stories (G)${this.activeStory ? " \xB7 1" : ""}` },
      { id: "proposed", label: `Proposed (O)${this.activeProposal ? " \xB7 1" : ""}` },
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
    else if (this.drawerTab === "pr") this.renderPrTab();
    else if (this.drawerTab === "stories") this.renderStoriesTab();
    else if (this.drawerTab === "proposed") this.renderProposedTab();
    else this.renderLegendTab();
  }
  renderProposedTab() {
    const presetButtons = this.proposals.map((p) => {
      const active = this.activeProposal?.id === p.id;
      const ws = p.workState === "in-progress" ? "In-Progress" : "Proposed";
      const grp = p.exclusivityGroup ? ` \xB7 group:${p.exclusivityGroup}` : "";
      const itemCount = active && this.activeProposal ? this.activeProposal.summaryStats.totalItems : (p.items?.length ?? 0);
      return `<button type="button" class="btn btn-wrap ${active ? "btn-primary" : ""}" style="width:100%;" data-prop-id="${esc(p.id ?? p.title)}">
        ${active ? "\u25CF " : "\u25B6 "}${esc(p.title)}
        <div style="font-size:10.5px;opacity:0.85;margin-top:2px;">${esc(ws)}${esc(grp)} \xB7 ${itemCount} item(s)</div>
      </button>`;
    }).join("");

    let activePropHtml = "";
    if (this.activeProposal) {
      const pr = this.activeProposal;
      const st = pr.summaryStats;
      const itemCards = pr.hollowBuildings.map((hb) => {
        const isSel = this.selectedProposalItemId === hb.id;
        const isErr = hb.status !== "placed";
        const kindLabel = hb.kind === "modify-file" ? "modify" : hb.kind === "new-capability" ? "capability" : "new";
        const sizeStr = hb.kind === "modify-file"
          ? `${hb.estimatedDeltaLines !== null && hb.estimatedDeltaLines >= 0 ? "+" : ""}${hb.estimatedDeltaLines ?? "?"}L (obs ${hb.observedLines ?? "?"}L)`
          : `~${hb.estimatedLines ?? "?"}L`;
        return `
          <button type="button" class="story-step-btn ${isSel ? "active" : ""} ${isErr ? "unresolved" : ""}" data-prop-item="${esc(hb.id)}"${isSel ? ' aria-current="true"' : ""}>
            <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="mono"><strong>${esc(hb.label)}</strong></span>
              <span style="display:flex;gap:4px;">
                <span class="badge badge-inferred">${esc(kindLabel)} \xB7 ${esc(hb.workState)}</span>
                <span class="badge ${isErr ? "badge-error" : "badge-unknown"}">${esc(sizeStr)}</span>
              </span>
            </div>
            <div class="mono" style="font-size:11px;color:var(--muted);word-break:break-all;">${esc(hb.path)}</div>
            ${isErr ? `<div style="font-size:11.5px;color:var(--err-ink);">${esc(hb.detail)}</div>` : `<div style="font-size:11px;color:var(--muted);">${esc(hb.districtLabel)} \xB7 confidence: ${esc(hb.confidence)}</div>`}
            ${hb.rationale ? `<div style="font-size:11.5px;">${esc(hb.rationale)}</div>` : ""}
          </button>
        `;
      }).join("");

      activePropHtml = `
        <div class="section-card">
          <h3>
            <span>${esc(pr.title)}</span>
            <button type="button" class="btn" id="btn-clear-proposal">Clear</button>
          </h3>
          ${pr.summary ? `<p style="margin:0 0 6px 0;font-size:12px;">${esc(pr.summary)}</p>` : ""}
          ${pr.provenance.revisionSkewWarning ? `<div class="badge badge-error" style="white-space:normal;margin-bottom:6px;">${esc(pr.provenance.revisionSkewWarning)}</div>` : ""}
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
            <span class="badge badge-inferred">Inferred \xB7 Hollow Estimate</span>
            <span class="badge badge-unknown">+${st.totalEstimatedAddedLines} est. LOC</span>
            <span class="badge badge-unknown">${st.newFiles} new \xB7 ${st.modifiedFiles} mod</span>
            ${pr.exclusivityGroup ? `<span class="badge badge-unknown">future: ${esc(pr.exclusivityGroup)}</span>` : ""}
          </div>
          <div style="font-size:11px;color:var(--muted);margin-bottom:8px;">${esc(pr.provenance.epistemicNote)} Base @ <span class="mono">${esc(pr.provenance.baseRevision.slice(0, 7))}</span>.</div>
          <div style="display:flex;flex-direction:column;gap:5px;">${itemCards}</div>
        </div>
      `;
    }

    const mcpDetailsHtml = __ORRERY_OFFLINE_ONLY__
      ? ""
      : (() => {
          const mcpSnippet = JSON.stringify(
            {
              mcpServers: {
                "syzygy-orrery": {
                  command: "node",
                  args: ["apps/orrery-study/mcp-server.mjs"],
                  env: { ORRERY_SERVER_URL: this.mode === "live" ? `${window.location.origin}${this.basePath}` : "http://127.0.0.1:4173" }
                }
              }
            },
            null,
            2
          );
          return `<details style="margin-top:8px;">
          <summary style="cursor:pointer;font-size:11.5px;color:var(--muted);">MCP stdio server config (<code>orrery_render_proposed_work</code>)</summary>
          <pre class="mono" style="white-space:pre-wrap;font-size:10.5px;background:var(--surface);padding:6px;border-radius:4px;border:1px solid var(--border);margin:6px 0 0 0;">${esc(mcpSnippet)}</pre>
        </details>`;
        })();

    this.drawerBodyEl.innerHTML = `
      <div class="section-card">
        <h3>Candidate Futures & In-Progress Work (RFC9-40)</h3>
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">Hollow wireframe outlines render estimated work without modifying Observed coordinates or status (selectable one candidate future at a time).</div>
        <div style="display:flex;flex-direction:column;gap:5px;">${presetButtons}</div>
      </div>
      ${activePropHtml}
      <div class="section-card">
        <h3>Push Estimated Hollow Outlines (MCP / JSON)</h3>
        <textarea id="proposal-json-input" class="code-area" style="min-height:140px;" aria-label="Proposed work estimation JSON">${esc(this.proposalComposerDraft)}</textarea>
        <div style="display:flex;gap:6px;margin-top:6px;">
          <button type="button" class="btn btn-primary" id="btn-render-proposal">Render Hollow Outlines</button>
        </div>
        ${mcpDetailsHtml}
      </div>
    `;

    this.drawerBodyEl.querySelectorAll("button[data-prop-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = this.proposals.find((p) => (p.id ?? p.title) === btn.dataset.propId);
        if (found) this.activateProposal(found, true);
      });
    });
    this.drawerBodyEl.querySelector("#btn-clear-proposal")?.addEventListener("click", () => this.clearProposal());
    this.drawerBodyEl.querySelectorAll("button[data-prop-item]").forEach((btn) => {
      btn.addEventListener("click", () => this.focusProposalItem(btn.dataset.propItem));
    });
    const jsonArea = this.drawerBodyEl.querySelector("#proposal-json-input");
    jsonArea.addEventListener("input", () => {
      this.proposalComposerDraft = jsonArea.value;
    });
    this.drawerBodyEl.querySelector("#btn-render-proposal").addEventListener("click", () => {
      void this.submitProposalJson();
    });
  }
  upsertAndActivatePr(compiledPr, announce = true) {
    if (!compiledPr) return;
    const idx = this.prs.findIndex((p) => p.id === compiledPr.id);
    if (idx >= 0) this.prs[idx] = compiledPr;
    else this.prs.unshift(compiledPr);
    this.activePr = compiledPr;
    this.activePrRawInput = null;
    if (announce) {
      this.showToast(
        `PR active: ${compiledPr.metadata.title} (+${compiledPr.summary.totalAdditions}/-${compiledPr.summary.totalDeletions}, ${compiledPr.summary.totalChangedFiles} files)`
      );
    }
    this.renderAll();
  }
  async refreshActivePrFromServer() {
    if (!this.activePr || this.mode !== "live") return;
    // Use read-only GET /api/prs (NEVER mutating POST /activate) and bind to both active PR id and action seq (`Codex R2-2 D6`)!
    const op = this.captureOpContext();
    const wantPrId = this.activePr.id;
    const reqPrSeq = this.prActionSeq;
    try {
      const res = await this.apiFetch("/api/prs");
      if (res.ok) {
        const data = await res.json();
        if (!this.isExactOpContext(op) || reqPrSeq !== this.prActionSeq || this.activePr?.id !== wantPrId) return;
        const respNonce = readResponseDaemonNonce(res);
        // Reject obsolete delayed GET /api/prs responses older than already-applied SSE overlay state (`Codex R5 F7`)!
        if (!this.canAdmitOverlayVersion(data?.overlayVersion, respNonce)) return;
        if (typeof data?.overlayVersion === "number") {
          this.recordLiveOverlayVersion(data.overlayVersion, respNonce);
        }
        const found = (Array.isArray(data?.prs) ? data.prs : []).find((p) => p.id === wantPrId);
        if (found) this.upsertAndActivatePr(found, false);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }
  async activatePrById(id) {
    if (this.mode === "live") {
      const op = this.captureOpContext();
      const reqPrSeq = (this.prActionSeq += 1);
      try {
        const res = await this.apiFetch(`/api/prs/${encodeURIComponent(id)}/activate`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "Failed to activate PR",
          extraStillCurrent: reqPrSeq === this.prActionSeq,
          onSuccess: () => {
            if (typeof data.overlayVersion === "number") {
              this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
            }
            this.upsertAndActivatePr(data.pr, true);
          }
        });
        return;
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
        return;
      }
    }
    const found = this.prs.find((p) => p.id === id);
    if (found) {
      this.activePr = found;
      this.renderAll();
    }
  }
  seedRepoAwareDrafts() {
    if (!this.headSnapshot || this.headSnapshot.projectId === "ontological") return;
    const codeFiles = (this.headSnapshot.files || [])
      .filter((f) => f.resourceKind === "code" && typeof f.path === "string" && f.path.length > 0)
      .slice(0, 3);
    if (codeFiles.length === 0) {
      this.composerDraft = "1. src/main.ts:1 # Entry module\n2. src/worker.ts:1 # Downstream call (Inferred hop)";
      this.proposalComposerDraft = JSON.stringify(
        {
          title: `Estimated: ${this.headSnapshot.projectName || this.headSnapshot.projectId} Change`,
          workState: "proposed",
          exclusivityGroup: "candidate-a",
          author: "interactive-estimator",
          items: [
            {
              kind: "new-file",
              path: "src/proposed_module.ts",
              estimatedLines: 120,
              confidence: "medium",
              rationale: "Proposed helper module (Inferred estimate)."
            }
          ]
        },
        null,
        2
      );
      return;
    }
    const f0 = codeFiles[0];
    const f1 = codeFiles[1] || f0;
    const line0 = Math.min(Math.max(1, Math.floor((f0.lineCount || 20) / 4)), f0.lineCount || 1);
    const line1 = Math.min(Math.max(1, Math.floor((f1.lineCount || 20) / 3)), f1.lineCount || 1);
    this.composerDraft = [
      `1. ${f0.path}:${line0} # Entry module`,
      ...(f1.path !== f0.path ? [`2. ${f1.path}:${line1} # Downstream call (Inferred hop)`] : [])
    ].join("\n");
    const dir = f0.path.includes("/") ? f0.path.slice(0, f0.path.lastIndexOf("/")) : "src";
    const base = f0.path.includes("/") ? f0.path.slice(f0.path.lastIndexOf("/") + 1) : f0.path;
    const dotIdx = base.lastIndexOf(".");
    const ext = dotIdx > 0 ? base.slice(dotIdx) : ".ts";
    this.proposalComposerDraft = JSON.stringify(
      {
        title: `Estimated: ${this.headSnapshot.projectName || this.headSnapshot.projectId} Change`,
        workState: "proposed",
        exclusivityGroup: "candidate-a",
        author: "interactive-estimator",
        items: [
          {
            kind: "new-file",
            path: `${dir}/proposed_module${ext}`,
            nearPath: f0.path,
            estimatedLines: 180,
            confidence: "medium",
            rationale: "Proposed helper module (Inferred estimate).",
            estimatedImports: [f0.path]
          },
          {
            kind: "modify-file",
            path: f0.path,
            estimatedDeltaLines: 45,
            confidence: "high",
            rationale: "Wire new helper entry point."
          }
        ]
      },
      null,
      2
    );
  }
  loadSamplePr() {
    if (this.mode === "live" && this.prs.some((p) => p.id === "sample-pr-42")) {
      void this.activatePrById("sample-pr-42");
      return;
    }
    if (this.snapshot?.projectId !== "ontological") {
      this.drawerOpen = true;
      this.drawerTab = "pr";
      this.showToast("Enter base/head Git refs or submit a PR via `orrery pr` / MCP for this repository.");
      this.renderAll();
      return;
    }
    const sampleInput = buildSampleOntologicalPrDiff(this.snapshot);
    const compiled = compilePullRequestDiff(this.snapshot, this.projection, sampleInput, {
      classifier: this.classifierSpec ?? null
    });
    this.activePrRawInput = sampleInput;
    const idx = this.prs.findIndex((p) => p.id === compiled.id);
    if (idx >= 0) this.prs[idx] = compiled;
    else this.prs.unshift(compiled);
    this.activePr = compiled;
    this.showToast("Loaded Synthetic Sample PR #42 (try switching Maturity / Verify / Coupling lenses!).");
    this.renderAll();
  }
  async submitGitPrForm() {
    const baseRef = this.prBaseRefDraft.trim();
    const headRef = this.prHeadRefDraft.trim();
    if (!baseRef || !headRef) {
      this.showToast("Enter both target (base) and PR (head) Git refs.", true);
      return;
    }
    if (this.mode !== "live") {
      this.showToast("Local Git ref diff requires live `orrery serve`. Use Sample PR in offline mode.", true);
      return;
    }
    const op = this.captureOpContext();
    const reqPrSeq = (this.prActionSeq += 1);
    try {
      const payload = {
        baseRef,
        headRef,
        ...(this.prTitleDraft.trim() ? { title: this.prTitleDraft.trim() } : {}),
        ...(this.prUrlDraft.trim() ? { externalUrl: this.prUrlDraft.trim() } : {}),
        ...(this.prLcovDraft.trim() ? { lcov: this.prLcovDraft.trim(), coverageSourceLabel: "Pasted LCOV" } : {})
      };
      const res = await this.apiFetch("/api/prs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      this.applyLiveRequestReply(op, {
        ok: res.ok,
        errorMessage: data.error || "Failed to load PR diff",
        extraStillCurrent: reqPrSeq === this.prActionSeq,
        onSuccess: () => {
          if (typeof data.overlayVersion === "number") {
            this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
          }
          this.upsertAndActivatePr(data.pr, true);
        }
      });
    } catch (err) {
      this.applyLiveRequestReply(op, {
        ok: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      });
    }
  }
  async attachPrCoverage(opts = {}) {
    if (!this.activePr) return;
    if (this.mode === "live" && !this.activePrRawInput) {
      const op = this.captureOpContext();
      const targetPrId = this.activePr.id;
      try {
        const res = await this.apiFetch(`/api/prs/${encodeURIComponent(targetPrId)}/coverage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(opts)
        });
        const data = await res.json().catch(() => ({}));
        this.applyLiveRequestReply(op, {
          ok: res.ok,
          errorMessage: data.error || "Failed to attach PR coverage",
          extraStillCurrent: this.activePr?.id === targetPrId,
          onSuccess: () => {
            if (typeof data.overlayVersion === "number") {
              this.recordLiveOverlayVersion(data.overlayVersion, readResponseDaemonNonce(res));
            }
            this.upsertAndActivatePr(data.pr, false);
            const s = data.pr.summary;
            this.showToast(
              opts.clear
                ? "Detached coverage artifact (Verification lens reverted to Unknown)."
                : `Attached LCOV coverage — executed diff coverage: ${formatPrCoverageText(s.executedDiffCoveragePct, s.totalCoveredChangedLines, s.totalChangedExecutableLines, s.coverageGateBacked)}`
            );
          }
        });
        return;
      } catch (err) {
        this.applyLiveRequestReply(op, {
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        });
        return;
      }
    }
    // Offline/local re-compilation path
    const baseInput = this.activePrRawInput || buildSampleOntologicalPrDiff(this.snapshot);
    let nextInput;
    if (opts.clear) {
      nextInput = { metadata: baseInput.metadata, files: baseInput.files };
    } else if (opts.syntheticSample) {
      nextInput = {
        ...baseInput,
        coverage: {
          format: "lcov",
          rawLcov: buildSampleOntologicalPrLcov(this.snapshot),
          sourceLabel: "Synthetic sample LCOV (demonstration)"
        }
      };
    } else {
      nextInput = {
        ...baseInput,
        coverage: { format: "lcov", rawLcov: String(opts.rawLcov || opts.lcov || ""), sourceLabel: "Pasted LCOV" }
      };
    }
    this.activePrRawInput = nextInput;
    this.activePr = compilePullRequestDiff(this.snapshot, this.projection, nextInput, {
      classifier: this.classifierSpec ?? null
    });
    const idx = this.prs.findIndex((p) => p.id === this.activePr.id);
    if (idx >= 0) this.prs[idx] = this.activePr;
    this.renderAll();
  }
  clearActivePr() {
    if (this.mode === "live") {
      void this.apiFetch("/api/prs", { method: "DELETE" }).catch(() => null);
    }
    this.activePr = null;
    this.activePrRawInput = null;
    this.renderAll();
  }
  focusPrFile(path, openInspector = false) {
    if (!this.activePr) return;
    const entry = this.activePr.byPath?.[path];
    if (!entry) return;
    const baseB = this.projection.buildings.find((b) => b.id === entry.buildingId);
    if (baseB) {
      this.focusBuilding(baseB, openInspector);
      return;
    }
    const addedB = (this.activePr.addedBuildings || []).find((ab) => ab.buildingId === entry.buildingId);
    if (addedB) {
      this.selectedBuildingId = addedB.buildingId;
      this.selectedDistrictId = null;
      if (openInspector) {
        this.drawerOpen = true;
        this.drawerTab = "inspect";
      }
      this.animateCameraTo(
        { targetX: addedB.x + addedB.width / 2, targetZ: addedB.z + addedB.depth / 2, zoom: Math.max(this.camera.zoom, 18) },
        220
      );
      this.renderAll();
    }
  }
  renderPrReviewBar() {
    if (!this.prReviewBarEl) return;
    if (!this.activePr || this.surfaceMode !== "3d" || this.timelapseOpen || this.activeTrace) {
      this.prReviewBarEl.style.display = "none";
      return;
    }
    const pr = this.activePr;
    const s = pr.summary;
    const baseStatus = pr.baseEvaluation?.targetRevisionStatus || "matched";
    const baseRevShort = (pr.baseEvaluation?.snapshotRevision || "").slice(0, 12);
    const baseMismatchBadge =
      baseStatus === "mismatch"
        ? `<span class="badge badge-unknown pr-base-mismatch-badge" title="${esc(pr.baseEvaluation?.targetRevisionNote || "PR merge-base mismatch")}">Base Mismatch @ ${esc(baseRevShort || "unknown")} · Callers Unknown</span>`
        : baseStatus === "unspecified"
          ? `<span class="badge badge-unknown pr-base-mismatch-badge" title="${esc(pr.baseEvaluation?.targetRevisionNote || "Base SHA unspecified")}">Base @ ${esc(baseRevShort || "unknown")} (unspecified)</span>`
          : `<span class="mono" style="font-size:10.5px;opacity:0.75;">base@${esc(baseRevShort)}</span>`;
    const lensSummary =
      this.lensId === "maturity"
        ? `Maturity · Static Test Delta: ${s.staticTestedFilePct !== null ? `${s.staticTestedFilePct}%` : "N/A"} (${s.testedDirectFiles + s.testedSuiteFiles}/${s.changedCodeFiles} files · non-green)`
        : this.lensId === "verification"
          ? s.coverageAttached && s.executedDiffCoveragePct !== null
            ? `Verify · Executed Diff Coverage: ${s.executedDiffCoveragePct}% (${s.totalCoveredChangedLines}/${s.totalChangedExecutableLines} lines · ${s.coverageGateBacked ? "gate-backed" : "unverified / non-green"})`
            : "Verify · Executed Diff Coverage: Unknown (attach LCOV)"
          : this.lensId === "coupling"
            ? s.blastRadiusUnknown
              ? "Coupling · Blast Radius: Unknown (base revision mismatch)"
              : `Coupling · Blast Radius: ${s.impactedCallerCount} unchanged caller(s) across ${s.impactedDistrictCount} district(s)`
            : this.lensId === "loc"
              ? `Hotspots · PR Delta +${s.totalAdditions}/-${s.totalDeletions} across ${s.touchedDistrictCount} district(s)`
              : `Arch · ${s.addedFiles} added · ${s.modifiedFiles} modified · ${s.deletedFiles} deleted`;

    const focusedBarBtnId =
      document.activeElement instanceof HTMLElement && this.prReviewBarEl.contains(document.activeElement)
        ? document.activeElement.id
        : null;
    this.prReviewBarEl.style.display = "flex";
    this.prReviewBarEl.innerHTML = `
      <strong>${pr.metadata.number ? `PR #${pr.metadata.number}` : "PR Diff"}</strong>
      <span class="mono" style="font-size:11px;opacity:0.85;">${esc(pr.metadata.baseRef)} \u2190 ${esc(pr.metadata.headRef)}</span>
      ${baseMismatchBadge}
      ${s.parseFailureCount ? `<span class="badge badge-unknown" title="Some PR files failed static parsing; linkage is Unknown (VIS-2).">Parse Failed: ${s.parseFailureCount}</span>` : ""}
      <span class="mono"><span class="pr-delta-add">+${s.totalAdditions}</span>/<span class="pr-delta-del">-${s.totalDeletions}</span></span>
      <span style="opacity:0.9;">${esc(lensSummary)}</span>
      <button type="button" class="btn ${this.prFocusMode ? "btn-active" : ""}" id="pr-bar-focus" aria-pressed="${this.prFocusMode}" title="Dim unchanged target-branch buildings">Focus PR</button>
      <button type="button" class="btn ${this.prShowArcs ? "btn-active" : ""}" id="pr-bar-arcs" aria-pressed="${this.prShowArcs}" title="Toggle PR test-delta & blast-radius arcs">Arcs</button>
      ${this.lensId === "verification" && !s.coverageAttached ? `<button type="button" class="btn btn-primary" id="pr-bar-lcov">Attach LCOV</button>` : ""}
      <button type="button" class="btn" id="pr-bar-panel">Details</button>
      <button type="button" class="btn" id="pr-bar-exit">Exit PR</button>
    `;
    this.prReviewBarEl.querySelector("#pr-bar-focus")?.addEventListener("click", () => {
      this.prFocusMode = !this.prFocusMode;
      this.renderAll();
    });
    this.prReviewBarEl.querySelector("#pr-bar-arcs")?.addEventListener("click", () => {
      this.prShowArcs = !this.prShowArcs;
      this.renderAll();
    });
    this.prReviewBarEl.querySelector("#pr-bar-lcov")?.addEventListener("click", () => {
      if (this.activePr?.syntheticSample) {
        void this.attachPrCoverage({ syntheticSample: true });
      } else {
        this.drawerOpen = true;
        this.drawerTab = "pr";
        this.renderAll();
      }
    });
    this.prReviewBarEl.querySelector("#pr-bar-panel")?.addEventListener("click", () => {
      this.drawerOpen = true;
      this.drawerTab = "pr";
      this.renderDrawer();
    });
    this.prReviewBarEl.querySelector("#pr-bar-exit")?.addEventListener("click", () => this.clearActivePr());
    if (focusedBarBtnId) {
      const nextBtn = this.prReviewBarEl.querySelector(`#${CSS.escape(focusedBarBtnId)}`);
      if (nextBtn instanceof HTMLElement) nextBtn.focus();
    }
  }
  renderPrTab() {
    const refDatalist = this.gitRefs.length > 0
      ? `<datalist id="pr-git-refs">${this.gitRefs.map((r) => `<option value="${esc(r.name)}">${esc(r.kind)} (${esc(r.sha)})</option>`).join("")}</datalist>`
      : "";
    const loadedBtns = this.prs.map((p) => {
      const isActive = this.activePr?.id === p.id;
      return `<button type="button" class="btn btn-wrap ${isActive ? "btn-primary" : ""}" style="width:100%;margin-bottom:4px;text-align:left;" data-pr-activate="${esc(p.id)}">
        ${isActive ? "\u25CF " : "\u25B6 "}${p.metadata.number ? `#${p.metadata.number} ` : ""}${esc(p.metadata.title)}
        <div style="font-size:10.5px;opacity:0.85;margin-top:2px;">${esc(p.metadata.baseRef)} \u2190 ${esc(p.metadata.headRef)} \xB7 +${p.summary.totalAdditions}/-${p.summary.totalDeletions} \xB7 ${p.summary.totalChangedFiles} files${p.syntheticSample ? " \xB7 Synthetic sample" : ""}</div>
      </button>`;
    }).join("");

    let activeHtml = "";
    if (this.activePr) {
      const pr = this.activePr;
      const s = pr.summary;
      const codeTotal = Math.max(1, s.changedCodeFiles);
      const pctDirect = (s.testedDirectFiles / codeTotal) * 100;
      const pctSuite = (s.testedSuiteFiles / codeTotal) * 100;
      const pctExisting = (s.existingTestOnlyFiles / codeTotal) * 100;
      const pctUntested = (s.untestedFiles / codeTotal) * 100;

      const filteredFiles = pr.files.filter((f) => {
        if (this.prFileFilter === "code") return f.resourceKind === "code";
        if (this.prFileFilter === "untested") return f.staticTestDelta === "untested-in-pr" || f.staticTestDelta === "existing-test-only";
        if (this.prFileFilter === "tests") return f.resourceKind === "test";
        if (this.prFileFilter === "blast") return f.blastRadiusCallerIds.length > 0;
        return true;
      });

      const fileRowsHtml = filteredFiles.map((f) => {
        const shade = f.lensShading?.[this.lensId] || f.lensShading?.architecture;
        const isSel = f.buildingId === this.selectedBuildingId;
        const covLabel =
          f.executedCoverage.diffCoveragePct !== null
            ? `Cov ${f.executedCoverage.diffCoveragePct}% (${s.coverageGateBacked ? "gate" : "unverified"})`
            : f.resourceKind === "code" && f.diffKind !== "deleted"
              ? "Cov Unknown"
              : "";
        return `<button type="button" class="pr-file-row ${isSel ? "active" : ""}" data-pr-file="${esc(f.path)}">
          <div class="pr-file-head">
            <span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              <span class="pr-swatch" style="background:${esc(shade?.color || "#36809e")};"></span>
              ${esc(f.path)}
            </span>
            <span class="mono" style="flex-shrink:0;"><span class="pr-delta-add">+${f.additions}</span>/<span class="pr-delta-del">-${f.deletions}</span></span>
          </div>
          <div class="pr-file-meta">
            <span class="badge">${esc(shade?.badge || f.diffKind)}</span>
            <span>${esc(f.staticTestDelta)}</span>
            ${f.parseFailed ? `<span class="badge badge-unknown">Parse Unknown</span>` : ""}
            ${covLabel ? `<span>\xB7 ${esc(covLabel)}</span>` : ""}
            ${f.blastRadiusCallerIds.length > 0 ? `<span>\xB7 ${f.blastRadiusCallerIds.length} caller(s)</span>` : ""}
          </div>
        </button>`;
      }).join("");

      activeHtml = `
        <div class="section-card">
          <h3>
            <span>${pr.metadata.number ? `PR #${pr.metadata.number}: ` : ""}${esc(pr.metadata.title)}</span>
            <button type="button" class="btn" id="btn-pr-clear">Exit</button>
          </h3>
          ${pr.syntheticSample ? `<div class="badge badge-inferred" style="margin-bottom:6px;">Synthetic sample PR (VIS-2 disclosure)</div>` : ""}
          ${s.parseFailureCount ? `<div class="badge badge-unknown" role="status" style="display:block;margin-bottom:6px;padding:5px 7px;white-space:normal;"><strong>Static Parse Failure (VIS-2)</strong>: ${s.parseFailureCount} PR file(s) failed static parsing; test linkage for affected files is disclosed as Unknown.</div>` : ""}
          ${pr.baseEvaluation?.targetRevisionStatus && pr.baseEvaluation.targetRevisionStatus !== "matched" ? `<div class="badge badge-unknown pr-base-warning" role="status" style="display:block;margin-bottom:6px;padding:5px 7px;white-space:normal;">${pr.baseEvaluation.targetRevisionStatus === "mismatch" ? "<strong>Base Revision Mismatch</strong>: " : "<strong>Base Revision Unspecified</strong>: "}${esc(pr.baseEvaluation.targetRevisionNote || "Effective base snapshot may differ from PR merge-base.")}</div>` : ""}
          <div style="font-size:11.5px;margin-bottom:6px;">
            <span class="mono">${esc(pr.metadata.baseRef)}</span> \u2190 <span class="mono">${esc(pr.metadata.headRef)}</span>
            \xB7 base <span class="mono">${esc((pr.baseEvaluation?.snapshotRevision || "").slice(0, 12) || "unknown")}</span>
            \xB7 by <strong>${esc(pr.metadata.author)}</strong>
            ${pr.metadata.externalUrl ? ` \xB7 <a href="${esc(pr.metadata.externalUrl.url)}" target="_blank" rel="noopener noreferrer">Open Forge PR \u2197</a>` : ""}
          </div>
          <dl class="kv-grid">
            <dt>Diff</dt><dd class="mono"><span class="pr-delta-add">+${s.totalAdditions}</span> / <span class="pr-delta-del">-${s.totalDeletions}</span> (${s.totalChangedFiles} files)</dd>
            <dt>Test Delta (Static)</dt><dd><strong>${s.staticTestedFilePct !== null ? `${s.staticTestedFilePct}%` : "N/A"}</strong> files (${s.testedDirectFiles + s.testedSuiteFiles}/${s.changedCodeFiles}) \xB7 ${s.staticTestedLinePct !== null ? `${s.staticTestedLinePct}%` : "N/A"} new code lines</dd>
            <dt>Diff Coverage (LCOV)</dt><dd>${s.coverageAttached && s.executedDiffCoveragePct !== null ? `<strong>${s.executedDiffCoveragePct}%</strong> (${s.totalCoveredChangedLines}/${s.totalChangedExecutableLines} exec lines · ${s.coverageGateBacked ? "gate-backed" : "unverified / non-green"})` : s.coverageRevisionMismatch ? `<span class="badge badge-unknown">Unknown · revision mismatch</span><div style="font-size:10.5px;color:var(--muted);margin-top:2px;">${esc(s.coverageRevisionNote || "Coverage boundRevision conflicts with PR headSha.")}</div>` : `<span class="badge badge-unknown">Unknown \xB7 missing-evidence</span>`}</dd>
            <dt>Blast Radius</dt><dd>${s.blastRadiusUnknown ? `<span class="badge badge-unknown">Unknown \xB7 base revision mismatch</span>` : `<strong>${s.impactedCallerCount}</strong> unchanged caller(s) in ${s.impactedDistrictCount} district(s)`}</dd>
          </dl>
          <div style="font-size:10.5px;color:var(--muted);margin-top:6px;">Static Test-Delta Breakdown (Maturity lens \xB7 non-green per RFC9-33):</div>
          <div class="pr-gauge" title="Direct: ${s.testedDirectFiles}, Suite: ${s.testedSuiteFiles}, Existing-Only: ${s.existingTestOnlyFiles}, Untested: ${s.untestedFiles}">
            ${pctDirect > 0 ? `<div class="pr-gauge-seg" style="width:${pctDirect}%;background:#3b73a3;"></div>` : ""}
            ${pctSuite > 0 ? `<div class="pr-gauge-seg" style="width:${pctSuite}%;background:#4f829c;"></div>` : ""}
            ${pctExisting > 0 ? `<div class="pr-gauge-seg" style="width:${pctExisting}%;background:#c48836;"></div>` : ""}
            ${pctUntested > 0 ? `<div class="pr-gauge-seg" style="width:${pctUntested}%;background:#6e747d;"></div>` : ""}
          </div>
          <div style="font-size:10.5px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px;">
            <span>\u25A0 Direct: ${s.testedDirectFiles}</span>
            <span>\u25A0 Suite: ${s.testedSuiteFiles}</span>
            <span>\u25A0 Existing-Only: ${s.existingTestOnlyFiles}</span>
            <span>\u25A0 Untested: ${s.untestedFiles}</span>
            <span>\u25A0 PR Tests: ${s.changedTestFiles} (+${s.addedTestLines})</span>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">
            <button type="button" class="btn ${this.lensId === "maturity" ? "btn-primary" : ""}" data-pr-lens="maturity">3 Maturity (Test Delta)</button>
            <button type="button" class="btn ${this.lensId === "verification" ? "btn-primary" : ""}" data-pr-lens="verification">4 Verify (Diff Cov)</button>
            <button type="button" class="btn ${this.lensId === "coupling" ? "btn-primary" : ""}" data-pr-lens="coupling">5 Coupling (Blast)</button>
          </div>
          <div style="font-size:10.5px;color:var(--muted);margin-top:6px;">${esc(s.sec5DisclosureLabel)}</div>
        </div>
        <div class="section-card">
          <h3>Executed Diff-Line Coverage (LCOV)</h3>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
            ${pr.syntheticSample ? `<button type="button" class="btn btn-primary" id="btn-pr-sample-lcov">Attach Sample LCOV</button>` : ""}
            ${s.coverageAttached ? `<button type="button" class="btn" id="btn-pr-clear-lcov">Detach Coverage</button>` : ""}
          </div>
          <details ${!s.coverageAttached ? "" : ""}>
            <summary style="cursor:pointer;font-size:11.5px;font-weight:600;">Paste LCOV report (SF:/DA: lines)</summary>
            <textarea id="pr-lcov-input" rows="4" style="width:100%;margin-top:5px;font-family:monospace;font-size:11px;" placeholder="SF:src/engine/commit.ts&#10;DA:40,5&#10;DA:41,0&#10;end_of_record">${esc(this.prLcovDraft)}</textarea>
            <button type="button" class="btn btn-primary" id="btn-pr-apply-lcov" style="margin-top:4px;">Apply LCOV to PR</button>
          </details>
        </div>
        <div class="section-card">
          <h3>PR Files (${filteredFiles.length}/${pr.files.length})</h3>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;">
            ${["all", "code", "untested", "tests", "blast"].map((fk) => `<button type="button" class="btn ${this.prFileFilter === fk ? "btn-active" : ""}" data-pr-filter="${fk}">${fk === "untested" ? "Needs Tests" : fk === "blast" ? "Blast" : fk[0].toUpperCase() + fk.slice(1)}</button>`).join("")}
          </div>
          ${fileRowsHtml || `<div class="muted" style="font-size:11.5px;">No files match this filter.</div>`}
        </div>
      `;
    }

    this.drawerBodyEl.innerHTML = `
      ${activeHtml}
      <div class="section-card">
        <h3>Load Pull Request (Git merge-base..head)</h3>
        ${refDatalist}
        <div class="pr-form-grid">
          <label style="font-size:11px;">Target Branch (Base)
            <input id="pr-base-ref" list="pr-git-refs" value="${esc(this.prBaseRefDraft)}" placeholder="main" />
          </label>
          <label style="font-size:11px;">PR Branch / Ref (Head)
            <input id="pr-head-ref" list="pr-git-refs" value="${esc(this.prHeadRefDraft)}" placeholder="feat/my-pr or refs/pull/42/head" />
          </label>
        </div>
        <div class="pr-form-grid">
          <label style="font-size:11px;">Title (optional)
            <input id="pr-title-input" value="${esc(this.prTitleDraft)}" placeholder="Auto from HEAD commit" />
          </label>
          <label style="font-size:11px;">Forge PR URL (optional)
            <input id="pr-url-input" value="${esc(this.prUrlDraft)}" placeholder="${__ORRERY_OFFLINE_ONLY__ ? "Optional PR reference" : "https://github.com/..."}" />
          </label>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-pr-load-git" ${this.mode !== "live" ? "disabled" : ""}>Render Git PR Diff</button>
          ${this.snapshot?.projectId === "ontological" ? `<button type="button" class="btn" id="btn-pr-load-sample">Load Sample PR #42</button>` : ""}
        </div>
        ${!this.hasTargetRepo && this.mode === "live" ? `<div class="muted" style="font-size:11px;margin-top:5px;">Tip: Start via <code>orrery serve &lt;instanceDir&gt;</code> to bind a local Git repo, or push PRs via MCP <code>orrery_render_pr</code>.</div>` : ""}
      </div>
      ${loadedBtns ? `<div class="section-card"><h3>Loaded Pull Requests (${this.prs.length})</h3>${loadedBtns}</div>` : ""}
    `;

    this.drawerBodyEl.querySelector("#pr-base-ref")?.addEventListener("input", (e) => { this.prBaseRefDraft = e.target.value; });
    this.drawerBodyEl.querySelector("#pr-head-ref")?.addEventListener("input", (e) => { this.prHeadRefDraft = e.target.value; });
    this.drawerBodyEl.querySelector("#pr-title-input")?.addEventListener("input", (e) => { this.prTitleDraft = e.target.value; });
    this.drawerBodyEl.querySelector("#pr-url-input")?.addEventListener("input", (e) => { this.prUrlDraft = e.target.value; });
    this.drawerBodyEl.querySelector("#pr-lcov-input")?.addEventListener("input", (e) => { this.prLcovDraft = e.target.value; });
    this.drawerBodyEl.querySelector("#btn-pr-load-git")?.addEventListener("click", () => { void this.submitGitPrForm(); });
    this.drawerBodyEl.querySelector("#btn-pr-load-sample")?.addEventListener("click", () => this.loadSamplePr());
    this.drawerBodyEl.querySelector("#btn-pr-clear")?.addEventListener("click", () => this.clearActivePr());
    this.drawerBodyEl.querySelector("#btn-pr-sample-lcov")?.addEventListener("click", () => { void this.attachPrCoverage({ syntheticSample: true }); });
    this.drawerBodyEl.querySelector("#btn-pr-clear-lcov")?.addEventListener("click", () => { void this.attachPrCoverage({ clear: true }); });
    this.drawerBodyEl.querySelector("#btn-pr-apply-lcov")?.addEventListener("click", () => {
      if (!this.prLcovDraft.trim()) {
        this.showToast("Paste LCOV content first.", true);
        return;
      }
      void this.attachPrCoverage({ rawLcov: this.prLcovDraft.trim() });
    });
    this.drawerBodyEl.querySelectorAll("button[data-pr-activate]").forEach((btn) => {
      btn.addEventListener("click", () => { void this.activatePrById(btn.dataset.prActivate); });
    });
    this.drawerBodyEl.querySelectorAll("button[data-pr-lens]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchView(this.viewId, btn.dataset.prLens));
    });
    this.drawerBodyEl.querySelectorAll("button[data-pr-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.prFileFilter = btn.dataset.prFilter;
        this.renderPrTab();
      });
    });
    this.drawerBodyEl.querySelectorAll("button[data-pr-file]").forEach((btn) => {
      btn.addEventListener("click", () => this.focusPrFile(btn.dataset.prFile, false));
    });
  }
  renderInspectTab() {
    const b = this.projection.buildings.find((x) => x.id === this.selectedBuildingId);
    const addedPrB = !b && this.activePr
      ? (this.activePr.addedBuildings || []).find((ab) => ab.buildingId === this.selectedBuildingId)
      : null;
    if (addedPrB && this.activePr) {
      const prEntry = this.activePr.byBuildingId?.[addedPrB.buildingId] || this.activePr.byPath?.[addedPrB.path];
      const shade = prEntry?.lensShading?.[this.lensId] || prEntry?.lensShading?.architecture;
      const baseStatus = this.activePr.baseEvaluation?.targetRevisionStatus || "matched";
      const covStr = formatPrCoverageText(
        prEntry?.executedCoverage?.diffCoveragePct,
        prEntry?.executedCoverage?.coveredChangedLines,
        prEntry?.executedCoverage?.changedExecutableLines,
        this.activePr.summary?.coverageGateBacked,
        prEntry?.executedCoverage?.status,
      );
      this.drawerBodyEl.innerHTML = `
        <div class="section-card">
          <h3><span>PR Added: ${esc(addedPrB.label)}</span> <span class="badge">${esc(shade?.badge || "NEW")}</span></h3>
          <div class="mono" style="font-size:11px;margin-bottom:6px;">${esc(addedPrB.path)}</div>
          ${baseStatus !== "matched" ? `<div class="badge badge-unknown pr-base-warning" role="status" style="display:block;margin-bottom:6px;padding:4px 6px;white-space:normal;">${baseStatus === "mismatch" ? "Base Revision Mismatch" : "Base Revision Unspecified"}: ${esc(this.activePr.baseEvaluation?.targetRevisionNote || "Effective base snapshot may differ from PR merge-base.")}</div>` : ""}
          <dl class="kv-grid">
            <dt>District</dt><dd>${esc(addedPrB.districtLabel)}</dd>
            <dt>Placement</dt><dd>${esc(addedPrB.mappingNote)}</dd>
            <dt>PR Delta</dt><dd class="mono"><span class="pr-delta-add">+${prEntry?.additions ?? 0}</span> / <span class="pr-delta-del">-${prEntry?.deletions ?? 0}</span></dd>
            <dt>Static Test Delta</dt><dd><strong>${esc(prEntry?.staticTestDelta || "unknown")}</strong> — ${esc(prEntry?.staticTestDeltaReason || "")}</dd>
            <dt>Executed Diff Cov</dt><dd>${esc(covStr)}</dd>
            ${this.activePr.summary?.blastRadiusUnknown ? `<dt>Blast Callers</dt><dd><span class="badge badge-unknown">Unknown · base revision mismatch</span></dd>` : ""}
          </dl>
          ${prEntry?.patchExcerpt ? `<pre style="margin-top:8px;padding:6px;background:var(--bg);border-radius:6px;font-size:10.5px;overflow:auto;max-height:180px;">${esc(prEntry.patchExcerpt)}</pre>` : ""}
        </div>
      `;
      return;
    }
    const d = this.projection.districts.find((x) => x.id === this.selectedDistrictId);
    if (b) {
      const prEntryForB = this.activePr ? (this.activePr.byBuildingId?.[b.id] || this.activePr.byFileId?.[b.fileId] || null) : null;
      const prBlastForB = this.activePr ? (this.activePr.blastRadiusByBuildingId?.[b.id] || null) : null;
      const prInspectCardHtml = prEntryForB
        ? `<div class="section-card" style="border-color:var(--accent);">
            <h3><span>PR Diff Overlay (${esc(prEntryForB.diffKind)})</span> <span class="badge">${esc(prEntryForB.lensShading?.[this.lensId]?.badge || prEntryForB.diffKind)}</span></h3>
            <dl class="kv-grid">
              <dt>Delta</dt><dd class="mono"><span class="pr-delta-add">+${prEntryForB.additions}</span> / <span class="pr-delta-del">-${prEntryForB.deletions}</span></dd>
              <dt>Static Test Delta</dt><dd><strong>${esc(prEntryForB.staticTestDelta)}</strong> — ${esc(prEntryForB.staticTestDeltaReason)}</dd>
              ${prEntryForB.linkedPrTestPaths.length > 0 ? `<dt>PR Linked Tests</dt><dd class="mono">${esc(prEntryForB.linkedPrTestPaths.join(", "))}</dd>` : ""}
              <dt>Executed Diff Cov</dt><dd>${esc(formatPrCoverageText(prEntryForB.executedCoverage.diffCoveragePct, prEntryForB.executedCoverage.coveredChangedLines, prEntryForB.executedCoverage.changedExecutableLines, this.activePr?.summary?.coverageGateBacked, prEntryForB.executedCoverage.status))}</dd>
              ${this.activePr?.summary?.blastRadiusUnknown ? `<dt>Blast Callers</dt><dd><span class="badge badge-unknown">Unknown · base revision mismatch</span></dd>` : prEntryForB.blastRadiusCallerPaths.length > 0 ? `<dt>Blast Callers</dt><dd class="mono">${esc(prEntryForB.blastRadiusCallerPaths.join(", "))}</dd>` : ""}
            </dl>
            ${prEntryForB.patchExcerpt ? `<pre style="margin-top:6px;padding:6px;background:var(--bg);border-radius:6px;font-size:10.5px;overflow:auto;max-height:150px;">${esc(prEntryForB.patchExcerpt)}</pre>` : ""}
          </div>`
        : prBlastForB
          ? `<div class="section-card" style="border-color:#c026d3;">
              <h3>PR Blast-Radius Caller (Unchanged)</h3>
              <p style="margin:0;font-size:11.5px;">This target-branch module directly imports PR-modified file(s): <span class="mono">${esc(prBlastForB.importedPrPaths.join(", "))}</span></p>
            </div>`
          : "";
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
      const insLine = this.inspectedLine || 1;
      const insRefKey = this.refKeyFor(b.path, insLine);
      const isVault = b.resourceKind === "vault";
      const insExcerpt = !isVault && this.inspectSourceOpen ? this.getCachedExcerpt(b.path, insLine) : null;
      if (!isVault && this.inspectSourceOpen && !insExcerpt) {
        this.ensureSourceExcerpt(b.path, insLine);
      }
      const insAnnForm = this.annotatingRef === insRefKey
        ? `<form class="ann-form" id="ins-ann-form" style="margin:6px 0;border:1px solid var(--border);border-radius:5px;">
             <label class="sr-only" for="ins-ann-input">Add annotation for ${esc(insRefKey)}</label>
             <input id="ins-ann-input" class="jump-input" type="text" maxlength="600" placeholder="Note for ${esc(insRefKey)}..." autocomplete="off" />
             <button type="submit" class="btn btn-primary">Save</button>
             <button type="button" class="btn" id="ins-ann-cancel">Cancel</button>
           </form>`
        : "";
      const sourceCardHtml = isVault
        ? ""
        : `<div class="section-card">
             <h3>
               <span>Source Window <span class="mono" style="font-weight:400;color:var(--muted);">:${insLine}</span></span>
               <span style="display:flex;gap:4px;">
                 <button type="button" class="btn ${this.showAnnotations ? "btn-active" : ""}" id="ins-toggle-notes" aria-pressed="${this.showAnnotations}">Notes</button>
                 <button type="button" class="btn" id="ins-add-note">+ Note</button>
                 <button type="button" class="btn" id="ins-toggle-src">${this.inspectSourceOpen ? "Hide" : "Show"}</button>
               </span>
             </h3>
             ${insAnnForm}
             ${this.inspectSourceOpen ? this.renderCodeWindowHtml(insExcerpt, { compact: true, refKey: insRefKey, fallbackLine: insLine }) : `<div style="font-size:11.5px;color:var(--muted);">Click Show to inspect syntax-highlighted source lines.</div>`}
           </div>`;
      this.drawerBodyEl.innerHTML = `
        ${prInspectCardHtml}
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
        ${sourceCardHtml}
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
        ${file?.parseFailed === true ? `<div class="section-card"><div class="badge badge-unknown">Static Parse Failed (Unknown · VIS-2)</div><p style="margin:4px 0 0 0;font-size:11px;color:var(--muted);">Static import and inline-test parsing threw an exception for this file; test linkage is disclosed as Unknown rather than 0.</p></div>` : ""}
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
      this.drawerBodyEl.querySelector("#ins-toggle-src")?.addEventListener("click", () => {
        this.inspectSourceOpen = !this.inspectSourceOpen;
        this.renderInspectTab();
      });
      this.drawerBodyEl.querySelector("#ins-toggle-notes")?.addEventListener("click", () => {
        this.showAnnotations = !this.showAnnotations;
        this.renderInspectTab();
        if (this.surfaceMode === "3d") this.renderStageChrome();
      });
      this.drawerBodyEl.querySelector("#ins-add-note")?.addEventListener("click", () => {
        this.annotatingRef = this.annotatingRef === insRefKey ? null : insRefKey;
        this.renderInspectTab();
        this.drawerBodyEl.querySelector("#ins-ann-input")?.focus();
      });
      this.drawerBodyEl.querySelector("#ins-ann-cancel")?.addEventListener("click", () => {
        this.annotatingRef = null;
        this.renderInspectTab();
      });
      this.drawerBodyEl.querySelector("#ins-ann-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = this.drawerBodyEl.querySelector("#ins-ann-input")?.value || "";
        void this.saveAnnotation(insRefKey, val);
      });
      this.drawerBodyEl.querySelectorAll("button[data-jump]").forEach((btn) => {
        btn.addEventListener("click", () => this.handleJumpRef(btn.dataset.jump));
      });
      this.centerCodeWindows(this.drawerBodyEl);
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
          <dt>Collapsed Vaults</dt><dd>${a.vaultCollapsedFiles} bulk files collapsed into ${a.vaultBuildings} vaults</dd>
          <dt>Secrets (SEC-5)</dt><dd>${esc(this.projection.secretDisclosure.label)}</dd>
        </dl>
      </div>
      ${this.classificationCoverage ? `<div class="section-card">
        <h3>
          <span>Domain Classification Gate</span>
          ${this.classificationCoverage.applicable === false || this.classificationCoverage.totalCodeFiles === 0
            ? `<span class="badge badge-unknown">N/A (0 code files)</span>`
            : `<span class="badge ${this.classificationCoverage.meetsBar ? "badge-observed" : "badge-error"}">${(this.classificationCoverage.coverageRatio * 100).toFixed(1)}% ${this.classificationCoverage.meetsBar ? "\u2265" : "<"} ${Math.round(this.classificationCoverage.minBar * 100)}%</span>`}
        </h3>
        <dl class="kv-grid">
          <dt>Classified Code</dt><dd class="mono">${this.classificationCoverage.classifiedCodeFiles} / ${this.classificationCoverage.totalCodeFiles} modules</dd>
          <dt>Mode</dt><dd class="mono">${esc(this.classificationCoverage.classifierKind)}${this.classifierSpec ? ` (${this.classifierSpec.rules.length} rules \xB7 0 LLM tokens/commit)` : ""}</dd>
          ${this.classifierSpec?.sourceFile ? `<dt>Rule File</dt><dd class="mono">${esc(this.classifierSpec.sourceFile)}</dd>` : ""}
        </dl>
        ${this.classificationCoverage.unclassifiedByGroup.length > 0 ? `<div style="margin-top:6px;font-size:11px;color:var(--muted);">Unclassified remaining: ${this.classificationCoverage.unclassifiedByGroup.map((g) => `<span class="mono">${esc(g.group)} (${g.count})</span>`).join(", ")}</div>` : ""}
        ${this.classificationCoverage.applicable !== false && this.classificationCoverage.totalCodeFiles > 0 && !this.classificationCoverage.meetsBar ? `<div style="margin-top:6px;font-size:11.5px;color:var(--err-ink);">Below configured ${Math.round(this.classificationCoverage.minBar * 100)}% bar. Author deterministic path/crate rules via <span class="mono">orrery_submit_domain_classifier</span> rather than ad-hoc LLM classification per commit.</div>` : ""}
      </div>` : ""}
      <div class="section-card">
        <h3>Largest Code Files</h3>
        <div class="link-list">
          ${topLandmarks.map(
      (m) => `<button type="button" class="link-item" data-select="${esc(m.id)}">${esc(m.path)} \xB7 ${m.lineCount} LOC</button>`
    ).join("")}
        </div>
      </div>
      <div class="section-card">
        <h3>Quick Start Stories (file:line_number)</h3>
        <div class="link-list">
          ${this.stories.slice(0, 4).map((s) => `<button type="button" class="link-item" data-run-story="${esc(s.id ?? s.title)}">\u25B6 ${esc(s.title)}</button>`).join("")}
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
        const refKey = step.resolution.status === "resolved" && step.resolution.ref?.path
          ? this.refKeyFor(step.resolution.ref.path, step.resolution.ref.line ?? 1)
          : step.rawRef;
        const stepAnns = this.annotationsByRef.get(refKey) || [];
        const edgeBadge = inEdge ? `<span class="badge ${inEdge.epistemicLabel === "observed" ? "badge-observed" : inEdge.epistemicLabel === "inferred" ? "badge-inferred" : "badge-error"}">${esc(inEdge.fromStep)}->${esc(inEdge.toStep)} ${esc(inEdge.basis)}</span>` : "";
        return `
            <button type="button" class="story-step-btn ${isCur ? "active" : ""} ${unresolved ? "unresolved" : ""}" data-step-idx="${step.index}"${isCur ? ' aria-current="step"' : ""}>
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
                <span class="mono"><strong>${step.index}.</strong> ${esc(step.rawRef)}</span>
                <span style="display:flex;gap:4px;align-items:center;">${edgeBadge}${stepAnns.length > 0 ? `<span class="badge badge-inferred">${stepAnns.length} note${stepAnns.length === 1 ? "" : "s"}</span>` : ""}</span>
              </div>
              ${step.symbol ? `<div class="mono" style="font-size:11px;color:var(--link-accent);">${esc(step.symbol)}</div>` : ""}
              ${unresolved ? `<div style="font-size:11.5px;color:var(--err-ink);"><strong>${esc(step.resolution.status)}:</strong> ${esc(step.resolution.detail)}</div>` : `<div style="font-size:11px;color:var(--muted);">${esc(step.resolution.districtLabel)}</div>`}
              ${step.note ? `<div style="font-size:11.5px;"><span class="badge badge-inferred">Inferred note</span> ${esc(step.note)}</div>` : ""}
            </button>
          `;
      }).join("");
      activeStoryHtml = `
        <div class="section-card">
          <h3>
            <span>${esc(st.title)}</span>
            <span style="display:flex;gap:4px;">
              ${this.storyOverlayMinimized ? `<button type="button" class="btn btn-primary" id="btn-show-code-overlay">Code Card</button>` : ""}
              <button type="button" class="btn" id="btn-clear-story">Clear</button>
            </span>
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
    const curlDetailsHtml = __ORRERY_OFFLINE_ONLY__
      ? ""
      : (() => {
          const origin = this.mode === "live" ? `${window.location.origin}${this.basePath}` : "http://127.0.0.1:4173";
          const sampleCodeFiles = (this.snapshot?.files || []).filter((f) => f.resourceKind === "code").slice(0, 2);
          const exA = sampleCodeFiles[0]?.path || "src/main.ts";
          const exB = sampleCodeFiles[1]?.path || exA;
          const curlAuthLine = this.mode === "live" && !this.devNoAuth ? ` \\\n  -H "Authorization: Bearer $(cat <stateDir>/machine-credential.token)"` : "";
          const curlExample = `curl -s -X POST "${origin}/api/stories/shorthand?title=Agent+Trace"${curlAuthLine} \\
  -H "Content-Type: text/plain" \\
  --data-binary $'${exA}:1 # Entry point\\n${exB}:1 # Next step'`;
          return `<details style="margin-top:8px;">
          <summary style="cursor:pointer;font-size:11.5px;color:var(--muted);">LLM / curl endpoint example</summary>
          <pre class="mono" style="white-space:pre-wrap;font-size:10.5px;background:var(--surface);padding:6px;border-radius:4px;border:1px solid var(--border);margin:6px 0 0 0;">${esc(curlExample)}</pre>
        </details>`;
        })();
    const traceButtonsHtml = this.traces.map((tr) => {
      const isAct = this.activeTrace?.id === tr.id;
      return `<button type="button" class="btn btn-wrap ${isAct ? "btn-primary" : ""}" style="width:100%;" data-trace-id="${esc(tr.id)}">
        ${isAct ? "\u25CF " : "\u25B6 "}${esc(tr.title)}
        <div style="font-size:10px;opacity:0.85;margin-top:2px;">${tr.syntheticSample ? "Synthetic sample \xB7 " : ""}${tr.spanCount} spans \xB7 ${tr.totalDurationUnknown ? "Timing Unknown" : `${tr.totalDurationMs}ms`} (${tr.mappedObservedCount} Obs / ${tr.mappedInferredCount} Inf / ${tr.externalUnmappedCount} Ext)</div>
      </button>`;
    }).join("");
    const emptyTraceHtml =
      this.snapshot?.projectId === "ontological"
        ? `<button type="button" class="btn" id="btn-load-sample-trace">\u25B6 Load Sample OTLP Trace (Synthetic Demo)</button>`
        : `<div style="font-size:11px;color:var(--muted);">${__ORRERY_OFFLINE_ONLY__ ? "No traces loaded yet \u2014 upload or paste OTLP JSON below." : "No traces loaded yet \u2014 paste OTLP JSON or fetch a Tempo traceId below."}</div>`;
    const tempoSectionHtml = __ORRERY_OFFLINE_ONLY__
      ? `<div style="border-top:1px solid var(--border);padding-top:6px;margin-top:2px;font-size:10.5px;color:var(--muted);">Offline standalone snapshot: upload or paste OTLP JSON locally (live Tempo queries require the Orrery daemon).</div>`
      : `<div style="border-top:1px solid var(--border);padding-top:6px;margin-top:2px;display:flex;flex-direction:column;gap:5px;">
              <span style="font-size:10.5px;color:var(--muted);">Read-only Tempo fetch (loopback / tailnet <code>*.ts.net</code> only):</span>
              <input id="tempo-url-input" class="jump-input" value="${esc(this.tempoUrlDraft)}" placeholder="http://127.0.0.1:3200 or https://tempo.<tailnet>.ts.net" aria-label="Tempo base URL" />
              <div style="display:flex;gap:5px;">
                <input id="tempo-traceid-input" class="jump-input" value="${esc(this.tempoTraceIdDraft)}" placeholder="32-hex traceId" aria-label="Tempo trace ID" />
                <button type="button" class="btn" id="btn-import-tempo">Fetch</button>
              </div>
            </div>`;
    const tracesSectionHtml = `
      <div class="section-card">
        <h3>
          <span>OpenTelemetry Traces &amp; Flamegraph</span>
          ${this.activeTrace ? `<button type="button" class="btn" id="btn-clear-trace">Clear</button>` : ""}
        </h3>
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">
          Translates OTLP JSON span hierarchies into a floating flamegraph + 3D runtime replay (<code>code.filepath:lineno</code> = Observed, symbol match = Inferred, external/DB = flamegraph-only; SEC-5 screened).
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:8px;">
          ${traceButtonsHtml || emptyTraceHtml}
        </div>
        <details>
          <summary style="cursor:pointer;font-size:11.5px;font-weight:600;color:var(--link-accent);">${__ORRERY_OFFLINE_ONLY__ ? "Import OTLP JSON" : "Import OTLP JSON or Pull from Tempo"}</summary>
          <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
            <label style="font-size:10.5px;color:var(--muted);">Upload OTLP <code>.json</code> file or paste JSON below:</label>
            <input type="file" id="otlp-file-input" accept=".json,application/json" style="font-size:11px;" />
            <textarea id="otlp-json-input" class="code-area" style="min-height:92px;" placeholder='{"resourceSpans":[...]} or Tempo {"batches":[...]}'>${esc(this.otlpDraft)}</textarea>
            <button type="button" class="btn btn-primary" id="btn-import-otlp">Render OTLP Trace &amp; Flamegraph</button>
            ${tempoSectionHtml}
          </div>
        </details>
      </div>
    `;
    const projectStoriesTitle =
      this.snapshot?.projectId === "ontological"
        ? "Verified Ontological Stories"
        : `${this.snapshot?.projectName || this.snapshot?.projectId || "Project"} Stories`;
    this.drawerBodyEl.innerHTML = `
      ${tracesSectionHtml}
      <div class="section-card">
        <h3>${esc(projectStoriesTitle)}</h3>
        <div style="display:flex;flex-direction:column;gap:5px;">${presetButtons || `<div style="font-size:11px;color:var(--muted);">No stories submitted yet — emit a <code>file:line_number</code> chain below or via MCP <code>orrery_render_story</code>.</div>`}</div>
      </div>
      ${activeStoryHtml}
      <div class="section-card">
        <h3>Emit file:line_number Story (RFC9-53 / RFC9-54)</h3>
        <input id="story-title-input" class="jump-input" style="margin-bottom:6px;" value="${esc(this.composerTitle)}" aria-label="Story title" />
        <textarea id="story-shorthand-input" class="code-area" aria-label="file:line_number shorthand steps">${esc(this.composerDraft)}</textarea>
        <div style="display:flex;gap:6px;margin-top:6px;">
          <button type="button" class="btn btn-primary" id="btn-render-story">Render Story</button>
        </div>
        ${curlDetailsHtml}
      </div>
    `;
    this.drawerBodyEl.querySelectorAll("button[data-trace-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hit = this.traces.find((tr) => tr.id === btn.dataset.traceId);
        if (hit) this.upsertAndActivateTrace(hit, true);
      });
    });
    this.drawerBodyEl.querySelector("#btn-load-sample-trace")?.addEventListener("click", () => this.openDefaultOrSampleTrace());
    this.drawerBodyEl.querySelector("#btn-clear-trace")?.addEventListener("click", () => this.clearActiveTrace());
    const otlpArea = this.drawerBodyEl.querySelector("#otlp-json-input");
    otlpArea?.addEventListener("input", () => { this.otlpDraft = otlpArea.value; });
    this.drawerBodyEl.querySelector("#otlp-file-input")?.addEventListener("change", (ev) => {
      const f = ev.target?.files?.[0];
      if (!f) return;
      void f.text().then((txt) => {
        this.otlpDraft = txt;
        if (otlpArea) otlpArea.value = txt;
        void this.submitOtlpJsonText(txt, f.name.replace(/\.json$/iu, ""));
      });
    });
    this.drawerBodyEl.querySelector("#btn-import-otlp")?.addEventListener("click", () => {
      void this.submitOtlpJsonText(this.otlpDraft);
    });
    if (!__ORRERY_OFFLINE_ONLY__) {
      const tempoUrlEl = this.drawerBodyEl.querySelector("#tempo-url-input");
      const tempoIdEl = this.drawerBodyEl.querySelector("#tempo-traceid-input");
      tempoUrlEl?.addEventListener("input", () => { this.tempoUrlDraft = tempoUrlEl.value; });
      tempoIdEl?.addEventListener("input", () => { this.tempoTraceIdDraft = tempoIdEl.value; });
      this.drawerBodyEl.querySelector("#btn-import-tempo")?.addEventListener("click", () => {
        void this.submitTempoImport(this.tempoTraceIdDraft, this.tempoUrlDraft);
      });
    }
    this.drawerBodyEl.querySelectorAll("button[data-story-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = this.stories.find((s) => (s.id ?? s.title) === btn.dataset.storyId);
        if (found) this.activateStory(found, true);
      });
    });
    this.drawerBodyEl.querySelector("#btn-clear-story")?.addEventListener("click", () => this.clearStory());
    this.drawerBodyEl.querySelector("#btn-show-code-overlay")?.addEventListener("click", () => {
      this.storyOverlayMinimized = false;
      this.renderStageChrome();
      this.renderStoriesTab();
    });
    this.drawerBodyEl.querySelectorAll("button[data-step-idx]").forEach((btn) => {
      btn.addEventListener("click", () => this.selectStoryStep(Number.parseInt(btn.dataset.stepIdx, 10)));
    });
    const activeStepBtn = this.drawerBodyEl.querySelector(".story-step-btn.active");
    if (activeStepBtn) {
      const bodyRect = this.drawerBodyEl.getBoundingClientRect();
      const btnRect = activeStepBtn.getBoundingClientRect();
      if (btnRect.top < bodyRect.top + 8 || btnRect.bottom > bodyRect.bottom - 8) {
        const targetScroll = this.drawerBodyEl.scrollTop + (btnRect.top - bodyRect.top) - Math.floor(this.drawerBodyEl.clientHeight * 0.35);
        this.drawerBodyEl.scrollTo({
          top: Math.max(0, targetScroll),
          behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
      }
    }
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
  arrowSwatch(color, dashed = false) {
    return `<svg class="legend-arrow-svg" width="22" height="10" viewBox="0 0 22 10" fill="none" aria-hidden="true"><line x1="1" y1="5" x2="15" y2="5" stroke="${esc(color)}" stroke-width="2"${dashed ? ' stroke-dasharray="3.5 2.2"' : ""}/><polygon points="15,2 21,5 15,8" fill="${esc(color)}"/></svg>`;
  }
  renderArrowLegendHtml() {
    const dark = this.theme === "dark";
    const items = [];
    if (this.activeStory !== null) {
      items.push(
        { color: dark ? "#78e1d1" : "#1f648a", dashed: false, label: "Observed import" },
        { color: dark ? "#88d4a6" : "#3d7c68", dashed: false, label: "Reverse import \u2014 trait" },
        { color: dark ? "#f3c56f" : "#b8621b", dashed: true, label: "Inferred hop" },
        { color: dark ? "#b98eff" : "#6d3be6", dashed: true, label: "Same-file jump" }
      );
    } else if (this.linkMode === "selected") {
      items.push(
        { color: dark ? "#78e1d1" : "#1f6fa8", dashed: false, label: "Imports \u2192 (outgoing)" },
        { color: dark ? "#f3c56f" : "#c7741a", dashed: true, label: "\u2190 Imported by (incoming)" }
      );
    } else if (this.linkMode === "cross" || this.linkMode === "all") {
      items.push(
        { color: dark ? "#78e1d1" : "#1f6fa8", dashed: false, label: "Cross-district import" }
      );
      if (this.linkMode === "all") {
        items.push({ color: dark ? "#8cb0b8" : "#5f7080", dashed: false, label: "Intra-district import" });
      }
    } else if (this.linkMode === "deps") {
      items.push(
        { color: dark ? "#78e1d1" : "#2a8468", dashed: false, label: "Honored capability dep" },
        { color: dark ? "#f3c56f" : "#c57a1c", dashed: true, label: "Separated capability dep" }
      );
    }
    if (this.activeProposal !== null && this.activeProposal.estimatedLinks.length > 0) {
      const pCol = this.activeProposal.workState === "in-progress"
        ? (dark ? "#f5bc5b" : "#c77416")
        : (dark ? "#5de2f5" : "#0d84a6");
      items.push({ color: pCol, dashed: true, label: "Estimated import \u2014 Inferred" });
    }
    if (items.length === 0) return "";
    return `<div class="legend-arrows" id="legend-arrows"><strong>Arrows:</strong>${items.map((it) => `<span class="legend-arrow-item">${this.arrowSwatch(it.color, it.dashed)}<span>${esc(it.label)}</span></span>`).join("")}</div>`;
  }
  renderLegendTab() {
    const dark = this.theme === "dark";
    const arrowsCard = `
      <div class="section-card">
        <h3>3D Arrows & Links Legend</h3>
        <div style="display:flex;flex-direction:column;gap:6px;font-size:12px;">
          <div class="legend-arrow-item">${this.arrowSwatch(dark ? "#78e1d1" : "#1f6fa8", false)}<span><strong>Solid blue / cyan:</strong> Outgoing static import: <code>Imports \u2192</code>, or Story <code>Observed import</code></span></div>
          <div class="legend-arrow-item">${this.arrowSwatch(dark ? "#f3c56f" : "#c7741a", true)}<span><strong>Dashed yellow / amber:</strong> Incoming static importer (<code>\u2190 Imported by</code>), Story <code>Inferred hop</code> (no direct static import), or separated capability dependency</span></div>
          <div class="legend-arrow-item">${this.arrowSwatch(dark ? "#88d4a6" : "#3d7c68", false)}<span><strong>Solid teal / green:</strong> Story reverse import \u2014 trait inversion \u2014 or Honored capability dependency</span></div>
          <div class="legend-arrow-item">${this.arrowSwatch(dark ? "#b98eff" : "#6d3be6", true)}<span><strong>Dashed violet:</strong> Same-file story jump between two functions inside one module</span></div>
          <div class="legend-arrow-item">${this.arrowSwatch(dark ? "#5de2f5" : "#0d84a6", true)}<span><strong>Dashed blueprint cyan:</strong> Estimated import link from a hollow proposed outline (<code>Inferred</code>)</span></div>
        </div>
      </div>
    `;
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
    const cues = this.renderer?.getLivingCues?.();
    const livingCuesCard = cues ? `
      <div class="section-card" id="living-city-legend-card">
        <h3>Living-City Diorama Cues (RFC9-26 / RFC9-50 — ${this.schematicMode ? "Stripped: Schematic Mode" : "Active"})</h3>
        <p style="margin:0 0 6px 0;font-size:12px;">Every living-city cue maps 1-to-1 to a measured signal. Press <kbd>S</kbd> or click <strong>Schematic</strong> to strip all diorama greenery, churn cranes, and traffic to zero ambient motion.</p>
        ${cues.legendEntries.map((entry) => `
          <div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border);font-size:11.5px;">
            <div><strong>${esc(entry.label)}</strong> <span class="mono" style="opacity:0.75;">(${esc(entry.channelId)})</span></div>
            <div style="margin-top:2px;">${esc(entry.formula)}</div>
            <div style="margin-top:2px;color:var(--muted);"><em>Unknown rule:</em> ${esc(entry.unknownRule)}</div>
          </div>
        `).join("")}
      </div>
    ` : "";
    this.drawerBodyEl.innerHTML = `${livingCuesCard}${arrowsCard}${cards}${backlogCard}`;
  }
  ensureTimelapseBarDom() {
    if (this.timelapseBarInitialized || !this.timelapse?.frames?.length) return;
    this.timelapseBarInitialized = true;
    const frames = this.timelapse.frames;
    const maxIdx = Math.max(1, frames.length - 1);
    const dayTicksHtml = this.getTimelapseDayIndices()
      .map((idx) => `<span class="timelapse-day-tick" style="left:${((idx / maxIdx) * 100).toFixed(3)}%;" title="${esc(frames[idx].day)} (#${frames[idx].commitNumber})"></span>`)
      .join("");
    const milestoneTicksHtml = this.timelapseMilestones
      .map((m) => {
        const pct = ((m.index / maxIdx) * 100).toFixed(3);
        const title = `${m.label} (${m.date} · #${frames[m.index]?.commitNumber ?? m.index + 1})`;
        return `<button type="button" class="milestone-tick-btn" data-milestone-index="${m.index}" data-kind="${esc(m.kind)}" style="left:${pct}%;" title="${esc(title)}" aria-label="${esc(title)}"></button>`;
      })
      .join("");

    this.timelapseBarEl.innerHTML = `
      <div class="tl-commit-popover" id="tl-commit-popover" role="tooltip"></div>
      <div class="timelapse-row">
        <div style="display:flex;align-items:center;gap:4px;">
          <button type="button" class="btn btn-mini" id="tl-prev" title="Previous step (,)">\u25C0</button>
          <button type="button" class="btn btn-primary btn-mini" id="tl-play">Play</button>
          <button type="button" class="btn btn-mini" id="tl-play-eras" title="Play deterministic milestone chapters (tags, new districts, peak growth)">Play Eras</button>
          <button type="button" class="btn btn-mini" id="tl-next" title="Next step (.)">\u25B6</button>
        </div>
        <select id="tl-cadence" class="timelapse-select" aria-label="Timelapse step granularity" title="Step cadence for Play / Prev / Next">
          <option value="1">Step: 1 commit</option>
          <option value="5">Step: 5 commits</option>
          <option value="15">Step: 15 commits</option>
          <option value="day">Step: Daily (${this.getTimelapseDayIndices().length})</option>
          <option value="milestones">Step: Milestones (${this.timelapseMilestones.length})</option>
        </select>
        <select id="tl-speed" class="timelapse-select" aria-label="Timelapse playback speed" title="Playback speed">
          <option value="0.25">0.25\xD7 (3.6s)</option>
          <option value="0.5">0.5\xD7 (2.0s)</option>
          <option value="1">1\xD7 (1.2s)</option>
          <option value="2">2\xD7 (0.6s)</option>
          <option value="4">4\xD7 (0.25s)</option>
        </select>
        <div class="timelapse-track-wrap" id="tl-track-wrap">
          ${milestoneTicksHtml ? `<div class="milestone-ticks-bar" id="tl-milestone-ticks" role="group" aria-label="Deterministic history milestones">${milestoneTicksHtml}</div>` : ""}
          <div class="timelapse-rail">
            ${dayTicksHtml}
            <div class="timelapse-range-fill" id="tl-range-fill" style="display:none;"></div>
            <div class="timelapse-pin-marker" id="tl-pin-marker" style="display:none;"></div>
          </div>
          <input type="range" class="timelapse-slider" id="tl-slider" min="0" max="${frames.length - 1}" value="0" aria-label="Historical commit scrubber" />
        </div>
        <button type="button" class="btn btn-mini" id="tl-pin-a" title="Pin current commit as Timepoint A to diff any two points in history">Pin A</button>
        <button type="button" class="btn btn-mini btn-active" id="tl-diff-focus" title="Dim unchanged buildings so added, grown, shrunk, and deleted files stand out">Diff: Focus</button>
        <button type="button" class="btn btn-mini" id="tl-exit">Live HEAD</button>
      </div>
      <div class="timelapse-row timelapse-meta" id="tl-meta"></div>
    `;

    const sliderEl = this.timelapseBarEl.querySelector("#tl-slider");
    const trackWrapEl = this.timelapseBarEl.querySelector("#tl-track-wrap");
    const popoverEl = this.timelapseBarEl.querySelector("#tl-commit-popover");

    this.timelapseBarEl.querySelector("#tl-prev").addEventListener("click", () => {
      this.stopTimelapsePlayback();
      this.setTimelapseFrame(this.getNextTimelapseIndex(this.timelapseIndex, -1), true);
      this.showCommitPopover(this.timelapseIndex, false);
    });
    this.timelapseBarEl.querySelector("#tl-next").addEventListener("click", () => {
      this.stopTimelapsePlayback();
      this.setTimelapseFrame(this.getNextTimelapseIndex(this.timelapseIndex, 1), true);
      this.showCommitPopover(this.timelapseIndex, false);
    });
    this.timelapseBarEl.querySelector("#tl-play").addEventListener("click", () => this.toggleTimelapsePlay());
    this.timelapseBarEl.querySelector("#tl-play-eras")?.addEventListener("click", () => {
      const alreadyPlayingEras = this.timelapsePlaying && this.timelapseCadence === "milestones";
      if (alreadyPlayingEras) {
        this.stopTimelapsePlayback();
        this.renderTimelapseBar();
        return;
      }
      this.timelapseCadence = "milestones";
      const cad = this.timelapseBarEl.querySelector("#tl-cadence");
      if (cad) cad.value = "milestones";
      if (this.timelapseIndex >= this.timelapse.frames.length - 1) {
        this.setTimelapseFrame(this.timelapseMilestones[0]?.index ?? 0, false);
      }
      this.timelapsePlaying = true;
      this.renderTimelapseBar();
      this.startTimelapseInterval();
    });
    this.timelapseBarEl.querySelectorAll("button[data-milestone-index]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number.parseInt(btn.dataset.milestoneIndex, 10);
        if (!Number.isFinite(idx)) return;
        this.stopTimelapsePlayback();
        this.setTimelapseFrame(idx, true);
        this.showCommitPopover(idx, false);
        const ms = this.timelapseMilestones.find((m) => m.index === idx);
        if (ms) this.announce(`Jumped to milestone: ${ms.label}`);
      });
    });
    this.timelapseBarEl.querySelector("#tl-cadence").addEventListener("change", (e) => {
      this.timelapseCadence = e.target.value;
      if (this.timelapseOpen) {
        this.computeTimelapseDiff();
        this.renderStageChrome();
        this.drawCanvas();
        this.renderTimelapseBar();
      }
    });
    this.timelapseBarEl.querySelector("#tl-speed").addEventListener("change", (e) => {
      const sp = Number.parseFloat(e.target.value);
      if (Number.isFinite(sp)) {
        this.timelapseSpeed = sp;
        if (this.timelapsePlaying) this.startTimelapseInterval();
      }
    });
    this.timelapseBarEl.querySelector("#tl-pin-a").addEventListener("click", () => {
      if (this.timelapseBaselineIndex === null) {
        this.timelapseBaselineIndex = this.timelapseIndex;
        const f = this.timelapse.frames[this.timelapseIndex];
        this.showToast(`Pinned Timepoint A at #${f.commitNumber} (${f.day}) — drag timeline to diff any commit B against A.`);
      } else {
        this.timelapseBaselineIndex = null;
        this.showToast("Cleared Timepoint A — diffing each frame against its previous step.");
      }
      this.computeTimelapseDiff();
      this.renderStageChrome();
      this.drawCanvas();
      this.renderTimelapseBar();
    });
    this.timelapseBarEl.querySelector("#tl-diff-focus").addEventListener("click", () => {
      this.timelapseDiffFocus = !this.timelapseDiffFocus;
      this.computeTimelapseDiff();
      this.drawCanvas();
      this.renderTimelapseBar();
    });
    this.timelapseBarEl.querySelector("#tl-exit").addEventListener("click", () => this.toggleTimelapse());

    sliderEl.addEventListener("pointerdown", () => {
      this.tlScrubbing = true;
      this.stopTimelapsePlayback();
      this.showCommitPopover(this.timelapseIndex, true);
    });
    if (!this.tlGlobalPointerUpBound) {
      this.tlGlobalPointerUpBound = true;
      window.addEventListener("pointerup", () => {
        if (!this.tlScrubbing) return;
        this.tlScrubbing = false;
        this.scheduleCommitPopoverHide(2200);
      });
    }
    sliderEl.addEventListener("input", (e) => {
      this.stopTimelapsePlayback();
      const nextIdx = Number.parseInt(e.target.value, 10);
      this.tlHoverIndex = null;
      this.setTimelapseFrame(nextIdx, false);
      this.showCommitPopover(this.timelapseIndex, true);
    });
    sliderEl.addEventListener("focus", () => this.showCommitPopover(this.timelapseIndex, false));
    sliderEl.addEventListener("blur", () => this.scheduleCommitPopoverHide(600));

    trackWrapEl.addEventListener("pointermove", (ev) => {
      if (this.tlScrubbing) return;
      const rect = sliderEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const hoverIdx = Math.round(ratio * (this.timelapse.frames.length - 1));
      this.tlHoverIndex = hoverIdx;
      this.showCommitPopover(hoverIdx, false);
    });
    trackWrapEl.addEventListener("pointerleave", () => {
      this.tlHoverIndex = null;
      if (!this.tlScrubbing) this.scheduleCommitPopoverHide(450);
    });
    popoverEl.addEventListener("mouseenter", () => {
      this.tlPopoverHovered = true;
      window.clearTimeout(this.tlPopoverHideTimer);
    });
    popoverEl.addEventListener("mouseleave", () => {
      this.tlPopoverHovered = false;
      if (!this.tlScrubbing) this.scheduleCommitPopoverHide(400);
    });
  }
  scheduleCommitPopoverHide(delayMs = 800) {
    window.clearTimeout(this.tlPopoverHideTimer);
    this.tlPopoverHideTimer = window.setTimeout(() => {
      if (this.tlScrubbing || this.tlPopoverHovered) return;
      this.tlPopoverVisible = false;
      const pop = this.timelapseBarEl.querySelector("#tl-commit-popover");
      if (pop) pop.className = "tl-commit-popover";
    }, delayMs);
  }
  showCommitPopover(frameIdx, pinOpen = false) {
    if (!this.timelapseOpen || !this.timelapse?.frames?.length) return;
    const pop = this.timelapseBarEl.querySelector("#tl-commit-popover");
    const sliderEl = this.timelapseBarEl.querySelector("#tl-slider");
    if (!pop || !sliderEl) return;
    window.clearTimeout(this.tlPopoverHideTimer);
    const frames = this.timelapse.frames;
    const clamped = Math.max(0, Math.min(frames.length - 1, frameIdx));
    const f = frames[clamped];
    const baseFrame =
      this.timelapseBaselineIndex !== null && this.timelapseBaselineIndex !== clamped
        ? frames[this.timelapseBaselineIndex]
        : null;
    // Route strictly through core buildScreenedCommitProvenance (SEC-5 screening + sanitized external forge URLs + 40-char compare parity!).
    const prov = buildScreenedCommitProvenance(f, {
      repoWebUrl: this.timelapse.repoWebUrl ?? null,
      compareBaseSha: baseFrame?.sha ?? null,
      headRevision: this.timelapse.headRevision ?? null,
      latestFreshness: this.headSnapshot?.evaluation?.freshness,
    });
    const shaShort = prov.shortSha.slice(0, 7);
    const timeStr = f.iso ? f.iso.replace("T", " ").slice(0, 16) : f.day;
    const ins = prov.insertions;
    const del = prov.deletions;
    const touched = prov.filesTouched;
    const specCount = f.specCount ?? f.snapshot?.capabilities?.length ?? 0;

    let compareHtml = "";
    if (baseFrame) {
      const netLoc = (f.codeLoc ?? 0) - (baseFrame.codeLoc ?? 0);
      const cmpUrl = prov.compareLink?.url ?? null;
      compareHtml = `
        <div class="tl-pop-compare">
          <span><strong>Diff A\u2192B:</strong> #${baseFrame.commitNumber} \u2192 #${f.commitNumber} (${Math.abs(f.commitNumber - baseFrame.commitNumber)} commits · <span class="${netLoc >= 0 ? "loc-plus" : "loc-minus"}">${netLoc >= 0 ? "+" : ""}${netLoc.toLocaleString()} net LOC</span>)</span>
          ${cmpUrl ? `<a class="tl-pop-sha" href="${esc(cmpUrl)}" target="_blank" rel="noopener noreferrer" title="External forge compare URL (unreachability never falsifies internal project graph)">External forge compare \u2197</a>` : ""}
        </div>
      `;
    }

    const shaBadge = prov.commitLink
      ? `<a class="tl-pop-sha" href="${esc(prov.commitLink.url)}" target="_blank" rel="noopener noreferrer" title="External forge commit URL (unreachability never falsifies internal project graph)">${esc(shaShort)} (external) \u2197</a>`
      : `<span class="tl-pop-sha">${esc(shaShort)}</span>`;
    const isPreview = clamped !== this.timelapseIndex;
    const freshnessBadge = renderFreshnessProvenanceBadge(prov);

    const tlFidelity = this.timelapse.gitHistoryFidelity;
    const shallowBadge =
      tlFidelity === "shallow"
        ? `<span class="badge badge-inferred" title="Observed clone is shallow; older git commits are unavailable (VIS-2)">Shallow history</span>`
        : tlFidelity === "unknown"
          ? `<span class="badge badge-unknown" title="Git history completeness probe failed; clone completeness is Unknown (VIS-2)">History: Unknown</span>`
          : "";
    const isNetFileDelta = this.timelapse.lineDeltaBasis !== "git-diff-lines";
    const deltaTitle = isNetFileDelta
      ? "Net per-file line growth/shrinkage across non-secret files (equal-length replacements report +0 / -0)"
      : "Git diff line insertions / deletions across non-secret files";

    pop.innerHTML = `
      <div class="tl-pop-head">
        <span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong class="mono">#${prov.commitNumber}/${this.timelapse.totalCommits}</strong>
          ${shaBadge}
          ${freshnessBadge}
          ${shallowBadge}
          ${isPreview ? `<span class="badge badge-neutral">Hover preview</span>` : ""}
        </span>
        <span class="mono" style="font-size:10.5px;color:var(--muted);">${esc(timeStr)}</span>
      </div>
      <div class="tl-pop-subject">${esc(prov.subject || "(no commit message)")}</div>
      <div class="tl-pop-meta">
        ${prov.author ? `<span>by <strong>${esc(prov.author)}</strong></span>` : ""}
        <span>${touched} file${touched === 1 ? "" : "s"} touched</span>
        <span title="${esc(deltaTitle)}">${isNetFileDelta ? "net " : ""}<span class="loc-plus">+${ins.toLocaleString()}</span><span class="loc-minus">\u2212${del.toLocaleString()}</span>${isNetFileDelta ? " LOC" : ""}</span>
      </div>
      <div class="tl-pop-stats">
        <span>Codebase at #${prov.commitNumber}: <strong>${f.codeFilesCount}</strong> code files · <strong>${(f.codeLoc ?? 0).toLocaleString()}</strong> LOC · <strong>${specCount}</strong> specs</span>
      </div>
      ${compareHtml}
    `;

    // Position horizontally anchored above the focused commit along the slider, clamped inside the bar!
    const barRect = this.timelapseBarEl.getBoundingClientRect();
    const sRect = sliderEl.getBoundingClientRect();
    if (barRect.width > 0 && sRect.width > 0) {
      const frac = frames.length > 1 ? clamped / (frames.length - 1) : 0;
      const thumbX = sRect.left - barRect.left + 8 + frac * Math.max(0, sRect.width - 16);
      const halfPop = Math.min(195, (barRect.width - 24) / 2);
      const clampedX = Math.max(halfPop + 10, Math.min(barRect.width - halfPop - 10, thumbX));
      pop.style.left = `${Math.round(clampedX)}px`;
    }
    pop.className = "tl-commit-popover visible";
    this.tlPopoverVisible = true;
    if (!pinOpen && !this.tlScrubbing && !this.tlPopoverHovered) {
      this.scheduleCommitPopoverHide(2600);
    }
  }
  renderTimelapseBar() {
    if (!this.timelapseOpen || !this.timelapse || !this.timelapse.frames.length) {
      this.timelapseBarEl.style.display = "none";
      this.tlPopoverVisible = false;
      return;
    }
    this.ensureTimelapseBarDom();
    const frames = this.timelapse.frames;
    const frame = frames[this.timelapseIndex] || frames[frames.length - 1];
    const maxIdx = Math.max(1, frames.length - 1);
    this.timelapseBarEl.style.display = "flex";

    const sliderEl = this.timelapseBarEl.querySelector("#tl-slider");
    if (sliderEl && Number.parseInt(sliderEl.value, 10) !== this.timelapseIndex) {
      sliderEl.value = String(this.timelapseIndex);
    }
    const playBtn = this.timelapseBarEl.querySelector("#tl-play");
    if (playBtn) playBtn.textContent = this.timelapsePlaying ? "Pause" : "Play";
    const cadenceSel = this.timelapseBarEl.querySelector("#tl-cadence");
    if (cadenceSel) cadenceSel.value = this.timelapseCadence;
    const speedSel = this.timelapseBarEl.querySelector("#tl-speed");
    if (speedSel) speedSel.value = String(this.timelapseSpeed);

    const pinBtn = this.timelapseBarEl.querySelector("#tl-pin-a");
    const pinMarker = this.timelapseBarEl.querySelector("#tl-pin-marker");
    const rangeFill = this.timelapseBarEl.querySelector("#tl-range-fill");
    if (this.timelapseBaselineIndex !== null) {
      const fA = frames[this.timelapseBaselineIndex];
      const pctA = (this.timelapseBaselineIndex / maxIdx) * 100;
      const pctB = (this.timelapseIndex / maxIdx) * 100;
      if (pinBtn) {
        pinBtn.textContent = `A: #${fA.commitNumber} \xD7`;
        pinBtn.className = "btn btn-mini btn-active";
      }
      if (pinMarker) {
        pinMarker.style.display = "block";
        pinMarker.style.left = `${pctA.toFixed(3)}%`;
      }
      if (rangeFill) {
        rangeFill.style.display = "block";
        rangeFill.style.left = `${Math.min(pctA, pctB).toFixed(3)}%`;
        rangeFill.style.width = `${Math.abs(pctB - pctA).toFixed(3)}%`;
      }
    } else {
      if (pinBtn) {
        pinBtn.textContent = "Pin A";
        pinBtn.className = "btn btn-mini";
      }
      if (pinMarker) pinMarker.style.display = "none";
      if (rangeFill) rangeFill.style.display = "none";
    }

    const playErasBtn = this.timelapseBarEl.querySelector("#tl-play-eras");
    if (playErasBtn) {
      const activeEras = this.timelapsePlaying && this.timelapseCadence === "milestones";
      playErasBtn.setAttribute("aria-pressed", String(activeEras));
      playErasBtn.className = `btn btn-mini ${activeEras ? "btn-active" : ""}`;
      playErasBtn.textContent = activeEras ? "Pause Eras" : "Play Eras";
    }
    const focusBtn = this.timelapseBarEl.querySelector("#tl-diff-focus");
    if (focusBtn) {
      focusBtn.textContent = this.timelapseDiffFocus ? "Diff: Focus" : "Diff: Full";
      focusBtn.className = `btn btn-mini ${this.timelapseDiffFocus ? "btn-active" : ""}`;
    }

    const st = this.timelapseDiff?.stats;
    const barProv = buildScreenedCommitProvenance(frame, {
      repoWebUrl: this.timelapse.repoWebUrl ?? null,
      headRevision: this.timelapse.headRevision ?? null,
      latestFreshness: this.headSnapshot?.evaluation?.freshness,
    });
    const shaShort = barProv.shortSha.slice(0, 7);
    const shaHtml = barProv.commitLink
      ? `<a class="tl-pop-sha" href="${esc(barProv.commitLink.url)}" target="_blank" rel="noopener noreferrer" title="External forge commit URL (unreachability never falsifies internal project graph)">${esc(shaShort)} (external) \u2197</a>`
      : `<span class="mono">${esc(shaShort)}</span>`;
    const specCount = frame.specCount ?? frame.snapshot?.capabilities?.length ?? 0;
    const diffLabel = this.timelapseBaselineIndex !== null
      ? `vs A #${frames[this.timelapseBaselineIndex].commitNumber}`
      : st?.baseCommit ? `vs #${st.baseCommit}` : "initial";
    const statusBadge = renderFreshnessProvenanceBadge(barProv);

    const activeMilestone = this.timelapseMilestones.find((m) => m.index === this.timelapseIndex) ?? null;
    const eraBadgeHtml = activeMilestone
      ? `<span class="badge badge-observed" id="tl-era-badge" title="${esc(activeMilestone.detail)}">Milestone: ${esc(activeMilestone.label)}</span>`
      : "";
    const dRange = this.timelapse.declaredCommitRange;
    const narrowedRangeBadgeHtml = dRange && dRange.omittedOlderCommits > 0
      ? `<span class="badge badge-neutral" id="tl-narrowed-badge" title="Declared RFC9-49 commit-range narrowing: ${dRange.capturedCommits} of ${dRange.totalAvailableCommits} branch commits captured (${dRange.omittedOlderCommits} older commits omitted; zero silent downsampling)">Range: #${frames[0].commitNumber}..#${frames[frames.length - 1].commitNumber} of ${dRange.totalAvailableCommits} (${dRange.omittedOlderCommits} older omitted)</span>`
      : "";
    const metaEl = this.timelapseBarEl.querySelector("#tl-meta");
    if (metaEl) {
      metaEl.innerHTML = `
        <strong class="mono">${esc(barProv.day)}</strong>
        <span class="mono">#${barProv.commitNumber}/${this.timelapse.totalCommits}</span>
        ${shaHtml}
        ${eraBadgeHtml}
        ${narrowedRangeBadgeHtml}
        <span style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink);" title="${esc(barProv.subject || "")}">${esc(barProv.subject || "")}</span>
        <span style="color:var(--muted);">${frame.codeFilesCount} code · ${(frame.codeLoc ?? 0).toLocaleString()} LOC · ${specCount} specs</span>
        ${statusBadge}
        <span style="color:var(--muted);font-size:11px;">(${esc(diffLabel)})</span>
        ${st ? `
          ${st.added > 0 ? `<span class="badge badge-added">+${st.added} new</span>` : ""}
          ${st.grew > 0 ? `<span class="badge badge-grew">\u2191${st.grew} grew</span>` : ""}
          ${st.shrunk > 0 ? `<span class="badge badge-shrunk">\u2193${st.shrunk} shrunk</span>` : ""}
          ${st.deleted > 0 ? `<span class="badge badge-deleted">\u2212${st.deleted} del</span>` : ""}
          ${st.touched > 0 ? `<span class="badge badge-neutral">\u0394${st.touched} mod</span>` : ""}
          <span class="mono" style="font-size:11px;">(<span class="loc-plus">+${st.addedLoc.toLocaleString()}</span>/<span class="loc-minus">\u2212${st.removedLoc.toLocaleString()}</span>L)</span>
        ` : ""}
      `;
    }
    if (this.tlPopoverVisible && this.tlHoverIndex === null) {
      this.showCommitPopover(this.timelapseIndex, this.tlScrubbing);
    }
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
      timelapseDiff: this.timelapseOpen ? this.timelapseDiff : null,
      activeStory: this.activeStory,
      activeStoryStepIndex: this.activeStoryStepIndex,
      activeTrace: this.activeTrace,
      activeTraceSpanId: this.activeTraceSpanId,
      activePr: this.activePr,
      prFocusMode: this.prFocusMode,
      prShowArcs: this.prShowArcs,
      activeProposal: this.activeProposal,
      selectedProposalItemId: this.selectedProposalItemId,
      selectedVehicleId: this.selectedVehicle?.id ?? null,
      personalHighlightState: this.personalHighlightState,
      schematicMode: this.schematicMode,
      reducedMotion: prefersReducedMotion(),
      morph: this.morph
    });
  }
  renderAll() {
    this.renderTopbar();
    this.renderContextStrip();
    this.renderTimelapseBar();
    this.renderPrReviewBar();
    this.renderDrawer();
    this.stage3dEl.style.display = this.surfaceMode === "3d" ? "block" : "none";
    this.stageTableEl.style.display = this.surfaceMode === "table" ? "block" : "none";
    if (this.surfaceMode === "3d") {
      this.renderStageChrome();
      this.drawCanvas();
    } else {
      this.renderer?.pause?.();
      this.renderTableSurface();
    }
  }
}
const mount = document.getElementById("app");
if (mount) {
  const app = new OrreryStudyApp(mount);
  void app.init();
}
