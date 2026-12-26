import { DEFAULT_EFFORT_HOURS, deriveDayAxis } from './delta.js';
import { buildDependencyIndex } from './graph.js';
import { resolveBets } from './overlay.js';
import type { EditorialOverlay, TrajectorySnapshot } from './types.js';

export interface RenderOptions {
  overlay?: EditorialOverlay;
  /** When true, enables same-origin POST/GET /feedback in the browser UI. Default false (offline static HTML). */
  enableFeedback?: boolean;
  /** Max trailing days shown in the Work mix heat map. Default 16. */
  maxDays?: number;
  /**
   * Omit large prose bodies (description, acceptance_criteria, design, notes, close_reason) from
   * closed items older than this many days in the embedded HTML payload (snapshot.json remains lossless).
   * Preserves `null` (withheld) markers and marks compacted items explicitly.
   * Defaults to 30 when items.length > 1000, or 0 (disabled) otherwise.
   */
  compactClosedDays?: number;
}

function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Pure, standalone, zero-network HTML renderer for Trajectory.
 * Carries the polished th-design 4-tab UI (#bets, #mix, #gates, #changes, #work/<id>)
 * with zero legacy snapshot dependencies and zero hardcoded repository names/IDs.
 */
export function renderTrajectoryHtml(snapshot: TrajectorySnapshot, options?: RenderOptions): string {
  const overlay = options?.overlay;
  const enableFeedback = options?.enableFeedback === true;
  const maxDays = options?.maxDays ?? 16;
  const compactClosedDays = options?.compactClosedDays ?? (snapshot.items.length > 1000 ? 30 : 0);

  const index = buildDependencyIndex(snapshot.items);
  const bets = resolveBets(snapshot.items, index, overlay);
  const days = deriveDayAxis(snapshot.items, snapshot.at, maxDays);

  let renderedDetails = snapshot.details;
  let compactedClosedCount = 0;
  if (compactClosedDays > 0) {
    const cutoffMs = Date.parse(snapshot.at) - compactClosedDays * 86_400_000;
    const nextDetails: Record<string, typeof snapshot.details[string] & { compacted?: boolean }> = {};
    for (const item of snapshot.items) {
      const det = snapshot.details[item.id];
      if (!det) continue;
      const closedMs = item.closed ? Date.parse(item.closed) : NaN;
      if (item.closed && Number.isFinite(closedMs) && closedMs < cutoffMs) {
        compactedClosedCount++;
        const withheldComments = det.comments.filter((c) => c.actor === null || c.text === null);
        const withheldEvents = det.events.filter((e) => e.actor === null || e.from === null || e.to === null || e.type === 'withheld');
        nextDetails[item.id] = {
          description: det.description === null ? null : undefined,
          acceptance_criteria: det.acceptance_criteria === null ? null : undefined,
          design: det.design === null ? null : undefined,
          notes: det.notes === null ? null : undefined,
          close_reason: det.close_reason === null ? null : undefined,
          assignee: det.assignee,
          created_by: det.created_by,
          started: det.started,
          labels: det.labels,
          comments: withheldComments,
          events: withheldEvents,
          compacted: true,
        };
      } else {
        nextDetails[item.id] = det;
      }
    }
    renderedDetails = nextDetails;
  }

  const hasPrs = snapshot.items.some((t) => t.kind === 'pr');
  const defaultHours = hasPrs ? { ...DEFAULT_EFFORT_HOURS, pr: 2 } : DEFAULT_EFFORT_HOURS;

  const projectName = overlay?.projectName?.trim() || snapshot.project.name;
  const safeRepoUrl = snapshot.project.repoUrl && /^https?:\/\//i.test(snapshot.project.repoUrl) ? snapshot.project.repoUrl : undefined;
  const payload = {
    project: { ...snapshot.project, name: projectName, ...(safeRepoUrl ? { repoUrl: safeRepoUrl } : { repoUrl: undefined }) },
    sha: snapshot.sha,
    at: snapshot.at,
    previous: snapshot.previous ?? null,
    priorHead: snapshot.priorHead ?? null,
    digest: snapshot.digest ?? null,
    areas: snapshot.areas,
    areaSource: snapshot.areaSource,
    items: snapshot.items,
    details: renderedDetails,
    gitrefs: snapshot.gitrefs,
    recentCommits: snapshot.recentCommits ?? [],
    lost: snapshot.lost,
    coverage: snapshot.coverage,
    bets,
    guidance: overlay?.guidance ?? {},
    capability: overlay?.capability ?? null,
    syntheticUsage: overlay?.syntheticUsage ?? null,
    days,
    enableFeedback,
    cycleCount: index.cycleCount,
    compactClosedDays,
    compactedClosedCount,
    defaultHours,
  };

  const csp = enableFeedback
    ? "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'"
    : "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";

  const title = `Trajectory · ${escapeHtml(projectName)}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<style>${TRAJECTORY_CSS}</style>
</head>
<body>
<div id="app"></div>
<dialog id="modal" aria-label="Evidence and details"></dialog>
<script id="trajectory-data" type="application/json">${escapeJsonForScript(payload)}</script>
<script>${TRAJECTORY_CLIENT_JS}</script>
</body>
</html>
`;
}

const TRAJECTORY_CSS = `
:root{color-scheme:light;--ink:#182c30;--sub:#566a6f;--hair:#dae2df;--edge:#7c918b;--teal:#007966;--pale:#e1f4ed;--sand:#f6f7f4;--surface:#fff;--soft:#f4f7f6;--rust:#a84b1e;--blue:#4942aa;--lav:#efeefe;--amber:#faf0de;--warn-bg:#fff3e4;--warn-ink:#8d3c14;--warn-border:#c77b4c;--heat-peak:#00614f;--heat-base:#fff;--heat-high:#fff;--heat-low:#0d2520;--night-bg:#193a3a;--night-ink:#fcfffa;--night-sub:#c2dbd7;--night-act:#94e9ca;--night-rule:#40605f;--tab-on:#203a3d;--tab-on-hover:#182f32;--tab-on-ink:#fff;--kbd-bg:#eff3f1;--kbd-ink:#445a5e;--bar-a:#86b4a8;--bar-b:#0c7969;--empty-cell:#f4f6f5}
html[data-dark]{color-scheme:dark;--sand:#10181c;--surface:#182328;--soft:#202f35;--ink:#e5eeec;--sub:#adbfbe;--hair:#35474c;--edge:#688388;--teal:#72ddbf;--pale:#173d36;--rust:#ffb17e;--amber:#412f24;--blue:#bfb5ff;--lav:#302e4b;--warn-bg:#3c2a1e;--warn-ink:#ffbe91;--warn-border:#7d5338;--heat-peak:#60b49a;--heat-base:#101a21;--heat-high:#000;--heat-low:#fff;--night-bg:#163536;--night-ink:#fcfffa;--night-sub:#c2dbd7;--night-act:#94e9ca;--night-rule:#295153;--tab-on:#2b4c4a;--tab-on-hover:#355d5a;--tab-on-ink:#e5eeec;--kbd-bg:#10181c;--kbd-ink:#c8d8d6;--bar-a:#61998f;--bar-b:#72ddbf;--empty-cell:#202f35}
*{box-sizing:border-box}
body{margin:0;background:var(--sand);color:var(--ink);font:15px/1.48 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;letter-spacing:-.012em;min-height:100vh;font-variant-numeric:tabular-nums}
button,select,input,textarea{font:inherit;color:inherit;letter-spacing:inherit}
button,a,select{cursor:pointer}
button,a{color:inherit;text-decoration:none;background:none;border:0;padding:0}
button{text-align:left}
button:hover,a:hover{color:var(--teal);text-decoration:underline;text-underline-offset:4px}
button:focus-visible,a:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
h1,h2,h3,p{margin:0}
h1,h2,h3{font-weight:600;line-height:1.15}
h1{font-size:clamp(28px,2.75vw,46px);letter-spacing:-.048em;text-wrap:balance;max-width:34ch}
h2{font-size:22px;letter-spacing:-.034em}
h3{font-size:16px;letter-spacing:-.015em}
p{color:var(--sub);max-width:76ch;text-wrap:pretty}
b,strong{font-weight:600}
small,.small{font-size:13px;color:var(--sub)}
.mono{font:12px/1.4 ui-monospace,monospace;letter-spacing:0}
.wrap{width:min(94%,1630px);margin:auto}
.top{background:var(--surface);border-bottom:1px solid var(--hair)}
.top .wrap,.row,.spread,.brand,.tabs,.seg{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.top .wrap{min-height:66px;gap:20px}
.spread{justify-content:space-between}
.brand{font-size:20px;font-weight:650;letter-spacing:-.05em;gap:8px}
.brand svg{stroke:var(--teal)}
.project{font-size:15px;font-weight:500;border-left:1px solid var(--hair);padding-left:16px}
.top .tools{margin-left:auto}
.btn,select,input,textarea{font-size:14px;padding:8px 12px;background:var(--surface);border:1px solid var(--edge);border-radius:9px;max-width:100%}
.btn:hover{border-color:var(--teal);background:var(--pale);color:var(--teal);text-decoration:none}
.btn.dark{background:var(--ink);color:var(--sand);border-color:var(--ink)}
html[data-dark] .btn.dark{background:var(--teal);color:var(--sand);border-color:var(--teal)}
.top .btn{padding:7px 12px}
.appearance{display:inline-flex;align-items:center;gap:4px;padding:0 8px;border:1px solid var(--edge);border-radius:9px;color:var(--sub);background:var(--surface)}
.appearance select{border:0;padding:7px 0;background:transparent;font-size:13px}
.appearance option{background:var(--surface)}
kbd{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:5px;border:1px solid var(--edge);background:var(--kbd-bg);color:var(--kbd-ink);font:600 11px/1.4 ui-monospace,monospace;vertical-align:1px}
.tabs{gap:6px;padding:16px 0;border-bottom:1px solid var(--hair)}
.tabs a{display:flex;align-items:center;gap:8px;padding:9px 15px;border-radius:9px;color:var(--sub);font-size:15px;font-weight:550;transition:background .12s ease-out,color .12s ease-out}
.tabs a.active{background:var(--tab-on);color:var(--tab-on-ink)}
.tabs a.active:hover{background:var(--tab-on-hover);color:var(--tab-on-ink);text-decoration:none}
.tabs a:not(.active):hover{background:var(--pale);color:var(--teal);text-decoration:none}
.tabs .right{margin-left:auto}
.hero{margin:30px 0 22px;display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap}
.hero>div:first-child{max-width:1100px}
.hero p{margin-top:9px;font-size:16px;max-width:86ch}
.over{font-size:12px;font-weight:600;color:var(--teal);margin-bottom:8px;letter-spacing:.05em;text-transform:uppercase}
.action{font-weight:600;color:var(--teal);font-size:14px}
.panel{background:var(--surface);border:1px solid var(--hair);border-radius:17px;overflow:hidden;min-width:0}
.pad{padding:24px}
.split{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,26%);gap:20px;align-items:start}
.side{display:grid;gap:15px}
.night{background:var(--night-bg);color:var(--night-ink);border:0;box-shadow:inset 0 0 0 1px var(--night-rule)}
.night p,.night small{color:var(--night-sub)}
.night .over,.night .action{color:var(--night-act)}
.night button:hover{color:#fff}
.measure{font-size:clamp(34px,3.4vw,54px);line-height:1;letter-spacing:-.05em;font-weight:500}
.divider{border-top:1px solid var(--hair);margin:18px 0}
.stack{display:grid;gap:14px}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;line-height:1.3;white-space:nowrap;color:var(--sub)}
.badge:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.badge.closed,.badge.Ready{color:var(--teal)}
.badge.in_progress,.badge.review{color:var(--blue)}
.badge.blocked,.badge.Waiting{color:var(--rust)}
.badge.deferred{color:#72527f}
html[data-dark] .badge.deferred{color:#e4b3ed}
.proof{padding:14px 20px;background:var(--soft);font-size:13px;color:var(--sub)}
.smallrow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;width:100%;border-top:1px solid var(--hair)}
.smallrow strong{font-size:14px}
.smallrow small{display:block;margin-top:3px}
.metricbar{display:flex;gap:18px;flex-wrap:wrap}
.metricbar button{flex:1;padding-right:14px;border-right:1px solid var(--hair)}
.metricbar button:last-child{border:0}
.metricbar b{font-size:28px;letter-spacing:-.04em;display:block}
.seg{background:var(--hair);border-radius:10px;padding:4px;gap:0;width:fit-content}
html[data-dark] .seg{background:var(--sand)}
.seg button{font-size:13px;padding:6px 12px;border-radius:7px;color:var(--sub)}
.seg button.on{background:var(--surface);color:var(--ink);font-weight:600}
html[data-dark] .seg button.on{background:var(--tab-on);color:var(--ink)}
.scroll{overflow:auto;scrollbar-color:var(--edge) transparent}
.graph{min-width:710px;padding:22px 24px}
.bargrid,.heat{display:grid;gap:4px;align-items:center}
.bargrid{height:185px;align-items:end;background:repeating-linear-gradient(0deg,var(--hair) 0 1px,transparent 1px 43px);margin-bottom:6px}
.bargrid>button{height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:1px;font-size:12px}
.bargrid button span{font-weight:600}
.bargrid i{display:block;width:70%;min-height:1px;border-radius:5px 5px 0 0;background:var(--bar-a)}
.bargrid button.last i{background:var(--bar-b)}
.bargrid small{align-self:start}
.heat{margin-top:4px;font-size:12px}
.heat button{padding:7px 0;text-align:center;border-radius:5px}
.heat button:first-child{text-align:left;font-size:13px}
.heat button:hover,.bargrid button:hover{outline:2px solid var(--ink);text-decoration:none}
.heat>span.empty{height:31px;background:var(--empty-cell);border-radius:5px}
.heat b{text-align:right}
.heat .day{text-align:center;color:var(--sub);font-size:11px}
.posture{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.posture button{padding:14px 16px;background:var(--surface);border:1px solid var(--hair);border-radius:14px;display:grid;gap:3px;transition:border-color .12s ease-out,background .12s ease-out}
.posture button:hover{border-color:var(--teal);background:var(--soft);text-decoration:none}
.posture b{font-size:24px;letter-spacing:-.04em;line-height:1.1}
.posture span{font-size:13px;font-weight:600}
.posture small{font-size:12px}
.options,.bet{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-bottom:18px}
.options button{width:100%;text-align:left}
.options button:hover{text-decoration:none;border-color:var(--teal)}
.options button[aria-pressed=true]{background:var(--pale);color:var(--teal);border-color:var(--teal);box-shadow:inset 0 0 0 1px var(--teal)}
.options .row b{font-size:17px;letter-spacing:-.025em}
.options .explain{display:block;margin-top:9px;font-size:14px;color:var(--sub)}
.betMeta{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:12px;padding-top:10px;border-top:1px solid var(--hair);font-size:12px;color:var(--sub)}
.betMeta strong{color:var(--ink)}
.betGate{display:block;margin-top:6px;font-size:12px;color:var(--teal);font-weight:550}
.bet h2{font-size:24px}
.bet p{font-size:14px;margin-top:7px}
.opts{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin-top:14px}
.opts .sublink{color:var(--night-sub);font-size:13px;font-weight:500}
.opts .sublink:hover{color:#fff}
.delta{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:18px;align-items:start}
.delta h3{margin-bottom:12px}
.choice .record:last-child{border:none}
.epicsPanel{margin-top:18px}
.epicGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:12px}
.epicCard{padding:14px 16px;border:1px solid var(--hair);border-radius:12px;background:var(--soft);display:grid;gap:8px;align-content:start}
.epicCard:hover{border-color:var(--teal);text-decoration:none}
.epicCard b{font-size:14px;line-height:1.3;color:var(--ink)}
.epicBar{height:6px;background:var(--hair);border-radius:6px;overflow:hidden}
.epicBar i{display:block;height:100%;background:var(--teal);border-radius:6px}
.filterbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;padding:12px 14px;background:var(--surface);border:1px solid var(--hair);border-radius:14px}
.filterbar select,.filterbar input{padding:7px 10px;font-size:13px;border-radius:8px}
.filterbar select{max-width:210px}
.filterbar input{min-width:160px;flex:1 1 180px}
.filterbar .fsum{font-size:12px;color:var(--sub);margin-left:auto;display:flex;align-items:center;gap:8px}
.queue,.review{display:grid;grid-template-columns:minmax(0,1.03fr) minmax(0,1fr);align-items:start;gap:18px}
.review{margin-top:18px}
.qhead{padding:14px 18px;border-bottom:1px solid var(--hair)}
.qfilters{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px;border-bottom:1px solid var(--hair);background:var(--soft);align-items:center}
.qfilters select,.qfilters input{padding:6px 9px;font-size:12px;border-radius:7px}
.qfilters input{flex:1 1 120px;min-width:110px}
.qscroll{max-height:660px;overflow:auto;scrollbar-color:var(--edge) transparent}
.qr{display:grid;grid-template-columns:46px minmax(0,1fr) 50px 48px;align-items:center;padding:11px 14px;gap:6px;width:100%;font-size:14px;border-bottom:1px solid var(--hair)}
.qr b{display:block;font-weight:550}
.qr strong,.qr span:nth-child(n+3){text-align:center}
.qr small{display:block;font-size:12px;margin-top:3px}
.qr:hover{background:var(--soft);text-decoration:none}
.qr[aria-pressed=true]{box-shadow:inset 4px 0 var(--teal);background:var(--pale);color:var(--teal)}
.cap{font-size:12px;color:var(--sub);background:var(--soft);position:sticky;top:0;z-index:1}
.intro{margin:9px 0 14px}
.todo{padding:14px;border-radius:10px;background:var(--pale);color:var(--ink);font-size:14px;border:1px solid var(--hair)}
.todo p{color:inherit;margin-top:4px}
.impacts{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0 12px;align-items:center}
.pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--soft);color:var(--ink)}
.pill.warn{background:var(--warn-bg);color:var(--warn-ink)}
.pill.teal{background:var(--pale);color:var(--teal)}
.holdNote{padding:11px 13px;border-radius:10px;background:var(--warn-bg);color:var(--warn-ink);font-size:13px;margin:10px 0 14px;border:1px solid var(--warn-border)}
.ctxQuote{padding:11px 13px;border-radius:10px;background:var(--soft);border:1px solid var(--hair);font-size:13px;color:var(--sub);margin:0 0 14px;line-height:1.48}
.ctxQuote strong{display:block;font-size:12px;color:var(--ink);margin-bottom:4px}
.scenario{margin-top:15px}
summary{cursor:pointer;color:var(--teal);font-weight:550;font-size:14px;padding:6px 0}
.simBanner{display:flex;width:fit-content;align-items:center;gap:6px;padding:4px 9px;border-radius:7px;background:var(--warn-bg);color:var(--warn-ink);font-size:12px;font-weight:600;margin:8px 0 4px}
.simGroup{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--sub);margin:12px 0 4px}
.simrow{display:flex;align-items:center;gap:8px;margin:8px 0;font-size:14px}
.simrow input{accent-color:var(--teal);width:17px;height:17px}
.simrow small,.past p{display:block;overflow-wrap:anywhere}
.direct{margin-top:12px}
.direct .smallrow{padding:6px 0}
.flowNote{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:11px 18px;margin-top:10px;background:var(--surface);border:1px solid var(--hair);border-radius:12px;font-size:13px;color:var(--sub)}
.flowNote strong{color:var(--ink)}
.types,.telemetry{display:flex;gap:7px;flex-wrap:wrap;margin:14px 0}
.chip{background:var(--soft);border-radius:8px;padding:6px 10px;font-size:13px}
.matrixRow{display:grid;grid-template-columns:1.1fr 1fr 48px 75px;gap:10px;width:100%;align-items:center;border-bottom:1px solid var(--hair);font-size:14px;padding:11px 5px}
.matrixRow .mini{margin:0;height:10px;background:var(--hair);border-radius:6px;overflow:hidden}
.matrixRow .mini i{display:block;height:100%;background:var(--teal);border-radius:5px}
.matrixRow span:last-child{text-align:right}
.matrixRow.cap{font-size:12px;position:static}
.telemetry div{flex:1;min-width:85px}
.telemetry b{display:block}
.switch{display:flex;align-items:center;gap:9px;font-size:14px}
.switch input{accent-color:var(--teal);width:17px;height:17px}
.assume{margin-top:14px}
.assume form{display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin:10px 0}
.assume label{display:grid;font-size:13px;gap:4px}
.assume input{width:78px}
.formula{margin-top:10px;padding:9px 11px;border-radius:8px;background:var(--soft);font-size:12px;color:var(--sub);line-height:1.5}
.demo{padding:12px;background:var(--lav);border-radius:10px;margin-top:14px}
.demo h4{margin:12px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--sub)}
.demo table{min-width:460px;width:100%;font-size:12px;text-align:right;border-collapse:collapse}
.demo th:first-child{text-align:left}
.demo th,.demo td{padding:5px 3px}
.toolFail{color:var(--rust);font-weight:600}
.openTag{font-size:12px;color:var(--rust);font-weight:550;margin-left:6px}
.past{border-top:1px solid var(--hair);margin-top:10px;padding:9px 0}
.past p{color:var(--ink)}
textarea.noteBox{display:block;width:100%;min-height:92px;resize:vertical;margin:10px 0;background:var(--soft)}
footer{margin-top:28px;padding:20px 0 30px;border-top:1px solid var(--hair);font-size:13px;color:var(--sub)}
.hush{color:var(--sub);font-size:13px}
.panel button{overflow-wrap:anywhere}
dialog{color:var(--ink);background:var(--surface);width:min(760px,94vw);max-height:90dvh;overflow:auto;padding:0;border:1px solid var(--hair);border-radius:18px;box-shadow:0 30px 100px #102d3029}
html[data-dark] dialog{box-shadow:0 30px 100px #0009}
dialog::backdrop{background:#132f346b}
html[data-dark] dialog::backdrop{background:#020709b8}
dialog.wide{width:min(1040px,96vw);height:90dvh;max-width:96vw}
dialog .sticky{position:sticky;top:0;background:var(--surface);padding:14px 22px;border-bottom:1px solid var(--hair);z-index:2}
.wide .sticky{justify-content:flex-start;gap:14px}
.wide .sticky h2,.directLink{font:600 14px ui-monospace,monospace}
.directLink{color:var(--teal);font-size:12px;margin-left:auto}
.wide .sticky .close{margin-left:auto;flex:none}
.directLink+.close{margin-left:0}
dialog .pad{padding:20px 26px}
dialog .close{font-size:22px;border-radius:50%;background:var(--soft);width:34px;height:34px;text-align:center}
.copyBtn{padding:4px 8px;border-radius:7px;border:1px solid var(--edge);background:var(--surface);font-size:12px;color:var(--sub);font-weight:550}
.copyBtn:hover{border-color:var(--teal);color:var(--teal);text-decoration:none}
.results{border-top:1px solid var(--hair);margin-top:12px}
.record{width:100%;font-size:14px;border-bottom:1px solid var(--hair);padding:12px 0;display:grid;gap:4px}
.record small{overflow-wrap:anywhere}
.results .record:hover{background:var(--soft);text-decoration:none}
.bfilters{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-top:10px}
.bfilters select{padding:7px 9px;font-size:13px;border-radius:8px;width:100%}
.workDetail{overflow-wrap:anywhere}
.workTitle{font-size:clamp(20px,2vw,26px);letter-spacing:-.03em;line-height:1.25;margin:12px 0 16px}
.detailTabs{display:flex;gap:20px;overflow:auto;border-bottom:1px solid var(--hair);margin-bottom:22px}
.detailTabs button{white-space:nowrap;padding:10px 0;border-bottom:3px solid transparent;color:var(--sub);font-size:14px;font-weight:600}
.detailTabs button[aria-pressed=true]{color:var(--teal);border-color:currentColor}
.detailTabs span,.transition,.facts .label{display:inline-block;font-size:12px;border-radius:6px;background:var(--pale);color:var(--teal);padding:1px 6px}
.reportGrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(270px,33%);gap:28px;align-items:start}
.facts,.usage>div{background:var(--soft);border-radius:14px;padding:18px;min-width:0}
.facts dl{margin:0;font-size:13px}
.facts dl>div{display:grid;grid-template-columns:80px 1fr;padding:5px 0;gap:6px}
.facts dt,.missing,.who{color:var(--sub)}
.facts dd{margin:0;font-weight:550}
.fieldText,.commit:last-of-type{margin-bottom:22px}
.prose{white-space:pre-wrap;font-size:15px;line-height:1.62}
.events{padding:0;list-style:none;margin:16px 0 0 5px}
.events li{border-left:1px solid var(--hair);position:relative;padding:0 0 20px 22px}
.events li:last-child{border-color:transparent}
.events li:before{content:"";position:absolute;left:-5px;top:5px;background:var(--sub);width:9px;height:9px;border-radius:50%}
.events li.closed:before,.events li.created:before{background:var(--teal)}
.events li.reopened:before,.events li.claimed:before{background:var(--rust)}
.who{font-size:13px;margin-top:3px}
.transition{margin-left:10px}
.commit,.person{display:block;border:1px solid var(--hair);border-radius:12px;margin:9px 0;padding:14px 18px}
.commit strong{color:var(--teal)}
.commit p{margin:6px 0 0}
.person{display:flex;justify-content:space-between;gap:14px}
.usage{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.usage strong{display:block}
.withheld{display:inline-block;padding:2px 8px;border-radius:6px;background:var(--amber);color:var(--warn-ink);border:1px solid var(--warn-border);font-size:12px;font-weight:600}
.detailActions{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:4px}
.proposal h3{margin-top:20px}
@media(max-width:1160px){.split{grid-template-columns:1fr}.side{grid-template-columns:1fr 1fr}.tabs .right{margin-left:0}}
@media(max-width:1000px){.queue,.review{grid-template-columns:minmax(0,1fr)}.qscroll{max-height:300px}.posture,.epicGrid{grid-template-columns:repeat(2,minmax(0,1fr))}.options,.bet{grid-template-columns:1fr;gap:12px}.bfilters{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.top .wrap{padding:12px 0;gap:8px}.brand{font-size:17px}.project{font-size:14px;padding-left:10px}.hide{display:none}.tabs{display:grid;grid-template-columns:1fr 1fr;padding:10px 0;gap:4px}.tabs a{font-size:14px;padding:8px}.delta,.side,.reportGrid{grid-template-columns:1fr}.pad{padding:18px}.posture{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.posture button{padding:11px 12px}.posture b{font-size:20px}.epicGrid{grid-template-columns:1fr}.filterbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.filterbar select{max-width:none;width:100%}.filterbar input,.filterbar .fsum{grid-column:1/-1;width:100%}.bfilters{grid-template-columns:1fr}kbd{display:none}.directLink{display:none}.directLink+.close{margin-left:auto}.usage{grid-template-columns:repeat(2,1fr)}.metricbar{display:grid;grid-template-columns:1fr 1fr}.metricbar button{border:0}.qr{grid-template-columns:34px minmax(0,1fr) 40px 40px;font-size:13px;padding:9px}.heat button:first-child,.heat>small:first-child,.bargrid>div{position:sticky;left:0;z-index:1;background:var(--surface);padding-left:6px}.graph{width:740px}.scrolldesc{padding:12px 12px 0}}
@media(min-width:761px){.scrolldesc{display:none}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
`;

const TRAJECTORY_CLIENT_JS = `(() => {
const data = JSON.parse(document.getElementById('trajectory-data').textContent);
const items = data.items, details = data.details, areas = data.areas, days = data.days;
const by = new Map(items.map(t => [t.id, t]));
const get = id => by.get(id);
const repoUrl = /^https?:\/\//i.test(data.project.repoUrl || '') ? data.project.repoUrl : '';
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const escSel = s => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
const fmt = x => Number(x).toLocaleString('en-US',{maximumFractionDigits:2});
const isClosed = t => Boolean(t.closed) || t.status === 'closed';
const live = items.filter(t => !isClosed(t));
const closed = items.filter(isClosed);
const dayKey = iso => new Date(Date.parse(iso)).toISOString().slice(0,10);
const dateFmt = iso => new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const clockFmt = iso => new Date(iso).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'UTC'});
const stampFmt = iso => iso ? dateFmt(iso) + ' · ' + new Date(iso).toLocaleTimeString('en-GB',{hour12:false,timeZone:'UTC'}) + ' UTC' : '<span class="missing">Not recorded</span>';
const clean = (v, missing='Not recorded') => v === null ? '<span class="withheld">Withheld by screening</span>' : v ? esc(v) : '<span class="missing">' + esc(missing) + '</span>';
const titleHtml = t => t.titleWithheld ? '<span class="withheld">Title withheld</span>' : esc(t.name);
const detailOf = t => Object.hasOwn(details, t.id) ? details[t.id] : {labels:[],events:[],comments:[]};
const labelsOf = t => (detailOf(t).labels || []).filter(v => typeof v === 'string' && v.length > 0);
const hasWithheldLabel = t => (detailOf(t).labels || []).some(v => v === null);
const assigneeOf = t => { const a = detailOf(t).assignee; return typeof a === 'string' ? a : ''; };
const hasWithheldAssignee = t => detailOf(t).assignee === null;

// Precompute dependency adjacency maps in O(V+E) for smooth 10k-item responsiveness.
const pendingMap = new Map(), childrenMap = new Map(), clearsMap = new Map(), reachMap = new Map(), epicKidsMap = new Map(), allDepsMap = new Map();
for (const t of items) {
  if (t.parent) { const arr = epicKidsMap.get(t.parent) || []; arr.push(t); epicKidsMap.set(t.parent, arr); }
  for (const r of t.requires) { const arr = allDepsMap.get(r) || []; arr.push(t); allDepsMap.set(r, arr); }
}
for (const t of live) { pendingMap.set(t.id, []); childrenMap.set(t.id, []); }
for (const t of live) {
  const seen = new Set();
  const pList = pendingMap.get(t.id);
  for (const r of t.requires) {
    if (seen.has(r)) continue; seen.add(r);
    const target = by.get(r);
    if (target && !isClosed(target)) { pList.push(target); childrenMap.get(r).push(t); }
  }
}
const pending = t => pendingMap.get(t.id) || [];
const directKids = t => childrenMap.get(t.id) || [];
const reachStamp = new Map(); let epoch = 0;
function reachCount(rootId) {
  const kids = childrenMap.get(rootId);
  if (!kids || !kids.length) return 0;
  epoch++; reachStamp.set(rootId, epoch);
  const stack = [];
  for (const k of kids) { if (reachStamp.get(k.id) !== epoch) { reachStamp.set(k.id, epoch); stack.push(k.id); } }
  let c = 0;
  while (stack.length) {
    const cur = stack.pop(); c++;
    for (const nk of (childrenMap.get(cur) || [])) {
      if (reachStamp.get(nk.id) !== epoch) { reachStamp.set(nk.id, epoch); stack.push(nk.id); }
    }
  }
  return c;
}
function reachList(rootId) {
  const seen = new Set([rootId]), out = [], q = [rootId];
  while (q.length) {
    const cur = q.shift();
    for (const k of (childrenMap.get(cur) || [])) {
      if (!seen.has(k.id)) { seen.add(k.id); out.push(k); q.push(k.id); }
    }
  }
  return out;
}
for (const t of live) {
  let clears = 0;
  for (const c of directKids(t)) if (pending(c).length === 1) clears++;
  clearsMap.set(t.id, clears);
  reachMap.set(t.id, reachCount(t.id));
}
const queue = live
  .filter(t => t.kind === 'decision' || t.status === 'blocked' || directKids(t).length > 0)
  .sort((a,b) => (clearsMap.get(b.id)||0)-(clearsMap.get(a.id)||0) || (reachMap.get(b.id)||0)-(reachMap.get(a.id)||0) || a.priority-b.priority || a.id.localeCompare(b.id));
const queueSet = new Set(queue.map(t => t.id));
const statusLabel = t => isClosed(t) ? 'Closed' : t.status === 'in_progress' ? 'In progress' : t.status === 'blocked' ? 'Blocked' : t.status === 'deferred' ? 'Deferred' : t.status === 'review' ? 'Review' : pending(t).length ? 'Waiting' : t.ready ? 'Ready' : 'Open';
const badge = t => {
  const lbl = statusLabel(t);
  const cls = lbl === 'Ready' || lbl === 'Waiting' ? lbl : t.status;
  return '<span class="badge ' + esc(cls) + '">' + esc(lbl) + '</span>';
};
const guideFor = t => {
  const g = data.guidance;
  const suffix = t.id.includes('-') ? t.id.slice(t.id.indexOf('-') + 1) : t.id;
  return g[t.id] || g[suffix] || null;
};
const titleOf = t => guideFor(t)?.title || t.name;
const titleDisplay = t => t.titleWithheld && !guideFor(t)?.title ? '<span class="withheld">Title withheld</span>' : esc(titleOf(t));

// Facet catalog
const countBy = fn => {
  const m = new Map();
  for (const t of items) for (const k of fn(t)) m.set(k, (m.get(k)||0)+1);
  return [...m].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
};
const facets = {
  labels: countBy(labelsOf),
  assignees: countBy(t => assigneeOf(t) ? [assigneeOf(t)] : []),
  unassigned: items.filter(t => !assigneeOf(t) && !hasWithheldAssignee(t)).length,
  withheldAssignee: items.filter(hasWithheldAssignee).length,
  unlabeled: items.filter(t => !labelsOf(t).length && !hasWithheldLabel(t)).length,
  withheldLabel: items.filter(hasWithheldLabel).length,
};
const kindsPresent = [...new Set(['feature','task','bug','decision','epic',...items.map(t => t.kind)])];
const priosPresent = [...new Set([1,2,3,4,...items.map(t => t.priority)])].sort((a,b)=>a-b);
function matchesFacet(t, f) {
  if (f.status && f.status !== 'all' && (f.status === 'Unfinished' ? isClosed(t) : statusLabel(t) !== f.status)) return false;
  if (f.kind && f.kind !== 'all' && t.kind !== f.kind) return false;
  if (f.priority && f.priority !== 'all' && String(t.priority) !== String(f.priority)) return false;
  if (f.area && f.area !== 'all' && String(t.area) !== String(f.area)) return false;
  if (f.label && f.label !== 'all') {
    const ls = labelsOf(t);
    if (f.label === '__none__' ? (ls.length || hasWithheldLabel(t)) : f.label === '__withheld__' ? !hasWithheldLabel(t) : !ls.includes(f.label)) return false;
  }
  if (f.assignee && f.assignee !== 'all') {
    const a = assigneeOf(t);
    if (f.assignee === '__none__' ? (a || hasWithheldAssignee(t)) : f.assignee === '__withheld__' ? !hasWithheldAssignee(t) : a !== f.assignee) return false;
  }
  if (f.text) {
    const x = detailOf(t);
    const hay = [t.id, t.kind, t.name, areas[t.area] || '', x.description || '', x.notes || '', x.acceptance_criteria || '', x.assignee || '', x.created_by || '', ...labelsOf(t)].join(' ').toLowerCase();
    if (!hay.includes(f.text.toLowerCase())) return false;
  }
  return true;
}
const labelOpts = cur => '<option value="all">All tags</option><option value="__none__" ' + (cur==='__none__'?'selected':'') + '>No tag (' + facets.unlabeled + ')</option>' + (facets.withheldLabel ? '<option value="__withheld__" ' + (cur==='__withheld__'?'selected':'') + '>Withheld by screening (' + facets.withheldLabel + ')</option>' : '') + facets.labels.map(([k,n]) => '<option value="' + esc(k) + '" ' + (cur===k?'selected':'') + '>' + esc(k) + ' (' + n + ')</option>').join('');
const assigneeOpts = cur => '<option value="all">All assignees</option><option value="__none__" ' + (cur==='__none__'?'selected':'') + '>Unassigned (' + facets.unassigned + ')</option>' + (facets.withheldAssignee ? '<option value="__withheld__" ' + (cur==='__withheld__'?'selected':'') + '>Withheld by screening (' + facets.withheldAssignee + ')</option>' : '') + facets.assignees.map(([k,n]) => '<option value="' + esc(k) + '" ' + (cur===k?'selected':'') + '>' + esc(k) + ' (' + n + ')</option>').join('');

// State
const tabs = ['bets','mix','gates','changes'], tabNames = ['Next bets','Work mix','Dependency lab','Change review'];
const app = document.getElementById('app'), modal = document.getElementById('modal');
const $ = s => document.querySelector(s);
let pos = 0, lastTab = 'bets', bet = 0, drill = [], back = null, lastTrigger = null, activeItem = null, activeTab = 'Overview', previousItems = [];
let metric = 'closed', kind = 'all', mixStatus = 'all', mixPrio = 'all', mixArea = 'all', mixLabel = 'all', mixAssignee = 'all', mixQuery = '';
let queueMode = 'decisions', current = queue.find(t => t.kind === 'decision') || queue[0] || null, sort = 'impact', qArea = 'all', qBlock = 'all', qSearch = '', sim = new Set();
let entire = !data.previous, category = 'area', sample = false, modelEffort = false;
const defaultHours = data.defaultHours;
const hours = {...defaultHours};
let notes = [], drafts = new Map(), notice = new Map(), saving = null, readState = data.enableFeedback ? 'Loading feedback…' : 'Static offline snapshot · feedback server disabled.';

// Theme
const themeKey = 'trajectory.appearance';
let theme = 'auto';
try { const saved = localStorage.getItem(themeKey); if (['light','dark','auto'].includes(saved)) theme = saved; } catch {}
const media = matchMedia('(prefers-color-scheme: dark)');
function setTheme() {
  const dark = theme === 'dark' || (theme === 'auto' && media.matches);
  document.documentElement.toggleAttribute('data-dark', dark);
  for (const el of document.querySelectorAll('[data-theme-choice]')) el.value = theme;
}
const themeControl = () => '<label class="appearance"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path fill="currentColor" d="M10 2a8 8 0 0 1 0 16z"/></svg><select aria-label="Appearance" title="Appearance" data-theme-choice>' + [['auto','System'],['dark','Dark'],['light','Light']].map(([k,l]) => '<option value="' + k + '" ' + (k===theme?'selected':'') + '>' + l + '</option>').join('') + '</select></label>';
media.addEventListener('change', setTheme);
setTheme();

const logo = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M3 18 9 12M10 20 20 10M5 9 10 4M16 4H21V9"/></svg>';
const hero = (title, desc, extra='') => '<div class="hero"><div><div class="over">' + esc(data.project.name) + ' &nbsp; / &nbsp; ' + tabNames[pos] + '</div><h1>' + esc(title) + '</h1><p>' + esc(desc) + '</p></div>' + extra + '</div>';
const group = (label, arr, cls='action', text=label) => {
  const i = drill.push([label, arr]) - 1;
  return '<button class="' + cls + '" data-group="' + i + '">' + text + '</button>';
};
const itemRow = (t, note) => {
  if (!t) return '';
  return '<button class="smallrow" data-item="' + esc(t.id) + '"><span><strong>' + titleDisplay(t) + '</strong><small>' + esc(note) + '</small></span><span>↗</span></button>';
};
const records = arr => arr.slice(0, 300).map(t => '<button class="record" data-item="' + esc(t.id) + '"><div class="spread"><small>' + esc(t.id) + ' · ' + esc(t.kind) + ' · P' + t.priority + ' · ' + esc(areas[t.area]||'') + '</small>' + badge(t) + '</div><strong>' + titleHtml(t) + '</strong><small>Created ' + dateFmt(t.created) + (t.closed ? ' · Closed ' + dateFmt(t.closed) : '') + '</small></button>').join('') + (arr.length > 300 ? '<p class="small" style="padding:12px 0">Showing first 300 of ' + arr.length + ' matching records. Narrow your filters to see specific items.</p>' : '');
const metricBox = (label, list) => group(label, list, '', '<b>' + list.length + '</b><small>' + esc(label) + ' ↗</small>');
const recentCommitsPanel = () => {
  const rc = data.recentCommits || [];
  if (!rc.length) return '';
  return '<section class="panel pad" style="margin-top:20px"><div class="spread"><div><h3>Recent Git commits · ' + rc.length + ' shown</h3><p class="small">Observed from Git history only (no issue tracker detected; work item counts remain Unknown).</p></div><small class="mono">' + esc((data.sha||'').slice(0,12)) + '</small></div><div style="margin-top:10px">' +
    rc.slice(0, 15).map(c => {
      const inner = '<div class="spread"><strong class="mono">' + esc(c.sha.slice(0,9)) + (repoUrl ? ' ↗' : '') + '</strong><small>' + stampFmt(c.time) + '</small></div><p>' + clean(c.subject) + '</p>';
      return repoUrl ? '<a class="commit" href="' + esc(repoUrl) + '/commit/' + esc(c.sha) + '" target="_blank" rel="noreferrer noopener">' + inner + '</a>' : '<div class="commit">' + inner + '</div>';
    }).join('') + '</div></section>';
};

function betsView() {
  const inProg = live.filter(t => t.status === 'in_progress');
  const readyWork = live.filter(t => t.ready && t.kind !== 'epic');
  const waitingDecs = live.filter(t => t.kind === 'decision');
  const otherBlocked = live.filter(t => t.status === 'blocked' && t.kind !== 'decision');
  const hiddenHolds = live.filter(t => t.status === 'blocked' && !pending(t).length);
  const posture = '<div class="posture" role="region" aria-label="Current backlog posture">' +
    group('In progress', inProg, '', '<b>' + inProg.length + '</b><span>In progress ↗</span><small>Active tracker items</small>') +
    group('Ready to start · non-epic', readyWork, '', '<b>' + readyWork.length + '</b><span>Ready to start ↗</span><small>Unblocked non-epic items</small>') +
    '<button data-goto-queue="decisions"><b>' + waitingDecs.length + '</b><span>Decisions waiting →</span><small>Open decisions in Dependency lab</small></button>' +
    '<button data-goto-queue="work"><b>' + otherBlocked.length + '</b><span>Blocked work →</span><small>' + hiddenHolds.length + ' of ' + live.filter(t=>t.status==='blocked').length + ' blocked lack listed prereq</small></button></div>';

  const activeEpics = live.filter(t => t.kind === 'epic').map(e => {
    const kids = epicKidsMap.get(e.id) || [];
    const closedK = kids.filter(isClosed).length;
    const blockedK = kids.filter(k => !isClosed(k) && k.status === 'blocked').length;
    return {e, kids, closedK, blockedK, rem: kids.length - closedK};
  }).sort((a,b) => a.rem - b.rem || b.kids.length - a.kids.length);
  const allEpics = items.filter(t => t.kind === 'epic');
  const epicsHtml = allEpics.length ? '<section class="panel pad epicsPanel"><div class="spread"><div><h3>Active epics · ' + activeEpics.length + '</h3><p class="small">Optional product tracks. Counts show closed child records, not verified delivery.</p></div><button class="action" data-do="epics">All ' + allEpics.length + ' epics ↗</button></div><div class="epicGrid">' +
    (activeEpics.slice(0, 8).map(({e,kids,closedK,blockedK,rem}) => {
      const pct = kids.length ? Math.round(100 * closedK / kids.length) : 0;
      return '<button class="epicCard" data-item="' + esc(e.id) + '"><div class="spread"><small class="mono">' + esc(e.id) + '</small>' + badge(e) + '</div><b>' + titleHtml(e) + '</b><div class="epicBar"><i style="width:' + pct + '%"></i></div><small>' + closedK + ' of ' + kids.length + ' closed' + (rem ? ' · ' + rem + ' left' : '') + (blockedK ? ' (' + blockedK + ' blocked)' : '') + '</small></button>';
    }).join('') || '<p class="small">No open epics at this capture.</p>') + '</div></section>' : '';

  if (!data.bets.length) {
    const emptyDesc = data.project.tracker === 'git-only'
      ? 'No issue tracker was detected in this repository; work item counts remain Unknown. Showing observed Git history below.'
      : 'No open work items or bets were recorded in this capture.';
    return hero('What should we invest in next?', emptyDesc) + (data.project.tracker === 'git-only' ? recentCommitsPanel() : posture + epicsHtml);
  }
  if (bet >= data.bets.length) bet = 0;
  const b = data.bets[bet], focusItem = get(b.focus), epicItem = b.epic ? get(b.epic) : null;
  const isAuto = b.origin === 'auto';
  const betStats = x => {
    const nxt = x.next.map(get).filter(Boolean), rsk = x.risk.map(get).filter(Boolean);
    const act = nxt.filter(t => t.status === 'in_progress').length;
    const blk = [...nxt, ...rsk].filter(t => t.status === 'blocked').length;
    const fg = get(x.focus);
    return '<span class="betMeta"><span><strong>' + x.was.length + '</strong> closed</span><span><strong>' + x.next.length + '</strong> queued</span>' + (act ? '<span><strong>' + act + '</strong> active</span>' : '') + '<span><strong>' + blk + '</strong> blocked</span></span>' + (fg ? '<span class="betGate">Next gate · ' + titleDisplay(fg) + '</span>' : '');
  };
  const col = (key, title, cap) => {
    const list = (b[key] || []).map(get).filter(Boolean);
    return '<div class="panel pad choice"><div class="over">' + title + ' · ' + list.length + '</div><p class="small">' + cap + '</p>' +
      (list.map(t => '<button class="record" data-item="' + esc(t.id) + '"><div class="spread">' + badge(t) + '<small>' + esc(t.id) + ' ↗</small></div><b>' + titleDisplay(t) + '</b></button>').join('') || '<p class="small">None recorded.</p>') + '</div>';
  };
  return hero('What should we invest in next?', isAuto ? 'Auto-grouped candidate tracks from active epics and top blockers. Supply an editorial overlay for authored bets.' : 'Compare possible outcomes, the work behind them and the next constraint to resolve.') + posture +
    '<div class="options">' + data.bets.map((x,i) => '<button class="panel pad" data-bet="' + i + '" aria-pressed="' + (i===bet) + '"><span class="row"><b>' + esc(x.title) + '</b></span><span class="explain">' + esc(x.why) + '</span>' + betStats(x) + '</button>').join('') + '</div>' +
    '<div class="panel pad night bet"><div><div class="over">' + (isAuto ? 'Auto-grouped candidate' : 'Proposed outcome') + '</div><h2>' + esc(b.goal) + '</h2><div class="opts">' +
    (focusItem ? '<button class="action" data-jump="' + esc(focusItem.id) + '">Review next gate · ' + titleDisplay(focusItem) + ' →</button>' : '') +
    (epicItem ? '<button class="sublink" data-item="' + esc(epicItem.id) + '">Epic ' + esc(epicItem.id) + ' ↗</button>' : '') +
    (b.area !== undefined && areas[b.area] ? '<button class="sublink" data-mix-area="' + b.area + '">' + esc(areas[b.area]) + ' in Work mix →</button>' : '') +
    '</div></div><div><h3>What would count as progress?</h3><p>' + esc(b.test) + '</p></div><div><h3>Trade-off</h3><p>' + esc(b.cost) + '</p></div></div>' +
    '<div class="delta">' + col('was','Work to build on','Closed records supporting this track.') + col('next','Work to pursue','Check each item status before starting.') + col('risk','Open questions and risks','Inspect explicit links in Dependency lab.') + '</div>' +
    epicsHtml +
    '<p style="margin-top:16px" class="small">' + (isAuto ? 'Auto-grouped from tracker records — not owner commitments.' : 'Editorial proposals — not tracker commitments.') + ' Counts cannot tell us which option is cheapest or fastest.</p>';
}

function mixView() {
  const f = {status:mixStatus, kind, priority:mixPrio, area:mixArea, label:mixLabel, assignee:mixAssignee, text:mixQuery.trim()};
  const hasFilter = kind!=='all'||mixStatus!=='all'||mixPrio!=='all'||mixLabel!=='all'||mixAssignee!=='all'||mixArea!=='all'||Boolean(f.text);
  const source = items.filter(t => t[metric] && matchesFacet(t, f));
  const cols = days.map(d => source.filter(t => dayKey(t[metric]) === d));
  const mx = Math.max(1, ...cols.map(x => x.length));
  const cells = areas.map((_,i) => cols.map(c => c.filter(t => t.area === i)));
  const peak = Math.max(1, ...cells.flat().map(c => c.length));
  const totals = cells.map(c => c.flat());
  const visibleAreas = areas.map((_,i)=>i).filter(i => mixArea==='all' || String(i)===String(mixArea));
  const order = visibleAreas.slice().sort((a,b) => totals[b].length - totals[a].length);
  const gridCols = 'grid-template-columns:145px repeat(' + days.length + ',minmax(20px,1fr)) 44px';
  const lastIdx = days.length - 1;
  const bar = cols.map((list,k) => group(dateFmt(days[k]) + ' · ' + metric, list, k===lastIdx ? 'last' : '', '<span>' + list.length + '</span>' + (list.length ? '<i style="height:' + (list.length/mx*84) + '%"></i>' : ''))).join('');
  const heat = order.map(i => '<div class="heat" style="' + gridCols + '">' + group(areas[i] + ' · ' + metric, totals[i], '', esc(areas[i])) +
    cells[i].map((c,k) => {
      if (!c.length) return '<span class="empty"></span>';
      const pct = Math.round(12 + 88 * Math.sqrt(c.length / peak));
      const bg = 'color-mix(in srgb,var(--heat-peak) ' + pct + '%,var(--heat-base))';
      const fg = pct > 66 ? 'var(--heat-high)' : 'var(--heat-low)';
      return '<button title="' + esc(areas[i]) + ' · ' + dateFmt(days[k]) + '" aria-label="' + esc(areas[i]) + ', ' + dateFmt(days[k]) + ', ' + c.length + ' ' + metric + '" data-group="' + (drill.push([areas[i]+' · '+dateFmt(days[k])+' · '+metric,c])-1) + '" style="background:' + bg + ';color:' + fg + '">' + c.length + '</button>';
    }).join('') + '<b>' + totals[i].length + '</b></div>').join('');
  const last = cols[lastIdx] || [];
  const topLast = Math.max(0, ...visibleAreas.map(i => cells[i][lastIdx].length));
  const topAreas = visibleAreas.filter(i => topLast > 0 && cells[i][lastIdx].length === topLast);
  const peakDayIdx = cols.reduce((best,c,k) => c.length > cols[best].length ? k : best, 0);
  const lastNote = !last.length ? 'No matching timestamps on this partial day.' : topAreas.length === 1 ? areas[topAreas[0]] + ' accounts for ' + topLast + ' of these ' + metric + ' records.' : topAreas.length + ' areas tied at ' + topLast + ' each (' + topAreas.slice(0,3).map(i=>areas[i]).join(', ') + (topAreas.length>3?'…':'') + ').';
  const openFilter = {...f, status: mixStatus==='Closed' ? 'all' : mixStatus};
  const openByArea = visibleAreas.map(i => {
    const a = live.filter(t => t.area===i && matchesFacet(t, openFilter));
    return {i, a, blk: a.filter(t => t.status==='blocked').length};
  }).filter(x => x.a.length).sort((a,b) => b.a.length - a.a.length || b.blk - a.blk);
  const openTotal = openByArea.reduce((n,x) => n + x.a.length, 0);
  return hero('Where has the work concentrated?', 'Daily tracker records by ' + (data.areaSource === 'overlay' ? 'configured workstream.' : 'auto-derived area (epics & labels).') + ' Time and business value remain unknown.',
    '<div class="row"><div class="seg">' + ['closed','created'].map(k => '<button class="' + (k===metric?'on':'') + '" data-metric="' + k + '">' + (k==='closed'?'Closed':'Created') + '</button>').join('') + '</div><select aria-label="Record type" id="kind"><option value="all">All types</option>' + kindsPresent.map(k => '<option value="' + esc(k) + '" ' + (k===kind?'selected':'') + '>' + esc(k[0].toUpperCase()+k.slice(1)) + 's</option>').join('') + '</select></div>') +
    '<div class="filterbar" role="region" aria-label="Work mix filters">' +
    '<select id="mixStatus" aria-label="Status filter"><option value="all">All statuses</option>' + ['Unfinished','Ready','Waiting','In progress','Blocked','Open','Deferred','Closed'].map(k => '<option value="' + k + '" ' + (mixStatus===k?'selected':'') + '>' + k + '</option>').join('') + '</select>' +
    '<select id="mixPrio" aria-label="Priority filter"><option value="all">All priorities</option>' + priosPresent.map(p => '<option value="' + esc(p) + '" ' + (mixPrio===String(p)?'selected':'') + '>P' + esc(p) + '</option>').join('') + '</select>' +
    '<select id="mixArea" aria-label="Area filter"><option value="all">All areas</option>' + areas.map((n,i) => '<option value="' + i + '" ' + (mixArea===String(i)?'selected':'') + '>' + esc(n) + '</option>').join('') + '</select>' +
    '<select id="mixLabel" aria-label="Tag filter">' + labelOpts(mixLabel) + '</select>' +
    '<select id="mixAssignee" aria-label="Assignee filter">' + assigneeOpts(mixAssignee) + '</select>' +
    '<input id="mixQuery" type="search" aria-label="Filter work mix by text" placeholder="Filter by ID, title, notes…" value="' + esc(mixQuery) + '">' +
    (hasFilter ? '<span class="fsum"><span>' + source.length + ' ' + metric + '</span><button class="action" data-do="resetMix">Reset filters</button></span>' : '') + '</div>' +
    '<div class="split"><div class="panel"><div class="scrolldesc small">Swipe across the chart for earlier days.</div><div class="scroll" tabindex="0" aria-label="Daily activity by area"><div class="graph"><div class="bargrid" style="' + gridCols + '"><div><div class="measure">' + source.length + '</div><small>' + metric + ' · UTC</small></div>' + bar + '</div><div class="heat" style="' + gridCols + '"><small>' + dateFmt(days[0]) + ' — ' + dateFmt(days[lastIdx]) + '</small>' + days.map((d,k) => '<span class="day">' + d.slice(8) + (k===lastIdx?'*':'') + '</span>').join('') + '<b>Total</b></div>' + heat + '</div></div><div class="proof">Darker cells contain more records. Blank cells have no matching timestamps. *' + dateFmt(days[lastIdx]) + ' through ' + clockFmt(data.at) + ' UTC. Select a bar, cell or row name to inspect it.</div></div>' +
    '<div class="side"><div class="panel pad night"><div class="over">' + dateFmt(days[lastIdx]) + ' · partial day</div><div class="measure">' + last.length + '</div><p>' + esc(lastNote) + '</p>' + (cols[peakDayIdx]?.length ? '<small style="display:block;margin:-8px 0 14px">Peak in view · ' + dateFmt(days[peakDayIdx]) + ' (' + cols[peakDayIdx].length + ' ' + metric + ')</small>' : '') + group(dateFmt(days[lastIdx]) + ' · ' + metric, last, 'action', 'Inspect the day ↗') + '</div>' +
    '<div class="panel pad"><div class="spread"><h2>Still open</h2><small>' + openTotal + ' unfinished</small></div><p class="small">Sorted by unfinished count for active filters.</p>' + (openByArea.map(({i,a,blk}) => group(areas[i]+' · unfinished', a, 'smallrow', '<span><strong>' + esc(areas[i]) + '</strong>' + (blk ? '<span class="openTag">' + blk + ' blocked</span>' : '') + '</span><b>' + a.length + ' ↗</b>')).join('') || '<p class="small">No unfinished items match these filters.</p>') + '</div></div></div>';
}

function qSubset() {
  return queue.filter(t => {
    if (queueMode !== 'all' && (queueMode === 'decisions' ? t.kind !== 'decision' : t.kind === 'decision')) return false;
    if (qArea !== 'all' && String(t.area) !== String(qArea)) return false;
    if (qBlock === 'unlinked' && !(t.status === 'blocked' && !pending(t).length)) return false;
    if (qBlock === 'linked' && !pending(t).length) return false;
    if (qBlock === 'unlocks' && !(reachMap.get(t.id) || 0)) return false;
    if (qSearch.trim()) {
      const hay = [t.id, titleOf(t), t.name, areas[t.area]||'', ...labelsOf(t)].join(' ').toLowerCase();
      if (!hay.includes(qSearch.trim().toLowerCase())) return false;
    }
    return true;
  }).sort((a,b) => sort === 'priority' ? a.priority - b.priority : 0);
}
const qRowMeta = a => {
  const cnt = notes.filter(n => n.id === a.id).length;
  const hold = a.kind !== 'decision' && a.status === 'blocked' && !pending(a).length ? ' · No listed prereq' : '';
  return a.id + ' · ' + (areas[a.area]||'') + hold + (cnt ? ' · Notes ' + cnt : '');
};
const historyOf = t => notes.filter(n => n.id === t.id).map(n => '<div class="past"><small>' + esc(n.intent) + ' · ' + dateFmt(n.at) + ' ' + clockFmt(n.at) + ' UTC</small><p>' + esc(n.text) + '</p></div>').join('');
function labView() {
  const modeTotal = queue.filter(t => queueMode==='all' || (queueMode==='decisions' ? t.kind==='decision' : t.kind!=='decision')).length;
  const set = qSubset();
  const qFiltered = qArea!=='all' || qBlock!=='all' || Boolean(qSearch.trim());
  const qAreas = [...new Set(queue.map(t => t.area))].sort((a,b) => (areas[a]||'').localeCompare(areas[b]||''));
  const controls = '<div class="seg">' + [['decisions','Decisions'],['work','Enabling work'],['all','All']].map(([k,n]) => '<button class="' + (queueMode===k?'on':'') + '" data-queue="' + k + '">' + n + '</button>').join('') + '</div>';
  const filterStrip = '<div class="qfilters"><select id="qArea" aria-label="Filter queue by area"><option value="all">All areas</option>' + qAreas.map(i => '<option value="' + i + '" ' + (qArea===String(i)?'selected':'') + '>' + esc(areas[i]) + '</option>').join('') + '</select><select id="qBlock" aria-label="Filter queue by constraint type"><option value="all">All constraints</option><option value="unlinked" ' + (qBlock==='unlinked'?'selected':'') + '>No listed prereq</option><option value="linked" ' + (qBlock==='linked'?'selected':'') + '>Has open prereq</option><option value="unlocks" ' + (qBlock==='unlocks'?'selected':'') + '>Unlocks downstream</option></select><input id="qSearch" type="search" aria-label="Filter queue" placeholder="Filter queue…" value="' + esc(qSearch) + '">' + (qFiltered ? '<button class="action" data-do="resetQueue">Reset</button>' : '') + '</div>';
  if (!set.length) {
    return hero('What will unblock development?', 'Ranked by work losing its last listed prerequisite, then downstream reach and tracker priority. Counts exclude closed work.', controls) +
      '<div class="queue"><section class="panel"><div class="spread qhead"><h3>0 of ' + modeTotal + ' ' + (queueMode==='decisions'?'decisions':'items') + '</h3><select id="sort" aria-label="Rank by"><option value="impact">Impact first</option><option value="priority" ' + (sort==='priority'?'selected':'') + '>Priority first</option></select></div>' + filterStrip + '<div class="pad"><p class="small">No constraints match these filters.</p>' + (qFiltered ? '<button class="action" style="margin-top:10px" data-do="resetQueue">Reset queue filters</button>' : '') + '</div></section><section id="question" tabindex="-1" class="panel pad"><h2>No constraint selected</h2><p class="intro">Adjust the queue toggle or filters to inspect a decision or blocker.</p></section></div>';
  }
  if (!current || !set.includes(current)) current = set[0];
  const t = current, g = guideFor(t), label = g?.title || t.name, ask = g?.ask || (pending(t).length ? 'Resolve the listed prerequisites, then confirm remaining work with the assignee.' : 'Confirm the source of the block and what evidence would resolve it.'), after = g?.after || t.name;
  const affected = reachList(t.id), pre = pending(t), direct = directKids(t), further = affected.filter(x => !direct.includes(x));
  const released = live.filter(v => !sim.has(v.id) && pending(v).length && pending(v).every(x => sim.has(x.id)));
  const det = detailOf(t), tags = labelsOf(t), draft = drafts.get(t.id) || {text:'', intent:'Question'};
  const holdBlock = t.kind!=='decision' && t.status==='blocked' && !pre.length ? '<div class="holdNote"><strong>No open local prerequisite recorded</strong> · Marked blocked with 0 pending local links — confirm the unrecorded or external hold.</div>' : '';
  const ctxBlock = det.description === null ? '<div class="ctxQuote"><strong>Tracker description</strong><span class="withheld">Withheld by screening</span></div>' : det.description ? '<div class="ctxQuote"><strong>Tracker context</strong>' + esc(det.description.length > 240 ? det.description.slice(0,239).trimEnd() + '…' : det.description) + '</div>' : '';
  const simItem = x => '<div class="simrow"><input aria-label="Assume ' + esc(x.id) + ' resolved" type="checkbox" data-sim="' + esc(x.id) + '" ' + (sim.has(x.id)?'checked':'') + '><button data-item="' + esc(x.id) + '">' + titleDisplay(x) + '<small>' + (sim.has(x.id)?'Assumed resolved':released.includes(x)?'Last listed prerequisite cleared':pending(x).filter(v=>!sim.has(v.id)).map(v=>v.id).join(' + ')||statusLabel(x)) + '</small></button></div>';
  const simSection = affected.length ? '<details class="scenario" ' + (sim.size?'open':'') + '><summary>Test a resolution · ' + affected.length + ' downstream</summary><small>Check a step to assume it is complete. This never changes the tracker.</small>' +
    (sim.size ? '<div class="simBanner">What-if active (' + sim.size + ' assumed resolved) · source tracker unchanged</div>' : '') +
    '<div class="simGroup">Selected constraint</div>' + simItem(t) +
    (direct.length ? '<div class="simGroup">Direct dependents · ' + direct.length + '</div>' + direct.map(simItem).join('') : '') +
    (further.length ? '<div class="simGroup">Further downstream · ' + further.length + '</div>' + further.slice(0, 80).map(simItem).join('') + (further.length>80?'<p class="small">+' + (further.length-80) + ' more downstream items</p>':'') : '') +
    '<div class="spread" style="margin-top:10px"><b>' + released.length + ' losing their last link</b><div class="row">' + (!sim.has(t.id)?'<button class="action" data-sim-one="' + esc(t.id) + '">Simulate resolving ' + esc(t.id) + '</button>':'') + '<button class="action" data-do="reset">Reset</button></div></div></details>'
    : '<div class="ctxQuote" style="margin-top:14px"><strong>Downstream reach · 0 recorded</strong>No unfinished items cite this record via an explicit <code>blocks</code> link.</div>';
  return hero('What will unblock development?', 'Ranked by work losing its last listed prerequisite, then downstream reach and tracker priority. Counts exclude closed work.', controls) +
    '<div class="queue"><section class="panel"><div class="spread qhead"><h3>' + (qFiltered ? set.length+' of '+modeTotal : set.length) + ' ' + (queueMode==='decisions'?'decisions':'items') + '</h3><select id="sort" aria-label="Rank by"><option value="impact">Impact first</option><option value="priority" ' + (sort==='priority'?'selected':'') + '>Priority first</option></select></div>' + filterStrip +
    '<div class="qscroll" role="region" aria-label="Constraint queue"><div class="qr cap"><span>Prio</span><span>Question or task</span><span>Clears</span><span>Reach</span></div>' +
    set.slice(0, 250).map(a => '<button class="qr" aria-pressed="' + (a===t) + '" data-select="' + esc(a.id) + '"><span class="mono">P' + a.priority + '</span><span><b>' + titleDisplay(a) + '</b><small>' + esc(qRowMeta(a)) + '</small></span><strong>' + (clearsMap.get(a.id)||0) + '</strong><strong>' + (reachMap.get(a.id)||0) + '</strong></button>').join('') +
    (set.length>250?'<p class="small" style="padding:12px">Showing first 250 of ' + set.length + ' items. Narrow queue filters to inspect the rest.</p>':'') + '</div>' +
    '<div class="proof">Clears counts direct dependents with no other pending link. Reach includes longer paths. Use ↑/↓ arrows to triage.' + (data.cycleCount ? ' ' + data.cycleCount + ' dependency cycle edge(s) detected and handled safely.' : '') + '</div></section>' +
    '<section id="question" tabindex="-1" class="panel pad"><div class="spread"><span class="over">Suggested next step</span><button class="action" data-item="' + esc(t.id) + '">' + esc(t.id) + ' ↗</button></div><h2>' + (t.titleWithheld && !g?.title ? titleHtml(t) : esc(label)) + '</h2>' +
    '<div class="impacts">' + badge(t) + '<span class="pill">P' + t.priority + '</span><span class="pill">' + esc(areas[t.area]||'') + '</span><span class="pill ' + ((clearsMap.get(t.id)||0)?'teal':'') + '">Clears ' + (clearsMap.get(t.id)||0) + ' directly</span><span class="pill">Reach ' + affected.length + '</span>' + tags.map(l => '<span class="pill">' + esc(l) + '</span>').join('') + '</div>' +
    '<p class="intro">' + esc(ask) + '</p>' + holdBlock + ctxBlock +
    (pre.length ? '<h3>First resolve</h3>' + pre.map(x => itemRow(x, statusLabel(x))).join('') : '') +
    '<div class="todo"><b>What follows</b><p>' + esc(after) + '</p></div>' +
    (direct.length ? '<div class="direct"><small>Direct dependents · ' + direct.length + '</small>' + direct.map(x => itemRow(x, pending(x).length===1?'Last listed blocker':(pending(x).length-1)+' other pending')).join('') + '</div>' : '') +
    simSection +
    '<div class="divider"></div><div class="spread"><h3>Feedback</h3><select id="intentNote" aria-label="Feedback type">' + ['Question','Suggestion','Concern','Context'].map(k => '<option ' + (draft.intent===k?'selected':'') + '>' + k + '</option>').join('') + '</select></div>' +
    '<form id="note"><textarea class="noteBox" maxlength="450" id="thought" required aria-label="Your feedback" placeholder="Add an advisory note. Omit secrets.">' + esc(draft.text) + '</textarea><div class="spread"><small>' + (data.enableFeedback ? 'Local advisory note · never modifies source tracker' : 'Run with --serve to enable local feedback notes') + '</small><button class="btn dark" type="submit" ' + (saving||!data.enableFeedback?'disabled':'') + '>' + (saving===t.id?'Recording…':'Save feedback') + '</button></div></form>' +
    '<div role="status" id="feedback-status">' + esc(notice.get(t.id)||readState) + '</div><div id="pastNotes">' + historyOf(t) + '</div></section></div>';
}

const effortOf = arr => arr.reduce((s,t) => s + (t.kind==='epic' ? 0 : (hours[t.kind]??0)), 0);
const effortLabel = arr => modelEffort ? (arr.some(t => t.kind!=='epic') ? fmt(effortOf(arr)) + ' h' : 'Excluded') : 'Unknown';
function effortFormula(arr) {
  const parts = Object.entries(hours).map(([k,v]) => { const n = arr.filter(t => t.kind===k).length; return n ? n + ' ' + k + (n===1?'':'s') + ' × ' + fmt(v) + ' h' : ''; }).filter(Boolean);
  const ep = arr.filter(t => t.kind==='epic').length;
  return (parts.length ? parts.join(' + ') + ' = ' + fmt(effortOf(arr)) + ' h' : '0 h') + (ep ? ' · ' + ep + ' epic' + (ep===1?'':'s') + ' excluded' : '');
}
function demoUsage() {
  const u = data.syntheticUsage; if (!u) return '';
  const models = u.events.filter(e => e.kind==='model'), tools = u.events.filter(e => e.kind==='tool');
  const cols = ['input','output','cacheRead','cacheWrite'];
  const toolMap = new Map();
  for (const e of tools) { const r = toolMap.get(e.tool)||{tool:e.tool,total:0,ok:0,fail:0}; r.total++; if (e.outcome==='succeeded') r.ok++; else r.fail++; toolMap.set(e.tool,r); }
  const toolRows = [...toolMap.values()].sort((a,b) => b.total-a.total || a.tool.localeCompare(b.tool));
  return '<div class="demo"><b>' + esc(u.label) + '</b><p class="small">' + esc(u.note) + '</p><h4>Model tokens &amp; estimated cost</h4><div class="scroll"><table><thead><tr><th>Model</th><th>Calls</th><th>In</th><th>Out</th><th>Cache read</th><th>Cache %</th><th>Cache write</th><th>Est. cost</th></tr></thead><tbody>' +
    Object.entries(u.rates).map(([name,rate]) => {
      const m = models.filter(e => e.model===name);
      const sums = cols.map(k => m.reduce((v,e) => v + (e[k]??0), 0));
      const complete = cols.map(k => m.every(e => Number.isFinite(e[k])));
      const pct = sums[0] ? Math.round(100*sums[2]/sums[0]) + '%' : '—';
      const price = sums.reduce((tot,n,i) => tot + n*rate[i], 0) / 1e6;
      return '<tr><th>' + esc(name) + '</th><td>' + m.length + '</td><td>' + fmt(sums[0]) + (complete[0]?'':'+') + '</td><td>' + fmt(sums[1]) + (complete[1]?'':'+') + '</td><td>' + fmt(sums[2]) + (complete[2]?'':'+') + '</td><td>' + pct + '</td><td>' + fmt(sums[3]) + (complete[3]?'':'+') + '</td><td>' + (complete.every(Boolean)?'':'≥ ') + '$' + price.toFixed(5) + '</td></tr>';
    }).join('') + '</tbody></table></div><h4>Tool calls · ' + tools.length + ' recorded</h4><div class="scroll"><table><thead><tr><th>Tool</th><th>Calls</th><th>Succeeded</th><th>Failed / other</th></tr></thead><tbody>' +
    toolRows.map(r => '<tr><th class="mono">' + esc(r.tool) + '</th><td>' + r.total + '</td><td>' + r.ok + '</td><td class="' + (r.fail?'toolFail':'') + '">' + (r.fail||'0') + '</td></tr>').join('') + '</tbody></table></div></div>';
}
let _changeGroups = [];
function changesView() {
  const prevMs = data.previous ? Date.parse(data.previous) : null;
  const added = prevMs !== null ? items.filter(t => Date.parse(t.created) > prevMs) : items;
  const finished = prevMs !== null ? closed.filter(t => t.closed && Date.parse(t.closed) > prevMs) : closed;
  const earlier = prevMs !== null ? items.filter(t => t.old && t.old !== 'closed') : [];
  const both = prevMs !== null ? added.filter(t => isClosed(t) && t.closed && Date.parse(t.closed) > prevMs) : [];
  const scope = entire ? items : added, list = entire ? closed : finished;
  let capRule = null;
  if (data.capability) { try { capRule = new RegExp(data.capability.pattern, 'g'); } catch { capRule = null; } }
  const capOf = t => {
    if (!capRule) return areas[t.area] || 'Other work';
    const tags = [...new Set(t.name.match(capRule) || [])];
    return tags.length > 1 ? 'Multiple capabilities' : tags.length ? tags[0] + ' · ' + (data.capability.names[tags[0]] || 'Other') : 'No named capability';
  };
  const buckets = new Map();
  for (const t of list) { const k = category==='area' ? (areas[t.area]||'Other work') : capOf(t); const a = buckets.get(k)||[]; a.push(t); buckets.set(k,a); }
  const groups = [...buckets].map(([area,a]) => ({area,a})).sort((x,y) => y.a.length - x.a.length);
  _changeGroups = groups;
  const maxG = groups.length ? Math.max(1, groups[0].a.length) : 1;
  const net = live.length - earlier.length;
  const flowLine = (!entire && prevMs !== null) ? '<div class="flowNote"><span><strong>Queue flow:</strong> ' + earlier.length + ' earlier + ' + added.length + ' created − ' + finished.length + ' closed = <strong>' + live.length + ' unfinished</strong> (' + (net>=0?'+':'') + net + ' net)</span>' + group('Created and closed in window', both, 'action', both.length + ' created &amp; closed in window ↗') + '</div>' : '';
  const windowToggle = prevMs !== null ? '<div class="seg"><button data-window="recent" class="' + (entire?'':'on') + '">Since last capture</button><button data-window="all" class="' + (entire?'on':'') + '">All work</button></div>' : '';
  const desc = entire || prevMs === null ? 'All captured work through ' + dateFmt(data.at) + ', ' + clockFmt(data.at) + ' UTC.' : dateFmt(data.previous) + ' ' + clockFmt(data.previous) + ' → ' + dateFmt(data.at) + ' ' + clockFmt(data.at) + ' UTC. Unfinished queue moved from ' + earlier.length + ' to ' + live.length + '.';
  return hero('What changed in ' + data.project.name + '?', desc, windowToggle) +
    '<div class="panel pad metricbar">' + metricBox('Created', scope) + metricBox('Closed records', list) + metricBox('Closed features', list.filter(t=>t.kind==='feature')) + metricBox('With commit references', list.filter(t=>t.refs.length)) + metricBox('Unfinished now', live) + '</div>' + flowLine +
    '<div class="review"><div class="panel pad"><div class="spread"><h2>Completed work</h2>' + (capRule ? '<select id="category" aria-label="Group completions by"><option value="area">Workstream area</option><option value="cap" ' + (category==='cap'?'selected':'') + '>Capability ID</option></select>' : '<small>By workstream area</small>') + '</div><div class="types">' + kindsPresent.map(k => { const a = list.filter(t => t.kind===k); return a.length ? group(k+' · closed', a, 'chip', esc(k) + ' · ' + a.length + ' ↗') : ''; }).join('') + '</div><div class="matrixRow cap"><span>' + (category==='area'?'Area':'Capability') + '</span><span>Closures</span><span>Items</span><span>' + (modelEffort?'Modeled':'Est. effort') + '</span></div>' +
    (groups.map(({area,a},idx) => group(area+' · closed', a, 'matrixRow', '<b>' + esc(area) + '</b><div class="mini"><i style="width:' + (100*a.length/maxG) + '%"></i></div><b>' + a.length + '</b><span data-effort-row="' + idx + '">' + effortLabel(a) + '</span>')).join('') || '<p class="small" style="padding:14px 0">No closed records in this window.</p>') +
    '<div class="divider"></div><a href="#mix" class="action">Explore activity over time →</a></div>' +
    '<div class="stack"><div class="panel pad"><div class="spread"><h2>Estimated effort</h2><div class="row" style="gap:8px"><span class="pill ' + (modelEffort?'warn':'') + '">' + (modelEffort?'Modeled · session only':'Not reported') + '</span><strong id="effortTotal">' + effortLabel(list) + '</strong></div></div><p class="small intro">No per-item effort estimates were supplied. Model hours from your own assumptions below. Epics are excluded to avoid double counting.</p><label class="switch"><input type="checkbox" id="loe" ' + (modelEffort?'checked':'') + '> Model effort for this session</label>' +
    (modelEffort ? '<div class="assume"><div class="spread"><small>Illustrative hours per record · updates live</small><button type="button" class="action" data-do="resetHours">Reset defaults</button></div><form id="hours">' + Object.entries(hours).map(([k,v]) => '<label>' + esc(k) + '<input required type="number" min="0" max="10000" step="0.25" name="' + esc(k) + '" value="' + v + '"></label>').join('') + '<button class="btn dark">Apply</button></form><div class="formula" id="effortFormula">' + effortFormula(list) + '</div><small style="display:block;margin-top:8px">Scenario only. No measured labor or elapsed time is used.</small></div>' : '') + '</div>' +
    '<div class="panel pad"><div class="spread"><h2>AI usage</h2><small>Unknown · no linked runs</small></div><div class="telemetry">' + ['Models','Input / output','Cache read / write','Est. cost'].map(l => '<div><small>' + l + '</small><b>—</b></div>').join('') + '</div><p class="small intro">Usage, model rates and tool calls were not part of this capture. Missing totals stay unknown.</p>' +
    (data.syntheticUsage ? '<button class="action" data-do="sample">' + (sample?'Hide synthetic example':'Show synthetic usage example') + ' →</button>' + (sample?demoUsage():'') : '') + '</div></div></div>' +
    (data.project.tracker === 'git-only' && !items.length ? recentCommitsPanel() : '<div class="delta">' + [['New and unfinished', scope.filter(t=>!isClosed(t))],['Recently closed', list],['In progress now', live.filter(t=>t.status==='in_progress')]].map(([l,a]) => '<div class="panel pad"><h3>' + l + '</h3>' + ([...a].sort((x,y)=>(y.closed||y.created).localeCompare(x.closed||x.created)).slice(0,3).map(t => itemRow(t, t.id)).join('') || '<p class="small">None in this window.</p>') + group(l, a, 'action', 'See ' + a.length + ' records ↗') + '</div>').join('') + '</div>');
}

// Modal, Browse & Work Detail
const show = (title, body) => {
  if (!modal.open) lastTrigger = document.activeElement;
  modal.classList.remove('wide');
  if (!body.includes('class="workDetail"')) { activeItem = null; previousItems = []; }
  modal.innerHTML = '<div class="sticky spread"><h2>' + esc(title) + '</h2><button class="close" aria-label="Close" data-do="close">×</button></div><div class="pad">' + body + '</div>';
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector('.close').focus({preventScroll:true});
};
function browse(title, arr, term='', filter='all', opts={}) {
  const o = {kind:opts.kind||'all', priority:opts.priority||'all', area:opts.area||'all', label:opts.label||'all', assignee:opts.assignee||'all'};
  const pool = arr.slice().sort((a,b) => (b.closed||b.created).localeCompare(a.closed||a.created));
  show(title, '<div class="row"><input type="search" aria-label="Search records" placeholder="Search ID, title, details, tag or assignee" style="flex:1;min-width:130px" id="query"><select id="filter" aria-label="Displayed status"><option value="all">All statuses</option>' + ['Unfinished','Ready','Waiting','In progress','Blocked','Open','Deferred','Closed'].map(k => '<option>' + k + '</option>').join('') + '</select></div>' +
    '<div class="bfilters"><select id="bKind" aria-label="Filter by type"><option value="all">All types</option>' + kindsPresent.map(k => '<option value="' + esc(k) + '">' + esc(k[0].toUpperCase()+k.slice(1)) + 's</option>').join('') + '</select><select id="bPrio" aria-label="Filter by priority"><option value="all">All priorities</option>' + priosPresent.map(p => '<option value="' + p + '">P' + p + '</option>').join('') + '</select><select id="bArea" aria-label="Filter by area"><option value="all">All areas</option>' + areas.map((n,i) => '<option value="' + i + '">' + esc(n) + '</option>').join('') + '</select><select id="bLabel" aria-label="Filter by tag">' + labelOpts(o.label) + '</select><select id="bAssignee" aria-label="Filter by assignee">' + assigneeOpts(o.assignee) + '</select></div>' +
    '<div class="spread" style="margin-top:10px"><p class="small" id="shown"></p><button class="action" id="bClear" hidden>Clear filters</button></div><div class="results"></div>');
  $('#query').value = term; $('#filter').value = filter; $('#bKind').value = o.kind; $('#bPrio').value = o.priority; $('#bArea').value = o.area; $('#bLabel').value = o.label; $('#bAssignee').value = o.assignee;
  function update() {
    const text = $('#query').value, choice = $('#filter').value;
    const cur = {kind:$('#bKind').value, priority:$('#bPrio').value, area:$('#bArea').value, label:$('#bLabel').value, assignee:$('#bAssignee').value};
    const results = pool.filter(t => matchesFacet(t, {status:choice, ...cur, text:text.trim()}));
    const active = choice!=='all' || Boolean(text.trim()) || Object.values(cur).some(v => v!=='all');
    $('#bClear').hidden = !active;
    $('#shown').textContent = results.length + ' of ' + pool.length + ' records · status at capture';
    $('.results').innerHTML = results.length ? records(results) : '<p class="small" style="padding:18px 0">No records match the current filters.</p>';
    back = () => browse(title, arr, text, choice, cur);
  }
  update();
  $('#query').oninput = update;
  for (const id of ['filter','bKind','bPrio','bArea','bLabel','bAssignee']) $('#'+id).onchange = update;
  $('#bClear').onclick = () => { $('#query').value = ''; for (const id of ['filter','bKind','bPrio','bArea','bLabel','bAssignee']) $('#'+id).value = 'all'; update(); $('#query').focus({preventScroll:true}); };
}

const eventNames = {created:'Created',claimed:'Claimed',unclaimed:'Released by worker',status_changed:'Status changed',closed:'Closed',reopened:'Reopened',updated:'Updated',dependency_added:'Dependency added',dependency_removed:'Dependency removed',label_added:'Label added',label_removed:'Label removed'};
const tabLabels = ['Overview','Timeline','Evidence','Discussion','Execution','Relationships'];
const displayField = (t,v,m,compacted=false) => '<section class="fieldText"><h3>' + t + '</h3><div class="prose ' + (v?'':'missing') + '">' + (v===undefined && compacted ? '<span class="missing">Omitted in compact HTML; see snapshot.json.</span>' : clean(v,m)) + '</div></section>';
const timelineHtml = (x, compact=false) => {
  const list = (x.events||[]).map(e => ({...e, caption: e.fields?.map(f => f.replaceAll('_',' ')).join(', ')}));
  for (const c of (x.comments||[])) list.push({...c, type:'comment', caption:'Source comment'});
  const sorted = list.sort((a,b) => Date.parse(b.time) - Date.parse(a.time));
  if (!sorted.length) return '<p class="hush">' + (data.coverage.historyCollected===false ? 'Per-item event history was skipped in this capture (re-run without --no-history).' : x.compacted ? 'Events omitted in compact HTML; see snapshot.json.' : 'No tracker events recorded at capture.') + '</p>';
  return '<ol class="events">' + (compact?sorted.slice(0,3):sorted).map(e => '<li class="' + esc(e.type) + '"><div class="spread"><b>' + esc(eventNames[e.type]||e.type||'Event') + (e.caption?' · '+esc(e.caption):'') + '</b><small>' + stampFmt(e.time) + '</small></div><div class="who">' + clean(e.actor,'Actor not recorded') + (e.to!==undefined || e.from!==undefined ? '<span class="transition">' + (e.from!==undefined ? clean(e.from,'unknown') + ' → ' : '') + clean(e.to,'unknown') + '</span>' : '') + '</div>' + (e.related?'<button class="action" data-item="' + esc(e.related) + '">' + esc(e.related) + ' ↗</button>':'') + (e.type==='comment'&&!compact?'<p class="prose">' + clean(e.text) + '</p>':'') + '</li>').join('') + '</ol>';
};
const relatedOf = t => [['Parent', t.parent && get(t.parent) ? [get(t.parent)] : []], ['Children', epicKidsMap.get(t.id) || []], ['Requires', t.requires.map(get).filter(Boolean)], ['Dependents', allDepsMap.get(t.id) || []]];
function openItem(t, tab='Overview', via=false) {
  if (!t) return;
  if (via && modal.open && activeItem && activeItem !== t) previousItems.push([activeItem, activeTab, modal.scrollTop]);
  activeItem = t; activeTab = tab;
  const x = detailOf(t), n = notes.filter(q => q.id === t.id).length, rel = relatedOf(t), inLab = queueSet.has(t.id);
  const counts = [null, (x.events?.length||0)+(x.comments?.length||0), t.refs.length, n+(x.comments?.length||0)+Number(x.notes!==undefined&&x.notes!==''), null, rel.reduce((s,[,v])=>s+v.length,0)];
  const pairOf = (k,v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  let body = '';
  if (tab === 'Overview') {
    body = '<div class="reportGrid"><div>' + displayField('Description', x.description, undefined, x.compacted) + displayField('Acceptance criteria', x.acceptance_criteria, undefined, x.compacted) + (isClosed(t) ? displayField('Closure reason', x.close_reason, undefined, x.compacted) : '') + (x.design !== undefined ? displayField('Design', x.design, undefined, x.compacted) : '') + '<div class="detailActions"><button class="action" data-pane="Discussion">Read notes and feedback →</button>' + (inLab ? '<button class="action" data-jump="' + esc(t.id) + '">Inspect in Dependency lab →</button>' : '') + '</div></div><aside class="facts"><dl>' +
      pairOf('Assignee', clean(x.assignee,'Not supplied')) + pairOf('Created by', clean(x.created_by)) + pairOf('Created', stampFmt(t.created)) + pairOf('Started', stampFmt(x.started)) + (t.closed ? pairOf('Closed', stampFmt(t.closed)) : '') + (t.defer ? pairOf('Deferred until', stampFmt(t.defer)) : '') +
      (x.labels?.length ? pairOf('Labels', x.labels.map(v => '<span class="label">' + clean(v) + '</span>').join(' ')) : '') +
      (t.parent ? pairOf('Parent', '<button data-item="' + esc(t.parent) + '" class="action">' + esc(t.parent) + ' ↗</button>') : '') +
      '</dl><div class="divider"></div><h3>Recent activity</h3>' + timelineHtml(x, true) + '<button class="action" data-pane="Timeline">Full timeline →</button></aside></div>';
  } else if (tab === 'Timeline') {
    body = '<div class="spread"><h3>Activity · newest first</h3><small>UTC · tracker events</small></div>' + timelineHtml(x);
  } else if (tab === 'Evidence') {
    const commits = t.refs.length ? t.refs.map(h => {
      const info = data.gitrefs[h] || {};
      const inner = '<div class="spread"><strong class="mono">' + esc(h.slice(0,9)) + (repoUrl ? ' ↗' : '') + '</strong><small>' + stampFmt(info.time) + '</small></div><p>' + clean(info.subject) + '</p>';
      return repoUrl ? '<a class="commit" href="' + esc(repoUrl) + '/commit/' + esc(h) + '" target="_blank" rel="noreferrer noopener">' + inner + '</a>' : '<div class="commit">' + inner + '</div>';
    }).join('') : '<p class="hush">No matching work ID in the captured commit subjects. Other evidence may exist.</p>';
    body = displayField('Closure reason', x.close_reason, isClosed(t)?'No closure text supplied.':'Work was still open at capture.', x.compacted) + '<h3>Referenced commits · ' + t.refs.length + '</h3><p class="hush">Exact ID mentions in commit subjects. A mention alone cannot establish verification or release.</p>' + commits + '<h3>Verification</h3><p class="hush">Independent test evidence was not collected in this capture.</p>';
  } else if (tab === 'Discussion') {
    const v = drafts.get(t.id) || {intent:'Question', text:''};
    body = '<section><div class="spread"><h3>Trajectory feedback</h3><select id="detailIntent" aria-label="Feedback type">' + ['Question','Suggestion','Concern','Context'].map(k => '<option ' + (k===v.intent?'selected':'') + '>' + k + '</option>').join('') + '</select></div><form id="detailForm" data-note-id="' + esc(t.id) + '"><textarea class="noteBox" id="detailThought" maxlength="450" required aria-label="Your feedback on this work" placeholder="Add an advisory note. Omit secrets.">' + esc(v.text) + '</textarea><div class="spread"><small>' + (data.enableFeedback ? 'Stored locally · advisory only' : 'Run with --serve to enable local feedback notes') + '</small><button class="btn dark" ' + (saving||!data.enableFeedback?'disabled':'') + '>' + (saving===t.id?'Recording…':'Save feedback') + '</button></div></form><div id="detailNotice" role="status" class="small"></div><div id="detailHistory">' + (historyOf(t) || '<p class="hush">No Trajectory notes yet.</p>') + '</div></section><div class="divider"></div>' + displayField('Source notes', x.notes, 'No notes supplied by the tracker.', x.compacted) + '<h3>Source comments · ' + (x.comments?.length||0) + '</h3>' + ((x.comments||[]).map(c => '<div class="past"><small>' + clean(c.actor) + ' · ' + stampFmt(c.time) + '</small><p class="prose">' + clean(c.text) + '</p></div>').join('') || '<p class="hush">' + (data.coverage.historyCollected===false ? 'Comments skipped in this capture (re-run without --no-history).' : x.compacted ? 'Comments omitted in compact HTML; see snapshot.json.' : 'No comments recorded at capture.') + '</p>');
  } else if (tab === 'Execution') {
    const withheldActors = [x.created_by, x.assignee, ...(x.events||[]).map(e=>e.actor)].filter(v => v === null).length;
    const actors = [...new Set([x.created_by, x.assignee, ...(x.events||[]).map(e=>e.actor)].filter(v => typeof v === 'string' && v.length > 0))];
    const countsArr = actors.map(p => [p, (x.events||[]).filter(e=>e.actor===p).length]).sort((a,b)=>b[1]-a[1]);
    body = '<h3>Recorded actors</h3><p class="hush">Event counts include administrative updates. A tracker identity does not establish model use or labor.</p>' + (countsArr.map(([p,cnt]) => '<div class="person"><span>' + esc(p) + '</span><small>' + cnt + ' events</small></div>').join('') || (withheldActors ? '<p class="withheld">Withheld by screening</p>' : '<p class="hush">Actors unknown</p>')) + (withheldActors && countsArr.length ? '<p class="small" style="margin-top:8px"><span class="withheld">' + withheldActors + ' actor field(s) withheld</span></p>' : '') + '<div class="divider"></div><h3>AI execution</h3><div class="usage">' + ['Model','Input / output','Cache read / write','Tool calls','Estimated cost','Logged effort'].map(k => '<div><small>' + k + '</small><strong>Unknown</strong></div>').join('') + '</div><p class="hush">No linked development runs or effort reports were included in this capture.</p>';
  } else {
    body = '<p class="hush">Recorded links at capture. Parentage and dependency are separate relationships.</p>' + (inLab ? '<div class="detailActions" style="margin:12px 0 18px"><button class="action" data-jump="' + esc(t.id) + '">Inspect in Dependency lab →</button></div>' : '') + rel.map(([k,v]) => '<section class="fieldText"><h3>' + k + ' · ' + v.length + '</h3>' + (v.length ? records(v) : '<small>No recorded links</small>') + '</section>').join('');
  }
  show(t.id, '<article class="workDetail"><div class="spread"><div class="row">' + badge(t) + '<small>P' + t.priority + ' · ' + esc(t.kind) + ' · ' + esc(areas[t.area]||'') + '</small></div><small>' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</small></div><h2 class="workTitle">' + titleHtml(t) + '</h2><nav class="detailTabs" aria-label="Work detail">' + tabLabels.map((name,i) => '<button data-pane="' + name + '" aria-pressed="' + (name===tab) + '">' + name + (counts[i]===null?'':' <span>'+counts[i]+'</span>') + '</button>').join('') + '</nav><div class="tabContent">' + (data.lost.includes(t.id)?'<p class="holdNote">State could not be reconstructed as of capture cutoff.</p>':'') + (x.compacted?'<p class="ctxQuote"><strong>Compact HTML view</strong>Prose omitted for items closed more than ' + data.compactClosedDays + ' days before capture (withheld markers preserved). See <code>snapshot.json</code> for full text.</p>':'') + body + '</div></article>');
  const top = modal.querySelector('.sticky h2');
  top.insertAdjacentHTML('beforebegin', '<button data-do="detailBack" class="action">' + (previousItems.length?'← Previous item':back?'← Results':'← Return') + '</button>');
  top.insertAdjacentHTML('afterend', '<button class="copyBtn" data-copy-id="' + esc(t.id) + '" aria-label="Copy ID ' + esc(t.id) + '">Copy ID</button><a class="mono directLink" href="#work/' + encodeURIComponent(t.id) + '" target="_blank" rel="noopener">Open link ↗</a>');
  modal.classList.add('wide');
  updateFeedback();
}
function sourcesModal() {
  const c = data.coverage;
  show('Sources and limits', '<div class="proposal"><h3>Capture</h3><p>' + esc(data.project.name) + ' · tracker: ' + esc(data.project.tracker) + (data.sha ? ' · HEAD ' + esc(data.sha.slice(0,12)) : ' · no Git revision') + ' · captured ' + dateFmt(data.at) + ' ' + clockFmt(data.at) + ' UTC.</p>' +
    '<p>' + c.totalItems + ' work items (' + closed.length + ' closed, ' + live.length + ' unfinished). ' + c.commitsMatchingItems + ' item(s) matched IDs across ' + c.totalCommitsScanned + ' scanned commit subject(s). Mentions and closures never prove delivery or verification.</p>' +
    '<h3>Screening &amp; epistemic honesty (SEC-5, VIS-2)</h3><p>' + c.withheldTitles + ' title(s) and ' + c.withheldFields + ' text field(s) were withheld by secret/active-content screening. ' + (c.reconstructedItems ? c.reconstructedItems + ' record(s) reconstructed as of cutoff; ' : '') + (c.missingHistoryItems ? c.missingHistoryItems + ' missing history. ' : '') + (data.compactedClosedCount ? data.compactedClosedCount + ' older closed item(s) (&gt;' + data.compactClosedDays + ' days) compacted in HTML (lossless in snapshot.json). ' : '') + 'Missing effort, cost, and AI usage remain Unknown.</p>' +
    '<h3>Classification</h3><p>Workstream areas are ' + (data.areaSource==='overlay'?'configured via overlay':'auto-derived from epics and labels') + '. Bets are ' + (data.bets.some(b=>b.origin==='editorial')?'editorial proposals':'auto-grouped candidates') + ', never tracker commitments.</p>' +
    (data.digest ? '<small class="mono" style="overflow-wrap:anywhere">Snapshot SHA-256 · ' + esc(data.digest) + '</small>' : '') + '</div>');
}

// Feedback API (active only when --serve)
async function endpoint(body) {
  const r = await fetch('/feedback', {method:body?'POST':'GET', cache:'no-store', headers:{'X-Trajectory':'feedback-v1', ...(body?{'Content-Type':'application/json'}:{})}, body:body?JSON.stringify(body):undefined});
  if (!r.ok) throw Error('unconfirmed');
  return r.json();
}
function updateFeedback() {
  if ($('#pastNotes') && current) { $('#pastNotes').innerHTML = historyOf(current); $('#feedback-status').textContent = notice.get(current.id) || readState; }
  const count = $('.detailTabs [data-pane="Discussion"] span');
  if (count && activeItem) { const x = detailOf(activeItem); count.textContent = notes.filter(q=>q.id===activeItem.id).length + (x.comments?.length||0) + Number(Boolean(x.notes)); }
  const f = $('#detailForm');
  if (f) { const t = get(f.dataset.noteId); if (t) { $('#detailNotice').textContent = notice.get(t.id) || readState; $('#detailHistory').innerHTML = historyOf(t) || (!readState ? '<p class="hush">No Trajectory notes yet.</p>' : ''); } }
}
async function refreshNotes() {
  if (!data.enableFeedback) return;
  try { notes = await endpoint(); readState = ''; } catch { readState = 'Feedback could not be loaded. Reload to retry.'; }
  updateFeedback();
}
function remember(detail=false) {
  const id = detail ? $('#detailForm')?.dataset.noteId : current?.id;
  if (!id) return null;
  const el = $(detail ? '#detailThought' : '#thought'), sel = $(detail ? '#detailIntent' : '#intentNote');
  if (!el || !sel) return id;
  drafts.set(id, {text: el.value, intent: sel.value});
  return id;
}

function render() {
  const hash = location.hash.slice(1);
  const effectiveHash = hash.startsWith('work/') ? lastTab : hash;
  pos = Math.max(0, tabs.indexOf(effectiveHash));
  if (!hash.startsWith('work/')) lastTab = tabs[pos];
  document.title = 'Trajectory · ' + data.project.name + ' · ' + tabNames[pos];
  drill = [];
  const body = [betsView, mixView, labView, changesView][pos]();
  app.innerHTML = '<div class="top"><div class="wrap"><div class="brand">' + logo + 'Trajectory</div><span class="project">' + esc(data.project.name) + '</span><small class="hide">' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</small><div class="tools row">' + themeControl() + '<button data-do="all" class="btn corpus">Browse ' + items.length + ' records <kbd aria-hidden="true">/</kbd></button><button class="action" data-do="sources">Sources</button></div></div></div>' +
    '<main class="wrap"><nav class="tabs" aria-label="Project views">' + tabs.map((h,i) => '<a href="#' + h + '" ' + (i===pos?'class="active" aria-current="page"':'') + '>' + tabNames[i] + '</a>').join('') + '</nav>' + body +
    '<footer class="spread"><div class="row">' + (items.some(t=>t.kind==='epic')?'<button class="action" data-do="epics">Browse epics</button>':'') + '<button data-do="sources">Sources &amp; limits</button></div><span>' + (data.enableFeedback?'Local served study':'Offline snapshot') + ' · ' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</span><a class="action" href="#' + tabs[(pos+1)%4] + '">Next · ' + tabNames[(pos+1)%4] + ' →</a></footer></main>';
  if ($('.scroll') && innerWidth <= 760) $('.scroll').scrollLeft = $('.scroll').scrollWidth;
}
function showDirect() {
  if (!location.hash.startsWith('#work/')) return;
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(6)); } catch { return; }
  const target = by.get(id);
  if (target) { back = null; previousItems = []; openItem(target); }
}
function clearDirect() { if (location.hash.startsWith('#work/')) history.replaceState(history.state, '', '#' + (lastTab || 'bets')); }
function dismiss() { clearDirect(); modal.close(); }
function syncEffort() {
  const prevMs = data.previous ? Date.parse(data.previous) : null;
  const list = entire || prevMs === null ? closed : closed.filter(t => t.closed && Date.parse(t.closed) > prevMs);
  if ($('#effortTotal')) $('#effortTotal').textContent = effortLabel(list);
  if ($('#effortFormula')) $('#effortFormula').textContent = effortFormula(list);
  for (const el of document.querySelectorAll('[data-effort-row]')) {
    const g = _changeGroups[Number(el.dataset.effortRow)]; if (g) el.textContent = effortLabel(g.a);
  }
}

// Events
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return;
  if (b.tagName === 'A') { if (modal.open && b.target !== '_blank') dismiss(); return; }
  const d = b.dataset;
  if (d.item) { if (!modal.open) { back = null; previousItems = []; activeItem = null; } openItem(get(d.item), 'Overview', true); return; }
  if (d.pane && activeItem) { const tab = d.pane; openItem(activeItem, tab); const btn = modal.querySelector('.detailTabs [data-pane="' + tab + '"]'); btn?.focus({preventScroll:true}); btn?.scrollIntoView({block:'nearest',inline:'nearest'}); return; }
  if (d.do === 'detailBack') { if (previousItems.length) { const [t,tab,y] = previousItems.pop(); openItem(t,tab); modal.scrollTop = y; } else if (back) back(); else dismiss(); return; }
  if (d.copyId) {
    const id = d.copyId;
    const fb = () => { const ta = document.createElement('textarea'); ta.value = id; ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok; };
    const doneCopy = ok => { b.textContent = ok ? 'Copied' : 'Select ID'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy ID'; }, 1600); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(id).then(() => doneCopy(true), () => doneCopy(fb())); else doneCopy(fb());
    return;
  }
  if (d.group !== undefined) { const g = drill[Number(d.group)]; if (g) browse(g[0], g[1]); return; }
  if (d.bet !== undefined) { bet = Number(d.bet); render(); $('[data-bet="' + bet + '"]')?.focus({preventScroll:true}); return; }
  if (d.metric) { metric = d.metric; render(); $('[data-metric="' + metric + '"]')?.focus({preventScroll:true}); return; }
  if (d.jump) { const target = get(d.jump); if (target) { current = target; queueMode = target.kind==='decision'?'decisions':'work'; qArea='all'; qBlock='all'; qSearch=''; sim.clear(); } if (modal.open) modal.close(); if (location.hash==='#gates') render(); else location.hash='gates'; return; }
  if (d.gotoQueue) { queueMode = d.gotoQueue; qArea='all'; qBlock='all'; qSearch=''; sim.clear(); if (location.hash==='#gates') render(); else location.hash='gates'; return; }
  if (d.mixArea !== undefined) { mixArea = String(d.mixArea); mixStatus='all'; mixPrio='all'; mixLabel='all'; mixAssignee='all'; mixQuery=''; kind='all'; if (location.hash==='#mix') render(); else location.hash='mix'; return; }
  if (d.select) { current = get(d.select); sim.clear(); const y = $('.qscroll')?.scrollTop||0; render(); const qs = $('.qscroll'); if (qs) qs.scrollTop = y; $('#question')?.focus({preventScroll:true}); if (innerWidth<=1000) $('#question')?.scrollIntoView(); return; }
  if (d.queue) { queueMode = d.queue; sim.clear(); render(); return; }
  if (d.window) { entire = d.window==='all'; render(); return; }
  if (d.simOne) { sim.add(d.simOne); render(); const sc = $('.scenario'); if (sc) sc.open = true; $('[data-sim="' + escSel(d.simOne) + '"]')?.focus({preventScroll:true}); return; }
  switch (d.do) {
    case 'all': browse(data.project.name + ' · full corpus', items); break;
    case 'epics': browse('Epics', items.filter(t => t.kind==='epic')); break;
    case 'sources': sourcesModal(); break;
    case 'sample': sample = !sample; render(); break;
    case 'close': dismiss(); break;
    case 'reset': sim.clear(); render(); break;
    case 'resetMix': kind='all'; mixStatus='all'; mixPrio='all'; mixLabel='all'; mixAssignee='all'; mixArea='all'; mixQuery=''; render(); $('#kind')?.focus({preventScroll:true}); break;
    case 'resetQueue': qArea='all'; qBlock='all'; qSearch=''; render(); $('#qSearch')?.focus({preventScroll:true}); break;
    case 'resetHours': Object.assign(hours, defaultHours); render(); $('#loe')?.focus({preventScroll:true}); break;
  }
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-theme-choice]')) { theme = e.target.value; setTheme(); try { localStorage.setItem(themeKey, theme); } catch {} return; }
  const id = e.target.dataset.sim;
  if (id) { if (e.target.checked) sim.add(id); else sim.delete(id); render(); const sc = $('.scenario'); if (sc) sc.open = true; $('[data-sim="' + escSel(id) + '"]')?.focus({preventScroll:true}); return; }
  switch (e.target.id) {
    case 'kind': kind = e.target.value; render(); $('#kind')?.focus({preventScroll:true}); break;
    case 'mixStatus': mixStatus = e.target.value; render(); $('#mixStatus')?.focus({preventScroll:true}); break;
    case 'mixPrio': mixPrio = e.target.value; render(); $('#mixPrio')?.focus({preventScroll:true}); break;
    case 'mixArea': mixArea = e.target.value; render(); $('#mixArea')?.focus({preventScroll:true}); break;
    case 'mixLabel': mixLabel = e.target.value; render(); $('#mixLabel')?.focus({preventScroll:true}); break;
    case 'mixAssignee': mixAssignee = e.target.value; render(); $('#mixAssignee')?.focus({preventScroll:true}); break;
    case 'qArea': qArea = e.target.value; sim.clear(); render(); $('#qArea')?.focus({preventScroll:true}); break;
    case 'qBlock': qBlock = e.target.value; sim.clear(); render(); $('#qBlock')?.focus({preventScroll:true}); break;
    case 'category': category = e.target.value; render(); $('#category')?.focus({preventScroll:true}); break;
    case 'sort': sort = e.target.value; render(); $('#sort')?.focus({preventScroll:true}); break;
    case 'loe': modelEffort = e.target.checked; render(); $('#loe')?.focus({preventScroll:true}); break;
    case 'intentNote': remember(false); break;
    case 'detailIntent': remember(true); break;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'mixQuery') { const c = e.target.selectionStart; mixQuery = e.target.value; render(); const el = $('#mixQuery'); if (el) { el.focus({preventScroll:true}); el.setSelectionRange(c,c); } }
  else if (e.target.id === 'qSearch') { const c = e.target.selectionStart; qSearch = e.target.value; sim.clear(); render(); const el = $('#qSearch'); if (el) { el.focus({preventScroll:true}); el.setSelectionRange(c,c); } }
  else if (e.target.id === 'thought') remember(false);
  else if (e.target.id === 'detailThought') remember(true);
  else if (e.target.closest?.('#hours')) { const n = Number(e.target.value); if (Number.isFinite(n)&&n>=0&&n<=10000&&Object.hasOwn(hours,e.target.name)) { hours[e.target.name] = n; syncEffort(); } }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'hours') { e.preventDefault(); const form = new FormData(e.target); for (const k of Object.keys(hours)) hours[k] = Number(form.get(k)); render(); $('#loe')?.focus({preventScroll:true}); return; }
  if (!['note','detailForm'].includes(e.target.id)) return;
  e.preventDefault(); if (saving || !data.enableFeedback) return;
  const id = remember(e.target.id==='detailForm'); if (!id) return;
  const v = drafts.get(id), text = (v?.text||'').trim().replace(/[\\r\\n\\t]+/g,' ');
  if (!text) { notice.set(id, 'Enter a note first.'); updateFeedback(); return; }
  v.request ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
  saving = id; notice.set(id, 'Screening and saving note…'); updateFeedback();
  try {
    const n = await endpoint({id, text, intent: v.intent, request: v.request});
    notes = [n, ...notes.filter(x => x.request !== n.request)];
    notice.set(id, 'Saved locally. Source work is unchanged.');
    drafts.delete(id);
    if ($('#thought') && current?.id===id) $('#thought').value = '';
    if ($('#detailForm')?.dataset.noteId===id && $('#detailThought')) $('#detailThought').value = '';
  } catch { notice.set(id, 'Save unconfirmed. Check for sensitive content, then retry.'); }
  finally { saving = null; updateFeedback(); }
});
document.addEventListener('keydown', e => {
  const active = document.activeElement;
  const typing = active && (active.matches?.('input,textarea,select') || active.isContentEditable);
  if (((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k') || (e.key==='/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !modal.open)) {
    e.preventDefault(); browse(data.project.name + ' · full corpus', items); $('#query')?.focus({preventScroll:true}); return;
  }
  const qr = e.target.closest?.('.qr[data-select]');
  if (qr && (e.key==='ArrowDown'||e.key==='ArrowUp')) {
    e.preventDefault();
    const rows = [...document.querySelectorAll('.qr[data-select]')];
    const next = rows[rows.indexOf(qr) + (e.key==='ArrowDown'?1:-1)];
    if (next) { current = get(next.dataset.select); sim.clear(); const y = $('.qscroll')?.scrollTop||0; render(); const qs = $('.qscroll'); if (qs) qs.scrollTop = y; const btn = document.querySelector('.qr[data-select="' + escSel(current.id) + '"]'); btn?.focus({preventScroll:true}); btn?.scrollIntoView({block:'nearest'}); }
    return;
  }
  const tabBtn = e.target.closest?.('.detailTabs button[data-pane]');
  if (tabBtn && activeItem && (e.key==='ArrowRight'||e.key==='ArrowLeft')) {
    e.preventDefault();
    const next = tabLabels[(tabLabels.indexOf(tabBtn.dataset.pane) + (e.key==='ArrowRight'?1:tabLabels.length-1)) % tabLabels.length];
    openItem(activeItem, next);
    const btn = modal.querySelector('.detailTabs [data-pane="' + next + '"]'); btn?.focus({preventScroll:true}); btn?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
});
modal.addEventListener('cancel', clearDirect);
modal.addEventListener('close', () => { if (lastTrigger && lastTrigger.isConnected && typeof lastTrigger.focus==='function') lastTrigger.focus({preventScroll:true}); lastTrigger = null; });
window.addEventListener('hashchange', () => { render(); showDirect(); window.scrollTo(0,0); });
render(); showDirect(); refreshNotes();
})();
`;
