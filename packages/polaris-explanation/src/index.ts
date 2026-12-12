// @syzygy/polaris-explanation: the pure core of polaris-explanation 0.2.0 (A-444). Inputs in, values out: no file, network,
// clock or process access. It imports @syzygy/support alone, and only the explain command of apps/syzygy imports it
// (`design.md`, "Where it lives"; placement-guard.test.ts pins both).
export { CONTENT_CLASSES, EXCLUSION_CLASSES, STOP_REASONS, UNREAD_REASONS, isUnknown, unknownBecause } from './vocabulary.js';
export type { ContentClass, ExclusionClass, StopReason, Unknown, UnreadReason, WithholdingClass } from './vocabulary.js';
export { exclusionCounts, prepareSource } from './source-preparation.js';
export type { AdmittedFile, ExcludedFile, PreparedSource, RedactedSource, SourceDecision, SourceFile, SourceScreen } from './source-preparation.js';
export { readDeclaration } from './declaration.js';
export type { Declaration, DeclarationReading, DeclaredProvider } from './declaration.js';
export { recipeIdentity } from './recipe-identity.js';
export type { RecipeFile } from './recipe-identity.js';
export { ROUND_OPEN, RUN_RECORD_FORMAT, closeUnreached, openRunRecord, serializeRunRecord, stopRunRecord } from './run-record.js';
export type { CandidateOrigin, CandidateRecord, CaptureRecord, GeneratedRedaction, RecordedCheck, RunConfiguration, RunRecord, RunStop } from './run-record.js';
export { decideStop, stopAfterAssessment, stopWithoutLoop } from './stop.js';
export type { StopInputs } from './stop.js';
// The loop controller's budget and usage arithmetic (syzygy-x0j4.6.2).
export { COST_HOW, overrun, stepFits, usageTotals } from './loop.js';
export type { Budget, ChargedAttempt, CostTotal, MeasureTotal, Spend, StepRefusal, UsageTotals } from './loop.js';
export {
  CANDIDATE_DIRECTORY, LOOP_ENDS, MOST_ROUNDS, REPAIRS_FILE, compareCandidates, decideLoop, effectiveRepairLimit, repairAttempt, repairHandover, roundCoachAttempt,
} from './rounds.js';
export type { ClassCount, ComparisonRecord, ComparisonStep, LoopDecision, LoopEnd, LoopRecord, RoundRecord } from './rounds.js';
export { NO_LIST, RELATIONSHIP_NOT_ASSESSED, candidateRelationships, relationshipRecords, requiredRelationships } from './relationships.js';
export type { CandidateRelationship, RelationshipRecord } from './relationships.js';
// The coach's scorecard taken in, and the repair hand-over (syzygy-x0j4.5.1).
export {
  ASSESSMENT_FILE, ASSESSMENT_FORMAT, HANDOVER_FORMAT, MOST_REPAIRS, NOT_ASSESSED, NULL_REASONS, REPAIR_PARTS, repairHandOver, takeInAssessment,
  unobservedDimensions,
} from './assessment.js';
// The coach's packet and the escalation (syzygy-x0j4.5.2).
export {
  ANSWER_FILE, CAPTURES_DIRECTORY, CAPTURES_FILE, LAYOUT_CAPTURE_FORMAT, CHECKS_FILE, COACH_ATTEMPT, COACH_INSTRUCTIONS, COACH_RECIPE_FILES, CONVENTIONS,
  ESCALATION_ATTEMPT, PROFILE_FILE, PROFILE_REFERENCE, PROFILE_REFERENCE_FORMAT, READER_TASKS, RELATIONSHIPS_FILE, SITE_DIRECTORY, VIEWPORTS,
  captureTargets, capturesList, coachChecks, coachHandover, earlierRelationships, escalationHandover, escalationOwed, holdsDrawing, readProfileReference,
  recordEscalation, viewName,
} from './coach.js';
export type { CaptureOutcome, CaptureTarget, EscalationRecord, ProfileReference, ViewportName } from './coach.js';
export type {
  AssessmentOrigin, AssessmentIntake, AssessmentRecord, DimensionValue, InspectedScope, InvalidAssessment, NullReason, RelationshipDisposition, Repair,
  RepairHandOver, ReportedTrustFailure, ReturnedAssessment, ValidAssessment,
} from './assessment.js';
export type { StopDecision } from './stop.js';
export { SOURCE_PAGE, renderManifest, renderSourcePage } from './shell-pages.js';
export { REFUSAL_CLASSES, TRUST_FAILURE_CLASSES } from './vocabulary.js';
export type { RefusalClass, TrustFailureClass } from './vocabulary.js';
export { CONSTRUCTS_FILE, CONSTRUCTS_FORMAT, readConstructList } from './constructs.js';
export type { ConstructList } from './constructs.js';
export { classesOf, judgePage, judgeStylesheet } from './admission.js';
export type { Finding, PageJudgment, Writer } from './admission.js';
export {
  ENTRY_PAGE, EVIDENCE_PAGE, PAGES_DIRECTORY, ROUTE_LABEL, SHELL_ATTRIBUTE, SHELL_STYLESHEET, candidateIdentity, describeReference, publish,
} from './publication.js';
export type {
  AuthoredFile, CheckName, CheckResult, EvidenceReference, Publication, PublicationInput, RefusedFile, RouteStop, TrustFailure, WithheldFile, WithheldItem,
} from './publication.js';
// Evidence references, links and kinds of statement (syzygy-x0j4.4.4).
export { ELISION, parseReference, quotationMatches, resolveReference } from './evidence.js';
export type { AdmittedSource, ParsedReference, ReferenceOutcome } from './evidence.js';
export { checkLinks, resolveSitePath } from './links.js';
export type { LinkResult } from './links.js';
export { KIND_WORDS, QUALIFICATIONS, REFERENCED_KINDS, readStatements } from './statements.js';
export type { Disagreement, MarkedBlock, StatementFinding, Statements } from './statements.js';
export { REFERENCE_FAILURES, STATEMENT_KINDS } from './vocabulary.js';
export type { ReferenceFailure, StatementKind } from './vocabulary.js';
export { WHAT_A_CHECK_SHOWS, authorshipStatement } from './publication.js';
export { classifyPath } from './classification.js';
export type { ClassificationRules } from './classification.js';
export { WITHHELD_LINE_MARKER, WITHHELD_MARKER, screenGenerated, screenGeneratedBytes, sourceScreen } from './screening.js';
export type { DeclaredPolicy, GeneratedScreening, SecretDetector, SecretRedactionPolicy, SpanMatch } from './screening.js';
export { SOURCE_DIRECTORY, STAND_IN_NOT_SENT, VIEW_DIRECTORY, decideSend, providersLeft, withdrawnBetween } from './egress.js';
export type { BuiltFile, SendDecision, SendOutcomeKind, SendQuestion, SendRecord, WorkingEntry, Withdrawal } from './egress.js';
export { DISCLOSURE_ATTRIBUTE, DISCLOSURE_PAGE, disclosureRoute, discloseRawRead, renderDisclosurePage } from './disclosure.js';
export type { Disclosure } from './disclosure.js';
export { OUT_DIRECTORY, attemptDirectoryFindings, authorExpectation, workingDirectoryFindings } from './working-directory.js';
export type { BuiltExpectation, ListedEntry, WorkingDirectoryRecord, WorkingListing } from './working-directory.js';
export {
  ATTEMPT_ENDS, HANDOVER_FILE, MODEL_NAME, SETTINGS_FILE, SETTINGS_FORMAT, STEP_ROLES, USAGE_MEASURES, authorHandover, chargeAttempt, processReport, readSettings, readStepSettings,
  readToolResult, readToolStream, recordAttempt, unreportedAttempt,
} from './session.js';
export type {
  AttemptEnd, AttemptLaunch, AttemptRecord, Charge, CommandStop, ProcessExit, RecipeSettings, SessionLimits, StepRole, ToolReport, ToolStream,
  UsageMeasure,
} from './session.js';
