// Metadata only. The RDF reader consumes each admitted predicate once and
// refuses unconsumed facts (including prompt, argument and result bodies).
import { check } from '../graph.mjs';
import { w, label } from './input.mjs';

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byTime = (a, b) => compare(a.startedAt, b.startedAt) || compare(a.id, b.id);
function timestamp(s) {
  const ms = Date.parse(s);
  check(
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+]00:00)$/.test(s) &&
      Number.isFinite(ms) &&
      new Date(ms).toISOString().slice(0, 10) === s.slice(0, 10),
    'invalid UTC activity time',
  );
  return new Date(ms).toISOString();
}

export function readActivity({ take, subjects, root, at, view }) {
  const ref = (s, p) => take(s, p, 'iri');
  const token = (s, p) => {
    const text = take(s, p, 'literal', 'optional');
    if (text === undefined) return;
    check(/^(?:0|[1-9]\d{0,11})$/.test(text), 'invalid token counter');
    return Number(text);
  };
  const identifier = (s, p) => {
    const id = take(s, p);
    check(/^[A-Za-z0-9][A-Za-z0-9._:/@+ -]{0,127}$/.test(id), 'expected a metadata identifier');
    return id;
  };
  function span(s) {
    const id = identifier(s, 'recordId'),
      startedAt = timestamp(take(s, 'startedAt')),
      endedAt = timestamp(take(s, 'endedAt'));
    check(startedAt <= endedAt && endedAt <= timestamp(at), 'activity outside capture');
    const state = ref(s, 'outcome');
    check(
      ['Succeeded', 'Failed', 'Cancelled'].some((x) => state === w + x),
      'invalid execution outcome',
    );
    return { id, startedAt, endedAt, outcome: state.slice(w.length).toLowerCase() };
  }
  const items = new Map(view.items.map((item) => [item.uri, item]));
  const runs = new Map(),
    ids = new Set(),
    calls = new Map();
  for (const s of subjects('DevelopmentRun')) {
    const item = items.get(ref(s, 'item'));
    check(item && ref(s, 'snapshot') === root, 'invalid development run link');
    const run = {
      ...span(s),
      title: take(s, label),
      source: view.source,
      revision: view.revision,
      events: [],
    };
    check(!ids.has(run.id), 'duplicate run identity');
    ids.add(run.id);
    runs.set(s, run);
    (item.runs ??= []).push(run);
  }
  for (const cls of ['ModelCall', 'ToolCall']) {
    for (const s of subjects(cls)) {
      const run = runs.get(ref(s, 'run')),
        event = span(s);
      check(run && run.startedAt <= event.startedAt && event.endedAt <= run.endedAt, 'call outside run');
      check(!run.events.some((c) => c.id === event.id), 'duplicate call identity');
      if (cls === 'ModelCall') {
        const input = token(s, 'inputTokens'),
          cacheRead = token(s, 'cacheReadTokens'),
          cacheWrite = token(s, 'cacheWriteTokens');
        check(
          input === undefined || (cacheRead ?? 0) + (cacheWrite ?? 0) <= input,
          'cache exceeds total input',
        );
        Object.assign(event, {
          kind: 'model',
          provider: identifier(s, 'provider'),
          model: identifier(s, 'model'),
          input,
          output: token(s, 'outputTokens'),
          cacheRead,
          cacheWrite,
        });
        calls.set(s, { run, event });
      } else {
        Object.assign(event, { kind: 'tool', tool: identifier(s, 'tool') });
        const parent = take(s, 'parentCall', 'iri', 'optional');
        if (parent) {
          const model = calls.get(parent);
          check(model?.run === run && model.event.startedAt <= event.startedAt, 'invalid tool parent');
          event.parent = model.event.id;
        }
      }
      run.events.push(event);
    }
  }
  for (const run of runs.values()) run.events.sort(byTime);
  for (const item of items.values()) item.runs?.sort(byTime);
}

// A run is immutable within one producer, even when a display key moves.
// Only include observations visible at the selected capture. Never reuse a
// more recent report, even if it describes work performed earlier.
export function history(views) {
  const seen = new Map(),
    byItem = new Map();
  const group = (v, item) => JSON.stringify([v.source, !!v.synthetic, item.uri]);
  const chronological = [...views]
    .filter((v) => v.observedAt)
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt) || compare(a.root, b.root));
  for (const v of chronological) {
    for (const item of v.items) {
      for (const run of item.runs ?? []) {
        const key = JSON.stringify([run.source, !!v.synthetic, run.id]);
        const { revision, ...content } = run;
        const fingerprint = JSON.stringify([item.uri, content]);
        if (seen.has(key)) {
          check(seen.get(key) === fingerprint, 'conflicting run identity');
          continue;
        }
        seen.set(key, fingerprint);
        const k = group(v, item);
        if (!byItem.has(k)) byItem.set(k, []);
        byItem.get(k).push({ reported: Date.parse(v.observedAt), run });
      }
    }
  }
  return views.map((v) => ({
    ...v,
    items: v.items.map((item) => {
      const entries = byItem.get(group(v, item)) ?? [];
      const runs = entries
        .filter((x) => x.reported <= Date.parse(v.observedAt))
        .map((x) => x.run)
        .sort(byTime);
      return runs.length ? { ...item, runs } : item;
    }),
  }));
}
