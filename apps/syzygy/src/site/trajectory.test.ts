// Hermetic unit tests for Trajectory deterministic importers, linker, page renderer,
// and profile-0.2 RDF atlas exporter.
// Starts no child process and opens no socket; cleans every temp directory on exit.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSite } from './check.js';
import {
  SITE_CONTRACT_VERSION,
  unwrapFact,
  writeFileAtomic,
  writeJsonAtomic,
  type CaptureRecord,
  type SurfaceRecord,
} from './contract.js';
import { joinSite } from './join.js';
import { linkOrrery } from './orrery.js';
import { renderOrreryPage } from './orrery-page.js';
import { renderPolarisPage } from './polaris-page.js';
import { SITE_STYLE_CSS, renderPageShell, renderShellTemplate } from './shell.js';
import {
  computeOpenDependencyMetrics,
  extractCueShas,
  extractGhRequires,
  indexLandingCommitsByNativeId,
  linkTrajectory,
  recordTrajectory,
} from './trajectory.js';
import { renderTrajectoryPage } from './trajectory-page.js';
import { exportTrajectoryV02 } from './trajectory-v02.js';

const TEST_CAPTURE_ID = 'gen-1-000000000001';
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function initFolderCapture(
  projectDir: string,
  outDir: string,
  projectName = 'relay-demo',
  capturedAt = '2026-12-26T12:00:00Z',
): CaptureRecord {
  fs.mkdirSync(projectDir, { recursive: true });
  const realProject = fs.realpathSync(projectDir);
  const capture: CaptureRecord = {
    contract: SITE_CONTRACT_VERSION,
    project: { name: projectName, path: realProject, kind: 'folder' },
    revision: null,
    uncommitted: null,
    behindRemote: null,
    capturedAt,
    captureId: TEST_CAPTURE_ID,
    madeBy: { tool: 'syzygy-test', provider: 'none' },
  };
  writeJsonAtomic(path.join(outDir, 'data', 'capture.json'), capture);
  writeFileAtomic(path.join(outDir, 'assets', 'style.css'), SITE_STYLE_CSS);
  writeFileAtomic(path.join(outDir, 'assets', 'shell.html'), renderShellTemplate(capture));
  return capture;
}

function writeOrrerySurfaceAndPage(
  outDir: string,
  capture: CaptureRecord,
  orrery: SurfaceRecord,
  trajectory: SurfaceRecord,
): void {
  writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
  const bodyHtml = `<section class="headline-panel"><p class="headline-answer" data-headline>${orrery.headline.text} <span class="label ${orrery.headline.label}">${orrery.headline.label}</span></p></section>
    <figure><div class="figure-wrap"><svg class="figure-svg" role="img" width="120" height="40"><title>Fixture parts map</title><rect width="100" height="30" fill="#fff"/></svg></div></figure>
    <table><thead><tr><th>Part</th></tr></thead><tbody><tr><td>fixture</td></tr></tbody></table>
    ${orrery.entities
      .map((part) => {
        const items = [
          ...orrery.links
            .filter((l) => l.relation === 'realizes' && l.from === part.id)
            .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
          ...trajectory.links
            .filter((l) => l.relation === 'touches' && l.to === part.id)
            .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../trajectory/index.html#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ];
        return `<article class="entity" id="${part.id}"><h2>${part.title}</h2><span class="label ${part.label}">${part.label}</span><ul class="link-list">${items.join('')}</ul></article>`;
      })
      .join('\n')}`;
  writeFileAtomic(
    path.join(outDir, 'orrery', 'index.html'),
    renderPageShell({
      capture,
      page: 'orrery',
      title: `${capture.project.name} — Orrery`,
      assetPrefix: '..',
      bodyHtml,
    }),
  );
}

describe('recordTrajectory — Beads JSON importer', () => {
  it('imports states, recorded-only blocks requires (ignoring parent-child), exact coverage.total and 30-day closed window', async () => {
    const scratch = makeTempDir('syzygy-traj-beads-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'relay-demo', '2026-12-26T12:00:00Z');

    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, {
      issues: [
        {
          id: 'demo-root',
          title: 'Core queue schema',
          status: 'in_progress',
          description: 'Define the durable retry queue schema. Extra sentence omitted.',
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-24T10:00:00Z',
        },
        {
          id: 'demo-blocked-by-dep',
          title: 'Queue worker retry loop',
          status: 'open',
          description: 'Retry failed deliveries using the core schema.',
          created_at: '2026-12-02T10:00:00Z',
          updated_at: '2026-12-25T10:00:00Z',
          dependencies: [
            { issue_id: 'demo-blocked-by-dep', depends_on_id: 'demo-root', type: 'blocks' },
            { issue_id: 'demo-blocked-by-dep', depends_on_id: 'demo-epic', type: 'parent-child' },
            { issue_id: 'demo-blocked-by-dep', depends_on_id: 'demo-ready', type: 'discovered-from' },
          ],
        },
        {
          id: 'demo-leaf',
          title: 'Metrics for retries',
          status: 'open',
          notes: 'Emit retry counters once worker loop lands.',
          dependencies: [{ id: 'demo-blocked-by-dep', dependency_type: 'blocks' }],
        },
        {
          id: 'demo-epic',
          title: 'Delivery reliability epic',
          status: 'open',
          issue_type: 'epic',
          description: 'Coordinate delivery reliability work.',
        },
        {
          id: 'demo-ready',
          title: 'Audit CLI help text',
          status: 'open',
          description: 'Ensure all subcommands print accurate flags.',
        },
        {
          id: 'demo-waits',
          title: 'Expose metrics endpoint',
          status: 'open',
          labels: ['owner-decision'],
          description: 'Waits on: owner network boundary review.',
        },
        {
          id: 'demo-review',
          title: 'Harden file locking',
          status: 'review',
        },
        {
          id: 'demo-proposed',
          title: 'Optional JSONL exporter',
          status: 'proposed',
        },
        {
          id: 'demo-deferred',
          title: 'Multi-region replication',
          status: 'deferred',
          notes: 'Deferred until single-node mode stabilizes.',
        },
        {
          id: 'demo-closed-recent',
          title: 'Initial storage format',
          status: 'closed',
          close_reason: 'Landed initial disk layout.',
          closed_at: '2026-12-20T15:00:00Z',
        },
        {
          id: 'demo-closed-old',
          title: 'Legacy prototype',
          status: 'closed',
          closed_at: '2026-10-01T12:00:00Z',
        },
        {
          id: 'demo space#1',
          title: 'Percent-encoded ID item',
          status: 'blocked',
        },
      ],
    });

    const res = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      noLiveTrackers: true,
      now: () => '2026-12-26T12:05:00Z',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const { record } = res;
    expect(record.coverage.total).toBe(12);
    expect(record.coverage.shown).toBe(11);
    expect(record.coverage.leftOut).toEqual([
      { what: '1 closed items', why: 'Closed more than 30 days before capture.' },
    ]);

    const byId = new Map(record.entities.map((e) => [e.id, e]));
    expect(byId.has('work:bd/demo-closed-old')).toBe(false);
    expect(byId.has('work:bd/demo-closed-recent')).toBe(true);
    expect(byId.has('work:bd/demo%20space%231')).toBe(true);

    expect(unwrapFact(byId.get('work:bd/demo-root')!.facts['state'])).toBe('active');
    expect(unwrapFact(byId.get('work:bd/demo-root')!.facts['reason'])).toBe('Define the durable retry queue schema.');
    expect(unwrapFact(byId.get('work:bd/demo-blocked-by-dep')!.facts['state'])).toBe('blocked');
    expect(unwrapFact(byId.get('work:bd/demo-leaf')!.facts['state'])).toBe('blocked');
    expect(unwrapFact(byId.get('work:bd/demo-epic')!.facts['state'])).toBe('planned');
    expect(unwrapFact(byId.get('work:bd/demo-ready')!.facts['state'])).toBe('ready');
    expect(unwrapFact(byId.get('work:bd/demo-waits')!.facts['state'])).toBe('planned');
    expect(unwrapFact(byId.get('work:bd/demo-waits')!.facts['waitsOn'])).toBe('owner-decision');
    expect(unwrapFact(byId.get('work:bd/demo-review')!.facts['state'])).toBe('review');
    expect(unwrapFact(byId.get('work:bd/demo-proposed')!.facts['state'])).toBe('proposed');
    expect(unwrapFact(byId.get('work:bd/demo-deferred')!.facts['state'])).toBe('deferred');
    expect(unwrapFact(byId.get('work:bd/demo-closed-recent')!.facts['state'])).toBe('closed');
    expect(unwrapFact(byId.get('work:bd/demo%20space%231')!.facts['state'])).toBe('blocked');

    // Every entity keeps cost and verified honestly as unknown.
    for (const entity of record.entities) {
      expect(unwrapFact(entity.facts['cost'])).toBe('unknown');
      expect(unwrapFact(entity.facts['verified'])).toBe('unknown');
      expect(unwrapFact(entity.facts['inRevision'])).toBe('unknown'); // plain folder mode
    }

    // Recorded-only `requires`: ONLY the two explicit `blocks` edges exist (parent-child & discovered-from ignored).
    expect(record.links).toEqual([
      {
        from: 'work:bd/demo-blocked-by-dep',
        relation: 'requires',
        to: 'work:bd/demo-root',
        label: 'observed',
        sources: ['beads#demo-blocked-by-dep'],
      },
      {
        from: 'work:bd/demo-leaf',
        relation: 'requires',
        to: 'work:bd/demo-blocked-by-dep',
        label: 'observed',
        sources: ['beads#demo-leaf'],
      },
    ]);

    // Headline names the top bottleneck (demo-root clears 2 open dependents).
    expect(record.headline.label).toBe('observed');
    expect(record.headline.text).toContain('work:bd/demo-root');
    expect(record.headline.text).toContain('clearing 2 open dependent(s)');

    // Always includes explicit unknowns for cost and goal verification.
    expect(record.unknowns.some((u) => u.question.toLowerCase().includes('cost'))).toBe(true);
    expect(record.unknowns.some((u) => u.question.toLowerCase().includes('goal'))).toBe(true);
  });

  it('withholds credential-bearing fixture paths without opening them and reports unreadable JSON honestly', async () => {
    const scratch = makeTempDir('syzygy-traj-cred-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir);

    const secretPath = path.join(scratch, 'secrets.json');
    writeFileAtomic(secretPath, '[{"id":"SHOULD_NOT_BE_READ","title":"SECRET_LEAK"}]\n');
    const badJsonPath = path.join(scratch, 'broken.json');
    writeFileAtomic(badJsonPath, '{not valid json');

    const res = await recordTrajectory(projectDir, outDir, {
      beadsFile: secretPath,
      ghIssuesFile: badJsonPath,
      noLiveTrackers: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(JSON.stringify(res.record)).not.toContain('SECRET_LEAK');
    const beadsSrc = res.record.sources.find((s) => s.id === 'beads');
    const ghSrc = res.record.sources.find((s) => s.id === 'gh-issues');
    expect(beadsSrc?.status).toBe('withheld');
    expect(ghSrc?.status).toBe('unreadable');
    expect(res.record.coverage.total).toBeNull();
    expect(res.record.headline.label).toBe('unknown');
  });
});

describe('recordTrajectory — GitHub Issues & PRs importer', () => {
  it('maps draft/review/merged PR states, explicit Blocked by #N requires, and 5000-row partial limit -> total null', async () => {
    const scratch = makeTempDir('syzygy-traj-gh-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'gh-demo', '2026-12-26T12:00:00Z');

    const issuesPath = path.join(scratch, 'issues.json');
    const prsPath = path.join(scratch, 'prs.json');

    writeJsonAtomic(issuesPath, [
      {
        number: 10,
        title: 'Persist queue state',
        state: 'OPEN',
        labels: [{ name: 'in-progress' }],
        createdAt: '2026-12-10T00:00:00Z',
        updatedAt: '2026-12-24T00:00:00Z',
        body: 'Store retry metadata safely.\n```\nBlocked by #999\n```',
      },
      {
        number: 11,
        title: 'Add replay CLI',
        state: 'OPEN',
        labels: [],
        createdAt: '2026-12-11T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
        body: 'Depends on #10 and requires #12 for review.',
      },
      {
        number: 12,
        title: 'Queue format spec',
        state: 'OPEN',
        labels: ['review'],
        body: 'Specify on-disk format.',
      },
    ]);

    writeJsonAtomic(prsPath, [
      {
        number: 20,
        title: 'Draft: queue persistence',
        state: 'OPEN',
        isDraft: true,
        body: 'WIP implementation.',
      },
      {
        number: 21,
        title: 'Ready PR for replay CLI',
        state: 'OPEN',
        isDraft: false,
        body: 'Blocked by #10.',
      },
      {
        number: 23,
        title: 'Unblocked PR awaiting review',
        state: 'OPEN',
        isDraft: false,
        body: 'Ready for maintainer review.',
      },
      {
        number: 22,
        title: 'Merged initial scaffold',
        state: 'MERGED',
        isDraft: false,
        mergedAt: '2026-12-22T08:00:00Z',
        mergeCommit: { oid: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
        body: 'Initial scaffold merged.',
      },
    ]);

    const res = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      ghPrsFile: prsPath,
      noLiveTrackers: true,
      now: () => '2026-12-26T12:05:00Z',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const byId = new Map(res.record.entities.map((e) => [e.id, e]));
    expect(unwrapFact(byId.get('work:gh/10')!.facts['state'])).toBe('active');
    expect(unwrapFact(byId.get('work:gh/11')!.facts['state'])).toBe('blocked');
    expect(unwrapFact(byId.get('work:gh/12')!.facts['state'])).toBe('review');
    expect(unwrapFact(byId.get('work:gh/pr-20')!.facts['state'])).toBe('active');
    // Unified blocked rule: PR #21 has an open `requires` prerequisite (#10) so state is 'blocked' (raw trackerState preserved)!
    expect(unwrapFact(byId.get('work:gh/pr-21')!.facts['state'])).toBe('blocked');
    expect(unwrapFact(byId.get('work:gh/pr-23')!.facts['state'])).toBe('review');
    expect(unwrapFact(byId.get('work:gh/pr-22')!.facts['state'])).toBe('closed');
    expect(res.record.coverage.total).toBe(7);

    expect(res.record.links).toEqual([
      { from: 'work:gh/11', relation: 'requires', to: 'work:gh/10', label: 'observed', sources: ['gh-issues#11'] },
      { from: 'work:gh/11', relation: 'requires', to: 'work:gh/12', label: 'observed', sources: ['gh-issues#11'] },
      { from: 'work:gh/pr-21', relation: 'requires', to: 'work:gh/10', label: 'observed', sources: ['gh-prs#21'] },
    ]);

    // 5000-row partial cap test: source becomes 'partial' and coverage.total becomes null!
    const hugeIssues = Array.from({ length: 5000 }, (_, i) => ({
      number: i + 1,
      title: `Issue ${i + 1}`,
      state: i < 2 ? 'OPEN' : 'CLOSED',
      closedAt: i < 2 ? null : '2026-01-01T00:00:00Z',
    }));
    const hugePath = path.join(scratch, 'issues-5000.json');
    writeJsonAtomic(hugePath, hugeIssues);

    const partialRes = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: hugePath,
      noLiveTrackers: true,
    });
    expect(partialRes.ok).toBe(true);
    if (!partialRes.ok) return;
    const ghIssuesSrc = partialRes.record.sources.find((s) => s.id === 'gh-issues');
    expect(ghIssuesSrc?.status).toBe('partial');
    expect(ghIssuesSrc?.reason).toContain('5000');
    expect(partialRes.record.coverage.total).toBeNull();
    expect(partialRes.record.coverage.shown).toBe(2);
  });
});

describe('linkTrajectory — active-goal serves, part touches, and zero inferred links on closed items', () => {
  it('links observed/inferred serves and touches, skips non-active goals, enforces closed observed-only invariant, and is idempotent', async () => {
    const scratch = makeTempDir('syzygy-traj-link-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir);

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver messages reliably.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }, { id: 'spec-q', locator: 'openspec/specs/retry-queue/spec.md', status: 'read' }],
      coverage: { shown: 5, total: 5, rule: 'all declared goals' },
      entities: [
        { id: 'goal:purpose', title: 'Reliable local message relay', label: 'observed', sources: ['vision'], facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver messages.', problem: 'Drops on restart.' } },
        { id: 'goal:retry-queue', title: 'Persistent retry queue', label: 'observed', sources: ['spec-q'], facts: { kind: 'capability', standing: 'adopted', statement: 'Persist retries on disk.' } },
        { id: 'goal:vis-2', title: 'VIS-2 Honest unknown rendering', label: 'observed', sources: ['vision'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' } },
        { id: 'goal:no-cloud-relay', title: 'No cloud relay', label: 'observed', sources: ['vision'], facts: { kind: 'limit', standing: 'adopted', statement: 'Stay strictly local.' } },
        { id: 'goal:legacy-v1', title: 'Legacy v1 broker', label: 'observed', sources: ['vision'], facts: { kind: 'capability', standing: 'retired', statement: 'Retired broker.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Met?', reason: 'Needs evidence.' }],
    };

    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Two packages.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'folder listing', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all parts' },
      entities: [
        { id: 'part:packages/queue', title: 'Queue package', label: 'observed', sources: ['tree'], facts: { kind: 'package' } },
        { id: 'part:apps/cli', title: 'CLI app', label: 'observed', sources: ['tree'], facts: { kind: 'app' } },
      ],
      links: [
        { from: 'part:packages/queue', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
      ],
      disagreements: [],
      unknowns: [],
    };

    const trajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Work in progress.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 5, total: 5, rule: 'all' },
      entities: [
        {
          id: 'work:bd/open-explicit',
          title: 'Enforce VIS-2 unknown badges in apps/cli',
          label: 'observed',
          sources: ['beads#open-explicit'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Cite goal:vis-2 explicitly.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/open-inferred-tokens',
          title: 'Harden persistent retry queue durability',
          label: 'observed',
          sources: ['beads#open-inferred-tokens'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Prevent lost queue entries.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/open-part-bridge',
          title: 'Refactor packages/queue internals',
          label: 'observed',
          sources: ['beads#open-part-bridge'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Clean up storage lock handling.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/closed-explicit-and-noisy',
          title: 'Finished persistent retry queue work in packages/queue (VIS-2)',
          label: 'observed',
          sources: ['beads#closed-explicit-and-noisy'],
          facts: { state: 'closed', trackerState: 'closed', reason: 'Mentions packages/queue and persistent retry queue and VIS-2 and goal:no-cloud-relay and goal:legacy-v1.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: '2026-12-24T00:00:00Z', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/open-non-active-cites',
          title: 'Review goal:purpose, goal:no-cloud-relay, and goal:legacy-v1',
          label: 'observed',
          sources: ['beads#open-non-active-cites'],
          facts: { state: 'ready', trackerState: 'open', reason: 'No active goals cited here.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        { from: 'work:bd/open-inferred-tokens', relation: 'requires', to: 'work:bd/open-explicit', label: 'observed', sources: ['beads#open-inferred-tokens'] },
        // Stale prior serves link that must be replaced idempotently
        { from: 'work:bd/open-non-active-cites', relation: 'serves', to: 'goal:vis-2', label: 'inferred', sources: ['beads#open-non-active-cites'], why: 'Stale link to replace.' },
      ],
      disagreements: [],
      unknowns: [],
    };

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    const linked1 = await linkTrajectory(projectDir, outDir);
    expect(linked1.ok).toBe(true);
    if (!linked1.ok) return;

    // Preserves internal requires link.
    expect(linked1.preservedRequires).toBe(1);
    expect(linked1.record.links.some((l) => l.relation === 'requires' && l.from === 'work:bd/open-inferred-tokens')).toBe(true);

    // Explicit observed serves on open-explicit -> goal:vis-2 AND inferred touches -> part:apps/cli.
    expect(linked1.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/open-explicit', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );
    expect(linked1.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/open-explicit', relation: 'touches', to: 'part:apps/cli', label: 'inferred' }),
    );

    // Weak 2-word overlap and single-goal Orrery bridge heuristics are removed: ZERO false `serves` links!
    expect(
      linked1.record.links.some((l) => l.from === 'work:bd/open-inferred-tokens' && l.relation === 'serves'),
    ).toBe(false);
    expect(
      linked1.record.links.some((l) => l.from === 'work:bd/open-part-bridge' && l.relation === 'serves'),
    ).toBe(false);
    // open-part-bridge still receives its explicit path-mention `touches` link to part:packages/queue.
    expect(linked1.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/open-part-bridge', relation: 'touches', to: 'part:packages/queue', label: 'inferred' }),
    );

    // Closed item gets ONLY observed serves (VIS-2) and ZERO inferred serves or inferred touches!
    const closedLinks = linked1.record.links.filter((l) => l.from === 'work:bd/closed-explicit-and-noisy');
    expect(closedLinks.every((l) => l.label === 'observed')).toBe(true);
    expect(closedLinks).toContainEqual(
      expect.objectContaining({ from: 'work:bd/closed-explicit-and-noisy', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );
    expect(closedLinks.some((l) => l.relation === 'touches')).toBe(false);

    // Non-active goals (purpose, limit, retired) are NEVER targeted by `serves`.
    const servedTargets = new Set(linked1.record.links.filter((l) => l.relation === 'serves').map((l) => l.to));
    expect(servedTargets.has('goal:purpose')).toBe(false);
    expect(servedTargets.has('goal:no-cloud-relay')).toBe(false);
    expect(servedTargets.has('goal:legacy-v1')).toBe(false);
    // Stale link on open-non-active-cites was replaced (removed).
    expect(linked1.record.links.some((l) => l.from === 'work:bd/open-non-active-cites')).toBe(false);

    // Re-running linkTrajectory produces identical links (idempotent).
    const linked2 = await linkTrajectory(projectDir, outDir);
    expect(linked2.ok).toBe(true);
    if (!linked2.ok) return;
    expect(linked2.record.links).toEqual(linked1.record.links);
  });
});

describe('renderTrajectoryPage — sections, cycle-safe SVG, closed rules, escaping, folding, and checkSite 7/7', () => {
  it('renders destinations, cycle-safe SVG + table, never labels closed done/complete/verified, escapes HTML, folds >10 links, and passes checkSite 7/7', () => {
    const scratch = makeTempDir('syzygy-traj-page-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    const capture = initFolderCapture(projectDir, outDir, 'escape<demo>');

    const goals = [
      { id: 'goal:purpose', title: 'Local demo', label: 'observed', sources: ['readme'], facts: { kind: 'purpose', standing: 'adopted', statement: 'Local demo purpose.', problem: 'Manual checks.' } },
      { id: 'goal:empty-active', title: 'Zero-work active goal', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Remains visible when empty.' } },
      ...Array.from({ length: 11 }, (_, i) => ({
        id: `goal:cap-${i + 1}`,
        title: `Capability ${i + 1}`,
        label: 'observed',
        sources: ['readme'],
        facts: { kind: 'capability', standing: 'adopted', statement: `Capability ${i + 1} statement.` },
      })),
    ];

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Local demo purpose.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }],
      coverage: { shown: goals.length, total: goals.length, rule: 'all' },
      entities: goals,
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Met?', reason: 'Needs evidence.' }],
    };

    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One app.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:apps/demo', title: 'Demo App', label: 'observed', sources: ['tree'], facts: { kind: 'app' } }],
      links: [{ from: 'part:apps/demo', relation: 'realizes', to: 'goal:cap-1', label: 'observed', sources: ['tree'] }],
      disagreements: [],
      unknowns: [],
    };

    const trajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Cycle-safe bottleneck test.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 6, total: 6, rule: 'all' },
      entities: [
        {
          id: 'work:bd/b-top',
          title: 'Foundational <script>alert(1)</script> fix',
          label: 'observed',
          sources: ['beads#b-top'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Unblocks cycle & leaf.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/b-cyc-a',
          title: 'Cycle node A',
          label: 'observed',
          sources: ['beads#b-cyc-a'],
          facts: { state: 'blocked', trackerState: 'open', reason: 'Waits on B and top.', waitsOn: 'unknown', opened: '2026-12-02', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/b-cyc-b',
          title: 'Cycle node B',
          label: 'observed',
          sources: ['beads#b-cyc-b'],
          facts: { state: 'blocked', trackerState: 'open', reason: 'Waits on A.', waitsOn: 'unknown', opened: '2026-12-03', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/b-unlinked',
          title: 'Open chore serving no goal',
          label: 'observed',
          sources: ['beads#b-unlinked'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Housekeeping.', waitsOn: 'unknown', opened: '2026-12-04', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/b-deferred',
          title: 'Deferred idea',
          label: 'observed',
          sources: ['beads#b-deferred'],
          facts: { state: 'deferred', trackerState: 'deferred', reason: 'Parked.', waitsOn: 'unknown', opened: '2026-12-05', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/b-closed',
          title: 'Recently merged item',
          label: 'observed',
          sources: ['beads#b-closed'],
          facts: { state: 'closed', trackerState: 'done', reason: 'Closed in tracker.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-20', closed: '2026-12-20', inRevision: 'yes', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        // Cycle between b-cyc-a <-> b-cyc-b, plus both depend on b-top -> b-top clears 2!
        { from: 'work:bd/b-cyc-a', relation: 'requires', to: 'work:bd/b-top', label: 'observed', sources: ['beads#b-cyc-a'] },
        { from: 'work:bd/b-cyc-a', relation: 'requires', to: 'work:bd/b-cyc-b', label: 'observed', sources: ['beads#b-cyc-a'] },
        { from: 'work:bd/b-cyc-b', relation: 'requires', to: 'work:bd/b-cyc-a', label: 'observed', sources: ['beads#b-cyc-b'] },
        // 11 serves links on b-top so its Serves list folds in <details class="folded-links">!
        ...Array.from({ length: 11 }, (_, i) => ({
          from: 'work:bd/b-top',
          relation: 'serves',
          to: `goal:cap-${i + 1}`,
          label: 'observed' as const,
          sources: ['beads#b-top'],
        })),
        { from: 'work:bd/b-top', relation: 'touches', to: 'part:apps/demo', label: 'observed', sources: ['beads#b-top'] },
        { from: 'work:bd/b-closed', relation: 'serves', to: 'goal:cap-1', label: 'observed', sources: ['beads#b-closed'] },
      ],
      disagreements: [],
      unknowns: [{ question: 'What did this work cost?', reason: 'No usage records.' }],
    };

    // Cycle-safe metrics never loop infinitely and pick b-top (clears 2, unblocked).
    const metrics = computeOpenDependencyMetrics(trajectory.entities, trajectory.links);
    expect(metrics.clearsCount.get('work:bd/b-top')).toBe(2);
    expect(metrics.clearsCount.get('work:bd/b-cyc-a')).toBe(1);
    expect(metrics.clearsCount.get('work:bd/b-cyc-b')).toBe(1);
    expect(metrics.topBottleneckId).toBe('work:bd/b-top');

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);
    writeOrrerySurfaceAndPage(outDir, capture, orrery, trajectory);

    const polPage = renderPolarisPage(outDir);
    expect(polPage.ok).toBe(true);
    const trajPage = renderTrajectoryPage(outDir);
    expect(trajPage.ok).toBe(true);
    if (!trajPage.ok) return;
    expect(trajPage.openRendered).toBe(4);
    expect(trajPage.deferredRendered).toBe(1);
    expect(trajPage.closedRendered).toBe(1);
    expect(trajPage.topBottleneckId).toBe('work:bd/b-top');

    const html = fs.readFileSync(trajPage.pagePath, 'utf8');
    // Hostile script tag escaped
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // Empty active goal stays visible in destinations
    expect(html).toContain('Zero-work active goal');
    expect(html).toContain('No open work serving this goal.');

    // Inline SVG has role="img", <title>, <desc>, BOTTLENECK, BLOCKED, and ZERO id="work:..." inside <svg>
    const svgMatch = /<svg\b[\s\S]*?<\/svg>/u.exec(html);
    expect(svgMatch).not.toBeNull();
    expect(svgMatch![0]).toContain('role="img"');
    expect(svgMatch![0]).toContain('<title');
    expect(svgMatch![0]).toContain('<desc');
    expect(svgMatch![0]).toContain('BOTTLENECK');
    expect(svgMatch![0]).toContain('BLOCKED');
    expect(svgMatch![0]).not.toMatch(/\bid="(?:work|goal|part):/u);

    // Folded link list for 11 serves links
    expect(html).toContain('<details class="folded-links">');
    expect(html).toContain('Show all 11 served goals');

    // Closed table has exactly 1 <tr> for b-closed and NEVER uses "done", "complete", or "verified" as status label
    const closedTableMatch = /<table data-trajectory-table="closed-work">[\s\S]*?<\/table>/u.exec(html);
    expect(closedTableMatch).not.toBeNull();
    const closedTbody = /<tbody>([\s\S]*?)<\/tbody>/u.exec(closedTableMatch![0])![1]!;
    expect([...closedTbody.matchAll(/<tr\b/gu)]).toHaveLength(1);
    expect(closedTbody).toContain('id="work:bd/b-closed"');
    expect(closedTbody.toLowerCase()).not.toMatch(/\b(?:done|complete|completed|verified)\b/u);

    // Join + Check 7/7 pass!
    const joined = joinSite(outDir);
    expect(joined.ok).toBe(true);
    const checked = checkSite(outDir);
    expect(checked.passed).toBe(true);
    expect(checked.checks.every((c) => c.passed && c.checked > 0)).toBe(true);
  });

  it('shows unknown instead of 0 when sibling Polaris or Orrery records have 0 read sources', () => {
    const scratch = makeTempDir('syzygy-traj-0read-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Unknown purpose.', label: 'unknown', reason: 'No files read.' },
      sources: [{ id: 'readme', locator: 'README.md', status: 'absent', reason: 'Missing.' }],
      coverage: { shown: 0, total: null, rule: 'none' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [],
    });
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Unknown parts.', label: 'unknown', reason: 'No files read.' },
      sources: [{ id: 'tree', locator: 'tree', status: 'absent', reason: 'Missing.' }],
      coverage: { shown: 0, total: null, rule: 'none' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [],
    });
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 open item.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'work:bd/solo',
          title: 'Solo task',
          label: 'observed',
          sources: ['beads#solo'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Do solo task.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    expect(html).toContain('Polaris had no read or partial sources');
    expect(html).toContain('Orrery had no read or partial sources');
  });
});

describe('exportTrajectoryV02 — bounded profile-0.2 atlas snapshot', () => {
  it('enforces <=100 WorkItems and <=900 triples with Partial coverage, clean IRIs, literal escaping, and deterministic digest', () => {
    const scratch = makeTempDir('syzygy-traj-v02-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    const toDir1 = path.join(scratch, 'v02-a');
    const toDir2 = path.join(scratch, 'v02-b');
    initFolderCapture(projectDir, outDir, 'My Project % 2026!');

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        { id: 'goal:reliable-queue', title: 'Reliable "quoted" \\ queue\nmultiline', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Reliable queue.' } },
        { id: 'goal:no-cloud', title: 'No cloud', label: 'observed', sources: ['readme'], facts: { kind: 'limit', standing: 'adopted', statement: 'Limit.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    // 120 work items with a bottleneck item cleared by many blocked items + secret-like title test.
    const entities = [
      {
        id: 'work:bd/bottleneck%201',
        title: 'Critical "bottleneck" \\ fix\twith\ncontrols',
        label: 'observed',
        sources: ['beads#bottleneck'],
        facts: { state: 'active', trackerState: 'in_progress', reason: 'Unblocks many.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-25', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
      },
      {
        id: 'work:bd/secret-title',
        title: 'Rotate token ghp_1234567890abcdef1234567890abcdef1234',
        label: 'observed',
        sources: ['beads#secret-title'],
        facts: { state: 'blocked', trackerState: 'blocked', reason: 'Sensitive.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-25', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
      },
      ...Array.from({ length: 118 }, (_, i) => ({
        id: `work:bd/item-${String(i + 1).padStart(3, '0')}`,
        title: `Task ${i + 1}`,
        label: 'observed',
        sources: [`beads#item-${i + 1}`],
        facts: { state: i < 40 ? 'blocked' : 'closed', trackerState: i < 40 ? 'open' : 'closed', reason: 'Work.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-25', closed: '2026-12-24', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
      })),
    ];
    const links = [
      ...Array.from({ length: 40 }, (_, i) => ({
        from: `work:bd/item-${String(i + 1).padStart(3, '0')}`,
        relation: 'requires',
        to: 'work:bd/bottleneck%201',
        label: 'observed' as const,
        sources: [`beads#item-${i + 1}`],
      })),
      { from: 'work:bd/bottleneck%201', relation: 'serves', to: 'goal:reliable-queue', label: 'observed' as const, sources: ['beads#bottleneck'] },
    ];

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '120 items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 120, total: 120, rule: 'all' },
      entities,
      links,
      disagreements: [],
      unknowns: [],
    });

    const exp1 = exportTrajectoryV02(outDir, toDir1);
    const exp2 = exportTrajectoryV02(outDir, toDir2);
    expect(exp1.ok).toBe(true);
    expect(exp2.ok).toBe(true);
    if (!exp1.ok || !exp2.ok) return;

    expect(exp1.workItems).toBeLessThanOrEqual(100);
    expect(exp1.triples).toBeLessThanOrEqual(900);
    expect(exp1.truncatedItems).toBeGreaterThan(0);
    expect(exp1.coverage).toBe('Partial');
    expect(exp1.outcomes).toBe(1); // limit goal skipped
    expect(exp1.catalogEntry.digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(exp1.catalogEntry.digest).toBe(exp2.catalogEntry.digest);

    const nt = fs.readFileSync(exp1.ntPath, 'utf8');
    expect(nt.length).toBeLessThanOrEqual(500_000);
    // Secret token must NEVER leak into exported N-Triples!
    expect(nt).not.toContain('ghp_1234567890abcdef1234567890abcdef1234');
    // Bottleneck item prioritized into slice & properly escaped on a single line.
    expect(nt).toContain('Critical \\"bottleneck\\" \\\\ fix with controls');
    // Every IRI in every triple line matches allowedIRI (no `%` in IRIs!).
    const allowedIri = /^https?:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~:/#-]*$/u;
    for (const line of nt.trim().split('\n')) {
      for (const m of line.matchAll(/<([^>]+)>/gu)) {
        expect(allowedIri.test(m[1]!)).toBe(true);
      }
    }
  });

  it('handles empty trajectory (Unknown coverage), complete small slice (Complete coverage), and refuses reserved captureIri', () => {
    const scratch = makeTempDir('syzygy-traj-v02-edge-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'empty-demo');

    // Empty trajectory with unknown total -> coverage: 'Unknown', 0 items, valid empty page rendering too.
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'No tracker read.', label: 'unknown', reason: 'No tracker.' },
      sources: [{ id: 'beads', locator: 'Beads', status: 'absent', reason: 'Missing.' }],
      coverage: { shown: 0, total: null, rule: 'none' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Cost?', reason: 'None.' }],
    });

    const emptyPage = renderTrajectoryPage(outDir);
    expect(emptyPage.ok).toBe(true);
    const emptyExp = exportTrajectoryV02(outDir, path.join(scratch, 'v02-empty'));
    expect(emptyExp.ok).toBe(true);
    if (emptyExp.ok) {
      expect(emptyExp.workItems).toBe(0);
      expect(emptyExp.coverage).toBe('Unknown');
      expect(emptyExp.triples).toBe(9);
    }

    // Reserved entity namespace captureIri is refused with exitCode 2.
    const badIri = exportTrajectoryV02(outDir, path.join(scratch, 'v02-bad'), {
      captureIri: 'https://ontological.tze.how/entities/syzygy/forged',
    });
    expect(badIri.ok).toBe(false);
    if (!badIri.ok) expect(badIri.exitCode).toBe(2);

    // Complete slice with 1 item and total === shown -> coverage: 'Complete'.
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 open item.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'work:bd/only-1',
          title: 'Single task',
          label: 'observed',
          sources: ['beads#only-1'],
          facts: { state: 'ready', trackerState: 'open', reason: 'One item.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });
    const completeExp = exportTrajectoryV02(outDir, path.join(scratch, 'v02-complete'));
    expect(completeExp.ok).toBe(true);
    if (completeExp.ok) {
      expect(completeExp.coverage).toBe('Complete');
      expect(completeExp.truncatedItems).toBe(0);
    }
  });
});

describe('recordTrajectory & linkTrajectory edge guards', () => {
  it('refuses project path mismatch, drops requires pointing to excluded >30d closed items, and links explicit openspec/specs citations', async () => {
    const scratch = makeTempDir('syzygy-traj-guards-');
    const projectDir = path.join(scratch, 'proj');
    const otherDir = path.join(scratch, 'other');
    const outDir = path.join(scratch, 'site');
    fs.mkdirSync(otherDir, { recursive: true });
    initFolderCapture(projectDir, outDir, 'guard-demo', '2026-12-26T12:00:00Z');

    const mismatch = await recordTrajectory(otherDir, outDir, { noLiveTrackers: true });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.exitCode).toBe(2);

    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'old-dep',
        title: 'Old closed dependency',
        status: 'closed',
        closed_at: '2026-09-01T00:00:00Z',
      },
      {
        id: 'active-spec',
        title: 'Implement openspec/specs/retry-queue validation',
        status: 'open',
        dependencies: [{ issue_id: 'active-spec', depends_on_id: 'old-dep', type: 'blocks' }],
      },
    ]);
    const rec = await recordTrajectory(projectDir, outDir, { beadsFile: beadsPath, noLiveTrackers: true });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    // Dependency on excluded >30d closed item does not produce a dangling link or mark active-spec blocked.
    expect(rec.record.links).toEqual([]);
    expect(unwrapFact(rec.record.entities[0]!.facts['state'])).toBe('ready');

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Queue.', label: 'observed', sources: ['spec-q'] },
      sources: [{ id: 'spec-q', locator: 'openspec/specs/retry-queue/spec.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        { id: 'goal:retry-queue', title: 'Retry Queue', label: 'observed', sources: ['spec-q'], facts: { kind: 'capability', standing: 'adopted', statement: 'Persist retries.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/active-spec', relation: 'serves', to: 'goal:retry-queue', label: 'observed' }),
    );
  });

  it('B2: screens SEC-5 secrets in tracker titles, descriptions, waitsOn, labels, and link rationales without leaking values', async () => {
    const scratch = makeTempDir('syzygy-traj-sec5-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'sec5-demo', '2026-12-26T12:00:00Z');

    const ghToken = 'ghp_1234567890abcdef1234567890abcdef1234';
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'sec-1',
        title: `Rotate leaked token ${ghToken} right away`,
        status: 'in_progress',
        description: `Credential leaked: ${awsKey} in logs.`,
        labels: [`blocked-on:${awsKey}`, 'normal-label'],
      },
      {
        id: 'sec-2',
        title: 'Clean follow-up task',
        status: 'open',
        description: `Waits on: token=${ghToken}`,
        dependencies: [{ issue_id: 'sec-2', depends_on_id: 'sec-1', type: 'blocks' }],
      },
    ]);

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      noLiveTrackers: true,
      now: () => '2026-12-26T12:05:00Z',
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const jsonText = JSON.stringify(rec.record);
    expect(jsonText).not.toContain(ghToken);
    expect(jsonText).not.toContain(awsKey);

    const sec1 = rec.record.entities.find((e) => e.id === 'work:bd/sec-1')!;
    expect(sec1.title).toBe('[Withheld: secret detected in beads#sec-1]');
    expect(sec1.label).toBe('unknown');
    expect(sec1.reason).toContain('SEC-5');
    expect(unwrapFact(sec1.facts['reason'])).toBe('unknown');
    expect(unwrapFact(sec1.facts['waitsOn'])).toBe('unknown');
    expect(sec1.facts['labels']).toEqual(['normal-label']);

    const sec2 = rec.record.entities.find((e) => e.id === 'work:bd/sec-2')!;
    expect(unwrapFact(sec2.facts['waitsOn'])).toBe('unknown');

    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
    );
    expect(rec.record.unknowns.some((u) => u.question.toLowerCase().includes('withheld'))).toBe(true);

    // Also verify rendered HTML leaks zero secret bytes!
    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    expect(html).not.toContain(ghToken);
    expect(html).not.toContain(awsKey);
    expect(html).toContain('[Withheld: secret detected in beads#sec-1]');

    // Also verify linkTrajectory refuses to emit an inferred `why` carrying a secret from a sibling goal title.
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:clean-followup',
          title: `Clean follow-up ${ghToken}`,
          label: 'observed',
          sources: ['readme'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Follow-up.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });
    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(JSON.stringify(linked.record)).not.toContain(ghToken);
    expect(linked.record.links.some((l) => l.from === 'work:bd/sec-2' && l.relation === 'serves')).toBe(false);
  });

  it('B5 + A8: normalizes CLOSED (COMPLETED) status, renders bidirectional Required by links, and discloses >16 SVG truncation', async () => {
    const scratch = makeTempDir('syzygy-traj-b5-a8-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'b5-a8-demo', '2026-12-26T12:00:00Z');

    const issuesPath = path.join(scratch, 'gh-issues.json');
    writeJsonAtomic(issuesPath, [
      {
        number: 1,
        title: 'Closed GitHub issue',
        state: 'CLOSED',
        stateReason: 'COMPLETED',
        closedAt: '2026-12-25T10:00:00Z',
      },
      {
        number: 2,
        title: 'Root prerequisite',
        state: 'OPEN',
        body: 'Blocks 17 downstream issues.',
      },
      ...Array.from({ length: 17 }, (_, i) => ({
        number: i + 3,
        title: `Downstream task ${i + 1}`,
        state: 'OPEN',
        body: 'Blocked by #2',
      })),
    ]);

    const rec = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    // B5: CLOSED (COMPLETED) is normalized so closed table never contains done/complete/completed/verified.
    const closedTable = /<table data-trajectory-table="closed-work">[\s\S]*?<\/table>/u.exec(html)![0];
    const closedTbody = /<tbody>([\s\S]*?)<\/tbody>/u.exec(closedTable)![1]!;
    expect(closedTbody).toContain('id="work:gh/1"');
    expect(closedTbody).toContain('<code>closed (tracker activity state)</code>');
    expect(closedTbody.toLowerCase()).not.toMatch(/\b(?:done|complete|completed|verified)\b/u);

    // A8: Root prerequisite renders incoming Required by links (folded because 17 > 10) AND SVG notes showing 16 of 18!
    expect(html).toContain('<h4>Required by</h4>');
    expect(html).toContain('Show all 17 dependent items');
    expect(html).toContain('showing 16 of 18');
  });

  it('B1 + B6 + A1 + A6: enforces --to containment/symlinks, captureIri <= 420, fail-closed path resolution, Partial coverage, and surrogate-safe slicing', () => {
    const scratch = makeTempDir('syzygy-traj-v02-guards-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'v02-guard-demo');

    // Emoji right across 320-char UTF-16 boundary (319 'a' + 2-unit emoji = 321 code units) + incomplete total coverage.
    const emojiTitle = `${'a'.repeat(319)}🚀 trailing`;
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 shown of unknown total.', label: 'observed', sources: ['beads'] },
      sources: [
        { id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' },
        { id: 'gh-issues', locator: 'gh', status: 'unreadable', reason: 'Unreadable.' },
      ],
      coverage: { shown: 1, total: null, rule: 'partial' },
      entities: [
        {
          id: 'work:bd/emoji-1',
          title: emojiTitle,
          label: 'observed',
          sources: ['beads#emoji-1'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Check surrogate safety.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });

    // B1: --to inside project refused
    const insideProj = exportTrajectoryV02(outDir, path.join(projectDir, 'nested'));
    expect(insideProj.ok).toBe(false);
    if (!insideProj.ok) expect(insideProj.exitCode).toBe(2);

    // B1: --to containing project refused
    const containsProj = exportTrajectoryV02(outDir, scratch);
    expect(containsProj.ok).toBe(false);
    if (!containsProj.ok) expect(containsProj.exitCode).toBe(2);

    // B1: symlink pointing into project refused
    const symToProj = path.join(scratch, 'sym-to-proj');
    fs.symlinkSync(projectDir, symToProj);
    const viaSym = exportTrajectoryV02(outDir, symToProj);
    expect(viaSym.ok).toBe(false);
    if (!viaSym.ok) expect(viaSym.exitCode).toBe(2);

    // B1: regular file as --to refused
    const fileTarget = path.join(scratch, 'regular-file');
    writeFileAtomic(fileTarget, 'not a dir\n');
    const asFile = exportTrajectoryV02(outDir, fileTarget);
    expect(asFile.ok).toBe(false);
    if (!asFile.ok) expect(asFile.exitCode).toBe(2);

    // B1: pre-existing symlink at trajectory-v02.nt refused
    const symNtDir = path.join(scratch, 'sym-nt-dir');
    fs.mkdirSync(symNtDir);
    fs.symlinkSync(fileTarget, path.join(symNtDir, 'trajectory-v02.nt'));
    const symNt = exportTrajectoryV02(outDir, symNtDir);
    expect(symNt.ok).toBe(false);
    if (!symNt.ok) expect(symNt.exitCode).toBe(2);

    // B6: captureIri > 420 chars (e.g. 480) rejected; captureIri === 420 accepted with every IRI <= 500 chars!
    const prefix = 'https://example.invalid/capture/';
    const tooLongIri = `${prefix}${'x'.repeat(480 - prefix.length)}`;
    expect(tooLongIri.length).toBe(480);
    const rejectedLong = exportTrajectoryV02(outDir, path.join(scratch, 'v02-long'), { captureIri: tooLongIri });
    expect(rejectedLong.ok).toBe(false);
    if (!rejectedLong.ok) expect(rejectedLong.exitCode).toBe(2);

    const exact420Iri = `${prefix}${'x'.repeat(420 - prefix.length)}`;
    expect(exact420Iri.length).toBe(420);
    const ok420 = exportTrajectoryV02(outDir, path.join(scratch, 'v02-420'), { captureIri: exact420Iri });
    expect(ok420.ok).toBe(true);
    if (!ok420.ok) return;
    // A6: read source + coverage.total === null -> 'Partial' (not 'Unknown')!
    expect(ok420.coverage).toBe('Partial');
    const nt420 = fs.readFileSync(ok420.ntPath, 'utf8');
    // Every IRI <= 500 chars and no lone surrogate anywhere in NT output!
    for (const line of nt420.trim().split('\n')) {
      for (const m of line.matchAll(/<([^>]+)>/gu)) {
        expect(m[1]!.length).toBeLessThanOrEqual(500);
      }
    }
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(nt420)).toBe(false);

    // A1: symlink loop fails closed in renderTrajectoryPage & exportTrajectoryV02
    const loopA = path.join(scratch, 'loop-a');
    const loopB = path.join(scratch, 'loop-b');
    fs.symlinkSync(loopB, loopA);
    fs.symlinkSync(loopA, loopB);
    expect(renderTrajectoryPage(loopA).ok).toBe(false);
    expect(exportTrajectoryV02(loopA, path.join(scratch, 'v02-loop')).ok).toBe(false);
  });

  it('A3 + A5 + A7: matches sentence-final part paths, ignores technical standards & non-capability bare slugs, and ignores reverse Beads dep records', async () => {
    const scratch = makeTempDir('syzygy-traj-a3-a5-a7-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'a3-a5-a7-demo', '2026-12-26T12:00:00Z');

    // A7: reverse dependency record (issue_id !== rawId) must NOT flip requires direction.
    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'b-base',
        title: 'Ensure strict UTF-8 and SHA-256 checks in packages/core.',
        status: 'open',
        dependencies: [{ issue_id: 'b-child', depends_on_id: 'b-base', type: 'blocks' }],
      },
      {
        id: 'b-child',
        title: 'Mention outcome-slug-only without citing goal ID',
        status: 'open',
        description: 'Touches packages/core.ts directly, not the package directory name alone.',
        dependencies: [{ issue_id: 'b-child', depends_on_id: 'b-base', type: 'blocks' }],
      },
    ]);

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    // ONLY b-child -> b-base exists; reverse entry on b-base was ignored!
    expect(rec.record.links).toEqual([
      { from: 'work:bd/b-child', relation: 'requires', to: 'work:bd/b-base', label: 'observed', sources: ['beads#b-child'] },
    ]);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        { id: 'goal:utf8-policy', title: 'Strict UTF-8 and SHA-256 RFC-8785 handling', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Encoding policy.' } },
        { id: 'goal:outcome-slug-only', title: 'Unrelated outcome title', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Outcome.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    });
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One part.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    });

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    // A3: sentence-final "in packages/core." matches part:packages/core, while "packages/core.ts" does NOT.
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/b-base', relation: 'touches', to: 'part:packages/core', label: 'inferred' }),
    );
    expect(linked.record.links.some((l) => l.from === 'work:bd/b-child' && l.relation === 'touches')).toBe(false);

    // A5: technical standards (UTF-8, SHA-256) do NOT create observed serves; bare outcome slug does NOT create observed serves.
    expect(
      linked.record.links.some((l) => l.from === 'work:bd/b-base' && l.relation === 'serves' && l.label === 'observed'),
    ).toBe(false);
    expect(
      linked.record.links.some(
        (l) => l.from === 'work:bd/b-child' && l.relation === 'serves' && l.to === 'goal:outcome-slug-only' && l.label === 'observed',
      ),
    ).toBe(false);

    // A1: directory passed as --beads-file fails closed as unreadable.
    const dirFixture = await recordTrajectory(projectDir, outDir, {
      beadsFile: scratch,
      noLiveTrackers: true,
    });
    expect(dirFixture.ok).toBe(true);
    if (dirFixture.ok) {
      expect(dirFixture.record.sources.find((s) => s.id === 'beads')?.status).toBe('unreadable');
    }
  });
});

describe('ASR Round 1 Trajectory & v02 regressions', () => {
  it('withholds secrets in rawId, updated_at, title, reason, and JSON parse errors (SEC-5)', async () => {
    const scratch = makeTempDir('syzygy-traj-sec5-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'traj-sec5');

    const secretToken = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: `task-${secretToken}`,
        title: `Rotate ${secretToken} everywhere`,
        status: 'open',
        description: `Leaked in description ${secretToken}`,
        created_at: `2026-12-20T00:00:00Z ${secretToken}`,
        updated_at: `2026-12-25T00:00:00Z ${secretToken}`,
      },
    ]);
    const brokenIssues = path.join(scratch, 'bad-issues.json');
    writeFileAtomic(brokenIssues, `{ invalid ${secretToken} json`);

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      ghIssuesFile: brokenIssues,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rawJson = fs.readFileSync(path.join(outDir, 'data', 'trajectory.json'), 'utf8');
    expect(rawJson).not.toContain(secretToken);
    expect(rawJson).not.toContain('ghp_');
    expect(rec.record.entities[0]!.id).toMatch(/^work:bd\/withheld-[0-9a-f]{8}$/u);
    expect(unwrapFact(rec.record.entities[0]!.facts['opened'])).toBe('unknown');
    expect(unwrapFact(rec.record.entities[0]!.facts['changed'])).toBe('unknown');
    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
    );
  });

  it('handles 130,000 tracker rows without throwing a call-stack RangeError', async () => {
    const scratch = makeTempDir('syzygy-traj-130k-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'traj-130k', '2026-12-26T12:00:00Z');

    const beadsPath = path.join(scratch, 'beads-130k.json');
    const rows = new Array<string>(130_000);
    rows[0] = '{"id":"open-1","title":"Active task","status":"open"}';
    for (let i = 1; i < 130_000; i++) {
      rows[i] = `{"id":"old-${i}","title":"Old ${i}","status":"closed","closed_at":"2025-01-01T00:00:00Z"}`;
    }
    writeFileAtomic(beadsPath, `[${rows.join(',')}]`);

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(rec.record.entities).toHaveLength(1);
    expect(rec.record.entities[0]!.id).toBe('work:bd/open-1');
  });

  it('reports unknown open-work gaps and unknown page headings when only git-log fallback ran (no tracker read)', () => {
    const scratch = makeTempDir('syzygy-traj-gitonly-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'gitonly');

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One goal.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:reliable-queue',
          title: 'Reliable queue',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Persist deliveries.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One part.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'No tracker read; showing 1 recent commit.', label: 'unknown', reason: 'Live trackers disabled.' },
      sources: [
        { id: 'beads', locator: 'Beads', status: 'not-attempted', reason: 'Disabled.' },
        { id: 'git-log', locator: 'git log', status: 'read', readAt: '2026-12-26T12:00:00Z' },
      ],
      coverage: { shown: 1, total: null, rule: 'recent commits only' },
      entities: [
        {
          id: 'work:git/111111111111',
          title: 'Recent commit',
          label: 'observed',
          sources: ['git-log#111111111111'],
          facts: { state: 'closed', trackerState: 'git-commit', reason: 'Commit.', waitsOn: 'unknown', opened: 'unknown', changed: '2026-12-25', closed: '2026-12-25', inRevision: 'yes', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Open work?', reason: 'No tracker was read.' }],
    } satisfies SurfaceRecord);

    expect(renderPolarisPage(outDir).ok).toBe(true);
    const page = renderTrajectoryPage(outDir);
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const html = fs.readFileSync(page.pagePath, 'utf8');
    expect(html).toContain('Open work (<span class="label unknown">unknown</span>)');
    expect(html).not.toContain('Open work (0)');
    expect(html).not.toContain('No open work items exist to plot');

    const joined = joinSite(outDir);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    const gwow = joined.gaps.find((g) => g.key === 'goals-without-open-work')!;
    const owwg = joined.gaps.find((g) => g.key === 'open-work-without-goals')!;
    expect(gwow.count).toBe('unknown');
    expect(gwow.total).toBe(1);
    expect(owwg.count).toBe('unknown');
    expect(owwg.total).toBe('unknown');
  });

  it('classifies malformed tracker rows as partial or unreadable, enforces closed-window bounds, unifies active->blocked, and guards negative serves context', async () => {
    const scratch = makeTempDir('syzygy-traj-honest-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'traj-honest', '2026-12-26T12:00:00Z');

    // Mixed valid + malformed Beads rows -> status: 'partial', coverage.total: null
    const mixedPath = path.join(scratch, 'beads-mixed.json');
    writeJsonAtomic(mixedPath, [
      null,
      { title: 'Missing ID row' },
      {
        id: 'prereq-1',
        title: 'Prerequisite task',
        status: 'open',
      },
      {
        id: 'active-blocked',
        title: 'Do not implement goal:vis-2 yet',
        status: 'in_progress',
        description: 'Unrelated to VIS-2; waiting on prereq-1.',
        dependencies: [{ issue_id: 'active-blocked', depends_on_id: 'prereq-1', type: 'blocks' }],
      },
      {
        id: 'future-closed',
        title: 'Closed with future date',
        status: 'closed',
        closed_at: '2027-02-01T00:00:00Z',
      },
      {
        id: 'undated-closed',
        title: 'Closed without timestamp',
        status: 'closed',
      },
    ]);
    // All-malformed issues file -> status: 'unreadable'
    const allBadPath = path.join(scratch, 'issues-all-bad.json');
    writeJsonAtomic(allBadPath, ['not-an-object', { title: 'no number' }]);

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: mixedPath,
      ghIssuesFile: allBadPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    expect(rec.record.sources.find((s) => s.id === 'beads')?.status).toBe('partial');
    expect(rec.record.sources.find((s) => s.id === 'gh-issues')?.status).toBe('unreadable');
    expect(rec.record.coverage.total).toBeNull();

    // Active (in_progress) item with open prerequisite promoted to blocked while preserving raw trackerState!
    const activeBlocked = rec.record.entities.find((e) => e.id === 'work:bd/active-blocked')!;
    expect(unwrapFact(activeBlocked.facts['state'])).toBe('blocked');
    expect(unwrapFact(activeBlocked.facts['trackerState'])).toBe('in_progress');

    // Future-dated & undated closed items excluded from the window and disclosed in coverage.leftOut!
    expect(rec.record.entities.some((e) => e.id === 'work:bd/future-closed')).toBe(false);
    expect(rec.record.entities.some((e) => e.id === 'work:bd/undated-closed')).toBe(false);
    const leftOutText = JSON.stringify(rec.record.coverage.leftOut ?? []);
    expect(leftOutText).toContain('after capture');
    expect(leftOutText).toContain('undated closed');

    // Negative context "Do not implement goal:vis-2" / "Unrelated to VIS-2" emits 0 `serves`!
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:vis-2',
          title: 'VIS-2 Honest unknown rendering',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.record.links.filter((l) => l.relation === 'serves')).toEqual([]);
  });

  it('selects complete pairs for 17 disjoint blocking pairs, discloses omitted nodes AND edges, renders incoming Required by on closed rows, and uses non-epistemic state styles', () => {
    const scratch = makeTempDir('syzygy-traj-svg-pairs-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'pairs');

    const entities: SurfaceRecord['entities'][number][] = [];
    const links: SurfaceRecord['links'][number][] = [];
    for (let i = 1; i <= 17; i++) {
      const preId = `work:bd/pre-${String(i).padStart(2, '0')}`;
      const depId = `work:bd/dep-${String(i).padStart(2, '0')}`;
      entities.push(
        {
          id: preId,
          title: `Prereq ${i}`,
          label: 'observed',
          sources: [`beads#pre-${i}`],
          facts: { state: 'ready', trackerState: 'open', reason: 'Base.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: depId,
          title: `Dependent ${i}`,
          label: 'observed',
          sources: [`beads#dep-${i}`],
          facts: { state: 'blocked', trackerState: 'open', reason: 'Waits.', waitsOn: preId, opened: '2026-12-01', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      );
      links.push({ from: depId, relation: 'requires', to: preId, label: 'observed', sources: [`beads#dep-${i}`] });
    }
    // Add one closed prerequisite referenced by an open item to test closed-row incoming Required by!
    entities.push(
      {
        id: 'work:bd/closed-base',
        title: 'Closed prerequisite base',
        label: 'observed',
        sources: ['beads#closed-base'],
        facts: { state: 'closed', trackerState: 'closed', reason: 'Landed.', waitsOn: 'unknown', opened: '2026-12-01', changed: '2026-12-24', closed: '2026-12-24', inRevision: 'yes', cost: 'unknown', verified: 'unknown' },
      },
      {
        id: 'work:bd/active-child',
        title: 'Active child of closed base',
        label: 'observed',
        sources: ['beads#active-child'],
        facts: { state: 'active', trackerState: 'in_progress', reason: 'Follow-up.', waitsOn: 'unknown', opened: '2026-12-25', changed: '2026-12-25', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
      },
    );
    links.push({
      from: 'work:bd/active-child',
      relation: 'requires',
      to: 'work:bd/closed-base',
      label: 'observed',
      sources: ['beads#active-child'],
    });

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '35 open, 1 closed.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: entities.length, total: entities.length, rule: 'all' },
      entities,
      links,
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    // SVG draws complete pairs (8 pairs = 16 nodes, 8 visible edges — never 0 edges!)
    const svgMatch = /<svg\b[\s\S]*?<\/svg>/u.exec(html);
    expect(svgMatch).not.toBeNull();
    const edgePaths = svgMatch![0].match(/<path\b/gu) ?? [];
    expect(edgePaths.length).toBeGreaterThanOrEqual(8);
    // Discloses BOTH omitted participating node count AND omitted edge count separately!
    expect(html).toContain('18 node(s) and 9 edge(s) omitted');

    // Closed row renders incoming Required by link AND never prints forbidden done/complete/verified words!
    const closedRowMatch = /<tr id="work:bd\/closed-base"[^>]*>[\s\S]*?<\/tr>/u.exec(html);
    expect(closedRowMatch).not.toBeNull();
    expect(closedRowMatch![0]).toContain('data-link="work:bd/active-child requires work:bd/closed-base"');
    expect(closedRowMatch![0].toLowerCase()).not.toContain('>done<');
    expect(closedRowMatch![0].toLowerCase()).not.toContain('>complete<');

    // Distinct non-epistemic badge styling for active/review!
    expect(html).toContain('.state-active');
    expect(html).toContain('#f1f5f9');
    expect(html).toContain('.state-review');
    expect(html).toContain('#eef2ff');
  });

  it('export-v02 screens secrets spanning the truncation boundary, rejects invalid capturedAt, enforces UTF-8 byte cap <= 500k, and maps observed serves to ContributesTo', () => {
    const scratch = makeTempDir('syzygy-v02-hardening-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'v02-hardening', '2026-12-26T12:00:00Z');

    const boundarySecret = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    // Secret starts at index 350 and crosses the 360-char truncation boundary!
    const longSecretTitle = `${'A'.repeat(350)} ${boundarySecret}`;

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:reliable-queue',
          title: 'Reliable queue',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Persist retries.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'work:bd/boundary-secret',
          title: longSecretTitle,
          label: 'observed',
          sources: ['beads#boundary-secret'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Test.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/unicode-item',
          title: `Unicode ${'🚀'.repeat(40)}`,
          label: 'observed',
          sources: ['beads#unicode-item'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Test.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        { from: 'work:bd/unicode-item', relation: 'serves', to: 'goal:reliable-queue', label: 'observed', sources: ['beads#unicode-item'] },
      ],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const exp = exportTrajectoryV02(outDir, path.join(scratch, 'v02-out'));
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    const nt = fs.readFileSync(exp.ntPath, 'utf8');
    // Pre-truncation screening caught the secret spanning index 350..393 — zero secret fragment leaked!
    expect(nt).not.toContain('ghp_');
    expect(nt).not.toContain('0123456789');
    // UTF-8 byte cap <= 500_000
    expect(Buffer.byteLength(nt, 'utf8')).toBeLessThanOrEqual(500_000);
    // Observed `serves` maps to ContributesTo (never overclaimed RequiredFor)!
    expect(nt).toContain('#ContributesTo>');
    expect(nt).not.toContain('#RequiredFor>');

    // Invalid capturedAt rejected with exitCode 2 (never falls back to 1970-01-01!)
    const badCapOut = makeTempDir('syzygy-v02-badcap-');
    writeJsonAtomic(path.join(badCapOut, 'data', 'capture.json'), {
      contract: 1,
      project: { name: 'bad-cap', path: fs.realpathSync(projectDir), kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: 'not-a-timestamp',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy-test', provider: 'none' },
    });
    writeJsonAtomic(
      path.join(badCapOut, 'data', 'trajectory.json'),
      JSON.parse(fs.readFileSync(path.join(outDir, 'data', 'trajectory.json'), 'utf8')),
    );
    const badExp = exportTrajectoryV02(badCapOut, path.join(scratch, 'v02-badcap-out'));
    expect(badExp.ok).toBe(false);
    if (!badExp.ok) expect(badExp.exitCode).toBe(2);
  });

  it('proves parallel link-stage commutativity: linkOrrery->linkTrajectory produces IDENTICAL links to linkTrajectory->linkOrrery', async () => {
    const scratch = makeTempDir('syzygy-link-commute-');
    const projectDir = path.join(scratch, 'proj');
    const outAB = path.join(scratch, 'site-ab');
    const outBA = path.join(scratch, 'site-ba');
    initFolderCapture(projectDir, outAB, 'commute');
    initFolderCapture(projectDir, outBA, 'commute');

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:retry-queue',
          title: 'Retry queue',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Implement durable retries in packages/queue.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One part.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'part:packages/queue',
          title: 'Queue',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Queue', files: 1, lines: 10, tests: false, lastChanged: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const trajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Two items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'work:bd/w1',
          title: 'Refactor packages/queue internals',
          label: 'observed',
          sources: ['beads#w1'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Clean up queue.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/w2',
          title: 'Implement goal:retry-queue metrics',
          label: 'observed',
          sources: ['beads#w2'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Cite goal:retry-queue.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    for (const dir of [outAB, outBA]) {
      writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), polaris);
      writeJsonAtomic(path.join(dir, 'data', 'orrery.json'), orrery);
      writeJsonAtomic(path.join(dir, 'data', 'trajectory.json'), trajectory);
    }

    // Order A->B: orrery link then trajectory link
    const o1 = await linkOrrery(projectDir, outAB);
    const t1 = await linkTrajectory(projectDir, outAB);
    expect(o1.ok && t1.ok).toBe(true);

    // Order B->A: trajectory link then orrery link
    const t2 = await linkTrajectory(projectDir, outBA);
    const o2 = await linkOrrery(projectDir, outBA);
    expect(t2.ok && o2.ok).toBe(true);
    if (!o1.ok || !t1.ok || !o2.ok || !t2.ok) return;

    expect(o1.record.links).toEqual(o2.record.links);
    expect(t1.record.links).toEqual(t2.record.links);
  });
});

describe('ASR Round 2 Trajectory & v02 regressions — incomplete 0-open headline, duplicate rows, negative requires/serves, undated closures, bounded titles, wrapped 16-node SVG, v02 capture IRI & secret errors', () => {
  it('emits unknown headline (never "0 open items" observed) when tracker coverage is partial or mixed read+unreadable (E7, R2-6)', async () => {
    const scratch = makeTempDir('syzygy-traj-r2-incomplete-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'partial-zero', '2026-12-26T12:00:00Z');

    // Partial malformed beads file with 0 valid open items + unreadable gh-issues file
    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      null,
      { id: 'c1', title: 'Recently closed task', status: 'closed', closed_at: '2026-12-24T00:00:00Z' },
    ]);
    const badIssuesPath = path.join(scratch, 'bad-issues.json');
    writeJsonAtomic(badIssuesPath, { notAnArray: true });

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      ghIssuesFile: badIssuesPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(rec.record.headline.label).toBe('unknown');
    expect(rec.record.headline.text).not.toContain('0 open items');
    expect(rec.record.headline.reason).toContain('Incomplete tracker coverage');
    expect(rec.record.coverage.total).toBeNull();

    // Even when beads is cleanly 'read' with 0 open items, an unreadable gh-issues source MUST keep headline unknown!
    const cleanBeadsPath = path.join(scratch, 'beads-clean.json');
    writeJsonAtomic(cleanBeadsPath, [
      { id: 'c1', title: 'Recently closed task', status: 'closed', closed_at: '2026-12-24T00:00:00Z' },
    ]);
    const mixedRec = await recordTrajectory(projectDir, outDir, {
      beadsFile: cleanBeadsPath,
      ghIssuesFile: badIssuesPath,
      noLiveTrackers: true,
    });
    expect(mixedRec.ok).toBe(true);
    if (!mixedRec.ok) return;
    expect(mixedRec.record.headline.label).toBe('unknown');
    expect(mixedRec.record.coverage.total).toBeNull();
  });

  it('detects conflicting duplicate Beads rows as partial + disagreements with order-independent deterministic resolution, and deduplicates exact duplicates (E8)', async () => {
    const scratch = makeTempDir('syzygy-traj-r2-dups-');
    const projectDir = path.join(scratch, 'proj');
    const outA = path.join(scratch, 'site-a');
    const outB = path.join(scratch, 'site-b');
    initFolderCapture(projectDir, outA, 'dup-demo', '2026-12-26T12:00:00Z');
    initFolderCapture(projectDir, outB, 'dup-demo', '2026-12-26T12:00:00Z');

    const rowClosed = {
      id: 'dup-1',
      title: 'Old closed title',
      status: 'closed',
      closed_at: '2026-12-25T10:00:00Z',
      updated_at: '2026-12-25T10:00:00Z',
    };
    const rowOpen = {
      id: 'dup-1',
      title: 'Current open title',
      status: 'open',
      updated_at: '2026-12-24T10:00:00Z',
    };
    const exactA = { id: 'exact-1', title: 'Exact row', status: 'open', updated_at: '2026-12-24T00:00:00Z' };
    const exactB = { id: 'exact-1', title: 'Exact row', status: 'open', updated_at: '2026-12-24T00:00:00Z' };

    const fileA = path.join(scratch, 'beads-a.json');
    const fileB = path.join(scratch, 'beads-b.json');
    writeJsonAtomic(fileA, [rowClosed, rowOpen, exactA, exactB]);
    writeJsonAtomic(fileB, [rowOpen, rowClosed, exactB, exactA]);

    const recA = await recordTrajectory(projectDir, outA, {
      beadsFile: fileA,
      noLiveTrackers: true,
      now: () => '2026-12-26T12:00:00Z',
    });
    const recB = await recordTrajectory(projectDir, outB, {
      beadsFile: fileB,
      noLiveTrackers: true,
      now: () => '2026-12-26T12:00:00Z',
    });
    expect(recA.ok && recB.ok).toBe(true);
    if (!recA.ok || !recB.ok) return;

    expect(recA.record.sources.find((s) => s.id === 'beads')?.status).toBe('partial');
    expect(recA.record.coverage.total).toBeNull();
    expect(recA.record.disagreements).toHaveLength(1);
    expect(recA.record.disagreements[0]!.text).toContain('work:bd/dup-1');
    expect(recA.record.disagreements[0]!.text).toContain('conflicting states');

    // Deterministic winner prefers non-closed over closed and is completely independent of input row order.
    const dupA = recA.record.entities.find((e) => e.id === 'work:bd/dup-1')!;
    expect(dupA.title).toBe('Current open title');
    expect(unwrapFact(dupA.facts['state'])).toBe('ready');
    expect(recA.record.entities).toEqual(recB.record.entities);
    expect(recA.record.disagreements).toEqual(recB.record.disagreements);
    expect(JSON.stringify(recA.record.coverage.leftOut ?? [])).toContain('exact duplicate');
  });

  it('rejects negated requires/serves clauses, ignores non-goal tokens (GPT-4/COVID-19), excludes undated closures even with fresh updated_at, and bounds 50,000-char titles (E6, E11, E14, R2-7)', async () => {
    const scratch = makeTempDir('syzygy-traj-r2-neg-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'neg-demo', '2026-12-26T12:00:00Z');

    const hugeTitle = `Long title ${'A'.repeat(50_000)}`;
    const issuesPath = path.join(scratch, 'issues.json');
    writeJsonAtomic(issuesPath, [
      {
        number: 1,
        title: hugeTitle,
        state: 'OPEN',
        body: 'This is not blocked by #2. No longer blocked by #3. Does not require #3. goal:alpha is out of scope. This does not serve goal:beta. Supports GPT-4 and COVID-19 metrics.',
      },
      {
        number: 2,
        title: 'Unrelated open issue',
        state: 'OPEN',
        body: 'Independent task.',
      },
      {
        number: 3,
        title: 'Closed undated issue with fresh updatedAt',
        state: 'CLOSED',
        updatedAt: '2026-12-26T11:00:00Z',
        body: 'Closed long ago without closedAt.',
      },
    ]);

    const rec = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    // E6: 50,000-char title bounded to <= 512 chars in trajectory.json
    const issue1 = rec.record.entities.find((e) => e.id === 'work:gh/1')!;
    expect(issue1.title.length).toBeLessThanOrEqual(512);
    expect(issue1.title.endsWith('…')).toBe(true);

    // R2-7: negated requires clauses emit 0 `requires` links
    expect(rec.record.links.filter((l) => l.relation === 'requires')).toEqual([]);

    // E14: undated closed item stays excluded even when updatedAt is fresh!
    expect(rec.record.entities.some((e) => e.id === 'work:gh/3')).toBe(false);
    expect(JSON.stringify(rec.record.coverage.leftOut ?? [])).toContain('Closed with no recorded closure date');

    // Write Polaris goals testing suffix/prefix negation and non-goal tokens (GPT-4 / COVID-19)
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 3, total: 3, rule: 'all' },
      entities: [
        { id: 'goal:alpha', title: 'Alpha goal', label: 'observed', sources: ['vision#L1'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Alpha.' } },
        { id: 'goal:beta', title: 'Beta goal', label: 'observed', sources: ['vision#L2'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Beta.' } },
        { id: 'goal:datasets', title: 'Support GPT-4 and COVID-19 datasets', label: 'observed', sources: ['vision#L3'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Datasets.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.record.links.filter((l) => l.relation === 'serves')).toEqual([]);
  });

  it('wraps 16-item dependency chain to <= 920px readable SVG, uses .figure-svg-empty on empty graphs, fixes 0-open unlinked prose, guards standalone renderTrajectoryPage, and emits distinct v02 capture IRIs across refreshes without leaking secrets (D1, DES-A1, E3, E4, E5, E17)', () => {
    const scratch = makeTempDir('syzygy-traj-r2-svg-v02-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    const REV = 'c'.repeat(40);
    fs.mkdirSync(projectDir, { recursive: true });
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'chain-proj', path: projectDir, kind: 'git' },
      revision: REV,
      uncommitted: 0,
      behindRemote: 0,
      capturedAt: '2026-12-26T12:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    writeJsonAtomic(path.join(outDir, 'data', 'capture.json'), capture);

    // Build a 16-item linear dependency chain work:bd/n-01 <- work:bd/n-02 <- ... <- work:bd/n-16
    const entities: SurfaceRecord['entities'] = Array.from({ length: 16 }, (_, i) => ({
      id: `work:bd/n-${String(i + 1).padStart(2, '0')}`,
      title: `Step ${i + 1} ${'X'.repeat(300)}`,
      label: 'observed',
      sources: [`beads#n-${i + 1}`],
      facts: {
        state: i === 0 ? 'ready' : 'blocked',
        trackerState: 'open',
        reason: `Step ${i + 1}.`,
        waitsOn: 'unknown',
        opened: '2026-12-01',
        changed: '2026-12-25',
        closed: 'unknown',
        inRevision: 'none yet',
        cost: 'unknown',
        verified: 'unknown',
      },
    }));
    const links: SurfaceRecord['links'] = Array.from({ length: 15 }, (_, i) => ({
      from: `work:bd/n-${String(i + 2).padStart(2, '0')}`,
      relation: 'requires',
      to: `work:bd/n-${String(i + 1).padStart(2, '0')}`,
      label: 'observed',
      sources: [`beads#n-${i + 2}`],
    }));

    const chainRecord: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: REV,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '16 open items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 16, total: 16, rule: 'all' },
      entities,
      links,
      disagreements: [],
      unknowns: [{ question: 'Cost?', reason: 'Not read.' }],
    };
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), chainRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    const vbMatch = /<svg[^>]*style="min-width:\s*(\d+)px"[^>]*viewBox="0 0 (\d+) (\d+)"/u.exec(html);
    expect(vbMatch).not.toBeNull();
    const minW = Number.parseInt(vbMatch![1]!, 10);
    const svgW = Number.parseInt(vbMatch![2]!, 10);
    expect(svgW).toBeLessThanOrEqual(920);
    expect(minW).toBeLessThanOrEqual(920);
    // Repeated titles inside link lists bounded to <= 160 chars (not 300-char repeats!)
    expect(html).not.toContain('X'.repeat(200) + '</a>');

    // Empty open-work page uses .figure-svg-empty AND says "No open work items recorded." in unlinked-open section
    const emptyOut = path.join(scratch, 'empty-site');
    writeJsonAtomic(path.join(emptyOut, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(emptyOut, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: REV,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goal.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'goal:g1', title: 'G1', label: 'observed', sources: ['vision#L1'], facts: { kind: 'outcome', standing: 'adopted', statement: 'G1.' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    writeJsonAtomic(path.join(emptyOut, 'data', 'trajectory.json'), {
      ...chainRecord,
      headline: { text: '0 open items.', label: 'observed', sources: ['beads'] },
      coverage: { shown: 0, total: 0, rule: 'all' },
      entities: [],
      links: [],
    });
    const emptyRendered = renderTrajectoryPage(emptyOut);
    expect(emptyRendered.ok).toBe(true);
    if (!emptyRendered.ok) return;
    const emptyHtml = fs.readFileSync(emptyRendered.pagePath, 'utf8');
    expect(emptyHtml).toContain('class="figure-svg-empty"');
    expect(emptyHtml).not.toContain('Every recorded open work item links to at least one active goal.');
    expect(emptyHtml).toContain('No open work items recorded.');

    // E5: standalone renderTrajectoryPage refuses out inside project (exitCode 2)
    const insideOut = path.join(projectDir, 'copied-site');
    writeJsonAtomic(path.join(insideOut, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(insideOut, 'data', 'trajectory.json'), chainRecord);
    const refused = renderTrajectoryPage(insideOut);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.exitCode).toBe(2);

    // E3: standalone renderTrajectoryPage screens secret-contaminated trajectory.json
    const secret = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    const dirtyOut = path.join(scratch, 'dirty-site');
    writeJsonAtomic(path.join(dirtyOut, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(dirtyOut, 'data', 'trajectory.json'), {
      ...chainRecord,
      entities: [{ ...entities[0]!, title: `Leak ${secret}` }],
      links: [],
    });
    const renderedDirty = renderTrajectoryPage(dirtyOut);
    expect(renderedDirty.ok).toBe(true);
    if (!renderedDirty.ok) return;
    const dirtyHtml = fs.readFileSync(renderedDirty.pagePath, 'utf8');
    expect(dirtyHtml).not.toContain(secret);
    expect(dirtyHtml).not.toContain('ghp_');

    // E17: exportTrajectoryV02 yields distinct default capture IRIs across tracker refreshes at same Git rev,
    // while repeated exports of identical input remain byte-identical!
    const v02A1 = path.join(scratch, 'v02-a1');
    const v02A2 = path.join(scratch, 'v02-a2');
    const v02B = path.join(scratch, 'v02-b');
    const expA1 = exportTrajectoryV02(outDir, v02A1);
    const expA2 = exportTrajectoryV02(outDir, v02A2);
    expect(expA1.ok && expA2.ok).toBe(true);
    if (!expA1.ok || !expA2.ok) return;
    expect(expA1.catalogEntry.capture).toBe(expA2.catalogEntry.capture);
    expect(fs.readFileSync(expA1.ntPath, 'utf8')).toBe(fs.readFileSync(expA2.ntPath, 'utf8'));

    // Refresh capture timestamp at the exact same Git revision
    writeJsonAtomic(path.join(outDir, 'data', 'capture.json'), {
      ...capture,
      capturedAt: '2026-12-26T13:30:00Z',
    });
    const expB = exportTrajectoryV02(outDir, v02B);
    expect(expB.ok).toBe(true);
    if (!expB.ok) return;
    expect(expB.catalogEntry.capture).not.toBe(expA1.catalogEntry.capture);

    // E4: secret passed in --capture-iri is rejected WITHOUT echoing the secret!
    const badExp = exportTrajectoryV02(outDir, path.join(scratch, 'v02-bad'), {
      captureIri: `https://example.com/${secret}`,
    });
    expect(badExp.ok).toBe(false);
    if (!badExp.ok) {
      expect(badExp.exitCode).toBe(2);
      expect(badExp.error).not.toContain(secret);
      expect(badExp.error).not.toContain('ghp_');
    }
  });
});

describe('ASR Round 3 Stage 3B-2 Trajectory, SVG cycle gutter, & v02 regressions', () => {
  it('reconciles undated and non-state/non-title duplicate tracker rows deterministically independent of order and emits field-specific disagreements (Codex E7)', async () => {
    const scratch = makeTempDir('syzygy-traj-r3-dups-');
    const projectDir = path.join(scratch, 'proj');
    const outAB = path.join(scratch, 'site-ab');
    const outBA = path.join(scratch, 'site-ba');
    initFolderCapture(projectDir, outAB, 'dup-r3', '2026-12-27T04:00:00Z');
    initFolderCapture(projectDir, outBA, 'dup-r3', '2026-12-27T04:00:00Z');

    // Undated GH issue rows sharing ID, title, and state, differing ONLY in body/Blocked-by dependency!
    // Exercises both `-Infinity - -Infinity === NaN` fix AND complete normalized observation conflict detection!
    const issueRowWithDep = {
      number: 1,
      title: 'Shared issue title',
      state: 'OPEN',
      body: 'Blocked by #2',
      labels: ['alpha'],
    };
    const issueRowWithoutDep = {
      number: 1,
      title: 'Shared issue title',
      state: 'OPEN',
      body: 'No dependencies here.',
      labels: ['beta'],
    };
    const issueTarget = {
      number: 2,
      title: 'Blocker issue',
      state: 'OPEN',
      body: 'Prereq.',
    };

    // Undated GH PR rows sharing ID, title, and state, differing ONLY in mergeCommit!
    const prRowA = {
      number: 5,
      title: 'Merged PR',
      state: 'MERGED',
      mergedAt: '2026-12-26T10:00:00Z',
      mergeCommit: { oid: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    };
    const prRowB = {
      number: 5,
      title: 'Merged PR',
      state: 'MERGED',
      mergedAt: '2026-12-26T10:00:00Z',
      mergeCommit: { oid: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
    };

    // Undated Beads rows sharing ID, title, and state, differing ONLY in close_reason + exact duplicates with swapped label order!
    const bdCloseA = {
      id: 'bd-dup',
      title: 'Closed bead',
      status: 'closed',
      closed_at: '2026-12-26T10:00:00Z',
      close_reason: 'Fixed in commit aaaaaaa1',
    };
    const bdCloseB = {
      id: 'bd-dup',
      title: 'Closed bead',
      status: 'closed',
      closed_at: '2026-12-26T10:00:00Z',
      close_reason: 'Duplicate of other task',
    };
    const bdExact1 = {
      id: 'bd-exact',
      title: 'Truly identical',
      status: 'open',
      labels: ['z-label', 'a-label'],
      description: 'Same description.',
    };
    const bdExact2 = {
      id: 'bd-exact',
      title: 'Truly identical',
      status: 'open',
      labels: ['a-label', 'z-label'],
      description: 'Same description.',
    };

    const issuesAB = path.join(scratch, 'issues-ab.json');
    const issuesBA = path.join(scratch, 'issues-ba.json');
    const prsAB = path.join(scratch, 'prs-ab.json');
    const prsBA = path.join(scratch, 'prs-ba.json');
    const beadsAB = path.join(scratch, 'beads-ab.json');
    const beadsBA = path.join(scratch, 'beads-ba.json');

    writeJsonAtomic(issuesAB, [issueRowWithDep, issueRowWithoutDep, issueTarget]);
    writeJsonAtomic(issuesBA, [issueRowWithoutDep, issueRowWithDep, issueTarget]);
    writeJsonAtomic(prsAB, [prRowA, prRowB]);
    writeJsonAtomic(prsBA, [prRowB, prRowA]);
    writeJsonAtomic(beadsAB, [bdCloseA, bdCloseB, bdExact1, bdExact2]);
    writeJsonAtomic(beadsBA, [bdCloseB, bdCloseA, bdExact2, bdExact1]);

    const recAB = await recordTrajectory(projectDir, outAB, {
      ghIssuesFile: issuesAB,
      ghPrsFile: prsAB,
      beadsFile: beadsAB,
      noLiveTrackers: true,
      now: () => '2026-12-27T04:05:00Z',
    });
    const recBA = await recordTrajectory(projectDir, outBA, {
      ghIssuesFile: issuesBA,
      ghPrsFile: prsBA,
      beadsFile: beadsBA,
      noLiveTrackers: true,
      now: () => '2026-12-27T04:05:00Z',
    });
    expect(recAB.ok && recBA.ok).toBe(true);
    if (!recAB.ok || !recBA.ok) return;

    // Order-independent exact equality across ALL entities, links, disagreements, sources, and headlines!
    expect(recAB.record.entities).toEqual(recBA.record.entities);
    expect(recAB.record.links).toEqual(recBA.record.links);
    expect(recAB.record.disagreements).toEqual(recBA.record.disagreements);
    expect(recAB.record.headline).toEqual(recBA.record.headline);

    // All three trackers marked 'partial' because each had a field-level duplicate conflict!
    expect(recAB.record.sources.find((s) => s.id === 'gh-issues')?.status).toBe('partial');
    expect(recAB.record.sources.find((s) => s.id === 'gh-prs')?.status).toBe('partial');
    expect(recAB.record.sources.find((s) => s.id === 'beads')?.status).toBe('partial');
    expect(recAB.record.coverage.total).toBeNull();
    expect(recAB.record.headline.label).toBe('unknown');

    // Disagreements explicitly name the conflicting fields.
    const issueDis = recAB.record.disagreements.find((d) => d.text.includes('work:gh/1'))!;
    expect(issueDis.text).toContain('dependencies');
    expect(issueDis.text).toContain('labels');
    expect(issueDis.text).toContain('body');

    const prDis = recAB.record.disagreements.find((d) => d.text.includes('work:gh/pr-5'))!;
    expect(prDis.text).toContain('mergeCommit');

    const bdDis = recAB.record.disagreements.find((d) => d.text.includes('work:bd/bd-dup'))!;
    expect(bdDis.text).toContain('closeReason');

    // Truly identical bd-exact rows collapsed cleanly without disagreement!
    expect(recAB.record.disagreements.some((d) => d.text.includes('bd-exact'))).toBe(false);
    expect(JSON.stringify(recAB.record.coverage.leftOut ?? [])).toContain('1 exact duplicate beads row(s)');
  });

  it('matches landing commits in linear time (<100ms on 40k pathological subjects), handles dotted Beads IDs, and rejects false landing & close_reason attributions (Codex E8/E15, Claude R3-1/R3-4)', () => {
    const sha = (hex: string): string => hex.padEnd(40, '0');

    // 1. ReDoS / quadratic regression benchmark: 40,000-char pathological subjects MUST finish in < 100 ms!
    const t0 = performance.now();
    const evilIdx = indexLandingCommitsByNativeId([
      { sha: sha('1111'), shortSha: '111100000000', date: '2026-12-27', subject: '('.repeat(40_000) },
      { sha: sha('2222'), shortSha: '222200000000', date: '2026-12-27', subject: 'fix '.repeat(10_000) },
      { sha: sha('3333'), shortSha: '333300000000', date: '2026-12-27', subject: `${'(a)'.repeat(13_000)}y` },
    ]);
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(100);
    expect(evilIdx.gh.size).toBe(0);
    expect(evilIdx.beads.size).toBe(0);

    // 2. Dotted Beads IDs + narrow explicit positive/negative subject grammar!
    const idx = indexLandingCommitsByNativeId([
      { sha: sha('aa01'), shortSha: 'aa0100000000', date: '2026-12-27', subject: 'Fix syzygy-123.1' },
      { sha: sha('aa02'), shortSha: 'aa0200000000', date: '2026-12-27', subject: 'Harden parser (syzygy-456.2.1)' },
      { sha: sha('aa03'), shortSha: 'aa0300000000', date: '2026-12-27', subject: 'Add cache (#42)' },
      { sha: sha('aa04'), shortSha: 'aa0400000000', date: '2026-12-27', subject: 'Closes: #50, #51 and syzygy-789.3' },
      // All of the following MUST be rejected:
      { sha: sha('bb01'), shortSha: 'bb0100000000', date: '2026-12-27', subject: 'Add cache (see #99)' },
      { sha: sha('bb02'), shortSha: 'bb0200000000', date: '2026-12-27', subject: 'Discuss alternatives (#101)' },
      { sha: sha('bb03'), shortSha: 'bb0300000000', date: '2026-12-27', subject: 'Add failing test (#102)' },
      { sha: sha('bb04'), shortSha: 'bb0400000000', date: '2026-12-27', subject: 'Add a test for #103' },
      { sha: sha('bb05'), shortSha: 'bb0500000000', date: '2026-12-27', subject: 'Do not fix #104' },
      { sha: sha('bb06'), shortSha: 'bb0600000000', date: '2026-12-27', subject: 'Partially fix #105' },
      { sha: sha('bb07'), shortSha: 'bb0700000000', date: '2026-12-27', subject: 'WIP: close #106' },
      { sha: sha('bb08'), shortSha: 'bb0800000000', date: '2026-12-27', subject: 'Attempt to resolve #107' },
      { sha: sha('bb09'), shortSha: 'bb0900000000', date: '2026-12-27', subject: 'Follow-up for #108 (#108)' },
      { sha: sha('bb10'), shortSha: 'bb1000000000', date: '2026-12-27', subject: 'Fix unrelated prose before #109' },
      { sha: sha('bb11'), shortSha: 'bb1100000000', date: '2026-12-27', subject: 'Fix #110.1' },
      { sha: sha('bb12'), shortSha: 'bb1200000000', date: '2026-12-27', subject: 'Revert "Fix syzygy-123.1"' },
      { sha: sha('bb13'), shortSha: 'bb1300000000', date: '2026-12-27', subject: 'Investigate syzygy-999.1 (syzygy-999.1)' },
    ]);

    // Dotted Beads IDs credit ONLY the exact child ID, NEVER the parent prefix!
    expect(idx.beads.get('syzygy-123.1')).toEqual([sha('aa01')]);
    expect(idx.beads.get('syzygy-123')).toBeUndefined();
    expect(idx.beads.get('syzygy-456.2.1')).toEqual([sha('aa02')]);
    expect(idx.beads.get('syzygy-456')).toBeUndefined();
    expect(idx.beads.get('syzygy-456.2')).toBeUndefined();
    expect(idx.beads.get('syzygy-789.3')).toEqual([sha('aa04')]);
    expect(idx.beads.get('syzygy-789')).toBeUndefined();
    expect(idx.beads.get('syzygy-999.1')).toBeUndefined();

    // Positive GH IDs accepted; all negative/test/discuss/ref/loose GH IDs rejected!
    expect(idx.gh.get('42')).toEqual([sha('aa03')]);
    expect(idx.gh.get('50')).toEqual([sha('aa04')]);
    expect(idx.gh.get('51')).toEqual([sha('aa04')]);
    for (const rejectedId of ['99', '101', '102', '103', '104', '105', '106', '107', '108', '109', '110']) {
      expect(idx.gh.get(rejectedId), `GH #${rejectedId} must not match`).toBeUndefined();
    }

    // 3. Close-reason SHA extraction: reject non-landing cues ("Cannot reproduce on commit ...")!
    expect(extractCueShas(['Cannot reproduce on commit abc1234def'])).toEqual([]);
    expect(extractCueShas(["Can't reproduce on commit abc1234def"])).toEqual([]);
    expect(extractCueShas(['Could not reproduce at commit abc1234def'])).toEqual([]);
    expect(extractCueShas(['Duplicate of commit abc1234def'])).toEqual([]);
    expect(extractCueShas(['Broken since commit abc1234def'])).toEqual([]);
    expect(extractCueShas(['See commit abc1234def'])).toEqual([]);
    expect(extractCueShas(['Not fixed in abc1234def'])).toEqual([]);
    expect(extractCueShas(['Reverted commit abc1234def'])).toEqual([]);
    expect(extractCueShas(['Closed: abc1234def'])).toEqual([]);
    expect(extractCueShas(['Landed in abc1234def'])).toEqual(['abc1234def']);
    expect(extractCueShas(['Fixed in commit deadbeef01'])).toEqual(['deadbeef01']);
    expect(extractCueShas(['Merged in 0123456789abcdef'])).toEqual(['0123456789abcdef']);
  });

  it('strips inline code spans & past/illustrative requires, restores positive VIS-2 serves while rejecting negative/illustrative serves on open+closed items, and tightens generic single-word part touches (Codex E9, Claude R3-2)', async () => {
    const scratch = makeTempDir('syzygy-traj-r3-grammar-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'grammar-r3', '2026-12-27T04:00:00Z');

    const issuesPath = path.join(scratch, 'issues.json');
    writeJsonAtomic(issuesPath, [
      {
        number: 1,
        title: 'VIS-2: do not render unknown as zero',
        state: 'OPEN',
        body: 'Example: `Blocked by #2`. Was blocked by #2, now resolved. Blocked by #3 (resolved). e.g. Blocked by #3.',
      },
      {
        number: 2,
        title: 'Implement VIS-2 so pages do not show false zeros',
        state: 'OPEN',
        body: 'Update docs and api core for clarity.',
      },
      {
        number: 3,
        title: 'Structured goal label and path-qualified docs touch',
        state: 'OPEN',
        labels: ['goal:deliver-notifications'],
        body: 'Update docs/guide.md and api/routes.ts.',
      },
      {
        number: 4,
        title: 'Directive serves citation',
        state: 'OPEN',
        body: 'Serves: VIS-2',
      },
      {
        number: 5,
        title: 'Negative and illustrative serves citations (open)',
        state: 'OPEN',
        body: 'Does not implement VIS-2. Violates VIS-2. Cannot serve VIS-2. goal:deliver-notifications has been rejected. Example: goal:deliver-notifications. Example: `goal:deliver-notifications`.',
      },
      {
        number: 6,
        title: 'Negative and illustrative serves citations (closed)',
        state: 'CLOSED',
        closedAt: '2026-12-26T10:00:00Z',
        body: 'Does not implement VIS-2. Violates VIS-2. Cannot serve VIS-2. goal:deliver-notifications has been rejected. Example: goal:deliver-notifications.',
      },
      {
        number: 7,
        title: 'VIS-2: do not render unknown as zero (closed)',
        state: 'CLOSED',
        closedAt: '2026-12-26T10:00:00Z',
        body: 'Implement VIS-2 so pages do not show false zeros.',
      },
    ]);

    const rec = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    // Inline code span `Blocked by #2`, past-tense "Was blocked by #2, now resolved.", "(resolved)", and "e.g." yield ZERO requires!
    expect(rec.record.links.filter((l) => l.relation === 'requires')).toEqual([]);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'goal:vis-2',
          title: 'VIS-2 Honest unknown rendering',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' },
        },
        {
          id: 'goal:deliver-notifications',
          title: 'Deliver notifications',
          label: 'observed',
          sources: ['vision#L2'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Deliver notifications reliably.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Generic single-word parts.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 3, total: 3, rule: 'all' },
      entities: [
        { id: 'part:docs', title: 'Docs', label: 'observed', sources: ['tree'], facts: { kind: 'docs' } },
        { id: 'part:api', title: 'API', label: 'observed', sources: ['tree'], facts: { kind: 'service' } },
        { id: 'part:core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const servesPairs = linked.record.links
      .filter((l) => l.relation === 'serves')
      .map((l) => `${l.from}->${l.to}`);

    // Genuine positive citations MUST link (fixing Claude R3-2 regression!):
    expect(servesPairs).toContain('work:gh/1->goal:vis-2');
    expect(servesPairs).toContain('work:gh/2->goal:vis-2');
    expect(servesPairs).toContain('work:gh/3->goal:deliver-notifications');
    expect(servesPairs).toContain('work:gh/4->goal:vis-2');
    expect(servesPairs).toContain('work:gh/7->goal:vis-2');

    // Negative/illustrative/rejected/code-span citations MUST produce ZERO serves on BOTH open and closed items!
    expect(servesPairs.some((p) => p.startsWith('work:gh/5->'))).toBe(false);
    expect(servesPairs.some((p) => p.startsWith('work:gh/6->'))).toBe(false);

    // Generic single-word parts (`docs`, `api`, `core`) do NOT match casual prose on issue #2,
    // while path-qualified `docs/guide.md` and `api/routes.ts` on issue #3 DO match!
    const touchesPairs = linked.record.links
      .filter((l) => l.relation === 'touches')
      .map((l) => `${l.from}->${l.to}`);
    expect(touchesPairs.some((p) => p.startsWith('work:gh/2->'))).toBe(false);
    expect(touchesPairs).toContain('work:gh/3->part:docs');
    expect(touchesPairs).toContain('work:gh/3->part:api');
  });

  it('emits truthful unknown headline on incomplete tracker coverage even with openCount > 0, bounds 4,096-char tracker IDs to <= 128 chars, and computes dense/long clearsCount quickly (Codex E5/E11/E15)', async () => {
    const scratch = makeTempDir('syzygy-traj-r3-bounds-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'bounds-r3', '2026-12-27T04:00:00Z');

    const longPrefix = 'item-'.repeat(800); // 4,000 chars
    const longIdA = `${longPrefix}alpha`;
    const longIdB = `${longPrefix}beta`;
    const longGhNum = '9'.repeat(4_096);

    const beadsPath = path.join(scratch, 'beads-long.json');
    writeJsonAtomic(beadsPath, [
      { id: longIdA, title: 'Long ID item A', status: 'open' },
      {
        id: longIdB,
        title: 'Long ID item B',
        status: 'open',
        dependencies: [{ issue_id: longIdB, depends_on_id: longIdA, type: 'blocks' }],
      },
    ]);
    const issuesPath = path.join(scratch, 'issues-long.json');
    writeJsonAtomic(issuesPath, [{ number: longGhNum, title: 'Long GH number', state: 'OPEN' }]);
    const brokenPrsPath = path.join(scratch, 'prs-broken.json');
    writeFileAtomic(brokenPrsPath, '{broken json');

    const rec = await recordTrajectory(projectDir, outDir, {
      beadsFile: beadsPath,
      ghIssuesFile: issuesPath,
      ghPrsFile: brokenPrsPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    // Codex E11: openCount === 3 AND gh-prs is unreadable -> headline MUST be unknown with honest count-so-far copy and no misleading `sources`!
    expect(rec.record.coverage.total).toBeNull();
    expect(rec.record.headline.label).toBe('unknown');
    expect(rec.record.headline.sources).toBeUndefined();
    expect(rec.record.headline.text).toBe(
      'Open-work total is unknown (3 open item(s) read so far; gh-prs (unreadable)).',
    );
    expect(rec.record.headline.reason).toContain('gh-prs (unreadable)');

    // Codex E5: All native ID segments bounded to <= 128 chars; colliding prefixes stay distinct via sha256 suffix; dep edge preserved!
    expect(rec.record.entities).toHaveLength(3);
    const bdEntities = rec.record.entities.filter((e) => e.id.startsWith('work:bd/'));
    expect(bdEntities).toHaveLength(2);
    expect(bdEntities[0]!.id).not.toBe(bdEntities[1]!.id);
    for (const entity of rec.record.entities) {
      const seg = entity.id.slice(entity.id.indexOf('/') + 1);
      expect(seg.length).toBeLessThanOrEqual(128);
      for (const src of entity.sources ?? []) {
        expect(src.length).toBeLessThanOrEqual(140);
      }
    }
    expect(rec.record.links).toHaveLength(1);
    expect(rec.record.links[0]!.relation).toBe('requires');

    // Codex E15: 2,000-node dependency chain clearsCount runs fast (< 100 ms) and exact!
    const chainEntities: SurfaceRecord['entities'] = Array.from({ length: 2_000 }, (_, i) => ({
      id: `work:bd/c-${String(i).padStart(4, '0')}`,
      title: `Node ${i}`,
      label: 'observed',
      sources: ['beads'],
      facts: { state: i === 0 ? 'ready' : 'blocked' },
    }));
    const chainLinks: SurfaceRecord['links'] = Array.from({ length: 1_999 }, (_, i) => ({
      from: `work:bd/c-${String(i + 1).padStart(4, '0')}`,
      relation: 'requires',
      to: `work:bd/c-${String(i).padStart(4, '0')}`,
      label: 'observed',
      sources: ['beads'],
    }));
    const t0 = performance.now();
    const chainMetrics = computeOpenDependencyMetrics(chainEntities, chainLinks);
    expect(performance.now() - t0).toBeLessThan(100);
    expect(chainMetrics.clearsCount.get('work:bd/c-0000')).toBe(1_999);
    expect(chainMetrics.clearsCount.get('work:bd/c-1000')).toBe(999);
    expect(chainMetrics.clearsCount.get('work:bd/c-1999')).toBe(0);
    expect(chainMetrics.topBottleneckId).toBe('work:bd/c-0000');
  });

  it('routes 2-node same-column SVG dependency cycle edges through distinct right outer gutters outside opaque node rects (Codex D2)', () => {
    const scratch = makeTempDir('syzygy-traj-r3-svg-cycle-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'cycle-svg', '2026-12-27T04:00:00Z');

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 open items in a mutual cycle.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T04:00:00Z' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'work:bd/cyc-a',
          title: 'Cycle A',
          label: 'observed',
          sources: ['beads#cyc-a'],
          facts: { state: 'blocked', trackerState: 'open', reason: 'Waits on B.', waitsOn: 'unknown', opened: '2026-12-20', changed: '2026-12-26', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/cyc-b',
          title: 'Cycle B',
          label: 'observed',
          sources: ['beads#cyc-b'],
          facts: { state: 'blocked', trackerState: 'open', reason: 'Waits on A.', waitsOn: 'unknown', opened: '2026-12-20', changed: '2026-12-26', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        { from: 'work:bd/cyc-a', relation: 'requires', to: 'work:bd/cyc-b', label: 'observed', sources: ['beads#cyc-a'] },
        { from: 'work:bd/cyc-b', relation: 'requires', to: 'work:bd/cyc-a', label: 'observed', sources: ['beads#cyc-b'] },
      ],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    const svg = /<svg\b[\s\S]*?<\/svg>/u.exec(html)![0];

    const vb = /viewBox="0 0 (\d+) (\d+)"/u.exec(svg)!;
    const svgW = Number.parseInt(vb[1]!, 10);

    // Extract node rects: both are placed in the same column with identical x and width!
    const rects = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/gu)].map((m) => ({
      x: Number.parseInt(m[1]!, 10),
      y: Number.parseInt(m[2]!, 10),
      w: Number.parseInt(m[3]!, 10),
      h: Number.parseInt(m[4]!, 10),
    }));
    expect(rects).toHaveLength(2);
    expect(rects[0]!.x).toBe(rects[1]!.x);
    const boxRight = rects[0]!.x + rects[0]!.w;

    // Extract both cycle edge paths and verify every waypoint stays >= boxRight, uses distinct right gutters (+28/+44), and fits inside viewBox!
    const paths = [...svg.matchAll(/<path data-dep-edge="([^"]+)" d="([^"]+)"/gu)];
    expect(paths).toHaveLength(2);
    const gutterXs: number[] = [];
    for (const p of paths) {
      const d = p[2]!;
      const coords = [...d.matchAll(/[ML]\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/gu)].map((m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
      }));
      expect(coords.length).toBeGreaterThanOrEqual(4);
      for (const pt of coords) {
        expect(pt.x).toBeGreaterThanOrEqual(boxRight);
        expect(pt.x).toBeLessThanOrEqual(svgW);
      }
      gutterXs.push(Math.max(...coords.map((c) => c.x)));
    }
    expect(new Set(gutterXs).size).toBe(2);
    expect(Math.min(...gutterXs)).toBe(boxRight + 28);
    expect(Math.max(...gutterXs)).toBe(boxRight + 44);
  });

  it('changes v02 default capture IRI when tracker coverage shifts between Complete (read) and Partial (partial) while identical exports keep the same IRI and digest (Codex E14)', () => {
    const scratch = makeTempDir('syzygy-traj-r3-v02-cov-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'v02-cov-demo', '2026-12-27T04:00:00Z');

    const baseRecord: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 open item.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T04:00:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'work:bd/only-1',
          title: 'Single task',
          label: 'observed',
          sources: ['beads#only-1'],
          facts: { state: 'ready', trackerState: 'open', reason: 'One item.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'unknown', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), baseRecord);

    const expComplete1 = exportTrajectoryV02(outDir, path.join(scratch, 'v02-c1'));
    const expComplete2 = exportTrajectoryV02(outDir, path.join(scratch, 'v02-c2'));
    expect(expComplete1.ok && expComplete2.ok).toBe(true);
    if (!expComplete1.ok || !expComplete2.ok) return;
    expect(expComplete1.coverage).toBe('Complete');
    expect(expComplete1.catalogEntry.capture).toBe(expComplete2.catalogEntry.capture);
    expect(expComplete1.catalogEntry.digest).toBe(expComplete2.catalogEntry.digest);

    // Flip tracker status from 'read' to 'partial' (with identical entities & capturedAt):
    // default capture IRI and digest MUST change!
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      ...baseRecord,
      headline: { text: 'Open-work total is unknown (1 open item(s) read so far; beads (partial)).', label: 'unknown', reason: 'Incomplete tracker coverage (beads (partial)).' },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'partial', readAt: '2026-12-27T04:00:00Z', reason: 'Skipped malformed row.' }],
      coverage: { shown: 1, total: null, rule: 'all' },
    } satisfies SurfaceRecord);

    const expPartial = exportTrajectoryV02(outDir, path.join(scratch, 'v02-p1'));
    expect(expPartial.ok).toBe(true);
    if (!expPartial.ok) return;
    expect(expPartial.coverage).toBe('Partial');
    expect(expPartial.catalogEntry.capture).not.toBe(expComplete1.catalogEntry.capture);
    expect(expPartial.catalogEntry.digest).not.toBe(expComplete1.catalogEntry.digest);
  });
});

describe('ASR Round 4 -> Round 5 Stage 4B-2 regressions — narrow landing/requires/serves grammar, 64KB O(N) scaling, Beads error vs absence, unresolved requires, dense 16-node cycle SVG, and unaligned Orrery copy', () => {
  it('enforces narrow positive landing commit subject grammar & explicit close_reason SHAs (Codex E8/E13, Claude Blocker #1)', () => {
    const sha = (hex: string): string => hex.padEnd(40, '0');

    const positiveSubjects: readonly {
      readonly subject: string;
      readonly expectedGh?: readonly string[];
      readonly expectedBeads?: readonly string[];
    }[] = [
      { subject: 'Fixes #42', expectedGh: ['42'] },
      { subject: 'Fix syzygy-123.1', expectedBeads: ['syzygy-123.1'] },
      { subject: 'Closes #12', expectedGh: ['12'] },
      { subject: 'feat(core): closes #19', expectedGh: ['19'] },
      { subject: 'Add cache, fixes #21', expectedGh: ['21'] },
      { subject: 'Do not render unknown as zero (#42)', expectedGh: ['42'] },
      { subject: 'Fix regression in parser (#42)', expectedGh: ['42'] },
      { subject: 'fix(parser): fix regression in tokenizer (#43)', expectedGh: ['43'] },
      { subject: 'Harden parser (syzygy-456.2.1)', expectedBeads: ['syzygy-456.2.1'] },
    ];

    for (let i = 0; i < positiveSubjects.length; i += 1) {
      const tc = positiveSubjects[i]!;
      const commitSha = sha(`a${String(i).padStart(3, '0')}`);
      const idx = indexLandingCommitsByNativeId([
        { sha: commitSha, shortSha: commitSha.slice(0, 12), date: '2026-12-27', subject: tc.subject },
      ]);
      for (const ghId of tc.expectedGh ?? []) {
        expect(idx.gh.get(ghId), `Positive subject "${tc.subject}" must match GH #${ghId}`).toEqual([commitSha]);
      }
      for (const bdId of tc.expectedBeads ?? []) {
        expect(idx.beads.get(bdId), `Positive subject "${tc.subject}" must match Beads ${bdId}`).toEqual([commitSha]);
      }
    }

    const negativeSubjects: readonly string[] = [
      'Fix #1?',
      'Should we fix #1?',
      'Fix #1 tomorrow',
      'Fix #1 later',
      'Fix #1 if tests pass',
      'Fix #1 when ready',
      'Fix #1 before release',
      'Plan to fix #42',
      'Unable to fix #42',
      'TODO: fix #42',
      'WIP: close #42',
      'Draft: fix #42',
      'Do not fix #42',
      'Partially fix #42',
      'Attempt to resolve #42',
      'Start work (#42)',
      'Back out fix for cache (#42)',
      'Revert fix for cache (#42)',
      'Regression in parser (#42)',
      'Do not fix cache (#42)',
      'Cannot close cache (#42)',
      'Discuss alternatives (#42)',
      'Document why cache fails (#42)',
      'Note on cache (#42)',
      'Investigate cache (#42)',
      'Unable to reproduce (#42)',
      'Should we add cache (#42)',
      'Can we add cache (#42)',
      'Could add cache (#42)',
      'Do we need cache (#42)',
      'Add failing test (#42)',
      'Add a test (#42)',
      'Test cache (#42)',
      'Partially implement cache (#42)',
      'Attempt cache rewrite (#42)',
    ];

    for (let i = 0; i < negativeSubjects.length; i += 1) {
      const subject = negativeSubjects[i]!;
      const commitSha = sha(`b${String(i).padStart(3, '0')}`);
      const idx = indexLandingCommitsByNativeId([
        { sha: commitSha, shortSha: commitSha.slice(0, 12), date: '2026-12-27', subject },
      ]);
      expect(idx.gh.size, `Negative subject "${subject}" must produce 0 GH matches`).toBe(0);
      expect(idx.beads.size, `Negative subject "${subject}" must produce 0 Beads matches`).toBe(0);
    }

    // Close-reason SHAs: bare `commit <sha>` dropped; non-landing & disqualified phrases rejected!
    const positiveCloseReasons: readonly [string, readonly string[]][] = [
      ['Fixed in commit deadbeef01', ['deadbeef01']],
      ['Landed in abc1234def', ['abc1234def']],
      ['Merged by 0123456789abcdef', ['0123456789abcdef']],
      ['Implemented via commit a1b2c3d4e5', ['a1b2c3d4e5']],
      ['Resolved in feedface01', ['feedface01']],
      ['Completed by commit cafebabe01', ['cafebabe01']],
    ];
    for (const [text, expected] of positiveCloseReasons) {
      expect(extractCueShas([text]), `Positive close_reason "${text}"`).toEqual(expected);
    }

    const negativeCloseReasons: readonly string[] = [
      'Superseded by commit abc1234def',
      'Root cause: commit abc1234def',
      'Partially fixed in commit abc1234def',
      'Obsolete. Verified on commit abc1234def',
      'Cannot reproduce on commit abc1234def',
      'Unable to reproduce in commit abc1234def',
      'Duplicate, closed in commit abc1234def',
      'commit abc1234def',
      'See commit abc1234def',
      'Not fixed in commit abc1234def',
      'Reverted, fixed in commit abc1234def',
      'Reverted in commit abc1234def',
      'Fixed in commit abc1234def?',
      '> Fixed in commit abc1234def',
      '`Fixed in commit abc1234def`',
    ];
    for (const text of negativeCloseReasons) {
      expect(extractCueShas([text]), `Negative close_reason "${text}" must yield []`).toEqual([]);
    }
  });

  it('enforces O(N) clause-classified requires grammar and 64,000-char scaling benchmark (<500ms) on both extractGhRequires and extractCueShas (Codex E9/E13, Claude Blocker #5)', () => {
    // Positive requires
    expect(extractGhRequires('Blocked by #10.')).toEqual([{ kind: 'gh', target: '10' }]);
    expect(extractGhRequires('Depends on #10 and requires #12, #13.')).toEqual([
      { kind: 'gh', target: '10' },
      { kind: 'gh', target: '12' },
      { kind: 'gh', target: '13' },
    ]);
    expect(extractGhRequires('Waiting on #15 before landing.')).toEqual([{ kind: 'gh', target: '15' }]);

    // Negative requires (interrogative, blockquote, past/historical, conditional, illustrative, negated, resolved, code)
    const negativeRequiresBodies: readonly string[] = [
      'Blocked by #2? No.',
      '> Blocked by #2',
      '  > Depends on #2',
      'This used to be blocked by #2.',
      'If this requires #2, ask the maintainer.',
      'Whether this depends on #2 is unclear.',
      'Suppose this requires #2.',
      'Unless blocked by #2, proceed.',
      'Example: Blocked by #2.',
      'e.g. requires #2.',
      'For instance, blocked by #2.',
      'Formerly blocked by #2.',
      'Previously blocked by #2.',
      'Was blocked by #2.',
      'No longer blocked by #2.',
      'Not blocked by #2.',
      'Never requires #2.',
      'Unblocked by #2.',
      'Blocked by #2 (resolved).',
      'Blocked by #2 — cleared.',
      'Blocked by #2 which was fixed.',
      '```\nBlocked by #2\n```',
      'Use `Blocked by #2` in the issue body.',
    ];
    for (const body of negativeRequiresBodies) {
      expect(extractGhRequires(body), `Negative requires "${body}" must yield []`).toEqual([]);
    }

    // 64,000-character scaling benchmark on BOTH extractGhRequires and extractCueShas (must stay well below 500 ms!)
    const bigRequires = 'requires #1 '.repeat(5_400); // 64,800 chars
    expect(bigRequires.length).toBeGreaterThanOrEqual(64_000);
    const tReq0 = performance.now();
    const reqOut = extractGhRequires(bigRequires);
    const reqElapsedMs = performance.now() - tReq0;
    expect(reqOut).toEqual([{ kind: 'gh', target: '1' }]);
    expect(reqElapsedMs).toBeLessThan(500);

    const bigCueShas = 'fixed in deadbeef01 '.repeat(3_250); // 65,000 chars
    expect(bigCueShas.length).toBeGreaterThanOrEqual(64_000);
    const tSha0 = performance.now();
    const shaOut = extractCueShas([bigCueShas]);
    const shaElapsedMs = performance.now() - tSha0;
    expect(shaOut).toEqual(['deadbeef01']);
    expect(shaElapsedMs).toBeLessThan(500);
  });

  it('verifies all positive & negative serves phrases (open & closed), observed vs inferred separation, and blockquote stripping (Codex E10/E13, Claude Blocker #2)', async () => {
    const scratch = makeTempDir('syzygy-traj-r4-serves-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'serves-r4', '2026-12-27T07:00:00Z');

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 5, total: 5, rule: 'all' },
      entities: [
        { id: 'goal:vis-1', title: 'VIS-1 Core vision', label: 'observed', sources: ['vision#L1'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Core vision.' } },
        { id: 'goal:vis-2', title: 'VIS-2 Honest unknown rendering', label: 'observed', sources: ['vision#L2'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' } },
        { id: 'goal:vis-3', title: 'VIS-3 Evidence checks', label: 'observed', sources: ['vision#L3'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Verify claims.' } },
        { id: 'goal:vis-7', title: 'VIS-7 Explicit unknowns', label: 'observed', sources: ['vision#L4'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Disclose unknowns.' } },
        { id: 'goal:deliver-notifications', title: 'Deliver notifications', label: 'observed', sources: ['vision#L5'], facts: { kind: 'capability', standing: 'adopted', statement: 'Deliver notifications.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const makeWork = (id: string, title: string, reason: string, state: 'ready' | 'closed', labels: readonly string[] = []) => ({
      id: `work:bd/${id}`,
      title,
      label: 'observed' as const,
      sources: [`beads#${id}`],
      facts: {
        state,
        trackerState: state === 'closed' ? 'closed' : 'open',
        reason,
        waitsOn: 'unknown',
        opened: '2026-12-20',
        changed: '2026-12-26',
        closed: state === 'closed' ? '2026-12-26' : 'unknown',
        inRevision: 'unknown',
        cost: 'unknown',
        verified: 'unknown',
        ...(labels.length > 0 ? { labels } : {}),
      },
    });

    const negativePhrases: readonly string[] = [
      'Remove VIS-1 from the vision',
      'Bypass VIS-3 checks in the renderer',
      'Blocked by the VIS-2 debate',
      'Does not implement VIS-2',
      'Violates VIS-2',
      'Cannot serve VIS-2',
      'Do we serve goal:deliver-notifications?',
      'This conflicts with goal:deliver-notifications',
      'goal:deliver-notifications was abandoned',
      'goal:deliver-notifications has been rejected',
      'Example: goal:deliver-notifications',
      '> Serves: goal:deliver-notifications',
    ];

    const entities: SurfaceRecord['entities'][number][] = [
      // All 6 positive observed cases
      makeWork('pos-1', 'VIS-2: do not render unknown as zero', 'unknown', 'ready'),
      makeWork('pos-2', 'Implement VIS-2 so pages do not show false zeros', 'unknown', 'ready'),
      makeWork('pos-3', 'Do not render unknown as zero (VIS-7)', 'unknown', 'ready'),
      makeWork('pos-4', 'Fix page that violates VIS-2', 'unknown', 'ready'),
      makeWork('pos-5', 'Notification delivery', 'Serves: goal:deliver-notifications', 'ready'),
      makeWork('pos-6', 'Notification queue work', 'unknown', 'ready', ['goal:deliver-notifications']),
      // Bare declared-ID prose mention: inferred on open, ZERO on closed!
      makeWork('bare-open', 'See VIS-2', 'unknown', 'ready'),
      makeWork('bare-closed', 'See VIS-2', 'unknown', 'closed'),
      // All 12 negative cases on BOTH open and closed work items!
      ...negativePhrases.flatMap((phrase, idx) => [
        makeWork(`neg-open-${idx}`, phrase, 'unknown', 'ready'),
        makeWork(`neg-closed-${idx}`, phrase, 'unknown', 'closed'),
      ]),
    ];

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Test serves grammar.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T07:00:00Z' }],
      coverage: { shown: entities.length, total: entities.length, rule: 'all' },
      entities,
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const serves = linked.record.links.filter((l) => l.relation === 'serves');

    // All 6 positive cases MUST link as observed!
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-1', to: 'goal:vis-2', label: 'observed' }));
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-2', to: 'goal:vis-2', label: 'observed' }));
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-3', to: 'goal:vis-7', label: 'observed' }));
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-4', to: 'goal:vis-2', label: 'observed' }));
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-5', to: 'goal:deliver-notifications', label: 'observed' }));
    expect(serves).toContainEqual(expect.objectContaining({ from: 'work:bd/pos-6', to: 'goal:deliver-notifications', label: 'observed' }));

    // Bare prose mention ("See VIS-2") -> inferred with why on open, ZERO links on closed!
    const bareOpenLink = serves.find((l) => l.from === 'work:bd/bare-open');
    expect(bareOpenLink).toBeDefined();
    expect(bareOpenLink?.to).toBe('goal:vis-2');
    expect(bareOpenLink?.label).toBe('inferred');
    expect(bareOpenLink?.why).toContain('VIS-2');
    expect(serves.some((l) => l.from === 'work:bd/bare-closed')).toBe(false);

    // Every single negative phrase produces ZERO serves on BOTH open and closed work items!
    for (let idx = 0; idx < negativePhrases.length; idx += 1) {
      expect(
        serves.some((l) => l.from === `work:bd/neg-open-${idx}`),
        `Open negative phrase "${negativePhrases[idx]}" must NOT link`,
      ).toBe(false);
      expect(
        serves.some((l) => l.from === `work:bd/neg-closed-${idx}`),
        `Closed negative phrase "${negativePhrases[idx]}" must NOT link`,
      ).toBe(false);
    }
  });

  it('discloses unresolved requires targets in unknowns and distinguishes Beads discovery errors (broken symlink / unreadable dir) from confirmed ENOENT absence', async () => {
    const scratch = makeTempDir('syzygy-traj-r4-unresolved-beads-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'unresolved-demo', '2026-12-27T07:00:00Z');

    // 1. Unresolved `requires` target (#999 not in captured entities) disclosed in `unknowns`!
    const issuesPath = path.join(scratch, 'issues.json');
    writeJsonAtomic(issuesPath, [
      { number: 1, title: 'Wait on missing issue', state: 'OPEN', body: 'Blocked by #999 and depends on #998.' },
      { number: 2, title: 'Normal issue', state: 'OPEN', body: 'No deps.' },
    ]);
    const rec = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      noLiveTrackers: true,
    });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(rec.record.links).toEqual([]);
    const unresolvedUnknown = rec.record.unknowns.find((u) => u.reason.includes('#999') && u.reason.includes('#998'));
    expect(unresolvedUnknown).toBeDefined();
    expect(unresolvedUnknown!.reason).toContain('2 recorded requires target(s)');

    // 2. Clean missing `.beads` -> status: 'absent'
    expect(rec.record.sources.find((s) => s.id === 'beads')?.status).toBe('absent');

    // 3. Broken `.beads` symlink pointing inside project -> status: 'unreadable' (NEVER 'absent'!), even with --no-live-trackers!
    fs.symlinkSync('missing-beads-target', path.join(projectDir, '.beads'));
    const brokenSymRec = await recordTrajectory(projectDir, outDir, {
      ghIssuesFile: issuesPath,
      noLiveTrackers: true,
    });
    expect(brokenSymRec.ok).toBe(true);
    if (!brokenSymRec.ok) return;
    const brokenBeadsSrc = brokenSymRec.record.sources.find((s) => s.id === 'beads');
    expect(brokenBeadsSrc?.status).toBe('unreadable');
    expect(brokenBeadsSrc?.reason).toContain('broken symbolic link');
    expect(brokenSymRec.record.coverage.total).toBeNull();
    expect(brokenSymRec.record.headline.label).toBe('unknown');

    // 4. Unreadable `.beads` directory (0o000) -> status: 'unreadable' (NEVER 'absent'!)
    fs.unlinkSync(path.join(projectDir, '.beads'));
    const beadsDir = path.join(projectDir, '.beads');
    fs.mkdirSync(beadsDir);
    fs.chmodSync(beadsDir, 0o000);
    try {
      const eaccesRec = await recordTrajectory(projectDir, outDir, {
        ghIssuesFile: issuesPath,
        noLiveTrackers: true,
      });
      expect(eaccesRec.ok).toBe(true);
      if (!eaccesRec.ok) return;
      const eaccesBeadsSrc = eaccesRec.record.sources.find((s) => s.id === 'beads');
      expect(eaccesBeadsSrc?.status).toBe('unreadable');
      expect(eaccesRec.record.coverage.total).toBeNull();
      expect(eaccesRec.record.headline.label).toBe('unknown');
    } finally {
      fs.chmodSync(beadsDir, 0o700);
    }
  });

  it('bounds 16-node 240-edge complete cyclic graph SVG viewBox width <= 960 with 48-edge cap disclosure and all 240 edges preserved in the text table (Codex D2)', () => {
    const scratch = makeTempDir('syzygy-traj-r4-clique16-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'clique16', '2026-12-27T07:00:00Z');

    const entities: SurfaceRecord['entities'][number][] = Array.from({ length: 16 }, (_, i) => ({
      id: `work:bd/q-${String(i + 1).padStart(2, '0')}`,
      title: `Clique node ${i + 1}`,
      label: 'observed',
      sources: [`beads#q-${i + 1}`],
      facts: {
        state: 'blocked',
        trackerState: 'open',
        reason: 'Mutual clique.',
        waitsOn: 'unknown',
        opened: '2026-12-20',
        changed: '2026-12-26',
        closed: 'unknown',
        inRevision: 'none yet',
        cost: 'unknown',
        verified: 'unknown',
      },
    }));

    const links: SurfaceRecord['links'][number][] = [];
    for (let i = 0; i < 16; i += 1) {
      for (let j = 0; j < 16; j += 1) {
        if (i === j) continue;
        links.push({
          from: entities[i]!.id,
          relation: 'requires',
          to: entities[j]!.id,
          label: 'observed',
          sources: [`beads#q-${i + 1}`],
        });
      }
    }
    expect(links).toHaveLength(240);

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '16 open items in a complete clique.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T07:00:00Z' }],
      coverage: { shown: 16, total: 16, rule: 'all' },
      entities,
      links,
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    const svg = /<svg\b[\s\S]*?<\/svg>/u.exec(html)![0];
    const vb = /viewBox="0 0 (\d+) (\d+)"/u.exec(svg)!;
    const svgW = Number.parseInt(vb[1]!, 10);
    expect(svgW).toBeLessThanOrEqual(960);

    // Exactly 48 rendered SVG edges + clear visible disclosure in figcaption!
    const depEdgePaths = [...svg.matchAll(/<path data-dep-edge="/gu)];
    expect(depEdgePaths).toHaveLength(48);
    expect(html).toContain('Showing 48 of 240 dependency edges in diagram; complete dependency graph is in the table below.');

    // All 240 prerequisite edges are preserved in the dependency-path text table (16 rows * 15 prereq anchors = 240)!
    const depTable = /<table data-trajectory-table="dependency-path">[\s\S]*?<\/table>/u.exec(html)![0];
    const depRows = [...depTable.matchAll(/<tr>\s*<td>[\s\S]*?<\/tr>/gu)];
    expect(depRows).toHaveLength(16);
    let totalPrereqAnchors = 0;
    for (const row of depRows) {
      const tds = [...row[0].matchAll(/<td>([\s\S]*?)<\/td>/gu)];
      const prereqCell = tds[2]![1]!;
      const anchors = [...prereqCell.matchAll(/<a href="#work:bd\/q-\d+">/gu)];
      expect(anchors).toHaveLength(15);
      totalPrereqAnchors += anchors.length;
    }
    expect(totalPrereqAnchors).toBe(240);
  });

  it('renders unknown disclosure instead of "No part recorded." when Orrery is unaligned or incomplete, while preserving existing touches links (agy R4-ENG-B1)', () => {
    const scratch = makeTempDir('syzygy-traj-r4-unaligned-orrery-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'unaligned-orrery', '2026-12-27T07:00:00Z');

    // Unaligned Orrery (`orrery-snapshot` with `status: 'partial'`)
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: {
        text: 'Snapshot parts from another commit.',
        label: 'unknown',
        reason: 'Orrery snapshot is not aligned with the pinned revision.',
      },
      sources: [
        {
          id: 'orrery-snapshot',
          locator: 'snapshot.json',
          status: 'partial',
          reason: 'Orrery snapshot is not aligned with the pinned revision.',
        },
      ],
      coverage: { shown: 1, total: null, rule: 'snapshot' },
      entities: [
        { id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['orrery-snapshot'], facts: { kind: 'package' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 open items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T07:00:00Z' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'work:bd/with-touch',
          title: 'Item with existing touch',
          label: 'observed',
          sources: ['beads#with-touch'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Touches core.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/no-touch',
          title: 'Item without touch',
          label: 'observed',
          sources: ['beads#no-touch'],
          facts: { state: 'ready', trackerState: 'open', reason: 'General work.', waitsOn: 'unknown', opened: 'unknown', changed: 'unknown', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        { from: 'work:bd/with-touch', relation: 'touches', to: 'part:packages/core', label: 'observed', sources: ['git-log'] },
      ],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    // Never falsely says "No part recorded." when Orrery is unaligned!
    expect(html).not.toContain('No part recorded.');
    // Item without touches renders `<span class="label unknown">unknown</span> — <reason>`!
    const noTouchArticle = /<article class="entity" id="work:bd\/no-touch"[\s\S]*?<\/article>/u.exec(html)![0];
    expect(noTouchArticle).toContain('<span class="label unknown">unknown</span> — Orrery snapshot is not aligned with the pinned revision.');
    // Item with existing touches STILL renders `<li data-link="...">` AND appends unknown disclosure!
    const withTouchArticle = /<article class="entity" id="work:bd\/with-touch"[\s\S]*?<\/article>/u.exec(html)![0];
    expect(withTouchArticle).toContain('data-link="work:bd/with-touch touches part:packages/core"');
    expect(withTouchArticle).toContain('<span class="label unknown">unknown</span> — Orrery snapshot is not aligned with the pinned revision. Part links may be incomplete.');
  });
});

describe('Post-R5 Blocker Repair Worker B regressions — sibling record consumption, target-scoped requires & unresolved readiness, landing/close_reason tightening, 3-rule serves grammar & v02 export, and 12-clique + 2-pair SVG edge coverage', () => {
  it('consumes incomplete Polaris/Orrery state.record directly in linkTrajectory and exportTrajectoryV02, and downgrades touches to unknown ONLY when target part entity itself is unknown (agy R5-ENG-B1, Codex E1/E2)', async () => {
    const scratch = makeTempDir('syzygy-traj-r5-sibling-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'r5-sibling', '2026-12-27T08:00:00Z');

    // Incomplete Polaris (README read, VISION unreadable -> goalsState.observed === false, goalsState.record !== null)
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver messages.', label: 'observed', sources: ['readme'] },
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read', sha256: '1'.repeat(64) },
        { id: 'vision', locator: 'VISION.md', status: 'unreadable', reason: 'Invalid UTF-8.' },
      ],
      coverage: { shown: 1, total: null, rule: 'all goals' },
      entities: [
        {
          id: 'goal:vis-2',
          title: 'VIS-2 Honest unknown rendering',
          label: 'observed',
          sources: ['readme#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    // Orrery with one observed part and one record-stage unaligned unknown part (plus partial source so partsState.observed === false!)
    const unalignedReason = 'Snapshot did not establish alignment with pinned revision aaaaaaaaaaaa.';
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 parts.', label: 'unknown', reason: unalignedReason },
      sources: [
        { id: 'folder-tree', locator: projectDir, status: 'read' },
        { id: 'orrery-snapshot', locator: 'snap.json', status: 'partial', reason: unalignedReason, sha256: '2'.repeat(64) },
      ],
      coverage: { shown: 2, total: 2, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/renderer',
          title: 'packages/renderer',
          label: 'observed',
          sources: ['folder-tree'],
          facts: { kind: 'package', role: 'Renderer', files: 2, lines: 80, tests: false, lastChanged: 'unknown' },
        },
        {
          id: 'part:packages/stale-snap',
          title: 'packages/stale-snap',
          label: 'unknown',
          reason: unalignedReason,
          sources: ['orrery-snapshot'],
          facts: { kind: 'package', role: 'Unaligned part', files: 1, lines: 20, tests: false, lastChanged: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 open items.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T08:00:00Z' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'work:bd/w1',
          title: 'Serves: VIS-2 by updating packages/renderer',
          label: 'observed',
          sources: ['beads#w1'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Fix packages/renderer.', waitsOn: 'unknown', opened: '2026-12-25', changed: '2026-12-26', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
        {
          id: 'work:bd/w2',
          title: 'Inspect packages/stale-snap behavior',
          label: 'observed',
          sources: ['beads#w2'],
          facts: { state: 'ready', trackerState: 'open', reason: 'Touches packages/stale-snap.', waitsOn: 'unknown', opened: '2026-12-25', changed: '2026-12-26', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    // 1. Incomplete Polaris STILL yields observed serves link!
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/w1', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );
    // 2. Observed part entity STILL yields inferred touches (NOT dropped by link-stage partial orrery-snapshot)!
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/w1', relation: 'touches', to: 'part:packages/renderer', label: 'inferred' }),
    );
    // 3. Target part entity with label === 'unknown' downgrades open-work touches to label: 'unknown' with alignment reason!
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({
        from: 'work:bd/w2',
        relation: 'touches',
        to: 'part:packages/stale-snap',
        label: 'unknown',
        reason: unalignedReason,
      }),
    );

    // 4. exportTrajectoryV02 STILL emits Outcome + ContributesTo from incomplete Polaris state.record!
    const v02Out = path.join(scratch, 'v02-out');
    const exp = exportTrajectoryV02(outDir, v02Out);
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    expect(exp.outcomes).toBe(1);
    const ntText = fs.readFileSync(exp.ntPath, 'utf8');
    expect(ntText).toContain('ContributesTo');
    expect(ntText).toContain('VIS-2 Honest unknown rendering');

    // 5. Full site pages + join + checkSite 7/7 pass!
    expect(renderPolarisPage(outDir).ok).toBe(true);
    expect(renderOrreryPage(outDir).ok).toBe(true);
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);
    const checked = checkSite(outDir);
    expect(checked.passed, checked.checks.flatMap((c) => c.failures).join('; ')).toBe(true);
  });

  it('implements target-scoped extractGhRequires for all 5 Codex E3 cases and sets unknown state + readiness headline on unresolved requires targets (Codex E3 & E8)', async () => {
    // Unit-level verification of all 5 Codex E3 cases:
    expect(extractGhRequires('Blocked by #2 until the bug is fixed.')).toEqual([{ kind: 'gh', target: '2' }]);
    expect(extractGhRequires('Blocked by #2, not #3')).toEqual([{ kind: 'gh', target: '2' }]);
    expect(extractGhRequires('Currently blocked by #2 (previously #3).')).toEqual([{ kind: 'gh', target: '2' }]);
    expect(extractGhRequires('Might be blocked by #2')).toEqual([]);
    expect(extractGhRequires('No evidence that this requires #2')).toEqual([]);

    // End-to-end recordTrajectory verification of all 5 Codex E3 cases (requires links + work states):
    const scratchE3 = makeTempDir('syzygy-traj-r5-e3-');
    const projE3 = path.join(scratchE3, 'proj');
    const outE3 = path.join(scratchE3, 'site');
    initFolderCapture(projE3, outE3, 'e3-demo', '2026-12-27T08:00:00Z');
    const issuesE3 = path.join(scratchE3, 'issues-e3.json');
    writeJsonAtomic(issuesE3, [
      { number: 2, title: 'Root prerequisite', state: 'OPEN', body: 'Open prerequisite.' },
      { number: 3, title: 'Non-blocking issue', state: 'OPEN', body: 'Unrelated open issue.' },
      { number: 10, title: 'Case 1', state: 'OPEN', body: 'Blocked by #2 until the bug is fixed.' },
      { number: 11, title: 'Case 2', state: 'OPEN', body: 'Blocked by #2, not #3' },
      { number: 12, title: 'Case 3', state: 'OPEN', body: 'Currently blocked by #2 (previously #3).' },
      { number: 13, title: 'Case 4', state: 'OPEN', body: 'Might be blocked by #2' },
      { number: 14, title: 'Case 5', state: 'OPEN', body: 'No evidence that this requires #2' },
    ]);
    const recE3 = await recordTrajectory(projE3, outE3, { ghIssuesFile: issuesE3, noLiveTrackers: true });
    expect(recE3.ok).toBe(true);
    if (!recE3.ok) return;

    const reqTargets = (fromId: string): string[] =>
      recE3.record.links.filter((l) => l.from === fromId && l.relation === 'requires').map((l) => l.to);
    const stateOf = (id: string): unknown =>
      unwrapFact(recE3.record.entities.find((e) => e.id === id)!.facts['state']);

    expect(reqTargets('work:gh/10')).toEqual(['work:gh/2']);
    expect(stateOf('work:gh/10')).toBe('blocked');
    expect(reqTargets('work:gh/11')).toEqual(['work:gh/2']);
    expect(stateOf('work:gh/11')).toBe('blocked');
    expect(reqTargets('work:gh/12')).toEqual(['work:gh/2']);
    expect(stateOf('work:gh/12')).toBe('blocked');
    expect(reqTargets('work:gh/13')).toEqual([]);
    expect(stateOf('work:gh/13')).toBe('ready');
    expect(reqTargets('work:gh/14')).toEqual([]);
    expect(stateOf('work:gh/14')).toBe('ready');

    // Codex E8: Unresolved requires target (#99 missing) -> item state 'unknown' (NOT 'ready') + honest readiness headline + checkSite 7/7!
    const scratchE8 = makeTempDir('syzygy-traj-r5-e8-');
    const projE8 = path.join(scratchE8, 'proj');
    const outE8 = path.join(scratchE8, 'site');
    initFolderCapture(projE8, outE8, 'e8-demo', '2026-12-27T08:00:00Z');
    const issuesE8 = path.join(scratchE8, 'issues-e8.json');
    writeJsonAtomic(issuesE8, [
      { number: 1, title: 'Waiting on uncaptured blocker', state: 'OPEN', body: 'Blocked by #99.' },
      { number: 2, title: 'Unblocked task', state: 'OPEN', body: 'Ready to run.' },
      { number: 3, title: 'Blocked by both #2 and #99', state: 'OPEN', body: 'Blocked by #2 and depends on #99.' },
    ]);
    const recE8 = await recordTrajectory(projE8, outE8, { ghIssuesFile: issuesE8, noLiveTrackers: true });
    expect(recE8.ok).toBe(true);
    if (!recE8.ok) return;

    const e8State = (id: string): unknown =>
      unwrapFact(recE8.record.entities.find((e) => e.id === id)!.facts['state']);
    expect(e8State('work:gh/1')).toBe('unknown');
    expect(e8State('work:gh/2')).toBe('ready');
    expect(e8State('work:gh/3')).toBe('blocked');
    expect(recE8.record.headline).toEqual({
      text: 'Open-work readiness is unknown (3 open item(s); 1 unresolved blocking dependency target(s)).',
      label: 'unknown',
      reason: 'Unresolved blocking dependency targets prevent determining blocked vs ready counts.',
    });

    // Render trajectory page + sibling pages + join + checkSite 7/7!
    writeJsonAtomic(path.join(outE8, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver honestly.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read', sha256: '1'.repeat(64) }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        { id: 'goal:purpose', title: 'Purpose', label: 'observed', sources: ['vision#L1'], facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver honestly.', problem: 'False zeros.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    writeJsonAtomic(path.join(outE8, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 part.', label: 'observed', sources: ['folder-tree'] },
      sources: [{ id: 'folder-tree', locator: projE8, status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        { id: 'part:packages/core', title: 'packages/core', label: 'observed', sources: ['folder-tree'], facts: { kind: 'package', role: 'Core', files: 1, lines: 10, tests: false, lastChanged: 'unknown' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);
    expect(renderPolarisPage(outE8).ok).toBe(true);
    expect(renderOrreryPage(outE8).ok).toBe(true);
    const trajPage = renderTrajectoryPage(outE8);
    expect(trajPage.ok).toBe(true);
    if (!trajPage.ok) return;
    const trajHtml = fs.readFileSync(trajPage.pagePath, 'utf8');
    expect(trajHtml).toContain('data-state="unknown"');
    expect(trajHtml).toContain('state-badge state-unknown');
    expect(trajHtml).toContain('Open-work readiness is unknown (3 open item(s); 1 unresolved blocking dependency target(s)).');
    expect(joinSite(outE8).ok).toBe(true);
    const checkE8 = checkSite(outE8);
    expect(checkE8.passed, checkE8.checks.flatMap((c) => c.failures).join('; ')).toBe(true);
  });

  it('tightens landing-commit subjects and close-reason SHAs across all Codex E4 & Claude Blocker #1 positive/negative cases', () => {
    const sha = (hex: string): string => hex.padEnd(40, '0');
    const demoSha = 'deadbeef01234567';

    // ALL negative close reasons -> []
    const negativeCloseReasons: readonly string[] = [
      `Fixed in ${demoSha} but reverted later`,
      `To be fixed in ${demoSha}`,
      `Closed in ${demoSha} as wontfix`,
      `Would be fixed by ${demoSha} once merged`,
      `Superseded by commit ${demoSha}`,
      `Root cause: commit ${demoSha}`,
      `Partially fixed in commit ${demoSha}`,
      `Obsolete. Verified on commit ${demoSha}`,
      `Could be fixed in ${demoSha}`,
      `Will be fixed in ${demoSha}`,
      `Should be fixed in ${demoSha}`,
      `Might be fixed in ${demoSha}`,
      `May be fixed in ${demoSha}`,
      `Fixed in ${demoSha} when merged`,
      `Fixed in ${demoSha} if merged`,
      `Fixed in ${demoSha} partially`,
      `Fixed in ${demoSha}, did not work`,
      `Fixed in ${demoSha}, didn't work`,
      `Fixed in ${demoSha} (failed)`,
      `Fixed in ${demoSha} (not merged)`,
      `Closed in ${demoSha}, won't fix`,
    ];
    for (const reason of negativeCloseReasons) {
      expect(extractCueShas([reason]), `Negative close_reason "${reason}" must yield []`).toEqual([]);
    }

    // ALL 15 MUST NOT LAND commit subjects -> 0 matches!
    const mustNotLand: readonly string[] = [
      'Scaffold parser (syzygy-ab1)',
      'Rollback parser (#42)',
      'Fix #42 did not work',
      'Fixes #42 partially',
      'Next up: fix #42',
      'Fix #1 in a future release',
      'Not a fix (#1)',
      'Add reproduction (#1)',
      'Plan to fix #42',
      'Unable to fix #42',
      'TODO: fix #42',
      'Start work (#42)',
      'Back out fix for cache (#42)',
      'Fix #1?',
      'Fix #1 tomorrow',
    ];
    for (let i = 0; i < mustNotLand.length; i += 1) {
      const subject = mustNotLand[i]!;
      const commitSha = sha(`c${String(i).padStart(3, '0')}`);
      const idx = indexLandingCommitsByNativeId([
        { sha: commitSha, shortSha: commitSha.slice(0, 12), date: '2026-12-27', subject },
      ]);
      expect(idx.gh.size, `MUST NOT LAND subject "${subject}" must produce 0 GH matches`).toBe(0);
      expect(idx.beads.size, `MUST NOT LAND subject "${subject}" must produce 0 Beads matches`).toBe(0);
    }

    // ALL 6 MUST LAND commit subjects -> matches!
    const mustLand: readonly {
      readonly subject: string;
      readonly expectedGh?: readonly string[];
      readonly expectedBeads?: readonly string[];
    }[] = [
      { subject: 'Fixes #42', expectedGh: ['42'] },
      { subject: 'Fix syzygy-123.1', expectedBeads: ['syzygy-123.1'] },
      { subject: 'Do not render unknown as zero (#42)', expectedGh: ['42'] },
      { subject: 'Fix regression in parser (#42)', expectedGh: ['42'] },
      { subject: 'Fix draft saving (#42)', expectedGh: ['42'] },
      { subject: 'Start server before tests (#42)', expectedGh: ['42'] },
    ];
    for (let i = 0; i < mustLand.length; i += 1) {
      const tc = mustLand[i]!;
      const commitSha = sha(`d${String(i).padStart(3, '0')}`);
      const idx = indexLandingCommitsByNativeId([
        { sha: commitSha, shortSha: commitSha.slice(0, 12), date: '2026-12-27', subject: tc.subject },
      ]);
      for (const ghId of tc.expectedGh ?? []) {
        expect(idx.gh.get(ghId), `MUST LAND subject "${tc.subject}" must match GH #${ghId}`).toEqual([commitSha]);
      }
      for (const bdId of tc.expectedBeads ?? []) {
        expect(idx.beads.get(bdId), `MUST LAND subject "${tc.subject}" must match Beads ${bdId}`).toEqual([commitSha]);
      }
    }
  });

  it('enforces 3-rule goal link classification across all Codex E5 & Claude Blocker #2 cases (open, closed, and v02 export)', async () => {
    const scratch = makeTempDir('syzygy-traj-r5-serves-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'serves-r5', '2026-12-27T08:00:00Z');

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read', sha256: '1'.repeat(64) }],
      coverage: { shown: 5, total: 5, rule: 'all' },
      entities: [
        { id: 'goal:vis-1', title: 'VIS-1 Core vision', label: 'observed', sources: ['vision#L1'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Core vision.' } },
        { id: 'goal:vis-2', title: 'VIS-2 Honest unknown rendering', label: 'observed', sources: ['vision#L2'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Render unknown honestly.' } },
        { id: 'goal:vis-3', title: 'VIS-3 Evidence checks', label: 'observed', sources: ['vision#L3'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Verify claims.' } },
        { id: 'goal:vis-7', title: 'VIS-7 Explicit unknowns', label: 'observed', sources: ['vision#L4'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Disclose unknowns.' } },
        { id: 'goal:deliver-notifications', title: 'Deliver notifications', label: 'observed', sources: ['vision#L5'], facts: { kind: 'capability', standing: 'adopted', statement: 'Deliver notifications.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const makeWork = (id: string, title: string, reason: string, state: 'ready' | 'closed') => ({
      id: `work:bd/${id}`,
      title,
      label: 'observed' as const,
      sources: [`beads#${id}`],
      facts: {
        state,
        trackerState: state === 'closed' ? 'closed' : 'open',
        reason,
        waitsOn: 'unknown',
        opened: '2026-12-20',
        changed: '2026-12-26',
        closed: state === 'closed' ? '2026-12-26' : 'unknown',
        inRevision: 'unknown',
        cost: 'unknown',
        verified: 'unknown',
      },
    });

    const mustLinkCases: readonly { readonly slug: string; readonly title: string; readonly reason: string; readonly target: string }[] = [
      { slug: 'directive-rationale', title: 'Zero placeholder cleanup', reason: 'Serves: VIS-2 by removing false zeros', target: 'goal:vis-2' },
      { slug: 'prefix-replace', title: 'VIS-2: replace zero placeholder with Unknown', reason: 'unknown', target: 'goal:vis-2' },
      { slug: 'prefix-donot', title: 'VIS-2: do not render unknown as zero', reason: 'unknown', target: 'goal:vis-2' },
      { slug: 'implement-verb', title: 'Implement VIS-2 so pages do not show false zeros', reason: 'unknown', target: 'goal:vis-2' },
      { slug: 'paren-tag', title: 'Do not render unknown as zero (VIS-7)', reason: 'unknown', target: 'goal:vis-7' },
      { slug: 'fix-violates', title: 'Fix page that violates VIS-2', reason: 'unknown', target: 'goal:vis-2' },
    ];

    const mustNotLinkPhrases: readonly string[] = [
      'Stop enforcing VIS-2',
      'Defer implementing VIS-2',
      'Weaken evidence rules (VIS-2)',
      'VIS-2 - repeal',
      'No evidence we serve goal:deliver-notifications',
      'May implement goal:deliver-notifications later',
      'goal:deliver-notifications is not a goal',
      'Remove VIS-1 from the vision',
      'Bypass VIS-3 checks in the renderer',
      'Blocked by the VIS-2 debate',
      'Do we serve goal:deliver-notifications?',
      'This conflicts with goal:deliver-notifications',
      'goal:deliver-notifications was abandoned',
      'Serves: none',
      'Serves: not VIS-2',
      'Serves: VIS-2?',
    ];

    const entities: SurfaceRecord['entities'][number][] = [
      ...mustLinkCases.flatMap((tc) => [
        makeWork(`pos-open-${tc.slug}`, tc.title, tc.reason, 'ready'),
        makeWork(`pos-closed-${tc.slug}`, tc.title, tc.reason, 'closed'),
      ]),
      ...mustNotLinkPhrases.flatMap((phrase, idx) => [
        makeWork(`neg-open-${idx}`, phrase, 'unknown', 'ready'),
        makeWork(`neg-closed-${idx}`, phrase, 'unknown', 'closed'),
      ]),
    ];

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'R5 serves matrix.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T08:00:00Z' }],
      coverage: { shown: entities.length, total: entities.length, rule: 'all' },
      entities,
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkTrajectory(projectDir, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const serves = linked.record.links.filter((l) => l.relation === 'serves');
    for (const tc of mustLinkCases) {
      expect(serves, `Open positive "${tc.title}" / "${tc.reason}" must link observed`).toContainEqual(
        expect.objectContaining({ from: `work:bd/pos-open-${tc.slug}`, to: tc.target, label: 'observed' }),
      );
      expect(serves, `Closed positive "${tc.title}" / "${tc.reason}" must link observed`).toContainEqual(
        expect.objectContaining({ from: `work:bd/pos-closed-${tc.slug}`, to: tc.target, label: 'observed' }),
      );
    }

    for (let idx = 0; idx < mustNotLinkPhrases.length; idx += 1) {
      expect(
        serves.some((l) => l.from === `work:bd/neg-open-${idx}`),
        `Open negative "${mustNotLinkPhrases[idx]}" must emit 0 serves`,
      ).toBe(false);
      expect(
        serves.some((l) => l.from === `work:bd/neg-closed-${idx}`),
        `Closed negative "${mustNotLinkPhrases[idx]}" must emit 0 serves`,
      ).toBe(false);
    }

    // Verify v02 export emits ContributesTo for positive closed items and ZERO ContributesTo/Candidate for negative closed items!
    const v02Out = path.join(scratch, 'v02');
    const exp = exportTrajectoryV02(outDir, v02Out);
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    const ntText = fs.readFileSync(exp.ntPath, 'utf8');
    // Find handles for all neg-closed items via their nativeId triples and confirm none appear as relation `from`.
    const negClosedHandles = new Set<string>();
    for (let idx = 0; idx < mustNotLinkPhrases.length; idx += 1) {
      const m = new RegExp(`<([^>]+)> <https://ontological\\.tze\\.how/namespaces/syzygy/work#nativeId> "neg-closed-${idx}" \\.`, 'u').exec(ntText);
      if (m !== null) negClosedHandles.add(m[1]!);
    }
    expect(negClosedHandles.size).toBe(mustNotLinkPhrases.length);
    for (const handle of negClosedHandles) {
      expect(ntText).not.toContain(`work#from> <${handle}>`);
    }
    // Positive closed items DO emit ContributesTo relations!
    const posClosedMatch = /<([^>]+)> <https:\/\/ontological\.tze\.how\/namespaces\/syzygy\/work#nativeId> "pos-closed-directive-rationale" \./u.exec(ntText);
    expect(posClosedMatch).not.toBeNull();
    expect(ntText).toContain(`work#from> <${posClosedMatch![1]!}>`);
    expect(ntText).toContain('work#ContributesTo>');
  });

  it('guarantees every displayed node retains >= 1 rendered incident edge in a 12-node clique + 2 independent blocking pairs (16 nodes, 134 edges -> 48 rendered edges, Codex D2)', () => {
    const scratch = makeTempDir('syzygy-traj-r5-clique12-pairs2-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initFolderCapture(projectDir, outDir, 'clique12-pairs2', '2026-12-27T08:00:00Z');

    const makeOpen = (id: string, title: string, state: 'blocked' | 'ready') => ({
      id,
      title,
      label: 'observed' as const,
      sources: [`beads#${id.slice('work:bd/'.length)}`],
      facts: {
        state,
        trackerState: 'open',
        reason: 'Dependency graph test.',
        waitsOn: 'unknown',
        opened: '2026-12-20',
        changed: '2026-12-26',
        closed: 'unknown',
        inRevision: 'none yet',
        cost: 'unknown',
        verified: 'unknown',
      },
    });

    const cliqueEntities = Array.from({ length: 12 }, (_, i) =>
      makeOpen(`work:bd/c-${String(i + 1).padStart(2, '0')}`, `Clique node ${i + 1}`, 'blocked'),
    );
    const pairEntities = [
      makeOpen('work:bd/pair1-a', 'Pair 1 prereq', 'ready'),
      makeOpen('work:bd/pair1-b', 'Pair 1 dependent', 'blocked'),
      makeOpen('work:bd/pair2-a', 'Pair 2 prereq', 'ready'),
      makeOpen('work:bd/pair2-b', 'Pair 2 dependent', 'blocked'),
    ];
    const entities = [...cliqueEntities, ...pairEntities];

    const links: SurfaceRecord['links'][number][] = [];
    for (let i = 0; i < 12; i += 1) {
      for (let j = 0; j < 12; j += 1) {
        if (i === j) continue;
        links.push({
          from: cliqueEntities[i]!.id,
          relation: 'requires',
          to: cliqueEntities[j]!.id,
          label: 'observed',
          sources: cliqueEntities[i]!.sources,
        });
      }
    }
    links.push(
      { from: 'work:bd/pair1-b', relation: 'requires', to: 'work:bd/pair1-a', label: 'observed', sources: ['beads#pair1-b'] },
      { from: 'work:bd/pair2-b', relation: 'requires', to: 'work:bd/pair2-a', label: 'observed', sources: ['beads#pair2-b'] },
    );
    expect(entities).toHaveLength(16);
    expect(links).toHaveLength(134);

    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '16 open items (14 blocked).', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T08:00:00Z' }],
      coverage: { shown: 16, total: 16, rule: 'all' },
      entities,
      links,
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const rendered = renderTrajectoryPage(outDir);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    const svg = /<svg\b[\s\S]*?<\/svg>/u.exec(html)![0];
    const vb = /viewBox="0 0 (\d+) (\d+)"/u.exec(svg)!;
    expect(Number.parseInt(vb[1]!, 10)).toBeLessThanOrEqual(960);

    const displayedNodes = [...svg.matchAll(/<g data-dep-node="([^"]+)">/gu)].map((m) => m[1]!);
    expect(displayedNodes).toHaveLength(16);

    const renderedEdges = [...svg.matchAll(/<path data-dep-edge="([^"]+)->([^"]+)"/gu)].map((m) => ({
      from: m[1]!,
      to: m[2]!,
    }));
    expect(renderedEdges).toHaveLength(48);
    expect(html).toContain('Showing 48 of 134 dependency edges in diagram; complete dependency graph is in the table below.');

    // BOTH independent blocking pairs MUST keep their edges!
    expect(renderedEdges).toContainEqual({ from: 'work:bd/pair1-b', to: 'work:bd/pair1-a' });
    expect(renderedEdges).toContainEqual({ from: 'work:bd/pair2-b', to: 'work:bd/pair2-a' });

    // EVERY displayed node retains at least 1 rendered incident edge (zero stranded nodes)!
    const incidentCount = new Map<string, number>();
    for (const edge of renderedEdges) {
      incidentCount.set(edge.from, (incidentCount.get(edge.from) ?? 0) + 1);
      incidentCount.set(edge.to, (incidentCount.get(edge.to) ?? 0) + 1);
    }
    for (const nodeId of displayedNodes) {
      expect(incidentCount.get(nodeId) ?? 0, `Displayed node ${nodeId} must have >= 1 rendered incident edge`).toBeGreaterThanOrEqual(1);
    }
  });

  it('renders Trajectory Work Atlas companion banner + nav strip when present, omits when absent or outside symlink, and passes checkSite 7/7', () => {
    const scratch = makeTempDir('syzygy-traj-atlas-comp-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    const capture = initFolderCapture(projectDir, outDir, 'atlas-demo', '2026-12-27T08:00:00Z');

    const polaris: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver work cleanly.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        { id: 'goal:purpose', title: 'Atlas Demo', label: 'observed', sources: ['readme'], facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver work cleanly.', problem: 'Manual tracking.' } },
        { id: 'goal:ship', title: 'Ship Atlas', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted', statement: 'Ship interactive Work Atlas.' } },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'What does this project refuse to do?', reason: 'No limits declared.' }],
    };
    const orrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One app.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:apps/demo', title: 'Demo App', label: 'observed', sources: ['tree'], facts: { kind: 'app' } }],
      links: [{ from: 'part:apps/demo', relation: 'realizes', to: 'goal:ship', label: 'observed', sources: ['tree'] }],
      disagreements: [],
      unknowns: [],
    };
    const trajectory: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 open work item.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-27T08:00:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'work:bd/atlas-1',
          title: 'Wire interactive Work Atlas banner',
          label: 'observed',
          sources: ['beads#atlas-1'],
          facts: { state: 'active', trackerState: 'in_progress', reason: 'Link atlas companion.', waitsOn: 'unknown', opened: '2026-12-26', changed: '2026-12-27', closed: 'unknown', inRevision: 'none yet', cost: 'unknown', verified: 'unknown' },
        },
      ],
      links: [
        { from: 'work:bd/atlas-1', relation: 'serves', to: 'goal:ship', label: 'observed', sources: ['beads#atlas-1'] },
        { from: 'work:bd/atlas-1', relation: 'touches', to: 'part:apps/demo', label: 'observed', sources: ['beads#atlas-1'] },
      ],
      disagreements: [],
      unknowns: [{ question: 'Cost?', reason: 'Unknown.' }],
    };

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);
    writeOrrerySurfaceAndPage(outDir, capture, orrery, trajectory);

    // 1. Without companions: no .companion-banner and no .site-nav-companions
    const renderedAbsent = renderTrajectoryPage(outDir);
    expect(renderedAbsent.ok).toBe(true);
    if (!renderedAbsent.ok) return;
    const absentHtml = fs.readFileSync(renderedAbsent.pagePath, 'utf8');
    expect(absentHtml).not.toContain('companion-banner');
    expect(absentHtml).not.toContain('site-nav-companions');

    // 2. With Work Atlas + sibling Folio present: renders banner directly beneath headline + nav strip + passes checkSite 7/7!
    writeFileAtomic(
      path.join(outDir, 'trajectory', 'atlas', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Work Atlas</title></head><body><script id="observations" type="application/json">{"iri":"https://ontological.tze.how/x"}</script></body></html>\n',
    );
    writeFileAtomic(
      path.join(outDir, 'polaris', 'folio', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Folio</title></head><body>Folio</body></html>\n',
    );
    expect(renderPolarisPage(outDir).ok).toBe(true);
    const renderedPresent = renderTrajectoryPage(outDir);
    expect(renderedPresent.ok).toBe(true);
    if (!renderedPresent.ok) return;
    const presentHtml = fs.readFileSync(renderedPresent.pagePath, 'utf8');
    expect(presentHtml).toContain('class="site-nav-companions"');
    expect(presentHtml).toContain('<a href="atlas/index.html">Work Atlas</a>');
    expect(presentHtml).toContain('<a href="../polaris/folio/index.html">Folio</a>');
    expect(presentHtml).toContain('class="companion-banner" data-companion="atlas"');
    expect(presentHtml).toContain('<a class="companion-cta" href="atlas/index.html">Open Trajectory Work Atlas &rarr;</a>');
    const headlineCloseIdx = presentHtml.indexOf('</section>', presentHtml.indexOf('data-trajectory-section="headline"'));
    const bannerIdx = presentHtml.indexOf('data-companion="atlas"');
    const destIdx = presentHtml.indexOf('data-trajectory-section="destinations"');
    expect(bannerIdx).toBeGreaterThan(headlineCloseIdx);
    expect(bannerIdx).toBeLessThan(destIdx);

    expect(joinSite(outDir).ok).toBe(true);
    const checked = checkSite(outDir);
    expect(checked.passed, checked.checks.flatMap((c) => c.failures).join('\n')).toBe(true);

    // 3. Replacing trajectory/atlas with an outside symlink causes banner to disappear cleanly!
    const outsideAtlas = path.join(scratch, 'outside-atlas');
    writeFileAtomic(path.join(outsideAtlas, 'index.html'), '<!doctype html><html><body>outside</body></html>\n');
    fs.rmSync(path.join(outDir, 'trajectory', 'atlas'), { recursive: true, force: true });
    fs.symlinkSync(outsideAtlas, path.join(outDir, 'trajectory', 'atlas'));
    const renderedEscape = renderTrajectoryPage(outDir);
    expect(renderedEscape.ok).toBe(true);
    if (!renderedEscape.ok) return;
    const escapeHtml = fs.readFileSync(renderedEscape.pagePath, 'utf8');
    expect(escapeHtml).not.toContain('data-companion="atlas"');
    expect(escapeHtml).not.toContain('href="atlas/index.html"');
    expect(escapeHtml).not.toContain('>Work Atlas</a>');
    expect(escapeHtml).toContain('<a href="../polaris/folio/index.html">Folio</a>');
  });
});
