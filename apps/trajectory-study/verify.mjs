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
test('pinned study projections agree with offered graphs including all incident IDs', () => {
  const snapshots = JSON.parse(
    read('index.html').match(/<script id="observations" type="application\/json">([\s\S]+?)<\/script>/)[1],
  );
  assert.equal(snapshots.length, 2);
  for (const [i, day] of ['07', '12'].entries()) {
    const triples = parse(read('snapshots/butlers-' + day + '.nt'));
    const view = project(triples);
    const { digest, ...published } = snapshots[i];
    const lines = triples.map((t) => JSON.stringify(t)).sort();
    const distinct = lines.filter((line, n) => !n || line !== lines[n - 1]);
    const expected = createHash('sha256').update(JSON.stringify(distinct)).digest('hex');
    assert.equal(digest, expected);
    assert.deepEqual(published, JSON.parse(JSON.stringify(view)));
    assert.equal(view.items.length, [13, 5][i]);
    assert.equal(
      view.items.reduce((n, w) => n + w.tag.length, 0),
      [63, 36][i],
    );
    assert.equal(new Set(view.items.flatMap((w) => w.owner)).size, [2, 1][i]);
    assert.equal(view.items.filter((w) => w.requires.includes(view.primary)).length, [10, 2][i]);
  }
});
