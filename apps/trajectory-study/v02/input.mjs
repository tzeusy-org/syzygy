import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { check, iri as allowedIRI, fieldsOf, parse, project } from '../graph.mjs';

export const w = 'https://ontological.tze.how/namespaces/syzygy/work#';
export const sy = 'https://ontological.tze.how/namespaces/syzygy#';
export const op = 'https://ontological.tze.how/namespaces/core/provenance#';
export const prov = 'http://www.w3.org/ns/prov#';
export const type = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
export const label = 'http://www.w3.org/2000/01/rdf-schema#label';
const xsd = 'http://www.w3.org/2001/XMLSchema#';
const rules = JSON.parse(readFileSync(new URL('../v02-proposal/rules.json', import.meta.url)));
export const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const ordered = (rows) =>
  [...new Set(rows.map((row) => JSON.stringify(row)))].sort().map((row) => JSON.parse(row));

export function bind(cls, issuer, nativeId, nativeKind) {
  const rule = rules.find((r) => r.rule === w + cls + 'ByIssuer');
  check(rule && Boolean(nativeKind) === (cls === 'WorkItem'), 'key family');
  const key = [
    { iri: issuer },
    ...[nativeKind, nativeId]
      .filter((x) => x !== undefined)
      .map((value) => ({ literal: { datatype: xsd + 'string', value } })),
  ];
  check(key.length === rule.arity, 'key arity');
  // Fixed object member order matches RFC 8785. Terms contain strings only.
  const input = { key, rule: rule.rule };
  return { input, entity: rule.prefix + digest(input) };
}

// Dates have a fixed datatype per predicate. The string-only study bridge
// preserves their lexical form. Reject other datatypes before conversion.
export function native(text) {
  check(text.length <= 500000, 'input exceeds profile limit');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const typed = /\^\^<([^>]+)>[ \t]*\.[ \t]*$/.exec(line);
    const [row] = parse(typed ? line.slice(0, typed.index) + ' .' : line);
    const datatype = ['observedAt', 'startedAt', 'endedAt'].some((p) => row[1] === w + p)
      ? 'dateTime'
      : ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'].some((p) => row[1] === w + p)
        ? 'nonNegativeInteger'
        : [w + 'plannedFinish', w + 'targetStart'].includes(row[1])
          ? 'date'
          : null;
    check(datatype ? typed?.[1] === xsd + datatype : !typed, 'unexpected datatype');
    check(!row[1].startsWith(sy), 'legacy extension on native input');
    rows.push(row);
  }
  return rows;
}

// An explicit migration of already admitted profile 1 RDF. No tracker access.
// Preserve the original observation day, local aliases and presentation hints.
export function migrate(rows) {
  const data = project(rows);
  const { root, goal } = data;
  const scope = root + '/scope';
  const result = [];
  const put = (s, p, o, k = 'literal') => {
    if (o !== undefined) result.push([s, p, k, o]);
  };
  const iri = (s, p, o) => put(s, p, o, 'iri');
  const node = (s, c) => iri(s, type, w + c);
  node(root, 'Snapshot');
  put(root, w + 'profile', '0.2');
  iri(root, w + 'scope', scope);
  iri(root, w + 'coverage', w + 'Partial');
  put(root, label, data.project);
  for (const p of ['observed', 'facetNote', 'git', 'titleHash', 'visionHash', 'cut', 'total', 'blocked'])
    if (data[p] !== undefined) put(root, sy + p, String(data[p]));
  for (const r of rows)
    if (r[1].startsWith(op) || r[1] === prov + 'wasGeneratedBy' || r[3] === prov + 'Activity') result.push(r);
  const handles = new Map(data.items.map((item) => [item.id, item.uri]));
  for (const p of ['focus', 'primary', 'secondary']) if (data[p]) iri(root, sy + p, handles.get(data[p]));
  let seq = 0;
  function local(cls) {
    const s = root + '/record/' + ++seq;
    node(s, cls);
    iri(s, w + 'snapshot', root);
    iri(s, w + 'context', scope);
    return s;
  }
  function observation(uri, cls, title) {
    node(uri, cls);
    iri(uri, w + 'issuer', sy + 'LegacyIRI');
    put(uri, w + 'nativeId', uri);
    const o = local('Observation');
    iri(o, w + 'subject', uri);
    put(o, label, title);
    return o;
  }
  function edge(from, kind, to) {
    const r = local('Relation');
    iri(r, w + 'from', from);
    iri(r, w + 'kind', w + kind);
    iri(r, w + 'to', to);
  }
  const out = observation(goal, 'Outcome', data.title);
  for (const p of ['aim', 'question', 'next', 'caution', 'vision', 'sourceNote']) put(out, sy + p, data[p]);
  for (const id of data.targets) edge(handles.get(id), 'Candidate', goal);
  for (const id of data.limits) iri(out, sy + 'investigate', handles.get(id));
  for (const item of data.items) {
    const o = observation(item.uri, 'WorkItem', item.name);
    put(item.uri, w + 'nativeKind', 'legacy');
    put(o, w + 'displayKey', item.id);
    for (const p of ['status', 'priority', 'type']) put(o, sy + p, item[p]);
    for (const p of ['owner', 'tag']) for (const v of item[p]) put(o, sy + p, v);
    for (const id of item.requires) edge(item.uri, 'Requires', handles.get(id));
  }
  return result;
}

export function authorize(rows, authority) {
  const { issuers, capture } = authority;
  check(
    Array.isArray(issuers) && issuers.every((i) => typeof i === 'string' && allowedIRI.test(i)),
    'invalid issuer list',
  );
  for (const [, p, k, o] of rows) {
    if (p === w + 'issuer')
      check(k === 'iri' && (o === capture || issuers.includes(o)), 'unregistered issuer');
  }
}

export function resolve(rows, authority) {
  authorize(rows, authority);
  const { ids, kind, take } = fieldsOf(rows, w);
  const roots = ids.filter((s) => kind.get(s) === w + 'Snapshot');
  check(roots.length === 1, 'one capture');
  const capture = roots[0];
  const event = take(capture, prov + 'wasGeneratedBy', 'iri');
  const source = {
    identity: take(event, op + 'sourceIdentity'),
    revision: take(event, op + 'sourceRevision'),
  };
  check(
    source.identity === authority.identity && capture === authority.capture,
    'unregistered capture or producer',
  );
  const names = new Map(),
    keys = [];
  const prefix = 'https://ontological.tze.how/entities/syzygy/';
  for (const s of ids) {
    const cls = kind.get(s).slice(w.length);
    if (rules.some((r) => kind.get(s) === w + cls && r.rule === w + cls + 'ByIssuer')) {
      const issuer = take(s, 'issuer', 'iri');
      const claim = bind(
        cls,
        issuer,
        take(s, 'nativeId'),
        cls === 'WorkItem' ? take(s, 'nativeKind') : undefined,
      );
      check(!s.startsWith(prefix) || claim.entity === s, 'contradictory canonical subject');
      names.set(s, claim.entity);
      keys.push(claim);
    } else if (s !== capture) {
      const local = prefix + 'local/' + digest([capture, s]);
      check(!s.startsWith(prefix), 'reserved local subject');
      names.set(s, local);
    }
  }
  check(!capture.startsWith(prefix) && new Set(names.values()).size === names.size, 'identity conflict');
  // Never rewrite opaque option, calendar, role, scope or issuer IRIs.
  const links = new Set(
    [
      'run',
      'parentCall',
      'subject',
      'context',
      'from',
      'to',
      'item',
      'project',
      'owner',
      'assignee',
      'reviewer',
    ]
      .map((p) => w + p)
      .concat([prov + 'wasGeneratedBy', sy + 'primary', sy + 'focus', sy + 'secondary', sy + 'investigate']),
  );
  // Reject a dangling handle even when it equals a declared handle's future IRI.
  const scope = take(capture, 'scope', 'iri');
  check(!kind.has(scope), 'scope must be independent');
  const repeated = new Set([w + 'owner', w + 'assignee', w + 'reviewer', sy + 'investigate']);
  const scalar = new Map();
  for (const [s, p, k, o] of rows) {
    if (!links.has(p)) continue;
    check(k === 'iri' && (kind.has(o) || (p === w + 'context' && o === scope)), 'unresolved reference');
    if (repeated.has(p)) continue;
    const field = JSON.stringify([s, p]);
    check(!scalar.has(field) || scalar.get(field) === o, 'ambiguous reference');
    scalar.set(field, o);
  }
  const resolved = rows.map(([s, p, k, o]) => [
    names.get(s) ?? s,
    p,
    k,
    k === 'iri' && links.has(p) ? (names.get(o) ?? o) : o,
  ]);
  return {
    capture,
    source,
    keys: keys.sort((a, b) => (a.entity < b.entity ? -1 : 1)),
    rows: ordered(resolved),
  };
}
