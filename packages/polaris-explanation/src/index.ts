// @syzygy/polaris-explanation: the pure core of polaris-explanation 0.2.0 (A-444). Inputs in, values out: no file, network,
// clock or process access. It imports @syzygy/support alone, and only the explain command of apps/syzygy imports it
// (`design.md`, "Where it lives"; placement-guard.test.ts pins both).
export { CONTENT_CLASSES, EXCLUSION_CLASSES, STOP_REASONS, isUnknown, unknownBecause } from './vocabulary.js';
export type { ContentClass, ExclusionClass, StopReason, Unknown, WithholdingClass } from './vocabulary.js';
export { exclusionCounts, prepareSource } from './source-preparation.js';
export type { AdmittedFile, ExcludedFile, PreparedSource, SourceDecision, SourceFile, SourceScreen } from './source-preparation.js';
export { readDeclaration } from './declaration.js';
export type { Declaration, DeclarationReading, DeclaredProvider } from './declaration.js';
export { recipeIdentity } from './recipe-identity.js';
export type { RecipeFile } from './recipe-identity.js';
export { RUN_RECORD_FORMAT, closeUnreached, openRunRecord, serializeRunRecord, stopRunRecord } from './run-record.js';
export type { RunConfiguration, RunRecord, RunStop } from './run-record.js';
export { stopWithoutLoop } from './stop.js';
export type { StopDecision } from './stop.js';
export { SOURCE_PAGE, renderManifest, renderSourcePage } from './shell-pages.js';
