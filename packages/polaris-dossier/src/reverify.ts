import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord, sha256 } from '@syzygy/support';
import { BoundedJsonError, parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { NotARegularFileError, readBoundedFile } from './check-record-read.js';
import type { GateSources } from './gate-sources.js';
import { isEarlierPolicy, restartExplanation, samePolicy } from './policy-snapshot.js';
import { buildDossierScreen } from './screen.js';
import { GitObjectReadRefusal, openPinnedObjectReader, type PinnedObjectReader, type PinnedObjectReaderOptions } from './git-object-reader.js';
import { governedSubject, type GovernedDecision } from './governed.js';
import { readQuestionFileBinding, readRunRecord, sourceBindingSha256, type RecordedRunConfig } from './run-record.js';
import { ARCHITECTURE_BRIEF_VERSION, DERIVED_ROW_CITATION_BRIEF_VERSION, PURPOSE_LIMITS_BRIEF_VERSION, HOUSE_STYLE_BRIEF_VERSION, PILLAR_BRIEF_VERSION, PILLAR_QUESTION_BINDING, QUANTITATIVE_BRIEF_VERSION, SUBSYSTEM_BRIEF_VERSION, sameQuestionFile } from './pillars.js';
import { poleLimitOf } from './run-config.js';
import type { QuestionFileBinding } from '@syzygy/polaris-generation-core/live';
import { RUN_LAYOUT } from './state-directory.js';
import {
  LOCAL_DRAFT_SCHEMA_VERSION_V27, LOCAL_DRAFT_SCHEMA_VERSION_V28, LOCAL_DRAFT_SCHEMA_VERSION_V29,
  LOCAL_DRAFT_SCHEMA_VERSION_V30, LOCAL_DRAFT_SCHEMA_VERSION_V31, LOCAL_DRAFT_SCHEMA_VERSION_V32, draftSchemaDocument,
} from './draft-schema.js';
import { RUN_TREE_BOUNDS, readBoundedText, readCause } from './run-tree-read.js';

/** Recheck declarations, the committed policy and pinned objects. Stored subject
 * history is Inferred; no retired consent or statement source is consulted. */
export type ReverifyCode =
  | 'record-invalid' | 'consent-ids' | 'revision-unnamed' | 'registry' | 'policy' | 'listing' | 'governed-changed' | 'statement'
  | 'statement-changed' | 'source-changed' | 'declared-changed' | 'pin-changed' | 'policy-changed';

export interface ReverifyRefusal { readonly code: ReverifyCode; readonly reason: string }

export interface ReverifiedRevision {
  readonly commit: string;
  /** The stored pin-selection label, Inferred provenance. */
  readonly label: string | null;
}

export type ReverifyResult =
  | {
    readonly ok: true;
    readonly record: RecordedRunConfig;
    readonly revision: ReverifiedRevision;
    readonly governed: GovernedDecision;
    /** Recognized body classes eligible for artifacts; the screen must still classify each path and screen every body. */
    readonly contentClasses: readonly string[] | null;
    readonly quantitativeBrief?: true;
    /** The run was issued brief v39+ and schema v31+ (version 2.102). */
    readonly subsystemBrief?: true;
    /** The run was issued brief v41 and schema v32 (version 2.110). */
    readonly derivedRowBrief?: true;
    readonly disclosures: readonly string[];
  }
  | {
    readonly ok: false;
    readonly reasons: readonly string[];
    readonly refusals: readonly ReverifyRefusal[];
    readonly objectRead?: ReturnType<GitObjectReadRefusal['toJSON']>;
    readonly disclosures: readonly string[];
  };

export interface ReverifyOptions {
  /** The object reader; the default is the re-hashing in-process reader. */
  readonly openReader?: (options: PinnedObjectReaderOptions) => PinnedObjectReader;
}

const DISCLOSURES = [
  'The run record, brief and declarations lie within the agent sessions write reach. Provider identity and historical pin provenance are Inferred, never observed transmission.',
  'Pinned Git objects are rehashed at this step and the committed policy binding is checked again. No consent, registry act, drawer or provider statement is read.',
  'A provider or tool differing from the bound brief refuses; coordinated edits to both writable records are not detected.',
];

const HISTORICAL_BRIEF_VERSION = 'polaris-dossier-brief-v35';
const BOUND_DRAFT_SCHEMAS = new Map([
  [HISTORICAL_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V27],
  [PILLAR_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V28],
  [ARCHITECTURE_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V29],
  [QUANTITATIVE_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V30],
  [SUBSYSTEM_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V31],
  [HOUSE_STYLE_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V31],
  [DERIVED_ROW_CITATION_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V32],
  [PURPOSE_LIMITS_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V32],
] as const);

function matchesBriefSchema(run: string, fields: Record<string, unknown>, pin: string, maxQuestions: number): boolean {
  const version = fields['briefVersion'] as Parameters<typeof BOUND_DRAFT_SCHEMAS.get>[0];
  const schema = BOUND_DRAFT_SCHEMAS.get(version);
  if (schema === undefined) return true;
  const files = fields['files'];
  const recorded = isRecord(files) ? files['draftSchema'] : undefined;
  if (fields['schemaVersion'] !== schema || !isRecord(recorded) || recorded['name'] !== RUN_LAYOUT.draftSchema) return false;
  const expected = Buffer.from(JSON.stringify(draftSchemaDocument({ pinnedRevision: pin, maxQuestions }, schema), null, 2) + '\n');
  if (recorded['sha256'] !== sha256(expected)) return false;
  try {
    return expected.equals(readBoundedFile(path.join(run, RUN_LAYOUT.draftSchema), expected.byteLength));
  } catch {
    return false;
  }
}

const BRIEF_RECORD_LIMITS = Object.freeze({ maxBytes: 262_144, maxNodes: 4096, maxDepth: 8 });

/** The agent tool and provider the brief record states, once the run is briefed (R-POLARIS-DOSSIER-S3-GATES-2 finding 6). */
function briefDeclaredAgent(run: string, maxQuestions: number): { readonly state: 'unbriefed' } | { readonly state: 'ok'; readonly tool: string; readonly provider: string; readonly commit: string; readonly sourceBinding: string; readonly fast?: true; readonly quantitativeBrief?: true; readonly subsystemBrief?: true; readonly derivedRowBrief?: true; readonly pillarBinding?: { readonly questionFile: QuestionFileBinding; readonly poleLimit: number } } | { readonly state: 'invalid'; readonly why: string } {
  let text: string;
  try {
    // The reader rule under 262,144 bytes (syzygy-3efd.76).
    text = readBoundedFile(path.join(run, RUN_LAYOUT.briefRecord), BRIEF_RECORD_LIMITS.maxBytes).toString('utf8');
  } catch (cause) {
    if (cause instanceof NotARegularFileError) return { state: 'invalid', why: 'it cannot be read (not a regular file)' };
    if (cause instanceof BoundedJsonError && cause.code === 'byte-limit') return { state: 'invalid', why: 'it is not bounded JSON' };
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    return code === 'ENOENT' ? { state: 'unbriefed' } : { state: 'invalid', why: `it cannot be read (${code})` };
  }
  let record: unknown;
  try { record = parseBoundedJson(text, BRIEF_RECORD_LIMITS); } catch { return { state: 'invalid', why: 'it is not bounded JSON' }; }
  const agent = isRecord(record) ? (record as Record<string, unknown>)['agent'] : undefined;
  if (agent === null || typeof agent !== 'object' || Array.isArray(agent)) return { state: 'invalid', why: 'it states no agent tool and provider' };
  const { tool, provider } = agent as Record<string, unknown>;
  if (typeof tool !== 'string' || typeof provider !== 'string') return { state: 'invalid', why: 'it states no agent tool and provider' };
  const commit = (record as Record<string, unknown>)['pinnedRevision'];
  if (typeof commit !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(commit)) return { state: 'invalid', why: 'it states no full pinned revision' };
  const sourceBinding = (record as Record<string, unknown>)['sourceBindingSha256'];
  if (typeof sourceBinding !== 'string' || !/^[0-9a-f]{64}$/u.test(sourceBinding)) return { state: 'invalid', why: 'it states no declared-source binding' };
  const fields = record as Record<string, unknown>;
  if (Object.hasOwn(fields, 'fast') && fields['fast'] !== true) {
    return { state: 'invalid', why: 'its fast mode flag is invalid' };
  }
  const fast = fields['fast'] === true ? { fast: true as const } : {};
  if (!matchesBriefSchema(run, fields, commit, maxQuestions)) {
    return { state: 'invalid', why: 'its bound draft schema version, digest or file differs' };
  }
  const version = fields['briefVersion'];
  if (version !== PILLAR_BRIEF_VERSION && version !== ARCHITECTURE_BRIEF_VERSION && version !== QUANTITATIVE_BRIEF_VERSION && version !== SUBSYSTEM_BRIEF_VERSION && version !== HOUSE_STYLE_BRIEF_VERSION && version !== DERIVED_ROW_CITATION_BRIEF_VERSION && version !== PURPOSE_LIMITS_BRIEF_VERSION) {
    if (Object.hasOwn(fields, 'questionFile') || Object.hasOwn(fields, 'effectivePoleLimit')) {
      return { state: 'invalid', why: 'a legacy brief carries a current question-file or Pole-limit binding' };
    }
    return { state: 'ok', tool, provider, commit, sourceBinding, ...fast };
  }
  const questionFile = readQuestionFileBinding(fields['questionFile']);
  const poleLimit = fields['effectivePoleLimit'];
  if (typeof questionFile === 'string' || !sameQuestionFile(questionFile, PILLAR_QUESTION_BINDING) || typeof poleLimit !== 'number' || !Number.isSafeInteger(poleLimit) || poleLimit < 1) {
    return { state: 'invalid', why: 'it cannot establish the recorded question file and effective Pole limit' };
  }
  return { state: 'ok', tool, provider, commit, sourceBinding, ...fast, pillarBinding: { questionFile, poleLimit },
    ...(version === QUANTITATIVE_BRIEF_VERSION || version === SUBSYSTEM_BRIEF_VERSION || version === HOUSE_STYLE_BRIEF_VERSION || version === DERIVED_ROW_CITATION_BRIEF_VERSION || version === PURPOSE_LIMITS_BRIEF_VERSION ? { quantitativeBrief: true as const } : {}),
    ...(version === SUBSYSTEM_BRIEF_VERSION || version === HOUSE_STYLE_BRIEF_VERSION || version === DERIVED_ROW_CITATION_BRIEF_VERSION || version === PURPOSE_LIMITS_BRIEF_VERSION ? { subsystemBrief: true as const } : {}),
    ...(version === DERIVED_ROW_CITATION_BRIEF_VERSION || version === PURPOSE_LIMITS_BRIEF_VERSION ? { derivedRowBrief: true as const } : {}) };
}

export async function reverifyPinnedRevision(runDir: string, sources: GateSources, now: number, options: ReverifyOptions = {}): Promise<ReverifyResult> {
  const refusals: ReverifyRefusal[] = [];
  const refuse = (extra: { objectRead?: ReturnType<GitObjectReadRefusal['toJSON']> } = {}): ReverifyResult =>
    ({ ok: false, reasons: refusals.map(r => r.reason), refusals, ...extra, disclosures: DISCLOSURES });
  let text: string;
  try {
    text = readBoundedText(path.join(path.resolve(runDir), RUN_LAYOUT.config), RUN_TREE_BOUNDS.runRecord);
  } catch (cause) {
    refusals.push({ code: 'record-invalid', reason: `${runDir} holds no readable ${RUN_LAYOUT.config} (${readCause(cause, RUN_TREE_BOUNDS.runRecord)})` });
    return refuse();
  }
  const read = readRunRecord(text);
  if (!read.ok) {
    refusals.push({ code: 'record-invalid', reason: read.detail });
    return refuse();
  }
  const { subject, declared } = read.record;
  const { repositoryId } = subject.repository;
  const commit = subject.pinnedRevision.commit;

  // The run is screened under the policy file its record binds; one bound to an earlier version is never moved to the current one
  // (REQ-polaris-generation-046 from version 2.13), and refuses with the restart explanation when it can no longer read its binding.
  const bound = subject.screeningPolicy.path;
  const predecessor = isEarlierPolicy(bound);
  const snapshot = await sources.declaredPolicy?.(subject.screeningPolicy.path);
  if (snapshot === undefined || !snapshot.ok) {
    const why = snapshot === undefined ? 'no committed dossier policy source is available' : snapshot.why;
    refusals.push({ code: 'policy', reason: predecessor ? restartExplanation(why, bound) : why });
    return refuse();
  }
  if (!samePolicy(snapshot.binding, subject.screeningPolicy)) {
    refusals.push({ code: 'policy-changed', reason: predecessor ? restartExplanation('the committed policy identity, version or bytes differ from this run binding', bound)
      : 'the committed dossier policy identity, version or bytes differ from this run binding; start a new run instead of silently upgrading it' });
    return refuse();
  }
  const screened = buildDossierScreen(snapshot.bytes, true, { repository: `repository:${repositoryId}`, commit }, subject.visibility.value);
  if (!screened.ok || screened.screen.policySha256 !== snapshot.binding.sha256) {
    refusals.push({ code: 'policy', reason: screened.ok ? 'the policy bytes do not match the committed binding' : screened.why });
    return refuse();
  }
  const briefed = briefDeclaredAgent(path.resolve(runDir), declared.maxQuestions);
  if (briefed.state === 'invalid') {
    refusals.push({ code: 'declared-changed', reason: `the brief record exists but ${briefed.why}; the declared provider binding cannot be checked` });
  } else if (briefed.state === 'ok' && briefed.commit !== commit) {
    refusals.push({ code: 'pin-changed', reason: 'the run pin differs from the revision bound in the brief; start a new run instead of changing this pin' });
  } else if (briefed.state === 'ok' && (briefed.tool !== declared.agentTool || briefed.provider !== declared.agentProvider)) {
    refusals.push({ code: 'declared-changed', reason: 'the run agent tool or declared provider differs from the bound brief' });
  }
  if (briefed.state === 'ok' && briefed.sourceBinding !== sourceBindingSha256(subject)) {
    refusals.push({ code: 'source-changed', reason: 'the declared repository, clone, pin, visibility, policy or eligible classes differ from the bound brief; start a new run' });
  }
  if (briefed.state === 'ok') {
    const binding = briefed.pillarBinding;
    const matches = binding === undefined ? !sameQuestionFile(read.record.questionFile, PILLAR_QUESTION_BINDING)
      : sameQuestionFile(read.record.questionFile, binding.questionFile)
        && poleLimitOf(declared, read.record.defaultPoleLimit) === binding.poleLimit;
    if (!matches) refusals.push({ code: 'declared-changed', reason: 'the run question file or effective Pole limit differs from the bound brief' });
    if ((read.record.fast === true) !== (briefed.fast === true)) {
      refusals.push({ code: 'declared-changed', reason: 'the run fast mode differs from the bound brief; a fast run cannot be promoted to a full run, start a new run instead' });
    }
  }
  if (refusals.length > 0) return refuse();
  let paths: readonly string[];
  try {
    const reader = (options.openReader ?? openPinnedObjectReader)({ gitDir: path.join(subject.clone.path, '.git'), revision: commit });
    paths = (await reader.listTree()).map(entry => entry.path);
  } catch (cause) {
    if (cause instanceof GitObjectReadRefusal) {
      refusals.push({ code: 'listing', reason: `the pinned tree cannot be verified: ${cause.message}` });
      return refuse({ objectRead: cause.toJSON() });
    }
    throw cause;
  }
  const governed = governedSubject({ stated: false, why: 'D10 source admission does not require a drawer declaration' }, paths);
  return {
    ok: true, record: read.record,
    revision: { commit, label: subject.pinnedRevision.label },
    governed,
    // Eligibility still requires the screen to classify each path. This list
    // grants nothing to an undefined class and is not a provider statement.
    contentClasses: subject.contentClasses,
    ...(briefed.state === 'ok' && briefed.quantitativeBrief ? { quantitativeBrief: true as const } : {}),
    ...(briefed.state === 'ok' && briefed.subsystemBrief ? { subsystemBrief: true as const } : {}),
    ...(briefed.state === 'ok' && briefed.derivedRowBrief ? { derivedRowBrief: true as const } : {}),
    disclosures: DISCLOSURES,
  };
}
