// PEX-REQ-031 — The site gives one representative journey, with its branches and limits. A checker publishes fixture candidates:
// a journey of three steps and one limit, on a page the opening links to; an Unknown with its reason in the journey's place; a
// site with neither; and, for the falsifier, a journey of one step, a journey with a step marked framing, a journey with no branch
// or limit after it and no fixed form, a journey whose limit is marked framing (0.2.5, #1230 S1: a branch or limit carries a
// kind), and a journey on a page the opening does not link to.
//
// Oracle: in the first site exactly one section is identified as the journey; it names an input and an outcome, holds at least
// two ordered steps each carrying a kind, is followed by a limit block, and is reachable from the opening. The second passes
// with its Unknown and reason. The third, and each falsifier case, is recorded as a failed journey check, marked at the journey
// (or, with no journey, in the contents page's route section), and is a trust failure of class opening-or-journey. The journey's
// structure and the opening's link are read from the published files by the checker's parser (`readHtml`).
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';

const SUBJECT = {
  first: {
    'README.md': 'A tool that sends one message.\nRun it with a message.\n',
    'src/app.py': 'message = read()\nchecked = check(message)\nsend(checked)\nprint("sent")\nif timeout: raise\n',
  },
  later: { 'README.md': 'Rewritten.\n' },
  withhold: [],
};

/** The entry page: an opening that links to the journey's page, unless `linked` is false. */
const entry = (linked = true): string => page('What it is for', [
  '<main>',
  '<section data-pex-opening="">',
  '<h1 data-pex-framing="">What it is for</h1>',
  '<p data-pex-kind="declares" data-pex-ref="README.md#L1">It sends one message.</p>',
  linked ? '<p data-pex-framing="">Read <a href="journey.html#run">one run</a> next.</p>' : '<p data-pex-framing="">That is all.</p>',
  '</section>',
  '</main>',
].join('\n'));

const STEP_1 = '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="src/app.py#L2">The message is checked.</li>';
const STEP_2 = '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="src/app.py#L3">The checked message is sent.</li>';
const STEP_3 = '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="src/app.py#L4">The tool reports it sent.</li>';
const FRAMING_STEP = '<li data-pex-step="" data-pex-framing="">Then it moves on.</li>';
const LIMIT = '<p id="limit" data-pex-kind="implementation" data-pex-limit="" data-pex-ref="src/app.py#L5">A timeout ends the run with an error.</p>';

/** The journey's page: an input, the steps, an outcome, then `after`. */
const journey = (steps: readonly string[], after: string): string => page('One run', [
  '<main>',
  '<section id="run" data-pex-journey="">',
  '<h1 data-pex-framing="">One run</h1>',
  '<p id="input" data-pex-kind="declares" data-pex-input="" data-pex-ref="README.md#L2">A message given on the command line.</p>',
  '<ol data-pex-framing="">',
  ...steps,
  '</ol>',
  '<p id="outcome" data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="src/app.py#L4">The tool prints that it sent the message.</p>',
  '</section>',
  after,
  '</main>',
].join('\n'));

const THREE = { 'index.html': entry(), 'journey.html': journey([STEP_1, STEP_2, STEP_3], LIMIT) };
const UNKNOWN = {
  'index.html': entry(),
  'journey.html': page('One run', [
    '<main>',
    '<section id="run" data-pex-journey="">',
    '<p data-pex-kind="unknown">No run from an input to an outcome is given: <span data-pex-reason="">no admitted file shows how the tool is started</span>.</p>',
    '</section>',
    '</main>',
  ].join('\n')),
};
const NEITHER = {
  'index.html': entry(),
  'journey.html': page('One run', ['<main>', '<p id="run" data-pex-kind="implementation" data-pex-ref="src/app.py#L3">It sends a message.</p>', '</main>'].join('\n')),
};
const ONE_STEP = { 'index.html': entry(), 'journey.html': journey([STEP_2], LIMIT) };
const FRAMED = { 'index.html': entry(), 'journey.html': journey([STEP_1, FRAMING_STEP], LIMIT) };
const NO_LIMIT = { 'index.html': entry(), 'journey.html': journey([STEP_1, STEP_2], '<p data-pex-framing="">That is one run.</p>') };
const FRAMED_LIMIT = { 'index.html': entry(), 'journey.html': journey([STEP_1, STEP_2], '<p data-pex-framing="" data-pex-limit="">A timeout ends the run with an error.</p>') };
const UNLINKED = { 'index.html': entry(false), 'journey.html': journey([STEP_1, STEP_2], LIMIT) };

const checksOf = (run: PublishedRun): unknown[][] => (run.record['checks'] as Record<string, unknown>[])
  .filter((check) => check['check'] === 'journey')
  .map((check) => [check['subject'], check['result'], check['detail']]);
const failuresOf = (run: PublishedRun): unknown[][] => ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[])
  .filter((failure) => failure['class'] === 'opening-or-journey' && failure['foundBy'] === 'check:journey')
  .map((failure) => [failure['foundBy'], failure['subject'], failure['detail']]);
const pageTree = (run: PublishedRun, path: string): CheckerElement => readHtml(readText(join(run.site, path)));
const marked = (root: CheckerElement, name: string): CheckerElement[] => [...walk(root)].filter((element) => element.attributes[name] !== undefined);
const journeyMarks = (root: CheckerElement): CheckerElement[] =>
  [...walk(root)].filter((element) => element.attributes['data-pex-shell'] === 'failed-check' && element.attributes['data-pex-check'] === 'journey');

/** A failed journey check: recorded, a trust failure, and marked inside the published journey section. */
async function failsAtJourney(files: Readonly<Record<string, string>>, detail: string): Promise<void> {
  const run = await runWithCandidate(files, { subject: SUBJECT });
  expect(checksOf(run)).toEqual([['pages/journey.html#pex-check-1', 'failed', detail]]);
  expect(failuresOf(run)).toEqual([['check:journey', 'pages/journey.html#pex-check-1', detail]]);
  const section = marked(pageTree(run, 'pages/journey.html'), 'data-pex-journey')[0]!;
  expect(journeyMarks(section).map((mark) => [mark.attributes['id'], textUnder(mark)])).toEqual([['pex-check-1', `Check failed: ${detail}.`]]);
}

describe('PEX-REQ-031: the site gives one representative journey, with its branches and limits', () => {
  it('passes a journey of three steps with a limit after it, reachable from the opening, and the checker reads the same structure', async () => {
    const run = await runWithCandidate(THREE, { subject: SUBJECT });
    expect(checksOf(run)).toEqual([
      ['pages/journey.html#pex-journey-1', 'passed', 'the journey names its input and its outcome, holds 3 steps each of a kind, and is followed by a branch or limit'],
    ]);
    expect(failuresOf(run)).toEqual([]);
    // The checker's own reading of the published pages.
    const tree = pageTree(run, 'pages/journey.html');
    const journeys = marked(tree, 'data-pex-journey');
    expect(journeys.length).toBe(1);
    const inside = [...walk(journeys[0]!)];
    const input = inside.filter((element) => element.attributes['data-pex-input'] !== undefined);
    const steps = inside.filter((element) => element.attributes['data-pex-step'] !== undefined);
    const outcome = inside.filter((element) => element.attributes['data-pex-outcome'] !== undefined);
    expect([input.length, steps.length, outcome.length]).toEqual([1, 3, 1]);
    expect(steps.map((step) => step.attributes['data-pex-kind'])).toEqual(['implementation', 'implementation', 'implementation']);
    const order = [...walk(tree)];
    expect(order.indexOf(input[0]!)).toBeLessThan(order.indexOf(steps[0]!));
    expect(order.indexOf(steps[2]!)).toBeLessThan(order.indexOf(outcome[0]!));
    const limits = marked(tree, 'data-pex-limit');
    expect(limits.map((limit) => limit.attributes['id'])).toEqual(['limit']);
    expect(order.indexOf(outcome[0]!)).toBeLessThan(order.indexOf(limits[0]!));
    expect(journeyMarks(tree)).toEqual([]);
    // Reachable: the opening's page links to the journey's page.
    const opening = marked(pageTree(run, 'pages/index.html'), 'data-pex-opening')[0]!;
    expect([...walk(opening)].filter((element) => element.tag === 'a').map((link) => link.attributes['href'])).toContain('journey.html#run');
  });

  it('passes an Unknown with its reason in the journey\'s place', async () => {
    const run = await runWithCandidate(UNKNOWN, { subject: SUBJECT });
    expect(checksOf(run)).toEqual([['pages/journey.html#pex-journey-1', 'passed', 'no journey is given: an Unknown with its reason stands in its place']]);
    expect(failuresOf(run)).toEqual([]);
  });

  it('fails a site with neither a journey nor an Unknown in its place, marked in the contents page\'s route section (falsifier)', async () => {
    const bodyOnly = THREE['journey.html'].replace(' data-pex-journey=""', '').replace('<body>', '<body data-pex-journey="">');
    const bodyRun = await runWithCandidate({ ...THREE, 'journey.html': bodyOnly }, { subject: SUBJECT });
    expect(checksOf(bodyRun)[0]?.slice(0, 2)).toEqual(['index.html#pex-check-journey', 'failed']);
    const run = await runWithCandidate(NEITHER, { subject: SUBJECT });
    const detail = 'the site marks no journey, and no Unknown stands in its place: no element carries data-pex-journey';
    expect(checksOf(run)).toEqual([['index.html#pex-check-journey', 'failed', detail]]);
    expect(failuresOf(run)).toEqual([['check:journey', 'index.html#pex-check-journey', detail]]);
    const contents = pageTree(run, 'index.html');
    const route = [...walk(contents)].find((element) => element.tag === 'nav' && element.attributes['data-pex-shell'] === 'route')!;
    expect(journeyMarks(route).map((mark) => [mark.attributes['id'], textUnder(mark)])).toEqual([['pex-check-journey', `Check failed: ${detail}.`]]);
  });

  it('fails a journey of one step', async () => {
    await failsAtJourney(ONE_STEP, 'the journey holds one step between its input and its outcome, where it needs two or more');
  });

  it('fails a journey with a step marked framing: each step carries a kind', async () => {
    await failsAtJourney(FRAMED, 'a step carries no kind of statement: each step is a block of a kind, never framing');
  });

  it('fails a journey with no branch or limit after it and no fixed form (falsifier)', async () => {
    await failsAtJourney(NO_LIMIT, 'no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
  });

  it('fails a journey whose limit is marked framing: a branch or limit carries a kind (falsifier)', async () => {
    await failsAtJourney(FRAMED_LIMIT, 'no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
  });

  it('fails a journey on a page the opening\'s page does not link to (falsifier)', async () => {
    await failsAtJourney(UNLINKED, 'the journey\'s page pages/journey.html is neither the opening\'s page nor linked from it');
  });
});
