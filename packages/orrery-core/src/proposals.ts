import { sha256Hex } from './hash.js';
import { scaleLocHeightValue } from './layout.js';
import { isSecretExcludedPath, normalizeRepoPath } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, formatSealedSecretDisclosure, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityBuilding,
  CityDistrict,
  CityProjection,
  OrrerySnapshot,
  ProposalConfidence,
  ProposalTabularRow,
  ProposalWorkState,
  ProposedEstimatedLink,
  ProposedHollowBuilding,
  ProposedWireframeDistrict,
  ProposedWorkInput,
  ProposedWorkItemInput,
  RenderedProposal,
} from './types.js';

const PARCEL_SIZE = 1.6;
const PARCEL_GAP = 0.45;
const COLLECTOR_GAP = 1.05;
const BLOCK_PARCELS = 2;
const DISTRICT_PAD = 1.25;
const AVENUE_GAP = 2.8;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function parcelOffset(index: number): number {
  const blockIndex = Math.floor(index / BLOCK_PARCELS);
  return index * (PARCEL_SIZE + PARCEL_GAP) + blockIndex * (COLLECTOR_GAP - PARCEL_GAP);
}

function gridExtent(count: number): number {
  if (count <= 0) return PARCEL_SIZE;
  return parcelOffset(count - 1) + PARCEL_SIZE;
}

function shortLabel(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function inferLanguage(path: string, explicit?: string): string {
  if (explicit && explicit.trim() !== '') {
    const clean = explicit.trim().toLowerCase();
    const screened = screenTextFailClosed(clean);
    if (screened.ok && /^[a-z0-9_+#.-]{1,32}$/u.test(screened.text)) {
      return screened.text;
    }
    return 'unknown';
  }
  if (path.endsWith('.rs')) return 'rust';
  if (path.endsWith('.ts') || path.endsWith('.tsx')) return 'typescript';
  if (path.endsWith('.js') || path.endsWith('.mjs') || path.endsWith('.cjs')) return 'javascript';
  if (path.endsWith('.py')) return 'python';
  if (path.endsWith('.sh')) return 'shell';
  if (path.endsWith('.md')) return 'markdown';
  if (path.endsWith('.ttl') || path.endsWith('.nt')) return 'turtle';
  return 'code';
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '') || 'proposed-work';
}

function computeDistrictRows(district: CityDistrict): number {
  let rows = 1;
  while (round3(gridExtent(rows + 1) + DISTRICT_PAD * 2) <= district.depth + 0.001) {
    rows += 1;
  }
  return rows;
}

function rectsOverlap(
  ax: number,
  az: number,
  aw: number,
  ad: number,
  bx: number,
  bz: number,
  bw: number,
  bd: number,
): boolean {
  return ax + 0.08 < bx + bw && ax + aw - 0.08 > bx && az + 0.08 < bz + bd && az + ad - 0.08 > bz;
}

export function validateProposedWorkInput(raw: unknown): { ok: true; input: ProposedWorkInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Proposed work payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' && obj.title.trim() !== '' ? obj.title.trim() : '';
  if (!title) {
    return { ok: false, error: 'Proposed work requires a non-empty string "title".' };
  }
  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    return { ok: false, error: 'Proposed work requires a non-empty "items" array.' };
  }
  if (obj.items.length > 60) {
    return { ok: false, error: 'Proposed work exceeds maximum of 60 items per proposal.' };
  }

  const rawTopState = obj.statusTag ?? obj.workState;
  if (rawTopState !== undefined && rawTopState !== 'proposed' && rawTopState !== 'in-progress') {
    return { ok: false, error: 'Proposed work statusTag/workState must be "proposed" or "in-progress".' };
  }
  const defaultWorkState: ProposalWorkState = rawTopState === 'in-progress' ? 'in-progress' : 'proposed';
  const items: ProposedWorkItemInput[] = [];
  for (let i = 0; i < obj.items.length; i += 1) {
    const it = obj.items[i] as Record<string, unknown> | null;
    if (!it || typeof it !== 'object') {
      return { ok: false, error: `items[${i}] must be an object.` };
    }
    const kind = it.kind;
    if (kind !== 'new-file' && kind !== 'modify-file' && kind !== 'new-capability') {
      return { ok: false, error: `items[${i}].kind must be "new-file", "modify-file", or "new-capability".` };
    }
    const path = typeof it.path === 'string' && it.path.trim() !== '' ? it.path.trim() : undefined;
    const capabilityId = typeof it.capabilityId === 'string' && it.capabilityId.trim() !== '' ? it.capabilityId.trim() : undefined;
    if ((kind === 'new-file' || kind === 'modify-file') && !path) {
      return { ok: false, error: `items[${i}] (${kind}) requires a repo-relative "path".` };
    }
    if (kind === 'new-capability' && !capabilityId && typeof it.label !== 'string') {
      return { ok: false, error: `items[${i}] (new-capability) requires "capabilityId" or "label".` };
    }
    const conf: ProposalConfidence =
      it.confidence === 'high' || it.confidence === 'low' || it.confidence === 'medium' ? it.confidence : 'medium';
    const rawItemState = it.statusTag ?? it.workState;
    if (rawItemState !== undefined && rawItemState !== 'proposed' && rawItemState !== 'in-progress') {
      return { ok: false, error: `items[${i}] statusTag/workState must be "proposed" or "in-progress".` };
    }
    const workState: ProposalWorkState =
      rawItemState === 'in-progress' || rawItemState === 'proposed' ? rawItemState : defaultWorkState;
    items.push({
      ...(typeof it.id === 'string' && it.id.trim() !== '' ? { id: it.id.trim() } : {}),
      kind,
      ...(path !== undefined ? { path } : {}),
      ...(capabilityId !== undefined ? { capabilityId } : {}),
      ...(typeof it.label === 'string' && it.label.trim() !== '' ? { label: it.label.trim() } : {}),
      ...(typeof it.nearPath === 'string' && it.nearPath.trim() !== '' ? { nearPath: it.nearPath.trim() } : {}),
      workState,
      ...(typeof it.estimatedLines === 'number' && Number.isFinite(it.estimatedLines) ? { estimatedLines: Math.max(1, Math.round(it.estimatedLines)) } : {}),
      ...(typeof it.estimatedDeltaLines === 'number' && Number.isFinite(it.estimatedDeltaLines) ? { estimatedDeltaLines: Math.round(it.estimatedDeltaLines) } : {}),
      ...(typeof it.estimatedFiles === 'number' && Number.isFinite(it.estimatedFiles) ? { estimatedFiles: Math.max(1, Math.min(8, Math.round(it.estimatedFiles))) } : {}),
      ...(typeof it.language === 'string' && it.language.trim() !== '' ? { language: it.language.trim() } : {}),
      confidence: conf,
      ...(typeof it.rationale === 'string' && it.rationale.trim() !== '' ? { rationale: it.rationale.trim().slice(0, 600) } : {}),
      ...(Array.isArray(it.estimatedImports)
        ? { estimatedImports: it.estimatedImports.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 20) }
        : {}),
    });
  }

  return {
    ok: true,
    input: {
      ...(typeof obj.id === 'string' && obj.id.trim() !== '' ? { id: obj.id.trim() } : {}),
      title,
      ...(typeof obj.summary === 'string' && obj.summary.trim() !== '' ? { summary: obj.summary.trim().slice(0, 600) } : {}),
      workState: defaultWorkState,
      ...(typeof obj.exclusivityGroup === 'string' && obj.exclusivityGroup.trim() !== ''
        ? { exclusivityGroup: obj.exclusivityGroup.trim() }
        : {}),
      ...(typeof obj.author === 'string' && obj.author.trim() !== '' ? { author: obj.author.trim() } : {}),
      ...(typeof obj.model === 'string' && obj.model.trim() !== '' ? { model: obj.model.trim() } : {}),
      ...(typeof obj.baseRevision === 'string' && obj.baseRevision.trim() !== '' ? { baseRevision: obj.baseRevision.trim() } : {}),
      items,
    },
  };
}

/**
 * Compiles LLM- or human-provided proposed/in-progress work estimations into
 * hollow wireframe 3D outlines anchored cleanly onto any CityProjection
 * without shifting any observed coordinate or fabricating Observed status
 * (RFC9-40, RFC9-42, VIS-2, VIS-6, SEC-5).
 */
export function compileProposedWork(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
  input: ProposedWorkInput,
  options?: { readonly storageScope?: 'session-local' | 'governed-map' },
): RenderedProposal {
  const defaultWorkState: ProposalWorkState = input.statusTag ?? input.workState ?? 'proposed';
  const fallbackId = `prop:${sha256Hex(JSON.stringify({ title: input.title, baseRevision: input.baseRevision ?? snapshot.evaluation.snapshotRevision, items: input.items })).slice(0, 12)}`;
  const id =
    input.id !== undefined && input.id.trim() !== '' && screenTextFailClosed(input.id.trim()).ok
      ? input.id.trim()
      : fallbackId;

  const buildingByPath = new Map<string, CityBuilding>(projection.buildings.map((b) => [b.path, b]));
  const districtById = new Map<string, CityDistrict>(projection.districts.map((d) => [d.id, d]));
  const districtByCap = new Map<string, CityDistrict>(
    projection.districts
      .filter((d) => d.capabilityId !== null && d.annexOf === null)
      .map((d) => [d.capabilityId!, d]),
  );

  // Track occupied ground footprints inside every district so hollow outlines never overlap observed buildings.
  const occupiedRectsByDistrict = new Map<string, { x: number; z: number; w: number; d: number }[]>();
  for (const d of projection.districts) occupiedRectsByDistrict.set(d.id, []);
  for (const b of projection.buildings) {
    const list = occupiedRectsByDistrict.get(b.districtId);
    if (list) list.push({ x: b.x, z: b.z, w: b.width, d: b.depth });
  }

  const hollowBuildings: ProposedHollowBuilding[] = [];
  const wireframeDistricts: ProposedWireframeDistrict[] = [];
  const wireframeDistrictIds = new Set<string>();
  const pendingFrontierNewFiles: {
    readonly item: ProposedWorkItemInput;
    readonly itemId: string;
    readonly normPath: string;
    readonly workState: ProposalWorkState;
    readonly estLines: number;
    readonly label: string;
  }[] = [];

  const bw = round3(PARCEL_SIZE * 0.86);
  const bd = round3(PARCEL_SIZE * 0.86);

  const allocateFreeSlotInDistrict = (district: CityDistrict): { x: number; z: number } | null => {
    const rows = computeDistrictRows(district);
    const occupied = occupiedRectsByDistrict.get(district.id) ?? [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < district.cols; c += 1) {
        const cx = round3(district.x + DISTRICT_PAD + parcelOffset(c));
        const cz = round3(district.z + DISTRICT_PAD + parcelOffset(r));
        if (cx + bw > district.x + district.width - DISTRICT_PAD + 0.1) continue;
        if (cz + bd > district.z + district.depth - DISTRICT_PAD + 0.1) continue;
        const collides = occupied.some((o) => rectsOverlap(cx, cz, bw, bd, o.x, o.z, o.w, o.d));
        if (!collides) {
          occupied.push({ x: cx, z: cz, w: bw, d: bd });
          occupiedRectsByDistrict.set(district.id, occupied);
          return { x: cx, z: cz };
        }
      }
    }
    return null;
  };

  const findTargetDistrictForNewFile = (item: ProposedWorkItemInput, normPath: string): CityDistrict | null => {
    if (item.capabilityId) {
      const capDist = districtByCap.get(item.capabilityId) ?? districtById.get(item.capabilityId);
      if (capDist) return capDist;
    }
    if (item.nearPath) {
      const normNear = normalizeRepoPath(item.nearPath);
      if (normNear) {
        const nearB = buildingByPath.get(normNear);
        if (nearB) {
          const nearD = districtById.get(nearB.districtId);
          if (nearD) return nearD;
        }
      }
    }
    // Match closest directory prefix against observed buildings (e.g. core/engine/src/...).
    const parts = normPath.split('/');
    for (let len = parts.length - 1; len >= 1; len -= 1) {
      const prefix = parts.slice(0, len).join('/') + '/';
      const match = projection.buildings.find((b) => b.path.startsWith(prefix) && b.resourceKind === 'code');
      if (match) {
        const d = districtById.get(match.districtId);
        if (d) return d;
      }
    }
    return null;
  };

  let frontierX = round3(projection.bounds.minX);
  const frontierZ = round3(projection.bounds.maxZ + AVENUE_GAP * 1.35);

  let newFiles = 0;
  let modifiedFiles = 0;
  let newCapabilities = 0;
  let totalEstimatedAddedLines = 0;
  let secretExcludedCount = 0;
  let unresolvedCount = 0;

  const screenOpt = (raw: string | undefined): string | null => {
    if (!raw || !raw.trim()) return null;
    const r = screenTextFailClosed(raw.trim());
    return r.ok ? r.text : SEC5_WITHHELD_PLACEHOLDER;
  };
  const screenSafeId = (raw: string | undefined, fallback: string): string => {
    if (!raw || !raw.trim()) return fallback;
    const r = screenTextFailClosed(raw.trim());
    return r.ok ? r.text : fallback;
  };
  const screenCapIdOpt = (raw: string | undefined): string | null => {
    if (!raw || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (isSecretExcludedPath(trimmed, snapshot) || !screenTextFailClosed(trimmed).ok) {
      return null;
    }
    return trimmed;
  };

  // Assign sequential item IDs ONLY to non-secret items (after SEC-5 exclusion) so withholding
  // a secret item NEVER leaves an ID gap (`item-2`) leaking sub-threshold count/position (RFC9-29)!
  let visibleItemSeq = 0;
  const resolvedItemIds: (string | null)[] = new Array(input.items.length).fill(null);

  input.items.forEach((item, idx) => {
    const workState: ProposalWorkState = item.statusTag ?? item.workState ?? defaultWorkState;
    const confidence: ProposalConfidence = item.confidence ?? 'medium';
    const safeRationale = screenOpt(item.rationale);
    const safeCustomLabel = screenOpt(item.label);
    const safeCapId = screenCapIdOpt(item.capabilityId);

    if (item.kind === 'modify-file') {
      const normPath = normalizeRepoPath(item.path ?? '');
      if (!normPath || isSecretExcludedPath(normPath, snapshot) || !screenTextFailClosed(normPath).ok) {
        // SEC-5 / RFC9-29: withhold per-element secret-excluded records from hollowBuildings so
        // sub-threshold counts (1 or 2) are NEVER exposed via array length or itemId!
        secretExcludedCount += 1;
        return;
      }
      visibleItemSeq += 1;
      const itemId = screenSafeId(item.id, `item-${visibleItemSeq}`);
      resolvedItemIds[idx] = itemId;
      const target = buildingByPath.get(normPath);
      if (!target) {
        unresolvedCount += 1;
        hollowBuildings.push({
          id: `hollow:${id}:${itemId}`,
          itemId,
          kind: 'modify-file',
          workState,
          status: 'unresolved-target',
          detail: `Target building "${normPath}" not present in active view (${projection.viewId}).`,
          path: normPath,
          label: safeCustomLabel ?? shortLabel(normPath),
          districtId: null,
          districtLabel: null,
          capabilityId: safeCapId,
          targetBuildingId: null,
          x: 0,
          z: 0,
          width: bw,
          depth: bd,
          baseY: 0,
          topY: 0,
          observedLines: null,
          estimatedLines: item.estimatedLines ?? null,
          estimatedDeltaLines: item.estimatedDeltaLines ?? null,
          direction: 'expand',
          language: inferLanguage(normPath, item.language),
          confidence,
          rationale: safeRationale,
          epistemicLabel: 'inferred',
        });
        return;
      }

      const obsLines = target.lineCount ?? 0;
      const delta =
        item.estimatedDeltaLines !== undefined
          ? item.estimatedDeltaLines
          : item.estimatedLines !== undefined
            ? item.estimatedLines - obsLines
            : 160;
      const estTotal = Math.max(1, obsLines + delta);
      const targetEstH = scaleLocHeightValue(estTotal);
      let baseY: number;
      let topY: number;
      let direction: 'expand' | 'shrink';
      if (delta >= 0) {
        direction = 'expand';
        baseY = round3(target.height + 0.05);
        // Ensure every positive proposed delta shows a legible hollow crown even on tall log-scaled towers.
        const minCrown = Math.max(0.65, Math.min(2.8, Math.log1p(Math.max(10, delta)) * 0.34));
        topY = round3(Math.max(baseY + minCrown, targetEstH + 0.05));
        totalEstimatedAddedLines += delta;
      } else {
        direction = 'shrink';
        const shrinkTop = round3(target.height + 0.05);
        const shrinkBase = round3(Math.max(0.45, Math.min(shrinkTop - 0.55, targetEstH + 0.05)));
        baseY = shrinkBase;
        topY = shrinkTop;
      }

      modifiedFiles += 1;
      hollowBuildings.push({
        id: `hollow:${id}:${itemId}`,
        itemId,
        kind: 'modify-file',
        workState,
        status: 'placed',
        detail: `${delta >= 0 ? `+${delta}` : String(delta)} estimated LOC on ${normPath} (${workState}, Inferred).`,
        path: normPath,
        label: safeCustomLabel ?? `${target.label} (${delta >= 0 ? `+${delta}` : delta}L)`,
        districtId: target.districtId,
        districtLabel: target.districtLabel,
        capabilityId: target.capabilityIds[0] ?? safeCapId,
        targetBuildingId: target.id,
        x: target.x,
        z: target.z,
        width: target.width,
        depth: target.depth,
        baseY,
        topY,
        observedLines: target.lineCount,
        estimatedLines: estTotal,
        estimatedDeltaLines: delta,
        direction,
        language: target.language,
        confidence,
        rationale: safeRationale,
        epistemicLabel: 'inferred',
      });
      return;
    }

    if (item.kind === 'new-file') {
      const normPath = normalizeRepoPath(item.path ?? '');
      if (!normPath || isSecretExcludedPath(normPath, snapshot) || !screenTextFailClosed(normPath).ok) {
        // SEC-5 / RFC9-29: withhold per-element secret-excluded records from hollowBuildings.
        secretExcludedCount += 1;
        return;
      }
      visibleItemSeq += 1;
      const itemId = screenSafeId(item.id, `item-${visibleItemSeq}`);
      resolvedItemIds[idx] = itemId;

      const estLines = item.estimatedLines ?? Math.max(40, item.estimatedDeltaLines ?? 220);
      const targetDist = findTargetDistrictForNewFile(item, normPath);
      const slot = targetDist ? allocateFreeSlotInDistrict(targetDist) : null;
      if (targetDist && slot) {
        newFiles += 1;
        totalEstimatedAddedLines += estLines;
        const estH = scaleLocHeightValue(estLines);
        hollowBuildings.push({
          id: `hollow:${id}:${itemId}`,
          itemId,
          kind: 'new-file',
          workState,
          status: 'placed',
          detail: `Proposed new module ${normPath} (~${estLines} estimated LOC) in ${targetDist.label} (Inferred).`,
          path: normPath,
          label: safeCustomLabel ?? shortLabel(normPath),
          districtId: targetDist.id,
          districtLabel: targetDist.label,
          capabilityId: targetDist.capabilityId ?? safeCapId,
          targetBuildingId: null,
          x: slot.x,
          z: slot.z,
          width: bw,
          depth: bd,
          baseY: 0.05,
          topY: round3(estH + 0.05),
          observedLines: null,
          estimatedLines: estLines,
          estimatedDeltaLines: estLines,
          direction: 'new',
          language: inferLanguage(normPath, item.language),
          confidence,
          rationale: safeRationale,
          epistemicLabel: 'inferred',
        });
      } else {
        pendingFrontierNewFiles.push({
          item: { ...item, ...(safeCapId !== null ? { capabilityId: safeCapId } : { capabilityId: undefined }) },
          itemId,
          normPath,
          workState,
          estLines,
          label: safeCustomLabel ?? shortLabel(normPath),
        });
      }
      return;
    }

    // kind === 'new-capability': SEC-5 screen path, capabilityId, and label fail-closed BEFORE emitting districts/scaffolds!
    const rawNewCapPath = item.path?.trim();
    if (rawNewCapPath) {
      const normNewCapPath = normalizeRepoPath(rawNewCapPath);
      if (!normNewCapPath || isSecretExcludedPath(normNewCapPath, snapshot) || !screenTextFailClosed(rawNewCapPath).ok) {
        secretExcludedCount += 1;
        return;
      }
    }
    if (item.capabilityId && (isSecretExcludedPath(item.capabilityId, snapshot) || !screenTextFailClosed(item.capabilityId).ok)) {
      secretExcludedCount += 1;
      return;
    }
    if (item.label && !screenTextFailClosed(item.label).ok) {
      secretExcludedCount += 1;
      return;
    }
    visibleItemSeq += 1;
    const itemId = screenSafeId(item.id, `item-${visibleItemSeq}`);
    resolvedItemIds[idx] = itemId;
    const safeNewCapPath = rawNewCapPath ? normalizeRepoPath(rawNewCapPath) : null;
    const capSlug = slugify(safeCapId ?? safeCustomLabel ?? `cap-${visibleItemSeq}`);
    const capLabel = safeCustomLabel ?? safeCapId ?? `Proposed ${capSlug}`;
    const fileCount = Math.max(1, Math.min(8, item.estimatedFiles ?? 3));
    const totalLines = item.estimatedLines ?? fileCount * 240;
    const perFileLines = Math.max(40, Math.round(totalLines / fileCount));
    const existingDist = districtByCap.get(capSlug) ?? districtById.get(`district:cap:${capSlug}`) ?? null;
    newCapabilities += 1;

    if (existingDist) {
      const wfId = `wf:${existingDist.id}`;
      if (!wireframeDistrictIds.has(wfId)) {
        wireframeDistrictIds.add(wfId);
        wireframeDistricts.push({
          id: wfId,
          label: `${existingDist.label} (${workState === 'in-progress' ? 'In-Progress' : 'Proposed'})`,
          capabilityId: existingDist.capabilityId,
          workState,
          x: existingDist.x,
          z: existingDist.z,
          width: existingDist.width,
          depth: existingDist.depth,
          isExistingVacant: existingDist.vacantSpec,
          epistemicLabel: 'inferred',
        });
      }
      for (let fIdx = 0; fIdx < fileCount; fIdx += 1) {
        const subSlot = allocateFreeSlotInDistrict(existingDist);
        const modPath = safeNewCapPath
          ? `${safeNewCapPath}/mod_${fIdx + 1}.rs`
          : `proposed/${capSlug}/module_${fIdx + 1}.rs`;
        const subLines = Math.max(40, Math.round(perFileLines * (1 + ((fileCount - 1 - fIdx) - (fileCount - 1) / 2) * 0.18)));
        if (subSlot) {
          newFiles += 1;
          totalEstimatedAddedLines += subLines;
          hollowBuildings.push({
            id: `hollow:${id}:${itemId}:${fIdx + 1}`,
            itemId,
            kind: 'new-capability',
            workState,
            status: 'placed',
            detail: `Estimated scaffold #${fIdx + 1}/${fileCount} for ${existingDist.label} (~${subLines} LOC, Inferred).`,
            path: modPath,
            label: `${capSlug}_${fIdx + 1}`,
            districtId: existingDist.id,
            districtLabel: existingDist.label,
            capabilityId: existingDist.capabilityId ?? capSlug,
            targetBuildingId: null,
            x: subSlot.x,
            z: subSlot.z,
            width: bw,
            depth: bd,
            baseY: 0.05,
            topY: round3(scaleLocHeightValue(subLines) + 0.05),
            observedLines: null,
            estimatedLines: subLines,
            estimatedDeltaLines: subLines,
            direction: 'new',
            language: inferLanguage(modPath, item.language),
            confidence,
            rationale: safeRationale,
            epistemicLabel: 'inferred',
          });
        } else {
          pendingFrontierNewFiles.push({
            item: { ...item, capabilityId: capSlug },
            itemId: `${itemId}-${fIdx + 1}`,
            normPath: modPath,
            workState,
            estLines: subLines,
            label: `${capSlug}_${fIdx + 1}`,
          });
        }
      }
      return;
    }

    // Brand-new capability placed cleanly on the outer frontier wireframe pad (RFC9-42).
    const cols = fileCount <= 2 ? 2 : fileCount <= 4 ? 2 : 4;
    const rows = Math.max(1, Math.ceil(fileCount / cols));
    const dw = round3(gridExtent(cols) + DISTRICT_PAD * 2);
    const dd = round3(gridExtent(rows) + DISTRICT_PAD * 2);
    const wfId = `wf:cap:${capSlug}`;
    const dx = frontierX;
    const dz = frontierZ;
    frontierX = round3(frontierX + dw + AVENUE_GAP);

    wireframeDistricts.push({
      id: wfId,
      label: `${capLabel} (${workState === 'in-progress' ? 'In-Progress' : 'Proposed'})`,
      capabilityId: capSlug,
      workState,
      x: dx,
      z: dz,
      width: dw,
      depth: dd,
      isExistingVacant: false,
      epistemicLabel: 'inferred',
    });

    for (let fIdx = 0; fIdx < fileCount; fIdx += 1) {
      const r = Math.floor(fIdx / cols);
      const c = fIdx % cols;
      const modPath = `proposed/${capSlug}/module_${fIdx + 1}.rs`;
      const subLines = Math.max(40, Math.round(perFileLines * (1 + ((fileCount - 1 - fIdx) - (fileCount - 1) / 2) * 0.18)));
      newFiles += 1;
      totalEstimatedAddedLines += subLines;
      hollowBuildings.push({
        id: `hollow:${id}:${itemId}:${fIdx + 1}`,
        itemId,
        kind: 'new-capability',
        workState,
        status: 'placed',
        detail: `Proposed new capability module ${modPath} (~${subLines} estimated LOC, Inferred).`,
        path: modPath,
        label: `${capSlug}_${fIdx + 1}`,
        districtId: wfId,
        districtLabel: capLabel,
        capabilityId: capSlug,
        targetBuildingId: null,
        x: round3(dx + DISTRICT_PAD + parcelOffset(c)),
        z: round3(dz + DISTRICT_PAD + parcelOffset(r)),
        width: bw,
        depth: bd,
        baseY: 0.05,
        topY: round3(scaleLocHeightValue(subLines) + 0.05),
        observedLines: null,
        estimatedLines: subLines,
        estimatedDeltaLines: subLines,
        direction: 'new',
        language: inferLanguage(modPath, item.language),
        confidence,
        rationale: safeRationale,
        epistemicLabel: 'inferred',
      });
    }
  });

  // Pack any new-file items whose district was full or unmapped into a clean Proposed Frontier Staging Lot.
  if (pendingFrontierNewFiles.length > 0) {
    const cols = pendingFrontierNewFiles.length <= 4 ? 2 : 4;
    const rows = Math.max(1, Math.ceil(pendingFrontierNewFiles.length / cols));
    const dw = round3(gridExtent(cols) + DISTRICT_PAD * 2);
    const dd = round3(gridExtent(rows) + DISTRICT_PAD * 2);
    const wfId = `wf:frontier:${id}`;
    const dx = frontierX;
    const dz = frontierZ;
    frontierX = round3(frontierX + dw + AVENUE_GAP);

    wireframeDistricts.push({
      id: wfId,
      label: `Proposed Frontier Lot (${pendingFrontierNewFiles.length})`,
      capabilityId: null,
      workState: defaultWorkState,
      x: dx,
      z: dz,
      width: dw,
      depth: dd,
      isExistingVacant: false,
      epistemicLabel: 'inferred',
    });

    pendingFrontierNewFiles.forEach((entry, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      newFiles += 1;
      totalEstimatedAddedLines += entry.estLines;
      hollowBuildings.push({
        id: `hollow:${id}:${entry.itemId}`,
        itemId: entry.itemId,
        kind: entry.item.kind,
        workState: entry.workState,
        status: 'placed',
        detail: `Proposed module ${entry.normPath} (~${entry.estLines} estimated LOC) on outer wireframe frontier (Inferred).`,
        path: entry.normPath,
        label: entry.label,
        districtId: wfId,
        districtLabel: 'Proposed Frontier Lot',
        capabilityId: screenCapIdOpt(entry.item.capabilityId),
        targetBuildingId: null,
        x: round3(dx + DISTRICT_PAD + parcelOffset(c)),
        z: round3(dz + DISTRICT_PAD + parcelOffset(r)),
        width: bw,
        depth: bd,
        baseY: 0.05,
        topY: round3(scaleLocHeightValue(entry.estLines) + 0.05),
        observedLines: null,
        estimatedLines: entry.estLines,
        estimatedDeltaLines: entry.estLines,
        direction: 'new',
        language: inferLanguage(entry.normPath, entry.item.language),
        confidence: entry.item.confidence ?? 'medium',
        rationale: screenOpt(entry.item.rationale),
        epistemicLabel: 'inferred',
      });
    });
  }

  // Compile optional estimated dependency arcs from proposed hollow outlines to existing or proposed targets.
  const estimatedLinks: ProposedEstimatedLink[] = [];
  const hollowByPath = new Map(hollowBuildings.filter((h) => h.status === 'placed').map((h) => [h.path, h]));
  const hollowByItemId = new Map(hollowBuildings.filter((h) => h.status === 'placed').map((h) => [h.itemId, h]));

  input.items.forEach((item, idx) => {
    if (!item.estimatedImports || item.estimatedImports.length === 0) return;
    const itemId = resolvedItemIds[idx];
    if (!itemId) return;
    const srcHollow = hollowByItemId.get(itemId);
    if (!srcHollow) return;
    for (const rawImp of item.estimatedImports) {
      const normImp = normalizeRepoPath(rawImp);
      if (!normImp || isSecretExcludedPath(normImp, snapshot) || !screenTextFailClosed(normImp).ok) continue;
      const obsTarget = buildingByPath.get(normImp);
      const holTarget = hollowByPath.get(normImp);
      const toId = obsTarget?.id ?? holTarget?.id ?? null;
      if (!toId || toId === srcHollow.id || toId === srcHollow.targetBuildingId) continue;
      estimatedLinks.push({
        id: `plink:${srcHollow.id}->${toId}`,
        fromId: srcHollow.id,
        toId,
        fromPath: srcHollow.path,
        toPath: normImp,
        epistemicLabel: 'inferred',
      });
    }
  });

  const rawBaseRev = input.baseRevision?.trim();
  const safeBaseRev = rawBaseRev
    ? screenTextFailClosed(rawBaseRev).ok
      ? rawBaseRev
      : SEC5_WITHHELD_PLACEHOLDER
    : snapshot.evaluation.snapshotRevision;
  const revisionSkewWarning =
    rawBaseRev !== undefined &&
    rawBaseRev !== '' &&
    !snapshot.evaluation.snapshotRevision.startsWith(rawBaseRev) &&
    !rawBaseRev.startsWith(snapshot.evaluation.snapshotRevision)
      ? `Proposal was estimated against revision ${safeBaseRev}, while active snapshot is ${snapshot.evaluation.snapshotRevision}.`
      : null;

  const sealedSecret = formatSealedSecretDisclosure(
    secretExcludedCount,
    snapshot.secretExclusions.minimumAggregationThreshold,
  );
  const safeTitle = screenOpt(input.title) ?? SEC5_WITHHELD_PLACEHOLDER;
  const safeSummary = screenOpt(input.summary);
  const safeExclusivityGroup = screenOpt(input.exclusivityGroup);
  const disclosedTotalItems = sealedSecret.suppressedBelowThreshold
    ? input.items.length - secretExcludedCount
    : input.items.length;

  const baseEvaluationId = `${snapshot.evaluation.snapshotRevision}@${snapshot.evaluation.asOfInstant}`;
  const author = screenOpt(input.author) ?? 'llm-estimator';
  const model = screenOpt(input.model);
  const effectiveStorageScope: 'session-local' | 'governed-map' = options?.storageScope ?? 'session-local';

  // Co-equal non-solid Inferred tabular rows (REQ-orrery-map-surface-012 S1, RFC9-46).
  const tabularRows: ProposalTabularRow[] = [
    ...wireframeDistricts.map((wf): ProposalTabularRow => ({
      rowKind: 'wireframe-district',
      id: wf.id,
      itemKind: 'wireframe-district',
      pathOrCapability: wf.capabilityId ?? wf.id,
      label: wf.label,
      statusTag: wf.workState,
      exclusivityGroup: safeExclusivityGroup,
      storageScope: effectiveStorageScope,
      placementStatus: 'wireframe-district',
      epistemicLabel: 'inferred',
      rendersSolid: false,
      baseEvaluationId,
      author,
      model,
      estimatedLines: null,
      estimatedDeltaLines: null,
      detail: `Non-anchoring wireframe district (${wf.workState}, Inferred; base ${baseEvaluationId}).`,
    })),
    ...hollowBuildings
      .filter((h) => h.status !== 'secret-excluded')
      .map((h): ProposalTabularRow => ({
        rowKind: 'hollow-building',
        id: h.id,
        itemKind: h.kind,
        pathOrCapability: h.path,
        label: h.label,
        statusTag: h.workState,
        exclusivityGroup: safeExclusivityGroup,
        storageScope: effectiveStorageScope,
        placementStatus: h.status === 'placed' ? 'placed' : 'unresolved-target',
        epistemicLabel: 'inferred',
        rendersSolid: false,
        baseEvaluationId,
        author,
        model,
        estimatedLines: h.estimatedLines,
        estimatedDeltaLines: h.estimatedDeltaLines,
        detail: h.detail,
      })),
  ];

  return {
    id,
    title: safeTitle,
    summary: safeSummary,
    scenarioContext: 'proposed',
    baseEvaluationId,
    workState: defaultWorkState,
    exclusivityGroup: safeExclusivityGroup,
    altersObservedTruth: false,
    anchorsHomeGeography: false,
    mutatesExecutionState: false,
    rendersSolid: false,
    allowedGreen: false,
    provenance: {
      author,
      model,
      epistemicLabel: 'inferred',
      overlayClass: 'non-authoritative-proposed-work-overlay',
      baseRevision: safeBaseRev,
      snapshotRevision: snapshot.evaluation.snapshotRevision,
      revisionSkewWarning,
      epistemicNote:
        'Hollow wireframe outlines represent Inferred LLM/human estimations (RFC9-40, RFC9-42, VIS-2): never Observed mass, never green, never alters base coordinates.',
    },
    viewId: projection.viewId,
    wireframeDistricts,
    hollowBuildings,
    estimatedLinks,
    tabularRows,
    summaryStats: {
      totalItems: disclosedTotalItems,
      placedHollowBuildings: hollowBuildings.filter((h) => h.status === 'placed').length,
      newFiles,
      modifiedFiles,
      newCapabilities,
      totalEstimatedAddedLines,
      secretExcludedCount: sealedSecret.disclosedCount,
      secretExcludedSealed: sealedSecret.present,
      sealedSecretDisclosure: sealedSecret.label,
      unresolvedCount,
    },
  };
}
