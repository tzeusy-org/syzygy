// Inputs for the scorecard conformance tests (PEX-REQ-040 to 042, syzygy-x0j4.5.1). Fixtures supply inputs only; every expected
// value is a literal in the test that states it (`tasks.md`, AC-2).
//
// - A fixture candidate of three pages is handed to the command as a recorded author result, and a stand-in coach's output as a
//   recorded `coach/out/assessment.json` (`--stand-in <dir>`), in place of sessions (`design.md`, "The sessions": stand-in mode).
// - Each stand-in coach output is the checker's, written as text before the run, with its expected verdict in the test.
// - The recipe holds the shipped closed list and settings of the checker's own, naming the six dimensions.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { dependencies, readJson, runExplain, scratchWithFiles, scratchWithSubject, standInPolicy, writeDeclaration } from './fixtures.testkit.js';
import { openRunRecord, type RunRecord } from '@syzygy/polaris-explanation';
import { SHIPPED_CONSTRUCTS, page, type FixtureSubject, type PublishedRun } from './publication-fixtures.testkit.js';

/** The checker's six dimension names, in its settings' order. */
export const DIMENSION_NAMES = [
  'orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use',
] as const;

/** A recipe that can publish and judge an assessment: an author instruction, the shipped closed list and the checker's settings. */
export function writeAssessingRecipe(scratch: string, repairsPerRound = 3): string {
  const directory = join(scratch, 'recipe');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'author.md'), 'fixture author instructions\n');
  copyFileSync(SHIPPED_CONSTRUCTS, join(directory, 'constructs.json'));
  const settings = {
    format: 'polaris-explanation/settings/1',
    dimensions: DIMENSION_NAMES,
    bounds: { repairRounds: 2, repairsPerRound, escalations: 1 },
    ceilings: { measure: 'output-tokens', steps: { author: 1000, repair: 500, coach: 100, escalation: 100 } },
    captures: 3,
    sessions: {
      author: { wallClockSeconds: 60, maxTurns: 5 }, repair: { wallClockSeconds: 60, maxTurns: 5 },
      coach: { wallClockSeconds: 60, maxTurns: 5 }, escalation: { wallClockSeconds: 60, maxTurns: 5 },
    },
  };
  writeFileSync(join(directory, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);
  return directory;
}

/** The fixture candidate: an opening, a journey and a page of notes, each statement referenced to the fixture subject. The
 * opening and the journey pass their checks (PEX-REQ-030, PEX-REQ-031; the journey's input, steps, outcome and fixed form since
 * syzygy-x0j4.6.1), so a stop decided on this candidate turns on the assessment alone. It holds no figure. */
export const CANDIDATE: Readonly<Record<string, string>> = {
  'index.html': page('The fixture', [
    '<main>',
    '<section data-pex-opening="">',
    '<h1 data-pex-framing="">What the fixture is for</h1>',
    '<p data-pex-kind="declares" data-pex-ref="README.md#L1">It calls itself a fixture subject.</p>',
    '<p data-pex-framing="">Read <a href="journey.html#run">one run</a> next.</p>',
    '</section>',
    '</main>',
  ].join('\n')),
  'journey.html': page('One run', [
    '<main>',
    '<section id="run" data-pex-journey="">',
    '<h1 data-pex-framing="">One run</h1>',
    '<p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/main.py#L1">The script is run as it stands.</p>',
    '<ol data-pex-framing="">',
    '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It calls print.</li>',
    '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It prints one line.</li>',
    '</ol>',
    '<p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="src/main.py#L1">One line is printed, and the script ends.</p>',
    '</section>',
    '<p data-pex-framing="">The author identified no branch or limit of this journey.</p>',
    '</main>',
  ].join('\n')),
  'notes.html': page('Notes', [
    '<main>',
    '<h1 data-pex-framing="">Notes</h1>',
    '<p data-pex-framing="">These notes add nothing about the subject.</p>',
    '</main>',
  ].join('\n')),
};

// The case 0.2.7 names: a figure whose drawing has no label a parser reads as text (PEX-REQ-012), on a candidate whose one
// assessment is valid, so the stop turns on the check alone.
export const UNLABELLED = {
  ...CANDIDATE,
  'notes.html': CANDIDATE['notes.html']!.replace('</main>', [
    '<figure data-pex-figure="" data-pex-kind="implementation">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="20" height="20" data-pex-ref="src/main.py#L1"></rect></svg>',
    '<div data-pex-text-equivalent=""><p>One box: the script.</p></div>',
    '</figure>',
    '</main>',
  ].join('\n')),
};

/** Runs the command on the fixture subject (or `options.subject`, every file admitted but `secrets/planted.env`) with
 * `CANDIDATE` as the stand-in author's result and `coach`, when given, as the stand-in coach's `out/assessment.json`. With `coach`
 * null the stand-in holds a `coach/` directory with an empty `out/`. */
export async function runAssessed(
  coach: string | Uint8Array | null | undefined,
  options: { readonly repairsPerRound?: number; readonly candidate?: Readonly<Record<string, string>>; readonly subject?: FixtureSubject } = {},
): Promise<PublishedRun> {
  const { scratch, subject } = options.subject === undefined ? scratchWithSubject() : scratchWithFiles(options.subject.first, options.subject.later);
  const out = join(scratch, 'out');
  const recipe = writeAssessingRecipe(scratch, options.repairsPerRound);
  const standIn = join(scratch, 'stand-in');
  for (const [name, text] of Object.entries(options.candidate ?? CANDIDATE)) {
    const file = join(standIn, 'author', 'out', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  if (coach !== undefined) {
    mkdirSync(join(standIn, 'coach', 'out'), { recursive: true });
    if (coach !== null) writeFileSync(join(standIn, 'coach', 'out', 'assessment.json'), coach);
  }
  const args = ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', recipe, '--stand-in', standIn];
  const decide = (path: string): unknown => (path === 'secrets/planted.env' ? { admit: false, class: 'excluded-artifact' } : { admit: true });
  const result = await runExplain(args, dependencies(standInPolicy('pex-fixture-policy-1', decide)));
  return { result, out, site: join(out, 'site'), recipe, record: readJson(join(out, 'run-record.json')), subject };
}

/** A well-formed stand-in assessment of the fixture candidate, as an object the test may change before writing it. */
export function wellFormed(): Record<string, unknown> {
  return {
    format: 'polaris-explanation/assessment/1',
    scope: { pages: ['pages/index.html', 'pages/journey.html', 'pages/notes.html'], captures: [] },
    dimensions: {
      orientation: { score: 3, why: 'the opening says what the fixture is for' },
      'explanation and useful depth': { score: 2 },
      'information structure': { score: 3 },
      'navigation and evidence access': { score: 4 },
      'visual explanation': { score: null, reason: 'not-applicable', why: 'one print call has no relationship a figure explains better' },
      'accessible use': { score: null, reason: 'unobserved', why: 'no keyboard pass was made' },
    },
    relationships: [],
    trustFailures: [],
    repairs: [],
    question: null,
  };
}

/** One complete repair of seven parts, numbered `n`, as a coach names it. */
export const fixtureRepair = (n: number): Record<string, string> => ({
  task: `reader task ${n}: how one input becomes an outcome`,
  where: 'pages/journey.html#run',
  criterion: `criterion ${n}: each step names what it reads`,
  evidence: `evidence ${n}: the step says only that it prints`,
  consequence: `consequence ${n}: a reader cannot tell what is printed`,
  change: `change ${n}: name the printed text and cite its line`,
  check: `check ${n}: the step quotes src/main.py line 1`,
});

export const asText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Settings as the core reads them, for the tests that take an assessment in directly over a record of several candidates. */
export const SETTINGS = {
  format: 'polaris-explanation/settings/1',
  dimensions: DIMENSION_NAMES,
  bounds: { repairRounds: 2, repairsPerRound: 3, escalations: 1 },
  ceilings: { measure: 'output-tokens', steps: { author: 1000, repair: 500, coach: 100, escalation: 100 } },
  captures: 3,
  sessions: {
    author: { wallClockSeconds: 60, maxTurns: 5 }, repair: { wallClockSeconds: 60, maxTurns: 5 },
    coach: { wallClockSeconds: 60, maxTurns: 5 }, escalation: { wallClockSeconds: 60, maxTurns: 5 },
  },
} as const;

/** A run record holding the candidates named, each published and unassessed: the state a repair round leaves (the loop that
 * makes a second candidate in one run arrives with task 3; `tasks.md`). Built from the core's opening record as input. */
export function recordWithCandidates(identities: readonly string[]): RunRecord {
  const opened = openRunRecord({
    started: '2026-12-08T00:00:00.000Z',
    clone: '/fixture/clone',
    revision: 'HEAD',
    configuration: { output: '/fixture/out', declaration: '/fixture/declaration.json', budget: { limit: 1000, measure: 'output-tokens' }, recipe: '/fixture/recipe', standIn: '/fixture/stand-in', authorReadsUnscreenedClone: false },
  });
  return {
    ...opened,
    candidates: identities.map((identity) => ({
      renderedVisibility: { unknown: 'fixture' },
      identity,
      origin: 'stand-in',
      provider: { unknown: 'a stand-in' },
      authored: [],
      refused: [],
      evidenceReferences: [],
      route: [],
      trustFailures: [],
      dimensions: DIMENSION_NAMES.map((dimension) => ({ dimension, score: null, reason: 'unobserved', why: 'no assessment of this candidate is recorded' })),
    })),
  };
}
