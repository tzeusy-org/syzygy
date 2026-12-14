import { sha256Hex } from './hash.js';
import { resolveSourceCoordinate } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityProjection,
  OrrerySnapshot,
  RenderedStory,
  RenderedStoryEdge,
  RenderedStoryStep,
  StoryInput,
  StoryStepInput,
  StoryTabularRow,
} from './types.js';

/**
 * Parses zero-friction LLM shorthand into a StoryInput (D16, RFC9-54):
 *   core/engine/src/engine.rs:584 # Engine::commit
 *   core/engine/src/commit.rs:328 -> Inner::attempt_inner
 *   docs/arch.md#L12 # preserves #L anchor (V4 fix)
 *   @s1 -> core/mapper/src/map.rs:391 # optional DAG parent branch
 */
export function parseStoryShorthand(
  text: string,
  meta?: {
    readonly title?: string;
    readonly summary?: string;
    readonly author?: string;
    readonly model?: string;
    readonly baseRevision?: string;
  },
): StoryInput {
  const steps: StoryStepInput[] = [];
  for (const rawLine of text.split(/\r?\n/u)) {
    let line = rawLine.trim();
    if (line === '' || line.startsWith('//') || line.startsWith('#')) continue;
    // Strip optional leading list numbering/bullets: "1.", "1)", "-", "*", "├─", "└─"
    line = line.replace(/^(?:\d+[.)]|[-*]|[├└]─)\s+/u, '').trim();
    if (line === '') continue;

    // Optional DAG parent prefix: "@s1 -> path:line" or "@1 -> path:line"
    let parent: string | undefined;
    const branchMatch = /^@([A-Za-z0-9_-]+)\s*->\s*(.+)$/u.exec(line);
    if (branchMatch !== null) {
      parent = branchMatch[1]!;
      line = branchMatch[2]!.trim();
    }

    // Split ref (first whitespace-free token, preserving `#L12-L34` anchors!) from optional note.
    const tokenMatch = /^(\S+)(?:\s+(.*))?$/u.exec(line);
    if (tokenMatch === null) continue;
    const ref = tokenMatch[1]!.replace(/^`|`$/gu, '');
    let rest = (tokenMatch[2] ?? '').trim();
    rest = rest.replace(/^(?:#|->|—|--|\|)\s*/u, '').trim();

    steps.push({
      ref,
      ...(parent !== undefined ? { parent } : {}),
      ...(rest !== '' ? { note: rest } : {}),
    });
  }
  return {
    title: meta?.title?.trim() || 'Guided Source Propagation Story',
    ...(meta?.summary !== undefined ? { summary: meta.summary } : {}),
    author: meta?.author?.trim() || 'llm-agent',
    ...(meta?.model !== undefined ? { model: meta.model } : {}),
    ...(meta?.baseRevision !== undefined ? { baseRevision: meta.baseRevision } : {}),
    steps,
  };
}

/**
 * Compiles an LLM story into a non-authoritative overlay over the active city
 * projection (D15, D16, RFC9-54).
 *
 * V4 epistemic honesty upgrades:
 * - Static file imports are never over-claimed as verified runtime/symbol calls
 *   (`observed-file-import` explicitly discloses "file import Observed; specific call hop Inferred").
 * - Same-file multi-line hops render as `same-file-jump` (no degenerate self-loop).
 * - Unresolved endpoints stay visible as `unresolved-endpoint` edges (never silently dropped).
 * - Optional DAG branching via `step.parent` or explicit `input.edges`.
 */
export function compileStory(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
  input: StoryInput,
): RenderedStory {
  const fileByPath = new Map(snapshot.files.map((f) => [f.path, f]));
  const normalizedSteps: StoryStepInput[] = input.steps.map((step) =>
    typeof step === 'string' ? { ref: step } : step,
  );

  const rawToSafeStepId = new Map<string, string>();
  const safeStepIds = normalizedSteps.map((step, index) => {
    const rawId = step.id?.trim();
    const fallbackId = `s${index + 1}`;
    const safeId = rawId && screenTextFailClosed(rawId).ok ? rawId : fallbackId;
    if (rawId) rawToSafeStepId.set(rawId, safeId);
    return safeId;
  });

  const steps: RenderedStoryStep[] = normalizedSteps.map((step, index) => {
    const stepId = safeStepIds[index]!;
    const rawParent = step.parent?.trim();
    const safeParentStepId = rawParent
      ? rawToSafeStepId.get(rawParent) ?? (screenTextFailClosed(rawParent).ok ? rawParent : null)
      : null;
    const resolution = resolveSourceCoordinate(snapshot, projection, step.ref);
    const isSecretStep = resolution.status === 'secret-excluded';
    const rawNote = step.note?.trim() ? step.note.trim() : null;
    const screenedNote =
      isSecretStep || rawNote === null
        ? null
        : (() => {
            const r = screenTextFailClosed(rawNote);
            return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
          })();
    const rawSymbol = step.symbol?.trim() ? step.symbol.trim() : null;
    const screenedSymbol =
      isSecretStep || rawSymbol === null
        ? null
        : (() => {
            const r = screenTextFailClosed(rawSymbol);
            return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
          })();
    const safeRawRef = isSecretStep
      ? SEC5_WITHHELD_PLACEHOLDER
      : (() => {
          const r = screenTextFailClosed(step.ref);
          return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
        })();
    const defaultLabel = isSecretStep
      ? 'Sealed secret-excluded step'
      : resolution.ref !== null
        ? `${resolution.ref.path.split('/').pop() ?? resolution.ref.path}${resolution.ref.line !== null ? `:${resolution.ref.line}` : ''}`
        : safeRawRef;
    const customLabel =
      !isSecretStep && step.label?.trim()
        ? (() => {
            const r = screenTextFailClosed(step.label.trim());
            return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
          })()
        : null;
    return {
      index: index + 1,
      stepId,
      parentStepId: safeParentStepId,
      rawRef: safeRawRef,
      symbol: screenedSymbol,
      label: customLabel || defaultLabel,
      note: screenedNote,
      resolution,
      anchorEpistemic: resolution.status === 'resolved' ? 'observed' : 'unknown',
      commentaryEpistemic: screenedNote !== null ? 'inferred' : null,
    };
  });

  const stepById = new Map<string, RenderedStoryStep>();
  for (const s of steps) {
    stepById.set(s.stepId, s);
    stepById.set(String(s.index), s);
  }

  // Build ordered edge pairs: explicit input.edges > step.parent DAG > linear chain.
  const pairs: { from: RenderedStoryStep; to: RenderedStoryStep }[] = [];
  if (input.edges !== undefined && input.edges.length > 0) {
    for (const edge of input.edges) {
      const from = stepById.get(rawToSafeStepId.get(edge.from) ?? edge.from);
      const to = stepById.get(rawToSafeStepId.get(edge.to) ?? edge.to);
      if (from !== undefined && to !== undefined) pairs.push({ from, to });
    }
  } else {
    for (let i = 0; i < steps.length; i += 1) {
      const cur = steps[i]!;
      if (cur.parentStepId !== null) {
        const parent = stepById.get(cur.parentStepId);
        if (parent !== undefined && parent.stepId !== cur.stepId) {
          pairs.push({ from: parent, to: cur });
          continue;
        }
      }
      if (i > 0) {
        pairs.push({ from: steps[i - 1]!, to: cur });
      }
    }
  }

  const edges: RenderedStoryEdge[] = [];
  for (const { from, to } of pairs) {
    if (
      from.resolution.status !== 'resolved' ||
      to.resolution.status !== 'resolved' ||
      from.resolution.buildingId === null ||
      to.resolution.buildingId === null
    ) {
      edges.push({
        fromStep: from.index,
        toStep: to.index,
        fromStepId: from.stepId,
        toStepId: to.stepId,
        fromBuildingId: from.resolution.buildingId,
        toBuildingId: to.resolution.buildingId,
        basis: 'unresolved-endpoint',
        epistemicLabel: 'unknown',
        fileImportObserved: false,
        runtimeFlowStatus: 'unmeasured-runtime-flow',
        legendNote: 'Broken hop: one or both file:line endpoints did not resolve in this snapshot (RFC9-53).',
      });
      continue;
    }

    const fromPath = from.resolution.ref!.path;
    const toPath = to.resolution.ref!.path;

    if (fromPath === toPath) {
      edges.push({
        fromStep: from.index,
        toStep: to.index,
        fromStepId: from.stepId,
        toStepId: to.stepId,
        fromBuildingId: from.resolution.buildingId,
        toBuildingId: to.resolution.buildingId,
        basis: 'same-file-jump',
        epistemicLabel: 'inferred',
        fileImportObserved: true,
        runtimeFlowStatus: 'unmeasured-runtime-flow',
        legendNote: 'Same-file multi-line continuation (same building observed; line-to-line call hop inferred; runtime flow unmeasured).',
      });
      continue;
    }

    const fromFile = fileByPath.get(fromPath);
    const toFile = fileByPath.get(toPath);
    const directImport = fromFile?.imports.includes(toPath) ?? false;
    const reverseImport = toFile?.imports.includes(fromPath) ?? false;

    if (directImport) {
      edges.push({
        fromStep: from.index,
        toStep: to.index,
        fromStepId: from.stepId,
        toStepId: to.stepId,
        fromBuildingId: from.resolution.buildingId,
        toBuildingId: to.resolution.buildingId,
        basis: 'observed-file-import',
        epistemicLabel: 'observed',
        fileImportObserved: true,
        runtimeFlowStatus: 'unmeasured-runtime-flow',
        legendNote: 'Static file import Observed in snapshot (specific call hop Inferred; runtime flow unmeasured, RFC9-33/54).',
      });
    } else if (reverseImport) {
      edges.push({
        fromStep: from.index,
        toStep: to.index,
        fromStepId: from.stepId,
        toStepId: to.stepId,
        fromBuildingId: from.resolution.buildingId,
        toBuildingId: to.resolution.buildingId,
        basis: 'observed-reverse-import',
        // Reverse static import B->A is observed (fileImportObserved: true), while forward A->B call hop is Inferred.
        epistemicLabel: 'inferred',
        fileImportObserved: true,
        runtimeFlowStatus: 'unmeasured-runtime-flow',
        legendNote: 'Reverse static import Observed (B imports A); forward A -> B call hop is Inferred and runtime flow unmeasured (RFC9-33/54).',
      });
    } else {
      edges.push({
        fromStep: from.index,
        toStep: to.index,
        fromStepId: from.stepId,
        toStepId: to.stepId,
        fromBuildingId: from.resolution.buildingId,
        toBuildingId: to.resolution.buildingId,
        basis: 'inferred',
        epistemicLabel: 'inferred',
        fileImportObserved: false,
        runtimeFlowStatus: 'unmeasured-runtime-flow',
        legendNote: 'Inferred propagation hop supplied by story author — no direct static file import observed and runtime flow unmeasured (RFC9-54).',
      });
    }
  }

  const resolvedStepCount = steps.filter((s) => s.resolution.status === 'resolved').length;
  const unresolvedStepCount = steps.length - resolvedStepCount;
  const observedEdgeCount = edges.filter((e) => e.epistemicLabel === 'observed').length;
  const inferredEdgeCount = edges.filter((e) => e.epistemicLabel === 'inferred').length;
  const unresolvedEdgeCount = edges.filter((e) => e.epistemicLabel === 'unknown').length;

  const baseRev = input.baseRevision?.trim();
  const safeBaseRev = baseRev
    ? screenTextFailClosed(baseRev).ok
      ? baseRev
      : SEC5_WITHHELD_PLACEHOLDER
    : undefined;
  const revisionSkewWarning =
    baseRev !== undefined && baseRev !== '' && baseRev !== snapshot.evaluation.snapshotRevision
      ? `Story baseRevision (${safeBaseRev}) differs from active snapshot (${snapshot.evaluation.snapshotRevision}); lines are anchored strictly to ${snapshot.evaluation.snapshotRevision} (VIS-7).`
      : null;

  // V4 fix: hash full normalized story content so note/edge edits produce distinct IDs.
  const fallbackStoryId = `story:${sha256Hex(
    JSON.stringify({
      title: input.title,
      summary: input.summary ?? null,
      steps: normalizedSteps,
      edges: input.edges ?? null,
    }),
  ).slice(0, 12)}`;
  const rawInputId = input.id?.trim();
  const id = rawInputId && screenTextFailClosed(rawInputId).ok ? rawInputId : fallbackStoryId;

  const screenedTitleRes = screenTextFailClosed(input.title);
  const screenedSummaryRes = input.summary?.trim() ? screenTextFailClosed(input.summary.trim()) : null;
  const rawAuthor = input.author?.trim();
  const screenedAuthor = rawAuthor
    ? (() => {
        const r = screenTextFailClosed(rawAuthor);
        return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
      })()
    : 'llm-agent';
  const rawModel = input.model?.trim();
  const screenedModel = rawModel
    ? (() => {
        const r = screenTextFailClosed(rawModel);
        return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
      })()
    : null;

  const incomingAllByStepId = new Map<string, RenderedStoryEdge[]>();
  for (const e of edges) {
    const list = incomingAllByStepId.get(e.toStepId);
    if (list) list.push(e);
    else incomingAllByStepId.set(e.toStepId, [e]);
  }
  const tabularRows: StoryTabularRow[] = steps.map((s) => {
    const incomingList = incomingAllByStepId.get(s.stepId) ?? [];
    const firstIncoming = incomingList[0] ?? null;
    return {
      stepIndex: s.index,
      stepId: s.stepId,
      ref: s.rawRef,
      label: s.label,
      resolutionStatus: s.resolution.status,
      buildingId: s.resolution.buildingId,
      districtLabel: s.resolution.districtLabel,
      anchorEpistemic: s.anchorEpistemic,
      incomingEdgeBasis: firstIncoming?.basis ?? null,
      incomingEdgeEpistemic: firstIncoming?.epistemicLabel ?? null,
      incomingEdges: incomingList.map((e) => ({
        fromStepId: e.fromStepId,
        basis: e.basis,
        epistemicLabel: e.epistemicLabel,
        runtimeFlowStatus: e.runtimeFlowStatus,
      })),
      runtimeFlowStatus: firstIncoming?.runtimeFlowStatus ?? null,
      note: s.note,
      commentaryEpistemic: s.commentaryEpistemic,
    };
  });

  return {
    id,
    title: screenedTitleRes.ok ? screenedTitleRes.text : SEC5_WITHHELD_PLACEHOLDER,
    summary: screenedSummaryRes ? (screenedSummaryRes.ok ? screenedSummaryRes.text : SEC5_WITHHELD_PLACEHOLDER) : null,
    provenance: {
      author: screenedAuthor,
      model: screenedModel,
      overlayClass: 'non-authoritative-story-overlay',
      epistemicNote:
        'Non-authoritative presentation overlay (VIS-6, RFC9-54): never modifies status or coordinates; LLM prose and unbacked hops are Inferred.',
    },
    personalHighlightLegend:
      'Personal story highlight — non-truth-bearing interaction state (RFC9-50, RFC9-51); does not modify epistemic status or observed counts.',
    altersObservedTruth: false,
    viewId: projection.viewId,
    snapshotRevision: snapshot.evaluation.snapshotRevision,
    baseEvaluationId: `${snapshot.evaluation.snapshotRevision}@${snapshot.evaluation.asOfInstant}`,
    revisionSkewWarning,
    steps,
    edges,
    tabularRows,
    resolvedStepCount,
    unresolvedStepCount,
    observedEdgeCount,
    inferredEdgeCount,
    unresolvedEdgeCount,
  };
}
