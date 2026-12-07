import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { runDossierCli, type CliPorts } from './cli.js';
import {
  FIXTURE_SCREEN, FIXTURE_URL, LATER, NOW, REAL_ROOT, designVerdict, draft, fidelityVerdict, fixtureSources, inventory, makeClone, type Doc,
} from './full-run.testkit.js';
import { NEWCOMER_ANSWERS_SCHEMA, newcomerQuestions } from './newcomer-probe.js';
import {
  formatUnchangedEvent, recordUnchangedDispatch, supervisorVerdictState, unchangedFromStep,
  type SupervisorState,
} from './polaris.js';
import type { DossierRenderer } from './render.js';
import { REVIEW_CHECKS, UNCHANGED_PACKET_RECORD_LINE } from './review.js';

// syzygy-5dhm.31 (R5 S1 — the unchanged-packet stop): end-to-end CLI flow across waiting sessions and
// operator-started sessions for fidelity, design, and newcomer reviews, plus close / stepMeasures and
// supervisor state verification.

let renderer: DossierRenderer;
beforeAll(async () => {
  const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
});

const readJson = (file: string): Doc => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file: string, doc: unknown): void => fs.writeFileSync(file, JSON.stringify(doc, null, 2));
const stepRows = (run: string): Doc[] => fs.readFileSync(path.join(run, 'steps.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Doc);
const htmlPages = (site: string): string[] => {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) out.push(path.relative(site, full));
    }
  };
  walk(site);
  return out.sort();
};

async function makeHarness(waitingMode: boolean) {
  const dir = tempDir('dossier-unchanged-packet-');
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
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 6, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true,
  });
  await cli(['preflight', FIXTURE_URL]);
  const run = (await cli(['init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot]))['run'] as string;
  const sessions = path.join(stateRoot, `${path.basename(run)}.sessions`);
  await cli(['brief', run]);
  clock = LATER;
  fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
  write(path.join(run, 'drafts', 'next.json'), draft(commit));
  await cli(['check', run]);

  if (waitingMode) {
    await cli(['session-prompt', run, 'all']);
    stdinText = JSON.stringify(inventory(commit));
    await cli(['await', `${path.join(sessions, 'session-1')}/`, '--submit', 'inventory.json', '--stdin']);
    await cli(['launch-form', run, 'inventory', 'terminal']);
    await cli(['launch-form', run, 'review', 'terminal', '--kind', 'fidelity']);
    await cli(['launch-form', run, 'review', 'terminal', '--kind', 'design']);
  } else {
    const inv = await cli(['session-prompt', run, 'inventory']);
    write(path.join(inv['directory'] as string, 'inventory.json'), inventory(commit));
    await cli(['inventory-check', run]);
    await cli(['launch-form', run, 'inventory', 'terminal']);
  }

  return {
    run, sessions, commit, cli, cliRaw,
    setStdin: (text: string | null) => { stdinText = text; },
    tick: (ms = 1_000) => { clock += ms; },
  };
}

describe('the unchanged-packet stop end-to-end (syzygy-5dhm.31)', () => {
  it('stops a waiting-session fidelity dispatch on an equal packet, logs one record line, and dispatches on a 1-byte change', async () => {
    const h = await makeHarness(true);
    const fidDir = path.join(h.sessions, 'fidelity-1');

    // Round 1: delivered and validated.
    const round1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(round1).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 1 });
    const packet1 = readJson(path.join(fidDir, 'round-1', 'packet.json'));
    h.tick();
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, round1['packetSha256'] as string, packet1['spans'] as { id: string; path: string; startLine: number }[])));
    expect((await h.cli(['await', `${fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    // Same packet digest -> dispatches NOTHING, records 'unchanged, previous verdict stands' with prior provenance.
    h.tick();
    const stopped = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(stopped).toMatchObject({
      command: 'session-prompt',
      outcome: 'unchanged',
      role: 'review',
      kind: 'fidelity',
      dispatched: false,
      packetSha256: round1['packetSha256'],
      recordLine: UNCHANGED_PACKET_RECORD_LINE,
      observed: { packetSha256: round1['packetSha256'], previousPacketSha256: round1['packetSha256'], digestsEqual: true, label: 'Observed' },
      previousVerdict: {
        number: 0,
        file: 'reviews/fidelity-verdict-0.json',
        session: 1,
        round: 1,
        packetSha256: round1['packetSha256'],
        sessionId: { value: 'reviewer-1', declaredBy: 'the review session', label: 'Inferred' },
        launchForm: { value: 'terminal', declaredBy: 'operator', label: 'Inferred' },
        readiness: 'ready',
        blocking: false,
        label: 'Inferred',
      },
    });
    expect(fs.existsSync(path.join(fidDir, 'round-2'))).toBe(false);
    expect(fs.existsSync(path.join(h.run, 'reviews', 'fidelity-session-1.delivery-2.json'))).toBe(false);
    expect(fs.existsSync(path.join(h.sessions, 'fidelity-2'))).toBe(false);

    const unchangedRows = stepRows(h.run).filter((row) => row['step'] === 'session-prompt' && row['outcome'] === 'unchanged');
    expect(unchangedRows).toHaveLength(1);
    expect(unchangedRows[0]).toMatchObject({
      role: 'review', kind: 'fidelity', packetSha256: round1['packetSha256'],
      previousVerdictNumber: 0, previousSession: 1, previousRound: 1,
      recordLine: 'unchanged, previous verdict stands',
    });

    // Human output also prints the record line cleanly.
    h.tick();
    const human = await h.cliRaw(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(human.exit).toBe(0);
    expect(human.stdout).toContain('recordLine: unchanged, previous verdict stands');
    expect(fs.existsSync(path.join(fidDir, 'round-2'))).toBe(false);

    // 1-byte change in draft -> check -> different packet digest -> DOES dispatch round 2!
    h.tick();
    write(path.join(h.run, 'drafts', 'next.json'), { ...draft(h.commit), title: 'Kestrel!' });
    await h.cli(['check', h.run]);
    const round2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(round2).toMatchObject({ outcome: 'delivered', kind: 'fidelity', session: 1, round: 2, continuing: true });
    expect(round2['packetSha256']).not.toBe(round1['packetSha256']);
    expect(fs.existsSync(path.join(fidDir, 'round-2', 'packet.json'))).toBe(true);
  });

  it('stops a waiting-session design dispatch across a region-only rerender, integrates cleanly with supervisor state and close/stepMeasures, and dispatches after a 1-byte page change', async () => {
    const h = await makeHarness(true);
    const fidDir = path.join(h.sessions, 'fidelity-1');
    const desDir = path.join(h.sessions, 'design-1');

    // Complete fidelity round 1.
    const fid1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    const fidPacket = readJson(path.join(fidDir, 'round-1', 'packet.json'));
    h.setStdin(JSON.stringify(fidelityVerdict(h.commit, fid1['packetSha256'] as string, fidPacket['spans'] as { id: string; path: string; startLine: number }[])));
    await h.cli(['await', `${fidDir}/`, '--submit', 'round-1/verdict.json', '--stdin']);

    // Render site 0 and complete design round 1.
    h.tick();
    const site0 = await h.cli(['render', h.run]);
    const des1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'design']);
    expect(des1).toMatchObject({ outcome: 'delivered', kind: 'design', session: 1, round: 1 });
    h.tick();
    h.setStdin(JSON.stringify(designVerdict(h.commit, des1['packetSha256'] as string, htmlPages(site0['site'] as string))));
    expect((await h.cli(['await', `${desDir}/`, '--submit', 'round-1/verdict.json', '--stdin']))['passed']).toBe(true);

    // Rerender site 1 (only review-status region changes; pages outside region are byte-identical to site 0).
    h.tick();
    const site1 = await h.cli(['render', h.run]);
    expect(site1['designReview']).toEqual({ counts: true, packetSha256: des1['packetSha256'], label: 'Observed' });

    // Dispatching design review for site 1 stops on the unchanged packet!
    h.tick();
    const desStop = await h.cli(['session-prompt', h.run, 'review', '--kind', 'design']);
    expect(desStop).toMatchObject({
      outcome: 'unchanged',
      kind: 'design',
      dispatched: false,
      packet: { sha256: des1['packetSha256'], site: 1 },
      recordLine: 'unchanged, previous verdict stands',
      previousVerdict: { number: 0, session: 1, round: 1, packetSha256: des1['packetSha256'], readiness: 'ready', blocking: false },
    });
    expect(fs.existsSync(path.join(desDir, 'round-2'))).toBe(false);
    expect(fs.existsSync(path.join(h.run, 'reviews', 'design-session-1.delivery-2.json'))).toBe(false);

    // Supervisor state resolves site 1 as ready via the exact carried digest without waiting for a non-existent verdict.
    const supervisorState: Pick<SupervisorState, 'unchangedReviews'> = {};
    const carried = unchangedFromStep(desStop, 'design');
    expect(carried).not.toBeNull();
    expect(carried!.subjectKey).toBe('1');
    expect(carried!.site).toBe(1);
    recordUnchangedDispatch(supervisorState, 'design', carried!.subjectKey, carried!);
    expect(formatUnchangedEvent('design', 'site 1', carried!)).toContain('unchanged, previous verdict stands');
    const designCheckDoc = readJson(path.join(h.run, REVIEW_CHECKS, 'design-verdict-0.json'));
    expect(supervisorVerdictState('design', { n: 0, doc: designCheckDoc }, { site: 1 }, supervisorState.unchangedReviews)).toEqual({ state: 'ready', carried: true });

    // Close succeeds cleanly and stepMeasures tallies 1 design round opened and paired (never 2, never unfinished).
    h.tick();
    const closed = await h.cli(['close', h.run]);
    expect(closed['outcome']).toBe('closed');
    const record = readJson(closed['record'] as string);
    expect(record['stepMeasures']['label']).toBe('Inferred');
    expect(record['stepMeasures']['reviewRounds']['design']).toMatchObject({ state: 'counted', opened: 1, paired: 1, unfinished: 0 });
    expect((record['steps']['entries'] as Doc[]).some((entry) => entry['step'] === 'session-prompt' && entry['outcome'] === 'unchanged')).toBe(true);
  });

  it('enforces missing launch-form, refused prior verdict, review-kind isolation, and 1-byte sensitivity in direct session-prompt mode', async () => {
    const h = await makeHarness(false);

    // Fidelity session 1: submit a REFUSED verdict first -> second session-prompt MUST still dispatch!
    const f1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(f1).toMatchObject({ outcome: 'issued', kind: 'fidelity', session: 1 });
    write(path.join(f1['directory'] as string, 'verdict.json'), { schemaVersion: 'polaris-dossier-local-fidelity-verdict-v1', bad: true });
    await h.cli(['review-check', h.run, '--kind', 'fidelity'], 1);
    await h.cli(['launch-form', h.run, 'review', 'terminal', '--kind', 'fidelity']);
    const f2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(f2).toMatchObject({ outcome: 'issued', kind: 'fidelity', session: 2 });

    // Submit a VALIDATED verdict for session 2, but BEFORE launch-form is recorded -> MUST still dispatch!
    const packet2 = readJson(path.join(f2['directory'] as string, 'packet.json'));
    write(path.join(f2['directory'] as string, 'verdict.json'), fidelityVerdict(h.commit, f2['packetSha256'] as string, packet2['spans'] as { id: string; path: string; startLine: number }[]));
    await h.cli(['review-check', h.run, '--kind', 'fidelity']);
    const f3 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(f3).toMatchObject({ outcome: 'issued', kind: 'fidelity', session: 3 });

    // Validate AND launch-form session 3 -> now unchanged-packet stop fires!
    const packet3 = readJson(path.join(f3['directory'] as string, 'packet.json'));
    write(path.join(f3['directory'] as string, 'verdict.json'), fidelityVerdict(h.commit, f3['packetSha256'] as string, packet3['spans'] as { id: string; path: string; startLine: number }[]));
    await h.cli(['review-check', h.run, '--kind', 'fidelity']);
    await h.cli(['launch-form', h.run, 'review', 'terminal', '--kind', 'fidelity']);
    const fStop = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(fStop).toMatchObject({ outcome: 'unchanged', kind: 'fidelity', dispatched: false, recordLine: 'unchanged, previous verdict stands', previousVerdict: { number: 2, session: 3, round: null } });
    expect(fs.existsSync(path.join(h.sessions, 'fidelity-4'))).toBe(false);

    // Different review kind (design) still dispatches cleanly after render!
    const site = await h.cli(['render', h.run]);
    const d1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'design']);
    expect(d1).toMatchObject({ outcome: 'issued', kind: 'design', session: 1 });
    write(path.join(d1['directory'] as string, 'verdict.json'), designVerdict(h.commit, d1['packetSha256'] as string, htmlPages(site['site'] as string)));
    await h.cli(['review-check', h.run, '--kind', 'design']);
    await h.cli(['launch-form', h.run, 'review', 'terminal', '--kind', 'design']);
    const dStop = await h.cli(['session-prompt', h.run, 'review', '--kind', 'design']);
    expect(dStop).toMatchObject({ outcome: 'unchanged', kind: 'design', dispatched: false, recordLine: 'unchanged, previous verdict stands', previousVerdict: { number: 0, session: 1, round: null } });
    expect(fs.existsSync(path.join(h.sessions, 'design-2'))).toBe(false);

    // Different review kind (newcomer) still dispatches, then stops once validated + launch-formed!
    const n1 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'newcomer']);
    expect(n1).toMatchObject({ outcome: 'issued', kind: 'newcomer', session: 1 });
    write(path.join(n1['directory'] as string, 'verdict.json'), {
      schema: NEWCOMER_ANSWERS_SCHEMA,
      packetSha256: n1['packetSha256'],
      sessionId: 'newcomer-1',
      answers: newcomerQuestions().map((q) => ({ questionId: q.id, kind: 'cannot-answer', reason: 'Not stated.', attemptedPaths: ['index.html'] })),
    });
    await h.cli(['review-check', h.run, '--kind', 'newcomer']);
    await h.cli(['launch-form', h.run, 'review', 'terminal', '--kind', 'newcomer']);
    const nStop = await h.cli(['session-prompt', h.run, 'review', '--kind', 'newcomer']);
    expect(nStop).toMatchObject({ outcome: 'unchanged', kind: 'newcomer', dispatched: false, recordLine: 'unchanged, previous verdict stands', previousVerdict: { number: 0, session: 1, round: null, readiness: null, blocking: null } });
    expect(fs.existsSync(path.join(h.sessions, 'newcomer-2'))).toBe(false);

    // Mutate 1 byte of the draft, re-check, re-review fidelity, re-render -> design packet changes by >=1 byte -> dispatches design session 2!
    write(path.join(h.run, 'drafts', 'next.json'), { ...draft(h.commit), title: 'Kestrel!' });
    await h.cli(['check', h.run]);
    const f4 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'fidelity']);
    expect(f4).toMatchObject({ outcome: 'issued', kind: 'fidelity', session: 4 });
    const packet4 = readJson(path.join(f4['directory'] as string, 'packet.json'));
    write(path.join(f4['directory'] as string, 'verdict.json'), fidelityVerdict(h.commit, f4['packetSha256'] as string, packet4['spans'] as { id: string; path: string; startLine: number }[]));
    await h.cli(['review-check', h.run, '--kind', 'fidelity']);
    await h.cli(['launch-form', h.run, 'review', 'terminal', '--kind', 'fidelity']);
    await h.cli(['render', h.run]);
    const d2 = await h.cli(['session-prompt', h.run, 'review', '--kind', 'design']);
    expect(d2).toMatchObject({ outcome: 'issued', kind: 'design', session: 2 });
    expect(d2['packetSha256']).not.toBe(d1['packetSha256']);
  });
});
