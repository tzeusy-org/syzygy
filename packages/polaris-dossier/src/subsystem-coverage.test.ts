import { describe, expect, it } from 'vitest';
import { subsystemCoverage } from './subsystem-coverage.js';
import { deriveSubsystemPartition, type SubsystemImports } from './subsystem-partition.js';

// syzygy-fnry.10 with syzygy-3efd.49 (REQ-polaris-generation-034 version 2.101): the coverage rule over a v31 draft's `subsystems` member.
// The partition is the specification's monorepo; every expected kind, path, detail and receipt is a literal written from the scenarios.

const MONOREPO = [
  'package.json', 'README.md', 'guide/intro.rst',
  'libs/core/package.json', 'libs/core/src/index.ts', 'libs/core/examples/demo/package.json',
  'libs/cli/package.json', 'libs/cli/src/main.ts', 'libs/web/package.json', 'libs/web/src/app.ts',
].map((path) => ({ path, mode: '100644' }));
const GRAPH: SubsystemImports = {
  state: 'derived', scanned: 3, edges: [
    { from: 'libs/cli/package.json', to: 'libs/core/package.json' },
    { from: 'libs/web/package.json', to: 'libs/core/package.json' },
    { from: 'libs/web/package.json', to: 'libs/cli/package.json' },
  ],
};
const ADMIT = { isSecretPath: () => false, screenPath: () => undefined };
const ranked = deriveSubsystemPartition(MONOREPO, ADMIT, GRAPH);
const unranked = deriveSubsystemPartition(MONOREPO, ADMIT, { state: 'unknown' });

const block = (id: string, path: string) => ({ id, label: 'inferred', basis: 'source', text: 'Text.', citations: [{ path, startLine: 1, endLine: 1 }] });
const card = (subsystem: string, path: string) => ({ subsystem, summary: block(`${subsystem}-s`, path), responsibilities: [block(`${subsystem}-r1`, path)] });
const defer = (subsystem: unknown) => ({ subsystem, reason: 'deferred-by-budget' });
const draft = (cards: unknown[], deferred: unknown[]) => ({ subsystems: { cards, deferred } });

describe('the subsystem coverage rule (version 2.101)', () => {
  it('passes a draft with one card or one deferral for every subsystem, and counts them', () => {
    const doc = draft([card('subsystem-1', 'README.md'), card('subsystem-3', 'libs/core/src/index.ts'), card('subsystem-2', 'libs/cli/src/main.ts')], [defer('subsystem-4')]);
    expect(subsystemCoverage(doc, ranked)).toEqual({ findings: [], coverage: { subsystems: 4, carded: 3, deferred: 1, uncovered: 0 } });
  });

  it('reports the uncovered, duplicated and unknown subsystems of the scenario, with its receipt', () => {
    const doc = draft([card('subsystem-1', 'README.md'), card('subsystem-3', 'libs/core/src/index.ts')], [defer('subsystem-2'), defer('subsystem-3'), defer('subsystem-9')]);
    expect(subsystemCoverage(doc, unranked)).toEqual({
      findings: [
        { kind: 'subsystem-duplicate', at: '$.subsystems.deferred[1].subsystem', detail: 'subsystem-3 ("libs/core") is already named; give each subsystem one card or one deferral' },
        { kind: 'subsystem-unknown', at: '$.subsystems.deferred[2].subsystem', detail: '"subsystem-9" names no subsystem of the partition' },
        { kind: 'subsystem-uncovered', at: '$.subsystems', detail: 'subsystem-4 ("libs/web") has neither a card nor a deferral' },
      ],
      coverage: { subsystems: 4, carded: 2, deferred: 1, uncovered: 1 },
    });
  });

  it('reads a missing member as naming nothing: every subsystem uncovered', () => {
    const result = subsystemCoverage({}, unranked);
    expect(result.findings.map((f) => f.kind)).toEqual(['subsystem-uncovered', 'subsystem-uncovered', 'subsystem-uncovered', 'subsystem-uncovered']);
    expect(result.coverage).toEqual({ subsystems: 4, carded: 0, deferred: 0, uncovered: 4 });
  });

  it('refuses a deferral more central than a carded subsystem, naming the least central carded one, only where the ranking is derived', () => {
    const doc = draft([card('subsystem-1', 'README.md'), card('subsystem-2', 'libs/cli/src/main.ts'), card('subsystem-4', 'libs/web/src/app.ts')], [defer('subsystem-3')]);
    expect(subsystemCoverage(doc, ranked).findings).toEqual([{ kind: 'subsystem-deferral-order', at: '$.subsystems.deferred',
      detail: 'subsystem-3 ("libs/core") is deferred but more central than the carded subsystem-4 ("libs/web"); card the more central subsystem first' }]);
    expect(subsystemCoverage(doc, unranked).findings).toEqual([]);
  });

  it('reads cards before deferrals: a carded subsystem\'s deferral is a duplicate, raises no order finding and is not counted', () => {
    // core (centrality 2) carded first, then deferred too: one duplicate, no deferral-order finding, receipt summing to 4.
    const doc = draft([card('subsystem-3', 'libs/core/src/index.ts'), card('subsystem-1', 'README.md'), card('subsystem-2', 'libs/cli/src/main.ts')],
      [defer('subsystem-3'), defer('subsystem-4')]);
    expect(subsystemCoverage(doc, ranked)).toEqual({
      findings: [{ kind: 'subsystem-duplicate', at: '$.subsystems.deferred[0].subsystem', detail: 'subsystem-3 ("libs/core") is already named; give each subsystem one card or one deferral' }],
      coverage: { subsystems: 4, carded: 3, deferred: 1, uncovered: 0 },
    });
  });

  it('checks the scope of the first card alone: a duplicate card\'s citations take part in no subsystem rule', () => {
    const doc = draft([card('subsystem-2', 'libs/cli/src/main.ts'), card('subsystem-2', 'libs/core/src/index.ts'), card('subsystem-1', 'README.md'), card('subsystem-3', 'libs/core/src/index.ts')], [defer('subsystem-4')]);
    expect(subsystemCoverage(doc, unranked).findings.map((f) => [f.kind, f.at])).toEqual([['subsystem-duplicate', '$.subsystems.cards[1].subsystem']]);
  });

  it('allows a deferral exactly as central as the least central card', () => {
    // `.` and libs/web both have centrality 0.
    const doc = draft([card('subsystem-3', 'libs/core/src/index.ts'), card('subsystem-2', 'libs/cli/src/main.ts'), card('subsystem-1', 'README.md')], [defer('subsystem-4')]);
    expect(subsystemCoverage(doc, ranked).findings).toEqual([]);
  });

  it('refuses a card citing a file of another subsystem, at that citation', () => {
    const doc = draft([card('subsystem-1', 'README.md'), card('subsystem-2', 'libs/core/src/index.ts'), card('subsystem-3', 'libs/core/examples/demo/package.json')], [defer('subsystem-4')]);
    expect(subsystemCoverage(doc, unranked).findings).toEqual([
      { kind: 'subsystem-card-scope', at: '$.subsystems.cards[1].summary.citations[0]', detail: 'the card of subsystem-2 ("libs/cli") cites a file outside that subsystem' },
      { kind: 'subsystem-card-scope', at: '$.subsystems.cards[1].responsibilities[0].citations[0]', detail: 'the card of subsystem-2 ("libs/cli") cites a file outside that subsystem' },
    ]);
  });

  it('names no draft value that is not a handle', () => {
    const doc = draft([], [defer('not a handle!'), defer(7)]);
    expect(subsystemCoverage(doc, unranked).findings.slice(0, 2).map((f) => f.detail)).toEqual(['named here names no subsystem of the partition', 'named here names no subsystem of the partition']);
  });

  it('decides nothing where the partition is Unknown, and states the receipt Unknown with its why, never null', () => {
    const unknown = deriveSubsystemPartition(null, ADMIT, GRAPH);
    expect(subsystemCoverage(draft([], []), unknown)).toEqual({ findings: [], coverage: 'Unknown (the pinned tree could not be listed)' });
  });
});
