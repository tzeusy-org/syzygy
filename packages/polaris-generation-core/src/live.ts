/**
 * Everything in this package outside the parked provider island: what a module the `syzygy` CLI reaches may import
 * (`@syzygy/polaris-generation-core/live`). The island (admitted-input, discovery, discovery-provider, excerpt, pipeline,
 * provider-draft, rendered-design) is exported from the package root only, beside everything here;
 * `island-boundary.test.ts` fails when a module the CLI reaches imports it.
 */
export {
  CANONICAL_JSON_ENCODING,
  CanonicalJsonError,
  digestCanonicalJson,
  encodeCanonicalJson,
  type CanonicalJsonFailure,
  type CanonicalJsonLimits,
} from './canonical-json.js';

export { parseBoundedJson, BoundedJsonError } from './parse-json.js';
export { generationSourceIdentity, generationAnchorId, gitBlobObjectId, validateGenerationSources, validateGenerationSourceTransport, verifiedRedactedBody, quotableGenerationSources, generationSourcesForBody, generationSourcesForRedactedBody, generationSpanRange, generationSourceTextAt, segmentBody, GENERATION_EXCLUSION_REASONS, isGenerationExclusionReason, newGenerationRunKey, keyedDigest, excludedSourceId, type GenerationExclusionReason, GenerationSourceError, type BodyPiece, type BodySourceInput, type RedactedBodySourceInput, type VerifiedRedactedBody, type RedactedBodyScreen, type SourceRedaction, type GenerationSpan, type GenerationSource, type GenerationSourceFailure } from './generation-source.js';
export {
  promptForStage, ILLUSTRATION_HEADING,
  type GenerationStage, type DiscoveryStage, type PromptStage, type PromptProfile,
} from './prompts.js';
export { check, checkShape, choice, handle, list, object, one, ref, refs, text, type Schema, type SchemaError, type SchemaWithDefs } from './closed-schema.js';
export { SOURCE_ID_PATTERN, SOURCE_ID_MIN_LENGTH, SOURCE_ID_MAX_LENGTH, SOURCE_TEXT_MAX_LENGTH } from './source-model.js';
export { validateDraftRecord, validateRequestedAssets, reviewVerdict, diagramToMermaid, figureToMermaid, isHtmlFigure, DIAGRAM_KINDS, FIGURE_KINDS, CONTAINMENT_KIND, HTML_FIGURE_KINDS, STATE_KIND } from './draft-model.js';
export type { DossierDraft, DraftParagraph, DraftBlock, DraftSubsection, DraftElement, DraftDiagram, DraftDiagramHome, DraftDiagramNode, DraftDiagramEdge, DiagramKind, EpistemicMarking, RequestedAsset, FigureKind, DraftFigure, DraftFigureElement, HtmlFigureKind, DraftTimelineEvent, DraftMatrixRow, DrawnFigure, HtmlFigure, DraftSequenceMessage, DraftSwimlaneStep, DraftStateTransition, DraftContainmentGroup } from './draft-model.js';
export {
  evaluateDossier, scanDossierPage, readerCost, fidelity, resolveQuote, runReaderTest, topicCoverage, scriptedAnswers, admittedSourcesDigest,
  parseDossierManifest, parseReaderQuestions, parsePageBudget, decodeHtmlText, isDossierPagePath,
  DossierEvaluationError, DOSSIER_FORMAT, READER_QUESTIONS_FORMAT, OWNER_TOPICS,
  type DossierManifest, type DossierEvaluationInput, type ReaderQuestion, type ReaderAnswer, type ReaderAnswerPort, type ReaderPortFactory, type ReaderLocation,
  type PageBudget, type BoundOutcome, type QuoteOutcome, type ScannedPage, type OwnerTopic,
} from './dossier-evaluation.js';
export {
  QUESTION_FILE, QUESTION_FILE_FORMAT, QUESTION_FILE_JSON_PATH, QUESTION_FILE_SHA256, DEPTH_LIST_MIN, DEPTH_LIST_MAX, READER_TASKS,
  QuestionFileError, bindComparison, encodeQuestionFile, questionFileBinding, questionFileSha256, readQuestionFile,
  type ComparisonBinding, type FrozenReference, type HeldOutEntry, type HeldOutReference, type PublicQuestion, type QuestionFile, type QuestionFileBinding, type QuestionFileFault,
} from './question-file.js';
export { DOSSIER_PROFILE_ID, DOSSIER_READER_QUESTIONS, DOSSIER_REQUESTED_ASSETS, clarify, dossierQuestionsFile, openQuestions } from './dossier-profile.js';
export type { ClarificationInput, ClarificationQuestion, ClarificationRecord, OwnerAnswer } from './dossier-profile.js';
export { validateReaderQuestions, ReaderQuestionsError, READER_QUESTION_TOPICS, READER_QUESTIONS_MAX, READER_QUESTION_TEXT_MAX, type ReaderQuestionTopic } from './reader-questions.js';
export { QUOTE_LEAD_IN, checkBlockQuotes, checkDraftQuotes, draftBlocks, inspectBlockQuotes, normaliseForQuote, quoteFindingAsReviewFinding, sourceTextById, type QuoteBlock, type QuoteFinding, type QuoteFindingKind } from './quote-fidelity.js';
export { leadInQuotationSpans, leadInQuotations, leadInQuotedRanges, lineCount, locateQuote, normaliseTracked, type LeadInQuotation, type LeadInQuotationSpan, type QuoteLocation, type TrackedText } from './quote-locate.js';
export type { EvidenceAnchor, LocalCodeMarks, LocalBase, LocalBaseElement, LocalBaseLeftOut, LocalBaseName, LocalBlock, LocalCounts, LocalDerivedFact, LocalDerivedStructure, LocalDeploymentView, LocalArchitectureMap, LocalArchitectureDeclaration, LocalManifestFact, LocalManifestFacts, LocalModel, LocalManifestFileEntry, LocalManifestRecognizerEntry, LocalManifestRemainder, LocalTreeCounts, LocalDisclosureItem, LocalDraftLayer, LocalEdgeRelation, LocalPage, LocalPageGroup, LocalPageItem, LocalPillar, LocalRenderInput, LocalSegment, LocalTaskRoute, WithheldNote, LocalTestName, LocalTestNames, LocalTestNamesFile, LocalTestNamesRecognizer, LocalTestNamesUnknownCount, TestNamesUnknownReason, TestNamesPrimaryReason, LocalViewLevel, LocalWalkStep, LocalRoughEdgeMarker, LocalRoughEdges, LocalRoughEdgesFile, LocalRoughEdgesRecognizer, LocalSalience, LocalSalienceTermState, LocalSalienceUnit, LocalSizeBand, LocalSizeMap, LocalAtlas, LocalAtlasCard, LocalSubsystem, LocalSubsystemCards, LocalSubsystemPartition, LocalAtlasCondition, LocalAtlasNameState, LocalAtlasTrigger, LocalSizePart, LocalSizeState, LocalDocConfigSideDoc, LocalDocConfigSideCode, LocalDocConfigRow, LocalDocConfigDefaults, LocalDocCommandSideDoc, LocalDocCommandSideCode, LocalDocCommandRow, LocalDocCommandsAndFlags, LocalDocRow, LocalDocsAndCode, LocalDocsFile, LocalDocsPopulation, LocalLimitRow, LocalLimitsAndDefaults, LocalLimitsFile, LocalAssertionRow, LocalFailureStringRow, LocalInvariantsAndFailures, LocalInvariantsAndFailuresFile, LocalInvariantsAndFailuresUnit, LocalUnsupportedLanguage, LocalChangelogEntry, LocalChangelogFile, LocalChangelogRationaleCard, LocalChangelogRecognizer, LocalChangelogTimeline, LocalChangelogTimelineFile } from './local-render.js';
export { COMPUTED_MAP_MAX_BOXES, COST_STATUS_ID, FAST_MODE_BANNER, NEWCOMER_STATUS_ID, reviewPageOnly, REVIEW_STATUS_REGION, REVIEW_STATUS_REGION_OPEN, backtickSpans, testNamesPrimaryReason, withoutReviewStatusRegion } from './local-render.js';
export { PAGE_SINK_CONTRACT, PAGE_SINK_SCRIPT_CONTRACT, pageSinkCspFinding, pageSinkPolicyFinding, pageSinkScriptFinding, PINNED_PAGE_SCRIPT_REVIEWS, scanHtmlLinkStructure, type HtmlLinkReference, type HtmlLinkScan } from './page-sink.js';
export { classDecision, codeContentExempt, deniedDirectory, documentationExempt, readSecondStage, secondStageRules, documentationPathRules, publicSourceContentClass, readCodeContentExemption, readGovernanceTextRule, readProjectDocumentationExemption, readProjectDocumentationRule, type ClassificationContext, type CodeContentExemption, type CodeContentExemptionRead, type DocumentationExemptionRead, type DocumentationPathRuleId, type GovernanceTextRead, type OwnerPlacement, type PlacementSubject, type ProjectDocumentationRead, type ProjectDocumentationRule, type PublicSourceContentClass, type ClassDecision, type SecondStageRead, type SecondStageRuleId, type SecondStageRules } from './public-source-classification.js';
export { bodyLines, compileEveryOffsetMatcher, MAX_MATCHES, readConfigurationDetectors, readScopeDetectors, readSecretRedaction, redactBody, redactionFor, redactionMarker, retainedWithMarkers, spanTouchesWithheld, type DetectorMatch, type EveryOffsetMatcher, type RedactionDetector, type RedactionOutcome, type ScopeDetectorsRead, type SecretRedaction, type SecretRedactionRead, type WholeExclusionCause } from './secret-redaction.js';
export { pairVisibility, PUBLIC_BY_FORM_ACTS, readSourceVisibility, type SourceVisibility, type SourceVisibilityRead, type VisibilityCarrier } from './source-visibility.js';

export { QUANTITATIVE_MAX_SAMPLES, QUANTITATIVE_PRESENTATION, quantitativeFigureWidth, quantitativeLiteralSource, QUANTITATIVE_SIBLINGS, QUANTITATIVE_TIERS, type QuantitativeChart, type QuantitativeCharts, type QuantitativeEvaluation,
  type QuantitativeReason, type QuantitativeSibling, type QuantitativePosition, type QuantitativeComposition, type QuantitativeEndpoint,
  type QuantitativeStack, type QuantitativeMark, type QuantitativeAnchor, type QuantitativeLiteralAnchor } from './quantitative-chart.js';

export {
  PROFILE_FLAMEGRAPH_FORMAT, PROFILE_FLAMEGRAPH_RULE, PROFILE_LABEL_LIMIT, PROFILE_MAX_BYTES, PROFILE_MAX_DEPTH,
  PROFILE_MAX_FIGURES, PROFILE_MAX_FRAMES, PROFILE_MAX_LINES, PROFILE_MODULE_SLOTS, PROFILE_READ_LIMIT, PROFILE_SVG_WIDTH,
  profileCaption,
  type LocalProfileFlamegraphs, type ProfileCandidateFile, type ProfileFileReason, type ProfileFlamegraph,
  type ProfileFlamegraphHome, type ProfileFormat, type ProfileFrameNode, type ProfileModuleEntry, type ProfileModuleSlot,
  type ProfileOmissionReason, type ProfileUnit,
} from './profile-flamegraph.js';
