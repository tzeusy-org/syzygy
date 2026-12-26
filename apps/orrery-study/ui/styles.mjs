const STUDY_CSS = `
:root, [data-theme="light"] {
  --bg: #f2efe9;
  --surface: #faf8f4;
  --surface-2: #efeae0;
  --border: #d5cdc0;
  --border-strong: #b8ae9d;
  --ink: #1b2228;
  --muted: #53606b;
  --accent: #27688a;
  --accent-fg: #ffffff;
  --link-accent: #1d5776;
  --focus: #6d3be6;
  --pin: #c84a27;
  --pin-label: #7c4a03;
  --warn-bg: #fff3dc;
  --warn-border: #c58a2b;
  --warn-ink: #6d4706;
  --obs-bg: #e1f0f5;
  --obs-ink: #174f6b;
  --inf-bg: #f6ead6;
  --inf-ink: #7a4c0e;
  --unk-bg: #e5e7eb;
  --unk-ink: #374151;
  --err-bg: #fbe5e2;
  --err-ink: #8f2419;
  --code-bg: #f6f3ec;
  --code-gutter: #ece6da;
  --code-fn-tint: rgba(39, 104, 138, 0.06);
  --code-hl-bg: rgba(109, 59, 230, 0.14);
  --code-hl-bar: #6d3be6;
  --tok-kw: #7c3aed;
  --tok-type: #0f6b7a;
  --tok-str: #1f7a4c;
  --tok-num: #b45309;
  --tok-com: #59606d;
  --tok-mac: #9d174d;
  --tok-fn: #1d4ed8;
  --scroll-track: transparent;
  --scroll-thumb: rgba(120, 110, 94, 0.34);
  --scroll-thumb-hover: rgba(95, 86, 72, 0.56);
  --card-glass: rgba(250, 248, 244, 0.94);
  --card-shadow: 0 12px 32px rgba(27, 34, 40, 0.14), 0 2px 6px rgba(27, 34, 40, 0.06);
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --sans: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

[data-theme="dark"] {
  --bg: #071012;
  --surface: #0c181b;
  --surface-2: #102126;
  --border: #243b42;
  --border-strong: #375761;
  --ink: #dfe9e7;
  --muted: #8ca3a4;
  --accent: #2a6d8e;
  --accent-fg: #ffffff;
  --link-accent: #6ec4ec;
  --focus: #b98eff;
  --pin: #f3c56f;
  --pin-label: #f3c56f;
  --warn-bg: #2a2110;
  --warn-border: #c5913b;
  --warn-ink: #f3c56f;
  --obs-bg: #112b32;
  --obs-ink: #78e1d1;
  --inf-bg: #2a2110;
  --inf-ink: #f3c56f;
  --unk-bg: #1c2429;
  --unk-ink: #cbd5e1;
  --err-bg: #361719;
  --err-ink: #fca5a5;
  --code-bg: #081317;
  --code-gutter: #0d1d22;
  --code-fn-tint: rgba(120, 225, 209, 0.06);
  --code-hl-bg: rgba(185, 142, 255, 0.22);
  --code-hl-bar: #b98eff;
  --tok-kw: #c4b5fd;
  --tok-type: #78e1d1;
  --tok-str: #86efac;
  --tok-num: #fbbf24;
  --tok-com: #6e868d;
  --tok-mac: #f472b6;
  --tok-fn: #7dd3fc;
  --scroll-track: transparent;
  --scroll-thumb: rgba(110, 152, 162, 0.30);
  --scroll-thumb-hover: rgba(120, 225, 209, 0.48);
  --card-glass: rgba(12, 24, 27, 0.93);
  --card-shadow: 0 14px 36px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.32);
}

* {
  box-sizing: border-box;
  scrollbar-width: thin;
  scrollbar-color: var(--scroll-thumb) var(--scroll-track);
}
*::-webkit-scrollbar { width: 7px; height: 7px; }
*::-webkit-scrollbar-track { background: var(--scroll-track); }
*::-webkit-scrollbar-thumb {
  background: var(--scroll-thumb);
  border-radius: 999px;
  border: 1.5px solid transparent;
  background-clip: content-box;
}
*::-webkit-scrollbar-thumb:hover {
  background: var(--scroll-thumb-hover);
  border: 1px solid transparent;
  background-clip: content-box;
}
*::-webkit-scrollbar-corner { background: transparent; }
html, body { margin: 0; padding: 0; height: 100%; background: var(--bg); color: var(--ink); font-family: var(--sans); font-size: 13px; line-height: 1.45; }
button, input, textarea, select { font: inherit; color: inherit; }
button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, [tabindex]:focus-visible {
  outline: 2.5px solid var(--focus);
  outline-offset: 1px;
}

.skip-link {
  position: absolute; left: -9999px; top: 4px; background: var(--focus); color: #fff; padding: 6px 10px; border-radius: 4px; z-index: 100;
}
.skip-link:focus { left: 8px; }

.shell {
  display: flex; flex-direction: column; height: 100vh; width: 100vw; overflow: hidden;
}

/* Top command bar */
.topbar {
  display: flex; align-items: center; gap: 6px 8px; padding: 6px 10px;
  background: var(--surface); border-bottom: 1px solid var(--border);
  flex-wrap: wrap; flex-shrink: 0; min-height: 44px; z-index: 20;
}
.brand {
  display: flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap;
  padding-right: 6px; border-right: 1px solid var(--border);
}
.rev-chip {
  font-family: var(--mono); font-size: 11px; font-weight: 600;
  padding: 2px 6px; border-radius: 4px; background: var(--surface-2); border: 1px solid var(--border); color: var(--muted);
}

.seg {
  display: inline-flex; background: var(--surface-2); border: 1px solid var(--border); border-radius: 6px; padding: 2px; gap: 2px;
}
.seg button {
  border: 0; background: transparent; padding: 4px 8px; border-radius: 4px; cursor: pointer;
  font-size: 12px; font-weight: 500; white-space: nowrap; color: var(--muted);
}
.seg button:hover { color: var(--ink); }
.seg button[aria-pressed="true"] {
  background: var(--accent); color: var(--accent-fg); font-weight: 600;
}

.jump-form {
  display: flex; align-items: center; gap: 4px; flex: 1 1 200px; max-width: 340px; min-width: 150px;
}
.jump-input {
  width: 100%; padding: 4px 8px; border-radius: 5px; border: 1px solid var(--border-strong);
  background: var(--bg); font-family: var(--mono); font-size: 11.5px;
}
.btn {
  padding: 4px 9px; border-radius: 5px; border: 1px solid var(--border-strong);
  background: var(--surface); cursor: pointer; font-size: 12px; font-weight: 500; white-space: nowrap;
}
.btn:hover { background: var(--surface-2); }
.btn-primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
.btn-primary:hover { filter: brightness(1.06); background: var(--accent); }
.btn-active { border-color: var(--accent); background: var(--obs-bg); color: var(--obs-ink); font-weight: 600; }

.toolbar-group { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }

/* Persistent non-dismissible context & analytical-plane strip (RFC9-11) */
.context-strip {
  display: flex; align-items: center; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap;
  flex-shrink: 0; padding: 5px 12px; background: var(--surface-2); border-bottom: 1px solid var(--border);
  font-size: 12px; min-height: 32px; z-index: 15;
}
.context-strip.analytical {
  background: var(--warn-bg); border-bottom-color: var(--warn-border); color: var(--warn-ink);
}
.context-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.context-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* Workspace */
.workspace {
  display: flex; flex: 1 1 auto; min-height: 0; position: relative; overflow: hidden;
}
.stage {
  flex: 1 1 auto; min-width: 0; min-height: 0; position: relative; display: flex; flex-direction: column;
}
#city-canvas {
  width: 100%; height: 100%; display: block; cursor: grab; touch-action: none;
}
#city-canvas:active { cursor: grabbing; }

/* Stage overlays */
.stage-top-left {
  position: absolute; top: 10px; left: 10px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; z-index: 13;
}
.stage-top-left > * { pointer-events: auto; }
.pin-pill {
  display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 6px;
  background: var(--surface); border: 1.5px solid var(--pin); font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08);
}
.stage-bottom-left {
  position: absolute; bottom: calc(10px + var(--fg-offset, 0px)); left: 10px; max-width: 320px; z-index: 10;
  background: var(--surface); border: 1px solid var(--border); border-radius: 7px;
  padding: 7px 10px; font-size: 11px; box-shadow: 0 2px 10px rgba(0,0,0,0.08);
}
.legend-mini-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 3px; }
.legend-arrows {
  margin-top: 5px; padding-top: 5px; border-top: 1px solid var(--border);
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.legend-arrow-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.legend-arrow-svg { display: inline-block; vertical-align: middle; flex-shrink: 0; }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 2px; border: 1px solid rgba(0,0,0,0.22); vertical-align: -1px; }
.swatch-hatch {
  background: repeating-linear-gradient(45deg, #6e747d, #6e747d 2.5px, #474d54 2.5px, #474d54 5px);
}

.story-transport {
  position: absolute; bottom: 10px; right: 12px; z-index: 12;
  display: flex; align-items: center; gap: 7px; padding: 6px 10px; border-radius: 8px;
  background: var(--surface); border: 1.5px solid var(--accent); box-shadow: 0 4px 16px rgba(0,0,0,0.14);
  max-width: calc(100% - 350px);
}

.camera-bar {
  position: absolute; top: 10px; right: 10px; z-index: 10; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; justify-content: flex-end;
}

.timelapse-bar {
  position: relative;
  display: flex; flex-direction: column; gap: 6px; flex-shrink: 0;
  padding: 7px 12px 8px 12px; background: var(--surface); border-top: 1px solid var(--border-strong);
  font-size: 12px; z-index: 16;
}
.timelapse-row {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0;
}
.timelapse-track-wrap {
  position: relative; flex: 1 1 240px; min-width: 180px; height: 26px;
  display: flex; align-items: center;
}
.timelapse-rail {
  position: absolute; left: 7px; right: 7px; height: 4px; border-radius: 999px;
  background: var(--border); pointer-events: none; overflow: visible;
}
.timelapse-range-fill {
  position: absolute; top: 0; height: 100%; border-radius: 999px;
  background: linear-gradient(90deg, #e08e1b, var(--accent)); opacity: 0.78;
  pointer-events: none;
}
.timelapse-pin-marker {
  position: absolute; top: -5px; width: 10px; height: 14px; margin-left: -5px;
  border-radius: 3px; background: #e08e1b; border: 1.5px solid var(--surface);
  box-shadow: 0 1px 4px rgba(0,0,0,0.35); pointer-events: none;
}
.timelapse-pin-marker::after {
  content: "A"; position: absolute; top: -14px; left: 50%; transform: translateX(-50%);
  font-size: 9px; font-weight: 700; color: var(--pin-label); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.timelapse-day-tick {
  position: absolute; top: 5px; width: 1px; height: 5px; background: var(--border-strong);
  opacity: 0.65; pointer-events: none;
}
.timelapse-slider {
  position: relative; z-index: 2; width: 100%; margin: 0;
  accent-color: var(--accent); cursor: pointer; background: transparent;
}
.timelapse-meta {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px;
}
.timelapse-select {
  padding: 2px 6px; font-size: 11px; border-radius: 5px;
  border: 1px solid var(--border); background: var(--surface-2); color: var(--ink);
  cursor: pointer; font-family: inherit;
}
.badge-added { background: rgba(16, 155, 114, 0.16); color: #086348; border-color: rgba(16, 155, 114, 0.45); }
.badge-grew { background: rgba(223, 139, 22, 0.16); color: #7c4704; border-color: rgba(223, 139, 22, 0.45); }
.badge-shrunk { background: rgba(209, 58, 103, 0.15); color: #a3254b; border-color: rgba(209, 58, 103, 0.45); }
.badge-deleted { background: rgba(201, 50, 69, 0.15); color: #a32030; border-color: rgba(201, 50, 69, 0.48); }
[data-theme="dark"] .badge-added { color: #5ef0c5; background: rgba(68, 230, 180, 0.14); border-color: rgba(68, 230, 180, 0.45); }
[data-theme="dark"] .badge-grew { color: #f8c85e; background: rgba(247, 188, 69, 0.14); border-color: rgba(247, 188, 69, 0.45); }
[data-theme="dark"] .badge-shrunk { color: #ff82ab; background: rgba(255, 107, 152, 0.14); border-color: rgba(255, 107, 152, 0.45); }
[data-theme="dark"] .badge-deleted { color: #ff7a8c; background: rgba(255, 92, 114, 0.14); border-color: rgba(255, 92, 114, 0.48); }

/* Floating commit scrubber popover anchored above the timeline bar */
.tl-commit-popover {
  position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%);
  width: 390px; max-width: calc(100vw - 28px);
  padding: 10px 12px; border-radius: 9px; z-index: 35;
  background: var(--card-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--border-strong); box-shadow: var(--card-shadow);
  font-size: 11.5px; line-height: 1.45; pointer-events: auto;
  display: none;
}
.tl-commit-popover.visible { display: block; }
.tl-pop-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
  margin-bottom: 5px;
}
.tl-pop-sha {
  display: inline-flex; align-items: center; gap: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 600;
  color: var(--link-accent); text-decoration: none; padding: 1px 6px; border-radius: 4px;
  border: 1px solid var(--border); background: var(--surface-2);
}
.tl-pop-sha:hover { border-color: var(--accent); text-decoration: underline; }
.tl-pop-subject {
  font-weight: 600; color: var(--ink); font-size: 12.5px; margin-bottom: 5px;
  word-break: break-word;
}
.tl-pop-meta {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  color: var(--muted); font-size: 11px;
}
.tl-pop-stats {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px;
  padding-top: 6px; border-top: 1px solid var(--border); font-size: 11px;
}
.tl-pop-compare {
  margin-top: 6px; padding: 5px 8px; border-radius: 6px;
  background: var(--surface-2); border: 1px solid var(--border);
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  font-size: 11px;
}
.loc-plus { color: #0b7552; font-weight: 600; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.loc-minus { color: #c4314b; font-weight: 600; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
[data-theme="dark"] .loc-plus { color: #5ef0c5; }
[data-theme="dark"] .loc-minus { color: #ff7a8c; }

/* Floating on-stage Story Function & Code Overlay Card (sleek, resizable, theme-matched) */
.story-overlay-card {
  position: relative;
  width: 520px; height: 390px;
  min-width: 340px; min-height: 210px;
  max-width: calc(100vw - 410px); max-height: calc(100vh - 150px);
  background: var(--card-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--border-strong); border-radius: 10px;
  box-shadow: var(--card-shadow); overflow: hidden;
  display: flex; flex-direction: column;
}
.story-overlay-head {
  display: flex; flex-direction: column; gap: 4px; flex-shrink: 0;
  padding: 8px 11px 7px 11px; background: var(--surface-2); border-bottom: 1px solid var(--border);
}
.story-overlay-top {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0;
}
.story-overlay-title {
  display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden;
}
.story-overlay-sym {
  font-family: var(--mono); font-size: 12.5px; font-weight: 700; color: var(--ink);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.story-overlay-sub {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
  font-size: 11px; color: var(--muted);
}
.story-overlay-actions {
  display: flex; align-items: center; gap: 3px; flex-shrink: 0;
}
.btn-mini {
  padding: 2px 6px; font-size: 11px; border-radius: 5px; line-height: 1.3;
}
.story-overlay-note {
  flex-shrink: 0; padding: 6px 11px;
  background: var(--surface); color: var(--ink);
  border-left: 3px solid var(--warn-border); border-bottom: 1px solid var(--border);
  font-size: 11.5px; line-height: 1.45;
}
.user-ann-list {
  flex-shrink: 0; display: flex; flex-direction: column; gap: 4px; padding: 6px 11px;
  background: var(--surface); border-bottom: 1px solid var(--border); font-size: 11.5px;
}
.user-ann-item {
  display: flex; gap: 6px; align-items: baseline;
}
.ann-form {
  flex-shrink: 0; display: flex; gap: 4px; padding: 6px 10px;
  background: var(--surface-2); border-bottom: 1px solid var(--border);
}
.story-resize-grip {
  position: absolute; right: 2px; bottom: 2px; width: 16px; height: 16px; z-index: 6;
  cursor: nwse-resize; opacity: 0.55; transition: opacity 120ms ease;
  display: flex; align-items: flex-end; justify-content: flex-end; padding: 2px;
  color: var(--muted);
}
.story-resize-grip:hover { opacity: 1; color: var(--accent); }

/* Scrollable syntax-highlighted code window */
.code-meta-bar {
  flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
  padding: 4px 10px; background: var(--code-gutter); border-top: 1px solid var(--border);
  font-size: 10.5px; color: var(--muted);
}
.code-win {
  flex: 1 1 auto; min-height: 0; overflow: auto; background: var(--code-bg);
  font-family: var(--mono); font-size: 12px; line-height: 1.55; tab-size: 4;
  position: relative; padding: 4px 0 14px 0;
}
.code-win.compact { flex: 0 0 auto; max-height: 205px; border: 1px solid var(--border); border-radius: 6px; }
.code-line {
  display: flex; align-items: stretch; min-width: max-content;
}
.code-line.in-fn { background: var(--code-fn-tint); }
.code-line.is-target {
  background: var(--code-hl-bg);
  box-shadow: inset 3px 0 0 var(--code-hl-bar);
  font-weight: 600;
}
.code-ln {
  flex: 0 0 54px; padding: 0 9px 0 6px; text-align: right; user-select: none; white-space: nowrap;
  background: var(--code-gutter); color: var(--muted); border-right: 1px solid var(--border);
  position: sticky; left: 0; font-size: 11px;
}
.code-line.is-target .code-ln { color: var(--focus); font-weight: 700; }
.code-txt {
  padding: 0 14px 0 11px; white-space: pre; color: var(--ink);
}
.code-inline-ann {
  padding: 3px 12px 3px 64px; background: var(--inf-bg); color: var(--inf-ink);
  border-top: 1px dashed var(--warn-border); border-bottom: 1px dashed var(--warn-border);
  font-family: var(--sans); font-size: 11px; white-space: normal;
}
.tok-kw { color: var(--tok-kw); font-weight: 600; }
.tok-type { color: var(--tok-type); }
.tok-str { color: var(--tok-str); }
.tok-num { color: var(--tok-num); }
.tok-com { color: var(--tok-com); font-style: italic; }
.tok-mac { color: var(--tok-mac); }
.tok-fn { color: var(--tok-fn); }

@media (max-width: 780px) {
  .story-overlay-card { width: calc(100vw - 20px) !important; max-width: calc(100vw - 20px); height: 260px !important; }
  .story-resize-grip { display: none; }
}

.toast {
  position: absolute; top: 48px; right: 14px; z-index: 32;
  padding: 6px 12px; border-radius: 6px; background: var(--card-glass);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  border: 1.5px solid var(--accent);
  font-size: 12px; box-shadow: var(--card-shadow); max-width: 420px;
}
.toast.error { border-color: var(--err-ink); background: var(--err-bg); color: var(--err-ink); }

/* Consistent bottom-right floating vehicle inspection tooltip */
.vehicle-inspector-card {
  position: absolute; right: 14px; bottom: calc(14px + var(--fg-offset, 0px)); z-index: 9;
  width: 332px; max-width: calc(100% - 28px);
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--border); border-radius: 10px;
  padding: 10px 12px; font-size: 11.5px; color: var(--ink);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.18);
  display: flex; flex-direction: column; gap: 7px;
}
.vehicle-card-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.vehicle-card-title {
  display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 12px; min-width: 0;
}
.vehicle-swatch {
  width: 12px; height: 8px; border-radius: 2px; flex: 0 0 auto;
  border: 1px solid rgba(15, 23, 42, 0.25);
}
.vehicle-swatch.diamond {
  width: 10px; height: 10px; transform: rotate(45deg); border-radius: 1px;
}
.vehicle-route-box {
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 6px;
  padding: 6px 8px; display: flex; flex-direction: column; gap: 4px;
}
.vehicle-route-row {
  display: flex; align-items: baseline; gap: 6px; font-size: 11px; line-height: 1.35;
}
.vehicle-route-tag {
  flex: 0 0 34px; font-weight: 700; color: var(--muted); text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.04em;
}
.vehicle-route-link {
  background: none; border: 0; padding: 0; color: var(--link-accent); cursor: pointer;
  font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; text-align: left;
  word-break: break-all; text-decoration: underline dotted;
}
.vehicle-route-link:hover { text-decoration: underline solid; }
.vehicle-meta-row {
  display: flex; flex-wrap: wrap; gap: 5px; align-items: center; font-size: 10.5px; color: var(--muted);
}
.vehicle-note {
  font-size: 10.5px; color: var(--muted); line-height: 1.4; margin: 0;
}
.vehicle-actions {
  display: flex; gap: 6px; flex-wrap: wrap; align-items: center;
}
.vehicle-actions .btn { padding: 3px 8px; font-size: 11px; }

/* REQ-orrery-map-surface-018: Floating OpenTelemetry Flamegraph & Span Inspector */
.flamegraph-panel {
  position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 11;
  height: 248px; min-height: 150px; max-height: 62vh;
  background: color-mix(in srgb, var(--surface) 95%, transparent);
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--border); border-radius: 10px;
  box-shadow: 0 12px 34px rgba(15, 23, 42, 0.24);
  display: flex; flex-direction: column; overflow: hidden; color: var(--ink);
}
.flamegraph-panel.minimized { height: auto !important; min-height: 0; }
.flamegraph-resize-top {
  height: 6px; cursor: ns-resize; background: transparent; flex: 0 0 6px; position: relative;
}
.flamegraph-resize-top::after {
  content: ""; position: absolute; left: 50%; top: 2px; transform: translateX(-50%);
  width: 44px; height: 3px; border-radius: 999px; background: var(--border); opacity: 0.7;
}
.flamegraph-resize-top:hover::after { background: var(--accent); opacity: 1; }
.flamegraph-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 5px 10px 6px; border-bottom: 1px solid var(--border); background: var(--surface-2); font-size: 11.5px;
}
.flamegraph-head-left, .flamegraph-head-right {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0;
}
.flamegraph-body {
  flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(260px, 1fr);
}
.flamegraph-tracks-wrap {
  position: relative; overflow: auto; padding: 8px 10px 10px; border-right: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 5px;
}
.flamegraph-ruler {
  display: flex; justify-content: space-between; font-size: 10px; color: var(--muted);
  font-family: var(--mono); border-bottom: 1px dashed var(--border); padding-bottom: 3px; margin-bottom: 2px;
}
.flamegraph-grid {
  position: relative; flex: 1 1 auto; min-height: 86px;
}
.flamegraph-row {
  position: relative; height: 24px; margin-bottom: 3px;
}
.flame-bar {
  position: absolute; top: 0; height: 22px; min-width: 8px; border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.22); color: #ffffff;
  font-size: 10.5px; font-weight: 600; padding: 0 6px;
  display: flex; align-items: center; justify-content: space-between; gap: 4px;
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: pointer;
  transition: transform 90ms ease, box-shadow 90ms ease;
}
.flame-bar:hover { filter: brightness(1.08); z-index: 3; }
.flame-bar.tier-observed { background: #0f766e; }
.flame-bar.tier-inferred { background: #b45309; }
.flame-bar.tier-external {
  background: #475569; border-style: dashed; border-color: #cbd5e1;
}
.flame-bar.status-error { background: #b91c1c; border-color: #fecaca; }
.flame-bar.active {
  box-shadow: 0 0 0 2px #facc15, 0 2px 10px rgba(0, 0, 0, 0.35); z-index: 4;
}
.flame-playhead {
  position: absolute; top: 0; bottom: 0; width: 2px; background: #facc15;
  box-shadow: 0 0 8px rgba(250, 204, 21, 0.85); pointer-events: none; z-index: 6;
}
.flame-scrubber-row {
  display: flex; align-items: center; gap: 8px; padding-top: 4px; font-size: 10.5px; color: var(--muted);
}
.flame-scrubber-row input[type="range"] { flex: 1 1 auto; accent-color: var(--accent); }
.flame-inspector {
  overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; font-size: 11px;
}
.flame-attr-table {
  width: 100%; border-collapse: collapse; font-size: 10.5px; font-family: var(--mono);
}
.flame-attr-table td {
  padding: 2px 4px; border-bottom: 1px solid var(--border); vertical-align: top; word-break: break-word;
}
.flame-attr-table td:first-child { color: var(--muted); width: 42%; }

/* Co-equal accessible tabular surface (RFC9-46) */
.table-stage {
  flex: 1 1 auto; overflow: auto; padding: 12px; background: var(--bg);
}
.table-controls {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px;
}
.data-table {
  width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--border);
  font-size: 12px;
}
.data-table th, .data-table td {
  padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--border); white-space: nowrap;
}
.data-table th {
  position: sticky; top: 0; background: var(--surface-2); font-weight: 600; cursor: pointer; z-index: 2;
}
.data-table tr:hover td { background: var(--surface-2); }
.data-table tr.selected-row td { background: var(--obs-bg); }
.data-table tr.pinned-row td { border-top: 2px solid var(--pin); border-bottom: 2px solid var(--pin); font-weight: 600; }
.mono { font-family: var(--mono); font-size: 11.5px; }

/* Right Inspector Drawer & Draggable Left Splitter */
.drawer-resizer {
  flex: 0 0 7px; width: 7px; cursor: col-resize; background: transparent;
  position: relative; z-index: 15; touch-action: none; user-select: none;
  margin-left: -3px; margin-right: -4px;
}
.drawer-resizer::after {
  content: ""; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  width: 3px; height: 36px; border-radius: 999px;
  background: var(--border); opacity: 0.55; transition: opacity 120ms ease, background 120ms ease, height 120ms ease;
}
.drawer-resizer:hover::after,
.drawer-resizer:focus-visible::after,
.drawer-resizer.dragging::after {
  opacity: 1; background: var(--accent); height: 56px;
}
.drawer-resizer.collapsed { display: none; }
.drawer {
  width: 380px; max-width: 75vw; min-width: 260px; flex: 0 0 auto; background: var(--surface);
  border-left: 1px solid var(--border); display: flex; flex-direction: column; min-height: 0; z-index: 14;
}
.drawer.collapsed { display: none; }
.drawer-tabs {
  display: flex; border-bottom: 1px solid var(--border); background: var(--surface-2);
}
.drawer-tabs button {
  flex: 1; padding: 8px 6px; border: 0; border-bottom: 2px solid transparent; background: transparent;
  cursor: pointer; font-weight: 600; font-size: 12px; color: var(--muted);
}
.drawer-tabs button[aria-selected="true"] {
  color: var(--ink); border-bottom-color: var(--accent); background: var(--surface);
}
.drawer-body {
  flex: 1 1 auto; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px;
}

.section-card {
  border: 1px solid var(--border); border-radius: 6px; padding: 10px; background: var(--bg);
}
.section-card h3 {
  margin: 0 0 6px 0; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 6px;
}
.kv-grid {
  display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 12px;
}
.kv-grid dt { color: var(--muted); }
.kv-grid dd { margin: 0; word-break: break-word; }

.badge {
  display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: 4px;
  font-size: 11px; font-weight: 600; white-space: nowrap;
}
.badge-observed { background: var(--obs-bg); color: var(--obs-ink); }
.badge-inferred { background: var(--inf-bg); color: var(--inf-ink); }
.badge-unknown { background: var(--unk-bg); color: var(--unk-ink); }
.badge-error { background: var(--err-bg); color: var(--err-ink); }
.badge-superseded {
  background: transparent;
  color: var(--muted);
  border: 1px dashed var(--border-strong);
  font-style: italic;
}
.badge-neutral {
  background: var(--surface-2);
  color: var(--ink);
  border: 1px solid var(--border-strong);
}
.parity-section {
  margin-top: 16px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
}
.parity-section h4 {
  margin: 0 0 6px 0;
  font-size: 12.5px;
  font-weight: 700;
}
.parity-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
  margin-top: 6px;
}
.parity-table th, .parity-table td {
  text-align: left;
  padding: 5px 8px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.parity-table th {
  background: var(--surface-2);
  font-weight: 600;
}
.highlighted-row {
  box-shadow: inset 3px 0 0 var(--focus);
  background: rgba(42, 109, 142, 0.12);
}
:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.story-step-btn {
  width: 100%; text-align: left; padding: 7px 8px; border-radius: 5px;
  border: 1px solid var(--border); background: var(--surface); cursor: pointer;
  display: flex; flex-direction: column; gap: 3px;
}
.story-step-btn:hover { border-color: var(--accent); }
.story-step-btn.active {
  border-color: var(--focus); background: var(--obs-bg);
  box-shadow: inset 3px 0 0 var(--focus), 0 0 0 1px var(--focus);
}
.story-step-btn.unresolved { border-color: var(--err-ink); background: var(--err-bg); }

.code-area {
  width: 100%; min-height: 92px; padding: 7px; border-radius: 5px; border: 1px solid var(--border-strong);
  background: var(--surface); font-family: var(--mono); font-size: 11.5px; resize: vertical;
}
.link-list {
  display: flex; flex-direction: column; gap: 3px; max-height: 150px; overflow-y: auto;
}
.link-item {
  text-align: left; border: 1px solid var(--border); background: var(--surface); border-radius: 4px;
  padding: 4px 7px; cursor: pointer; font-family: var(--mono); font-size: 11px; word-break: break-all;
}
.link-item:hover { border-color: var(--accent); }

.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0;
}

.btn-wrap { white-space: normal; line-height: 1.35; text-align: left; }

/* Minimal floating glass HUD styling for 3D diorama (REQ-orrery-map-surface-017) */
.topbar {
  padding: 5px 10px;
  gap: 6px;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.topbar .jump-form { min-width: 170px; max-width: 240px; flex: 0 1 210px; }
.topbar .btn, .topbar .seg button { padding: 3px 7px; font-size: 11.5px; }
.context-strip { padding: 3px 10px; font-size: 11.5px; gap: 6px; }
.camera-bar, .legend-mini, .story-transport, .story-overlay-card {
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}
.drawer {
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: -6px 0 24px rgba(15, 23, 42, 0.12);
}
.timelapse-track-wrap {
  padding-top: 12px;
}
.milestone-ticks-bar {
  position: absolute;
  left: 7px;
  right: 7px;
  top: 0;
  height: 12px;
  z-index: 3;
  pointer-events: none;
}
.milestone-tick-btn {
  position: absolute;
  top: 1px;
  transform: translateX(-50%);
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  background: var(--accent);
  cursor: pointer;
  padding: 0;
  pointer-events: auto;
}
.milestone-tick-btn[data-kind="git-tag"] { background: #0ea5e9; width: 11px; height: 11px; top: 0; }
.milestone-tick-btn[data-kind="new-district"] { background: #10b981; }
.milestone-tick-btn[data-kind="peak-growth"] { background: #f59e0b; }
.milestone-tick-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

/* REQ-orrery-map-surface-019: Pull Request Diff Review Bar & Test-Delta Gauges */
.pr-review-bar {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  z-index: 16;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  max-width: calc(100% - 28px);
  padding: 7px 12px;
  border-radius: 10px;
  background: var(--card-glass);
  border: 1px solid var(--accent);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  font-size: 11.5px;
}
[data-theme="dark"] .pr-review-bar {
  background: rgba(15, 23, 42, 0.92);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.pr-delta-add { color: #0e7490; font-weight: 700; }
[data-theme="dark"] .pr-delta-add { color: #38bdf8; }
.pr-delta-del { color: #be123c; font-weight: 700; }
[data-theme="dark"] .pr-delta-del { color: #fb7185; }
.pr-gauge {
  display: flex;
  height: 9px;
  border-radius: 5px;
  overflow: hidden;
  background: var(--border);
  margin: 6px 0 4px;
}
.pr-gauge-seg { height: 100%; min-width: 2px; }
.pr-file-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  text-align: left;
  padding: 7px 9px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  margin-bottom: 5px;
}
.pr-file-row:hover { border-color: var(--accent); }
.pr-file-row.active { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.pr-file-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11.5px; }
.pr-file-meta { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; font-size: 10.5px; opacity: 0.88; }
.pr-swatch { display: inline-block; width: 9px; height: 9px; border-radius: 2px; flex-shrink: 0; }
.pr-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 6px; }
.pr-form-grid input, .pr-form-grid select {
  width: 100%;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--ink);
  font-size: 11.5px;
}

/* Narrow / mobile layout (390-520px, V6) */
@media (max-width: 780px) {
  .topbar { padding: 6px 8px; gap: 5px; }
  .context-strip { padding: 5px 8px; font-size: 11px; }
  .workspace { flex-direction: column; }
  .drawer-resizer { display: none !important; }
  .drawer {
    width: 100% !important; max-width: 100%; min-width: 0; height: 42vh; border-left: 0; border-top: 1px solid var(--border);
  }
  /* RFC9-49: NEVER hide 3D epistemic legend on narrow viewports (device-improvised carrier stripping forbidden); render compactly instead. */
  .stage-bottom-left { max-width: calc(100% - 16px); left: 8px; bottom: 8px; }
  .legend-mini { font-size: 10.5px; padding: 6px 8px; max-width: 100%; }
  .story-transport { max-width: calc(100% - 20px); }
  .vehicle-inspector-card { right: 8px; bottom: 8px; width: min(310px, calc(100% - 16px)); font-size: 11px; }
  .flamegraph-panel { left: 6px; right: 6px; bottom: 6px; height: 260px; }
  .flamegraph-body { grid-template-columns: 1fr; }
  .flamegraph-tracks-wrap { border-right: 0; border-bottom: 1px solid var(--border); max-height: 130px; }
  .brand { border-right: 0; padding-right: 0; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.001ms !important; animation-duration: 0.001ms !important; }
}
`;
export {
  STUDY_CSS
};
