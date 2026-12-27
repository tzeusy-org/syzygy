// Self-contained Editorial Folio Reader generator (zero external network assets).
// Emits index.html, polaris.css, and polaris.js embedding the single-source-of-truth highlighter from highlight.ts.
import { renderBrowserHighlightModule } from './highlight.js';

export function renderFolioHtml(title = 'Polaris · Guided Codebase Reading'): string {
  const safeTitle = title
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="polaris.css">
</head>
<body class="prelude-mode">
  <header id="top">
    <a id="back-home" class="back-home" href="../index.html" hidden aria-label="All folios">←</a>
    <button id="brand" class="brand" type="button" data-scene="0"></button>
    <span id="where" class="where"></span>
    <nav aria-label="Views">
      <button id="btn-map" type="button" title="Module map">Map</button>
      <button id="btn-glossary" type="button" title="Symbol glossary">Glossary</button>
      <button id="btn-tensions" type="button" title="Tensions and unknowns">Tensions</button>
      <button id="btn-explore" type="button" title="Toggle code desk (o)">Explore file</button>
      <button id="btn-provenance" class="commit-chip" type="button" title="Pinned source and provenance"></button>
    </nav>
  </header>

  <aside id="desk" aria-label="Pinned source code">
    <div id="desk-head">
      <div id="stack" class="stack" aria-label="Execution trail"></div>
      <div class="desk-bar">
        <label class="file-wrap">
          <span class="sr-only">Source file</span>
          <select id="file-select" aria-label="Select pinned source file"></select>
        </label>
        <span id="range-badge" class="range-badge"></span>
        <button id="btn-lens" class="desk-action" type="button" hidden>Full file</button>
        <button id="btn-expand" class="desk-action" type="button">Expand</button>
      </div>
    </div>
    <div id="code-scroll" tabindex="0" aria-label="Source lines">
      <div id="code-lines"></div>
    </div>
    <div id="compare-box" hidden>
      <div class="compare-head">
        <span id="compare-label"></span>
        <button id="compare-open" type="button">Open in desk</button>
      </div>
      <pre id="compare-code"></pre>
    </div>
  </aside>

  <main id="stage" tabindex="-1"></main>

  <footer id="spine" aria-label="Reading progress"></footer>

  <svg id="thread" aria-hidden="true">
    <path id="thread-path" fill="none"></path>
    <circle id="thread-start" r="3.5"></circle>
    <circle id="thread-end" r="3"></circle>
  </svg>

  <div id="tip" role="tooltip" hidden></div>
  <div id="symcard" role="dialog" aria-labelledby="sym-title" hidden></div>
  <div id="overlay" role="dialog" aria-modal="true" aria-labelledby="sheet-title" hidden>
    <div id="sheet"></div>
  </div>

  <script src="edition.js"></script>
  <script src="polaris.js"></script>
</body>
</html>
`;
}

export function renderFolioCss(): string {
  return `:root {
  --paper: #faf7f0;
  --paper-soft: #f2ede2;
  --ink: #17160f;
  --ink-soft: #3d3a32;
  --muted: #6d665a;
  --hair: #dcd5c6;

  --desk: #18191c;
  --desk-bar: #1f2126;
  --desk-border: #2c2f36;
  --desk-ink: #e4e1d8;
  --desk-muted: #a3a098;
  --desk-focus: #f06a54;
  --desk-active: rgba(179, 43, 22, 0.17);
  --desk-ref: rgba(217, 170, 99, 0.08);
  --desk-redacted: rgba(154, 91, 19, 0.18);

  --rubric: #b32b16;
  --rubric-soft: rgba(179, 43, 22, 0.09);
  --slate: #36495f;
  --amber: #9a5b13;
  --amber-bg: #fdf6ea;
  --ok: #266549;
  --ok-bg: #edf7f1;

  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, system-ui, sans-serif;
  --mono: "JetBrains Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;

  --pane: clamp(360px, 44vw, 760px);
  --pw: var(--pane);
  --ease: cubic-bezier(0.65, 0, 0.25, 1);
}

*, *::before, *::after { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }

body {
  background: var(--paper);
  color: var(--ink);
  font: 17px/1.62 var(--serif);
  display: grid;
  height: 100svh;
  overflow: hidden;
  grid-template-columns: var(--pw) minmax(0, 1fr);
  grid-template-rows: 48px minmax(0, 1fr) 54px;
  transition: grid-template-columns 0.65s var(--ease);
  -webkit-font-smoothing: antialiased;
}

body.prelude-mode { --pw: 0px; }
body.explore-mode { --pw: 100vw; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

button, a {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
  text-decoration: none;
}

button:focus-visible, a:focus-visible, select:focus-visible, #code-scroll:focus-visible, .map-node:focus-visible {
  outline: 2px solid var(--rubric);
  outline-offset: 2px;
}
#desk button:focus-visible, #desk select:focus-visible, #code-scroll:focus-visible {
  outline-color: var(--desk-focus);
}

/* ── Top bar ─────────────────────────────────────────────────────────── */

#top {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 1.05rem;
  padding: 0 22px;
  background: var(--paper);
  border-bottom: 1px solid var(--hair);
  z-index: 30;
  min-width: 0;
}

.back-home {
  font: 17px/1 var(--sans);
  color: var(--muted);
  padding: 4px 6px 4px 0;
  margin-right: -0.4rem;
}
.back-home:hover { color: var(--rubric); }

.brand {
  font-family: var(--serif);
  font-size: 1.08rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.brand:hover { color: var(--rubric); }

.where {
  font-family: var(--sans);
  font-size: 0.82rem;
  color: var(--muted);
  border-left: 1px solid var(--hair);
  padding-left: 1rem;
  margin-right: auto;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.where:empty { border-left: 0; padding-left: 0; }

#top nav {
  display: flex;
  align-items: center;
  gap: 1.2rem;
  font: 11px/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--ink-soft);
  white-space: nowrap;
}
#top nav button:hover { color: var(--rubric); }
#top nav button[hidden] { display: none; }

.commit-chip {
  text-transform: none !important;
  letter-spacing: 0.02em !important;
  padding: 5px 9px;
  border: 1px solid var(--hair);
  border-radius: 3px;
  color: var(--muted);
  background: var(--paper-soft);
}
.commit-chip:hover { border-color: var(--rubric); color: var(--rubric); }

/* ── Left Code Desk ──────────────────────────────────────────────────── */

#desk {
  grid-row: 2;
  grid-column: 1;
  background: var(--desk);
  color: var(--desk-ink);
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border-right: 1px solid var(--desk-border);
  position: relative;
  z-index: 4;
}

#desk-head {
  background: var(--desk-bar);
  border-bottom: 1px solid var(--desk-border);
  padding: 10px 16px 9px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: none;
}

.stack {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  font: 11px/1.35 var(--mono);
  color: var(--desk-muted);
}
.stack .crumb { color: #b9b5ab; }
.stack .crumb.current { color: #f3ede0; }
.stack .sep { opacity: 0.45; }

.desk-bar { display: flex; align-items: center; gap: 8px; }

#file-select {
  appearance: none;
  background: #272a31;
  color: #f4efe3;
  border: 1px solid #393d47;
  border-radius: 3px;
  padding: 4px 24px 4px 9px;
  font: 12px/1.2 var(--mono);
  cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, #9b978d 50%),
                    linear-gradient(135deg, #9b978d 50%, transparent 50%);
  background-position: calc(100% - 12px) 50%, calc(100% - 7px) 50%;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
}
#file-select:hover { border-color: #6b6f7b; }

.range-badge {
  font: 11px/1 var(--mono);
  color: #d98773;
  margin-right: auto;
  white-space: nowrap;
}

.desk-action {
  font: 10.5px/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--desk-muted);
  padding: 4px 8px;
  border: 1px solid #353841;
  border-radius: 3px;
  white-space: nowrap;
}
.desk-action:hover { color: #fff; border-color: #7c808d; }
.desk-action.on {
  color: #f2b4a4;
  border-color: rgba(179, 43, 22, 0.7);
  background: rgba(179, 43, 22, 0.14);
}
.desk-action[hidden] { display: none; }

#code-scroll {
  flex: 1;
  overflow: auto;
  padding: 14px 0 36vh;
  scrollbar-width: thin;
  scrollbar-color: #3a3d45 transparent;
}

.code-line {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) auto;
  align-items: baseline;
  font: 12.5px/1.62 var(--mono);
  padding: 0 14px 0 0;
  border-left: 3px solid transparent;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}
.code-line .ln {
  text-align: right;
  padding-right: 12px;
  color: #9498a4;
  user-select: none;
  font-variant-numeric: tabular-nums;
}
.code-line .src { white-space: pre; overflow-x: visible; tab-size: 4; }
.code-line.referenced { background: var(--desk-ref); border-left-color: rgba(217, 170, 99, 0.35); }
.code-line.active { background: var(--desk-active); border-left-color: var(--rubric); }
.code-line.active .ln { color: #eb8d7a; }
.code-line.redacted { background: var(--desk-redacted); border-left-color: var(--amber); color: #e6be8a; }

.code-fold {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 16px 6px 52px;
  margin: 4px 0;
  background: #1d1f24;
  border-top: 1px dashed #2d3038;
  border-bottom: 1px dashed #2d3038;
  font: 11px/1.3 var(--mono);
  color: #908d84;
  text-align: left;
}
.code-fold:hover { color: #f3ede0; background: #24272e; }

.scene-jump {
  font: 10px/1 var(--mono);
  color: #e4ba7a;
  border: 1px solid rgba(228, 186, 122, 0.35);
  border-radius: 2px;
  padding: 2px 6px;
  margin-left: 10px;
  white-space: nowrap;
}
.scene-jump:hover { background: var(--rubric); border-color: var(--rubric); color: #fff; }

.tok-kw { color: #d88a78; }
.tok-type { color: #8cb7c7; }
.tok-str { color: #a7c080; }
.tok-num { color: #d9a773; }
.tok-com { color: #9599a6; font-style: italic; }

#compare-box {
  flex: none;
  border-top: 1px solid var(--desk-border);
  background: #141518;
  max-height: 27%;
  display: flex;
  flex-direction: column;
}
#compare-box[hidden] { display: none; }

.compare-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 14px;
  font: 11px/1.2 var(--mono);
  color: #b5b1a7;
  border-bottom: 1px solid #23262d;
}
.compare-head button { color: #e2917e; font-size: 11px; }
.compare-head button:hover { text-decoration: underline; }

#compare-code {
  margin: 0;
  padding: 8px 14px 10px;
  overflow: auto;
  font: 11.5px/1.55 var(--mono);
  color: #cfccc3;
  tab-size: 4;
}

/* ── Right Narrative Stage ───────────────────────────────────────────── */

#stage {
  grid-row: 2;
  grid-column: 2;
  overflow-y: auto;
  overflow-x: hidden;
  padding: clamp(24px, 4vh, 52px) clamp(26px, 5vw, 78px) 64px;
  scrollbar-width: thin;
  scrollbar-color: #cfc7b6 transparent;
  position: relative;
}
body.prelude-mode #stage { grid-column: 1 / -1; }

/* ── Prelude (Scene 0) ───────────────────────────────────────────────── */

.prelude {
  max-width: 1100px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 68px);
  align-items: start;
  padding-top: clamp(8px, 3vh, 32px);
}
.prelude-kicker { font: 12px/1 var(--sans); color: var(--muted); margin-bottom: 10px; }
.prelude h1 {
  font: 400 clamp(32px, 3.8vw, 52px)/1.08 var(--serif);
  letter-spacing: -0.02em;
  margin: 0 0 14px;
}
.prelude-tagline { font-size: 1.12rem; color: var(--ink-soft); margin: 0 0 24px; max-width: 34em; }

.facts-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 20px;
  border-top: 1px solid var(--hair);
  border-bottom: 1px solid var(--hair);
  padding: 14px 0;
  margin: 0 0 24px;
}
.fact dt { font: 11px/1.2 var(--sans); color: var(--muted); margin-bottom: 2px; }
.fact dd { margin: 0; font: 15px/1.35 var(--serif); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.fact-ref { font: 11px/1 var(--mono); color: var(--rubric); border-bottom: 1px solid rgba(179, 43, 22, 0.35); }
.fact-ref:hover { border-bottom-color: var(--rubric); }

.example-block { margin: 0 0 26px; }
.example-block pre {
  margin: 0;
  padding: 14px 16px;
  background: var(--desk);
  color: var(--desk-ink);
  border-radius: 4px;
  font: 12.5px/1.58 var(--mono);
  overflow-x: auto;
}
.example-cap {
  margin-top: 6px;
  font: 11.5px/1.3 var(--mono);
  color: var(--muted);
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.prelude-cta {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px;
  background: var(--ink);
  color: var(--paper);
  font: 13px/1 var(--sans);
  border-radius: 3px;
  letter-spacing: 0.01em;
}
.prelude-cta:hover { background: var(--rubric); }

.prelude-right { border-left: 1px solid var(--hair); padding-left: clamp(22px, 3.2vw, 44px); }
.beat-tabs { display: flex; gap: 18px; border-bottom: 1px solid var(--hair); margin-bottom: 20px; flex-wrap: wrap; }
.beat-tab {
  font: 12px/1 var(--mono);
  padding: 0 0 10px;
  color: var(--muted);
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
}
.beat-tab.active { color: var(--rubric); border-bottom-color: var(--rubric); }
.beat-title { font: 400 1.45rem/1.2 var(--serif); margin: 0 0 10px; }
.beat-text { margin: 0 0 22px; color: var(--ink-soft); max-width: 36em; }
.prelude-svg-wrap {
  background: #fffdf8;
  border: 1px solid var(--hair);
  border-radius: 4px;
  padding: 16px;
  margin-bottom: 16px;
}
.prelude-svg-wrap svg { width: 100%; height: auto; display: block; }
.beat-nav { display: flex; justify-content: space-between; font: 12px/1 var(--mono); color: var(--muted); }
.beat-nav button:hover:not(:disabled) { color: var(--rubric); }
.beat-nav button:disabled { opacity: 0.32; cursor: default; }

/* ── Scene Layout ────────────────────────────────────────────────────── */

.scene-wrap { max-width: 41rem; margin: 0 auto; }
.scene-kicker {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font: 12.5px/1.2 var(--sans);
  color: var(--muted);
  margin-bottom: 8px;
}
.anchor-link {
  font: 11.5px/1 var(--mono);
  color: var(--rubric);
  border-bottom: 1px solid rgba(179, 43, 22, 0.35);
  padding-bottom: 1px;
}
.anchor-link:hover { border-bottom-color: var(--rubric); }

.scene-title {
  font: 400 clamp(26px, 2.45vw, 37px)/1.12 var(--serif);
  letter-spacing: -0.02em;
  margin: 0 0 18px;
  text-wrap: balance;
}
.scene-prose p { margin: 0 0 14px; color: var(--ink); }
.scene-prose code {
  font: 0.84em/1 var(--mono);
  background: var(--paper-soft);
  padding: 1px 4px;
  border-radius: 2px;
}
.sym-trigger {
  font: 0.84em/1 var(--mono);
  background: var(--paper-soft);
  padding: 1px 4px;
  border-radius: 2px;
  border-bottom: 1.5px dotted var(--rubric);
  color: var(--ink);
  cursor: help;
}
.sym-trigger:hover { color: var(--rubric); background: var(--rubric-soft); }

/* ── Diagrams & Scenario Pills ───────────────────────────────────────── */

.diagram-block { margin: 22px 0; }
.scenario-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
.scenario-pill {
  font: 12px/1.1 var(--mono);
  padding: 6px 11px;
  border: 1px solid #cfc6b4;
  border-radius: 999px;
  background: #fffdf8;
  color: var(--ink-soft);
  transition: border-color 0.16s ease, color 0.16s ease, background-color 0.16s ease;
}
.scenario-pill:hover { border-color: var(--rubric); color: var(--rubric); }
.scenario-pill.active {
  border-color: var(--rubric);
  color: var(--rubric);
  background: var(--rubric-soft);
  font-weight: 600;
}

.diagram-frame {
  background: #fffdf8;
  border: 1px solid var(--hair);
  border-radius: 4px;
  padding: 14px 12px 10px;
}
.diagram-svg-slot { overflow-x: auto; max-width: 100%; min-width: 0; -webkit-overflow-scrolling: touch; }
.diagram-frame svg { width: 100%; height: auto; display: block; }
.diagram-caption { margin-top: 8px; font: italic 0.88rem/1.4 var(--serif); color: var(--muted); }

.d-node rect {
  fill: #faf7f0;
  stroke: #8f8779;
  stroke-width: 1.25;
  transition: fill 0.2s ease, stroke 0.2s ease, opacity 0.2s ease;
}
.d-node.dim { opacity: 0.3; }
.d-node.active rect { fill: #fff6f3; stroke: var(--rubric); stroke-width: 2; }
.d-node.tone-warn rect { stroke: var(--amber); }
.d-node.tone-warn.active rect { fill: var(--amber-bg); stroke: var(--rubric); }
.d-node.tone-ok rect { stroke: var(--ok); }
.d-node.tone-ok.active rect { fill: var(--ok-bg); stroke: var(--rubric); }
.d-node.tone-muted rect { fill: #f4f1e9; stroke: #c5beb0; }
.d-node.tone-external rect { fill: #f0f4f8; stroke: var(--slate); stroke-dasharray: 4 3; }

.d-node text.n-title { font-family: var(--mono); font-size: 11.5px; fill: var(--ink); font-weight: 600; }
.d-node text.n-sub { font-family: var(--sans); font-size: 10px; fill: var(--muted); }

.d-edge path {
  fill: none;
  stroke: #8a8274;
  stroke-width: 1.35;
  transition: stroke 0.2s ease, stroke-width 0.2s ease, opacity 0.2s ease;
}
.d-edge.dashed path { stroke-dasharray: 5 3; }
.d-edge.dim { opacity: 0.22; }
.d-edge.active path { stroke: var(--rubric); stroke-width: 2.2; }
.d-edge text {
  font-family: var(--sans);
  font-size: 10px;
  fill: var(--muted);
  paint-order: stroke;
  stroke: #fffdf8;
  stroke-width: 4px;
  stroke-linejoin: round;
}
.d-edge.active text { fill: var(--rubric); font-weight: 600; }

.seq-lane line { stroke: #b8b0a0; stroke-width: 1; stroke-dasharray: 4 4; }
.seq-lane rect { fill: #faf7f0; stroke: #8f8779; stroke-width: 1.2; transition: fill 0.2s ease, stroke 0.2s ease, opacity 0.2s ease; }
.seq-lane.dim { opacity: 0.35; }
.seq-lane.active rect { fill: #fff6f3; stroke: var(--rubric); stroke-width: 2; }
.seq-lane text.n-title { font-family: var(--mono); font-size: 11px; font-weight: 600; fill: var(--ink); }
.seq-lane text.n-sub { font-family: var(--sans); font-size: 9.5px; fill: var(--muted); }

.seq-msg line, .seq-msg path { fill: none; stroke: #8a8274; stroke-width: 1.35; }
.seq-msg.dashed line, .seq-msg.dashed path { stroke-dasharray: 4 3; }
.seq-msg.dim { opacity: 0.2; }
.seq-msg.active line, .seq-msg.active path { stroke: var(--rubric); stroke-width: 2.2; }
.seq-msg text {
  font-family: var(--sans);
  font-size: 10.5px;
  fill: var(--ink-soft);
  paint-order: stroke;
  stroke: #fffdf8;
  stroke-width: 4px;
  stroke-linejoin: round;
}
.seq-msg.active text { fill: var(--rubric); font-weight: 600; }

.state-strip { margin-top: 10px; border-top: 1px solid var(--hair); padding-top: 10px; }
.state-kv { display: flex; flex-wrap: wrap; gap: 8px 22px; margin-bottom: 6px; }
.state-item { display: flex; flex-direction: column; }
.state-item .k { font: 10.5px/1.2 var(--sans); color: var(--muted); }
.state-item .v { font: 12.5px/1.35 var(--mono); color: var(--ink); }
.state-note { margin: 0; font: 0.92rem/1.45 var(--serif); color: var(--ink-soft); }
.trace-line {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px dashed var(--hair);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 12px;
  font: 11px/1.35 var(--mono);
  color: var(--muted);
}
.trace-line code { color: var(--ink); font-weight: 600; }

/* ── In-place Asides ─────────────────────────────────────────────────── */

.asides { margin: 22px 0; display: flex; flex-direction: column; gap: 10px; }
.aside-item { border-top: 1px solid var(--hair); padding-top: 10px; }
.aside-toggle {
  display: flex;
  align-items: baseline;
  gap: 8px;
  text-align: left;
  width: 100%;
  font: italic 0.98rem/1.4 var(--serif);
  color: var(--rubric);
}
.aside-toggle .plus { font: 13px/1 var(--mono); width: 14px; flex: none; }
.aside-body { padding: 8px 0 4px 22px; font-size: 0.95rem; color: var(--ink-soft); }
.aside-body p { margin: 0 0 6px; }
.aside-jump { font: 11px/1 var(--mono); color: var(--rubric); border-bottom: 1px solid rgba(179, 43, 22, 0.35); }

/* ── Marginalia (Tensions & Unknowns) ────────────────────────────────── */

.marginalia {
  margin-top: 24px;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 0.88rem;
  color: var(--muted);
}
.marginalia-row { display: flex; align-items: baseline; gap: 10px; }
.marginalia-tag { font: 10px/1 var(--mono); text-transform: uppercase; letter-spacing: 0.06em; flex: none; }
.marginalia-tag.tension { color: var(--amber); }
.marginalia-link { color: var(--amber); text-decoration: underline; text-underline-offset: 2px; }

/* ── Self-Check Micro-Puzzles ────────────────────────────────────────── */

.checks-list { display: flex; flex-direction: column; gap: 22px; margin: 20px 0; }
.check-card { border-top: 1px solid var(--hair); padding-top: 16px; }
.check-prompt { margin: 0 0 12px; font-size: 1.02rem; color: var(--ink); }
.check-choices { display: flex; flex-direction: column; gap: 7px; }
.check-choice {
  text-align: left;
  padding: 9px 12px;
  border: 1px solid var(--hair);
  border-radius: 3px;
  background: #fffdf8;
  font: 0.94rem/1.4 var(--serif);
  color: var(--ink-soft);
}
.check-choice:hover { border-color: var(--ink-soft); color: var(--ink); }
.check-choice.picked-right { border-color: var(--ok); background: var(--ok-bg); color: var(--ink); }
.check-choice.picked-wrong { border-color: var(--rubric); background: var(--rubric-soft); color: var(--ink); }
.check-result {
  margin-top: 10px;
  padding: 10px 12px;
  background: var(--paper-soft);
  border-radius: 3px;
  font-size: 0.92rem;
  color: var(--ink-soft);
}
.check-result p { margin: 0 0 6px; }
.check-badge {
  display: inline-block;
  font: 600 11px/1.2 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-right: 8px;
}
.check-badge.ok { color: var(--ok); }
.check-badge.wrong { color: var(--rubric); }

/* ── Scene Footer Nav ────────────────────────────────────────────────── */

.scene-nav {
  margin-top: 34px;
  padding-top: 16px;
  border-top: 1px solid var(--hair);
  display: flex;
  justify-content: space-between;
  gap: 16px;
  font: 12.5px/1.2 var(--mono);
  color: var(--muted);
}
.scene-nav button:hover:not(:disabled) { color: var(--rubric); }
.scene-nav button:disabled { opacity: 0.3; cursor: default; }

/* ── Bottom Spine ────────────────────────────────────────────────────── */

#spine {
  grid-column: 1 / -1;
  grid-row: 3;
  background: var(--paper);
  border-top: 1px solid var(--hair);
  display: flex;
  align-items: center;
  padding: 0 22px;
  gap: 18px;
  z-index: 30;
  overflow-x: auto;
}
.spine-group { display: flex; flex-direction: column; gap: 5px; flex: 1 1 0; min-width: 90px; }
.spine-group-label {
  font: 10px/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--muted);
  white-space: nowrap;
}
.spine-group.active-group .spine-group-label { color: var(--ink); }
.spine-bars { display: flex; gap: 4px; align-items: center; }
.spine-seg {
  flex: 1;
  min-width: 24px;
  height: 24px;
  padding: 8px 0;
  background: transparent;
  display: flex;
  align-items: center;
}
.spine-bar {
  display: block;
  width: 100%;
  height: 8px;
  background: #948c7d;
  border-radius: 2px;
  transition: background-color 0.2s ease;
}
.spine-seg:hover .spine-bar, .spine-seg:focus-visible .spine-bar { background: #5c564b; }
.spine-seg.seen .spine-bar { background: #6e675b; }
.spine-seg.current .spine-bar { background: var(--rubric); }

/* ── Vermilion Thread Overlay ────────────────────────────────────────── */

#thread {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
  z-index: 20;
  overflow: visible;
}
#thread-path { stroke: var(--rubric); stroke-width: 1.5; stroke-opacity: 0.78; }
#thread-start, #thread-end { fill: var(--rubric); }
body.prelude-mode #thread, body.explore-mode #thread { display: none; }

/* ── Floating Tooltip & Symbol Card ──────────────────────────────────── */

#tip {
  position: fixed;
  z-index: 70;
  max-width: 300px;
  background: #fffdf8;
  border: 1px solid #cfc6b4;
  border-radius: 3px;
  padding: 8px 11px;
  box-shadow: 0 10px 28px -10px rgba(23, 22, 15, 0.28);
  pointer-events: none;
  font-size: 0.85rem;
  line-height: 1.38;
}
#tip strong { display: block; font: 11px/1.3 var(--mono); color: var(--rubric); margin-bottom: 3px; }

#symcard {
  position: fixed;
  z-index: 75;
  width: min(340px, calc(100vw - 24px));
  background: #fffdf8;
  border: 1px solid #cfc6b4;
  border-top: 2.5px solid var(--rubric);
  border-radius: 3px;
  padding: 12px 14px;
  box-shadow: 0 16px 40px -14px rgba(23, 22, 15, 0.34);
  font-size: 0.9rem;
  line-height: 1.45;
}
.symcard-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.symcard-name { font: 600 14px/1.2 var(--mono); color: var(--ink); }
.symcard-kind { font: 10.5px/1 var(--mono); color: var(--muted); text-transform: uppercase; }
.symcard-foot { margin-top: 8px; display: flex; justify-content: space-between; align-items: center; font: 11px/1 var(--mono); }

/* ── Modal Overlay ───────────────────────────────────────────────────── */

#overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(23, 22, 15, 0.45);
  display: grid;
  place-items: center;
  padding: 24px;
}
#overlay[hidden] { display: none; }

#sheet {
  width: min(840px, 100%);
  max-height: 84svh;
  overflow-y: auto;
  background: var(--paper);
  border: 1px solid var(--hair);
  border-radius: 4px;
  padding: 24px 28px 28px;
  box-shadow: 0 28px 70px -20px rgba(0, 0, 0, 0.45);
}
.sheet-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 1px solid var(--hair);
  padding-bottom: 12px;
  margin-bottom: 18px;
}
.sheet-head h2 { margin: 0; font: 400 1.55rem/1.15 var(--serif); }
.sheet-close {
  font: 11px/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  padding: 4px 6px;
}
.sheet-close:hover { color: var(--rubric); }

.map-node { cursor: pointer; }
.map-node:hover rect { stroke: var(--rubric); stroke-width: 2; }

.glossary-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px 24px; }
.glossary-item { border-top: 1px solid var(--hair); padding-top: 10px; }

.tension-card { border-top: 1px solid var(--hair); padding: 14px 0; }
.tension-card h3 { margin: 0 0 10px; font: 400 1.15rem/1.25 var(--serif); }
.tension-split { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 8px; }
.tension-col {
  background: #fffdf8;
  border: 1px solid var(--hair);
  border-radius: 3px;
  padding: 10px 12px;
  font-size: 0.9rem;
}
.tension-col h4 { margin: 0 0 4px; font: 10.5px/1.2 var(--mono); text-transform: uppercase; color: var(--muted); }

.prov-disclosure {
  margin: 12px 0 16px;
  padding: 10px 12px;
  background: #fffdf8;
  border: 1px solid var(--hair);
  border-left: 3px solid var(--amber);
  border-radius: 3px;
  font-size: 0.88rem;
  color: var(--ink-soft);
}
.prov-disclosure strong {
  display: block;
  font: 10.5px/1.2 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--amber);
  margin-bottom: 4px;
}

.prov-table { width: 100%; border-collapse: collapse; font: 12px/1.5 var(--mono); margin-top: 12px; }
.prov-table th, .prov-table td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--hair); }
.prov-table th { color: var(--muted); font-weight: 500; }

/* ── Responsive ──────────────────────────────────────────────────────── */

@media (max-width: 900px) {
  body {
    grid-template-columns: 100%;
    grid-template-rows: 48px minmax(0, 1fr) 58px;
    width: 100vw;
    overflow-x: hidden;
  }
  #top { padding: 0 10px; gap: 0.5rem; }
  .where { display: none; }
  .brand {
    flex: 1 1 70px;
    min-width: 56px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 0.95rem;
    margin-right: 0;
  }
  #top nav {
    flex: 0 1 auto;
    gap: 0.55rem;
    font-size: 10px;
    letter-spacing: 0.04em;
    overflow-x: auto;
    max-width: 74vw;
    scrollbar-width: none;
  }
  #top nav::-webkit-scrollbar { display: none; }
  .commit-chip { padding: 3px 6px; font-size: 10px; }

  #desk {
    position: fixed;
    inset: 48px 0 58px 0;
    width: 100vw;
    transform: translateX(-100%);
    transition: transform 0.35s var(--ease);
    z-index: 25;
  }
  body.explore-mode #desk { transform: translateX(0); }

  #stage { grid-column: 1; padding: 20px 18px 48px; width: 100%; }
  .prelude { grid-template-columns: minmax(0, 1fr); }
  .prelude-left, .prelude-right { min-width: 0; }
  .prelude-right { border-left: 0; border-top: 1px solid var(--hair); padding-left: 0; padding-top: 22px; }
  .tension-split { grid-template-columns: minmax(0, 1fr); }
  #thread { display: none !important; }
}

@media (prefers-reduced-motion: reduce) {
  body, #desk, .code-line, .d-node rect, .d-edge path { transition: none !important; }
}
`;
}

export function renderFolioJs(): string {
  const highlightModuleJs = renderBrowserHighlightModule();
  return `(() => {
  'use strict';

  const E = window.POLARIS_EDITION;
  if (!E) return;

  const $ = (q, root = document) => root.querySelector(q);
  const $$ = (q, root = document) => [...root.querySelectorAll(q)];

${highlightModuleJs}
  const esc = (s) => escapeHtml(String(s));
  const langOf = (file) => detectLanguage(String(file || ''));
  const ALLOWED_TONES = new Set(['default', 'ok', 'warn', 'muted', 'external']);
  const isSafeHref = (h) => typeof h === 'string' && h.length > 0 && h === h.trim() && !/^[a-zA-Z][a-zA-Z0-9+.-]*:|\\/\\/|[\\u0000-\\u001f\\u007f\\\\]/.test(h);

  let markerSeq = 0;
  let lastOverlayTrigger = null;
  let lastSymTrigger = null;
  let lastDrawerTrigger = null;

  const state = {
    index: 0,
    beat: 0,
    scenarioByScene: Object.create(null),
    seen: new Set([0]),
    file: null,
    activeLines: [1, 1],
    explore: false,
    focusedLens: true,
    preferredFocusedLens: true,
    checkAnswers: Object.create(null),
  };

  const totalViews = 1 + E.scenes.length;

  const refsByFile = Object.create(null);
  E.scenes.forEach((sc, idx) => {
    const viewIdx = idx + 1;
    if (!sc.anchor) return;
    (refsByFile[sc.anchor.file] ||= []).push({
      viewIdx,
      label: sc.label,
      lines: sc.anchor.lines,
    });
  });

  function formatProse(text) {
    const syms = E.symbols || {};
    return String(text)
      .split(/(\`[^\`]+\`)/g)
      .map((part) => {
        if (part.startsWith('\`') && part.endsWith('\`')) {
          const raw = part.slice(1, -1);
          const clean = raw.replace(/^[*&(]+|[()]+$/g, '');
          const segs = clean.split('.');
          const last = segs[segs.length - 1];
          const hit = Object.prototype.hasOwnProperty.call(syms, clean)
            ? clean
            : Object.prototype.hasOwnProperty.call(syms, last)
              ? last
              : null;
          if (hit) {
            return \`<button type="button" class="sym-trigger" data-sym="\${esc(hit)}">\${esc(raw)}</button>\`;
          }
          return \`<code>\${esc(raw)}</code>\`;
        }
        return esc(part)
          .replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>')
          .replace(/\\*([^*]+)\\*/g, '<em>$1</em>');
      })
      .join('');
  }

  function parseRef(ref) {
    const m = /^([^:]+):(\\d+)(?:-(\\d+))?$/.exec(String(ref || ''));
    if (!m) return null;
    const a = Number(m[2]);
    return { file: m[1], lines: [a, Number(m[3] || a)] };
  }

  // ── Chrome Init ──────────────────────────────────────────────────────

  function initChrome() {
    document.title = \`\${E.subject.name} · Polaris\`;
    $('#brand').textContent = E.subject.name;
    const tagPrefix = E.subject.tag ? \`\${E.subject.tag} · \` : '';
    $('#btn-provenance').textContent = \`\${tagPrefix}\${E.subject.commit.slice(0, 7)}\`;

    if (isSafeHref(E.collectionHref)) {
      const back = $('#back-home');
      back.href = E.collectionHref;
      back.hidden = false;
    }

    if (!E.map) $('#btn-map').hidden = true;
    if (!E.symbols || Object.keys(E.symbols).length === 0) $('#btn-glossary').hidden = true;
    if ((!E.tensions || E.tensions.length === 0) && (!E.unknowns || E.unknowns.length === 0)) {
      $('#btn-tensions').hidden = true;
    }

    const sel = $('#file-select');
    sel.innerHTML = Object.keys(E.sources)
      .sort()
      .map((f) => \`<option value="\${esc(f)}">\${esc(f)}</option>\`)
      .join('');
    sel.addEventListener('change', () => {
      state.focusedLens = false;
      state.preferredFocusedLens = false;
      renderCodeFile(sel.value, null, false, true);
    });

    $('#brand').addEventListener('click', () => goTo(0));
    $('#btn-map').addEventListener('click', openMapOverlay);
    $('#btn-glossary').addEventListener('click', openGlossaryOverlay);
    $('#btn-tensions').addEventListener('click', openTensionsOverlay);
    $('#btn-provenance').addEventListener('click', openProvenanceOverlay);
    $('#btn-explore').addEventListener('click', () => toggleExplore());
    $('#btn-expand').addEventListener('click', () => toggleExplore());
    $('#btn-lens').addEventListener('click', () => {
      state.focusedLens = !state.focusedLens;
      state.preferredFocusedLens = state.focusedLens;
      renderCodeFile(state.file, state.activeLines, true, true);
    });

    $('#overlay').addEventListener('click', (ev) => {
      if (ev.target === $('#overlay')) closeOverlay();
    });

    document.addEventListener('click', (ev) => {
      const target = ev.target && typeof ev.target.closest === 'function' ? ev.target : null;
      const symBtn = target ? target.closest('.sym-trigger') : null;
      if (symBtn) {
        openSymbolCard(symBtn.dataset.sym, symBtn);
        return;
      }
      if (!target || !target.closest('#symcard')) closeSymbolCard(false);
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (!$('#overlay').hidden) { closeOverlay(); return; }
        if (!$('#symcard').hidden) { closeSymbolCard(); return; }
        if (state.explore) { toggleExplore(false); return; }
      }
      if (!$('#overlay').hidden) {
        if (ev.key === 'Tab') trapModalTab(ev, $('#sheet'));
        return;
      }
      if (!$('#symcard').hidden) {
        if (ev.key === 'Tab') trapModalTab(ev, $('#symcard'));
        return;
      }
      if (ev.target && typeof ev.target.matches === 'function' && ev.target.matches('input, textarea, select')) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === 'ArrowRight' || ev.key === 'j') {
        if (state.index === 0 && state.beat < E.prelude.beats.length - 1) {
          state.beat++;
          updatePreludeBeat();
        } else if (state.index < totalViews - 1) {
          goTo(state.index + 1);
        }
      } else if (ev.key === 'ArrowLeft' || ev.key === 'k') {
        if (state.index === 0 && state.beat > 0) {
          state.beat--;
          updatePreludeBeat();
        } else if (state.index > 0) {
          goTo(state.index - 1);
        }
      } else if (ev.key === 'o' || ev.key === 'O') {
        if (state.index > 0) toggleExplore();
      }
    });

    window.addEventListener('resize', () => {
      syncDeskInert();
      requestAnimationFrame(drawThread);
    });
    $('#code-scroll').addEventListener('scroll', () => requestAnimationFrame(drawThread));
    $('#stage').addEventListener('scroll', () => requestAnimationFrame(drawThread));
  }

  function syncDeskInert() {
    const desk = $('#desk');
    const hiddenOnMobile = window.innerWidth <= 900 && !state.explore;
    const hiddenInPrelude = state.index === 0;
    const isHidden = hiddenInPrelude || hiddenOnMobile;
    if ('inert' in desk) desk.inert = isHidden;
    desk.setAttribute('aria-hidden', String(isHidden));
  }

  function trapModalTab(ev, container) {
    const focusables = $$('button:not([disabled]):not([hidden]), a[href], [tabindex]:not([tabindex="-1"])', container);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  }

  function toggleExplore(force) {
    if (state.index === 0 && (force === undefined || force === true)) goTo(1);
    const next = force !== undefined ? force : !state.explore;
    if (next === state.explore) return;
    state.explore = next;
    document.body.classList.toggle('explore-mode', state.explore);
    $('#btn-explore').textContent = state.explore ? 'Back to reading' : 'Explore file';
    $('#btn-expand').textContent = state.explore ? '← Back' : 'Expand';
    if (state.explore) {
      state.focusedLens = false;
      renderCodeFile(state.file, state.activeLines, true, true);
      syncDeskInert();
      if (window.innerWidth <= 900) {
        $('#btn-expand')?.focus();
      }
    } else {
      state.focusedLens = state.preferredFocusedLens;
      renderCodeFile(state.file, state.activeLines, true, true);
      syncDeskInert();
      if (lastDrawerTrigger && typeof lastDrawerTrigger.focus === 'function' && document.contains(lastDrawerTrigger)) {
        lastDrawerTrigger.focus();
      }
      lastDrawerTrigger = null;
      setTimeout(drawThread, 680);
    }
  }

  function jumpToSource(file, lines, opts = { revealOnMobile: true }) {
    const opener = document.activeElement;
    if (state.index === 0) goTo(1);
    renderCodeFile(file, lines, true, true);
    if (opts.revealOnMobile && window.innerWidth <= 900 && !state.explore) {
      lastDrawerTrigger = opener;
      toggleExplore(true);
    }
  }

  // ── Code Desk (with Focused Lens for long files + SEC-5 redaction) ───

  function renderCodeFile(file, activeLines, scrollToActive = true, instant = false) {
    const src = Object.prototype.hasOwnProperty.call(E.sources, file) ? E.sources[file] : null;
    if (!src) return;
    state.file = file;
    state.activeLines = activeLines;
    $('#file-select').value = file;
    $('#range-badge').textContent = activeLines
      ? (activeLines[0] === activeLines[1] ? \`L\${activeLines[0]}\` : \`L\${activeLines[0]}–\${activeLines[1]}\`)
      : \`\${src.lineCount} lines\`;

    const isLong = src.lineCount > 240 && Boolean(activeLines) && !state.explore;
    const lensBtn = $('#btn-lens');
    lensBtn.hidden = !isLong;
    lensBtn.textContent = state.focusedLens ? 'Focused' : 'Full file';
    lensBtn.classList.toggle('on', isLong && state.focusedLens);

    const fileRefs = refsByFile[file] || [];
    const startMap = new Map();
    const coveredLines = new Set();
    for (const r of fileRefs) {
      if (!startMap.has(r.lines[0])) startMap.set(r.lines[0], r);
      for (let ln = r.lines[0]; ln <= r.lines[1]; ln++) coveredLines.add(ln);
    }
    const redactedSet = new Set(src.redactedLines || []);

    const lang = langOf(file);
    const highlightedAll = highlightLines(src.lines, lang);
    const pad = 14;
    const useLens = isLong && state.focusedLens;
    const visStart = useLens ? Math.max(1, activeLines[0] - pad) : 1;
    const visEnd = useLens ? Math.min(src.lineCount, activeLines[1] + pad) : src.lineCount;

    const parts = [];
    if (visStart > 1) {
      parts.push(
        \`<button type="button" class="code-fold" data-unfold="1">··· \${visStart - 1} earlier lines hidden — click to show full \${esc(file)} ···</button>\`
      );
    }

    for (let ln = visStart; ln <= visEnd; ln++) {
      const text = src.lines[ln - 1] ?? '';
      const isRedacted = redactedSet.has(ln);
      const isActive = activeLines && ln >= activeLines[0] && ln <= activeLines[1];
      const isRef = !isActive && coveredLines.has(ln);
      const cls = isRedacted
        ? 'code-line redacted'
        : isActive
          ? 'code-line active'
          : isRef
            ? 'code-line referenced'
            : 'code-line';
      const jump = startMap.get(ln);
      const jumpHtml = jump
        ? \`<button type="button" class="scene-jump" data-jump="\${jump.viewIdx}">\${esc(jump.label)}</button>\`
        : '<span></span>';
      const renderedSrc = isRedacted ? esc(text) : (highlightedAll[ln - 1] ?? ' ');
      parts.push(
        \`<div class="\${cls}" data-ln="\${ln}"><span class="ln">\${ln}</span><span class="src">\${renderedSrc}</span>\${jumpHtml}</div>\`
      );
    }

    if (visEnd < src.lineCount) {
      parts.push(
        \`<button type="button" class="code-fold" data-unfold="1">··· \${src.lineCount - visEnd} later lines hidden — click to show full \${esc(file)} ···</button>\`
      );
    }

    const container = $('#code-lines');
    container.innerHTML = parts.join('');

    container.querySelectorAll('.scene-jump').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.explore) toggleExplore(false);
        goTo(Number(btn.dataset.jump));
      });
    });

    container.querySelectorAll('.code-fold').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.focusedLens = false;
        state.preferredFocusedLens = false;
        renderCodeFile(file, activeLines, true, true);
      });
    });

    if (scrollToActive && activeLines) {
      const target = container.querySelector(\`.code-line[data-ln="\${activeLines[0]}"]\`);
      if (target) {
        const scroller = $('#code-scroll');
        const desiredTop = Math.max(0, target.offsetTop - 92);
        scroller.scrollTo({ top: desiredTop, behavior: instant || useLens ? 'auto' : 'smooth' });
      }
    }
    requestAnimationFrame(drawThread);
    setTimeout(drawThread, 380);
  }

  function renderCallStack(items) {
    const stack = $('#stack');
    if (!Array.isArray(items) || !items.length) { stack.innerHTML = ''; return; }
    stack.innerHTML = items
      .map((item, idx) => {
        const isLast = idx === items.length - 1;
        const sep = idx > 0 ? '<span class="sep">→</span>' : '';
        return \`\${sep}<span class="crumb\${isLast ? ' current' : ''}">\${esc(item)}</span>\`;
      })
      .join('');
  }

  function renderCompare(compare) {
    const box = $('#compare-box');
    if (!compare) { box.hidden = true; return; }
    const src = Object.prototype.hasOwnProperty.call(E.sources, compare.file) ? E.sources[compare.file] : null;
    if (!src) { box.hidden = true; return; }
    const [a, b] = compare.lines;
    const snippet = src.lines
      .slice(a - 1, b)
      .map((l, i) => \`\${String(a + i).padStart(4, ' ')}  \${l}\`)
      .join('\\n');
    $('#compare-label').textContent = \`\${compare.label} · \${compare.file}:\${a}–\${b}\`;
    $('#compare-code').textContent = snippet;
    $('#compare-open').onclick = () => renderCodeFile(compare.file, [a, b], true, true);
    box.hidden = false;
  }

  // ── Vermilion Thread ─────────────────────────────────────────────────

  function drawThread() {
    const path = $('#thread-path');
    const c1 = $('#thread-start');
    const c2 = $('#thread-end');
    if (state.index === 0 || state.explore || window.innerWidth <= 900) {
      path.setAttribute('d', '');
      return;
    }
    const titleEl = $('#stage .scene-title');
    const activeLine = $('#code-lines .code-line.active');
    const deskRect = $('#desk').getBoundingClientRect();
    if (!titleEl || !activeLine || deskRect.width < 100) {
      path.setAttribute('d', '');
      return;
    }
    const lineRect = activeLine.getBoundingClientRect();
    const titleRect = titleEl.getBoundingClientRect();
    const scrollRect = $('#code-scroll').getBoundingClientRect();

    const y1 = Math.max(scrollRect.top + 8, Math.min(scrollRect.bottom - 8, lineRect.top + lineRect.height / 2));
    const x1 = deskRect.right - 2;
    const x2 = titleRect.left - 12;
    const y2 = titleRect.top + 18;
    const dx = Math.max(24, (x2 - x1) * 0.45);

    path.setAttribute('d', \`M \${x1} \${y1} C \${x1 + dx} \${y1}, \${x2 - dx} \${y2}, \${x2} \${y2}\`);
    c1.setAttribute('cx', x1);
    c1.setAttribute('cy', y1);
    c2.setAttribute('cx', x2);
    c2.setAttribute('cy', y2);
  }

  // ── Declarative Diagrams (flow | tree | state | sequence) ────────────

  function renderSequenceSvg(diagram, activeNodes, activeMessages) {
    const lanes = diagram.participants || [];
    const msgs = diagram.messages || [];
    const safeNodes = Array.isArray(activeNodes) ? activeNodes : [];
    const safeMsgs = Array.isArray(activeMessages) ? activeMessages : [];
    const hasNodeFilter = safeNodes.length > 0;
    const hasMsgFilter = safeMsgs.length > 0;
    const activeNodeSet = new Set(safeNodes);
    const activeSet = new Set(safeMsgs);
    const participantW = diagram.participantW || Math.max(
      110,
      ...lanes.map((p) => Math.ceil(Math.max(p.label.length * 7.8, (p.sub || '').length * 6.4)) + 28)
    );
    const padX = diagram.padX || (Math.ceil(participantW / 2) + 18);
    const lastId = lanes[lanes.length - 1]?.id;
    const rightExtra = Math.max(
      0,
      ...msgs.filter((m) => m.from === m.to && m.from === lastId).map((m) => 46 + Math.ceil(m.label.length * 6.8))
    );
    const colSpacing = diagram.colSpacing || (participantW + 24);
    const W = diagram.width || Math.max(540, padX * 2 + Math.max(1, lanes.length - 1) * colSpacing + rightExtra);
    const topY = 12;
    const boxH = 44;
    const stepY = 44;
    const H = topY + boxH + 28 + msgs.length * stepY + 14;
    const usableRight = W - padX - rightExtra;
    const span = lanes.length > 1 ? (usableRight - padX) / (lanes.length - 1) : 0;
    const xById = new Map();
    lanes.forEach((p, i) => xById.set(p.id, padX + i * span));
    const mid = 'seq-' + (++markerSeq);

    const laneW = Math.min(participantW, Math.max(104, span - 14));
    const lanesSvg = lanes
      .map((p) => {
        const cx = xById.get(p.id);
        const isAct = hasNodeFilter && activeNodeSet.has(p.id);
        const cls = \`seq-lane\${hasNodeFilter ? (isAct ? ' active' : ' dim') : ''}\`;
        return \`<g class="\${cls}" data-node-id="\${esc(p.id)}">
          <line x1="\${cx}" y1="\${topY + boxH}" x2="\${cx}" y2="\${H - 10}"/>
          <rect x="\${cx - laneW / 2}" y="\${topY}" width="\${laneW}" height="\${boxH}" rx="4"/>
          <text class="n-title" x="\${cx}" y="\${topY + (p.sub ? 18 : 26)}" text-anchor="middle">\${esc(p.label)}</text>
          \${p.sub ? \`<text class="n-sub" x="\${cx}" y="\${topY + 34}" text-anchor="middle">\${esc(p.sub)}</text>\` : ''}
        </g>\`;
      })
      .join('');

    const msgsSvg = msgs
      .map((m, idx) => {
        const x1 = xById.get(m.from);
        const x2 = xById.get(m.to);
        if (x1 === undefined || x2 === undefined) return '';
        const y = topY + boxH + 28 + idx * stepY;
        const isAct = hasMsgFilter && activeSet.has(m.id);
        const cls = \`seq-msg\${m.dashed ? ' dashed' : ''}\${hasMsgFilter ? (isAct ? ' active' : ' dim') : ''}\`;
        const marker = isAct ? \`url(#\${mid}-on)\` : \`url(#\${mid})\`;
        if (m.from === m.to) {
          const loopW = 34;
          return \`<g class="\${cls}" data-edge-id="\${esc(m.id)}">
            <path d="M \${x1} \${y - 8} H \${x1 + loopW} V \${y + 10} H \${x1 + 3}" marker-end="\${marker}"/>
            <text x="\${x1 + loopW + 6}" y="\${y + 4}" text-anchor="start">\${esc(m.label)}</text>
          </g>\`;
        }
        const dir = x2 > x1 ? 1 : -1;
        return \`<g class="\${cls}" data-edge-id="\${esc(m.id)}">
          <line x1="\${x1}" y1="\${y}" x2="\${x2 - dir * 5}" y2="\${y}" marker-end="\${marker}"/>
          <text x="\${(x1 + x2) / 2}" y="\${y - 6}" text-anchor="middle">\${esc(m.label)}</text>
        </g>\`;
      })
      .join('');

    const minW = W > 420 ? Math.round(W * 0.68) : 0;
    const styleAttr = minW > 0 ? \` style="min-width:\${minW}px"\` : '';
    return \`<svg viewBox="0 0 \${W} \${H}"\${styleAttr} role="img" aria-label="\${esc(diagram.caption)}">
      <defs>
        <marker id="\${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9 5L0 9z" fill="#8a8274"/></marker>
        <marker id="\${mid}-on" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9 5L0 9z" fill="#b32b16"/></marker>
      </defs>
      \${lanesSvg}
      \${msgsSvg}
    </svg>\`;
  }

  function renderDiagramSvg(diagram, activeNodes, activeEdges, clickableMap = false) {
    if (diagram.kind === 'sequence') {
      return renderSequenceSvg(diagram, activeNodes, activeEdges);
    }

    const safeNodes = Array.isArray(activeNodes) ? activeNodes : [];
    const safeEdges = Array.isArray(activeEdges) ? activeEdges : [];
    const hasFilter = safeNodes.length > 0 || safeEdges.length > 0;
    const nodeSet = new Set(safeNodes);
    const edgeSet = new Set(safeEdges);
    const markerId = 'arr-' + (++markerSeq);
    const isState = diagram.kind === 'state';

    const edgePaths = [];
    const edgeLabels = [];
    for (const e of diagram.edges) {
      if (!e.path) continue;
      const isActive = hasFilter && edgeSet.has(e.id);
      const cls = \`d-edge\${e.dashed ? ' dashed' : ''}\${hasFilter ? (isActive ? ' active' : ' dim') : ''}\`;
      const strokeMarker = isActive ? \`url(#\${markerId}-on)\` : \`url(#\${markerId})\`;
      edgePaths.push(\`<g class="\${cls}" data-edge-id="\${esc(e.id)}"><path d="\${esc(e.path)}" marker-end="\${strokeMarker}"/></g>\`);
      if (e.label) {
        const anchor = e.labelAnchor === 'start' || e.labelAnchor === 'end' ? e.labelAnchor : 'middle';
        edgeLabels.push(\`<g class="\${cls}"><text x="\${e.labelX}" y="\${e.labelY}" text-anchor="\${anchor}">\${esc(e.label)}</text></g>\`);
      }
    }

    const nodesSvg = diagram.nodes
      .map((n) => {
        const isActive = hasFilter && nodeSet.has(n.id);
        const dim = hasFilter && !isActive ? ' dim' : '';
        const tone = ALLOWED_TONES.has(n.tone) ? \` tone-\${n.tone}\` : '';
        const act = isActive ? ' active' : '';
        const isMapInteractive = clickableMap && Boolean(n.scene);
        const mapCls = isMapInteractive ? ' map-node' : '';
        const sceneAttr = isMapInteractive
          ? \` data-scene-key="\${esc(n.scene)}" tabindex="0" role="button" aria-label="Jump to \${esc(n.label)}"\`
          : '';
        const cx = n.x + n.w / 2;
        const ty = n.sub ? n.y + n.h / 2 - 4 : n.y + n.h / 2 + 4;
        const rx = isState ? Math.min(22, n.h / 2) : 4;
        return \`<g class="d-node\${mapCls}\${tone}\${act}\${dim}" data-node-id="\${esc(n.id)}"\${sceneAttr}>
          <rect x="\${n.x}" y="\${n.y}" width="\${n.w}" height="\${n.h}" rx="\${rx}"/>
          <text class="n-title" x="\${cx}" y="\${ty}" text-anchor="middle">\${esc(n.label)}</text>
          \${n.sub ? \`<text class="n-sub" x="\${cx}" y="\${ty + 15}" text-anchor="middle">\${esc(n.sub)}</text>\` : ''}
        </g>\`;
      })
      .join('');

    const vbStr = diagram.viewBox || '0 0 620 190';
    const vbParts = String(vbStr).trim().split(/\\s+/).map(Number);
    const vbW = Number.isFinite(vbParts[2]) ? vbParts[2] : 620;
    const minW = vbW > 420 ? Math.round(vbW * 0.65) : 0;
    const styleAttr = minW > 0 ? \` style="min-width:\${minW}px"\` : '';
    const svgRole = clickableMap ? 'group' : 'img';

    return \`<svg viewBox="\${esc(vbStr)}"\${styleAttr} role="\${svgRole}" aria-label="\${esc(diagram.caption)}">
      <defs>
        <marker id="\${markerId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9 5L0 9z" fill="#8a8274"/></marker>
        <marker id="\${markerId}-on" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9 5L0 9z" fill="#b32b16"/></marker>
      </defs>
      \${edgePaths.join('')}
      \${nodesSvg}
      \${edgeLabels.join('')}
    </svg>\`;
  }

  // ── Prelude Renderer ─────────────────────────────────────────────────

  function renderPrelude() {
    document.body.classList.add('prelude-mode');
    $('#where').textContent = 'Prelude';
    const beat = E.prelude.beats[state.beat];

    const factsHtml = (E.subject.facts || [])
      .map(
        (f) => \`<div class="fact"><dt>\${esc(f.label)}</dt><dd><span>\${esc(f.value)}</span><button type="button" class="fact-ref" data-ref="\${esc(f.ref)}">\${esc(f.ref)}</button></dd></div>\`
      )
      .join('');

    const tabsHtml = E.prelude.beats
      .map(
        (b, i) => \`<button type="button" role="tab" aria-selected="\${i === state.beat}" class="beat-tab\${i === state.beat ? ' active' : ''}" data-beat="\${i}">\${i + 1}. \${esc(b.tab || b.title)}</button>\`
      )
      .join('');

    const lang = normalizeLanguageAlias(E.subject.language || 'plain');
    const visualHtml = beat.diagram
      ? renderDiagramSvg(beat.diagram, beat.activeNodes, beat.activeEdges)
      : '';
    const kickerSuffix = E.subject.tag ? \` · \${E.subject.tag}\` : \` · \${E.subject.commit.slice(0, 7)}\`;

    $('#stage').innerHTML = \`
      <section class="prelude">
        <div class="prelude-left">
          <div class="prelude-kicker">\${esc(E.subject.name)}\${esc(kickerSuffix)}</div>
          <h1>\${esc(E.subject.shortName)}, explained</h1>
          <p class="prelude-tagline">\${esc(E.subject.tagline)}</p>
          <dl class="facts-strip">\${factsHtml}</dl>
          <div class="example-block">
            <pre>\${highlightLines(E.prelude.example.code.split('\\n'), lang).join('\\n')}</pre>
            <div class="example-cap">
              <span>\${esc(E.prelude.example.caption)}</span>
              <button type="button" class="fact-ref" data-ref="\${esc(E.prelude.example.ref)}">Open source</button>
            </div>
          </div>
          <button type="button" class="prelude-cta" id="start-walkthrough" title="Begin walkthrough (→ or j)">Begin walkthrough →</button>
        </div>
        <div class="prelude-right">
          <div class="beat-tabs" role="tablist" aria-label="Prelude overview">\${tabsHtml}</div>
          <h2 class="beat-title" id="beat-title">\${esc(beat.title)}</h2>
          <p class="beat-text" id="beat-text">\${esc(beat.text)}</p>
          <div id="beat-visual-slot">\${visualHtml ? \`<div class="prelude-svg-wrap"><div class="diagram-svg-slot">\${visualHtml}</div></div>\` : ''}</div>
          <div class="beat-nav">
            <button type="button" id="beat-prev" title="Previous beat (← or k)" \${state.beat === 0 ? 'disabled' : ''}>← Previous beat</button>
            <button type="button" id="beat-next" title="Next beat (→ or j)">\${state.beat === E.prelude.beats.length - 1 ? 'Enter walkthrough →' : 'Next beat →'}</button>
          </div>
        </div>
      </section>
    \`;

    $('#start-walkthrough').addEventListener('click', () => goTo(1));
    $('#beat-prev').addEventListener('click', () => {
      if (state.beat > 0) { state.beat--; updatePreludeBeat(); }
    });
    $('#beat-next').addEventListener('click', () => {
      if (state.beat < E.prelude.beats.length - 1) { state.beat++; updatePreludeBeat(); }
      else goTo(1);
    });
    $$('.beat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.beat = Number(btn.dataset.beat);
        updatePreludeBeat();
      });
    });
    $$('.fact-ref').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parsed = parseRef(btn.dataset.ref);
        if (!parsed) return;
        jumpToSource(parsed.file, parsed.lines, { revealOnMobile: true });
      });
    });
    syncDeskInert();
  }

  function updatePreludeBeat() {
    const beat = E.prelude.beats[state.beat];
    if (!beat) return;
    $$('.beat-tab').forEach((btn) => {
      const active = Number(btn.dataset.beat) === state.beat;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    const titleEl = $('#beat-title');
    if (titleEl) titleEl.textContent = beat.title;
    const textEl = $('#beat-text');
    if (textEl) textEl.textContent = beat.text;
    const visSlot = $('#beat-visual-slot');
    if (visSlot) {
      const visualHtml = beat.diagram ? renderDiagramSvg(beat.diagram, beat.activeNodes, beat.activeEdges) : '';
      visSlot.innerHTML = visualHtml ? \`<div class="prelude-svg-wrap"><div class="diagram-svg-slot">\${visualHtml}</div></div>\` : '';
    }
    const prevBtn = $('#beat-prev');
    if (prevBtn) prevBtn.disabled = state.beat === 0;
    const nextBtn = $('#beat-next');
    if (nextBtn) nextBtn.textContent = state.beat === E.prelude.beats.length - 1 ? 'Enter walkthrough →' : 'Next beat →';
  }

  // ── Scene Renderer (in-place Scenario & Self-Check updates) ──────────

  function renderScenarioStateHtml(activeScenario) {
    if (!activeScenario) return '';
    const pt = activeScenario.predicateTrace;
    const bv = E.disclosure && E.disclosure.branchVerification ? E.disclosure.branchVerification : null;
    const bvBadge = bv ? \` <span style="opacity:0.75">[\${esc(bv.status)}]</span>\` : '';
    const traceHtml = pt
      ? \`<div class="trace-line">
          <span>Gate: <code>\${pt.negated ? '!' : ''}\${esc(pt.predicate)}</code>\${bvBadge}</span>
          <button type="button" class="aside-jump" data-file="\${esc(pt.guardAnchor.file)}" data-a="\${pt.guardAnchor.lines[0]}" data-b="\${pt.guardAnchor.lines[1]}">guard \${esc(pt.guardAnchor.file)}:\${pt.guardAnchor.lines[0]}–\${pt.guardAnchor.lines[1]}</button>
          <button type="button" class="aside-jump" data-file="\${esc(pt.actionAnchor.file)}" data-a="\${pt.actionAnchor.lines[0]}" data-b="\${pt.actionAnchor.lines[1]}">action \${esc(pt.actionAnchor.file)}:\${pt.actionAnchor.lines[0]}–\${pt.actionAnchor.lines[1]}</button>
        </div>\`
      : '';
    return \`<div class="state-strip">
      <div class="state-kv">\${Object.entries(activeScenario.state)
        .map(([k, v]) => \`<div class="state-item"><span class="k">\${esc(k)}</span><span class="v">\${esc(v)}</span></div>\`)
        .join('')}</div>
      <p class="state-note">\${esc(activeScenario.note)}</p>
      \${traceHtml}
    </div>\`;
  }

  function renderCheckResultHtml(chk, picked) {
    if (!picked) return '';
    const chosen = chk.choices.find((ch) => ch.id === picked);
    const isCorrect = Boolean(chosen && chosen.correct === true);
    const badge = isCorrect
      ? '<span class="check-badge ok">✓ Correct</span>'
      : '<span class="check-badge wrong">✕ Incorrect</span>';
    return \`<div class="check-result">
      <p>\${badge}\${esc(chk.explanation)}</p>
      <button type="button" class="aside-jump" data-file="\${esc(chk.anchor.file)}" data-a="\${chk.anchor.lines[0]}" data-b="\${chk.anchor.lines[1]}">Show deciding lines (\${esc(chk.anchor.file)}:\${chk.anchor.lines[0]}–\${chk.anchor.lines[1]})</button>
    </div>\`;
  }

  function bindAsideJumps(root) {
    $$('.aside-jump', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        jumpToSource(btn.dataset.file, [Number(btn.dataset.a), Number(btn.dataset.b)], { revealOnMobile: true });
      });
    });
  }

  function checksForScene(sc) {
    if (!E.checks || E.checks.length === 0) return [];
    const checkScenes = E.scenes.filter((s) => s.isCheckScene === true);
    // When exactly one summary check scene is declared, collect all checks there so every check renders once.
    // Otherwise render each check directly on its own referenced chk.scene (never dropping any check).
    if (checkScenes.length === 1) {
      return sc.isCheckScene === true ? E.checks : [];
    }
    return E.checks.filter((c) => c.scene === sc.key);
  }

  function renderScene(sceneIdx, anchorOverride = null) {
    document.body.classList.remove('prelude-mode');
    const sc = E.scenes[sceneIdx];
    $('#where').textContent = sc.location;

    const scenarios = sc.scenarios || [];
    const activeScenarioId = state.scenarioByScene[sc.key] || (scenarios[0] ? scenarios[0].id : null);
    const activeScenario = scenarios.find((s) => s.id === activeScenarioId) || null;
    const activeAnchor = anchorOverride || (activeScenario && activeScenario.anchor) || sc.anchor;

    renderCallStack(sc.callStack);
    renderCodeFile(activeAnchor.file, activeAnchor.lines, true, Boolean(anchorOverride));
    renderCompare(sc.compare);

    const anchorText = \`\${activeAnchor.file}:\${activeAnchor.lines[0]}–\${activeAnchor.lines[1]}\`;
    const proseHtml = sc.prose.map((p) => \`<p>\${formatProse(p)}</p>\`).join('');

    let diagramHtml = '';
    if (sc.diagram || scenarios.length > 0) {
      const pillsHtml = scenarios.length
        ? \`<div class="scenario-bar" role="group" aria-label="Trace scenarios">\${scenarios
            .map(
              (s) =>
                \`<button type="button" class="scenario-pill\${s.id === activeScenarioId ? ' active' : ''}" aria-pressed="\${s.id === activeScenarioId}" data-scenario="\${esc(s.id)}">\${esc(s.label)}</button>\`
            )
            .join('')}</div>\`
        : '';

      const svgSlotHtml = sc.diagram
        ? \`<div class="diagram-svg-slot" id="scene-diagram-svg">\${renderDiagramSvg(sc.diagram, activeScenario?.activeNodes, activeScenario?.activeEdges)}</div>\`
        : '';

      diagramHtml = \`<section class="diagram-block">
        \${pillsHtml}
        <div class="diagram-frame">
          \${svgSlotHtml}
          <div id="scene-state-slot">\${renderScenarioStateHtml(activeScenario)}</div>
        </div>
        \${sc.diagram ? \`<div class="diagram-caption">\${esc(sc.diagram.caption)}</div>\` : ''}
      </section>\`;
    }

    const asidesHtml = (sc.asides || []).length
      ? \`<div class="asides">\${sc.asides
          .map(
            (a, i) => \`<div class="aside-item">
              <button type="button" class="aside-toggle" aria-expanded="false" data-aside="\${i}">
                <span class="plus">+</span><span>\${esc(a.ask)}</span>
              </button>
              <div class="aside-body" hidden>
                <p>\${formatProse(a.answer)}</p>
                \${a.anchor ? \`<button type="button" class="aside-jump" data-file="\${esc(a.anchor.file)}" data-a="\${a.anchor.lines[0]}" data-b="\${a.anchor.lines[1]}">Show \${esc(a.anchor.file)}:\${a.anchor.lines[0]}–\${a.anchor.lines[1]}</button>\` : ''}
              </div>
            </div>\`
          )
          .join('')}</div>\`
      : '';

    const sceneChecks = checksForScene(sc);
    let checksHtml = '';
    if (sceneChecks.length > 0) {
      checksHtml = \`<div class="checks-list">\${sceneChecks
        .map((chk) => {
          const picked = state.checkAnswers[chk.id];
          const choicesHtml = chk.choices
            .map((ch) => {
              let cls = 'check-choice';
              if (picked) {
                if (ch.correct === true) cls += ' picked-right';
                else if (picked === ch.id) cls += ' picked-wrong';
              }
              return \`<button type="button" class="\${cls}" aria-pressed="\${picked === ch.id}" data-chk="\${esc(chk.id)}" data-choice="\${esc(ch.id)}">\${esc(ch.label)}</button>\`;
            })
            .join('');
          return \`<article class="check-card" data-check-id="\${esc(chk.id)}">
            <p class="check-prompt">\${esc(chk.prompt)}</p>
            <div class="check-choices">\${choicesHtml}</div>
            <div class="check-result-slot" aria-live="polite">\${renderCheckResultHtml(chk, picked)}</div>
          </article>\`;
        })
        .join('')}</div>\`;
    }

    const margRows = [];
    if (sc.tensionRef && E.tensions) {
      const t = E.tensions.find((x) => x.id === sc.tensionRef);
      if (t) {
        margRows.push(
          \`<div class="marginalia-row"><span class="marginalia-tag tension">Tension</span><span>\${esc(t.title)} · <button type="button" class="marginalia-link" id="open-tension">Inspect split</button></span></div>\`
        );
      }
    }
    if (sc.unknown) {
      margRows.push(
        \`<div class="marginalia-row"><span class="marginalia-tag">Unknown</span><span>\${esc(sc.unknown)}</span></div>\`
      );
    }
    const margHtml = margRows.length ? \`<div class="marginalia">\${margRows.join('')}</div>\` : '';

    const prevLabel = sceneIdx === 0 ? '← Prelude' : \`← \${E.scenes[sceneIdx - 1].label}\`;
    const nextLabel = sceneIdx < E.scenes.length - 1 ? \`\${E.scenes[sceneIdx + 1].label} →\` : 'End of reading';

    $('#stage').innerHTML = \`
      <article class="scene-wrap">
        <div class="scene-kicker">
          <span>\${esc(sc.location)}</span>
          <button type="button" class="anchor-link" id="focus-anchor">\${esc(anchorText)}</button>
        </div>
        <h1 class="scene-title">\${esc(sc.title)}</h1>
        <div class="scene-prose">\${proseHtml}</div>
        \${diagramHtml}
        \${checksHtml}
        \${asidesHtml}
        \${margHtml}
        <nav class="scene-nav" aria-label="Scene navigation">
          <button type="button" id="nav-prev" title="Previous scene (← or k)">\${esc(prevLabel)}</button>
          <button type="button" id="nav-next" title="Next scene (→ or j)" \${sceneIdx >= E.scenes.length - 1 ? 'disabled' : ''}>\${esc(nextLabel)}</button>
        </nav>
      </article>
    \`;

    $('#stage').scrollTop = 0;

    let currentAnchor = activeAnchor;
    $('#focus-anchor').addEventListener('click', () => {
      jumpToSource(currentAnchor.file, currentAnchor.lines, { revealOnMobile: true });
    });

    // Update scenarios in-place so scrollTop, open asides, and keyboard focus stay intact.
    $$('.scenario-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.dataset.scenario;
        const nextScenario = scenarios.find((s) => s.id === nextId) || null;
        if (!nextScenario) return;
        state.scenarioByScene[sc.key] = nextId;
        $$('.scenario-pill').forEach((p) => {
          const isAct = p.dataset.scenario === nextId;
          p.classList.toggle('active', isAct);
          p.setAttribute('aria-pressed', String(isAct));
        });
        if (sc.diagram) {
          const svgSlot = $('#scene-diagram-svg');
          if (svgSlot) {
            svgSlot.innerHTML = renderDiagramSvg(sc.diagram, nextScenario.activeNodes, nextScenario.activeEdges);
          }
        }
        const stateSlot = $('#scene-state-slot');
        if (stateSlot) {
          stateSlot.innerHTML = renderScenarioStateHtml(nextScenario);
          bindAsideJumps(stateSlot);
        }
        currentAnchor = nextScenario.anchor || sc.anchor;
        $('#focus-anchor').textContent = \`\${currentAnchor.file}:\${currentAnchor.lines[0]}–\${currentAnchor.lines[1]}\`;
        renderCodeFile(currentAnchor.file, currentAnchor.lines, true, false);
      });
    });

    $$('.aside-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const body = btn.nextElementSibling;
        const open = !body.hidden;
        body.hidden = open;
        btn.setAttribute('aria-expanded', String(!open));
        btn.querySelector('.plus').textContent = open ? '+' : '−';
        requestAnimationFrame(drawThread);
      });
    });

    bindAsideJumps($('#stage'));

    // Update self-check answers in-place so scrollTop, open asides, and keyboard focus stay intact.
    $$('.check-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chkId = btn.dataset.chk;
        const choiceId = btn.dataset.choice;
        state.checkAnswers[chkId] = choiceId;
        const chk = (E.checks || []).find((c) => c.id === chkId);
        if (!chk) return;
        const card = btn.closest('.check-card');
        if (card) {
          $$('.check-choice', card).forEach((b) => {
            const ch = chk.choices.find((c) => c.id === b.dataset.choice);
            b.classList.toggle('picked-right', Boolean(ch && ch.correct === true));
            b.classList.toggle('picked-wrong', b.dataset.choice === choiceId && !(ch && ch.correct === true));
            b.setAttribute('aria-pressed', String(b.dataset.choice === choiceId));
          });
          const slot = $('.check-result-slot', card);
          if (slot) {
            slot.innerHTML = renderCheckResultHtml(chk, choiceId);
            bindAsideJumps(slot);
          }
        }
        currentAnchor = chk.anchor;
        $('#focus-anchor').textContent = \`\${currentAnchor.file}:\${currentAnchor.lines[0]}–\${currentAnchor.lines[1]}\`;
        renderCodeFile(chk.anchor.file, chk.anchor.lines, true, true);
      });
    });

    const tensionBtn = $('#open-tension');
    if (tensionBtn) tensionBtn.addEventListener('click', openTensionsOverlay);

    $('#nav-prev').addEventListener('click', () => goTo(state.index - 1));
    $('#nav-next').addEventListener('click', () => {
      if (state.index < totalViews - 1) goTo(state.index + 1);
    });

    syncDeskInert();
    setTimeout(drawThread, 680);
    requestAnimationFrame(drawThread);
  }

  // ── Spine Progress Bar ───────────────────────────────────────────────

  function renderSpine() {
    const spine = $('#spine');
    const groups = E.groups;
    const html = groups
      .map((g, gi) => {
        const start = g.start;
        const end = gi < groups.length - 1 ? groups[gi + 1].start - 1 : totalViews - 1;
        const isCurrentGroup = state.index >= start && state.index <= end;
        const segs = [];
        for (let i = start; i <= end; i++) {
          const label = i === 0 ? 'Prelude' : E.scenes[i - 1].label;
          const takeaway = i === 0 ? E.subject.tagline : E.scenes[i - 1].takeaway;
          const isCur = i === state.index;
          const cls = isCur ? 'spine-seg current' : state.seen.has(i) ? 'spine-seg seen' : 'spine-seg';
          segs.push(
            \`<button type="button" class="\${cls}"\${isCur ? ' aria-current="step"' : ''} data-go="\${i}" data-label="\${esc(label)}" data-takeaway="\${esc(takeaway)}" aria-label="\${esc(label)}"><span class="spine-bar"></span></button>\`
          );
        }
        return \`<div class="spine-group\${isCurrentGroup ? ' active-group' : ''}">
          <span class="spine-group-label">\${esc(g.label)}</span>
          <div class="spine-bars">\${segs.join('')}</div>
        </div>\`;
      })
      .join('');
    spine.innerHTML = html;

    const tip = $('#tip');
    const showTip = (seg) => {
      tip.innerHTML = \`<strong>\${esc(seg.dataset.label)}</strong>\${esc(seg.dataset.takeaway)}\`;
      tip.hidden = false;
      const r = seg.getBoundingClientRect();
      const tw = tip.offsetWidth;
      const left = Math.max(12, Math.min(window.innerWidth - tw - 12, r.left + r.width / 2 - tw / 2));
      tip.style.left = left + 'px';
      tip.style.top = (r.top - tip.offsetHeight - 6) + 'px';
    };
    const hideTip = () => { tip.hidden = true; };
    $$('.spine-seg', spine).forEach((seg) => {
      seg.addEventListener('click', () => {
        if (state.explore) toggleExplore(false);
        goTo(Number(seg.dataset.go));
      });
      seg.addEventListener('mouseenter', () => showTip(seg));
      seg.addEventListener('mouseleave', hideTip);
      seg.addEventListener('focus', () => showTip(seg));
      seg.addEventListener('blur', hideTip);
    });
  }

  // ── Symbol Card ──────────────────────────────────────────────────────

  function openSymbolCard(name, triggerEl) {
    const info = E.symbols && Object.prototype.hasOwnProperty.call(E.symbols, name) ? E.symbols[name] : null;
    if (!info) return;
    lastSymTrigger = triggerEl;
    const card = $('#symcard');
    card.innerHTML = \`
      <div class="symcard-head">
        <span class="symcard-name" id="sym-title">\${esc(name)}</span>
        <span class="symcard-kind">\${esc(info.kind)}</span>
      </div>
      <div>\${esc(info.summary)}</div>
      <div class="symcard-foot">
        <button type="button" class="anchor-link" id="sym-jump">\${esc(info.ref)}</button>
        <button type="button" class="sheet-close" id="sym-close">Close</button>
      </div>
    \`;
    card.hidden = false;
    const r = triggerEl.getBoundingClientRect();
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const left = Math.max(12, Math.min(window.innerWidth - cw - 12, r.left));
    const top = r.bottom + ch + 14 < window.innerHeight ? r.bottom + 8 : Math.max(54, r.top - ch - 8);
    card.style.left = left + 'px';
    card.style.top = top + 'px';

    $('#sym-close').addEventListener('click', () => closeSymbolCard(true));
    $('#sym-jump').addEventListener('click', () => {
      const parsed = parseRef(info.ref);
      closeSymbolCard(false);
      if (parsed) jumpToSource(parsed.file, parsed.lines, { revealOnMobile: true });
    });
    $('#sym-jump').focus();
  }

  function closeSymbolCard(restoreFocus = true) {
    const card = $('#symcard');
    if (card.hidden) return;
    card.hidden = true;
    if (restoreFocus && lastSymTrigger && typeof lastSymTrigger.focus === 'function') {
      lastSymTrigger.focus();
    }
    lastSymTrigger = null;
  }

  // ── Overlays ─────────────────────────────────────────────────────────

  function showOverlay(title, bodyHtml) {
    lastOverlayTrigger = document.activeElement;
    $('#sheet').innerHTML = \`
      <div class="sheet-head">
        <h2 id="sheet-title">\${esc(title)}</h2>
        <button type="button" class="sheet-close" id="sheet-close">Close</button>
      </div>
      \${bodyHtml}
    \`;
    $('#overlay').hidden = false;
    $('#sheet-close').addEventListener('click', () => closeOverlay(true));
    $('#sheet-close').focus();
  }

  function closeOverlay(restoreFocus = true) {
    const ov = $('#overlay');
    if (ov.hidden) return;
    ov.hidden = true;
    if (restoreFocus && lastOverlayTrigger && typeof lastOverlayTrigger.focus === 'function') {
      lastOverlayTrigger.focus();
    }
    lastOverlayTrigger = null;
  }

  function openMapOverlay() {
    if (!E.map) return;
    const m = E.map;
    const hasSceneLinks = (m.nodes || []).some((n) => Boolean(n.scene));
    const mapHint = hasSceneLinks ? ' — click or press Enter on any linked module to jump to its scene.' : '';
    showOverlay(
      'Module Map',
      \`<div class="diagram-frame">
        <div class="diagram-svg-slot">\${renderDiagramSvg({ ...m, kind: 'flow' }, [], [], true)}</div>
      </div>
      <p class="diagram-caption">\${esc(m.caption)}\${mapHint}</p>\`
    );

    const activateNode = (g) => {
      const idx = E.scenes.findIndex((s) => s.key === g.dataset.sceneKey);
      closeOverlay(false);
      if (idx >= 0) goTo(idx + 1);
    };
    $$('.map-node', $('#sheet')).forEach((g) => {
      g.addEventListener('click', () => activateNode(g));
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activateNode(g);
        }
      });
    });
  }

  function openGlossaryOverlay() {
    const items = Object.entries(E.symbols || {})
      .map(
        ([name, info]) => \`<div class="glossary-item">
          <div class="symcard-head">
            <span class="symcard-name">\${esc(name)}</span>
            <span class="symcard-kind">\${esc(info.kind)}</span>
          </div>
          <p style="margin:0 0 8px;font-size:0.9rem;color:var(--ink-soft)">\${esc(info.summary)}</p>
          <button type="button" class="anchor-link gloss-ref" data-ref="\${esc(info.ref)}">\${esc(info.ref)}</button>
        </div>\`
      )
      .join('');
    showOverlay('Glossary', \`<div class="glossary-list">\${items}</div>\`);
    $$('.gloss-ref', $('#sheet')).forEach((btn) => {
      btn.addEventListener('click', () => {
        const parsed = parseRef(btn.dataset.ref);
        closeOverlay(false);
        if (parsed) jumpToSource(parsed.file, parsed.lines, { revealOnMobile: true });
      });
    });
  }

  function openTensionsOverlay() {
    const tensions = (E.tensions || [])
      .map(
        (t) => \`<article class="tension-card">
          <h3>\${esc(t.title)}</h3>
          <div class="tension-split">
            <div class="tension-col">
              <h4>Declared (\${esc(t.declared.file)}:\${t.declared.lines[0]}–\${t.declared.lines[1]})</h4>
              <div>\${esc(t.declared.text)}</div>
            </div>
            <div class="tension-col">
              <h4>Observed code (\${esc(t.reality.file)}:\${t.reality.lines[0]}–\${t.reality.lines[1]})</h4>
              <div>\${esc(t.reality.text)}</div>
            </div>
          </div>
          <button type="button" class="anchor-link tension-jump" data-scene-key="\${esc(t.scene)}">Jump to scene</button>
        </article>\`
      )
      .join('');

    const unknowns = (E.unknowns || [])
      .map(
        (u) => \`<li style="margin-bottom:8px"><strong>\${esc(u.text)}</strong> — <span style="color:var(--muted)">\${esc(u.reason)}</span></li>\`
      )
      .join('');

    showOverlay(
      'Tensions & Unknowns',
      \`\${tensions}
       \${unknowns ? \`<h3 style="margin:22px 0 10px;font:400 1.2rem/1.2 var(--serif);border-top:1px solid var(--hair);padding-top:14px">Explicitly Unknown</h3>
       <ul style="margin:0;padding-left:18px;font-size:0.94rem">\${unknowns}</ul>\` : ''}\`
    );

    $$('.tension-jump', $('#sheet')).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = E.scenes.findIndex((s) => s.key === btn.dataset.sceneKey);
        closeOverlay(false);
        if (idx >= 0) goTo(idx + 1);
      });
    });
  }

  function openProvenanceOverlay() {
    const rows = Object.entries(E.sources)
      .sort()
      .map(
        ([f, s]) => \`<tr><td>\${esc(f)}</td><td>\${s.lineCount}</td><td>\${s.redactedLines && s.redactedLines.length ? s.redactedLines.length + ' redacted' : 'clean'}</td><td>\${esc(s.sha256.slice(0, 16))}…</td></tr>\`
      )
      .join('');
    const disc = E.disclosure;
    const unscreenedLabel = disc
      ? (disc.authorReadUnscreenedTrackedFiles === true ? 'yes' : disc.authorReadUnscreenedTrackedFiles === false ? 'no' : 'unknown')
      : 'unknown';
    const bv = disc && disc.branchVerification ? disc.branchVerification : null;
    const bvPart = bv
      ? \` · Branch check: \${esc(bv.status)} (\${bv.tracesVerified}/\${bv.scenariosChecked + bv.checksTotal} verified)\`
      : '';
    const discHtml = disc
      ? \`<div class="prov-disclosure">
          <strong>Screening &amp; Read Disclosure</strong>
          <div>\${esc(disc.statement)}</div>
          <div style="margin-top:4px;font:11px/1.4 var(--mono);color:var(--muted)">Unscreened author reads: \${unscreenedLabel} · Withheld files: \${disc.withheldFiles} · Span-redacted files: \${disc.redactedSpanFiles}\${disc.provider ? ' · Provider: ' + esc(disc.provider) : ''}\${disc.policyId ? ' · Policy: ' + esc(disc.policyId) + (disc.policySha256 ? ' (' + esc(disc.policySha256.slice(0, 12)) + ')' : '') : ''}\${bvPart}</div>
        </div>\`
      : '';
    showOverlay(
      'Pinned Source & Provenance',
      \`<p style="margin:0 0 6px"><strong>\${esc(E.subject.name)}</strong>\${E.subject.tag ? ' (' + esc(E.subject.tag) + ')' : ''}</p>
       <p style="margin:0 0 12px;font:12px/1.4 var(--mono);color:var(--muted)">commit \${esc(E.subject.commit)}</p>
       \${E.subject.scope ? \`<p style="margin:0 0 14px;font-size:0.92rem;color:var(--ink-soft)">Scope: \${esc(E.subject.scope)}</p>\` : ''}
       \${discHtml}
       <table class="prov-table">
         <thead><tr><th>Pinned file</th><th>Lines</th><th>Screening</th><th>SHA-256</th></tr></thead>
         <tbody>\${rows}</tbody>
       </table>\`
    );
  }

  // ── Navigation ───────────────────────────────────────────────────────

  function goTo(idx) {
    state.index = Math.max(0, Math.min(totalViews - 1, idx));
    state.seen.add(state.index);
    closeSymbolCard();
    if (state.index === 0) {
      if (state.explore) toggleExplore(false);
      renderPrelude();
    } else {
      renderScene(state.index - 1);
    }
    renderSpine();
  }

  initChrome();
  goTo(0);
})();
`;
}
