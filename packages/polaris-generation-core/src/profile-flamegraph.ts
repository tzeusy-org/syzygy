import type { QUANTITATIVE_PRESENTATION, QuantitativeEvaluation, QuantitativeHome } from './quantitative-chart.js';

/** Committed-profile flamegraph figures (REQ-polaris-generation-034 version 2.99, syzygy-ea4w.10):
 * static SVG icicle/flamegraph figures derived at render time from screened committed profile data
 * (collapsed stacks, pprof text output, speedscope JSON) at the pinned revision.
 *
 * A committed profile describes the environment it was captured in, not the pinned revision, so
 * every rendered figure is captioned `profile as committed in <path>` and labelled Inferred for
 * current behaviour. Reuses quantitative-chart presentation metadata and evaluation binding. */

export const PROFILE_FLAMEGRAPH_FORMAT = 'polaris-dossier-profile-flamegraphs/1';
export const PROFILE_FLAMEGRAPH_RULE = { id: 'committed-profile-flamegraph', version: 1 } as const;

/** Input byte cap for one committed profile blob (512 KiB). */
export const PROFILE_MAX_BYTES = 512 * 1024;
/** Maximum raw lines read in line-oriented profile formats (collapsed stacks and pprof text). */
export const PROFILE_MAX_LINES = 10_000;
/** Maximum merged frame nodes emitted for one flamegraph figure. */
export const PROFILE_MAX_FRAMES = 200;
/** Maximum call-stack depth (levels below the synthetic root bar). */
export const PROFILE_MAX_DEPTH = 32;
/** Maximum distinct profile figures rendered in one dossier. */
export const PROFILE_MAX_FIGURES = 6;
/** Maximum candidate profile blobs read per render. */
export const PROFILE_READ_LIMIT = 50;
/** Maximum length of one frame label or module name (code units). */
export const PROFILE_LABEL_LIMIT = 200;
/** Number of distinct module colour slots (maps onto the dossier stylesheet's six Pole hues). */
export const PROFILE_MODULE_SLOTS = 6;
/** Nominal static SVG width in CSS pixels (fits inside the 966 px desktop column at 1440 px;
 * switches to the wrapping labelled text form below this width, including the 261 px column at 390 px). */
export const PROFILE_SVG_WIDTH = 720;

export type ProfileFormat = 'collapsed-stacks' | 'pprof-text' | 'speedscope-json';
export type ProfileUnit = 'samples' | 'nanoseconds' | 'microseconds' | 'milliseconds' | 'seconds' | 'bytes' | 'count';
export type ProfileModuleSlot = 1 | 2 | 3 | 4 | 5 | 6;

export type ProfileOmissionReason =
  | 'no-profile-data'
  | 'withheld-by-screening'
  | 'refused-oversize'
  | 'refused-frame-cap'
  | 'refused-malformed'
  | 'unreadable-profile'
  | 'mixed-unavailable';

export type ProfileFileReason =
  | 'path-not-citable'
  | 'symbolic-link'
  | 'denied-path'
  | 'unknown-extraction-class'
  | 'class-not-consented'
  | 'over-read-limit'
  | 'object-read-refused'
  | 'not-utf8-text'
  | 'oversize-input'
  | 'secret-detector-match'
  | 'active-content'
  | 'redacted-body'
  | 'frame-cap-exceeded'
  | 'malformed-input';

export interface ProfileModuleEntry {
  readonly slot: ProfileModuleSlot;
  readonly module: string;
  readonly totalWeight: number;
  readonly sharePercent: string;
  /** Present on slot 6 when more than six modules appear and the remaining modules share the overflow slot. */
  readonly otherModules?: number;
}

export interface ProfileFrameNode {
  readonly id: string;
  readonly name: string;
  readonly module: string;
  readonly slot: ProfileModuleSlot;
  readonly depth: number;
  readonly startFraction: number;
  readonly widthFraction: number;
  readonly totalWeight: number;
  readonly selfWeight: number;
  readonly sharePercent: string;
}

export interface ProfileFlamegraph {
  readonly id: string;
  readonly path: string;
  /** The verified blob object id, or null for a private repository where excluded/private metadata rules apply. */
  readonly objectId: string | null;
  readonly format: ProfileFormat;
  readonly unit: ProfileUnit;
  readonly layout: 'icicle';
  readonly label: 'inferred';
  readonly caption: string;
  readonly question: string;
  readonly totalWeight: number;
  readonly maxDepth: number;
  readonly frameCount: number;
  readonly modules: readonly ProfileModuleEntry[];
  readonly frames: readonly ProfileFrameNode[];
}

export interface ProfileCandidateFile {
  readonly path: string;
  readonly format: ProfileFormat;
  readonly outcome: 'drawn' | 'omitted' | 'withheld' | 'refused';
  readonly reason: ProfileFileReason | 'over-figure-limit' | null;
  readonly detail: string | null;
}

export type ProfileFlamegraphHome = QuantitativeHome | { readonly kind: 'pillar'; readonly target: 'performance-and-cost' };

export interface LocalProfileFlamegraphs extends Readonly<typeof QUANTITATIVE_PRESENTATION> {
  readonly format: typeof PROFILE_FLAMEGRAPH_FORMAT;
  readonly rule: typeof PROFILE_FLAMEGRAPH_RULE;
  readonly evaluation: QuantitativeEvaluation;
  readonly home: ProfileFlamegraphHome;
  readonly state: 'drawn' | 'omitted';
  readonly omissionReason: ProfileOmissionReason | null;
  readonly omissionDetail: string;
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly figures: readonly ProfileFlamegraph[];
  readonly files: readonly ProfileCandidateFile[];
  readonly filesNotListed: number;
}

export const profileCaption = (repositoryPath: string): string => `profile as committed in ${repositoryPath}`;
