/**
 * Per-codebase generated live-service helpers, deterministic classifier bootstrap,
 * timelapse milestone chapter detection, and Strict Data-Backed Delight living-city
 * channel calculations (REQ-orrery-map-surface-016, REQ-orrery-map-surface-017,
 * RFC9-26, RFC9-50, RFC9-55, RFC9-57).
 */
import { applyDeterministicClassifier, DEFAULT_MIN_CLASSIFICATION_BAR } from './classifier.js';
import { sha256Hex } from './hash.js';
import { requireRegisteredChannel } from './registry.js';
import { isSecretExcludedPath } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityBuilding,
  CityDistrict,
  CityProjection,
  ClassificationCoverageReport,
  DomainClassifierRule,
  DomainClassifierSpec,
  FreshnessState,
  OrreryCapability,
  OrrerySnapshot,
  OrrerySnapshotFile,
} from './types.js';

export const INSTANCE_MANIFEST_SCHEMA = 'orrery-instance/1.0' as const;
export const DEFAULT_CHURN_WINDOW_DAYS = 14;
export const DEFAULT_MILESTONE_PEAK_COUNT = 6;

export interface OrreryInstanceManifest {
  readonly schema: typeof INSTANCE_MANIFEST_SCHEMA;
  readonly slug: string;
  readonly instanceName: string;
  readonly projectName: string;
  readonly targetRepoPath: string;
  readonly port: number;
  readonly hostname: string;
  readonly lastObservedCommit: string | null;
  readonly observedAt: string;
  readonly freshness: FreshnessState;
  readonly freshnessReason: string | null;
  readonly requestedMaxCommits?: number | null;
  readonly declaredCommitRange?: {
    readonly scope: 'declared-commit-range';
    readonly maxCommits: number;
    readonly totalAvailableCommits: number;
    readonly capturedCommits: number;
    readonly omittedOlderCommits: number;
  } | null;
  readonly classifierAdoptionStatus: 'unadopted-scaffold' | 'adopted';
  readonly classifierPath: string;
  readonly snapshotPath: string;
  readonly timelapsePath: string;
  readonly mcpConfigPath: string;
  readonly k3sManifestPath: string;
  readonly refinementPromptPath: string | null;
}

export interface BootstrappedClassifierResult {
  readonly classifierSpec: DomainClassifierSpec & {
    readonly adoptionStatus: 'unadopted-scaffold';
    readonly pathDerivedDisclaimer: string;
  };
  readonly capabilities: readonly OrreryCapability[];
  readonly coverage: ClassificationCoverageReport;
  readonly refinementPrompt: string | null;
  readonly warnings: readonly string[];
}

export interface TimelapseMilestoneCommitInput {
  readonly index: number;
  readonly sha: string;
  readonly shortSha?: string;
  readonly date: string;
  readonly subject: string;
  readonly author?: string;
  readonly addedLoc?: number;
  readonly removedLoc?: number;
  readonly tags?: readonly string[];
  readonly newDistrictIds?: readonly string[];
  readonly newDistrictLabels?: readonly string[];
}

export type MilestoneKind = 'git-tag' | 'first-commit' | 'new-district' | 'peak-growth' | 'head';

export interface TimelapseMilestone {
  readonly index: number;
  readonly sha: string;
  readonly shortSha: string;
  readonly date: string;
  readonly kind: MilestoneKind;
  readonly label: string;
  readonly detail: string;
  readonly locDelta: number;
  readonly tags: readonly string[];
}

export interface LivingCityDistrictCue {
  readonly districtId: string;
  readonly greeneryTier: 0 | 1 | 2 | 3;
  readonly treeCount: number;
  readonly settledRatio: number;
  readonly pairedTestRatio: number;
  readonly hasDocBacking: boolean;
  readonly basis: string;
}

export interface LivingCityTrafficRoute {
  readonly edgeId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly fromDistrictId: string;
  readonly toDistrictId: string;
  readonly relation: 'observed-import' | 'declared-dependency' | 'structurally-related';
  readonly couplingWeight: number;
  readonly channelDisclosure: 'static-observed-coupling-not-runtime-trace';
}

export interface LivingCitySceneCues {
  readonly churnWindowDays: number;
  readonly recentChurnBuildingIds: readonly string[];
  readonly districtGreenery: Readonly<Record<string, LivingCityDistrictCue>>;
  readonly trafficRoutes: readonly LivingCityTrafficRoute[];
  readonly legendEntries: readonly {
    readonly channelId: string;
    readonly label: string;
    readonly formula: string;
    readonly unknownRule: string;
  }[];
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Derive a deterministic DNS-safe instance slug (e.g. `ontological` -> `orrery-ontological`).
 */
export function deriveInstanceSlug(rawNameOrPath: string): {
  readonly projectSlug: string;
  readonly instanceName: string;
} {
  const trimmed = rawNameOrPath.trim().replace(/\/+$/u, '');
  const base = trimmed.split(/[\\/]/u).filter(Boolean).pop() ?? 'project';
  const cleaned = base
    .toLowerCase()
    .replace(/\.git$/u, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  const projectSlug = cleaned || 'project';
  const instanceName = projectSlug.startsWith('orrery-') ? projectSlug : `orrery-${projectSlug}`;
  return { projectSlug, instanceName };
}

/**
 * Resolve the default external Orrery state directory (`$ORRERY_HOME`, else `$XDG_DATA_HOME/orrery`,
 * else `<homeDir>/.local/share/orrery`) so one-shot `orrery <repo>` never writes inside target repos (`SEC-4`).
 */
export function resolveDefaultOrreryHome(
  env: Readonly<Record<string, string | undefined>>,
  homeDir: string,
): string {
  const explicit = (env['ORRERY_HOME'] ?? '').trim();
  if (explicit) return explicit.replace(/\/+$/u, '') || explicit;
  const xdg = (env['XDG_DATA_HOME'] ?? '').trim();
  if (xdg) return `${xdg.replace(/\/+$/u, '')}/orrery`;
  const cleanHome = homeDir.trim().replace(/\/+$/u, '');
  return cleanHome ? `${cleanHome}/.local/share/orrery` : '.orrery-home';
}

export interface ManagedInstanceLocation {
  readonly projectSlug: string;
  readonly instanceName: string;
  readonly instanceDir: string;
  readonly alreadyInitialized: boolean;
  readonly collisionDisambiguated: boolean;
}

/**
 * Resolve a collision-safe instance directory under `orreryHome` for `realToplevel`.
 * Reuses the primary directory when it already tracks `realToplevel`; deterministically
 * disambiguates with an 8-hex path hash when a different repository owns the same basename.
 */
export function resolveManagedInstanceLocation(options: {
  readonly orreryHome: string;
  readonly realToplevel: string;
  readonly explicitSlug?: string;
  readonly readTargetRepoPathAt: (candidateDir: string) => string | null;
}): ManagedInstanceLocation {
  const { projectSlug, instanceName } = deriveInstanceSlug(options.explicitSlug || options.realToplevel);
  const home = options.orreryHome.replace(/\/+$/u, '');
  const primaryDir = `${home}/${instanceName}`;
  const existingTarget = options.readTargetRepoPathAt(primaryDir);
  if (existingTarget === null) {
    return {
      projectSlug,
      instanceName,
      instanceDir: primaryDir,
      alreadyInitialized: false,
      collisionDisambiguated: false,
    };
  }
  if (existingTarget === options.realToplevel) {
    return {
      projectSlug,
      instanceName,
      instanceDir: primaryDir,
      alreadyInitialized: true,
      collisionDisambiguated: false,
    };
  }
  const suffix = sha256Hex(options.realToplevel).slice(0, 8);
  const disambiguatedSlug = `${projectSlug}-${suffix}`;
  const disambiguatedName = `${instanceName}-${suffix}`;
  const disambiguatedDir = `${home}/${disambiguatedName}`;
  const disambigExisting = options.readTargetRepoPathAt(disambiguatedDir);
  return {
    projectSlug: disambiguatedSlug,
    instanceName: disambiguatedName,
    instanceDir: disambiguatedDir,
    alreadyInitialized: disambigExisting === options.realToplevel,
    collisionDisambiguated: true,
  };
}

function titleCaseSegment(segment: string): string {
  return segment
    .split(/[-_./]+/u)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function groupPrefixForBootstrap(file: OrrerySnapshotFile): {
  readonly capId: string;
  readonly label: string;
  readonly pathPrefix: string;
  readonly crateOrGroup?: string;
} | null {
  if (isSecretExcludedPath(file.path) || !screenTextFailClosed(file.path).ok) return null;
  const parts = file.path.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  if (file.crateOrGroup && file.crateOrGroup.trim() !== '' && file.crateOrGroup !== '(root)') {
    const rawGroup = file.crateOrGroup.trim();
    if (!screenTextFailClosed(rawGroup).ok) return null;
    const safeId = rawGroup.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '') || 'module';
    const prefix = parts.length >= 2 && (parts[0] === 'core' || parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'crates' || parts[0] === 'services')
      ? `${parts[0]}/${parts[1]}/`
      : parts.length >= 2
        ? `${parts[0]}/`
        : file.path;
    return {
      capId: `bootstrap-${safeId}`,
      label: `${titleCaseSegment(rawGroup)} (path-derived)`,
      pathPrefix: prefix,
      crateOrGroup: rawGroup,
    };
  }

  if (parts.length >= 2 && (parts[0] === 'core' || parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'crates' || parts[0] === 'services' || parts[0] === 'src')) {
    const seg = parts[0] === 'src' ? `src/${parts[1]}` : `${parts[0]}/${parts[1]}`;
    const safeId = seg.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
    return {
      capId: `bootstrap-${safeId}`,
      label: `${titleCaseSegment(seg)} (path-derived)`,
      pathPrefix: `${seg}/`,
    };
  }

  if (parts.length >= 2) {
    const seg = parts[0]!;
    const safeId = seg.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
    return {
      capId: `bootstrap-${safeId}`,
      label: `${titleCaseSegment(seg)} (path-derived)`,
      pathPrefix: `${seg}/`,
    };
  }

  return {
    capId: 'bootstrap-root',
    label: 'Root Modules (path-derived)',
    pathPrefix: file.path,
  };
}

/**
 * Build a strictly SEC-5-screened one-time agent prompt to refine an editable deterministic
 * classifier rule file above the configured bar (zero per-commit LLM tokens; RFC9-55, RFC5-14/16).
 */
export function buildClassifierRefinementPrompt(
  projectSlug: string,
  coverage: ClassificationCoverageReport,
  classifierPath: string,
): string {
  const safeSlug = screenTextFailClosed(projectSlug).ok ? projectSlug : SEC5_WITHHELD_PLACEHOLDER;
  const safeClassifierPath =
    !isSecretExcludedPath(classifierPath) && screenTextFailClosed(classifierPath).ok
      ? classifierPath
      : SEC5_WITHHELD_PLACEHOLDER;
  const pct = (coverage.coverageRatio * 100).toFixed(1);
  const barPct = (coverage.minBar * 100).toFixed(0);
  const screenedGroups = coverage.unclassifiedByGroup.slice(0, 12).map((gap) => {
    const safeGroup = screenTextFailClosed(gap.group).ok ? gap.group : SEC5_WITHHELD_PLACEHOLDER;
    const safeSamples = gap.samplePaths
      .slice(0, 4)
      .map((p) => (isSecretExcludedPath(p) || !screenTextFailClosed(p).ok ? SEC5_WITHHELD_PLACEHOLDER : p));
    return `- \`${safeGroup}\` (${gap.count} file(s)): ${safeSamples.map((s) => `\`${s}\``).join(', ')}`;
  });

  const lines = [
    `# Deterministic Classifier Refinement Prompt — ${safeSlug}`,
    '',
    `Current deterministic coverage: **${coverage.classifiedCodeFiles}/${coverage.totalCodeFiles} (${pct}%)** — target bar: **>= ${barPct}%**.`,
    `Editable deterministic rule file: \`${safeClassifierPath}\``,
    '',
    '## Instructions (RFC9-55 — Zero Hot-Path LLM Tokens)',
    '- Do **NOT** classify individual commit hashes or emit ad-hoc per-commit labels.',
    '- Instead, add or refine reusable deterministic rules (`pathPrefix`, `pathGlob`, `crateOrGroup`, or `language`) in the classifier file above.',
    '- Use plain literal engineering district names (no figurative or anthropomorphized metaphors per `RFC9-29`).',
    '- Mark the file adopted only through your governed adoption record (`VIS-4` / `RFC9-55`).',
    '',
    '## Unmapped Code Groups (SEC-5 Screened)',
    ...(screenedGroups.length > 0 ? screenedGroups : ['- None (all in-scope code files matched).']),
    '',
  ];
  return lines.join('\n');
}

/**
 * Auto-bootstrap an editable, explicitly unadopted deterministic classifier rule scaffold
 * from observed repository structure (`REQ-orrery-map-surface-016`, `RFC9-5`, `RFC9-14`, `RFC9-55`).
 */
export function bootstrapDeterministicClassifier(
  snapshot: OrrerySnapshot,
  options: {
    readonly projectSlug?: string;
    readonly minBar?: number;
    readonly classifierPath?: string;
  } = {},
): BootstrappedClassifierResult {
  const { projectSlug } = deriveInstanceSlug(options.projectSlug ?? snapshot.projectId);
  const minBar = options.minBar ?? DEFAULT_MIN_CLASSIFICATION_BAR;
  const classifierPath = options.classifierPath ?? 'classifier.json';

  const existingCapMap = new Map<string, OrreryCapability>();
  for (const cap of snapshot.capabilities) {
    existingCapMap.set(cap.id, cap);
  }

  const ruleByKey = new Map<string, DomainClassifierRule>();
  const bootstrappedCaps = new Map<string, OrreryCapability>();

  const codeFiles = snapshot.files
    .filter((f) => f.resourceKind === 'code' && !isSecretExcludedPath(f.path))
    .slice()
    .sort((a, b) => cmp(a.path, b.path));

  for (const file of codeFiles) {
    // Preserve already-declared capability mappings when present.
    if (file.capabilityIds.length > 0) continue;
    const derived = groupPrefixForBootstrap(file);
    if (!derived) continue;

    if (!existingCapMap.has(derived.capId) && !bootstrappedCaps.has(derived.capId)) {
      bootstrappedCaps.set(derived.capId, {
        id: derived.capId,
        name: derived.label,
        description: `Auto-bootstrapped path-derived scaffold (${derived.pathPrefix})`,
        declaredBy: 'orrery-init-bootstrap',
        adoptionState: 'unadopted-draft',
      });
    }

    const ruleKey = derived.crateOrGroup ? `group:${derived.crateOrGroup}` : `prefix:${derived.pathPrefix}`;
    if (!ruleByKey.has(ruleKey)) {
      const ruleId = `bootstrap-${sha256Hex(ruleKey).slice(0, 10)}`;
      ruleByKey.set(ruleKey, {
        id: ruleId,
        description: `Auto-bootstrapped unadopted path-derived rule for ${derived.label}`,
        ...(derived.crateOrGroup ? { crateOrGroup: derived.crateOrGroup } : { pathPrefix: derived.pathPrefix }),
        capabilityIds: [derived.capId],
      });
    }
  }

  const rules = [...ruleByKey.values()].sort((a, b) => cmp(a.id, b.id));
  const capabilities = [...snapshot.capabilities, ...[...bootstrappedCaps.values()].sort((a, b) => cmp(a.id, b.id))];

  const classifierSpec: BootstrappedClassifierResult['classifierSpec'] = {
    schemaVersion: 'orrery-domain-classifier/1.0',
    id: `${projectSlug}-bootstrap-scaffold`,
    name: `${titleCaseSegment(projectSlug)} Deterministic Classifier Scaffold (Unadopted)`,
    kind: 'deterministic-rules',
    version: '0.1.0-scaffold',
    author: 'orrery-init-bootstrap',
    sourceFile: classifierPath,
    minClassificationBar: minBar,
    adoptionStatus: 'unadopted-scaffold',
    pathDerivedDisclaimer: 'path-derived placement (unadopted scaffold; may move on refactor until adopted under RFC9-55)',
    rules,
  };

  const augmentedSnapshot: OrrerySnapshot = {
    ...snapshot,
    capabilities,
  };
  const applied = applyDeterministicClassifier(augmentedSnapshot, classifierSpec, {
    minBar,
    enforceBar: false,
  });

  const refinementPrompt = applied.coverage.meetsBar
    ? null
    : buildClassifierRefinementPrompt(projectSlug, applied.coverage, classifierPath);

  return {
    classifierSpec,
    capabilities,
    coverage: applied.coverage,
    refinementPrompt,
    warnings: [
      ...applied.warnings,
      ...(rules.length > 0
        ? ['Auto-bootstrapped classifier is explicitly marked unadopted-scaffold until governed adoption under RFC9-55.']
        : []),
    ],
  };
}

/**
 * Generate a credential-free `.mcp.json` snippet bound to a specific `orrery-<slug>` instance
 * (`REQ-orrery-map-surface-016`, `SEC-5`, `RFC5-5`, `RFC5-6`).
 */
export function buildInstanceMcpConfig(options: {
  readonly instanceName: string;
  readonly baseUrl: string;
  readonly mcpServerEntrypoint: string;
  readonly credentialEnvVar?: string;
  readonly credentialPathHint?: string;
}): Record<string, unknown> {
  const envVar = options.credentialEnvVar ?? 'ORRERY_AUTH_TOKEN';
  return {
    mcpServers: {
      [options.instanceName]: {
        command: 'node',
        args: [options.mcpServerEntrypoint],
        env: {
          ORRERY_SERVER_URL: options.baseUrl,
          ORRERY_INSTANCE_NAME: options.instanceName,
          [envVar]: `\${${envVar}}`,
          ...(options.credentialPathHint ? { ORRERY_CREDENTIAL_FILE: options.credentialPathHint } : {}),
        },
        notes: 'Credential-free template (RFC5-6/SEC-5): supply ORRERY_AUTH_TOKEN via environment or local secret store; never commit plaintext tokens.',
      },
    },
  };
}

function assertSafeYamlScalar(value: string, fieldName: string): string {
  if (/[\r\n\0]/u.test(value) || value.trim() === '') {
    throw new Error(`Invalid k3s manifest ${fieldName}: control characters or empty values are forbidden.`);
  }
  return value.trim();
}

/**
 * Generate a declarative, non-deployed k3s Deployment + Service + Envoy + Authentik template
 * for `orrery-<slug>` (`REQ-orrery-map-surface-016`, D19 edge-delegated authn, `NG-6`).
 */
export function buildK3sEnvoyAuthentikManifest(options: {
  readonly instanceName: string;
  readonly projectSlug: string;
  readonly hostname: string;
  readonly port: number;
  readonly image?: string;
}): string {
  const instanceName = assertSafeYamlScalar(options.instanceName, 'instanceName');
  const projectSlug = assertSafeYamlScalar(options.projectSlug, 'projectSlug');
  const hostname = assertSafeYamlScalar(options.hostname, 'hostname');
  const image = assertSafeYamlScalar(options.image ?? 'ghcr.io/tzeusy-org/syzygy-orrery:dev', 'image');
  return [
    `# Declarative k3s + Envoy/Authentik edge-authn template for ${instanceName}`,
    '# Governance notice (VIS-4 Owner-Class 4 / D19 / NG-6):',
    '#   Emitting this template does NOT deploy the workload or authorize exposure beyond the tailnet.',
    '#   App listener binds strictly loopback inside the pod and is reachable ONLY through the Envoy + Authentik edge boundary.',
    '---',
    'apiVersion: apps/v1',
    'kind: Deployment',
    'metadata:',
    `  name: ${instanceName}`,
    '  labels:',
    '    app.kubernetes.io/name: orrery',
    `    app.kubernetes.io/instance: ${instanceName}`,
    `    orrery.syzygy.dev/project: ${projectSlug}`,
    'spec:',
    '  replicas: 1',
    '  selector:',
    '    matchLabels:',
    `      app.kubernetes.io/instance: ${instanceName}`,
    '  template:',
    '    metadata:',
    '      labels:',
    '        app.kubernetes.io/name: orrery',
    `        app.kubernetes.io/instance: ${instanceName}`,
    '    spec:',
    '      containers:',
    '        - name: orrery',
    `          image: ${image}`,
    '          env:',
    `            - name: ORRERY_INSTANCE_NAME`,
    `              value: "${instanceName}"`,
    '            - name: ORRERY_BIND_HOST',
    '              value: "127.0.0.1"',
    '            - name: ORRERY_PORT',
    `              value: "${options.port}"`,
    '            - name: ORRERY_EDGE_AUTHN',
    '              value: "envoy-authentik"',
    '          ports:',
    `            - containerPort: ${options.port}`,
    '              name: http-loopback',
    '        - name: envoy-authentik-sidecar',
    '          image: envoyproxy/envoy:v1.31-latest',
    '          ports:',
    '            - containerPort: 8443',
    '              name: https-edge',
    '---',
    'apiVersion: v1',
    'kind: Service',
    'metadata:',
    `  name: ${instanceName}`,
    'spec:',
    '  selector:',
    `    app.kubernetes.io/instance: ${instanceName}`,
    '  ports:',
    '    - name: https-edge',
    '      port: 443',
    '      targetPort: 8443',
    '---',
    `# Envoy VirtualHost hostname: ${hostname}`,
    `# Authentik outpost ext_authz enforces owner identity on all routes except /api/liveness.`,
    '',
  ].join('\n');
}

/**
 * Deterministic milestone chapter detector for timelapse history (`REQ-orrery-map-surface-017`, `VIS-7`).
 * Selects:
 *   1. First commit (index 0)
 *   2. Every commit carrying a git tag
 *   3. First commit introducing each new capability/district
 *   4. Top-K peak LOC-delta commits (deterministic tie-break: delta desc, index asc, sha asc)
 *   5. Final HEAD commit
 */
export function computeTimelapseMilestones(
  commits: readonly TimelapseMilestoneCommitInput[],
  options: { readonly maxPeakCommits?: number } = {},
): readonly TimelapseMilestone[] {
  if (commits.length === 0) return [];
  const maxPeaks = Math.max(0, options.maxPeakCommits ?? DEFAULT_MILESTONE_PEAK_COUNT);

  const byIndex = new Map<number, TimelapseMilestone>();

  const register = (commit: TimelapseMilestoneCommitInput, kind: MilestoneKind, label: string, detail: string) => {
    const locDelta = Math.abs(commit.addedLoc ?? 0) + Math.abs(commit.removedLoc ?? 0);
    const shortSha = commit.shortSha ?? commit.sha.slice(0, 7);
    const safeSubject = screenTextFailClosed(commit.subject).ok ? commit.subject : SEC5_WITHHELD_PLACEHOLDER;
    const safeLabel = screenTextFailClosed(label).ok ? label : SEC5_WITHHELD_PLACEHOLDER;
    const safeDetail = screenTextFailClosed(detail || safeSubject).ok ? (detail || safeSubject) : SEC5_WITHHELD_PLACEHOLDER;
    const existing = byIndex.get(commit.index);
    const priority: Record<MilestoneKind, number> = {
      'git-tag': 5,
      'first-commit': 4,
      head: 4,
      'new-district': 3,
      'peak-growth': 2,
    };
    if (!existing || priority[kind] > priority[existing.kind]) {
      byIndex.set(commit.index, {
        index: commit.index,
        sha: commit.sha,
        shortSha,
        date: commit.date,
        kind,
        label: safeLabel,
        detail: safeDetail,
        locDelta,
        tags: commit.tags ? [...commit.tags] : [],
      });
    }
  };

  // 1. First commit
  const first = commits[0]!;
  register(first, 'first-commit', 'Initial commit', first.subject);

  // 2. Git tags & 3. First district introductions
  const seenDistricts = new Set<string>();
  for (const commit of commits) {
    if (commit.tags && commit.tags.length > 0) {
      const sortedTags = [...commit.tags].sort(cmp);
      register(commit, 'git-tag', `Tag ${sortedTags[0]}`, `${sortedTags.join(', ')} — ${commit.subject}`);
    }
    const newIds = commit.newDistrictIds ?? [];
    const newLabels = commit.newDistrictLabels ?? [];
    const freshLabels: string[] = [];
    for (let i = 0; i < newIds.length; i += 1) {
      const id = newIds[i]!;
      if (!seenDistricts.has(id)) {
        seenDistricts.add(id);
        freshLabels.push(newLabels[i] ?? id);
      }
    }
    if (freshLabels.length > 0 && commit.index > 0) {
      const headline = freshLabels.length === 1
        ? `New district: ${freshLabels[0]}`
        : `New districts: ${freshLabels[0]} (+${freshLabels.length - 1})`;
      register(commit, 'new-district', headline, commit.subject);
    }
  }

  // 4. Top-K peak LOC-delta commits (deterministic tie-break: locDelta desc, index asc, sha asc)
  if (maxPeaks > 0) {
    const candidates = commits
      .filter((c) => c.index > 0 && c.index < commits.length - 1)
      .map((c) => ({
        commit: c,
        delta: Math.abs(c.addedLoc ?? 0) + Math.abs(c.removedLoc ?? 0),
      }))
      .filter((x) => x.delta > 0)
      .sort((a, b) => {
        if (b.delta !== a.delta) return b.delta - a.delta;
        if (a.commit.index !== b.commit.index) return a.commit.index - b.commit.index;
        return cmp(a.commit.sha, b.commit.sha);
      });

    let addedPeaks = 0;
    for (const item of candidates) {
      if (addedPeaks >= maxPeaks) break;
      if (byIndex.has(item.commit.index)) continue;
      const plus = item.commit.addedLoc ?? 0;
      const minus = item.commit.removedLoc ?? 0;
      register(
        item.commit,
        'peak-growth',
        `Major change (+${plus}/-${minus} LOC)`,
        item.commit.subject,
      );
      addedPeaks += 1;
    }
  }

  // 5. Final HEAD commit
  if (commits.length > 1) {
    const last = commits[commits.length - 1]!;
    register(last, 'head', 'Latest commit (HEAD)', last.subject);
  }

  return [...byIndex.values()].sort((a, b) => a.index - b.index);
}

/**
 * Pure deterministic `RFC9-26`-registered living-city cue computation (`REQ-orrery-map-surface-017`, `RFC9-50`):
 * - Recent-churn activity cranes: buildings modified within `churnWindowDays` (or timelapse delta sets),
 *   strictly distinct from `RFC9-32` Execution scaffolding and `RFC9-56` speculative wireframes.
 * - Non-status-bearing plaza greenery: strictly monotonic in measured test/doc/stability signals,
 *   strictly `0` on Unknown/unmapped/untested districts (`VIS-2`, `RFC9-33`).
 * - Static dependency-road traffic routes: observed static edges only (`channelDisclosure: static-observed-coupling-not-runtime-trace`),
 *   strictly zero on Unknown/unmeasured districts.
 */
export function computeLivingCityCues(
  projection: CityProjection,
  options: {
    readonly churnWindowDays?: number;
    readonly deltaAddedIds?: ReadonlySet<string> | null;
    readonly deltaChangedIds?: ReadonlySet<string> | null;
    readonly maxTrafficRoutes?: number;
    readonly maxCranes?: number;
  } = {},
): LivingCitySceneCues {
  const churnWindowDays = Math.max(1, options.churnWindowDays ?? DEFAULT_CHURN_WINDOW_DAYS);
  const maxTrafficRoutes = Math.max(0, options.maxTrafficRoutes ?? 48);
  const maxCranes = Math.max(0, options.maxCranes ?? 16);

  const buildingById = new Map<string, CityBuilding>();
  const buildingsByDistrict = new Map<string, CityBuilding[]>();
  const unknownDistrictIds = new Set<string>();

  const nonMeasuredKinds = new Set<CityDistrict['kind']>([
    'unmapped',
    'placement-undeclared',
    'contradiction',
    'unadopted-draft',
    'retired-ghost',
  ]);
  for (const district of projection.districts) {
    buildingsByDistrict.set(district.id, []);
    if (
      nonMeasuredKinds.has(district.kind) ||
      district.vacantSpec ||
      district.reservedFuture ||
      district.unadopted ||
      district.retired ||
      district.conflictMarker ||
      district.observedCount === 0
    ) {
      unknownDistrictIds.add(district.id);
    }
  }

  const recentChurnCandidates: { readonly id: string; readonly delta: boolean; readonly days: number; readonly commits: number }[] = [];
  for (const b of projection.buildings) {
    buildingById.set(b.id, b);
    const list = buildingsByDistrict.get(b.districtId);
    if (list) list.push(b);

    if (b.epistemicLabel === 'unknown' || unknownDistrictIds.has(b.districtId)) {
      continue;
    }
    const inTimelapseDelta = Boolean(
      options.deltaAddedIds?.has(b.id) ||
        options.deltaAddedIds?.has(b.fileId) ||
        options.deltaChangedIds?.has(b.id) ||
        options.deltaChangedIds?.has(b.fileId),
    );
    const inRecentWindow = b.lastCommitDaysAgo !== null && b.lastCommitDaysAgo <= churnWindowDays;
    if (inTimelapseDelta || inRecentWindow) {
      recentChurnCandidates.push({
        id: b.id,
        delta: inTimelapseDelta,
        days: b.lastCommitDaysAgo ?? churnWindowDays,
        commits: b.commitCount ?? 0,
      });
    }
  }
  recentChurnCandidates.sort((a, b) => {
    if (a.delta !== b.delta) return a.delta ? -1 : 1;
    if (a.days !== b.days) return a.days - b.days;
    if (b.commits !== a.commits) return b.commits - a.commits;
    return cmp(a.id, b.id);
  });
  const recentChurnBuildingIds = recentChurnCandidates.slice(0, maxCranes).map((c) => c.id);

  const districtGreenery: Record<string, LivingCityDistrictCue> = {};
  for (const district of projection.districts) {
    const members = buildingsByDistrict.get(district.id) ?? [];
    if (unknownDistrictIds.has(district.id) || district.kind === 'vault') {
      districtGreenery[district.id] = {
        districtId: district.id,
        greeneryTier: 0,
        treeCount: 0,
        settledRatio: 0,
        pairedTestRatio: 0,
        hasDocBacking: false,
        basis: unknownDistrictIds.has(district.id)
          ? 'Unknown/unmapped/unmeasured district — strictly zero greenery (VIS-2 / RFC9-50)'
          : 'Vault annex — zero maturity greenery',
      };
      continue;
    }

    const codeMembers = members.filter((m) => m.resourceKind === 'code' && m.epistemicLabel !== 'unknown');
    const docMembers = members.filter((m) => (m.resourceKind === 'doc' || m.resourceKind === 'spec') && m.epistemicLabel !== 'unknown');
    const hasDocBacking = docMembers.length > 0 || district.docCount > 0;

    if (codeMembers.length === 0) {
      districtGreenery[district.id] = {
        districtId: district.id,
        greeneryTier: 0,
        treeCount: 0,
        settledRatio: 0,
        pairedTestRatio: 0,
        hasDocBacking,
        basis: 'Zero measured code files — zero greenery',
      };
      continue;
    }

    const measuredTestMembers = codeMembers.filter((m) => m.hasPairedTest !== null);
    const pairedTests = measuredTestMembers.filter((m) => m.hasPairedTest === true).length;
    const pairedTestRatio = measuredTestMembers.length > 0 ? pairedTests / measuredTestMembers.length : 0;

    const measuredRecencyMembers = codeMembers.filter((m) => m.lastCommitDaysAgo !== null);
    const settledCount = measuredRecencyMembers.filter((m) => (m.lastCommitDaysAgo ?? 0) > churnWindowDays).length;
    const settledRatio = measuredRecencyMembers.length > 0 ? settledCount / measuredRecencyMembers.length : 0;

    // Monotonic non-status-bearing maturity score (0..1); requires real paired-test or doc backing (N-1: strictly 0 on untested+undocumented districts).
    const score =
      (pairedTestRatio * 0.5) +
      (settledRatio * 0.35) +
      (hasDocBacking ? 0.15 : 0);

    let greeneryTier: 0 | 1 | 2 | 3 = 0;
    if (pairedTests > 0 || hasDocBacking) {
      if (score >= 0.72) greeneryTier = 3;
      else if (score >= 0.45) greeneryTier = 2;
      else if (score >= 0.22) greeneryTier = 1;
    }
    const treeCount = greeneryTier === 0 ? 0 : greeneryTier * 2 + Math.min(4, Math.floor(codeMembers.length / 4));

    districtGreenery[district.id] = {
      districtId: district.id,
      greeneryTier,
      treeCount,
      settledRatio: Math.round(settledRatio * 1000) / 1000,
      pairedTestRatio: Math.round(pairedTestRatio * 1000) / 1000,
      hasDocBacking,
      basis: `Non-status-bearing plaza maturity (${Math.round(pairedTestRatio * 100)}% paired tests, ${Math.round(settledRatio * 100)}% settled >${churnWindowDays}d${hasDocBacking ? ', doc-backed' : ''})`,
    };
  }

  const staticEdgeRelations = new Set(['observed-import', 'declared-dependency', 'structurally-related']);
  const trafficRoutes: LivingCityTrafficRoute[] = [];
  for (const edge of projection.edges) {
    if (edge.epistemicLabel !== 'observed') continue;
    if (!staticEdgeRelations.has(edge.relation)) continue;
    const fromB = buildingById.get(edge.fromId);
    const toB = buildingById.get(edge.toId);
    if (!fromB || !toB) continue;
    if (fromB.epistemicLabel === 'unknown' || toB.epistemicLabel === 'unknown') continue;
    if (unknownDistrictIds.has(fromB.districtId) || unknownDistrictIds.has(toB.districtId)) continue;
    const couplingWeight = Math.max(1, fromB.importCount + toB.importedByCount);
    trafficRoutes.push({
      edgeId: edge.id,
      fromId: edge.fromId,
      toId: edge.toId,
      fromDistrictId: fromB.districtId,
      toDistrictId: toB.districtId,
      relation: edge.relation as LivingCityTrafficRoute['relation'],
      couplingWeight,
      channelDisclosure: 'static-observed-coupling-not-runtime-trace',
    });
  }

  trafficRoutes.sort((a, b) => {
    if (b.couplingWeight !== a.couplingWeight) return b.couplingWeight - a.couplingWeight;
    return cmp(a.edgeId, b.edgeId);
  });

  const craneChannel = requireRegisteredChannel('diorama-recent-churn-crane', {
    windowOverride: `${churnWindowDays}d-from-asOfInstant`,
  });
  const trafficChannel = requireRegisteredChannel('diorama-static-road-traffic');
  const greeneryChannel = requireRegisteredChannel('diorama-plaza-maturity-greenery', {
    windowOverride: `${churnWindowDays}d-settled-threshold`,
  });

  return {
    churnWindowDays,
    recentChurnBuildingIds,
    districtGreenery,
    trafficRoutes: trafficRoutes.slice(0, maxTrafficRoutes),
    legendEntries: [
      {
        channelId: craneChannel.id,
        label: `${craneChannel.title} (<= ${churnWindowDays}d)`,
        formula: craneChannel.legendSummary,
        unknownRule: craneChannel.unknownBehavior,
      },
      {
        channelId: trafficChannel.id,
        label: trafficChannel.title,
        formula: trafficChannel.legendSummary,
        unknownRule: trafficChannel.unknownBehavior,
      },
      {
        channelId: greeneryChannel.id,
        label: greeneryChannel.title,
        formula: greeneryChannel.legendSummary,
        unknownRule: greeneryChannel.unknownBehavior,
      },
    ],
  };
}
