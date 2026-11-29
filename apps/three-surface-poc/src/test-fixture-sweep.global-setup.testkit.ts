// Test support: Vitest's global setup for the tier projects, run once per run in the main
// process before any worker starts (vitest.config.ts). It sweeps the temp directory that
// holds the run's root (syzygy-3efd.98: the root's parent, which vitest.run-tmpdir.ts
// records in SYZYGY_VITEST_RUN_PARENT), where a run killed before run roots existed left its
// fixtures; inside a run, TMPDIR names the run's own root, which starts empty.

import { tmpdir } from 'node:os';

import { removeFixturesOfDeadProcesses } from './fixture-directories.js';

export default function removeFixturesOfKilledRuns(): void {
  removeFixturesOfDeadProcesses(process.env['SYZYGY_VITEST_RUN_PARENT'] ?? tmpdir());
}
