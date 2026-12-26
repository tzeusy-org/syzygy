// Bounded authoring & 1-turn mechanical repair loop (PFOL-REQ-007).
// Enforces SEC-3 (read-only tools, disabled repo settings/hooks/MCP), SEC-5 (screens prompts before egress,
// aborts immediately without repair if secret-detected occurs), and D11 disclosure on both success and failure.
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

Exact JSON schema (version 1):
{
  "version": 1,
  "subject": {
    "name": "org/repo", "shortName": "repo", "tagline": "one-line summary",
    "commit": "${input.commit}", "language": "py|go|ts|rs|...", "scope": "files covered",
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
      "predicateTrace": { "predicate": "fn_or_field", "guardAnchor": {"file":"...","lines":[1,2]}, "actionAnchor": {"file":"...","lines":[3,4]}, "nonGatingHelper": "optional" }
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
3. Inspect the actual files in the working directory before citing line numbers! Every { "file", "lines": [start, end] } anchor and "file:start-end" ref MUST be 1-based inclusive within the file's real line count, and every "quote" MUST appear verbatim (modulo whitespace) inside those lines.
4. Note groups[0].start MUST be 0 (Prelude), and subsequent starts strictly ascending in 1..scenes.length. Every scene.group MUST match a group.id.
5. Verify executable code (not comments) on multi-decision gates and attach "predicateTrace" where helpful.
6. Record genuinely unverified aspects in "unknowns" instead of guessing. Never include secrets or credentials in any string.
7. Produce 2-3 prelude beats, 5-6 scenes (with final scene having "isCheckScene": true), 2-3 self-checks (each with exactly 1 choice having "correct": true).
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
  const parsed: unknown = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Author output root must be a JSON object');
  }
  return parsed;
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
      readonly disclosure: DisclosureRecord;
    }
  | {
      readonly ok: false;
      readonly attempts: number;
      readonly diagnostics: readonly ValidationDiagnostic[];
      readonly disclosure: DisclosureRecord;
    };

async function invokeClaudeOnce(
  claudeBin: string,
  prompt: string,
  cwd: string,
  timeoutMs: number,
  maxTurns: number,
  policy: LoadedScreeningPolicy,
): Promise<{ readonly ok: true; readonly stdout: string } | { readonly ok: false; readonly diagnostics: readonly ValidationDiagnostic[] }> {
  // SEC-2/SEC-5: screen every prompt Syzygy constructs before egress to the model provider.
  const screener = createEditionTextScreener(policy);
  const promptHit = screener('$.prompt', prompt);
  if (promptHit.matched) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'secret-detected',
          path: '$.prompt',
          message: `Prompt matched SEC-5 secret detector(s) before egress: ${promptHit.detectors.join(', ')}`,
        },
      ],
    };
  }

  // SEC-3 hardening: read-only built-in tools only, no project settings/hooks/MCP/slash commands/session persistence.
  const { stdout } = await execFileAsync(
    claudeBin,
    [
      '-p',
      prompt,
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
    ],
    {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    },
  );
  return { ok: true, stdout };
}

async function bundleCandidate(
  candidate: unknown,
  repoDir: string,
  commit: string,
  tag: string | undefined,
  policy: LoadedScreeningPolicy,
  disclosureBase: Omit<DisclosureRecord, 'withheldFiles' | 'redactedSpanFiles'>,
  collectionHref?: string,
): Promise<{ readonly bundle: BundleFolioResult; readonly snapshot: PinnedSourceSnapshot; readonly disclosure: DisclosureRecord }> {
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
  return { bundle, snapshot, disclosure };
}

/** Runs supplied edition, stand-in author, or bounded Claude Code authoring with at most 1 repair turn. */
export async function runAuthorSession(options: AuthorSessionOptions): Promise<AuthorSessionResult> {
  // Mode 1: Direct supplied edition.json (no external author session).
  if (options.editionPath !== undefined) {
    const baseDisc = {
      authorReadUnscreenedTrackedFiles: false,
      provider: null,
      statement: 'Bundled directly from supplied edition.json against SEC-5 screened pinned Git objects.',
    };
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
        disclosure: { ...baseDisc, withheldFiles: 0, redactedSpanFiles: 0 },
      };
    }
    const { bundle, snapshot, disclosure } = await bundleCandidate(
      rawObj,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      baseDisc,
      options.collectionHref,
    );
    if (bundle.ok) return { ok: true, attempts: 1, bundle, snapshot, disclosure };
    return { ok: false, attempts: 1, diagnostics: bundle.diagnostics, disclosure };
  }

  // Mode 2: Deterministic stand-in directory (attempt-1.json + optional repair.json / attempt-2.json).
  if (options.standInDir !== undefined) {
    const disclosureBase = {
      authorReadUnscreenedTrackedFiles: true,
      provider: 'stand-in',
      statement:
        'Authoring stand-in read tracked repository files directly (disclosed under D11 / OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25); every emitted source file and authored string was screened fail-closed under SEC-5 before bundling.',
    };
    const zeroDisc: DisclosureRecord = { ...disclosureBase, withheldFiles: 0, redactedSpanFiles: 0 };
    const firstPath = join(options.standInDir, 'attempt-1.json');
    if (!existsSync(firstPath)) {
      return {
        ok: false,
        attempts: 1,
        diagnostics: [{ code: 'schema-invalid', path: '$', message: `Stand-in missing ${firstPath}` }],
        disclosure: zeroDisc,
      };
    }
    let raw1: string;
    let obj1: unknown;
    try {
      raw1 = readFileSync(firstPath, 'utf8');
      obj1 = JSON.parse(raw1);
    } catch (err) {
      return {
        ok: false,
        attempts: 1,
        diagnostics: [{ code: 'schema-invalid', path: '$', message: `Stand-in attempt-1 invalid JSON: ${err instanceof Error ? err.message : String(err)}` }],
        disclosure: zeroDisc,
      };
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
    if (res1.bundle.ok) {
      return { ok: true, attempts: 1, bundle: res1.bundle, snapshot: res1.snapshot, disclosure: res1.disclosure };
    }
    // SEC-5: never re-send a secret-flagged draft to a repair turn.
    if (res1.bundle.diagnostics.some((d) => d.code === 'secret-detected')) {
      return { ok: false, attempts: 1, diagnostics: res1.bundle.diagnostics, disclosure: res1.disclosure };
    }

    const repairPath = existsSync(join(options.standInDir, 'repair.json'))
      ? join(options.standInDir, 'repair.json')
      : join(options.standInDir, 'attempt-2.json');
    if (!existsSync(repairPath)) {
      return { ok: false, attempts: 1, diagnostics: res1.bundle.diagnostics, disclosure: res1.disclosure };
    }
    void buildRepairPrompt(raw1, res1.bundle.diagnostics);
    let obj2: unknown;
    try {
      obj2 = JSON.parse(readFileSync(repairPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        attempts: 2,
        diagnostics: [{ code: 'schema-invalid', path: '$', message: `Stand-in repair invalid JSON: ${err instanceof Error ? err.message : String(err)}` }],
        disclosure: res1.disclosure,
      };
    }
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
      return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot, disclosure: res2.disclosure };
    }
    return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics, disclosure: res2.disclosure };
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
  const zeroDisc: DisclosureRecord = { ...disclosureBase, withheldFiles: 0, redactedSpanFiles: 0 };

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

    const call1 = await invokeClaudeOnce(claudeBin, prompt1, snapDir, timeoutMs, maxTurns, options.policy);
    if (!call1.ok) {
      return { ok: false, attempts: 1, diagnostics: call1.diagnostics, disclosure: zeroDisc };
    }
    const out1 = call1.stdout;

    let obj1: unknown;
    try {
      obj1 = extractJsonObject(out1);
    } catch (err) {
      const diag: ValidationDiagnostic[] = [
        { code: 'schema-invalid', path: '$', message: err instanceof Error ? err.message : String(err) },
      ];
      // invokeClaudeOnce screens prompt2 (which contains out1) fail-closed before egress.
      const call2 = await invokeClaudeOnce(claudeBin, buildRepairPrompt(out1, diag), snapDir, timeoutMs, 4, options.policy);
      if (!call2.ok) {
        return { ok: false, attempts: 2, diagnostics: call2.diagnostics, disclosure: zeroDisc };
      }
      let obj2: unknown;
      try {
        obj2 = extractJsonObject(call2.stdout);
      } catch (err2) {
        return {
          ok: false,
          attempts: 2,
          diagnostics: [{ code: 'schema-invalid', path: '$', message: err2 instanceof Error ? err2.message : String(err2) }],
          disclosure: zeroDisc,
        };
      }
      const res2 = await bundleCandidate(
        obj2,
        options.repoDir,
        options.commit,
        options.tag,
        options.policy,
        disclosureBase,
        options.collectionHref,
      );
      if (res2.bundle.ok) return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot, disclosure: res2.disclosure };
      return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics, disclosure: res2.disclosure };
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
    if (res1.bundle.ok) {
      return { ok: true, attempts: 1, bundle: res1.bundle, snapshot: res1.snapshot, disclosure: res1.disclosure };
    }

    // SEC-5: abort immediately if attempt 1 matched any secret detector — never re-transmit secret-bearing text.
    if (res1.bundle.diagnostics.some((d) => d.code === 'secret-detected')) {
      return { ok: false, attempts: 1, diagnostics: res1.bundle.diagnostics, disclosure: res1.disclosure };
    }

    const prompt2 = buildRepairPrompt(JSON.stringify(obj1, null, 2), res1.bundle.diagnostics);
    const call2 = await invokeClaudeOnce(claudeBin, prompt2, snapDir, timeoutMs, 4, options.policy);
    if (!call2.ok) {
      return { ok: false, attempts: 2, diagnostics: call2.diagnostics, disclosure: res1.disclosure };
    }
    let obj2: unknown;
    try {
      obj2 = extractJsonObject(call2.stdout);
    } catch (err2) {
      return {
        ok: false,
        attempts: 2,
        diagnostics: [{ code: 'schema-invalid', path: '$', message: err2 instanceof Error ? err2.message : String(err2) }],
        disclosure: res1.disclosure,
      };
    }
    const res2 = await bundleCandidate(
      obj2,
      options.repoDir,
      options.commit,
      options.tag,
      options.policy,
      disclosureBase,
      options.collectionHref,
    );
    if (res2.bundle.ok) return { ok: true, attempts: 2, bundle: res2.bundle, snapshot: res2.snapshot, disclosure: res2.disclosure };
    return { ok: false, attempts: 2, diagnostics: res2.bundle.diagnostics, disclosure: res2.disclosure };
  } finally {
    rmSync(snapDir, { recursive: true, force: true });
  }
}
