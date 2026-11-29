// Vitest global setup (syzygy-3efd.98): once the run's tests have finished, and before the run root is removed at exit, every
// entry a test, a worker or a child process left in it fails the run, naming each. The root still goes at exit, so a leak costs
// a failed run, never the host's temp directory.

import { currentRunRoot, runRootLeftovers } from './vitest.run-tmpdir.ts';

export default function runRootCensus(): () => void {
  return () => {
    const root = currentRunRoot();
    if (root === undefined) return;
    const leftovers = runRootLeftovers(root);
    if (leftovers.length > 0) {
      throw new Error(`the run left ${leftovers.length} temp ${leftovers.length === 1 ? 'entry' : 'entries'} behind, removed at exit: ${leftovers.join(', ')}`);
    }
  };
}
