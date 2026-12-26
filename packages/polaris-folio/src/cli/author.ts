// Bounded authoring & 1-turn mechanical repair loop (PFOL-REQ-007).
// Supports: --edition <json>, --stand-in <dir> (offline deterministic tests), and live Claude Code CLI.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { bundleFolio, type BundleFolioResult } from '../core/bundle.js';
import type { DisclosureRecord, ValidationDiagnostic } from '../core/edition.js';
import {
  collectReferencedPaths,
  listTrackedBlobs,
  materializeReadOnlySnapshot,
  readPinnedSources,
  type PinnedSourceSnapshot,
} from './git-pin.js';
import { createEditionTextScreener, type LoadedScreeningPolicy } from './screen.js';

const execFileAsync = promisify(execFile);

export interface AuthorPromptInput {
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly trackedFiles: readonly string[];
  readonly journey?: string;
}

/** Builds a concise, contract-grounded prompt producing coordinate-free Polaris Folio edition.json v1. */
export function buildAuthorPrompt(input: AuthorPromptInput): string {
  const sampleFiles = input.trackedFiles.slice(0, 80).join('\n');
  const truncatedNote =
    input.trackedFiles.length > 80 ? `\n... (${input.trackedFiles.length - 80} more tracked files)` : '';
  const journeyLine =
    input.journey !== undefined && input.journey.trim().length > 0
      ? `Focus the walkthrough on this journey/topic: ${input.journey}\n`
      : 'Choose the single most revealing end-to-end runtime journey through the codebase.\n';

  return `You are authoring a Polaris Folio interactive codebase reading (edition.json, version 1).
Subject: ${input.repoName} @ ${input.commit}${input.tag ? ` (${input.tag})` : ''}
${journeyLine}
Tracked files in this read-only pinned snapshot (${input.trackedFiles.length} total):
${sampleFiles}${truncatedNote}

Hard rules:
1. Return ONLY one valid JSON object matching version: 1 of PolarisFolioEditionInput (no markdown fences or commentary outside JSON).
2. OMIT all pixel coordinates (x, y, w, h, viewBox) on flow/tree/state/map diagrams — the layout engine computes overlap-free geometry automatically.
3. Every { "file", "lines": [start, end] } anchor and "file:start-end" ref MUST resolve to exact 1-based line numbers in the snapshot. Include exact short "quote" strings on key anchors.
4. For every non-trivial decision gate where comments or helper names might mislead a reader, verify the executable code (not comments) and attach "predicateTrace": { "predicate", "guardAnchor", "actionAnchor", "nonGatingHelper" }.
5. Record genuinely unverified behavior in "unknowns" rather than guessing.
6. Never include secrets, tokens, or credentials in any string.
7. Include: subject (with facts), prelude (example + 2-3 beats with diagrams), groups, 5-8 scenes (with scenarios, diagrams using flow/tree/state/sequence, asides, and a final check scene with isCheckScene: true), symbols, map, tensions, unknowns, and 2-3 self-checks (each with exactly one correct choice).
`;
}

/** Builds the targeted mechanical repair prompt (at most 1 turn) carrying structured validation diagnostics. */
export function buildRepairPrompt(previousJson: string, diagnostics: readonly ValidationDiagnostic[]): string {
  return `Your previous Polaris Folio edition.json failed fail-closed validation with ${diagnostics.length} diagnostic(s).
Fix ONLY the reported defects while preserving all accurate content. Return ONLY the repaired JSON object (no markdown fences).

Diagnostics:
${JSON.stringify(diagnostics, null, 2)}

Previous JSON:
${previousJson}
`;
}

/** Extracts a JSON object from raw model output (tolerates optional fenced ```json blocks). */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/u.exec(trimmed);
  const candidate = fenced !== null ? fenced[1]!.trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Author output did not contain a JSON object');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export interface AuthorSessionOptions {
  readonly repoDir: string;
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly policy: LoadedScreeningPolicy;
  readonly journey?: string;
  readonly editionPath?: string;
  readonly standInDir?: string;
  readonly collectionHref?: string;
  readonly claudeBin?: string;
  readonly timeoutMs?: number;
  readonly maxTurns?: number;
}

export type AuthorSessionResult =
  | {
      readonly ok: true;
      readonly attempts: number;
      readonly bundle: Extract<BundleFolioResult, { readonly ok: true }>;
      readonly snapshot: PinnedSourceSnapshot;
    }
  | {
      readonly ok: false;
      readonly attempts: number;
      readonly diagnostics: readonly ValidationDiagnostic[];
    };

async function invokeClaudeOnce(
  claudeBin: string,
  prompt: string,
  cwd: string,
  timeoutMs: number,
  maxTurns: number,
): Promise<string> {
  const { stdout } = await execFileAsync(
    claudeBin,
    ['-p', prompt, '--output-format', 'text', '--max-turns', String(maxTurns)],
    {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return stdout;
}

async function bundleCandidate(
  candidate: unknown,
  repoDir: string,
  commit: string,
  tag: string | undefined,
  policy: LoadedScreeningPolicy,
  disclosureBase: Omit<DisclosureRecord, 'withheldFiles' | 'redactedSpanFiles'>,
  collectionHref?: string,
): Promise<{ readonly bundle: BundleFolioResult; readonly snapshot: PinnedSourceSnapshot }> {
  const referenced = collectReferencedPaths(candidate);
  const snapshot = await readPinnedSources(repoDir, commit, policy, {
    onlyPaths: referenced,
    ...(tag !== undefined ? { tag } : {}),
  });
  const disclosure: DisclosureRecord = {
    ...disclosureBase,
    withheldFiles: snapshot.withheldFiles.length,
    redactedSpanFiles: snapshot.redactedSpanFiles.length,
  };
  const bundle = bundleFolio(candidate, snapshot.sources, {
    screenText: createEditionTextScreener(policy),
    disclosure,
    ...(collectionHref !== undefined ? { collectionHref } : {}),
  });
  return { bundle, snapshot };
}

/** Runs supplied edition, stand-in author, or bounded Claude Code authoring with at most 1 repair turn. */
export async function runAuthorSession(options: AuthorSessionOptions): Promise<AuthorSessionResult> {
  // Mode 1: Direct supplied edition.json (no external author session).
  if (options.editionPath !== undefined) {
    let rawObj: unknown;
    try {
      rawObj = JSON.parse(readFileSync(options.editionPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        attempts: 1,
        diagnostics: [
          {
            code: 'schema-invalid',
            path: '$',
            message: `Cannot parse edition JSON ${options.editionPath}: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
    const { bundle, snapshot } = await bundleCandidate(
      rawObj,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      {
        authorReadUnscreenedTrackedFiles: false,
        provider: null,
        statement: 'Bundled directly from supplied edition.json against SEC-5 screened pinned Git objects.',
      },
      options.collectionHref,
    );
    if (bundle.ok) return { ok: true, attempts: 1, bundle, snapshot };
    return { ok: false, attempts: 1, diagnostics: bundle.diagnostics };
  }

  // Mode 2: Deterministic stand-in directory (attempt-1.json + optional repair.json / attempt-2.json).
  if (options.standInDir !== undefined) {
    const firstPath = join(options.standInDir, 'attempt-1.json');
    if (!existsSync(firstPath)) {
      return {
        ok: false,
        attempts: 1,
        diagnostics: [{ code: 'schema-invalid', path: '$', message: `Stand-in missing ${firstPath}` }],
      };
    }
    const disclosureBase = {
      authorReadUnscreenedTrackedFiles: true,
      provider: 'stand-in',
      statement:
        'Authoring stand-in read tracked repository files directly (disclosed under D11 / OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25); every emitted source file and authored string was screened fail-closed under SEC-5 before bundling.',
    };
    const raw1 = readFileSync(firstPath, 'utf8');
    const obj1 = JSON.parse(raw1);
    const res1 = await bundleCandidate(
      obj1,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      disclosureBase,
      options.collectionHref,
    );
    if (res1.bundle.ok) {
      return { ok: true, attempts: 1, bundle: res1.bundle, snapshot: res1.snapshot };
    }

    // Max 1 mechanical repair turn.
    const repairPath = existsSync(join(options.standInDir, 'repair.json'))
      ? join(options.standInDir, 'repair.json')
      : join(options.standInDir, 'attempt-2.json');
    if (!existsSync(repairPath)) {
      return { ok: false, attempts: 1, diagnostics: res1.bundle.diagnostics };
    }
    // Verify repair prompt constructs cleanly with structured diagnostics.
    void buildRepairPrompt(raw1, res1.bundle.diagnostics);
    const obj2 = JSON.parse(readFileSync(repairPath, 'utf8'));
    const res2 = await bundleCandidate(
      obj2,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      disclosureBase,
      options.collectionHref,
    );
    if (res2.bundle.ok) {
      return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot };
    }
    return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics };
  }

  // Mode 3: Live bounded Claude Code CLI authoring over a read-only materialized snapshot.
  const claudeBin = options.claudeBin ?? 'claude';
  const timeoutMs = options.timeoutMs ?? 180_000;
  const maxTurns = options.maxTurns ?? 12;
  const snapDir = mkdtempSync(join(tmpdir(), 'polaris-snap-'));
  const disclosureBase = {
    authorReadUnscreenedTrackedFiles: true,
    provider: claudeBin,
    statement:
      'Author session read tracked files from a pinned read-only snapshot directly (disclosed under D11 / OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25); every emitted source file and authored string was screened fail-closed under SEC-5 before bundling.',
  };

  try {
    const blobs = await listTrackedBlobs(options.repoDir, options.commit);
    await materializeReadOnlySnapshot(options.repoDir, options.commit, snapDir);
    const prompt1 = buildAuthorPrompt({
      repoName: options.repoName,
      commit: options.commit,
      ...(options.tag !== undefined ? { tag: options.tag } : {}),
      trackedFiles: blobs.map((b) => b.path).sort(),
      ...(options.journey !== undefined ? { journey: options.journey } : {}),
    });

    const out1 = await invokeClaudeOnce(claudeBin, prompt1, snapDir, timeoutMs, maxTurns);
    let obj1: unknown;
    try {
      obj1 = extractJsonObject(out1);
    } catch (err) {
      const diag: ValidationDiagnostic[] = [
        { code: 'schema-invalid', path: '$', message: err instanceof Error ? err.message : String(err) },
      ];
      const out2 = await invokeClaudeOnce(claudeBin, buildRepairPrompt(out1, diag), snapDir, timeoutMs, 4);
      const obj2 = extractJsonObject(out2);
      const res2 = await bundleCandidate(
        obj2,
        options.repoDir,
        options.commit,
        options.tag,
        options.policy,
        disclosureBase,
        options.collectionHref,
      );
      if (res2.bundle.ok) return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot };
      return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics };
    }

    const res1 = await bundleCandidate(
      obj1,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      disclosureBase,
      options.collectionHref,
    );
    if (res1.bundle.ok) return { ok: true, attempts: 1, bundle: res1.bundle, snapshot: res1.snapshot };

    // Bounded single mechanical repair pass.
    const prompt2 = buildRepairPrompt(JSON.stringify(obj1, null, 2), res1.bundle.diagnostics);
    const out2 = await invokeClaudeOnce(claudeBin, prompt2, snapDir, timeoutMs, 4);
    const obj2 = extractJsonObject(out2);
    const res2 = await bundleCandidate(
      obj2,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      disclosureBase,
      options.collectionHref,
    );
    if (res2.bundle.ok) return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot };
    return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics };
  } finally {
    rmSync(snapDir, { recursive: true, force: true });
  }
}
