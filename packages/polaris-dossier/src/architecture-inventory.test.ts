import { describe, expect, it } from 'vitest';
import { systemMapCandidateAdvice } from './architecture-inventory.js';
import { MANIFEST_FACTS_FORMAT, manifestFactsUnknown, type ManifestFacts } from './manifest-facts.js';
import type { ReachInputs } from './review-reach.js';

const SCREEN: ReachInputs['screen'] = {
  screenPath: () => undefined,
  screenBody: () => undefined,
  contentClass: () => 'code-content',
};
const complete: Extract<ManifestFacts, { state: 'derived' }> = {
  format: MANIFEST_FACTS_FORMAT,
  state: 'derived',
  screeningPolicy: { policyId: 'fixture', policyVersion: '1', sha256: 'a'.repeat(64) },
  recognizers: [],
  facts: [],
  factsNotListed: 0,
  remainder: {
    files: 0, secretPathsLeftOut: 0, candidates: 0, notCandidates: 0, places: [], placesNotListed: 0,
    filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0,
  },
};
const reach: ReachInputs = { admitted: new Map(), citedBlobs: [], screen: SCREEN, consented: null };
const blob = (path: string) => ({ mode: '100644' as const, path });

describe('system map candidate advice', () => {
  it('deduplicates before the sole display cap and gives no extra advice for an omitted row', () => {
    const paths = Array.from({ length: 251 }, (_unused, index) => `cron/job-${String(index).padStart(3, '0')}.sh`);
    const first = paths[0]!, last = paths[250]!;
    const listed = paths.map(blob);
    const cited = { citations: [
      { id: 'first', path: first, startLine: 1, endLine: 1 }, { id: 'last', path: last, startLine: 1, endLine: 1 },
    ] };
    const admitted = new Map([first, last].map((path) => [path, { objectId: 'a'.repeat(40), raw: 'source\n' }] as const));
    const report = systemMapCandidateAdvice(cited, listed, complete, { ...reach, admitted });
    expect(report).toMatchObject({ state: 'available', scopeReasons: [], measured: 251, omitted: 1 });
    expect(report.rows.map(({ path }) => path)).toEqual(paths.slice(0, 250));
    expect(report.rows.filter((row) => 'advice' in row && row.advice === 'missing-model')).toEqual([
      { kind: 'cron-script', path: first, label: 'Inferred', advice: 'missing-model' },
    ]);
    expect(systemMapCandidateAdvice(cited, [...listed].reverse().concat(listed[0]!), complete, { ...reach, admitted })).toEqual(report);
  });

  it('distinguishes unavailable inputs, existing recognizer limits and paths held by their current screen', () => {
    const workflow = '.github/workflows/test_schedule.yml';
    const manifest: ManifestFacts = {
      ...complete,
      facts: [{
        id: '_manifest-1', fact: 'workflow-trigger', rule: 'github-actions-workflow', ruleVersion: 1,
        path: workflow, lines: [1, 2], event: 'schedule', epistemic: 'inferred',
      }],
      factsNotListed: 1,
    };
    expect(systemMapCandidateAdvice({}, undefined, manifest, reach)).toEqual({
      state: 'unknown', reason: 'source-uncaptured-or-unreachable', measured: null, omitted: null, rows: [],
    });
    expect(systemMapCandidateAdvice({}, [blob('cron/nightly.sh')], manifestFactsUnknown('store-unreadable'), reach)).toMatchObject({
      state: 'partial', scopeReasons: ['manifest-facts-unavailable'], measured: 1, omitted: 0,
    });
    const screen: ReachInputs['screen'] = { ...SCREEN, screenBody: (input) => input === 'cron' ? 'secret-detector-match' : undefined };
    expect(systemMapCandidateAdvice({}, [blob(workflow), blob('cron/nightly.sh')], manifest, { ...reach, screen })).toEqual({
      state: 'partial', scopeReasons: ['manifest-coverage-partial', 'candidate-paths-withheld'], measured: 1, omitted: 0,
      rows: [{ kind: 'workflow-schedule', path: workflow, lines: [1, 2], rule: 'github-actions-workflow', ruleVersion: 1, label: 'Inferred', advice: null }],
    });
    const wrongClass: ReachInputs['screen'] = { ...SCREEN, contentClass: () => 'project-documentation' };
    expect(systemMapCandidateAdvice({}, [blob('cron/nightly.sh')], complete,
      { ...reach, screen: wrongClass })).toMatchObject({ measured: 0, rows: [] });
    expect(systemMapCandidateAdvice({}, [blob('cron/nightly.sh')], complete,
      { ...reach, consented: ['project-documentation'] })).toMatchObject({ measured: 0, rows: [] });
    const agentText: ReachInputs['screen'] = { ...SCREEN, screenBody: (value) => value === 'cron/nightly.sh' ? 'active-content' : undefined };
    expect(systemMapCandidateAdvice({}, [blob('cron/nightly.sh')], complete, { ...reach, screen: agentText })).toMatchObject({
      state: 'partial', scopeReasons: ['candidate-paths-withheld'], measured: 0, rows: [],
    });
  });

  it('withholds an unreadable path or citation without turning either into check failure', () => {
    const path = 'cron/nightly.sh';
    const listed = [blob(path)];
    const draft = { citations: [{ id: 'citation', path, startLine: 1, endLine: 1 }] };
    const admitted = new Map([[path, {
      objectId: 'a'.repeat(40), raw: 'source\n', retainedLines: ['source\n'], withheld: [],
    }]]);
    const fail = () => { throw new Error('screen unavailable'); };
    const pathScreen = { ...SCREEN, screenPath: fail };
    expect(systemMapCandidateAdvice(draft, listed, complete, { ...reach, admitted, screen: pathScreen })).toEqual({
      state: 'partial', scopeReasons: ['candidate-paths-withheld'], measured: 0, omitted: 0, rows: [],
    });
    const citationScreen = { ...SCREEN, screenBody: (body: string) => body === 'source\n' ? fail() : undefined };
    expect(systemMapCandidateAdvice(draft, listed, complete, { ...reach, admitted, screen: citationScreen })).toEqual({
      state: 'available', scopeReasons: [], measured: 1, omitted: 0,
      rows: [{ kind: 'cron-script', path, label: 'Inferred', advice: null }],
    });
  });
});
