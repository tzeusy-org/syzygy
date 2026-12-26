// Pure data contract for Polaris Folio editions (polaris-folio 1.0.0).
// No Node, filesystem, clock or network imports.

export const FOLIO_EDITION_VERSION = 1 as const;

export interface SourceAnchor {
  readonly file: string;
  readonly lines: readonly [number, number];
  /** Optional exact quotation verified against the pinned source lines. */
  readonly quote?: string;
}

export interface SubjectFact {
  readonly label: string;
  readonly value: string;
  readonly ref: string;
}

export interface SubjectMetadata {
  readonly name: string;
  readonly shortName: string;
  readonly tagline: string;
  readonly commit: string;
  readonly tag?: string;
  readonly language: string;
  readonly scope?: string;
  readonly facts: readonly SubjectFact[];
}

export type NodeTone = 'default' | 'ok' | 'warn' | 'muted' | 'external';

export interface DiagramNodeInput {
  readonly id: string;
  readonly label: string;
  readonly sub?: string;
  readonly tone?: NodeTone;
  /** Optional rank hint for auto-layout (0-based column or row). */
  readonly rank?: number;
  /** Optional scene key used on module Map nodes. */
  readonly scene?: string;
  /** Optional explicit geometry (honored only when all nodes in a diagram supply x, y, w, h). */
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
}

export interface LayoutedDiagramNode extends DiagramNodeInput {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface DiagramEdgeInput {
  readonly id?: string;
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly dashed?: boolean;
  readonly curve?: number;
}

export interface LayoutedDiagramEdge extends DiagramEdgeInput {
  readonly id: string;
  readonly backEdge?: boolean;
  readonly curve?: number;
}

export interface GraphDiagramInput {
  readonly kind: 'flow' | 'tree' | 'state';
  readonly caption: string;
  readonly viewBox?: string;
  readonly nodes: readonly DiagramNodeInput[];
  readonly edges: readonly DiagramEdgeInput[];
}

export interface LayoutedGraphDiagram {
  readonly kind: 'flow' | 'tree' | 'state';
  readonly caption: string;
  readonly viewBox: string;
  readonly nodes: readonly LayoutedDiagramNode[];
  readonly edges: readonly LayoutedDiagramEdge[];
}

export interface SequenceParticipant {
  readonly id: string;
  readonly label: string;
  readonly sub?: string;
}

export interface SequenceMessage {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly dashed?: boolean;
}

export interface SequenceDiagramSpec {
  readonly kind: 'sequence';
  readonly caption: string;
  readonly width?: number;
  readonly participants: readonly SequenceParticipant[];
  readonly messages: readonly SequenceMessage[];
}

export type DiagramInput = GraphDiagramInput | SequenceDiagramSpec;
export type LayoutedDiagram = LayoutedGraphDiagram | SequenceDiagramSpec;

export interface PreludeExample {
  readonly caption: string;
  readonly code: string;
  readonly ref: string;
}

export interface PreludeBeatInput {
  readonly tab?: string;
  readonly title: string;
  readonly text: string;
  readonly diagram?: DiagramInput;
  readonly activeNodes?: readonly string[];
  readonly activeEdges?: readonly string[];
}

export interface PreludeBeat extends Omit<PreludeBeatInput, 'diagram'> {
  readonly diagram?: LayoutedDiagram;
}

export interface PreludeInput {
  readonly example: PreludeExample;
  readonly beats: readonly PreludeBeatInput[];
}

export interface PreludeSection {
  readonly example: PreludeExample;
  readonly beats: readonly PreludeBeat[];
}

export interface SceneGroup {
  readonly id: string;
  readonly label: string;
  readonly start: number;
}

/** Explicit trace from a decision predicate to the action it actually controls (syzygy-3c97). */
export interface PredicateTrace {
  /** Short name of the predicate checked (e.g. "#doesIntervalAllowAnother"). */
  readonly predicate: string;
  /** Whether the predicate is negated on this path. */
  readonly negated?: boolean;
  /** Exact source lines evaluating the predicate that controls the outcome. */
  readonly guardAnchor: SourceAnchor;
  /** Exact source lines performing or blocking the action. */
  readonly actionAnchor: SourceAnchor;
  /** Distinct secondary check (e.g. a timer/flag helper) that does NOT control the action, if relevant. */
  readonly nonGatingHelper?: string;
}

export interface ScenarioSpec {
  readonly id: string;
  readonly label: string;
  readonly anchor: SourceAnchor;
  readonly activeNodes?: readonly string[];
  readonly activeEdges?: readonly string[];
  readonly state: Readonly<Record<string, string>>;
  readonly note: string;
  readonly predicateTrace?: PredicateTrace;
}

export interface AsideSpec {
  readonly ask: string;
  readonly answer: string;
  readonly anchor?: SourceAnchor;
}

export interface CompareSpec {
  readonly label: string;
  readonly file: string;
  readonly lines: readonly [number, number];
}

export interface SceneInput {
  readonly key: string;
  readonly group: string;
  readonly label: string;
  readonly takeaway: string;
  readonly location: string;
  readonly title: string;
  readonly anchor: SourceAnchor;
  readonly callStack?: readonly string[];
  readonly compare?: CompareSpec;
  readonly prose: readonly string[];
  readonly diagram?: DiagramInput;
  readonly scenarios?: readonly ScenarioSpec[];
  readonly asides?: readonly AsideSpec[];
  readonly tensionRef?: string;
  readonly unknown?: string | null;
  readonly isCheckScene?: boolean;
}

export interface Scene extends Omit<SceneInput, 'diagram'> {
  readonly diagram?: LayoutedDiagram;
}

export interface SymbolInfo {
  readonly kind: string;
  readonly summary: string;
  readonly ref: string;
}

export interface ModuleMapInput {
  readonly caption: string;
  readonly viewBox?: string;
  readonly nodes: readonly DiagramNodeInput[];
  readonly edges: readonly DiagramEdgeInput[];
}

export interface LayoutedModuleMap {
  readonly caption: string;
  readonly viewBox: string;
  readonly nodes: readonly LayoutedDiagramNode[];
  readonly edges: readonly LayoutedDiagramEdge[];
}

export interface TensionSide {
  readonly text: string;
  readonly file: string;
  readonly lines: readonly [number, number];
  readonly quote?: string;
}

export interface TensionSpec {
  readonly id: string;
  readonly title: string;
  readonly declared: TensionSide;
  readonly reality: TensionSide;
  readonly scene: string;
}

export interface UnknownSpec {
  readonly text: string;
  readonly reason: string;
}

export interface CheckChoice {
  readonly id: string;
  readonly label: string;
  readonly correct?: boolean;
}

export interface CheckSpec {
  readonly id: string;
  readonly prompt: string;
  readonly choices: readonly CheckChoice[];
  readonly explanation: string;
  readonly anchor: SourceAnchor;
  readonly scene: string;
  readonly predicateTrace?: PredicateTrace;
}

export interface PinnedSourceFile {
  readonly sha256: string;
  readonly lineCount: number;
  readonly lines: readonly string[];
  /** 1-based line numbers replaced by SEC-5 span redaction. */
  readonly redactedLines: readonly number[];
  readonly detectors?: readonly string[];
}

export interface DisclosureRecord {
  readonly authorReadUnscreenedTrackedFiles: boolean;
  readonly provider: string | null;
  readonly statement: string;
  readonly withheldFiles: number;
  readonly redactedSpanFiles: number;
}

export interface PolarisFolioEditionInput {
  readonly version: typeof FOLIO_EDITION_VERSION;
  readonly collectionHref?: string;
  readonly subject: SubjectMetadata;
  readonly prelude: PreludeInput;
  readonly groups: readonly SceneGroup[];
  readonly scenes: readonly SceneInput[];
  readonly symbols?: Readonly<Record<string, SymbolInfo>>;
  readonly map?: ModuleMapInput;
  readonly tensions?: readonly TensionSpec[];
  readonly unknowns?: readonly UnknownSpec[];
  readonly checks?: readonly CheckSpec[];
}

export interface PolarisFolioEdition {
  readonly version: typeof FOLIO_EDITION_VERSION;
  readonly collectionHref?: string;
  readonly subject: SubjectMetadata;
  readonly prelude: PreludeSection;
  readonly groups: readonly SceneGroup[];
  readonly scenes: readonly Scene[];
  readonly symbols: Readonly<Record<string, SymbolInfo>>;
  readonly map?: LayoutedModuleMap;
  readonly tensions: readonly TensionSpec[];
  readonly unknowns: readonly UnknownSpec[];
  readonly checks: readonly CheckSpec[];
  readonly sources: Readonly<Record<string, PinnedSourceFile>>;
  readonly disclosure: DisclosureRecord;
}

export type ValidationCode =
  | 'schema-invalid'
  | 'duplicate-id'
  | 'dangling-group-ref'
  | 'dangling-node-ref'
  | 'dangling-edge-ref'
  | 'dangling-scene-ref'
  | 'dangling-tension-ref'
  | 'invalid-check-choices'
  | 'malformed-ref'
  | 'source-missing'
  | 'anchor-out-of-bounds'
  | 'redacted-line-citation'
  | 'quotation-mismatch'
  | 'secret-detected'
  | 'screener-missing';

export interface ValidationDiagnostic {
  readonly code: ValidationCode;
  readonly path: string;
  readonly message: string;
}

export interface ScreeningMatch {
  readonly matched: boolean;
  readonly detectors: readonly string[];
}

/** Fail-closed secret screener supplied by the CLI/policy layer. Never returns matched secret text. */
export type TextScreener = (fieldPath: string, text: string) => ScreeningMatch;

export interface ValidationStats {
  readonly scenes: number;
  readonly anchorsChecked: number;
  readonly quotationsChecked: number;
  readonly stringsScreened: number;
}

export type ValidationResult =
  | { readonly ok: true; readonly edition: PolarisFolioEditionInput; readonly stats: ValidationStats }
  | { readonly ok: false; readonly diagnostics: readonly ValidationDiagnostic[] };

export interface AtlasEntry {
  readonly slug: string;
  readonly name: string;
  readonly tag?: string;
  readonly commit: string;
  readonly tagline: string;
  readonly scenes: number;
  readonly anchors: number;
  readonly language: string;
}
