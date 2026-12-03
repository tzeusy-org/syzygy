// Project-shape source manifest — PWB-REQ-001 phase A discovery.
//
// Derives the revision-bound, closed source-path population of the one
// configured Butlers repository from (a) exact Git tree metadata and (b)
// the two index bodies the adopted secret policy's `sourceAdmission.phaseA`
// allows: the fixed root index and each declared pillar's README index.
// The four population rules are the signed spec's reader definition:
//
//   1. the five pillar roots named by the root index;
//   2. the files named by each pillar's own README index, restricted to
//      that pillar root (narrative links do not recurse);
//   3. baseline `openspec/specs/<one-directory>/spec.md` Git-tree entries;
//   4. top-level `roster/<one-directory>/butler.toml` entries, plus that
//      directory's `MANIFESTO.md` when present.
//
// The manifest is observation scope, not a copy of Butlers facts: it
// records paths, source rules, extraction classes, tree anchors and a
// sha256 over its canonical bytes. The population never shrinks on a
// failure — a named file absent at the revision, an unreadable index or an
// undeclared pillar is recorded with its reason and stays counted.
//
// This module reads nothing itself. Index bodies arrive through the
// injected `readSeed`, which the observer (slice P2.2) supplies only after
// the PWB-REQ-005 gate admits, and only for the paths listed in
// `phaseAReads`. Rules 3 and 4 use tree metadata alone.

import { deepFreeze, isRecord, sha256 } from '@syzygy/support';

import {
  indexGitTree,
  normalizeRepositoryPath,
  posixBasename,
  posixDirname,
  type GitTreeEntry,
  type GitTreeIndex,
} from './git-tree.js';
import {
  type CodeContextRange,
  fenceRangesWithin,
  recognizeCodeContexts,
  spanRangesWithin,
} from './markdown-code-context.js';
import { grammarRowsFor } from './project-shape-grammar-rows.js';
import { BUILT_IN_PROJECT_SHAPE_PROFILE, type ProjectShapeProfile, type TreeRule } from './project-shape-profile.js';
import {
  BUILT_IN_PROJECT_SHAPE_DISCOVERY,
  PWB_INDEX_DEPTH,
  SOURCE_RULES,
  SOURCE_RULE_NEEDS_ROOT_INDEX,
  normalizeGrammarLiteral,
  type ExtractionClass,
  type PillarKey,
  type SourceRule,
} from './project-shape-profile-vocabulary.js';

// Byte-equal to the adopted registry's discoveryVersion.
export const PWB_DISCOVERY_VERSION = 'pwb-discovery-v2-candidate.1';

export {
  BUILT_IN_PROJECT_SHAPE_DISCOVERY,
  EXTRACTION_CLASSES,
  PILLAR_KEYS,
  PWB_INDEX_DEPTH,
  PWB_ROOT_INDEX_PATH,
  SOURCE_RULES,
  SOURCE_RULE_NEEDS_ROOT_INDEX,
  type ExtractionClass,
  type PillarKey,
  type SourceRule,
} from './project-shape-profile-vocabulary.js';

type DiscoveryProfile = Pick<ProjectShapeProfile, 'rootIndex' | 'indexDepth' | 'pillars'>;

export type SourceAnchor =
  | { readonly kind: 'blob'; readonly mode: string; readonly objectId: string }
  | { readonly kind: 'not-a-blob'; readonly mode: string; readonly type: 'tree' | 'commit' }
  | { readonly kind: 'missing-at-revision' };

export interface ManifestSource {
  readonly path: string;
  readonly rule: SourceRule;
  readonly pillar?: PillarKey;
  // The index whose link named this source (rules 1–2 only).
  readonly declaredBy?: string;
  readonly extractionClasses: readonly ExtractionClass[];
  // A selected tree population carries its literal rule name and bound key.
  // The built-in rules retain their legacy source records.
  readonly treePopulation?: {
    readonly pathPattern: string;
    readonly key: string;
    readonly rootIndexRequired: boolean;
  };
  readonly anchor: SourceAnchor;
}

// Non-default tree populations retain their exact requirement on the source.
// Compact built-in records still use the requirement declared by their rule.
export function sourceNeedsRootIndex(source: ManifestSource): boolean {
  return source.treePopulation?.rootIndexRequired ?? SOURCE_RULE_NEEDS_ROOT_INDEX[source.rule];
}

export const PILLAR_UNKNOWN_REASONS = [
  'root-index-missing-at-revision',
  'root-index-unavailable',
  'not-named-in-root-index',
  'named-root-ambiguous',
  'root-missing-at-revision',
  'index-missing-at-revision',
  'index-unavailable',
] as const;
export type PillarUnknownReason = (typeof PILLAR_UNKNOWN_REASONS)[number];

export type PillarDiscovery =
  | {
      readonly key: PillarKey;
      readonly state: 'discovered';
      readonly root: string;
      readonly indexPath: string;
      readonly namedSources: number;
      readonly ignoredLinks: readonly IgnoredLink[];
    }
  | {
      readonly key: PillarKey;
      readonly state: 'unknown';
      readonly reason: PillarUnknownReason;
      // The reader's own reason text for `index-unavailable`.
      readonly detail?: string;
      readonly root?: string;
      readonly indexPath?: string;
      readonly ignoredLinks: readonly IgnoredLink[];
    };

const IGNORED_LINK_REASONS = ['external', 'escapes-repository', 'outside-pillar-root', 'names-a-directory', 'self'] as const;
interface IgnoredLink {
  readonly target: string;
  readonly reason: (typeof IGNORED_LINK_REASONS)[number];
}

export type RootIndexState =
  | { readonly state: 'read'; readonly anchor: SourceAnchor }
  | { readonly state: 'unavailable'; readonly reason: string; readonly anchor: SourceAnchor }
  | { readonly state: 'missing-at-revision'; readonly anchor: SourceAnchor };

export interface ProjectShapeSourceManifest {
  readonly repositoryId: string;
  readonly revision: string;
  readonly discoveryVersion: string;
  readonly indexDepth: number;
  readonly rootIndex: { readonly path: string } & RootIndexState;
  readonly pillars: readonly PillarDiscovery[];
  // Every source-path in the population, sorted by path, unique.
  readonly sources: readonly ManifestSource[];
  // Exactly the paths whose bodies phase A asked `readSeed` for, in order.
  readonly phaseAReads: readonly string[];
  // sha256 over the canonical JSON of every field above.
  readonly digest: string;
}

type DeclaredPillarRoots = ReadonlyMap<PillarKey, { readonly root: string; readonly ambiguous: boolean }>;

export type SeedRead =
  | { readonly kind: 'text'; readonly text: string; readonly pillarRoots?: DeclaredPillarRoots }
  | { readonly kind: 'unavailable'; readonly reason: string };

interface DeriveManifestInput {
  readonly repositoryId: string;
  readonly revision: string;
  readonly discoveryVersion?: string;
  readonly profile?: ProjectShapeProfile;
  // Exact `ls-tree -r -z` metadata of `revision`; never working-tree state.
  readonly tree: readonly GitTreeEntry[];
  // Phase A body access, invoked only for tree-present blobs among the
  // root index and the declared pillar indexes.
  readonly readSeed: (seed: { readonly path: string; readonly objectId: string }) => SeedRead;
}

type InvalidManifestInput = { readonly kind: 'invalid-input'; readonly reason: string };
type DeriveManifestResult =
  | { readonly kind: 'manifest'; readonly manifest: ProjectShapeSourceManifest }
  | InvalidManifestInput;

function isProfilePath(path: string): boolean {
  return typeof path === 'string' && normalizeRepositoryPath(path) === path
    && !path.startsWith('-') && !/[<>\\\x00-\x1f]/.test(path);
}

function isProjectionKeyList(keys: unknown): boolean {
  if (!Array.isArray(keys)) return false;
  const entries = Array.from(keys);
  return entries.every(key => typeof key === 'string' && key.length > 0)
    && new Set(entries.map(normalizeGrammarLiteral)).size === entries.length;
}

// This implementation traverses root index → pillar index → named file.
// A different depth must have a corresponding traversal before it can be
// admitted. Registry ceiling enforcement is separate.
export function manifestProfileError(profile: ProjectShapeProfile): InvalidManifestInput | undefined {
  if (profile.indexDepth !== PWB_INDEX_DEPTH) {
    return { kind: 'invalid-input', reason: `profile index depth must be ${PWB_INDEX_DEPTH} for this discovery traversal` };
  }
  if (!isProfilePath(profile.rootIndex)) return { kind: 'invalid-input', reason: 'invalid profile root index path' };
  if (!isProjectionKeyList(profile.projectAccountKeys) || !isProjectionKeyList(profile.catalogKeys)) {
    return { kind: 'invalid-input', reason: 'invalid profile projection keys' };
  }
  if (!Array.isArray(profile.grammarRows) || !profile.grammarRows.every(isRecord) || !Array.isArray(profile.extractionClasses)) {
    return { kind: 'invalid-input', reason: 'invalid profile extraction rows' };
  }
  for (const rule of SOURCE_RULES) {
    const requiresRoot = profile.sourceRules[rule];
    if (typeof requiresRoot !== 'boolean' || (!isTreeRule(rule) && !requiresRoot)) {
      return { kind: 'invalid-input', reason: 'invalid profile source rule root requirement' };
    }
  }
  for (const population of profile.treePopulations) {
    if (!isTreeRule(population.rule) || !isTreePattern(population.pathPattern)
        || (population.companion !== undefined && !isProfilePath(population.companion))
        || (population.rootIndexRequired !== undefined && typeof population.rootIndexRequired !== 'boolean')) {
      return { kind: 'invalid-input', reason: 'invalid profile tree population' };
    }
  }
  return undefined;
}

function isTreeRule(rule: SourceRule): rule is TreeRule {
  return rule === 'baseline-spec-tree' || rule === 'roster-tree';
}

function isTreePattern(pattern: string): boolean {
  if (typeof pattern !== 'string') return false;
  const segments = pattern.split('/');
  const marker = segments.indexOf('<key>');
  return marker >= 0 && marker < segments.length - 1
    && isProfilePath(segments.map((segment, index) => index === marker ? 'key' : segment).join('/'));
}

// ---------------------------------------------------------------------
// Closed Markdown link grammar for indexes.
//
// A link is an inline `[text](target "title")` outside fenced code blocks
// and inline code spans, or a reference definition `[label]: target` at
// line start. Images (`![...]`) are not links. Fragments and queries are
// dropped. Nothing else in an index names a file.

// Which characters sit inside a fence, and which inside a code span, are the PWB-REQ-006 profile's rules (`recognizeCodeContexts`), not
// rules of this module (syzygy-bpyt.55). The line model stays this module's: the text splits at LF. Every fenced character becomes a
// space, so a profile fence that opens or closes at a bare CR inside an LF line hides exactly its own characters (round-1 F1); a line
// with no character outside a fence but CR is dropped whole, as the reader always dropped a fenced line. Every character of a profile
// span becomes a space too, never deleted, so the text on either side of a span never joins into a link the text does not write
// (round-1 F2). A CR or LF stays where it stands. `stripInlineCode` false leaves spans alone (the root index's pillar table keeps its
// code-span directory cells).
function stripFences(text: string, stripInlineCode = true): readonly string[] {
  const recognition = recognizeCodeContexts(text);
  const kept: string[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const start = offset;
    const end = start + line.length;
    offset = end + 1;
    const fenced = fenceRangesWithin(recognition, start, end);
    if (fenced.length > 0 && outsideIsOnlyCr(line, start, fenced)) continue;
    const blanked = stripInlineCode ? [...fenced, ...spanRangesWithin(recognition, start, end)].sort((a, b) => a[0] - b[0]) : fenced;
    let rendered = '';
    let at = 0;
    for (const [from, to] of blanked) {
      rendered += line.slice(at, from - start) + line.slice(from - start, to - start).replace(/[^\r\n]/g, ' ');
      at = to - start;
    }
    kept.push(rendered + line.slice(at));
  }
  return kept;
}

// Whether every character of the line outside the given fenced ranges (sorted, clipped to the line) is a CR.
function outsideIsOnlyCr(line: string, start: number, fenced: readonly CodeContextRange[]): boolean {
  let at = 0;
  for (const [from, to] of [...fenced, [start + line.length, start + line.length] as const]) {
    if (/[^\r]/.test(line.slice(at, from - start))) return false;
    at = to - start;
  }
  return true;
}

const INLINE_LINK = /(!?)\[[^\]]*\]\(\s*(?:<([^>]*)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
const REFERENCE_DEFINITION = /^\s{0,3}\[[^\]]+\]:\s*(?:<([^>]*)>|(\S+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/;

export function indexLinkTargets(text: string): readonly string[] {
  const targets: string[] = [];
  for (const line of stripFences(text)) {
    const definition = REFERENCE_DEFINITION.exec(line);
    if (definition !== null) {
      targets.push(definition[1] ?? definition[2] ?? '');
      continue;
    }
    for (const match of line.matchAll(INLINE_LINK)) {
      if (match[1] === '!') continue;
      targets.push(match[2] ?? match[3] ?? '');
    }
  }
  return targets;
}

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

type ResolvedLink =
  | { readonly kind: 'path'; readonly target: string; readonly path: string; readonly directory: boolean }
  | { readonly kind: 'ignored'; readonly link: IgnoredLink };

function resolveLink(indexPath: string, rawTarget: string): ResolvedLink | undefined {
  const target = rawTarget.replace(/[#?].*$/, '');
  if (target === '') return undefined; // fragment-only: not a file reference
  if (SCHEME.test(target) || target.startsWith('//')) return { kind: 'ignored', link: { target: rawTarget, reason: 'external' } };
  const directory = target.endsWith('/');
  const joined = target.startsWith('/') ? target : `${posixDirname(indexPath)}/${target}`;
  const path = normalizeRepositoryPath(joined);
  if (path === undefined) return { kind: 'ignored', link: { target: rawTarget, reason: 'escapes-repository' } };
  return { kind: 'path', target: rawTarget, path, directory };
}

// ---------------------------------------------------------------------
// Extraction classes by (rule, pillar, path within the pillar root).

function extractionClassesFor(
  profile: ProjectShapeProfile,
  rule: SourceRule,
  pillar?: PillarKey,
  relativePath?: string,
): readonly ExtractionClass[] {
  const bound = new Set(grammarRowsFor(profile, { rule, pillar, relativePath }).map(row => row.class));
  return profile.extractionClasses.filter(cls => bound.has(cls));
}

function anchorFor(tree: GitTreeIndex, path: string): SourceAnchor {
  const entry = tree.entryAt(path);
  if (entry === undefined) return { kind: 'missing-at-revision' };
  if (entry.type === 'blob') return { kind: 'blob', mode: entry.mode, objectId: entry.objectId };
  return { kind: 'not-a-blob', mode: entry.mode, type: entry.type };
}

function pillarKeyForLabel(value: string, pillars: DiscoveryProfile['pillars']): PillarKey | undefined {
  const unwrapped = value.trim().replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^\[(.*?)\]\([^)]*\)$/, '$1');
  return pillars.find(({ label }) => label === unwrapped)?.key;
}

function pipeCells(line: string): readonly string[] {
  const cells = line.split('|').map((cell) => cell.trim());
  if (cells[0] === '') cells.shift();
  if (cells[cells.length - 1] === '') cells.pop();
  return cells;
}

// Butlers' root index owns a five-row table whose Directory column is the
// declaration of each pillar root. This closed parser reads only those rows;
// links elsewhere in the narrative remain non-recursive. Directory values are
// repository-relative code spans (not relative Markdown links), including the
// real Spec and Spine mapping to `openspec/`.
export function rootIndexPillarRoots(
  text: string,
  { pillars }: Pick<DiscoveryProfile, 'pillars'> = BUILT_IN_PROJECT_SHAPE_DISCOVERY,
): ReadonlyMap<PillarKey, readonly string[]> {
  const roots = new Map<PillarKey, string[]>();
  const lines = stripFences(text, false);
  for (let index = 0; index + 1 < lines.length; index += 1) {
    const headerLine = lines[index] as string;
    const delimiter = lines[index + 1] as string;
    if (!headerLine.trimStart().startsWith('|') || !/^\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)+\|?$/.test(delimiter.trim())) continue;
    const header = pipeCells(headerLine);
    const pillarColumn = header.indexOf('Pillar');
    const directoryColumn = header.indexOf('Directory');
    if (pillarColumn < 0 || directoryColumn < 0) continue;
    for (let rowIndex = index + 2; rowIndex < lines.length; rowIndex += 1) {
      const row = lines[rowIndex] as string;
      if (!row.trimStart().startsWith('|')) break;
      const cells = pipeCells(row);
      if (cells.length !== header.length) continue;
      const key = pillarKeyForLabel(cells[pillarColumn] ?? '', pillars);
      const directory = /^`([^`]+\/)`$/.exec(cells[directoryColumn] ?? '')?.[1];
      const normalized = directory === undefined ? undefined : normalizeRepositoryPath(directory.slice(0, -1));
      if (key === undefined || normalized === undefined) continue;
      const known = roots.get(key);
      if (known === undefined) roots.set(key, [normalized]);
      else if (!known.includes(normalized)) known.push(normalized);
    }
    break;
  }
  return roots;
}

// ---------------------------------------------------------------------
// Canonical JSON and digest.

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort()
        .map((key) => [key, canonicalize(record[key])]),
    );
  }
  return value;
}

// Key-sorted JSON with `undefined` members dropped; the one canonical form
// every PWB sha256 identity (manifest, resource limits, observation) uses. Not the Polaris generation encoder: the two differ on purpose (docs/evidence/syzygy-bpyt-6-3/dc3-decode-and-canonical-json-2026-10-25.json).
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function canonicalManifestJson(manifest: Omit<ProjectShapeSourceManifest, 'digest'>): string {
  return canonicalJson(manifest);
}

function digestOf(manifest: Omit<ProjectShapeSourceManifest, 'digest'>): string {
  return `sha256:${sha256(canonicalManifestJson(manifest))}`;
}

// The registry's `project-shape-source-manifest` output identity:
// repository-id-plus-revision-plus-discovery-version-plus-sha256-content-digest.
export function manifestIdentity(manifest: ProjectShapeSourceManifest): string {
  return `${manifest.repositoryId}@${manifest.revision}/${manifest.discoveryVersion}/${manifest.digest}`;
}

// ---------------------------------------------------------------------
// Derivation.

type TreePopulation = ProjectShapeProfile['treePopulations'][number];

interface TreeMatch {
  readonly population: TreePopulation;
  readonly key: string;
}

interface TreeMembers {
  readonly primaries: ReadonlyMap<string, TreeMatch>;
  readonly companions: ReadonlyMap<string, TreeMatch>;
}

function treeMembers(tree: GitTreeIndex, profile: ProjectShapeProfile): TreeMembers {
  const primaries = new Map<string, TreeMatch>();
  const companions = new Map<string, TreeMatch>();
  // Patterns have one literal <key> segment; the surrounding path is exact.
  for (const population of profile.treePopulations) {
    const { pathPattern, companion } = population;
    const marker = pathPattern.indexOf('<key>');
    const prefix = pathPattern.slice(0, marker);
    const suffix = pathPattern.slice(marker + '<key>'.length);
    for (const { path, type } of tree.entries) {
      if (type !== 'blob' || !path.startsWith(prefix) || !path.endsWith(suffix)) continue;
      const key = path.slice(prefix.length, -suffix.length);
      if (key === '' || key.includes('/')) continue;
      if (!primaries.has(path)) primaries.set(path, { population, key });
      if (companion === undefined) continue;
      const companionPath = `${prefix}${key}/${companion}`;
      if (!companions.has(companionPath) && tree.entryAt(companionPath)?.type === 'blob') {
        companions.set(companionPath, { population, key });
      }
    }
  }
  return { primaries, companions };
}

function usesBuiltInTreePopulations(populations: readonly TreePopulation[]): boolean {
  const builtIn = BUILT_IN_PROJECT_SHAPE_PROFILE.treePopulations;
  return populations.length === builtIn.length && builtIn.every((expected, index) => {
    const candidate = populations[index];
    return candidate?.rule === expected.rule && candidate.pathPattern === expected.pathPattern
      && candidate.companion === expected.companion && candidate.rootIndexRequired === expected.rootIndexRequired;
  });
}

// Rule 1's reading of the root index: the home each pillar is declared at,
// by the `Pillar`/`Directory` table first and then by the index's own links
// whose target directory is named for a pillar; `ambiguous` when two
// different homes are declared for one key. Phase A admits a pillar index
// only at a home this function returns — the registry's "its declared
// pillar README indexes" — so the observer's allowlist and the manifest's
// Rule 2 share one derivation (syzygy-1z3.29: a name-based allowlist
// refused Butlers' Spec and Spine index at its declared home `openspec/`).
export function declaredPillarRoots(
  rootIndexText: string,
  profile: Pick<DiscoveryProfile, 'rootIndex' | 'pillars'> = BUILT_IN_PROJECT_SHAPE_DISCOVERY,
): DeclaredPillarRoots {
  const rootsByKey = new Map<PillarKey, { root: string; ambiguous: boolean }>();
  for (const [key, roots] of rootIndexPillarRoots(rootIndexText, profile)) {
    rootsByKey.set(key, { root: roots[0] as string, ambiguous: roots.length > 1 });
  }
  for (const target of indexLinkTargets(rootIndexText)) {
    const resolved = resolveLink(profile.rootIndex, target);
    if (resolved === undefined || resolved.kind === 'ignored') continue;
    const root = posixBasename(resolved.path) === 'README.md' ? posixDirname(resolved.path) : resolved.path;
    const basename = posixBasename(root);
    const key = profile.pillars.find(({ key }) => key === basename)?.key;
    if (key === undefined) continue; // narrative link: does not recurse
    const known = rootsByKey.get(key);
    if (known === undefined) rootsByKey.set(key, { root, ambiguous: false });
    else if (known.root !== root) known.ambiguous = true;
  }
  return rootsByKey;
}

export function deriveProjectShapeManifest(input: DeriveManifestInput): DeriveManifestResult {
  if (input.repositoryId.trim() === '') return { kind: 'invalid-input', reason: 'repositoryId is empty' };
  if (input.revision.trim() === '') return { kind: 'invalid-input', reason: 'revision is empty' };
  const discoveryVersion = input.discoveryVersion ?? PWB_DISCOVERY_VERSION;
  if (discoveryVersion.trim() === '') return { kind: 'invalid-input', reason: 'discoveryVersion is empty' };

  const profile = input.profile ?? BUILT_IN_PROJECT_SHAPE_PROFILE;
  const invalidProfile = manifestProfileError(profile);
  if (invalidProfile !== undefined) return invalidProfile;
  const rootIndexPath = profile.rootIndex;
  const tree = indexGitTree(input.tree);
  const { primaries, companions } = treeMembers(tree, profile);
  const sources = new Map<string, ManifestSource>();
  const phaseAReads: string[] = [];
  const addSource = (source: ManifestSource): void => {
    if (!sources.has(source.path)) sources.set(source.path, source);
  };

  const readBlob = (path: string): SeedRead | { readonly kind: 'not-in-tree' } => {
    const anchor = anchorFor(tree, path);
    if (anchor.kind !== 'blob') return { kind: 'not-in-tree' };
    phaseAReads.push(path);
    return input.readSeed({ path, objectId: anchor.objectId });
  };

  // Rule 1 — the root index and the pillar roots it names.
  const rootAnchor = anchorFor(tree, rootIndexPath);
  addSource({ path: rootIndexPath, rule: 'root-index', extractionClasses: [], anchor: rootAnchor });
  const rootRead = readBlob(rootIndexPath);
  let rootIndex: ProjectShapeSourceManifest['rootIndex'];
  let rootsByKey: DeclaredPillarRoots = new Map();
  if (rootRead.kind === 'not-in-tree') {
    rootIndex = { path: rootIndexPath, state: 'missing-at-revision', anchor: rootAnchor };
  } else if (rootRead.kind === 'unavailable') {
    rootIndex = { path: rootIndexPath, state: 'unavailable', reason: rootRead.reason, anchor: rootAnchor };
  } else {
    rootIndex = { path: rootIndexPath, state: 'read', anchor: rootAnchor };
    rootsByKey = rootRead.pillarRoots ?? declaredPillarRoots(rootRead.text, profile);
  }

  // The index file of every pillar that will be discovered. A pillar's index
  // file is `pillar-index` even when another pillar's index names it, which
  // happens only when one declared root lies inside another: registration
  // runs in profile pillar order, so an earlier pillar's named files must
  // leave these paths to the pillar whose index they are (Q8 "Drafted order").
  const pillarIndexPaths = new Set<string>();
  if (rootIndex.state === 'read') {
    for (const { key } of profile.pillars) {
      const named = rootsByKey.get(key);
      if (named === undefined || named.ambiguous || !tree.hasDirectory(named.root)) continue;
      const indexPath = `${named.root}/README.md`;
      if (anchorFor(tree, indexPath).kind === 'blob') pillarIndexPaths.add(indexPath);
    }
  }

  // Rule 2 — each declared pillar's own README index, restricted to its root.
  const pillars: PillarDiscovery[] = profile.pillars.map(({ key }) => {
    if (rootIndex.state === 'missing-at-revision') {
      return { key, state: 'unknown', reason: 'root-index-missing-at-revision', ignoredLinks: [] };
    }
    if (rootIndex.state === 'unavailable') return { key, state: 'unknown', reason: 'root-index-unavailable', ignoredLinks: [] };
    const named = rootsByKey.get(key);
    if (named === undefined) return { key, state: 'unknown', reason: 'not-named-in-root-index', ignoredLinks: [] };
    if (named.ambiguous) return { key, state: 'unknown', reason: 'named-root-ambiguous', ignoredLinks: [] };
    const root = named.root;
    if (!tree.hasDirectory(root)) return { key, state: 'unknown', reason: 'root-missing-at-revision', root, ignoredLinks: [] };
    const indexPath = `${root}/README.md`;
    const indexAnchor = anchorFor(tree, indexPath);
    if (indexAnchor.kind !== 'blob') {
      return { key, state: 'unknown', reason: 'index-missing-at-revision', root, indexPath, ignoredLinks: [] };
    }
    addSource({
      path: indexPath,
      rule: 'pillar-index',
      pillar: key,
      declaredBy: rootIndexPath,
      extractionClasses: extractionClassesFor(profile, 'pillar-index', key),
      anchor: indexAnchor,
    });
    const read = readBlob(indexPath);
    if (read.kind !== 'text') {
      const detail = read.kind === 'unavailable' ? read.reason : 'not in tree';
      return { key, state: 'unknown', reason: 'index-unavailable', detail, root, indexPath, ignoredLinks: [] };
    }
    const ignoredLinks: IgnoredLink[] = [];
    const namedPaths = new Set<string>();
    for (const target of indexLinkTargets(read.text)) {
      const resolved = resolveLink(indexPath, target);
      if (resolved === undefined) continue;
      if (resolved.kind === 'ignored') {
        ignoredLinks.push(resolved.link);
        continue;
      }
      if (resolved.path === indexPath) {
        ignoredLinks.push({ target, reason: 'self' });
        continue;
      }
      if (!resolved.path.startsWith(`${root}/`)) {
        ignoredLinks.push({ target, reason: 'outside-pillar-root' });
        continue;
      }
      if (resolved.directory || tree.hasDirectory(resolved.path)) {
        ignoredLinks.push({ target, reason: 'names-a-directory' });
        continue;
      }
      namedPaths.add(resolved.path);
    }
    for (const path of namedPaths) {
      // Another discovered pillar's own index file is that pillar's `pillar-index`.
      if (pillarIndexPaths.has(path)) continue;
      // A primary tree match owns the path and its classes, even when a
      // pillar names it. Missing and non-blob targets remain named sources.
      if (primaries.has(path)) continue;
      addSource({
        path,
        rule: 'pillar-named-file',
        pillar: key,
        declaredBy: indexPath,
        extractionClasses: extractionClassesFor(profile, 'pillar-named-file', key, path.slice(root.length + 1)),
        anchor: anchorFor(tree, path),
      });
    }
    return { key, state: 'discovered', root, indexPath, namedSources: namedPaths.size, ignoredLinks };
  });

  // Rules 3 and 4 — tree metadata only. A companion registers when a
  // primary tree member, the root, or a pillar has not already named it.
  const builtInTreePopulations = usesBuiltInTreePopulations(profile.treePopulations);
  const addTreeSource = (path: string, { population, key }: TreeMatch, extractionClasses: readonly ExtractionClass[]): void => {
    const { rule, pathPattern, rootIndexRequired = true } = population;
    addSource({
      path,
      rule,
      extractionClasses,
      ...(builtInTreePopulations ? {} : { treePopulation: { pathPattern, key, rootIndexRequired } }),
      anchor: anchorFor(tree, path),
    });
  };
  for (const [path, match] of primaries) {
    addTreeSource(path, match, extractionClassesFor(profile, match.population.rule));
  }
  for (const [path, match] of companions) {
    addTreeSource(path, match, []);
  }

  const body: Omit<ProjectShapeSourceManifest, 'digest'> = {
    repositoryId: input.repositoryId,
    revision: input.revision,
    discoveryVersion,
    indexDepth: profile.indexDepth,
    rootIndex,
    pillars,
    sources: [...sources.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    phaseAReads,
  };
  return { kind: 'manifest', manifest: deepFreeze({ ...body, digest: digestOf(body) }) };
}
