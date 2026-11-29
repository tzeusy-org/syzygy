// Vitest global setup (syzygy-3efd.98), registered on every tier project.
// - At setup: refuses to start a tier whose known Unix sockets would not fit under the run's root (`socketBudgetRefusal`), so a long
//   TMPDIR fails with its length named rather than as an `EINVAL` from a socket's `listen`.
// - At teardown, once the run's tests have finished and before the run root is removed at exit: every entry a test, a worker or a
//   child process left in the root fails the run, naming each. Vitest's own project directories are exempt by their exact names
//   (`project.tmpDir`), which Vitest removes when it closes the project, after this census. The root still goes at exit, so a leak
//   costs a failed run, never the host's temp directory.

import { basename } from 'node:path';
import type { TestProject } from 'vitest/node';

import { currentRunRoot, runRootLeftovers, socketBudgetRefusal } from './vitest.run-tmpdir.ts';

/** The basenames of every project directory this Vitest may make: each project's and the root project's. */
export function projectDirectoryNames(project: Pick<TestProject, 'vitest'>): string[] {
  const projects = [...project.vitest.projects, project.vitest.getRootProject()];
  return [...new Set(projects.map((each) => basename(each.tmpDir)))];
}

export default function runRootCensus(project: TestProject): () => void {
  const root = currentRunRoot();
  if (root !== undefined) {
    const refusal = socketBudgetRefusal(root, project.name);
    if (refusal !== undefined) throw new Error(refusal);
  }
  return () => {
    if (root === undefined) return;
    const leftovers = runRootLeftovers(root, projectDirectoryNames(project));
    if (leftovers.length > 0) {
      throw new Error(`the run left ${leftovers.length} temp ${leftovers.length === 1 ? 'entry' : 'entries'} behind, removed at exit: ${leftovers.join(', ')}`);
    }
  };
}
