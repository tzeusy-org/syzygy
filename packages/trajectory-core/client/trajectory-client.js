(() => {
const data = JSON.parse(document.getElementById('trajectory-data').textContent);
const items = data.items;
const areas = data.areas;
const details = data.details;
const days = data.days;
const cov = data.coverage;
const repoUrl = typeof data.project.repoUrl === 'string' && /^https?:\/\//i.test(data.project.repoUrl) ? data.project.repoUrl : '';
const trackerUnavailable = typeof data.trackerUnavailable === 'boolean'
  ? data.trackerUnavailable
  : ['absent', 'unreadable', 'not-attempted', 'withheld'].includes(cov.trackerStatus);
const gitReadable = cov.gitStatus === 'read' || cov.gitStatus === 'partial';
const gitHasWithheldMatches = (cov.withheldCommitSubjects || 0) > 0;
const gitPartial = cov.gitStatus === 'partial' || gitHasWithheldMatches;
const depCoverage = data.depCoverage;
const depsCollected = depCoverage === 'complete';
const partialBeadsDeps = depCoverage === 'partial';
const captureMs = Number.isFinite(Date.parse(data.at)) ? Date.parse(data.at) : Number.POSITIVE_INFINITY;
const parseIsoPrecise = s => {
  if (typeof s !== 'string' || !s) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  const m = /\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/.exec(s);
  const sub = m && m[1].length > 3 ? Number(m[1].slice(3, 9).padEnd(6, '0')) : 0;
  return [ms, sub];
};
const cmpIso = (a, b) => {
  const pa = parseIsoPrecise(a), pb = parseIsoPrecise(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  return pa[0] !== pb[0] ? (pa[0] < pb[0] ? -1 : 1) : (pa[1] < pb[1] ? -1 : pa[1] > pb[1] ? 1 : 0);
};

const by = new Map(items.map(t => [t.id, t]));
const get = id => by.get(id);
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const escSel = s => (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
const fmt = x => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const isClosed = t => Boolean(t.closed) || t.status === 'closed';
const isConfirmedUnfinished = t => !isClosed(t) && t.status !== 'unknown';
const isOpenWork = t => !isClosed(t) && t.status !== 'deferred' && t.status !== 'unknown';
const live = items.filter(t => !isClosed(t));
const unfinishedNow = items.filter(isConfirmedUnfinished);
const unknownLive = live.filter(t => t.status === 'unknown');
const closed = items.filter(isClosed);

const captureYear = Number.isFinite(captureMs) ? new Date(captureMs).getUTCFullYear() : null;
const multiYear = (() => {
  const years = new Set();
  const addYear = iso => {
    if (!iso) return false;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) years.add(new Date(ms).getUTCFullYear());
    return years.size > 1;
  };
  if (captureYear !== null) years.add(captureYear);
  if (addYear(data.previous)) return true;
  for (const c of (data.recentCommits || [])) if (addYear(c.time)) return true;
  for (const ref of Object.values(data.gitrefs || {})) if (ref && addYear(ref.time)) return true;
  for (const t of items) {
    if (addYear(t.created) || addYear(t.closed)) return true;
    const d = details[t.id];
    if (d) {
      for (const e of (d.events || [])) if (addYear(e.time)) return true;
      for (const c of (d.comments || [])) if (addYear(c.time)) return true;
    }
  }
  return years.size > 1;
})();

const dayKey = iso => {
  if (!iso) return '';
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '';
};
const dateFmt = iso => {
  if (!iso) return 'Not recorded';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Not recorded';
  const d = new Date(ms);
  const showYear = multiYear || (captureYear !== null && d.getUTCFullYear() !== captureYear);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(showYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
};
const clockFmt = iso => {
  if (!iso) return '';
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) : '';
};
const stampFmt = iso => {
  if (!iso) return '<span class="missing">Not recorded</span>';
  const ms = Date.parse(iso);
  return Number.isFinite(ms)
    ? dateFmt(iso) + ' · ' + new Date(ms).toLocaleTimeString('en-GB', { hour12: false, timeZone: 'UTC' }) + ' UTC'
    : '<span class="missing">Not recorded</span>';
};
const clean = (v, missing = 'Not recorded') => v === null ? '<span class="withheld">Withheld by screening</span>' : v ? esc(v) : '<span class="missing">' + esc(missing) + '</span>';
const titleHtml = t => t.titleWithheld ? '<span class="withheld">Title withheld</span>' : t.titleMissing ? '<span class="missing">Untitled</span>' : esc(t.name);
const detailOf = t => Object.hasOwn(details, t.id) ? details[t.id] : { labels: [], events: [], comments: [] };
const labelsOf = t => (detailOf(t).labels || []).filter(v => typeof v === 'string' && v.length > 0);
const hasWithheldLabel = t => (detailOf(t).labels || []).some(v => v === null);
const assigneesOf = t => {
  const d = detailOf(t);
  if (Array.isArray(d.assignees)) return d.assignees.filter(v => typeof v === 'string' && v.length > 0);
  return typeof d.assignee === 'string' && d.assignee ? [d.assignee] : [];
};
const hasWithheldAssignee = t => {
  const d = detailOf(t);
  return Array.isArray(d.assignees) ? d.assignees.some(v => v === null) : d.assignee === null;
};
const prioText = t => t.priority === null || t.priority === undefined ? 'P?' : 'P' + esc(t.priority);
const prioHtml = t => prioText(t) + (t.priorityInferred ? '<span class="infTag" title="Inferred from tracker labels">inferred</span>' : '');
const kindPlural = k => k === 'pr' ? 'Pull requests' : k ? k[0].toUpperCase() + k.slice(1) + 's' : 'Items';
const displayReason = s => (typeof s === 'string' && s) ? s.replace(/\bSEC-5 screening\b/g, 'content screening') : '';
const depsUnavailableNote = () => partialBeadsDeps
  ? (!cov.populationComplete
    ? 'Tracker inventory is partial; downstream reach, clears, and unblocking counts remain Unknown.'
    : 'Beads blocking dependency coverage is partial' + (cov.trackerReason ? ' (' + esc(displayReason(cov.trackerReason).replace(/\.+$/, '')) + ')' : ' (one or more dependency entries were malformed or unmodeled)') + '; retained recorded links are shown and simulation reflects partial links only.')
  : 'The ' + esc(data.project.tracker) + ' adapter does not collect structured blocking links.';

// Confirmed adjacency maps + authoritative core-computed graph classifications from @syzygy/trajectory-core/graph (R4-05 / R4-06 / S-03).
const pendingMap = new Map(), childrenMap = new Map(), epicKidsMap = new Map(), allDepsMap = new Map();
for (const t of items) {
  if (t.parent) { const arr = epicKidsMap.get(t.parent) || []; arr.push(t); epicKidsMap.set(t.parent, arr); }
  for (const r of t.requires) {
    if (r === t.id) continue;
    const arr = allDepsMap.get(r) || []; arr.push(t); allDepsMap.set(r, arr);
  }
}
for (const t of live) { pendingMap.set(t.id, []); childrenMap.set(t.id, []); }
for (const t of live) {
  if (t.status === 'unknown') continue;
  const seen = new Set();
  const pList = pendingMap.get(t.id);
  for (const r of t.requires) {
    if (r === t.id || seen.has(r)) continue; seen.add(r);
    const target = by.get(r);
    if (target && !isClosed(target) && target.status !== 'unknown') {
      pList.push(target);
      childrenMap.get(r).push(t);
    }
  }
}
const pending = t => pendingMap.get(t.id) || [];
const directKids = t => childrenMap.get(t.id) || [];
const unknownPendingRaw = data.graph?.unknownPending || {};
const unknownChildrenRaw = data.graph?.unknownChildren || {};
const unknownPendingCount = t => Object.hasOwn(unknownPendingRaw, t.id) ? unknownPendingRaw[t.id].length : 0;
const unknownChildCount = t => Object.hasOwn(unknownChildrenRaw, t.id) ? unknownChildrenRaw[t.id].length : 0;
const unknownPending = t => (Object.hasOwn(unknownPendingRaw, t.id) ? unknownPendingRaw[t.id] : []).map(get).filter(Boolean);
const unknownChildren = t => (Object.hasOwn(unknownChildrenRaw, t.id) ? unknownChildrenRaw[t.id] : []).map(get).filter(Boolean);
const unknownDownstreamSet = new Set(data.graph?.unknownDownstreamIds || []);
const hasUnknownDownstream = t => unknownDownstreamSet.has(t.id);
const blockedSet = new Set(data.graph?.blockedIds || []);
const unresolvedSet = new Set(data.graph?.unresolvedIds || []);
const readySet = new Set(data.graph?.readyIds || []);
const readinessConflictSet = new Set(data.graph?.readinessConflictIds || []);
const hasUnresolvedDep = t => unresolvedSet.has(t.id);
const isBlockedItem = t => blockedSet.has(t.id);
const isReadyItem = t => readySet.has(t.id);
const hasReadinessConflict = t => readinessConflictSet.has(t.id);
const clearsOf = id => (data.graph && Object.hasOwn(data.graph.clears, id)) ? data.graph.clears[id] : 0;
const reachOf = id => (data.graph && Object.hasOwn(data.graph.reach, id)) ? data.graph.reach[id] : 0;
const queue = (data.graph && Array.isArray(data.graph.queueIds) ? data.graph.queueIds : []).map(get).filter(Boolean);
const queueSet = new Set(queue.map(t => t.id));
const queueHasDeferred = queue.some(t => t.status === 'deferred');
const queueHasUnknown = queue.some(t => t.status === 'unknown');
const queueHasNonOpen = queueHasDeferred || queueHasUnknown;

function reachList(rootId) {
  const seen = new Set([rootId]), out = [], q = [rootId];
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    for (const k of (childrenMap.get(cur) || [])) {
      if (!seen.has(k.id)) { seen.add(k.id); out.push(k); q.push(k.id); }
    }
  }
  return out;
}

const statusLabel = t => {
  if (t.status === 'unknown') return 'Unknown status';
  if (isClosed(t)) return 'Closed';
  if (t.status === 'in_progress') return 'In progress';
  if (t.status === 'blocked') return 'Blocked';
  if (t.status === 'deferred') return 'Deferred';
  if (t.status === 'review') return 'Review';
  if (t.status === 'proposed') return 'Proposed';
  if (pending(t).length) return 'Waiting';
  if (hasUnresolvedDep(t)) return 'Unknown readiness';
  if (isReadyItem(t)) return 'Ready';
  if (depsCollected && t.ready === null) return 'Unknown readiness';
  return 'Open';
};
const badge = t => {
  const lbl = statusLabel(t);
  const cls = (lbl === 'Unknown status' || lbl === 'Unknown readiness')
    ? 'Unknown'
    : (['Ready', 'Waiting', 'Review', 'Proposed'].includes(lbl) ? lbl : t.status);
  return '<span class="badge ' + esc(cls) + '">' + esc(lbl) + '</span>' + (t.statusInferred ? '<span class="infTag" title="Inferred from tracker labels or draft status">inferred</span>' : '');
};
const guideFor = t => {
  const g = data.guidance || {};
  const suffix = t.id.includes('-') ? t.id.slice(t.id.indexOf('-') + 1) : t.id;
  return (Object.hasOwn(g, t.id) ? g[t.id] : null) || (Object.hasOwn(g, suffix) ? g[suffix] : null) || null;
};
const titleOf = t => guideFor(t)?.title || t.name;
const titleDisplay = t => t.titleWithheld && !guideFor(t)?.title ? '<span class="withheld">Title withheld</span>' : t.titleMissing && !guideFor(t)?.title ? '<span class="missing">Untitled</span>' : esc(titleOf(t));

// Facet catalog (literal values use a `v:` option prefix so tracker values named "all"/"__none__" never collide with controls)
const countBy = fn => {
  const m = new Map();
  for (const t of items) for (const k of fn(t)) m.set(k, (m.get(k) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
};
const facets = {
  labels: countBy(labelsOf),
  assignees: countBy(assigneesOf),
  unassigned: items.filter(t => !assigneesOf(t).length && !hasWithheldAssignee(t)).length,
  withheldAssignee: items.filter(hasWithheldAssignee).length,
  unlabeled: items.filter(t => !labelsOf(t).length && !hasWithheldLabel(t)).length,
  withheldLabel: items.filter(hasWithheldLabel).length,
  unsetPrio: items.filter(t => t.priority === null || t.priority === undefined).length,
};
const kindsPresent = [...new Set([...items.map(t => t.kind), 'feature', 'task', 'bug', 'decision', 'epic'])].filter(Boolean);
const priosPresent = [...new Set(items.map(t => t.priority).filter(p => typeof p === 'number' && Number.isFinite(p)))].sort((a, b) => a - b);
const statusChoices = ['Unfinished', 'Non-closed (incl. unknown)', 'Ready', 'Waiting', 'In progress', 'Review', 'Proposed', 'Blocked', 'Open', 'Unknown readiness', 'Deferred', 'Unknown status', 'Closed'];
const decodeFacetVal = raw => raw.startsWith('v:') ? raw.slice(2) : raw;

function matchesFacet(t, f) {
  if (f.status && f.status !== 'all') {
    if (f.status === 'Unfinished') { if (!isConfirmedUnfinished(t)) return false; }
    else if (f.status === 'Non-closed (incl. unknown)') { if (isClosed(t)) return false; }
    else if (statusLabel(t) !== f.status) return false;
  }
  if (f.kind && f.kind !== 'all' && t.kind !== f.kind) return false;
  if (f.priority && f.priority !== 'all') {
    if (f.priority === '__unset__' ? t.priority !== null : String(t.priority) !== String(f.priority)) return false;
  }
  if (f.area && f.area !== 'all' && String(t.area) !== String(f.area)) return false;
  if (f.label && f.label !== 'all') {
    const ls = labelsOf(t);
    if (f.label === '__none__' ? (ls.length || hasWithheldLabel(t)) : f.label === '__withheld__' ? !hasWithheldLabel(t) : !ls.includes(decodeFacetVal(f.label))) return false;
  }
  if (f.assignee && f.assignee !== 'all') {
    const as = assigneesOf(t);
    if (f.assignee === '__none__' ? (as.length || hasWithheldAssignee(t)) : f.assignee === '__withheld__' ? !hasWithheldAssignee(t) : !as.includes(decodeFacetVal(f.assignee))) return false;
  }
  if (f.text) {
    const x = detailOf(t);
    const hay = [t.id, t.kind, t.name, areas[t.area] || '', x.description || '', x.notes || '', x.acceptance_criteria || '', x.assignee || '', ...assigneesOf(t), x.created_by || '', ...labelsOf(t)].join(' ').toLowerCase();
    if (!hay.includes(f.text.toLowerCase())) return false;
  }
  return true;
}
const prioOpts = cur => '<option value="all">All priorities</option>' +
  priosPresent.map(p => '<option value="' + esc(p) + '" ' + (cur === String(p) ? 'selected' : '') + '>P' + esc(p) + '</option>').join('') +
  (facets.unsetPrio ? '<option value="__unset__" ' + (cur === '__unset__' ? 'selected' : '') + '>Unset (' + facets.unsetPrio + ')</option>' : '');
const labelOpts = cur => '<option value="all">All tags</option><option value="__none__" ' + (cur === '__none__' ? 'selected' : '') + '>No tag (' + facets.unlabeled + ')</option>' +
  (facets.withheldLabel ? '<option value="__withheld__" ' + (cur === '__withheld__' ? 'selected' : '') + '>Withheld by screening (' + facets.withheldLabel + ')</option>' : '') +
  facets.labels.map(([k, n]) => '<option value="v:' + esc(k) + '" ' + (cur === 'v:' + k ? 'selected' : '') + '>' + esc(k) + ' (' + n + ')</option>').join('');
const assigneeOpts = cur => '<option value="all">All assignees</option><option value="__none__" ' + (cur === '__none__' ? 'selected' : '') + '>Unassigned (' + facets.unassigned + ')</option>' +
  (facets.withheldAssignee ? '<option value="__withheld__" ' + (cur === '__withheld__' ? 'selected' : '') + '>Withheld by screening (' + facets.withheldAssignee + ')</option>' : '') +
  facets.assignees.map(([k, n]) => '<option value="v:' + esc(k) + '" ' + (cur === 'v:' + k ? 'selected' : '') + '>' + esc(k) + ' (' + n + ')</option>').join('');

// State (separate replaceable labDrill map avoids unbounded drill[] growth on incremental queue search, R3-23)
const tabs = ['bets', 'mix', 'gates', 'changes'], tabNames = ['Next bets', 'Work mix', 'Dependency lab', 'Change review'];
const QUEUE_PAGE = 250;
const app = document.getElementById('app'), modal = document.getElementById('modal');
const $ = s => document.querySelector(s);
const defaultQueueMode = queue.some(t => t.kind === 'decision') ? 'decisions' : queue.some(t => t.kind !== 'decision') ? 'work' : 'all';
let pos = 0, lastTab = 'bets', bet = 0, drill = new Map(), drillSeq = 0, back = null, lastTrigger = null, activeItem = null, activeTab = 'Overview', previousItems = [], pendingScrollQueueId = null;
let metric = 'closed', kind = 'all', mixStatus = 'all', mixPrio = 'all', mixArea = 'all', mixLabel = 'all', mixAssignee = 'all', mixQuery = '';
let queueMode = defaultQueueMode, current = queue.find(t => defaultQueueMode === 'decisions' ? t.kind === 'decision' : true) || queue[0] || null, sort = 'impact', qArea = 'all', qBlock = 'all', qOpenOnly = false, qSearch = '', sim = new Set(), simShowAll = false;
let entire = !data.previous, category = 'area', sample = false, modelEffort = false;
const defaultHours = { ...data.defaultHours };
const hours = { ...defaultHours };
// Unified feedback state: drafts maps itemId -> { text, intent, request, rev }; notesByItem caches O(1) per-item notes (R4-21).
let notes = [], notesByItem = new Map(), drafts = new Map(), notice = new Map(), saving = null;
let readState = data.enableFeedback ? 'Loading feedback…' : 'Static offline snapshot · run with --serve to enable local advisory notes.';

// Theme
const themeKey = 'trajectory.appearance';
let theme = 'auto';
try { const saved = localStorage.getItem(themeKey); if (['light', 'dark', 'auto'].includes(saved)) theme = saved; } catch {}
const media = matchMedia('(prefers-color-scheme: dark)');
function setTheme() {
  const dark = theme === 'dark' || (theme === 'auto' && media.matches);
  document.documentElement.toggleAttribute('data-dark', dark);
  for (const el of document.querySelectorAll('[data-theme-choice]')) el.value = theme;
}
const themeControl = () => '<label class="appearance"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path fill="currentColor" d="M10 2a8 8 0 0 1 0 16z"/></svg><select aria-label="Appearance" title="Appearance" data-theme-choice>' + [['auto', 'System'], ['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => '<option value="' + k + '" ' + (k === theme ? 'selected' : '') + '>' + l + '</option>').join('') + '</select></label>';
media.addEventListener('change', setTheme);
setTheme();

const logo = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M3 18 9 12M10 20 20 10M5 9 10 4M16 4H21V9"/></svg>';
const hero = (title, desc, extra = '') => '<div class="hero"><div><div class="over">' + esc(data.project.name) + ' &nbsp; / &nbsp; ' + tabNames[pos] + '</div><h1>' + esc(title) + '</h1><p>' + esc(desc) + '</p></div>' + extra + '</div>';
const group = (label, arr, cls = 'action', text = label, aria = '', keyOverride = '') => {
  const key = keyOverride || ('g' + (++drillSeq));
  drill.set(key, [label, arr]);
  return '<button class="' + cls + '" data-group="' + esc(key) + '"' + (aria ? ' aria-label="' + esc(aria) + '"' : '') + '>' + text + '</button>';
};
const itemRow = (t, note) => {
  if (!t) return '';
  return '<button class="smallrow" data-item="' + esc(t.id) + '"><span><strong>' + titleDisplay(t) + '</strong><small>' + esc(note) + '</small></span><span>↗</span></button>';
};
const records = arr => arr.slice(0, 300).map(t =>
  '<button class="record" data-item="' + esc(t.id) + '"><div class="spread"><small>' + esc(t.id) + ' · ' + esc(t.kind) + (t.kindInferred ? '<span class="infTag">inferred</span>' : '') + ' · ' + prioHtml(t) + ' · ' + esc(areas[t.area] || '') + '</small>' + badge(t) + '</div><strong>' + titleHtml(t) + '</strong><small>Created ' + dateFmt(t.created) + (t.closed ? ' · Closed ' + dateFmt(t.closed) : isClosed(t) ? ' · Closed (date unknown)' : '') + '</small></button>'
).join('') + (arr.length > 300 ? '<p class="small" style="padding:12px 0">Showing first 300 of ' + arr.length + ' matching records. Narrow your filters to see specific items.</p>' : '');
const metricBox = (label, list) => group(label, list, '', '<b>' + list.length + '</b><small>' + esc(label) + ' ↗</small>');

const partialBanner = () => {
  if (trackerUnavailable) return '';
  if (!cov.populationComplete) {
    return '<div class="holdNote" style="margin:0 0 18px"><strong>Partial tracker coverage</strong> · ' + esc(displayReason(cov.trackerReason) || 'Tracker inventory may be incomplete; full population total is Unknown.') + '</div>';
  }
  if (cov.trackerStatus === 'partial' && cov.trackerReason) {
    return '<div class="holdNote" style="margin:0 0 18px"><strong>Partial field coverage</strong> · ' + esc(displayReason(cov.trackerReason)) + '</div>';
  }
  return '';
};

const recentCommitsPanel = () => {
  const rc = data.recentCommits || [];
  if (!rc.length) return '';
  const shown = rc.slice(0, 15);
  return '<section class="panel pad" style="margin-top:20px"><div class="spread"><div><h3>Recent Git commits · showing ' + shown.length + ' of ' + rc.length + ' captured</h3><p class="small">Observed from Git history only. Work item totals remain Unknown.</p></div><small class="mono">' + esc((data.sha || '').slice(0, 12)) + '</small></div><div style="margin-top:10px">' +
    shown.map(c => {
      const inner = '<div class="spread"><strong class="mono">' + esc(c.sha.slice(0, 9)) + (repoUrl ? ' ↗' : '') + '</strong><small>' + stampFmt(c.time) + '</small></div><p>' + clean(c.subject) + '</p>';
      return repoUrl ? '<a class="commit" href="' + esc(repoUrl) + '/commit/' + esc(c.sha) + '" target="_blank" rel="noreferrer noopener">' + inner + '</a>' : '<div class="commit">' + inner + '</div>';
    }).join('') + '</div></section>';
};

const trackerUnknownView = (question) =>
  hero(question, 'Work item counts are Unknown because no issue tracker was read for this capture.') +
  '<div class="panel pad"><div class="over">Tracker status · ' + esc(cov.trackerStatus) + '</div><p class="intro">' + esc(displayReason(cov.trackerReason) || 'No issue tracker detected in this repository.') + '</p><p class="small">Trajectory shows Unknown rather than 0 when tracker data is absent or unreadable. Inspect Sources for scanned Git commits and capture details.</p><div style="margin-top:12px"><button class="action" data-do="sources">Inspect Sources &amp; limits →</button></div></div>' +
  recentCommitsPanel();

const historySkipNote = (kindLabel) => {
  if (cov.historySkippedReason === 'flag') return kindLabel + ' skipped in this capture (--no-history).';
  if (cov.historySkippedReason === 'item-limit') return kindLabel + ' skipped automatically because this repository exceeds 500 items.';
  if (cov.historySkippedReason === 'tracker-unsupported') return 'Per-item ' + kindLabel.toLowerCase() + ' are not collected by the ' + esc(data.project.tracker) + ' adapter.';
  if (cov.historySkippedReason === 'partial-error') return 'Some per-item ' + kindLabel.toLowerCase() + ' reads failed or hit the collection budget.';
  return kindLabel + ' were not collected in this capture (reason unspecified).';
};

// Unified feedback widget rendering & controller (O(1) keystroke sync, R4-21)
const getDraft = id => drafts.get(id) || { text: '', intent: 'Question', request: null, rev: 0 };
const notesFor = id => notesByItem.get(id) || [];
const historyOf = t => notesFor(t.id).map(n => '<div class="past"><small>' + esc(n.intent) + ' · ' + dateFmt(n.at) + ' ' + clockFmt(n.at) + ' UTC</small><p>' + esc(n.text) + '</p></div>').join('');
const discussionCount = t => {
  const x = detailOf(t);
  if (!cov.historyCollected || x.compacted) return null;
  return notesFor(t.id).length + (x.comments?.length || 0) + (x.notes !== undefined && x.notes !== '' ? 1 : 0);
};
function renderFeedbackBox(t, scope) {
  const d = getDraft(t.id);
  const busy = saving === t.id;
  const disabled = Boolean(saving) || !data.enableFeedback;
  const hint = data.enableFeedback ? 'Local advisory note · never modifies source tracker' : 'Run with --serve to enable local advisory notes';
  const msg = notice.get(t.id) || readState;
  const past = historyOf(t) || (scope === 'detail' && !readState ? '<p class="hush">No Trajectory notes yet.</p>' : '');
  return '<div class="fb-box" data-fb-scope="' + esc(scope) + '" data-fb-item="' + esc(t.id) + '">' +
    '<div class="spread"><h3>' + (scope === 'detail' ? 'Trajectory feedback' : 'Feedback') + '</h3>' +
    '<select data-fb-intent aria-label="Feedback type">' + ['Question', 'Suggestion', 'Concern', 'Context'].map(k => '<option ' + (d.intent === k ? 'selected' : '') + '>' + k + '</option>').join('') + '</select></div>' +
    '<form data-fb-form><textarea class="noteBox" data-fb-text maxlength="450" required aria-label="Your feedback on ' + esc(t.id) + '" placeholder="Add an advisory note. Omit secrets.">' + esc(d.text) + '</textarea>' +
    '<div class="spread"><small>' + hint + '</small><button class="btn dark" data-fb-submit type="submit" ' + (disabled ? 'disabled' : '') + '>' + (busy ? 'Recording…' : 'Save feedback') + '</button></div></form>' +
    '<div role="status" class="small" data-fb-status>' + esc(msg) + '</div><div data-fb-history>' + past + '</div></div>';
}

function syncDraftPeers(id) {
  const d = getDraft(id);
  const msg = notice.get(id) || readState;
  for (const box of document.querySelectorAll('.fb-box[data-fb-item="' + escSel(id) + '"]')) {
    const statusEl = box.querySelector('[data-fb-status]');
    if (statusEl && statusEl.textContent !== msg) statusEl.textContent = msg;
    const ta = box.querySelector('[data-fb-text]');
    if (ta && document.activeElement !== ta && ta.value !== d.text) ta.value = d.text;
    const sel = box.querySelector('[data-fb-intent]');
    if (sel && document.activeElement !== sel && sel.value !== d.intent) sel.value = d.intent;
  }
}

function syncFeedbackUi() {
  for (const box of document.querySelectorAll('.fb-box[data-fb-item]')) {
    const id = box.dataset.fbItem;
    const scope = box.dataset.fbScope;
    const t = get(id);
    if (!t) continue;
    const btn = box.querySelector('[data-fb-submit]');
    if (btn) {
      btn.disabled = Boolean(saving) || !data.enableFeedback;
      btn.textContent = saving === id ? 'Recording…' : 'Save feedback';
    }
    const statusEl = box.querySelector('[data-fb-status]');
    if (statusEl) statusEl.textContent = notice.get(id) || readState;
    const histEl = box.querySelector('[data-fb-history]');
    if (histEl) histEl.innerHTML = historyOf(t) || (scope === 'detail' && !readState ? '<p class="hush">No Trajectory notes yet.</p>' : '');
    const d = getDraft(id);
    const ta = box.querySelector('[data-fb-text]');
    if (ta && document.activeElement !== ta && ta.value !== d.text) ta.value = d.text;
    const sel = box.querySelector('[data-fb-intent]');
    if (sel && document.activeElement !== sel && sel.value !== d.intent) sel.value = d.intent;
  }
  const discCount = $('.detailTabs [data-pane="Discussion"] span');
  if (discCount && activeItem) {
    const dc = discussionCount(activeItem);
    if (dc !== null) discCount.textContent = String(dc);
  }
  for (const qr of document.querySelectorAll('.qr[data-select]')) {
    const item = get(qr.dataset.select);
    const meta = qr.querySelector('small');
    if (item && meta) meta.textContent = qRowMeta(item);
  }
}

function updateDraftFromBox(box, syncPeers = false) {
  const id = box?.dataset?.fbItem;
  if (!id) return null;
  const ta = box.querySelector('[data-fb-text]');
  const sel = box.querySelector('[data-fb-intent]');
  if (!ta || !sel) return id;
  const prev = getDraft(id);
  const changed = ta.value !== prev.text || sel.value !== prev.intent;
  drafts.set(id, {
    text: ta.value,
    intent: sel.value,
    request: changed ? null : prev.request,
    rev: changed ? prev.rev + 1 : prev.rev,
  });
  if (changed && saving !== id) {
    notice.delete(id);
  }
  if (syncPeers) syncDraftPeers(id);
  return id;
}

function betsView() {
  if (trackerUnavailable) return trackerUnknownView('What should we invest in next?');
  const inProg = live.filter(t => t.status === 'in_progress');
  const inReview = live.filter(t => t.status === 'review');
  const openItems = live.filter(isOpenWork);
  const openNonEpic = openItems.filter(t => t.kind !== 'epic');
  const readyWork = openNonEpic.filter(isReadyItem);
  const waitingDecs = openItems.filter(t => t.kind === 'decision');
  const otherBlocked = openItems.filter(t => t.kind !== 'decision' && isBlockedItem(t));
  const otherHiddenHolds = otherBlocked.filter(t => t.status === 'blocked' && !pending(t).length && !hasUnresolvedDep(t));
  const readyKnownNonEpic = openNonEpic.filter(t => t.ready !== null);
  const unknownReadinessNonEpic = openNonEpic.filter(t => statusLabel(t) === 'Unknown readiness');
  const readinessUnknown = !depsCollected || (unknownReadinessNonEpic.length > 0 && readyKnownNonEpic.length === 0);
  const readinessPartial = !readinessUnknown && unknownReadinessNonEpic.length > 0;
  const trackerMarkedAnyReady = openNonEpic.some(t => t.ready === true);

  const slot1 = inReview.length && inProg.length
    ? group('Active and in review', [...inProg, ...inReview], '', '<b>' + (inProg.length + inReview.length) + '</b><span>Active &amp; review ↗</span><small>' + inProg.length + ' in progress · ' + inReview.length + ' in review</small>')
    : inReview.length
      ? group('In review', inReview, '', '<b>' + inReview.length + '</b><span>In review ↗</span><small>' + (inReview.every(t => t.kind === 'pr') ? 'Open pull requests waiting for review' : 'Items waiting for review') + '</small>')
      : group('In progress', inProg, '', '<b>' + inProg.length + '</b><span>In progress ↗</span><small>Active tracker items</small>');

  const blockedBtnLabel = depsCollected ? 'Blocked work →' : partialBeadsDeps ? 'Blocked (partial) →' : 'Marked blocked →';
  const blockedBtnSub = depsCollected
    ? (otherBlocked.length ? 'Excludes decisions · ' + otherHiddenHolds.length + ' of ' + otherBlocked.length + ' lack listed prereq' : 'Excludes decisions')
    : partialBeadsDeps
      ? 'Excludes decisions · dependency coverage partial'
      : 'Excludes decisions · structured dependencies not collected';
  const posture = '<div class="posture" role="region" aria-label="Current backlog posture">' +
    slot1 +
    (readinessUnknown
      ? group('Open work (non-deferred)', openItems, '', '<b>' + openItems.length + '</b><span>Open items ↗</span><small>' + (!depsCollected ? (trackerMarkedAnyReady ? 'Coverage incomplete — readiness unverified' : partialBeadsDeps ? 'Dependency coverage partial — readiness unverified' : 'Structured dependencies not collected') : 'Non-epic readiness not recorded') + '</small>')
      : group('Ready to start (non-epic)', readyWork, '', '<b>' + readyWork.length + '</b><span>Ready to start (non-epic) ↗</span><small>' + (readinessPartial ? unknownReadinessNonEpic.length + ' open non-epic item(s) have unknown readiness' : 'Open non-epic items with no recorded constraints') + '</small>')) +
    '<button data-goto-queue="decisions"><b>' + waitingDecs.length + '</b><span>Decisions waiting →</span><small>Open decisions in Dependency lab</small></button>' +
    '<button data-goto-queue="blocked"><b>' + otherBlocked.length + '</b><span>' + blockedBtnLabel + '</span><small>' + blockedBtnSub + '</small></button></div>';

  const activeEpics = live.filter(t => t.kind === 'epic' && isOpenWork(t)).map(e => {
    const kids = epicKidsMap.get(e.id) || [];
    const closedK = kids.filter(isClosed).length;
    const blockedK = kids.filter(k => isOpenWork(k) && isBlockedItem(k)).length;
    return { e, kids, closedK, blockedK, rem: kids.length - closedK };
  }).sort((a, b) => ((a.kids.length === 0 ? 1 : 0) - (b.kids.length === 0 ? 1 : 0)) || a.rem - b.rem || b.kids.length - a.kids.length || (a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0));
  const allEpics = items.filter(t => t.kind === 'epic');
  const epicsTitle = activeEpics.length > 8 ? 'Active epics · showing top 8 of ' + activeEpics.length : 'Active epics · ' + activeEpics.length;
  const epicsHtml = allEpics.length ? '<section class="panel pad epicsPanel"><div class="spread"><div><h3>' + epicsTitle + '</h3><p class="small">Optional product tracks. Counts show closed child records, not verified delivery.</p></div><button class="action" data-do="epics">All ' + allEpics.length + ' epics ↗</button></div><div class="epicGrid">' +
    (activeEpics.slice(0, 8).map(({ e, kids, closedK, blockedK, rem }) => {
      const pct = kids.length ? Math.round(100 * closedK / kids.length) : 0;
      return '<button class="epicCard" data-item="' + esc(e.id) + '"><div class="spread"><small class="mono">' + esc(e.id) + '</small>' + badge(e) + '</div><b>' + titleHtml(e) + '</b><div class="epicBar"><i style="width:' + pct + '%"></i></div><small>' + closedK + ' of ' + kids.length + ' closed' + (rem ? ' · ' + rem + ' left' : '') + (blockedK ? ' (' + blockedK + (depsCollected ? ' blocked' : partialBeadsDeps ? ' blocked, partial' : ' marked blocked') + ')' : '') + '</small></button>';
    }).join('') || '<p class="small">No open epics at this capture.</p>') + '</div></section>' : '';

  if (!data.bets.length) {
    if (openItems.length > 0) {
      const hasOpenEpic = openItems.some(t => t.kind === 'epic');
      const openLead = hasOpenEpic
        ? 'Open epics are recorded below, but none have open child work items defining candidate directions yet.'
        : 'Open work is recorded below, but no epics, blocking dependencies, or editorial overlay bets define candidate directions yet.';
      return hero('What should we invest in next?', openLead) +
        partialBanner() + posture +
        '<section class="panel pad" style="margin-top:20px"><div class="spread"><div><h3>Open work · ' + openItems.length + '</h3><p class="small">Direction is unknown until epics with open child work, dependencies, or an editorial overlay group these records.</p></div><button class="action" data-do="all">Browse all ' + items.length + ' records ↗</button></div><div style="margin-top:12px">' + records(openItems.slice(0, 12)) + '</div></section>' +
        epicsHtml;
    }
    if (live.length > 0) {
      const deferredLive = live.filter(t => t.status === 'deferred');
      const hasInferredDef = deferredLive.some(t => t.statusInferred);
      const lead = deferredLive.length && unknownLive.length
        ? 'No confirmed open work remains in this capture (' + deferredLive.length + ' deferred' + (hasInferredDef ? ', including label-inferred deferrals' : '') + '; ' + unknownLive.length + ' with unknown tracker status).'
        : unknownLive.length
          ? 'No confirmed open work in this capture; ' + unknownLive.length + ' non-closed record(s) have unknown tracker status.'
          : 'Only deferred work remains in this capture' + (hasInferredDef ? ' (including label-inferred deferrals)' : '') + '; no active open work defines candidate directions.';
      const unknownSec = unknownLive.length
        ? '<section class="panel pad" style="margin-top:20px"><div class="spread"><div><h3>Unknown-status items · ' + unknownLive.length + '</h3><p class="small">Tracker status was missing, unrecognized, or withheld; excluded from confirmed open totals until verified.</p></div><button class="action" data-do="all">Browse all ' + items.length + ' records ↗</button></div><div style="margin-top:12px">' + records(unknownLive.slice(0, 12)) + '</div></section>'
        : '';
      const deferredSec = deferredLive.length
        ? '<section class="panel pad" style="margin-top:20px"><div class="spread"><div><h3>Deferred items · ' + deferredLive.length + '</h3><p class="small">Excluded from open counts until resumed or reprioritized.</p></div>' + (unknownLive.length ? '' : '<button class="action" data-do="all">Browse all ' + items.length + ' records ↗</button>') + '</div><div style="margin-top:12px">' + records(deferredLive.slice(0, 12)) + '</div></section>'
        : '';
      return hero('What should we invest in next?', lead) + partialBanner() + posture + unknownSec + deferredSec + epicsHtml;
    }
    return hero('What should we invest in next?', 'No open work items were recorded in this capture.') + partialBanner() + posture + epicsHtml;
  }
  if (bet >= data.bets.length) bet = 0;
  const b = data.bets[bet], focusItem = get(b.focus), epicItem = b.epic ? get(b.epic) : null;
  const isAuto = b.origin === 'auto';
  const betStats = x => {
    const fg = get(x.focus);
    const c = x.counts || { closed: 0, open: 0, active: 0, blocked: 0, deferred: 0, unknown: 0, nonClosedWas: 0 };
    return '<span class="betMeta"><span><strong>' + c.closed + '</strong> closed</span><span><strong>' + c.open + '</strong> open</span>' +
      (c.active ? '<span><strong>' + c.active + '</strong> active</span>' : '') +
      '<span><strong>' + c.blocked + '</strong> ' + (depsCollected ? 'blocked' : partialBeadsDeps ? 'blocked (partial)' : 'marked blocked') + '</span>' +
      (c.deferred ? '<span><strong>' + c.deferred + '</strong> deferred</span>' : '') +
      (c.unknown ? '<span><strong>' + c.unknown + '</strong> unknown</span>' : '') +
      (c.nonClosedWas ? '<span class="openTag" style="margin-left:0"><strong>' + c.nonClosedWas + '</strong> prior not closed</span>' : '') +
      '</span>' + (fg ? '<span class="betGate">Next focus · ' + titleDisplay(fg) + '</span>' : '');
  };
  const betTitleHtml = x => {
    const ep = x.epic ? get(x.epic) : get(x.focus);
    return x.origin === 'auto' && ep && ep.titleWithheld ? '<span class="withheld">Title withheld</span>' : esc(x.title);
  };
  const betOutcomeHtml = x => x.origin === 'auto' ? betTitleHtml(x) : esc(x.goal || x.title);
  const col = (key, title, cap, totalOverride) => {
    const list = (b[key] || []).map(get).filter(Boolean);
    const hdr = typeof totalOverride === 'number' && totalOverride > list.length ? list.length + ' of ' + totalOverride : String(list.length);
    return '<div class="panel pad choice"><div class="over">' + title + ' · ' + hdr + '</div><p class="small">' + cap + '</p>' +
      (list.map(t => '<button class="record" data-item="' + esc(t.id) + '"><div class="spread">' + badge(t) + '<small>' + esc(t.id) + ' ↗</small></div><b>' + titleDisplay(t) + '</b></button>').join('') || '<p class="small">None recorded.</p>') + '</div>';
  };
  const focusCta = focusItem
    ? (queueSet.has(focusItem.id)
      ? '<button class="action" data-jump="' + esc(focusItem.id) + '">Review next gate · ' + titleDisplay(focusItem) + ' →</button>'
      : '<button class="action" data-item="' + esc(focusItem.id) + '">Inspect next item · ' + titleDisplay(focusItem) + ' ↗</button>')
    : '';
  const wasNonClosed = b.counts?.nonClosedWas || 0;
  const wasCap = wasNonClosed
    ? 'Prior records cited by this track — ' + wasNonClosed + ' currently not closed at capture.'
    : 'Closed records supporting this track.';
  return hero('What should we invest in next?', isAuto ? 'Auto-grouped candidate tracks from active epics and top blockers. Supply an editorial overlay for authored bets.' : 'Compare possible outcomes, the work behind them and the next constraint to resolve.') +
    partialBanner() + posture +
    '<div class="options">' + data.bets.map((x, i) => '<button class="panel pad" data-bet="' + i + '" aria-pressed="' + (i === bet) + '"><span class="row"><b>' + betTitleHtml(x) + '</b></span><span class="explain">' + esc(x.why) + '</span>' + betStats(x) + '</button>').join('') + '</div>' +
    '<div class="panel pad night bet"><div><div class="over">' + (isAuto ? 'Auto-grouped candidate' : 'Proposed outcome') + '</div><h2>' + betOutcomeHtml(b) + '</h2><div class="opts">' +
    focusCta +
    (epicItem ? '<button class="sublink" data-item="' + esc(epicItem.id) + '">Epic ' + esc(epicItem.id) + ' ↗</button>' : '') +
    (b.area !== undefined && areas[b.area] ? '<button class="sublink" data-mix-area="' + esc(b.area) + '">' + esc(areas[b.area]) + ' in Work mix →</button>' : '') +
    '</div></div><div><h3>What would count as progress?</h3><p>' + esc(b.test) + '</p></div><div><h3>Trade-off</h3><p>' + esc(b.cost) + '</p></div></div>' +
    '<div class="delta">' +
    col('was', 'Work to build on', wasCap, b.counts?.colTotals?.was) +
    col('next', 'Work to pursue', 'Check each item status before starting.', b.counts?.colTotals?.next) +
    col('risk', 'Open questions and risks', 'Inspect explicit links in Dependency lab.', b.counts?.colTotals?.risk) +
    '</div>' +
    epicsHtml +
    '<p style="margin-top:16px" class="small">' + (isAuto ? 'Auto-grouped from tracker records — not owner commitments.' : 'Editorial proposals — not tracker commitments.') + ' Counts cannot tell us which option is cheapest or fastest.</p>';
}

function heatBucketClass(count, peak) {
  const ratio = Math.sqrt(count / Math.max(1, peak));
  if (ratio <= 0.25) return 'h1';
  if (ratio <= 0.45) return 'h2';
  if (ratio <= 0.65) return 'h3';
  if (ratio <= 0.85) return 'h4';
  return 'h5';
}

function mixResultsHtml() {
  const f = { status: mixStatus, kind, priority: mixPrio, area: mixArea, label: mixLabel, assignee: mixAssignee, text: mixQuery.trim() };
  const source = items.filter(t => Boolean(t[metric]) && matchesFacet(t, f));
  const undatedMetric = metric === 'closed'
    ? items.filter(t => isClosed(t) && !t.closed && matchesFacet(t, f))
    : items.filter(t => !t.created && matchesFacet(t, f));
  const cols = days.map(d => source.filter(t => {
    const ts = t[metric];
    if (!ts) return false;
    return cmpIso(ts, data.at) <= 0 && dayKey(ts) === d;
  }));
  const inWindow = cols.flat();
  const firstDay = days[0], lastDay = days[days.length - 1];
  const earlierOutside = source.filter(t => { const k = dayKey(t[metric]); return Boolean(k) && k < firstDay; });
  const laterOutside = source.filter(t => {
    const ts = t[metric];
    return Boolean(ts) && cmpIso(ts, data.at) > 0;
  });
  const mx = Math.max(1, ...cols.map(x => x.length));
  const cells = areas.map((_, i) => cols.map(c => c.filter(t => t.area === i)));
  const peak = Math.max(1, ...cells.flat().map(c => c.length));
  const totals = cells.map(c => c.flat());
  const visibleAreas = areas.map((_, i) => i).filter(i => mixArea === 'all' || String(i) === String(mixArea));
  const order = visibleAreas.slice().sort((a, b) => totals[b].length - totals[a].length);
  const gridCols = 'grid-template-columns:145px repeat(' + days.length + ',minmax(20px,1fr)) 44px';
  const lastIdx = days.length - 1;
  const bar = cols.map((list, k) => group(
    dateFmt(days[k]) + ' · ' + metric,
    list,
    k === lastIdx ? 'last' : '',
    '<span>' + list.length + '</span>' + (list.length ? '<i style="height:' + (list.length / mx * 84) + '%"></i>' : ''),
    dateFmt(days[k]) + ', ' + list.length + ' ' + metric + ' records',
  )).join('');
  const heat = order.map(i => '<div class="heat" style="' + gridCols + '">' + group(areas[i] + ' · ' + metric, totals[i], '', esc(areas[i])) +
    cells[i].map((c, k) => {
      if (!c.length) return '<span class="empty"></span>';
      const cls = heatBucketClass(c.length, peak);
      const gk = 'h_' + i + '_' + k;
      drill.set(gk, [areas[i] + ' · ' + dateFmt(days[k]) + ' · ' + metric, c]);
      return '<button class="' + cls + '" title="' + esc(areas[i]) + ' · ' + dateFmt(days[k]) + '" aria-label="' + esc(areas[i]) + ', ' + dateFmt(days[k]) + ', ' + c.length + ' ' + metric + '" data-group="' + gk + '">' + c.length + '</button>';
    }).join('') + '<b>' + totals[i].length + '</b></div>').join('');
  const last = cols[lastIdx] || [];
  const topLast = Math.max(0, ...visibleAreas.map(i => cells[i][lastIdx].length));
  const topAreas = visibleAreas.filter(i => topLast > 0 && cells[i][lastIdx].length === topLast);
  const peakDayIdx = cols.reduce((best, c, k) => c.length > cols[best].length ? k : best, 0);
  const lastNote = !last.length ? 'No matching timestamps on this partial day.' : topAreas.length === 1 ? areas[topAreas[0]] + ' accounts for ' + topLast + ' of these ' + metric + ' records.' : topAreas.length + ' areas tied at ' + topLast + ' each (' + topAreas.slice(0, 3).map(i => areas[i]).join(', ') + (topAreas.length > 3 ? '…' : '') + ').';
  const openByArea = visibleAreas.map(i => {
    const a = live.filter(t => t.area === i && isOpenWork(t) && matchesFacet(t, f));
    return { i, a, blk: a.filter(isBlockedItem).length };
  }).filter(x => x.a.length).sort((a, b) => b.a.length - a.a.length || b.blk - a.blk);
  const deferredMatching = live.filter(t => t.status === 'deferred' && (mixArea === 'all' || String(t.area) === String(mixArea)) && matchesFacet(t, f));
  const unknownMatching = live.filter(t => t.status === 'unknown' && (mixArea === 'all' || String(t.area) === String(mixArea)) && matchesFacet(t, f));
  const openTotal = openByArea.reduce((n, x) => n + x.a.length, 0);
  const earlierDisclosure = earlierOutside.length
    ? ' · ' + group('Earlier matching ' + metric + ' records (before ' + dateFmt(firstDay) + ')', earlierOutside, 'action', '+' + earlierOutside.length + ' earlier outside ' + days.length + '-day chart ↗')
    : '';
  const laterDisclosure = laterOutside.length
    ? ' · ' + group('Later matching ' + metric + ' records (after capture)', laterOutside, 'action', '+' + laterOutside.length + ' dated after capture ↗')
    : '';
  const undatedDisclosure = undatedMetric.length
    ? ' · ' + group(metric === 'closed' ? 'Closed without recorded date' : 'Without recorded creation date', undatedMetric, 'action', '+' + undatedMetric.length + (metric === 'closed' ? ' closed without date ↗' : ' without created date ↗'))
    : '';
  const compactSearchNote = data.compactedClosedCount && f.text
    ? ' Note: text search skips prose compacted from ' + data.compactedClosedCount + ' older closed items (full text in snapshot.json).'
    : '';

  return '<div class="split"><div class="panel"><div class="scrolldesc small">Swipe across the chart for earlier days.</div><div class="scroll heatScroll" tabindex="0" aria-label="Daily activity by area"><div class="graph"><div class="bargrid" style="' + gridCols + '"><div><div class="measure">' + inWindow.length + '</div><small>' + metric + ' in ' + days.length + 'd · UTC</small></div>' + bar + '</div><div class="heat" style="' + gridCols + '"><small>' + dateFmt(firstDay) + ' — ' + dateFmt(lastDay) + '</small>' + days.map((d, k) => '<span class="day">' + d.slice(8) + (k === lastIdx ? '*' : '') + '</span>').join('') + '<b>Total</b></div>' + heat + '</div></div><div class="proof">Stronger cell contrast indicates more records. Blank cells have no matching timestamps. *' + dateFmt(lastDay) + ' through ' + clockFmt(data.at) + ' UTC.' + earlierDisclosure + laterDisclosure + undatedDisclosure + compactSearchNote + '</div></div>' +
    '<div class="side"><div class="panel pad night"><div class="over">' + dateFmt(lastDay) + ' · partial day</div><div class="measure">' + last.length + '</div><p>' + esc(lastNote) + '</p>' + (cols[peakDayIdx]?.length ? '<small style="display:block;margin:-8px 0 14px">Peak in view · ' + dateFmt(days[peakDayIdx]) + ' (' + cols[peakDayIdx].length + ' ' + metric + ')</small>' : '') + group(dateFmt(lastDay) + ' · ' + metric, last, 'action', 'Inspect the day ↗') + '</div>' +
    '<div class="panel pad"><div class="spread"><h2>Still open</h2><small>' + openTotal + ' open' + (deferredMatching.length ? ' · ' + deferredMatching.length + ' deferred' : '') + (unknownMatching.length ? ' · ' + unknownMatching.length + ' unknown status' : '') + '</small></div><p class="small">Sorted by confirmed open count for active filters.</p>' + (openByArea.map(({ i, a, blk }) => group(areas[i] + ' · open', a, 'smallrow', '<span><strong>' + esc(areas[i]) + '</strong>' + (blk ? '<span class="openTag">' + blk + (depsCollected ? ' blocked' : partialBeadsDeps ? ' blocked, partial' : ' marked blocked') + '</span>' : '') + '</span><b>' + a.length + ' ↗</b>')).join('') || '<p class="small">' + (mixStatus === 'Closed' ? 'Status filter is set to Closed; clear it to view open work.' : mixStatus === 'Deferred' ? 'Status filter is set to Deferred; clear it to view open work.' : mixStatus === 'Unknown status' ? 'Status filter is set to Unknown status; inspect unknown-status records below or clear the filter.' : 'No confirmed open items match these filters.') + '</p>') + (deferredMatching.length ? '<div style="margin-top:8px">' + group('Deferred matching items', deferredMatching, 'action', 'Inspect ' + deferredMatching.length + ' deferred ↗') + '</div>' : '') + (unknownMatching.length ? '<div style="margin-top:8px">' + group('Unknown-status matching items', unknownMatching, 'action', 'Inspect ' + unknownMatching.length + ' unknown-status ↗') + '</div>' : '') + '</div></div></div>';
}

function mixSummaryText(f) {
  const dated = items.filter(t => Boolean(t[metric]) && matchesFacet(t, f)).length;
  const undated = metric === 'closed'
    ? items.filter(t => isClosed(t) && !t.closed && matchesFacet(t, f)).length
    : items.filter(t => !t.created && matchesFacet(t, f)).length;
  const total = dated + undated;
  return total + ' ' + metric + ' total' + (undated ? ' (' + undated + ' undated)' : '');
}

function mixView() {
  if (trackerUnavailable) return trackerUnknownView('Where has the work concentrated?');
  const hasFilter = kind !== 'all' || mixStatus !== 'all' || mixPrio !== 'all' || mixLabel !== 'all' || mixAssignee !== 'all' || mixArea !== 'all' || Boolean(mixQuery.trim());
  const f = { status: mixStatus, kind, priority: mixPrio, area: mixArea, label: mixLabel, assignee: mixAssignee, text: mixQuery.trim() };
  return hero('Where has the work concentrated?', 'Daily tracker records by ' + (data.areaSource === 'overlay' ? 'configured workstream.' : 'auto-derived area (epics & labels).') + ' Time and business value remain unknown.',
    '<div class="row"><div class="seg" role="group" aria-label="Timestamp metric">' + ['closed', 'created'].map(k => '<button class="' + (k === metric ? 'on' : '') + '" aria-pressed="' + (k === metric) + '" data-metric="' + k + '">' + (k === 'closed' ? 'Closed' : 'Created') + '</button>').join('') + '</div><select aria-label="Record type" id="kind"><option value="all">All types</option>' + kindsPresent.map(k => '<option value="' + esc(k) + '" ' + (k === kind ? 'selected' : '') + '>' + esc(kindPlural(k)) + '</option>').join('') + '</select></div>') +
    partialBanner() +
    '<div class="filterbar" role="region" aria-label="Work mix filters">' +
    '<select id="mixStatus" aria-label="Status filter"><option value="all">All statuses</option>' + statusChoices.map(k => '<option value="' + k + '" ' + (mixStatus === k ? 'selected' : '') + '>' + k + '</option>').join('') + '</select>' +
    '<select id="mixPrio" aria-label="Priority filter">' + prioOpts(mixPrio) + '</select>' +
    '<select id="mixArea" aria-label="Area filter"><option value="all">All areas</option>' + areas.map((n, i) => '<option value="' + i + '" ' + (mixArea === String(i) ? 'selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
    '<select id="mixLabel" aria-label="Tag filter">' + labelOpts(mixLabel) + '</select>' +
    '<select id="mixAssignee" aria-label="Assignee filter">' + assigneeOpts(mixAssignee) + '</select>' +
    '<input id="mixQuery" type="search" aria-label="Filter work mix by text" placeholder="Filter by ID, title, notes…" value="' + esc(mixQuery) + '">' +
    '<span class="fsum" id="mixFilterSummary" role="status" aria-live="polite" ' + (hasFilter ? '' : 'hidden') + '><span>' + mixSummaryText(f) + '</span><button class="action" data-do="resetMix">Reset filters</button></span></div>' +
    '<div id="mix-results">' + mixResultsHtml() + '</div>';
}

function qSubset() {
  return queue.filter(t => {
    if (queueMode !== 'all' && (queueMode === 'decisions' ? t.kind !== 'decision' : t.kind === 'decision')) return false;
    if (qOpenOnly && !isOpenWork(t)) return false;
    if (qArea !== 'all' && String(t.area) !== String(qArea)) return false;
    if (qBlock === 'blocked' && !isBlockedItem(t)) return false;
    if (qBlock === 'unresolved' && !hasUnresolvedDep(t)) return false;
    if (qBlock === 'unlinked' && !(t.status === 'blocked' && !pending(t).length && !hasUnresolvedDep(t))) return false;
    if (qBlock === 'linked' && !pending(t).length) return false;
    if (qBlock === 'unlocks' && !(reachOf(t.id) > 0 || directKids(t).length > 0 || hasUnknownDownstream(t))) return false;
    if (qSearch.trim()) {
      const hay = [t.id, titleOf(t), t.name, areas[t.area] || '', ...labelsOf(t)].join(' ').toLowerCase();
      if (!hay.includes(qSearch.trim().toLowerCase())) return false;
    }
    return true;
  }).sort((a, b) => sort === 'priority' ? ((a.priority ?? Infinity) - (b.priority ?? Infinity)) : 0);
}
const qRowMeta = a => {
  const cnt = notesFor(a.id).length;
  const unkN = unknownPendingCount(a);
  const unresParts = [];
  if (a.unresolvedRequires) unresParts.push(a.unresolvedRequires + ' external');
  if (unkN) unresParts.push(unkN + ' unknown-status');
  const unres = unresParts.length ? ' · +' + unresParts.join(', ') + ' uncertain prereq' : '';
  const hold = a.kind !== 'decision' && a.status === 'blocked' && !pending(a).length && !hasUnresolvedDep(a) ? ' · No listed prereq' : '';
  return a.id + ' · ' + (areas[a.area] || '') + hold + unres + (cnt ? ' · Notes ' + cnt : '');
};

/** O(1) Dependency lab impact summary reading precomputed counts without graph traversal or dependent-array allocation (Claude F5 / Codex R2-10, R3-06 / Neon R2-F5). */
function impactSummary(item) {
  const unkDepCount = unknownChildCount(item);
  const hasUnkDown = hasUnknownDownstream(item);
  const clearsN = clearsOf(item.id);
  const reachN = reachOf(item.id);
  const selfUnknownCited = item.status === 'unknown' && unkDepCount > 0;
  const clearsUncertain = !depsCollected || selfUnknownCited || (unkDepCount > 0 && clearsN === 0);
  const reachUncertain = !depsCollected || selfUnknownCited || (hasUnkDown && reachN === 0);
  const clearsCell = clearsUncertain ? '—' : unkDepCount > 0 ? clearsN + '+' : String(clearsN);
  const reachCell = reachUncertain ? '—' : hasUnkDown ? reachN + '+' : String(reachN);
  const clearsPill = !depsCollected
    ? null
    : clearsUncertain
      ? '<span class="pill warn">Clears Unknown</span>'
      : '<span class="pill ' + (clearsN ? 'teal' : '') + '">Clears ' + clearsN + ' directly' + (unkDepCount ? ' (+' + unkDepCount + ' unknown)' : '') + '</span>';
  const reachPill = !depsCollected
    ? null
    : reachUncertain
      ? '<span class="pill warn">Reach Unknown</span>'
      : '<span class="pill">Reach ' + reachN + (hasUnkDown ? ' (+unknown downstream)' : '') + '</span>';
  return {
    unkDepCount,
    hasUnkDown,
    clearsN,
    reachN,
    selfUnknownCited,
    clearsUncertain,
    reachUncertain,
    clearsCell,
    reachCell,
    clearsPill,
    reachPill,
  };
}

/** Selected-item expansion resolving direct, unknown-dependent, and downstream lists once per render (Claude F5 / Codex R2-10, R3-06). */
function impactDetail(item) {
  const summary = impactSummary(item);
  const unkDependents = unknownChildren(item);
  const direct = directKids(item);
  const affected = reachList(item.id);
  const directOpen = direct.filter(isOpenWork);
  const directDeferred = direct.filter(x => x.status === 'deferred');
  const deferredAffected = affected.filter(x => x.status === 'deferred');
  return { ...summary, unkDependents, direct, affected, directOpen, directDeferred, deferredAffected };
}

/** Pure renderer for Dependency lab list + detail (returns header text/state without DOM side effects). */
function labBodyHtml() {
  const modeTotal = queue.filter(t => queueMode === 'all' || (queueMode === 'decisions' ? t.kind === 'decision' : t.kind !== 'decision')).length;
  const set = qSubset();
  const qFiltered = qArea !== 'all' || qBlock !== 'all' || qOpenOnly || Boolean(qSearch.trim());
  const headText = (qFiltered ? set.length + ' of ' + modeTotal : String(set.length)) + ' ' + (queueMode === 'decisions' ? 'decisions' : 'items');

  if (!set.length) {
    return {
      headText,
      qFiltered,
      listHtml: '<div class="pad"><p class="small">No constraints match these filters.</p>' + (qFiltered ? '<button class="action" style="margin-top:10px" data-do="resetQueue">Reset queue filters</button>' : '') + '</div>',
      detailHtml: '<h2>No constraint selected</h2><p class="intro">Adjust the queue toggle or filters to inspect a decision or blocker.</p>',
    };
  }
  if (!current || !set.includes(current)) { current = set[0]; simShowAll = false; }
  const t = current, g = guideFor(t), label = g?.title || t.name;
  const pre = pending(t), unkPre = unknownPending(t);
  const im = impactDetail(t);
  const { direct, affected, directOpen, directDeferred, deferredAffected, unkDependents, hasUnkDown, clearsN, reachN, selfUnknownCited, clearsUncertain, reachUncertain } = im;
  const downUnkSuffix = hasUnkDown ? ' (+unknown-status downstream)' : '';
  const downDefSuffix = deferredAffected.length ? ' (+' + deferredAffected.length + ' deferred)' : '';
  const ask = g?.ask || (
    t.status === 'unknown'
      ? 'Tracker status is unknown — confirm whether this item is open or closed before evaluating downstream impact.' + (unkDependents.length ? ' ' + unkDependents.length + ' live item(s) cite this record.' : '')
      : !isOpenWork(t)
        ? 'Currently deferred — resume or reprioritize before acting.' + (direct.length > 0 ? (depsCollected ? ' ' + direct.length + ' dependent(s) cite this record.' : ' Retained links show ' + direct.length + ' dependent(s) (dependency coverage is partial).') : '')
        : pre.length
          ? 'Resolve the listed prerequisites, then confirm remaining work with the assignee.'
          : hasUnresolvedDep(t)
            ? 'Inspect the unresolved or unknown-status prerequisite(s) before starting.'
            : t.status === 'blocked'
              ? 'Confirm the source of the block and what evidence would resolve it.'
              : t.status === 'proposed'
                ? 'Currently proposed — review and accept before acting.' + (direct.length > 0 ? ' ' + direct.length + ' dependent(s) cite this record.' : '')
                : directOpen.length > 0
                  ? !depsCollected
                    ? 'Retained links show ' + directOpen.length + ' direct open dependent(s); dependency coverage is partial — confirm full blockers and item readiness before starting.'
                    : isReadyItem(t)
                      ? clearsUncertain
                        ? 'Ready to execute — listed prerequisite for ' + directOpen.length + ' open item(s) plus ' + unkDependents.length + ' unknown-status record(s) (' + reachN + ' confirmed open downstream' + downUnkSuffix + downDefSuffix + '; direct clears Unknown until unknown dependents are verified).'
                        : 'Ready to execute — completing this directly clears ' + clearsN + ' open item(s) and advances ' + reachN + ' open downstream' + downUnkSuffix + downDefSuffix + '.'
                      : clearsUncertain
                        ? 'Cited by ' + directOpen.length + ' open item(s) plus ' + unkDependents.length + ' unknown-status record(s) (' + reachN + ' confirmed open downstream' + downUnkSuffix + downDefSuffix + ') — confirm item status, readiness, and unknown dependents before starting.'
                        : clearsN > 0
                          ? 'Unblocks ' + clearsN + ' open item(s) directly (' + reachN + ' open downstream' + downUnkSuffix + downDefSuffix + ') once completed — confirm item status and readiness before starting.'
                          : 'Listed prerequisite for ' + directOpen.length + ' open item(s) (' + reachN + ' open downstream' + downUnkSuffix + downDefSuffix + '; additional prerequisites remain) — confirm item status and readiness before starting.'
                  : unkDependents.length > 0
                    ? unkDependents.length + ' unknown-status record(s) cite this item; confirm their status before estimating downstream unblocking.'
                    : directDeferred.length > 0
                      ? !depsCollected
                        ? 'Retained links show ' + directDeferred.length + ' deferred dependent(s); dependency coverage is partial — confirm priority and full blockers before starting.'
                        : 'Cited by ' + directDeferred.length + ' deferred item(s)' + (reachN > 0 ? ' (' + reachN + ' open item(s) further downstream' + (hasUnkDown ? ', plus unknown-status downstream' : '') + ')' : hasUnkDown ? ' (unknown-status record(s) appear further downstream)' : '') + ' — confirm priority before starting.'
                      : 'Review this decision or constraint and confirm next steps.'
  );
  const afterHtml = g?.after
    ? esc(g.after)
    : selfUnknownCited
      ? unkDependents.length + ' live item(s) cite this record, but its own tracker status is unknown — direct unblocking count is Unknown.'
      : depsCollected && clearsN > 0
        ? 'Directly unblocks ' + clearsN + ' open dependent item' + (clearsN === 1 ? '' : 's') + (hasUnkDown ? (unkDependents.length ? ' (+' + unkDependents.length + ' direct unknown-status dependent(s); additional unknown-status records may appear further downstream)' : ' (additional unknown-status record(s) appear further downstream)') : '') + (directDeferred.length ? ' (+' + directDeferred.length + ' deferred dependent(s))' : '') + '.'
        : directOpen.length > 0
          ? depsCollected
            ? 'Listed prerequisite for ' + directOpen.length + ' open dependent item' + (directOpen.length === 1 ? '' : 's') + ' (additional prerequisites remain' + (unkDependents.length ? '; +' + unkDependents.length + ' unknown-status dependent(s) with uncertain direct clears' : hasUnkDown ? '; additional unknown-status record(s) appear further downstream' : '') + ').'
            : 'Retained links list this as a prerequisite for ' + directOpen.length + ' open dependent item' + (directOpen.length === 1 ? '' : 's') + ' (dependency coverage is partial; direct unblocking count is Unknown).'
          : unkDependents.length > 0
            ? 'Cited by ' + unkDependents.length + ' unknown-status record(s); confirmed direct unblocking is Unknown until their status is resolved.'
            : directDeferred.length > 0
              ? 'Listed prerequisite for ' + directDeferred.length + ' deferred dependent item' + (directDeferred.length === 1 ? '' : 's') + ' (excluded from open unblocking counts until resumed' + (hasUnkDown ? '; unknown-status record(s) appear further downstream' : '') + ').'
              : 'Inspect item details and confirm downstream impact.';
  const directSet = new Set(direct.map(x => x.id));
  const further = affected.filter(x => !directSet.has(x.id));
  const released = live.filter(v => !sim.has(v.id) && isOpenWork(v) && pending(v).length && !hasUnresolvedDep(v) && pending(v).every(x => sim.has(x.id)));
  const releasedSet = new Set(released.map(v => v.id));
  const det = detailOf(t), tags = labelsOf(t);
  const holdParts = [];
  if (t.kind !== 'decision' && t.status === 'blocked' && !pre.length && !hasUnresolvedDep(t)) {
    holdParts.push('<div class="holdNote"><strong>No pending local prerequisite recorded</strong> · Marked blocked with 0 pending local links — confirm the unrecorded or external hold.</div>');
  }
  if (t.unresolvedRequires) {
    holdParts.push('<div class="holdNote"><strong>Unresolved recorded prerequisites · ' + t.unresolvedRequires + '</strong> · This record cites ' + t.unresolvedRequires + ' blocking ID(s) outside the loaded capture; resolving local prerequisites alone will not clear it.</div>');
  }
  if (unkPre.length) {
    holdParts.push('<div class="holdNote"><strong>Unknown-status prerequisites · ' + unkPre.length + '</strong> · ' + unkPre.length + ' local prerequisite(s) have unknown tracker status; blocking and readiness remain uncertain until confirmed.</div>');
  }
  if (hasReadinessConflict(t)) {
    holdParts.push('<div class="holdNote"><strong>Tracker readiness note</strong> · Raw tracker marked this item ready, but recorded constraints, item status, or incomplete coverage prevent treating it as ready to start.</div>');
  }
  const holdBlock = holdParts.join('');
  const ctxBlock = det.description === null ? '<div class="ctxQuote"><strong>Tracker description</strong><span class="withheld">Withheld by screening</span></div>' : det.description ? '<div class="ctxQuote"><strong>Tracker context</strong>' + esc(det.description.length > 240 ? det.description.slice(0, 239).trimEnd() + '…' : det.description) + '</div>' : '';
  const simItem = x => {
    const remIds = pending(x).filter(v => !sim.has(v.id)).map(v => esc(v.id)).join(' + ');
    const unresBits = [];
    if (x.unresolvedRequires) unresBits.push(x.unresolvedRequires + ' unresolved link(s)');
    if (unknownPending(x).length) unresBits.push(unknownPending(x).length + ' unknown-status prereq(s)');
    const unresSuffix = unresBits.length ? (remIds ? ' + ' : '') + unresBits.join(' + ') : '';
    const simNote = sim.has(x.id) ? 'Assumed resolved' : releasedSet.has(x.id) ? 'Last listed prerequisite cleared' : (x.status === 'deferred' ? 'Deferred' + (remIds || unresSuffix ? ' · ' + remIds + unresSuffix : '') : (remIds + unresSuffix) || esc(statusLabel(x)));
    return '<div class="simrow"><input aria-label="Assume ' + esc(x.id) + ' resolved" type="checkbox" data-sim="' + esc(x.id) + '" ' + (sim.has(x.id) ? 'checked' : '') + '><button data-item="' + esc(x.id) + '">' + titleDisplay(x) + '<small>' + simNote + '</small></button></div>';
  };
  const simCap = simShowAll ? affected.length : 60;
  const simOverflow = !simShowAll && (direct.length > 60 || further.length > 60);
  const simSummaryLabel = !depsCollected
    ? affected.length + ' retained downstream (partial)'
    : (reachUncertain ? 'Unknown open downstream' : reachN + ' open downstream') + (deferredAffected.length ? ' (+' + deferredAffected.length + ' deferred)' : '') + (hasUnkDown && !reachUncertain ? ' (+unknown)' : '');
  const simSection = affected.length
    ? '<details class="scenario" ' + (sim.size || simShowAll ? 'open' : '') + '><summary>Test a resolution · ' + simSummaryLabel + '</summary><small>Check a step to assume it is complete. This never changes the tracker.' + (partialBeadsDeps ? ' Beads dependency coverage is partial; simulation reflects retained links only.' : '') + (hasUnkDown ? ' Unknown-status records downstream are excluded from confirmed simulation counts.' : '') + '</small>' +
      (sim.size ? '<div class="simBanner">What-if active (' + sim.size + ' assumed resolved) · source tracker unchanged</div>' : '') +
      '<div class="simGroup">Selected constraint</div>' + simItem(t) +
      (direct.length ? '<div class="simGroup">Direct dependents · ' + direct.length + '</div>' + direct.slice(0, simCap).map(simItem).join('') : '') +
      (further.length ? '<div class="simGroup">Further downstream · ' + further.length + '</div>' + further.slice(0, simCap).map(simItem).join('') : '') +
      (simOverflow ? '<p style="margin-top:8px"><button class="action" data-do="simExpand">Show all ' + affected.length + ' downstream simulation controls</button></p>' : '') +
      '<div class="spread" style="margin-top:10px"><b>' + released.length + ' open losing their last link</b><div class="row">' + (!sim.has(t.id) ? '<button class="action" data-sim-one="' + esc(t.id) + '">Simulate resolving ' + esc(t.id) + '</button>' : '') + '<button class="action" data-do="reset">Reset</button></div></div></details>'
    : unkDependents.length > 0
      ? '<div class="ctxQuote" style="margin-top:14px"><strong>Downstream reach · Unknown</strong>' + (selfUnknownCited ? unkDependents.length + ' live record(s) cite this item (shown above), but its own tracker status is unknown; confirmed downstream reach is Unknown until verified.' : unkDependents.length + ' unknown-status record(s) cite this item (shown above); confirmed downstream reach is Unknown until their status is verified.') + '</div>'
      : '<div class="ctxQuote" style="margin-top:14px"><strong>Downstream reach · ' + (depsCollected ? '0 recorded' : partialBeadsDeps ? 'Unknown (partial coverage)' : 'Unknown (not collected)') + '</strong>' + (depsCollected ? 'No unfinished items cite this record via a recorded blocking link.' : depsUnavailableNote()) + '</div>';

  // Windowed QUEUE_PAGE-row slice containing the active item so jumps past row 250 always render & scroll the selected row into view (Codex R2-08).
  const curIdx = Math.max(0, set.indexOf(t));
  const pageStart = Math.floor(curIdx / QUEUE_PAGE) * QUEUE_PAGE;
  const pageEnd = Math.min(set.length, pageStart + QUEUE_PAGE);
  const pageFooter = set.length > QUEUE_PAGE
    ? '<div class="spread" style="padding:10px 12px"><span class="small">Showing items ' + (pageStart + 1) + '–' + pageEnd + ' of ' + set.length + '.</span><span class="row">' +
      (pageStart > 0 ? '<button class="action" data-qpage="' + esc(set[Math.max(0, pageStart - QUEUE_PAGE)].id) + '">← Previous 250</button>' : '') +
      (pageEnd < set.length ? '<button class="action" data-qpage="' + esc(set[pageEnd].id) + '">Next 250 →</button>' : '') +
      '</span></div>'
    : '';
  const listHtml = '<div class="qscroll" role="region" aria-label="Constraint queue"><div class="qr cap"><span>Prio</span><span>Question or task</span><span>Clears</span><span>Reach</span></div>' +
    set.slice(pageStart, pageEnd).map(a => {
      const aim = impactSummary(a);
      return '<button class="qr" aria-pressed="' + (a === t) + '" data-select="' + esc(a.id) + '"><span class="mono">' + prioHtml(a) + '</span><span><b>' + titleDisplay(a) + '</b><small>' + esc(qRowMeta(a)) + '</small></span><strong>' + aim.clearsCell + '</strong><strong>' + aim.reachCell + '</strong></button>';
    }).join('') +
    pageFooter + '</div>' +
    '<div class="proof">' + (depsCollected ? 'Clears counts open direct dependents with no other pending or unresolved link. Reach counts open items on longer paths (+ denotes additional unknown-status downstream records). Use ↑/↓ arrows to triage.' : partialBeadsDeps ? depsUnavailableNote() + ' Clears and Reach totals remain Unknown while dependency coverage is partial.' : depsUnavailableNote() + ' Clears and Reach are Unknown.') +
    (data.cycleCount ? ' ' + data.cycleCount + ' dependency cycle edge(s) detected and handled safely.' : '') +
    (cov.unresolvedRequiresCount ? ' ' + cov.unresolvedRequiresCount + ' blocking link(s) referenced IDs outside this capture.' : '') + '</div>';

  const directNote = x => {
    const others = pending(x).length - 1;
    const ext = x.unresolvedRequires || 0;
    const unk = unknownPending(x).length;
    const prefix = x.status === 'deferred' ? 'Deferred · ' : '';
    if (others === 0 && ext === 0 && unk === 0) return x.status === 'deferred' ? 'Deferred' : 'Last listed blocker';
    const parts = [];
    if (others > 0) parts.push(others + ' other pending');
    if (ext > 0) parts.push(ext + ' unresolved link(s)');
    if (unk > 0) parts.push(unk + ' unknown-status prereq(s)');
    return prefix + parts.join(' + ');
  };
  const directHtml =
    (direct.length
      ? '<div class="direct"><div class="spread"><small>Direct dependents · ' + direct.length + '</small>' + (direct.length > 60 ? group(t.id + ' · direct dependents', direct, 'action', 'Browse all ' + direct.length + ' ↗', '', 'lab-direct') : '') + '</div>' + direct.slice(0, 60).map(x => itemRow(x, directNote(x))).join('') + '</div>'
      : '') +
    (unkDependents.length
      ? '<div class="direct"><div class="spread"><small>' + (t.status === 'unknown' ? 'Citing records (uncertain impact) · ' : 'Unknown-status dependents · ') + unkDependents.length + '</small>' + (unkDependents.length > 60 ? group(t.id + ' · ' + (t.status === 'unknown' ? 'citing records' : 'unknown-status dependents'), unkDependents, 'action', 'Browse all ' + unkDependents.length + ' ↗', '', 'lab-unk-direct') : '') + '</div>' + unkDependents.slice(0, 60).map(x => itemRow(x, statusLabel(x))).join('') + '</div>'
      : '');

  const impactPills = !depsCollected
    ? (partialBeadsDeps ? '<span class="pill warn">Deps partial</span>' : '<span class="pill warn">Deps not collected</span>')
    : im.clearsPill + im.reachPill + (deferredAffected.length ? '<span class="pill">' + deferredAffected.length + ' deferred downstream</span>' : '');

  const detailHtml = '<div class="spread"><span class="over">Suggested next step</span><button class="action" data-item="' + esc(t.id) + '">' + esc(t.id) + ' ↗</button></div><h2>' + (t.titleWithheld && !g?.title ? titleHtml(t) : esc(label)) + '</h2>' +
    '<div class="impacts">' + badge(t) + '<span class="pill">' + prioHtml(t) + '</span><span class="pill">' + esc(areas[t.area] || '') + '</span>' +
    impactPills +
    tags.map(l => '<span class="pill">' + esc(l) + '</span>').join('') + '</div>' +
    '<p class="intro">' + esc(ask) + '</p>' + holdBlock + ctxBlock +
    (pre.length ? '<h3>First resolve</h3>' + pre.map(x => itemRow(x, statusLabel(x))).join('') : '') +
    (unkPre.length ? '<h3>Uncertain prerequisites (status unknown)</h3>' + unkPre.map(x => itemRow(x, 'Status unknown')).join('') : '') +
    '<div class="todo"><b>What follows</b><p>' + afterHtml + '</p></div>' +
    directHtml +
    simSection + '<div class="divider"></div>' + renderFeedbackBox(t, 'lab');

  return { headText, qFiltered, listHtml, detailHtml };
}

function labView() {
  if (trackerUnavailable) return trackerUnknownView('What will unblock development?');
  const decCount = queue.filter(t => t.kind === 'decision').length;
  const workCount = queue.length - decCount;
  const qAreas = [...new Set(queue.map(t => t.area))].sort((a, b) => (areas[a] || '').localeCompare(areas[b] || ''));
  const controls = '<div class="seg" role="group" aria-label="Queue scope">' +
    [['decisions', 'Decisions (' + decCount + ')'], ['work', 'Enabling & blocked (' + workCount + ')'], ['all', 'All (' + queue.length + ')']].map(([k, n]) =>
      '<button class="' + (queueMode === k ? 'on' : '') + '" aria-pressed="' + (queueMode === k) + '" data-queue="' + k + '">' + n + '</button>'
    ).join('') + '</div>';
  const { headText, qFiltered, listHtml, detailHtml } = labBodyHtml();
  const openOnlyLabel = queueHasDeferred && queueHasUnknown
    ? 'Exclude deferred &amp; unknown'
    : queueHasUnknown
      ? 'Exclude unknown status'
      : 'Exclude deferred';
  const openOnlyCtrl = queueHasNonOpen
    ? '<label class="qcheck"><input type="checkbox" id="qOpenOnly" ' + (qOpenOnly ? 'checked' : '') + '> ' + openOnlyLabel + '</label>'
    : '';
  const queueHasUnresolved = queue.some(hasUnresolvedDep);
  const filterStrip = '<div class="qfilters"><select id="qArea" aria-label="Filter queue by area"><option value="all">All areas</option>' + qAreas.map(i => '<option value="' + i + '" ' + (qArea === String(i) ? 'selected' : '') + '>' + esc(areas[i]) + '</option>').join('') + '</select><select id="qBlock" aria-label="Filter queue by constraint type"><option value="all">All constraints</option><option value="blocked" ' + (qBlock === 'blocked' ? 'selected' : '') + '>Blocked / waiting</option><option value="unlinked" ' + (qBlock === 'unlinked' ? 'selected' : '') + '>No listed prereq</option><option value="linked" ' + (qBlock === 'linked' ? 'selected' : '') + '>Has pending prereq</option>' + (queueHasUnresolved ? '<option value="unresolved" ' + (qBlock === 'unresolved' ? 'selected' : '') + '>Unresolved links</option>' : '') + '<option value="unlocks" ' + (qBlock === 'unlocks' ? 'selected' : '') + '>Has downstream dependents</option></select>' + openOnlyCtrl + '<input id="qSearch" type="search" aria-label="Filter queue" placeholder="Filter queue…" value="' + esc(qSearch) + '"><button class="action" id="qResetBtn" data-do="resetQueue" ' + (qFiltered ? '' : 'hidden') + '>Reset</button></div>';
  const depsNote = !depsCollected
    ? partialBeadsDeps
      ? '<div class="holdNote" style="margin:0 0 18px"><strong>Partial dependency coverage</strong> · ' + depsUnavailableNote() + '</div>'
      : '<div class="holdNote" style="margin:0 0 18px"><strong>Structured dependencies not collected</strong> · ' + depsUnavailableNote() + ' Only explicit blocked labels or decision items appear here.</div>'
    : '';
  return hero('What will unblock development?', 'Ranked by open work losing its last listed prerequisite, then open downstream reach and tracker priority. Counts exclude closed and deferred work.', controls) +
    partialBanner() + depsNote +
    '<div class="queue"><section class="panel"><div class="spread qhead"><h3><span id="qHeadTitle" role="status" aria-live="polite">' + esc(headText) + '</span></h3><select id="sort" aria-label="Rank by"><option value="impact">Impact first</option><option value="priority" ' + (sort === 'priority' ? 'selected' : '') + '>Priority first</option></select></div>' + filterStrip +
    '<div id="queue-list">' + listHtml + '</div></section><section id="question" tabindex="-1" class="panel pad">' + detailHtml + '</section></div>';
}

const effortOf = arr => arr.reduce((s, t) => s + (t.kind === 'epic' || !Object.hasOwn(hours, t.kind) ? 0 : hours[t.kind]), 0);
const unmodeledOf = arr => arr.filter(t => t.kind !== 'epic' && !Object.hasOwn(hours, t.kind)).length;
const effortLabel = arr => {
  if (!modelEffort) return 'Unknown';
  const modeled = arr.filter(t => t.kind !== 'epic' && Object.hasOwn(hours, t.kind));
  const unm = unmodeledOf(arr);
  if (!modeled.length) return unm ? 'Unmodeled (' + unm + ')' : 'Excluded';
  return fmt(effortOf(arr)) + ' h' + (unm ? ' (+' + unm + ' unmodeled)' : '');
};
function effortFormula(arr) {
  const parts = Object.entries(hours).map(([k, v]) => { const n = arr.filter(t => t.kind === k).length; return n ? n + ' ' + k + (n === 1 ? '' : 's') + ' × ' + fmt(v) + ' h' : ''; }).filter(Boolean);
  const ep = arr.filter(t => t.kind === 'epic').length;
  const unm = unmodeledOf(arr);
  const base = parts.length
    ? parts.join(' + ') + ' = ' + fmt(effortOf(arr)) + ' h'
    : unm
      ? 'No modeled records'
      : ep
        ? 'All records excluded (epics only)'
        : '0 h';
  return base +
    (ep ? ' · ' + ep + ' epic' + (ep === 1 ? '' : 's') + ' excluded' : '') +
    (unm ? ' · ' + unm + ' unmodeled record' + (unm === 1 ? '' : 's') : '');
}
function demoUsage() {
  const u = data.syntheticUsage; if (!u) return '';
  const models = u.events.filter(e => e.kind === 'model'), tools = u.events.filter(e => e.kind === 'tool');
  const cols = ['input', 'output', 'cacheRead', 'cacheWrite'];
  const ratesObj = u.rates || {};
  // Render EVERY admitted model present in events or rates (never silently drop unpriced models, R3-12).
  const modelNames = [...new Set([
    ...Object.keys(ratesObj),
    ...models.map(e => (typeof e.model === 'string' && e.model ? e.model : 'Unknown model')),
  ])];
  const toolMap = new Map();
  for (const e of tools) {
    const toolKey = e.tool === null ? '__WITHHELD__' : (typeof e.tool === 'string' && e.tool ? e.tool : '__UNKNOWN__');
    const r = toolMap.get(toolKey) || {
      label: e.tool === null ? 'Withheld by screening' : (typeof e.tool === 'string' && e.tool ? e.tool : 'Unknown tool'),
      withheld: e.tool === null,
      total: 0,
      ok: 0,
      fail: 0,
    };
    r.total++; if (e.outcome === 'succeeded') r.ok++; else r.fail++;
    toolMap.set(toolKey, r);
  }
  const toolRows = [...toolMap.values()].sort((a, b) => b.total - a.total || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  return '<div class="demo"><b>' + esc(u.label) + '</b><p class="small">' + esc(u.note) + '</p><h4>Model tokens &amp; estimated cost</h4><div class="scroll"><table><thead><tr><th>Model</th><th>Calls</th><th>In</th><th>Out</th><th>Cache read</th><th>Cache %</th><th>Cache write</th><th>Est. cost</th></tr></thead><tbody>' +
    modelNames.map(name => {
      const rate = Object.hasOwn(ratesObj, name) ? ratesObj[name] : null;
      const m = models.filter(e => (typeof e.model === 'string' && e.model ? e.model : 'Unknown model') === name);
      const sums = cols.map(k => m.reduce((v, e) => v + (Number.isFinite(e[k]) ? e[k] : 0), 0));
      const hasAny = cols.map(k => m.some(e => Number.isFinite(e[k])));
      const allFinite = cols.map(k => m.length > 0 && m.every(e => Number.isFinite(e[k])));
      const fmtCol = i => !m.length ? '0' : !hasAny[i] ? 'Unknown' : fmt(sums[i]) + (allFinite[i] ? '' : '+');
      const pct = !m.length ? '—' : (!allFinite[0] || !allFinite[2]) ? 'Unknown' : sums[0] > 0 ? Math.round(100 * sums[2] / sums[0]) + '%' : '—';
      const costCell = !rate
        ? 'Unknown (unpriced)'
        : !m.length
          ? '$0.00000'
          : !hasAny.some(Boolean)
            ? 'Unknown'
            : (allFinite.every(Boolean) ? '' : '≥ ') + '$' + (sums.reduce((tot, n, i) => tot + n * rate[i], 0) / 1e6).toFixed(5);
      return '<tr><th>' + esc(name) + '</th><td>' + m.length + '</td><td>' + fmtCol(0) + '</td><td>' + fmtCol(1) + '</td><td>' + fmtCol(2) + '</td><td>' + pct + '</td><td>' + fmtCol(3) + '</td><td>' + costCell + '</td></tr>';
    }).join('') + '</tbody></table></div><h4>Tool calls · ' + tools.length + ' recorded</h4><div class="scroll"><table><thead><tr><th>Tool</th><th>Calls</th><th>Succeeded</th><th>Failed / other</th></tr></thead><tbody>' +
    toolRows.map(r => '<tr><th class="mono">' + (r.withheld ? '<span class="withheld">Withheld by screening</span>' : esc(r.label)) + '</th><td>' + r.total + '</td><td>' + r.ok + '</td><td class="' + (r.fail ? 'toolFail' : '') + '">' + (r.fail || '0') + '</td></tr>').join('') + '</tbody></table></div></div>';
}

let _changeGroups = [];
let _changeList = [];
function changesView() {
  if (trackerUnavailable) return trackerUnknownView('What changed in ' + data.project.name + '?');
  const prevMs = data.previous ? Date.parse(data.previous) : null;
  const windowed = !entire && prevMs !== null;
  const ws = data.windowSummary;
  const added = ws.createdIds.map(get).filter(Boolean);
  const finishedDated = ws.closedIds.map(get).filter(Boolean);
  const finishedUndated = ws.closedUndatedIds.map(get).filter(Boolean);
  const finishedUnknownPrior = (ws.closedUndatedUnknownPriorIds || []).map(get).filter(Boolean);
  const finished = [...finishedDated, ...finishedUndated];
  const earlierCount = ws.earlierUnfinishedCount;
  const both = (ws.createdAndClosedIds || []).map(get).filter(Boolean);
  // Use core-precomputed exact sub-ms full-history membership (R4-09 / S-05).
  const allClosedBounded = (ws.allClosedIds || []).map(get).filter(Boolean);
  const allCreatedBounded = (ws.allCreatedIds || []).map(get).filter(Boolean);
  const createdScope = windowed ? added : allCreatedBounded;
  const scope = windowed ? added : items;
  const list = windowed ? finished : allClosedBounded;
  _changeList = list;
  // Capability assignments are precomputed once in core/render.ts via compileSafePattern (no dynamic regex compilation in browser, R4-13 / R5-15).
  const capByItem = data.capability && data.capability.byItem ? data.capability.byItem : null;
  const hasCap = Boolean(capByItem && Object.keys(capByItem).length > 0);
  const capOf = t => {
    if (!hasCap) return areas[t.area] || 'Other work';
    const tag = Object.hasOwn(capByItem, t.id) ? capByItem[t.id] : null;
    if (tag === '__MULTI__') return 'Multiple capabilities';
    const names = data.capability?.names || {};
    return tag ? tag + ' · ' + (Object.hasOwn(names, tag) ? names[tag] : 'Other') : 'No named capability';
  };
  const buckets = new Map();
  for (const t of list) { const k = category === 'area' ? (areas[t.area] || 'Other work') : capOf(t); const a = buckets.get(k) || []; a.push(t); buckets.set(k, a); }
  const groups = [...buckets].map(([area, a]) => ({ area, a })).sort((x, y) => y.a.length - x.a.length);
  _changeGroups = groups;
  const maxG = groups.length ? Math.max(1, groups[0].a.length) : 1;
  const basisKnown = ws.priorUnfinishedBasisKnown !== false && earlierCount !== null && earlierCount !== undefined;
  const net = ws.netDelta;
  const otherDelta = ws.otherDelta;
  const undatedPart = finishedUndated.length ? ' − ' + finishedUndated.length + ' closed (date unknown)' : '';
  const adjustPart = basisKnown && otherDelta !== 0 ? (otherDelta > 0 ? ' + ' + otherDelta : ' − ' + Math.abs(otherDelta)) + ' reopened/adjusted' : '';
  const flowActions = group('Created and closed in window', both, 'action', both.length + ' created &amp; closed in window ↗') +
    (finishedUnknownPrior.length ? group('Undated closures from unknown prior status', finishedUnknownPrior, 'action', '+' + finishedUnknownPrior.length + ' undated closure(s) from unknown prior ↗') : '') +
    (unknownLive.length ? group('Unknown-status records', unknownLive, 'action', 'Inspect ' + unknownLive.length + ' unknown-status ↗') : '');
  const flowLine = windowed
    ? (basisKnown
      ? '<div class="flowNote"><span><strong>Queue flow:</strong> ' + earlierCount + ' earlier + ' + added.length + ' created − ' + finishedDated.length + ' closed' + undatedPart + adjustPart + ' = <strong>' + unfinishedNow.length + ' unfinished</strong> (' + (net >= 0 ? '+' : '') + net + ' net)' + (unknownLive.length ? ' · ' + unknownLive.length + ' unknown-status excluded' : '') + '</span><span class="row">' + flowActions + '</span></div>'
      : '<div class="flowNote"><span><strong>Queue flow:</strong> Earlier confirmed unfinished total and net movement are Unknown' + (ws.rawPriorUnfinishedCount !== null && ws.rawPriorUnfinishedCount !== undefined ? ' (raw historical non-closed count: ' + ws.rawPriorUnfinishedCount + ')' : '') + ' · ' + added.length + ' created · ' + finishedDated.length + ' closed' + (finishedUndated.length ? ' · ' + finishedUndated.length + ' closed (date unknown)' : '') + ' · <strong>' + unfinishedNow.length + ' confirmed unfinished now</strong>' + (unknownLive.length ? ' (' + unknownLive.length + ' unknown-status excluded)' : '') + '</span><span class="row">' + flowActions + '</span></div>')
    : unknownLive.length
      ? '<div class="flowNote"><span><strong>Status disclosure:</strong> ' + unknownLive.length + ' non-closed record(s) have unknown tracker status and are excluded from confirmed unfinished totals.</span>' + group('Unknown-status records', unknownLive, 'action', 'Inspect ' + unknownLive.length + ' unknown-status ↗') + '</div>'
      : '';
  const windowToggle = prevMs !== null
    ? '<div class="seg" role="group" aria-label="Change window"><button data-window="recent" class="' + (entire ? '' : 'on') + '" aria-pressed="' + (!entire) + '">Since ' + esc(dateFmt(data.previous)) + '</button><button data-window="all" class="' + (entire ? 'on' : '') + '" aria-pressed="' + entire + '">All work</button></div>'
    : '';
  const desc = !windowed
    ? 'All captured work through ' + dateFmt(data.at) + ', ' + clockFmt(data.at) + ' UTC.'
    : basisKnown
      ? dateFmt(data.previous) + ' ' + clockFmt(data.previous) + ' → ' + dateFmt(data.at) + ' ' + clockFmt(data.at) + ' UTC. Confirmed unfinished queue moved from ' + earlierCount + ' to ' + unfinishedNow.length + (unknownLive.length ? ' (excluding ' + unknownLive.length + ' unknown-status record(s))' : '') + '.'
      : dateFmt(data.previous) + ' ' + clockFmt(data.previous) + ' → ' + dateFmt(data.at) + ' ' + clockFmt(data.at) + ' UTC. Earlier confirmed unfinished count and net movement are Unknown (historical snapshot predates confirmed-live baseline separation).';
  const commitMetricHtml = gitReadable
    ? metricBox(gitPartial ? 'With admitted commits' : 'With commit references', list.filter(t => t.refs.length))
    : '<button data-do="sources"><b>Unknown</b><small>Git commits (' + esc(cov.gitStatus) + ') ↗</small></button>';
  const unfinishedMetricHtml = unknownLive.length
    ? group('Confirmed unfinished now (excluding unknown status)', unfinishedNow, '', '<b>' + unfinishedNow.length + '</b><small>Unfinished now (+' + unknownLive.length + ' unknown) ↗</small>')
    : metricBox('Unfinished now', unfinishedNow);
  const deltaCards = [
    [windowed ? 'New and unfinished' : 'Unfinished records', scope.filter(isConfirmedUnfinished)],
    [windowed ? 'Recently closed' : 'Closed records', list],
    ['In progress now', live.filter(t => t.status === 'in_progress')],
  ];
  return hero('What changed in ' + data.project.name + '?', desc, windowToggle) +
    partialBanner() +
    '<div class="panel pad metricbar">' + metricBox('Created', createdScope) + metricBox('Closed records', list) + metricBox('Closed features', list.filter(t => t.kind === 'feature')) + commitMetricHtml + unfinishedMetricHtml + '</div>' + flowLine +
    '<div class="review"><div class="panel pad"><div class="spread"><h2>Closed records</h2>' + (hasCap ? '<select id="category" aria-label="Group closures by"><option value="area">Workstream area</option><option value="cap" ' + (category === 'cap' ? 'selected' : '') + '>Capability ID</option></select>' : '<small>By workstream area · closure does not prove verification</small>') + '</div><div class="types">' + kindsPresent.map(k => { const a = list.filter(t => t.kind === k); return a.length ? group(k + ' · closed', a, 'chip', esc(k) + ' · ' + a.length + ' ↗') : ''; }).join('') + '</div><div class="matrixRow cap"><span>' + (category === 'area' ? 'Area' : 'Capability') + '</span><span>Closures</span><span>Items</span><span>' + (modelEffort ? 'Modeled' : 'Est. effort') + '</span></div>' +
    (groups.map(({ area, a }, idx) => group(area + ' · closed', a, 'matrixRow', '<b>' + esc(area) + '</b><div class="mini"><i style="width:' + (100 * a.length / maxG) + '%"></i></div><b>' + a.length + '</b><span data-effort-row="' + idx + '">' + effortLabel(a) + '</span>')).join('') || '<p class="small" style="padding:14px 0">No closed records in this window.</p>') +
    '<div class="divider"></div><a href="#mix" class="action">Explore activity over time →</a></div>' +
    '<div class="stack"><div class="panel pad"><div class="spread"><h2>Estimated effort</h2><div class="row" style="gap:8px"><span class="pill ' + (modelEffort ? 'warn' : '') + '">' + (modelEffort ? 'Modeled · session only' : 'Not reported') + '</span><strong id="effortTotal">' + effortLabel(list) + '</strong></div></div><p class="small intro">No per-item effort estimates were supplied. Model hours from your own assumptions below. Epics are excluded to avoid double counting.</p><label class="switch"><input type="checkbox" id="loe" ' + (modelEffort ? 'checked' : '') + '> Model effort for this session</label>' +
    (modelEffort ? '<div class="assume"><div class="spread"><small>Illustrative hours per record · updates live</small><button type="button" class="action" data-do="resetHours">Reset defaults</button></div><form id="hours">' + Object.entries(hours).map(([k, v]) => '<label>' + esc(k) + '<input required type="number" min="0" max="10000" step="0.25" name="' + esc(k) + '" value="' + esc(v) + '"></label>').join('') + '<button class="btn dark">Apply</button></form><div class="formula" id="effortFormula">' + effortFormula(list) + '</div><small style="display:block;margin-top:8px">Scenario only. No measured labor or elapsed time is used.</small></div>' : '') + '</div>' +
    '<div class="panel pad"><div class="spread"><h2>AI usage</h2><small>Unknown · no linked runs</small></div><div class="telemetry">' + ['Models', 'Input / output', 'Cache read / write', 'Est. cost'].map(l => '<div><small>' + l + '</small><b>—</b></div>').join('') + '</div><p class="small intro">Usage, model rates and tool calls were not part of this capture. Missing totals stay unknown.</p>' +
    (data.syntheticUsage ? '<button class="action" data-do="sample" aria-expanded="' + sample + '">' + (sample ? 'Hide synthetic example' : 'Show synthetic usage example') + ' →</button>' + (sample ? demoUsage() : '') : '') + '</div></div></div>' +
    '<div class="delta">' + deltaCards.map(([l, a]) => '<div class="panel pad"><h3>' + l + '</h3>' + ([...a].sort((x, y) => cmpIso(y.closed || y.created, x.closed || x.created)).slice(0, 3).map(t => itemRow(t, t.id)).join('') || '<p class="small">None in this window.</p>') + group(l, a, 'action', 'See ' + a.length + ' records ↗') + '</div>').join('') + '</div>';
}

// Modal, Browse & Work Detail
const show = (title, body) => {
  if (!modal.open) lastTrigger = document.activeElement;
  modal.classList.remove('wide');
  if (!body.includes('class="workDetail"')) { activeItem = null; previousItems = []; }
  modal.innerHTML = '<div class="sticky spread"><h2>' + esc(title) + '</h2><button class="close" aria-label="Close" data-do="close">×</button></div><div class="pad">' + body + '</div>';
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector('.close').focus({ preventScroll: true });
};
function browse(title, arr, term = '', filter = 'all', opts = {}) {
  const o = { kind: opts.kind || 'all', priority: opts.priority || 'all', area: opts.area || 'all', label: opts.label || 'all', assignee: opts.assignee || 'all' };
  const pool = arr.slice().sort((a, b) => cmpIso(b.closed || b.created, a.closed || a.created));
  show(title, '<div class="row"><input type="search" aria-label="Search records" placeholder="Search ID, title, details, tag or assignee" style="flex:1;min-width:130px" id="query"><select id="filter" aria-label="Displayed status"><option value="all">All statuses</option>' + statusChoices.map(k => '<option>' + k + '</option>').join('') + '</select></div>' +
    '<div class="bfilters"><select id="bKind" aria-label="Filter by type"><option value="all">All types</option>' + kindsPresent.map(k => '<option value="' + esc(k) + '">' + esc(kindPlural(k)) + '</option>').join('') + '</select><select id="bPrio" aria-label="Filter by priority">' + prioOpts(o.priority) + '</select><select id="bArea" aria-label="Filter by area"><option value="all">All areas</option>' + areas.map((n, i) => '<option value="' + i + '">' + esc(n) + '</option>').join('') + '</select><select id="bLabel" aria-label="Filter by tag">' + labelOpts(o.label) + '</select><select id="bAssignee" aria-label="Filter by assignee">' + assigneeOpts(o.assignee) + '</select></div>' +
    '<div class="spread" style="margin-top:10px"><p class="small" id="shown" role="status" aria-live="polite"></p><button class="action" id="bClear" hidden>Clear filters</button></div><div class="results"></div>');
  $('#query').value = term; $('#filter').value = filter; $('#bKind').value = o.kind; $('#bPrio').value = o.priority; $('#bArea').value = o.area; $('#bLabel').value = o.label; $('#bAssignee').value = o.assignee;
  function update() {
    const text = $('#query').value, choice = $('#filter').value;
    const cur = { kind: $('#bKind').value, priority: $('#bPrio').value, area: $('#bArea').value, label: $('#bLabel').value, assignee: $('#bAssignee').value };
    const results = pool.filter(t => matchesFacet(t, { status: choice, ...cur, text: text.trim() }));
    const active = choice !== 'all' || Boolean(text.trim()) || Object.values(cur).some(v => v !== 'all');
    $('#bClear').hidden = !active;
    $('#shown').textContent = results.length + ' of ' + pool.length + ' records · status at capture' + (data.compactedClosedCount && text.trim() ? ' (older closed prose compacted)' : '');
    $('.results').innerHTML = results.length ? records(results) : '<p class="small" style="padding:18px 0">No records match the current filters.</p>';
    back = () => browse(title, arr, text, choice, cur);
  }
  update();
  $('#query').oninput = update;
  for (const id of ['filter', 'bKind', 'bPrio', 'bArea', 'bLabel', 'bAssignee']) $('#' + id).onchange = update;
  $('#bClear').onclick = () => { $('#query').value = ''; for (const id of ['filter', 'bKind', 'bPrio', 'bArea', 'bLabel', 'bAssignee']) $('#' + id).value = 'all'; update(); $('#query').focus({ preventScroll: true }); };
}

const eventNames = { created: 'Created', claimed: 'Claimed', unclaimed: 'Released by worker', status_changed: 'Status changed', closed: 'Closed', reopened: 'Reopened', updated: 'Updated', dependency_added: 'Dependency added', dependency_removed: 'Dependency removed', label_added: 'Label added', label_removed: 'Label removed' };
const tabLabels = ['Overview', 'Timeline', 'Evidence', 'Discussion', 'Execution', 'Relationships'];
const displayField = (t, v, m, compacted = false) => '<section class="fieldText"><h3>' + t + '</h3><div class="prose ' + (v ? '' : 'missing') + '">' + (v === undefined && compacted ? '<span class="missing">Omitted in compact HTML; see snapshot.json.</span>' : clean(v, m)) + '</div></section>';
const timelineHtml = (x, compact = false) => {
  const list = (x.events || []).map(e => ({ ...e, caption: e.fields?.map(f => f.replaceAll('_', ' ')).join(', ') }));
  for (const c of (x.comments || [])) list.push({ ...c, type: 'comment', caption: 'Source comment' });
  const sorted = list.sort((a, b) => cmpIso(b.time, a.time));
  if (!sorted.length) {
    if (x.compacted) return '<p class="hush">Non-withheld events and comments omitted in compact HTML; see snapshot.json.</p>';
    return '<p class="hush">' + (!cov.historyCollected ? historySkipNote('Tracker events') : 'No tracker events recorded at capture.') + '</p>';
  }
  const partialNotice = !compact && !cov.historyCollected && !x.compacted
    ? '<p class="hush" style="margin-top:8px">' + historySkipNote('Full tracker history') + ' Showing retained summary entries only.</p>'
    : '';
  return partialNotice + '<ol class="events">' + (compact ? sorted.slice(0, 3) : sorted).map(e => '<li class="' + esc(e.type) + '"><div class="spread"><b>' + esc(eventNames[e.type] || e.type || 'Event') + (e.caption ? ' · ' + esc(e.caption) : '') + '</b><small>' + stampFmt(e.time) + '</small></div><div class="who">' + clean(e.actor, 'Actor not recorded') + (e.to !== undefined || e.from !== undefined ? '<span class="transition">' + (e.from !== undefined ? clean(e.from, 'unknown') + ' → ' : '') + clean(e.to, 'unknown') + '</span>' : '') + '</div>' + (e.related ? (by.has(e.related) ? '<button class="action" data-item="' + esc(e.related) + '">' + esc(e.related) + ' ↗</button>' : '<span class="small">Related: <span class="mono">' + esc(e.related) + '</span> (outside capture)</span>') : '') + (e.type === 'comment' && !compact ? '<p class="prose">' + clean(e.text) + '</p>' : '') + '</li>').join('') + '</ol>';
};
const relatedOf = t => [['Parent', t.parent && get(t.parent) ? [get(t.parent)] : []], ['Children', epicKidsMap.get(t.id) || []], ['Requires', t.requires.map(get).filter(Boolean)], ['Dependents', allDepsMap.get(t.id) || []]];

function openItem(t, tab = 'Overview', via = false) {
  if (!t) return;
  if (via && modal.open && activeItem && activeItem !== t) previousItems.push([activeItem, activeTab, modal.scrollTop]);
  activeItem = t; activeTab = tab;
  const x = detailOf(t), rel = relatedOf(t), inLab = queueSet.has(t.id);
  const histKnown = cov.historyCollected && !x.compacted;
  const commitBadge = !gitReadable ? null : (gitPartial && t.refs.length === 0) ? null : t.refs.length;
  const counts = [
    null,
    histKnown ? (x.events?.length || 0) + (x.comments?.length || 0) : null,
    commitBadge,
    discussionCount(t),
    null,
    depsCollected ? rel.reduce((s, [, v]) => s + v.length, 0) + (t.unresolvedRequires || 0) : null,
  ];
  const pairOf = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  let body = '';
  if (tab === 'Overview') {
    const inferredFields = [
      t.statusInferred ? 'status' : '',
      t.priorityInferred ? 'priority' : '',
      t.kindInferred ? 'kind' : '',
    ].filter(Boolean);
    body = '<div class="reportGrid"><div>' + displayField('Description', x.description, undefined, x.compacted) + displayField('Acceptance criteria', x.acceptance_criteria, undefined, x.compacted) + (isClosed(t) ? displayField('Closure reason', x.close_reason, undefined, x.compacted) : '') + (x.design !== undefined ? displayField('Design', x.design, undefined, x.compacted) : '') + '<div class="detailActions"><button class="action" data-pane="Discussion">Read notes and feedback →</button>' + (inLab ? '<button class="action" data-jump="' + esc(t.id) + '">Inspect in Dependency lab →</button>' : '') + '</div></div><aside class="facts"><dl>' +
      pairOf('Assignee', clean(x.assignee, 'Not supplied')) + pairOf('Created by', clean(x.created_by)) + pairOf('Created', stampFmt(t.created)) + (t.updated ? pairOf('Updated', stampFmt(t.updated)) : '') + pairOf('Started', stampFmt(x.started)) + (t.closed ? pairOf('Closed', stampFmt(t.closed)) : isClosed(t) ? pairOf('Closed', '<span class="missing">Unknown date</span>') : '') + (t.defer ? pairOf('Deferred until', stampFmt(t.defer)) : '') +
      (inferredFields.length ? pairOf('Inferred', esc(inferredFields.join(', ') + ' (from labels/draft state)')) : '') +
      (hasReadinessConflict(t) ? pairOf('Tracker readiness', 'Marked ready by tracker (not ready under recorded constraints or coverage)') : '') +
      (x.labels?.length ? pairOf('Labels', x.labels.map(v => '<span class="label">' + clean(v) + '</span>').join(' ')) : '') +
      (t.parent ? pairOf('Parent', '<button data-item="' + esc(t.parent) + '" class="action">' + esc(t.parent) + ' ↗</button>') : '') +
      '</dl><div class="divider"></div><h3>Recent activity</h3>' + timelineHtml(x, true) + '<button class="action" data-pane="Timeline">Full timeline →</button></aside></div>';
  } else if (tab === 'Timeline') {
    body = '<div class="spread"><h3>Activity · newest first</h3><small>UTC · tracker events</small></div>' + timelineHtml(x);
  } else if (tab === 'Evidence') {
    const commitHeading = !gitReadable
      ? 'Referenced commits · Unknown'
      : gitPartial && t.refs.length === 0
        ? 'Referenced commits · Unknown (' + (gitHasWithheldMatches ? 'matching subjects withheld' : 'partial Git scan') + ')'
        : 'Referenced commits · ' + t.refs.length + (gitPartial ? ' admitted' : '');
    const commits = !gitReadable
      ? '<p class="hush">Git commit history is ' + esc(cov.gitStatus) + (cov.gitReason ? ' (' + esc(displayReason(cov.gitReason)) + ')' : '') + '. Commit references are Unknown.</p>'
      : t.refs.length ? t.refs.map(h => {
        const info = data.gitrefs[h] || {};
        const inner = '<div class="spread"><strong class="mono">' + esc(h.slice(0, 9)) + (repoUrl ? ' ↗' : '') + '</strong><small>' + stampFmt(info.time) + '</small></div><p>' + clean(info.subject) + '</p>';
        return repoUrl ? '<a class="commit" href="' + esc(repoUrl) + '/commit/' + esc(h) + '" target="_blank" rel="noreferrer noopener">' + inner + '</a>' : '<div class="commit">' + inner + '</div>';
      }).join('') : '<p class="hush">' + (gitHasWithheldMatches ? 'No admitted commit subjects matched this ID; ' + cov.withheldCommitSubjects + ' matching commit subject(s) in this repo were withheld by content screening.' : gitPartial ? 'No matching work ID in the scanned commit subset (' + esc(displayReason(cov.gitReason) || 'partial Git history') + '). Unscanned history may contain mentions.' : 'No matching work ID in the captured commit subjects. Other evidence may exist.') + '</p>';
    const closureMissingText = isClosed(t)
      ? 'No closure text supplied.'
      : t.status === 'unknown'
        ? 'Closure status was unknown at capture.'
        : t.status === 'deferred'
          ? 'Work was deferred at capture.'
          : 'Work was still open at capture.';
    body = displayField('Closure reason', x.close_reason, closureMissingText, x.compacted) + '<h3>' + commitHeading + '</h3><p class="hush">Token-matched work IDs in admitted commit subjects (exact or unambiguous case-insensitive). A mention alone cannot establish verification or release.</p>' + commits + '<h3>Verification</h3><p class="hush">Independent test evidence was not collected in this capture.</p>';
  } else if (tab === 'Discussion') {
    const commentHdr = histKnown ? 'Source comments · ' + (x.comments?.length || 0) : 'Source comments';
    const partialCommentsNote = !cov.historyCollected && !x.compacted && (x.comments?.length || 0) > 0
      ? '<p class="hush">' + historySkipNote('Full comments') + '</p>'
      : '';
    body = '<section>' + renderFeedbackBox(t, 'detail') + '</section><div class="divider"></div>' + displayField('Source notes', x.notes, 'No notes supplied by the tracker.', x.compacted) + '<h3>' + commentHdr + '</h3>' + partialCommentsNote + ((x.comments || []).map(c => '<div class="past"><small>' + clean(c.actor) + ' · ' + stampFmt(c.time) + '</small><p class="prose">' + clean(c.text) + '</p></div>').join('') || '<p class="hush">' + (x.compacted ? 'Non-withheld comments omitted in compact HTML; see snapshot.json.' : !cov.historyCollected ? historySkipNote('Comments') : 'No comments recorded at capture.') + '</p>');
  } else if (tab === 'Execution') {
    const withheldAssigneeCnt = Array.isArray(x.assignees) ? x.assignees.filter(v => v === null).length : (x.assignee === null ? 1 : 0);
    const withheldActors = (x.created_by === null ? 1 : 0) + withheldAssigneeCnt + (x.events || []).filter(e => e.actor === null).length;
    const actors = [...new Set([x.created_by, ...assigneesOf(t), ...(x.events || []).map(e => e.actor)].filter(v => typeof v === 'string' && v.length > 0))];
    const countsArr = actors.map(p => [p, (x.events || []).filter(e => e.actor === p).length]).sort((a, b) => b[1] - a[1]);
    body = '<h3>Recorded actors</h3><p class="hush">' + (histKnown ? 'Event counts include administrative updates. A tracker identity does not establish model use or labor.' : 'Full event history is not retained in this view; actor counts reflect retained entries only.') + '</p>' + (countsArr.map(([p, cnt]) => '<div class="person"><span>' + esc(p) + '</span><small>' + (histKnown ? cnt + ' events' : 'Recorded actor') + '</small></div>').join('') || (withheldActors ? '<p class="withheld">Withheld by screening</p>' : '<p class="hush">Actors unknown</p>')) + (withheldActors && countsArr.length ? '<p class="small" style="margin-top:8px"><span class="withheld">' + withheldActors + ' actor field(s) withheld</span></p>' : '') + '<div class="divider"></div><h3>AI execution</h3><div class="usage">' + ['Model', 'Input / output', 'Cache read / write', 'Tool calls', 'Estimated cost', 'Logged effort'].map(k => '<div><small>' + k + '</small><strong>Unknown</strong></div>').join('') + '</div><p class="hush">No linked development runs or effort reports were included in this capture.</p>';
  } else {
    body = '<p class="hush">Recorded links at capture. Parentage and dependency are separate relationships.' + (!depsCollected ? ' ' + depsUnavailableNote() : '') + '</p>' +
      (inLab ? '<div class="detailActions" style="margin:12px 0 18px"><button class="action" data-jump="' + esc(t.id) + '">Inspect in Dependency lab →</button></div>' : '') +
      rel.map(([k, v]) => {
        const isDepSection = k === 'Requires' || k === 'Dependents';
        const unresSuffix = k === 'Requires' && t.unresolvedRequires ? ' (+' + t.unresolvedRequires + ' unresolved link(s))' : '';
        const heading = isDepSection && !depsCollected
          ? k + (partialBeadsDeps ? ' · ' + v.length + ' retained (partial)' + unresSuffix : ' · Unknown (not collected)')
          : k + ' · ' + v.length + unresSuffix;
        const emptyText = isDepSection && !depsCollected
          ? (k === 'Requires' && t.unresolvedRequires ? t.unresolvedRequires + ' unresolved blocking link(s) outside this capture. ' : '') + depsUnavailableNote()
          : k === 'Requires' && t.unresolvedRequires
            ? t.unresolvedRequires + ' unresolved blocking link(s) referenced IDs outside this capture.'
            : 'No recorded links';
        return '<section class="fieldText"><div class="spread"><h3>' + heading + '</h3>' + (v.length > 300 ? group(t.id + ' · ' + k, v, 'action', 'Browse all ' + v.length + ' ↗', '', 'rel-' + k.toLowerCase()) : '') + '</div>' + (v.length ? records(v) : '<small>' + emptyText + '</small>') + '</section>';
      }).join('');
  }
  show(t.id, '<article class="workDetail"><div class="spread"><div class="row">' + badge(t) + '<small>' + prioHtml(t) + ' · ' + esc(t.kind) + (t.kindInferred ? '<span class="infTag">inferred</span>' : '') + ' · ' + esc(areas[t.area] || '') + '</small></div><small>' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</small></div><h2 class="workTitle">' + titleHtml(t) + '</h2><nav class="detailTabs" aria-label="Work detail">' + tabLabels.map((name, i) => '<button data-pane="' + name + '" aria-pressed="' + (name === tab) + '">' + name + (counts[i] === null ? '' : ' <span>' + counts[i] + '</span>') + '</button>').join('') + '</nav><div class="tabContent">' + (x.compacted ? '<p class="ctxQuote"><strong>Compact HTML view</strong>Prose and non-withheld comments/events omitted for items closed more than ' + data.compactClosedDays + ' days before capture (withheld markers preserved). See <code>snapshot.json</code> for full text.</p>' : '') + body + '</div></article>');
  const top = modal.querySelector('.sticky h2');
  top.insertAdjacentHTML('beforebegin', '<button data-do="detailBack" class="action">' + (previousItems.length ? '← Previous item' : back ? '← Results' : '← Return') + '</button>');
  const openLinkEl = data.enableFeedback
    ? '<button type="button" class="mono directLink" data-open-work="' + esc(t.id) + '">Open link ↗</button>'
    : '<a class="mono directLink" href="#work/' + encodeURIComponent(t.id) + '" target="_blank" rel="noopener">Open link ↗</a>';
  top.insertAdjacentHTML('afterend', '<button class="copyBtn" data-copy-id="' + esc(t.id) + '" aria-label="Copy ID ' + esc(t.id) + '">Copy ID</button>' + openLinkEl);
  modal.classList.add('wide');
  syncFeedbackUi();
}

function sourcesModal() {
  const trackerNote = displayReason(cov.trackerReason);
  const gitNote = displayReason(cov.gitReason);
  const itemSummary = trackerUnavailable
    ? 'Work item total is Unknown (' + esc(cov.trackerStatus) + ': ' + esc(trackerNote || 'no tracker read') + ').'
    : (cov.populationComplete
      ? cov.totalItems + ' work items (' + closed.length + ' closed, ' + unfinishedNow.length + ' unfinished' + (unknownLive.length ? ', ' + unknownLive.length + ' unknown status' : '') + ').' + (trackerNote ? ' Note: ' + esc(trackerNote) : '')
      : cov.totalItems + ' work items shown (' + closed.length + ' closed, ' + unfinishedNow.length + ' unfinished' + (unknownLive.length ? ', ' + unknownLive.length + ' unknown status' : '') + '); full population total is Unknown (' + esc(trackerNote || 'partial collection') + ').');
  const gitSummary = gitReadable
    ? (trackerUnavailable
      ? cov.totalCommitsScanned + ' commit subject(s) scanned (work-item matching unavailable without a tracker)' + (gitNote ? ' (' + esc(gitNote) + ')' : '') + '.'
      : cov.commitsMatchingItems + ' admitted commit(s) matched ' + cov.itemsWithCommits + ' work item(s) across ' + cov.totalCommitsScanned + ' scanned commit subject(s)' + (gitNote ? ' (' + esc(gitNote) + ')' : '') + '.')
    : 'Git history: ' + esc(cov.gitStatus) + (gitNote ? ' (' + esc(gitNote) + ')' : '') + '.';
  const histLine = !trackerUnavailable && !cov.historyCollected ? historySkipNote('Per-item history') + ' ' : '';
  show('Sources and limits', '<div class="proposal"><h3>Capture</h3><p>' + esc(data.project.name) + ' · tracker: ' + esc(data.project.tracker) + ' (' + esc(cov.trackerStatus) + ')' + (data.sha ? ' · HEAD ' + esc(data.sha.slice(0, 12)) : ' · no Git revision') + ' · captured ' + dateFmt(data.at) + ' ' + clockFmt(data.at) + ' UTC.</p>' +
    '<p>' + itemSummary + ' ' + gitSummary + ' Mentions and closures never prove delivery or verification.</p>' +
    '<h3>Screening &amp; evidence limits</h3><p>' + cov.withheldTitles + ' title(s) and ' + cov.withheldFields + ' text field(s) were withheld by secret/active-content screening. ' + (gitHasWithheldMatches ? cov.withheldCommitSubjects + ' matching commit subject(s) were withheld. ' : '') + (cov.unresolvedRequiresCount ? cov.unresolvedRequiresCount + ' recorded blocking link(s) referenced targets outside this capture. ' : '') + (!depsCollected && !trackerUnavailable ? depsUnavailableNote() + ' ' : '') + histLine + (data.compactedClosedCount ? data.compactedClosedCount + ' older closed item(s) (&gt;' + data.compactClosedDays + ' days) compacted in HTML (lossless in snapshot.json). ' : '') + 'Missing effort, cost, and AI usage remain Unknown.</p>' +
    '<h3>Classification</h3><p>Workstream areas are ' + (data.areaSource === 'overlay' ? 'configured via overlay' : 'auto-derived from epics and labels') + '. Bets are ' + (data.bets.some(b => b.origin === 'editorial') ? 'editorial proposals' : 'auto-grouped candidates') + ', never tracker commitments.</p>' +
    (data.digest ? '<small class="mono" style="overflow-wrap:anywhere">Content SHA-256 · ' + esc(data.digest) + '</small>' : '') + '</div>');
}

// Feedback API (active only when --serve)
function isValidNoteAck(obj, expectedBody) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (
    typeof obj.request !== 'string' ||
    typeof obj.id !== 'string' ||
    typeof obj.intent !== 'string' ||
    typeof obj.text !== 'string' ||
    typeof obj.at !== 'string' ||
    !Number.isFinite(Date.parse(obj.at))
  ) return false;
  if (expectedBody) {
    if (
      obj.request !== expectedBody.request ||
      obj.id !== expectedBody.id ||
      obj.intent !== expectedBody.intent ||
      obj.text !== expectedBody.text
    ) return false;
  }
  return true;
}

async function endpoint(body) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10_000) : undefined;
  const r = await fetch('/feedback', {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    signal,
    headers: {
      'X-Trajectory': 'feedback-v1',
      'X-Trajectory-Token': data.feedbackToken || '',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let parsed = null;
  let parseOk = false;
  try { parsed = await r.json(); parseOk = true; } catch { parseOk = false; }
  if (!r.ok) {
    const err = new Error((parsed && typeof parsed.error === 'string') ? parsed.error : ('HTTP ' + r.status));
    err.status = r.status;
    throw err;
  }
  if (!parseOk) {
    const err = new Error('Malformed JSON response from feedback server');
    err.status = 0;
    throw err;
  }
  if (body) {
    if (!isValidNoteAck(parsed, body)) {
      const err = new Error('Feedback server acknowledgement did not match submitted request');
      err.status = 0;
      throw err;
    }
  } else {
    if (!Array.isArray(parsed) || !parsed.every(n => isValidNoteAck(n, null))) {
      const err = new Error('Feedback server returned unexpected list format');
      err.status = 0;
      throw err;
    }
  }
  return parsed;
}

function mergeNotes(serverList) {
  const byReq = new Map();
  for (const n of notes) byReq.set(n.request, n);
  for (const n of (Array.isArray(serverList) ? serverList : [])) byReq.set(n.request, n);
  notes = [...byReq.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.request < b.request ? -1 : a.request > b.request ? 1 : 0));
  notesByItem = new Map();
  for (const n of notes) {
    const arr = notesByItem.get(n.id) || [];
    arr.push(n);
    notesByItem.set(n.id, arr);
  }
}

async function refreshNotes() {
  if (!data.enableFeedback) return;
  try {
    const loaded = await endpoint();
    mergeNotes(loaded);
    readState = '';
  } catch {
    readState = 'Feedback could not be loaded. Reload to retry.';
  }
  syncFeedbackUi();
}

function render(restoreSelector = null) {
  const hash = location.hash.slice(1);
  const effectiveHash = hash.startsWith('work/') ? lastTab : hash;
  pos = Math.max(0, tabs.indexOf(effectiveHash));
  if (!hash.startsWith('work/')) lastTab = tabs[pos];
  document.title = 'Trajectory · ' + data.project.name + ' · ' + tabNames[pos];
  drill = new Map();
  drillSeq = 0;
  const body = [betsView, mixView, labView, changesView][pos]();
  const topBrowse = trackerUnavailable
    ? '<button data-do="sources" class="btn corpus">Tracker unknown · Sources</button>'
    : '<button data-do="all" class="btn corpus">Browse ' + items.length + ' records <kbd aria-hidden="true">/</kbd></button><button class="action" data-do="sources">Sources</button>';
  app.innerHTML = '<div class="top"><div class="wrap"><div class="brand">' + logo + 'Trajectory</div><span class="project">' + esc(data.project.name) + '</span><small class="hide">' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</small><div class="tools row">' + themeControl() + topBrowse + '</div></div></div>' +
    '<main class="wrap"><nav class="tabs" aria-label="Project views">' + tabs.map((h, i) => '<a href="#' + h + '" ' + (i === pos ? 'class="active" aria-current="page"' : '') + '>' + tabNames[i] + '</a>').join('') + '</nav>' + body +
    '<footer class="spread"><div class="row">' + (items.some(t => t.kind === 'epic') ? '<button class="action" data-do="epics">Browse epics</button>' : '') + '<button data-do="sources">Sources &amp; limits</button></div><span>' + (data.enableFeedback ? 'Local served preview' : 'Offline snapshot') + ' · ' + dateFmt(data.at) + ' · ' + clockFmt(data.at) + ' UTC</span><a class="action" href="#' + tabs[(pos + 1) % 4] + '">Next · ' + tabNames[(pos + 1) % 4] + ' →</a></footer></main>';
  if ($('.heatScroll') && innerWidth <= 760) $('.heatScroll').scrollLeft = $('.heatScroll').scrollWidth;
  if (pendingScrollQueueId && tabs[pos] === 'gates') {
    const targetId = pendingScrollQueueId;
    pendingScrollQueueId = null;
    document.querySelector('.qr[data-select="' + escSel(targetId) + '"]')?.scrollIntoView({ block: 'nearest' });
  }
  if (restoreSelector) $(restoreSelector)?.focus({ preventScroll: true });
}

function showDirect() {
  if (!location.hash.startsWith('#work/')) return;
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(6)); } catch { return; }
  const target = by.get(id);
  if (target) {
    back = null; previousItems = []; openItem(target);
  } else if (id) {
    show('Item not found', '<p class="intro">Work item <code>' + esc(id) + '</code> was not found in this capture.</p><p class="small">It may have been excluded, renamed, or recorded in a different repository.</p>');
  }
}
function clearDirect() { if (location.hash.startsWith('#work/')) history.replaceState(history.state, '', '#' + (lastTab || 'bets')); }
function dismiss() { clearDirect(); if (modal.open) modal.close(); }

function syncEffort() {
  const list = _changeList;
  if ($('#effortTotal')) $('#effortTotal').textContent = effortLabel(list);
  if ($('#effortFormula')) $('#effortFormula').textContent = effortFormula(list);
  for (const el of document.querySelectorAll('[data-effort-row]')) {
    const g = _changeGroups[Number(el.dataset.effortRow)]; if (g) el.textContent = effortLabel(g.a);
  }
}

function updateMixIncremental() {
  const host = $('#mix-results');
  if (!host) { render(); return; }
  const prevHeat = $('.heatScroll');
  const prevScroll = prevHeat ? prevHeat.scrollLeft : null;
  drill = new Map();
  drillSeq = 0;
  host.innerHTML = mixResultsHtml();
  const nextHeat = $('.heatScroll');
  if (nextHeat) {
    if (prevScroll !== null) nextHeat.scrollLeft = prevScroll;
    else if (innerWidth <= 760) nextHeat.scrollLeft = nextHeat.scrollWidth;
  }
  const f = { status: mixStatus, kind, priority: mixPrio, area: mixArea, label: mixLabel, assignee: mixAssignee, text: mixQuery.trim() };
  const hasFilter = kind !== 'all' || mixStatus !== 'all' || mixPrio !== 'all' || mixLabel !== 'all' || mixAssignee !== 'all' || mixArea !== 'all' || Boolean(f.text);
  const sum = $('#mixFilterSummary');
  if (sum) {
    sum.hidden = !hasFilter;
    const span = sum.querySelector('span');
    if (span) span.textContent = mixSummaryText(f);
  }
}

function updateLabIncremental() {
  const listEl = $('#queue-list');
  const detailEl = $('#question');
  if (!listEl || !detailEl) { render(); return; }
  const { headText, qFiltered, listHtml, detailHtml } = labBodyHtml();
  const headEl = $('#qHeadTitle');
  if (headEl) headEl.textContent = headText;
  const resetBtn = $('#qResetBtn');
  if (resetBtn) resetBtn.hidden = !qFiltered;
  listEl.innerHTML = listHtml;
  detailEl.innerHTML = detailHtml;
  syncFeedbackUi();
}

function openWorkInNewTab(workId) {
  let tok = null;
  try { tok = sessionStorage.getItem('trajectory_page_token'); } catch {}
  const hashTarget = 'work/' + encodeURIComponent(workId);
  if (tok && /^[0-9a-f]{48}$/.test(tok)) {
    window.open('#auth=' + tok + '&' + hashTarget, '_blank', 'noopener');
  } else {
    window.open('#' + hashTarget, '_blank', 'noopener');
  }
}

document.addEventListener('auxclick', e => {
  if (e.button !== 1) return;
  const b = e.target.closest?.('button[data-open-work]');
  if (!b) return;
  e.preventDefault();
  openWorkInNewTab(b.dataset.openWork);
});

// Events
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return;
  if (b.tagName === 'A') {
    if (modal.open && b.target !== '_blank') dismiss();
    return;
  }
  const d = b.dataset;
  if (d.openWork) { e.preventDefault(); openWorkInNewTab(d.openWork); return; }
  if (d.item) { if (!modal.open) { back = null; previousItems = []; activeItem = null; } openItem(get(d.item), 'Overview', true); return; }
  if (d.pane && activeItem) { const tab = d.pane; openItem(activeItem, tab); const btn = modal.querySelector('.detailTabs [data-pane="' + tab + '"]'); btn?.focus({ preventScroll: true }); btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
  if (d.do === 'detailBack') { if (previousItems.length) { const [t, tab, y] = previousItems.pop(); openItem(t, tab); modal.scrollTop = y; } else if (back) back(); else dismiss(); return; }
  if (d.copyId) {
    const id = d.copyId;
    const fb = () => { const ta = document.createElement('textarea'); ta.value = id; ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok; };
    const doneCopy = ok => { b.textContent = ok ? 'Copied' : 'Select ID'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy ID'; }, 1600); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(id).then(() => doneCopy(true), () => doneCopy(fb())); else doneCopy(fb());
    return;
  }
  if (d.group !== undefined) { const g = drill.get(d.group); if (g) browse(g[0], g[1]); return; }
  if (d.bet !== undefined) { bet = Number(d.bet); render('[data-bet="' + bet + '"]'); return; }
  if (d.metric) { metric = d.metric; render('[data-metric="' + metric + '"]'); return; }
  if (d.jump) {
    const target = get(d.jump);
    if (target) { current = target; pendingScrollQueueId = target.id; queueMode = target.kind === 'decision' ? 'decisions' : 'work'; qArea = 'all'; qBlock = 'all'; qOpenOnly = false; qSearch = ''; sim.clear(); simShowAll = false; }
    if (modal.open) modal.close();
    if (location.hash === '#gates') render('#question'); else location.hash = 'gates';
    return;
  }
  if (d.gotoQueue) {
    if (d.gotoQueue === 'blocked') {
      queueMode = 'work'; qBlock = 'blocked';
    } else {
      queueMode = d.gotoQueue; qBlock = 'all';
    }
    qArea = 'all'; qOpenOnly = queueHasNonOpen; qSearch = ''; sim.clear(); simShowAll = false;
    if (location.hash === '#gates') render('[data-queue="' + queueMode + '"]'); else location.hash = 'gates';
    return;
  }
  if (d.mixArea !== undefined) { mixArea = String(d.mixArea); mixStatus = 'all'; mixPrio = 'all'; mixLabel = 'all'; mixAssignee = 'all'; mixQuery = ''; kind = 'all'; if (location.hash === '#mix') render('#mixArea'); else location.hash = 'mix'; return; }
  if (d.qpage) {
    const target = get(d.qpage);
    if (target) { current = target; pendingScrollQueueId = target.id; sim.clear(); simShowAll = false; render('.qr[data-select="' + escSel(target.id) + '"]'); }
    return;
  }
  if (d.select) { current = get(d.select); sim.clear(); simShowAll = false; const y = $('.qscroll')?.scrollTop || 0; render(); const qs = $('.qscroll'); if (qs) qs.scrollTop = y; $('#question')?.focus({ preventScroll: true }); if (innerWidth <= 1000) $('#question')?.scrollIntoView(); return; }
  if (d.queue) { queueMode = d.queue; sim.clear(); simShowAll = false; render('[data-queue="' + queueMode + '"]'); return; }
  if (d.window) { entire = d.window === 'all'; render('[data-window="' + d.window + '"]'); return; }
  if (d.simOne) { sim.add(d.simOne); render(); const sc = $('.scenario'); if (sc) sc.open = true; $('[data-sim="' + escSel(d.simOne) + '"]')?.focus({ preventScroll: true }); return; }
  switch (d.do) {
    case 'all': browse(data.project.name + ' · full corpus', items); break;
    case 'epics': browse('Epics', items.filter(t => t.kind === 'epic')); break;
    case 'sources': sourcesModal(); break;
    case 'sample': sample = !sample; render('[data-do="sample"]'); break;
    case 'close': dismiss(); break;
    case 'simExpand': simShowAll = true; render('.scenario summary'); break;
    case 'reset': sim.clear(); simShowAll = false; render('.scenario summary'); break;
    case 'resetMix': kind = 'all'; mixStatus = 'all'; mixPrio = 'all'; mixLabel = 'all'; mixAssignee = 'all'; mixArea = 'all'; mixQuery = ''; render('#kind'); break;
    case 'resetQueue': qArea = 'all'; qBlock = 'all'; qOpenOnly = false; qSearch = ''; render('#qSearch'); break;
    case 'resetHours': Object.assign(hours, defaultHours); render('#loe'); break;
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-theme-choice]')) { theme = e.target.value; setTheme(); try { localStorage.setItem(themeKey, theme); } catch {} return; }
  const id = e.target.dataset.sim;
  if (id) { if (e.target.checked) sim.add(id); else sim.delete(id); render(); const sc = $('.scenario'); if (sc) sc.open = true; $('[data-sim="' + escSel(id) + '"]')?.focus({ preventScroll: true }); return; }
  if (e.target.matches('[data-fb-intent]')) { updateDraftFromBox(e.target.closest('.fb-box'), true); return; }
  switch (e.target.id) {
    case 'kind': kind = e.target.value; render('#kind'); break;
    case 'mixStatus': mixStatus = e.target.value; render('#mixStatus'); break;
    case 'mixPrio': mixPrio = e.target.value; render('#mixPrio'); break;
    case 'mixArea': mixArea = e.target.value; render('#mixArea'); break;
    case 'mixLabel': mixLabel = e.target.value; render('#mixLabel'); break;
    case 'mixAssignee': mixAssignee = e.target.value; render('#mixAssignee'); break;
    case 'qArea': qArea = e.target.value; sim.clear(); render('#qArea'); break;
    case 'qBlock': qBlock = e.target.value; sim.clear(); render('#qBlock'); break;
    case 'qOpenOnly': qOpenOnly = e.target.checked; sim.clear(); render('#qOpenOnly'); break;
    case 'category': category = e.target.value; render('#category'); break;
    case 'sort': sort = e.target.value; render('#sort'); break;
    case 'loe': modelEffort = e.target.checked; render('#loe'); break;
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'mixQuery') { mixQuery = e.target.value; updateMixIncremental(); }
  else if (e.target.id === 'qSearch') { qSearch = e.target.value; sim.clear(); updateLabIncremental(); }
  else if (e.target.matches('[data-fb-text]')) { updateDraftFromBox(e.target.closest('.fb-box'), true); }
  else if (e.target.closest?.('#hours')) { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 10000 && Object.hasOwn(hours, e.target.name)) { hours[e.target.name] = n; syncEffort(); } }
});

document.addEventListener('submit', async e => {
  if (e.target.id === 'hours') { e.preventDefault(); const form = new FormData(e.target); for (const k of Object.keys(hours)) hours[k] = Number(form.get(k)); render('#loe'); return; }
  if (!e.target.matches('[data-fb-form]')) return;
  e.preventDefault();
  if (saving || !data.enableFeedback) return;
  const box = e.target.closest('.fb-box');
  const id = updateDraftFromBox(box, false);
  if (!id) return;
  const d = getDraft(id);
  const text = d.text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').trim();
  if (!text) { notice.set(id, 'Enter a note first.'); syncFeedbackUi(); return; }
  if (text.length > 450) { notice.set(id, 'Note exceeds 450 characters after whitespace normalization.'); syncFeedbackUi(); return; }
  if (!d.request) {
    d.request = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    drafts.set(id, d);
  }
  const submittedRev = d.rev;
  const reqId = d.request;
  saving = id;
  notice.set(id, 'Screening and saving note…');
  syncFeedbackUi();
  try {
    const saved = await endpoint({ id, text, intent: d.intent, request: reqId });
    mergeNotes([saved]);
    const latest = drafts.get(id);
    if (!latest || latest.rev === submittedRev) {
      drafts.delete(id);
      notice.set(id, 'Saved locally. Source work is unchanged.');
      for (const peer of document.querySelectorAll('.fb-box[data-fb-item="' + escSel(id) + '"] [data-fb-text]')) peer.value = '';
    } else {
      notice.set(id, 'Previous revision saved locally; newer edits remain in draft.');
    }
  } catch (err) {
    const latest = drafts.get(id);
    const editedWhileSaving = Boolean(latest && latest.rev !== submittedRev);
    const revSuffix = editedWhileSaving ? ' Newer edits remain in draft.' : '';
    const status = err && typeof err.status === 'number' ? err.status : 0;
    if (status === 422) {
      notice.set(id, 'Note withheld by content screening. Remove sensitive content, then retry.' + revSuffix);
    } else if (status === 401) {
      notice.set(id, 'Session authentication rejected (401). Open the tokenized URL from your terminal.' + revSuffix);
    } else if (status === 409) {
      if (latest && latest.request === reqId) drafts.set(id, { ...latest, request: null });
      notice.set(id, 'Retry key conflicted with a previous note. Submit again to send as a new note.' + revSuffix);
    } else if (status === 500 || status === 507) {
      notice.set(id, 'Local feedback store error (' + (err.message || status) + '). Existing notes preserved.' + revSuffix);
    } else if (status === 400 || status === 403 || status === 413 || status === 415) {
      notice.set(id, 'Request rejected (' + (err.message || status) + ').' + revSuffix);
    } else {
      notice.set(
        id,
        editedWhileSaving
          ? 'Previous save unconfirmed. Newer edits remain in draft and will use a new request ID.'
          : 'Save unconfirmed (server unreachable or invalid response). Retrying unchanged text reuses the same request ID safely.',
      );
    }
  } finally {
    saving = null;
    syncFeedbackUi();
  }
});

document.addEventListener('keydown', e => {
  const active = document.activeElement;
  const typing = active && (active.matches?.('input,textarea,select') || active.isContentEditable);
  if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !modal.open)) {
    if (trackerUnavailable) return;
    e.preventDefault(); browse(data.project.name + ' · full corpus', items); $('#query')?.focus({ preventScroll: true }); return;
  }
  const qr = e.target.closest?.('.qr[data-select]');
  if (qr && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const set = qSubset();
    const curIdx = set.findIndex(x => x.id === qr.dataset.select);
    const nextIdx = curIdx + (e.key === 'ArrowDown' ? 1 : -1);
    const target = curIdx >= 0 ? set[nextIdx] : null;
    if (target) {
      current = target; sim.clear(); simShowAll = false;
      const y = $('.qscroll')?.scrollTop || 0;
      const samePage = Math.floor(curIdx / QUEUE_PAGE) === Math.floor(nextIdx / QUEUE_PAGE);
      render();
      const qs = $('.qscroll');
      if (qs && samePage) qs.scrollTop = y;
      const btn = document.querySelector('.qr[data-select="' + escSel(current.id) + '"]');
      btn?.focus({ preventScroll: true });
      btn?.scrollIntoView({ block: 'nearest' });
    }
    return;
  }
  const tabBtn = e.target.closest?.('.detailTabs button[data-pane]');
  if (tabBtn && activeItem && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    const next = tabLabels[(tabLabels.indexOf(tabBtn.dataset.pane) + (e.key === 'ArrowRight' ? 1 : tabLabels.length - 1)) % tabLabels.length];
    openItem(activeItem, next);
    const btn = modal.querySelector('.detailTabs [data-pane="' + next + '"]'); btn?.focus({ preventScroll: true }); btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
});

modal.addEventListener('cancel', clearDirect);
modal.addEventListener('close', () => {
  syncFeedbackUi();
  if (lastTrigger && lastTrigger.isConnected && typeof lastTrigger.focus === 'function') lastTrigger.focus({ preventScroll: true });
  lastTrigger = null;
});
window.addEventListener('hashchange', () => {
  if (/^#auth=[0-9a-f]{48}/i.test(location.hash || '')) { location.reload(); return; }
  const isDirectWork = location.hash.startsWith('#work/');
  if (!isDirectWork && modal.open) modal.close();
  render(isDirectWork ? null : '.tabs a.active');
  showDirect();
  window.scrollTo(0, 0);
});
render(); showDirect(); refreshNotes();
})();
