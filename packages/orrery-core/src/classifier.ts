import { sha256Hex } from './hash.js';
import { isSecretExcludedPath } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  ClassificationCoverageReport,
  ClassifierApplicationResult,
  DomainClassifierRule,
  DomainClassifierSpec,
  OrrerySnapshot,
  OrrerySnapshotFile,
  UnclassifiedGroupGap,
} from './types.js';

export const DEFAULT_MIN_CLASSIFICATION_BAR = 0.9;

export const DETERMINISTIC_CLASSIFIER_GUIDANCE =
  'Author a reusable deterministic rule-based classifier (pathGlob, pathPrefix, crateOrGroup, or pathRegex rules checked into the repo) so every commit hash classifies in <1ms with zero LLM tokens. Avoid classifying files ad-hoc with LLM tokens per commit.';

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function groupForFile(file: OrrerySnapshotFile): string {
  if (file.crateOrGroup && file.crateOrGroup.trim() !== '') return file.crateOrGroup.trim();
  const parts = file.path.split('/');
  if (parts.length >= 2 && (parts[0] === 'core' || parts[0] === 'packages' || parts[0] === 'apps')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts.length > 1 ? parts[0]! : '(root)';
}

/**
 * Pure POSIX-style glob matcher supporting `*`, `**`, and `?` without external deps.
 */
export function matchPathGlob(path: string, glob: string): boolean {
  const normGlob = glob.trim().replaceAll('\\', '/').replace(/^\.\//u, '').replace(/^\/+/u, '');
  let reStr = '^';
  for (let i = 0; i < normGlob.length; i += 1) {
    const ch = normGlob[i]!;
    if (ch === '*') {
      if (normGlob[i + 1] === '*') {
        if (normGlob[i + 2] === '/') {
          reStr += '(?:.*/)?';
          i += 2;
        } else {
          reStr += '.*';
          i += 1;
        }
      } else {
        reStr += '[^/]*';
      }
    } else if (ch === '?') {
      reStr += '[^/]';
    } else if (/[.+^${}()|[\]\\]/u.test(ch)) {
      reStr += `\\${ch}`;
    } else {
      reStr += ch;
    }
  }
  reStr += '$';
  return new RegExp(reStr, 'u').test(path);
}

function matchesRule(
  file: OrrerySnapshotFile,
  rule: DomainClassifierRule,
  compiledRegex?: RegExp | null,
): boolean {
  if (rule.language !== undefined && file.language.toLowerCase() !== rule.language.toLowerCase()) {
    return false;
  }
  if (rule.crateOrGroup !== undefined && groupForFile(file) !== rule.crateOrGroup) {
    return false;
  }
  if (rule.pathPrefix !== undefined) {
    const normPrefix = rule.pathPrefix.replaceAll('\\', '/').replace(/^\.\//u, '').replace(/^\/+/u, '');
    if (!file.path.startsWith(normPrefix)) return false;
  }
  if (rule.pathGlob !== undefined && !matchPathGlob(file.path, rule.pathGlob)) {
    return false;
  }
  if (rule.pathRegex !== undefined) {
    const re = compiledRegex ?? new RegExp(rule.pathRegex, 'u');
    if (!re.test(file.path)) return false;
  }
  return true;
}

const REDOS_NESTED_QUANTIFIER_RE = /\([^)]*[+*?][^)]*\)\s*(?:[+*]|\{\d+,)/u;

export function normalizeMinClassificationBar(raw: unknown, fallback = DEFAULT_MIN_CLASSIFICATION_BAR): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  // Accept either 0..1 ratio (e.g. 0.90) or 1.01..100 percentage (e.g. 90).
  const ratio = raw > 1 && raw <= 100 ? raw / 100 : raw;
  return Math.max(0, Math.min(1, round4(ratio)));
}

export function validateDomainClassifierSpec(
  raw: unknown,
): { ok: true; spec: DomainClassifierSpec; warnings: readonly string[] } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Domain classifier payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() !== '' ? obj.id.trim() : '';
  const name = typeof obj.name === 'string' && obj.name.trim() !== '' ? obj.name.trim() : id;
  if (!id) {
    return { ok: false, error: 'Domain classifier requires a non-empty string "id".' };
  }
  if (!Array.isArray(obj.rules) || obj.rules.length === 0) {
    return { ok: false, error: 'Domain classifier requires a non-empty "rules" array of deterministic matchers.' };
  }
  if (obj.rules.length > 250) {
    return { ok: false, error: 'Domain classifier exceeds maximum of 250 rules (use pathGlob/pathPrefix/crateOrGroup rules instead of per-file lists).' };
  }

  if (obj.kind !== undefined && obj.kind !== 'deterministic-rules') {
    return {
      ok: false,
      error: `RFC9-55 fail-closed: only kind "deterministic-rules" is accepted (ad-hoc-per-commit and unrecognized kinds are refused). ${DETERMINISTIC_CLASSIFIER_GUIDANCE}`,
    };
  }
  const kind: DomainClassifierSpec['kind'] = 'deterministic-rules';
  const warnings: string[] = [];
  const version = typeof obj.version === 'string' && obj.version.trim() !== '' ? obj.version.trim() : undefined;
  const adoptionRef = typeof obj.adoptionRef === 'string' && obj.adoptionRef.trim() !== '' ? obj.adoptionRef.trim() : undefined;
  const author = typeof obj.author === 'string' && obj.author.trim() !== '' ? obj.author.trim() : undefined;
  const sourceFile = typeof obj.sourceFile === 'string' && obj.sourceFile.trim() !== '' ? obj.sourceFile.trim() : undefined;

  for (const field of [id, name, version, adoptionRef, author, sourceFile]) {
    if (field !== undefined && !screenTextFailClosed(field).ok) {
      return { ok: false, error: 'SEC-5 fail-closed: classifier metadata contains secret or unclassifiable text.' };
    }
  }

  const rules: DomainClassifierRule[] = [];
  let exactFileRuleCount = 0;

  for (let i = 0; i < obj.rules.length; i += 1) {
    const r = obj.rules[i] as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') {
      return { ok: false, error: `rules[${i}] must be an object.` };
    }
    const ruleId = typeof r.id === 'string' && r.id.trim() !== '' ? r.id.trim() : `rule-${i + 1}`;
    const description = typeof r.description === 'string' && r.description.trim() !== '' ? r.description.trim().slice(0, 300) : undefined;
    const pathGlob = typeof r.pathGlob === 'string' && r.pathGlob.trim() !== '' ? r.pathGlob.trim() : undefined;
    const pathPrefix = typeof r.pathPrefix === 'string' && r.pathPrefix.trim() !== '' ? r.pathPrefix.trim() : undefined;
    const pathRegex = typeof r.pathRegex === 'string' && r.pathRegex.trim() !== '' ? r.pathRegex.trim() : undefined;
    const crateOrGroup = typeof r.crateOrGroup === 'string' && r.crateOrGroup.trim() !== '' ? r.crateOrGroup.trim() : undefined;
    const language = typeof r.language === 'string' && r.language.trim() !== '' ? r.language.trim() : undefined;
    const placement = typeof r.placement === 'string' && r.placement.trim() !== '' ? r.placement.trim() : undefined;

    const capIds = Array.isArray(r.capabilityIds)
      ? [...new Set(r.capabilityIds.filter((c): c is string => typeof c === 'string' && c.trim() !== '').map((c) => c.trim()))]
      : [];

    // SEC-5 / RFC5-16: screen EVERY rule field at ingest before admitting or broadcasting the classifier!
    const ruleFieldsToScreen = [
      ruleId,
      description,
      pathGlob,
      pathPrefix,
      pathRegex,
      crateOrGroup,
      language,
      placement,
      ...capIds,
    ];
    for (const field of ruleFieldsToScreen) {
      if (field !== undefined && !screenTextFailClosed(field).ok) {
        return { ok: false, error: `SEC-5 fail-closed: rules[${i}] contains secret or unclassifiable text.` };
      }
    }

    const safeRuleId = screenTextFailClosed(ruleId).ok ? ruleId : SEC5_WITHHELD_PLACEHOLDER;

    if (!pathGlob && !pathPrefix && !pathRegex && !crateOrGroup && !language) {
      return {
        ok: false,
        error: `rules[${i}] ("${safeRuleId}") must declare at least one deterministic matcher: pathGlob, pathPrefix, pathRegex, crateOrGroup, or language.`,
      };
    }
    if (pathRegex !== undefined) {
      if (pathRegex.length > 200) {
        return { ok: false, error: `rules[${i}].pathRegex exceeds 200-char safety cap.` };
      }
      if (REDOS_NESTED_QUANTIFIER_RE.test(pathRegex)) {
        return { ok: false, error: `rules[${i}].pathRegex contains disallowed nested quantifiers (ReDoS guard).` };
      }
      try {
        new RegExp(pathRegex, 'u');
      } catch {
        // SEC-5: never echo raw pathRegex or JS RegExp error message containing raw regex text!
        return { ok: false, error: `rules[${i}].pathRegex is invalid regular expression syntax.` };
      }
    }

    if (capIds.length === 0) {
      return { ok: false, error: `rules[${i}] ("${safeRuleId}") requires a non-empty "capabilityIds" array.` };
    }

    // Heuristic check: detect LLM-generated 1-to-1 hardcoded file path lists pretending to be deterministic rules.
    const looksLikeExactFile =
      !crateOrGroup &&
      !pathRegex &&
      !language &&
      ((pathGlob !== undefined && !pathGlob.includes('*') && !pathGlob.includes('?')) ||
        (pathPrefix !== undefined && /\.[a-z0-9]{1,5}$/iu.test(pathPrefix)));
    if (looksLikeExactFile) exactFileRuleCount += 1;

    rules.push({
      id: ruleId,
      ...(description !== undefined ? { description } : {}),
      ...(pathGlob !== undefined ? { pathGlob } : {}),
      ...(pathPrefix !== undefined ? { pathPrefix } : {}),
      ...(pathRegex !== undefined ? { pathRegex } : {}),
      ...(crateOrGroup !== undefined ? { crateOrGroup } : {}),
      ...(language !== undefined ? { language } : {}),
      capabilityIds: capIds,
      ...(placement !== undefined ? { placement } : {}),
      ...(r.overrideExisting === true ? { overrideExisting: true } : {}),
    });
  }

  if (rules.length >= 12 && exactFileRuleCount / rules.length > 0.65) {
    warnings.push(
      `Detected ${exactFileRuleCount}/${rules.length} exact single-file rules. Prefer concise pathGlob/pathPrefix/crateOrGroup rules checked into the repo so new files classify automatically without spending LLM tokens per commit.`,
    );
  }

  const minBar =
    obj.minClassificationBar !== undefined ? normalizeMinClassificationBar(obj.minClassificationBar) : undefined;

  return {
    ok: true,
    spec: {
      schemaVersion: obj.schemaVersion === 'map-classifier-rules/1.0' ? 'map-classifier-rules/1.0' : 'orrery-domain-classifier/1.0',
      id,
      name,
      kind,
      ...(version !== undefined ? { version } : {}),
      ...(adoptionRef !== undefined ? { adoptionRef } : {}),
      ...(author !== undefined ? { author } : {}),
      ...(sourceFile !== undefined ? { sourceFile } : {}),
      ...(minBar !== undefined ? { minClassificationBar: minBar } : {}),
      rules,
    },
    warnings,
  };
}

/**
 * Evaluates domain/capability classification coverage across all observed code
 * files (`resourceKind === 'code'`) against the configured minimum bar.
 */
export function evaluateClassificationCoverage(
  snapshot: OrrerySnapshot,
  minBar = DEFAULT_MIN_CLASSIFICATION_BAR,
  classifierMeta?: {
    readonly id: string | null;
    readonly kind: ClassificationCoverageReport['classifierKind'];
    readonly digest: string | null;
  },
): ClassificationCoverageReport {
  const effectiveMinBar = normalizeMinClassificationBar(minBar);
  const declaredCaps = new Set(snapshot.capabilities.map((c) => c.id));
  // SEC-5 / REQ-006 S2: exclude secret-excluded and unclassifiable files (both path AND group) BEFORE
  // counting totals so `unclassifiedCodeFiles - sum(unclassifiedByGroup.count)` NEVER leaks sub-threshold secret counts!
  const codeFiles = snapshot.files.filter(
    (f) =>
      f.resourceKind === 'code' &&
      !isSecretExcludedPath(f.path, snapshot) &&
      screenTextFailClosed(f.path).ok &&
      screenTextFailClosed(groupForFile(f)).ok,
  );

  let classifiedCodeFiles = 0;
  const gapsByGroup = new Map<string, string[]>();

  for (const file of codeFiles) {
    const validCaps = file.capabilityIds.filter((id) => declaredCaps.has(id));
    if (validCaps.length > 0) {
      classifiedCodeFiles += 1;
    } else {
      const rawGrp = groupForFile(file);
      const screenedGrp = screenTextFailClosed(rawGrp);
      if (!screenedGrp.ok) continue;
      const list = gapsByGroup.get(screenedGrp.text);
      if (list) list.push(file.path);
      else gapsByGroup.set(screenedGrp.text, [file.path]);
    }
  }

  const totalCodeFiles = codeFiles.length;
  const unclassifiedCodeFiles = totalCodeFiles - classifiedCodeFiles;
  const applicable = totalCodeFiles > 0;
  const coverageRatio = applicable ? round4(classifiedCodeFiles / totalCodeFiles) : 0;
  const meetsBar = applicable && coverageRatio >= effectiveMinBar - 1e-9;

  const unclassifiedByGroup: UnclassifiedGroupGap[] = [...gapsByGroup.entries()]
    .map(([group, paths]) => {
      const sorted = [...paths].sort(cmp);
      return { group, count: sorted.length, samplePaths: sorted.slice(0, 6) };
    })
    .sort((a, b) => b.count - a.count || cmp(a.group, b.group));

  const hasAnyDeterministic = codeFiles.some((f) => f.mappingSource === 'deterministic-classifier');
  const hasAnyHeader = codeFiles.some((f) => f.mappingSource === 'header-citation');
  const inferredKind: ClassificationCoverageReport['classifierKind'] =
    classifierMeta?.kind ??
    (hasAnyDeterministic ? 'deterministic-rules' : hasAnyHeader ? 'header-citation-only' : 'none');

  const safeClassifierId =
    classifierMeta?.id !== undefined && classifierMeta.id !== null
      ? screenTextFailClosed(classifierMeta.id).ok
        ? classifierMeta.id
        : SEC5_WITHHELD_PLACEHOLDER
      : null;

  return {
    totalCodeFiles,
    classifiedCodeFiles,
    unclassifiedCodeFiles,
    coverageRatio,
    minBar: effectiveMinBar,
    meetsBar,
    applicable,
    unclassifiedByGroup,
    classifierId: safeClassifierId,
    classifierKind: inferredKind,
    classifierDigest: classifierMeta?.digest ?? null,
  };
}

/**
 * Generates deterministic starter rule skeletons for uncovered directory/crate
 * groups so an agent or owner can check in a reusable rule file instead of
 * hand-labeling individual files per commit.
 */
export function suggestStarterRulesForGaps(
  coverage: ClassificationCoverageReport,
): readonly DomainClassifierRule[] {
  return coverage.unclassifiedByGroup
    .filter((gap) => screenTextFailClosed(gap.group).ok)
    .slice(0, 8)
    .map((gap) => ({
      id: `classify-${gap.group.replace(/[^a-z0-9]+/giu, '-').toLowerCase()}`,
      description: `Map ${gap.count} unclassified code file(s) in ${gap.group} to a declared capability`,
      pathPrefix: gap.group.endsWith('/') ? gap.group : `${gap.group}/`,
      capabilityIds: ['<choose-declared-capability-id>'],
    }));
}

/**
 * Applies a deterministic rule-based DomainClassifierSpec across a snapshot
 * (zero LLM tokens, deterministic on any commit hash) and checks the result
 * against the configurable minimum classification bar (default 90%).
 */
export function applyDeterministicClassifier(
  snapshot: OrrerySnapshot,
  spec: DomainClassifierSpec,
  options?: { readonly minBar?: number; readonly enforceBar?: boolean },
): ClassifierApplicationResult {
  const effectiveMinBar = normalizeMinClassificationBar(
    options?.minBar ?? spec.minClassificationBar ?? DEFAULT_MIN_CLASSIFICATION_BAR,
  );
  const enforceBar = options?.enforceBar ?? true;
  const declaredCaps = new Set(snapshot.capabilities.map((c) => c.id));
  const specDigest = sha256Hex(JSON.stringify(spec)).slice(0, 16);

  const warnings: string[] = [];
  if (spec.kind === 'ad-hoc-per-commit') {
    const baseCoverage = evaluateClassificationCoverage(snapshot, effectiveMinBar);
    return {
      ok: false,
      snapshot,
      coverage: baseCoverage,
      warnings: [`RFC9-55 fail-closed: ad-hoc-per-commit refused; ${DETERMINISTIC_CLASSIFIER_GUIDANCE}`],
      error: `RFC9-55 fail-closed: kind "ad-hoc-per-commit" is refused. ${DETERMINISTIC_CLASSIFIER_GUIDANCE}`,
      guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
      starterRuleSuggestions: suggestStarterRulesForGaps(baseCoverage),
    };
  }

  // Flag any rule targeting an unknown capability slug immediately (SEC-5 screened).
  for (const rule of spec.rules) {
    const safeRuleId = screenTextFailClosed(rule.id).ok ? rule.id : SEC5_WITHHELD_PLACEHOLDER;
    for (const cid of rule.capabilityIds) {
      if (!declaredCaps.has(cid)) {
        const safeCid = screenTextFailClosed(cid).ok ? cid : SEC5_WITHHELD_PLACEHOLDER;
        warnings.push(`Rule "${safeRuleId}" references undeclared capability "${safeCid}" (ignored until declared in snapshot.capabilities).`);
      }
    }
  }

  const compiledRules = spec.rules.map((rule) => {
    let re: RegExp | null = null;
    if (rule.pathRegex !== undefined) {
      if (rule.pathRegex.length <= 200 && !REDOS_NESTED_QUANTIFIER_RE.test(rule.pathRegex)) {
        try {
          re = new RegExp(rule.pathRegex, 'u');
        } catch {
          re = null;
        }
      }
    }
    return { rule, re };
  });

  const nextFiles: OrrerySnapshotFile[] = snapshot.files
    .filter((file) => !isSecretExcludedPath(file.path, snapshot) && screenTextFailClosed(file.path).ok)
    .map((file) => {
      if (file.resourceKind !== 'code') {
        return file;
      }
      const existingValidCaps = file.capabilityIds.filter((id) => declaredCaps.has(id));
      for (const { rule, re } of compiledRules) {
        if (existingValidCaps.length > 0 && rule.overrideExisting !== true) {
          continue;
        }
        if (rule.pathRegex !== undefined && re === null) continue;
        if (!matchesRule(file, rule, re)) continue;
      const validRuleCaps = rule.capabilityIds.filter((id) => declaredCaps.has(id));
      if (validRuleCaps.length === 0) continue;

      const mergedCaps =
        rule.overrideExisting === true
          ? [...new Set(validRuleCaps)].sort(cmp)
          : [...new Set([...existingValidCaps, ...validRuleCaps])].sort(cmp);
      // RFC9-20: NEVER silently inject 'shared-infrastructure' on multi-cap rules;
      // without an explicit placement, multi-cap files honestly surface as placement-undeclared!
      const nextPlacements =
        rule.placement !== undefined ? [rule.placement] : file.declaredPlacements;

      return {
        ...file,
        capabilityIds: mergedCaps,
        ...(nextPlacements !== undefined ? { declaredPlacements: nextPlacements } : {}),
        mappingSource: 'deterministic-classifier',
        matchedClassifierRuleId: rule.id,
      };
    }
    return file;
  });

  const nextSnapshot: OrrerySnapshot = {
    ...snapshot,
    files: nextFiles,
  };

  const coverage = evaluateClassificationCoverage(nextSnapshot, effectiveMinBar, {
    id: spec.id,
    kind: spec.kind,
    digest: specDigest,
  });

  if (enforceBar && !coverage.meetsBar) {
    const pct = (coverage.coverageRatio * 100).toFixed(1);
    const barPct = (coverage.minBar * 100).toFixed(0);
    const gapSummary = coverage.unclassifiedByGroup.map((g) => `${g.group} (${g.count})`).join(', ');
    return {
      ok: false,
      snapshot: nextSnapshot,
      coverage,
      warnings,
      error: `Classification coverage ${pct}% (${coverage.classifiedCodeFiles}/${coverage.totalCodeFiles}) is below the required minimum bar of ${barPct}%. Unclassified groups: ${gapSummary}.`,
      guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
      starterRuleSuggestions: suggestStarterRulesForGaps(coverage),
    };
  }

  return {
    ok: true,
    snapshot: nextSnapshot,
    coverage,
    warnings,
  };
}

export interface ClassifierDiagnosticTabularRow {
  readonly rowKind: 'coverage-summary' | 'unclassified-group';
  readonly group: string;
  readonly classifiedCodeFiles: number | null;
  readonly unclassifiedCodeFiles: number;
  readonly totalCodeFiles: number | null;
  readonly coverageRatio: number | null;
  readonly minBar: number;
  readonly meetsBar: boolean;
  readonly classifierId: string | null;
  readonly classifierVersion: string | null;
  readonly adoptionRef: string | null;
  readonly samplePaths: readonly string[];
}

/**
 * Co-equal tabular/machine rows for classifier coverage & unmapped directory
 * diagnostics (REQ-orrery-map-surface-011 S1, RFC9-46, SEC-5 screened).
 */
export function buildClassifierTabularRows(
  coverage: ClassificationCoverageReport,
  spec?: DomainClassifierSpec | null,
): readonly ClassifierDiagnosticTabularRow[] {
  const safeVersion = spec?.version && screenTextFailClosed(spec.version).ok ? spec.version : null;
  const safeAdoption = spec?.adoptionRef && screenTextFailClosed(spec.adoptionRef).ok ? spec.adoptionRef : null;
  const rows: ClassifierDiagnosticTabularRow[] = [
    {
      rowKind: 'coverage-summary',
      group: '(in-scope code summary)',
      classifiedCodeFiles: coverage.classifiedCodeFiles,
      unclassifiedCodeFiles: coverage.unclassifiedCodeFiles,
      totalCodeFiles: coverage.totalCodeFiles,
      coverageRatio: coverage.coverageRatio,
      minBar: coverage.minBar,
      meetsBar: coverage.meetsBar,
      classifierId: coverage.classifierId,
      classifierVersion: safeVersion,
      adoptionRef: safeAdoption,
      samplePaths: [],
    },
  ];
  for (const gap of coverage.unclassifiedByGroup) {
    if (!screenTextFailClosed(gap.group).ok) continue;
    rows.push({
      rowKind: 'unclassified-group',
      group: gap.group,
      classifiedCodeFiles: null,
      unclassifiedCodeFiles: gap.count,
      totalCodeFiles: null,
      coverageRatio: null,
      minBar: coverage.minBar,
      meetsBar: coverage.meetsBar,
      classifierId: coverage.classifierId,
      classifierVersion: safeVersion,
      adoptionRef: safeAdoption,
      samplePaths: gap.samplePaths.filter((p) => screenTextFailClosed(p).ok),
    });
  }
  return rows;
}
