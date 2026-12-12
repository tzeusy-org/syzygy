// The supported wire profile is a deliberately narrow, printable N-Triples subset.
// Never dereference a producer IRI. Screen decoded terms before storage and on read.
import { screenWorkItemTitle } from '../../packages/three-surface-poc-core/dist/work-item-titles.js';

const sy = 'https://ontological.tze.how/namespaces/syzygy#';
const op = 'https://ontological.tze.how/namespaces/core/provenance#';
const prov = 'http://www.w3.org/ns/prov#';
const rdfType = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const label = 'http://www.w3.org/2000/01/rdf-schema#label';
export const iri = /^https?:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~:/#-]*$/;
export function check(ok, reason) {
  if (!ok) throw new Error('Trajectory refused this snapshot — ' + reason);
}

export function parse(text) {
  check(text.length <= 500000, 'input exceeds profile limit');
  const triples = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = /^<([^>]+)>[ \t]+<([^>]+)>[ \t]+(?:<([^>]+)>|"((?:[^"\\]|\\["\\])*)")[ \t]*\.[ \t]*$/.exec(
      line,
    );
    check(m, 'unsupported N-Triples line');
    triples.push([m[1], m[2], m[3] ? 'iri' : 'literal', m[3] ?? m[4].replace(/\\(["\\])/g, '$1')]);
  }
  return triples;
}

export function fieldsOf(triples, namespace = sy) {
  check(Array.isArray(triples) && triples.length <= 900, 'invalid graph size');
  const nodes = new Map();
  for (const triple of triples) {
    check(Array.isArray(triple) && triple.length === 4, 'expected a typed triple');
    const [s, p, k, o] = triple;
    check(k === 'iri' || k === 'literal', 'invalid term kind');
    for (const value of [s, p, o]) {
      check(
        typeof value === 'string' && value.trim() && 'text' in screenWorkItemTitle(value),
        'withheld term',
      );
    }
    check(iri.test(s) && iri.test(p) && (k === 'literal' || iri.test(o)), 'unsupported IRI');
    if (!nodes.has(s)) nodes.set(s, new Map());
    const fields = nodes.get(s);
    if (!fields.has(p)) fields.set(p, new Map());
    const values = fields.get(p);
    check(!values.has(o) || values.get(o) === k, 'conflicting term kinds');
    values.set(o, k);
  }
  const ids = [...nodes.keys()].sort();
  function take(id, p, kind = 'literal', cardinality = 'one') {
    const fields = nodes.get(id);
    check(fields, 'unresolved subject');
    const key = p.includes(':') ? p : namespace + p;
    const terms = fields.get(key) ?? new Map();
    fields.delete(key);
    check(
      [...terms.values()].every((v) => v === kind),
      'wrong term kind for ' + p,
    );
    const values = [...terms.keys()].sort();
    if (cardinality === 'many') return values;
    check(values.length === 1 || (!values.length && cardinality === 'optional'), 'cardinality of ' + p);
    return values[0];
  }
  const kind = new Map(ids.map((id) => [id, take(id, rdfType, 'iri')]));
  return { nodes, ids, kind, take };
}
export function project(triples) {
  const { nodes, ids, kind, take } = fieldsOf(triples);
  const roots = ids.filter((id) => kind.get(id) === sy + 'Snapshot');
  check(roots.length === 1, 'expected one snapshot');
  const root = roots[0];
  check(take(root, 'profile') === '1', 'unknown profile');
  const event = take(root, prov + 'wasGeneratedBy', 'iri');
  const goal = take(root, 'outcome', 'iri');
  check(
    kind.get(event) === prov + 'Activity' && kind.get(goal) === sy + 'Outcome',
    'invalid source or outcome',
  );
  const work = ids.filter((id) => kind.get(id) === sy + 'WorkItem');
  check(ids.length === work.length + 3 && work.length <= 100, 'unexpected subjects or too many items');
  const keys = new Map(work.map((id) => [id, take(id, 'id')]));
  check(new Set(keys.values()).size === work.length, 'duplicate work identifiers');
  const key = (ref) => {
    check(keys.has(ref), 'unresolved work reference');
    return keys.get(ref);
  };
  const refs = (id, p) => take(id, p, 'iri', 'many').map(key);
  const optional = (id, p) => take(id, p, 'literal', 'optional');
  const items = work.map((uri) => {
    const id = key(uri);
    check(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id), 'invalid work identifier');
    const requires = refs(uri, 'requires');
    check(!requires.includes(id), 'self dependency');
    return {
      uri,
      id,
      name: take(uri, label),
      status: optional(uri, 'status'),
      priority: optional(uri, 'priority'),
      type: optional(uri, 'type'),
      owner: take(uri, 'owner', 'literal', 'many'),
      tag: take(uri, 'tag', 'literal', 'many'),
      requires,
    };
  });
  const observed = take(root, 'observed');
  check(
    /^\d{4}-\d\d-\d\d$/.test(observed) &&
      Number.isFinite(Date.parse(observed)) &&
      new Date(observed).toISOString().startsWith(observed),
    'invalid observation day',
  );
  const out = {
    root,
    project: take(root, label),
    observed,
    source: take(event, op + 'sourceIdentity'),
    revision: take(event, op + 'sourceRevision'),
    goal,
    title: take(goal, label),
    items,
    targets: refs(goal, 'candidate'),
    limits: refs(goal, 'investigate'),
  };
  for (const p of ['aim', 'question', 'next', 'caution', 'vision', 'sourceNote']) out[p] = optional(goal, p);
  for (const p of ['facetNote', 'git', 'visionHash', 'titleHash', 'cut']) out[p] = optional(root, p);
  for (const p of ['focus', 'primary', 'secondary']) {
    const ref = take(root, p, 'iri', 'optional');
    if (ref) out[p] = key(ref);
  }
  check(!out.secondary || (out.primary && out.primary !== out.secondary), 'invalid comparison pair');
  for (const p of ['total', 'blocked']) {
    const n = optional(root, p);
    if (n !== undefined) {
      check(/^(0|[1-9]\d{0,11})$/.test(n), 'invalid count');
      out[p] = Number(n);
    }
  }
  check(out.total === undefined || out.total >= items.length, 'snapshot smaller than slice');
  check(
    out.blocked === undefined ||
      (out.blocked <= out.total && out.blocked >= items.filter((i) => i.requires.length).length),
    'impossible dependency total',
  );
  check(
    [...nodes.values()].every((fields) => !fields.size),
    'unrecognized predicate',
  );
  return out;
}
