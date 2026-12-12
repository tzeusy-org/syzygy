// Inputs for the conformance tests of screening, egress, disclosure and the trap (PEX-REQ-002 to 005; syzygy-x0j4.4.2): planted
// values, a stepping clock, the declared-policy loader pointed at a file the checker chooses, and a stand-in session step whose
// starts are the checker's capture of the boundary. Fixtures supply inputs only; expected values are literals in the tests.
//
// The planted values are synthetic. They have the shape of a credential assignment and of a credential-bearing URL only so that
// the detectors declared in `.syzygy/governance/` match them (the oracle of PEX-REQ-002 asks for values that policy matches);
// they are not credentials and grant nothing (AC-8, CC-SEC-5).
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { ExplainDependencies, SessionStep } from './command.js';
import type { PreparedRun } from './egress.js';
import { dependencies, sha256Hex } from './fixtures.testkit.js';
import { fileURLToPath } from 'node:url';
import { loadDeclaredPolicy } from './screening-policy.js';

/** Synthetic: the shared stem of every planted value, which the sweep looks for. */
export const SYNTHETIC_STEM = 'PEXSYNTHETICnotasecret';
/** Synthetic: a credential-assignment shape the declared `credential-assignment` detector matches. */
export const PLANTED_ASSIGNMENT = `password = ${SYNTHETIC_STEM}0001`;
/** Synthetic: a URL carrying a user and password, which the declared URL detectors match up to the `@`. */
export const PLANTED_URL = `https://pexuser:${SYNTHETIC_STEM}0002@example.invalid/`;
/** Synthetic: a PEM private-key header, which the whole-artifact key detectors match and withhold whole. */
export const PLANTED_KEY_HEADER = `-----BEGIN PRIVATE KEY----- ${SYNTHETIC_STEM}0009`;

/** The declared policy file of this checkout, found by the checker itself (not from the command) and read for its own digest. */
export const CHECKER_POLICY_FILE = fileURLToPath(
  new URL('../../../../.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json', import.meta.url),
);
export const policyFileBytes = (): Buffer => readFileSync(CHECKER_POLICY_FILE);

/** A clock that steps one second each reading, so each recorded instant says when it was read. */
export function steppingClock(): () => string {
  let tick = 0;
  return () => {
    const seconds = tick;
    tick += 1;
    return new Date(Date.UTC(2026, 11, 8, 0, 0, seconds)).toISOString();
  };
}

/** Dependencies with the declared policy (or the file given), a stepping clock and an optional session step. */
export function declaredDependencies(sessions?: SessionStep, policyFile?: string): ExplainDependencies {
  const base = dependencies(() => loadDeclaredPolicy(policyFile));
  return sessions === undefined ? { ...base, now: steppingClock() } : { ...base, now: steppingClock(), sessions };
}

/** What the checker's boundary saw: one start per attempt, its provider and every file of its directory with its digest. */
export interface Start {
  readonly attempt: string;
  readonly provider: string;
  readonly files: Readonly<Record<string, string>>;
}

export function directoryFiles(root: string): Record<string, string> {
  const found: Record<string, string> = {};
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (statSync(full).isDirectory()) walk(full);
      else found[relative(root, full)] = sha256Hex(readFileSync(full));
    }
  };
  walk(root);
  return found;
}

/** A stand-in start: the checker records the start, then writes the recorded `out/` files in place of a process. */
export function standInStart(starts: Start[], attempt: string, provider: string, out: Readonly<Record<string, string>> = {}) {
  return async (directory: string): Promise<void> => {
    starts.push({ attempt, provider, files: directoryFiles(directory) });
    for (const [file, body] of Object.entries(out)) {
      mkdirSync(dirname(join(directory, 'out', file)), { recursive: true });
      writeFileSync(join(directory, 'out', file), body);
    }
  };
}

export type { PreparedRun };

/** A recipe whose settings the author step can read: the author instructions, the given author limits and an author ceiling. */
export function writeSessionRecipe(
  scratch: string,
  author: { readonly wallClockSeconds: number; readonly maxTurns: number; readonly model?: string } = { wallClockSeconds: 60, maxTurns: 5 },
  authorCeiling = 1000,
): string {
  const directory = join(scratch, 'session-recipe');
  const settings = {
    format: 'polaris-explanation/settings/1',
    dimensions: ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'],
    bounds: { repairRounds: 2, repairsPerRound: 3, escalations: 1 },
    ceilings: { measure: 'output-tokens', steps: { author: authorCeiling, repair: 500, coach: 100, escalation: 100 } },
    captures: 3,
    sessions: { author, repair: { wallClockSeconds: 60, maxTurns: 5 }, coach: { wallClockSeconds: 60, maxTurns: 5 }, escalation: { wallClockSeconds: 60, maxTurns: 5 } },
  };
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'author.md'), 'fixture author instructions\n');
  writeFileSync(join(directory, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);
  return directory;
}

/** A stand-in directory holding a recorded author `out/` and, when given, the tool's recorded result. */
export function writeStandIn(scratch: string, out: Readonly<Record<string, string>>, result?: unknown): string {
  const directory = join(scratch, 'stand-in');
  for (const [file, body] of Object.entries(out)) {
    mkdirSync(dirname(join(directory, 'author', 'out', file)), { recursive: true });
    writeFileSync(join(directory, 'author', 'out', file), body);
  }
  mkdirSync(join(directory, 'author', 'out'), { recursive: true });
  if (result !== undefined) writeFileSync(join(directory, 'author', 'result.json'), typeof result === 'string' ? result : JSON.stringify(result));
  return directory;
}

/** A tool result shaped like the installed tool's JSON result (fields observed on 2026-12-08, version 2.1.339). */
export function toolResult(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    type: 'result',
    subtype: 'success',
    is_error: false,
    api_error_status: null,
    num_turns: 4,
    total_cost_usd: 0.25,
    usage: { input_tokens: 12, output_tokens: 640, cache_creation_input_tokens: 2048, cache_read_input_tokens: 4096 },
    modelUsage: { 'fixture-model': { outputTokens: 640 } },
    ...overrides,
  };
}
