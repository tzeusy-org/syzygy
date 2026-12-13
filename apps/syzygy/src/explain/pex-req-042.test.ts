// PEX-REQ-042 — At most three repairs are handed over, beside the full list of gaps. A checker supplies stand-in coach outputs:
// one with three complete repairs, five required relationships of which two are missing, and four trust failures; one with four
// repairs; one whose repair names no check.
//
// Oracle: for the first, the record holds three repairs with all seven parts, five relationship dispositions and four trust
// failures, and what is handed to the author holds the same three repairs, the coach's lists in full and, apart from them, the
// capability's own check results and trust failures for the candidate, which the coach's list does not repeat and the
// capability does not add to it. The other two are recorded as invalid, and nothing from them is handed over. Bounded by three
// stand-in outputs; counts and contents are fixed by the checker's stand-ins.
//
import { runCoached } from './coach-fixtures.testkit.js';
import { describe, expect, it } from 'vitest';
import { repairHandOver, type RunRecord } from '@syzygy/polaris-explanation';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { page } from './publication-fixtures.testkit.js';

// A coach result handed in with --stand-in was handed no capture, so its scope names none (#1217 review S1).
const SCOPE = { pages: ['pages/index.html', 'pages/journey.html', 'pages/notes.html'], captures: [] };

const repair = (n: number): Record<string, string> => ({
  task: `reader task ${n}: how one input becomes an outcome`,
  where: 'pages/journey.html#run',
  criterion: `criterion ${n}: each step names what it reads`,
  evidence: `evidence ${n}: the step says only that it prints`,
  consequence: `consequence ${n}: a reader cannot tell what is printed`,
  change: `change ${n}: name the printed text and cite its line`,
  check: `check ${n}: the step quotes src/main.py line 1`,
});
const REPAIRS = [repair(1), repair(2), repair(3)];

const RELATIONSHIPS = [
  // Each drawn one names the candidate's one figure, by its id or by the shell's anchor: a figure the candidate does not hold
  // makes the assessment invalid (PEX-REQ-032, syzygy-x0j4.6.1).
  { relationship: 'the script reaches print', disposition: 'drawn', figure: 'pages/notes.html#flow' },
  { relationship: 'the readme names the script', disposition: 'drawn', figure: 'pages/notes.html#pex-figure-1' },
  { relationship: 'a run ends the process', disposition: 'drawn', figure: 'pages/notes.html#flow' },
  { relationship: 'an import skips the print', disposition: 'missing' },
  { relationship: 'the notes refer to the run', disposition: 'missing' },
];

const TRUST_FAILURES = [
  { class: 'reference', subject: 'pages/journey.html', detail: 'the step cites line 1 for a claim about line 2' },
  { class: 'qualification', subject: 'pages/index.html', detail: 'the opening drops "only when run as a script"' },
  { class: 'statement-kind', subject: 'pages/notes.html', detail: 'a framing block states a fact' },
  { class: 'link', subject: 'pages/notes.html', detail: 'the notes point at a step that is not there' },
];

/** The fixture candidate with a figure on its notes page, which the coach's drawn relationships name (syzygy-x0j4.6.1: a drawn
 * relationship names a figure the candidate holds, or the assessment is invalid). */
const WITH_FIGURE = {
  ...CANDIDATE,
  'notes.html': page('Notes', [
    '<main>',
    '<h1 data-pex-framing="">Notes</h1>',
    '<figure id="flow" data-pex-figure="" data-pex-kind="implementation">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20" data-pex-ref="src/main.py#L1">print</text></svg>',
    '<figcaption>The one call</figcaption>',
    '<div data-pex-text-equivalent=""><p>print: the script makes its one call.</p></div>',
    '</figure>',
    '</main>',
  ].join('\n')),
};

/** The fixture candidate with its figure and a link the capability's link check fails: a gap the coach's list does not repeat. */
const WITH_BROKEN_LINK = {
  ...CANDIDATE,
  'notes.html': page('Notes', [
    '<main>',
    '<h1 data-pex-framing="">Notes</h1>',
    '<p data-pex-framing="">See <a href="journey.html#absent">a step that is not there</a>.</p>',
    '<figure id="flow" data-pex-figure="" data-pex-kind="implementation">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20" data-pex-ref="src/main.py#L1">print</text></svg>',
    '<figcaption>The one call</figcaption>',
    '<div data-pex-text-equivalent=""><p>print: the script makes its one call.</p></div>',
    '</figure>',
    '</main>',
  ].join('\n')),
};

/** The well-formed stand-in with the three repairs and the full lists. It lists relationships, so visual explanation is not
 * not-applicable, and it was handed no capture, so the dimension is unobserved: a score above 0 needs one (syzygy-x0j4.29). */
function full(): Record<string, unknown> {
  const value: Record<string, unknown> = { ...wellFormed(), scope: SCOPE, relationships: RELATIONSHIPS, trustFailures: TRUST_FAILURES, repairs: REPAIRS };
  (value['dimensions'] as Record<string, unknown>)['visual explanation'] = { score: null, reason: 'unobserved', why: 'no capture was handed over' };
  return value;
}

describe('PEX-REQ-042: at most three repairs are handed over, beside the full list of gaps', () => {
  it.each(['default', 'one'] as const)('records every gap and only hands over the three repairs when enabled (%s)', async (mode) => {
    const run = await runCoached({
      coach: asText(full()), candidate: WITH_BROKEN_LINK, capture: 'none',
      recipe: mode === 'default' ? 'default' : { repairRounds: 1 }, keep: ['repairs.json'], repair: WITH_BROKEN_LINK,
    });
    const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
    expect(assessment['valid']).toBe(true);
    expect(assessment['repairs']).toEqual(REPAIRS);
    expect(assessment['relationships']).toEqual(RELATIONSHIPS);
    expect(assessment['trustFailures']).toEqual(TRUST_FAILURES);
    expect(REPAIRS.every((entry) => Object.keys(entry).length === 7)).toBe(true);

    const candidate = (run.record['candidates'] as Record<string, unknown>[])[0]!;
    const identity = String(candidate['identity']);
    const found = [{
      class: 'link',
      foundBy: 'check:link',
      subject: 'pages/notes.html#pex-link-1',
      detail: 'the link to journey.html#absent does not resolve: pages/journey.html holds no element with the id absent',
    }];
    expect(candidate['trustFailures']).toEqual(found);
    const checks = (run.record['checks'] as Record<string, unknown>[])
      .filter((check) => check['candidate'] === identity)
      .map(({ candidate: _candidate, ...check }) => check);
    // 46 since the evidence page links back to the contents, one more link check (x0j4.24). 71 since x0j4.6.1: the passed opening
    // and journey checks (+2); the journey's input, two steps and outcome cite where its one step did, and the notes carry the
    // figure the drawn relationships name (+4 reference, +1 text-equivalent); and those five references and two figure stops add
    // routes, so +5 keyboard and +13 link checks. 73 since the source and disclosure pages' links are checked at the stop (+2,
    // syzygy-x0j4.21). Both pages now have their constructs checked before staging (+2, x0j4.47).
    expect(checks.length).toBe(75);
    expect(checks.filter((check) => check['check'] === 'shell-constructs' && check['result'] === 'passed')
      .map((check) => check['subject'])).toEqual(expect.arrayContaining(['source.html', 'disclosure.html']));

    expect(run.record['stop']).toMatchObject({ reason: 'plateau' });
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(mode === 'default' ? ['author-1', 'coach-1'] : ['author-1', 'coach-1', 'repair-1']);
    if (mode === 'default') return;
    // The two shell link checks are made at the stop, after the hand-over.
    const before = (run.recordsAtStart[2]!.record['checks'] as Record<string, unknown>[])
      .filter((check) => check['candidate'] === identity)
      .map(({ candidate: _candidate, ...check }) => check);
    expect(before).toHaveLength(73);
    expect(JSON.parse(run.seen[2]!.texts['repairs.json']!)).toEqual({
      format: 'polaris-explanation/repair-hand-over/1',
      candidate: identity,
      repairs: REPAIRS,
      coach: { relationships: RELATIONSHIPS, trustFailures: TRUST_FAILURES },
      checks: { results: before, trustFailures: found, refused: [] },
      escalation: null,
    });
  });

  it('records an assessment with four repairs as invalid, and hands nothing over', async () => {
    const value = full();
    value['repairs'] = [...REPAIRS, repair(4)];
    const run = await runAssessed(asText(value), { candidate: WITH_FIGURE });
    const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
    expect([assessment['valid'], assessment['reasons'], 'repairs' in assessment]).toEqual([
      false, ['it names 4 repairs, more than the 3 an assessment may name'], false,
    ]);
    expect(repairHandOver(run.record as unknown as RunRecord, String(assessment['candidate']))).toBeUndefined();
  });

  it('records an assessment whose repair names no check as invalid, and hands nothing over', async () => {
    const value = full();
    const { check: _check, ...noCheck } = repair(2);
    value['repairs'] = [repair(1), noCheck, repair(3)];
    const run = await runAssessed(asText(value), { candidate: WITH_FIGURE });
    const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
    expect([assessment['valid'], assessment['reasons']]).toEqual([
      false, ['repair 2 names no check: a repair has all seven parts (task, where, criterion, evidence, consequence, change, check)'],
    ]);
    expect(repairHandOver(run.record as unknown as RunRecord, String(assessment['candidate']))).toBeUndefined();
  });

  it('holds the repairs to the recipe\'s lower bound: three repairs are too many where the settings allow two', async () => {
    const run = await runAssessed(asText(full()), { repairsPerRound: 2, candidate: WITH_FIGURE });
    expect((run.record['assessments'] as Record<string, unknown>[])[0]!['reasons']).toEqual(['it names 3 repairs, more than the 2 an assessment may name']);
  });

  it('hands nothing over for a valid assessment that names no repair: the loop ends there', async () => {
    const run = await runAssessed(asText(wellFormed()));
    const identity = String((run.record['candidates'] as Record<string, unknown>[])[0]!['identity']);
    expect(repairHandOver(run.record as unknown as RunRecord, identity)).toBeUndefined();
  });
});
