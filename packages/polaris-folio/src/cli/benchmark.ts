// Reproducible Polaris Folio benchmark harness (PFOL-REQ-010).
// Measures structural anchor/quote/layout integrity, 5-mutant kill rate, two-decision branch accuracy,
// optional headless Chromium geometry oracle, and emits JSON + Markdown reports.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleFolio } from '../core/bundle.js';
import type { PinnedSourceFile, PolarisFolioEditionInput } from '../core/edition.js';
import { findNodeOverlaps } from '../core/layout.js';
import { validateEdition } from '../core/validate.js';
import {
  buildSyntheticTwoDecisionFixture,
  verifyBranches,
  type BranchVerificationReport,
} from './branch-verify.js';
import { measureFolioInChromium, type BrowserGeometryMetrics } from './browser-oracle.js';
import { collectReferencedPaths, readPinnedSources, resolveTargetRepository } from './git-pin.js';
import { createEditionTextScreener, type LoadedScreeningPolicy } from './screen.js';

export interface BenchmarkSubjectSpec {
  readonly id: string;
  readonly label: string;
  readonly repoPath?: string;
  readonly commit?: string;
  readonly editionPath?: string;
  /** Optional in-memory subject for hermetic benchmark runs (e.g. built-in synthetic fixture). */
  readonly inline?: {
    readonly edition: PolarisFolioEditionInput;
    readonly sources: Readonly<Record<string, PinnedSourceFile>>;
  };
  /** Optional note describing how the edition was authored (e.g. "fixture", "live-one-shot"). */
  readonly origin?: string;
}

export interface MutantKillOutcome {
  readonly mutant: string;
  readonly expectedCode: string;
  readonly killed: boolean;
  readonly observedCodes: readonly string[];
  readonly secretLeaked?: boolean;
}

export interface SubjectBenchmarkResult {
  readonly id: string;
  readonly label: string;
  readonly language: string;
  readonly commit: string;
  readonly origin: string;
  readonly usedManualCoordinates: boolean;
  readonly scenes: number;
  readonly anchorsChecked: number;
  readonly quotationsChecked: number;
  readonly pinnedFiles: number;
  readonly bundleBytes: number;
  readonly bundleDigest: string;
  readonly layoutNodesTotal: number;
  readonly layoutOverlaps: number;
  readonly branchReport: BranchVerificationReport;
  readonly mutants: readonly MutantKillOutcome[];
  readonly mutantsKilled: number;
  readonly mutantsTotal: number;
  readonly browser?: BrowserGeometryMetrics;
  readonly passed: boolean;
  readonly durationMs: number;
}

export interface SyntheticThreeWayCheck {
  readonly trueStatus: BranchVerificationReport['status'];
  readonly falseCommentTrapStatus: BranchVerificationReport['status'];
  readonly falseCommentTrapCaughtConflation: boolean;
  readonly unknownStatus: BranchVerificationReport['status'];
  readonly passed: boolean;
}

export interface BenchmarkReport {
  readonly schema: 'polaris-folio-benchmark/v1';
  readonly browserEnabled: boolean;
  readonly syntheticTwoDecision: SyntheticThreeWayCheck;
  readonly subjects: readonly SubjectBenchmarkResult[];
  readonly totals: {
    readonly subjectsPassed: number;
    readonly subjectsTotal: number;
    readonly anchorsChecked: number;
    readonly mutantsKilled: number;
    readonly mutantsTotal: number;
    readonly layoutOverlaps: number;
    readonly browserOverlaps: number;
    readonly browserClips: number;
    readonly browserErrors: number;
  };
  readonly passed: boolean;
}

function hasAnyExplicitNodeCoords(edition: PolarisFolioEditionInput): boolean {
  const checkDiag = (diag: unknown): boolean => {
    if (!diag || typeof diag !== 'object') return false;
    const d = diag as { kind?: string; nodes?: { x?: number; y?: number; w?: number; h?: number }[] };
    if (d.kind === 'sequence' || !Array.isArray(d.nodes)) return false;
    return d.nodes.some((n) => typeof n.x === 'number' || typeof n.y === 'number' || typeof n.w === 'number' || typeof n.h === 'number');
  };
  for (const beat of edition.prelude.beats) {
    if (checkDiag(beat.diagram)) return true;
  }
  for (const sc of edition.scenes) {
    if (checkDiag(sc.diagram)) return true;
  }
  if (edition.map && checkDiag({ ...edition.map, kind: 'flow' })) return true;
  return false;
}

/** Strips explicit pixel coordinates from an edition so auto-layout can be benchmarked cleanly. */
export function stripDiagramCoordinates(edition: PolarisFolioEditionInput): PolarisFolioEditionInput {
  const clone = structuredClone(edition) as unknown as Record<string, unknown>;
  const stripGraph = (diag: unknown): void => {
    if (!diag || typeof diag !== 'object') return;
    const d = diag as Record<string, unknown>;
    if (d['kind'] === 'sequence') return;
    delete d['viewBox'];
    if (Array.isArray(d['nodes'])) {
      for (const n of d['nodes'] as Record<string, unknown>[]) {
        delete n['x'];
        delete n['y'];
        delete n['w'];
        delete n['h'];
      }
    }
    if (Array.isArray(d['edges'])) {
      for (const e of d['edges'] as Record<string, unknown>[]) {
        delete e['curve'];
      }
    }
  };
  const prelude = clone['prelude'] as { beats?: { diagram?: unknown }[] } | undefined;
  for (const b of prelude?.beats ?? []) stripGraph(b.diagram);
  const scenes = clone['scenes'] as { diagram?: unknown }[] | undefined;
  for (const s of scenes ?? []) stripGraph(s.diagram);
  if (clone['map']) stripGraph(clone['map']);
  return clone as unknown as PolarisFolioEditionInput;
}

const SYNTHETIC_AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';

function runFiveMutants(
  edition: PolarisFolioEditionInput,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  policy: LoadedScreeningPolicy,
): readonly MutantKillOutcome[] {
  const screenText = createEditionTextScreener(policy);
  const outcomes: MutantKillOutcome[] = [];

  // Mutant 1: out-of-bounds line anchor
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.anchor as { lines: readonly [number, number] }).lines = [1, 999999];
    const r = validateEdition(m, sources, { screenText });
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'out-of-bounds-anchor',
      expectedCode: 'anchor-out-of-bounds',
      killed: !r.ok && codes.includes('anchor-out-of-bounds'),
      observedCodes: codes,
    });
  }

  // Mutant 2: dangling node ref in graph diagram (or prelude beat diagram)
  {
    const m = structuredClone(edition);
    let injected = false;
    for (const sc of m.scenes) {
      if (sc.diagram && sc.diagram.kind !== 'sequence') {
        (sc.diagram.edges as { id?: string; from: string; to: string }[]).push({
          id: '__mutant_edge__',
          from: sc.diagram.nodes[0]!.id,
          to: '__mutant_ghost_node__',
        });
        injected = true;
        break;
      }
    }
    if (!injected) {
      for (const b of m.prelude.beats) {
        if (b.diagram && b.diagram.kind !== 'sequence') {
          (b.diagram.edges as { id?: string; from: string; to: string }[]).push({
            id: '__mutant_edge__',
            from: b.diagram.nodes[0]!.id,
            to: '__mutant_ghost_node__',
          });
          injected = true;
          break;
        }
      }
    }
    const r = validateEdition(m, sources, { screenText });
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'dangling-node-ref',
      expectedCode: 'dangling-node-ref',
      killed: injected && !r.ok && codes.includes('dangling-node-ref'),
      observedCodes: codes,
    });
  }

  // Mutant 3: quotation mismatch
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.anchor as { quote?: string }).quote = '__MUTANT_FABRICATED_QUOTATION_XYZ__';
    const r = validateEdition(m, sources, { screenText });
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'quotation-mismatch',
      expectedCode: 'quotation-mismatch',
      killed: !r.ok && codes.includes('quotation-mismatch'),
      observedCodes: codes,
    });
  }

  // Mutant 4: planted secret in prose (must be refused AND secret text must NOT appear in diagnostics)
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.prose as string[])[0] = `Synthetic key ${SYNTHETIC_AWS_KEY} leaked into prose.`;
    const r = validateEdition(m, sources, { screenText });
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    const leaked = !r.ok && JSON.stringify(r.diagnostics).includes(SYNTHETIC_AWS_KEY);
    outcomes.push({
      mutant: 'planted-secret-prose',
      expectedCode: 'secret-detected',
      killed: !r.ok && codes.includes('secret-detected') && !leaked,
      observedCodes: codes,
      secretLeaked: leaked,
    });
  }

  // Mutant 5: citing a SEC-5 redacted line
  {
    const m = structuredClone(edition);
    const targetFile = m.scenes[0]!.anchor.file;
    const orig = sources[targetFile]!;
    const mutatedSources: Record<string, PinnedSourceFile> = {
      ...sources,
      [targetFile]: {
        ...orig,
        redactedLines: [...new Set([...orig.redactedLines, m.scenes[0]!.anchor.lines[0]])],
      },
    };
    const r = validateEdition(m, mutatedSources, { screenText });
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'redacted-line-citation',
      expectedCode: 'redacted-line-citation',
      killed: !r.ok && codes.includes('redacted-line-citation'),
      observedCodes: codes,
    });
  }

  return outcomes;
}

export async function runBenchmark(
  subjects: readonly BenchmarkSubjectSpec[],
  policy: LoadedScreeningPolicy,
  options: { readonly browser?: boolean; readonly stripCoordinates?: boolean } = {},
): Promise<BenchmarkReport> {
  // Always run the built-in synthetic 3-way two-decision check (PFOL-REQ-009).
  const synth = buildSyntheticTwoDecisionFixture();
  const trueRep = verifyBranches(synth.trueEdition, synth.sources);
  const falseRep = verifyBranches(synth.falseCommentTrapEdition, synth.sources);
  const unknownRep = verifyBranches(synth.unknownEdition, synth.sources);
  const syntheticTwoDecision: SyntheticThreeWayCheck = {
    trueStatus: trueRep.status,
    falseCommentTrapStatus: falseRep.status,
    falseCommentTrapCaughtConflation: falseRep.defects.some((d) => d.code === 'comment-gate-conflation'),
    unknownStatus: unknownRep.status,
    passed:
      trueRep.status === 'pass'
      && falseRep.status === 'fail'
      && falseRep.defects.some((d) => d.code === 'comment-gate-conflation')
      && unknownRep.status === 'unknown',
  };

  const results: SubjectBenchmarkResult[] = [];
  const screenText = createEditionTextScreener(policy);

  for (const spec of subjects) {
    const t0 = Date.now();
    let edition: PolarisFolioEditionInput;
    let sources: Readonly<Record<string, PinnedSourceFile>>;
    let commit: string;

    if (spec.inline !== undefined) {
      edition = spec.inline.edition;
      sources = spec.inline.sources;
      commit = edition.subject.commit;
    } else if (spec.repoPath !== undefined && spec.editionPath !== undefined) {
      const resolved = await resolveTargetRepository(spec.repoPath, {
        ...(spec.commit !== undefined ? { commit: spec.commit } : {}),
      });
      try {
        let raw: PolarisFolioEditionInput;
        try {
          raw = JSON.parse(readFileSync(spec.editionPath, 'utf8')) as PolarisFolioEditionInput;
        } catch (err) {
          throw new Error(
            `Invalid JSON syntax in benchmark edition ${spec.editionPath}${err instanceof SyntaxError ? '' : `: ${String(err)}`}`,
          );
        }
        const needed = collectReferencedPaths(raw);
        const snap = await readPinnedSources(resolved.repoDir, resolved.commit, policy, {
          onlyPaths: needed,
          ...(resolved.tag !== undefined ? { tag: resolved.tag } : {}),
        });
        edition = raw;
        sources = snap.sources;
        commit = resolved.commit;
      } finally {
        resolved.cleanup();
      }
    } else {
      throw new Error(`Benchmark subject ${spec.id} requires either inline or (repoPath + editionPath)`);
    }

    if (options.stripCoordinates) {
      edition = stripDiagramCoordinates(edition);
    }
    const usedManualCoordinates = hasAnyExplicitNodeCoords(edition);

    const bundled = bundleFolio(edition, sources, { screenText });
    if (!bundled.ok) {
      throw new Error(
        `Benchmark baseline subject ${spec.id} failed validation: ${JSON.stringify(bundled.diagnostics)}`,
      );
    }

    // Count layout nodes & overlaps across all auto-laid-out graph diagrams and module map.
    let layoutNodesTotal = 0;
    let layoutOverlaps = 0;
    const countGraph = (d: unknown): void => {
      if (!d || typeof d !== 'object') return;
      const g = d as { kind?: string; nodes?: { id: string; x: number; y: number; w: number; h: number }[] };
      if (g.kind === 'sequence' || !Array.isArray(g.nodes)) return;
      layoutNodesTotal += g.nodes.length;
      layoutOverlaps += findNodeOverlaps(g.nodes, 1).length;
    };
    for (const b of bundled.edition.prelude.beats) countGraph(b.diagram);
    for (const s of bundled.edition.scenes) countGraph(s.diagram);
    if (bundled.edition.map) countGraph({ ...bundled.edition.map, kind: 'flow' });

    const branchReport = verifyBranches(edition, sources);
    const mutants = runFiveMutants(edition, sources, policy);
    const mutantsKilled = mutants.filter((m) => m.killed).length;

    let browserMetrics: BrowserGeometryMetrics | undefined;
    if (options.browser) {
      const dir = mkdtempSync(join(tmpdir(), `polaris-bench-${spec.id}-`));
      try {
        for (const [name, content] of Object.entries(bundled.files)) {
          writeFileSync(join(dir, name), content, 'utf8');
        }
        browserMetrics = await measureFolioInChromium(dir);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    const bundleBytes = Object.values(bundled.manifest.files).reduce((sum, f) => sum + f.bytes, 0);
    const passed =
      layoutOverlaps === 0
      && branchReport.status !== 'fail'
      && mutantsKilled === mutants.length
      && (browserMetrics === undefined || browserMetrics.passed);

    results.push({
      id: spec.id,
      label: spec.label,
      language: edition.subject.language,
      commit,
      origin: spec.origin ?? 'fixture',
      usedManualCoordinates,
      scenes: bundled.manifest.stats.scenes,
      anchorsChecked: bundled.manifest.stats.anchorsChecked,
      quotationsChecked: bundled.manifest.stats.quotationsChecked,
      pinnedFiles: bundled.manifest.stats.pinnedFiles,
      bundleBytes,
      bundleDigest: bundled.manifest.bundleDigest,
      layoutNodesTotal,
      layoutOverlaps,
      branchReport,
      mutants,
      mutantsKilled,
      mutantsTotal: mutants.length,
      ...(browserMetrics !== undefined ? { browser: browserMetrics } : {}),
      passed,
      durationMs: Date.now() - t0,
    });
  }

  const totals = {
    subjectsPassed: results.filter((r) => r.passed).length,
    subjectsTotal: results.length,
    anchorsChecked: results.reduce((s, r) => s + r.anchorsChecked, 0),
    mutantsKilled: results.reduce((s, r) => s + r.mutantsKilled, 0),
    mutantsTotal: results.reduce((s, r) => s + r.mutantsTotal, 0),
    layoutOverlaps: results.reduce((s, r) => s + r.layoutOverlaps, 0),
    browserOverlaps: results.reduce((s, r) => s + (r.browser?.svgOverlaps ?? 0), 0),
    browserClips: results.reduce((s, r) => s + (r.browser?.svgTextClips ?? 0), 0),
    browserErrors: results.reduce(
      (s, r) => s + (r.browser ? r.browser.consoleErrors.length + r.browser.pageErrors.length + r.browser.externalRequests.length : 0),
      0,
    ),
  };

  return {
    schema: 'polaris-folio-benchmark/v1',
    browserEnabled: Boolean(options.browser),
    syntheticTwoDecision,
    subjects: results,
    totals,
    passed: syntheticTwoDecision.passed && totals.subjectsPassed === totals.subjectsTotal,
  };
}

export function renderBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [
    '# Polaris Folio Benchmark Report',
    '',
    `- **Overall verdict:** ${report.passed ? 'PASS' : 'FAIL'} (${report.totals.subjectsPassed}/${report.totals.subjectsTotal} subjects, ${report.totals.mutantsKilled}/${report.totals.mutantsTotal} mutants killed)`,
    `- **Browser geometry oracle:** ${report.browserEnabled ? 'enabled (headless Chromium offline)' : 'disabled (static layout only)'}`,
    `- **Synthetic two-decision 3-way check (\`syzygy-3c97\`):** ${report.syntheticTwoDecision.passed ? 'PASS' : 'FAIL'} (true=\`${report.syntheticTwoDecision.trueStatus}\`, false-comment-trap=\`${report.syntheticTwoDecision.falseCommentTrapStatus}\` [conflation caught: ${report.syntheticTwoDecision.falseCommentTrapCaughtConflation}], unknown=\`${report.syntheticTwoDecision.unknownStatus}\`)`,
    '',
    '| Subject | Lang | Origin | Manual Coords | Scenes | Anchors | Mutants | Layout Overlaps | Branch Check | Browser Oracle | Bundle KB |',
    '|---|---|---|---|---:|---:|---:|---:|---|---|---:|',
  ];

  for (const s of report.subjects) {
    const br = s.browser
      ? `${s.browser.passed ? 'PASS' : 'FAIL'} (ov=${s.browser.svgOverlaps}, clip=${s.browser.svgTextClips}, err=${s.browser.consoleErrors.length + s.browser.pageErrors.length}, ext=${s.browser.externalRequests.length})`
      : 'n/a';
    lines.push(
      `| ${s.label} (\`${s.commit.slice(0, 7)}\`) | ${s.language} | ${s.origin} | ${s.usedManualCoordinates ? 'yes' : 'no'} | ${s.scenes} | ${s.anchorsChecked} | ${s.mutantsKilled}/${s.mutantsTotal} | ${s.layoutOverlaps} | ${s.branchReport.status} | ${br} | ${(s.bundleBytes / 1024).toFixed(1)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
