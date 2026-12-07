import type { QuantitativeCharts } from './quantitative-chart.js';
import type { LocalProfileFlamegraphs } from './profile-flamegraph.js';
import type { DossierDraft, DraftParagraph, EpistemicMarking } from './draft-model.js';

/**
 * What the multi-page dossier renderer takes for an operator-agent run
 * (REQ-polaris-generation-034, 036; design "Command surface", `render`).
 * Types only. `packages/polaris-dossier` derives every value at the render
 * step from objects it re-reads and re-hashes; the renderer lays them out,
 * escaped, in the human pages and the machine view alike, and decides no
 * label itself.
 */

/** The one named region of every page that a later render may change without retiring a rendered-design review. */
export const REVIEW_STATUS_REGION = 'review-status';
/** Exact banner printed on every rendered HTML page of a fast-mode run (R5 S4, syzygy-5dhm.34). */
export const FAST_MODE_BANNER = 'Draft, not reviewed: no independent inventory, no fidelity or design review' as const;
/** The region's opening tag, exactly as the renderer writes it. */
export const REVIEW_STATUS_REGION_OPEN = `<aside class="review-status" data-review-status-region="${REVIEW_STATUS_REGION}" aria-label="Review status">`;
/** The region item carrying the run's one cost line (REQ-polaris-generation-033 version 2.45): the review page's region alone shows it. */
export const COST_STATUS_ID = 'review-status/cost';
/** The newcomer reader probe's line in the review-status region (REQ-polaris-generation-035 version 2.82); its per-question lines take
 * this identifier and a slash as their prefix. */
export const NEWCOMER_STATUS_ID = 'review-status/newcomer';
/** Whether a review-status item is shown on the review page alone: the cost line, and each newcomer answer. */
export const reviewPageOnly = (id: string): boolean => id === COST_STATUS_ID || id.startsWith(`${NEWCOMER_STATUS_ID}/`);

/**
 * The page with its review-status region removed, or undefined unless the page
 * holds exactly one. The region's items are escaped text, so its first
 * `</aside>` closes it.
 */
export function withoutReviewStatusRegion(html: string): string | undefined {
  const start = html.indexOf(REVIEW_STATUS_REGION_OPEN);
  if (start === -1 || html.indexOf(REVIEW_STATUS_REGION_OPEN, start + 1) !== -1) return undefined;
  const close = html.indexOf('</aside>', start);
  if (close === -1) return undefined;
  return html.slice(0, start) + html.slice(close + '</aside>'.length);
}

/** RFC7-10's anchor of a quotation or a source page: an evidence artifact identifier with integrity digest. */
export interface EvidenceAnchor {
  readonly targetClass: 'evidence-artifact-identifier-with-integrity-digest';
  /** The blob's object identifier as Syzygy recomputed it from the bytes it read: the owning identifier and the integrity digest at once. */
  readonly identifier: string;
  /** The hash algorithm the consented revision's identifier is written in. */
  readonly algorithm: 'sha1' | 'sha256';
  /** The span's UTF-8 byte range in the blob, `[start, end)`; null for the whole blob. */
  readonly fragment: { readonly start: number; readonly end: number } | null;
  /** The pinned revision. */
  readonly targetState: string;
  /** The repository path, shown beside the anchor as a label, never as its identity. */
  readonly pathLabel: string;
}

export type LocalSegment =
  | { readonly kind: 'prose'; readonly text: string }
  /** A quotation Syzygy located at this render in a blob it read and verified: Syzygy's own bytes, never the agent's copy. `sourceId`
   * names the source (or piece) the span starts in; `start` and `end` are UTF-8 byte offsets into the whole blob. */
  | { readonly kind: 'quotation'; readonly sourceId: string; readonly start: number; readonly end: number; readonly text: string; readonly anchor: EvidenceAnchor }
  /** A quotation from a blob screening excluded: not verified, and none of its text is shown. */
  | { readonly kind: 'withheld'; readonly reason: 'excluded-content' };

/** One claim block of the draft as it renders: its marking, decided by the caller, and its text as segments. */
export interface LocalBlock {
  readonly marking: EpistemicMarking | 'non-normative';
  /** The RFC2-24 reason of an Unknown block; null otherwise. */
  readonly unknownReason: string | null;
  /** Why the block carries its marking. */
  readonly basis: string;
  readonly segments: readonly LocalSegment[];
  /** The commands a claim resting on execution names, as the agent reported them (Inferred, self-reported). */
  readonly executions: readonly { readonly id: string; readonly command: string }[];
  /** Dossier spec v1.5: `uncited` for an Inferred block the draft marks as a judgement and that cites nothing, `cited` for a marked block
   * that cites; absent for an unmarked block. */
  readonly judgement?: 'uncited' | 'cited';
  /** A withheld item (v1.5): every span it cites, or a span it quotes, is withheld. Its segments are Syzygy's words, never the agent's. */
  readonly withheld?: WithheldNote;
  /** A block citing both admitted and withheld spans, not a withheld item: how many of its cited spans are withheld. */
  readonly withheldSpans?: number;
  /** A secret detector matches the block's own text (the index-and-task-routes change): its segments are Syzygy's words, it names
   * nothing in the generated index, and a route step that is one shows no file and no dossier link. */
  readonly secretMatched?: true;
}

/** The spans a text writes between two backticks on one line, in order: the one pairing rule the generated index and its secret
 * screening share. Callers pass one prose segment at a time, so a backtick never pairs across a quotation. */
export function backtickSpans(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(/`([^`\n]+)`/gu)) out.push(match[1]!);
  return out;
}

/** What Syzygy says of a withheld item: how many withheld sources it rests on, and those it may name. A path a secret detector matches is
 * counted and never named. */
export interface WithheldNote {
  readonly sources: number;
  readonly named: readonly string[];
}

/** Dossier spec v1.5's counts, disclosed in the appendix and the machine form. `null` where the count rests on a record that does not
 * count at this render (the withheld inventory entries, while no fidelity review counts). */
export interface LocalCounts {
  readonly uncitedJudgements: number;
  readonly withheldItems: number;
  readonly withheldExcerpts: number;
  readonly withheldInventoryEntries: number | null;
}

/** A line of the run disclosure or of the review-status region, with the label its content carries (null for a plain statement of
 * what Syzygy did or did not do). */
export interface LocalDisclosureItem {
  readonly id: string;
  readonly text: string;
  readonly label: 'Observed' | 'Inferred' | 'Unknown' | null;
}

/** A labelled record on one of the run's own pages (understanding, discovery, clarifications, executions, review). Its `id` carries a
 * `/`, so it never equals a draft block's. */
export interface LocalPageItem {
  readonly id: string;
  readonly marking: EpistemicMarking;
  readonly unknownReason: string | null;
  readonly title: string | null;
  readonly text: string;
  readonly details: readonly string[];
  /** Screened identifiers kept with the other record details in a report. */
  readonly identifiers?: readonly string[];
  /** Sources with a page that the item cites. */
  readonly sourceIds: readonly string[];
  /** A v25 glossary entry's term as the draft writes it (REQ-polaris-generation-034 version 2.76): the entry is titled and linked by it and
   * its `aliases`, never by its id. Absent for every other item, so an earlier draft renders as before. */
  readonly term?: string;
  readonly aliases?: readonly string[];
}

export interface LocalPageGroup {
  readonly id: string;
  readonly heading: string;
  /** What the group is and how it is labelled, stated above it. */
  readonly note: string;
  readonly items: readonly LocalPageItem[];
  readonly columns?: readonly [subject: string, detail: string];
  /** Shown when the group holds no item. */
  readonly empty: string;
}

export interface LocalPage {
  /** A `isDossierPagePath` at depth 1 (one segment). */
  readonly path: string;
  readonly title: string;
  readonly intro: string;
  readonly groups: readonly LocalPageGroup[];
  readonly report?: {
    readonly answer: string;
    readonly counts: readonly { readonly label: string; readonly value: number | string }[];
  };
}

/** RFC7-20 as the owner's reading applies it to an operator-computed draft: the editorial-draft state only while every condition holds. */
export type LocalDraftLayer =
  | {
    readonly state: 'editorial-draft';
    /** The in-force record of the owner's reading the run relies on. */
    readonly ruling?: string;
    /** The generated prose's inference provenance: the operator-declared model identity and version. */
    readonly inferenceProvenance: { readonly provider?: string; readonly modelIdentity: string; readonly modelVersion: string | null; readonly declaredBy: 'operator'; readonly label: 'Inferred' };
  }
  | { readonly state: 'unknown'; readonly reason: 'unconsented-source-or-provider' | 'missing-declaration'; readonly why: readonly string[] };

/** One derived structural fact as a render reads it from the kept record (REQ-polaris-generation-034 version 2.3), with the currency
 * outcome the render decided: Observed only while the bound declared for its rule and version holds. */
export interface LocalDerivedFact {
  readonly id: string;
  readonly fact: 'tree-root' | 'top-level-unit' | 'contains';
  readonly rule: string;
  readonly ruleVersion: number;
  /** `.` for the root; a directory's raw first path segment otherwise. */
  readonly path: string;
  /** Files at the root (`tree-root`) or under the directory (`top-level-unit`); null for `contains`. */
  readonly count: number | null;
  /** A containment's target fact; null for any other fact. */
  readonly to: string | null;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: null | 'no-currency-bound-declared' | 'stale-beyond-currency-bound';
}

/** The derived-structure region of the landing page and its record, as the render decided them. */
export type LocalDerivedStructure =
  | {
    readonly state: 'derived';
    /** The render's pinned revision. */
    readonly revision: string;
    /** The record's own revision and capture instant: the figure's snapshot and as-of instant. */
    readonly recordRevision: string;
    readonly capturedAt: string;
    /** The kept record's exact text, published unchanged as `derived-structure.json`, and the SHA-256 of its bytes. */
    readonly recordText: string;
    readonly sha256: string;
    readonly currencyPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string } | null;
    readonly facts: readonly LocalDerivedFact[];
    readonly unitsNotListed: number;
    /** The render's own re-derivation of the tree (version 2.9), never the record's counts: what the directory map's coverage line counts. */
    readonly tree: LocalTreeCounts;
    /** Whether the record's `files`, `secretPathsLeftOut` and `submodules` each equal the re-derivation's (version 2.9). */
    readonly countsMatch: boolean;
  }
  | {
    /** `missing`: nothing stands at the draft revision's derived-record path; `unusable` (version 2.10): something does that is no
     * readable record, or the path cannot be examined; `unknown`: the record states it, or the render cannot list the tree. */
    readonly state: 'missing' | 'unusable' | 'unknown';
    readonly revision: string;
    readonly unknownReason: 'missing-evidence' | 'source-uncaptured-or-unreachable';
  };

/** The counts a render re-derives from the tree it lists (version 2.9): blob entries (`files`), files at the root, the listed top-level
 * directories and the files under them, the directories counted and not listed, secret-matching paths and submodules. */
export interface LocalTreeCounts {
  readonly files: number;
  readonly rootFiles: number;
  readonly unitsListed: number;
  readonly unitFiles: number;
  readonly unitsNotListed: number;
  readonly secretPathsLeftOut: number;
  readonly submodules: number;
}

/** The declared manifest facts a render derives itself (REQ-polaris-generation-034 versions 2.7 and 2.9 and the infrastructure recognizers), in the shape
 * `packages/polaris-dossier`'s `deriveManifestFacts` gives them; never read from a stored check record. */
export interface LocalManifestFileEntry {
  readonly path: string;
  readonly epistemic: 'inferred' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly facts: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalManifestRecognizerEntry {
  readonly rule: string;
  readonly ruleVersion: number;
  readonly label: 'inferred';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly inferred: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly facts: number;
  readonly files: readonly LocalManifestFileEntry[];
  readonly filesNotListed: number;
}
export interface LocalManifestFact {
  readonly id: string;
  readonly fact: string;
  readonly rule: string;
  readonly ruleVersion: number;
  readonly path: string;
  readonly lines: readonly [number, number];
  readonly epistemic: 'inferred';
  readonly [member: string]: unknown;
}
/** The member's coverage remainder (infrastructure recognizers): the blob entries no recognizer names as a candidate, by place. */
export interface LocalManifestRemainder {
  readonly files: number;
  readonly secretPathsLeftOut: number;
  readonly candidates: number;
  readonly notCandidates: number;
  readonly places: readonly { readonly place: string | null; readonly files: number; readonly notCandidates: number }[];
  readonly placesNotListed: number;
  readonly filesInPlacesNotListed: number;
  readonly notCandidatesInPlacesNotListed: number;
}
export type LocalManifestFacts =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly recognizers: readonly LocalManifestRecognizerEntry[];
    readonly facts: readonly LocalManifestFact[];
    readonly factsNotListed: number;
    readonly remainder: LocalManifestRemainder;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };

/** How many boxes one computed map's figure may hold (REQ-polaris-generation-034 version 2.9): the renderer's map bound, and the bound past
 * which the deployment view (version 2.77) is `too-many`, one constant so that a `drawn` view is always renderable. */
export const COMPUTED_MAP_MAX_BOXES = 25;

/** The deployment view of rule `deployment-view` version 1 (REQ-polaris-generation-034 version 2.77): boxes and arrows projected from the
 * Compose, Kubernetes and Terraform facts of `manifestFacts`, each keeping its fact's identity, one of four states, and the first reason
 * that applies, or null: with no box a reason makes the state `unknown`, and with boxes it makes the view partial. `arrows` is empty unless
 * the state is `drawn`, and `boxes` empty unless it is `drawn` or `too-many`. */
export interface LocalDeploymentView {
  readonly state: 'drawn' | 'too-many' | 'none-declared' | 'unknown';
  readonly reason: 'manifests' | 'withheld' | 'set-apart' | 'unread' | 'values-left-out' | 'not-listed' | null;
  readonly boxes: readonly { readonly id: string; readonly label: string }[];
  readonly arrows: readonly { readonly id: string; readonly from: string; readonly to: string }[];
}

const TEST_NAMES_PRIMARY_REASONS = {
  'path-not-citable': 'mapping-coverage-absent',
  'symbolic-link': 'mapping-coverage-absent',
  'denied-path': 'excluded-content',
  'unknown-extraction-class': 'excluded-content',
  'class-not-consented': 'unconsented-source-or-provider',
  'over-read-limit': 'mapping-coverage-absent',
  'object-read-refused': 'source-uncaptured-or-unreachable',
  'not-utf8-text': 'excluded-content',
  'too-large': 'mapping-coverage-absent',
  'secret-detector-match': 'excluded-content',
  'active-content': 'excluded-content',
  'redacted-body': 'excluded-content',
  unparsed: 'mapping-coverage-absent',
} as const;

export type TestNamesUnknownReason = keyof typeof TEST_NAMES_PRIMARY_REASONS;
export type TestNamesPrimaryReason = typeof TEST_NAMES_PRIMARY_REASONS[TestNamesUnknownReason];

/** Resolve a file's local disposition to its primary RFC2-24 reason. */
export function testNamesPrimaryReason(reason: string | null): TestNamesPrimaryReason {
  if (reason === null || !Object.hasOwn(TEST_NAMES_PRIMARY_REASONS, reason)) {
    throw new Error('test names: a file reason this version does not name');
  }
  return TEST_NAMES_PRIMARY_REASONS[reason as TestNamesUnknownReason];
}

export interface LocalTestNamesUnknownCount {
  readonly reason: TestNamesPrimaryReason;
  readonly files: number;
  readonly filesNotListed: number;
}

/** The declared test names this render derived itself (REQ-polaris-generation-034 version 2.42): four lexical recognizers' names in the
 * admitted test files of the pinned tree, each Inferred, mapped to its unit by rule `top-level-unit`. */
export interface LocalTestNamesFile {
  readonly path: string;
  readonly epistemic: 'inferred' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly names: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalTestNamesRecognizer {
  readonly rule: string;
  readonly ruleVersion: number;
  readonly label: 'inferred';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly inferred: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly names: number;
  readonly files: readonly LocalTestNamesFile[];
  readonly filesNotListed: number;
  readonly unknownByReason?: readonly LocalTestNamesUnknownCount[];
}
export interface LocalTestName {
  readonly id: string;
  readonly name: string;
  readonly kind: 'test' | 'suite';
  readonly rule: string;
  readonly ruleVersion: number;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly epistemic: 'inferred';
}
export type LocalTestNames =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly recognizers: readonly LocalTestNamesRecognizer[];
    readonly units: readonly { readonly unit: string | null; readonly files: number; readonly names: number; readonly byRule: Readonly<Record<string, number>> }[];
    readonly unitsNotListed: number;
    readonly names: readonly LocalTestName[];
    readonly namesNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The size and coverage this render computed itself (REQ-polaris-generation-034 version 2.70): the pinned tree in first-party bytes by
 * rule `first-party-bytes` version 1, its three coverage bands, the size tier rule `size-tier` version 1 picks and the parts rule
 * `size-partition` version 1 gives. A private repository's files are counted and none is sized. Inferred. */
export type LocalSizeState = 'complete' | 'partial' | 'unknown';
export interface LocalSizeBand { readonly files: number | null; readonly bytes: number | null; readonly state: LocalSizeState }
export interface LocalSizePart { readonly part: string; readonly files: number; readonly bytes: number | null; readonly state: LocalSizeState; readonly over: boolean }
export type LocalSizeMap =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[];
    readonly label: 'inferred';
    readonly visibility: 'public' | 'private';
    readonly tierBounds: string;
    readonly files: number;
    readonly setApart: { readonly vendored: number; readonly generated: number; readonly links: number; readonly submodules: number };
    readonly total: { readonly bytes: number | null; readonly state: LocalSizeState };
    readonly bands: { readonly 'deep-read': LocalSizeBand; readonly 'derived-only': LocalSizeBand; readonly withheld: LocalSizeBand };
    readonly tier: { readonly tier: 'whole' | 'partitioned' | 'ranked' | 'atlas' | null; readonly floor: boolean; readonly units: number };
    readonly partBound: number;
    readonly parts: readonly LocalSizePart[];
    readonly partsNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The subsystem partition this render computed itself (REQ-polaris-generation-034 version 2.102): rules `subsystem-partition` and
 * `subsystem-centrality` version 1, in the check member's form. Inferred. */
export interface LocalSubsystem { readonly id: string; readonly path: string; readonly rules: readonly string[]; readonly centrality: number | null; readonly rank: number | null }
export type LocalSubsystemPartition =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[];
    readonly label: 'inferred';
    readonly basis: 'manifest' | 'top-level' | 'whole';
    readonly words: string;
    readonly leftOut: number;
    readonly ranking: 'derived' | 'unknown';
    readonly subsystems: readonly LocalSubsystem[];
  }
  | { readonly format: string; readonly state: 'unknown'; readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[]; readonly why: string };
/** A v31 draft's subsystem cards and deferrals (version 2.102), by subsystem identity: each card's summary and responsibilities are claim
 * blocks of a section paragraph's form, rendered as one. */
export interface LocalSubsystemCards {
  readonly cards: ReadonlyMap<string, { readonly summary: DraftParagraph; readonly responsibilities: readonly DraftParagraph[] }>;
  readonly deferred: ReadonlySet<string>;
}
/** The atlas this render computed itself (REQ-polaris-generation-034 version 2.73): rule `atlas-trigger` version 1's decision and, where it
 * holds, rule `atlas-cards` version 1's cards for the manifest units no deep-read file belongs to, grouped by domain and paged. Inferred;
 * no card holds a size. */
export type LocalAtlasCondition = 'holds' | 'false' | 'undecided';
export interface LocalAtlasTrigger { readonly words: string; readonly conditions: { readonly tier: LocalAtlasCondition; readonly units: LocalAtlasCondition; readonly manifest: LocalAtlasCondition } }
export type LocalAtlasNameState = 'declared' | 'unknown' | 'withheld';
export interface LocalAtlasCard {
  readonly id: string; readonly domain: string; readonly page: string; readonly path: string; readonly rule: string;
  readonly name: string | null; readonly nameState: LocalAtlasNameState; readonly dependents: number | null;
}
export type LocalAtlas =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[];
    readonly label: 'inferred';
    readonly trigger: LocalAtlasTrigger;
    readonly split: 'derived' | 'unknown';
    readonly counts: { readonly units: number; readonly leftOut: number; readonly readInDepth: number | null; readonly cards: number; readonly namesUnknown: number; readonly namesWithheld: number };
    readonly domains: readonly { readonly domain: string; readonly cards: number; readonly cardsNotListed: number; readonly pages: readonly string[] }[];
    readonly cards: readonly LocalAtlasCard[];
    readonly cardsNotListed: number;
    readonly readInDepth: readonly { readonly path: string; readonly rule: string; readonly name: string | null; readonly nameState: LocalAtlasNameState }[];
    readonly readInDepthNotListed: number;
    readonly pages: readonly string[];
  }
  | { readonly format: string; readonly state: 'not-triggered'; readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[]; readonly trigger: LocalAtlasTrigger }
  | { readonly format: string; readonly state: 'unknown'; readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[]; readonly trigger: LocalAtlasTrigger | null; readonly why: string };
/** The salience ranking this render computed itself (REQ-polaris-generation-034 version 2.80): each top-level unit of the derived
 * structure scored by rule `salience-rank` version 1 over its inbound unit count from the check record's import facts, its file count and
 * its test-name count, with the formula's words, each term's state, and the rank the score gives. Inferred. */
export type LocalSalienceTermState = 'complete' | 'partial' | 'unknown';
export interface LocalSalienceUnit {
  readonly rank: number;
  readonly unit: string;
  readonly score: number;
  readonly inbound: number | null;
  readonly files: number | null;
  readonly tests: number | null;
}
export type LocalSalience =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly rule: { readonly rule: string; readonly ruleVersion: number };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly label: 'inferred';
    readonly formula: string;
    readonly tieBreak: string;
    readonly weights: { readonly inbound: number; readonly files: number; readonly tests: number };
    readonly terms: {
      readonly inbound: { readonly state: LocalSalienceTermState; readonly importFactsSha256: string | null };
      readonly files: { readonly state: LocalSalienceTermState };
      readonly tests: { readonly state: LocalSalienceTermState };
    };
    readonly units: readonly LocalSalienceUnit[];
    readonly unitsNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
export interface LocalRoughEdgesFile {
  readonly path: string;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly markers: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalRoughEdgesRecognizer {
  readonly rule: string;
  readonly ruleVersion: number;
  readonly label: 'observed';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly observed: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly markers: number;
  readonly files: readonly LocalRoughEdgesFile[];
  readonly filesNotListed: number;
}
export interface LocalRoughEdgeMarker {
  readonly id: string;
  readonly kind: 'todo' | 'fixme' | 'hack' | 'deprecation' | 'issue-reference';
  readonly marker: string;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
  readonly referenceContent: 'unknown' | null;
}
/** The rough-edge markers this render derived itself (REQ-polaris-generation-034 version 2.43): recognizer `rough-edge-marker` v1's
 * TODO, FIXME, HACK, deprecation and issue-reference markers in the admitted source files of the pinned tree, each Observed with its quoted
 * line, mapped to its unit by rule `top-level-unit`. */
export type LocalRoughEdges =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly recognizer: LocalRoughEdgesRecognizer;
    readonly units: readonly { readonly unit: string | null; readonly files: number; readonly markers: number; readonly byKind: Readonly<Record<string, number>> }[];
    readonly unitsNotListed: number;
    readonly markers: readonly LocalRoughEdgeMarker[];
    readonly markersNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The changelog timeline this render derived itself (REQ-polaris-generation-034 version 2.61): recognizer `changelog-heading` v1's version
 * headings in the admitted changelog and release-notes files of the pinned tree, each Observed with its quoted heading line, one timeline
 * per file in the file's own order. */
export interface LocalChangelogFile {
  readonly path: string;
  readonly form: 'markdown' | 'rst' | 'text';
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly entries: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalChangelogRecognizer {
  readonly rule: string;
  readonly ruleVersion: number;
  readonly label: 'observed';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly observed: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly entries: number;
  readonly files: readonly LocalChangelogFile[];
  readonly filesNotListed: number;
}
export interface LocalChangelogEntry {
  readonly id: string;
  readonly version: string;
  readonly writtenDate: string | null;
  readonly date: string | null;
  readonly line: number;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export interface LocalChangelogTimelineFile {
  readonly path: string;
  readonly form: 'markdown' | 'rst' | 'text';
  readonly blob: string;
  readonly entries: number;
  readonly dated: number;
  readonly earliest: string | null;
  readonly latest: string | null;
  readonly listed: readonly LocalChangelogEntry[];
  readonly entriesNotListed: number;
  readonly valuesLeftOut: number;
}
export interface LocalChangelogRationaleCard {
  readonly id: string;
  readonly releaseId: string;
  readonly version: string;
  readonly date: string;
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export type LocalChangelogTimeline =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly recognizer: LocalChangelogRecognizer;
    readonly timelines: readonly LocalChangelogTimelineFile[];
    readonly rationaleCards?: readonly LocalChangelogRationaleCard[];
    readonly rationaleCardsNotListed?: number;
    readonly rationaleValuesLeftOut?: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The documents' paths and identifiers this render resolved itself (REQ-polaris-generation-034 version 2.48): recognizer `doc-reference`
 * v1's rows, each `resolves`, `document-only` or `unknown`, from the admitted Markdown documents of the pinned tree. */
export interface LocalDocsFile {
  readonly path: string;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly resolves: number | null;
  readonly documentOnly: number | null;
  readonly unknown: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalDocsPopulation {
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly observed: number;
  readonly unknown: number;
  readonly files: readonly LocalDocsFile[];
  readonly filesNotListed: number;
}
export interface LocalDocRow {
  readonly id: string;
  readonly document: string;
  readonly line: number;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
  readonly written: 'code-span' | 'link';
  readonly value: string;
  readonly form: 'path' | 'identifier';
  readonly outcome: 'resolves' | 'document-only' | 'unknown';
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly resolution:
    | { readonly entry: 'file' | 'directory'; readonly path: string }
    | { readonly entry: 'identifier'; readonly path: string; readonly line: number; readonly blob: string; readonly searched: 'code-text' | 'comment-or-string' | 'file-text' }
    | null;
}
export interface LocalDocConfigSideDoc {
  readonly document: string;
  readonly line: number;
  readonly written: 'table' | 'inline';
  readonly value: string;
  readonly valueType: string | null;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
}
export interface LocalDocConfigSideCode {
  readonly source: 'code' | 'config';
  readonly kind: string;
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly value: string | null;
  readonly valueType: string | null;
  readonly quote: string;
}
export interface LocalDocConfigRow {
  readonly id: string;
  readonly key: string;
  readonly outcome: 'disagrees' | 'agrees' | 'document-only' | 'code-only' | 'unknown';
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly doc: LocalDocConfigSideDoc | null;
  readonly code: LocalDocConfigSideCode | null;
}
export type LocalDocConfigDefaults =
  | {
    readonly state: 'derived';
    readonly rule: { readonly rule: string; readonly ruleVersion: number };
    readonly codeRule: { readonly rule: string; readonly ruleVersion: number };
    readonly docsComplete: boolean;
    readonly codeComplete: boolean;
    readonly tableRowsNotChecked: number;
    readonly inlineCuesNotChecked: number;
    readonly valuesLeftOut: number;
    readonly counts: { readonly agrees: number; readonly disagrees: number; readonly documentOnly: number; readonly codeOnly: number; readonly unknown: number };
    readonly rows: readonly LocalDocConfigRow[];
    readonly rowsNotListed: number;
  }
  | { readonly state: 'unknown'; readonly why: string };
export interface LocalDocCommandSideDoc {
  readonly document: string;
  readonly line: number;
  readonly written: 'table' | 'inline' | 'code-span';
  readonly value: string | null;
  readonly valueType: string | null;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
}
export interface LocalDocCommandSideCode {
  readonly language: string;
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly value: string | null;
  readonly valueType: string | null;
  readonly quote: string;
}
export interface LocalDocCommandRow {
  readonly id: string;
  readonly kind: 'command' | 'flag';
  readonly name: string;
  readonly outcome: 'disagrees' | 'agrees' | 'resolves' | 'document-only' | 'code-only' | 'unknown';
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly doc: LocalDocCommandSideDoc | null;
  readonly code: LocalDocCommandSideCode | null;
}
export type LocalDocCommandsAndFlags =
  | {
    readonly state: 'derived';
    readonly rule: { readonly rule: string; readonly ruleVersion: number };
    readonly docsComplete: boolean;
    readonly codeComplete: boolean;
    readonly codeFilesRead: number;
    readonly codeFilesUnknown: number;
    readonly unsupportedCodeFiles: number;
    readonly tableRowsNotChecked: number;
    readonly inlineCuesNotChecked: number;
    readonly valuesLeftOut: number;
    readonly counts: { readonly disagrees: number; readonly agrees: number; readonly resolves: number; readonly documentOnly: number; readonly codeOnly: number; readonly unknown: number };
    readonly rows: readonly LocalDocCommandRow[];
    readonly rowsNotListed: number;
  }
  | { readonly state: 'unknown'; readonly why: string };
export type LocalDocsAndCode =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly rule: { readonly rule: string; readonly ruleVersion: number };
    readonly documents: LocalDocsPopulation & { readonly spansNotChecked: number; readonly linksNotChecked: number; readonly valuesLeftOut: number };
    readonly code: LocalDocsPopulation & { readonly read: boolean };
    readonly counts: { readonly resolves: number; readonly documentOnly: number; readonly unknown: number };
    readonly rows: readonly LocalDocRow[];
    readonly rowsNotListed: number;
    readonly configurationDefaults?: LocalDocConfigDefaults;
    readonly commandsAndFlags?: LocalDocCommandsAndFlags;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The limits and defaults this render derived itself (REQ-polaris-generation-034 version 2.62): recognizer `limit-default` v1's rows,
 * the named limit constants of the admitted source files and the entries of the admitted configuration files of the pinned tree. */
export interface LocalLimitsFile {
  readonly path: string;
  readonly source: 'code' | 'config';
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly rows: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalLimitRow {
  readonly id: string;
  readonly source: 'code' | 'config';
  readonly kind: string;
  readonly name: string;
  readonly value: string | null;
  readonly valueType: string | null;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
}
export type LocalLimitsAndDefaults =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly recognizer: {
      readonly rule: string; readonly ruleVersion: number; readonly candidates: number; readonly secretPathsLeftOut: number; readonly setApart: number;
      readonly observed: number; readonly unknown: number; readonly valuesLeftOut: number; readonly sequenceItemsNotRead: number; readonly rows: number;
      readonly files: readonly LocalLimitsFile[]; readonly filesNotListed: number;
    };
    readonly units: readonly { readonly unit: string | null; readonly files: number; readonly constants: number; readonly entries: number; readonly valuesUnknown: number }[];
    readonly unitsNotListed: number;
    readonly rows: readonly LocalLimitRow[];
    readonly rowsNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** The assertion calls and failure strings this render derived itself (syzygy-5dhm.117, R23 S2): recognizers `assertion-call` v1 and
 * `failure-string` v1 over the admitted source files of the pinned tree, grouped per unit by rule `top-level-unit`. */
export interface LocalInvariantsAndFailuresFile {
  readonly path: string;
  readonly language: string;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: string | null;
  readonly parseFault: string | null;
  readonly assertions: number | null;
  readonly failureStrings: number | null;
  readonly valuesLeftOut: number | null;
}
export interface LocalUnsupportedLanguage {
  readonly language: string;
  readonly files: number;
  readonly epistemic: 'unknown';
  readonly unknownReason: 'no-language-call-list';
}
export interface LocalAssertionRow {
  readonly id: string;
  readonly language: string;
  readonly call: string;
  readonly matchRule: string;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export interface LocalFailureStringRow {
  readonly id: string;
  readonly language: string;
  readonly kind: string;
  readonly call: string;
  readonly message: string;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export interface LocalInvariantsAndFailuresUnit {
  readonly unit: string | null;
  readonly files: number;
  readonly assertions: number;
  readonly failureStrings: number;
  readonly byFailureKind: Readonly<Record<string, number>>;
}
export type LocalInvariantsAndFailures =
  | {
    readonly format: string;
    readonly state: 'derived';
    readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly recognizer: {
      readonly assertionRule: { readonly rule: string; readonly ruleVersion: number };
      readonly failureRule: { readonly rule: string; readonly ruleVersion: number };
      readonly candidates: number;
      readonly secretPathsLeftOut: number;
      readonly setApart: number;
      readonly observed: number;
      readonly unknown: number;
      readonly valuesLeftOut: number;
      readonly assertions: number;
      readonly failureStrings: number;
      readonly harvestStatus: {
        readonly assertions: 'observed' | 'none-found' | 'unknown';
        readonly failureStrings: 'observed' | 'none-found' | 'unknown';
      };
      readonly unsupportedLanguages: readonly LocalUnsupportedLanguage[];
      readonly files: readonly LocalInvariantsAndFailuresFile[];
      readonly filesNotListed: number;
    };
    readonly units: readonly LocalInvariantsAndFailuresUnit[];
    readonly unitsNotListed: number;
    readonly assertions: readonly LocalAssertionRow[];
    readonly assertionsNotListed: number;
    readonly failureStrings: readonly LocalFailureStringRow[];
    readonly failureStringsNotListed: number;
  }
  | { readonly format: string; readonly state: 'unknown'; readonly why: string };
/** A schema-v12 draft's model (version 2.24): identities, types, parents, bases and the views (diagram ids, in diagram order) selecting
 * each. Labels, marks and citations stay in the expanded figures' claims. */
export interface LocalModel {
  readonly elements: readonly { readonly id: string; readonly type: string; readonly parent: string | null; readonly views: readonly string[] }[];
  readonly relationships: readonly {
    /** A base end (schema v15) names the fact identity it resolves to in the map the render derives, or null where that map is not
     * established at the render or the path names no one element of it. */
    readonly id: string; readonly from: string | null; readonly to: string | null; readonly relation: string; readonly basis: 'cited' | 'derived'; readonly views: readonly string[];
  }[];
}

export type LocalArchitectureDeclaration =
  | { readonly fact: string; readonly element: string; readonly citation: string }
  | { readonly fact: string; readonly reason: 'excluded-content' | 'source-uncaptured-or-unreachable' | 'reference-unresolvable' | 'missing-evidence' };

export interface LocalArchitectureMap {
  readonly machine: {
    readonly state: 'drawn' | 'text-only' | 'omitted' | 'unknown';
    readonly reason: Extract<LocalDraftLayer, { state: 'unknown' }>['reason']
      | 'excluded-content' | 'source-uncaptured-or-unreachable' | 'reference-unresolvable' | 'mapping-coverage-absent' | 'missing-evidence' | null;
    readonly elements: readonly string[];
    readonly relationships: readonly string[];
    readonly bound?: 'elements' | 'relationships' | 'both';
    readonly declarations: readonly LocalArchitectureDeclaration[];
    readonly declarationReason?: 'excluded-content' | 'source-uncaptured-or-unreachable' | 'reference-unresolvable' | 'mapping-coverage-absent' | null;
  };
  readonly diagram?: string;
  readonly declarationLinks?: ReadonlyMap<string, { readonly sourceId: string; readonly start: number; readonly end: number }>;
}

/** One schema-v9 graph edge's relation and witness state at a render (version 2.19). `witness` is the machine form. A witnessed edge alone
 * names its fact, rule and version and carries `evidence`: Syzygy's words for the relation, the witnessing fact's kind, and the revision and
 * digest of the record it is a fact of; every other edge carries nulls there and no `evidence`. */
export type LocalEdgeRelation =
  | {
    readonly relation: string;
    readonly witness: { readonly state: 'witnessed'; readonly reason: null; readonly fact: string; readonly rule: string; readonly ruleVersion: number };
    readonly evidence: { readonly words: string; readonly factKind: string; readonly revision: string; readonly recordSha256: string };
  }
  | {
    readonly relation: string;
    /** Version 2.49: an `imports` edge an `edge` import fact corroborates. It keeps the draft's marking; `corroboration` names the fact's
     * form, the pinned revision and the digest of the `importFacts` member as its check record holds it. */
    readonly witness: { readonly state: 'corroborated'; readonly reason: null; readonly fact: string; readonly rule: string; readonly ruleVersion: number };
    readonly corroboration: { readonly form: string; readonly revision: string; readonly importFactsSha256: string };
    readonly evidence?: undefined;
  }
  | {
    readonly relation: string;
    readonly witness: { readonly state: 'challenged' | 'unknown'; readonly reason: string | null; readonly fact: null; readonly rule: null; readonly ruleVersion: null };
    readonly evidence?: undefined;
  };

/** One base element a view shows (version 2.35), in Syzygy's words: its fact identity, the path the render resolves it to, its box label,
 * its name, and its fact's mark. */
export interface LocalBaseElement {
  readonly factId: string;
  readonly path: string;
  readonly label: string;
  readonly name: string;
  readonly epistemic: 'observed' | 'inferred' | 'unknown';
  readonly unknownReason: string | null;
  /** For a top-level directory: the record's `contains` fact joining the root to it, its identity and mark; null otherwise. */
  readonly contains: { readonly factId: string; readonly epistemic: 'observed' | 'inferred' | 'unknown' } | null;
}
/** A display name the draft gives a shown base element (version 2.35): a claim of the draft, its identity `<diagram>:name:<k>`. */
export interface LocalBaseName {
  readonly id: string;
  readonly factId: string;
  readonly path: string;
  readonly label: string;
  readonly epistemic: 'inferred' | 'unknown';
  readonly sourceIds: readonly string[];
}
/** What one `hide` entry, or `select`'s `restReason`, leaves out: the count, the names in Syzygy's words in the map's order, whether the
 * repository root is among them, the resolved paths and the screened reason. */
export interface LocalBaseLeftOut { readonly count: number; readonly names: readonly string[]; readonly root: boolean; readonly paths: readonly string[]; readonly reason: string }
/** A view's base at a render (version 2.35): drawn from an established map; Unknown where the map is not established; or not resolving
 * against the map at this render where check could not read it. */
export type LocalBase =
  | {
    readonly state: 'drawn';
    readonly map: 'directories' | 'units';
    /** The shown base elements, in the map's order. */
    readonly elements: readonly LocalBaseElement[];
    readonly shown: number;
    readonly total: number;
    readonly root: 'shown' | 'hidden' | null;
    readonly notListed: { readonly directories: number; readonly secretPathsLeftOut: number; readonly submodules: number }
      | { readonly facts: number; readonly unknownFiles: number; readonly secretPathsLeftOut: number };
    /** The shown elements' paths where the view selects, else null. */
    readonly select: readonly string[] | null;
    readonly restReason: LocalBaseLeftOut | null;
    readonly hides: readonly LocalBaseLeftOut[];
    readonly names: readonly LocalBaseName[];
  }
  /** The map is not established at this render: the figure is the map's own Unknown, read from `derivedStructure` or `manifestFacts`. */
  | { readonly state: 'unknown'; readonly map: 'directories' | 'units' }
  | { readonly state: 'unresolved'; readonly map: 'directories' | 'units' };

/** One step of a walk (version 2.40): the node it numbers, by its identity in the drawn figure, and the block its `Read step` link names. */
export interface LocalWalkStep { readonly node: string; readonly block: string }

/** A view's level of abstraction and the element it is about (version 2.50). */
export interface LocalViewLevel { readonly level: 'context' | 'container' | 'component'; readonly scope: string }

/** A schema-v18 code excerpt's highlights and margin notes (version 2.54): line ranges in the file's own numbers, and each note's line and the
 * block whose paragraph explains it. Either list may be empty: a verified v18 excerpt renders numbered with or without them. */
export interface LocalCodeMarks {
  readonly highlights: readonly { readonly startLine: number; readonly endLine: number }[];
  readonly notes: readonly { readonly line: number; readonly block: string }[];
}

export type LocalPillar = { readonly id: string; readonly title: string } & (
  | { readonly disposition: 'covered'; readonly sections: readonly string[]; readonly partial: boolean; readonly declaredBy: 'author' }
  | { readonly disposition: 'notApplicable'; readonly reason: DraftParagraph }
  | { readonly disposition: 'unknown'; readonly reason: string }
);

export type LocalPillars = { readonly kind: 'legacy' } | { readonly kind: 'accounted'; readonly rows: readonly LocalPillar[] };

export interface LocalRenderInput {
  /** The checked draft in the renderer's shape. `sourceIds` name only sources Syzygy read and screening admitted, and may be empty. No
   * part of it renders while the draft layer is Unknown. */
  readonly draft: DossierDraft;
  /** The dossier's title while the draft layer is Unknown, when the draft's own title is draft content and is not shown. */
  readonly withheldTitle: string;
  readonly draftLayer: LocalDraftLayer;
  readonly pillars?: LocalPillars;
  readonly quantitativeCharts?: QuantitativeCharts;
  readonly profileFlamegraphs?: LocalProfileFlamegraphs;
  /** Every claim block of the draft (introduction, section and deep-dive paragraphs and children), by id. */
  readonly blocks: ReadonlyMap<string, LocalBlock>;
  /** The glossary: the understanding record's terminology. */
  readonly glossary: readonly LocalPageItem[];
  /** The run disclosure, on every page and in the machine view. */
  readonly disclosure: readonly LocalDisclosureItem[];
  /** The RFC7-10 anchor of each source page, by source id. */
  readonly sourceAnchors: ReadonlyMap<string, EvidenceAnchor>;
  readonly pages: readonly LocalPage[];
  /** The one named review-status region of every page: the only part a later render may change without retiring a rendered-design review. */
  readonly reviewStatus: readonly LocalDisclosureItem[];
  /** Diagram nodes and edges, and understanding items, that are withheld items (v1.5), by claim id; blocks carry their own note. */
  readonly withheldElements?: ReadonlyMap<string, WithheldNote>;
  readonly counts?: LocalCounts;
  /** The cited lines behind each citation mark, by claim id, then source id: shown on the mark's hover and focus (v1.5). */
  readonly citationLines?: ReadonlyMap<string, ReadonlyMap<string, readonly { readonly start: number; readonly end: number }[]>>;
  /** The operator-declared agent tool and model, named in the one sentence every page carries (v1.5). */
  readonly authoring?: { readonly tool: string; readonly model: string };
  /** The agent's own reasons for selecting each path, by repository path, as its discovery record reports them: self-reported and
   * Inferred. Shown beside the source of that path on the sources index. */
  readonly selectionReasons?: ReadonlyMap<string, string>;
  /** A schema-v4 draft's Poles (dossier spec v1.5): page boundaries that carry no claim, each a short label and its sections in order,
   * with the section that answers why the project exists. Absent when the draft declares none: its sections then stay on one page. */
  readonly poles?: { readonly whySection: string; readonly poles: readonly { readonly label: string; readonly sections: readonly string[] }[] };
  /** The structure Syzygy derived from the pinned tree (version 2.3): drawn in its own region at the end of the landing page, published
   * as `derived-structure.json` and named in the machine view. Absent only for an input built by hand; `syzygy dossier render` always
   * supplies it. */
  readonly derivedStructure?: LocalDerivedStructure;
  /** The declared manifest facts this render derived itself (version 2.9), from which the unit map and the CI pipeline map are drawn. The
   * three computed map pages render only where this and `derivedStructure` are both present; `syzygy dossier render` always supplies both. */
  readonly manifestFacts?: LocalManifestFacts;
  /** The declared test names this render derived itself (version 2.42), from which the test-names reference page is drawn. The page
   * renders only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly testNames?: LocalTestNames;
  /** The rough-edge markers this render derived itself (version 2.43), from which the rough-edges reference page is drawn. The page renders
   * only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly roughEdges?: LocalRoughEdges;
  /** The documents' paths and identifiers this render resolved itself (version 2.48), from which the docs-and-code reference page is drawn.
   * The page renders only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly docsAndCode?: LocalDocsAndCode;
  /** The changelog timeline this render derived itself (version 2.61), from which the timeline reference page is drawn. The page renders
   * only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly changelogTimeline?: LocalChangelogTimeline;
  /** The limits and defaults this render derived itself (version 2.62), from which the cliffs reference page is drawn. The page renders
   * only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly limitsAndDefaults?: LocalLimitsAndDefaults;
  /** The assertion calls and failure strings this render derived itself (syzygy-5dhm.117, R23 S2). Rendered on the cliffs reference page
   * and published in `machine.json` only where this and `derivedStructure` are both present, so earlier renders keep their bytes. */
  readonly invariantsAndFailures?: LocalInvariantsAndFailures;
  /** The salience ranking this render computed itself (version 2.80), from which the salience reference page is drawn. The page renders
   * only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly salience?: LocalSalience;
  /** The size and coverage this render computed itself (version 2.70), from which the size and coverage reference page is drawn. The page
   * renders only where this and `derivedStructure` are both present, so an input without it keeps its pages and machine view. */
  readonly sizeMap?: LocalSizeMap;
  /** The atlas this render computed itself (version 2.73): its member, on every render holding `sizeMap`, and its pages where it is
   * `derived`. An input without it keeps its pages and machine view. */
  readonly atlas?: LocalAtlas;
  /** A v31 draft's cards and deferrals (version 2.102), and the partition this render computed itself: the subsystems page renders where the
   * partition is derived, and the machine view holds the partition. Absent for every earlier draft, so its pages and machine view keep their
   * bytes. */
  readonly subsystemCards?: LocalSubsystemCards;
  readonly subsystemPartition?: LocalSubsystemPartition;
  /** A schema-v9 draft's graph edges (REQ-polaris-generation-034 version 2.19), by edge id: each edge's relation and the witness state rule
   * `relation-witness` gives it at this render. Absent for every earlier draft, so its pages and machine view keep their bytes. */
  readonly edgeRelations?: ReadonlyMap<string, LocalEdgeRelation>;
  /** A schema-v12 draft's system model (REQ-polaris-generation-034 version 2.24): its elements and relationships, each with the views that
   * select it, whose figures the draft's `diagrams` carry already expanded. Absent for every earlier draft, so its pages and machine view
   * keep their bytes. */
  readonly model?: LocalModel;
  /** One screened overview architecture projection, supplied for v29 operator drafts. */
  readonly systemMap?: LocalArchitectureMap;
  /** A schema-v15 draft's views with a `base` (REQ-polaris-generation-034 version 2.35), by diagram identity: what the render drew each
   * from. Absent for every other draft, so its pages and machine view keep their bytes. */
  readonly bases?: ReadonlyMap<string, LocalBase>;
  /** A schema-v16 draft's walks (REQ-polaris-generation-034 version 2.40), by the identity of the figure each walks: its steps in order, each
   * the identity of the node the figure draws (a base element's fact identity) and the block whose paragraph explains it. A walk the render
   * cannot resolve is absent. Absent for every other draft, so its pages and machine view keep their bytes. */
  readonly walks?: ReadonlyMap<string, readonly LocalWalkStep[]>;
  /** A schema-v17 draft's view levels (REQ-polaris-generation-034 version 2.50), by diagram identity: each view carrying `level` and
   * `scope`, which gives its figure two attributes and its scope's zoom links. Absent for every other draft, so its pages and machine view
   * keep their bytes. */
  readonly viewLevels?: ReadonlyMap<string, LocalViewLevel>;
  /** A schema-v18 draft's code excerpts (REQ-polaris-generation-034 version 2.54), by the excerpt's element identity: every code element of
   * such a draft, with its highlights and notes, so a verified one renders with numbered lines. Absent for every other draft, so its pages
   * and machine view keep their bytes. */
  readonly codeMarks?: ReadonlyMap<string, LocalCodeMarks>;
  /** A schema-v19 draft's hero regions (REQ-polaris-generation-034 version 2.59): each region's element identity and the index, in
   * `poles.poles`, of the Pole whose pages explain it. Absent for every other draft and for a hero with no regions, so its pages and machine
   * view keep their bytes. */
  readonly heroRegions?: ReadonlyMap<string, number>;
  /** A schema-v6 draft's `thesisBasis` (REQ-polaris-generation-034 version 2.4): what the authoring session says its introduction rests
   * on, and whether the code-reading line renders before it. Absent for every earlier draft, so its pages and machine view keep their
   * bytes. */
  readonly thesisBasis?: { readonly value: 'stated' | 'code-reading' | 'none'; readonly lineRendered: boolean };
  /** A schema-v10 draft's overview figure, or the checked claim block that explains its omission. */
  readonly hero?: { readonly form: 'figure'; readonly diagram: string } | { readonly form: 'omitted'; readonly reason: DraftParagraph };
  /** The draft's task routes (the index-and-task-routes change): reader tasks, each a short label and its steps in order. Every step is a claim block of
   * `blocks`, checked and reviewed as any block is. Absent when the draft declares none: the find-by-task page then says so and shows
   * no route. */
  readonly taskRoutes?: readonly LocalTaskRoute[];
  /** Backticked spans of the blocks' own text that the path secret detector matches (the index-and-task-routes change). The generated index lists none of
   * them as an identifier. Absent or empty when no block writes one. */
  readonly unindexedNames?: readonly string[];
  /** A schema-v13 draft's worth-knowing marks (REQ-polaris-generation-034 version 2.26): the ids of its marked blocks, each one of a
   * section's own paragraphs, in draft order, and the indexes into `poles` of the Poles that say none of their blocks meets the test.
   * Absent for every earlier draft, so its pages keep their bytes. */
  readonly worthKnowing?: { readonly blockIds: readonly string[]; readonly nonePoles: readonly number[] };
  /** A schema-v21 draft's reading depth (REQ-polaris-generation-034 version 2.65): each part of a produced section renders in a depth
   * wrapper, and a page holding one carries the depth switch. Absent for every earlier draft, so its pages and machine view keep their bytes. */
  readonly readingDepth?: true;
  /** A v24 draft (REQ-polaris-generation-034 version 2.74): each figure Syzygy draws itself holds a fixed question in its caption. */
  readonly figureQuestions?: true;
  /** A v26 draft (REQ-polaris-generation-034 version 2.77): the deployment view drawn on the infrastructure map and on each produced
   * deployment page listed in `deploymentPages`, and published in `computedMaps.deploymentView`. Absent for every earlier draft, so its
   * pages and machine view keep their bytes. */
  readonly deploymentView?: LocalDeploymentView;
  /** The ids of the produced sections and deep dives of `pageType` `deployment` that home no `placement` figure and carry no `viewOmitted`
   * (version 2.77): each shows the deployment view where its state is `drawn`, and otherwise the sentence that this render did not derive
   * it (R42-CODE N7). Present only with `deploymentView`; read by the renderer, never published. */
  readonly deploymentPages?: readonly { readonly kind: 'section' | 'deep-dive'; readonly id: string }[];
  /** A schema-v22 draft's running example (REQ-polaris-generation-034 version 2.66): its title as the render shows it (`Withheld item`
   * where a secret detector matches it), each step's paragraph and the page the draft places it on, and the pages of the sections
   * `passesBy` names. The ribbon renders from it alone, and only where every step's paragraph is drawn on its page. Absent for every
   * other draft, so its pages and machine view keep their bytes. */
  readonly runningExample?: { readonly title: string; readonly steps: readonly { readonly block: string; readonly page: string }[]; readonly passedBy: readonly string[] };
  /** Fast mode (R5 S4, syzygy-5dhm.34): when true, every rendered HTML page carries `FAST_MODE_BANNER`, the tally and machine view
   * show nothing reviewed and mark the run fast. Absent for full runs so non-fast pages and provider golden stay byte-identical. */
  readonly fastMode?: true;
}

/** One task route: a reader's task as a short label, and the cited steps that answer it. A step may name, in `see`, the section or deep
 * dive of the dossier that explains it. */
export interface LocalTaskRoute {
  readonly id: string;
  readonly task: string;
  readonly steps: readonly { readonly paragraph: { readonly id: string; readonly text: string; readonly sourceIds: string[] }; readonly see?: { readonly kind: 'section' | 'deep-dive'; readonly id: string } }[];
}
