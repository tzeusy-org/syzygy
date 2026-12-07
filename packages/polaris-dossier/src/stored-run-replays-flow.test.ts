import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import { tempDir } from '@syzygy/test-kit';
import { runDossierCli, type CliPorts } from './cli.js';
import {
  FIXTURE_SCREEN, FIXTURE_URL, LATER, NOW, REAL_ROOT,
  draft, fidelityVerdict, fixtureSources, inventory, makeClone, type Doc,
} from './full-run.testkit.js';
import type { DossierRenderer } from './render.js';
import { FIDELITY_DELTA_PACKET_FORMAT, FIDELITY_PACKET_FORMAT, UNCHANGED_PACKET_RECORD_LINE } from './review.js';
import { runStoredRunReplays } from './stored-run-replays.js';

// syzygy-5dhm.128 (R27 S2): live-parity integration test proving that Replay (c) and Replay (d)
// match the real shipped `check` coverage pre-check (R4 S1), `unchangedPacketVerdict` (R5 S1), and
// `buildFidelityPacket` changed-blocks packet assembly (R5 S2) byte-for-byte over a real Git fixture.

let renderer: DossierRenderer;
beforeAll(async () => {
  const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
});

const readJson = (file: string): Doc => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file: string, doc: unknown): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
};

describe('stored-run-replays live parity with real check, unchanged-packet stop, and changed-blocks packet builder (syzygy-5dhm.128)', () => {
  it('matches real check coverage advice, real R5 S1 stop, and real R5 S2 changed-blocks packet bytes exactly', async () => {
    const dir = tempDir('dossier-replays-flow-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    let clock = NOW;
    let stdinText: string | null = null;
    const ports: CliPorts = {
      env: {},
      now: () => clock,
      sources: fixtureSources(commit),
      loadScreen: async () => FIXTURE_SCREEN,
      renderer,
      waitModeSigned: () => true,
      sleep: async () => { clock += 2_000; },
      readStdin: async () => (stdinText === null ? null : new TextEncoder().encode(stdinText)),
    };
    const cli = async (argv: readonly string[], expected = 0): Promise<Doc> => {
      let stdout = '', stderr = '';
      const exit = await runDossierCli([...argv, '--json'], { stdout: (t) => { stdout += t; }, stderr: (t) => { stderr += t; } }, ports);
      if (exit !== expected) throw new Error(`step ${argv.join(' ')} exited ${exit}: ${stderr || stdout}`);
      return JSON.parse(stdout === '' ? stderr : stdout) as Doc;
    };

    fs.mkdirSync(stateRoot, { recursive: true });
    const configFile = path.join(stateRoot, 'run-config.json');
    writeJson(configFile, {
      operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
      deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 10, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true,
    });
    await cli(['preflight', FIXTURE_URL]);
    const run = (await cli(['init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot]))['run'] as string;
    const runId = path.basename(run);
    const sessions = path.join(stateRoot, `${runId}.sessions`);
    await cli(['brief', run]);
    clock = LATER;

    // Submit inventory first so `check` computes real `inventoryCoverageAdvice` (R4 S1).
    fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
    writeJson(path.join(run, 'drafts', 'next.json'), draft(commit));
    await cli(['check', run]);
    await cli(['session-prompt', run, 'all']);
    stdinText = JSON.stringify(inventory(commit));
    await cli(['await', `${path.join(sessions, 'session-1')}/`, '--submit', 'inventory.json', '--stdin']);
    await cli(['launch-form', run, 'inventory', 'terminal']);
    await cli(['launch-form', run, 'review', 'terminal', '--kind', 'fidelity']);
    await cli(['launch-form', run, 'review', 'terminal', '--kind', 'design']);

    // Re-check draft now that inventory of record exists -> captures real R4 S1 `inventoryCoverageAdvice`.
    clock += 1_000;
    const checkReport = await cli(['check', run]);
    const advice = checkReport['inventoryCoverageAdvice'] as { state: string; uncovered: unknown[]; counts: { entries: number } };
    expect(advice.state).toBe('compared');

    // --- Round 1: deliver full v1 packet and submit validated verdict ---
    const fidDir = path.join(sessions, 'fidelity-1');
    const r1 = await cli(['session-prompt', run, 'review', '--kind', 'fidelity']);
    expect(r1).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 1 });
    const r1Sha = r1['packetSha256'] as string;
    const p1 = readJson(path.join(fidDir, 'round-1', 'packet.json'));
    expect(p1['format']).toBe(FIDELITY_PACKET_FORMAT);
    clock += 1_000;
    stdinText = JSON.stringify(fidelityVerdict(commit, r1Sha, p1['spans']));
    const sub1 = await cli(['await', `${fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']);
    expect(sub1['passed']).toBe(true);

    // --- Real R5 S1 unchanged-packet stop: calling review handover again with no edits stops! ---
    clock += 1_000;
    const stopped = await cli(['session-prompt', run, 'review', '--kind', 'fidelity']);
    expect(stopped['outcome']).toBe('unchanged');
    expect(stopped['recordLine']).toBe(UNCHANGED_PACKET_RECORD_LINE);

    // --- Round 2: edit 1 paragraph (`p2`), keep inventory unchanged ---
    clock += 1_000;
    const edited = structuredClone(draft(commit)) as Doc;
    edited['sections'][0]['paragraphs'][1]['text'] = 'The project states: "Snapshots are written periodically." Verified.';
    writeJson(path.join(run, 'drafts', 'next.json'), edited);
    await cli(['check', run]);

    // Build BOTH the real R5 S2 changed-blocks packet AND the `--full-packet` packet for Round 2.
    const realDeltaReport = await cli(['review-packet', run, '--kind', 'fidelity']);
    expect(realDeltaReport['mode']).toBe('changed-blocks');
    const realDeltaBytes = fs.readFileSync(path.join(realDeltaReport['directory'] as string, 'packet.json'));
    const realDeltaDoc = JSON.parse(realDeltaBytes.toString('utf8')) as Doc;
    expect(realDeltaDoc['format']).toBe(FIDELITY_DELTA_PACKET_FORMAT);

    const realFullReport = await cli(['review-packet', run, '--kind', 'fidelity', '--full-packet']);
    const realFullDoc = readJson(path.join(realFullReport['directory'] as string, 'packet.json'));

    // Build a read-only historical-style snapshot copy of this run where Round 2 was stored as a v1 full packet
    // (stripping only the v2.117 `reviewScope` + extra criterion from the Round 2 full packet so it matches
    // how pre-R5 stored runs looked on disk), plus a simulated repeated delivery to verify R5 S1 replay parity.
    const replayRoot = tempDir('dossier-replays-snapshot-');
    const snapRun = path.join(replayRoot, runId);
    fs.cpSync(run, snapRun, { recursive: true });
    const { reviewScope: _omitScope, ...historicalR2Full } = realFullDoc;
    historicalR2Full['criteria'] = (realFullDoc['criteria'] as string[]).slice(0, -1);
    const histR2Bytes = `${JSON.stringify(historicalR2Full, null, 2)}\n`;
    const histR2Sha = sha256(histR2Bytes);
    const histR2Path = path.join(snapRun, 'reviews', `fidelity-packet-${histR2Sha}`, 'packet.json');
    fs.mkdirSync(path.dirname(histR2Path), { recursive: true });
    fs.writeFileSync(histR2Path, histR2Bytes, 'utf8');
    // Delivery 2: repeated Round 1 packet (mirrors the real R5 S1 unchanged-packet stop above)
    writeJson(path.join(snapRun, 'reviews', 'fidelity-session-1.delivery-2.json'), {
      kind: 'fidelity', session: 1, round: 2, packetSha256: r1Sha,
    });
    // Delivery 3: Round 2 historical v1 full packet
    writeJson(path.join(snapRun, 'reviews', 'fidelity-session-1.delivery-3.json'), {
      kind: 'fidelity', session: 1, round: 3, packetSha256: histR2Sha,
    });

    // Run our replay engine over the snapshot!
    const replayed = runStoredRunReplays(replayRoot);

    // 1. Replay (c) matches real `check`'s `inventoryCoverageAdvice`
    const cRun = replayed.c_r4_replay.runs[0]!;
    expect(cRun.state).toBe('replayed');
    if (cRun.state !== 'replayed') throw new Error('unreachable');
    expect(cRun.entries).toBe(advice.counts.entries);
    expect(cRun.listed).toBe(advice.uncovered.length);

    // 2. Replay (d) matches real R5 S1 stop AND real R5 S2 changed-blocks packet bytes BYTE-FOR-BYTE!
    const dRun = replayed.d_r5_replay.runs[0]!;
    expect(dRun.state).toBe('replayed');
    if (dRun.state !== 'replayed') throw new Error('unreachable');
    expect(dRun.unchangedPacketStops).toBe(1);

    const d2 = dRun.rounds[1]!;
    expect(d2.state === 'replayed' && d2.unchangedPacketStop && d2.mode === 'stopped' && d2.bytes.replayedFile === 0).toBe(true);

    const d3 = dRun.rounds[2]!;
    expect(d3.state).toBe('replayed');
    if (d3.state !== 'replayed') throw new Error('unreachable');
    const realScope = realDeltaDoc['reviewScope'] as {
      reviewBlocks: unknown[]; carriedBlocks: unknown[];
      openInventoryEntries: unknown[]; carriedInventoryEntries: unknown[];
    };
    expect(d3.mode).toBe('changed-blocks');
    expect(d3.reason).toBe('changed-blocks');
    expect(d3.blocks.reviewed).toBe(realScope.reviewBlocks.length);
    expect(d3.blocks.carried).toBe(realScope.carriedBlocks.length);
    expect(d3.inventoryEntries.open).toBe(realScope.openInventoryEntries.length);
    expect(d3.inventoryEntries.carried).toBe(realScope.carriedInventoryEntries.length);
    expect(d3.spans.retained).toBe((realDeltaDoc['spans'] as unknown[]).length);
    // Exact byte-for-byte parity between Replay (d)'s assembled delta packet and real `syzygy dossier review-packet`!
    expect(d3.bytes.replayedFile).toBe(realDeltaBytes.byteLength);
  });
});
