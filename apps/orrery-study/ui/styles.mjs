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
  --focus: #6d3be6;
  --pin: #c84a27;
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
  --accent: #3583a8;
  --accent-fg: #ffffff;
  --focus: #b98eff;
  --pin: #f3c56f;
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
}

* { box-sizing: border-box; }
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
  position: absolute; top: 10px; left: 10px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; z-index: 10;
}
.stage-top-left > * { pointer-events: auto; }
.pin-pill {
  display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 6px;
  background: var(--surface); border: 1.5px solid var(--pin); font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08);
}
.stage-bottom-left {
  position: absolute; bottom: 10px; left: 10px; max-width: 320px; z-index: 10;
  background: var(--surface); border: 1px solid var(--border); border-radius: 7px;
  padding: 7px 10px; font-size: 11px; box-shadow: 0 2px 10px rgba(0,0,0,0.08);
}
.legend-mini-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 3px; }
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
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; flex-shrink: 0;
  padding: 6px 12px; background: var(--surface); border-top: 1px solid var(--border-strong);
  font-size: 12px; z-index: 16;
}
.timelapse-slider {
  flex: 1 1 180px; min-width: 140px; accent-color: var(--accent); cursor: pointer;
}
.timelapse-meta {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 11.5px;
}

.toast {
  position: absolute; bottom: 56px; right: 14px; z-index: 30;
  padding: 6px 12px; border-radius: 6px; background: var(--surface); border: 1.5px solid var(--accent);
  font-size: 12px; box-shadow: 0 4px 14px rgba(0,0,0,0.16); max-width: 440px;
}
.toast.error { border-color: var(--err-ink); background: var(--err-bg); color: var(--err-ink); }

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

/* Right Inspector Drawer */
.drawer {
  width: 380px; max-width: 44vw; min-width: 310px; background: var(--surface);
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

.story-step-btn {
  width: 100%; text-align: left; padding: 7px 8px; border-radius: 5px;
  border: 1px solid var(--border); background: var(--surface); cursor: pointer;
  display: flex; flex-direction: column; gap: 3px;
}
.story-step-btn:hover { border-color: var(--accent); }
.story-step-btn.active { border-color: var(--focus); box-shadow: 0 0 0 1px var(--focus); }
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

/* Narrow / mobile layout (390-520px, V6) */
@media (max-width: 780px) {
  .topbar { padding: 6px 8px; gap: 5px; }
  .context-strip { padding: 5px 8px; font-size: 11px; }
  .workspace { flex-direction: column; }
  .drawer {
    width: 100%; max-width: 100%; min-width: 0; height: 42vh; border-left: 0; border-top: 1px solid var(--border);
  }
  .stage-bottom-left { display: none; }
  .story-transport { max-width: calc(100% - 20px); }
  .brand { border-right: 0; padding-right: 0; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.001ms !important; animation-duration: 0.001ms !important; }
}
`;
export {
  STUDY_CSS
};
