// CLI module barrel for @syzygy/polaris-folio/cli (side-effect-free on import).
export { POLARIS_CLI_VERSION, runCli, type CliIo } from './cli.js';
export {
  DEFAULT_POLICY_RELATIVE_PATH,
  REDACTED_LINE_MARKER,
  classifyPathForRedaction,
  createEditionTextScreener,
  loadScreeningPolicy,
  resolveDefaultPolicyPath,
  screenPinnedFile,
  type ContentClass,
  type LoadedScreeningPolicy,
  type ScreenedFileOutcome,
} from './screen.js';
export {
  collectReferencedPaths,
  deriveRepoName,
  isRemoteTarget,
  listTrackedBlobs,
  materializeReadOnlySnapshot,
  readPinnedSources,
  redactTargetUrl,
  resolveTargetRepository,
  validateGitRev,
  type MaterializedSnapshotResult,
  type PinnedSourceSnapshot,
  type ResolvedRepository,
  type TrackedBlobEntry,
} from './git-pin.js';
export {
  startFolioServer,
  validateAllowHost,
  validateServeHost,
  type AllowHostCheck,
  type ServeHostCheck,
  type StartedFolioServer,
} from './serve.js';
export {
  buildSyntheticTwoDecisionFixture,
  stripLineComments,
  summarizeBranchReport,
  verifyBranches,
  type BranchDefect,
  type BranchDefectCode,
  type BranchVerificationReport,
  type SyntheticTwoDecisionFixture,
} from './branch-verify.js';
export {
  InterruptedError,
  buildAuthorPrompt,
  buildCanonicalDisclosure,
  buildRepairPrompt,
  extractJsonObject,
  extractSavedProvenance,
  runAuthorSession,
  type AuthorPromptInput,
  type AuthorSessionOptions,
  type AuthorSessionResult,
} from './author.js';
export {
  findChromiumExecutable,
  measureFolioInChromium,
  type BrowserGeometryMetrics,
} from './browser-oracle.js';
export {
  renderBenchmarkMarkdown,
  runBenchmark,
  stripDiagramCoordinates,
  type BenchmarkReport,
  type BenchmarkSubjectSpec,
  type MutantKillOutcome,
  type SubjectBenchmarkResult,
  type SyntheticThreeWayCheck,
} from './benchmark.js';
