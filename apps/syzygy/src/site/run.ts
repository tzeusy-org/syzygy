// `syzygy site run <project> --out <dir>`: one-command deterministic orchestrator running
// Launch -> Record (Polaris, Orrery, Trajectory) -> Link (Orrery, Trajectory) ->
// Page (Polaris, Orrery, Trajectory) -> Join -> Check, failing fast with structured stage diagnostics.
import { checkSite } from './check.js';
import type { CaptureRecord, ContractCheckResult } from './contract.js';
import { joinSite, type JoinResult } from './join.js';
import { launchSite } from './launch.js';
import { linkOrrery, recordOrrery } from './orrery.js';
import { renderOrreryPage } from './orrery-page.js';
import { recordPolaris } from './polaris.js';
import { renderPolarisPage, type PolarisPageResult } from './polaris-page.js';
import { sanitizeErrorOutput } from './screen.js';
import { linkTrajectory, recordTrajectory } from './trajectory.js';
import { renderTrajectoryPage } from './trajectory-page.js';

export interface RunSiteOptions {
  readonly project: string;
  readonly out: string;
  readonly tool?: string;
  readonly provider?: string;
  readonly allowBehind?: boolean;
  readonly allowFolder?: boolean;
  readonly noRemote?: boolean;
  readonly snapshotFile?: string;
  readonly beadsFile?: string;
  readonly ghIssuesFile?: string;
  readonly ghPrsFile?: string;
  readonly noLiveTrackers?: boolean;
  readonly closedDays?: number;
  readonly now?: () => string;
}

type RunSiteStage =
  | 'launch'
  | 'polaris:record'
  | 'orrery:record'
  | 'trajectory:record'
  | 'orrery:link'
  | 'trajectory:link'
  | 'polaris:page'
  | 'orrery:page'
  | 'trajectory:page'
  | 'join'
  | 'check';

type RunSiteFailure = {
  readonly ok: false;
  readonly exitCode: 1 | 2;
  readonly stage: RunSiteStage;
  readonly error: string;
  readonly stagesCompleted: readonly RunSiteStage[];
  readonly polarisReaderQuestions?: PolarisPageResult['readerQuestions'];
  readonly check?: ContractCheckResult;
};

export type RunSiteResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly indexPath: string;
      readonly capture: CaptureRecord;
      readonly stagesCompleted: readonly RunSiteStage[];
      readonly orreryMode: 'snapshot' | 'git' | 'folder';
      readonly join: JoinResult;
      readonly check: ContractCheckResult;
      readonly polarisReaderQuestions: PolarisPageResult['readerQuestions'];
    }
  | RunSiteFailure;

interface StageErrorDetail {
  readonly exitCode: 1 | 2;
  readonly error: string;
  readonly polarisReaderQuestions?: PolarisPageResult['readerQuestions'];
  readonly check?: ContractCheckResult;
}

function makeStageFailure(
  stage: RunSiteStage,
  stagesCompleted: readonly RunSiteStage[],
  detail: StageErrorDetail,
): RunSiteFailure {
  return {
    ok: false,
    exitCode: detail.exitCode,
    stage,
    error: sanitizeErrorOutput(detail.error, `Stage ${stage} failed (detail withheld by SEC-5)`),
    stagesCompleted: [...stagesCompleted],
    ...(detail.polarisReaderQuestions !== undefined
      ? { polarisReaderQuestions: detail.polarisReaderQuestions }
      : {}),
    ...(detail.check !== undefined ? { check: detail.check } : {}),
  };
}

async function runCheckedStage<T extends { readonly ok: boolean }>(
  stage: RunSiteStage,
  stagesCompleted: RunSiteStage[],
  fn: () => T | Promise<T>,
  extractFailure?: (failed: Extract<T, { readonly ok: false }>) => StageErrorDetail,
): Promise<{ readonly ok: true; readonly value: Extract<T, { readonly ok: true }> } | { readonly ok: false; readonly failure: RunSiteFailure }> {
  let result: T;
  try {
    result = await fn();
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      failure: makeStageFailure(stage, stagesCompleted, {
        exitCode: 1,
        error: rawMsg || `Unexpected error during ${stage}`,
      }),
    };
  }
  if (!result.ok) {
    const failed = result as Extract<T, { readonly ok: false }>;
    const detail = extractFailure
      ? extractFailure(failed)
      : {
          exitCode: ((failed as { readonly exitCode?: 1 | 2 }).exitCode ?? 1) as 1 | 2,
          error: (failed as { readonly error?: string }).error ?? `Stage ${stage} failed`,
        };
    return { ok: false, failure: makeStageFailure(stage, stagesCompleted, detail) };
  }
  stagesCompleted.push(stage);
  return { ok: true, value: result as Extract<T, { readonly ok: true }> };
}

/** Execute the full deterministic Syzygy site pipeline end-to-end and verify all 7 contract checks. */
export async function runSite(options: RunSiteOptions): Promise<RunSiteResult> {
  const stagesCompleted: RunSiteStage[] = [];

  // 1. Launch (explicitly pass provider ?? 'none' for deterministic local-only pipeline runs)
  const launched = await runCheckedStage(
    'launch',
    stagesCompleted,
    () =>
      launchSite({
        project: options.project,
        out: options.out,
        tool: options.tool,
        provider: options.provider ?? 'none',
        allowBehind: options.allowBehind,
        allowFolder: options.allowFolder,
        noRemote: options.noRemote,
        now: options.now,
      }),
    (failed) => ({ exitCode: failed.exitCode, error: `(${failed.code}) ${failed.message}` }),
  );
  if (!launched.ok) return launched.failure;
  const canonicalProject = launched.value.capture.project.path;
  const outDir = launched.value.outDir;

  // 2. Record (Polaris, Orrery, Trajectory)
  const polarisRec = await runCheckedStage('polaris:record', stagesCompleted, () =>
    recordPolaris(canonicalProject, outDir),
  );
  if (!polarisRec.ok) return polarisRec.failure;

  const orreryRec = await runCheckedStage('orrery:record', stagesCompleted, () =>
    recordOrrery(canonicalProject, outDir, { snapshotFile: options.snapshotFile }),
  );
  if (!orreryRec.ok) return orreryRec.failure;

  const trajRec = await runCheckedStage('trajectory:record', stagesCompleted, () =>
    recordTrajectory(canonicalProject, outDir, {
      beadsFile: options.beadsFile,
      ghIssuesFile: options.ghIssuesFile,
      ghPrsFile: options.ghPrsFile,
      noLiveTrackers: options.noLiveTrackers,
      closedDays: options.closedDays,
      now: options.now,
    }),
  );
  if (!trajRec.ok) return trajRec.failure;

  // 3. Link (Orrery -> Polaris first, then Trajectory -> Polaris & Orrery)
  const orreryLinked = await runCheckedStage('orrery:link', stagesCompleted, () =>
    linkOrrery(canonicalProject, outDir, { snapshotFile: options.snapshotFile }),
  );
  if (!orreryLinked.ok) return orreryLinked.failure;

  const trajLinked = await runCheckedStage('trajectory:link', stagesCompleted, () =>
    linkTrajectory(canonicalProject, outDir),
  );
  if (!trajLinked.ok) return trajLinked.failure;

  // 4. Page (Polaris, Orrery, Trajectory)
  const polarisPage = await runCheckedStage('polaris:page', stagesCompleted, () =>
    renderPolarisPage(outDir),
  );
  if (!polarisPage.ok) return polarisPage.failure;
  if (!polarisPage.value.readerQuestions.passed) {
    stagesCompleted.pop();
    const failedIds = polarisPage.value.readerQuestions.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.id}: ${c.failures.join('; ')}`)
      .join(' | ');
    return makeStageFailure('polaris:page', stagesCompleted, {
      exitCode: 1,
      error: `Polaris reader questions failed (${failedIds})`,
      polarisReaderQuestions: polarisPage.value.readerQuestions,
    });
  }

  const orreryPage = await runCheckedStage('orrery:page', stagesCompleted, () =>
    renderOrreryPage(outDir),
  );
  if (!orreryPage.ok) return orreryPage.failure;

  const trajPage = await runCheckedStage('trajectory:page', stagesCompleted, () =>
    renderTrajectoryPage(outDir),
  );
  if (!trajPage.ok) return trajPage.failure;

  // 5. Join
  const joined = await runCheckedStage('join', stagesCompleted, () => joinSite(outDir));
  if (!joined.ok) return joined.failure;

  // 6. Check (7/7 site-contract checks)
  const checked = await runCheckedStage(
    'check',
    stagesCompleted,
    () => {
      const report = checkSite(outDir);
      return report.passed
        ? { ok: true as const, report }
        : { ok: false as const, report };
    },
    (failed) => {
      const failedSummary = failed.report.checks
        .filter((c) => !c.passed)
        .map((c) => `${c.id}.${c.name}: ${c.failures.join('; ')}`)
        .join(' | ');
      return {
        exitCode: 1,
        error: `Site contract checks failed (${failedSummary})`,
        polarisReaderQuestions: polarisPage.value.readerQuestions,
        check: failed.report,
      };
    },
  );
  if (!checked.ok) return checked.failure;

  return {
    ok: true,
    outDir,
    indexPath: joined.value.indexPath,
    capture: launched.value.capture,
    stagesCompleted,
    orreryMode: orreryRec.value.mode,
    join: joined.value,
    check: checked.value.report,
    polarisReaderQuestions: polarisPage.value.readerQuestions,
  };
}
