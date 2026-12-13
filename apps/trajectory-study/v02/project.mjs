import { readActivity } from './activity.mjs';
import { check, fieldsOf } from '../graph.mjs';
import { w, sy, op, prov, label, bind, digest, ordered } from './input.mjs';

const token = (iri) => iri?.split(/[/#]/).at(-1) || iri;
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function date(s) {
  check(
    /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s),
    'invalid planning date',
  );
  return s;
}
function unique(set, tuple) {
  const k = JSON.stringify(tuple);
  check(!set.has(k), 'duplicate tuple');
  set.add(k);
}
export function project02(rows) {
  const { nodes, ids, kind, take } = fieldsOf(rows, w);
  const subjects = (c) => ids.filter((s) => kind.get(s) === w + c);
  const is = (s, ...classes) => classes.some((c) => kind.get(s) === w + c);
  const ref = (s, p) => take(s, p, 'iri');
  const opt = (s, p) => take(s, p, 'literal', 'optional');
  const option = (s, p) => take(s, p, 'iri', 'optional');
  const many = (s, p) => take(s, p, 'iri', 'many');
  const [root] = subjects('Snapshot');
  check(root && subjects('Snapshot').length === 1 && take(root, 'profile') === '0.2', 'profile or root');
  const event = ref(root, prov + 'wasGeneratedBy');
  check(kind.get(event) === prov + 'Activity', 'source activity');
  const source = take(event, op + 'sourceIdentity'),
    revision = take(event, op + 'sourceRevision');
  const scope = ref(root, 'scope'),
    coverage = ref(root, 'coverage');
  check(
    !nodes.has(scope) &&
      ['Partial', 'Unknown', 'Complete'].includes(token(coverage)) &&
      coverage === w + token(coverage),
    'scope or coverage',
  );
  const legacy = opt(root, sy + 'observed');
  const at = legacy ?? take(root, 'observedAt');
  if (!legacy)
    check(
      /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+]00:00)$/.test(at),
      'UTC instant',
    );
  const observed = date(legacy ?? at.slice(0, 10));
  const view = {
    profile: '0.2',
    root,
    project: legacy ? take(root, label) : source,
    observed,
    observedAt: legacy ? undefined : at,
    source,
    revision,
    coverage: token(coverage),
    digest: digest(ordered(rows)),
  };
  const entities = new Map(),
    placements = new Map(),
    base = new Map(),
    boards = new Map(),
    edges = [];
  const seen = new Set();
  for (const s of ids) {
    if (
      s === root ||
      s === event ||
      is(s, 'Observation', 'Relation', 'Membership', 'DevelopmentRun', 'ToolCall', 'ModelCall')
    )
      continue;
    check(is(s, 'WorkItem', 'Outcome', 'Milestone', 'Project', 'Actor'), 'unrecognized class');
    const issuer = ref(s, 'issuer'),
      id = take(s, 'nativeId');
    const key = bind(
      kind.get(s).slice(w.length),
      issuer,
      id,
      is(s, 'WorkItem') ? take(s, 'nativeKind') : undefined,
    );
    check(key.entity === s, 'mismatched key binding');
    entities.set(s, { id, issuer });
  }
  for (const s of subjects('Membership')) {
    const item = ref(s, 'item'),
      project = ref(s, 'project'),
      role = ref(s, 'role');
    check(is(item, 'WorkItem') && is(project, 'Project'), 'membership endpoint');
    unique(seen, ['placement', item, project, role]);
    placements.set(s, { item, project, role });
  }
  for (const s of subjects('Observation')) {
    const subject = ref(s, 'subject'),
      context = ref(s, 'context');
    check(ref(s, 'snapshot') === root && entities.has(subject), 'observation endpoint');
    unique(seen, ['fact', subject, context]);
    const fact = {
      s,
      name: take(s, label),
      display: opt(s, 'displayKey'),
      criterion: opt(s, 'criterion'),
      calendar: option(s, 'calendar'),
      finish: opt(s, 'plannedFinish'),
      start: opt(s, 'targetStart'),
      phase: option(s, 'phase'),
    };
    if (fact.phase)
      check(
        ['Unstarted', 'Started', 'Completed', 'Cancelled'].some((p) => w + p === fact.phase),
        'phase',
      );
    if (fact.finish) date(fact.finish);
    if (fact.start) date(fact.start);
    for (const field of ['priority', 'status']) fact[field] = legacy ? opt(s, sy + field) : option(s, field);
    for (const field of ['tag', 'owner', 'assignee', 'reviewer']) {
      if (legacy && ['tag', 'owner'].includes(field)) fact[field] = take(s, sy + field, 'literal', 'many');
      else {
        fact[field] = many(s, field);
        if (field !== 'tag')
          check(
            fact[field].every((a) => is(a, 'Actor')),
            'actor reference',
          );
      }
    }
    if (context === scope) base.set(subject, fact);
    else {
      const placement = placements.get(context);
      check(placement?.item === subject, 'wrong membership');
      if (!boards.has(subject)) boards.set(subject, []);
      boards.get(subject).push({ ...placement, ...fact });
    }
  }
  for (const s of subjects('Relation')) {
    const from = ref(s, 'from'),
      to = ref(s, 'to'),
      k = ref(s, 'kind'),
      timing = option(s, 'timing');
    check(
      ref(s, 'snapshot') === root && ref(s, 'context') === scope && entities.has(from) && entities.has(to),
      'relation endpoint or context',
    );
    const relation = k.slice(w.length);
    check(
      k === w + relation &&
        [
          'Requires',
          'PartOf',
          'RelatesTo',
          'Duplicates',
          'Supersedes',
          'Mitigates',
          'ContributesTo',
          'RequiredFor',
          'Candidate',
        ].includes(relation),
      'unsupported relation',
    );
    check(
      !timing || (relation === 'Requires' && timing === w + 'FinishBeforeStart'),
      'timing without prerequisite',
    );
    if (relation === 'Requires')
      check(
        from !== to && is(from, 'WorkItem', 'Milestone') && is(to, 'WorkItem', 'Milestone'),
        'invalid dependency',
      );
    if (['RequiredFor', 'Candidate', 'ContributesTo'].includes(relation))
      check(is(from, 'WorkItem', 'Milestone') && is(to, 'Outcome'), 'goal direction');
    unique(seen, ['edge', from, k, to, timing]);
    edges.push({ from, to, relation, timing });
  }
  const fact = (uri) => {
    check(base.has(uri), 'missing scope observation');
    return base.get(uri);
  };
  const name = (uri) => base.get(uri)?.name ?? entities.get(uri).id;
  const sort = (a, b) => compare(entities.get(a).id, entities.get(b).id) || compare(a, b);
  const refs = (relation, to) =>
    [
      ...new Set(
        edges
          .filter((e) => e.relation === relation && e.to === to && is(e.from, 'WorkItem'))
          .map((e) => e.from),
      ),
    ].sort(sort);
  const work = subjects('WorkItem').sort(sort);
  check(work.length <= 100, 'too many work items');
  const allOptions = new Set();
  for (const v of [...base.values(), ...[...boards.values()].flat()]) {
    for (const x of [v.status, v.priority, ...v.tag]) if (x) allOptions.add(x);
  }
  const facet = (x) =>
    !x || legacy ? x : [...allOptions].some((t) => t !== x && token(t) === token(x)) ? x : token(x);
  const actors = subjects('Actor');
  const actor = (a) => (actors.some((b) => a !== b && name(a) === name(b)) ? a : name(a));
  view.items = work.map((uri) => {
    const entity = entities.get(uri),
      f = fact(uri);
    const placements = (boards.get(uri) ?? [])
      .map((b) => ({ project: name(b.project), status: facet(b.status), uri: b.project, role: b.role }))
      .sort((a, b) => compare(a.project, b.project));
    return {
      uri,
      id: f.display ?? entity.id,
      issuer: entity.issuer,
      name: f.name,
      status: facet(f.status),
      priority: facet(f.priority),
      type: legacy ? opt(f.s, sy + 'type') : undefined,
      owner: legacy ? f.owner : f.owner.map(actor),
      tag: f.tag.map(facet),
      assignee: f.assignee.map(actor),
      reviewer: f.reviewer.map(actor),
      boards: placements,
      statuses: [...new Set([facet(f.status), ...placements.map((b) => b.status)].filter(Boolean))],
      requires: [
        ...new Set(
          edges
            .filter((e) => e.from === uri && e.relation === 'Requires' && is(e.to, 'WorkItem'))
            .map((e) => e.to),
        ),
      ].sort(sort),
    };
  });
  view.outcomes = subjects('Outcome')
    .sort(sort)
    .map((goal) => {
      const f = fact(goal);
      const plans = [];
      for (const link of edges.filter(
        (e) => e.to === goal && e.relation === 'RequiredFor' && is(e.from, 'Milestone'),
      )) {
        const gate = link.from;
        const m = fact(gate);
        for (const dep of edges.filter(
          (e) => e.from === gate && e.relation === 'Requires' && is(e.to, 'WorkItem'),
        )) {
          const a = fact(dep.to);
          const known = dep.timing && a.finish && m.start && a.calendar && a.calendar === m.calendar;
          plans.push({
            work: dep.to,
            gate,
            label: m.name,
            finish: a.finish,
            start: m.start,
            days: known ? (Date.parse(a.finish) - Date.parse(m.start)) / 86400000 : null,
          });
        }
      }
      const limits = legacy ? many(f.s, sy + 'investigate').sort(sort) : [];
      check(
        limits.every((x) => is(x, 'WorkItem')),
        'investigate',
      );
      if (legacy)
        for (const p of ['vision', 'question', 'sourceNote', 'aim', 'caution', 'next'])
          view[p] = opt(f.s, sy + p);
      return {
        goal,
        title: f.name,
        criterion: f.criterion,
        targets: refs('Candidate', goal),
        limits,
        required: refs('RequiredFor', goal),
        plans,
      };
    });
  Object.assign(
    view,
    view.outcomes[0] ?? { goal: '', title: 'No outcome supplied', targets: [], limits: [] },
  );
  if (legacy) {
    for (const p of ['facetNote', 'git', 'titleHash', 'visionHash', 'cut']) view[p] = opt(root, sy + p);
    for (const p of ['focus', 'primary', 'secondary']) {
      view[p] = option(root, sy + p);
      check(!view[p] || work.includes(view[p]), 'work hint');
    }
    for (const p of ['total', 'blocked']) {
      const count = opt(root, sy + p);
      if (count !== undefined) {
        check(/^\d{1,12}$/.test(count), 'count');
        view[p] = Number(count);
      }
    }
  }
  readActivity({ take, subjects, root, at, view });
  check(
    [...nodes.values()].every((fields) => fields.size === 0),
    'extra predicate',
  );
  return view;
}
