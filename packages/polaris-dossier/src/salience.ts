import type { LocalDerivedFact, LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { SALIENCE_RANK, TOP_LEVEL_UNIT } from './derive-rules.js';
import type { TestNames } from './test-names.js';

/**
 * The salience ranking (REQ-polaris-generation-034 version 2.80, syzygy-5dhm.77, pursuit move R19 slice 1): each top-level unit of the
 * derived structure the render holds, scored by rule `salience-rank` version 1 over three signals Syzygy computes from the pinned tree alone,
 * and ranked by that score. Pure: no blob read, no model call, no egress. Its inputs are what the render already holds: the derived
 * structure (rule `top-level-unit`'s file count per unit, read from paths alone), the `importFacts` member of the rendered revision's check
 * record (the screened, admitted import statements check read), and the render's own `testNames` member (the screened, admitted test files
 * it read).
 *
 * Signals, per unit U:
 * - inbound: how many other top-level units hold a file with an import fact of outcome `edge` whose target unit lies under U. An import
 *   fact names its units by the raw path of their `package.json`; the top-level unit of that path is its first segment, and a fact whose
 *   source or target `package.json` is at the root names no top-level unit and counts nowhere, as does a fact between two packages under
 *   one top-level unit. The import rules read TypeScript files alone, so the term is `partial` wherever they scanned a file, and `unknown`
 *   where they scanned none or the record holds no usable member.
 * - files: the file count rule `top-level-unit` gives U.
 * - tests: how many test names the test-name recognizers read and kept in files under U, listed or not.
 *
 * Each signal is a term whose state is `complete`, `partial` (its counts are floors: something it would count was not read or not listed)
 * or `unknown` (its input is not established at this render: every unit's value is null, and the term adds nothing to any score). The
 * score is `SALIENCE_FORMULA`; a null value adds nothing. Ties go to the higher inbound count, then the larger file count, then the unit's
 * name in code-unit order, so the order is total and the same inputs give the same bytes.
 */

export const SALIENCE_FORMAT = 'polaris-dossier-salience/1';

/** The formula's words, rendered with the table and stored on the member, so a reader can recompute every score. */
export const SALIENCE_FORMULA = `score = ${SALIENCE_RANK.weights.inbound} × inbound + ${SALIENCE_RANK.weights.files} × bits(files) + ${SALIENCE_RANK.weights.tests} × bits(tests), `
  + 'where bits(n) is the number of binary digits of n and bits(0) is 0; a term that is Unknown adds nothing';
/** The tie-break's words, rendered beside the formula. */
export const SALIENCE_TIE_BREAK = 'ties go to the higher inbound count, then the larger file count, then the unit name in code-unit order';

export type SalienceTermState = 'complete' | 'partial' | 'unknown';

export interface SalienceUnit {
  readonly rank: number;
  readonly unit: string;
  readonly score: number;
  readonly inbound: number | null;
  readonly files: number | null;
  readonly tests: number | null;
}

export type Salience =
  | {
    readonly format: typeof SALIENCE_FORMAT;
    readonly state: 'derived';
    readonly rule: { readonly rule: string; readonly ruleVersion: number };
    readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
    readonly label: 'inferred';
    readonly formula: string;
    readonly tieBreak: string;
    readonly weights: { readonly inbound: number; readonly files: number; readonly tests: number };
    readonly terms: {
      readonly inbound: { readonly state: SalienceTermState; readonly importFactsSha256: string | null };
      readonly files: { readonly state: SalienceTermState };
      readonly tests: { readonly state: SalienceTermState };
    };
    readonly units: readonly SalienceUnit[];
    readonly unitsNotListed: number;
  }
  | { readonly format: typeof SALIENCE_FORMAT; readonly state: 'unknown'; readonly why: string };

/** The import facts as the ranking reads them: each fact's outcome and its two units, how many candidate files the import rules scanned,
 * and the SHA-256 of the member's bytes; or Unknown. */
export type SalienceImports =
  | { readonly state: 'derived'; readonly facts: readonly { readonly outcome: string; readonly from: string | null; readonly to: string | null }[]; readonly scanned: number; readonly sha256: string }
  | { readonly state: 'unknown' };

/** The derived structure as the ranking reads it: a render's `LocalDerivedStructure`, or the facts check derives itself (version 2.84). */
export type SalienceStructure =
  | { readonly state: 'derived'; readonly facts: readonly Pick<LocalDerivedFact, 'fact' | 'path' | 'count' | 'epistemic'>[]; readonly unitsNotListed: number }
  | Exclude<LocalDerivedStructure, { readonly state: 'derived' }>;

export interface SalienceInputs {
  readonly structure: SalienceStructure;
  readonly imports: SalienceImports;
  readonly testNames: TestNames;
}

/** The number of binary digits of a non-negative integer, 0 for 0. */
export const bits = (n: number): number => (n <= 0 ? 0 : n.toString(2).length);

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** The top-level unit of a repository path: its first segment, or null for a path at the root. */
const topOf = (path: string): string | null => { const slash = path.indexOf('/'); return slash < 0 ? null : path.slice(0, slash); };

export const salienceUnknown = (why: string): Salience => ({ format: SALIENCE_FORMAT, state: 'unknown', why });

export function deriveSalience({ structure, imports, testNames }: SalienceInputs): Salience {
  if (structure.state !== 'derived') return salienceUnknown(`the derived structure is ${structure.state} at this render`);
  const unitFacts = structure.facts.filter((fact) => fact.fact === 'top-level-unit');
  const names = unitFacts.map((fact) => fact.path);

  // Files: the count rule `top-level-unit` gives, where its fact is Observed.
  const files = new Map(unitFacts.map((fact) => [fact.path, fact.epistemic === 'observed' && fact.count !== null ? fact.count : null] as const));
  const known = [...files.values()].filter((count) => count !== null).length;
  const filesState: SalienceTermState = known === 0 ? 'unknown' : known === unitFacts.length ? 'complete' : 'partial';

  // Inbound: distinct other top-level units with an `edge` fact into the unit.
  // The import rules read TypeScript files alone and name no coverage over the tree's other files, so a count is always a floor; where they
  // scanned no file, no import was read and the term is Unknown, never 0.
  let inbound: Map<string, number> | null = null;
  const importsRead = imports.state === 'derived' && imports.scanned > 0;
  if (importsRead) {
    const sources = new Map<string, Set<string>>();
    for (const fact of imports.facts) {
      if (fact.outcome !== 'edge' || fact.from === null || fact.to === null) continue;
      const from = topOf(fact.from), to = topOf(fact.to);
      if (from === null || to === null || from === to) continue;
      sources.set(to, (sources.get(to) ?? new Set()).add(from));
    }
    inbound = new Map(names.map((unit) => [unit, sources.get(unit)?.size ?? 0]));
  }
  const inboundState: SalienceTermState = importsRead ? 'partial' : 'unknown';

  // Tests: every name the recognizers read under the unit, listed or not.
  let tests: Map<string, number> | null = null;
  let testsState: SalienceTermState = 'unknown';
  if (testNames.state === 'derived') {
    const rows = new Map(testNames.units.filter((row) => row.unit !== null).map((row) => [row.unit!, row.names]));
    tests = new Map(names.map((unit) => [unit, rows.get(unit) ?? 0]));
    const unread = testNames.recognizers.some((r) => r.unknown > 0 || r.secretPathsLeftOut > 0 || r.valuesLeftOut > 0);
    testsState = unread || testNames.unitsNotListed > 0 ? 'partial' : 'complete';
  }

  const { weights } = SALIENCE_RANK;
  const scored = names.map((unit) => {
    const i = inbound?.get(unit) ?? null, f = files.get(unit) ?? null, t = tests?.get(unit) ?? null;
    return { unit, inbound: i, files: f, tests: t, score: weights.inbound * (i ?? 0) + weights.files * bits(f ?? 0) + weights.tests * bits(t ?? 0) };
  });
  scored.sort((a, b) => b.score - a.score || (b.inbound ?? -1) - (a.inbound ?? -1) || (b.files ?? -1) - (a.files ?? -1) || byCodeUnit(a.unit, b.unit));

  return {
    format: SALIENCE_FORMAT, state: 'derived',
    rule: { rule: SALIENCE_RANK.id, ruleVersion: SALIENCE_RANK.version },
    unitRule: { rule: TOP_LEVEL_UNIT.id, ruleVersion: TOP_LEVEL_UNIT.version },
    label: 'inferred', formula: SALIENCE_FORMULA, tieBreak: SALIENCE_TIE_BREAK,
    weights: { inbound: weights.inbound, files: weights.files, tests: weights.tests },
    terms: {
      inbound: { state: inboundState, importFactsSha256: importsRead && imports.state === 'derived' ? imports.sha256 : null },
      files: { state: filesState },
      tests: { state: testsState },
    },
    units: scored.map((row, index) => ({ rank: index + 1, unit: row.unit, score: row.score, inbound: row.inbound, files: row.files, tests: row.tests })),
    unitsNotListed: structure.unitsNotListed,
  };
}
