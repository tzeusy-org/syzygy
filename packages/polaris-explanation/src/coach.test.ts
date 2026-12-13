// The coach's packet and the escalation in the core (syzygy-x0j4.5.2): which views are captured, how the recipe names the
// design profile, what the packet's JSON files say, at most one escalation, and the answer handed beside the repairs. Every
// expected value is a literal; the inputs are built here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { repairHandOver, type AssessmentRecord, type RelationshipDisposition } from './assessment.js';
import {
  captureTargets,
  capturesList,
  coachChecks,
  earlierRelationships,
  escalationOwed,
  holdsDrawing,
  readProfileReference,
  recordEscalation,
  viewName,
  type EscalationRecord,
} from './coach.js';
import type { CheckResult, RouteStop } from './publication.js';
import { openRunRecord, type RunRecord } from './run-record.js';

const ROUTE: RouteStop[] = [
  { kind: 'opening', href: 'pages/index.html#pex-opening-1', label: 'Opening' },
  { kind: 'evidence', href: 'evidence.html#pex-ref-1', label: 'Evidence' },
  { kind: 'journey', href: 'pages/journey.html#pex-journey-1', label: 'Journey' },
  { kind: 'figure', href: 'pages/journey.html#pex-figure-1', label: 'Figure one' },
  { kind: 'text-equivalent', href: 'pages/flow.html#pex-text-2', label: 'Figure two (text equivalent)' },
  { kind: 'journey', href: 'pages/journey.html#pex-journey-2', label: 'Journey, step two' },
];

describe('holdsDrawing: a layout capture holds a figure\'s drawing in view when an svg element stands within a marked figure (syzygy-x0j4.33; #1236 N1)', () => {
  const capture = (elements: unknown, format = 'polaris-explanation/layout-capture/1'): string => `${JSON.stringify({ format, view: 'pages/journey.html#pex-figure-1', elements })}\n`;
  const INK = { fontSize: '16px', color: 'rgb(0, 0, 0)' };
  const FIGURE = { element: 'figure', markedFigure: true, depth: 2, box: [0, 0, 400, 300], ...INK };
  const UNMARKED = { element: 'figure', id: 'flow', depth: 2, box: [0, 0, 400, 300], ...INK };
  const SVG = { element: 'svg', depth: 4, box: [8, 8, 160, 80], ...INK, fill: 'rgb(0, 0, 0)' };
  const TEXT = { text: 'One box labelled start.', depth: 5, box: [8, 100, 200, 20], ...INK };
  const BODY = { element: 'body', depth: 0, box: [0, 0, 1280, 2000], ...INK };
  it.each([
    ['an svg element within a marked figure', capture([BODY, FIGURE, SVG, TEXT]), true],
    ['an svg within a marked figure, its box past the figure\'s by the pixel the capture rounds to', capture([FIGURE, { ...SVG, box: [-1, -1, 402, 302] }]), true],
    ['an svg with no marked figure: on the opening, say', capture([BODY, TEXT, SVG]), false],
    ['an svg within a figure that is not marked', capture([UNMARKED, SVG]), false],
    ['an svg after the marked figure, no deeper than it', capture([FIGURE, { ...SVG, depth: 2 }]), false],
    ['an svg after an entry as shallow as the figure: no longer within it', capture([FIGURE, { ...TEXT, depth: 2 }, SVG]), false],
    ['an svg deeper than the figure, its box outside the figure\'s', capture([FIGURE, { ...SVG, box: [8, 310, 160, 80] }]), false],
    ['an svg before the marked figure', capture([SVG, FIGURE]), false],
    ['a marked figure with no drawing', capture([FIGURE, TEXT]), false],
    ['an svg shape but no svg element', capture([FIGURE, { ...SVG, element: 'rect' }]), false],
    ['a run of text that reads svg', capture([FIGURE, { ...TEXT, text: 'svg' }]), false],
    ['another format', capture([FIGURE, SVG], 'polaris-explanation/other/1'), false],
    ['elements that are not a list', capture({ 0: FIGURE, 1: SVG }), false],
    ['text that is not JSON', 'svg', false],
    ['a withheld marker', '[withheld: it matched the secret-detection policy]\n', false],
  ])('%s', (_name, text, expected) => {
    expect(holdsDrawing(text)).toBe(expected);
  });
});

const views = (route: readonly RouteStop[], count: number): string[] => captureTargets(route, count).map((target) => `${viewName(target)} ${target.viewport}`);

describe('captureTargets: the route\'s figure stops first, then the opening at both viewports (A-453)', () => {
  it('orders the views and stops at the count; a journey stop is not captured', () => {
    expect(views(ROUTE, 6)).toEqual([
      'pages/journey.html#pex-figure-1 desktop',
      'pages/flow.html#pex-figure-2 desktop',
      'pages/index.html#pex-opening-1 desktop',
      'pages/index.html#pex-opening-1 narrow',
    ]);
    expect(views(ROUTE, 3)).toEqual(['pages/journey.html#pex-figure-1 desktop', 'pages/flow.html#pex-figure-2 desktop', 'pages/index.html#pex-opening-1 desktop']);
    expect(views(ROUTE, 1)).toEqual(['pages/journey.html#pex-figure-1 desktop']);
    expect(views(ROUTE, 0)).toEqual([]);
  });

  it('captures a figure with a text equivalent at the figure\'s own anchor, where its drawing is, not at the text below it (syzygy-x0j4.34)', () => {
    expect(captureTargets([{ kind: 'text-equivalent', href: 'pages/flow.html#pex-text-12', label: 'Figure twelve (text equivalent)' }], 1))
      .toEqual([{ page: 'pages/flow.html', fragment: 'pex-figure-12', viewport: 'desktop' }]);
    // A figure stop, and any stop not shaped as the shell's text-equivalent anchor, is captured where it points.
    expect(captureTargets([
      { kind: 'figure', href: 'pages/a.html#pex-figure-3', label: 'Figure three (no text equivalent: check failed)' },
      { kind: 'text-equivalent', href: 'pages/a.html#pex-text-4b', label: 'not the shell\'s anchor' },
    ], 2)).toEqual([
      { page: 'pages/a.html', fragment: 'pex-figure-3', viewport: 'desktop' },
      { page: 'pages/a.html', fragment: 'pex-text-4b', viewport: 'desktop' },
    ]);
  });

  it('names each view once, splits a page from its fragment, and asks for nothing on a route with no figure or opening', () => {
    const repeated: RouteStop[] = [{ kind: 'figure', href: 'pages/a.html', label: 'a' }, { kind: 'figure', href: 'pages/a.html', label: 'a again' }];
    expect(captureTargets(repeated, 3)).toEqual([{ page: 'pages/a.html', fragment: null, viewport: 'desktop' }]);
    expect(captureTargets([
      { kind: 'evidence', href: 'evidence.html#pex-ref-1', label: 'Evidence' }, { kind: 'journey', href: 'pages/a.html#s', label: 'Step' },
    ], 3)).toEqual([]);
  });
});

describe('readProfileReference: the recipe names the profile by version, one file name and its digest', () => {
  const digest = 'a'.repeat(64);
  it('reads a well-formed reference', () => {
    expect(readProfileReference(JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 1, file: 'DESIGN-PROFILE.md', sha256: digest })))
      .toEqual({ version: 1, file: 'DESIGN-PROFILE.md', sha256: digest });
  });

  it.each([
    [undefined, 'the recipe holds no profile.json'],
    ['{', 'profile.json is not JSON'],
    [JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 1, file: 'P.md', sha256: digest, extra: 1 }), 'profile.json must hold exactly format, version, file and sha256'],
    [JSON.stringify({ format: 'other/1', version: 1, file: 'P.md', sha256: digest }), 'profile.json is not format polaris-explanation/profile-reference/1'],
    [JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 0, file: 'P.md', sha256: digest }), 'profile.json version must be a whole number of at least 1'],
    [JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 1, file: 'docs/P.md', sha256: digest }), 'profile.json file must be one Markdown file name, with no directory'],
    [JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 1, file: '.P.md', sha256: digest }), 'profile.json file must be one Markdown file name, with no directory'],
    [JSON.stringify({ format: 'polaris-explanation/profile-reference/1', version: 1, file: 'P.md', sha256: 'A'.repeat(64) }), 'profile.json sha256 must be 64 lowercase hexadecimal digits'],
  ])('refuses %j: %s', (text, fault) => {
    expect(readProfileReference(text)).toEqual({ fault });
  });
});

describe('capturesList', () => {
  it('lists each view with its viewport and its file or why it has none; or why none was made', () => {
    expect(capturesList([
      { target: { page: 'pages/a.html', fragment: 'f', viewport: 'narrow' }, file: 'captures/1.json' },
      { target: { page: 'pages/b.html', fragment: null, viewport: 'desktop' }, unknown: 'the page did not open' },
    ])).toBe([
      '[', '  {', '    "view": "pages/a.html#f",', '    "viewport": {', '      "name": "narrow",', '      "width": 390,', '      "height": 844', '    },',
      '    "file": "captures/1.json"', '  },', '  {', '    "view": "pages/b.html",', '    "viewport": {', '      "name": "desktop",', '      "width": 1280,',
      '      "height": 800', '    },', '    "unknown": "the page did not open"', '  }', ']', '',
    ].join('\n'));
    expect(capturesList({ unknown: 'no browser' })).toBe('{\n  "unknown": "no browser"\n}\n');
  });
});

function recordOf(assessments: readonly AssessmentRecord[], escalations: readonly EscalationRecord[] = []): RunRecord {
  const opened = openRunRecord({
    started: '2026-12-08T00:00:00.000Z',
    clone: '/fixture/clone',
    revision: 'HEAD',
    configuration: { output: '/fixture/out', declaration: '/fixture/declaration.json', budget: { limit: 1000, measure: 'output-tokens' }, recipe: '/fixture/recipe', standIn: null, authorReadsUnscreenedClone: false },
  });
  return {
    ...opened,
    candidates: ['c-1', 'c-2'].map((identity) => ({
      renderedVisibility: { unknown: 'fixture' },
      identity, origin: 'stand-in', provider: { unknown: 'a stand-in' }, authored: [], refused: [], evidenceReferences: [], route: [], trustFailures: [], dimensions: [],
    })),
    assessments,
    escalations,
  };
}

const valid = (candidate: string, question: string | null, relationships: readonly RelationshipDisposition[] = []): AssessmentRecord => ({
  candidate, attempt: `coach-${candidate}`, origin: 'session', sha256: 'b'.repeat(64), valid: true,
  scope: { pages: ['pages/index.html'], captures: [] }, dimensions: [], relationships, trustFailures: [],
  repairs: [{ task: '1', where: 'pages/index.html', criterion: 'c', evidence: 'e', consequence: 'q', change: 'g', check: 'k' }], question,
});
const invalid = (candidate: string): AssessmentRecord => ({
  candidate, attempt: `coach-${candidate}`, origin: 'session', sha256: 'c'.repeat(64), valid: false, reasons: ['its format is not polaris-explanation/assessment/1'],
  scope: { unknown: 'not read' }, dimensions: [],
});

describe('earlierRelationships: the lists of the run\'s earlier valid assessments, or Unknown until one exists', () => {
  it('is Unknown with no valid assessment, and lists each valid one by its candidate', () => {
    expect(earlierRelationships(recordOf([invalid('c-1')]))).toBe('{\n  "unknown": "no valid assessment is recorded in this run yet, so the run lists no required relationship"\n}\n');
    const listed = earlierRelationships(recordOf([
      valid('c-1', null, [{ relationship: 'parse feeds run', disposition: 'missing' }]),
      invalid('c-2'),
    ]));
    expect(JSON.parse(listed)).toEqual([{ candidate: 'c-1', relationships: [{ relationship: 'parse feeds run', disposition: 'missing' }] }]);
  });
});

describe('PEX-REQ-050: a run escalates at most once, for one named question of a valid assessment', () => {
  const answered: EscalationRecord = { candidate: 'c-1', attempt: 'escalation-1', question: 'Q?', answer: { file: 'candidates/escalation-1/answer.md', sha256: 'd'.repeat(64) } };

  it('owes an escalation only for a valid assessment that asks, while the settings allow one and none has been made', () => {
    expect(escalationOwed(recordOf([valid('c-1', 'Q?')]), 'c-1', 1)).toBe('Q?');
    expect(escalationOwed(recordOf([valid('c-1', null)]), 'c-1', 1)).toBeUndefined();
    expect(escalationOwed(recordOf([invalid('c-1')]), 'c-1', 1)).toBeUndefined();
    expect(escalationOwed(recordOf([valid('c-1', 'Q?')]), 'c-1', 0)).toBeUndefined();
    expect(escalationOwed(recordOf([valid('c-1', 'Q?')]), 'c-2', 1)).toBeUndefined();
    // A second candidate's assessment that asks again, after the run's one escalation, is owed none, whatever the settings say.
    expect(escalationOwed(recordOf([valid('c-1', 'Q?'), valid('c-2', 'Q2?')], [answered]), 'c-2', 1)).toBeUndefined();
    expect(escalationOwed(recordOf([valid('c-1', 'Q?'), valid('c-2', 'Q2?')], [answered]), 'c-2', 5)).toBeUndefined();
  });

  it('records the one escalation and refuses a second', () => {
    const once = recordEscalation(recordOf([valid('c-1', 'Q?')]), answered);
    expect('record' in once && once.record.escalations).toEqual([answered]);
    expect(recordEscalation(recordOf([valid('c-1', 'Q?')], [answered]), { ...answered, candidate: 'c-2' }))
      .toEqual({ fault: 'the run has escalated once already, and escalates at most once' });
  });

  it('hands the question and the kept answer to the author beside the repairs, or the answer as Unknown with why', () => {
    const record = recordOf([valid('c-1', 'Q?')], [answered]);
    expect(repairHandOver(record, 'c-1', 'Once per run.\n')?.escalation).toEqual({ question: 'Q?', answer: 'Once per run.\n' });
    expect(repairHandOver(record, 'c-1')?.escalation).toEqual({ question: 'Q?', answer: { unknown: 'the kept answer was not read for this hand-over' } });
    const unanswered = recordOf([valid('c-1', 'Q?')], [{ ...answered, answer: { unknown: 'the escalation attempt ended tool-error, so its result is no answer' } }]);
    expect(repairHandOver(unanswered, 'c-1', 'ignored')?.escalation).toEqual({ question: 'Q?', answer: { unknown: 'the escalation attempt ended tool-error, so its result is no answer' } });
    expect(repairHandOver(recordOf([valid('c-1', null)]), 'c-1')?.escalation).toBeNull();
  });
});

// The four results a check records, exactly (0.2.7, A-467; PEX-REQ-021). A fifth, or one fewer, fails the typecheck here, so a
// change to the set is seen by every reader below: the stop (`stop.ts`, which reads only `not-run` and `failed`), the coach's
// `checks.json`, the author's repair hand-over and the run record, which carry the value as it was recorded.
type Results = 'passed' | 'failed' | 'not-run' | 'external';
const exactly: [CheckResult['result']] extends [Results] ? ([Results] extends [CheckResult['result']] ? true : false) : false = true;

describe('an outside link\'s result reaches the coach and the author as `external`, never as a check not run (0.2.7, PEX-REQ-021)', () => {
  const external: CheckResult = { check: 'link', subject: 'pages/index.html: https://example.org/', result: 'external', detail: 'a link outside the site' };
  const withChecks = (record: RunRecord): RunRecord => ({ ...record, checks: [{ candidate: 'c-1', ...external }, { candidate: 'c-2', ...external, subject: 'other' }] });

  it('pins the set of results', () => {
    expect(exactly).toBe(true);
  });

  it('copies the result into the coach\'s checks.json and the repair hand-over as recorded', () => {
    const record = withChecks(recordOf([valid('c-1', null, [{ relationship: 'parse feeds run', disposition: 'missing' }])]));
    expect(JSON.parse(coachChecks(record, 'c-1'))).toEqual({
      candidate: 'c-1',
      results: [{ check: 'link', subject: 'pages/index.html: https://example.org/', result: 'external', detail: 'a link outside the site' }],
      trustFailures: [],
      refused: [],
    });
    const handed = { ...record, assessments: [{ ...record.assessments[0]!, repairs: ['Say what the link is.'] }] as unknown as RunRecord['assessments'] };
    expect(repairHandOver(handed, 'c-1')?.checks.results).toEqual([
      { check: 'link', subject: 'pages/index.html: https://example.org/', result: 'external', detail: 'a link outside the site' },
    ]);
    expect(repairHandOver(handed, 'c-1')?.checks.refused).toEqual([]);
  });

  it('includes refused files with their safe found lines in checks.json and repairHandOver, and answers empty lists when none exist or the candidate is unknown (syzygy-x0j4.43)', () => {
    const refused = [
      {
        path: 'index.html',
        classes: ['unlisted-construct'] as const,
        found: ['unlisted-construct: through its stylesheet style.css: a transparent colour in background-color'],
        notice: 'pages/index.html',
      },
      {
        path: 'style.css',
        classes: ['unlisted-construct'] as const,
        found: ['unlisted-construct: a transparent colour in background-color'],
        notice: null,
      },
    ];
    const trustFailures = [{
      class: 'refused-page' as const,
      foundBy: 'check:publication',
      subject: 'pages/index.html',
      detail: 'the page was refused (unlisted-construct): unlisted-construct: through its stylesheet style.css: a transparent colour in background-color',
    }];
    const base = recordOf([valid('c-1', null)]);
    const withRefusal: RunRecord = {
      ...base,
      candidates: base.candidates.map((candidate) => (candidate.identity === 'c-1' ? { ...candidate, refused, trustFailures } : candidate)),
    };
    expect(JSON.parse(coachChecks(withRefusal, 'c-1'))).toEqual({
      candidate: 'c-1',
      results: [],
      trustFailures: [{
        class: 'refused-page',
        foundBy: 'check:publication',
        subject: 'pages/index.html',
        detail: 'the page was refused (unlisted-construct): unlisted-construct: through its stylesheet style.css: a transparent colour in background-color',
      }],
      refused: [
        {
          path: 'index.html',
          classes: ['unlisted-construct'],
          found: ['unlisted-construct: through its stylesheet style.css: a transparent colour in background-color'],
          notice: 'pages/index.html',
        },
        {
          path: 'style.css',
          classes: ['unlisted-construct'],
          found: ['unlisted-construct: a transparent colour in background-color'],
          notice: null,
        },
      ],
    });
    expect(repairHandOver(withRefusal, 'c-1')?.checks).toEqual({
      results: [],
      trustFailures: [{
        class: 'refused-page',
        foundBy: 'check:publication',
        subject: 'pages/index.html',
        detail: 'the page was refused (unlisted-construct): unlisted-construct: through its stylesheet style.css: a transparent colour in background-color',
      }],
      refused: [
        {
          path: 'index.html',
          classes: ['unlisted-construct'],
          found: ['unlisted-construct: through its stylesheet style.css: a transparent colour in background-color'],
          notice: 'pages/index.html',
        },
        {
          path: 'style.css',
          classes: ['unlisted-construct'],
          found: ['unlisted-construct: a transparent colour in background-color'],
          notice: null,
        },
      ],
    });
    expect(JSON.parse(coachChecks(withRefusal, 'c-2'))).toEqual({
      candidate: 'c-2',
      results: [],
      trustFailures: [],
      refused: [],
    });
    expect(JSON.parse(coachChecks(withRefusal, 'unknown-candidate'))).toEqual({
      candidate: 'unknown-candidate',
      results: [],
      trustFailures: [],
      refused: [],
    });
  });

  it('leaves a qualification hidden by style to the coach (#1233 S2)', () => {
    const coach = readFileSync(new URL('../recipe/coach.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
    expect(coach).toContain('A qualification whose text a style hides (no display, no visibility, a colour or size that cannot be read): report class `qualification`, its block as `subject`. The check reads characters, not styles.');
  });

  it('tells the coach what each result means', () => {
    const coach = readFileSync(new URL('../recipe/coach.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
    expect(coach).toContain('Each result is `passed`, `failed`, `not-run` (the check could not run) or `external` (a link outside the site, marked as external and neither fetched nor resolved; not a check not run).');
  });
});

describe('the shipped recipe gives the coach what no check decides (syzygy-x0j4.17 item 3, PEX-REQ-012)', () => {
  it('asks the coach to judge each figure\'s order, conditions and outcomes and to report a text-equivalent trust failure', () => {
    const coach = readFileSync(new URL('../recipe/coach.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
    expect(coach).toContain('The text-equivalent check reads labels only. For each figure you inspect, read its text equivalent against its drawing: if the equivalent does not state the figure\'s order, its conditions and its outcomes, report a trust failure of class `text-equivalent` whose `subject` is the figure');
    const conventions = readFileSync(new URL('../recipe/conventions.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
    expect(conventions).toContain('Every drawing stands in a figure marked `data-pex-figure`. A drawing anywhere else has no text equivalent: its check fails, marked beside it.');
    expect(conventions).toContain('A figure holds no other figure marked `data-pex-figure`. A page that nests one is refused, since the outer figure would be read with the inner one\'s text equivalent and labels.');
  });
});

describe('the shipped recipe gives the author and the coach the reading route and the edges (syzygy-x0j4.6.1, PEX-REQ-030 to 032)', () => {
  const read = (name: string): string => readFileSync(new URL(`../recipe/${name}`, import.meta.url), 'utf8').replace(/\s+/gu, ' ');

  it('says how the opening and the journey are marked, and that a fixed form is written exactly', () => {
    const conventions = read('conventions.md');
    expect(conventions).toContain('The opening is the first element marked `data-pex-opening`, in page order.');
    expect(conventions).toContain('An unmarked paragraph before the purpose fails the opening check.');
    expect(conventions).toContain('<p data-pex-kind="unknown"><span data-pex-reason="">The subject declares no purpose in the files admitted for this run.</span></p>');
    expect(conventions).toContain('two or more steps: each a block of a kind (never framing) marked `data-pex-step`;');
    expect(conventions).toContain('a page linked onward from it without returning through the opening page');
    expect(conventions).toContain('one block of a kind with text marked `data-pex-branch` or `data-pex-limit`');
  });

  it('says every edge is marked and referenced, never removed, and that an unmarked shape is the coach\'s to judge', () => {
    expect(read('conventions.md')).toContain('Every SVG element that draws an edge, a condition or a transition (a line, a path, an arrow) carries `data-pex-edge=""`, and an evidence reference (`data-pex-ref`) on itself or on a `<g>` around it inside the drawing.');
    expect(read('conventions.md')).toContain('An unnamed gap (`data-pex-gap=""`) belongs to its enclosing figure. A named gap (`data-pex-gap="flow"`) must stand inside the figure with that `id`.');
    expect(read('author.md')).toContain('Mark every edge with `data-pex-edge` and its evidence reference; leave out an edge the source does not support, and say so in a gap statement inside the figure.');
    expect(read('coach.md')).toContain('The capability reads as edges only the SVG elements marked `data-pex-edge`: where a shape left unmarked draws an edge, a condition or a transition with no evidence reference, report a trust failure of class `reference`');
    expect(read('coach.md')).toContain('A relationship marked drawn names a figure this candidate holds, by its page and the figure\'s `id` or the shell\'s `pex-figure-` anchor, or the assessment is invalid.');
  });
});
