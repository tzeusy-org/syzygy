// Reproducible Polaris Folio benchmark harness (PFOL-REQ-010).
// Measures structural anchor/quote/layout integrity, 5 injected validator defects, two-decision branch accuracy,
// optional headless Chromium geometry oracle, and emits JSON + Markdown reports.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleFolio, stripEditionGeometry } from '../core/bundle.js';
import type { LayoutedDiagramEdge, LayoutedDiagramNode, PinnedSourceFile, PolarisFolioEditionInput } from '../core/edition.js';
import { findEdgeNodeCollisions, findNodeOverlaps } from '../core/layout.js';
import { validateEdition } from '../core/validate.js';
import {
  buildSyntheticTwoDecisionFixture,
  summarizeBranchReport,
  verifyBranches,
  type BranchVerificationReport,
} from './branch-verify.js';
import { buildCanonicalDisclosure, extractSavedProvenance } from './author.js';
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
  readonly applicable: boolean;
  readonly killed: boolean;
  readonly observedCodes: readonly string[];
  readonly secretLeaked?: boolean;
}

export interface SubjectBenchmarkResult {
  readonly id: string;
  readonly label: string;
  readonly language: string;
  readonly commit: string;
  readonly commitProvenance: 'git-resolved' | 'synthetic-fixture';
  readonly origin: string;
  readonly scenes: number;
  readonly anchorsChecked: number;
  readonly quotationsChecked: number;
  readonly pinnedFiles: number;
  readonly bundleBytes: number;
  readonly bundleDigest: string;
  readonly layoutNodesTotal: number;
  readonly layoutOverlaps: number;
  readonly layoutEdgeCollisions: number;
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
    readonly layoutEdgeCollisions: number;
    readonly browserOverlaps: number | null;
    readonly browserClips: number | null;
    readonly browserErrors: number | null;
  };
  readonly passed: boolean;
}

/** Strips generated diagram coordinates from an edition so saved editions remain coordinate-free. */
export function stripDiagramCoordinates(edition: PolarisFolioEditionInput): PolarisFolioEditionInput {
  return stripEditionGeometry(edition);
}

const SYNTHETIC_AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';

function runFiveMutants(
  edition: PolarisFolioEditionInput,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  policy: LoadedScreeningPolicy,
  expectedCommit: string,
  expectedTags?: readonly string[],
): readonly MutantKillOutcome[] {
  const screenText = createEditionTextScreener(policy);
  const valOpts = {
    screenText,
    expectedCommit,
    ...(expectedTags !== undefined ? { expectedTags } : {}),
  };
  const outcomes: MutantKillOutcome[] = [];

  // Injected defect 1: out-of-bounds line anchor
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.anchor as { lines: readonly [number, number] }).lines = [1, 999999];
    const r = validateEdition(m, sources, valOpts);
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'out-of-bounds-anchor',
      expectedCode: 'anchor-out-of-bounds',
      applicable: true,
      killed: !r.ok && codes.includes('anchor-out-of-bounds'),
      observedCodes: codes,
    });
  }

  // Injected defect 2: dangling node/participant ref in graph diagram, sequence diagram, prelude beat, or map
  {
    const m = structuredClone(edition);
    let injected = false;
    const tryInjectDiagram = (d: unknown): boolean => {
      if (!d || typeof d !== 'object') return false;
      const diag = d as Record<string, unknown>;
      if (diag['kind'] === 'sequence') {
        const participants = diag['participants'] as { id: string }[] | undefined;
        const messages = diag['messages'] as { id: string; from: string; to: string; label: string }[] | undefined;
        if (Array.isArray(participants) && participants.length > 0 && Array.isArray(messages)) {
          messages.push({
            id: '__mutant_msg__',
            from: participants[0]!.id,
            to: '__mutant_ghost_participant__',
            label: 'injected',
          });
          return true;
        }
        return false;
      }
      const nodes = diag['nodes'] as { id: string }[] | undefined;
      const edges = diag['edges'] as { id?: string; from: string; to: string }[] | undefined;
      if (Array.isArray(nodes) && nodes.length > 0 && Array.isArray(edges)) {
        edges.push({
          id: '__mutant_edge__',
          from: nodes[0]!.id,
          to: '__mutant_ghost_node__',
        });
        return true;
      }
      return false;
    };

    for (const sc of m.scenes) {
      if (tryInjectDiagram(sc.diagram)) {
        injected = true;
        break;
      }
    }
    if (!injected) {
      for (const b of m.prelude.beats) {
        if (tryInjectDiagram(b.diagram)) {
          injected = true;
          break;
        }
      }
    }
    if (!injected && m.map) {
      injected = tryInjectDiagram(m.map);
    }

    if (!injected) {
      outcomes.push({
        mutant: 'dangling-node-ref',
        expectedCode: 'dangling-node-ref',
        applicable: false,
        killed: false,
        observedCodes: [],
      });
    } else {
      const r = validateEdition(m, sources, valOpts);
      const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
      outcomes.push({
        mutant: 'dangling-node-ref',
        expectedCode: 'dangling-node-ref',
        applicable: true,
        killed: !r.ok && codes.includes('dangling-node-ref'),
        observedCodes: codes,
      });
    }
  }

  // Injected defect 3: quotation mismatch
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.anchor as { quote?: string }).quote = '__MUTANT_FABRICATED_QUOTATION_XYZ__';
    const r = validateEdition(m, sources, valOpts);
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'quotation-mismatch',
      expectedCode: 'quotation-mismatch',
      applicable: true,
      killed: !r.ok && codes.includes('quotation-mismatch'),
      observedCodes: codes,
    });
  }

  // Injected defect 4: planted secret in prose (must be refused AND secret text must NOT appear in diagnostics)
  {
    const m = structuredClone(edition);
    (m.scenes[0]!.prose as string[])[0] = `Synthetic key ${SYNTHETIC_AWS_KEY} leaked into prose.`;
    const r = validateEdition(m, sources, valOpts);
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    const leaked = !r.ok && JSON.stringify(r.diagnostics).includes(SYNTHETIC_AWS_KEY);
    outcomes.push({
      mutant: 'planted-secret-prose',
      expectedCode: 'secret-detected',
      applicable: true,
      killed: !r.ok && codes.includes('secret-detected') && !leaked,
      observedCodes: codes,
      secretLeaked: leaked,
    });
  }

  // Injected defect 5: citing a SEC-5 redacted line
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
    const r = validateEdition(m, mutatedSources, valOpts);
    const codes = r.ok ? [] : [...new Set(r.diagnostics.map((d) => d.code))];
    outcomes.push({
      mutant: 'redacted-line-citation',
      expectedCode: 'redacted-line-citation',
      applicable: true,
      killed: !r.ok && codes.includes('redacted-line-citation'),
      observedCodes: codes,
    });
  }

  return outcomes;
}

export async function runBenchmark(
  subjects: readonly BenchmarkSubjectSpec[],
  policy: LoadedScreeningPolicy,
  options: { readonly browser?: boolean; readonly signal?: AbortSignal } = {},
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
    let rawEdition: unknown;
    let sources: Readonly<Record<string, PinnedSourceFile>>;
    let commit: string;
    let commitProvenance: 'git-resolved' | 'synthetic-fixture';
    let expectedTags: readonly string[] | undefined;
    let snapWithheldCount = 0;
    let snapRedactedCount = 0;

    if (spec.inline !== undefined) {
      rawEdition = spec.inline.edition;
      sources = spec.inline.sources;
      const subj = (rawEdition as { subject?: { commit?: unknown } } | null)?.subject;
      commit = typeof subj?.commit === 'string' ? subj.commit : '';
      commitProvenance = 'synthetic-fixture';
      snapRedactedCount = Object.values(sources).filter((s) => s.redactedLines.length > 0).length;
    } else if (spec.repoPath !== undefined && spec.editionPath !== undefined) {
      const resolved = await resolveTargetRepository(spec.repoPath, {
        ...(spec.commit !== undefined ? { commit: spec.commit } : {}),
        ...(options.signal !== undefined ? { signal: options.signal } : {}),
      });
      try {
        let rawText: string;
        try {
          rawText = readFileSync(spec.editionPath, 'utf8');
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') {
            throw new Error(`Benchmark edition not found: ${spec.editionPath}`);
          }
          throw new Error(`Cannot read benchmark edition ${spec.editionPath} (${code ?? 'I/O error'})`);
        }
        try {
          rawEdition = JSON.parse(rawText);
        } catch {
          throw new Error(`Invalid JSON syntax in benchmark edition ${spec.editionPath}`);
        }
        const needed = collectReferencedPaths(rawEdition);
        const snap = await readPinnedSources(resolved.repoDir, resolved.commit, policy, {
          onlyPaths: needed,
          ...(resolved.tag !== undefined ? { tag: resolved.tag } : {}),
          ...(options.signal !== undefined ? { signal: options.signal } : {}),
        });
        sources = snap.sources;
        commit = resolved.commit;
        commitProvenance = 'git-resolved';
        expectedTags = resolved.tags;
        snapWithheldCount = snap.withheldFiles.length;
        snapRedactedCount = snap.redactedSpanFiles.length;
      } finally {
        resolved.cleanup();
      }
    } else {
      throw new Error(`Benchmark subject ${spec.id} requires either inline or (repoPath + editionPath)`);
    }

    // Validate raw input BEFORE stripEditionGeometry() or verifyBranches() so malformed editions return structured diagnostics (Codex E3).
    const preValidated = validateEdition(rawEdition, sources, {
      screenText,
      expectedCommit: commit,
      ...(expectedTags !== undefined ? { expectedTags } : {}),
    });
    if (!preValidated.ok) {
      throw new Error(
        `Benchmark baseline subject ${spec.id} failed validation: ${JSON.stringify(preValidated.diagnostics)}`,
      );
    }

    const edition = stripEditionGeometry(preValidated.edition);
    const branchReport = verifyBranches(edition, sources);
    const branchSummary = summarizeBranchReport(branchReport);

    const disclosure =
      spec.inline !== undefined
        ? buildCanonicalDisclosure(policy, {
            sourceMode: 'stand-in',
            provider: null,
            authorReadUnscreenedTrackedFiles: false,
            withheldFiles: 0,
            redactedSpanFiles: snapRedactedCount,
            branchVerification: branchSummary,
          })
        : (() => {
            const saved = extractSavedProvenance(edition);
            return buildCanonicalDisclosure(policy, {
              sourceMode: saved?.sourceMode ?? 'supplied',
              provider: saved?.provider ?? null,
              authorReadUnscreenedTrackedFiles: saved?.authorReadUnscreenedTrackedFiles ?? 'unknown',
              withheldFiles: Math.max(saved?.withheldFiles ?? 0, snapWithheldCount),
              redactedSpanFiles: Math.max(saved?.redactedSpanFiles ?? 0, snapRedactedCount),
              branchVerification: branchSummary,
            });
          })();

    const bundled = bundleFolio(edition, sources, {
      screenText,
      expectedCommit: commit,
      ...(expectedTags !== undefined ? { expectedTags } : {}),
      disclosure,
    });
    if (!bundled.ok) {
      throw new Error(
        `Benchmark baseline subject ${spec.id} failed validation: ${JSON.stringify(bundled.diagnostics)}`,
      );
    }

    // Count layout node occurrences, box overlaps, and rendered edge-to-node collisions across all graph diagrams and module map.
    let layoutNodesTotal = 0;
    let layoutOverlaps = 0;
    let layoutEdgeCollisions = 0;
    const countGraph = (d: unknown): void => {
      if (!d || typeof d !== 'object') return;
      const g = d as { kind?: string; nodes?: readonly LayoutedDiagramNode[]; edges?: readonly LayoutedDiagramEdge[] };
      if (g.kind === 'sequence' || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) return;
      layoutNodesTotal += g.nodes.length;
      layoutOverlaps += findNodeOverlaps(g.nodes, 1).length;
      layoutEdgeCollisions += findEdgeNodeCollisions({ nodes: g.nodes, edges: g.edges }, 0).length;
    };
    for (const b of bundled.edition.prelude.beats) countGraph(b.diagram);
    for (const s of bundled.edition.scenes) countGraph(s.diagram);
    if (bundled.edition.map) countGraph({ ...bundled.edition.map, kind: 'flow' });

    const mutants = runFiveMutants(edition, sources, policy, commit, expectedTags);
    const applicableMutants = mutants.filter((m) => m.applicable);
    const mutantsKilled = applicableMutants.filter((m) => m.killed).length;

    let browserMetrics: BrowserGeometryMetrics | undefined;
    if (options.browser) {
      const safeId = spec.id.replace(/[^A-Za-z0-9._-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'subject';
      const dir = mkdtempSync(join(tmpdir(), `polaris-bench-${safeId}-`));
      try {
        for (const [name, content] of Object.entries(bundled.files)) {
          writeFileSync(join(dir, name), content, 'utf8');
        }
        browserMetrics = await measureFolioInChromium(dir, {
          ...(options.signal !== undefined ? { signal: options.signal } : {}),
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    const bundleBytes = Object.values(bundled.manifest.files).reduce((sum, f) => sum + f.bytes, 0);
    const passed =
      layoutOverlaps === 0
      && layoutEdgeCollisions === 0
      && branchReport.status !== 'fail'
      && applicableMutants.length > 0
      && mutantsKilled === applicableMutants.length
      && (browserMetrics === undefined || browserMetrics.passed);

    results.push({
      id: spec.id,
      label: spec.label,
      language: edition.subject.language,
      commit,
      commitProvenance,
      origin: spec.origin ?? 'fixture',
      scenes: bundled.manifest.stats.scenes,
      anchorsChecked: bundled.manifest.stats.anchorsChecked,
      quotationsChecked: bundled.manifest.stats.quotationsChecked,
      pinnedFiles: bundled.manifest.stats.pinnedFiles,
      bundleBytes,
      bundleDigest: bundled.manifest.bundleDigest,
      layoutNodesTotal,
      layoutOverlaps,
      layoutEdgeCollisions,
      branchReport,
      mutants,
      mutantsKilled,
      mutantsTotal: applicableMutants.length,
      ...(browserMetrics !== undefined ? { browser: browserMetrics } : {}),
      passed,
      durationMs: Date.now() - t0,
    });
  }

  const browserRan = Boolean(options.browser) && results.length > 0;
  const totals = {
    subjectsPassed: results.filter((r) => r.passed).length,
    subjectsTotal: results.length,
    anchorsChecked: results.reduce((s, r) => s + r.anchorsChecked, 0),
    mutantsKilled: results.reduce((s, r) => s + r.mutantsKilled, 0),
    mutantsTotal: results.reduce((s, r) => s + r.mutantsTotal, 0),
    layoutOverlaps: results.reduce((s, r) => s + r.layoutOverlaps, 0),
    layoutEdgeCollisions: results.reduce((s, r) => s + r.layoutEdgeCollisions, 0),
    // VIS-2: emit null (never 0) when browser geometry measurement did not execute.
    browserOverlaps: browserRan ? results.reduce((s, r) => s + (r.browser?.svgOverlaps ?? 0), 0) : null,
    browserClips: browserRan ? results.reduce((s, r) => s + (r.browser?.svgTextClips ?? 0), 0) : null,
    browserErrors: browserRan
      ? results.reduce(
          (s, r) => s + (r.browser ? r.browser.consoleErrors.length + r.browser.pageErrors.length + r.browser.externalRequests.length : 0),
          0,
        )
      : null,
  };

  return {
    schema: 'polaris-folio-benchmark/v1',
    browserEnabled: Boolean(options.browser),
    syntheticTwoDecision,
    subjects: results,
    totals,
    // Fail closed on empty corpus: 0 subjects can never produce a passing benchmark verdict.
    passed: syntheticTwoDecision.passed && totals.subjectsTotal > 0 && totals.subjectsPassed === totals.subjectsTotal,
  };
}

export function renderBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [
    '# Polaris Folio Benchmark Report',
    '',
    `- **Overall verdict:** ${report.passed ? 'PASS' : 'FAIL'} (${report.totals.subjectsPassed}/${report.totals.subjectsTotal} subjects, ${report.totals.mutantsKilled}/${report.totals.mutantsTotal} injected defects refused)`,
    `- **Browser geometry oracle:** ${report.browserEnabled ? 'enabled (headless Chromium offline)' : 'disabled (static layout only; browser metrics unmeasured)'}`,
    `- **Synthetic two-decision 3-way check (\`syzygy-3c97\`):** ${report.syntheticTwoDecision.passed ? 'PASS' : 'FAIL'} (true=\`${report.syntheticTwoDecision.trueStatus}\`, false-comment-trap=\`${report.syntheticTwoDecision.falseCommentTrapStatus}\` [conflation caught: ${report.syntheticTwoDecision.falseCommentTrapCaughtConflation}], unknown=\`${report.syntheticTwoDecision.unknownStatus}\`)`,
    '',
    '| Subject | Lang | Provenance | Origin | Scenes | Anchors | Defects Refused | Layout (Ov/Edge) | Branch Check | Browser Oracle | Bundle KB |',
    '|---|---|---|---|---:|---:|---:|---:|---|---|---:|',
  ];

  for (const s of report.subjects) {
    const provLabel = s.commitProvenance === 'git-resolved' ? `git \`${s.commit.slice(0, 7)}\`` : `fixture \`${s.commit.slice(0, 7)}\``;
    const br = s.browser
      ? `${s.browser.passed ? 'PASS' : 'FAIL'} (ov=${s.browser.svgOverlaps}, clip=${s.browser.svgTextClips}, err=${s.browser.consoleErrors.length + s.browser.pageErrors.length}, ext=${s.browser.externalRequests.length})`
      : 'unmeasured';
    lines.push(
      `| ${s.label} | ${s.language} | ${provLabel} | ${s.origin} | ${s.scenes} | ${s.anchorsChecked} | ${s.mutantsKilled}/${s.mutantsTotal} | ${s.layoutOverlaps}/${s.layoutEdgeCollisions} | ${s.branchReport.status} | ${br} | ${(s.bundleBytes / 1024).toFixed(1)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
