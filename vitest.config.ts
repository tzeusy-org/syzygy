import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { SYSTEM_TEST_SUFFIX, listsOfPresentWorkspaces, partitionProblems, testFiles, workspaceDirectories } from './vitest.tiers.ts';
import { enterRunRoot } from './vitest.run-tmpdir.ts';

// Before any project or worker exists: every temp directory of this run goes under one root, removed when the run exits
// (syzygy-3efd.98).
enterRunRoot();

const ROOT = fileURLToPath(new URL('.', import.meta.url));
// Each workspace's tests are in exactly one tier (vitest.tiers.ts); a list that disagrees with the tree fails every vitest run.
const lists = listsOfPresentWorkspaces(ROOT);
const problems = partitionProblems(testFiles(ROOT), lists);
if (problems.length > 0) throw new Error(`vitest.tiers.ts disagrees with the tree:\n${problems.join('\n')}`);
const WORKSPACE_TESTS = workspaceDirectories(ROOT).map((directory) => `${directory}/src/**/*.test.ts`);

/** One tier: a project that inherits this config (and so the `source` condition) and runs only its own files. */
const tier = (name: string, test: Record<string, unknown>) => ({
  extends: true as const,
  test: {
    name,
    ...test,
    // These stop a hung test; they are never a speed requirement (CC-LAND-3). On a host shared by several agents a passing test can
    // take many times its usual time: at load 90 on 12 cores, 5 s cut six unit tests that pass, and 30 s was needed before that.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Once per run: removes the fixture directories of killed runs (syzygy-bpyt.4.10).
    globalSetup: [
      fileURLToPath(new URL('./apps/three-surface-poc/src/test-fixture-sweep.global-setup.testkit.ts', import.meta.url)),
      // Fails the run when its tests leave an entry in the run's temp root (syzygy-3efd.98).
      fileURLToPath(new URL('./vitest.run-tmpdir.global-setup.ts', import.meta.url)),
    ],
  },
});

export default defineConfig({
  // Tests load each workspace package from its source through the `source` export condition (syzygy-bpyt.4.2), never its
  // dist. Vitest runs test files through its server-side resolver, so the condition goes there (a top-level `resolve.conditions`
  // does not reach it); the others are Vite 7's `defaultServerConditions`, which a list given here replaces.
  ssr: { resolve: { conditions: ['source', 'module', 'node', 'development|production'] } },
  test: {
    // Half the cores (syzygy-w90k): several lanes run their suites on one
    // host, and a worker per core oversubscribed it. Vitest takes the bound
    // only here, for every project; a project may set no worker count.
    maxWorkers: '50%',
    setupFiles: [fileURLToPath(new URL('./vitest.setup.ts', import.meta.url)), fileURLToPath(new URL('./vitest.read-census.setup.ts', import.meta.url))],
    projects: [
      tier('unit', {
        include: WORKSPACE_TESTS,
        exclude: [...configDefaults.exclude, `**/*${SYSTEM_TEST_SUFFIX}`, ...lists.integration, ...lists.e2e, ...lists.live],
        // Refuses a process or a socket at the call, so a unit test cannot grow one unnoticed (syzygy-bpyt.4.3).
        setupFiles: [fileURLToPath(new URL('./vitest.unit-guard.setup.ts', import.meta.url))],
      }),
      tier('integration', { include: [...lists.integration] }),
      tier('e2e', { include: [...lists.e2e] }),
      tier('live', { include: [...lists.live] }),
    ],
  },
});
