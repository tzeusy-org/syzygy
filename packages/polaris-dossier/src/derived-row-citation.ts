import type { ChangelogTimeline } from './changelog-timeline.js';
import type { CheckFinding } from './check-model.js';
import type { RoughEdges } from './rough-edges.js';
import type { TestNames } from './test-names.js';

/** Derived-row citation verification (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.48).
 *
 * A citation object may carry an optional `derivedRow` naming a listed row of a Syzygy derived table:
 * - `_test-name-<n>` -> `testNames.names`
 * - `_marker-<n>` -> `roughEdges.markers`
 * - `_release-<n>` -> `changelogTimeline.timelines[*].listed`
 * - `_rationale-<n>` -> `changelogTimeline.rationaleCards`
 *
 * `check` verifies that the referenced table is in state `derived`, that the row ID exists among its listed rows,
 * and that the citation's `path`, `startLine`, and `endLine` match the row's exact verified `path` and `line`. */

export const DERIVED_ROW_ID_PATTERN = /^_(test-name|marker|release|rationale)-([1-9][0-9]*)$/u;

export type DerivedRowKind = 'test-name' | 'marker' | 'release' | 'rationale';

export function derivedRowKindOf(id: string): DerivedRowKind | undefined {
  const match = DERIVED_ROW_ID_PATTERN.exec(id);
  return match === null ? undefined : (match[1] as DerivedRowKind);
}

export interface DerivedRowCitationLike {
  readonly at: string;
  readonly value: Readonly<Record<string, unknown>>;
}

export interface DerivedRowTables {
  readonly testNames?: TestNames;
  readonly roughEdges?: RoughEdges;
  readonly changelogTimeline?: ChangelogTimeline;
}

/** Return which derived tables are referenced by `derivedRow` fields across the draft's citations. */
export function neededDerivedRowTables(citations: readonly DerivedRowCitationLike[]): {
  readonly testNames: boolean;
  readonly roughEdges: boolean;
  readonly changelogTimeline: boolean;
} {
  let testNames = false;
  let roughEdges = false;
  let changelogTimeline = false;
  for (const { value } of citations) {
    if (!Object.hasOwn(value, 'derivedRow')) continue;
    const row = value['derivedRow'];
    if (typeof row !== 'string') continue;
    const kind = derivedRowKindOf(row);
    if (kind === 'test-name') testNames = true;
    else if (kind === 'marker') roughEdges = true;
    else if (kind === 'release' || kind === 'rationale') changelogTimeline = true;
  }
  return { testNames, roughEdges, changelogTimeline };
}

interface VerifiedRowLocation {
  readonly path: string;
  readonly line: number;
}

function indexDerivedRows(tables: DerivedRowTables): {
  readonly testNames: ReadonlyMap<string, VerifiedRowLocation> | null;
  readonly roughEdges: ReadonlyMap<string, VerifiedRowLocation> | null;
  readonly changelogTimeline: ReadonlyMap<string, VerifiedRowLocation> | null;
} {
  let testNames: Map<string, VerifiedRowLocation> | null = null;
  if (tables.testNames?.state === 'derived') {
    testNames = new Map();
    for (const row of tables.testNames.names) testNames.set(row.id, { path: row.path, line: row.line });
  }
  let roughEdges: Map<string, VerifiedRowLocation> | null = null;
  if (tables.roughEdges?.state === 'derived') {
    roughEdges = new Map();
    for (const row of tables.roughEdges.markers) roughEdges.set(row.id, { path: row.path, line: row.line });
  }
  let changelogTimeline: Map<string, VerifiedRowLocation> | null = null;
  if (tables.changelogTimeline?.state === 'derived') {
    changelogTimeline = new Map();
    for (const file of tables.changelogTimeline.timelines) {
      for (const entry of file.listed) changelogTimeline.set(entry.id, { path: file.path, line: entry.line });
    }
    for (const card of tables.changelogTimeline.rationaleCards ?? []) {
      changelogTimeline.set(card.id, { path: card.path, line: card.line });
    }
  }
  return { testNames, roughEdges, changelogTimeline };
}

/** Verify every citation carrying `derivedRow` against the derived tables. Pure. */
export function derivedRowCitationFindings(
  citations: readonly DerivedRowCitationLike[],
  tables: DerivedRowTables,
): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const indexed = indexDerivedRows(tables);

  for (const { at, value } of citations) {
    if (!Object.hasOwn(value, 'derivedRow')) continue;
    const rawId = value['derivedRow'];
    const citationId = typeof value['id'] === 'string' ? value['id'] : undefined;
    const about = citationId === undefined ? {} : { citationId };

    if (typeof rawId !== 'string' || !DERIVED_ROW_ID_PATTERN.test(rawId)) {
      findings.push({
        kind: 'derived-row-citation',
        at: `${at}.derivedRow`,
        ...about,
        detail: 'derivedRow must name a listed derived row of the form _test-name-<n>, _marker-<n>, _release-<n>, or _rationale-<n>',
      });
      continue;
    }

    const kind = derivedRowKindOf(rawId)!;
    const map = kind === 'test-name' ? indexed.testNames : kind === 'marker' ? indexed.roughEdges : indexed.changelogTimeline;
    const tableName = kind === 'test-name' ? 'testNames' : kind === 'marker' ? 'roughEdges' : 'changelogTimeline';

    if (map === null) {
      findings.push({
        kind: 'derived-row-citation',
        at: `${at}.derivedRow`,
        ...about,
        detail: `derived table ${tableName} is Unknown at this check, so derived row ${rawId} cannot be verified`,
      });
      continue;
    }

    const target = map.get(rawId);
    if (target === undefined) {
      findings.push({
        kind: 'derived-row-citation',
        at: `${at}.derivedRow`,
        ...about,
        detail: `derived row ${rawId} does not exist among the listed rows of ${tableName}`,
      });
      continue;
    }

    const citedPath = value['path'];
    const startLine = value['startLine'];
    const endLine = value['endLine'];
    if (citedPath !== target.path || startLine !== target.line || endLine !== target.line) {
      findings.push({
        kind: 'derived-row-citation',
        at,
        ...about,
        detail: `derived row ${rawId} resolves to ${target.path} line ${target.line}, which does not match this citation's path or line range`,
      });
    }
  }

  return findings;
}
