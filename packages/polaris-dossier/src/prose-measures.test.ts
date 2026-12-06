import { describe, expect, it } from 'vitest';
import type { LocalPage } from '@syzygy/polaris-generation-core/live';
import {
  APPARATUS_PHRASES,
  APPARATUS_PHRASE_PATTERN,
  EXAMPLE_PHRASES,
  EXAMPLE_PHRASE_PATTERN,
  IDENTIFIER_CALL_PATTERN,
  IDENTIFIER_CAMEL_CASE_PATTERN,
  IDENTIFIER_CODE_SPAN_PATTERN,
  IDENTIFIER_PASCAL_CASE_PATTERN,
  IDENTIFIER_PATH_PATTERN,
  IDENTIFIER_PRODUCT_ALLOWLIST,
  IDENTIFIER_SCREAMING_CASE_PATTERN,
  IDENTIFIER_SNAKE_CASE_PATTERN,
  IDENTIFIER_SOURCE_FILE_PATTERN,
  NUMBER_PATTERN,
  OPENING_NON_ANSWER_PHRASES,
  OPENING_NON_ANSWER_PATTERN,
  OPENING_QUESTION_PATTERN,
  PROSE_MEASURES_RULE,
  QUOTATION_LEAD_IN_PHRASES,
  QUOTATION_LEAD_IN_PATTERN,
  SENTENCE_SPLIT_PATTERN,
  WORD_SPLIT_PATTERN,
  compareProseMeasures,
  countApparatusPhrases,
  countExamplePhrases,
  countIdentifiers,
  countNumbers,
  countQuotationLeadIns,
  countWords,
  diffProseMeasures,
  isOpeningAnswer,
  measureSentenceLength,
  proseMeasuresGroup,
  proseMeasuresOfDraft,
  proseMeasuresUnchanged,
  splitSentences,
  storedProseMeasures,
  withProseMeasures,
  type ProseMeasures,
  type ProseMeasuresReport,
} from './prose-measures.js';
import { deepDivePage, sectionPlacement } from './reading-ledger.js';

describe('published phrase lists and regular expressions (prose-measures v1)', () => {
  it('exports non-empty phrase lists, allowlist, and compiled patterns', () => {
    expect(PROSE_MEASURES_RULE).toEqual({ id: 'prose-measures', version: 1 });
    expect(APPARATUS_PHRASES.length).toBeGreaterThan(20);
    expect(QUOTATION_LEAD_IN_PHRASES).toContain('the project states:');
    expect(OPENING_NON_ANSWER_PHRASES.length).toBeGreaterThan(8);
    expect(EXAMPLE_PHRASES).toContain('for example');
    expect(IDENTIFIER_PRODUCT_ALLOWLIST.has('TypeScript')).toBe(true);
    expect(IDENTIFIER_PRODUCT_ALLOWLIST.has('Node.js')).toBe(true);
    for (const pattern of [
      SENTENCE_SPLIT_PATTERN, WORD_SPLIT_PATTERN, APPARATUS_PHRASE_PATTERN, QUOTATION_LEAD_IN_PATTERN,
      OPENING_QUESTION_PATTERN, OPENING_NON_ANSWER_PATTERN, EXAMPLE_PHRASE_PATTERN, NUMBER_PATTERN,
      IDENTIFIER_CODE_SPAN_PATTERN, IDENTIFIER_PATH_PATTERN, IDENTIFIER_CALL_PATTERN,
      IDENTIFIER_SOURCE_FILE_PATTERN, IDENTIFIER_SCREAMING_CASE_PATTERN, IDENTIFIER_SNAKE_CASE_PATTERN,
      IDENTIFIER_CAMEL_CASE_PATTERN, IDENTIFIER_PASCAL_CASE_PATTERN,
    ]) {
      expect(pattern).toBeInstanceOf(RegExp);
    }
  });

  it('matches every phrase in APPARATUS_PHRASES, QUOTATION_LEAD_IN_PHRASES, OPENING_NON_ANSWER_PHRASES, and EXAMPLE_PHRASES', () => {
    for (const phrase of APPARATUS_PHRASES) {
      expect(countApparatusPhrases(`Lead ${phrase} tail.`), phrase).toBe(1);
    }
    for (const phrase of QUOTATION_LEAD_IN_PHRASES) {
      expect(countQuotationLeadIns(`Lead ${phrase} "quoted".`), phrase).toBe(1);
    }
    for (const phrase of OPENING_NON_ANSWER_PHRASES) {
      expect(isOpeningAnswer(`${phrase} introduces the queue.`), phrase).toBe(false);
    }
    for (const phrase of EXAMPLE_PHRASES) {
      expect(countExamplePhrases(`Queue work, ${phrase} sending mail.`), phrase).toBe(1);
    }
  });
});

describe('individual model-free prose measures', () => {
  it('measures sentence-length spread with exact min, median, max, spread', () => {
    expect(measureSentenceLength([])).toEqual({ sentences: 0, min: 0, median: 0, max: 0, spread: 0 });
    expect(measureSentenceLength(['   '])).toEqual({ sentences: 0, min: 0, median: 0, max: 0, spread: 0 });
    // Lengths: 2, 4, 9 -> median 4, spread 7
    expect(measureSentenceLength(['Jobs run. Workers poll each second. A worker claims a lapsed job and resets it!'])).toEqual({
      sentences: 3, min: 2, median: 4, max: 9, spread: 7,
    });
    // Even count: 2, 3, 6, 8 -> median 4.5, spread 6
    expect(measureSentenceLength(['One two. Three four five.\nSix seven eight nine ten eleven. A b c d e f g h.'])).toEqual({
      sentences: 4, min: 2, median: 4.5, max: 8, spread: 6,
    });
    expect(splitSentences('A. B? C!')).toEqual(['A.', 'B?', 'C!']);
    expect(countWords('one  two\tthree')).toBe(3);
  });

  it('counts apparatus phrases and quotation lead-ins case-insensitively without false positives', () => {
    expect(countApparatusPhrases('Jobs live in one SQLite file.')).toBe(0);
    expect(countApparatusPhrases('This section describes retries. According to the README, see below.')).toBe(3);
    expect(countQuotationLeadIns('A plain "quoted" word is not a lead-in.')).toBe(0);
    expect(countQuotationLeadIns('The project states: "fast". Later, the source says: "safe".')).toBe(2);
  });

  it('counts code identifiers without double-counting and respects product allowlist', () => {
    // Plain prose with allowlisted product names -> 0
    expect(countIdentifiers('GitHub hosts TypeScript and Node.js services on PostgreSQL and macOS.')).toBe(0);
    // Code span containing snake_case and call counts once, not three times
    expect(countIdentifiers('Call `claim_next()` once.')).toBe(1);
    // Distinct identifier forms
    expect(countIdentifiers('Read src/worker.ts and brindle.toml, call pollJobs(), set MAX_RETRY, use job_id, run claimNext on JobQueue.')).toBe(7);
  });

  it('detects whether the opening is a direct answer', () => {
    expect(isOpeningAnswer(undefined)).toBe(false);
    expect(isOpeningAnswer('   ')).toBe(false);
    expect(isOpeningAnswer('Brindle is a job queue that runs work later.')).toBe(true);
    expect(isOpeningAnswer('How does Brindle schedule work? It uses SQLite.')).toBe(false);
    expect(isOpeningAnswer('This section describes the retry policy. Failed jobs retry.')).toBe(false);
    expect(isOpeningAnswer("Let's explore how workers claim jobs.")).toBe(false);
  });

  it('counts example phrases and concrete numbers', () => {
    expect(countExamplePhrases('For example, a retry waits 10 seconds, such as after a crash.')).toBe(2);
    expect(countNumbers('Retries wait 5, 10.5, and 100% of the 60 second cap.')).toBe(4);
    expect(countNumbers('Plain prose with no digits at all.')).toBe(0);
  });
});

describe('proseMeasuresOfDraft and storedProseMeasures', () => {
  const DRAFT = {
    schemaVersion: 'polaris-dossier-local-draft-v31',
    whySection: 'why',
    poles: [{ label: 'Runtime', sections: ['why', 'queue'] }],
    introduction: {
      id: 'intro', label: 'inferred', judgement: true,
      text: 'Brindle is a job queue. For example, it runs 5 retries.',
    },
    sections: [
      {
        id: 'why', disposition: { kind: 'produced' },
        paragraphs: [
          { id: 'p1', label: 'inferred', worthKnowing: true, text: 'Jobs live in one SQLite file.' },
        ],
      },
      {
        id: 'queue', disposition: { kind: 'produced' },
        paragraphs: [
          { id: 'p2', label: 'inferred', text: 'This section describes `claim_next` in src/worker.ts. The project states: "run once".' },
          { id: 'a1', kind: 'analogy', likeness: { id: 'al1', label: 'non-normative', text: 'Like a ticket counter.' }, limit: { id: 'al2', label: 'inferred', text: 'Expires after 30s.' } },
          {
            id: 'p3', label: 'inferred', worthKnowing: true, text: 'Workers poll every 10 seconds.',
            children: [{ id: 'p3c', label: 'inferred', judgement: true, worthKnowing: true, text: 'Polling keeps design simple.' }],
          },
        ],
        subsections: [
          {
            id: 'sub1',
            answer: { id: 'sa1', label: 'inferred', text: 'Leases expire in 30 seconds.' },
            paragraphs: [{ id: 'sp1', label: 'inferred', text: 'Consider 2 workers racing.' }],
          },
        ],
      },
      {
        id: 'omitted', disposition: { kind: 'omitted' },
        paragraphs: [{ id: 'po1', label: 'inferred', text: 'This section describes omitted prose that must not be counted.' }],
      },
    ],
    deepDives: [
      {
        id: 'worker loop', disposition: { kind: 'produced' }, sectionId: 'queue',
        paragraphs: [{ id: 'dd1', label: 'inferred', text: 'How does backoff work? It doubles every 2 attempts.' }],
      },
    ],
  };

  it('computes exact per-page and draft prose measures matching reading-ledger placement', () => {
    const measured = proseMeasuresOfDraft(DRAFT, { ...sectionPlacement(DRAFT), deepDivePage });
    expect(measured.pages.map((p) => p.page)).toEqual(['index.html', 'poles/1.html', 'deep-dives/worker_loop.html']);

    const index = measured.pages[0]!.measures;
    expect(index).toEqual({
      sentenceLength: { sentences: 3, min: 5, median: 6, max: 6, spread: 1 },
      apparatusPhrases: 0,
      quotationLeadIns: 0,
      identifiers: 0,
      identifiersPerHundredWords: 0,
      openingIsAnswer: true,
      sections: 1,
      examples: 1,
      examplesPerSection: 1,
      numbers: 1,
      numbersPerSection: 1,
      judgements: 1,
      worthKnowingMarks: 1,
    });

    const pole = measured.pages[1]!.measures;
    expect(pole.openingIsAnswer).toBe(false);
    expect(pole.apparatusPhrases).toBe(1);
    expect(pole.quotationLeadIns).toBe(1);
    expect(pole.identifiers).toBe(2); // `claim_next` and src/worker.ts
    expect(pole.examples).toBe(2); // 1 analogy element + 'Consider'
    expect(pole.numbers).toBe(3); // 10, 30, 2
    expect(pole.judgements).toBe(1); // child p3c
    expect(pole.worthKnowingMarks).toBe(2); // p3 + child p3c

    const dive = measured.pages[2]!.measures;
    expect(dive.openingIsAnswer).toBe(false); // starts with question
    expect(dive.numbers).toBe(1); // 2
    expect(dive.sections).toBe(1);

    // Omitted section was not counted
    expect(measured.draft.apparatusPhrases).toBe(1);
    expect(measured.draft.judgements).toBe(2);
    expect(measured.draft.worthKnowingMarks).toBe(3);
  });

  it('round-trips valid ProseMeasures via storedProseMeasures and rejects malformed shapes', () => {
    const valid: ProseMeasures = proseMeasuresOfDraft(DRAFT, { ...sectionPlacement(DRAFT), deepDivePage }).draft;
    expect(storedProseMeasures(valid)).toEqual(valid);
    expect(storedProseMeasures(null)).toBeUndefined();
    expect(storedProseMeasures({ ...valid, openingIsAnswer: 'yes' })).toBeUndefined();
    expect(storedProseMeasures({ ...valid, apparatusPhrases: -1 })).toBeUndefined();
    expect(storedProseMeasures({ ...valid, sentenceLength: { ...valid.sentenceLength, spread: 1.5 } })).toBeUndefined();
    expect(storedProseMeasures({ ...valid, identifiersPerHundredWords: Number.NaN })).toBeUndefined();
  });
});

describe('diffProseMeasures, compareProseMeasures, and review report group', () => {
  const BASE: ProseMeasures = {
    sentenceLength: { sentences: 4, min: 5, median: 10, max: 18, spread: 13 },
    apparatusPhrases: 2,
    quotationLeadIns: 1,
    identifiers: 4,
    identifiersPerHundredWords: 10,
    openingIsAnswer: false,
    sections: 2,
    examples: 1,
    examplesPerSection: 0.5,
    numbers: 2,
    numbersPerSection: 1,
    judgements: 1,
    worthKnowingMarks: 1,
  };
  const IMPROVED: ProseMeasures = {
    sentenceLength: { sentences: 5, min: 4, median: 9, max: 14, spread: 10 },
    apparatusPhrases: 0,
    quotationLeadIns: 0,
    identifiers: 2,
    identifiersPerHundredWords: 5,
    openingIsAnswer: true,
    sections: 2,
    examples: 3,
    examplesPerSection: 1.5,
    numbers: 4,
    numbersPerSection: 2,
    judgements: 2,
    worthKnowingMarks: 3,
  };

  it('computes exact deltas and unchanged predicate', () => {
    expect(proseMeasuresUnchanged(diffProseMeasures(BASE, BASE))).toBe(true);
    const delta = diffProseMeasures(BASE, IMPROVED);
    expect(proseMeasuresUnchanged(delta)).toBe(false);
    expect(delta).toEqual({
      sentenceLength: { sentences: 1, min: -1, median: -1, max: -4, spread: -3 },
      apparatusPhrases: -2,
      quotationLeadIns: -1,
      identifiers: -2,
      identifiersPerHundredWords: -5,
      openingIsAnswer: { before: false, after: true, changed: true },
      sections: 0,
      examples: 2,
      examplesPerSection: 1,
      numbers: 2,
      numbersPerSection: 1,
      judgements: 1,
      worthKnowingMarks: 2,
    });
  });

  it('compares pages across runs (changed, unchanged, added, removed) and builds review.html group', () => {
    const compared = compareProseMeasures(
      { pages: [{ page: 'index.html', measures: BASE }, { page: 'poles/1.html', measures: BASE }], draft: BASE },
      { pages: [{ page: 'index.html', measures: IMPROVED }, { page: 'poles/2.html', measures: IMPROVED }], draft: IMPROVED },
    );
    expect(compared.pages.map((p) => [p.page, p.change])).toEqual([
      ['index.html', 'changed'],
      ['poles/2.html', 'added'],
      ['poles/1.html', 'removed'],
    ]);

    const report: ProseMeasuresReport = {
      pages: [{ page: 'index.html', measures: IMPROVED }, { page: 'poles/2.html', measures: IMPROVED }],
      draft: IMPROVED,
      comparison: {
        state: 'compared',
        against: { runId: 'run-prev', revision: 0, pinnedRevision: 'a'.repeat(40), checkedAt: '2026-12-01T00:00:00.000Z' },
        ...compared,
        unreadableRuns: 0,
        unreadableCheckRecords: 0,
      },
    };
    const group = proseMeasuresGroup(report);
    expect(group.id).toBe('review-prose-measures');
    expect(group.items.map((item) => item.id)).toEqual([
      'review/prose-measures/comparison',
      'review/prose-measures/page/0',
      'review/prose-measures/page/1',
      'review/prose-measures/removed/0',
    ]);
    expect(group.items[0]!.text).toContain('run-prev');
    expect(group.items[1]!.details.join('\n')).toContain('[delta: -2]');
    expect(group.items[1]!.details.join('\n')).toContain('[delta: no -> yes]');

    // Inserts before review-design on review.html and leaves other pages untouched
    const pages: LocalPage[] = [
      { path: 'discovery.html', title: 'Discovery', intro: '', groups: [] },
      { path: 'review.html', title: 'Review', intro: '', groups: [
        { id: 'review-fidelity', heading: 'Fidelity', note: '', empty: '', items: [] },
        { id: 'review-design', heading: 'Design', note: '', empty: '', items: [] },
      ] },
    ];
    const updated = withProseMeasures(pages, report);
    expect(updated[0]).toBe(pages[0]);
    expect(updated[1]!.groups.map((g) => g.id)).toEqual(['review-fidelity', 'review-prose-measures', 'review-design']);
  });

  it('marks comparison Unknown when no previous run with prose measures exists', () => {
    const group = proseMeasuresGroup({
      pages: [{ page: 'index.html', measures: IMPROVED }],
      draft: IMPROVED,
      comparison: { state: 'unknown', why: 'no earlier run', unreadableRuns: 1, unreadableCheckRecords: 2 },
    });
    expect(group.items[0]!.marking).toBe('unknown');
    expect(group.items[0]!.unknownReason).toBe('missing-evidence');
    expect(group.items[0]!.text).toContain('Unknown');
    expect(group.items[0]!.details.join('\n')).toContain('Unreadable runs skipped in state root: 1');
    expect(group.items[1]!.marking).toBe('inferred');
  });
});
