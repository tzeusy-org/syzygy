// PEX-REQ-051 — The controller keeps the better candidate and records one stop reason (syzygy-x0j4.6.2, tasks.md 3.3 and 3.4).
// Case: eleven fixtures with a stand-in author, coach and repair, (a) to (k) as the requirement names them. Observable: the run
// record's kept candidate, the recorded comparison and the stop reason. Oracle: the first candidate is kept in (a), (b), (i), (j) and (k),
// the second in (c) and (e); the stop is plateau in (d), (f), (h) and (i), and recipe defect in (g), where the run ends after one
// coach attempt with no repair round; each comparison records the step that decided it and the per-class counts it compared.
// Every expected value is worked out here, from the stand-in inputs, before the run.
//
// A failed reference is a statement citing `src/main.py#L9`: the fixture subject's `src/main.py` has one line at the pinned
// commit, so the reference check fails it range-absent and the candidate holds one reference trust failure per such citation.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as core from '@syzygy/polaris-explanation';
import { describe, expect, it, vi } from 'vitest';
import { CANDIDATE, UNLABELLED, asText, fixtureRepair, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached, standInCapturer, standInDrawingLayout, type CoachedRun } from './coach-fixtures.testkit.js';
import { filesUnder, readJson, sha256Hex } from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT } from './sessions.testkit.js';

const GOOD_REF = 'data-pex-ref="src/main.py#L1"';
const BAD_REF = 'data-pex-ref="src/main.py#L9"';

/** The fixture candidate with its first `failed` journey citations made to fail, and the notes page's line replaced when given. */
function variant(failed: number, notes?: string): Record<string, string> {
  let journey = CANDIDATE['journey.html']!;
  for (let count = 0; count < failed; count += 1) journey = journey.replace(GOOD_REF, BAD_REF);
  if (journey.split(BAD_REF).length - 1 !== failed) throw new Error(`the journey holds fewer than ${failed} citations to fail`);
  const notesPage = notes === undefined ? CANDIDATE['notes.html']! : CANDIDATE['notes.html']!.replace('These notes add nothing about the subject.', notes);
  return { ...CANDIDATE, 'journey.html': journey, 'notes.html': notesPage };
}

const ROUTE_SCOPE = { pages: ['evidence.html', 'pages/index.html', 'pages/journey.html'], captures: [] };

/** A valid assessment: the fixture's, with `dimensions` scores changed by name, and `repairs` complete repairs. */
function assessment(options: { readonly scores?: Readonly<Record<string, number>>; readonly repairs?: number; readonly extra?: Record<string, unknown> } = {}): string {
  const value = wellFormed();
  const dimensions = { ...(value['dimensions'] as Record<string, Record<string, unknown>>) };
  for (const [name, score] of Object.entries(options.scores ?? {})) dimensions[name] = { score };
  return asText({ ...value, dimensions, repairs: Array.from({ length: options.repairs ?? 0 }, (_unused, at) => fixtureRepair(at + 1)), ...options.extra });
}

const INVALID = asText({ ...wellFormed(), repairs: [fixtureRepair(1)], total: 16 });

type Comparison = { decidedBy: string; laterKept: boolean; why: string; trust: { kept: { class: string; found: number; reported: number }[]; later: { class: string; found: number; reported: number }[] } | null };
type Round = { round: number; attempt: string; candidate: unknown; comparison: Comparison | null };

const identities = (run: CoachedRun): string[] => (run.record['candidates'] as { identity: string }[]).map((entry) => entry.identity);
const rounds = (run: CoachedRun): Round[] => run.record['rounds'] as Round[];
const stopReason = (run: CoachedRun): string => {
  expect(run.record).toHaveProperty('stop.reason');
  return (run.record['stop'] as { reason: string }).reason;
};
const loopEnd = (run: CoachedRun): string => {
  expect(run.record).toHaveProperty('loop.ended');
  return (run.record['loop'] as { ended: string }).ended;
};
const referenceCounts = (comparison: Comparison | null): unknown =>
  comparison?.trust === null || comparison === null ? null
    : { kept: comparison.trust.kept.find((entry) => entry.class === 'reference'), later: comparison.trust.later.find((entry) => entry.class === 'reference') };

/** One run: the stand-in author writes `first`, coach-1 returns `coach1`; repair-1 returns `second` and coach-2 `coach2`. */
const oneRound = (first: Record<string, string>, coach1: string, second: Record<string, string>, coach2: string): Promise<CoachedRun> => runCoached({
  candidate: first,
  coach: coach1,
  repair: second,
  attempts: { 'coach-2/out/assessment.json': coach2 },
});

describe('PEX-REQ-051: the default keeps the draft and applies the usual stop precedence', () => {
  const polish = assessment({ repairs: 1, extra: { scope: ROUTE_SCOPE } });
  it('includes a failed shell link in the readiness decision', async () => {
    const check = vi.spyOn(core, 'checkLinks').mockReturnValue([
      { page: 'source.html', href: 'gone.html', result: 'fails', detail: 'no such file', at: 0 },
    ]);
    try {
      const run = await runCoached({ recipe: 'default', coach: polish });
      expect(run.record['stop']).toMatchObject({ reason: 'plateau', detail: expect.stringContaining('link on source.html: gone.html') });
    } finally {
      check.mockRestore();
    }
  });

  const missing = wellFormed();
  (missing['dimensions'] as Record<string, unknown>)['visual explanation'] = { score: null, reason: 'unobserved', why: 'no figure' };
  it.each([
    ['a proposed polish', polish, 'ready within inspected scope'],
    ['a missing relationship', asText({ ...missing, scope: ROUTE_SCOPE, repairs: [fixtureRepair(1)],
      relationships: [{ relationship: 'the script reaches print', disposition: 'missing' }] }), 'plateau'],
    ['no coach', undefined, 'evidence or access blocked'],
    ['an invalid assessment', INVALID, 'recipe defect'],
  ] as const)('with %s and no remaining repair budget', async (_case, coach, reason) => {
    // Exactly the author and coach ceilings. A live repair would receive the clone, but is ineligible.
    const run = await runCoached({ recipe: 'default', budget: '142000', live: { roles: 'repair,escalation' },
      ...(coach === undefined ? {} : { coach }) });
    expect(stopReason(run)).toBe(reason);
    expect(run.record['keptCandidate']).toBe(identities(run)[0]);
    expect(run.liveSeen).toEqual([]);
    expect(run.livePreflights).toEqual([]);
    expect(run.record['configuration']).toMatchObject({ authorReadsUnscreenedClone: false });
    expect(run.record['disclosure']).toMatchObject({ unscreenedCloneRead: false });
    expect(rounds(run)).toEqual([]);
    if (reason === 'plateau') {
      expect(run.record['assessments']).toMatchObject([{ valid: true, repairs: [fixtureRepair(1)],
        relationships: [{ relationship: 'the script reaches print', disposition: 'missing' }] }]);
    }
  });
});

describe('PEX-REQ-051: the ordered comparison keeps the better candidate, and newer is never a reason', () => {
  it('records a required shell failure even on a repair that is not kept (x0j4.47)', async () => {
    // Only a resolving citation needs a pre element on the evidence page.
    const first = Object.fromEntries(Object.entries(CANDIDATE).map(([name, text]) => [name, text.replaceAll('#L1"', '#L99"')]));
    const run = await runCoached({ candidate: first, coach: assessment({ repairs: 1 }), recipe: { omitElement: 'pre' }, repair: CANDIDATE });
    const [kept, repair] = identities(run);
    expect(run.record['keptCandidate']).toBe(kept);
    expect(run.record['checks']).toContainEqual(expect.objectContaining({
      check: 'shell-constructs', candidate: repair, subject: 'evidence.html', result: 'failed',
    }));
    expect(stopReason(run)).toBe('recipe defect');
    expect((run.record['stop'] as { detail: string }).detail).toContain(repair);
  });

  it('names a foreign file planted at the path of a withheld shell page (x0j4.47)', async () => {
    const run = await runCoached({ recipe: { omitElement: 'caption' }, onLaunch: (request) => {
      const site = join(dirname(dirname(request.directory)), 'site');
      mkdirSync(site, { recursive: true });
      writeFileSync(join(site, 'source.html'), 'foreign');
    } });
    expect(run.record['checks']).toContainEqual(expect.objectContaining({ check: 'shell-constructs', subject: 'source.html', result: 'failed' }));
    expect(stopReason(run)).toBe('recipe defect');
    expect((run.record['stop'] as { detail: string }).detail).toContain('left out of the manifest and the record: source.html');
    expect(readFileSync(join(run.site, 'source.html'), 'utf8')).toBe('foreign');

    // PEX-REQ-052. The candidate records pre-publication bytes. The manifest and files map cover the final pages,
    // including shell additions, with site-relative and output-relative paths respectively. Neither counts the plant.
    const authored = join(run.out, 'candidates', String(run.record['keptCandidate']), 'authored');
    const originals = filesUnder(authored);
    expect(originals).toEqual(Object.keys(CANDIDATE).sort());
    const digests = (root: string, paths: string[]) => paths.map((path) => ({ path, sha256: sha256Hex(readFileSync(join(root, path))) }));
    expect(run.record['candidates']).toMatchObject([{ authored: digests(authored, originals) }]);
    const published = ['disclosure.html', 'evidence.html', 'index.html', ...originals.map((path) => `pages/${path}`), 'shell.css'];
    expect(filesUnder(run.site)).toEqual([...published, 'source.html']);
    const pages = digests(run.site, published);
    const manifest = join(run.out, 'manifest.json');
    expect(readJson(manifest)['pages']).toEqual(pages);
    expect(run.record['files']).toEqual({
      'manifest.json': sha256Hex(readFileSync(manifest)),
      ...Object.fromEntries(pages.map(({ path, sha256 }) => [`site/${path}`, sha256])),
    });
  });

  it('(a) keeps the first when the second scores higher on two dimensions but introduces a failed reference: the trust step', async () => {
    const run = await oneRound(variant(0), assessment({ repairs: 1 }), variant(1), assessment({ scores: { orientation: 4, 'explanation and useful depth': 3 } }));
    const [first, second] = identities(run);
    expect([identities(run).length, run.record['keptCandidate']]).toEqual([2, first]);
    const [only] = rounds(run);
    expect([only!.round, only!.attempt, only!.candidate, only!.comparison!.decidedBy, only!.comparison!.laterKept]).toEqual([1, 'repair-1', second, 'trust', false]);
    expect(only!.comparison!.why).toBe(`the later candidate ${second} has more trust failures of class reference`);
    expect(only!.comparison!.trust!.kept.map((entry) => entry.class)).toEqual([
      'reference', 'link', 'text-equivalent', 'refused-page', 'redaction', 'opening-or-journey', 'statement-kind', 'qualification', 'offline-or-keyboard',
    ]);
    expect(referenceCounts(only!.comparison)).toEqual({ kept: { class: 'reference', found: 0, reported: 0, both: 0 }, later: { class: 'reference', found: 1, reported: 0, both: 0 } });
    expect([loopEnd(run), stopReason(run)]).toEqual(['not-kept', 'plateau']);
    // The published site is the kept candidate's; the second stays staged under candidates/<identity>/site/ (syzygy-x0j4.6.2).
    const page = (...parts: string[]): string => readFileSync(join(run.out, ...parts, 'pages', 'journey.html'), 'utf8');
    expect(page('site')).toBe(page('candidates', first!, 'site'));
    expect(page('site')).not.toBe(page('candidates', second!, 'site'));
    expect((JSON.parse(readFileSync(join(run.out, 'manifest.json'), 'utf8')) as { candidate: unknown }).candidate).toBe(first);
  });

  it('(b) keeps the first when the second is equal on everything: the dimensions step, all equal', async () => {
    const run = await oneRound(variant(0), assessment({ repairs: 1 }), variant(0, 'These notes still add nothing about the subject.'), assessment());
    const [first, second] = identities(run);
    expect([identities(run).length, run.record['keptCandidate']]).toEqual([2, first]);
    const [only] = rounds(run);
    expect([only!.comparison!.decidedBy, only!.comparison!.laterKept, only!.comparison!.why])
      .toEqual(['dimensions', false, `the later candidate ${second} is equal to the kept one on every step, and being newer is no reason`]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['not-kept', 'plateau']);
  });

  it('(c) keeps the second when it is better on one dimension with nothing worse: the dimensions step', async () => {
    const run = await oneRound(variant(0), assessment({ repairs: 1 }), variant(0, 'These notes still add nothing about the subject.'), assessment({ scores: { 'explanation and useful depth': 3 } }));
    const [, second] = identities(run);
    expect(run.record['keptCandidate']).toBe(second);
    const [only] = rounds(run);
    expect([only!.comparison!.decidedBy, only!.comparison!.laterKept, only!.comparison!.why])
      .toEqual(['dimensions', true, `the later candidate ${second} scores higher on explanation and useful depth and lower on none`]);
    // The second's assessment names no repair, so the loop ends there, at Decide.
    expect([loopEnd(run), stopReason(run)]).toEqual(['no-repairs', 'plateau']);
    // The kept second is the published site, and the manifest names it.
    expect(readFileSync(join(run.site, 'pages', 'notes.html'), 'utf8')).toContain('These notes still add nothing about the subject.');
    expect((JSON.parse(readFileSync(join(run.out, 'manifest.json'), 'utf8')) as { candidate: unknown }).candidate).toBe(second);
  });

  it('(d) stops plateau for a kept candidate scored 4 on every dimension with one required relationship missing', async () => {
    const value = wellFormed();
    const fours = Object.fromEntries(Object.keys(value['dimensions'] as object).map((name) => [name, { score: 4 }]));
    const run = await runCoached({
      // Every capture shows a drawing in view, so the visual score rests on one (syzygy-x0j4.33).
      capture: standInCapturer([], (request) => request.targets.map((target) => ({ target, text: standInDrawingLayout(target) }))),
      candidate: variant(0),
      // A score above 0 on visual explanation rests on a capture the coach was handed: the opening's, at desktop width.
      coach: asText({ ...value, scope: { ...ROUTE_SCOPE, captures: ['pages/index.html#pex-opening-1'] }, dimensions: fours, relationships: [{ relationship: 'the script reaches print', disposition: 'missing' }] }),
      repair: variant(0, 'unused'),
    });
    expect(rounds(run)).toEqual([]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['no-repairs', 'plateau']);
    expect((run.record['stop'] as { detail: string }).detail).toContain('a required relationship is not drawn (the script reaches print)');
  });

  it('(e) keeps the second when it removes the first one\'s failed reference and scores one point lower: the trust step', async () => {
    const run = await oneRound(variant(1), assessment({ repairs: 1 }), variant(0), assessment({ scores: { orientation: 2 } }));
    const [, second] = identities(run);
    expect(run.record['keptCandidate']).toBe(second);
    const [only] = rounds(run);
    expect([only!.comparison!.decidedBy, only!.comparison!.laterKept]).toEqual(['trust', true]);
    expect(referenceCounts(only!.comparison)).toEqual({ kept: { class: 'reference', found: 1, reported: 0, both: 0 }, later: { class: 'reference', found: 0, reported: 0, both: 0 } });
    expect([loopEnd(run), stopReason(run)]).toEqual(['no-repairs', 'plateau']);
  });

  it('(f) stops plateau for a kept candidate whose only failed reference is on a page outside the inspected scope', async () => {
    const outside = {
      ...variant(0),
      'notes.html': CANDIDATE['notes.html']!.replace('<p data-pex-framing="">These notes add nothing about the subject.</p>', `<p data-pex-kind="declares" ${BAD_REF}>The script has a ninth line.</p>`),
    };
    const run = await runCoached({ candidate: outside, coach: asText({ ...wellFormed(), scope: ROUTE_SCOPE }) });
    expect(rounds(run)).toEqual([]);
    expect((run.record['assessments'] as { valid: boolean }[]).map((entry) => entry.valid)).toEqual([true]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['no-repairs', 'plateau']);
    expect((run.record['stop'] as { detail: string }).detail).toContain("trust failures are known: 1 found by the capability's checks and 0 reported by the coach");
  });

  it('(g) stops recipe defect after one coach attempt when every coach output is invalid, starting no repair round', async () => {
    const run = await runCoached({ candidate: variant(0), coach: INVALID, repair: variant(1), attempts: { 'coach-2/out/assessment.json': INVALID } });
    expect(run.seen.map((seen) => seen.attempt)).toEqual(['author-1', 'coach-1']);
    expect(rounds(run)).toEqual([]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['kept-unassessed', 'recipe defect']);
  });

  it('(h) stops plateau after two rounds, each candidate kept, with one trust failure remaining', async () => {
    const run = await runCoached({
      candidate: variant(3),
      coach: assessment({ repairs: 3 }),
      attempts: {
        ...Object.fromEntries(Object.entries(variant(2)).map(([name, text]) => [`repair-1/out/${name}`, text])),
        ...Object.fromEntries(Object.entries(variant(1)).map(([name, text]) => [`repair-2/out/${name}`, text])),
        'coach-2/out/assessment.json': assessment({ repairs: 3 }),
        'coach-3/out/assessment.json': assessment({ repairs: 3 }),
      },
    });
    const [, second, third] = identities(run);
    expect(identities(run)).toHaveLength(3);
    expect(run.seen.map((seen) => seen.attempt)).toEqual(['author-1', 'coach-1', 'repair-1', 'coach-2', 'repair-2', 'coach-3']);
    expect(rounds(run).map((entry) => [entry.round, entry.candidate, entry.comparison!.decidedBy, entry.comparison!.laterKept, referenceCounts(entry.comparison)])).toEqual([
      [1, second, 'trust', true, { kept: { class: 'reference', found: 3, reported: 0, both: 0 }, later: { class: 'reference', found: 2, reported: 0, both: 0 } }],
      [2, third, 'trust', true, { kept: { class: 'reference', found: 2, reported: 0, both: 0 }, later: { class: 'reference', found: 1, reported: 0, both: 0 } }],
    ]);
    expect(run.record['keptCandidate']).toBe(third);
    expect([loopEnd(run), stopReason(run)]).toEqual(['rounds-used', 'plateau']);
  });

  it('(i) keeps the first when the second has fewer failed references but an invalid assessment: the assessed step', async () => {
    const run = await oneRound(variant(1), assessment({ repairs: 1 }), variant(0), INVALID);
    const [first, second] = identities(run);
    expect(run.record['keptCandidate']).toBe(first);
    const [only] = rounds(run);
    expect([only!.comparison!.decidedBy, only!.comparison!.laterKept, only!.comparison!.why, only!.comparison!.trust])
      .toEqual(['assessed', false, `the later candidate ${second} has no valid assessment`, null]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['not-kept', 'plateau']);
  });

  it('(j) rejects a higher-scoring repair with an unrun check before comparing trust', async () => {
    const run = await oneRound(variant(0), assessment({ repairs: 1 }), UNLABELLED, assessment({ scores: { orientation: 4 } }));
    const [first, second] = identities(run);
    expect(run.record['assessments']).toMatchObject([{ valid: true }, { valid: true }]);
    expect(rounds(run)).toMatchObject([{ candidate: second, comparison: {
      decidedBy: 'assessed', laterKept: false, trust: null, coverage: null, dimensions: null,
      why: `the later candidate ${second} has a check recorded as not run: text-equivalent on pages/notes.html#pex-figure-1`,
    } }]);
    expect([run.record['keptCandidate'], loopEnd(run), stopReason(run)]).toEqual([first, 'not-kept', 'plateau']);
  });

  it('(k) counts a coach echo with different detail once, leaving a tie', async () => {
    const echo = { class: 'reference', subject: 'pages/journey.html#pex-check-1', detail: 'The script ends before line nine.' };
    // PEX-REQ-040 treats a mention in screened prose as text. It cannot break the tie.
    const why = 'The coach notes an average 3.2, total 16 of 24.';
    const dimensions = { ...(wellFormed()['dimensions'] as object), orientation: { score: 3, why } };
    const run = await oneRound(variant(1), assessment({ repairs: 1 }), variant(1, 'Still a note.'), assessment({ extra: { dimensions, trustFailures: [echo] } }));
    expect(run.record['assessments']).toMatchObject([{ valid: true }, {
      valid: true, dimensions: expect.arrayContaining([{ dimension: 'orientation', score: 3, why }]),
    }]);
    const comparison = rounds(run)[0]!.comparison;
    expect(referenceCounts(comparison)).toEqual({
      kept: { class: 'reference', found: 1, reported: 0, both: 0 },
      later: { class: 'reference', found: 1, reported: 1, both: 1 },
    });
    expect(comparison).toMatchObject({ decidedBy: 'dimensions', laterKept: false });
    expect([run.record['keptCandidate'], stopReason(run)]).toEqual([identities(run)[0], 'plateau']);
  });

  it('gives a clean repair a distinct identity and keeps it on step 2 (trust) when it removes a file whose name was withheld', async () => {
    // Synthetic secret-matching filename (AC-8): intake withholds the file by name and drops it from candidates/author-1/,
    // leaving the same kept files as repair-1's clean output. Without withheld metadata in candidateIdentity, repair-1 would
    // collide with author-1, skip coach-2 and be discarded as unchanged.
    const syntheticName = `${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`;
    const withSecretName = { ...variant(0), [syntheticName]: '<p>synthetic secret-named file</p>\n' };
    const run = await oneRound(withSecretName, assessment({ repairs: 1 }), variant(0), assessment());
    const [first, second] = identities(run);
    expect(run.seen.map((seen) => seen.attempt)).toEqual(['author-1', 'coach-1', 'repair-1', 'coach-2']);
    expect(identities(run)).toHaveLength(2);
    expect(second).not.toBe(first);
    expect(run.record['keptCandidate']).toBe(second);
    const [only] = rounds(run);
    expect([only!.round, only!.attempt, only!.candidate, only!.comparison!.decidedBy, only!.comparison!.laterKept]).toEqual([1, 'repair-1', second, 'trust', true]);
    expect(only!.comparison!.why).toBe(`the later candidate ${second} has fewer trust failures of class redaction and no more of any`);
    expect({
      kept: only!.comparison!.trust!.kept.find((entry) => entry.class === 'redaction'),
      later: only!.comparison!.trust!.later.find((entry) => entry.class === 'redaction'),
    }).toEqual({
      kept: { class: 'redaction', found: 1, reported: 0, both: 0 },
      later: { class: 'redaction', found: 0, reported: 0, both: 0 },
    });
    expect([loopEnd(run), stopReason(run)]).toEqual(['no-repairs', 'plateau']);
    const marker = '[withheld: this content matched the secret-detection policy]';
    expect(readFileSync(join(run.out, 'candidates', first!, 'site', 'index.html'), 'utf8')).toContain(marker);
    expect(readFileSync(join(run.out, 'site', 'index.html'), 'utf8')).not.toContain(marker);
    expect(readFileSync(join(run.out, 'run-record.json'), 'utf8')).not.toContain(syntheticName);
  });
});

describe('PEX-REQ-051: a round whose repair attempt yields no candidate is a round whose candidate is not kept', () => {
  it('ends the loop at that round, the first candidate kept', async () => {
    const run = await runCoached({ candidate: variant(0), coach: assessment({ repairs: 1 }), repair: null });
    const [first] = identities(run);
    expect(identities(run)).toHaveLength(1);
    expect(run.record['keptCandidate']).toBe(first);
    expect(rounds(run)).toEqual([{
      round: 1, from: first, repairs: 1, escalation: null, attempt: 'repair-1',
      candidate: { unknown: 'the repair attempt of round 1 ended tool-error, so its result is no candidate' }, comparison: null,
    }]);
    expect([loopEnd(run), stopReason(run)]).toEqual(['not-kept', 'plateau']);
  });
});
