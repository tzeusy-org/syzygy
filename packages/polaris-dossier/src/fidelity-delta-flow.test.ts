import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { runDossierCli, type CliPorts } from './cli.js';
import {
  FIXTURE_SCREEN, FIXTURE_URL, LATER, NOW, PLANTED_SECRET, REAL_ROOT,
  draft, fidelityVerdict, fidelityVerdictForPacket, fixtureSources, inventory, makeClone, type Doc,
} from './full-run.testkit.js';
import type { DossierRenderer } from './render.js';
import { PILLARS } from './pillars.js';
import { FIDELITY_DELTA_PACKET_FORMAT, FIDELITY_PACKET_FORMAT, REVIEW_CHECKS, UNCHANGED_PACKET_RECORD_LINE } from './review.js';

// syzygy-5dhm.32 (R5 S2 — fidelity packets of changed blocks with carried verdict rows and a full
// re-review every third round): end-to-end integration tests over a real Git fixture covering:
// - Round 1 full packet (v1 byte-identical format)
// - Round 2 changed-blocks packet on a 1-character edit with literal membership & slimmed spans
// - Fail-closed refusals (carrying changed block, mutated digest, forged round, SEC-5 secret in carried row)
// - Render disclosure of carried rows & third-round drift
// - Interaction with R5 S1 unchanged-packet stop AND explicit `--full-packet` override
// - Third-round forced full review (rounds 3 and 6) with drift reporting and refusal of carried rows
// - Open-finding retention into Round 4 (`reviewBlocks` + `previousOpenFindings`)
// - Transitive carry provenance across Round 5 (carried back to Round 3)
// - Fail-closed retirement when a base round's frozen draft is altered on disk.

let renderer: DossierRenderer;
beforeAll(async () => {
  const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
});

const readJson = (file: string): Doc => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file: string, doc: unknown): void => fs.writeFileSync(file, JSON.stringify(doc, null, 2));

async function makeHarness() {
  const dir = tempDir('dossier-fidelity-delta-');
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
  const cliRaw = async (argv: readonly string[]): Promise<{ readonly exit: number; readonly stdout: string; readonly stderr: string }> => {
    let stdout = '', stderr = '';
    const exit = await runDossierCli(argv, { stdout: (t) => { stdout += t; }, stderr: (t) => { stderr += t; } }, ports);
    return { exit, stdout, stderr };
  };
  const cli = async (argv: readonly string[], expected = 0): Promise<Doc> => {
    const { exit, stdout, stderr } = await cliRaw([...argv, '--json']);
    if (exit !== expected) throw new Error(`step ${argv.join(' ')} exited ${exit}: ${stderr || stdout}`);
    return JSON.parse(stdout === '' ? stderr : stdout) as Doc;
  };

  fs.mkdirSync(stateRoot, { recursive: true });
  const configFile = path.join(stateRoot, 'run-config.json');
  write(configFile, {
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 10, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true,
  });
  await cli(['preflight', FIXTURE_URL]);
  const run = (await cli(['init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot]))['run'] as string;
  const sessions = path.join(stateRoot, `${path.basename(run)}.sessions`);
  await cli(['brief', run]);
  clock = LATER;
  fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
  write(path.join(run, 'drafts', 'next.json'), draft(commit));
  await cli(['check', run]);

  await cli(['session-prompt', run, 'all']);
  stdinText = JSON.stringify(inventory(commit));
  await cli(['await', `${path.join(sessions, 'session-1')}/`, '--submit', 'inventory.json', '--stdin']);
  await cli(['launch-form', run, 'inventory', 'terminal']);
  await cli(['launch-form', run, 'review', 'terminal', '--kind', 'fidelity']);
  await cli(['launch-form', run, 'review', 'terminal', '--kind', 'design']);

  return {
    run, sessions, commit, cli, cliRaw,
    fidDir: path.join(sessions, 'fidelity-1'),
    setStdin: (text: string | null) => { stdinText = text; },
    tick: (ms = 1_000) => { clock += ms; },
  };
}

function mutateParagraph(baseDraft: Doc, paragraphIndex: number, text: string): Doc {
  const copy = structuredClone(baseDraft) as Doc;
  copy['sections'][0]['paragraphs'][paragraphIndex]['text'] = text;
  return copy;
}

describe('changed-blocks fidelity packets, carried verdicts, and third-round full re-review (syzygy-5dhm.32)', () => {
  it('runs a 6-round lifecycle proving Round 1 full, Round 2 changed-blocks + fail-closed refusals + R5 S1 + --full-packet, Round 3 forced full + drift, Round 4 open-finding retention, Round 5 transitive carry, Round 6 forced full', async () => {
    const h = await makeHarness();

    // --- ROUND 1: full packet (v1 format) ---
    const r1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r1).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 1 });
    const p1 = readJson(path.join(h.fidDir, 'round-1', 'packet.json'));
    expect(p1['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p1['reviewScope']).toBeUndefined();
    h.tick();
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r1['packetSha256'] as string, p1['spans'])));
    const sub1 = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']);
    expect(sub1['passed']).toBe(true);

    // --- ROUND 2: 1-character edit to `p2` -> changed-blocks packet! ---
    h.tick();
    const d1 = mutateParagraph(draft(h.commit), 1, 'The project states: "Snapshots are written periodically." Verified.');
    write(path.join(h.run, 'drafts', 'next.json'), d1);
    await h.cli(['check', h.run]);

    const r2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r2).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2 });
    const p2 = readJson(path.join(h.fidDir, 'round-2', 'packet.json'));
    expect(p2['format']).toBe(FIDELITY_DELTA_PACKET_FORMAT);
    expect(p2['reviewScope']).toMatchObject({
      mode: 'changed-blocks',
      round: 2,
      reason: 'changed-blocks',
      baseVerdict: { number: 0, round: 1, draftRevision: 0, inventoryRevision: 0 },
    });
    // Literal membership assertions!
    expect((p2['reviewScope']['reviewBlocks'] as Doc[]).map((b) => [b['blockId'], b['reason']])).toEqual([['p2', 'changed']]);
    expect((p2['reviewScope']['carriedBlocks'] as Doc[]).map((b) => [b['blockId'], b['fromRound'], b['fromVerdictNumber'], b['priorVerdict']])).toEqual([
      ['intro', 1, 0, 'supported'],
      ['p1', 1, 0, 'supported'],
    ]);
    expect((p2['reviewScope']['openInventoryEntries'] as Doc[]).map((e) => [e['entryId'], e['reason']])).toEqual([['e-snap', 'covering-block-changed']]);
    expect((p2['reviewScope']['carriedInventoryEntries'] as Doc[]).map((e) => [e['entryId'], e['fromRound'], e['fromVerdictNumber']])).toEqual([['e-purpose', 1, 0]]);
    // Slimmed spans: only `docs/notes.txt` (cited by `p2`/`e-snap`), NOT `src/kestrel.c`!
    expect((p2['spans'] as Doc[]).map((s) => s['path'])).toEqual(['docs/notes.txt']);

    // Fail-closed refusals on Round 2:
    const v2Good = fidelityVerdictForPacket(h.commit, r2['packetSha256'] as string, p2);

    // (a) Attempting to carry changed block `p2` -> REFUSED (`invalid-carried-row`)
    const v2CarryChanged = structuredClone(v2Good) as Doc;
    v2CarryChanged['blockSupport'][2]['carried'] = { fromRound: 1, fromVerdictNumber: 0, contentSha256: '0'.repeat(64) };
    h.setStdin(JSON.stringify(v2CarryChanged));
    const badCarry = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin'], 1);
    expect(badCarry['passed']).toBe(false);
    expect((badCarry['check']['problems'] as Doc[]).some((pr) => pr['kind'] === 'invalid-carried-row')).toBe(true);

    // (b) 1-char mutated digest on carried block `intro` -> REFUSED (`invalid-carried-row`)
    const v2BadDigest = structuredClone(v2Good) as Doc;
    const shaOrig = v2BadDigest['blockSupport'][0]['carried']['contentSha256'] as string;
    v2BadDigest['blockSupport'][0]['carried']['contentSha256'] = (shaOrig.startsWith('0') ? '1' : '0') + shaOrig.slice(1);
    h.setStdin(JSON.stringify(v2BadDigest));
    const badDigest = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin'], 1);
    expect(badDigest['passed']).toBe(false);
    expect((badDigest['check']['problems'] as Doc[]).some((pr) => pr['kind'] === 'invalid-carried-row')).toBe(true);

    // (c) SEC-5 preservation: secret-shaped token inside a carried row's reason -> refused at `screen` before writing/checking!
    const v2Secret = structuredClone(v2Good) as Doc;
    v2Secret['blockSupport'][0]['reason'] = `Carried with token ${PLANTED_SECRET}`;
    h.setStdin(JSON.stringify(v2Secret));
    const secRefused = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin'], 1);
    expect(secRefused).toMatchObject({ outcome: 'refused', stage: 'screen' });
    expect(JSON.stringify(secRefused)).not.toContain(PLANTED_SECRET);
    expect(fs.readFileSync(path.join(h.fidDir, 'round-2', 'verdict.json'), 'utf8')).not.toContain(PLANTED_SECRET);

    // (d) Valid Round 2 v3 verdict -> VALIDATED, records carried counts, renders cleanly with disclosure!
    h.setStdin(JSON.stringify(v2Good));
    const sub2 = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin']);
    expect(sub2['passed']).toBe(true);
    const v2Num = sub2['check']['number'] as number;
    expect(sub2['check']['carried']).toEqual({ blocks: 2, inventoryEntries: 1, baseVerdictNumber: 0, baseRound: 1 });

    const rendered2 = await h.cli(['render', h.run]);
    expect(rendered2['fidelityReview']).toEqual({ counts: true, packetSha256: r2['packetSha256'], label: 'Observed' });
    const reviewHtml2 = fs.readFileSync(path.join(rendered2['site'] as string, 'review.html'), 'utf8');
    expect(reviewHtml2).toContain('Carried fidelity rows');
    expect(reviewHtml2).toContain('2 claim block(s) and 1 inventory entr(ies)');

    // (e) R5 S1 interaction: same draft+inventory without --full-packet STOPS with unchanged-packet stop!
    h.tick();
    const stopped2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(stopped2).toMatchObject({
      outcome: 'unchanged',
      dispatched: false,
      recordLine: UNCHANGED_PACKET_RECORD_LINE,
      packetSha256: r2['packetSha256'],
      previousVerdict: { number: v2Num, session: 1, round: 2 },
    });

    // (f) Explicit `--full-packet` on request via `review-packet` forces full on Round 2!
    const fullReq = await h.cli(['review-packet', h.run, '--kind', 'fidelity', '--full-packet']);
    expect(fullReq).toMatchObject({
      outcome: 'built',
      kind: 'fidelity',
      mode: 'full',
      round: 2,
      reason: 'requested-full',
      reviewBlocks: 3,
      carriedBlocks: 0,
    });
    const fullReqPacket = readJson(path.join(fullReq['directory'] as string, 'packet.json'));
    expect(fullReqPacket['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect((fullReqPacket['reviewScope']['carriedBlocks'] as Doc[])).toEqual([]);
    expect((fullReqPacket['reviewScope']['reviewBlocks'] as Doc[]).map((b) => b['blockId'])).toEqual(['intro', 'p1', 'p2']);

    // --- ROUND 3: EVERY THIRD ROUND IS FORCED FULL (even without `--full-packet`)! ---
    h.tick();
    const d2 = mutateParagraph(d1, 0, 'The project states: "Each command runs to completion before the next one starts." Clarified.');
    write(path.join(h.run, 'drafts', 'next.json'), d2);
    await h.cli(['check', h.run]);

    const r3 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r3).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 3 });
    const p3 = readJson(path.join(h.fidDir, 'round-3', 'packet.json'));
    expect(p3['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p3['reviewScope']).toMatchObject({
      mode: 'full',
      round: 3,
      reason: 'third-round-full',
      baseVerdict: { number: v2Num, round: 2 },
      carriedBlocks: [],
      carriedInventoryEntries: [],
    });
    expect((p3['reviewScope']['reviewBlocks'] as Doc[]).map((b) => b['blockId'])).toEqual(['intro', 'p1', 'p2']);

    // Attempting to submit carried rows on Round 3 full review -> REFUSED!
    const v3BadCarry = fidelityVerdict(h.commit, r3['packetSha256'] as string, p3['spans']);
    v3BadCarry['blockSupport'][0]['carried'] = { fromRound: 1, fromVerdictNumber: 0, contentSha256: shaOrig };
    h.setStdin(JSON.stringify(v3BadCarry));
    const r3Refused = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-3/verdict.json', '--stdin'], 1);
    expect(r3Refused['passed']).toBe(false);
    expect((r3Refused['check']['problems'] as Doc[]).some((pr) => pr['kind'] === 'invalid-carried-row')).toBe(true);

    // Submit fresh full Round 3 verdict that DISAGREES with carried block `intro` (measures drift + plants open finding for Round 4!)
    const v3Disagree = fidelityVerdict(h.commit, r3['packetSha256'] as string, p3['spans']);
    v3Disagree['blockSupport'][0]['verdict'] = 'anchor-does-not-support';
    v3Disagree['blockSupport'][0]['reason'] = 'Full re-review found intro unsupported.';
    v3Disagree['findings'] = [{ severity: 'blocking', subject: 'argument', target: 'intro', message: 'Intro needs tighter support.', quotations: [] }];
    v3Disagree['readiness'] = 'not-ready';
    h.setStdin(JSON.stringify(v3Disagree));
    const sub3 = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-3/verdict.json', '--stdin']);
    expect(sub3['passed']).toBe(true);
    const v3Num = sub3['check']['number'] as number;
    // `intro` was unchanged since Round 2's carried row (`p1` changed in d2), so carriedEvaluated=1, disagreedCount=1!
    expect(sub3['check']['drift']).toEqual({
      baseVerdictNumber: v2Num,
      baseRound: 2,
      carriedEvaluated: 1,
      disagreedCount: 1,
      disagreedBlockIds: ['intro'],
      rate: 1,
      label: 'Inferred',
    });

    const rendered3 = await h.cli(['render', h.run]);
    const reviewHtml3 = fs.readFileSync(path.join(rendered3['site'] as string, 'review.html'), 'utf8');
    expect(reviewHtml3).toContain('Third-round re-review drift');
    expect(reviewHtml3).toContain('disagreed with 1 of 1 unchanged carried block(s)');

    // --- ROUND 4: open finding on `intro` MUST stay in reviewBlocks even if `intro` did not change! ---
    h.tick();
    const d3 = { ...d2, title: 'Kestrel R4' };
    write(path.join(h.run, 'drafts', 'next.json'), d3);
    await h.cli(['check', h.run]);

    const r4 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r4).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 4 });
    const p4 = readJson(path.join(h.fidDir, 'round-4', 'packet.json'));
    expect(p4['format']).toBe(FIDELITY_DELTA_PACKET_FORMAT);
    expect(p4['reviewScope']['mode']).toBe('changed-blocks');
    expect(p4['reviewScope']['round']).toBe(4);
    expect((p4['reviewScope']['reviewBlocks'] as Doc[]).map((b) => [b['blockId'], b['reason']])).toEqual([['intro', 'open-finding']]);
    expect((p4['reviewScope']['carriedBlocks'] as Doc[]).map((b) => [b['blockId'], b['fromRound'], b['fromVerdictNumber']])).toEqual([
      ['p1', 3, v3Num],
      ['p2', 3, v3Num],
    ]);
    expect(p4['reviewScope']['previousOpenFindings']).toEqual([
      { severity: 'blocking', subject: 'argument', target: 'intro', message: 'Intro needs tighter support.' },
    ]);

    // Submit valid Round 4 verdict (freshly supporting `intro`, carrying `p1` and `p2` from Round 3).
    const v4Good = fidelityVerdictForPacket(h.commit, r4['packetSha256'] as string, p4);
    h.setStdin(JSON.stringify(v4Good));
    const sub4 = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-4/verdict.json', '--stdin']);
    expect(sub4['passed']).toBe(true);
    const v4Num = sub4['check']['number'] as number;

    // --- ROUND 5: transitive carry provenance (p1 & p2 from Round 3; intro from Round 4!) ---
    h.tick();
    const d4 = mutateParagraph(d3, 1, 'The project states: "Snapshots are written periodically." Round 5 edit.');
    write(path.join(h.run, 'drafts', 'next.json'), d4);
    await h.cli(['check', h.run]);

    const r5 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r5).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 5 });
    const p5 = readJson(path.join(h.fidDir, 'round-5', 'packet.json'));
    expect(p5['reviewScope']['mode']).toBe('changed-blocks');
    expect(p5['reviewScope']['round']).toBe(5);
    expect((p5['reviewScope']['reviewBlocks'] as Doc[]).map((b) => [b['blockId'], b['reason']])).toEqual([['p2', 'changed']]);
    expect((p5['reviewScope']['carriedBlocks'] as Doc[]).map((b) => [b['blockId'], b['fromRound'], b['fromVerdictNumber']])).toEqual([
      ['intro', 4, v4Num],
      ['p1', 3, v3Num],
    ]);

    const v5Good = fidelityVerdictForPacket(h.commit, r5['packetSha256'] as string, p5);
    h.setStdin(JSON.stringify(v5Good));
    const sub5 = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-5/verdict.json', '--stdin']);
    expect(sub5['passed']).toBe(true);

    // --- ROUND 6: EVERY THIRD ROUND (6 % 3 === 0) IS FORCED FULL AGAIN! ---
    h.tick();
    const d5 = { ...d4, title: 'Kestrel R6' };
    write(path.join(h.run, 'drafts', 'next.json'), d5);
    await h.cli(['check', h.run]);

    const r6 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r6).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 6 });
    const p6 = readJson(path.join(h.fidDir, 'round-6', 'packet.json'));
    expect(p6['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p6['reviewScope']).toMatchObject({ mode: 'full', round: 6, reason: 'third-round-full', carriedBlocks: [] });
    expect((p6['reviewScope']['reviewBlocks'] as Doc[]).map((b) => b['blockId'])).toEqual(['intro', 'p1', 'p2']);

    // Check that check record on disk for Round 5 recorded carried summary cleanly.
    const r5Check = readJson(path.join(h.run, REVIEW_CHECKS, `fidelity-verdict-${sub5['check']['number']}.json`));
    expect(r5Check['carried']).toEqual({ blocks: 2, inventoryEntries: 1, baseVerdictNumber: v4Num, baseRound: 4 });
  });

  it('fails closed on render when a base round frozen draft is altered, and supports --full-packet on session-prompt with strict CLI guards', async () => {
    const h = await makeHarness();

    // CLI usage/role guards for --full-packet
    expect((await h.cliRaw(['review-packet', h.run, '--kind', 'design', '--full-packet', '--json'])).exit).toBe(1);
    expect((await h.cliRaw(['review-packet', h.run, '--kind', 'fidelity', '--full-packet', '--full-packet'])).exit).toBe(2);
    expect((await h.cliRaw(['session-prompt', h.run, 'review', '--kind', 'design', '--full-packet', '--json'])).exit).toBe(1);
    expect((await h.cliRaw(['session-prompt', h.run, 'inventory', '--full-packet', '--json'])).exit).toBe(1);
    expect((await h.cliRaw(['session-prompt', h.run, 'review', '--kind', 'fidelity', '--full-packet', '--full-packet'])).exit).toBe(2);

    // Round 1 validated
    const r1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    const p1 = readJson(path.join(h.fidDir, 'round-1', 'packet.json'));
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r1['packetSha256'] as string, p1['spans'])));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    // Round 2 with explicit `--full-packet` via `session-prompt` forces full packet AND validates cleanly via `await --submit`!
    h.tick();
    write(path.join(h.run, 'drafts', 'next.json'), mutateParagraph(draft(h.commit), 1, 'The project states: "Snapshots are written periodically." R2.'));
    await h.cli(['check', h.run]);

    const r2Full = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity', '--full-packet']);
    expect(r2Full).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2 });
    const p2Full = readJson(path.join(h.fidDir, 'round-2', 'packet.json'));
    expect(p2Full['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p2Full['reviewScope']).toMatchObject({ mode: 'full', round: 2, reason: 'requested-full', carriedBlocks: [] });
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r2Full['packetSha256'] as string, p2Full['spans'])));
    const sub2Full = await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin']);
    expect(sub2Full['passed']).toBe(true);
    expect((await h.cli(['render', h.run]))['fidelityReview']).toEqual({ counts: true, packetSha256: r2Full['packetSha256'], label: 'Observed' });

    // Round 3 full -> Round 4 changed-blocks -> tamper frozen draft rev 2 (Round 3's base) -> render fails closed!
    h.tick();
    write(path.join(h.run, 'drafts', 'next.json'), mutateParagraph(draft(h.commit), 0, 'The project states: "Each command runs to completion before the next one starts." R3.'));
    await h.cli(['check', h.run]);
    const r3 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    const p3 = readJson(path.join(h.fidDir, 'round-3', 'packet.json'));
    expect(p3['reviewScope']['reason']).toBe('third-round-full');
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r3['packetSha256'] as string, p3['spans'])));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-3/verdict.json', '--stdin']))['passed']).toBe(true);

    h.tick();
    write(path.join(h.run, 'drafts', 'next.json'), { ...mutateParagraph(draft(h.commit), 0, 'The project states: "Each command runs to completion before the next one starts." R3.'), title: 'Kestrel R4' });
    await h.cli(['check', h.run]);
    const r4 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    const p4 = readJson(path.join(h.fidDir, 'round-4', 'packet.json'));
    expect(p4['reviewScope']['mode']).toBe('changed-blocks');
    h.setStdin(JSON.stringify(fidelityVerdictForPacket(h.commit, r4['packetSha256'] as string, p4)));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-4/verdict.json', '--stdin']))['passed']).toBe(true);
    expect((await h.cli(['render', h.run]))['fidelityReview']).toEqual({ counts: true, packetSha256: r4['packetSha256'], label: 'Observed' });

    // Tamper base round's frozen draft (`drafts/rev-2.json`): Round 4's changed-blocks packet can no longer rebuild -> fidelity review stops counting!
    fs.appendFileSync(path.join(h.run, 'drafts', 'rev-2.json'), ' ');
    const afterTamper = await h.cli(['render', h.run]);
    expect(afterTamper['fidelityReview']['counts']).toBe(false);
  });

  it('keeps prior-verdict corruption monotonic across rounds and reports prior-verdict-unavailable even when round 1 alone is tampered (Finding 1)', async () => {
    // Case A: Tamper verdict 0 after Round 1 alone -> Round 2 (with 0 intact history -> round 1) MUST emit reason: 'prior-verdict-unavailable', NOT 'first-round'.
    const hSingle = await makeHarness();
    const s1 = await hSingle.cli(['session-prompt', hSingle.run, 'review', '--kind', 'fidelity']);
    const sp1 = readJson(path.join(hSingle.fidDir, 'round-1', 'packet.json'));
    hSingle.setStdin(JSON.stringify(fidelityVerdict(hSingle.commit, s1['packetSha256'] as string, sp1['spans'])));
    expect((await hSingle.cli(['await', `${hSingle.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    // Tamper Round 1's frozen verdict (`reviews/fidelity-verdict-0.json`), then advance to draft rev 1.
    fs.appendFileSync(path.join(hSingle.run, 'reviews', 'fidelity-verdict-0.json'), ' ');
    hSingle.tick();
    write(path.join(hSingle.run, 'drafts', 'next.json'), mutateParagraph(draft(hSingle.commit), 1, 'The project states: "Snapshots are written periodically." After R1 tamper.'));
    await hSingle.cli(['check', hSingle.run]);

    const afterSingleTamper = await hSingle.cli(['session-prompt', hSingle.run, 'review', '--kind', 'fidelity']);
    expect(afterSingleTamper).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2 });
    const sp2 = readJson(path.join(hSingle.fidDir, 'round-2', 'packet.json'));
    expect(sp2['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(sp2['reviewScope']).toMatchObject({ mode: 'full', round: 1, reason: 'prior-verdict-unavailable', baseVerdict: null, carriedBlocks: [] });

    // Case B: Round 1 validated (verdict 0) + Round 2 changed-blocks validated (verdict 1) -> tamper verdict 0 leaving verdict 1 intact ->
    // Round 3 MUST fail closed to `mode: 'full', reason: 'prior-verdict-unavailable'` (never `changed-blocks`), AND render retires Round 2!
    const hMulti = await makeHarness();
    const r1 = await hMulti.cli(['session-prompt', hMulti.run, 'review', '--kind', 'fidelity']);
    const p1 = readJson(path.join(hMulti.fidDir, 'round-1', 'packet.json'));
    hMulti.setStdin(JSON.stringify(fidelityVerdict(hMulti.commit, r1['packetSha256'] as string, p1['spans'])));
    expect((await hMulti.cli(['await', `${hMulti.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    hMulti.tick();
    write(path.join(hMulti.run, 'drafts', 'next.json'), mutateParagraph(draft(hMulti.commit), 1, 'The project states: "Snapshots are written periodically." R2.'));
    await hMulti.cli(['check', hMulti.run]);
    const r2 = await hMulti.cli(['session-prompt', hMulti.run, 'review', '--kind', 'fidelity']);
    const p2 = readJson(path.join(hMulti.fidDir, 'round-2', 'packet.json'));
    expect(p2['reviewScope']['mode']).toBe('changed-blocks');
    hMulti.setStdin(JSON.stringify(fidelityVerdictForPacket(hMulti.commit, r2['packetSha256'] as string, p2)));
    expect((await hMulti.cli(['await', `${hMulti.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin']))['passed']).toBe(true);

    // Tamper verdict 0 (`reviews/fidelity-verdict-0.json`), leaving verdict 1 untouched!
    fs.appendFileSync(path.join(hMulti.run, 'reviews', 'fidelity-verdict-0.json'), ' ');
    // Render on rev 1 immediately retires Round 2's verdict because Round 1's verdict is corrupted.
    expect((await hMulti.cli(['render', hMulti.run]))['fidelityReview']['counts']).toBe(false);

    // Advancing to draft rev 2 MUST fail closed to `prior-verdict-unavailable` (full packet), NOT emit `changed-blocks`!
    hMulti.tick();
    write(path.join(hMulti.run, 'drafts', 'next.json'), mutateParagraph(draft(hMulti.commit), 1, 'The project states: "Snapshots are written periodically." R3.'));
    await hMulti.cli(['check', hMulti.run]);
    const r3 = await hMulti.cli(['session-prompt', hMulti.run, 'review', '--kind', 'fidelity']);
    const p3 = readJson(path.join(hMulti.fidDir, 'round-3', 'packet.json'));
    expect(p3['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p3['reviewScope']).toMatchObject({ mode: 'full', reason: 'prior-verdict-unavailable', baseVerdict: null, carriedBlocks: [] });
  });

  it('forces a full packet with reason inventory-changed when the inventory revision advances after round 1 (Finding 4)', async () => {
    const h = await makeHarness();
    const r1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    const p1 = readJson(path.join(h.fidDir, 'round-1', 'packet.json'));
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r1['packetSha256'] as string, p1['spans'])));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    // Advance inventory to rev-1 (with an updated description) while draft stays on rev-0.
    h.tick();
    const inv2 = {
      ...inventory(h.commit),
      entries: (inventory(h.commit)['entries'] as Doc[]).map((entry, i) => (
        i === 0 ? { ...entry, statement: 'Commands run one at a time in sequence.' } : entry
      )),
    };
    const invPath = path.join(h.run, 'inventory-v2.json');
    write(invPath, inv2);
    expect((await h.cli(['inventory-check', h.run, '--inventory', invPath]))['outcome']).toBe('passed');

    // Round 2 MUST emit a full packet (`mode: 'full', reason: 'inventory-changed'`) so the reviewer sees every draft block!
    const r2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r2).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2 });
    const p2 = readJson(path.join(h.fidDir, 'round-2', 'packet.json'));
    expect(p2['format']).toBe(FIDELITY_PACKET_FORMAT);
    expect(p2['reviewScope']).toMatchObject({ mode: 'full', round: 2, reason: 'inventory-changed', carriedBlocks: [], carriedInventoryEntries: [] });
    expect(p2['draft']['document']).toBeDefined();
    expect(p2['inventory']['revision']).toBe(1);
    // Validate full verdict against the inventory-changed full packet.
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, r2['packetSha256'] as string, p2['spans'])));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin']))['passed']).toBe(true);
    expect((await h.cli(['render', h.run]))['fidelityReview']).toEqual({ counts: true, packetSha256: r2['packetSha256'], label: 'Observed' });
  });

  it('preserves pillar notApplicable support across Round 1 -> Round 2 for both carried and freshly reviewed shifted-span blocks (Finding 2)', async () => {
    const h = await makeHarness();
    const CARRIED_ID = 'pillar-reason-history';
    const CARRIED_COPY = 'This sample declares no historical ADR records.';
    const EDITED_ID = 'pillar-reason-perf';
    const EDITED_COPY_R1 = 'This sample declares no performance benchmark targets.';
    const EDITED_COPY_R2 = 'This sample declares no performance benchmark targets or SLAs.';

    const makeV28Draft = (perfCopy: string): Doc => {
      const base = draft(h.commit);
      const cite = (id: string, p: string, startLine: number, endLine: number) => ({ id, path: p, startLine, endLine });
      const terminology = (base['understanding'] as Doc)['terminology'] as Doc[];
      return {
        ...base,
        schemaVersion: 'polaris-dossier-local-draft-v28',
        thesisBasis: 'stated',
        model: { elements: [], relationships: [] },
        hero: { omitted: { id: 'hero-fixture', label: 'unknown', reason: 'missing-evidence', text: 'No overview figure is needed.', citations: [] } },
        understanding: { ...(base['understanding'] as Doc), terminology: terminology.map((row, i) => (i === 0 ? { ...row, term: 'key' } : row)) },
        sections: [
          { ...((base['sections'] as Doc[])[0]!), pageType: 'narrative' },
          {
            id: 'held-section', title: 'Other notes', pageType: 'narrative',
            paragraphs: [{ id: 'held-block', label: 'unknown', reason: 'missing-evidence', text: 'No further evidence.', citations: [], children: [] }],
            disposition: { kind: 'produced', assetIds: ['held-section'] },
          },
        ],
        poles: [{ label: 'Purpose and context', sections: ['core-ideas'] }, { label: 'Other notes', sections: ['held-section'] }],
        whySection: 'core-ideas',
        figurePlan: [
          { home: { kind: 'overview' }, omitted: 'No overview image is needed.' },
          { home: { kind: 'section', target: 'core-ideas' }, omitted: 'Text explains core ideas.' },
          { home: { kind: 'section', target: 'held-section' }, omitted: 'Text explains notes.' },
        ],
        pillars: PILLARS.map(({ id }) => {
          if (id === 'purpose') return { id, covered: ['core-ideas'] };
          if (id === 'system-map') return { id, covered: ['core-ideas', 'held-section'] };
          if (id === 'domain-model') return { id, covered: ['held-section'] };
          if (id === 'history-and-decisions') {
            return { id, notApplicable: { id: CARRIED_ID, label: 'inferred', basis: 'source', text: CARRIED_COPY, citations: [cite('c-pna-hist', 'docs/notes.txt', 1, 1)], quotations: [] } };
          }
          if (id === 'performance-and-cost') {
            return { id, notApplicable: { id: EDITED_ID, label: 'inferred', basis: 'source', text: perfCopy, citations: [cite('c-pna-perf', 'src/kestrel.c', 4, 4)], quotations: [] } };
          }
          return { id, unknown: 'No further evidence in this sample.' };
        }),
      };
    };

    // Overwrite draft rev 0 with v28 draft containing BOTH notApplicable pillars.
    write(path.join(h.run, 'drafts', 'next.json'), makeV28Draft(EDITED_COPY_R1));
    const chk1 = await h.cli(['check', h.run]);
    expect(chk1['outcome']).toBe('passed');

    // Round 1 (full packet)
    const r1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r1).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 1 });
    const p1 = readJson(path.join(h.fidDir, 'round-1', 'packet.json'));
    const spanFor = (spans: Doc[], citationId: string): string => {
      const found = spans.find((s) => (s['citedBy'] as Doc[]).some((c) => c['subject'] === 'draft' && c['citationId'] === citationId));
      if (!found) throw new Error(`missing span for ${citationId}`);
      return found['id'] as string;
    };
    const r1Spans = p1['spans'] as Doc[];
    const r1PerfSpan = spanFor(r1Spans, 'c-pna-perf');
    const r1HistSpan = spanFor(r1Spans, 'c-pna-hist');
    const v1 = fidelityVerdict(h.commit, r1['packetSha256'] as string, p1['spans']) as Doc;
    (v1['blockSupport'] as Doc[]).push(
      { blockId: 'hero-fixture', verdict: 'supported', spanIds: [], reason: 'Unknown label fits.', quotations: [] },
      { blockId: 'held-block', verdict: 'supported', spanIds: [], reason: 'Unknown label fits.', quotations: [] },
      { blockId: CARRIED_ID, verdict: 'supported', spanIds: [r1HistSpan], reason: 'Supported by README.', quotations: [] },
      { blockId: EDITED_ID, verdict: 'supported', spanIds: [r1PerfSpan], reason: 'Supported by notes.', quotations: [] },
    );
    h.setStdin(JSON.stringify(v1));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    const ren1 = await h.cli(['render', h.run]);
    const idx1 = fs.readFileSync(path.join(ren1['site'] as string, 'index.html'), 'utf8');
    expect(idx1).toContain(CARRIED_COPY);
    expect(idx1).toContain(EDITED_COPY_R1);

    // Round 2: edit ONLY `pillar-reason-perf` (leaving `pillar-reason-history` and all other blocks unchanged!)
    h.tick();
    write(path.join(h.run, 'drafts', 'next.json'), makeV28Draft(EDITED_COPY_R2));
    expect((await h.cli(['check', h.run]))['outcome']).toBe('passed');

    const r2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(r2).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2 });
    const p2 = readJson(path.join(h.fidDir, 'round-2', 'packet.json'));
    expect(p2['format']).toBe(FIDELITY_DELTA_PACKET_FORMAT);
    expect(p2['reviewScope']['mode']).toBe('changed-blocks');
    expect((p2['reviewScope']['reviewBlocks'] as Doc[]).map((b) => b['blockId'])).toEqual([EDITED_ID]);
    expect((p2['reviewScope']['carriedBlocks'] as Doc[]).map((b) => b['blockId'])).toContain(CARRIED_ID);

    // Confirm `pillar-reason-perf`'s span WAS renumbered to `span-1` in `deltaSpans` (different from its Round 1 index!).
    const r2Spans = p2['spans'] as Doc[];
    expect(r2Spans).toHaveLength(1);
    const r2PerfSpan = spanFor(r2Spans, 'c-pna-perf');
    expect(r2PerfSpan).toBe('span-1');
    expect(r2PerfSpan).not.toBe(r1PerfSpan);

    // Submit Round 2 changed-blocks verdict: carries `pillar-reason-history` (spanIds: []) and freshly supports `pillar-reason-perf` (spanIds: ['span-1'])!
    const scope2 = p2['reviewScope'] as Doc;
    const v2 = {
      schemaVersion: 'polaris-dossier-local-fidelity-verdict-v3',
      pinnedRevision: h.commit,
      packetSha256: r2['packetSha256'],
      sessionId: 'review-session-1',
      readiness: 'ready',
      inventoryCoverage: (scope2['carriedInventoryEntries'] as Doc[]).map((entry) => ({
        entryId: entry['entryId'],
        disposition: entry['priorDisposition'],
        blockIds: entry['priorBlockIds'],
        reason: 'Carried from round 1.',
        quotations: [],
        carried: { fromRound: entry['fromRound'], fromVerdictNumber: entry['fromVerdictNumber'], contentSha256: entry['contentSha256'] },
      })),
      inventoryAccuracy: (scope2['carriedInventoryEntries'] as Doc[]).map((entry) => ({
        entryId: entry['entryId'],
        accuracy: entry['priorAccuracy'],
        spanIds: [],
        reason: 'Carried from round 1.',
        quotations: [],
        carried: { fromRound: entry['fromRound'], fromVerdictNumber: entry['fromVerdictNumber'], contentSha256: entry['contentSha256'] },
      })),
      blockSupport: [
        ...(scope2['carriedBlocks'] as Doc[]).map((block) => ({
          blockId: block['blockId'],
          verdict: block['priorVerdict'],
          spanIds: [],
          reason: 'Carried from round 1.',
          quotations: [],
          carried: { fromRound: block['fromRound'], fromVerdictNumber: block['fromVerdictNumber'], contentSha256: block['contentSha256'] },
        })),
        { blockId: EDITED_ID, verdict: 'supported', spanIds: [r2PerfSpan], reason: 'Freshly verified in round 2.', quotations: [] },
      ],
      findings: [],
    };
    h.setStdin(JSON.stringify(v2));
    expect((await h.cli(['await', `${h.fidDir}/`, '--submit', 'round-2/verdict.json', '--stdin']))['passed']).toBe(true);

    // Render Round 2: BOTH the carried pillar reason AND the freshly reviewed shifted-span pillar reason MUST retain verified support!
    const ren2 = await h.cli(['render', h.run]);
    expect(ren2['fidelityReview']).toEqual({ counts: true, packetSha256: r2['packetSha256'], label: 'Observed' });
    const idx2 = fs.readFileSync(path.join(ren2['site'] as string, 'index.html'), 'utf8');
    expect(idx2).toContain(CARRIED_COPY);
    expect(idx2).toContain(EDITED_COPY_R2);
  });
});
