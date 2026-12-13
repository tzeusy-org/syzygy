// Private boundary used by apps/syzygy/src/explain, including its conformance tests.
// Keep implementation helpers in their owning modules.
export { CONTENT_CLASSES, isUnknown, unknownBecause } from './vocabulary.js';
export type { ContentClass, Unknown, UnreadReason } from './vocabulary.js';
export { prepareSource } from './source-preparation.js';
export type { SourceFile, SourceScreen } from './source-preparation.js';
export { readDeclaration } from './declaration.js';
export type { Declaration, DeclarationReading } from './declaration.js';
export { recipeIdentity } from './recipe-identity.js';
export type { RecipeFile } from './recipe-identity.js';
export { ROUND_OPEN, closeUnreached, openRunRecord, serializeRunRecord, stopRunRecord } from './run-record.js';
export type { CandidateOrigin, CaptureRecord, GeneratedRedaction, RecordedCheck, RunRecord } from './run-record.js';
export { decideStop, stopAfterAssessment } from './stop.js';
export { overrun, stepFits } from './loop.js';
export {
  CANDIDATE_DIRECTORY, REPAIRS_FILE, compareCandidates, decideLoop, effectiveRepairLimit, repairAttempt, repairHandover,
  roundCoachAttempt,
} from './rounds.js';
export type { RoundRecord } from './rounds.js';
export { ASSESSMENT_FILE, NOT_ASSESSED, repairHandOver, takeInAssessment, unobservedDimensions } from './assessment.js';
export type { ReturnedAssessment } from './assessment.js';
export {
  ANSWER_FILE, CAPTURES_DIRECTORY, CAPTURES_FILE, LAYOUT_CAPTURE_FORMAT, CHECKS_FILE, COACH_RECIPE_FILES, ESCALATION_ATTEMPT,
  PROFILE_FILE, PROFILE_REFERENCE, RELATIONSHIPS_FILE, SITE_DIRECTORY, VIEWPORTS, captureTargets, capturesList, coachChecks,
  coachHandover, earlierRelationships, escalationHandover, holdsDrawing, readProfileReference, recordEscalation, viewName,
} from './coach.js';
export type { CaptureOutcome, CaptureTarget, ProfileReference } from './coach.js';
export { SOURCE_PAGE, renderManifest, renderSourcePage } from './shell-pages.js';
export { CONSTRUCTS_FILE, readConstructList } from './constructs.js';
export type { ConstructList } from './constructs.js';
export { authorshipStatement, publish } from './publication.js';
export type { AuthoredFile, Publication, WithheldItem } from './publication.js';
export type { AdmittedSource } from './evidence.js';
export { checkLinks } from './links.js';
export type { LinkResult } from './links.js';
export type { ClassificationRules } from './classification.js';
export { WITHHELD_LINE_MARKER, WITHHELD_MARKER, screenGenerated, screenGeneratedBytes, sourceScreen } from './screening.js';
export type { DeclaredPolicy, GeneratedScreening, SecretDetector, SecretRedactionPolicy, SpanMatch } from './screening.js';
export { SOURCE_DIRECTORY, STAND_IN_NOT_SENT, VIEW_DIRECTORY, decideSend, providersLeft, withdrawnBetween } from './egress.js';
export type { BuiltFile, WorkingEntry } from './egress.js';
export { DISCLOSURE_PAGE, discloseRawRead, renderDisclosurePage } from './disclosure.js';
export type { Disclosure } from './disclosure.js';
export { workingDirectoryFindings } from './working-directory.js';
export type { ListedEntry, WorkingDirectoryRecord, WorkingListing } from './working-directory.js';
export {
  HANDOVER_FILE, SETTINGS_FILE, STEP_ROLES, USAGE_MEASURES, authorHandover, processReport, readSettings, readStepSettings,
  readToolResult, readToolStream, recordAttempt, unreportedAttempt,
} from './session.js';
export type {
  AttemptLaunch, AttemptRecord, CommandStop, ProcessExit, RecipeSettings, SessionLimits, StepRole, ToolReport, ToolStream,
} from './session.js';
