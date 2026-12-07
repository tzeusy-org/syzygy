import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { FAST_MODE_BANNER, PAGE_SINK_CONTRACT, pageSinkCspFinding, pageSinkScriptFinding } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { tempDir } from '@syzygy/test-kit';
import { runDossierCli } from './cli.js';
import { fastRenderedSiteRefusal } from './close.js';
import { FIXTURE_SCREEN, FIXTURE_URL, LATER, NOW, REAL_ROOT, draft, fixtureSources, fullFixtureRun, makeClone } from './full-run.testkit.js';
import { inventoryOfRecord, openRun } from './inventory.js';
import { renderRun, type DossierRenderer } from './render.js';
import { designReviewOfRecord, newcomerProbeOfRecord, reviewOfRecord, reviewPromptRecordName } from './review.js';
import { buildDesignPacket } from './design-review.js';
import { buildNewcomerPacket } from './newcomer-probe.js';
import { RUN_LAYOUT } from './state-directory.js';

// syzygy-5dhm.34 (R5 S4 — the fast mode, its banner and its record flag):
// end-to-end integration tests over a real Git clone and the real multi-page dossier renderer.

const EXPECTED_BANNER = 'Draft, not reviewed: no independent inventory, no fidelity or design review';

let renderer: DossierRenderer;
beforeAll(async () => {
  const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
});

type Doc = Record<string, unknown>;

async function runCli(argv: readonly string[], commit: string, now = NOW): Promise<{ readonly exit: number; readonly doc: Doc; readonly stdout: string; readonly stderr: string }> {
  let stdout = '';
  let stderr = '';
  const exit = await runDossierCli(argv, { stdout: (t) => { stdout += t; }, stderr: (t) => { stderr += t; } }, {
    sources: fixtureSources(commit),
    now: () => now,
    loadScreen: async () => FIXTURE_SCREEN,
    renderer,
    waitModeSigned: () => true,
    env: {},
  });
  return { exit, doc: JSON.parse(stdout) as Doc, stdout, stderr };
}

function listHtmlFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.html')) out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out;
}

async function createFastRun(): Promise<{ readonly dir: string; readonly clone: string; readonly commit: string; readonly stateRoot: string; readonly run: string; readonly site: string }> {
  const dir = tempDir('dossier-fast-flow-');
  const { clone, commit } = makeClone(path.join(dir, 'repo'));
  const stateRoot = path.join(dir, 'state');
  const configFile = path.join(dir, 'run-config.json');
  fs.writeFileSync(configFile, JSON.stringify({
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
    model: 'claude-opus-5-5', deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2,
    audience: 'an operator', operatorIsOwner: true,
  }));

  const init = await runCli(['--json', 'init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot, '--fast'], commit, NOW);
  expect(init.exit).toBe(0);
  expect(init.doc['outcome']).toBe('initialized');
  expect(init.doc['fast']).toBe(true);
  const run = String(init.doc['run']);

  const runRecord = JSON.parse(fs.readFileSync(path.join(run, RUN_LAYOUT.config), 'utf8')) as Doc;
  expect(runRecord['fast']).toBe(true);

  const brief = await runCli(['--json', 'brief', run], commit, NOW);
  expect(brief.exit).toBe(0);
  const briefRecord = JSON.parse(fs.readFileSync(path.join(run, RUN_LAYOUT.briefRecord), 'utf8')) as Doc;
  expect(briefRecord['fast']).toBe(true);
  expect(fs.readFileSync(path.join(run, RUN_LAYOUT.brief), 'utf8')).toContain('Run mode: fast');

  fs.mkdirSync(path.join(run, RUN_LAYOUT.drafts), { recursive: true });
  fs.writeFileSync(path.join(run, RUN_LAYOUT.drafts, 'next.json'), `${JSON.stringify(draft(commit), null, 2)}\n`);
  const checked = await runCli(['--json', 'check', run], commit, LATER);
  expect(checked.exit).toBe(0);
  expect(checked.doc['outcome']).toBe('passed');

  const rendered = await runCli(['--json', 'render', run], commit, LATER);
  expect(rendered.exit).toBe(0);
  expect(rendered.doc['outcome']).toBe('rendered');
  expect(rendered.doc['fast']).toBe(true);
  expect(rendered.doc['fidelityReview']).toEqual({ counts: false, why: 'fast mode: no fidelity review is run or counted for a fast draft' });
  expect(rendered.doc['designReview']).toMatchObject({ counts: false, why: 'fast mode: no rendered-design review is run or counted for a fast draft' });

  return { dir, clone, commit, stateRoot, run, site: String(rendered.doc['site']) };
}

describe('fast-mode end-to-end flow (R5 S4, syzygy-5dhm.34)', () => {
  it('enforces the same init gates as a full run when --fast is set', async () => {
    const dir = tempDir('dossier-fast-gates-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const badConfig = path.join(dir, 'bad.json');
    fs.writeFileSync(badConfig, JSON.stringify({ operator: 'Tzeusy' }));

    const refusedConfig = await runCli(['--json', 'init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', badConfig, '--state-root', stateRoot, '--fast'], commit, NOW);
    expect(refusedConfig.exit).toBe(1);
    expect(refusedConfig.doc).toMatchObject({ outcome: 'refused', stage: 'config', objectsRead: false });

    const goodConfig = path.join(dir, 'good.json');
    fs.writeFileSync(goodConfig, JSON.stringify({
      operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
      model: 'claude-opus-5-5', deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2,
      audience: 'an operator', operatorIsOwner: true,
    }));
    const refusedPolicy = await (async () => {
      let stdout = '';
      const exit = await runDossierCli(
        ['--json', 'init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', goodConfig, '--state-root', stateRoot, '--fast'],
        { stdout: (t) => { stdout += t; }, stderr: () => {} },
        { sources: { ...fixtureSources(commit), declaredPolicy: async () => ({ ok: false as const, why: 'policy unavailable' }) }, now: () => NOW },
      );
      return { exit, doc: JSON.parse(stdout) as Doc };
    })();
    expect(refusedPolicy.exit).toBe(1);
    expect(refusedPolicy.doc).toMatchObject({ outcome: 'refused', stage: 'policy', objectsRead: false });
  });

  it('prints the exact banner on every rendered HTML page (denominator asserted), shows nothing reviewed in tally and machine.json, and emits zero scripts', async () => {
    const { site } = await createFastRun();
    const htmlFiles = listHtmlFiles(site);
    expect(htmlFiles.length).toBeGreaterThan(10);

    const withBanner: string[] = [];
    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(site, rel), 'utf8');
      expect(html, `${rel} missing exact fast banner copy`).toContain(EXPECTED_BANNER);
      expect(html, `${rel} missing fast-draft-banner markup`).toContain(
        `<div class="fast-draft-banner" role="note" data-fast-mode="true">${EXPECTED_BANNER}</div>`,
      );
      expect(html, `${rel} must contain zero scripts`).not.toMatch(/<script\b/iu);
      expect(pageSinkCspFinding(html), `${rel} CSP`).toBeNull();
      expect(pageSinkScriptFinding(html, PAGE_SINK_CONTRACT), `${rel} script check`).toBeNull();
      withBanner.push(rel);
    }
    expect(withBanner.length).toBe(htmlFiles.length);

    // Check review.html, appendix.html, index.html, and machine.json all honestly report nothing reviewed.
    const reviewHtml = fs.readFileSync(path.join(site, 'review.html'), 'utf8');
    expect(reviewHtml).toContain('0 (fast draft, not reviewed)');
    expect(reviewHtml).toContain('Not run (fast mode)');

    const appendixHtml = fs.readFileSync(path.join(site, 'appendix.html'), 'utf8');
    expect(appendixHtml).toContain('Reviews completed: 0 (nothing reviewed — fast draft: no independent inventory, no fidelity or design review).');
    expect(appendixHtml).toContain('data-disclosure-id="fast-mode"');

    const machine = JSON.parse(fs.readFileSync(path.join(site, 'machine.json'), 'utf8')) as Doc;
    expect(machine['fastMode']).toBe(true);
    expect(machine['fastBanner']).toBe(FAST_MODE_BANNER);
    expect(machine['reviewTally']).toEqual({
      reviewed: false,
      inventory: 0,
      fidelity: 0,
      design: 0,
      newcomer: 0,
      status: 'not-reviewed',
    });
    const reviewStatus = machine['reviewStatus'] as readonly { readonly id: string; readonly label: string }[];
    for (const id of ['review-status/fidelity', 'review-status/design', 'review-status/newcomer']) {
      expect(reviewStatus.find((item) => item.id === id)?.label).toBe('Unknown');
    }
    // Every narrative paragraph claim block on index.html stays Unknown (never Inferred without fidelity review).
    const claims = machine['claims'] as readonly { readonly page: string; readonly id: string; readonly epistemic: string }[];
    const narrativeBlocks = claims.filter((claim) => claim.page === 'index.html' && (claim.id === 'intro' || claim.id.startsWith('p-')));
    expect(narrativeBlocks.length).toBeGreaterThan(0);
    expect(narrativeBlocks.every((claim) => claim.epistemic === 'unknown')).toBe(true);
  });

  it('refuses inventory, review, launch-form, and close fail-closed with no promotion path — even under record tampering', async () => {
    const { run, commit, site } = await createFastRun();

    const commands: readonly (readonly string[])[] = [
      ['--json', 'session-prompt', run, 'inventory'],
      ['--json', 'session-prompt', run, 'review', '--kind', 'fidelity'],
      ['--json', 'session-prompt', run, 'review', '--kind', 'design'],
      ['--json', 'session-prompt', run, 'review', '--kind', 'newcomer'],
      ['--json', 'session-prompt', run, 'all'],
      ['--json', 'launch-form', run, 'inventory', 'terminal'],
      ['--json', 'launch-form', run, 'review', 'terminal', '--kind', 'fidelity'],
      ['--json', 'inventory-brief', run],
      ['--json', 'inventory-check', run],
      ['--json', 'review-packet', run, '--kind', 'fidelity'],
      ['--json', 'review-packet', run, '--kind', 'design'],
      ['--json', 'review-packet', run, '--kind', 'newcomer'],
      ['--json', 'review-check', run, '--kind', 'fidelity'],
      ['--json', 'review-check', run, '--kind', 'design'],
      ['--json', 'close', run],
    ];
    for (const argv of commands) {
      const res = await runCli(argv, commit, LATER);
      expect(res.exit, argv.join(' ')).toBe(1);
      expect(res.doc['outcome'], argv.join(' ')).toBe('refused');
      expect(res.doc['stage'], argv.join(' ')).toBe('fast-mode');
    }
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // Direct evaluators never count inventory or reviews for a fast run.
    const opened = await openRun(run, fixtureSources(commit), LATER, 'test');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.fast).toBe(true);
    expect(await inventoryOfRecord(run, { sources: fixtureSources(commit), now: LATER })).toEqual({
      counts: false,
      why: 'fast mode: no independent inventory is permitted or counted for a fast run',
    });
    expect(await reviewOfRecord(opened, { sources: fixtureSources(commit), now: () => LATER, loadScreen: async () => FIXTURE_SCREEN })).toEqual({
      counts: false,
      why: 'fast mode: no fidelity review is run or counted for a fast draft',
    });
    const siteFiles = new Map(listHtmlFiles(site).map((rel) => [rel, fs.readFileSync(path.join(site, rel), 'utf8')]));
    siteFiles.set('machine.json', fs.readFileSync(path.join(site, 'machine.json'), 'utf8'));
    const designPacket = buildDesignPacket({ run, runId: opened.runId, pinnedRevision: commit, audience: opened.declared.audience, files: siteFiles });
    expect(designPacket.ok).toBe(true);
    if (designPacket.ok) {
      expect(await designReviewOfRecord(opened, designPacket, { sources: fixtureSources(commit), now: () => LATER })).toEqual({
        counts: false,
        why: 'fast mode: no rendered-design review is run or counted for a fast draft',
      });
    }
    const newcomerPacket = buildNewcomerPacket({ run, runId: opened.runId, pinnedRevision: commit, files: siteFiles });
    expect(newcomerPacket.ok).toBe(true);
    if (newcomerPacket.ok) {
      expect(await newcomerProbeOfRecord(opened, newcomerPacket, { sources: fixtureSources(commit), now: () => LATER })).toEqual({
        counts: false,
        why: 'fast mode: no newcomer probe is run or counted for a fast draft',
      });
    }

    // Explicit CLI refusal for `await` on a fast run (even with a planted waiting session directory & prompt record).
    const waitingDir = path.join(`${run}.sessions`, 'fidelity-1');
    fs.mkdirSync(waitingDir, { recursive: true });
    fs.mkdirSync(path.join(run, RUN_LAYOUT.reviews), { recursive: true });
    const plantedPrompt = 'planted waiting fidelity prompt';
    fs.writeFileSync(path.join(run, RUN_LAYOUT.reviews, reviewPromptRecordName('fidelity', 1)), JSON.stringify({
      role: 'review',
      kind: 'fidelity',
      session: 1,
      mode: 'waiting',
      directory: path.relative(path.dirname(run), waitingDir),
      prompt: plantedPrompt,
      promptSha256: sha256(plantedPrompt),
    }));
    const awaitRes = await runCli(['--json', 'await', `${waitingDir}/`], commit, LATER);
    expect(awaitRes.exit).toBe(1);
    expect(awaitRes.doc).toMatchObject({ command: 'await', outcome: 'refused', stage: 'fast-mode' });

    // Non-true `fast` tampering in brief.json is refused fail-closed on close and inventoryOfRecord.
    const briefFile = path.join(run, RUN_LAYOUT.briefRecord);
    const originalBriefRaw = fs.readFileSync(briefFile, 'utf8');
    const badBrief = JSON.parse(originalBriefRaw) as Doc;
    badBrief['fast'] = false;
    fs.writeFileSync(briefFile, `${JSON.stringify(badBrief, null, 2)}\n`);
    const closeAfterBadBrief = await runCli(['--json', 'close', run], commit, LATER);
    expect(closeAfterBadBrief.exit).toBe(1);
    expect(closeAfterBadBrief.doc).toMatchObject({ outcome: 'refused', stage: 'reverify' });
    expect(await inventoryOfRecord(run, { sources: fixtureSources(commit), now: LATER })).toEqual({
      counts: false,
      why: 'fast mode: no independent inventory is permitted or counted for a fast run',
    });
    fs.writeFileSync(briefFile, originalBriefRaw);

    // Tampering attempt 1: strip "fast" from run.json only -> reverify refuses close and inventoryOfRecord still refuses via brief.json.
    const runFile = path.join(run, RUN_LAYOUT.config);
    const tamperedRun = JSON.parse(fs.readFileSync(runFile, 'utf8')) as Doc;
    delete tamperedRun['fast'];
    fs.writeFileSync(runFile, `${JSON.stringify(tamperedRun, null, 2)}\n`);
    expect(await inventoryOfRecord(run, { sources: fixtureSources(commit), now: LATER })).toEqual({
      counts: false,
      why: 'fast mode: no independent inventory is permitted or counted for a fast run',
    });
    const closeAfterRunEdit = await runCli(['--json', 'close', run], commit, LATER);
    expect(closeAfterRunEdit.exit).toBe(1);
    expect(closeAfterRunEdit.doc).toMatchObject({ outcome: 'refused', stage: 'reverify' });
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // Tampering attempt 2: strip "fast" from BOTH run.json AND brief.json -> close still refuses via site/1/machine.json.
    const tamperedBrief = JSON.parse(originalBriefRaw) as Doc;
    delete tamperedBrief['fast'];
    fs.writeFileSync(briefFile, `${JSON.stringify(tamperedBrief, null, 2)}\n`);
    const closeAfterBothEdits = await runCli(['--json', 'close', run], commit, LATER);
    expect(closeAfterBothEdits.exit).toBe(1);
    expect(closeAfterBothEdits.doc).toMatchObject({ outcome: 'refused', stage: 'fast-mode' });
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // Tampering attempts 3..7 on site/<n>/machine.json and stamped HTML (all fail closed, never writing record.json):
    const machinePath = path.join(site, 'machine.json');
    const originalMachineRaw = fs.readFileSync(machinePath, 'utf8');

    // 3. Corrupt machine.json
    fs.writeFileSync(machinePath, '{not valid json');
    expect((await runCli(['--json', 'close', run], commit, LATER)).doc).toMatchObject({ outcome: 'refused', stage: 'fast-mode' });
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // 4. Non-boolean fastMode (false and "yes")
    for (const badFastMode of [false, 'yes']) {
      const m = JSON.parse(originalMachineRaw) as Doc;
      m['fastMode'] = badFastMode;
      delete m['fastBanner'];
      fs.writeFileSync(machinePath, `${JSON.stringify(m, null, 2)}\n`);
      expect((await runCli(['--json', 'close', run], commit, LATER)).doc).toMatchObject({ outcome: 'refused', stage: 'fast-mode' });
      expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);
    }

    // 5. Symlinked machine.json pointing to a clean non-fast JSON object (fails closed in both fastRenderedSiteRefusal and closeRun)
    const extDir = tempDir('dossier-fast-machine-ext-');
    const extMachine = path.join(extDir, 'machine.json');
    fs.writeFileSync(extMachine, JSON.stringify({ format: 'polaris-dossier-machine/1' }));
    fs.unlinkSync(machinePath);
    fs.symlinkSync(extMachine, machinePath);
    expect(fastRenderedSiteRefusal(run)).toContain('machine.json could not be read');
    expect((await runCli(['--json', 'close', run], commit, LATER)).doc).toMatchObject({ outcome: 'refused' });
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // 6. Deleted machine.json
    fs.unlinkSync(machinePath);
    expect((await runCli(['--json', 'close', run], commit, LATER)).doc).toMatchObject({ outcome: 'refused', stage: 'fast-mode' });
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // 7. Stripped fastMode & fastBanner from machine.json while stamped fast HTML pages remain
    const strippedMachine = JSON.parse(originalMachineRaw) as Doc;
    delete strippedMachine['fastMode'];
    delete strippedMachine['fastBanner'];
    delete strippedMachine['reviewTally'];
    fs.writeFileSync(machinePath, `${JSON.stringify(strippedMachine, null, 2)}\n`);
    const closeAfterStrippedMachine = await runCli(['--json', 'close', run], commit, LATER);
    expect(closeAfterStrippedMachine.exit).toBe(1);
    expect(closeAfterStrippedMachine.doc).toMatchObject({ outcome: 'refused', stage: 'fast-mode' });
    expect(String(closeAfterStrippedMachine.doc['reason'])).toContain('fast-mode unreviewed-draft marker found in');
    expect(fs.existsSync(path.join(run, RUN_LAYOUT.record))).toBe(false);

    // Corrupt run.json also fails closed in inventoryOfRecord.
    fs.writeFileSync(runFile, '{corrupt json');
    const invCorrupt = await inventoryOfRecord(run, { sources: fixtureSources(commit), now: LATER });
    expect(invCorrupt.counts).toBe(false);
    expect(!invCorrupt.counts && invCorrupt.why).toContain('run.json');
  });

  it('refuses render fail-closed if an injected renderer omits the fast banner on any HTML page', async () => {
    const { run, commit } = await createFastRun();
    const faulty: DossierRenderer = Object.assign((input: Parameters<DossierRenderer>[0]) => {
      const out = renderer(input);
      const tampered = new Map(out.files);
      const index = tampered.get('index.html')!;
      tampered.set('index.html', index.replace(`<div class="fast-draft-banner" role="note" data-fast-mode="true">${FAST_MODE_BANNER}</div>`, ''));
      return { files: tampered };
    }, { pageSinkContract: PAGE_SINK_CONTRACT });

    const refused = await renderRun(run, {
      sources: fixtureSources(commit),
      now: () => LATER,
      probe: { probe: async () => ({ passed: true as const, checked: 0, source: 'fixture' }) },
      loadScreen: async () => FIXTURE_SCREEN,
      renderer: faulty,
    });
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.refusal.stage).toBe('render');
    expect(!refused.ok && refused.refusal.reason).toContain('missing the required unreviewed-draft banner on page(s): index.html');
  });

  it('leaves standard (non-fast) runs free of the fast banner and able to reach a reviewed close', async () => {
    const dir = tempDir('dossier-standard-contrast-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const result = await fullFixtureRun({ clone, commit, stateRoot, renderer });

    const runRecord = JSON.parse(fs.readFileSync(path.join(result.run, RUN_LAYOUT.config), 'utf8')) as Doc;
    expect(Object.hasOwn(runRecord, 'fast')).toBe(false);
    expect(fs.existsSync(path.join(result.run, RUN_LAYOUT.record))).toBe(true);

    const siteNumbers = fs.readdirSync(path.join(result.run, RUN_LAYOUT.site)).filter((n) => /^\d+$/u.test(n)).map(Number);
    expect(siteNumbers.length).toBeGreaterThan(0);
    const site = path.join(result.run, RUN_LAYOUT.site, String(Math.max(...siteNumbers)));
    const htmlFiles = listHtmlFiles(site);
    expect(htmlFiles.length).toBeGreaterThan(10);
    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(site, rel), 'utf8');
      expect(html, `${rel} must not contain fast banner`).not.toContain(EXPECTED_BANNER);
      expect(html, `${rel} must not contain fast-draft-banner`).not.toContain('fast-draft-banner');
    }
    const machine = JSON.parse(fs.readFileSync(path.join(site, 'machine.json'), 'utf8')) as Doc;
    expect(Object.hasOwn(machine, 'fastMode')).toBe(false);
    expect(Object.hasOwn(machine, 'reviewTally')).toBe(false);
  });
});
