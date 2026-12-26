// `syzygy site run <project> --out <dir>`: one-command deterministic orchestrator running
// Launch -> Record (Polaris, Orrery, Trajectory) -> Link (Orrery, Trajectory) ->
// Page (Polaris, Orrery, Trajectory) -> Join -> Check, failing fast with exact stage diagnostics.
import { checkSite } from './check.js';
import type { CaptureRecord, ContractCheckResult } from './contract.js';
import { joinSite, type JoinResult } from './join.js';
import { launchSite } from './launch.js';
import { linkOrrery, recordOrrery } from './orrery.js';
import { renderOrreryPage } from './orrery-page.js';
import { recordPolaris } from './polaris.js';
import { renderPolarisPage, type PolarisPageResult } from './polaris-page.js';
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
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly stage: RunSiteStage;
      readonly error: string;
      readonly stagesCompleted: readonly RunSiteStage[];
      readonly polarisReaderQuestions?: PolarisPageResult['readerQuestions'];
      readonly check?: ContractCheckResult;
    };

/** Execute the full deterministic Syzygy site pipeline end-to-end and verify all 7 contract checks. */
export async function runSite(options: RunSiteOptions): Promise<RunSiteResult> {
  const stagesCompleted: RunSiteStage[] = [];

  // 1. Launch
  const launched = await launchSite({
    project: options.project,
    out: options.out,
    tool: options.tool,
    provider: options.provider,
    allowBehind: options.allowBehind,
    allowFolder: options.allowFolder,
    noRemote: options.noRemote,
    now: options.now,
  });
  if (!launched.ok) {
    return {
      ok: false,
      exitCode: launched.exitCode,
      stage: 'launch',
      error: `(${launched.code}) ${launched.message}`,
      stagesCompleted,
    };
  }
  stagesCompleted.push('launch');
  const canonicalProject = launched.capture.project.path;

  // 2. Record (Polaris, Orrery, Trajectory)
  const polarisRec = await recordPolaris(canonicalProject, launched.outDir);
  if (!polarisRec.ok) {
    return {
      ok: false,
      exitCode: polarisRec.exitCode,
      stage: 'polaris:record',
      error: polarisRec.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('polaris:record');

  const orreryRec = await recordOrrery(canonicalProject, launched.outDir, {
    snapshotFile: options.snapshotFile,
  });
  if (!orreryRec.ok) {
    return {
      ok: false,
      exitCode: orreryRec.exitCode,
      stage: 'orrery:record',
      error: orreryRec.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('orrery:record');

  const trajRec = await recordTrajectory(canonicalProject, launched.outDir, {
    beadsFile: options.beadsFile,
    ghIssuesFile: options.ghIssuesFile,
    ghPrsFile: options.ghPrsFile,
    noLiveTrackers: options.noLiveTrackers,
    closedDays: options.closedDays,
    now: options.now,
  });
  if (!trajRec.ok) {
    return {
      ok: false,
      exitCode: trajRec.exitCode,
      stage: 'trajectory:record',
      error: trajRec.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('trajectory:record');

  // 3. Link (Orrery -> Polaris first, then Trajectory -> Polaris & Orrery)
  const orreryLinked = await linkOrrery(canonicalProject, launched.outDir, {
    snapshotFile: options.snapshotFile,
  });
  if (!orreryLinked.ok) {
    return {
      ok: false,
      exitCode: orreryLinked.exitCode,
      stage: 'orrery:link',
      error: orreryLinked.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('orrery:link');

  const trajLinked = await linkTrajectory(canonicalProject, launched.outDir);
  if (!trajLinked.ok) {
    return {
      ok: false,
      exitCode: trajLinked.exitCode,
      stage: 'trajectory:link',
      error: trajLinked.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('trajectory:link');

  // 4. Page (Polaris, Orrery, Trajectory)
  const polarisPage = renderPolarisPage(launched.outDir);
  if (!polarisPage.ok) {
    return {
      ok: false,
      exitCode: 1,
      stage: 'polaris:page',
      error: polarisPage.error,
      stagesCompleted,
    };
  }
  if (!polarisPage.readerQuestions.passed) {
    const failedIds = polarisPage.readerQuestions.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.id}: ${c.failures.join('; ')}`)
      .join(' | ');
    return {
      ok: false,
      exitCode: 1,
      stage: 'polaris:page',
      error: `Polaris reader questions failed (${failedIds})`,
      stagesCompleted,
      polarisReaderQuestions: polarisPage.readerQuestions,
    };
  }
  stagesCompleted.push('polaris:page');

  const orreryPage = renderOrreryPage(launched.outDir);
  if (!orreryPage.ok) {
    return {
      ok: false,
      exitCode: 1,
      stage: 'orrery:page',
      error: orreryPage.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('orrery:page');

  const trajPage = renderTrajectoryPage(launched.outDir);
  if (!trajPage.ok) {
    return {
      ok: false,
      exitCode: 1,
      stage: 'trajectory:page',
      error: trajPage.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('trajectory:page');

  // 5. Join
  const joined = joinSite(launched.outDir);
  if (!joined.ok) {
    return {
      ok: false,
      exitCode: 1,
      stage: 'join',
      error: joined.error,
      stagesCompleted,
    };
  }
  stagesCompleted.push('join');

  // 6. Check (7/7 site-contract checks)
  const checked = checkSite(launched.outDir);
  if (!checked.passed) {
    const failedSummary = checked.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.id}.${c.name}: ${c.failures.join('; ')}`)
      .join(' | ');
    return {
      ok: false,
      exitCode: 1,
      stage: 'check',
      error: `Site contract checks failed (${failedSummary})`,
      stagesCompleted,
      polarisReaderQuestions: polarisPage.readerQuestions,
      check: checked,
    };
  }
  stagesCompleted.push('check');

  return {
    ok: true,
    outDir: launched.outDir,
    indexPath: joined.indexPath,
    capture: launched.capture,
    stagesCompleted,
    orreryMode: orreryRec.mode,
    join: joined,
    check: checked,
    polarisReaderQuestions: polarisPage.readerQuestions,
  };
}
