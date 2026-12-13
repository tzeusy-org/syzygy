import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse, project } from './graph.mjs';
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const graph = parse(read('example.nt'));
const pred = (r, p) => r[1].endsWith('#' + p);
test('RDF order and repetition do not affect meaning. Multiple owners and missing facets survive', () => {
  const view = project(graph);
  assert.deepEqual(project([...graph, ...graph].reverse()), view);
  assert.equal(view.source, 'Field journal');
  assert.deepEqual(view.items[0].owner, ['Field team', 'Lab team']);
  assert.equal(view.items[0].status, 'sampling');
  assert.deepEqual(view.items[1].owner, []);
  assert.equal(view.items[1].status, undefined);
  assert.deepEqual(view.items[1].requires, ['sample']);
});
test('an empty work population retains its outcome', () => {
  const noWork = graph.filter(
    (r) => !['https://example.org/check', 'https://example.org/pick'].includes(r[0]) && !pred(r, 'candidate'),
  );
  assert.equal(project(noWork).title, 'Harvest before the first frost');
  assert.deepEqual(project(noWork).items, []);
});
test('wrong cardinality, type, authority, withheld values and broken joins fail before admission', () => {
  const change = (name, v) => graph.map((r) => (pred(r, name) ? [...r.slice(0, 3), v] : r));
  const label = graph.find((r) => pred(r, 'label'));
  for (const bad of [
    [],
    graph.slice(1),
    graph.filter((r) => !pred(r, 'sourceRevision')),
    [...graph, [...label.slice(0, 3), 'other']],
    change('profile', '2'),
    change('requires', 'https://example.org/missing'),
    change('requires', 'https://example.org/pick'),
    change('id', 'same'),
    change('observed', '2026-02-30'),
    change('owner', '<script>no</script>'),
    change('tag', 'q'.repeat(501)),
    [...graph, [label[0], label[1] + 'Bad', 'literal', 'x']],
    graph.map((r) => (pred(r, 'requires') ? [r[0], r[1], 'literal', r[3]] : r)),
  ])
    assert.throws(() => project(bad), /Trajectory refused/);
  for (const input of ['_:a <b> "literal" .', '<a> <b> "lang"@en .', '<a> <b> "x" . extra'])
    assert.throws(() => parse(input));
});

import { bind, resolve, native, migrate, w } from './v02/input.mjs';
import { history } from './v02/activity.mjs';
import { project02 } from './v02/project.mjs';
const catalog = JSON.parse(read('v02/study.json'));
const published = JSON.parse(
  read('index.html').match(/<script id="observations" type="application\/json">([\s\S]+?)<\/script>/)[1],
);
test('stored captures match source claims, all historical incident IDs, graph digests and projections', () => {
  assert.equal(published.length, 4);
  const captured = [];
  for (const [i, a] of catalog.entries()) {
    const text = read('v02/' + a.file);
    const input = a.legacy ? migrate(parse(text)) : native(text);
    const req = resolve(input, a);
    assert.deepEqual(resolve([...input].reverse(), a), req);
    const view = project02(req.rows);
    const lines = req.rows.map((row) => JSON.stringify(row)).sort();
    const expected = createHash('sha256')
      .update('[' + [...new Set(lines)].join(',') + ']')
      .digest('hex');
    assert.equal(view.digest, expected);
    assert.equal(expected, a.digest);
    if (a.synthetic) {
      view.project = 'Example portfolio · synthetic';
      view.synthetic = true;
    }
    captured.push(view);
    if (!a.legacy) continue;
    const legacy = project(parse(text));
    assert.equal(view.items.length, [13, 5][i]);
    assert.equal(
      view.items.reduce((n, item) => n + item.tag.length, 0),
      [63, 36][i],
    );
    assert.equal(new Set(view.items.flatMap((item) => item.owner)).size, [2, 1][i]);
    assert.equal(view.items.filter((item) => item.requires.includes(view.primary)).length, [10, 2][i]);
    const alias = (uri) => view.items.find((item) => item.uri === uri)?.id;
    for (const item of view.items) {
      const prior = legacy.items.find((x) => x.id === item.id);
      for (const p of ['owner', 'tag', 'type', 'name', 'priority', 'status'])
        assert.deepEqual(item[p], prior[p]);
      assert.deepEqual(item.requires.map(alias), prior.requires);
    }
    for (const p of ['primary', 'secondary', 'focus']) assert.equal(alias(view[p]), legacy[p]);
    for (const p of ['targets', 'limits']) assert.deepEqual(view[p].map(alias), legacy[p]);
  }
  assert.deepEqual(published, JSON.parse(JSON.stringify(history(captured))));
});
test('the proposed work vectors survive aliases and changed handles without joining two issuers', () => {
  const vectors = JSON.parse(read('v02-proposal/vectors.json'));
  for (const v of vectors) {
    const [issuer, kind, id] = v.input.key;
    assert.deepEqual(bind('WorkItem', issuer.iri, id.literal.value, kind.literal.value), v);
  }
  const [before, after] = published.slice(2);
  assert.equal(before.items[0].id, 'ENG-7');
  assert.equal(before.items[0].uri, vectors[0].entity);
  assert.deepEqual(
    after.items.map((x) => x.id),
    ['OPS-19', 'OPS-19'],
  );
  assert.deepEqual(new Set(after.items.map((x) => x.uri)), new Set(vectors.slice(0, 2).map((v) => v.entity)));
  assert.deepEqual(after.items.find((x) => x.uri === before.items[0].uri).statuses, ['Ready', 'InReview']);
  assert.equal(before.outcomes.length, 0);
});
const profile = native(read('v02/after.nt'));
const render = (rows, authority = catalog[3]) => project02(resolve(rows, authority).rows);
const e = 'https://example.org/';
function mutate(subject, field, value) {
  let changed = false;
  const rows = profile.flatMap((row) => {
    if (row[0] !== e + subject || row[1] !== w + field) return [row];
    changed = true;
    return value == null ? [] : [[...row.slice(0, 3), value]];
  });
  assert.ok(changed);
  return rows;
}
test('calendar agreement, directed necessity and timing evidence govern conflict witnesses', () => {
  const [a, b] = render(profile).outcomes;
  assert.equal(a.plans[0].days, 3);
  assert.equal(b.plans[0].days, null);
  assert.equal(a.plans[0].work, published[2].items[0].uri);
  assert.ok(!a.targets.includes(a.plans[0].work));
  for (const rows of [
    mutate('og', 'calendar'),
    mutate('ox', 'calendar', e + 'other'),
    mutate('ox', 'plannedFinish'),
    mutate('r1', 'timing'),
  ]) {
    assert.equal(render(rows).outcomes[0].plans[0].days, null);
  }
  assert.equal(render(mutate('r2', 'kind', w + 'Candidate')).outcomes[0].plans.length, 0);
  assert.equal(render(mutate('og', 'targetStart', '2026-05-18')).outcomes[0].plans[0].days, 0);
});
test('refuse unauthorized, ambiguous, wrongly typed and unresolved inputs before storage', () => {
  for (const rows of [
    mutate('y', 'issuer', e + 'a'),
    mutate('x', 'issuer', e + 'z'),
    mutate('x', 'nativeId'),
    mutate('r1', 'to', e + 'gate'),
    mutate('r1', 'kind', w + 'Candidate'),
    mutate('r2', 'context', e + 'm2'),
    mutate('og', 'targetStart', '2026-02-30'),
    mutate('o1', 'subject', e + 'y'),
    mutate('ox', 'context', e + 'm1'),
    mutate('ox', 'owner', e + 'p'),
    mutate('ox', 'owner', e + 'missing'),
    mutate('log-s2', 'observedAt', '2026-05-01T00:00:00'),
    mutate('x', 'nativeId', '<script>no</script>'),
    [...profile, [e + 'x', w + 'extra', 'literal', 'unexpected']],
    [...profile, [e + 'x', w + 'nativeId', 'literal', 'other']],
  ])
    assert.throws(() => render(rows), /Trajectory refused/);
  assert.throws(() => render(profile, { ...catalog[3], identity: 'different' }), /unregistered/);
  assert.throws(
    () => native(read('v02/after.nt').replace('XMLSchema#date>', 'XMLSchema#string>')),
    /datatype/,
  );
});

import { authorize } from './v02/input.mjs';
test('issuer revocation applies to resolved stored rows and local references must resolve before canonicalization', () => {
  const req = resolve(profile, catalog[3]);
  const limited = { ...catalog[3], issuers: [e + 'a'] };
  assert.throws(() => authorize(req.rows, limited), /unregistered issuer/);
  assert.throws(
    () => resolve(profile, { ...catalog[3], issuers: e + 'a,' + e + 'b' }),
    /invalid issuer list/,
  );
  assert.throws(() => authorize(req.rows, { ...catalog[3], issuers: [7] }), /invalid issuer list/);
  assert.doesNotThrow(() =>
    authorize([[e + 'x', w + 'issuer', 'iri', limited.capture]], { ...limited, issuers: [] }),
  );
  const canonical = published[2].items[0].uri;
  assert.throws(
    () => render([...profile, [e + 'ox', w + 'subject', 'iri', canonical]]),
    /unresolved reference/,
  );
  assert.throws(() => render([...profile, [e + 'ox', w + 'subject', 'iri', e + 'y']]), /ambiguous reference/);
  assert.throws(() => render(mutate('ox', 'subject', canonical)), /unresolved reference/);
});

const early = project02(resolve(native(read('v02/before.nt')), catalog[2]).rows);
const late = render(profile);
const logOf = (view) => view.items.find((i) => i.id === 'ENG-7' || i.name === 'Provision accounts').runs;
test('recorded work log follows keys across aliases, never future observations or similarly named items', () => {
  const [last, first] = history([late, early]);
  assert.equal(logOf(first).length, 1);
  assert.equal(logOf(late).length, 2);
  assert.deepEqual(
    logOf(last).map((r) => r.id),
    ['run-1', 'run-2', 'run-3'],
  );
  assert.deepEqual(
    logOf(last).map((r) => r.revision),
    ['log-1', 'log-2', 'log-2'],
  );
  assert.equal(last.items.find((i) => i.name === 'Verify addresses').runs, undefined);
  assert.ok(
    published
      .slice(0, 2)
      .flatMap((x) => x.items)
      .every((i) => i.runs === undefined),
  );
  const events = logOf(last).flatMap((r) => r.events);
  const models = events.filter((c) => c.kind === 'model');
  assert.equal(models.length, 5);
  assert.equal(events.filter((c) => c.kind === 'tool').length, 6);
  assert.deepEqual(
    events.filter((c) => c.outcome === 'failed').map((c) => [c.tool, c.parent]),
    [['run_tests', 'call-3']],
  );
  for (const [key, count, total] of [
    ['input', 5, 46400],
    ['output', 5, 5200],
    ['cacheRead', 5, 25408],
    ['cacheWrite', 4, 2560],
  ]) {
    const reported = models.map((c) => c[key]).filter((n) => n !== undefined);
    assert.equal(reported.length, count);
    assert.equal(
      reported.reduce((n, v) => n + v, 0),
      total,
    );
  }
  assert.equal(models[0].cacheWrite, 0);
  assert.equal(models[2].cacheWrite, undefined);
  assert.equal(logOf(history([late])[0]).length, 2);
  assert.equal(logOf(history([{ ...early, synthetic: true }, late])[1]).length, 2);
});
test('redisclosed records count once and changes to a run or work attribution are refused', () => {
  const copy = structuredClone(late);
  const first = structuredClone(logOf(early)[0]);
  first.revision = 'log-2';
  logOf(copy).push(first);
  assert.equal(logOf(history([early, copy])[1]).length, 3);
  first.events[0].input++;
  assert.throws(() => history([early, copy]), /conflicting run/);
  first.events[0].input--;
  logOf(copy).pop();
  copy.items.find((i) => i.name === 'Verify addresses').runs = [first];
  assert.throws(() => history([early, copy]), /conflicting run/);
});
test('run metadata is closed, typed, time bounded and joined to one exact item', () => {
  for (const rows of [
    mutate('call-3', 'inputTokens', '990'),
    mutate('call-3', 'inputTokens', '-1'),
    mutate('call-3', 'outputTokens', '1.2'),
    mutate('call-3', 'outputTokens', '99999999999999999999'),
    mutate('call-4', 'cacheWriteTokens', '11000'),
    mutate('run-3', 'endedAt', '2026-05-03T00:00:01Z'),
    mutate('tool-6', 'startedAt', '2026-05-01T08:32:00Z'),
    mutate('tool-6', 'parentCall', e + 'call-3'),
    mutate('tool-6', 'parentCall', e + 'call-5'),
    mutate('run-3', 'item', e + 'missing'),
    mutate('run-3', 'item', e + 'gate'),
    mutate('run-3', 'recordId', 'run-2'),
    mutate('tool-6', 'recordId', 'call-4'),
    mutate('tool-6', 'tool', '<script>'),
    mutate('run-3', 'outcome', w + 'Ready'),
    [...profile, [e + 'run-3', w + 'item', 'iri', e + 'y']],
    ...['prompt', 'arguments', 'result', 'transcript'].map((k) => [
      ...profile,
      [e + 'tool-6', w + k, 'literal', 'private'],
    ]),
  ])
    assert.throws(() => render(rows), /Trajectory refused/);
  assert.throws(() => native(read('v02/after.nt').replace('#nonNegativeInteger>', '#string>')), /datatype/);
  const missing = render(mutate('call-3', 'inputTokens'));
  assert.equal(logOf(missing)[0].events[0].input, undefined);
});
