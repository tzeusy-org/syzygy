import { compileSafePattern } from './areas.js';
import { TRAJECTORY_CLIENT_JS } from './client-source.js';
import { computeWindowSummary, defaultEffortHoursFor, deriveDayAxis } from './delta.js';
import {
  buildDependencyIndex,
  hasReadinessConflict,
  hasUnresolvedDependency,
  isBlocked,
  isReadyToStart,
} from './graph.js';
import { resolveBetsWithIndex } from './overlay.js';
import {
  canonicalizeKeyedEntries,
  compareStrictIsoTimestamps,
  compareText,
  dependencyCoverageState,
  formatScreeningReason,
  isStrictIsoTimestamp,
  isTrackerUnavailable,
  normalizeWorkStatus,
  sortCommitRefsCanonical,
  sortObjectKeysDeep,
  subtractDaysStrictIso,
  type EditorialOverlay,
  type TrajectorySnapshot,
  type WorkDetail,
} from './types.js';

export interface RenderOptions {
  overlay?: EditorialOverlay;
  /** When true, enables same-origin POST/GET /feedback in the browser UI. Default false (offline static HTML). */
  enableFeedback?: boolean;
  /** Per-session loopback auth token embedded only in live served HTML (never in disk static HTML). */
  feedbackToken?: string;
  /** Max trailing days shown in the Work mix heat map. Default 16. */
  maxDays?: number;
  /**
   * Omit large prose bodies and non-withheld comments/events from closed items older than this many days
   * in the embedded HTML payload (snapshot.json remains lossless).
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

/** Compact long prose and non-withheld history while preserving all structured metadata (including assignees; R3-F1 / R3-07 / S-04). */
function compactWorkDetail(det: WorkDetail): WorkDetail & { compacted: true } {
  const withheldComments = det.comments.filter((c) => c.actor === null || c.text === null);
  const withheldEvents = det.events.filter((e) => e.actor === null || e.from === null || e.to === null || e.type === 'withheld');
  return {
    ...det,
    description: det.description === null ? null : undefined,
    acceptance_criteria: det.acceptance_criteria === null ? null : undefined,
    design: det.design === null ? null : undefined,
    notes: det.notes === null ? null : undefined,
    close_reason: det.close_reason === null ? null : undefined,
    comments: withheldComments,
    events: withheldEvents,
    compacted: true,
  };
}

/**
 * Pure, standalone, zero-network HTML renderer for Trajectory.
 * Carries the polished th-design 4-tab UI (#bets, #mix, #gates, #changes, #work/<id>),
 * embeds precomputed dependency metrics from core/graph.ts, and renders a readable <noscript> summary.
 */
export function renderTrajectoryHtml(snapshot: TrajectorySnapshot, options?: RenderOptions): string {
  const overlay = options?.overlay;
  const enableFeedback = options?.enableFeedback === true;
  const maxDays = options?.maxDays ?? 16;
  const compactClosedDays = options?.compactClosedDays ?? (snapshot.items.length > 1000 ? 30 : 0);

  // Canonicalize item order, normalized status, object property insertion order, requires/refs order, and withheld titles BEFORE deriving bets or rendering (VIS-7, R3-01, R4-13, ASR-05).
  const safeItems = [...snapshot.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) =>
      sortObjectKeysDeep({
        ...item,
        status: normalizeWorkStatus(item.status),
        ...(item.old !== undefined ? { old: normalizeWorkStatus(item.old) } : {}),
        ...(item.titleWithheld ? { name: 'Title withheld' } : {}),
        requires: [...new Set(item.requires)].sort(compareText),
        refs: sortCommitRefsCanonical(item.refs, snapshot.gitrefs),
      }),
    );
  // Always build a fresh index from canonicalized safeItems so stale or mutated reuse is impossible (Claude R3-3 / Codex R3-02).
  const index = buildDependencyIndex(safeItems);
  const depCoverage = dependencyCoverageState(snapshot.project.tracker, snapshot.coverage);
  const bets = resolveBetsWithIndex(safeItems, index, overlay, { depCoverage });
  const days = deriveDayAxis(safeItems, snapshot.at, maxDays);

  const sortedDetails: Record<string, WorkDetail & { compacted?: boolean }> = {};
  let compactedClosedCount = 0;
  // Preserve sub-millisecond precision at the compaction boundary (R4-10).
  const compactCutoffIso = compactClosedDays > 0 ? subtractDaysStrictIso(snapshot.at, compactClosedDays) : undefined;
  for (const item of safeItems) {
    const det = snapshot.details[item.id];
    if (!det) continue;
    const isOlderClosed = Boolean(
      compactCutoffIso &&
      item.closed &&
      isStrictIsoTimestamp(item.closed) &&
      compareStrictIsoTimestamps(item.closed, compactCutoffIso) < 0,
    );
    if (isOlderClosed) {
      compactedClosedCount++;
      sortedDetails[item.id] = sortObjectKeysDeep(compactWorkDetail(det));
    } else {
      sortedDetails[item.id] = sortObjectKeysDeep(det);
    }
  }
  const renderedDetails = sortedDetails;

  const defaultHours = defaultEffortHoursFor(snapshot.items);
  // Always use already-screened snapshot.project.name (never re-read raw overlay.projectName; SEC-5).
  const projectName = snapshot.project.name;
  const safeRepoUrl = snapshot.project.repoUrl && /^https?:\/\//i.test(snapshot.project.repoUrl) ? snapshot.project.repoUrl : undefined;
  const trackerUnavailable = isTrackerUnavailable(snapshot.coverage.trackerStatus);
  const windowSummary = computeWindowSummary(
    safeItems,
    snapshot.previous,
    snapshot.priorUnfinishedCount,
    snapshot.at,
    snapshot.priorUnfinishedBasis,
  );
  // Reuse first windowSummary when no prior comparison snapshot exists (S-03); otherwise compute exact sub-ms full-history membership once (R4-09).
  const allWindowSummary = snapshot.previous
    ? computeWindowSummary(safeItems, undefined, undefined, snapshot.at)
    : windowSummary;

  const clearsObj: Record<string, number> = {};
  const reachObj: Record<string, number> = {};
  const unknownPendingObj: Record<string, string[]> = {};
  const unknownChildrenObj: Record<string, string[]> = {};
  for (const [k, v] of index.clearsById) if (v > 0) clearsObj[k] = v;
  for (const [k, v] of index.reachCountById) if (v > 0) reachObj[k] = v;
  for (const [k, list] of index.unknownPendingById) if (list.length > 0) unknownPendingObj[k] = list.map((x) => x.id);
  for (const [k, list] of index.unknownChildrenById) if (list.length > 0) unknownChildrenObj[k] = list.map((x) => x.id);
  const unknownDownstreamIds = [...index.unknownDownstreamIds].sort(compareText);
  const blockedIds = index.live.filter((t) => isBlocked(t, index)).map((t) => t.id);
  const unresolvedIds = index.live.filter((t) => hasUnresolvedDependency(t, index)).map((t) => t.id);
  const readyIds = index.live.filter((t) => isReadyToStart(t, index, depCoverage)).map((t) => t.id);
  const readinessConflictIds = index.live.filter((t) => hasReadinessConflict(t, index, depCoverage)).map((t) => t.id);

  // Precompute capability bucket per item once in core using bounded pattern compilation and shared dictionary canonicalization (R5-15 / R5-14 / S-3).
  let capabilityMap: Record<string, string> | null = null;
  let normalizedCapNames: Record<string, string> = {};
  if (overlay?.capability?.pattern) {
    const capRe = compileSafePattern(overlay.capability.pattern);
    if (capRe) {
      const capGlobal = new RegExp(capRe.source, 'gi');
      capabilityMap = {};
      normalizedCapNames = canonicalizeKeyedEntries(
        Object.entries(overlay.capability.names ?? {}).map(([k, v]) => ({ rawKey: k, normKey: k.toUpperCase(), value: v })),
      ).map;
      for (const item of safeItems) {
        const matches = [...new Set((item.name.slice(0, 500).match(capGlobal) ?? []).map((m) => m.toUpperCase()))];
        if (matches.length > 1) capabilityMap[item.id] = '__MULTI__';
        else if (matches.length === 1) capabilityMap[item.id] = matches[0]!;
      }
    }
  }

  // Canonicalize unordered overlay dictionaries deterministically even on direct library calls (VIS-7 / R5-14 / ASR-04 / Neon F-4).
  const canonicalGuidance = overlay?.guidance ? sortObjectKeysDeep(overlay.guidance) : {};
  const canonicalSyntheticUsage = overlay?.syntheticUsage
    ? {
        label: overlay.syntheticUsage.label,
        note: overlay.syntheticUsage.note,
        rates: canonicalizeKeyedEntries(
          Object.entries(overlay.syntheticUsage.rates ?? {}).map(([k, v]) => ({
            rawKey: k,
            normKey: k.replace(/[\r\n\t]+/g, ' ').replace(/\s+/gu, ' ').trim(),
            value: v,
          })),
        ).map,
        events: overlay.syntheticUsage.events.map((ev) => sortObjectKeysDeep(ev)),
      }
    : null;

  const sortedGitrefs = Object.fromEntries(
    Object.keys(snapshot.gitrefs)
      .sort(compareText)
      .map((sha) => [sha, sortObjectKeysDeep(snapshot.gitrefs[sha]!)]),
  );

  // Translate legacy internal screening wording once at presentation boundary without mutating stored snapshot (Claude R4 / Codex R4-06).
  const displayCoverage = sortObjectKeysDeep({
    ...snapshot.coverage,
    ...(snapshot.coverage.trackerReason !== undefined ? { trackerReason: formatScreeningReason(snapshot.coverage.trackerReason) } : {}),
    ...(snapshot.coverage.gitReason !== undefined ? { gitReason: formatScreeningReason(snapshot.coverage.gitReason) } : {}),
  });

  const payload = {
    project: sortObjectKeysDeep({ ...snapshot.project, name: projectName, ...(safeRepoUrl ? { repoUrl: safeRepoUrl } : { repoUrl: undefined }) }),
    sha: snapshot.sha,
    at: snapshot.at,
    previous: snapshot.previous ?? null,
    digest: snapshot.digest ?? null,
    areas: snapshot.areas,
    areaSource: snapshot.areaSource,
    items: safeItems,
    details: renderedDetails,
    gitrefs: sortedGitrefs,
    recentCommits: (snapshot.recentCommits ?? []).map((rc) => sortObjectKeysDeep(rc)),
    coverage: displayCoverage,
    depCoverage,
    trackerUnavailable,
    bets,
    guidance: canonicalGuidance,
    capability: overlay?.capability ? { names: normalizedCapNames, byItem: capabilityMap ?? {} } : null,
    syntheticUsage: canonicalSyntheticUsage,
    days,
    enableFeedback,
    ...(enableFeedback && options?.feedbackToken ? { feedbackToken: options.feedbackToken } : {}),
    cycleCount: index.cycleCount,
    compactClosedDays,
    compactedClosedCount,
    defaultHours,
    windowSummary: {
      priorUnfinishedBasisKnown: windowSummary.priorUnfinishedBasisKnown,
      earlierUnfinishedCount: windowSummary.earlierUnfinishedCount,
      rawPriorUnfinishedCount: windowSummary.rawPriorUnfinishedCount ?? null,
      createdIds: windowSummary.created.map((t) => t.id),
      closedIds: windowSummary.closed.map((t) => t.id),
      closedUndatedIds: windowSummary.closedUndated.map((t) => t.id),
      closedUndatedUnknownPriorIds: windowSummary.closedUndatedUnknownPrior.map((t) => t.id),
      createdAndClosedIds: windowSummary.createdAndClosed.map((t) => t.id),
      allCreatedIds: allWindowSummary.created.map((t) => t.id),
      allClosedIds: [...allWindowSummary.closed, ...allWindowSummary.closedUndated].map((t) => t.id),
      otherDelta: windowSummary.otherDelta,
      netDelta: windowSummary.netDelta,
    },
    graph: {
      clears: clearsObj,
      reach: reachObj,
      queueIds: index.queue.map((t) => t.id),
      blockedIds,
      unresolvedIds,
      readyIds,
      readinessConflictIds,
      unknownPending: unknownPendingObj,
      unknownChildren: unknownChildrenObj,
      unknownDownstreamIds,
    },
  };

  const csp = enableFeedback
    ? "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'"
    : "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";

  const title = `Trajectory · ${escapeHtml(projectName)}`;
  const cov = displayCoverage;
  const recentClosedTotal = windowSummary.closed.length + windowSummary.closedUndated.length;
  const recentClosedNote = windowSummary.closedUndated.length > 0
    ? `${recentClosedTotal} closed (${windowSummary.closedUndated.length} undated)`
    : `${windowSummary.closed.length} closed`;
  const noscriptSummary = trackerUnavailable
    ? `Tracker status: ${escapeHtml(cov.trackerStatus)} (${escapeHtml(cov.trackerReason ?? 'no issue tracker read')}). Work item total is Unknown.`
    : `${snapshot.items.length} work item(s) captured (${windowSummary.unfinishedNow.length} unfinished${windowSummary.unknownStatusNow.length > 0 ? `, ${windowSummary.unknownStatusNow.length} unknown status` : ''}, ${index.closed.length} closed${snapshot.previous ? `; ${windowSummary.created.length} created and ${recentClosedNote} since ${escapeHtml(snapshot.previous)}` : ''}${cov.populationComplete ? '' : '; partial collection — full total Unknown'}).`;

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
<div id="app"><noscript><main class="wrap" style="padding:32px 0"><h1>${title}</h1><p style="margin-top:12px">${noscriptSummary}</p><p style="margin-top:8px">Captured ${escapeHtml(snapshot.at)} (HEAD ${escapeHtml(snapshot.sha ? snapshot.sha.slice(0, 12) : 'none')}). Enable JavaScript to explore interactive tabs, filters, and dependency simulation, or inspect <code>snapshot.json</code> directly.</p></main></noscript></div>
<dialog id="modal" aria-label="Evidence and details"></dialog>
<script id="trajectory-data" type="application/json">${escapeJsonForScript(payload)}</script>
<script>${TRAJECTORY_CLIENT_JS}</script>
</body>
</html>
`;
}

const TRAJECTORY_CSS = `
:root{color-scheme:light;--ink:#182c30;--sub:#495d62;--hair:#dae2df;--edge:#7c918b;--teal:#007966;--pale:#e1f4ed;--sand:#f6f7f4;--surface:#fff;--soft:#f4f7f6;--rust:#a84b1e;--blue:#4942aa;--lav:#efeefe;--amber:#faf0de;--warn-bg:#fff3e4;--warn-ink:#8d3c14;--warn-border:#c77b4c;--seg-bg:#e6ecea;--seg-ink:#2f4448;--night-bg:#193a3a;--night-ink:#fcfffa;--night-sub:#c2dbd7;--night-act:#94e9ca;--night-rule:#40605f;--tab-on:#203a3d;--tab-on-hover:#182f32;--tab-on-ink:#fff;--kbd-bg:#eff3f1;--kbd-ink:#445a5e;--bar-a:#86b4a8;--bar-b:#0c7969;--empty-cell:#f4f6f5}
html[data-dark]{color-scheme:dark;--sand:#10181c;--surface:#182328;--soft:#202f35;--ink:#e5eeec;--sub:#adbfbe;--hair:#35474c;--edge:#688388;--teal:#72ddbf;--pale:#173d36;--rust:#ffb17e;--amber:#412f24;--blue:#bfb5ff;--lav:#302e4b;--warn-bg:#3c2a1e;--warn-ink:#ffbe91;--warn-border:#7d5338;--seg-bg:#10181c;--seg-ink:#c4d4d2;--night-bg:#163536;--night-ink:#fcfffa;--night-sub:#c2dbd7;--night-act:#94e9ca;--night-rule:#295153;--tab-on:#2b4c4a;--tab-on-hover:#355d5a;--tab-on-ink:#e5eeec;--kbd-bg:#10181c;--kbd-ink:#c8d8d6;--bar-a:#61998f;--bar-b:#72ddbf;--empty-cell:#202f35}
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
.night button:focus-visible,.night a:focus-visible{outline-color:var(--night-act)}
.measure{font-size:clamp(34px,3.4vw,54px);line-height:1;letter-spacing:-.05em;font-weight:500}
.divider{border-top:1px solid var(--hair);margin:18px 0}
.stack{display:grid;gap:14px}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;line-height:1.3;white-space:nowrap;color:var(--sub)}
.badge:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.badge.closed,.badge.Ready{color:var(--teal)}
.badge.in_progress,.badge.Review,.badge.review{color:var(--blue)}
.badge.blocked,.badge.Waiting{color:var(--rust)}
.badge.deferred,.badge.Proposed{color:#72527f}
.badge.Unknown{color:var(--warn-ink)}
html[data-dark] .badge.deferred,html[data-dark] .badge.Proposed{color:#e4b3ed}
.proof{padding:14px 20px;background:var(--soft);font-size:13px;color:var(--sub)}
.smallrow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;width:100%;border-top:1px solid var(--hair)}
.smallrow strong{font-size:14px}
.smallrow small{display:block;margin-top:3px}
.metricbar{display:flex;gap:18px;flex-wrap:wrap}
.metricbar button{flex:1;padding-right:14px;border-right:1px solid var(--hair)}
.metricbar button:last-child{border:0}
.metricbar b{font-size:28px;letter-spacing:-.04em;display:block}
.seg{background:var(--seg-bg);border-radius:10px;padding:4px;gap:0;width:fit-content}
.seg button{font-size:13px;padding:6px 12px;border-radius:7px;color:var(--seg-ink)}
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
.heat button{padding:7px 0;text-align:center;border-radius:5px;font-weight:600}
.heat button:first-child{text-align:left;font-size:13px;font-weight:500}
.heat button.h1{background:#e7f5f0;color:#0d2520}
.heat button.h2{background:#c5e8dc;color:#0d2520}
.heat button.h3{background:#96d3c1;color:#0d2520}
.heat button.h4{background:#006654;color:#ffffff}
.heat button.h5{background:#00483b;color:#ffffff}
html[data-dark] .heat button.h1{background:#163033;color:#e5eeec}
html[data-dark] .heat button.h2{background:#1f4649;color:#e5eeec}
html[data-dark] .heat button.h3{background:#2a6162;color:#ffffff}
html[data-dark] .heat button.h4{background:#55ab93;color:#061411}
html[data-dark] .heat button.h5{background:#7bd8be;color:#061411}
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
.qcheck{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--sub);cursor:pointer;white-space:nowrap}
.qcheck input{accent-color:var(--teal);margin:0;width:14px;height:14px;flex:none}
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
.infTag{display:inline-block;margin-left:4px;padding:1px 5px;border-radius:4px;background:var(--lav);color:var(--blue);font-size:11px;font-weight:600;vertical-align:1px}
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
@media(max-width:1160px){.split{grid-template-columns:1fr}.side{grid-template-columns:1fr 1fr}}
@media(max-width:1000px){.queue,.review{grid-template-columns:minmax(0,1fr)}.qscroll{max-height:300px}.posture,.epicGrid{grid-template-columns:repeat(2,minmax(0,1fr))}.options,.bet{grid-template-columns:1fr;gap:12px}.bfilters{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.top .wrap{padding:12px 0;gap:8px}.brand{font-size:17px}.project{font-size:14px;padding-left:10px}.hide{display:none}.tabs{display:grid;grid-template-columns:1fr 1fr;padding:10px 0;gap:4px}.tabs a{font-size:14px;padding:8px}.delta,.side,.reportGrid{grid-template-columns:1fr}.pad{padding:18px}.posture{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.posture button{padding:11px 12px}.posture b{font-size:20px}.epicGrid{grid-template-columns:1fr}.filterbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.filterbar select{max-width:none;width:100%}.filterbar input,.filterbar .fsum{grid-column:1/-1;width:100%}.bfilters{grid-template-columns:1fr}kbd{display:none}.wide .sticky{flex-wrap:wrap;gap:8px}.directLink{margin-left:0}.usage{grid-template-columns:repeat(2,1fr)}.metricbar{display:grid;grid-template-columns:1fr 1fr}.metricbar button{border:0}.qr{grid-template-columns:34px minmax(0,1fr) 40px 40px;font-size:13px;padding:9px}.heat button:first-child,.heat>small:first-child,.bargrid>div{position:sticky;left:0;z-index:1;background:var(--surface);padding-left:6px}.graph{width:740px}.scrolldesc{padding:12px 12px 0}}
@media(min-width:761px){.scrolldesc{display:none}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
`;
