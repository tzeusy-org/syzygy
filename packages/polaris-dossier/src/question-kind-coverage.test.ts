import { describe, expect, it } from 'vitest';
import type { LocalPage } from '@syzygy/polaris-generation-core/live';
import type { TreeFacts } from './derive.js';
import { questionKindCoverage, questionKindCoverageGroup, questionKindCoverageReport, withQuestionKindCoverage } from './question-kind-coverage.js';

// REQ-polaris-generation-034 version 2.107 (syzygy-5dhm.132 part 2): rule `question-kind-coverage` version 1. Expected values are literals
// written from the specification, never read from the module under test.

const V24 = 'polaris-dossier-local-draft-v24';
const V30 = 'polaris-dossier-local-draft-v30';

/** Facts of rule `top-level-unit` for 100 listed files: major units `.`, `src` 60, `tests` 30, `docs` 5 (`misc` 4 is under 1/20). */
const FACTS: TreeFacts = {
  files: 102, secretPathsLeftOut: 2, submodules: 0, unitsNotListed: 0,
  facts: [
    { id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, path: '.', rootFiles: 1 },
    { id: '_tree-unit-1', fact: 'top-level-unit', rule: 'top-level-unit', ruleVersion: 1, path: 'docs', files: 5 },
    { id: '_tree-unit-2', fact: 'top-level-unit', rule: 'top-level-unit', ruleVersion: 1, path: 'misc', files: 4 },
    { id: '_tree-unit-3', fact: 'top-level-unit', rule: 'top-level-unit', ruleVersion: 1, path: 'src', files: 60 },
    { id: '_tree-unit-4', fact: 'top-level-unit', rule: 'top-level-unit', ruleVersion: 1, path: 'tests', files: 30 },
  ],
};

const block = (id: string, ...paths: string[]) => ({
  id, label: 'inferred', basis: 'source', text: `Block ${id}.`, quotations: [],
  citations: paths.map((path, i) => ({ id: `c-${id}-${i}`, path, startLine: 1, endLine: 2 })),
});
const zero = { purpose: 0, structure: 0, mechanism: 0, rationale: 0, change: 0, limits: 0 };
const ALL = ['purpose', 'structure', 'mechanism', 'rationale', 'change', 'limits'];
const draft = (over: Record<string, unknown> = {}) => ({ schemaVersion: V30, sections: [], deepDives: [], diagrams: [], ...over });
const unitsOf = (doc: unknown) => {
  const coverage = questionKindCoverage(doc, doc, FACTS);
  if (coverage.state !== 'derived') throw new Error(coverage.why);
  return Object.fromEntries(coverage.units.map((unit) => [unit.unit, { places: unit.places, gaps: unit.gaps }]));
};

describe('question-kind coverage: rule question-kind-coverage version 1', () => {
  it('names every kind a gap for every major unit of a draft with no reading content', () => {
    expect(questionKindCoverage(draft(), draft(), FACTS)).toEqual({
      state: 'derived', rule: { id: 'question-kind-coverage', version: 1 },
      majorUnits: { rule: { id: 'major-unit', version: 1 }, share: '1/20', limit: 8, unitsNotListed: 0 },
      kinds: ALL,
      units: [
        { unit: '.', files: 100, places: zero, gaps: ALL }, { unit: 'src', files: 60, places: zero, gaps: ALL },
        { unit: 'tests', files: 30, places: zero, gaps: ALL }, { unit: 'docs', files: 5, places: zero, gaps: ALL },
      ],
      label: 'Inferred',
    });
  });

  it('is Unknown, never six gaps, before page types and where the tree is not listed', () => {
    expect(questionKindCoverage(draft({ schemaVersion: 'polaris-dossier-local-draft-v23' }), draft(), FACTS)).toEqual({ state: 'unknown',
      why: 'this draft\'s schema has no page types, so its sections carry no kind to decide what they answer; page types are a member of draft schema polaris-dossier-local-draft-v24 and later' });
    expect(questionKindCoverage(draft(), draft(), undefined)).toEqual({ state: 'unknown', why: 'the pinned tree could not be listed, so its major units are not known' });
    expect(questionKindCoverage(draft({ schemaVersion: V24 }), draft(), FACTS).state).toBe('derived');
  });

  it('decides a section\'s kinds from its page type, the pillars that cover it and the why section', () => {
    const units = unitsOf(draft({
      whySection: 'why',
      pillars: [{ id: 'how-to-change-it', covered: ['edit'] }, { id: 'security-and-trust', covered: ['edit', 'why'] }, { id: 'not-a-pillar', covered: ['why'] }],
      sections: [
        { id: 'why', pageType: 'narrative', paragraphs: [] },
        { id: 'edit', pageType: 'alternatives', paragraphs: [block('e1', 'src/a.ts')] },
        { id: 'parts', pageType: 'building-blocks', paragraphs: [] },
        { id: 'run', pageType: 'runtime', paragraphs: [] },
        { id: 'cost', pageType: 'performance-and-cost', paragraphs: [] },
        { id: 'unknown-type', pageType: 'gallery', paragraphs: [] },
      ],
    }));
    expect(units['.']).toEqual({ places: { purpose: 1, structure: 1, mechanism: 1, rationale: 1, change: 1, limits: 3 }, gaps: [] });
    expect(units['src']).toEqual({ places: { purpose: 0, structure: 0, mechanism: 0, rationale: 1, change: 1, limits: 1 }, gaps: ['purpose', 'structure', 'mechanism'] });
    expect(units['tests']).toEqual({ places: zero, gaps: ALL });
  });

  it('answers for a directory only by a citation inside the place, never a root path or an unlisted directory', () => {
    const units = unitsOf(draft({
      sections: [{ id: 's', pageType: 'runtime', paragraphs: [block('p1', 'tests/t.py'), block('p2', 'README.md', 'misc/m.txt')] }],
      diagrams: [{ id: 'g', kind: 'containment', home: { kind: 'overview' }, nodes: [block('n', 'docs/d.md')] }],
      taskRoutes: [{ id: 't', task: 'Add a command', steps: [block('t1', 'src/cmd.c'), block('t2', 'src/cmd.h')] }],
    }));
    expect(units['.']!.places).toEqual({ purpose: 0, structure: 1, mechanism: 1, rationale: 0, change: 1, limits: 0 });
    expect(units['tests']!.places).toEqual({ purpose: 0, structure: 0, mechanism: 1, rationale: 0, change: 0, limits: 0 });
    expect(units['docs']!.places).toEqual({ purpose: 0, structure: 1, mechanism: 0, rationale: 0, change: 0, limits: 0 });
    expect(units['src']!.places).toEqual({ purpose: 0, structure: 0, mechanism: 0, rationale: 0, change: 1, limits: 0 });
  });

  it('counts a place\'s citations by JSON path prefix, never a sibling whose index begins the same', () => {
    const sections = Array.from({ length: 11 }, (_, i) => ({ id: `s${i}`, pageType: i === 1 ? 'runtime' : 'narrative', paragraphs: i === 10 ? [block('x', 'src/x.ts')] : [] }));
    expect(unitsOf(draft({ sections }))['src']).toEqual({ places: zero, gaps: ALL });
  });

  it('decides a diagram by its kind and its home, and an element by its kind or callout tone', () => {
    const units = unitsOf(draft({
      sections: [{ id: 'h', pageType: 'workflow', paragraphs: [
        { kind: 'steps', items: [] }, { kind: 'code', text: 'x' }, { kind: 'callout', tone: 'caution', blocks: [] },
        { kind: 'callout', tone: 'note', blocks: [] }, { kind: 'table', rows: [] },
      ] }],
      deepDives: [{ id: 'dd', sectionId: 'h', pageType: 'alternatives', paragraphs: [] }],
      diagrams: [
        { id: 'a', kind: 'sequence', home: { kind: 'section', target: 'h' } },
        { id: 'b', kind: 'matrix', home: { kind: 'overview' } },
        { id: 'c', kind: 'gallery', home: { kind: 'overview' } },
      ],
    }));
    // The section (change), steps and code (mechanism each), the caution callout (limits), the note callout and the table (nothing), the
    // deep dive (rationale), diagram a (mechanism, and change from its home), diagram b (rationale, on the overview), diagram c (nothing).
    expect(units['.']).toEqual({ places: { purpose: 0, structure: 0, mechanism: 3, rationale: 2, change: 2, limits: 1 }, gaps: ['purpose', 'structure'] });
  });

  it('reads every table by its own rows, so a kind named like an inherited member answers nothing and never throws', () => {
    const units = unitsOf(draft({
      pillars: [{ id: '__proto__', covered: ['s'] }, { id: 'constructor', covered: ['s'] }],
      sections: [{ id: 's', pageType: 'toString', paragraphs: [{ kind: 'constructor' }] }],
      diagrams: [{ id: 'g', kind: '__proto__', home: { kind: 'section', target: 's' } }],
      taskRoutes: [{ id: 't', steps: [] }],
    }));
    expect(units['.']).toEqual({ places: { purpose: 0, structure: 0, mechanism: 0, rationale: 0, change: 1, limits: 0 }, gaps: ['purpose', 'structure', 'mechanism', 'rationale', 'limits'] });
  });

  it('answers mechanism and limits by the runtime-and-operations pillar, and rationale by a timeline', () => {
    const units = unitsOf(draft({
      pillars: [{ id: 'runtime-and-operations', covered: ['ops'] }],
      sections: [{ id: 'ops', pageType: 'narrative', paragraphs: [] }],
      diagrams: [{ id: 'g', kind: 'timeline', home: { kind: 'overview' } }],
    }));
    expect(units['.']).toEqual({ places: { purpose: 0, structure: 0, mechanism: 1, rationale: 1, change: 0, limits: 1 }, gaps: ['purpose', 'structure', 'change'] });
  });

  it('answers limits by a caution callout alone, never a callout of another tone', () => {
    const page = (tone: string) => draft({ sections: [{ id: 'h', pageType: 'narrative', paragraphs: [{ kind: 'callout', tone, blocks: [] }] }] });
    expect(unitsOf(page('caution'))['.']!.places.limits).toBe(1);
    for (const tone of ['note', 'tip', 'important']) expect(unitsOf(page(tone))['.']!.places.limits).toBe(0);
  });

  it('reads the introduction and citations from the reading form, the page types from the draft as written', () => {
    const written = draft({ sections: [{ id: 's', pageType: 'runtime', paragraphs: [] }] });
    const reading = { ...draft({ sections: [{ id: 's', paragraphs: [block('p', 'src/a.ts')] }] }), introduction: block('i', 'docs/x.md') };
    const coverage = questionKindCoverage(written, reading, FACTS);
    if (coverage.state !== 'derived') throw new Error('expected derived');
    expect(coverage.units.map((unit) => [unit.unit, unit.gaps])).toEqual([
      ['.', ['structure', 'rationale', 'change', 'limits']], ['src', ['purpose', 'structure', 'rationale', 'change', 'limits']], ['tests', ALL],
      ['docs', ['structure', 'mechanism', 'rationale', 'change', 'limits']],
    ]);
  });

  it('never reads the author\'s questionKinds declarations', () => {
    const units = unitsOf(draft({ questionKinds: [{ blockId: 'p', kinds: ALL }], sections: [{ id: 's', pageType: 'narrative', paragraphs: [block('p', 'src/a.ts')] }] }));
    expect(units['.']).toEqual({ places: zero, gaps: ALL });
  });

  it('is Unknown with the error\'s name, never a throw', () => {
    const hostile = { get schemaVersion(): string { throw new TypeError('boom'); } };
    expect(questionKindCoverage(hostile, hostile, FACTS)).toEqual({ state: 'unknown', why: 'the question-kind coverage could not be computed (TypeError)' });
  });
});

describe('question-kind coverage: check\'s report member and the review page', () => {
  it('carries a report-only note on check\'s member', () => {
    const report = questionKindCoverageReport({ state: 'unknown', why: 'w' });
    expect(report.state).toBe('unknown');
    expect(report.note.startsWith('Report only: it sets no outcome and is not stored in the check record.')).toBe(true);
  });

  it('states the answered pairs and one detail per unit', () => {
    const group = questionKindCoverageGroup(questionKindCoverage(draft({ taskRoutes: [{ id: 't', steps: [block('t1', 'src/a.c')] }] }), draft({ taskRoutes: [{ id: 't', steps: [block('t1', 'src/a.c')] }] }), { ...FACTS, unitsNotListed: 2 }));
    expect(group.id).toBe('review-question-kinds');
    expect(group.heading).toBe('Question kinds per major unit');
    expect(group.items).toEqual([{
      id: 'review/question-kinds/count', marking: 'inferred', unknownReason: null, title: 'Question-kind coverage',
      text: '2 of 24 pairs of a major unit and a question kind are answered by some place of the reading content; 22 are coverage gaps.',
      details: [
        'the whole repository: gaps: purpose, structure, mechanism, rationale and limits',
        'src/: gaps: purpose, structure, mechanism, rationale and limits',
        'tests/: gaps: purpose, structure, mechanism, rationale, change and limits',
        'docs/: gaps: purpose, structure, mechanism, rationale, change and limits',
        '2 top-level directories were not listed, so the major units may leave them out',
      ],
      sourceIds: [],
    }]);
  });

  it('is one Unknown item with the reason, never a count of zero', () => {
    const group = questionKindCoverageGroup({ state: 'unknown', why: 'the pinned tree could not be listed, so its major units are not known' });
    expect(group.items).toEqual([{ id: 'review/question-kinds/unknown', marking: 'unknown', unknownReason: 'missing-evidence', title: 'Question-kind coverage',
      text: 'Which kinds of newcomer question this dossier answers per major unit is Unknown at this render: the pinned tree could not be listed, so its major units are not known.',
      details: [], sourceIds: [] }]);
  });

  it('places the group on the review page after the top-unit group and touches no other page', () => {
    const g = (id: string) => ({ id, heading: id, note: '', empty: 'None.', items: [] });
    const pages = [
      { path: 'index.html', groups: [g('review-top-units')] },
      { path: 'review.html', groups: [g('review-fidelity'), g('review-top-units'), g('review-later')] },
    ] as unknown as readonly LocalPage[];
    const out = withQuestionKindCoverage(pages, { state: 'unknown', why: 'w' });
    expect(out[0]).toBe(pages[0]);
    expect(out[1]!.groups.map((group) => group.id)).toEqual(['review-fidelity', 'review-top-units', 'review-question-kinds', 'review-later']);
  });
});
