// Bounded authoring & 1-turn mechanical repair coordinator (PFOL-REQ-007).
// Enforces SEC-2/SEC-5 (every file materialized for live authoring AND every prompt/output/stderr is
// screened fail-closed under the adopted policy before egress or surfacing; secret-detected aborts
// immediately without repair), SEC-3 (read-only tools, disabled settings/hooks/MCP, clean signal unwinding),
// exact commit/tag binding, and truthful provenance across supplied, stand-in, and live modes.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { bundleFolio, type BundleFolioResult } from '../core/bundle.js';
import type {
  AuthorProvenance,
  BranchVerificationSummary,
  DisclosureRecord,
  PolarisFolioEditionInput,
  ValidationDiagnostic,
} from '../core/edition.js';
import { validateEdition } from '../core/validate.js';
import { summarizeBranchReport, verifyBranches } from './branch-verify.js';
import {
  collectReferencedPaths,
  materializeReadOnlySnapshot,
  readPinnedSources,
  type PinnedSourceSnapshot,
} from './git-pin.js';
import { createEditionTextScreener, REDACTED_LINE_MARKER, type LoadedScreeningPolicy } from './screen.js';

/** Thrown when SIGINT or SIGTERM interrupts an active child process so outer finally blocks unwind cleanly. */
export class InterruptedError extends Error {
  readonly signal: NodeJS.Signals;
  readonly exitCode: number;
  constructor(signal: NodeJS.Signals) {
    super(`Interrupted by ${signal}`);
    this.name = 'InterruptedError';
    this.signal = signal;
    this.exitCode = signal === 'SIGINT' ? 130 : 143;
  }
}

const CODE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.go', '.py', '.rs', '.c', '.h', '.cc', '.cpp', '.hpp',
  '.java', '.kt', '.rb', '.php', '.cs', '.swift', '.scala', '.ex', '.exs', '.sh', '.sql',
]);
const ENTRY_MANIFESTS = new Set([
  'package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml', 'setup.py', 'Makefile', 'README.md',
]);
const TEST_FILE_RE = /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[^./]+$|_test\.go$/u;

function filePriority(relPath: string): number {
  const firstSeg = relPath.split('/')[0] ?? relPath;
  const hidden = firstSeg.startsWith('.');
  const isEntry = !relPath.includes('/') && ENTRY_MANIFESTS.has(relPath);
  if (isEntry) return 0;
  const ext = extname(relPath).toLowerCase();
  const isCode = CODE_EXTENSIONS.has(ext);
  const isTest = TEST_FILE_RE.test(relPath);
  if (!hidden && isCode && !isTest) return 1;
  if (!hidden && isCode) return 2;
  if (!hidden) return 3;
  if (isCode) return 4;
  return 5;
}

/** Produces a directory-balanced file inventory prioritizing source code and entry manifests. */
export function summarizeTrackedFiles(
  trackedFiles: readonly string[],
  maxFiles = 80,
): { readonly dirSummary: string; readonly sampleFiles: readonly string[] } {
  const buckets = new Map<string, string[]>();
  for (const file of trackedFiles) {
    const slash = file.indexOf('/');
    const top = slash === -1 ? '(root)' : `${file.slice(0, slash)}/`;
    const list = buckets.get(top) ?? [];
    list.push(file);
    buckets.set(top, list);
  }

  const dirSummary = [...buckets.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([dir, files]) => `${dir} (${files.length})`)
    .join(', ');

  if (trackedFiles.length <= maxFiles) {
    return { dirSummary, sampleFiles: [...trackedFiles].sort() };
  }

  const orderedBuckets = [...buckets.entries()]
    .map(([dir, files]) => {
      const sorted = [...files].sort((a, b) => filePriority(a) - filePriority(b) || a.localeCompare(b));
      const bestPrio = sorted.length > 0 ? filePriority(sorted[0]!) : 9;
      return { dir, bestPrio, hidden: dir.startsWith('.'), files: sorted, cursor: 0 };
    })
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.bestPrio - b.bestPrio || a.dir.localeCompare(b.dir));

  const picked: string[] = [];
  while (picked.length < maxFiles) {
    let advanced = false;
    for (const bucket of orderedBuckets) {
      if (picked.length >= maxFiles) break;
      if (bucket.cursor < bucket.files.length) {
        picked.push(bucket.files[bucket.cursor++]!);
        advanced = true;
      }
    }
    if (!advanced) break;
  }

  return { dirSummary, sampleFiles: picked };
}

export interface AuthorPromptInput {
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly trackedFiles: readonly string[];
  readonly journey?: string;
}

/** Builds a concise, contract-grounded prompt producing coordinate-free Polaris Folio edition.json v1. */
export function buildAuthorPrompt(input: AuthorPromptInput): string {
  const { dirSummary, sampleFiles } = summarizeTrackedFiles(input.trackedFiles, 80);
  const sampleBlock = sampleFiles.join('\n');
  const truncatedNote =
    input.trackedFiles.length > sampleFiles.length
      ? `\n... (${input.trackedFiles.length - sampleFiles.length} more SEC-5 admitted files; use Glob/Grep to explore)`
      : '';
  const journeyLine =
    input.journey !== undefined && input.journey.trim().length > 0
      ? `Focus the walkthrough on this journey/topic: ${input.journey}\n`
      : 'Choose the single most revealing end-to-end runtime journey through the codebase.\n';
  const tagField = input.tag !== undefined ? `, "tag": ${JSON.stringify(input.tag)}` : '';

  return `You are authoring a Polaris Folio interactive codebase reading (edition.json, version 1).
Subject: ${input.repoName} @ ${input.commit}${input.tag ? ` (${input.tag})` : ''}
${journeyLine}
Working directory contains ONLY SEC-5 screened pinned files (${input.trackedFiles.length} files): ${dirSummary || '(empty)'}
Representative admitted files in this read-only snapshot:
${sampleBlock}${truncatedNote}

Exact JSON schema (version 1):
{
  "version": 1,
  "subject": {
    "name": "org/repo", "shortName": "repo", "tagline": "one-line summary",
    "commit": "${input.commit}"${tagField}, "language": "py|go|ts|rs|...", "scope": "files covered",
    "facts": [{ "label": "Fact name", "value": "short value", "ref": "path/file.ext:10-15" }]
  },
  "prelude": {
    "example": { "caption": "short caption", "code": "2-4 line realistic snippet", "ref": "path/file.ext:10-20" },
    "beats": [{
      "tab": "1-2 word tab", "title": "beat heading", "text": "1-2 sentence explanation",
      "diagram": { "kind": "flow|tree|state", "caption": "...", "nodes": [{"id":"a","label":"...","sub":"...","tone":"default|ok|warn|muted|external"}], "edges": [{"id":"e1","from":"a","to":"b","label":"...","dashed":false}] },
      "activeNodes": ["a"], "activeEdges": ["e1"]
    }]
  },
  "groups": [{ "id": "intro", "label": "Intro", "start": 0 }, { "id": "core", "label": "Core", "start": 1 }],
  "scenes": [{
    "key": "unique-slug", "group": "core", "label": "short nav label", "takeaway": "one sentence",
    "location": "Core · 1 of 6", "title": "Scene title",
    "anchor": { "file": "path/file.ext", "lines": [10, 25], "quote": "exact substring from those lines" },
    "callStack": ["entry()", "callee()"],
    "prose": ["Paragraph referencing \`symbol\` in backticks."],
    "diagram": { "kind": "flow|tree|state|sequence", "caption": "...", ... },
    "scenarios": [{
      "id": "s1", "label": "Pill label", "anchor": { "file": "path/file.ext", "lines": [12, 18] },
      "activeNodes": ["a"], "activeEdges": ["e1"],
      "state": { "var": "value" }, "note": "what happens on this path",
      "predicateTrace": { "predicate": "fn_or_field", "guardAnchor": {"file":"...","lines":[1,2]}, "actionAnchor": {"file":"...","lines":[3,4]}, "negated": false, "nonGatingHelper": "optional" }
    }],
    "asides": [{ "ask": "Question?", "answer": "Answer.", "anchor": {"file":"...","lines":[1,5]} }],
    "tensionRef": "optional-tension-id", "unknown": null, "isCheckScene": false
  }],
  "symbols": { "SymbolName": { "kind": "class|function|method", "summary": "1 sentence", "ref": "path/file.ext:10-12" } },
  "map": { "caption": "Module map", "nodes": [{"id":"m1","label":"file.ext","sub":"role","scene":"scene-key"}], "edges": [{"id":"me1","from":"m1","to":"m2","label":"calls"}] },
  "tensions": [{ "id": "t1", "title": "...", "declared": {"text":"...","file":"...","lines":[1,2]}, "reality": {"text":"...","file":"...","lines":[3,4]}, "scene": "scene-key" }],
  "unknowns": [{ "text": "Unverified aspect", "reason": "Why it is unknown in this static snapshot" }],
  "checks": [{ "id": "c1", "prompt": "Predict the outcome...", "choices": [{"id":"a","label":"...","correct":true},{"id":"b","label":"..."}], "explanation": "...", "anchor": {"file":"...","lines":[1,5]}, "scene": "scene-key" }]
}
For "kind": "sequence" diagrams use { "kind": "sequence", "caption": "...", "participants": [{"id":"p1","label":"...","sub":"..."}], "messages": [{"id":"m1","from":"p1","to":"p2","label":"...","dashed":false}] } (scenarios highlight message ids via activeEdges).

Hard rules:
1. Return ONLY one valid JSON object matching version: 1 above (no prose outside JSON).
2. OMIT all pixel coordinates (x, y, w, h, viewBox) on every flow/tree/state/map diagram — auto-layout computes overlap-free geometry.
3. subject.commit MUST equal "${input.commit}" exactly${input.tag ? ` (and subject.tag, if present, MUST equal ${JSON.stringify(input.tag)})` : ' (omit subject.tag because this commit has no exact tag)'}.
4. Inspect the actual files in the working directory before citing line numbers! Every { "file", "lines": [start, end] } anchor and "file:start-end" ref MUST be 1-based inclusive within the file's real line count, MUST NOT cite any ${REDACTED_LINE_MARKER} line, and every "quote" MUST appear verbatim (modulo whitespace) inside those lines.
5. groups[0].start MUST be 0 (Prelude), subsequent starts strictly ascending in 1..scenes.length, and each scene's "group" MUST match the group whose start range owns its 1-based view index.
6. Verify executable code (not comments/docstrings) on multi-decision gates and attach "predicateTrace" on scenarios and checks where a conditional controls the branch (set "negated": true whenever the branch executes only when the predicate is false, such as inside \`else\`, \`if (!pred)\`, or after an early-return \`if (pred) return\`).
7. Record genuinely unverified aspects in "unknowns" instead of guessing. Never include secrets or credentials in any string.
8. Produce 2-3 prelude beats, 5-6 scenes (with final scene having "isCheckScene": true), 2-3 self-checks (each with exactly 1 choice having "correct": true).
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

/** Extracts a JSON object from raw model output (tries direct JSON.parse first so triple backticks inside JSON strings succeed). */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Fall through to fence/brace extraction.
  }

  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/u.exec(trimmed);
  const candidate = fenceMatch !== null ? fenceMatch[1]!.trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Author output did not contain a JSON object');
  }
  try {
    const parsed: unknown = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Author output root must be a JSON object');
    }
    return parsed;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error('Author output contained invalid JSON syntax');
    }
    throw err;
  }
}

export interface AuthorSessionOptions {
  readonly repoDir: string;
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly tags?: readonly string[];
  readonly policy: LoadedScreeningPolicy;
  readonly journey?: string;
  readonly editionPath?: string;
  readonly standInDir?: string;
  readonly collectionHref?: string;
  readonly claudeBin?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly maxTurns?: number;
  readonly onProgress?: (message: string) => void;
  readonly signal?: AbortSignal;
}

export type AuthorSessionResult =
  | {
      readonly ok: true;
      readonly attempts: number;
      readonly sourceMode: 'supplied' | 'stand-in' | 'live-screened';
      readonly bundle: Extract<BundleFolioResult, { readonly ok: true }>;
      readonly snapshot: PinnedSourceSnapshot;
      readonly disclosure: DisclosureRecord;
    }
  | {
      readonly ok: false;
      readonly attempts: number;
      readonly diagnostics: readonly ValidationDiagnostic[];
      readonly disclosure: DisclosureRecord;
    };

const SAFE_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u;

export function validateModelName(modelName: string): void {
  if (!SAFE_MODEL_RE.test(modelName)) {
    throw new Error(`Invalid --model ${JSON.stringify(modelName)}: expected a model identifier without leading hyphen or whitespace`);
  }
}

const MAX_CLAUDE_STDOUT_BYTES = 16 * 1024 * 1024;
const MAX_CLAUDE_STDERR_BYTES = 256 * 1024;

type AdapterDraftOutcome =
  | { readonly ok: true; readonly rawText: string; readonly parsed: unknown }
  | { readonly ok: false; readonly rawText?: string; readonly repairable: boolean; readonly diagnostics: readonly ValidationDiagnostic[] };

interface AuthorAdapter {
  readonly sourceMode: 'supplied' | 'stand-in' | 'live-screened';
  readonly produceDraft: (
    attempt: number,
    previousText?: string,
    previousDiagnostics?: readonly ValidationDiagnostic[],
  ) => Promise<AdapterDraftOutcome>;
  readonly canRepair: boolean;
  readonly resolveDisclosure: (
    snapshot?: PinnedSourceSnapshot,
    parsed?: unknown,
    branchVerification?: BranchVerificationSummary,
  ) => DisclosureRecord;
}

function readJsonFileSafely(
  filePath: string,
  label: string,
): { readonly ok: true; readonly rawText: string; readonly parsed: unknown } | { readonly ok: false; readonly message: string } {
  let rawText: string;
  try {
    rawText = readFileSync(filePath, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { ok: false, message: `${label} not found: ${filePath}` };
    }
    return { ok: false, message: `Cannot read ${label} ${filePath} (${code ?? 'I/O error'})` };
  }
  try {
    return { ok: true, rawText, parsed: JSON.parse(rawText) };
  } catch {
    return { ok: false, message: `Cannot parse ${label} ${filePath}: invalid JSON syntax` };
  }
}

export function extractSavedProvenance(parsed: unknown): AuthorProvenance | null {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const ap = (parsed as Record<string, unknown>)['authorProvenance'];
  if (typeof ap !== 'object' || ap === null || Array.isArray(ap)) return null;
  const rec = ap as Record<string, unknown>;
  const rawRead = rec['authorReadUnscreenedTrackedFiles'];
  if (
    (rec['provider'] === null || typeof rec['provider'] === 'string')
    && (typeof rawRead === 'boolean' || rawRead === 'unknown')
  ) {
    const mode = rec['sourceMode'];
    const withheld = rec['withheldFiles'];
    const redacted = rec['redactedSpanFiles'];
    return {
      provider: rec['provider'] as string | null,
      authorReadUnscreenedTrackedFiles: rawRead,
      ...(mode === 'supplied' || mode === 'stand-in' || mode === 'live-screened' ? { sourceMode: mode } : {}),
      ...(typeof withheld === 'number' && Number.isInteger(withheld) && withheld >= 0 ? { withheldFiles: withheld } : {}),
      ...(typeof redacted === 'number' && Number.isInteger(redacted) && redacted >= 0 ? { redactedSpanFiles: redacted } : {}),
    };
  }
  return null;
}

/** Builds one canonical disclosure record so initial runs and saved-edition rebuilds produce identical manifests. */
export function buildCanonicalDisclosure(
  policy: LoadedScreeningPolicy,
  params: {
    readonly sourceMode: 'supplied' | 'stand-in' | 'live-screened';
    readonly provider: string | null;
    readonly authorReadUnscreenedTrackedFiles: boolean | 'unknown';
    readonly withheldFiles: number;
    readonly redactedSpanFiles: number;
    readonly providerLaunchFailed?: boolean;
    readonly branchVerification?: BranchVerificationSummary;
  },
): DisclosureRecord {
  let statement: string;
  if (params.providerLaunchFailed === true) {
    statement =
      `Prepared SEC-5 screened read-only snapshot (policy ${policy.policyId}; ${params.withheldFiles} repository files withheld fail-closed and ${params.redactedSpanFiles} span-redacted), but the author CLI failed to launch or was refused before running.`;
  } else if (params.sourceMode === 'live-screened') {
    statement =
      `Author session (${params.provider ?? 'claude'}) read only SEC-5 screened pinned files from a read-only snapshot (policy ${policy.policyId}; ${params.withheldFiles} repository files withheld fail-closed and ${params.redactedSpanFiles} span-redacted before egress); every emitted source file and authored string was re-screened fail-closed under SEC-5 before bundling.`;
  } else if (params.sourceMode === 'stand-in') {
    statement =
      `Bundled from deterministic local stand-in fixtures without invoking an external model provider; every emitted source file and authored string was screened fail-closed under SEC-5 (policy ${policy.policyId}).`;
  } else if (params.authorReadUnscreenedTrackedFiles === true) {
    statement =
      `Bundled from supplied edition.json carrying prior unscreened-read provenance (provider: ${params.provider ?? 'unknown'}); a secret in those tracked files may have reached the provider. Every emitted source file and authored string was screened fail-closed under SEC-5 before bundling.`;
  } else if (params.authorReadUnscreenedTrackedFiles === false) {
    statement =
      `Bundled directly from supplied edition.json with recorded screened provenance against SEC-5 screened pinned Git objects (policy ${policy.policyId}).`;
  } else {
    statement =
      `Bundled from supplied edition.json without recorded authoring provenance (whether the original author read unscreened tracked files is Unknown); all referenced source files and authored strings were screened fail-closed under SEC-5 (policy ${policy.policyId}).`;
  }

  return {
    authorReadUnscreenedTrackedFiles: params.authorReadUnscreenedTrackedFiles,
    provider: params.provider,
    policyId: policy.policyId,
    policySha256: policy.policySha256,
    statement,
    withheldFiles: params.withheldFiles,
    redactedSpanFiles: params.redactedSpanFiles,
    ...(params.branchVerification !== undefined ? { branchVerification: params.branchVerification } : {}),
  };
}

async function invokeClaudeOnce(
  claudeBin: string,
  prompt: string,
  cwd: string,
  timeoutMs: number,
  maxTurns: number,
  policy: LoadedScreeningPolicy,
  model?: string,
  signal?: AbortSignal,
): Promise<
  | { readonly ok: true; readonly stdout: string }
  | { readonly ok: false; readonly launchFailed: boolean; readonly diagnostics: readonly ValidationDiagnostic[] }
> {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new InterruptedError('SIGTERM');
  }
  const screener = createEditionTextScreener(policy);
  const promptHit = screener('$.prompt', prompt);
  if (promptHit.matched) {
    return {
      ok: false,
      launchFailed: true,
      diagnostics: [
        {
          code: 'secret-detected',
          path: '$.prompt',
          message: `Prompt matched SEC-5 secret detector(s) before egress: ${promptHit.detectors.join(', ')}`,
        },
      ],
    };
  }

  if (model !== undefined) {
    try {
      validateModelName(model);
    } catch (err) {
      return {
        ok: false,
        launchFailed: true,
        diagnostics: [{ code: 'schema-invalid', path: '$.model', message: err instanceof Error ? err.message : String(err) }],
      };
    }
  }

  const screenDiagnosticSnippet = (field: string, raw: string): string => {
    const trimmed = raw.trim().slice(-300);
    if (trimmed.length === 0) return '';
    const hit = screener(field, trimmed);
    return hit.matched ? '[output withheld by SEC-5]' : trimmed;
  };

  const args = [
    '-p',
    '--output-format',
    'text',
    '--tools',
    'Read,Glob,Grep',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--max-turns',
    String(maxTurns),
    ...(model !== undefined ? ['--model', model] : []),
  ];

  return await new Promise((resolveOutcome, rejectOutcome) => {
    const child = spawn(claudeBin, args, {
      cwd,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let settled = false;

    const killTree = (): void => {
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // Process group already exited.
        }
      }
      try {
        child.kill('SIGKILL');
      } catch {
        // Process already exited.
      }
    };

    const cleanupSignals = (): void => {
      if (signal !== undefined) {
        signal.removeEventListener('abort', onAbort);
      } else {
        process.off('SIGINT', onSigInt);
        process.off('SIGTERM', onSigTerm);
      }
    };

    const onSignal = (sig: NodeJS.Signals): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupSignals();
      killTree();
      // Reject instead of calling process.exit() so outer finally blocks remove snapDir & remote clones cleanly.
      rejectOutcome(new InterruptedError(sig));
    };
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupSignals();
      killTree();
      rejectOutcome(signal?.reason instanceof Error ? signal.reason : new InterruptedError('SIGTERM'));
    };
    const onSigInt = (): void => onSignal('SIGINT');
    const onSigTerm = (): void => onSignal('SIGTERM');
    if (signal !== undefined) {
      signal.addEventListener('abort', onAbort, { once: true });
    } else {
      process.once('SIGINT', onSigInt);
      process.once('SIGTERM', onSigTerm);
    }

    const finish = (
      outcome:
        | { readonly ok: true; readonly stdout: string }
        | { readonly ok: false; readonly launchFailed: boolean; readonly diagnostics: readonly ValidationDiagnostic[] },
    ): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupSignals();
      resolveOutcome(outcome);
    };

    const timer = setTimeout(() => {
      killTree();
      finish({
        ok: false,
        launchFailed: false,
        diagnostics: [
          {
            code: 'schema-invalid',
            path: '$',
            message: `Author session timed out after ${Math.round(timeoutMs / 1000)}s`,
          },
        ],
      });
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      outBytes += chunk.byteLength;
      if (outBytes > MAX_CLAUDE_STDOUT_BYTES) {
        killTree();
        finish({
          ok: false,
          launchFailed: false,
          diagnostics: [
            {
              code: 'schema-invalid',
              path: '$',
              message: 'Author session stdout exceeded 16 MiB limit',
            },
          ],
        });
        return;
      }
      outChunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (errBytes < MAX_CLAUDE_STDERR_BYTES) {
        errChunks.push(chunk);
        errBytes += chunk.byteLength;
      }
    });
    child.on('error', (err) => {
      const code = (err as NodeJS.ErrnoException).code;
      const msg =
        code === 'ENOENT'
          ? `Author CLI (${claudeBin}) not found on PATH. Install Claude Code CLI or pass --edition <path> to bundle an existing edition.json.`
          : `Failed to launch author CLI (${claudeBin}): ${err.message}`;
      finish({ ok: false, launchFailed: true, diagnostics: [{ code: 'schema-invalid', path: '$', message: msg }] });
    });
    child.on('close', (code, signal) => {
      const stdoutStr = Buffer.concat(outChunks).toString('utf8');
      if (code === 0) {
        finish({ ok: true, stdout: stdoutStr });
        return;
      }
      const stderrSafe = screenDiagnosticSnippet('$.stderr', Buffer.concat(errChunks).toString('utf8'));
      const stdoutSafe = screenDiagnosticSnippet('$.stdout', stdoutStr);
      const detailParts = [
        stderrSafe ? `stderr: ${stderrSafe}` : '',
        stdoutSafe ? `stdout: ${stdoutSafe}` : '',
      ].filter((p) => p.length > 0);
      finish({
        ok: false,
        launchFailed: false,
        diagnostics: [
          {
            code: 'schema-invalid',
            path: '$',
            message: `Author CLI (${claudeBin}) exited with ${signal ? `signal ${signal}` : `code ${code}`}${detailParts.length > 0 ? ` (${detailParts.join('; ')})` : ''}`,
          },
        ],
      });
    });
    child.stdin.on('error', () => {
      // Close handler reports actual exit status.
    });
    child.stdin.end(prompt, 'utf8');
  });
}

async function bundleCandidate(
  candidate: unknown,
  options: AuthorSessionOptions,
  resolveDisclosure: (
    snapshot?: PinnedSourceSnapshot,
    parsed?: unknown,
    branchVerification?: BranchVerificationSummary,
  ) => DisclosureRecord,
): Promise<{ readonly bundle: BundleFolioResult; readonly snapshot: PinnedSourceSnapshot; readonly disclosure: DisclosureRecord }> {
  const referenced = collectReferencedPaths(candidate);
  const snapshot = await readPinnedSources(options.repoDir, options.commit, options.policy, {
    onlyPaths: referenced,
    ...(options.tag !== undefined ? { tag: options.tag } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  });

  // Single-pass validation -> branch verification -> single bundleFolio() emission (no duplicate layout/hashing pass).
  const screenText = createEditionTextScreener(options.policy);
  const validated = validateEdition(candidate, snapshot.sources, {
    screenText,
    expectedCommit: options.commit,
    ...(options.tags !== undefined ? { expectedTags: options.tags } : {}),
  });
  if (!validated.ok) {
    const preliminaryDisclosure = resolveDisclosure(snapshot, candidate);
    return { bundle: { ok: false, diagnostics: validated.diagnostics }, snapshot, disclosure: preliminaryDisclosure };
  }

  const branchReport = verifyBranches(validated.edition, snapshot.sources);
  const branchSummary = summarizeBranchReport(branchReport);
  const finalDisclosure = resolveDisclosure(snapshot, validated.edition, branchSummary);
  if (branchReport.status === 'fail') {
    return {
      bundle: {
        ok: false,
        diagnostics: branchReport.defects.map((d) => ({
          code: 'branch-verification-failed' as const,
          path: d.path,
          message: `[${d.code}] ${d.message}`,
        })),
      },
      snapshot,
      disclosure: finalDisclosure,
    };
  }

  const bundle = bundleFolio(validated.edition, snapshot.sources, {
    screenText,
    expectedCommit: options.commit,
    ...(options.tags !== undefined ? { expectedTags: options.tags } : {}),
    disclosure: finalDisclosure,
    ...(options.collectionHref !== undefined ? { collectionHref: options.collectionHref } : {}),
  });
  return { bundle, snapshot, disclosure: finalDisclosure };
}

/** Unified bounded coordinator (1 initial attempt + at most 1 mechanical repair turn; immediate abort on secret-detected). */
async function coordinateAuthoring(
  options: AuthorSessionOptions,
  adapter: AuthorAdapter,
): Promise<AuthorSessionResult> {
  const progress = options.onProgress ?? (() => undefined);
  let lastRawText: string | undefined;
  let lastDiagnostics: readonly ValidationDiagnostic[] = [];
  let lastDisclosure: DisclosureRecord = adapter.resolveDisclosure();

  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt === 2) {
      progress(`repairing ${lastDiagnostics.length} diagnostic(s) (attempt 2/2)...`);
    }
    const draft = await adapter.produceDraft(attempt, lastRawText, lastDiagnostics);
    if (!draft.ok) {
      lastDiagnostics = draft.diagnostics;
      lastRawText = draft.rawText;
      lastDisclosure = adapter.resolveDisclosure();
      const canRetry =
        attempt === 1
        && adapter.canRepair
        && draft.repairable
        && draft.rawText !== undefined
        && !draft.diagnostics.some((d) => d.code === 'secret-detected');
      if (!canRetry) {
        return { ok: false, attempts: attempt, diagnostics: draft.diagnostics, disclosure: lastDisclosure };
      }
      continue;
    }

    progress(attempt === 1 ? 'validating anchors, diagrams, and SEC-5 screening...' : 'validating repaired edition and SEC-5 screening...');
    const res = await bundleCandidate(draft.parsed, options, adapter.resolveDisclosure);
    lastDisclosure = res.disclosure;
    if (res.bundle.ok) {
      const savedProv = adapter.sourceMode === 'supplied' ? extractSavedProvenance(draft.parsed) : null;
      return {
        ok: true,
        attempts: attempt,
        sourceMode: savedProv?.sourceMode ?? adapter.sourceMode,
        bundle: res.bundle,
        snapshot: res.snapshot,
        disclosure: res.disclosure,
      };
    }

    lastDiagnostics = res.bundle.diagnostics;
    lastRawText = JSON.stringify(draft.parsed, null, 2);
    // SEC-5: never re-send a secret-flagged draft to a repair turn.
    const canRetry =
      attempt === 1
      && adapter.canRepair
      && !res.bundle.diagnostics.some((d) => d.code === 'secret-detected');
    if (!canRetry) {
      return { ok: false, attempts: attempt, diagnostics: res.bundle.diagnostics, disclosure: res.disclosure };
    }
  }

  return { ok: false, attempts: 2, diagnostics: lastDiagnostics, disclosure: lastDisclosure };
}

/** Runs supplied edition, stand-in author, or bounded Claude Code authoring over a SEC-5 screened snapshot. */
export async function runAuthorSession(options: AuthorSessionOptions): Promise<AuthorSessionResult> {
  const { policy } = options;

  // Mode 1: Direct supplied edition.json (no external author session).
  if (options.editionPath !== undefined) {
    const editionPath = options.editionPath;
    const adapter: AuthorAdapter = {
      sourceMode: 'supplied',
      canRepair: false,
      produceDraft: async () => {
        const read = readJsonFileSafely(editionPath, 'edition JSON');
        if (!read.ok) {
          return { ok: false, repairable: false, diagnostics: [{ code: 'schema-invalid', path: '$', message: read.message }] };
        }
        return { ok: true, rawText: read.rawText, parsed: read.parsed };
      },
      resolveDisclosure: (snapshot, parsed, branchVerification) => {
        const saved = extractSavedProvenance(parsed);
        const mode = saved?.sourceMode ?? 'supplied';
        const withheldFiles = Math.max(saved?.withheldFiles ?? 0, snapshot?.withheldFiles.length ?? 0);
        const redactedSpanFiles = Math.max(saved?.redactedSpanFiles ?? 0, snapshot?.redactedSpanFiles.length ?? 0);
        return buildCanonicalDisclosure(policy, {
          sourceMode: mode,
          provider: saved?.provider ?? null,
          // VIS-2: if a supplied edition carries no recorded authorProvenance, unscreened-read history is Unknown.
          authorReadUnscreenedTrackedFiles: saved?.authorReadUnscreenedTrackedFiles ?? 'unknown',
          withheldFiles,
          redactedSpanFiles,
          ...(branchVerification !== undefined ? { branchVerification } : {}),
        });
      },
    };
    return coordinateAuthoring(options, adapter);
  }

  // Mode 2: Deterministic stand-in directory (attempt-1.json + optional repair.json / attempt-2.json).
  if (options.standInDir !== undefined) {
    const standInDir = options.standInDir;
    const repairPath = existsSync(join(standInDir, 'repair.json'))
      ? join(standInDir, 'repair.json')
      : join(standInDir, 'attempt-2.json');
    const hasRepairFile = existsSync(repairPath);

    const adapter: AuthorAdapter = {
      sourceMode: 'stand-in',
      canRepair: hasRepairFile,
      produceDraft: async (attempt) => {
        const target = attempt === 1 ? join(standInDir, 'attempt-1.json') : repairPath;
        const label = attempt === 1 ? 'stand-in attempt-1' : 'stand-in repair';
        const read = readJsonFileSafely(target, label);
        if (!read.ok) {
          return { ok: false, repairable: false, diagnostics: [{ code: 'schema-invalid', path: '$', message: read.message }] };
        }
        return { ok: true, rawText: read.rawText, parsed: read.parsed };
      },
      resolveDisclosure: (snapshot, _parsed, branchVerification) =>
        buildCanonicalDisclosure(policy, {
          sourceMode: 'stand-in',
          provider: 'stand-in',
          authorReadUnscreenedTrackedFiles: false,
          withheldFiles: snapshot?.withheldFiles.length ?? 0,
          redactedSpanFiles: snapshot?.redactedSpanFiles.length ?? 0,
          ...(branchVerification !== undefined ? { branchVerification } : {}),
        }),
    };
    return coordinateAuthoring(options, adapter);
  }

  // Mode 3: Live bounded Claude Code CLI authoring over a SEC-5 screened read-only snapshot.
  const claudeBin = options.claudeBin ?? 'claude';
  const timeoutMs = options.timeoutMs ?? 300_000;
  const maxTurns = options.maxTurns ?? 12;
  const progress = options.onProgress ?? (() => undefined);
  const snapDir = mkdtempSync(join(tmpdir(), 'polaris-snap-'));
  let providerLaunchFailed = false;

  try {
    progress(`materializing SEC-5 screened read-only snapshot of ${options.repoName} @ ${options.commit.slice(0, 8)}...`);
    const materialized = await materializeReadOnlySnapshot(
      options.repoDir,
      options.commit,
      snapDir,
      policy,
      undefined,
      undefined,
      options.signal,
    );
    const repoWithheldCount = materialized.withheldFiles.length;
    const repoRedactedCount = materialized.redactedSpanFiles.length;

    const prompt1 = buildAuthorPrompt({
      repoName: options.repoName,
      commit: options.commit,
      ...(options.tag !== undefined ? { tag: options.tag } : {}),
      trackedFiles: [...materialized.paths].sort(),
      ...(options.journey !== undefined ? { journey: options.journey } : {}),
    });

    const adapter: AuthorAdapter = {
      sourceMode: 'live-screened',
      canRepair: true,
      produceDraft: async (attempt, previousText, previousDiagnostics) => {
        if (attempt === 1) {
          progress(`authoring edition.json via claude (${materialized.paths.length} SEC-5 admitted files, attempt 1/2)...`);
        }
        const prompt =
          attempt === 1
            ? prompt1
            : buildRepairPrompt(previousText ?? '', previousDiagnostics ?? []);
        const call = await invokeClaudeOnce(
          claudeBin,
          prompt,
          snapDir,
          timeoutMs,
          attempt === 1 ? maxTurns : 6,
          policy,
          options.model,
          options.signal,
        );
        if (!call.ok) {
          if (call.launchFailed) providerLaunchFailed = true;
          return { ok: false, repairable: false, diagnostics: call.diagnostics };
        }
        try {
          return { ok: true, rawText: call.stdout, parsed: extractJsonObject(call.stdout) };
        } catch (err) {
          return {
            ok: false,
            rawText: call.stdout,
            repairable: attempt === 1,
            diagnostics: [{ code: 'schema-invalid', path: '$', message: err instanceof Error ? err.message : String(err) }],
          };
        }
      },
      resolveDisclosure: (snapshot, _parsed, branchVerification) =>
        buildCanonicalDisclosure(policy, {
          sourceMode: 'live-screened',
          provider: 'claude',
          authorReadUnscreenedTrackedFiles: false,
          withheldFiles: Math.max(repoWithheldCount, snapshot?.withheldFiles.length ?? 0),
          redactedSpanFiles: Math.max(repoRedactedCount, snapshot?.redactedSpanFiles.length ?? 0),
          providerLaunchFailed,
          ...(branchVerification !== undefined ? { branchVerification } : {}),
        }),
    };

    return await coordinateAuthoring(options, adapter);
  } finally {
    rmSync(snapDir, { recursive: true, force: true });
  }
}
