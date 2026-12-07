import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  backtickSpans, COST_STATUS_ID, FAST_MODE_BANNER, NEWCOMER_STATUS_ID, excludedSourceId, spanTouchesWithheld, generationSourcesForBody, generationSourcesForRedactedBody, generationSpanRange, generationSourceTextAt, isDossierPagePath, leadInQuotationSpans, PAGE_SINK_CONTRACT, PAGE_SINK_SCRIPT_CONTRACT, pageSinkCspFinding, pageSinkScriptFinding,
  type EpistemicMarking, type EvidenceAnchor, type GenerationExclusionReason, type GenerationSource, type LocalBlock,
  type LocalBase, type LocalDerivedStructure, type LocalDisclosureItem, type LocalDraftLayer, type LocalPage, type LocalPageItem, type LocalPillar, type LocalRenderInput, type LocalSegment, type WithheldNote,
  type DossierDraft, type DraftBlock, type DraftDiagramHome, type DraftContainmentGroup, type DraftFigure, type DraftFigureElement, type DraftTimelineEvent, type HtmlFigureKind, type DraftParagraph,
} from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { collectBlocks, collectCitations, deriveFindings, draftRules, type BlobRedaction, type Derived } from './check.js';
import { figurePlanFindings, withoutFigurePlan } from './figure-plan.js';
import { pagesShowingDeploymentView, PERFORMANCE_AND_COST_VIEW, withoutPageScaffolding } from './page-views.js';
import { deploymentView } from './deployment-view.js';
import { deriveProfileFlamegraphs, hasReadableProfileCandidates, profileFlamegraphsUnreadable } from './profile-flamegraphs.js';
import { PROFILE_MAX_BYTES, type LocalProfileFlamegraphs, type ProfileFlamegraphHome, type QuantitativeEvaluation } from '@syzygy/polaris-generation-core/live';
import { levelFindings, viewLevelsAt, withoutLevels } from './view-level.js';
import { codeMarkFindings, codeMarksAt, withoutCodeMarks } from './code-marks.js';
import { heroRegionFindings, heroRegionsAt, withoutHeroRegions } from './hero-regions.js';
import { htmlElementsOf, htmlFigureFindings } from './html-figures.js';
import { analogyFindings, exampleFindings, examplePlacement } from './running-example.js';
import { walkFindings, walksAt, withoutWalks } from './walk.js';
import { PILLARS } from './pillars.js';
import { admittedSectionPaths, PILLAR_REASON_PATH, pillarCitationAdmitted, pillarRows, pillarSections, pillarTextAdmitted, screenPillarCitationMetadata } from './pillar-check.js';
import { APPLICABILITY_UNRESOLVED, PILLAR_REASON_WITHHELD } from './pillar-review.js';
import { applyHeroFindings } from './check-derive.js';
import { applyContainmentFindings, groupsOf } from './containment.js';
import { localModelOf, modelFindings, modelIndex, viewLists } from './system-model.js';
import { architectureHeroFindings, architectureMapAt, overflowSelection, withArchitectureOverflow } from './architecture-map.js';
import { renderBaseMaps, resolveBasePath, type PendingBase } from './derived-base.js';
import type { BaseMapName } from './draft-schema.js';
import { baseViewsAt, edgeRelationsAt, expandFigureModel, type RecordImportFacts } from './render-relations.js';
import type { ImportFactsInput } from './relation-witness.js';
import { isCheckRecordOf, readCheckRecord } from './check-record-read.js';
import { CREDENTIAL_CHECK_DISCLOSURE, credentialFindings, credentialStepCheck, storedBriefArm, type CredentialBreachFinding, type CredentialStepResult } from './credential-probe.js';
import { ALIASES_FIELD, TERM_FIELD, hasPillarForm, hasTermForm, hasArchitectureMapForm, hasChartForm, hasSubsystemForm, CONTAINMENT_KIND, hasDeploymentViewForm, EXAMPLE_FIELD, STATE_KIND, UNDERSTANDING_ITEMS, hasExampleForm, hasStateForm, hasPageViewForm, QUESTION_FIELD, WORTH_KNOWING_FIELD, WORTH_KNOWING_NONE_FIELD, hasContainmentForm, hasDepthForm, hasHtmlFigureForm, isHtmlFigureKind, hasFigureKindForm, hasModelForm, hasRelationForm, hasSubsectionForm, hasThesisBasisForm, hasBaseForm, hasWithheldHeroIdentity, hasWorthKnowingForm, heroOf } from './draft-schema.js';
import { EXECUTION_FLAGS_BASIS, executionFlags, type ExecutionFlags } from './execution-flags.js';
import type { CredentialProbe } from './execution-rule.js';
import { RECORDS_WITHIN_REACH } from './gate-sources.js';
import { GitObjectReadRefusal, openPinnedObjectReader, type PinnedObjectReader, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import { openBoundBodyReads, withBodyReads, type BodyReads } from './body-reads.js';
import { MANIFEST_BLOB_LIMIT, deriveManifestFacts, manifestFactsUnknown, type ManifestFacts } from './manifest-facts.js';
import { importFactsDigest } from './import-facts.js';
import { topUnitCoverage, withTopUnitCoverage } from './top-unit-coverage.js';
import { questionKindCoverage, withQuestionKindCoverage } from './question-kind-coverage.js';
import { deepDivePage, proseMeasuresDifference, sectionPlacement } from './reading-ledger.js';
import { proseMeasuresOfDraft, withProseMeasures } from './prose-measures.js';
import { readRunBenchmarkScorecard, withBenchmarkScorecard } from './benchmark-scorecard.js';
import { deriveTestNames, testNamesUnknown, type TestNames } from './test-names.js';
import { deriveRoughEdges, roughEdgesUnknown, type RoughEdges } from './rough-edges.js';
import { changelogTimelineUnknown, deriveChangelogTimeline, type ChangelogTimeline } from './changelog-timeline.js';
import { deriveSalience } from './salience.js';
import { deriveDocsAndCode, docsAndCodeUnknown, type DocsAndCode } from './doc-references.js';
import { deriveLimits, limitsUnknown, type LimitsAndDefaults } from './limits.js';
import { deriveInvariantsAndFailures, invariantsAndFailuresUnknown, type InvariantsAndFailures } from './invariants-and-failures.js';
import { errno, latestInventorySession, logStep, openRun, promptRecordName, readRecord, type OpenedRun } from './inventory.js';
import { briefStandardsOf, buildDesignPacket, standardsInput } from './design-review.js';
import { evaluateChartEvidence } from './chart-evidence.js';
import { quantitativeLiteralSource } from '@syzygy/polaris-generation-core/live';
import { projectQuantitativeCharts } from './chart-projection.js';
import { deriveTreeFacts } from './derive.js';
import { derivedStructureAt, readCurrencyPolicy, secretPathOf } from './derived-record.js';
import type { Outcome } from './outcome.js';
import { designReviewOfRecord, latestPassedDraft, newcomerProbeOfRecord, reviewOfRecord, type DesignReviewOfRecord, type ReviewDeps, type ReviewOfRecord } from './review.js';
import { buildNewcomerPacket, newcomerAnswerItems, newcomerStatusItem, type NewcomerProbeState } from './newcomer-probe.js';
import type { ReverifyRefusal } from './reverify.js';
import { readRunRecord } from './run-record.js';
import { NO_WORK_ITEM_REASON } from './run-record.js';
import { costLine, sessionUsage } from './session-usage.js';
import { CLASS_NOT_CONSENTED, unconsentedClass, unconsentedText } from './class-gate.js';
import { placementSubjectOf, screenLoaderOf, type DossierScreen, type ScreenExclusion } from './screen.js';
import { deriveSizeMap, sizedPaths, type SizeEntry, type SizeMap } from './size-coverage.js';
import { deriveAtlas, type Atlas, type AtlasImports } from './atlas.js';
import { subsystemPartitionOfRecord } from './subsystem-record.js';
import { readBriefRecord } from './run-dir.js';
import { COMBINED_REVIEW_REPORT_LAYOUT, RUN_LAYOUT } from './state-directory.js';
import { continuationOf } from './waiting-sessions.js';
import { citationReach } from './review-reach.js';
import { packetSpanStanding } from './review-verdict.js';
import { citationIdsOf, isWithheldItem, type SpanStanding } from './withheld-items.js';
import { RUN_TREE_BOUNDS, readBoundedText } from './run-tree-read.js';
import { checkFigureAblationCloseGuard } from './benchmark-figure-ablation.js';
import { rawReadDisclosureItem, rawReadDisclosureUnknownItem, rawReadGate, readRawReadDisclosure } from './raw-read-disclosure.js';

/** `syzygy dossier render <run>` (REQ-polaris-generation-033, 034, 036; design "Command surface", `render`; syzygy-qkea.10).
 *
 * In this order: the renderer is wired; the pinned revision is verified again, the brief issued and the deadline not passed; the
 * adapter-credential check runs where the brief permitted execution; the latest checked draft revision must have passed and be the bytes
 * its check recorded; the screening policy in force is loaded and every check re-derived from Git objects read now at the pinned
 * revision and re-hashed, which must find nothing; the fidelity review of record is decided by rebuilding its packet now. Then the draft
 * renders through the existing multi-page dossier renderer, through the injected port, into a new numbered `site/<n>/`. The rendered-design
 * review of record is decided from the pages this render draws: it counts only while their design packet, the pages outside the one named
 * review-status region, has the digest its verdict names, and the region alone states it.
 *
 * Every rendered quotation is the span Syzygy located at this render in a blob it read and verified, never the agent's copy and never a
 * stored byte range; a source page exists only for a cited blob read now and admitted by screening; each anchor is RFC7-10's evidence
 * artifact identifier with integrity digest (the recomputed object identifier, its algorithm named, the byte range, the pinned revision),
 * the path a label. A claim block is Inferred only where the agent labels it so, no quotation of it is withheld and the counted fidelity
 * review judges it supported; an Unknown block carries its RFC2-24 reason; a non-normative block is no claim and carries no anchor.
 *
 * The draft layer is an editorial draft attributed to the declared tool and provider. Its provenance remains Inferred; the declaration
 * establishes neither actual provider transmission nor independent verification. Missing declarations render Unknown.
 *
 * Every string of the agent's that Syzygy renders passes the screen's secret detector first; a match withholds the string. */

export const RENDER_REPORT_FORMAT = 'polaris-dossier-render/1';
export const NO_RENDERER = 'no renderer wired: the dossier pages are drawn by the multi-page dossier renderer of apps/three-surface-poc, which the `syzygy` composition root injects; this caller injected none, so nothing is rendered';
const WITHHELD_TEXT = '[withheld: a secret detector matches this text]';
const SECRET_PATH = 'a path a secret detector matches (not shown)';

/** What the renderer port takes and gives: the multi-page renderer's operator-agent input and the files of the site. A renderer that
 * writes every source byte as entity-encoded text says so by carrying `pageSinkContract` (`PAGE_SINK_CONTRACT`). */
export interface DossierRendererInput { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] }
export type DossierRenderer = ((input: DossierRendererInput) => { readonly files: ReadonlyMap<string, string> }) & { readonly pageSinkContract?: string };

/** Why the drawn site cannot be confirmed to meet the screening scope's `codeContentExemption.renderCondition` (version 7), or null when
 * it can: the renderer declares the encoding half, and every page carries the closed policy first in its head and only pinned scripts.
 * A machine view's `.json` a browser shows as text. Any other file must be named `.html`: the reader is an HTML parser, and a browser
 * reads `.svg` or `.xml` with another one, where a page this reader confirms can run a script under no policy. */
export function pageSinkUnconfirmed(renderer: DossierRenderer, files: ReadonlyMap<string, string>): string | null {
  if (renderer.pageSinkContract !== PAGE_SINK_CONTRACT && renderer.pageSinkContract !== PAGE_SINK_SCRIPT_CONTRACT) return 'the injected renderer does not declare that it writes every source byte as entity-encoded text';
  for (const [file, html] of files) {
    if (file.endsWith('.json')) continue;
    if (!file.endsWith('.html')) return `${file}: a page must be named .html, since a browser reads any other name with another parser`;
    const finding = pageSinkCspFinding(html) ?? pageSinkScriptFinding(html, renderer.pageSinkContract);
    if (finding !== null) return `${file}: ${finding}`;
  }
  return null;
}

export interface RenderDeps extends ReviewDeps {
  readonly probe: CredentialProbe;
  readonly renderer?: DossierRenderer;
}

export type RenderStage = 'renderer' | 'run' | 'reverify' | 'not-briefed' | 'deadline' | 'raw-read-disclosure' | 'ablation-variant' | 'draft' | 'screen' | 'object-read' | 'rederive' | 'sources' | 'render' | 'write';

export interface RenderRefusal {
  readonly command: 'render';
  readonly outcome: 'refused';
  readonly stage: RenderStage;
  readonly reason: string;
  readonly reasons?: readonly string[];
  /** The step guard's refusals with their machine codes, when the guard refused. */
  readonly refusals?: readonly ReverifyRefusal[];
  readonly objectRead?: ReturnType<GitObjectReadRefusal['toJSON']>;
  readonly disclosures: readonly string[];
}

export interface RenderReport {
  readonly format: typeof RENDER_REPORT_FORMAT;
  readonly command: 'render';
  readonly outcome: 'rendered';
  readonly run: string;
  readonly site: string;
  readonly draftRevision: number;
  readonly fast?: true;
  readonly draftLayer: { readonly state: 'editorial-draft' } | { readonly state: 'unknown'; readonly reason: 'missing-declaration' | 'unconsented-source-or-provider'; readonly why: readonly string[] };
  readonly fidelityReview: { readonly counts: true; readonly packetSha256: string; readonly label: 'Observed' } | { readonly counts: false; readonly why: string };
  /** The rendered-design review, decided from the design packet of these pages; its digest is what a design verdict must name. */
  readonly designReview: { readonly counts: true; readonly packetSha256: string; readonly label: 'Observed' } | { readonly counts: false; readonly packetSha256: string; readonly why: string };
  readonly pages: number;
  readonly quotations: { readonly rendered: number; readonly withheld: number; readonly label: 'Observed' };
  readonly sources: { readonly admitted: number; readonly excluded: number };
  readonly credential: CredentialStepResult;
  readonly disclosures: readonly string[];
}

export type RenderResult = Outcome<RenderReport, RenderRefusal>;

const DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'Every quotation, source page, check result and review binding on the rendered pages was derived at this render from Git objects read by identifier at the pinned revision and re-hashed now; no stored byte range, check result or packet was used.',
  'Every value the pages show from Syzygy\'s stored records rather than re-deriving it is labelled Inferred.',
];

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const SUBJECT_JSON_LIMITS = Object.freeze({ maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 16 });

const EXCLUSION_REASON: Readonly<Record<ScreenExclusion, GenerationExclusionReason>> = {
  'denied-path': 'denied-path', 'secret-detector-match': 'secret-detector-match', 'unknown-extraction-class': 'unknown-extraction-class',
  'not-utf8-text': 'not-utf-8', 'active-content': 'active-content',
};

export async function renderRun(runDir: string, deps: RenderDeps): Promise<RenderResult> {
  const now = deps.now();
  let logRun: string | undefined;
  const refuse = (stage: RenderStage, reason: string, extra: Partial<RenderRefusal> = {}): RenderResult => {
    if (logRun !== undefined) logStep(logRun, 'render', now, { outcome: 'refused', stage, reason });
    return { ok: false, refusal: { command: 'render', outcome: 'refused', stage, reason, ...extra, disclosures: DISCLOSURES } };
  };
  // A retained legacy run is read-only and gets its restart explanation even
  // when no renderer is installed; do not append a step or inspect its sources.
  try {
    const stored = readRunRecord(readBoundedText(path.join(runDir, RUN_LAYOUT.config), RUN_TREE_BOUNDS.runRecord));
    if (!stored.ok && stored.legacy) return refuse('run', stored.detail);
  } catch { /* existing missing-run / missing-renderer handling below */ }
  if (deps.renderer === undefined) return refuse('renderer', NO_RENDERER);
  const opened = await openRun(runDir, deps.sources, now, 'nothing is rendered', deps.openReader ? { openReader: deps.openReader } : {});
  if (!opened.ok) return refuse(opened.stage, opened.reason, { ...(opened.reasons ? { reasons: opened.reasons } : {}), ...(opened.refusals ? { refusals: opened.refusals } : {}) });
  const { run, runId, subject, declared } = opened;
  logRun = run;
  // No site without the run record's D11 raw-read disclosure, which every page's machine form and the appendix then carry (033).
  // openRun has refused an unbriefed run, so the brief was issued.
  const rawRead = rawReadGate(run, { runId, declaredProvider: declared.agentProvider, briefIssued: true }, 'a site is rendered');
  if (!rawRead.ok) return refuse('raw-read-disclosure', rawRead.reason);
  const ablationGuard = checkFigureAblationCloseGuard(run);
  if (!ablationGuard.allowed) return refuse('ablation-variant', ablationGuard.reason);
  const pinned = subject.pinnedRevision.commit;

  const credential = await credentialStepCheck(run, 'render', deps.probe, now);

  const draftRev = latestPassedDraft(run);
  if (!draftRev.ok) return refuse('draft', `nothing is rendered: ${draftRev.reason}`);
  let doc: Readonly<Record<string, unknown>>;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(draftRev.bytes));
    if (!isRecord(parsed) || draftRev.bytes.byteLength > SUBJECT_JSON_LIMITS.maxBytes) throw new Error('not an object');
    doc = parsed;
  } catch {
    return refuse('draft', `draft revision ${draftRev.revision} is not one bounded JSON object`);
  }
  // A v14 draft renders exactly as the same draft without its figure plan (version 2.33); the plan's findings join the re-derivation.
  const planFindings = figurePlanFindings(doc);
  // A v24 draft renders exactly as the same draft without its pages' `pageType` and `viewOmitted` (version 2.74).
  // A v26 or v27 draft's deployment pages that home no placement and carry no `viewOmitted` (version 2.77), read before the scaffolding goes; each
  // shows the deployment view, or says this render did not derive it.
  const deploymentPages = hasDeploymentViewForm(doc['schemaVersion']) ? pagesShowingDeploymentView(doc) : undefined;
  const performanceCostSections = hasChartForm(doc['schemaVersion'])
    ? list(doc['sections']).flatMap((section) => isRecord(section) && section['pageType'] === PERFORMANCE_AND_COST_VIEW
      && typeof section['id'] === 'string' && isRecord(section['disposition']) && section['disposition']['kind'] === 'produced'
      ? [section['id']] : [])
    : [];
  // The draft as written, its pages' types kept, for the question-kind coverage (version 2.110), as check reads it.
  const paged = doc;
  doc = withoutPageScaffolding(withoutFigurePlan(doc));
  // A v16 draft's walks (version 2.40): checked again here without the maps, as check reports them; drawn from `walked` below, and every
  // other reader is handed the draft without them.
  const walked = doc;
  const walkFindingsNow = walkFindings(walked, {});
  // A v17 draft's view levels (version 2.50) likewise: checked again after every other finding, without the maps.
  // A v18 draft's code excerpts' highlights and notes (version 2.54) likewise.
  doc = withoutHeroRegions(withoutCodeMarks(withoutLevels(withoutWalks(doc))));

  const screenLoad = await screenLoaderOf(deps.loadScreen, deps.sources.recordsRoot, now)(placementSubjectOf(subject));
  if (!screenLoad.ok) return refuse('screen', screenLoad.why);
  const scopedScreen = screenPillarCitationMetadata(doc, screenLoad.screen);
  if (!scopedScreen.ok) return refuse('screen', scopedScreen.why);
  const { screen } = scopedScreen;
  if (hasWithheldHeroIdentity(doc, secretPathOf(screen))) return refuse('screen', 'the hero identity is withheld by screening');
  const reader = (deps.openReader ?? openPinnedObjectReader)({ gitDir: path.join(subject.clone.path, '.git'), revision: pinned });
  let derived: Derived;
  try {
    derived = await deriveFindings(doc, { pinned, screen, reader }, draftRules(pinned, declared.maxQuestions, opened.poleLimit));
  } catch (cause) {
    if (cause instanceof GitObjectReadRefusal) return refuse('object-read', `an object at the pinned revision could not be read: ${cause.message}`, { objectRead: cause.toJSON() });
    throw cause;
  }
  const findings = [...derived.findings];
  applyHeroFindings(doc, findings);
  applyContainmentFindings(doc, findings);
  // A v12 draft's model and view findings (version 2.24), as check reports them without the tree.
  const modelSchemaPaths = new Set(findings.filter((finding) => finding.kind === 'schema').map((finding) => finding.at));
  if (hasModelForm(doc['schemaVersion'])) {
    findings.push(...modelFindings(doc, modelSchemaPaths, undefined, undefined, overflowSelection(doc)));
  }
  if (hasArchitectureMapForm(doc['schemaVersion'])) findings.push(...architectureHeroFindings(doc, modelSchemaPaths));
  findings.push(...planFindings);
  findings.push(...walkFindingsNow);
  findings.push(...levelFindings(walked, findings, {}));
  findings.push(...codeMarkFindings(walked, findings));
  findings.push(...heroRegionFindings(walked));
  findings.push(...htmlFigureFindings(walked, new Set(findings.filter((finding) => finding.kind === 'schema').map((finding) => finding.at))));
  // A v22 draft's analogies and running example (version 2.66), as check reports them.
  const schemaPaths = new Set(findings.filter((finding) => finding.kind === 'schema').map((finding) => finding.at));
  findings.push(...analogyFindings(walked, schemaPaths), ...exampleFindings(walked, schemaPaths));
  if (findings.length > 0) {
    return refuse('rederive', `draft revision ${draftRev.revision} passed its check, but checking it again at this render from the objects read now finds ${findings.length} finding(s); the stored result is not trusted, so nothing is rendered`,
      { reasons: findings.map((finding) => `${finding.kind} at ${finding.at}`) });
  }

  const review = await reviewOfRecord(opened, deps);

  // The derived structure (REQ-polaris-generation-034 version 2.3): the record check kept for this draft revision, compared with the facts
  // re-derived now from the tree this reader lists, under the currency policy committed at the Syzygy checkout. No draft member reaches it.
  // The declared manifest facts (version 2.9, syzygy-3efd.36): derived here by the rules of version 2.7, from the tree this render lists, the
  // blobs a pinned reader whose object bound is 1 MiB reads one call per file, the bound screen and the run's content classes, as check
  // derives its member. Never read from a stored check record, which lies within the agent sessions' write reach.
  const readMaps = async (): Promise<{ readonly derivedStructure: LocalDerivedStructure; readonly manifestFacts: ManifestFacts }> => ({
    derivedStructure: await derivedStructureAt({
      run, revision: draftRev.revision, pinned, repositoryId: subject.repository.repositoryId, reader, isSecretPath: secretPathOf(screen),
      policy: (deps.currencyPolicy ?? (() => readCurrencyPolicy(deps.sources.recordsRoot)))(),
    }),
    // Its own 1 MiB session, not the one `renderBodyMembers` opens later: the maps are read at one of two points (before the draft's bases
    // for a v15 draft, after them otherwise), so sharing would hold a session open across the steps between.
    manifestFacts: await renderManifestFacts(subject.clone.path, pinned, deps, screen, opened.contentClasses, reader),
  });
  // A v15 draft's bases (version 2.35) are drawn from the maps as this render derives them, so for it alone the maps are read before the
  // figures are built; every earlier draft reads them where it always has, after its input is built (R38 finding 7).
  const early = hasBaseForm(doc['schemaVersion']) ? await readMaps() : undefined;
  const bases = early === undefined ? NO_BASES : baseViewsAt(doc, early.derivedStructure, early.manifestFacts, screen, establishedAtCheck(run, draftRev.revision, early.derivedStructure));
  if (bases.disagreed.length > 0) {
    return refuse('rederive', `draft revision ${draftRev.revision} passed its check against a derived map, but the map this render derives gives its base view(s) a finding; the stored result is not trusted, so nothing is rendered`,
      { reasons: bases.disagreed.map((i) => `base view at $.diagrams[${i}]`) });
  }

  // A v12 draft's figures are drawn from its views' expansion (version 2.24): each view as the schema-v11 diagram it stands for.
  const modelDoc = withArchitectureOverflow(doc);
  const figureDoc = hasModelForm(doc['schemaVersion']) ? expandFigureModel(modelDoc, bases) : doc;
  const input = buildLocalInput({ opened, doc: figureDoc, derived, review, screen, credential, algorithm: reader.algorithm, ...(bases.pending.size === 0 ? {} : { bases: bases.pending }) });
  if (!input.ok) return refuse(input.stage, input.reason);
  const { derivedStructure, manifestFacts } = early ?? await readMaps();
  // Version 2.19 (syzygy-3efd.28): a v9 draft's edges, each decided again by rule `relation-witness` from the facts this render derives itself.
  const edgeRelations = hasRelationForm(doc['schemaVersion'])
    ? edgeRelationsAt({ doc: figureDoc, derivedStructure, manifestFacts, imports: importFactsOfRecord(run, draftRev.revision), revision: pinned, screen, withheld: input.local.withheldElements ?? new Map(), listTree: () => reader.listTree() }) : undefined;
  // A base end names the fact identity it resolves to in the map this render derives (version 2.35), whether or not a drawn view shows it;
  // null where the map is not established at this render or the path names no one element of it (R38 finding 9).
  const endMaps = early === undefined ? undefined : renderBaseMaps(early.derivedStructure, early.manifestFacts);
  const drawnEnd = (end: Readonly<Record<string, unknown>>): string | null => {
    const map = endMaps?.[end['map'] === 'units' ? 'units' : 'directories'];
    const named = map === undefined || typeof end['path'] !== 'string' ? [] : resolveBasePath(map, end['path']);
    return named.length === 1 ? map!.elements[named[0]!]!.factId : null;
  };
  const model = hasModelForm(doc['schemaVersion']) ? localModelOf(modelDoc, drawnEnd) : undefined;
  const systemMap = hasArchitectureMapForm(doc['schemaVersion'])
    ? renderArchitecture(doc, pinned, manifestFacts, draftRev.check, derived, screen, opened.contentClasses, input) : undefined;
  // Version 2.62 (syzygy-5dhm.116): the limits and defaults, derived here the same way, for the cliffs page and R24 S2's
  // bidirectional configuration-key and default reconciliation (syzygy-5dhm.120).
  const limitsAndDefaults = await renderLimits(subject.clone.path, pinned, deps, screen, opened.contentClasses, reader);
  // The declared test names (version 2.38, syzygy-5dhm.45), the rough-edge markers (2.43, syzygy-5dhm.46), the documents' paths,
  // identifiers and config defaults (2.48 + syzygy-5dhm.120) and the changelog timeline (2.61, syzygy-5dhm.47), each derived here the
  // same way for its reference page, through one blob session of one bounded reader (syzygy-5dhm.138, syzygy-5dhm.141).
  const { testNames, roughEdges, docsAndCode, changelogTimeline } = await renderBodyMembers(subject.clone.path, pinned, deps, screen, opened.contentClasses, reader, limitsAndDefaults);
  // Version 2.80 (syzygy-5dhm.77): the salience ranking, computed from the derived structure, the rendered revision's stored import facts
  // and the test names above; it reads no blob.
  const salience = deriveSalience({ structure: derivedStructure, imports: importFactsOfRecord(run, draftRev.revision), testNames });
  // Version 2.84 (syzygy-5dhm.78): which of the ranking's top units the reading content cites, stated as a count on the review page.
  const topUnits = topUnitCoverage(figureDoc, salience);
  // Version 2.110 (syzygy-5dhm.132): which kinds of newcomer question some place of the reading content answers per major unit, decided
  // from the schema's kinds of place and the units of the tree this render listed, stated on the review page after the top units. A draft
  // before page types (schema v24) gets no group, so every page of it keeps the bytes version 2.109 renders.
  const kindCoverage = hasPageViewForm(doc['schemaVersion']) ? questionKindCoverage(paged, figureDoc, deriveTreeFacts(derived.listedTree, secretPathOf(screen))) : undefined;
  // Version 2.105 (syzygy-5dhm.40): model-free prose measures per page, compared with the previous run of this repository, shown on review.html.
  const currentProse = proseMeasuresOfDraft(figureDoc, { ...sectionPlacement(figureDoc), deepDivePage });
  const checkedAt = typeof draftRev.check['checkedAt'] === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(draftRev.check['checkedAt'])
    ? draftRev.check['checkedAt'] : new Date(now).toISOString();
  const proseMeasures = { ...currentProse, comparison: proseMeasuresDifference(run, subject.repository.repositoryId, checkedAt, currentProse) };
  // Version 2.106 (syzygy-5dhm.85): stored benchmark scorecard per mechanism version and run-over-run delta, shown on review.html.
  const benchmarkScorecard = readRunBenchmarkScorecard(run, subject.repository.repositoryId);
  // Version 2.70 (syzygy-3efd.47): the pinned tree's size and coverage in first-party bytes, each size read from its object's header alone.
  const sized = await renderSizeMap(derivedStructure, reader, screen, figureDoc);
  const sizeMap = sized.sizeMap;
  // Version 2.73 (syzygy-3efd.48): the atlas, decided and carded from the same listing, the size map, the render's manifest member and
  // the rendered revision's stored import edges; it reads no blob.
  const atlas: Atlas = deriveAtlas({ sizeMap, structure: derivedStructure, entries: sized.entries, screen: sized.screen, inspected: sized.inspected,
    manifest: manifestFacts, imports: importEdgesOfRecord(run, draftRev.revision, sized.entries === null ? null : new Set(sized.entries.map((entry) => entry.path))) });
  // Version 2.102 (syzygy-fnry.10, review R-SUBSYS-SPEC-1 note 5): a v31 draft's subsystem partition, check's, read back from the rendered
  // revision's check record under its closed form and re-screened against the listing the size map read; the render derives none.
  const subsystemPartition = hasSubsystemForm(doc['schemaVersion'])
    ? subsystemPartitionOfRecord(subsystemMemberOfRecord(run, draftRev.revision), sized.entries, sized.screen, doc['subsystems']) : undefined;
  // Version 2.40: a v16 draft's walks, each step's node as this render draws it; a walk the render cannot resolve is left out.
  const walks = walksAt(walked, bases.resolved);
  // Version 2.50: a v17 draft's view levels, for its figures' two attributes and its zoom links.
  const viewLevels = viewLevelsAt(walked);
  // Version 2.54: a v18 draft's code excerpts, numbered, with their highlights and notes.
  const codeMarks = codeMarksAt(walked);
  // R23 S2 (syzygy-5dhm.117): assertion-call and failure-string harvests per unit, derived here for v31+ renders so earlier renders keep their bytes.
  const invariantsAndFailures = hasSubsystemForm(doc['schemaVersion'])
    ? await renderInvariantsAndFailures(subject.clone.path, pinned, deps, screen, opened.contentClasses, reader) : undefined;
  // Version 2.59: a v19 draft's hero regions, each element with the index of the Pole it names.
  const heroRegions = heroRegionsAt(walked);
  const evaluationBinding = { run: opened.runId, repositoryId: subject.repository.repositoryId, pin: pinned, draftSha256: sha256(draftRev.bytes), asOf: new Date(now).toISOString() };
  const quantitativeCharts = hasChartForm(doc['schemaVersion']) && input.local.draftLayer.state === 'editorial-draft' ? (() => {
    const evidence = evaluateChartEvidence(doc, {
      binding: evaluationBinding, screen, classes: opened.contentClasses, algorithm: reader.algorithm, admitted: derived.admitted,
      excluded: new Set(derived.citedBlobs.flatMap((blob) => blob.path !== null && blob.outcome !== 'admitted' ? [blob.path] : [])),
      counts: { stage: 'rebuild', fresh: deriveTreeFacts(derived.listedTree, secretPathOf(screen)), kept: derivedStructure },
      ...(deps.chartEvaluation === undefined ? {} : { evaluations: deps.chartEvaluation(evaluationBinding) }),
      literalReachable: (anchor) => quantitativeLiteralSource(input.sources, anchor) !== undefined,
      estimateStanding: (claim) => {
        const block = input.local.blocks.get(claim);
        if (block?.unknownReason === 'excluded-content') return 'excluded-content';
        if (block?.marking === 'inferred' || block?.unknownReason === 'missing-evidence' && !review.counts && review.retainedChartClaims?.has(claim)) return 'inferred';
        return 'missing-evidence';
      },
    });
    return projectQuantitativeCharts(evaluationBinding, evidence);
  })() : undefined;
  const profileFlamegraphs = hasPillarForm(doc['schemaVersion']) && input.local.draftLayer.state === 'editorial-draft'
    ? await renderProfileFlamegraphs(subject.clone.path, pinned, deps, screen, opened.contentClasses, reader, evaluationBinding, profileFlamegraphHome(input.local, performanceCostSections))
    : undefined;
  const sanitizeBenchmarkText = (value: string): string => {
    try { return screen.screenBody(value) === undefined ? value : WITHHELD_TEXT; } catch { return WITHHELD_TEXT; }
  };
  const built = { ...input, local: { ...input.local, ...(quantitativeCharts === undefined ? {} : { quantitativeCharts }), ...(profileFlamegraphs === undefined ? {} : { profileFlamegraphs }), pages: withBenchmarkScorecard(withProseMeasures(((pages) => (kindCoverage === undefined ? pages : withQuestionKindCoverage(pages, kindCoverage)))(withTopUnitCoverage(input.local.pages, topUnits)), proseMeasures), benchmarkScorecard, sanitizeBenchmarkText), derivedStructure, manifestFacts, ...(deploymentPages === undefined ? {} : { deploymentView: deploymentView(manifestFacts), deploymentPages }), testNames, roughEdges, docsAndCode, changelogTimeline, limitsAndDefaults, ...(invariantsAndFailures === undefined ? {} : { invariantsAndFailures }), salience, sizeMap, atlas, ...(subsystemPartition === undefined ? {} : { subsystemPartition }), ...(edgeRelations === undefined ? {} : { edgeRelations: await edgeRelations }), ...(model === undefined ? {} : { model }), ...(systemMap === undefined ? {} : { systemMap }), ...(walks.size === 0 ? {} : { walks }), ...(viewLevels.size === 0 ? {} : { viewLevels }), ...(codeMarks.size === 0 ? {} : { codeMarks }), ...(heroRegions.size === 0 ? {} : { heroRegions }) } };

  const renderer = deps.renderer;
  const draw = (local: LocalRenderInput): ReadonlyMap<string, string> | string => {
    try { return renderer({ local, sources: built.sources }).files; } catch (cause) { return `the renderer refused the run: ${cause instanceof Error ? cause.message : 'unknown'}`; }
  };
  // The rendered-design review of record is decided from the pages this render draws, outside the review-status region, which is where
  // the decision is stated: draw once with the decision pending, decide it from those pages, then draw again with it stated, and refuse
  // unless the second drawing equals the first outside the region.
  const pending = draw(built.local);
  if (typeof pending === 'string') return refuse('render', pending);
  const standards = briefStandardsOf(run);
  const reviewed = buildDesignPacket({ run, runId, pinnedRevision: pinned, audience: declared.audience, files: pending, ...standardsInput(standards) });
  if (!reviewed.ok) return refuse('render', reviewed.stage === 'standards' ? `the design packet is not built: ${reviewed.reason}` : `the rendered pages cannot be compared outside the review-status region: ${reviewed.reason}`);
  const design = await designReviewOfRecord(opened, reviewed, { sources: deps.sources, now: () => now });
  // Version 2.82: the newcomer probe of record is decided the same way, from these pages outside the region, and stated in the region.
  const probed = buildNewcomerPacket({ run, runId, pinnedRevision: pinned, files: pending });
  const newcomer: NewcomerProbeState = probed.ok ? await newcomerProbeOfRecord(opened, probed, { sources: deps.sources, now: () => now })
    : { counts: false, why: `the newcomer packet is not built: ${probed.reason}` };
  const local: LocalRenderInput = { ...built.local, reviewStatus: built.local.reviewStatus.flatMap((item) => (item.id === 'review-status/design' ? [designStatusItem(design, run)]
    : item.id === NEWCOMER_STATUS_ID ? [newcomerStatusItem(newcomer), ...newcomerAnswerItems(newcomer, (text) => (screen.screenBody(text) === undefined ? text : WITHHELD_TEXT))] : [item])) };
  const files = draw(local);
  if (typeof files === 'string') return refuse('render', files);
  const published = buildDesignPacket({ run, runId, pinnedRevision: pinned, audience: declared.audience, files, ...standardsInput(standards) });
  if (!published.ok || published.sha256 !== reviewed.sha256) {
    return refuse('render', 'stating the rendered-design review in the review-status region changed the pages outside that region, so the review of record cannot be decided from them');
  }
  // The first RFC7-20 condition, checked on the output itself (dossier spec v1.5): every page carries the one sentence and its machine
  // disclosure, the appendix carries the disclosure in human form, and the machine view exists.
  const pagesMissing = [...files].filter(([file, html]) => file.endsWith('.html') && !(html.includes('class="run-sentence"') && html.includes(' data-disclosure-ids="'))).map(([file]) => file);
  const appendix = files.get('appendix.html');
  if (pagesMissing.length > 0 || appendix === undefined || !appendix.includes('class="run-disclosure"') || !files.has('machine.json')) {
    return refuse('render', `the rendered site does not carry the run disclosure: the one sentence and machine form on every page, the appendix and the machine view (${[...pagesMissing, ...(appendix === undefined ? ['appendix.html'] : [])].join(', ') || 'machine.json'})`);
  }
  if (opened.fast === true) {
    const missingBanner = [...files].filter(([file, html]) => file.endsWith('.html') && !(html.includes('class="fast-draft-banner"') && html.includes(FAST_MODE_BANNER))).map(([file]) => file);
    if (missingBanner.length > 0) {
      return refuse('render', `fast-mode rendered site is missing the required unreviewed-draft banner on page(s): ${missingBanner.join(', ')}`);
    }
  }
  // The code-content exemption (policy version 3) and the project-documentation exemption (version 5) admitted some bodies without the
  // active-content scan. Each holds at these pages only while they meet the renderCondition (version 7's text); where that cannot be confirmed,
  // each such body is scanned as before for these pages, and one with a finding is excluded whole here: a quoted or cited body cannot
  // leave the pages it is drawn on, so nothing is rendered. A redacted body is scanned over its complete body, which check kept as the
  // answer alone (`activeContentAsBefore`), so its withheld lines count and no withheld text reaches this step.
  // A whole body is scanned with its path, so its stage's detectors run (dossier policy 2.0.0's configuration detectors never over a body
  // Stage 1 places), and the active-content scan runs with no exemption.
  const scannedAsBefore = [...derived.admitted].filter(([cited, blob]) => (blob.withheld === undefined ? screen.scannedAsBefore(blob.raw, cited) : blob.activeContentAsBefore === true))
    .map(([cited]) => cited);
  const unconfirmed = scannedAsBefore.length === 0 ? null : pageSinkUnconfirmed(renderer, files);
  if (unconfirmed !== null) {
    return refuse('render', `${scannedAsBefore.length} cited blob(s) were admitted only under the screening policy's code-content or project-documentation exemption, and these pages cannot be confirmed to meet its render condition (${unconfirmed}); scanned as before for these pages they hold active content, so nothing is rendered`);
  }

  let site: string;
  try { site = writeSite(run, files); } catch (cause) { return refuse('write', `the site could not be written (${cause instanceof Error && cause.message.startsWith('invalid') ? cause.message : errno(cause)})`); }
  const quoted = built.local.blocks;
  const rendered = [...quoted.values()].reduce((n, block) => n + block.segments.filter((part) => part.kind === 'quotation').length, 0);
  // A withheld item (v1.5) carries none of its segments, so its withheld quotations are counted from the check's own record.
  const withheldQuotes = [...quoted].reduce((n, [id, block]) => n + (block.withheld !== undefined
    ? derived.excludedContent.filter((quotation) => quotation.blockId === id).length
    : block.segments.filter((part) => part.kind === 'withheld').length), 0);
  const report: RenderReport = {
    format: RENDER_REPORT_FORMAT,
    command: 'render',
    outcome: 'rendered',
    run,
    site,
    draftRevision: draftRev.revision,
    ...(opened.fast ? { fast: true as const } : {}),
    draftLayer: built.local.draftLayer.state === 'editorial-draft' ? { state: 'editorial-draft' } : built.local.draftLayer,
    fidelityReview: review.counts ? { counts: true, packetSha256: review.packetSha256, label: 'Observed' } : { counts: false, why: review.why },
    designReview: design.counts ? { counts: true, packetSha256: design.packetSha256, label: 'Observed' } : { counts: false, packetSha256: reviewed.sha256, why: design.why },
    pages: [...files.keys()].filter((file) => file.endsWith('.html')).length,
    quotations: { rendered: built.local.draftLayer.state === 'editorial-draft' ? rendered : 0, withheld: withheldQuotes, label: 'Observed' },
    sources: { admitted: built.sources.filter((source) => !source.exclusion.excluded).length, excluded: built.sources.filter((source) => source.exclusion.excluded).length },
    credential,
    disclosures: credential.required ? [...DISCLOSURES, CREDENTIAL_CHECK_DISCLOSURE] : DISCLOSURES,
  };
  logStep(run, 'render', now, { outcome: 'rendered', site: path.relative(run, site), draftRevision: draftRev.revision, draftLayer: report.draftLayer.state });
  return { ok: true, report };
}

/** The `importFacts` member as the rendered revision's check record holds it (version 2.49): its facts, and the SHA-256 of the member's
 * bytes in that record (two-space JSON indented one level, as `check` writes it). Unknown where the record cannot be read under the read
 * bound, holds no member (written before version 2.39, or bounded), or holds one in state `unknown`. No file body is read. */
export function importFactsOfRecord(run: string, revision: number): RecordImportFacts {
  let record: unknown;
  try { record = readCheckRecord(path.join(run, RUN_LAYOUT.checks, `rev-${revision}.json`)); } catch { return { state: 'unknown' }; }
  if (!isCheckRecordOf(record, revision) || !isRecord(record) || !isRecord(record['importFacts'])) return { state: 'unknown' };
  const member = record['importFacts'];
  if (member['state'] !== 'derived' || !Array.isArray(member['facts'])) return { state: 'unknown' };
  // The record lies within the agent sessions' write reach (version 2.10), and a fact's identity and form reach the page, the drawing and
  // machine.json: every fact must hold its closed forms, or the whole member is Unknown, never read in part.
  const facts: ImportFactOfRecord[] = [];
  for (const fact of member['facts'] as unknown[]) {
    const checked = importFactOf(fact);
    if (checked === undefined) return { state: 'unknown' };
    facts.push(checked);
  }
  // How many candidate files the import rules scanned (version 2.80, the salience ranking's inbound term): where none was, no import was
  // read, and an inbound count of 0 would be a claim with no evidence.
  const scanned = typeof member['scanned'] === 'number' && Number.isSafeInteger(member['scanned']) && member['scanned'] >= 0 ? member['scanned'] : 0;
  return { state: 'derived', facts, sha256: importFactsDigest(member), scanned };
}

/** The listed `edges` of the rendered revision's `importFacts` member and its `scanned` (version 2.73, an atlas card's dependents). The
 * record lies within the agent sessions' write reach, so every edge must hold its closed form, or the member is Unknown, never read in
 * part: exactly the members `from`, `to` and `statements`; `statements` a positive safe integer; `from` and `to` two different
 * `package.json` paths, each a path of the pinned tree (`tree`, where it could be listed); and no pair listed twice (R48 code review,
 * note 3). Unknown too where the record cannot be read, holds no member, or holds one in state `unknown`. No file body is read. */
export function importEdgesOfRecord(run: string, revision: number, tree: ReadonlySet<string> | null): AtlasImports {
  let record: unknown;
  try { record = readCheckRecord(path.join(run, RUN_LAYOUT.checks, `rev-${revision}.json`)); } catch { return { state: 'unknown' }; }
  if (!isCheckRecordOf(record, revision) || !isRecord(record) || !isRecord(record['importFacts'])) return { state: 'unknown' };
  const member = record['importFacts'];
  const scanned = member['scanned'];
  if (member['state'] !== 'derived' || !Array.isArray(member['edges']) || typeof scanned !== 'number' || !Number.isSafeInteger(scanned) || scanned < 0) return { state: 'unknown' };
  const edges: { from: string; to: string }[] = [];
  const seen = new Set<string>();
  for (const edge of member['edges'] as unknown[]) {
    if (!isRecord(edge) || Object.keys(edge).sort().join(',') !== 'from,statements,to') return { state: 'unknown' };
    const { from, to, statements } = edge;
    if (!isImportUnitPath(from, tree) || !isImportUnitPath(to, tree) || from === to) return { state: 'unknown' };
    if (typeof statements !== 'number' || !Number.isSafeInteger(statements) || statements < 1) return { state: 'unknown' };
    const key = `${from}\u0000${to}`;
    if (seen.has(key)) return { state: 'unknown' };
    seen.add(key);
    edges.push({ from, to });
  }
  return { state: 'derived', edges, scanned };
}

/** The `subsystemPartition` member of the rendered revision's check record (version 2.102), as read under the record read bound;
 * undefined where the record cannot be read or holds none. Its form is checked by `subsystemPartitionOfRecord`. */
function subsystemMemberOfRecord(run: string, revision: number): unknown {
  let record: unknown;
  try { record = readCheckRecord(path.join(run, RUN_LAYOUT.checks, `rev-${revision}.json`)); } catch { return undefined; }
  if (!isCheckRecordOf(record, revision) || !isRecord(record)) return undefined;
  return record['subsystemPartition'];
}

/** An import unit as an edge names it: a `package.json` path, of the pinned tree where the tree could be listed. */
const isImportUnitPath = (value: unknown, tree: ReadonlySet<string> | null): value is string =>
  typeof value === 'string' && (value === 'package.json' || value.endsWith('/package.json')) && (tree === null || tree.has(value));

type ImportFactOfRecord = Extract<ImportFactsInput, { readonly state: 'derived' }>['facts'][number];
const IMPORT_FACT_ID = /^_import-[1-9][0-9]*$/u;
const IMPORT_FORMS: ReadonlySet<unknown> = new Set(['import', 'import-type', 'side-effect', 're-export', 're-export-type']);
const STATEMENT_OUTCOMES: ReadonlySet<unknown> = new Set(['edge', 'same-unit', 'external', 'no-unit', 'unknown']);
const IMPORT_RULES: ReadonlySet<unknown> = new Set(['typescript-relative-import', 'typescript-package-import']);
const endOf = (value: unknown): value is string | null => value === null || typeof value === 'string';
/** A stored import fact in the members the `imports` row reads, each in its closed form, or undefined where any is not. */
function importFactOf(fact: unknown): ImportFactOfRecord | undefined {
  if (!isRecord(fact)) return undefined;
  const { id, rule, ruleVersion, form, outcome, from, to } = fact;
  if (typeof id !== 'string' || !IMPORT_FACT_ID.test(id) || !IMPORT_RULES.has(rule) || ruleVersion !== 1 || !IMPORT_FORMS.has(form)
    || !STATEMENT_OUTCOMES.has(outcome) || !endOf(from) || !endOf(to)) return undefined;
  return { id, rule: rule as string, ruleVersion, form: form as string, outcome: outcome as string, from, to };
}

const NO_BASES: ReturnType<typeof baseViewsAt> = { resolved: new Map(), pending: new Map(), refused: new Map(), disagreed: [] };

/** Whether each base map was established at check (version 2.35): the directory map where the record check kept is readable and not
 * `unknown` (this render's derived structure is `derived` exactly then, or is Unknown for the tree alone); the unit map where the check
 * record's `manifestFacts` member is not `unknown`. A check record that cannot be read counts as not established, so its view's base is
 * the notice, which draws nothing. */
function establishedAtCheck(run: string, revision: number, derivedStructure: LocalDerivedStructure): Readonly<Record<BaseMapName, boolean>> {
  let units = false;
  try {
    const record = readCheckRecord(path.join(run, RUN_LAYOUT.checks, `rev-${revision}.json`));
    const member = isRecord(record) ? record['manifestFacts'] : undefined;
    units = isRecord(member) && member['state'] === 'derived';
  } catch { units = false; }
  return { directories: derivedStructure.state === 'derived', units };
}

/** The render's own manifest-facts member (version 2.9): the tree listed by `reader`, each manifest read alone, through `read` where the
 * caller shares one, else through one blob session of a second pinned reader on the same clone whose object bound is `MANIFEST_BLOB_LIMIT`
 * (`openBodyReads`); `unknown` where the tree cannot be listed. */
export async function renderManifestFacts(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, read?: (path: string) => Promise<VerifiedBlob>): Promise<ManifestFacts> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return manifestFactsUnknown(cause.reason);
  }
  return withBodyReads(read, () => openBodyReads(clonePath, pinned, deps), (own) => deriveManifestFacts({ entries, screen, consented, read: own }));
}

/** The render's own test-names member (version 2.42): as `renderManifestFacts`, each test file read alone; `unknown` where the tree cannot
 * be listed. */
export async function renderTestNames(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, read?: (path: string) => Promise<VerifiedBlob>): Promise<TestNames> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return testNamesUnknown(cause.reason);
  }
  return withBodyReads(read, () => openBodyReads(clonePath, pinned, deps), (own) => deriveTestNames({ entries, screen, consented, read: own }));
}

/** One reader bound at `MANIFEST_BLOB_LIMIT` on the clone, read one blob per call through one blob session where the reader offers one
 * (`body-reads.ts`, syzygy-5dhm.138). */
export function openBodyReads(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>): BodyReads {
  return openBoundBodyReads(deps.openReader, clonePath, pinned, MANIFEST_BLOB_LIMIT);
}

/** The render's single-blob members after its maps: test names, rough edges, docs and code, and the changelog timeline, every body read
 * through one session of one reader bound at `MANIFEST_BLOB_LIMIT` (syzygy-5dhm.141), so the object store is opened once for all four. */
export async function renderBodyMembers(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, limits?: LimitsAndDefaults):
  Promise<{ readonly testNames: TestNames; readonly roughEdges: RoughEdges; readonly docsAndCode: DocsAndCode; readonly changelogTimeline: ChangelogTimeline }> {
  const bodies = openBodyReads(clonePath, pinned, deps);
  try {
    return {
      testNames: await renderTestNames(clonePath, pinned, deps, screen, consented, reader, bodies.read),
      roughEdges: await renderRoughEdges(clonePath, pinned, deps, screen, consented, reader, bodies.read),
      docsAndCode: await renderDocsAndCode(clonePath, pinned, deps, screen, consented, reader, bodies.read, limits),
      changelogTimeline: await renderChangelogTimeline(clonePath, pinned, deps, screen, consented, reader, bodies.read),
    };
  } finally {
    await bodies.close();
  }
}

/** The render's own rough-edges member (version 2.43): as `renderTestNames`, each source file read alone, through `read` where the
 * caller shares one (`openBodyReads`), else through reads of its own of the same kind; `unknown` where the tree cannot be listed. */
export async function renderRoughEdges(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, read?: (path: string) => Promise<VerifiedBlob>): Promise<RoughEdges> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return roughEdgesUnknown(cause.reason);
  }
  return withBodyReads(read, () => openBodyReads(clonePath, pinned, deps), (own) => deriveRoughEdges({ entries, screen, consented, read: own }));
}

/** The render's own docs-and-code member (version 2.48): as `renderRoughEdges`, each document and code file read alone, through `read`
 * where the caller shares one (`openBodyReads`), else through reads of its own of the same kind; `unknown` where the tree cannot be
 * listed. */
export async function renderDocsAndCode(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, read?: (path: string) => Promise<VerifiedBlob>, limits?: LimitsAndDefaults): Promise<DocsAndCode> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return docsAndCodeUnknown(cause.reason);
  }
  return withBodyReads(read, () => openBodyReads(clonePath, pinned, deps), (own) => deriveDocsAndCode({ entries, screen, consented, read: own, ...(limits === undefined ? {} : { limits }), commandsAndFlags: true }));
}

/** The render's own changelog timeline (version 2.61): as `renderRoughEdges`, each changelog file read alone; `unknown` where the tree
 * cannot be listed. */
export async function renderChangelogTimeline(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }, read?: (path: string) => Promise<VerifiedBlob>): Promise<ChangelogTimeline> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return changelogTimelineUnknown(cause.reason);
  }
  return withBodyReads(read, () => openBodyReads(clonePath, pinned, deps), (own) => deriveChangelogTimeline({ entries, screen, consented, read: own }));
}

/** The render's own limits-and-defaults member (version 2.62): as `renderDocsAndCode`, through its own pinned reader whose object bound is
 * `MANIFEST_BLOB_LIMIT`, but `LIMITS_READ_BATCH` files to a call; `unknown` where the tree cannot be listed. */
export async function renderLimits(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }): Promise<LimitsAndDefaults> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return limitsUnknown(cause.reason);
  }
  const bodyReader = (deps.openReader ?? openPinnedObjectReader)({ gitDir: path.join(clonePath, '.git'), revision: pinned, maxObjectBytes: MANIFEST_BLOB_LIMIT });
  return deriveLimits({ entries, screen, consented, readMany: (paths) => bodyReader.readBlobs(paths) });
}

/** The render's own invariants-and-failures member (syzygy-5dhm.117, R23 S2): as `renderLimits`, through its own pinned reader whose
 * object bound is `MANIFEST_BLOB_LIMIT`, in batches of 64 files; `unknown` where the tree cannot be listed. */
export async function renderInvariantsAndFailures(clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> }): Promise<InvariantsAndFailures> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return invariantsAndFailuresUnknown(cause.reason);
  }
  const bodyReader = (deps.openReader ?? openPinnedObjectReader)({ gitDir: path.join(clonePath, '.git'), revision: pinned, maxObjectBytes: MANIFEST_BLOB_LIMIT });
  return deriveInvariantsAndFailures({ entries, screen, consented, readMany: (paths) => bodyReader.readBlobs(paths) });
}

/** Choose the home for committed-profile flamegraphs (version 2.99): the first produced section covering the `performance-and-cost`
 * pillar, else the first produced `performance-and-cost` page-type section, else the `performance-and-cost` pillar entry itself. */
function profileFlamegraphHome(local: LocalRenderInput, performanceCostSections: readonly string[]): ProfileFlamegraphHome {
  const produced = new Set(local.draft.sections.filter((section) => section.disposition.kind === 'produced').map((section) => section.id));
  if (local.pillars?.kind === 'accounted') {
    const perf = local.pillars.rows.find((row) => row.id === PERFORMANCE_AND_COST_VIEW);
    if (perf?.disposition === 'covered') {
      const target = perf.sections.find((id) => produced.has(id));
      if (target !== undefined) return { kind: 'section', target };
    }
  }
  const typed = performanceCostSections.find((id) => produced.has(id));
  if (typed !== undefined) return { kind: 'section', target: typed };
  return { kind: 'pillar', target: PERFORMANCE_AND_COST_VIEW };
}

/** Committed-profile flamegraphs derived at render time (version 2.99, syzygy-ea4w.10): reads screened profile blobs through a reader
 * bound at `PROFILE_MAX_BYTES`, opening no blob session when no readable candidate profile exists in the pinned tree. */
export async function renderProfileFlamegraphs(
  clonePath: string, pinned: string, deps: Pick<RenderDeps, 'openReader'>, screen: DossierScreen,
  consented: readonly string[] | null, reader: { readonly listTree: () => Promise<readonly TreeEntry[]> },
  evaluation: QuantitativeEvaluation, home: ProfileFlamegraphHome,
): Promise<LocalProfileFlamegraphs> {
  let entries: readonly TreeEntry[];
  try {
    entries = await reader.listTree();
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return profileFlamegraphsUnreadable(evaluation, home, cause.reason);
  }
  if (!hasReadableProfileCandidates(entries, screen, consented)) {
    return deriveProfileFlamegraphs({
      entries, screen, consented, evaluation, home,
      read: async () => { throw new Error('profile flamegraphs: unexpected blob read with no admitted candidate'); },
    });
  }
  return withBodyReads(undefined, () => openBoundBodyReads(deps.openReader, clonePath, pinned, PROFILE_MAX_BYTES),
    (read) => deriveProfileFlamegraphs({ entries, screen, consented, evaluation, home, read }));
}

/** Write the site into a new numbered directory under `site/`, through a staging directory renamed into place only when every file is
 * written. Returns the directory. */
function writeSite(run: string, files: ReadonlyMap<string, string>): string {
  for (const file of files.keys()) if (!isDossierPagePath(file)) throw new Error('invalid-output-path');
  const root = path.join(run, RUN_LAYOUT.site);
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const taken = fs.readdirSync(root).flatMap((name) => (/^(0|[1-9][0-9]*)$/.test(name) ? [Number(name)] : []));
  const target = path.join(root, String(taken.length === 0 ? 0 : Math.max(...taken) + 1));
  const staging = path.join(root, `.partial-${randomBytes(8).toString('hex')}`);
  fs.mkdirSync(staging, { mode: 0o700 });
  try {
    for (const [file, content] of files) {
      const out = path.join(staging, file);
      fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
      fs.writeFileSync(out, content, { mode: 0o600, flag: 'wx' });
    }
    if (fs.existsSync(target)) throw new Error('site-directory-exists');
    fs.renameSync(staging, target);
    return target;
  } catch (cause) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw cause;
  }
}

interface BuildInputs {
  readonly opened: Extract<OpenedRun, { ok: true }>;
  readonly doc: Readonly<Record<string, unknown>>;
  readonly derived: Derived;
  readonly review: ReviewOfRecord;
  /** The rendered-design review of record; absent while it is not yet decided, before the pages it is decided from are rendered. */
  readonly design?: DesignReviewOfRecord;
  readonly screen: DossierScreen;
  readonly credential: CredentialStepResult;
  readonly algorithm: 'sha1' | 'sha256';
  /** A v15 draft's bases as the render read them (version 2.35), by diagram identity; their display names' citations are read here. */
  readonly bases?: ReadonlyMap<string, PendingBase>;
}

function renderArchitecture(
  doc: Readonly<Record<string, unknown>>, pinned: string, manifest: ManifestFacts, successfulCheck: unknown,
  derived: Derived, screen: DossierScreen, consented: readonly string[] | null, input: Extract<Built, { ok: true }>,
): NonNullable<LocalRenderInput['systemMap']> {
  const { local, sources } = input;
  const withheldDraft = local.draftLayer.state === 'unknown' ? local.draftLayer.reason : null;
  const reach = { ...derived, screen, consented };
  const secretPath = secretPathOf(screen);
  const sourcePath = new Map(sources.filter(source => !source.exclusion.excluded).map(source => [source.sourceId, source.path]));
  const links = new Map<string, { readonly sourceId: string; readonly start: number; readonly end: number }>();
  const map = architectureMapAt({
    doc, pinned, manifest, successfulCheck, withheldDraft,
    held: (value) => typeof value['id'] === 'string' && (local.withheldElements?.has(value['id']) === true || secretPath(value['id']))
      || typeof value['label'] === 'string' && screen.screenBody(value['label']) !== undefined,
    standingOf: (citation, element) => {
      const standing = citationReach(citation, reach);
      if (standing === 'withheld') return 'withheld';
      const { id, path: cited, startLine: start, endLine: end } = citation;
      const elementId = element['id'];
      if (standing !== 'reaches-review' || typeof elementId !== 'string' || typeof id !== 'string'
        || typeof start !== 'number' || typeof end !== 'number') return 'unavailable';
      for (const [sourceId, ranges] of local.citationLines?.get(elementId) ?? []) {
        if (sourcePath.get(sourceId) !== cited || !ranges.some(range => range.start === start && range.end === end)) continue;
        links.set(JSON.stringify([elementId, id]), { sourceId, start, end });
        return 'admitted';
      }
      return 'unavailable';
    },
  });
  const declarationLinks = new Map(map.machine.declarations.flatMap(row => {
    if (!('citation' in row)) return [];
    const link = links.get(JSON.stringify([row.element, row.citation]));
    return link === undefined ? [] : [[row.fact, link] as const];
  }));
  return declarationLinks.size === 0 ? map : { ...map, declarationLinks };
}

type Built = { readonly ok: true; readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } | { readonly ok: false; readonly stage: RenderStage; readonly reason: string };

/** How much of a redacted-span body screening kept: partially retained, or, where the emptied body no longer matches a detector and
 * `redactBody` withholds every line, retained with every line withheld (syzygy-mea.3 round-1 note 6). Never "not retained". */
export const redactedExtent = ({ withheld, lines }: { readonly withheld: number; readonly lines: number }): string => (withheld >= lines
  ? `retained by screening as redacted-span with every one of its ${lines} line(s) withheld`
  : `partially retained by screening as redacted-span: ${withheld} of its ${lines} line(s) withheld`);

/** The size map of version 2.70 at this render: the tree listed, the first-party sizes the rule may use read from their headers in one
 * call (a refused call leaves every size Unknown, never 0), and the draft's discovery account's `inspected` list where it can be read. */
async function renderSizeMap(structure: Parameters<typeof deriveSizeMap>[0]['structure'], reader: Pick<PinnedObjectReader, 'listTree' | 'blobSizes'>, screen: DossierScreen, doc: Readonly<Record<string, unknown>>): Promise<{
  readonly sizeMap: SizeMap; readonly entries: readonly SizeEntry[] | null; readonly inspected: readonly string[] | null;
  readonly screen: { readonly screenPath: DossierScreen['screenPath']; readonly isSecretPath: (path: string) => boolean; readonly visibility: DossierScreen['visibility'] };
}> {
  let entries: readonly SizeEntry[] | null = null;
  try { entries = await reader.listTree(); } catch (e) { if (!(e instanceof GitObjectReadRefusal)) throw e; }
  const discovery = isRecord(doc['discovery']) ? doc['discovery'] : undefined;
  const listed = discovery?.['inspected'];
  const inspected = Array.isArray(listed) && listed.every((p) => typeof p === 'string') ? listed as string[] : null;
  const sizeScreen = { screenPath: screen.screenPath, isSecretPath: secretPathOf(screen), visibility: screen.visibility };
  const sizes = new Map<string, number | null>();
  if (entries !== null && reader.blobSizes !== undefined) {
    const sized = sizedPaths(entries, sizeScreen);
    // Nothing to size, as in every private repository: the object store is not opened.
    if (sized.length > 0) {
      try {
        const read = await reader.blobSizes(sized.map((entry) => entry.id));
        sized.forEach((entry, i) => sizes.set(entry.path, read[i] ?? null));
      } catch (e) { if (!(e instanceof GitObjectReadRefusal)) throw e; }
    }
  }
  return { sizeMap: deriveSizeMap({ structure, entries, sizes, screen: sizeScreen, inspected }), entries, inspected, screen: sizeScreen };
}

/** A redacted body's provenance as the discovery row states it: the detectors that matched and the withheld line ranges, never the
 * matched text (syzygy-ts8u). */
export const redactionDetails = (redaction: BlobRedaction | undefined): string[] => (redaction === undefined ? [] : [
  `detectors matched: ${redaction.detectorIds.join(', ')}`,
  `withheld lines: ${redaction.withheldLineRanges.map(([first, last]) => (first === last ? `${first}` : `${first}\u2013${last}`)).join(', ')}`,
]);

/** The adapter from the checked local draft to the renderer's operator-agent input. */
/** A code excerpt's language where the draft names none (v1.3 note 5): read from the path's extension, never from the bytes. */
const LANGUAGES: Readonly<Record<string, string>> = { c: 'C', h: 'C', cc: 'C++', cpp: 'C++', hpp: 'C++', rs: 'Rust', go: 'Go', py: 'Python', js: 'JavaScript', mjs: 'JavaScript',
  ts: 'TypeScript', tsx: 'TypeScript', java: 'Java', rb: 'Ruby', lua: 'Lua', tcl: 'Tcl', sh: 'Shell', bash: 'Shell', md: 'Markdown', json: 'JSON', yml: 'YAML', yaml: 'YAML',
  toml: 'TOML', conf: 'Configuration', txt: 'Text', sql: 'SQL', html: 'HTML', css: 'CSS' };
export function languageOf(repositoryPath: string): string {
  const base = repositoryPath.slice(repositoryPath.lastIndexOf('/') + 1);
  if (base === 'Makefile' || base === 'makefile') return 'Makefile';
  const dot = base.lastIndexOf('.');
  return (dot > 0 ? LANGUAGES[base.slice(dot + 1).toLowerCase()] : undefined) ?? 'Source';
}

export function buildLocalInput(inputs: BuildInputs): Built {
  const { opened, doc, derived, review, design, screen, credential, algorithm } = inputs;
  const { run, runId, subject, declared } = opened;
  const pinned = subject.pinnedRevision.commit;
  const clean = (value: string): string => (screen.screenBody(value) === 'secret-detector-match' ? WITHHELD_TEXT : value);
  const isSecretPath = secretPathOf(screen);
  const shownPath = (repositoryPath: string): string => (isSecretPath(repositoryPath) ? SECRET_PATH : repositoryPath);

  // The class gate (`class-gate.ts`): the design packet carries these pages to a review session, so a blob screening admitted under a
  // class the run does not declare is neither quoted nor put on a source page; it is a counted row naming the class.
  const consented = opened.contentClasses;
  const withheldClass = new Map<string, string>();
  for (const repositoryPath of derived.admitted.keys()) {
    const missing = unconsentedClass(screen.contentClass(repositoryPath), consented);
    if (missing !== undefined) withheldClass.set(repositoryPath, missing);
  }
  // A body retained as redacted-span is partially retained, never "not retained" (syzygy-ts8u): its withheld and total line counts.
  const redacted = new Map([...derived.admitted].flatMap(([repositoryPath, blob]) => (blob.withheld === undefined ? [] : [[repositoryPath, { withheld: blob.withheld.length, lines: blob.retainedLines!.length }] as const])));
  const admitted = new Map([...derived.admitted].filter(([repositoryPath]) => !withheldClass.has(repositoryPath)));

  // Dossier spec v1.5 (`withheld-items.ts`): how each cited span stands at this render, read as the fidelity packet reads it. A span is
  // withheld when its blob is excluded whole or is not UTF-8, or when its range touches a line screening redacts, or its retained text
  // matches a detector; a span of a blob the class gate keeps from agent-bound artifacts keeps its own treatment.
  const outcomeOf = new Map(derived.citedBlobs.flatMap((cited) => (cited.path === null ? [] : [[cited.path, cited.outcome] as const])));
  const unnamedBlob = derived.citedBlobs.some((cited) => cited.path === null);
  const spanStanding = (citation: Readonly<Record<string, unknown>>): SpanStanding => {
    const cited = text(citation['path']);
    if (cited === undefined) return 'other';
    const blob = admitted.get(cited);
    // A blob the class gate withholds is not in `admitted` and its screening outcome is `admitted`, so it stands `other`.
    if (blob === undefined) {
      // A blob recorded without its path (`path: null`) is one `isSecretPath` answers for, as `review-reach.ts` reads it. The path screen
      // alone does not: it admits a Stage-2 path whose own text a configuration detector matches, and a span of such a file whose body
      // screening excluded would stand `other` and its item's text would render (syzygy-8hm6, review 1 of the fix).
      const outcome = outcomeOf.get(cited) ?? (unnamedBlob && isSecretPath(cited) ? 'secret-detector-match' : screen.screenPath(cited));
      return outcome === undefined || outcome === 'admitted' ? 'other' : packetSpanStanding(outcome);
    }
    const startLine = citation['startLine'], endLine = citation['endLine'];
    if (typeof startLine !== 'number' || typeof endLine !== 'number') return 'other';
    if (blob.withheld === undefined) return 'admitted';
    if (spanTouchesWithheld(blob.withheld, startLine, endLine)) return 'withheld';
    return screen.screenBody(blob.retainedLines!.slice(startLine - 1, endLine).join(''), cited) === 'secret-detector-match' ? 'withheld' : 'admitted';
  };
  const standingIn = (value: Readonly<Record<string, unknown>>): ((citationId: string) => SpanStanding) => {
    const by = new Map(list(value['citations']).filter(isRecord).flatMap((citation) => (text(citation['id']) === undefined ? [] : [[text(citation['id'])!, spanStanding(citation)] as const])));
    return (citationId) => by.get(citationId) ?? 'other';
  };
  // A withheld item's note: the withheld files it rests on, cited or quoted, and those it may name.
  const withheldNote = (value: Readonly<Record<string, unknown>>): WithheldNote | undefined => {
    const standing = standingIn(value);
    if (!isWithheldItem(value, standing)) return undefined;
    const { cited, quoted } = citationIdsOf(value);
    const ids = new Set([...cited, ...quoted].filter((id) => standing(id) === 'withheld'));
    const files = new Set(list(value['citations']).filter(isRecord).flatMap((citation) => (ids.has(text(citation['id']) ?? '') && text(citation['path']) !== undefined ? [text(citation['path'])!] : [])));
    const named = [...files].filter((file) => !isSecretPath(file)).sort();
    return { sources: files.size, named };
  };
  const withheldSpanCount = (value: Readonly<Record<string, unknown>>): number => {
    const standing = standingIn(value);
    return citationIdsOf(value).cited.filter((id) => standing(id) === 'withheld').length;
  };

  // A pillar reason needs current review support through one of its own screened cited spans. This decision precedes
  // source page selection so a path used only by an unresolved reason does not acquire a page or a discovery row.
  const supportedReasons = new Map<string, Readonly<Record<string, unknown>>>();
  const curPillars = hasPillarForm(doc['schemaVersion']);
  const reasonPaths = new Set<string>();
  const otherPaths = new Set<string>();
  if (curPillars) {
    const canShow = declared.agentTool.trim() !== '' && declared.agentProvider.trim() !== '' && (!credential.required || credential.passed);
    const current = canShow && review.counts && review.pillarSupport?.pinned === pinned ? review.pillarSupport.blocks : undefined;
    for (const { value } of pillarRows(doc)) {
      const reason = value['notApplicable'];
      if (!isRecord(reason)) continue;
      const id = text(reason['id']);
      const citations = list(reason['citations']).filter(isRecord);
      for (const citation of citations) {
        const cited = text(citation['path']);
        if (cited !== undefined) reasonPaths.add(cited);
      }
      if (id === undefined || !pillarTextAdmitted(id, screen) || !pillarTextAdmitted(reason['text'], screen)) continue;
      const admittedCitations = citations.filter(citation => pillarCitationAdmitted(citation, screen) && spanStanding(citation) === 'admitted');
      const supported = current?.get(id);
      if (supported === undefined || !admittedCitations.some(citation => supported.some(span => citation['id'] === span.citationId
          && citation['path'] === span.path && citation['startLine'] === span.startLine && citation['endLine'] === span.endLine
          && admitted.get(span.path)?.objectId === span.objectId))) continue;
      const citationIds = new Set(admittedCitations.map(citation => citation['id']));
      if (list(reason['quotations']).some(id => !citationIds.has(id))) continue;
      supportedReasons.set(id, { ...reason, citations: admittedCitations });
      for (const citation of admittedCitations) otherPaths.add(citation['path'] as string);
    }
    for (const { at, value } of collectCitations(doc)) {
      const cited = text(value['path']);
      if (cited !== undefined && !at.startsWith('$.pillars[')) otherPaths.add(cited);
    }
  }
  const reasonPathHidden = (cited: string): boolean => reasonPaths.has(cited) && !otherPaths.has(cited);
  const publicBlobs = curPillars ? derived.citedBlobs.filter(({ path }) => path === null || !reasonPathHidden(path)) : derived.citedBlobs;

  // Sources: every cited blob read now and admitted (whole, or in pieces when too long to quote whole), and every cited blob screening
  // excluded or the class gate withheld as a counted row with its reason. A blob whose path a secret detector matches is named nowhere.
  const sources: GenerationSource[] = [];
  const pieces = new Map<string, GenerationSource[]>();
  const sourceIdOf = (repositoryPath: string): string => `src-${sha256(repositoryPath).slice(0, 24)}`;
  for (const [repositoryPath, blob] of [...admitted].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (reasonPathHidden(repositoryPath)) continue;
    const identity = { sourceId: sourceIdOf(repositoryPath), repositoryId: subject.repository.repositoryId, revision: pinned, path: repositoryPath, objectId: blob.objectId, evaluationId: runId };
    const own = blob.withheld === undefined ? generationSourcesForBody({ ...identity, body: blob.raw })
      : generationSourcesForRedactedBody({ ...identity, projection: blob.projection!, policySha256: screen.policySha256 });
    pieces.set(repositoryPath, [...own]);
    sources.push(...own);
  }
  // The excluded rows' identifiers are keyed by the run and its pinned revision, not by a fresh key per render, so a later render of the
  // same subject names them alike and a rendered-design review of these pages survives it. The key hides nothing the page does not show:
  // each such row names its path, and no row is written for a path a secret detector matches.
  const runKey = createHash('sha256').update(`polaris-dossier excluded-source key\u0000${runId}\u0000${pinned}`).digest();
  for (const cited of publicBlobs) {
    if (cited.path === null || cited.objectId === null) continue;
    // The closed exclusion vocabulary has no class reason; a withheld body is one not carried into generation, and its class is named on
    // the discovery page's row for it.
    const reason = cited.outcome !== 'admitted' ? EXCLUSION_REASON[cited.outcome] : withheldClass.has(cited.path) ? 'body-not-retained-for-generation' : undefined;
    if (reason === undefined) continue;
    sources.push({
      // Version 8: a private repository's excluded or withheld blob keeps its object id only in the run directory's check records and
      // review packets, never on a page (the code-structure rule).
      sourceId: excludedSourceId(runKey, cited.path), repositoryId: subject.repository.repositoryId, revision: pinned, path: cited.path, objectId: screen.visibility === 'private' ? null : cited.objectId,
      evaluationId: runId, classificationBasis: cited.read ? 'body' : 'path-only', exclusion: { excluded: true, reason }, spans: [],
    });
  }
  if (sources.length === 0) return { ok: false, stage: 'sources', reason: 'the draft cites no blob Syzygy can name, so there is no source population to render' };
  const byteOf = (raw: string, line: number): number => {
    let at = 0;
    for (let seen = 1; seen < line; seen++) {
      const next = raw.slice(at).search(/\r\n|\r|\n/u);
      if (next === -1) return Buffer.byteLength(raw);
      at += next + (raw.slice(at + next, at + next + 2) === '\r\n' ? 2 : 1);
    }
    return Buffer.byteLength(raw.slice(0, at));
  };
  const pieceAt = (repositoryPath: string, byte: number): GenerationSource | undefined => {
    const own = pieces.get(repositoryPath);
    if (own === undefined) return undefined;
    return own.find(piece => piece.redaction === undefined
      ? piece.segment === undefined || (byte >= piece.segment.start && byte < piece.segment.end)
      : piece.spans.some(span => { const [start, end] = generationSpanRange(piece, span); return byte >= start && byte < end; }));
  };
  const citedSources = (value: Readonly<Record<string, unknown>>): string[] => [...new Set(list(value['citations']).flatMap((citation) => {
    if (!isRecord(citation)) return [];
    const cited = text(citation['path']);
    const blob = cited === undefined ? undefined : admitted.get(cited);
    const piece = blob === undefined ? undefined : pieceAt(cited!, blob.lineByteOffsets?.[(typeof citation['startLine'] === 'number' ? citation['startLine'] : 1) - 1] ?? byteOf(blob.raw, typeof citation['startLine'] === 'number' ? citation['startLine'] : 1));
    return piece === undefined ? [] : [piece.sourceId];
  }))];
  // The cited lines behind each citation mark, by claim and source piece: a mark shows its file and lines on hover and focus (v1.5). These
  // are the draft's ranges, checked against the blob at this render; a withheld item's are never shown, since it cites no admitted piece.
  const citationLines = new Map<string, Map<string, { start: number; end: number }[]>>();
  const cites = (claimId: string, value: Readonly<Record<string, unknown>>): string[] => {
    const lines = new Map<string, { start: number; end: number }[]>();
    for (const citation of list(value['citations']).filter(isRecord)) {
      const [sourceId] = citedSources({ citations: [citation] });
      const startLine = citation['startLine'], endLine = citation['endLine'];
      if (sourceId === undefined || typeof startLine !== 'number' || typeof endLine !== 'number') continue;
      const ranges = lines.get(sourceId) ?? [];
      if (!ranges.some(range => range.start === startLine && range.end === endLine)) ranges.push({ start: startLine, end: endLine });
      lines.set(sourceId, ranges);
    }
    if (lines.size > 0) citationLines.set(claimId, lines);
    return citedSources(value);
  };
  const anchorOf = (source: GenerationSource, start: number, end: number): EvidenceAnchor => ({
    targetClass: 'evidence-artifact-identifier-with-integrity-digest', identifier: source.objectId!, algorithm, fragment: { start, end }, targetState: pinned, pathLabel: source.path,
  });
  const sourceAnchors = new Map(sources.filter((source) => !source.exclusion.excluded && source.spans.length > 0).map((source) => {
    const [start, end] = generationSpanRange(source, source.spans[0]!);
    return [source.sourceId, anchorOf(source, start, end)] as const;
  }));

  // Claim blocks: segments from the agent's text with every quotation replaced by Syzygy's located bytes, and the marking.
  // A quotation verified against a body the class gate withholds is withheld like one from an excluded file, naming the class.
  const verified = new Map(derived.quotations.filter((quotation) => !withheldClass.has(quotation.path)).map((quotation) => [`${quotation.blockId}\u0000${quotation.index}`, quotation]));
  const classOf = new Map(derived.quotations.filter((quotation) => withheldClass.has(quotation.path)).map((quotation) => [`${quotation.blockId}\u0000${quotation.index}`, withheldClass.get(quotation.path)!]));
  const excluded = new Set([...derived.excludedContent.map((quotation) => `${quotation.blockId}\u0000${quotation.index}`), ...classOf.keys()]);
  const executions = new Map(list(doc['executions']).flatMap((entry) => (isRecord(entry) && text(entry['id']) !== undefined ? [[text(entry['id'])!, clean(text(entry['command']) ?? '')] as const] : [])));
  const support = review.counts ? review.verdict.blockSupport : {};
  const blocks = new Map<string, LocalBlock>();
  const unindexedNames = new Set<string>();
  let withheldExcerpts = 0;
  const claimBlocks = collectBlocks(doc).filter((candidate) => candidate.textKey === 'text');
  for (const block of claimBlocks) {
    const id = text(block.value['id'])!;
    const value = PILLAR_REASON_PATH.test(block.at) ? supportedReasons.get(id) : block.value;
    if (value === undefined) continue;
    const prose = text(value['text']) ?? '';
    const label = value['label'];
    // A withheld item (dossier spec v1.5): none of the agent's text for it renders, since the agent read the clone without restriction and
    // its text may derive from what screening withheld (RFC2-23). Syzygy says what is withheld, with the count on the item (RFC5-17).
    const held = label === 'non-normative' ? undefined : withheldNote(value);
    if (held !== undefined) {
      blocks.set(id, { marking: 'unknown', unknownReason: 'excluded-content', basis: WITHHELD_BASIS, segments: [{ kind: 'prose', text: withheldSentence(held) }], executions: [], withheld: held });
      continue;
    }
    const judgement = label === 'inferred' && value['judgement'] === true ? (list(value['citations']).length === 0 ? 'uncited' as const : 'cited' as const) : undefined;
    const marks = { ...(judgement === undefined ? {} : { judgement }), ...(withheldSpanCount(value) === 0 ? {} : { withheldSpans: withheldSpanCount(value) }) };
    let segments: LocalSegment[] = [];
    let at = 0;
    let withheld = false;
    const unconsented = new Set<string>();
    leadInQuotationSpans(prose).forEach((span, index) => {
      segments.push({ kind: 'prose', text: prose.slice(at, span.open) });
      const key = `${id}\u0000${index}`;
      const found = verified.get(key);
      if (found !== undefined) {
        const blob = admitted.get(found.path)!;
        const [start, end] = found.byteRange;
        const piece = pieceAt(found.path, start)!;
        segments.push({ kind: 'quotation', sourceId: piece.sourceId, start, end, text: generationSourceTextAt(piece, start, end)!, anchor: anchorOf(piece, start, end) });
      } else {
        if (!excluded.has(key)) throw new Error(`render: quotation ${index + 1} of block ${id} was neither verified nor excluded at this render`);
        segments.push({ kind: 'withheld', reason: 'excluded-content' });
        withheld = true;
        if (classOf.has(key)) unconsented.add(classOf.get(key)!);
      }
      at = span.close + 1;
    });
    segments.push({ kind: 'prose', text: prose.slice(at) });
    const secret = screen.screenBody(prose) === 'secret-detector-match';
    // A backticked span the path detector matches is never a name of the generated index (the index-and-task-routes change).
    // Spans are paired inside each prose segment, as the index reads them, never across a quotation.
    for (const part of segments) if (part.kind === 'prose') for (const span of backtickSpans(part.text)) if (screen.screenPath(span) === 'secret-detector-match') unindexedNames.add(span);
    if (secret) segments = [{ kind: 'prose', text: WITHHELD_TEXT }];
    segments = segments.filter((part) => part.kind !== 'prose' || part.text !== '');
    const named = list(value['executionIds']).flatMap((executionId) => (typeof executionId === 'string' && executions.has(executionId) ? [{ id: executionId, command: executions.get(executionId)! }] : []));
    const matched = secret ? { secretMatched: true as const } : {};
    const unknown = (reason: string, basis: string): LocalBlock => ({ marking: 'unknown', unknownReason: reason, basis, segments, executions: named, ...marks, ...matched });
    if (label === 'non-normative') blocks.set(id, { marking: 'non-normative', unknownReason: null, basis: 'the agent marks this block non-normative: it claims nothing from a source', segments, executions: [], ...matched });
    else if (label === 'unknown') blocks.set(id, unknown(text(value['reason']) ?? 'missing-evidence', 'the agent labels this block Unknown'));
    else if (withheld || secret) {
      blocks.set(id, unknown('excluded-content', secret ? 'a secret detector matches its text, so it is withheld'
        : unconsented.size > 0 ? `a quotation it rests on is from a ${[...unconsented].sort().join(' or ')} file, ${unconsentedText([...unconsented].sort().join(' or '), consented).replace(/^withheld/u, 'which is withheld')}, so the quotation is not shown`
          : 'a quotation it rests on is from a file screening excludes, so the quotation is neither verified nor shown'));
    }
    else if (support[id] === 'supported') {
      blocks.set(id, { marking: 'inferred', unknownReason: null, basis: 'the agent\'s claim, which the counted fidelity review judged supported by the spans it cites', segments, executions: named, ...marks });
    } else if (judgement === 'uncited' && support[id] === 'advisory') {
      blocks.set(id, { marking: 'inferred', unknownReason: null, basis: JUDGEMENT_BASIS, segments, executions: named, ...marks });
    } else {
      blocks.set(id, unknown('missing-evidence', review.counts ? `the counted fidelity review judged it ${support[id] ?? 'not at all'}, not supported` : `no fidelity review counts for this draft: ${review.why}`));
    }
  }

  // A code excerpt: the cited lines from Syzygy's own read, as one quotation per source piece they fall in, never the draft's text. A
  // blob screening or the class gate withholds, or a range touching a withheld line, renders withheld with none of its bytes.
  const excerpt = (repositoryPath: string, startLine: number, endLine: number): LocalSegment[] => {
    const withheld: LocalSegment[] = [{ kind: 'withheld', reason: 'excluded-content' }];
    const blob = admitted.get(repositoryPath);
    if (blob === undefined || (blob.withheld !== undefined && blob.withheld.some((n) => n >= startLine && n <= endLine))) return withheld;
    const start = blob.lineByteOffsets?.[startLine - 1] ?? byteOf(blob.raw, startLine);
    const end = blob.lineByteOffsets === undefined ? byteOf(blob.raw, endLine + 1) : blob.lineByteOffsets[endLine] ?? blob.originalBytes!;
    const parts: LocalSegment[] = [];
    for (let at = start; at < end;) {
      const piece = pieceAt(repositoryPath, at);
      if (piece === undefined) return withheld;
      const covering = piece.redaction === undefined ? [piece.segment?.start ?? 0, piece.segment?.end ?? Buffer.byteLength(blob.raw)]
        : piece.spans.map((span) => generationSpanRange(piece, span)).find(([a, b]) => at >= a && at < b);
      if (covering === undefined) return withheld;
      const until = Math.min(end, covering[1]!);
      const shown = generationSourceTextAt(piece, at, until);
      if (shown === undefined) return withheld;
      parts.push({ kind: 'quotation', sourceId: piece.sourceId, start: at, end: until, text: shown, anchor: anchorOf(piece, at, until) });
      at = until;
    }
    return parts.length === 0 ? withheld : parts;
  };

  // The draft in the renderer's shape. Only admitted sources are cited; a block whose every citation is excluded cites none.
  const plain = (id: string): string => {
    const block = blocks.get(id);
    const joined = block === undefined ? '' : block.segments.map((part) => (part.kind === 'withheld' ? '[withheld]' : part.text)).join('');
    return joined === '' ? '[no text]' : joined;
  };
  const paragraph = (value: unknown): DraftParagraph => {
    const record = isRecord(value) ? value : {};
    return { id: text(record['id'])!, text: plain(text(record['id'])!), sourceIds: record['label'] === 'non-normative' ? [] : cites(text(record['id'])!, record) };
  };
  const label = (value: unknown): string => clean(text(value) ?? '');
  // A code excerpt whose cited span is withheld (v1.5): counted, and a label over it alone reads `Withheld item`.
  const excerptHeld = (record: Readonly<Record<string, unknown>>): boolean => isRecord(record['citation']) && spanStanding(record['citation']) === 'withheld';
  // Whether everything a short label stands over is withheld: at least one claim block or excerpt, every one a withheld item or a
  // withheld excerpt. Such a label is the agent's text over withheld content, so it renders as Syzygy's `Withheld item` (v1.5).
  const leaves = (value: unknown): boolean[] => {
    if (Array.isArray(value)) return value.flatMap(leaves);
    if (!isRecord(value)) return [];
    if (value['kind'] === 'code') return [excerptHeld(value)];
    if (value['kind'] === 'empty') return [];
    const own = typeof value['id'] === 'string' && blocks.has(value['id']) ? [blocks.get(value['id'])!.withheld !== undefined] : [];
    return [...own, ...['children', 'items', 'entries', 'rows', 'cells', 'elements', 'definition', 'body', 'paragraphs', 'likeness', 'limit'].flatMap((key) => leaves(value[key]))];
  };
  const heldOver = (value: unknown): boolean => { const all = leaves(value); return all.length > 0 && all.every(Boolean); };
  const over = (content: unknown, value: unknown): string => (heldOver(content) ? WITHHELD_LABEL : label(value));
  const repeats = (record: Readonly<Record<string, unknown>>): { readonly repeatsDiagram?: string } => (text(record['repeatsDiagram']) === undefined ? {} : { repeatsDiagram: text(record['repeatsDiagram'])! });
  const entry = (value: unknown): DraftBlock => {
    const record = isRecord(value) ? value : {};
    const kind = record['kind'];
    if (kind === undefined) return { ...paragraph(value), children: list(record['children']).map(paragraph) };
    const shell = { id: text(record['id'])!, text: '', sourceIds: [], children: [] };
    const records = (key: string): Readonly<Record<string, unknown>>[] => list(record[key]).filter(isRecord);
    switch (kind) {
      case 'table': return { ...shell, element: { kind: 'table', caption: over(record['rows'], record['caption']), columns: list(record['columns']).map((column) => over(record['rows'], column)), rowHeaders: record['rowHeaders'] === true,
        rows: records('rows').map((row) => ({ id: text(row['id'])!, cells: list(row['cells']).map((cell) => (isRecord(cell) && cell['kind'] === 'empty' ? null : paragraph(cell))) })) } };
      case 'callout': return { ...shell, element: { kind: 'callout', tone: record['tone'] as 'note' | 'tip' | 'caution' | 'important', title: over(record['children'], record['title']), children: list(record['children']).map(entry) } };
      case 'steps': return { ...shell, element: { kind: 'steps', items: list(record['items']).map(paragraph), ...repeats(record) } };
      case 'definitions': return { ...shell, element: { kind: 'definitions', entries: records('entries').map((item) => ({ term: over(item['definition'], item['term']), definition: paragraph(item['definition']) })), ...repeats(record) } };
      case 'cards': return { ...shell, element: { kind: 'cards', items: records('items').map((item) => ({ label: over(item['body'], item['label']), body: paragraph(item['body']) })), ...repeats(record) } };
      case 'analogy': return { ...shell, element: { kind: 'analogy', likeness: paragraph(record['likeness']), limit: paragraph(record['limit']) } };
      case 'details': return { ...shell, element: { kind: 'details', summary: over(record['elements'], record['summary']), elements: list(record['elements']).map(entry) } };
      case 'code': {
        const cited = isRecord(record['citation']) ? record['citation'] : {};
        const repositoryPath = text(cited['path'])!;
        const startLine = cited['startLine'] as number, endLine = cited['endLine'] as number;
        if (excerptHeld(record)) withheldExcerpts += 1;
        const language = text(record['language']) === undefined ? languageOf(repositoryPath) : label(record['language']);
        return { ...shell, element: { kind: 'code', language, path: shownPath(repositoryPath), startLine, endLine, parts: excerpt(repositoryPath, startLine, endLine) } };
      }
      default: throw new Error(`render: unknown element kind ${JSON.stringify(kind)}`);
    }
  };
  const tree = (values: unknown): DraftBlock[] => list(values).map(entry);
  const disposition = (value: unknown): DossierDraft['sections'][number]['disposition'] => {
    const record = isRecord(value) ? value : {};
    if (record['kind'] === 'produced') return { kind: 'produced', assetIds: list(record['assetIds']).filter((id): id is string => typeof id === 'string') };
    return { kind: record['kind'] === 'omitted' ? 'omitted' : 'unresolved', reason: clean(text(record['reason']) ?? ''), references: citedSources(record) };
  };
  const title = (value: unknown): string => clean(text(value) ?? '');
  // A figure element's mark: Inferred where the draft says so and it is no withheld item, else Unknown; a base element or base `contains`
  // arrow (version 2.35) keeps its fact's own mark, Observed included.
  // The base marks are keyed on the fact identities this render resolved, never on members a draft object could carry (R38 note 10).
  const baseMarks = new Map<string, 'observed' | 'inferred' | 'unknown'>([...(inputs.bases?.values() ?? [])].flatMap((base) => (base.state !== 'drawn' ? []
    : base.elements.flatMap((element) => [[element.factId, element.epistemic] as const, ...(element.contains === null ? [] : [[element.contains.factId, element.contains.epistemic] as const])]))));
  const markOf = (value: Readonly<Record<string, unknown>>, gone: WithheldNote | undefined): 'observed' | 'inferred' | 'unknown' =>
    baseMarks.get(text(value['id']) ?? '') ?? (gone === undefined && value['epistemic'] === 'inferred' ? 'inferred' : 'unknown');
  // Diagram nodes and edges, and understanding items, that are withheld items, by claim id (v1.5).
  const withheldElements = new Map<string, WithheldNote>();
  const element = (prefix: string, value: Readonly<Record<string, unknown>>): { readonly held: WithheldNote | undefined } => {
    const held = withheldNote(value);
    if (held !== undefined) withheldElements.set(`${prefix}${text(value['id'])!}`, held);
    return { held };
  };
  // A v7 sequence or swimlane (version 2.5): its participants, lanes and steps are rendered as nodes are, its messages as edges are.
  // A v11 containment (version 2.23): each group, at every level, is rendered as a node is.
  // A v20 record, stack, timeline or matrix (version 2.64): each field, layer, event, column, row and cell is rendered as a node is.
  // A v23 state figure (version 2.67): each state is rendered as a node is, each transition as an edge is.
  const figureKind = (diagram: Readonly<Record<string, unknown>>): 'sequence' | 'swimlane' | typeof CONTAINMENT_KIND | typeof STATE_KIND | HtmlFigureKind | undefined =>
    (hasFigureKindForm(doc['schemaVersion']) && (diagram['kind'] === 'sequence' || diagram['kind'] === 'swimlane') ? diagram['kind']
      : hasStateForm(doc['schemaVersion']) && diagram['kind'] === STATE_KIND ? STATE_KIND
      : hasContainmentForm(doc['schemaVersion']) && diagram['kind'] === CONTAINMENT_KIND ? CONTAINMENT_KIND
      : hasHtmlFigureForm(doc['schemaVersion']) && isHtmlFigureKind(diagram['kind']) ? diagram['kind'] : undefined);
  const elementsOf = (diagram: Readonly<Record<string, unknown>>): unknown[] => {
    const kind = figureKind(diagram);
    if (isHtmlFigureKind(kind)) return htmlElementsOf(diagram, 0).map(({ element: part }) => part);
    return kind === CONTAINMENT_KIND ? groupsOf(diagram, 0).map(({ group }) => group) : kind === 'sequence' ? [...list(diagram['participants']), ...list(diagram['messages'])]
      : kind === 'swimlane' ? [...list(diagram['lanes']), ...list(diagram['steps'])] : kind === STATE_KIND ? [...list(diagram['states']), ...list(diagram['transitions'])]
      : [...list(diagram['nodes']), ...list(diagram['edges'])];
  };
  const diagramHeld = (diagram: Readonly<Record<string, unknown>>): boolean => {
    const parts = elementsOf(diagram).filter(isRecord);
    return parts.length > 0 && parts.every((part) => withheldNote(part) !== undefined);
  };
  // A section's or deep dive's title over paragraphs and diagrams that are all withheld.
  // A v8 section's subsections (version 2.16): their answers and paragraphs are the section's claims, so its title takes them in too.
  const subsectionRecords = (container: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>>[] =>
    (hasSubsectionForm(doc['schemaVersion']) ? list(container['subsections']).filter(isRecord) : []);
  const subsectionContent = (subsection: Readonly<Record<string, unknown>>): unknown[] => [subsection['answer'], ...list(subsection['paragraphs'])];
  const containerTitle = (container: Readonly<Record<string, unknown>>, diagrams: readonly Readonly<Record<string, unknown>>[]): string => {
    const paragraphs = [...leaves(container['paragraphs']), ...leaves(subsectionRecords(container).flatMap(subsectionContent))];
    const held = paragraphs.every(Boolean) && diagrams.every(diagramHeld) && paragraphs.length + diagrams.length > 0;
    return held ? WITHHELD_LABEL : title(container['title']);
  };
  const diagramRecords = list(doc['diagrams']).filter(isRecord);
  // A v24 diagram's question (version 2.74), read as its title is: screened, and `Withheld item` where every element it draws is withheld.
  const questionOf = (diagram: Readonly<Record<string, unknown>>, held: boolean): { readonly question?: string } =>
    (hasPageViewForm(doc['schemaVersion']) && typeof diagram[QUESTION_FIELD] === 'string' ? { question: held ? WITHHELD_LABEL : title(diagram[QUESTION_FIELD]) } : {});
  // A v5 diagram names its page in `home` (syzygy-3efd.18). On a section it becomes the same diagram a v4 draft's `sectionId` gives, so
  // its page is byte-identical; on a deep dive it belongs to that deep dive's section; on the overview, to none.
  const diveSection = new Map(list(doc['deepDives']).filter(isRecord).map((dive) => [text(dive['id'])!, text(dive['sectionId'])!]));
  const placement = (diagram: Readonly<Record<string, unknown>>): { readonly sectionId: string; readonly home?: DraftDiagramHome } => {
    const home = diagram['home'];
    if (!isRecord(home)) return { sectionId: text(diagram['sectionId'])! };
    if (home['kind'] === 'deep-dive') return { sectionId: diveSection.get(text(home['target'])!)!, home: { kind: 'deep-dive', id: text(home['target'])! } };
    if (home['kind'] === 'overview') return { sectionId: '', home: { kind: 'overview' } };
    return { sectionId: text(home['target'])! };
  };
  // Version 2.102: a v31 draft's subsystem cards, each block a section paragraph's form, and its deferrals, by subsystem identity. The first
  // entry naming a subsystem stands; check refuses a draft naming one twice.
  const subsystemCards = hasSubsystemForm(doc['schemaVersion']) && isRecord(doc['subsystems']) ? (() => {
    const member = doc['subsystems'] as Readonly<Record<string, unknown>>;
    const cards = new Map<string, { summary: DraftParagraph; responsibilities: DraftParagraph[] }>();
    const deferred = new Set<string>();
    for (const card of list(member['cards'])) {
      if (!isRecord(card)) continue;
      const id = text(card['subsystem']);
      if (id === undefined || cards.has(id) || !isRecord(card['summary'])) continue;
      cards.set(id, { summary: paragraph(card['summary']), responsibilities: list(card['responsibilities']).filter((block) => isRecord(block)).map(paragraph) });
    }
    for (const entry of list(member['deferred'])) {
      const id = isRecord(entry) ? text(entry['subsystem']) : undefined;
      if (id !== undefined && !cards.has(id)) deferred.add(id);
    }
    return { cards, deferred };
  })() : undefined;
  const draft: DossierDraft = {
    title: title(doc['title']),
    introduction: paragraph(doc['introduction']),
    sections: list(doc['sections']).filter(isRecord).map((section) => ({ id: text(section['id'])!, title: containerTitle(section, diagramRecords.filter((diagram) => placement(diagram).home === undefined && placement(diagram).sectionId === section['id'])), paragraphs: tree(section['paragraphs']),
      ...(subsectionRecords(section).length === 0 ? {} : { subsections: subsectionRecords(section).map((subsection) => ({ id: text(subsection['id'])!, title: over(subsectionContent(subsection), subsection['title']), answer: paragraph(subsection['answer']), paragraphs: tree(subsection['paragraphs']) })) }),
      disposition: disposition(section['disposition']) })),
    diagrams: diagramRecords.map((diagram) => {
      const held = diagramHeld(diagram);
      const kind = figureKind(diagram);
      if (kind !== undefined) {
        const claimOf = (value: Readonly<Record<string, unknown>>): DraftFigureElement => {
          const { held: gone } = element('', value);
          return { id: text(value['id'])!, label: gone === undefined ? title(value['label']) : WITHHELD_LABEL, sourceIds: cites(text(value['id'])!, value), epistemic: markOf(value, gone) };
        };
        const records = (key: string): Readonly<Record<string, unknown>>[] => list(diagram[key]).filter(isRecord);
        const groupOf = (value: Readonly<Record<string, unknown>>): DraftContainmentGroup => ({ ...claimOf(value), children: list(value['children']).filter(isRecord).map(groupOf) });
        // A withheld event's `when` is withheld with its label (version 2.64): it renders as nothing.
        const eventOf = (value: Readonly<Record<string, unknown>>): DraftTimelineEvent => {
          const claim = claimOf(value);
          return { ...claim, when: withheldNote(value) === undefined ? title(value['when']) : '' };
        };
        const figure: DraftFigure = kind === 'record' ? { kind, fields: records('fields').map(claimOf) } : kind === 'stack' ? { kind, layers: records('layers').map(claimOf) }
          : kind === 'timeline' ? { kind, events: records('events').map(eventOf) }
          : kind === 'matrix' ? { kind, columns: records('columns').map(claimOf), rows: records('rows').map((row) => ({ ...claimOf(row), cells: list(row['cells']).filter(isRecord).map(claimOf) })) }
          : kind === CONTAINMENT_KIND ? { kind, groups: records('groups').map(groupOf) }
          : kind === STATE_KIND ? { kind, states: records('states').map(claimOf), transitions: records('transitions').map((move) => ({ ...claimOf(move), from: text(move['from'])!, to: text(move['to'])! })) }
          : kind === 'sequence'
          ? { kind, participants: records('participants').map(claimOf), messages: records('messages').map((message) => ({ ...claimOf(message), from: text(message['from'])!, to: text(message['to'])! })) }
          : { kind, lanes: records('lanes').map(claimOf), steps: records('steps').map((step) => ({ ...claimOf(step), lane: text(step['lane'])! })) };
        return {
          id: text(diagram['id'])!, title: held ? WITHHELD_LABEL : title(diagram['title']), ...placement(diagram), kind, relationship: held ? WITHHELD_LABEL : title(diagram['relationship']),
          nodes: [], edges: [], figure, disposition: disposition(diagram['disposition']), ...questionOf(diagram, held),
        };
      }
      return {
        id: text(diagram['id'])!, title: held ? WITHHELD_LABEL : title(diagram['title']), ...placement(diagram), kind: diagram['kind'] as DossierDraft['diagrams'][number]['kind'], relationship: held ? WITHHELD_LABEL : title(diagram['relationship']),
        ...questionOf(diagram, held),
        nodes: list(diagram['nodes']).filter(isRecord).map((node) => {
          const { held: gone } = element('', node);
          return { id: text(node['id'])!, label: gone === undefined ? title(node['label']) : WITHHELD_LABEL, sourceIds: cites(text(node['id'])!, node), epistemic: markOf(node, gone) };
        }),
        edges: list(diagram['edges']).filter(isRecord).map((edge) => {
          const { held: gone } = element('', edge);
          return { id: text(edge['id'])!, from: text(edge['from'])!, to: text(edge['to'])!, label: gone === undefined ? title(edge['label']) : WITHHELD_LABEL, sourceIds: cites(text(edge['id'])!, edge), epistemic: markOf(edge, gone) };
        }),
        disposition: disposition(diagram['disposition']),
      };
    }),
    deepDives: list(doc['deepDives']).filter(isRecord).map((dive) => ({ id: text(dive['id'])!, title: containerTitle(dive, diagramRecords.filter((diagram) => { const home = placement(diagram).home; return home?.kind === 'deep-dive' && home.id === dive['id']; })), sectionId: text(dive['sectionId'])!, paragraphs: tree(dive['paragraphs']), disposition: disposition(dive['disposition']) })),
    unresolved: list(doc['unresolved']).filter(isRecord).map((item) => ({ question: title(item['question']), reason: title(item['reason']), references: citedSources(item) })),
  };

  // The report layout travels with the issued brief record. Reopening an earlier run keeps its page routes.
  const brief = readBriefRecord(run);
  const combinedReport = brief?.['reviewReportLayout'] === COMBINED_REVIEW_REPORT_LAYOUT;
  // RFC7-20 makes the draft unavailable when its tool or provider is undeclared.
  const why: string[] = [];
  if (declared.agentTool.trim() === '' || declared.agentProvider.trim() === '') why.push('the agent tool or provider is not declared and recorded');
  const draftLayer: LocalDraftLayer = why.length === 0
    ? { state: 'editorial-draft', inferenceProvenance: { provider: declared.agentProvider, modelIdentity: declared.model, modelVersion: declared.modelVersion, declaredBy: 'operator', label: 'Inferred' } }
    : { state: 'unknown', reason: 'missing-declaration', why };
  const editorial = draftLayer.state === 'editorial-draft';
  const showAgentAccounts = editorial || !combinedReport;
  // The run's own pages.
  const understanding = isRecord(doc['understanding']) ? doc['understanding'] : {};
  const understandingItem = (prefix: string, value: unknown): LocalPageItem => {
    const record = isRecord(value) ? value : {};
    // An understanding item's identity is its short label (a glossary term is its id), so a withheld one takes a Syzygy-numbered identity.
    const held = withheldNote(record);
    if (held !== undefined) {
      const id = `${prefix}/withheld-${[...withheldElements.keys()].filter((key) => key.startsWith(`${prefix}/`)).length + 1}`;
      withheldElements.set(id, held);
      return { id, marking: 'unknown', unknownReason: 'excluded-content', title: WITHHELD_LABEL, text: withheldSentence(held), details: [], sourceIds: citedSources(record) };
    }
    const unknown = record['label'] === 'unknown';
    return {
      id: `${prefix}/${text(record['id'])!}`, marking: unknown ? 'unknown' : 'inferred', unknownReason: unknown ? text(record['reason']) ?? 'missing-evidence' : null,
      title: text(record['id'])!, text: clean(text(record['statement']) ?? ''), details: [`Scope: ${clean(text(record['scope']) ?? '')}`], sourceIds: cites(`${prefix}/${text(record['id'])!}`, record),
    };
  };
  // A term drawn from a withheld item renders nowhere in the glossary (v1.5); the understanding page counts it as withheld.
  // A v25 entry (version 2.76) is titled by its term, and carries it and its aliases; an earlier draft's entry is titled by its id, as before.
  const termed = hasTermForm(doc['schemaVersion']);
  // A v25 item's term and aliases are its own text (version 2.76, R-EA8 code review finding 1): where a secret detector matches any of
  // them, or screening throws, the item enters no glossary entry, Index name or link form, and the understanding page titles it with the
  // withheld text, never the value (fail closed, SEC-5).
  const termHeld = (value: unknown): boolean => termed && isRecord(value) && [value[TERM_FIELD], ...list(value[ALIASES_FIELD])].some((member) => {
    if (typeof member !== 'string') return false;
    try { return screen.screenBody(member) === 'secret-detector-match'; } catch { return true; }
  });
  const glossary = list(understanding['terminology']).filter((value) => !isRecord(value) || (withheldNote(value) === undefined && !termHeld(value))).map((value) => {
    const entry = understandingItem('glossary', value);
    const record = isRecord(value) ? value : {};
    if (!termed || typeof record[TERM_FIELD] !== 'string') return entry;
    const aliases = list(record[ALIASES_FIELD]).filter((alias): alias is string => typeof alias === 'string');
    return { ...entry, title: record[TERM_FIELD], term: record[TERM_FIELD], ...(aliases.length === 0 ? {} : { aliases }) };
  });
  // A v25 terminology item is titled by its term on the understanding page too (version 2.76): no page shows its handle as its title.
  const titledByTerm = (key: string, value: unknown, entry: LocalPageItem): LocalPageItem => {
    if (key !== 'terminology' || !termed || !isRecord(value) || typeof value[TERM_FIELD] !== 'string' || withheldNote(value) !== undefined) return entry;
    return { ...entry, title: termHeld(value) ? WITHHELD_TEXT : value[TERM_FIELD] };
  };
  const understandingGroups = UNDERSTANDING_ITEMS.map((key) => ({ id: `understanding-${key}`, heading: UNDERSTANDING_HEADINGS[key], note: 'Self-reported by the agent; Inferred or Unknown.', empty: 'No entry.', items: list(understanding[key]).map((value) => titledByTerm(key, value, understandingItem('understanding', value))) }));
  const understandingPage: LocalPage = {
    path: 'understanding.html', title: 'Understanding',
    intro: 'The agent\'s understanding record, which it reports forming before it drafted the argument (that order is its own report). Every item is its self-reported understanding: Inferred where it cites the files it rests on, Unknown with its reason where it could not be established.',
    groups: understandingGroups,
    report: { answer: 'The agent records its understanding of the project’s purpose, design and limits.', counts: [
      { label: 'Recorded entries', value: understandingGroups.reduce((n, group) => n + group.items.length, 0) },
      { label: 'Unknown entries', value: understandingGroups.reduce((n, group) => n + group.items.filter(item => item.marking === 'unknown').length, 0) },
    ] },
  };
  const discovery = showAgentAccounts && isRecord(doc['discovery']) ? doc['discovery'] : {};
  const reported = (part: string): LocalPageItem[] => list(discovery[part]).filter(isRecord).map((entry, i) => ({
    id: `discovery/${part}/${i + 1}`, marking: 'inferred', unknownReason: null, title: shownPath(text(entry['path']) ?? ''), text: clean(text(entry['reason']) ?? ''), details: [], sourceIds: [],
  }));
  // Each selected path's reason, for the sources index; repeated entries for one path keep every distinct reason, in order. The index
  // looks a reason up by a listed source's path, which is never a path a secret detector matches.
  const reasonsByPath = new Map<string, Set<string>>();
  for (const entry of list(discovery['selected']).filter(isRecord)) {
    const path = text(entry['path']), reason = clean(text(entry['reason']) ?? '');
    if (path === undefined) continue;
    reasonsByPath.set(path, (reasonsByPath.get(path) ?? new Set()).add(reason));
  }
  const selectionReasons: ReadonlyMap<string, string> = new Map([...reasonsByPath].map(([path, reasons]) => [path, [...reasons].join(' ')]));
  const inspected = list(discovery['inspected']).filter((entry): entry is string => typeof entry === 'string');
  const selected = reported('selected');
  const objectRecords: LocalPageItem[] = publicBlobs.map((cited, i) => {
    const identifiers = [`object ${cited.objectId === null || (screen.visibility === 'private' && (cited.outcome !== 'admitted' || (cited.path !== null && withheldClass.has(cited.path)))) ? '(not shown)' : `${algorithm}:${cited.objectId}`}`, `revision ${pinned}`];
    const redaction = redactionDetails(cited.redaction);
    return {
      id: `discovery/read/${i + 1}`, marking: 'observed', unknownReason: null,
      title: cited.path === null ? SECRET_PATH : cited.path,
      text: cited.outcome !== 'admitted' ? `${cited.read ? 'read at this render and re-hashed' : 'named by the pinned tree and not read'}; excluded by screening (${cited.outcome})`
        : cited.path !== null && withheldClass.has(cited.path) ? `read at this render, re-hashed, and admitted by screening as ${withheldClass.get(cited.path)!}; ${unconsentedText(withheldClass.get(cited.path)!, consented)} (${CLASS_NOT_CONSENTED})`
          : cited.path !== null && redacted.has(cited.path) ? `read at this render, re-hashed, and ${redactedExtent(redacted.get(cited.path)!)}; each withheld run is marked on its source page; surviving spans retain their original coordinates`
            : 'read at this render, re-hashed, and admitted by screening',
      details: [...identifiers, ...redaction],
      ...(combinedReport ? { identifiers } : {}),
      sourceIds: cited.outcome === 'admitted' && cited.path !== null ? (pieces.get(cited.path) ?? []).slice(0, 1).map((source) => source.sourceId) : [],
    };
  });
  const discoveryPage: LocalPage = {
    path: 'discovery.html', title: 'Discovery',
    intro: combinedReport
      ? 'The agent’s account of inspection, selection and exclusions is self-reported and Inferred. The Observed records cover what this render can disclose at the pinned revision. Each row gives the read and screening outcome. Earlier reads remain unobserved.'
      : 'Two populations, kept apart. The first is the agent\'s own account of what it read, selected and set aside: self-reported, Inferred, never complete or verified, and no Observed coverage or not-read figure is drawn from it. The second is the set of objects this render itself read at the pinned revision, each re-hashed: Observed. Which objects earlier steps read is not shown.',
    report: { answer: showAgentAccounts ? 'What the agent reports selecting and what Syzygy checked at this render are separate accounts.'
      : 'The agent’s Discovery account is Unknown because the draft is unavailable. The object records come from this render.', counts: [
      { label: 'Inspected (self-reported)', value: showAgentAccounts ? inspected.length : 'Unknown' },
      { label: 'Selected (self-reported)', value: showAgentAccounts ? selected.length : 'Unknown' },
      { label: 'Object records at this render (Observed)', value: objectRecords.length },
    ] },
    groups: [
      ...(showAgentAccounts ? [
        { id: 'discovery-inspected', heading: 'Inspected, as the agent reports', note: 'Self-reported; Inferred.', empty: 'The agent reports no inspected path.', items: inspected.length === 0 ? [] : [{ id: 'discovery/inspected', marking: 'inferred', unknownReason: null, title: null, text: `The agent reports inspecting ${inspected.length} path(s).`, details: inspected.map(shownPath), sourceIds: [] }] },
        { id: 'discovery-selected', heading: 'Selected, as the agent reports', note: 'Self-reported, with the agent\'s reasons; Inferred.', empty: 'None reported.', columns: ['Path', 'Reason'], items: selected },
        { id: 'discovery-excluded', heading: 'Excluded, as the agent reports', note: 'Self-reported, with the agent\'s reasons; Inferred.', empty: 'None reported.', columns: ['Path', 'Reason'], items: reported('excluded') },
        { id: 'discovery-unresolved', heading: 'Could not resolve, as the agent reports', note: 'Self-reported, with the agent\'s reasons; Inferred.', empty: 'None reported.', columns: ['Path', 'Reason'], items: reported('unresolved') },
        { id: 'discovery-deferred', heading: 'Deferred, as the agent reports', note: 'Self-reported, with the agent\'s reasons; Inferred.', empty: 'None reported.', columns: ['Path', 'Reason'], items: reported('deferred') },
        { id: 'discovery-stopping', heading: 'Stopping reason, as the agent reports', note: 'Self-reported; Inferred.', empty: 'None reported.', items: [{ id: 'discovery/stopping-reason', marking: 'inferred', unknownReason: null, title: null, text: clean(text(discovery['stoppingReason']) ?? ''), details: [], sourceIds: [] }] },
      ] satisfies LocalPage['groups'] : []),
      { id: 'discovery-read', heading: combinedReport ? 'Object records at this render' : 'Read by this render', note: combinedReport
        ? `Object records this render can disclose at revision ${pinned}. Only the identifiers of objects actually read were recomputed from their bytes. Observed at this render.` : curPillars
        ? `Cited objects this render can disclose at revision ${pinned}, with their screening outcome. The identifiers of read objects were recomputed from the bytes. Observed at this render.`
        : `Every cited object this render read by identifier at revision ${pinned}, its identifier recomputed from the bytes, with its screening outcome; Observed at this render.`,
        empty: combinedReport ? 'No object record can be shown for this render.' : 'This render read no object.', columns: ['Path', 'Screening outcome'], items: objectRecords },
    ],
  };
  const clarificationRecords = list(doc['clarifications']).filter(isRecord);
  const clarificationsPage: LocalPage = {
    path: 'clarifications.html', title: 'Clarifications',
    intro: 'The questions the agent asked and the answers it records, each attributed to the operator. That the operator gave the answer is the agent\'s record: Inferred.',
    report: { answer: clarificationRecords.length === 0 ? 'The agent records no clarification.' : 'These are the answers the agent attributes to the operator.', counts: [
      { label: 'Recorded questions', value: clarificationRecords.length },
      { label: 'Left Unknown', value: clarificationRecords.filter(row => row['answerKind'] === 'leave-unknown').length },
      { label: 'Deferred', value: clarificationRecords.filter(row => row['answerKind'] === 'defer').length },
    ] },
    groups: [{ id: 'clarifications-asked', heading: 'Questions and answers', note: 'As the draft records them; Inferred.', empty: 'The agent recorded no question.', columns: ['Question', 'Recorded answer'], items: clarificationRecords.map((entry) => ({
      id: `clarification/${text(entry['id'])!}`, marking: 'inferred' as const, unknownReason: null, title: clean(text(entry['question']) ?? ''), text: clean(text(entry['answer']) ?? ''),
      details: [`Answer kind: ${text(entry['answerKind']) ?? ''}`, `Consequence: ${clean(text(entry['consequence']) ?? '')}`, ...list(entry['options']).flatMap((option) => (typeof option === 'string' ? [`Option: ${clean(option)}`] : [])), 'Answered by the operator, as the agent records it'],
      sourceIds: citedSources({ citations: entry['evidence'] }),
    })) }],
  };
  const executionList = showAgentAccounts ? list(doc['executions']).filter(isRecord) : [];
  const flags = executionFlags(executionList, subject.clone.path, storedBriefArm(run));
  const executionsPage: LocalPage = {
    path: 'executions.html', title: 'Executions',
    intro: 'Every command the agent reports having run. Syzygy cannot observe what the agent ran and ran nothing itself: the list is the agent\'s own report, Inferred, and not complete or Observed.',
    report: { answer: !showAgentAccounts ? 'The agent’s Executions account is Unknown because the draft is unavailable.'
      : executionList.length === 0 ? 'The agent reports running no command.' : 'The commands below are the agent’s account of what it ran.', counts: [
      { label: 'Reported commands', value: showAgentAccounts ? executionList.length : 'Unknown' },
      flags.applies ? { label: 'Flagged commands', value: showAgentAccounts ? flags.flagged : 'Unknown' } : { label: 'Flag assessment', value: 'Not applicable' },
    ] },
    groups: showAgentAccounts ? [{ id: 'executions-reported', heading: 'Reported commands', note: 'Self-reported; Inferred.', empty: 'The agent reports running no command.', columns: ['Command', 'Reported purpose and scope'], items: executionList.map((entry, index) => ({
      id: `execution/${text(entry['id'])!}`, marking: 'inferred' as const, unknownReason: null, title: clean(text(entry['command']) ?? ''), text: clean(text(entry['purpose']) ?? ''),
      details: [
        `Working directory: ${text(entry['workingDirectory']) === undefined ? 'not reported' : clean(text(entry['workingDirectory'])!)}`,
        ...(flags.applies ? [`Scope, as the agent states it: ${flags.commands[index]!.scope === 'not-stated' ? 'not stated' : flags.commands[index]!.scope}`] : []),
        ...(flags.applies ? flags.commands[index]!.flags.map((flag) => `Flagged (Inferred, self-reported): ${flag.detail}`) : []),
      ], sourceIds: [],
    })) }] : [],
  };
  const fidelityContinuation = review.counts ? continuationOf(run, 'fidelity', review.session, review.number, review.packetSha256, review.sessionId.value) : null;
  const reviewItems: LocalPageItem[] = review.counts ? [
    { id: 'review/fidelity/binding', marking: 'observed', unknownReason: null, title: 'Fidelity review binding',
      text: `Syzygy rebuilt the fidelity packet from the frozen draft and inventory at this render; its digest is ${review.packetSha256}, and the counted verdict names that digest.`, details: [], sourceIds: [] },
    { id: 'review/fidelity/verdict', marking: 'inferred', unknownReason: null, title: 'Fidelity verdict', text: `The review session declares the draft ${review.verdict.readiness}${review.verdict.blocking ? ', beside a blocking finding' : ''}.`,
      details: [`Review session identifier ${review.sessionId.value}, as that session declares it`, `Launch form ${review.launchForm.value}, as the operator declares it`, ...review.inferred.basis],
      ...(combinedReport ? { identifiers: [`Review session identifier ${review.sessionId.value}, as that session declares it`] } : {}), sourceIds: [] },
    // A reviewer that continued across revisions is disclosed (owner direction POLARIS-DOSSIER-WAITING-SESSIONS-2026-10-08).
    // The item renders for every counted verdict, whether or not v1.2 is signed in (review-408 round 4, finding 4): it adds a disclosure, never a
    // permission, and a reviewer that continued is disclosed under v1.1 too. Only the wait-mode steps wait on the sign-off.
    { id: 'review/fidelity/continuation', marking: 'inferred', unknownReason: null, title: fidelityContinuation!.continuing ? 'Continuing reviewer' : 'Reviewer continuity', text: fidelityContinuation!.text,
      details: [`From ${fidelityContinuation!.basis}`], sourceIds: [] },
    ...(review.carried === undefined ? [] : [{
      id: 'review/fidelity/carried', marking: 'inferred' as const, unknownReason: null, title: 'Carried fidelity rows',
      text: `Round ${review.carried.round} used a changed-blocks packet: ${review.carried.blocks} claim block(s) and ${review.carried.inventoryEntries} inventory entr(ies) carried prior supported/resolved rows by canonical digest from base round ${review.carried.baseRound} (fidelity verdict ${review.carried.baseVerdictNumber}). Digest equality on rebuild is Observed; the carried reviewer judgements remain Inferred.`,
      details: [], sourceIds: [],
    }]),
    ...(review.drift === undefined ? [] : [{
      id: 'review/fidelity/drift', marking: 'inferred' as const, unknownReason: null, title: 'Third-round re-review drift',
      text: review.drift.carriedEvaluated === 0
        ? `Third-round full re-review compared against round ${review.drift.baseRound} (fidelity verdict ${review.drift.baseVerdictNumber}): no unchanged carried blocks were present to measure drift.`
        : `Third-round full re-review disagreed with ${review.drift.disagreedCount} of ${review.drift.carriedEvaluated} unchanged carried block(s) from round ${review.drift.baseRound} (fidelity verdict ${review.drift.baseVerdictNumber}).`,
      details: review.drift.disagreedBlockIds.length === 0 ? [] : [`Disagreed blocks: ${review.drift.disagreedBlockIds.join(', ')}`],
      sourceIds: [],
    }]),
  ] : [{ id: 'review/fidelity/none', marking: 'unknown', unknownReason: 'missing-evidence', title: 'Fidelity review', text: `No fidelity review counts for this draft: ${review.why}.`, details: [], sourceIds: [] }];
  const fastMode = opened.fast === true;
  const reviewPage: LocalPage = {
    path: 'review.html', title: 'Review',
    intro: 'The fidelity review of record. Only the packet Syzygy rebuilt, its digest and that the verdict names it are Observed; everything the verdict says is the review session\'s, Inferred. That the session read the packet unaltered, or had nothing else, is not observable.',
    report: {
      answer: fastMode
        ? 'Fast draft, not reviewed: no independent inventory, no fidelity review and no rendered-design review ran for this run; nothing is reviewed.'
        : review.counts ? 'The counted fidelity reviewer gives the verdict and records any findings.' : `Fidelity remains Unknown because no verdict counts at this render (${review.why}).`,
      counts: fastMode
        ? [
          { label: 'Reviewed', value: '0 (fast draft, not reviewed)' },
          { label: 'Independent inventory', value: 'Not run (fast mode)' },
          { label: 'Fidelity review', value: 'Not run (fast mode)' },
          { label: 'Rendered-design review', value: 'Not run (fast mode)' },
        ]
        : [
          { label: 'Fidelity verdict', value: review.counts ? (review.verdict.readiness === 'ready' ? 'Ready (Inferred)' : 'Not ready (Inferred)') : 'Unknown' },
          { label: 'Recorded findings', value: review.counts ? review.verdict.findingCount : 'Unknown' },
        ],
    },
    groups: [
      { id: 'review-fidelity', heading: 'Fidelity review', note: 'Rebuilt and bound at this render.', empty: 'None.', items: reviewItems },
      // This page is part of what the design review reviews, so it never states that review's status: only the region does.
      { id: 'review-design', heading: 'Rendered-design review', note: 'Of these rendered pages, excluding the review-status region.', empty: DESIGN_REVIEW_WHERE, items: [] },
    ],
  };

  const quotationCount = showAgentAccounts ? [...blocks.values()].reduce((n, block) => n + block.segments.filter((part) => part.kind === 'quotation').length, 0) : 0;
  const disclosure = disclosureItems({ opened, draftLayer, executionList, flags, quotationCount, credential, clean, brief, combinedReport, showAgentAccounts, scouts: hasSubsystemForm(doc['schemaVersion']) });
  const reviewStatus: LocalDisclosureItem[] = [
    review.counts
      ? { id: 'review-status/fidelity', text: `Fidelity review: one counts, bound to packet ${review.packetSha256} rebuilt at this render; its verdict, ${review.verdict.readiness}, is the review session's.${fidelityContinuation!.continuing ? ' Its reviewer continued across revisions (see the review page).' : ''}`, label: 'Inferred' }
      : { id: 'review-status/fidelity', text: `Fidelity review: none counts (${review.why}).`, label: 'Unknown' },
    designStatusItem(design, run),
    newcomerStatusItem(undefined),
    costStatusItem(run),
  ];

  const declaredHero = heroOf(doc);
  const hero: LocalRenderInput['hero'] = declaredHero?.form === 'figure' && typeof declaredHero.value === 'string'
    ? { form: 'figure', diagram: declaredHero.value }
    : declaredHero?.form === 'omitted' ? { form: 'omitted', reason: paragraph(declaredHero.value) } : undefined;
  // A v15 view's display names (version 2.35): each a claim of the draft, its citations read as a node's are, withheld as a node is.
  const localBases = inputs.bases === undefined ? undefined : new Map([...inputs.bases].map(([diagramId, base]): [string, LocalBase] => [diagramId, base.state !== 'drawn' ? base : {
    ...base, names: base.names.map((name) => {
      const record: Readonly<Record<string, unknown>> = { ...name.record, id: name.id };
      const { held: gone } = element('', record);
      return { id: name.id, factId: name.factId, path: name.path, label: gone === undefined ? title(record['label']) : WITHHELD_LABEL, sourceIds: cites(name.id, record),
        epistemic: gone === undefined && record['epistemic'] === 'inferred' ? 'inferred' as const : 'unknown' as const };
    }),
  }]));
  let pillars: LocalRenderInput['pillars'];
  if (editorial && (!credential.required || credential.passed)) {
    if (!curPillars) pillars = { kind: 'legacy' };
    else {
      const sections = pillarSections(doc);
      const coveredBy = admittedSectionPaths(claimBlocks.flatMap(({ at, value }) => {
        if (blocks.get(text(value['id']) ?? '')?.marking !== 'inferred') return [];
        return list(value['citations']).flatMap((citation, i) => isRecord(citation) ? [{ at: `${at}.citations[${i}]`, value: citation }] : []);
      }), ({ value }) => spanStanding(value) === 'admitted');
      const rowsById = new Map(pillarRows(doc).map(({ value }) => [value['id'], value]));
      const rows = PILLARS.map(({ id, title }): LocalPillar => {
        const row = rowsById.get(id);
        const base = { id, title };
        const targets = list(row?.['covered']).filter((value): value is string => typeof value === 'string');
        const reason = row?.['notApplicable'];
        if (targets.length > 0) {
          const named = targets.filter(target => {
            const section = sections.get(target);
            return section !== undefined && section.page !== null && coveredBy.has(section.index);
          });
          if (named.length === 0) return { ...base, disposition: 'unknown', reason: 'Section evidence is unresolved' };
          return { ...base, disposition: 'covered', sections: named, partial: named.length < targets.length, declaredBy: 'author' };
        }
        if (isRecord(reason)) {
          const claimId = text(reason['id']) ?? '';
          const current = supportedReasons.get(claimId);
          if (current !== undefined && blocks.get(claimId)?.marking === 'inferred') {
            return { ...base, disposition: 'notApplicable', reason: paragraph(current) };
          }
          return { ...base, disposition: 'unknown', reason: APPLICABILITY_UNRESOLVED };
        }
        return { ...base, disposition: 'unknown', reason: pillarTextAdmitted(row?.['unknown'], screen) ? row['unknown'] : PILLAR_REASON_WITHHELD };
      });
      pillars = { kind: 'accounted', rows };
    }
  }
  const pages = editorial ? [understandingPage, discoveryPage, clarificationsPage, executionsPage, reviewPage] : [discoveryPage, executionsPage, reviewPage];
  return {
    ok: true,
    sources,
    local: {
      draft, withheldTitle: `Dossier of ${subject.repository.url} at ${pinned.slice(0, 12)}`, draftLayer, blocks, glossary, disclosure,
      ...(opened.fast ? { fastMode: true as const } : {}),
      ...(pillars === undefined ? {} : { pillars }),
      ...(subsystemCards === undefined ? {} : { subsystemCards }),
      sourceAnchors, pages: combinedReport ? pages : pages.map(({ report: _, ...page }) => page), reviewStatus, withheldElements, citationLines,
      authoring: { tool: declared.agentTool, model: declared.model },
      ...(localBases === undefined ? {} : { bases: localBases }),
      selectionReasons,
      // A v6 draft's thesis basis (version 2.4): the code-reading line renders only while the draft layer and the introduction both show.
      ...(hasThesisBasisForm(doc['schemaVersion']) && (doc['thesisBasis'] === 'stated' || doc['thesisBasis'] === 'code-reading' || doc['thesisBasis'] === 'none') ? { thesisBasis: {
        value: doc['thesisBasis'],
        lineRendered: doc['thesisBasis'] === 'code-reading' && editorial && blocks.get(draft.introduction.id)?.withheld === undefined,
      } } : {}),
      ...(hero === undefined ? {} : { hero }),
      // A checked draft's Poles are whole: every section in one Pole and a named why section (check-derive's Pole findings).
      ...(Array.isArray(doc['poles']) && typeof doc['whySection'] === 'string' ? { poles: {
        whySection: doc['whySection'],
        // A Pole's label is a short label over its sections: over only withheld ones it reads as any such label does (v1.5).
        poles: doc['poles'].filter(isRecord).map((pole) => {
          const sections = list(pole['sections']).filter((id): id is string => typeof id === 'string');
          const held = sections.length > 0 && sections.every((id) => draft.sections.find((section) => section.id === id)?.title === WITHHELD_LABEL);
          return { label: held ? WITHHELD_LABEL : title(pole['label']), sections };
        }),
      } } : {}),
      // Task routes (the index-and-task-routes change). Each step is a claim block of `blocks`; a task over only withheld steps reads as any short label
      // over withheld content does.
      ...(unindexedNames.size === 0 ? {} : { unindexedNames: [...unindexedNames].sort() }),
      ...(Array.isArray(doc['taskRoutes']) ? { taskRoutes: doc['taskRoutes'].filter(isRecord).map((route) => ({
        id: text(route['id'])!, task: over(route['steps'], route['task']),
        steps: list(route['steps']).filter(isRecord).map((step) => {
          const see = isRecord(step['see']) ? step['see'] : undefined;
          return { paragraph: paragraph(step), ...(see === undefined ? {} : { see: { kind: see['kind'] === 'deep-dive' ? 'deep-dive' as const : 'section' as const, id: text(see['target'])! } }) };
        }),
      })) } : {}),
      // A v13 draft's worth-knowing marks (version 2.26): the marked blocks of the sections' own paragraphs, where check admits the mark,
      // and the Poles that say none was found. The reason a Pole gives is never rendered. Only a block the counted review found supported,
      // rendering Inferred, neither withheld nor matched by a secret detector, is lifted into the callout; any other marked block stays
      // in its section, as it renders there unmarked, so the callout never carries an Unknown or withheld claim under "Worth knowing".
      // A v21 draft takes reading depth (version 2.65): its sections render each part at its depth, with the switch in the legend.
      ...(hasDepthForm(doc['schemaVersion']) ? { readingDepth: true as const } : {}),
      ...(hasPageViewForm(doc['schemaVersion']) ? { figureQuestions: true as const } : {}),
      // A v22 draft's running example (version 2.66): where check placed every step on a page, its title, screened as a short label is,
      // and its steps' and passed-by sections' pages. The reasons are never read.
      ...runningExampleOf(doc, screen),
      ...(hasWorthKnowingForm(doc['schemaVersion']) ? { worthKnowing: {
        blockIds: list(doc['sections']).filter(isRecord).flatMap((section) => list(section['paragraphs'])
          .flatMap((entry) => (isRecord(entry) && entry[WORTH_KNOWING_FIELD] === true && typeof entry['id'] === 'string'
            && liftable(blocks.get(entry['id'])) ? [entry['id']] : []))),
        nonePoles: list(doc['poles']).flatMap((pole, index) => (isRecord(pole) && typeof pole[WORTH_KNOWING_NONE_FIELD] === 'string' ? [index] : [])),
      } } : {}),
      counts: {
        uncitedJudgements: [...blocks.values()].filter((block) => block.judgement === 'uncited').length,
        withheldItems: [...blocks.values()].filter((block) => block.withheld !== undefined).length + withheldElements.size,
        withheldExcerpts,
        withheldInventoryEntries: review.counts ? review.withheldInventoryEntries : null,
      },
    },
  };
}

/** Whether a block marked worth knowing is lifted into its page's callout (REQ-polaris-generation-034 version 2.26): it renders Inferred
 * on the counted review's support, carries no judgement mark, is not a withheld item and matches no secret detector. */
const liftable = (block: LocalBlock | undefined): boolean => block !== undefined && block.marking === 'inferred' && block.judgement === undefined
  && block.withheld === undefined && block.secretMatched === undefined;

/** The Syzygy-written short label over content that is all withheld (dossier spec v1.5). */
export const WITHHELD_LABEL = 'Withheld item';

/** A v22 draft's running example as the site draws its ribbon (REQ-polaris-generation-034 version 2.66): the title, `Withheld item` where a
 * secret detector matches it, as a short label is withheld; each step's paragraph and page; and the pages of the sections `passesBy` names.
 * None for any other draft, or where a step or an entry has no page, which check refuses. No reason is read. */
function runningExampleOf(doc: Readonly<Record<string, unknown>>, screen: DossierScreen): { readonly runningExample?: NonNullable<LocalRenderInput['runningExample']> } {
  const example = doc[EXAMPLE_FIELD];
  if (!hasExampleForm(doc['schemaVersion']) || !isRecord(example) || typeof example['title'] !== 'string') return {};
  const { steps, passedBy } = examplePlacement(doc);
  const placed = steps.flatMap(({ block, page }) => (page === null ? [] : [{ block, page }]));
  const pages = passedBy.flatMap((page) => (page === null ? [] : [page]));
  if (placed.length !== steps.length || pages.length !== passedBy.length) return {};
  const title = screen.screenBody(example['title']) === 'secret-detector-match' ? WITHHELD_LABEL : example['title'];
  return { runningExample: { title, steps: placed, passedBy: [...new Set(pages)] } };
}
const WITHHELD_BASIS = 'every source it cites is withheld from this dossier by screening, or it quotes a withheld file, so the agent\'s text for it is not shown';
const JUDGEMENT_BASIS = 'the agent\'s own judgement, which cites nothing and asserts no project fact; the counted fidelity review found it advisory';

/** What Syzygy says in place of a withheld item's text: how many withheld files it rests on, naming those it may. */
export function withheldSentence(note: WithheldNote): string {
  const unnamed = note.sources - note.named.length;
  const names = [...note.named, ...(unnamed === 0 ? [] : [`${unnamed} not named, because a secret detector matches the path`])];
  return `Withheld from this dossier: it rests on ${note.sources} source file(s) that screening withholds (${names.join('; ')}), so its text is not shown.`;
}

const DESIGN_REVIEW_WHERE = 'Whether a rendered-design review counts for these pages is stated in the review-status region at the foot of every page, the only part of a page a later render may change without retiring that review; this page is part of what that review reviews, so it does not repeat it.';

/** The review-status region's line for the rendered-design review. */
export function designStatusItem(design: DesignReviewOfRecord | undefined, run: string): LocalDisclosureItem {
  if (design === undefined) return { id: 'review-status/design', text: 'Rendered-design review: not yet decided at this render.', label: 'Unknown' };
  if (!design.counts) return { id: 'review-status/design', text: `Rendered-design review: none counts (${design.why}).`, label: 'Unknown' };
  // The design review's status lives only in this region, so its reviewer's continuity, continuing or not, is disclosed here, never on a
  // reviewed page.
  const continuation = continuationOf(run, 'design', design.session, design.number, design.packetSha256, design.sessionId.value);
  return { id: 'review-status/design', text: `Rendered-design review: one counts, bound to packet ${design.packetSha256}, which Syzygy built at this render from these pages outside this region; its verdict, ${design.verdict.readiness}${design.verdict.blocking ? ' beside a blocking finding' : ''}, is the review session's. ${continuation.text} (Inferred, from ${continuation.basis}.)`, label: 'Inferred' };
}

/** The cost line, read at this render from the launched sessions' own transcripts (version 2.45, `session-usage.ts`). It lives in the
 * review-status region, the only part of a page a later render may change without retiring the rendered-design review, since every render
 * reads it anew; the renderer shows it on the review page alone. */
export function costStatusItem(run: string): LocalDisclosureItem {
  const line = costLine(sessionUsage(run));
  return { id: COST_STATUS_ID, text: `${line.text.replace(/\.$/u, '')}, as read at this render.`, label: line.label };
}

const UNDERSTANDING_HEADINGS:Readonly<Record<(typeof UNDERSTANDING_ITEMS)[number], string>> = {
  purpose: 'Purpose', beneficiary: 'Beneficiary', proposition: 'Proposition', capabilities: 'Capabilities', components: 'Components and relationships',
  choices: 'Choices and alternatives', tradeOffs: 'Trade-offs', limits: 'Limits', terminology: 'Terminology', contradictions: 'Contradictory accounts', openQuestions: 'Open questions',
};

/** The run disclosure REQ-polaris-generation-036 requires on every page and in the machine view. */
/** Version 2.102's run disclosure for a v31 render, verbatim from the specification. */
export const SCOUT_DISCLOSURE = 'The authoring session may have used subagents as scouts; Syzygy did not observe them, and their model and tool are Inferred from the brief\'s instruction alone.';

/** What Syzygy screens, beside the D11 raw-read disclosure (SEC-2 and SEC-5 as amended by D11; REQ-polaris-generation-033 version 2.17). */
export const SOURCE_SCREENING_BOUNDARY = 'Syzygy classifies and screens what it reads, builds, stores, renders and sends, and sends only to the declared provider; the authoring session\'s own reads of the raw clone are not screened (D11, disclosed below). Actual agent transmissions are not observed.';

/** The run record's D11 raw-read disclosure as the pages carry it; render refuses before this point when the companion cannot be read
 * (`rawReadGate`), so the Unknown form is for a reader that builds pages without that gate. */
function rawReadItem(run: string, declaredProvider: string): LocalDisclosureItem {
  const read = readRawReadDisclosure(run);
  return read.state === 'ok' ? rawReadDisclosureItem(read.disclosure) : rawReadDisclosureUnknownItem(read, declaredProvider);
}

function disclosureItems(inputs: {
  readonly opened: Extract<OpenedRun, { ok: true }>; readonly draftLayer: LocalDraftLayer; readonly executionList: readonly Readonly<Record<string, unknown>>[];
  readonly flags: ExecutionFlags; readonly quotationCount: number; readonly credential: CredentialStepResult; readonly clean: (value: string) => string;
  readonly brief: Readonly<Record<string, unknown>> | undefined;
  readonly combinedReport: boolean; readonly showAgentAccounts: boolean;
  /** A v31 draft (version 2.102): its brief let the authoring session start scouts. */
  readonly scouts: boolean;
}): LocalDisclosureItem[] {
  const { opened, draftLayer, executionList, flags, quotationCount, credential, clean, brief, combinedReport, showAgentAccounts, scouts } = inputs;
  const { subject, declared } = opened;
  const rule = isRecord(brief) && isRecord(brief['executionRule']) ? brief['executionRule'] : {};
  const commands = executionList.map((entry) => clean(text(entry['command']) ?? ''));
  const items: LocalDisclosureItem[] = [
    { id: 'mode', text: 'Authoring mode: operator-agent. The operator\'s own agent session read the clone and wrote the draft; Syzygy pinned the revision, checked the draft and rendered these pages.', label: null },
    ...(opened.fast ? [{ id: 'fast-mode', text: `${FAST_MODE_BANNER}. Fast mode runs author, deterministic layers and check only; the run record is marked fast, close refuses to record it as reviewed, and there is no promotion path — replace with a full run for reviewed delivery.`, label: 'Inferred' as const }] : []),
    { id: 'agent', text: `Agent tool ${declared.agentTool} ${declared.agentToolVersion}, provider ${declared.agentProvider}, model ${declared.model}${declared.modelVersion === null ? ' (version not shown by the agent tool)' : ` ${declared.modelVersion}`}, as the operator declared them; no provider-reported model version exists in this mode.`, label: 'Inferred' },
    { id: 'declared-content-classes', text: `Eligible content classes: ${subject.contentClasses.join(', ')}; declarations, not an account of what the agent transmitted.`, label: 'Inferred' },
    { id: 'source-screening-boundary', text: SOURCE_SCREENING_BOUNDARY, label: null },
    rawReadItem(opened.run, declared.agentProvider),
    showAgentAccounts ? { id: 'read-account', text: 'The agent\'s account of what it read is its own report (Discovery): self-reported, never complete or verified.', label: 'Inferred' }
      : { id: 'read-account', text: 'The agent’s Discovery account is unavailable with the draft.', label: 'Unknown' },
    ...(scouts ? [{ id: 'scouts', text: SCOUT_DISCLOSURE, label: 'Inferred' as const }] : []),
    rule['arm'] === 'permitting'
      ? { id: 'execution-rule', text: `The brief permitted building and running the observed project from the authoring session, under the owner's execution choice it names (who entered the choice is the operator's declaration). What that costs, as D9 states: ${isRecord(rule['cost']) ? text(rule['cost']['text']) ?? '' : ''}`, label: 'Inferred' }
      : { id: 'execution-rule', text: 'The brief carried SEC-3\'s rule: no building or running of the observed project outside an explicit, opt-in execution profile, and it granted none.', label: 'Inferred' },
    showAgentAccounts ? { id: 'reported-commands', text: commands.length === 0 ? 'The agent reports building or running nothing.' : `The agent reports running ${commands.length} command(s), whether or not a claim rests on them: ${commands.join('; ')}. This is its own report, not complete and not observed.`, label: 'Inferred' }
      : { id: 'reported-commands', text: 'The agent’s reported commands are unavailable with the draft.', label: 'Unknown' },
    ...(flags.applies ? [showAgentAccounts
      ? { id: 'execution-flags', text: `Flagged reported commands: ${flags.flagged} of ${flags.commands.length}, each flag shown beside its command ${combinedReport ? 'in the Executions section of How this dossier was made' : 'on the Executions page'}: a command without a reported working directory, with one outside the clone, or that the agent states falls outside the owner's execution choice. ${EXECUTION_FLAGS_BASIS}`, label: 'Inferred' as const }
      : { id: 'execution-flags', text: 'Flagged reported commands are unavailable with the draft.', label: 'Unknown' as const }] : []),
    { id: 'no-provider-call', text: 'Syzygy made no provider call and transmitted no project content.', label: null },
    { id: 'pinned-revision', text: `Pinned revision ${subject.pinnedRevision.commit} of ${subject.repository.url}; declared Repository role ${subject.repository.role}; governance-root material keeps the same repository identity. Selection history comes from the writable run record.`, label: 'Inferred' },
    { id: 'pinned-revision-verified', text: 'At this render Syzygy rehashed the pinned commit, trees and used blobs, and checked the committed screening policy against this run binding. No consent, registry act or provider statement was verified.', label: 'Observed' },
    { id: 'source-visibility', text: `Source visibility ${subject.visibility.value}, from ${subject.visibility.source}, attributed to ${subject.visibility.declaredBy}; no network or credential check verifies it.`, label: 'Inferred' },
    { id: 'screening-policy-binding', text: `Screening policy ${subject.screeningPolicy.policyId} ${subject.screeningPolicy.policyVersion}, digest ${subject.screeningPolicy.sha256}; its selected commit is stored run provenance.`, label: 'Inferred' },
    { id: 'quotations', text: `Each of the ${quotationCount} quotation(s) shown was located by Syzygy at this render in the blob it read at the pinned revision, the object identifiers recomputed from the bytes read; never the agent's copy or a stored byte range.`, label: 'Observed' },
    { id: 'stored-records', text: 'Every value shown from Syzygy\'s stored records rather than re-derived at this render is Inferred: the repair-cycle count, the instants of earlier steps, the run record\'s history, the pinned revision chosen, the brief and the execution rule it carried, the execution choice and who entered it, session identifiers and launch forms, and which objects earlier steps read.', label: 'Inferred' },
    { id: 'records-within-reach', text: `The run and its declarations lie within the agent sessions' write reach: ${RECORDS_WITHIN_REACH}.`, label: null },
    { id: 'unattributed-execution', text: `This run has no scheduler work item: ${NO_WORK_ITEM_REASON}.`, label: null },
    draftLayer.state === 'editorial-draft'
      ? { id: 'draft-layer', text: 'Draft layer: an editorial draft with the declared model as inference provenance; provider identity is declared, not observed transmission.', label: null }
      : { id: 'draft-layer', text: `Draft layer: Unknown (missing-declaration), so no part of the draft is shown: ${draftLayer.why.join('; ')}.`, label: 'Unknown' },
  ];
  if (credential.required) {
    if (credential.passed) {
      items.push({ id: 'adapter-credential', text: `At this render no adapter credential of the ${credential.checked} listed was readable as the operator's user.`, label: 'Observed' });
    } else {
      for (const finding of credentialFindings(credential)) {
        const id = finding === credential.finding ? 'adapter-credential' : 'adapter-credential-readable';
        items.push(credentialFindingDisclosure(id, finding));
      }
    }
  }
  return items;
}

function credentialFindingDisclosure(id: string, finding: CredentialBreachFinding): LocalDisclosureItem {
  const detail = `${finding.why}. ${finding.instruction}`;
  switch (finding.kind) {
    case 'adapter-credential-readable':
      return { id, text: `At this render an adapter credential was readable as the operator's user: ${detail}`, label: 'Observed' };
    case 'adapter-credential-configuration-refused':
      return { id, text: `The adapter-credential check at this render refused the configuration because ${detail}`, label: 'Unknown' };
    case 'adapter-credential-undetermined':
      return { id, text: `The adapter-credential check at this render ended without a definite result because ${detail}`, label: 'Unknown' };
  }
}
