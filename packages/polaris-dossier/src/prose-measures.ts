import type { LocalPage, LocalPageGroup, LocalPageItem } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { hasSubsectionForm, heroOf, WORTH_KNOWING_FIELD } from './draft-schema.js';
import { isJudgement } from './withheld-items.js';

/** Model-free prose measures per narrative page (REQ-polaris-generation-034 version 2.105, syzygy-5dhm.40, pursuit 2026-11-21b R7 S4).
 *
 * Pure, deterministic, zero I/O: depends only on the draft's bytes and the exported phrase lists and regular expressions below.
 * Stored per page in the check record's `readingLedger`, shown on `review.html` (which reaches the design reviewer) and exported for
 * the editor handoff, compared with the previous run of the same repository. Never shown to the author in `check` output and never
 * sets readiness. */

export const PROSE_MEASURES_RULE = Object.freeze({ id: 'prose-measures', version: 1 } as const);

/** Split prose into candidate sentences: sentence-ending punctuation followed by whitespace or end-of-text, or a line break. */
export const SENTENCE_SPLIT_PATTERN = /(?<=[.!?])(?:\s+|$)|[\r\n]+/u;

/** Match words in a prose string (runs of non-whitespace characters, matching `proseWords`). */
export const WORD_SPLIT_PATTERN = /\S+/gu;

/** Apparatus and meta-talk phrases that talk about the dossier or its sources instead of explaining the project. */
export const APPARATUS_PHRASES: readonly string[] = Object.freeze([
  'this section describes',
  'this section explains',
  'this section covers',
  'this section outlines',
  'this section summarizes',
  'this section summarises',
  'this section presents',
  'this section introduces',
  'this page describes',
  'this page explains',
  'this page covers',
  'in this section',
  'in this page',
  'in this dossier',
  'this dossier',
  'as the sources establish',
  'as the source establishes',
  'according to the sources',
  'according to the source',
  'according to the readme',
  'according to the codebase',
  'according to the repository',
  'the sources show',
  'the source shows',
  'the codebase shows',
  'the repository shows',
  'the repository contains',
  'as noted above',
  'as described above',
  'as described below',
  'as shown above',
  'as shown below',
  'see above',
  'see below',
]);

/** Quotation lead-in phrases (including the dossier's formal `The project states:` lead-in). */
export const QUOTATION_LEAD_IN_PHRASES: readonly string[] = Object.freeze([
  'the project states:',
  'the source says:',
  'the source states:',
  'the readme says:',
  'the readme states:',
  'the code says:',
  'the documentation states:',
  'the comment states:',
  'the docstring states:',
]);

/** Opening phrases that defer the answer instead of stating a plain fact first. */
export const OPENING_NON_ANSWER_PHRASES: readonly string[] = Object.freeze([
  'this section',
  'this page',
  'this dossier',
  'in this section',
  'in this page',
  'below we',
  'here we',
  'let us',
  "let's",
  'we will',
  'we now',
  'next we',
  'before we',
  'to understand',
]);

/** Phrases introducing an explicit prose example. */
export const EXAMPLE_PHRASES: readonly string[] = Object.freeze([
  'for example',
  'for instance',
  'e.g.',
  'such as',
  'as an example',
  'concrete example',
  'walk through',
  'for one',
  'suppose',
  'consider',
  'imagine',
]);

const escapeRegex = (literal: string): string => literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const byLongestFirst = (phrases: readonly string[]): string[] => [...phrases].sort((a, b) => b.length - a.length);

/** Case-insensitive word-boundary matcher for `APPARATUS_PHRASES`. */
export const APPARATUS_PHRASE_PATTERN = new RegExp(`\\b(?:${byLongestFirst(APPARATUS_PHRASES).map(escapeRegex).join('|')})\\b`, 'giu');

/** Case-insensitive matcher for `QUOTATION_LEAD_IN_PHRASES` (each ends in `:`, so word boundary is at the start). */
export const QUOTATION_LEAD_IN_PATTERN = new RegExp(`\\b(?:${byLongestFirst(QUOTATION_LEAD_IN_PHRASES).map(escapeRegex).join('|')})`, 'giu');

/** Matches an opening sentence that ends in a question mark. */
export const OPENING_QUESTION_PATTERN = /\?\s*$/u;

/** Matches an opening sentence that begins with a non-answer framing phrase from `OPENING_NON_ANSWER_PHRASES`. */
export const OPENING_NON_ANSWER_PATTERN = new RegExp(`^(?:${byLongestFirst(OPENING_NON_ANSWER_PHRASES).map(escapeRegex).join('|')})\\b`, 'iu');

/** Case-insensitive matcher for `EXAMPLE_PHRASES`. */
export const EXAMPLE_PHRASE_PATTERN = new RegExp(`\\b(?:${byLongestFirst(EXAMPLE_PHRASES).map((p) => (p.endsWith('.') ? escapeRegex(p) : `${escapeRegex(p)}\\b`)).join('|')})`, 'giu');

/** Matches concrete numeric quantities (integers, decimals, optional trailing `%`). */
export const NUMBER_PATTERN = /\b\d+(?:[.,]\d+)?%?\b/gu;

/** Identifier patterns, applied in priority order after blanking backticked code spans to avoid double-counting. */
export const IDENTIFIER_CODE_SPAN_PATTERN = /`[^`\r\n]+`/gu;
export const IDENTIFIER_PATH_PATTERN = /(?<![\w./-])(?:\.{0,2}\/[\w./-]+|(?:src|lib|libs|pkg|cmd|internal|include|vendor|deps|tests|bin|scripts|packages|apps|crates|modules|examples|net|os|io)\/[\w./-]+|[\w.-]+\/[\w.-]+\/[\w./-]*)/gu;
export const IDENTIFIER_CALL_PATTERN = /\b[A-Za-z_][A-Za-z0-9_]*\([^()\r\n]*\)/gu;
export const IDENTIFIER_SOURCE_FILE_PATTERN = /\b[\w-]+\.(?:c|h|cc|cpp|hpp|rs|go|py|rb|java|kt|js|mjs|ts|tsx|jsx|cs|swift|php|lua|sh|json|ya?ml|toml|md|ini|conf|cfg)\b/giu;
export const IDENTIFIER_SCREAMING_CASE_PATTERN = /\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/gu;
export const IDENTIFIER_SNAKE_CASE_PATTERN = /\b[A-Za-z0-9]+_[A-Za-z0-9_]+\b/gu;
export const IDENTIFIER_CAMEL_CASE_PATTERN = /\b[a-z]{2,}[A-Z][A-Za-z0-9]*\b/gu;
export const IDENTIFIER_PASCAL_CASE_PATTERN = /\b(?:[A-Z][a-z0-9]+){2,}\w*\b/gu;

/** Product and proper names written in camelCase/PascalCase/dot-js that are not code identifiers. */
export const IDENTIFIER_PRODUCT_ALLOWLIST: ReadonlySet<string> = new Set([
  'GitHub', 'GitLab', 'BitBucket', 'JavaScript', 'TypeScript', 'CoffeeScript', 'ActionScript', 'PowerShell', 'WebAssembly', 'WebKit',
  'WebSocket', 'WebSockets', 'YouTube', 'WordPress', 'LinkedIn', 'PayPal', 'DigitalOcean', 'CloudFront', 'CloudWatch', 'CloudFormation',
  'EventBridge', 'BigQuery', 'ClickHouse', 'OpenStack', 'OpenShift', 'OpenTelemetry', 'OpenSearch', 'OpenTofu', 'LibreOffice',
  'TensorFlow', 'PyTorch', 'NumPy', 'SciPy', 'SymPy', 'PyPy', 'LangChain', 'HashiCorp', 'JetBrains', 'WebStorm', 'PhpStorm', 'PyCharm',
  'ReSharper', 'NuGet', 'SonarQube', 'PagerDuty', 'PlanetScale', 'MkDocs', 'DevOps', 'GitOps', 'MacBook', 'AirPods', 'FaceTime',
  'PlayStation', 'SharePoint', 'OneDrive', 'VirtualBox', 'WireGuard', 'BitTorrent', 'SpriteKit', 'AppKit', 'MicroPython',
  'CircuitPython', 'DeepMind', 'HuggingFace', 'SoundCloud', 'NeoVim', 'MacPorts', 'RedisInsight', 'CouchBase', 'DragonFly',
  'PostgreSQL', 'SQLite', 'macOS', 'tvOS', 'watchOS', 'visionOS', 'bridgeOS', 'openSUSE', 'phpBB', 'cuDNN', 'cuBLAS',
  'Node.js', 'Next.js', 'Vue.js', 'Nuxt.js', 'React.js', 'Express.js', 'd3.js', 'three.js',
]);

export interface SentenceLengthSpread {
  readonly sentences: number;
  readonly min: number;
  readonly median: number;
  readonly max: number;
  readonly spread: number;
}

export interface ProseMeasures {
  readonly sentenceLength: SentenceLengthSpread;
  readonly apparatusPhrases: number;
  readonly quotationLeadIns: number;
  readonly identifiers: number;
  readonly identifiersPerHundredWords: number;
  readonly openingIsAnswer: boolean;
  readonly sections: number;
  readonly examples: number;
  readonly examplesPerSection: number;
  readonly numbers: number;
  readonly numbersPerSection: number;
  readonly judgements: number;
  readonly worthKnowingMarks: number;
}

export interface ProseMeasuresDelta {
  readonly sentenceLength: SentenceLengthSpread;
  readonly apparatusPhrases: number;
  readonly quotationLeadIns: number;
  readonly identifiers: number;
  readonly identifiersPerHundredWords: number;
  readonly openingIsAnswer: { readonly before: boolean; readonly after: boolean; readonly changed: boolean };
  readonly sections: number;
  readonly examples: number;
  readonly examplesPerSection: number;
  readonly numbers: number;
  readonly numbersPerSection: number;
  readonly judgements: number;
  readonly worthKnowingMarks: number;
}

export interface PageProseMeasures {
  readonly page: string;
  readonly measures: ProseMeasures;
}

export type ProsePageChange = 'unchanged' | 'changed' | 'added' | 'removed';

export interface PageProseDifference {
  readonly page: string;
  readonly change: ProsePageChange;
  readonly before: ProseMeasures | null;
  readonly after: ProseMeasures | null;
  readonly delta: ProseMeasuresDelta | null;
}

export type ProseMeasuresComparison =
  | {
      readonly state: 'compared';
      readonly against: { readonly runId: string; readonly revision: number; readonly pinnedRevision: string; readonly checkedAt: string };
      readonly pages: readonly PageProseDifference[];
      readonly draft: { readonly before: ProseMeasures; readonly after: ProseMeasures; readonly delta: ProseMeasuresDelta };
      readonly unreadableRuns: number;
      readonly unreadableCheckRecords: number;
    }
  | {
      readonly state: 'unknown';
      readonly why: string;
      readonly unreadableRuns: number;
      readonly unreadableCheckRecords: number;
    };

export interface ProseMeasuresReport {
  readonly pages: readonly PageProseMeasures[];
  readonly draft: ProseMeasures;
  readonly comparison: ProseMeasuresComparison;
}

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const produced = (value: unknown): value is Readonly<Record<string, unknown>> => isRecord(value) && isRecord(value['disposition']) && value['disposition']['kind'] === 'produced';
const round1 = (value: number): number => Math.round(value * 10) / 10;

const freshRegex = (pattern: RegExp): RegExp => new RegExp(pattern.source, pattern.flags);

/** Split a prose string into non-empty sentence strings. */
export function splitSentences(prose: string): string[] {
  return prose.split(SENTENCE_SPLIT_PATTERN).map((part) => part.trim()).filter((part) => part.length > 0);
}

/** Count words in a string using `WORD_SPLIT_PATTERN`. */
export function countWords(prose: string): number {
  return prose.match(WORD_SPLIT_PATTERN)?.length ?? 0;
}

/** Compute sentence-length spread over a list of prose strings. */
export function measureSentenceLength(texts: readonly string[]): SentenceLengthSpread {
  const lengths: number[] = [];
  for (const chunk of texts) {
    for (const sentence of splitSentences(chunk)) {
      const words = countWords(sentence);
      if (words > 0) lengths.push(words);
    }
  }
  if (lengths.length === 0) return { sentences: 0, min: 0, median: 0, max: 0, spread: 0 };
  lengths.sort((a, b) => a - b);
  const n = lengths.length;
  const min = lengths[0]!;
  const max = lengths[n - 1]!;
  const median = n % 2 === 1 ? lengths[(n - 1) / 2]! : (lengths[n / 2 - 1]! + lengths[n / 2]!) / 2;
  return { sentences: n, min, median, max, spread: max - min };
}

/** Count apparatus phrases in a prose string. */
export function countApparatusPhrases(prose: string): number {
  return prose.match(freshRegex(APPARATUS_PHRASE_PATTERN))?.length ?? 0;
}

/** Count quotation lead-ins in a prose string. */
export function countQuotationLeadIns(prose: string): number {
  return prose.match(freshRegex(QUOTATION_LEAD_IN_PATTERN))?.length ?? 0;
}

/** Count code identifiers in a prose string without double-counting overlapping patterns. */
export function countIdentifiers(prose: string): number {
  let remaining = prose;
  let total = 0;
  const blank = (pattern: RegExp, allow?: ReadonlySet<string>): void => {
    remaining = remaining.replace(freshRegex(pattern), (match) => {
      if (allow !== undefined && allow.has(match)) return match;
      total += 1;
      return ' '.repeat(match.length);
    });
  };
  blank(IDENTIFIER_CODE_SPAN_PATTERN);
  blank(IDENTIFIER_PATH_PATTERN);
  blank(IDENTIFIER_CALL_PATTERN);
  blank(IDENTIFIER_SOURCE_FILE_PATTERN, IDENTIFIER_PRODUCT_ALLOWLIST);
  blank(IDENTIFIER_SCREAMING_CASE_PATTERN);
  blank(IDENTIFIER_SNAKE_CASE_PATTERN);
  blank(IDENTIFIER_CAMEL_CASE_PATTERN, IDENTIFIER_PRODUCT_ALLOWLIST);
  blank(IDENTIFIER_PASCAL_CASE_PATTERN, IDENTIFIER_PRODUCT_ALLOWLIST);
  return total;
}

/** Whether an opening prose string begins with a direct answer rather than a question or meta-talk framing. */
export function isOpeningAnswer(firstProse: string | undefined): boolean {
  if (firstProse === undefined) return false;
  const first = splitSentences(firstProse)[0];
  if (first === undefined || countWords(first) === 0) return false;
  if (OPENING_QUESTION_PATTERN.test(first)) return false;
  if (OPENING_NON_ANSWER_PATTERN.test(first)) return false;
  return true;
}

/** Count prose example phrases in a string. */
export function countExamplePhrases(prose: string): number {
  return prose.match(freshRegex(EXAMPLE_PHRASE_PATTERN))?.length ?? 0;
}

/** Count concrete numeric tokens in a string. */
export function countNumbers(prose: string): number {
  return prose.match(freshRegex(NUMBER_PATTERN))?.length ?? 0;
}

/** Accumulator for one page's or the whole draft's prose blocks and counts. */
export class ProseAccumulator {
  readonly texts: string[] = [];
  firstProse: string | undefined = undefined;
  sections = 0;
  hasNonSectionUnit = false;
  analogyElements = 0;
  judgements = 0;
  worthKnowingMarks = 0;

  addBlock(block: unknown): void {
    if (!isRecord(block)) return;
    if (block['kind'] !== undefined) {
      if (block['kind'] === 'analogy') this.analogyElements += 1;
      return;
    }
    const own = text(block['text']);
    if (own !== undefined && own.trim().length > 0) {
      this.texts.push(own);
      if (this.firstProse === undefined) this.firstProse = own;
    }
    if (isJudgement(block)) this.judgements += 1;
    if (block[WORTH_KNOWING_FIELD] === true) this.worthKnowingMarks += 1;
    for (const child of list(block['children'])) {
      if (!isRecord(child)) continue;
      const childText = text(child['text']);
      if (childText !== undefined && childText.trim().length > 0) {
        this.texts.push(childText);
        if (this.firstProse === undefined) this.firstProse = childText;
      }
      if (isJudgement(child)) this.judgements += 1;
      if (child[WORTH_KNOWING_FIELD] === true) this.worthKnowingMarks += 1;
    }
  }

  addSection(doc: Readonly<Record<string, unknown>>, section: Readonly<Record<string, unknown>>): void {
    this.sections += 1;
    for (const entry of list(section['paragraphs'])) this.addBlock(entry);
    if (!hasSubsectionForm(doc['schemaVersion'])) return;
    for (const subsection of list(section['subsections'])) {
      if (!isRecord(subsection)) continue;
      this.addBlock(subsection['answer']);
      for (const entry of list(subsection['paragraphs'])) this.addBlock(entry);
    }
  }

  addDeepDive(dive: Readonly<Record<string, unknown>>): void {
    this.sections += 1;
    for (const entry of list(dive['paragraphs'])) this.addBlock(entry);
  }

  addOverviewBlock(block: unknown): void {
    if (!isRecord(block)) return;
    this.hasNonSectionUnit = true;
    this.addBlock(block);
  }

  measures(): ProseMeasures {
    const sentenceLength = measureSentenceLength(this.texts);
    let words = 0;
    let apparatusPhrases = 0;
    let quotationLeadIns = 0;
    let identifiers = 0;
    let examplePhrases = 0;
    let numbers = 0;
    for (const chunk of this.texts) {
      words += countWords(chunk);
      apparatusPhrases += countApparatusPhrases(chunk);
      quotationLeadIns += countQuotationLeadIns(chunk);
      identifiers += countIdentifiers(chunk);
      examplePhrases += countExamplePhrases(chunk);
      numbers += countNumbers(chunk);
    }
    const effectiveSections = this.sections > 0 ? this.sections : this.hasNonSectionUnit ? 1 : 0;
    const examples = examplePhrases + this.analogyElements;
    return {
      sentenceLength,
      apparatusPhrases,
      quotationLeadIns,
      identifiers,
      identifiersPerHundredWords: words === 0 ? 0 : round1((identifiers * 100) / words),
      openingIsAnswer: isOpeningAnswer(this.firstProse),
      sections: effectiveSections,
      examples,
      examplesPerSection: effectiveSections === 0 ? 0 : round1(examples / effectiveSections),
      numbers,
      numbersPerSection: effectiveSections === 0 ? 0 : round1(numbers / effectiveSections),
      judgements: this.judgements,
      worthKnowingMarks: this.worthKnowingMarks,
    };
  }
}

/** Validate a stored `ProseMeasures` object read back from a check record, or return undefined. */
export function storedProseMeasures(value: unknown): ProseMeasures | undefined {
  if (!isRecord(value) || !isRecord(value['sentenceLength'])) return undefined;
  const sl = value['sentenceLength'];
  const nonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  const nonNegFinite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (![sl['sentences'], sl['min'], sl['max'], sl['spread']].every(nonNegInt) || !nonNegFinite(sl['median'])) return undefined;
  if (![value['apparatusPhrases'], value['quotationLeadIns'], value['identifiers'], value['sections'], value['examples'], value['numbers'], value['judgements'], value['worthKnowingMarks']].every(nonNegInt)) return undefined;
  if (![value['identifiersPerHundredWords'], value['examplesPerSection'], value['numbersPerSection']].every(nonNegFinite)) return undefined;
  if (typeof value['openingIsAnswer'] !== 'boolean') return undefined;
  return {
    sentenceLength: {
      sentences: sl['sentences'] as number,
      min: sl['min'] as number,
      median: sl['median'] as number,
      max: sl['max'] as number,
      spread: sl['spread'] as number,
    },
    apparatusPhrases: value['apparatusPhrases'] as number,
    quotationLeadIns: value['quotationLeadIns'] as number,
    identifiers: value['identifiers'] as number,
    identifiersPerHundredWords: value['identifiersPerHundredWords'] as number,
    openingIsAnswer: value['openingIsAnswer'] as boolean,
    sections: value['sections'] as number,
    examples: value['examples'] as number,
    examplesPerSection: value['examplesPerSection'] as number,
    numbers: value['numbers'] as number,
    numbersPerSection: value['numbersPerSection'] as number,
    judgements: value['judgements'] as number,
    worthKnowingMarks: value['worthKnowingMarks'] as number,
  };
}

/** Difference between two `ProseMeasures` values (after minus before). */
export function diffProseMeasures(before: ProseMeasures, after: ProseMeasures): ProseMeasuresDelta {
  return {
    sentenceLength: {
      sentences: after.sentenceLength.sentences - before.sentenceLength.sentences,
      min: after.sentenceLength.min - before.sentenceLength.min,
      median: round1(after.sentenceLength.median - before.sentenceLength.median),
      max: after.sentenceLength.max - before.sentenceLength.max,
      spread: after.sentenceLength.spread - before.sentenceLength.spread,
    },
    apparatusPhrases: after.apparatusPhrases - before.apparatusPhrases,
    quotationLeadIns: after.quotationLeadIns - before.quotationLeadIns,
    identifiers: after.identifiers - before.identifiers,
    identifiersPerHundredWords: round1(after.identifiersPerHundredWords - before.identifiersPerHundredWords),
    openingIsAnswer: {
      before: before.openingIsAnswer,
      after: after.openingIsAnswer,
      changed: before.openingIsAnswer !== after.openingIsAnswer,
    },
    sections: after.sections - before.sections,
    examples: after.examples - before.examples,
    examplesPerSection: round1(after.examplesPerSection - before.examplesPerSection),
    numbers: after.numbers - before.numbers,
    numbersPerSection: round1(after.numbersPerSection - before.numbersPerSection),
    judgements: after.judgements - before.judgements,
    worthKnowingMarks: after.worthKnowingMarks - before.worthKnowingMarks,
  };
}

/** Whether a `ProseMeasuresDelta` represents zero change across every measure. */
export function proseMeasuresUnchanged(delta: ProseMeasuresDelta): boolean {
  return delta.sentenceLength.sentences === 0
    && delta.sentenceLength.min === 0
    && delta.sentenceLength.median === 0
    && delta.sentenceLength.max === 0
    && delta.sentenceLength.spread === 0
    && delta.apparatusPhrases === 0
    && delta.quotationLeadIns === 0
    && delta.identifiers === 0
    && delta.identifiersPerHundredWords === 0
    && !delta.openingIsAnswer.changed
    && delta.sections === 0
    && delta.examples === 0
    && delta.examplesPerSection === 0
    && delta.numbers === 0
    && delta.numbersPerSection === 0
    && delta.judgements === 0
    && delta.worthKnowingMarks === 0;
}

/** Compare two sets of page prose measures and draft totals page by page (pure). */
export function compareProseMeasures(
  before: { readonly pages: readonly PageProseMeasures[]; readonly draft: ProseMeasures },
  after: { readonly pages: readonly PageProseMeasures[]; readonly draft: ProseMeasures },
): { readonly pages: readonly PageProseDifference[]; readonly draft: { readonly before: ProseMeasures; readonly after: ProseMeasures; readonly delta: ProseMeasuresDelta } } {
  const earlier = new Map(before.pages.map((entry) => [entry.page, entry.measures]));
  const later = new Map(after.pages.map((entry) => [entry.page, entry.measures]));
  const pages: PageProseDifference[] = after.pages.map((entry) => {
    const was = earlier.get(entry.page);
    if (was === undefined) return { page: entry.page, change: 'added', before: null, after: entry.measures, delta: null };
    const delta = diffProseMeasures(was, entry.measures);
    return { page: entry.page, change: proseMeasuresUnchanged(delta) ? 'unchanged' : 'changed', before: was, after: entry.measures, delta };
  });
  for (const entry of before.pages) {
    if (!later.has(entry.page)) pages.push({ page: entry.page, change: 'removed', before: entry.measures, after: null, delta: null });
  }
  return {
    pages,
    draft: { before: before.draft, after: after.draft, delta: diffProseMeasures(before.draft, after.draft) },
  };
}

/** Compute prose measures per narrative page and for the whole draft directly from a parsed draft. */
export function proseMeasuresOfDraft(
  subject: unknown,
  placement: { readonly polePages: readonly (string | null)[]; readonly sectionPage: (i: number) => string | null; readonly deepDivePage: (id: string) => string },
): { readonly pages: readonly PageProseMeasures[]; readonly draft: ProseMeasures } {
  const doc: Readonly<Record<string, unknown>> = isRecord(subject) ? subject : {};
  const pages = new Map<string, ProseAccumulator>();
  const page = (name: string): ProseAccumulator => {
    let acc = pages.get(name);
    if (acc === undefined) { acc = new ProseAccumulator(); pages.set(name, acc); }
    return acc;
  };
  const draft = new ProseAccumulator();
  page('index.html');
  for (const name of placement.polePages) if (name !== null) page(name);
  const sections = list(doc['sections']);
  const dives = list(doc['deepDives']);
  const divePages = dives.map((dive) => (produced(dive) ? placement.deepDivePage(text(dive['id']) ?? '') : null));
  for (const name of divePages) if (name !== null) page(name);

  const hero = heroOf(doc);
  for (const block of [doc['introduction'], hero?.form === 'omitted' ? hero.value : undefined]) {
    if (!isRecord(block)) continue;
    page('index.html').addOverviewBlock(block);
    draft.addOverviewBlock(block);
  }
  sections.forEach((section, i) => {
    if (!produced(section)) return;
    draft.addSection(doc, section);
    const at = placement.sectionPage(i);
    if (at !== null) page(at).addSection(doc, section);
  });
  dives.forEach((dive, i) => {
    if (!produced(dive)) return;
    draft.addDeepDive(dive);
    page(divePages[i]!).addDeepDive(dive);
  });

  return {
    pages: [...pages].map(([name, acc]) => ({ page: name, measures: acc.measures() })),
    draft: draft.measures(),
  };
}

// --- Review report formatting (`review.html`, which also reaches the design reviewer) ----------------------------------------------

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
const yesNo = (b: boolean): string => (b ? 'yes' : 'no');
const answerDeltaText = (d: ProseMeasuresDelta['openingIsAnswer']): string => (d.changed ? `${yesNo(d.before)} -> ${yesNo(d.after)}` : `unchanged (${yesNo(d.after)})`);

const formatSummary = (m: ProseMeasures): string =>
  `Sentences ${m.sentenceLength.sentences} (min ${m.sentenceLength.min}, median ${m.sentenceLength.median}, max ${m.sentenceLength.max}, spread ${m.sentenceLength.spread}); `
  + `apparatus ${m.apparatusPhrases}; quotation lead-ins ${m.quotationLeadIns}; `
  + `identifiers/100w ${m.identifiersPerHundredWords} (${m.identifiers}); `
  + `opening is answer: ${yesNo(m.openingIsAnswer)}; `
  + `examples/section ${m.examplesPerSection} (${m.examples}/${m.sections}); `
  + `numbers/section ${m.numbersPerSection} (${m.numbers}/${m.sections}); `
  + `judgements ${m.judgements}; worth knowing marks ${m.worthKnowingMarks}.`;

const formatDetails = (m: ProseMeasures, delta: ProseMeasuresDelta | null, statusNote?: string): string[] => {
  const d = delta;
  return [
    ...(statusNote === undefined ? [] : [statusNote]),
    `Sentence-length spread: ${m.sentenceLength.min}–${m.sentenceLength.max} words (median ${m.sentenceLength.median}, spread ${m.sentenceLength.spread}, ${m.sentenceLength.sentences} sentences)${d === null ? '' : ` [delta: spread ${signed(d.sentenceLength.spread)}, median ${signed(d.sentenceLength.median)}, sentences ${signed(d.sentenceLength.sentences)}]`}`,
    `Apparatus phrases: ${m.apparatusPhrases}${d === null ? '' : ` [delta: ${signed(d.apparatusPhrases)}]`}`,
    `Quotation lead-ins: ${m.quotationLeadIns}${d === null ? '' : ` [delta: ${signed(d.quotationLeadIns)}]`}`,
    `Identifiers per hundred words: ${m.identifiersPerHundredWords} (${m.identifiers} total)${d === null ? '' : ` [delta: ${signed(d.identifiersPerHundredWords)}/100w, ${signed(d.identifiers)} total]`}`,
    `Opening is an answer: ${yesNo(m.openingIsAnswer)}${d === null ? '' : ` [delta: ${answerDeltaText(d.openingIsAnswer)}]`}`,
    `Examples per section: ${m.examplesPerSection} (${m.examples} across ${m.sections} ${m.sections === 1 ? 'section' : 'sections'})${d === null ? '' : ` [delta: ${signed(d.examplesPerSection)}/section, ${signed(d.examples)} total]`}`,
    `Numbers per section: ${m.numbersPerSection} (${m.numbers} across ${m.sections} ${m.sections === 1 ? 'section' : 'sections'})${d === null ? '' : ` [delta: ${signed(d.numbersPerSection)}/section, ${signed(d.numbers)} total]`}`,
    `Judgements: ${m.judgements}${d === null ? '' : ` [delta: ${signed(d.judgements)}]`}`,
    `Worth knowing marks: ${m.worthKnowingMarks}${d === null ? '' : ` [delta: ${signed(d.worthKnowingMarks)}]`}`,
  ];
};

/** The review page's group (REQ-polaris-generation-034 version 2.105): per-page prose measures and their run-over-run difference.
 * Inferred, advice alone: never shown to the author and never sets readiness. */
export function proseMeasuresGroup(report: ProseMeasuresReport): LocalPageGroup {
  const heading = 'Prose measures';
  const note = `Model-free counts over each narrative page of the draft (rule \`${PROSE_MEASURES_RULE.id}\` version ${PROSE_MEASURES_RULE.version}): Inferred, advice alone; never shown to the author and never sets readiness.`;
  const items: LocalPageItem[] = [];
  const { comparison } = report;

  if (comparison.state === 'compared') {
    items.push({
      id: 'review/prose-measures/comparison',
      marking: 'inferred',
      unknownReason: null,
      title: 'Draft summary and run-over-run comparison',
      text: `Compared with previous run ${comparison.against.runId} (revision ${comparison.against.revision}, checked ${comparison.against.checkedAt}). ${formatSummary(report.draft)}`,
      details: [
        ...formatDetails(report.draft, comparison.draft.delta),
        ...(comparison.unreadableRuns > 0 ? [`Unreadable runs skipped in state root: ${comparison.unreadableRuns}`] : []),
        ...(comparison.unreadableCheckRecords > 0 ? [`Unreadable check records skipped in state root: ${comparison.unreadableCheckRecords}`] : []),
      ],
      sourceIds: [],
    });
    const byPage = new Map(comparison.pages.map((entry) => [entry.page, entry]));
    report.pages.forEach((entry, index) => {
      const diff = byPage.get(entry.page);
      const statusNote = diff === undefined || diff.change === 'added'
        ? 'Change from previous run: added (page absent from previous run).'
        : diff.change === 'unchanged'
          ? 'Change from previous run: unchanged.'
          : 'Change from previous run: changed.';
      items.push({
        id: `review/prose-measures/page/${index}`,
        marking: 'inferred',
        unknownReason: null,
        title: entry.page,
        text: formatSummary(entry.measures),
        details: formatDetails(entry.measures, diff?.delta ?? null, statusNote),
        sourceIds: [],
      });
    });
    comparison.pages.filter((entry) => entry.change === 'removed').forEach((entry, index) => {
      items.push({
        id: `review/prose-measures/removed/${index}`,
        marking: 'inferred',
        unknownReason: null,
        title: `${entry.page} (removed)`,
        text: `Present in previous run ${comparison.against.runId}, absent from this run. Previous: ${formatSummary(entry.before!)}`,
        details: formatDetails(entry.before!, null, 'Change from previous run: removed.'),
        sourceIds: [],
      });
    });
  } else {
    items.push({
      id: 'review/prose-measures/comparison',
      marking: 'unknown',
      unknownReason: 'missing-evidence',
      title: 'Run-over-run comparison',
      text: `Change from the previous run is Unknown at this render: ${comparison.why}.`,
      details: [
        `This run's draft summary: ${formatSummary(report.draft)}`,
        ...(comparison.unreadableRuns > 0 ? [`Unreadable runs skipped in state root: ${comparison.unreadableRuns}`] : []),
        ...(comparison.unreadableCheckRecords > 0 ? [`Unreadable check records skipped in state root: ${comparison.unreadableCheckRecords}`] : []),
      ],
      sourceIds: [],
    });
    report.pages.forEach((entry, index) => {
      items.push({
        id: `review/prose-measures/page/${index}`,
        marking: 'inferred',
        unknownReason: null,
        title: entry.page,
        text: formatSummary(entry.measures),
        details: formatDetails(entry.measures, null, 'Previous run: unavailable (Unknown).'),
        sourceIds: [],
      });
    });
  }

  return {
    id: 'review-prose-measures',
    heading,
    note,
    columns: ['Page', 'Measures and change from previous run'],
    empty: 'None.',
    items,
  };
}

/** Add the prose-measures group to `review.html`, immediately before `review-design` (version 2.105). */
export function withProseMeasures(pages: readonly LocalPage[], report: ProseMeasuresReport): readonly LocalPage[] {
  return pages.map((page) => (page.path !== 'review.html' ? page : {
    ...page,
    groups: page.groups.flatMap((group) => (group.id === 'review-design' ? [proseMeasuresGroup(report), group] : [group])),
  }));
}
