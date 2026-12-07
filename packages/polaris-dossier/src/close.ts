import * as fs from 'node:fs';
import * as path from 'node:path';
import { FAST_MODE_BANNER, parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { projectCostLedgerRow, type CostLedgerRecord } from './cost-ledger.js';
import { checkFigureAblationCloseGuard } from './benchmark-figure-ablation.js';
import { CREDENTIAL_CHECK_DISCLOSURE, credentialStepCheck, storedBriefArm, type CredentialStepResult } from './credential-probe.js';
import { executionFlags } from './execution-flags.js';
import type { CredentialProbe } from './execution-rule.js';
import { RECORDS_WITHIN_REACH } from './gate-sources.js';
import { errno, logStep, openRun, readRecord } from './inventory.js';
import { readBriefRecord } from './run-dir.js';
import { readBoundedFile, readFileAsSized } from './check-record-read.js';
import { isoOf } from './iso-of.js';
import type { Outcome } from './outcome.js';
import { latestPassedDraft, type ReviewDeps } from './review.js';
import type { ReverifyRefusal } from './reverify.js';
import { screenLoaderOf, placementSubjectOf } from './screen.js';
import { RUN_LAYOUT } from './state-directory.js';
import { RUN_TREE_BOUNDS, isMissingEntry, readBoundedText, readCause } from './run-tree-read.js';
import { CAPACITY_UNKNOWN, STEP_LINES_MAX, stepMeasures, type StepLogSnapshot } from './step-measures.js';
import { costLine, sessionUsage } from './session-usage.js';

/** `syzygy dossier close <run> [--usage-tokens N] [--usage-turns N]` (REQ-polaris-generation-033, 018; design "Command surface",
 * `close`; syzygy-qkea.11).
 *
 * In this order: a declared usage figure must be a positive integer (there is no zero usage: an undeclared figure is not recorded, never
 * 0); the pinned revision is verified again, the brief issued and the deadline not passed; a run is closed once; the adapter-credential
 * check runs where the brief permitted execution, and a breach is a finding of this step, recorded in the Execution Record. Then Syzygy
 * writes the run's Execution Record, `record.json`, once.
 *
 * The agent sessions' tokens and turns are invisible to Syzygy, so the record carries only the figure the operator declares, labelled
 * Inferred and attributed to the operator, and never as Observed or as a provider receipt; with none declared it says the usage was not
 * recorded and that Syzygy cannot observe it. Everything else the record carries from the run directory (the configuration, the brief's
 * execution rule, the agent's reported commands, the step instants and the step measures derived from the same read, the breach log) is a stored record within the agent sessions' write
 * reach, and Inferred. The record copies no file body: no brief, prompt or transcript body enters it, only each stored file's digest.
 * Since version 2.45 (syzygy-5dhm.26) the record also carries `sessionUsage`: for a launched run, each role's token counts, model
 * responses and span, read by Syzygy from the agent tool's own transcripts in the home Syzygy gave that session, with a run total, all
 * Inferred because each session can write its home; for a run the operator started, Unknown (`session-usage.ts`). Only numbers and fixed
 * reasons enter it. The operator's declared figure and the step measures' `toolOwnedUsage` keep their meaning: a transcript is no receipt.
 * Close also stores the numeric cross-run ledger row in the same Execution Record, from the measurements that fit in that record.
 * Syzygy made no provider call for the run, issued no credential for it and wrote none to the state directory. */

export const EXECUTION_RECORD_FORMAT = 'polaris-dossier-execution-record/2';
export const USAGE_NOT_RECORDED = 'not recorded: the operator declared no usage figure at close, and Syzygy cannot observe the agent sessions\' usage';
export const NO_PROVIDER_CALL = 'Syzygy made no provider call for this run, resolved no provider route and transmitted no project content to any service; the agent sessions\' own transmissions to their declared provider are not observed by Syzygy. SEC-2 and SEC-5 still prohibit secret egress.';
export const NO_CREDENTIAL_ISSUED = 'Syzygy issued no credential for this run and wrote none to the state directory.';
const WITHHELD_TEXT = '[withheld: a secret detector matches this text]';
const MAX_STORED_FILES = 20_000;
/** The status reader's bounds on `record.json` (REQ-polaris-generation-033): close writes no record that reader cannot parse. */
export const CLOSE_RECORD_MAX_BYTES = RUN_TREE_BOUNDS.closeRecord;
export const CLOSE_RECORD_JSON_LIMITS = { maxBytes: CLOSE_RECORD_MAX_BYTES, maxNodes: 1_000_000, maxDepth: 16 } as const;

export interface CloseRequest {
  /** The operator's declared token usage, as typed; a positive integer or absent. */
  readonly usageTokens?: string;
  /** The operator's declared turn usage, as typed; a positive integer or absent. */
  readonly usageTurns?: string;
}

export interface CloseDeps extends ReviewDeps {
  readonly probe: CredentialProbe;
  /** A test seam, run after the one bounded step-log read and before the stored-file inventory. */
  readonly afterStepLogRead?: () => void;
}

export type AgentUsage =
  | { readonly state: 'declared'; readonly tokens: number | null; readonly turns: number | null; readonly declaredBy: 'operator'; readonly label: 'Inferred'; readonly basis: string }
  | { readonly state: 'not-recorded'; readonly text: typeof USAGE_NOT_RECORDED; readonly label: 'Unknown' };

export type CloseStage = 'usage' | 'run' | 'reverify' | 'not-briefed' | 'deadline' | 'fast-mode' | 'ablation-variant' | 'closed-already' | 'screen' | 'capacity' | 'write';

export interface CloseRefusal {
  readonly command: 'close';
  readonly outcome: 'refused';
  readonly stage: CloseStage;
  readonly reason: string;
  readonly reasons?: readonly string[];
  readonly refusals?: readonly ReverifyRefusal[];
  readonly disclosures: readonly string[];
}

export interface CloseReport {
  readonly command: 'close';
  readonly outcome: 'closed' | 'closed-with-finding';
  readonly run: string;
  readonly record: string;
  readonly closedAt: string;
  readonly usage: AgentUsage;
  /** The one cost line, from the session usage this record carries (version 2.45). */
  readonly cost: string;
  readonly credential: CredentialStepResult;
  readonly storedFiles: number;
  readonly disclosures: readonly string[];
}

export type CloseResult = Outcome<CloseReport, CloseRefusal>;

const DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'The Execution Record is written to the run directory, which the agent sessions can write; its integrity and immutability once written are Inferred, and every value it carries from a stored record is Inferred.',
  'Agent usage is the figure the operator declares, Inferred and attributed to the operator; it is never a provider receipt, never Observed and never zero.',
];

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** A declared usage figure: a positive integer, written in decimal without sign or leading zero; a description of the fault otherwise. */
export function parseUsageFigure(name: string, value: string | undefined): number | null | string {
  if (value === undefined) return null;
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    return `${name} must be a positive integer (the operator's figure); got ${JSON.stringify(value)}. Declare nothing for usage not recorded: there is no zero usage`;
  }
  return Number(value);
}

export async function closeRun(runDir: string, request: CloseRequest, deps: CloseDeps): Promise<CloseResult> {
  const now = deps.now();
  let logRun: string | undefined;
  const refuse = (stage: CloseStage, reason: string, extra: Partial<CloseRefusal> = {}): CloseResult => {
    if (logRun !== undefined) logStep(logRun, 'close', now, { outcome: 'refused', stage, reason });
    return { ok: false, refusal: { command: 'close', outcome: 'refused', stage, reason, ...extra, disclosures: DISCLOSURES } };
  };
  const tokens = parseUsageFigure('--usage-tokens', request.usageTokens);
  const turns = parseUsageFigure('--usage-turns', request.usageTurns);
  for (const figure of [tokens, turns]) if (typeof figure === 'string') return refuse('usage', figure);
  const usage: AgentUsage = tokens === null && turns === null
    ? { state: 'not-recorded', text: USAGE_NOT_RECORDED, label: 'Unknown' }
    : { state: 'declared', tokens: tokens as number | null, turns: turns as number | null, declaredBy: 'operator', label: 'Inferred',
      basis: 'the figure the operator declared at close, as their agent tool showed it; Syzygy cannot observe the agent sessions\' usage, and this is not a provider receipt' };

  const opened = await openRun(runDir, deps.sources, now, 'the run is not closed', deps.openReader ? { openReader: deps.openReader } : {});
  if (!opened.ok) return refuse(opened.stage, opened.reason, { ...(opened.reasons ? { reasons: opened.reasons } : {}), ...(opened.refusals ? { refusals: opened.refusals } : {}) });
  const { run, runId, subject, declared, revision } = opened;
  logRun = run;
  if (opened.fast === true) {
    return refuse('fast-mode', 'this run is marked fast (unreviewed draft: no independent inventory, no fidelity or design review); close refuses to record a fast run as reviewed, and there is no promotion path — start a new full run instead');
  }
  const ablationGuard = checkFigureAblationCloseGuard(run);
  if (!ablationGuard.allowed) return refuse('ablation-variant', ablationGuard.reason);
  const fastSite = fastRenderedSiteRefusal(run);
  if (fastSite !== null) return refuse('fast-mode', fastSite);
  const recordFile = path.join(run, RUN_LAYOUT.record);
  if (fs.existsSync(recordFile)) return refuse('closed-already', `the run already holds ${RUN_LAYOUT.record}: a run is closed once`);

  const credential = await credentialStepCheck(run, 'close', deps.probe, now);
  const screenLoad = await screenLoaderOf(deps.loadScreen, deps.sources.recordsRoot, now)(placementSubjectOf(subject));
  if (!screenLoad.ok) return refuse('screen', screenLoad.why);
  const secret = (value: string): boolean => screenLoad.screen.screenBody(value) === 'secret-detector-match';

  const brief = readBriefRecord(run);
  // One bounded read gives both the steps view and the step measures; the inventory below may see a later file (version 2.31).
  const stepLog = readStepLog(run);
  deps.afterStepLogRead?.();
  const usageRead = sessionUsage(run);
  const stored = storedFiles(run);
  const record = {
    format: EXECUTION_RECORD_FORMAT,
    runId,
    mode: 'operator-agent',
    label: 'Inferred',
    basis: 'written by Syzygy at close from the run directory, which the agent sessions can write; every value carried from a stored record is Inferred, and the record itself lies within their write reach once written',
    closedAt: isoOf(now),
    clock: 'Syzygy\'s own clock',
    subject,
    pinnedRevisionAtClose: { commit: subject.pinnedRevision.commit, revisionLabel: revision.label, label: 'Observed', basis: 'pinned commit and tree rehashed at close; selection history remains Inferred' },
    configuration: { declared: { ...declared, deadline: declared.deadline.declared }, declaredBy: 'operator', label: 'Inferred' },
    principal: { name: declared.operator, declaredBy: 'operator', credentialIdentity: 'Unknown' },
    brief: isRecord(brief)
      ? { issuedAt: text(brief['issuedAt']) ?? null, files: brief['files'] ?? null, label: 'Inferred' }
      : { issuedAt: null, why: `${RUN_LAYOUT.briefRecord} cannot be read`, label: 'Unknown' },
    executionRule: isRecord(brief) && isRecord(brief['executionRule']) ? { ...brief['executionRule'], label: 'Inferred' } : { why: `${RUN_LAYOUT.briefRecord} names no execution rule`, label: 'Unknown' },
    reportedCommands: reportedCommands(run, subject.clone.path, secret),
    agentUsage: usage,
    steps: stepInstantsOf(stepLog),
    stepMeasures: stepMeasures(stepLog, now),
    sessionUsage: usageRead,
    credential: { atClose: credential, breaches: breachLog(run), ...(credential.required ? { disclosure: CREDENTIAL_CHECK_DISCLOSURE } : {}) },
    declaredProvider: { provider: declared.agentProvider, contentClasses: subject.contentClasses, label: 'Inferred', actualTransmission: 'Unknown' },
    noProviderCall: NO_PROVIDER_CALL,
    credentialsIssued: NO_CREDENTIAL_ISSUED,
    stored: { label: 'Inferred', basis: 'the digest of each file in the run directory as Syzygy read it at close; no body is copied, so no brief, prompt or transcript body enters this record', ...stored },
    disclosures: credential.required ? [...DISCLOSURES, CREDENTIAL_CHECK_DISCLOSURE] : DISCLOSURES,
  };
  const encoded = encodeExecutionRecord(record);
  if (encoded === null) {
    return refuse('capacity', `the Execution Record cannot stay within ${CLOSE_RECORD_MAX_BYTES} UTF-8 bytes and the status reader's JSON bounds, even with the step measures Unknown for record capacity and compact JSON`);
  }
  try {
    fs.writeFileSync(recordFile, encoded, { mode: 0o600, flag: 'wx' });
  } catch (cause) {
    return refuse('write', `the Execution Record could not be written (${errno(cause)})`);
  }
  logStep(run, 'close', now, { outcome: 'closed', usage: usage.state });
  return {
    ok: true,
    report: {
      command: 'close',
      outcome: credential.required && !credential.passed ? 'closed-with-finding' : 'closed',
      run,
      record: recordFile,
      closedAt: isoOf(now),
      usage,
      cost: costLine(usageRead).text,
      credential,
      storedFiles: stored.files.length,
      disclosures: record.disclosures,
    },
  };
}

const FAST_SITE_MAX_DEPTH = 16;
const FAST_SITE_MAX_ENTRIES = 10_000;
const FAST_HTML_FILE_MAX_BYTES = 16 * 1024 * 1024;
const FAST_SITE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const FAST_UTF8 = new TextDecoder('utf-8', { fatal: true });
const FAST_CLOSE_REFUSAL_SUFFIX = 'close refuses to record a fast run as reviewed, and there is no promotion path — start a new full run instead';

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Fail-closed defense-in-depth anti-promotion check for `close`:
 * - Returns `null` only when `site/` does not exist (`isMissingEntry`), or when every numeric `site/<n>/` directory
 *   is a real non-symlink directory containing a valid bounded `machine.json` without `fastMode` or `fastBanner`,
 *   and every `.html` file under it is a real bounded UTF-8 file containing no fast-mode banner or attribute markers.
 * - Fails closed on symlinks, non-directories, missing/unreadable/corrupt/oversized `machine.json`, any `fastMode`
 *   or `fastBanner` key (of any value), or any HTML file carrying `class="fast-draft-banner"`, `data-fast-mode="true"`,
 *   or `FAST_MODE_BANNER`. */
export function fastRenderedSiteRefusal(run: string): string | null {
  const siteRoot = path.join(run, RUN_LAYOUT.site);
  let siteStats: fs.Stats;
  try {
    siteStats = fs.lstatSync(siteRoot);
  } catch (cause) {
    if (isMissingEntry(siteRoot, cause)) return null;
    return `site directory could not be inspected for fast-mode markers (${readCause(cause)}); failing closed`;
  }
  if (siteStats.isSymbolicLink() || !siteStats.isDirectory()) {
    return 'site path is not a real directory; failing closed so no fast draft can be closed as reviewed';
  }
  let topEntries: fs.Dirent[];
  try {
    topEntries = fs.readdirSync(siteRoot, { withFileTypes: true });
  } catch (cause) {
    return `site directory could not be read for fast-mode markers (${readCause(cause)}); failing closed`;
  }

  let seenEntries = 0;
  let totalHtmlBytes = 0;

  const inspectHtmlTree = (dir: string, prefix: string, depth: number): string | null => {
    if (depth > FAST_SITE_MAX_DEPTH) {
      return `site directory exceeds maximum inspection depth (${FAST_SITE_MAX_DEPTH}) at ${prefix}; failing closed`;
    }
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (cause) {
      return `${prefix} could not be read for fast-mode markers (${readCause(cause)}); failing closed`;
    }
    for (const entry of entries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
      seenEntries += 1;
      if (seenEntries > FAST_SITE_MAX_ENTRIES) {
        return `site directory exceeds entry inspection cap (${FAST_SITE_MAX_ENTRIES}); failing closed`;
      }
      const rel = `${prefix}/${entry.name}`;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        return `${rel} is a symbolic link; failing closed so no fast draft can be closed as reviewed`;
      }
      if (entry.isDirectory()) {
        let subStats: fs.Stats;
        try {
          subStats = fs.lstatSync(full);
        } catch (cause) {
          return `${rel} could not be inspected (${readCause(cause)}); failing closed`;
        }
        if (subStats.isSymbolicLink() || !subStats.isDirectory()) {
          return `${rel} is not a real directory; failing closed`;
        }
        const nested = inspectHtmlTree(full, rel, depth + 1);
        if (nested !== null) return nested;
        continue;
      }
      if (!entry.isFile()) {
        return `${rel} is not a regular file or directory; failing closed so no fast draft can be closed as reviewed`;
      }
      if (entry.name.toLowerCase().endsWith('.html')) {
        const remaining = Math.min(FAST_HTML_FILE_MAX_BYTES, FAST_SITE_MAX_TOTAL_BYTES - totalHtmlBytes);
        if (remaining <= 0) {
          return `site HTML inspection exceeded byte cap (${FAST_SITE_MAX_TOTAL_BYTES}); failing closed`;
        }
        let bytes: Buffer;
        try {
          bytes = readBoundedFile(full, remaining, { followLink: false });
        } catch (cause) {
          return `${rel} could not be read for fast-mode markers (${readCause(cause, remaining)}); failing closed`;
        }
        totalHtmlBytes += bytes.byteLength;
        let html: string;
        try {
          html = FAST_UTF8.decode(bytes);
        } catch {
          return `${rel} is not valid UTF-8 text; failing closed so no fast draft can be closed as reviewed`;
        }
        if (html.includes('class="fast-draft-banner"') || html.includes('data-fast-mode="true"') || html.includes(FAST_MODE_BANNER)) {
          return `fast-mode unreviewed-draft marker found in ${rel}; ${FAST_CLOSE_REFUSAL_SUFFIX}`;
        }
      }
    }
    return null;
  };

  for (const entry of topEntries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
    if (!/^(0|[1-9][0-9]*)$/u.test(entry.name)) continue;
    const siteRel = `${RUN_LAYOUT.site}/${entry.name}`;
    const siteDir = path.join(siteRoot, entry.name);
    if (entry.isSymbolicLink()) {
      return `${siteRel} is a symbolic link; failing closed so no fast draft can be closed as reviewed`;
    }
    let dirStats: fs.Stats;
    try {
      dirStats = fs.lstatSync(siteDir);
    } catch (cause) {
      return `${siteRel} could not be inspected (${readCause(cause)}); failing closed`;
    }
    if (dirStats.isSymbolicLink() || !dirStats.isDirectory()) {
      return `${siteRel} is not a real directory; failing closed so no fast draft can be closed as reviewed`;
    }
    const machinePath = path.join(siteDir, 'machine.json');
    let machineBytes: Buffer;
    try {
      machineBytes = readBoundedFile(machinePath, RUN_TREE_BOUNDS.closeRecord, { followLink: false });
    } catch (cause) {
      return `${siteRel}/machine.json could not be read (${readCause(cause, RUN_TREE_BOUNDS.closeRecord)}); failing closed — cannot verify this rendered site is not a fast draft`;
    }
    let machineText: string;
    try {
      machineText = FAST_UTF8.decode(machineBytes);
    } catch {
      return `${siteRel}/machine.json is not valid UTF-8 text; failing closed`;
    }
    let doc: unknown;
    try {
      doc = parseBoundedJson(machineText, CLOSE_RECORD_JSON_LIMITS);
    } catch {
      return `${siteRel}/machine.json is not valid bounded JSON; failing closed`;
    }
    if (!isRecord(doc)) {
      return `${siteRel}/machine.json is not a JSON object; failing closed`;
    }
    if (Object.hasOwn(doc, 'fastMode') || Object.hasOwn(doc, 'fastBanner')) {
      return `${siteRel}/machine.json carries fast-mode metadata; ${FAST_CLOSE_REFUSAL_SUFFIX}`;
    }
    const htmlRefusal = inspectHtmlTree(siteDir, siteRel, 0);
    if (htmlRefusal !== null) return htmlRefusal;
  }
  return null;
}

/** The commands the latest passed draft revision reports, each screened by the secret detectors that screen every other carried text:
 * the agent's own report, Inferred, never complete. A command any of whose fields a detector matches is withheld whole and stays
 * counted, by its position in the report and the reason; no byte of it and no digest of it is kept, since a digest of a short secret
 * can be reversed by guessing. */
function reportedCommands(run: string, clone: string, secret: (value: string) => boolean): Readonly<Record<string, unknown>> {
  const latest = latestPassedDraft(run);
  if (!latest.ok) return { label: 'Unknown', why: `the agent's reported commands are not recorded: ${latest.reason}` };
  let doc: unknown;
  try { doc = parseBoundedJson(new TextDecoder('utf-8', { fatal: true }).decode(latest.bytes), { maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 16 }); } catch { doc = undefined; }
  if (!isRecord(doc)) return { label: 'Unknown', why: `draft revision ${latest.revision} is not one bounded JSON object` };
  const entries = (Array.isArray(doc['executions']) ? doc['executions'] : []).filter(isRecord);
  const flags = executionFlags(entries, clone, storedBriefArm(run));
  // A flag's detail is fixed text and a scope one of two words, so both are kept beside a withheld command without carrying its bytes.
  const flagsOf = (index: number): Readonly<Record<string, unknown>> => (flags.applies ? { scope: flags.commands[index]!.scope, flags: flags.commands[index]!.flags } : {});
  const commands = entries.map((entry, index) => {
    const id = text(entry['id']) ?? null, command = text(entry['command']) ?? '', workingDirectory = text(entry['workingDirectory']) ?? null;
    return [id ?? '', command, workingDirectory ?? ''].some(secret)
      ? { position: index + 1, withheld: WITHHELD_TEXT, reason: 'secret-detector-match', ...flagsOf(index) }
      : { position: index + 1, id, command, workingDirectory, ...flagsOf(index) };
  });
  return {
    draftRevision: latest.revision,
    reportedBy: 'the authoring agent',
    label: 'Inferred',
    basis: 'the agent\'s own report in its latest passed draft revision; Syzygy cannot observe what the agent ran, ran nothing itself, and does not present the list as complete',
    count: commands.length,
    withheld: commands.filter((command) => 'withheld' in command).length,
    executionFlags: flags.applies ? { applies: true, flagged: flags.flagged, label: flags.label, basis: flags.basis } : flags,
    commands,
  };
}

/** The record's encoding: the familiar formatted form, else compact JSON with the same members, else either form with the step measures
 * Unknown for record capacity; null when even that record exceeds the inclusive byte ceiling or the status reader's JSON bounds. */
export function encodeExecutionRecord(record: Readonly<Record<string, unknown>> & CostLedgerRecord & { readonly stepMeasures: unknown }): string | null {
  const fits = (text: string): boolean => {
    if (Buffer.byteLength(text, 'utf8') > CLOSE_RECORD_MAX_BYTES) return false;
    try { parseBoundedJson(text, CLOSE_RECORD_JSON_LIMITS); return true; } catch { return false; }
  };
  for (const candidate of [record, { ...record, stepMeasures: CAPACITY_UNKNOWN }]) {
    const withLedger = { ...candidate, costLedger: projectCostLedgerRow(candidate) };
    for (const text of [`${JSON.stringify(withLedger, null, 2)}\n`, `${JSON.stringify(withLedger)}\n`]) if (fits(text)) return text;
  }
  return null;
}

/** The run's step log, read once by the reader rule: absent, unreadable, or its nonempty lines in physical order. */
export function readStepLog(run: string): StepLogSnapshot {
  const read = readLog(run, RUN_LAYOUT.steps);
  if (!read.ok) return { state: 'unreadable', why: read.why };
  return read.absent ? { state: 'absent' } : { state: 'read', lines: read.lines };
}

/** The instants of Syzygy's own steps, from the step log: stored, so Inferred. Only the step, instant and outcome are carried. */
export function stepInstants(run: string): Readonly<Record<string, unknown>> {
  return stepInstantsOf(readStepLog(run));
}

function stepInstantsOf(snapshot: StepLogSnapshot): Readonly<Record<string, unknown>> {
  if (snapshot.state === 'unreadable') return { label: 'Unknown', basis: 'the run\'s step log, which the agent sessions can write', entries: [], unreadable: 0, why: snapshot.why };
  const lines = snapshot.state === 'absent' ? [] : snapshot.lines;
  const entries: { step: string; at: string; outcome: string | null }[] = [];
  let unreadable = 0;
  for (const line of lines.slice(0, STEP_LINES_MAX)) {
    let entry: unknown;
    try { entry = JSON.parse(line); } catch { entry = undefined; }
    if (!isRecord(entry) || text(entry['step']) === undefined || text(entry['at']) === undefined) { unreadable++; continue; }
    entries.push({ step: text(entry['step'])!, at: text(entry['at'])!, outcome: text(entry['outcome']) ?? null });
  }
  return { label: 'Inferred', basis: 'the run\'s step log, which the agent sessions can write', entries, unreadable: unreadable + Math.max(0, lines.length - STEP_LINES_MAX) };
}

/** The lines of the step log or the breach log, read by the reader rule under 16,777,216 bytes (REQ-polaris-generation-033 version
 * 2.18). A log absent from the run directory is an empty log; one that stands at its path but cannot be read (not a regular file, past its
 * bound, or any other failed open or read) is Unknown, never empty: no evidence is not zero (VIS-2). */
function readLog(run: string, name: string): { readonly ok: true; readonly lines: string[]; readonly absent: boolean } | { readonly ok: false; readonly why: string } {
  const file = path.join(run, name);
  try {
    return { ok: true, absent: false, lines: readBoundedText(file, RUN_TREE_BOUNDS.log).split('\n').filter((line) => line !== '') };
  } catch (cause) {
    if (isMissingEntry(file, cause)) return { ok: true, absent: true, lines: [] };
    return { ok: false, why: `${name} cannot be read (${readCause(cause, RUN_TREE_BOUNDS.log)})` };
  }
}

/** The adapter-credential breach log, as stored: Inferred; one Unknown entry where it stands at its path but cannot be read. */
export function breachLog(run: string): readonly unknown[] {
  const read = readLog(run, RUN_LAYOUT.credentialBreaches);
  if (!read.ok) return [{ unreadable: true, why: read.why, label: 'Unknown' }];
  return read.lines.slice(0, STEP_LINES_MAX).map((line) => {
    try { const entry: unknown = JSON.parse(line); return isRecord(entry) ? { ...entry, label: 'Inferred' } : { unreadable: true }; } catch { return { unreadable: true }; }
  });
}

/** The read bound of a stored file a stated rule bounds (REQ-polaris-generation-034, syzygy-3efd.76): the brief record, 262,144 bytes; the
 * draft check is given and every frozen draft revision, 4,194,304; the run file and every draft or inventory check record, 16,777,216; a
 * derived record, 4,194,304. Every other stored file is read under its own size as its descriptor gives it. */
export function storedFileBound(rel: string): number | undefined {
  if (rel === 'brief.json') return 262_144;
  if (/^drafts\/(?:next|rev-(?:0|[1-9][0-9]*))\.json$/u.test(rel)) return 4_194_304;
  if (rel === 'run-advice.json') return 16_777_216;
  if (/^(?:inventory\/)?checks\/rev-(?:0|[1-9][0-9]*)\.json$/u.test(rel)) return 16_777_216;
  if (/^derived\/rev-(?:0|[1-9][0-9]*)\.json$/u.test(rel)) return 4_194_304;
  return undefined;
}

/** Every regular file under the run directory, with its size and digest; the record itself is not yet written. Each is read by the reader
 * rule, opened once without blocking: a listed entry that is not a regular file when opened, one past its bound, and one grown after its
 * size was taken are counted in `notListed`, never digested, as an entry that cannot be read always was. */
function storedFiles(run: string): { readonly files: readonly { readonly path: string; readonly bytes: number; readonly sha256: string }[]; readonly notListed: number } {
  const files: { path: string; bytes: number; sha256: string }[] = [];
  let notListed = 0;
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { notListed++; return; }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.isFile() || files.length >= MAX_STORED_FILES) { notListed++; continue; }
      try {
        const rel = path.relative(run, full).split(path.sep).join('/');
        const bound = storedFileBound(rel);
        const bytes = bound === undefined ? readFileAsSized(full) : readBoundedFile(full, bound);
        files.push({ path: rel, bytes: bytes.byteLength, sha256: sha256(bytes) });
      } catch { notListed++; }
    }
  };
  walk(run);
  return { files, notListed };
}
