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
import { renderPolarisPage } from './polaris-page.js';
import { SITE_STYLE_CSS, renderPageShell, renderShellTemplate } from './shell.js';
import { computeOpenDependencyMetrics, linkTrajectory, recordTrajectory } from './trajectory.js';
import { renderTrajectoryPage } from './trajectory-page.js';
import { exportTrajectoryV02 } from './trajectory-v02.js';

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
    ${orrery.entities
      .map((part) => {
        const items = [
          ...orrery.links
            .filter((l) => l.relation === 'realizes' && l.from === part.id)
            .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a></li>`),
          ...trajectory.links
            .filter((l) => l.relation === 'touches' && l.to === part.id)
            .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../trajectory/index.html#${l.from}">${l.from}</a></li>`),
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
    expect(unwrapFact(byId.get('work:gh/pr-21')!.facts['state'])).toBe('review');
    expect(unwrapFact(byId.get('work:gh/pr-22')!.facts['state'])).toBe('closed');
    expect(res.record.coverage.total).toBe(6);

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

    // Token-overlap inferred serves on open-inferred-tokens -> goal:retry-queue with item-specific why.
    const tokenLink = linked1.record.links.find(
      (l) => l.from === 'work:bd/open-inferred-tokens' && l.relation === 'serves' && l.to === 'goal:retry-queue',
    );
    expect(tokenLink?.label).toBe('inferred');
    expect(tokenLink?.why).toContain('Harden persistent retry queue durability');

    // Part-realization bridge inferred serves on open-part-bridge -> goal:retry-queue via part:packages/queue.
    const bridgeLink = linked1.record.links.find(
      (l) => l.from === 'work:bd/open-part-bridge' && l.relation === 'serves' && l.to === 'goal:retry-queue',
    );
    expect(bridgeLink?.label).toBe('inferred');
    expect(bridgeLink?.why).toContain('part:packages/queue');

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
      headline: { text: 'Local demo purpose.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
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
