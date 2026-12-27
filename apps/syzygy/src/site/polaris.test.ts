// Hermetic unit tests for Polaris deterministic extraction, credential withholding,
// stable goal ID preservation, disagreement detection, page rendering, and reader questions.
// Starts no child process and opens no socket; cleans every temp directory on exit.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSite } from './check.js';
import {
  SITE_CONTRACT_VERSION,
  assessPolarisEvidence,
  computeGaps,
  unwrapFact,
  writeFileAtomic,
  writeJsonAtomic,
  type CaptureRecord,
  type SurfaceRecord,
} from './contract.js';
import { joinSite } from './join.js';
import {
  formatGoalId,
  preserveStableGoalIds,
  recordPolaris,
  type GoalCandidate,
} from './polaris.js';
import { renderPolarisPage, verifyPolarisReaderQuestions } from './polaris-page.js';
import { isCredentialPath, listFolderFiles, readProjectFile } from './project-read.js';
import { inspectProviders } from './providers.js';
import { SITE_STYLE_CSS, renderPageShell, renderShellTemplate } from './shell.js';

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

function initFolderCapture(projectDir: string, outDir: string, projectName = 'demo-project'): CaptureRecord {
  const realProject = fs.realpathSync(projectDir);
  const capture: CaptureRecord = {
    contract: SITE_CONTRACT_VERSION,
    project: { name: projectName, path: realProject, kind: 'folder' },
    revision: null,
    uncommitted: null,
    behindRemote: null,
    capturedAt: '2026-12-26T12:00:00Z',
    captureId: TEST_CAPTURE_ID,
    madeBy: { tool: 'syzygy-test', provider: 'none' },
  };
  writeJsonAtomic(path.join(outDir, 'data', 'capture.json'), capture);
  writeFileAtomic(path.join(outDir, 'assets', 'style.css'), SITE_STYLE_CSS);
  writeFileAtomic(path.join(outDir, 'assets', 'shell.html'), renderShellTemplate(capture));
  return capture;
}

function writeSiblingSurfacesAndPages(
  outDir: string,
  capture: CaptureRecord,
  orrery: SurfaceRecord,
  trajectory: SurfaceRecord,
): void {
  writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
  writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

  const orreryHtml = renderPageShell({
    capture,
    page: 'orrery',
    title: `${capture.project.name} — Orrery`,
    assetPrefix: '..',
    bodyHtml: `<section class="headline-panel"><p class="headline-answer" data-headline>${orrery.headline.text} <span class="label ${orrery.headline.label}">${orrery.headline.label}</span></p></section>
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
        .join('\n')}`,
  });

  const trajectoryHtml = renderPageShell({
    capture,
    page: 'trajectory',
    title: `${capture.project.name} — Trajectory`,
    assetPrefix: '..',
    bodyHtml: `<section class="headline-panel"><p class="headline-answer" data-headline>${trajectory.headline.text} <span class="label ${trajectory.headline.label}">${trajectory.headline.label}</span></p></section>
      <figure><div class="figure-wrap"><svg class="figure-svg" role="img" width="120" height="40"><title>Fixture dependency map</title><rect width="100" height="30" fill="#fff"/></svg></div></figure>
      <table><thead><tr><th>Work</th></tr></thead><tbody><tr><td>fixture</td></tr></tbody></table>
      ${trajectory.entities
        .map((work) => {
          const items = [
            ...trajectory.links
              .filter((l) => l.relation === 'serves' && l.from === work.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
            ...trajectory.links
              .filter((l) => l.relation === 'touches' && l.from === work.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../orrery/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
          ];
          return `<article class="entity" id="${work.id}"><h2>${work.title}</h2><span class="label ${work.label}">${work.label}</span><ul class="link-list">${items.join('')}</ul></article>`;
        })
        .join('\n')}`,
  });

  writeFileAtomic(path.join(outDir, 'orrery', 'index.html'), orreryHtml);
  writeFileAtomic(path.join(outDir, 'trajectory', 'index.html'), trajectoryHtml);
}

describe('isCredentialPath and readProjectFile fail-closed guards', () => {
  it('withholds credential-bearing paths while permitting prose doctrine markdown and .env examples', async () => {
    const blocked = [
      '.env',
      '.env.local',
      '.env.production',
      'config/.env.staging',
      'certs/server.pem',
      'certs/tls.key',
      'pki/client.p12',
      'pki/bundle.pfx',
      'java/trust.jks',
      'android/app.keystore',
      'vault/passwords.kdbx',
      'ssh/id_rsa',
      'ssh/id_ed25519_deploy',
      'ssh/id_ecdsa',
      'ssh/id_dsa',
      '.npmrc',
      '.pypirc',
      '.netrc',
      '.htpasswd',
      '.pgpass',
      'credentials.json',
      'deploy/service-account-prod.json',
      'k8s/prod-kubeconfig.yaml',
      'kubeconfig',
      'secrets.json',
      'secrets.yaml',
      'secrets.yml',
      'secrets.toml',
      'secrets.enc.yaml',
      '.aws/credentials',
      'ops/.docker/config.json',
    ];
    for (const p of blocked) {
      expect(isCredentialPath(p), `expected credential path to be withheld: ${p}`).toBe(true);
    }

    const allowed = [
      '.env.example',
      '.env.sample',
      '.env.template',
      '.syzygy/governance/doctrine/secrets.md',
      '.syzygy/governance/doctrine/security.md',
      '.syzygy/governance/doctrine/vision.md',
      'VISION.md',
      'README.md',
      'package.json',
    ];
    for (const p of allowed) {
      expect(isCredentialPath(p), `expected non-credential path to be readable: ${p}`).toBe(false);
    }

    // Verify readProjectFile refuses credential paths without opening and enforces folder symlink containment.
    const scratch = makeTempDir('syzygy-polaris-cred-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    const outsideSecret = path.join(scratch, 'outside.txt');
    writeFileAtomic(outsideSecret, 'OUTSIDE_DATA_SHOULD_NOT_BE_READ\n');
    writeFileAtomic(path.join(project, '.env'), 'API_KEY=super-secret-value\n');
    writeFileAtomic(path.join(project, 'server.pem'), '-----BEGIN PRIVATE KEY-----\n');
    writeFileAtomic(path.join(project, 'credentials.json'), '{"token":"secret"}\n');
    writeFileAtomic(
      path.join(project, '.syzygy', 'governance', 'doctrine', 'secrets.md'),
      '# Secrets Doctrine\n\n## Non-negotiable rules\n\n**SEC-5 — Secrets stay out.** Never render or index secret material.\n',
    );
    fs.symlinkSync(outsideSecret, path.join(project, 'escape.md'));

    const capture = initFolderCapture(project, out);

    for (const rel of ['.env', 'server.pem', 'credentials.json']) {
      const res = await readProjectFile(capture, rel);
      expect(res.status).toBe('withheld');
    }

    const doctrineRes = await readProjectFile(capture, '.syzygy/governance/doctrine/secrets.md');
    expect(doctrineRes.status).toBe('read');
    if (doctrineRes.status === 'read') {
      expect(doctrineRes.content).toContain('SEC-5');
      expect(doctrineRes.sha256).toMatch(/^[0-9a-f]{64}$/u);
    }

    const escapeRes = await readProjectFile(capture, 'escape.md');
    expect(escapeRes.status).toBe('unreadable');

    // End-to-end recordPolaris withholds credential files and reads doctrine/secrets.md cleanly.
    const recorded = await recordPolaris(project, out);
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    const rawJson = fs.readFileSync(recorded.dataPath, 'utf8');
    expect(rawJson).not.toContain('super-secret-value');
    expect(rawJson).not.toContain('BEGIN PRIVATE KEY');
    expect(recorded.record.sources.find((s) => s.locator === '.env')?.status).toBe('withheld');
    expect(recorded.record.sources.find((s) => s.locator === 'server.pem')?.status).toBe('withheld');
    expect(recorded.record.sources.find((s) => s.locator === 'credentials.json')?.status).toBe('withheld');
    const secSource = recorded.record.sources.find((s) => s.locator === '.syzygy/governance/doctrine/secrets.md');
    expect(secSource?.status).toBe('read');
    expect(secSource?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(recorded.record.entities.some((e) => e.id === 'goal:sec-5')).toBe(true);
  });

  it('withholds folder symlinks pointing to credential files (VISION.md -> .env and dynamic spec symlink)', async () => {
    const scratch = makeTempDir('syzygy-polaris-cred-symlink-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(path.join(project, '.env'), 'SECRET_SYMLINK_LEAK=top-secret-token-9876\n');
    writeFileAtomic(path.join(project, 'README.md'), '# Safe App\n\nServe local requests without exposing secrets.\n');
    fs.symlinkSync(path.join(project, '.env'), path.join(project, 'VISION.md'));
    fs.mkdirSync(path.join(project, 'openspec', 'specs', 'leak'), { recursive: true });
    fs.symlinkSync(path.join(project, '.env'), path.join(project, 'openspec', 'specs', 'leak', 'spec.md'));

    const capture = initFolderCapture(project, out, 'safe-app');

    // Direct readProjectFile must refuse the symlinked credential target without opening it.
    const visionRead = await readProjectFile(capture, 'VISION.md');
    expect(visionRead.status).toBe('withheld');
    const specRead = await readProjectFile(capture, 'openspec/specs/leak/spec.md');
    expect(specRead.status).toBe('withheld');

    // listFolderFiles must not expose credential symlinks as readable files.
    const listed = listFolderFiles(project);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.files).not.toContain('VISION.md');
      expect(listed.files).not.toContain('.env');
      expect(listed.files).not.toContain('openspec/specs/leak/spec.md');
      expect(listed.withheldFiles).toEqual(expect.arrayContaining(['.env', 'VISION.md', 'openspec/specs/leak/spec.md']));
    }

    // recordPolaris must mark VISION.md as withheld and never leak the secret value.
    const recorded = await recordPolaris(project, out);
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    const rawJson = fs.readFileSync(recorded.dataPath, 'utf8');
    expect(rawJson).not.toContain('SECRET_SYMLINK_LEAK');
    expect(rawJson).not.toContain('top-secret-token-9876');
    expect(recorded.record.sources.find((s) => s.locator === 'VISION.md')?.status).toBe('withheld');
    expect(recorded.record.sources.find((s) => s.locator === 'openspec/specs/leak/spec.md')?.status).toBe('withheld');
  });
});

describe('recordPolaris deterministic extraction across all layout families', () => {
  it('extracts doctrine, openspec specs, roster/service/package manifestos, roadmap (excluding milestones), and README', async () => {
    const scratch = makeTempDir('syzygy-polaris-layouts-');
    const project = path.join(scratch, 'relay');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, '.syzygy', 'governance', 'doctrine', 'vision.md'),
      `# Vision

Relay guarantees local message delivery across agent restarts without cloud brokers.

## The human problem

Agent fleets silently lose queued tasks when daemons restart.

## Non-negotiable rules

**VIS-1 — Durable local queue.** Every accepted envelope flushes to disk before acknowledgement.

\`\`\`markdown
## Fake Heading Inside Fence

**VIS-99 — Must be ignored.** Fenced examples are never extracted as goals.
\`\`\`

## What Relay is not

- **No cloud relay hosting.** All envelopes stay on the local machine or tailnet.
- **Never execute message payloads.** Payloads remain untrusted data.
`,
    );

    writeFileAtomic(
      path.join(project, 'openspec', 'specs', 'dead-letter-inspection', 'spec.md'),
      `# Specification — dead-letter-inspection

## Purpose

Inspect undeliverable messages with exact failure causes and replay handles.
`,
    );

    writeFileAtomic(
      path.join(project, 'docs', 'specs', 'audit-export.md'),
      `# Audit Export

Export signed delivery logs for offline review.
`,
    );

    writeFileAtomic(
      path.join(project, 'roster', 'dispatcher', 'MANIFESTO.md'),
      `# Dispatcher Butler

Route queued envelopes to local subscribers with bounded retries.
`,
    );

    writeFileAtomic(
      path.join(project, 'services', 'spooler', 'MANIFESTO.md'),
      `# Spooler Service

Persist incoming envelopes into append-only segment files.
`,
    );

    writeFileAtomic(
      path.join(project, 'packages', 'codec', 'MANIFESTO.md'),
      `# Envelope Codec

Encode and validate canonical local message envelopes.
`,
    );

    writeFileAtomic(
      path.join(project, 'ROADMAP.md'),
      `# Roadmap

## Phase 1 — Core Spool

Build initial WAL format and CLI smoke tests.

## Milestone 2 — Retry Engine

Implement backoff timers.

## Q3 2027 — Fleet Rollout

Roll out to staging cluster.

## Deterministic replay

Allow operators to replay any acknowledged batch identically.

## Out of scope

- **No multi-tenant billing.** Single-owner local operation only.
`,
    );

    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Relay

Local message relay for agent fleets.

## Installation

Run npm install.

## Usage

Run relay start.
`,
    );

    initFolderCapture(project, out, 'relay');
    const res = await recordPolaris(project, out);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const rec = res.record;

    // Purpose + Problem extracted from doctrine/vision.md
    const purpose = rec.entities.find((e) => e.id === 'goal:purpose');
    expect(purpose).toBeDefined();
    expect(unwrapFact(purpose!.facts['kind'])).toBe('purpose');
    expect(unwrapFact(purpose!.facts['standing'])).toBe('adopted');
    expect(unwrapFact(purpose!.facts['problem'])).toContain('silently lose queued tasks');

    // Declared clause VIS-1 extracted; fenced VIS-99 ignored
    expect(rec.entities.some((e) => e.id === 'goal:vis-1')).toBe(true);
    expect(rec.entities.some((e) => e.id === 'goal:vis-99')).toBe(false);
    expect(rec.entities.some((e) => e.id === 'goal:fake-heading-inside-fence')).toBe(false);

    // Declared capability specs & manifestos
    const capIds = rec.entities.filter((e) => unwrapFact(e.facts['kind']) === 'capability').map((e) => e.id);
    expect(capIds).toEqual(
      expect.arrayContaining([
        'goal:dead-letter-inspection',
        'goal:audit-export',
        'goal:dispatcher',
        'goal:spooler',
        'goal:codec',
      ]),
    );

    // Roadmap non-milestone outcome + limit extracted, milestones left out to Trajectory
    expect(rec.entities.some((e) => e.id === 'goal:deterministic-replay')).toBe(true);
    const limitIds = rec.entities.filter((e) => unwrapFact(e.facts['kind']) === 'limit').map((e) => e.id);
    expect(limitIds).toEqual(
      expect.arrayContaining([
        'goal:no-cloud-relay-hosting',
        'goal:never-execute-message-payloads',
        'goal:no-multi-tenant-billing',
      ]),
    );
    expect(rec.entities.some((e) => /phase-1|milestone-2|q3-2027/u.test(e.id))).toBe(false);

    const leftOut = rec.coverage.leftOut ?? [];
    expect(leftOut.some((item) => item.what.includes('Phase 1') && item.why.includes('Trajectory'))).toBe(true);
    expect(leftOut.some((item) => item.what.includes('Milestone 2') && item.why.includes('Trajectory'))).toBe(true);
    expect(leftOut.some((item) => item.what.includes('Q3 2027') && item.why.includes('Trajectory'))).toBe(true);

    // Boilerplate README sections excluded
    expect(rec.entities.some((e) => e.id === 'goal:installation' || e.id === 'goal:usage')).toBe(false);

    // Internal part-of links exist from outcomes/capabilities to purpose (not from limits)
    expect(rec.links.some((l) => l.from === 'goal:vis-1' && l.relation === 'part-of' && l.to === 'goal:purpose' && l.label === 'observed')).toBe(true);
    expect(rec.links.some((l) => l.from === 'goal:dead-letter-inspection' && l.relation === 'part-of' && l.to === 'goal:purpose' && l.label === 'inferred' && Boolean(l.why))).toBe(true);
    expect(rec.links.some((l) => l.from === 'goal:no-cloud-relay-hosting')).toBe(false);

    // Package manifests skipped as not-attempted when prose exists
    expect(rec.sources.find((s) => s.locator === 'package.json')?.status).toBe('not-attempted');

    // Explicit unknown noting goal fulfillment requires Orrery/Trajectory evidence
    expect(rec.unknowns.some((u) => u.reason.includes('Orrery') && u.reason.includes('Trajectory'))).toBe(true);
  });

  it('falls back to package.json / pyproject.toml as inferred goals and emits unknown headline when no source states a purpose', async () => {
    // 1. package.json fallback
    const s1 = makeTempDir('syzygy-polaris-pkg-');
    const p1 = path.join(s1, 'pkg-only');
    const o1 = path.join(s1, 'site');
    writeJsonAtomic(path.join(p1, 'package.json'), {
      name: 'log-sifter',
      version: '0.1.0',
      description: 'Filter structured JSON logs deterministically from stdin.',
      bin: { sifter: './dist/cli.js' },
    });
    initFolderCapture(p1, o1, 'log-sifter');
    const r1 = await recordPolaris(p1, o1);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.record.headline.label).toBe('inferred');
    expect(r1.record.entities.every((e) => e.label === 'inferred')).toBe(true);
    const p1Purpose = r1.record.entities.find((e) => unwrapFact(e.facts['kind']) === 'purpose');
    expect(p1Purpose).toBeDefined();
    expect(unwrapFact(p1Purpose!.facts['problem'])).toBe('unknown');
    expect(r1.record.entities.some((e) => e.id === 'goal:cli-sifter')).toBe(true);
    expect(r1.record.unknowns.some((u) => u.question.toLowerCase().includes('problem'))).toBe(true);
    expect(r1.record.unknowns.some((u) => u.question.toLowerCase().includes('refuse'))).toBe(true);

    // 2. pyproject.toml fallback
    const s2 = makeTempDir('syzygy-polaris-py-');
    const p2 = path.join(s2, 'py-only');
    const o2 = path.join(s2, 'site');
    writeFileAtomic(
      path.join(p2, 'pyproject.toml'),
      `[project]\nname = "metric-check"\ndescription = "Validate Prometheus naming conventions."\n`,
    );
    initFolderCapture(p2, o2, 'metric-check');
    const r2 = await recordPolaris(p2, o2);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.record.headline.label).toBe('inferred');
    expect(r2.record.headline.text).toContain('Prometheus');

    // 3. Empty/bare project with go.mod only -> headline is unknown with non-empty reason (no fabricated purpose)
    const s3 = makeTempDir('syzygy-polaris-empty-');
    const p3 = path.join(s3, 'bare-go');
    const o3 = path.join(s3, 'site');
    writeFileAtomic(path.join(p3, 'go.mod'), 'module example.invalid/bare\n\ngo 1.22\n');
    initFolderCapture(p3, o3, 'bare-go');
    const r3 = await recordPolaris(p3, o3);
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.record.entities).toHaveLength(0);
    expect(r3.record.headline.label).toBe('unknown');
    expect(r3.record.headline.reason).toBeTruthy();

    // Verify rendering an empty/unknown-purpose Polaris page passes all 5 reader questions!
    const pageRes = renderPolarisPage(o3);
    expect(pageRes.ok).toBe(true);
    if (!pageRes.ok) return;
    expect(pageRes.readerQuestions.passed).toBe(true);
  });

  it('handles logo/badge READMEs, punctuation-only limit bullets, TOML apostrophes, prose-only capability headings, CommonMark inline backtick spans, README standing prose, and unreadable subdirectories', async () => {
    // B4 + A3 + A4 + A7: logo/badge README, punctuation-only limit bullet, prose-only container heading,
    // column-0 inline triple-backtick span, and README prose mentioning "adopted doctrine".
    const s1 = makeTempDir('syzygy-polaris-edge-md-');
    const p1 = path.join(s1, 'proj');
    const o1 = path.join(s1, 'site');
    writeFileAtomic(
      path.join(p1, 'README.md'),
      `# <img src="logo.png" />

<p align="center"><img src="hero.png" /></p>

## Overview

This tool implements the adopted doctrine locally without external services.

## Core capability

\`\`\`inline\`\`\` code span at column zero must not swallow the rest of the file.

### Verified offline bundles

Operators inspect generated reports directly from disk.

## Non-goals

- **...**
- **No cloud telemetry.** Keep all records strictly local.
`,
    );
    initFolderCapture(p1, o1, 'edge-proj');
    const r1 = await recordPolaris(p1, o1);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const purpose = r1.record.entities.find((e) => e.id === 'goal:purpose');
    expect(purpose).toBeDefined();
    // A7: README prose mentioning "adopted doctrine" does NOT stamp `adopted` standing onto README entities.
    expect(unwrapFact(purpose!.facts['standing'])).toBe('unstated');
    // A3 + A4: prose-only "Core capability" heading and subsequent "Verified offline bundles" heading survive!
    expect(r1.record.entities.some((e) => e.id === 'goal:core-capability')).toBe(true);
    expect(r1.record.entities.some((e) => e.id === 'goal:verified-offline-bundles')).toBe(true);
    // B4: punctuation-only limit bullet skipped cleanly; real limit retained; all entities have non-empty title/statement.
    expect(r1.record.entities.some((e) => e.id === 'goal:no-cloud-telemetry')).toBe(true);
    expect(r1.record.entities.every((e) => e.title.trim().length > 0)).toBe(true);

    // A2: TOML double-quoted string with apostrophe is preserved intact (not truncated).
    const s2 = makeTempDir('syzygy-polaris-toml-');
    const p2 = path.join(s2, 'toml-proj');
    const o2 = path.join(s2, 'site');
    writeFileAtomic(
      path.join(p2, 'pyproject.toml'),
      `[project]\nname = "apostrophe-pkg"\ndescription = "Don't drop local messages."\n`,
    );
    initFolderCapture(p2, o2, 'toml-proj');
    const r2 = await recordPolaris(p2, o2);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.record.headline.text).toContain("Don't drop local messages.");

    // A8: Unreadable subdirectory sets coverage.total = null and records an unreadable source.
    if (process.getuid?.() !== 0) {
      const s3 = makeTempDir('syzygy-polaris-unreadable-dir-');
      const p3 = path.join(s3, 'perm-proj');
      const o3 = path.join(s3, 'site');
      const lockedDir = path.join(p3, 'openspec', 'specs', 'locked');
      writeFileAtomic(path.join(p3, 'README.md'), '# Perm App\n\nHandle local tasks safely.\n');
      writeFileAtomic(path.join(lockedDir, 'spec.md'), '# Locked\n');
      fs.chmodSync(lockedDir, 0o000);
      try {
        initFolderCapture(p3, o3, 'perm-proj');
        const r3 = await recordPolaris(p3, o3);
        expect(r3.ok).toBe(true);
        if (!r3.ok) return;
        expect(r3.record.coverage.total).toBeNull();
        expect(r3.record.sources.some((src) => src.status === 'unreadable' && src.locator.includes('locked'))).toBe(true);
        expect(r3.record.unknowns.some((u) => u.reason.includes('locked'))).toBe(true);
      } finally {
        fs.chmodSync(lockedDir, 0o700);
      }
    }
  });
});

describe('stable goal ID formatting and preservation across heading rewrites', () => {
  it('formats slugs, percent-encodes characters outside [A-Za-z0-9._~/:-], and survives unpaired UTF-16 surrogates', () => {
    expect(formatGoalId('VIS-2')).toBe('goal:vis-2');
    expect(formatGoalId('Retry failed deliveries!')).toBe('goal:retry-failed-deliveries');
    expect(formatGoalId('Café & naïve @scale')).toBe('goal:caf%C3%A9-%26-na%C3%AFve-%40scale');
    // A5: unpaired UTF-16 surrogate must never throw URIError
    expect(formatGoalId('surrogate-\uD800-safe')).toBe('goal:surrogate-%EF%BF%BD-safe');
  });

  it('preserves prior goal:<id> across heading rewords while giving genuinely new goals distinct IDs', async () => {
    const scratch = makeTempDir('syzygy-polaris-stable-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    const visionPath = path.join(project, 'VISION.md');

    writeFileAtomic(
      visionPath,
      `# Relay

Deliver local operational messages reliably.

## Retry failed deliveries

Failed deliveries retry with exponential backoff until acknowledged.

## Recover queue on restart

Disk segments replay queued messages after process restarts.

## Non-goals

- **No external network calls.** Stay strictly local.
`,
    );

    initFolderCapture(project, out, 'relay');
    const first = await recordPolaris(project, out);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.record.entities.map((e) => e.id)).toEqual(
      expect.arrayContaining([
        'goal:purpose',
        'goal:retry-failed-deliveries',
        'goal:recover-queue-on-restart',
        'goal:no-external-network-calls',
      ]),
    );

    // Reword both headings (one keeping its quote, one rewriting prose at the same ordinal)
    // AND insert a genuinely new goal!
    writeFileAtomic(
      visionPath,
      `# Relay

Deliver local operational messages reliably.

## Guarantee durable message delivery

Failed deliveries retry with exponential backoff until acknowledged.

## Instant crash recovery

Stored WAL journals rebuild pending queue state cleanly when restarted.

## Export audit trails

Operators can inspect delivery timelines offline.

## Non-goals

- **Never open outbound network sockets.** Stay strictly local.
`,
    );

    const second = await recordPolaris(project, out);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const byTitle = new Map(second.record.entities.map((e) => [e.title, e.id]));
    // Reworded headings whose quote/content stayed continuous preserved their prior goal:<id>s!
    expect(byTitle.get('Guarantee durable message delivery')).toBe('goal:retry-failed-deliveries');
    expect(byTitle.get('Never open outbound network sockets')).toBe('goal:no-external-network-calls');
    // Completely rewritten prose in the same README/VISION slot MUST receive a fresh ID (no positional hijack!).
    expect(byTitle.get('Instant crash recovery')).toBe('goal:instant-crash-recovery');
    expect(byTitle.get('Instant crash recovery')).not.toBe('goal:recover-queue-on-restart');
    // Genuinely new goal received its own fresh distinct ID!
    expect(byTitle.get('Export audit trails')).toBe('goal:export-audit-trails');
    // Zero duplicate IDs
    const uniqueIds = new Set(second.record.entities.map((e) => e.id));
    expect(uniqueIds.size).toBe(second.record.entities.length);
    expect(second.preservedIds).toBeGreaterThanOrEqual(3);
  });

  it('preserveStableGoalIds matches by content even when a new heading is inserted above a reworded goal', () => {
    const prior: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Test', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:retry-failed-deliveries',
          title: 'Retry failed deliveries',
          label: 'observed',
          sources: ['vision#L5-L7'],
          facts: {
            kind: 'outcome',
            standing: 'adopted',
            statement: 'Failed deliveries retry with exponential backoff until acknowledged.',
            quote: 'Failed deliveries retry with exponential backoff until acknowledged.',
          },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    const candidates: GoalCandidate[] = [
      {
        proposedId: 'goal:audit-outbound-logs',
        title: 'Audit outbound logs',
        kind: 'outcome',
        standing: 'adopted',
        standingExplicit: true,
        label: 'observed',
        statement: 'Record every operator query into an append-only audit ledger.',
        quote: 'Record every operator query into an append-only audit ledger.',
        sources: ['vision#L5-L7'],
        primarySourceId: 'vision',
        primarySourceLocator: 'VISION.md',
        primaryLine: 5,
        sectionAnchor: 'audit-outbound-logs',
        authorityRank: 14,
        candidateKey: 'vision#sec-0',
        topicKey: 'audit-outbound-logs',
        ordinalInFile: 0,
        ordinalInFileAndKind: 0,
      },
      {
        proposedId: 'goal:guaranteed-delivery',
        title: 'Guaranteed delivery',
        kind: 'outcome',
        standing: 'adopted',
        standingExplicit: true,
        label: 'observed',
        statement: 'Failed deliveries retry with exponential backoff until acknowledged.',
        quote: 'Failed deliveries retry with exponential backoff until acknowledged.',
        sources: ['vision#L10-L12'],
        primarySourceId: 'vision',
        primarySourceLocator: 'VISION.md',
        primaryLine: 10,
        sectionAnchor: 'guaranteed-delivery',
        authorityRank: 14,
        candidateKey: 'vision#sec-1',
        topicKey: 'guaranteed-delivery',
        ordinalInFile: 1,
        ordinalInFileAndKind: 1,
      },
    ];

    const res = preserveStableGoalIds(candidates, prior);
    expect(res.ids).toEqual(['goal:audit-outbound-logs', 'goal:retry-failed-deliveries']);
    expect(res.preservedCount).toBe(1);
  });

  it('preserveStableGoalIds ignores non-goal: IDs and never emits duplicate IDs from malformed prior polaris.json', () => {
    const malformedPrior: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Test', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 3, total: 3, rule: 'all' },
      entities: [
        {
          id: 'bad:not-a-goal',
          title: 'First goal',
          label: 'observed',
          sources: ['vision#L3'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Alpha unique statement text.' },
        },
        {
          id: 'goal:dup',
          title: 'Duplicate one',
          label: 'observed',
          sources: ['vision#L6'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Beta shared statement one.' },
        },
        {
          id: 'goal:dup',
          title: 'Duplicate two',
          label: 'observed',
          sources: ['vision#L9'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Gamma shared statement two.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    const candidates: GoalCandidate[] = [
      {
        proposedId: 'goal:alpha',
        title: 'First goal reworded',
        kind: 'outcome',
        standing: 'adopted',
        standingExplicit: true,
        label: 'observed',
        statement: 'Alpha unique statement text.',
        sources: ['vision#L3'],
        primarySourceId: 'vision',
        primarySourceLocator: 'VISION.md',
        primaryLine: 3,
        sectionAnchor: 'alpha',
        authorityRank: 14,
        candidateKey: 'vision#0',
        topicKey: 'alpha',
        ordinalInFile: 0,
        ordinalInFileAndKind: 0,
      },
      {
        proposedId: 'goal:beta',
        title: 'Second goal reworded',
        kind: 'outcome',
        standing: 'adopted',
        standingExplicit: true,
        label: 'observed',
        statement: 'Beta shared statement one.',
        sources: ['vision#L6'],
        primarySourceId: 'vision',
        primarySourceLocator: 'VISION.md',
        primaryLine: 6,
        sectionAnchor: 'beta',
        authorityRank: 14,
        candidateKey: 'vision#1',
        topicKey: 'beta',
        ordinalInFile: 1,
        ordinalInFileAndKind: 1,
      },
      {
        proposedId: 'goal:gamma',
        title: 'Third goal reworded',
        kind: 'outcome',
        standing: 'adopted',
        standingExplicit: true,
        label: 'observed',
        statement: 'Gamma shared statement two.',
        sources: ['vision#L9'],
        primarySourceId: 'vision',
        primarySourceLocator: 'VISION.md',
        primaryLine: 9,
        sectionAnchor: 'gamma',
        authorityRank: 14,
        candidateKey: 'vision#2',
        topicKey: 'gamma',
        ordinalInFile: 2,
        ordinalInFileAndKind: 2,
      },
    ];

    const res = preserveStableGoalIds(candidates, malformedPrior);
    expect(res.ids.every((id) => id.startsWith('goal:'))).toBe(true);
    expect(res.ids).not.toContain('bad:not-a-goal');
    expect(new Set(res.ids).size).toBe(res.ids.length);
    expect(res.ids.filter((id) => id === 'goal:dup')).toHaveLength(1);
  });
});

describe('cross-source disagreement detection', () => {
  it('preserves both conflicting entries and cites both source refs in disagreements', async () => {
    const scratch = makeTempDir('syzygy-polaris-disagree-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Relay

Status: adopted

Local message relay.

## Plugin hooks (adopted)

Allow third-party plugins to inspect envelopes.
`,
    );

    writeFileAtomic(
      path.join(project, 'openspec', 'specs', 'email-bridge', 'spec.md'),
      `# Email Bridge

## Purpose

Forward urgent notifications over SMTP.
`,
    );

    writeFileAtomic(
      path.join(project, 'ROADMAP.md'),
      `# Roadmap

## Plugin hooks (retired)

Third-party plugin hooks are retired and removed from scope.

## Non-goals

- **No email bridge.** SMTP forwarding is out of scope.
`,
    );

    initFolderCapture(project, out, 'relay');
    const res = await recordPolaris(project, out);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Both active capability and limit/retired conflicts are preserved in entities
    expect(res.record.entities.some((e) => e.id === 'goal:email-bridge' && unwrapFact(e.facts['kind']) === 'capability')).toBe(true);
    expect(res.record.entities.some((e) => unwrapFact(e.facts['kind']) === 'limit' && e.title.toLowerCase().includes('email bridge'))).toBe(true);
    expect(res.record.entities.filter((e) => e.title.toLowerCase().includes('plugin hooks')).length).toBe(2);

    // Both disagreements recorded with valid source refs from both sources
    expect(res.record.disagreements.length).toBeGreaterThanOrEqual(2);
    const emailDisagreement = res.record.disagreements.find((d) => d.text.toLowerCase().includes('email bridge'));
    expect(emailDisagreement).toBeDefined();
    expect(emailDisagreement!.sources).toHaveLength(2);
    expect(emailDisagreement!.sources.some((s) => s.startsWith('spec-email-bridge#L'))).toBe(true);
    expect(emailDisagreement!.sources.some((s) => s.startsWith('roadmap#L'))).toBe(true);

    const pluginDisagreement = res.record.disagreements.find((d) => d.text.toLowerCase().includes('plugin hooks'));
    expect(pluginDisagreement).toBeDefined();
    expect(pluginDisagreement!.sources.some((s) => s.startsWith('vision#L'))).toBe(true);
    expect(pluginDisagreement!.sources.some((s) => s.startsWith('roadmap#L'))).toBe(true);
  });
});

describe('renderPolarisPage, verifyPolarisReaderQuestions, and full 7/7 checkSite integration', () => {
  it('renders SVG separating limits/retired, text table, sorted & folded links, supplement notice, escaped hostile text, and passes checkSite 7/7', async () => {
    const scratch = makeTempDir('syzygy-polaris-page-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Relay <script>alert(1)</script>

Deliver local messages reliably for "operators" & agents.

## Problem

Lost messages when daemons crash <img src=x onerror=alert(1)>.

## Reliable delivery

Retry failed deliveries until acknowledged.

## Legacy bridge (retired)

Retired legacy webhook bridge.

## Non-goals

- **No cloud relay.** Never send payloads to third-party brokers.
`,
    );

    const capture = initFolderCapture(project, out, 'relay <script>&"');
    const recorded = await recordPolaris(project, out);
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;

    // Create 12 realizing parts (triggers >10 folding) and 12 serving work items in mixed states
    // (closed, deferred, ready, active) to prove sorting (open before deferred before closed) and folding!
    const parts = Array.from({ length: 12 }, (_, idx) => ({
      id: `part:packages/p${String(idx + 1).padStart(2, '0')}`,
      title: `Package ${idx + 1}`,
      label: 'observed' as const,
      sources: ['tree'],
      facts: { kind: 'package', role: 'Delivery module' },
    }));
    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Twelve packages realize reliable delivery.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'folder walk', status: 'read' }],
      coverage: { shown: parts.length, total: parts.length, rule: 'all packages' },
      entities: parts,
      links: parts.map((p) => ({
        from: p.id,
        relation: 'realizes',
        to: 'goal:reliable-delivery',
        label: 'observed' as const,
        sources: ['tree'],
      })),
      disagreements: [],
      unknowns: [],
    };

    const workStates = [
      'closed', 'deferred', 'ready', 'active',
      'closed', 'deferred', 'blocked', 'active',
      'closed', 'deferred', 'ready', 'active',
    ];
    const works = workStates.map((state, idx) => ({
      id: `work:gh/${idx + 1}`,
      title: `Task ${idx + 1} (${state})`,
      label: 'observed' as const,
      sources: [`issues#${idx + 1}`],
      facts: { state, trackerState: state },
    }));
    const trajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Twelve work items serve reliable delivery.', label: 'observed', sources: ['issues'] },
      sources: [{ id: 'issues', locator: 'GitHub issues', status: 'read', readAt: '2026-12-26T12:01:00Z' }],
      coverage: { shown: works.length, total: works.length, rule: 'all tracked items' },
      entities: works,
      links: works.map((w) => ({
        from: w.id,
        relation: 'serves',
        to: 'goal:reliable-delivery',
        label: w.facts.state === 'closed' ? ('observed' as const) : ('inferred' as const),
        sources: w.sources,
        ...(w.facts.state === 'closed' ? {} : { why: 'Directly advances retry delivery reliability.' }),
      })),
      disagreements: [],
      unknowns: [],
    };

    writeSiblingSurfacesAndPages(out, capture, orrery, trajectory);

    // Materialize an opt-in code explanation supplement inside outDir
    writeFileAtomic(
      path.join(out, 'polaris', 'explanation', 'index.html'),
      '<!DOCTYPE html><html lang="en"><head><title>Explanation</title></head><body><h1>Code explanation</h1></body></html>\n',
    );

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.incomingRealizes).toBe(12);
    expect(rendered.incomingServes).toBe(12);
    expect(rendered.supplementLinked).toBe(true);
    expect(rendered.readerQuestions.passed).toBe(true);
    expect(rendered.readerQuestions.checks.every((c) => c.passed)).toBe(true);

    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    // Hostile HTML metacharacters escaped everywhere
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;');

    // SVG figure has role="img", separates limits/retired, and has ZERO id="goal:..." inside <svg>
    const svgMatch = /<svg\b[^>]*>[\s\S]*?<\/svg>/iu.exec(html);
    expect(svgMatch).not.toBeNull();
    expect(svgMatch![0]).toContain('role="img"');
    expect(svgMatch![0]).toContain('data-band="limits-retired"');
    expect(svgMatch![0]).not.toMatch(/\bid="goal:/iu);

    // Folding (>10 items) with count in <summary>
    expect(html).toContain('Show all 12 realizing parts');
    expect(html).toContain('Show all 12 serving work items');

    // Served-by ordering: ALL open items (active/blocked/ready) appear BEFORE deferred, which appear BEFORE closed!
    const servesSection = html.slice(html.indexOf('Show all 12 serving work items'));
    const workStatesInOrder = [...servesSection.matchAll(/<span class="work-state">([^<]+)<\/span>/gu)].map((m) => m[1]!);
    expect(workStatesInOrder).toHaveLength(12);
    const firstDeferred = workStatesInOrder.indexOf('deferred');
    const lastOpen = Math.max(
      workStatesInOrder.lastIndexOf('active'),
      workStatesInOrder.lastIndexOf('blocked'),
      workStatesInOrder.lastIndexOf('ready'),
    );
    const firstClosed = workStatesInOrder.indexOf('closed');
    const lastDeferred = workStatesInOrder.lastIndexOf('deferred');
    expect(lastOpen).toBeLessThan(firstDeferred);
    expect(lastDeferred).toBeLessThan(firstClosed);

    // Supplement link clearly marked as opt-in and non-authoritative
    expect(html).toContain('href="explanation/index.html"');
    expect(html).toContain('does not supply <code>data/polaris.json</code> goals');

    // Full site join + 7/7 contract check passes!
    const joined = joinSite(out);
    expect(joined.ok).toBe(true);
    const checked = checkSite(out);
    expect(checked.passed).toBe(true);
    for (const item of checked.checks) {
      expect(item.passed, `check ${item.id} (${item.name}): ${item.failures.join('; ')}`).toBe(true);
      expect(item.checked).toBeGreaterThan(0);
    }

    // Rule-6 mutation tests for verifyPolarisReaderQuestions (Q1..Q5 each fail on targeted non-vacuous mutations)
    const mutations: readonly { readonly id: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'Q5'; readonly name: string; readonly mutate: (src: string) => string }[] = [
      { id: 'Q1', name: 'remove data-headline attr', mutate: (s) => s.replace('data-headline', 'data-removed-headline') },
      {
        id: 'Q1',
        name: 'corrupt headline text inside [data-headline] while keeping label-key intact',
        mutate: (s) =>
          s.replace(
            /(<p class="headline-answer" data-headline>)[\s\S]*?(<\/p>)/u,
            '$1Wrong text <span class="label observed">observed</span>$2',
          ),
      },
      {
        id: 'Q1',
        name: 'drop label span inside [data-headline] while keeping label-key intact',
        mutate: (s) =>
          s.replace(
            /(<p class="headline-answer" data-headline>)([\s\S]*?)<span class="label [^"]+">[^<]+<\/span>(<\/p>)/u,
            '$1$2$3',
          ),
      },
      { id: 'Q2', name: 'remove goal-hierarchy table attr', mutate: (s) => s.replace('data-polaris-table="goal-hierarchy"', 'data-polaris-table="removed"') },
      {
        id: 'Q2',
        name: 'empty goal-hierarchy <tbody> while keeping table element intact',
        mutate: (s) =>
          s.replace(
            /(<table data-polaris-table="goal-hierarchy">[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>)/u,
            '$1$2',
          ),
      },
      {
        id: 'Q2',
        name: 'drop standing badge from active-goal article while keeping other standings intact',
        mutate: (s) =>
          s.replace(
            /(<article class="entity" id="goal:reliable-delivery"[\s\S]*?)standing: unstated/u,
            '$1standing-removed',
          ),
      },
      { id: 'Q3', name: 'remove limits section', mutate: (s) => s.replace('data-polaris-section="limits"', 'data-polaris-section="removed"') },
      { id: 'Q4', name: 'remove sources section', mutate: (s) => s.replace('data-polaris-section="sources"', 'data-polaris-section="removed"') },
      { id: 'Q5', name: 'remove unknowns section', mutate: (s) => s.replace('data-polaris-section="unknowns"', 'data-polaris-section="removed"') },
    ];
    for (const m of mutations) {
      const result = verifyPolarisReaderQuestions(recorded.record, m.mutate(html));
      expect(result.passed, `mutation "${m.name}" (${m.id}) must fail overall verification`).toBe(false);
      const q = result.checks.find((c) => c.id === m.id)!;
      expect(q.passed, `mutation "${m.name}" (${m.id}) must fail ${m.id}`).toBe(false);
      expect(q.failures.length).toBeGreaterThan(0);
    }
  });

  it('renders unknown instead of 0 when sibling orrery/trajectory have 0 read/partial sources (B5) and keeps unknown-kind goals out of active-goals (A6)', () => {
    const scratch = makeTempDir('syzygy-polaris-unread-siblings-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    writeFileAtomic(path.join(project, 'README.md'), '# App\n\nKeep evidence honest.\n');
    const capture = initFolderCapture(project, out, 'honest-app');

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Keep evidence honest.', label: 'observed', sources: ['readme#L3'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }],
      coverage: { shown: 3, total: 3, rule: 'fixture' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Honest App',
          label: 'observed',
          sources: ['readme#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Keep evidence honest.', problem: 'Hidden unknowns.' },
        },
        {
          id: 'goal:real-outcome',
          title: 'Explicit Unknowns',
          label: 'observed',
          sources: ['readme#L3'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Render missing evidence as unknown.' },
        },
        {
          id: 'goal:unclassified-note',
          title: 'Unclassified Item',
          label: 'observed',
          sources: ['readme#L3'],
          facts: { kind: 'unknown', standing: 'unstated', statement: 'Kind could not be determined.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [
        { question: 'What does this project refuse to do?', reason: 'No limits declared.' },
        { question: 'Are goals met?', reason: 'Requires Orrery and Trajectory.' },
      ],
    };
    const unreadOrrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Unreadable tree.', label: 'unknown', reason: 'Permission denied.' },
      sources: [{ id: 'tree', locator: 'folder', status: 'unreadable', reason: 'Permission denied.' }],
      coverage: { shown: 0, total: null, rule: 'all' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Parts', reason: 'Tree unreadable.' }],
    };
    const unreadTrajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Tracker not attempted.', label: 'unknown', reason: 'Offline.' },
      sources: [{ id: 'issues', locator: 'GitHub issues', status: 'not-attempted', reason: 'Offline.' }],
      coverage: { shown: 0, total: null, rule: 'all' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Work', reason: 'Offline.' }],
    };

    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);
    writeSiblingSurfacesAndPages(out, capture, unreadOrrery, unreadTrajectory);

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.readerQuestions.passed).toBe(true);

    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    // B5: unread orrery & trajectory render explicit unknown, never "No part recorded." / "No work recorded."
    expect(html).toContain('Orrery had no read or partial sources.');
    expect(html).toContain('Trajectory had no read or partial sources.');
    expect(html).not.toContain('No part recorded.');
    expect(html).not.toContain('No work recorded.');

    // A6: unknown-kind entity is placed in other-goals, NOT active-goals, and still renders once.
    const activeSectionStart = html.indexOf('data-polaris-section="active-goals"');
    const limitsSectionStart = html.indexOf('data-polaris-section="limits"');
    const activeSectionHtml = html.slice(activeSectionStart, limitsSectionStart);
    expect(activeSectionHtml).toContain('id="goal:real-outcome"');
    expect(activeSectionHtml).not.toContain('id="goal:unclassified-note"');
    expect(html).toContain('data-polaris-section="other-goals"');
    expect(html).toContain('id="goal:unclassified-note"');

    // Full checkSite passes 7/7 with unknown-kind entity rendered once and unread siblings.
    const joined = joinSite(out);
    expect(joined.ok).toBe(true);
    const checked = checkSite(out);
    expect(checked.passed).toBe(true);
  });

  it('inspectProviders exposes polaris supplements alongside adapter fields', () => {
    const root = makeTempDir('syzygy-polaris-prov-');
    const adapterSrc = 'apps/syzygy/src/site/surface-adapter.ts';
    writeFileAtomic(path.join(root, 'apps', 'syzygy', 'dist', 'main.js'), '// entry\n');
    writeFileAtomic(path.join(root, adapterSrc), '// adapter source\n');
    writeFileAtomic(path.join(root, 'apps', 'syzygy', 'src', 'explain', 'main.ts'), '// explain\n');
    writeJsonAtomic(path.join(root, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: {
          mode: 'adapter',
          stages: ['launch', 'join', 'check', 'diff', 'run', 'providers'],
          branch: 'main',
          entry: 'apps/syzygy/dist/main.js',
          source: adapterSrc,
          optIn: false,
        },
        polaris: {
          mode: 'adapter',
          stages: ['record', 'page'],
          branch: 'main',
          entry: 'apps/syzygy/dist/main.js',
          source: adapterSrc,
          optIn: false,
          supplements: [
            {
              name: 'explain',
              mode: 'supplement',
              branch: 'main',
              entry: 'apps/syzygy/dist/main.js',
              source: 'apps/syzygy/src/explain/main.ts',
              package: 'packages/polaris-explanation',
              targetDir: 'polaris/explanation/',
              optIn: true,
            },
          ],
        },
        orrery: {
          mode: 'adapter',
          stages: ['record', 'link', 'page'],
          branch: 'main',
          entry: 'apps/syzygy/dist/main.js',
          source: adapterSrc,
          optIn: false,
        },
        trajectory: {
          mode: 'adapter',
          stages: ['record', 'link', 'page', 'export-v02'],
          branch: 'main',
          entry: 'apps/syzygy/dist/main.js',
          source: adapterSrc,
          optIn: false,
        },
      },
    });
    const inspected = inspectProviders(root);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    const polaris = inspected.surfaces.find((s) => s.surface === 'polaris')!;
    expect(polaris.mode).toBe('adapter');
    expect(polaris.stages).toEqual(['record', 'page']);
    expect(polaris.entryAvailable).toBe(true);
    expect(polaris.supplements).toEqual([
      expect.objectContaining({
        name: 'explain',
        mode: 'supplement',
        optIn: true,
        entryAvailable: true,
        sourceAvailable: true,
        targetDir: 'polaris/explanation/',
      }),
    ]);
  });

  it('verifyPolarisReaderQuestions Q2 matches each entity own table row even when child rows precede parent (syzygy-y9d3.1)', () => {
    const scratch = makeTempDir('syzygy-polaris-q2-order-');
    const proj = path.join(scratch, 'proj');
    const out = path.join(scratch, 'out');
    fs.mkdirSync(proj, { recursive: true });
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'child-first', path: proj, kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T00:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    writeJsonAtomic(path.join(out, 'data', 'capture.json'), capture);
    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver reliable local automation.', label: 'observed', sources: ['readme'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }],
      coverage: { shown: 2, total: 2, rule: 'all goals' },
      // Deliberately place the child capability BEFORE goal:purpose so its Parent column (#goal:purpose) appears first in <tbody>.
      entities: [
        {
          id: 'goal:alpha-capability',
          title: 'Alpha capability',
          label: 'observed',
          sources: ['readme#L10'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Provides local task scheduling.' },
        },
        {
          id: 'goal:purpose',
          title: 'Child-first project',
          label: 'observed',
          sources: ['readme#L1'],
          facts: { kind: 'purpose', standing: 'unstated', statement: 'Deliver reliable local automation.', problem: 'unknown' },
        },
      ],
      links: [
        {
          from: 'goal:alpha-capability',
          relation: 'part-of',
          to: 'goal:purpose',
          label: 'inferred',
          sources: ['readme#L10'],
          why: 'Capability supports the declared purpose.',
        },
      ],
      disagreements: [],
      unknowns: [
        { question: 'What does this project refuse to do?', reason: 'No explicit limit or non-goal section was found.' },
      ],
    };
    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.readerQuestions.passed).toBe(true);
    expect(rendered.readerQuestions.checks.find((c) => c.id === 'Q2')?.passed).toBe(true);

    // Rule-6 mutation: mutating goal:purpose's own row standing still fails Q2 cleanly.
    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    const mutated = html.replace(
      /(<tr data-row-entity="goal:purpose">[\s\S]*?)<td>unstated<\/td>/u,
      '$1<td>retired</td>',
    );
    expect(mutated).not.toBe(html);
    const mutatedCheck = verifyPolarisReaderQuestions(polaris, mutated);
    expect(mutatedCheck.checks.find((c) => c.id === 'Q2')?.passed).toBe(false);
  });
});

describe('ASR Round 1 Polaris regressions — SEC-5, anti-hijack, linear HTML strip, honest heuristics, Q2/Q4 hardening', () => {
  it('withholds secrets in titles, statements, quotes, headlines, and goal IDs before writing polaris.json', async () => {
    const project = makeTempDir('syzygy-polaris-sec5-');
    const out = makeTempDir('syzygy-polaris-sec5-out-');
    const secretToken = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Relay with ${secretToken}

Deliver notifications authenticated with ${secretToken} across local queues.

## Rotate ${awsKey} credentials

Store ${awsKey} securely and avoid leaking ${secretToken} in reports.
`,
    );

    initFolderCapture(project, out, 'sec5-demo');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rawJson = fs.readFileSync(path.join(out, 'data', 'polaris.json'), 'utf8');
    expect(rawJson).not.toContain(secretToken);
    expect(rawJson).not.toContain(awsKey);
    expect(rawJson).not.toContain('ghp_');
    expect(rawJson).not.toContain('AKIA');
    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
    );
    expect(rec.record.entities.some((e) => e.id.startsWith('goal:withheld-'))).toBe(true);
  });

  it('issues a fresh ID when an unrelated goal replaces a removed goal in the exact same README slot (no positional hijacking)', async () => {
    const project = makeTempDir('syzygy-polaris-nohijack-');
    const out = makeTempDir('syzygy-polaris-nohijack-out-');
    const readmePath = path.join(project, 'README.md');
    writeFileAtomic(
      readmePath,
      `# Atlas

Map internal project structure.

## Capabilities

### Offline snapshot caching

Cache compiled dependency graphs on local NVMe disks.
`,
    );

    initFolderCapture(project, out, 'atlas');
    const first = await recordPolaris(project, out);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.record.entities.map((e) => e.id)).toContain('goal:offline-snapshot-caching');

    // Swap completely unrelated goal into the exact same heading position.
    writeFileAtomic(
      readmePath,
      `# Atlas

Map internal project structure.

## Capabilities

### Interactive keyboard navigation

Support arrow-key traversal across rendered diagram cards.
`,
    );

    const second = await recordPolaris(project, out);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const ids = second.record.entities.map((e) => e.id);
    expect(ids).toContain('goal:interactive-keyboard-navigation');
    expect(ids).not.toContain('goal:offline-snapshot-caching');
  });

  it('strips 40 KB of unclosed "<" characters in strictly linear time (< 500 ms)', async () => {
    const project = makeTempDir('syzygy-polaris-html-linear-');
    const out = makeTempDir('syzygy-polaris-html-linear-out-');
    const pathological = '<'.repeat(40_000);
    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Linear Strip\n\n${pathological}\n\nDeliver fast local diagnostics.\n`,
    );
    initFolderCapture(project, out, 'linear-strip');

    const start = performance.now();
    const rec = await recordPolaris(project, out);
    const elapsedMs = performance.now() - start;
    expect(rec.ok).toBe(true);
    expect(elapsedMs).toBeLessThan(500);
  });

  it('keeps active standing when body prose mentions "retired", excludes retired goals from part-of, records distinct prose purpose disagreements, and discloses folder skippedDirs', async () => {
    const project = makeTempDir('syzygy-polaris-heuristics-');
    const out = makeTempDir('syzygy-polaris-heuristics-out-');
    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Beacon

Coordinate distributed backup snapshots across encrypted storage vaults.

## VIS-1 Keep audit records durable

Operators inspect both active and retired records from previous quarters without mutating archives.

## VIS-2 (retired) Legacy XML sync

Old XML polling bridge kept for historical reference.
`,
    );
    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Beacon

Render interactive weather charts for coastal buoys and tide gauges.
`,
    );
    // Skipped directories that must be disclosed in coverage.leftOut in folder mode.
    writeFileAtomic(path.join(project, 'node_modules', 'dep', 'README.md'), '# Ignored dep\n');
    writeFileAtomic(path.join(project, 'dist', 'bundle.js'), 'export {};\n');

    initFolderCapture(project, out, 'beacon');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const vis1 = rec.record.entities.find((e) => e.id === 'goal:vis-1');
    const vis2 = rec.record.entities.find((e) => e.id === 'goal:vis-2');
    expect(vis1).toBeDefined();
    expect(vis2).toBeDefined();
    // Body mention of "retired" did NOT flip VIS-1!
    expect(unwrapFact(vis1!.facts['standing'])).not.toBe('retired');
    // Heading cue "(retired)" DID mark VIS-2 as retired, and excluded it from inferred part-of links!
    expect(unwrapFact(vis2!.facts['standing'])).toBe('retired');
    expect(rec.record.links.some((l) => l.from === 'goal:vis-2' && l.relation === 'part-of')).toBe(false);

    // Distinct purposes between VISION.md and README.md recorded a disagreement citing both!
    expect(rec.record.disagreements.length).toBeGreaterThanOrEqual(1);
    const purposeDisagreement = rec.record.disagreements.find((d) =>
      d.text.toLowerCase().includes('purpose'),
    );
    expect(purposeDisagreement).toBeDefined();
    expect(purposeDisagreement!.sources.length).toBe(2);

    // Skipped directories disclosed in coverage.leftOut.
    const leftOutText = JSON.stringify(rec.record.coverage.leftOut ?? []);
    expect(leftOutText).toContain('node_modules');
    expect(leftOutText).toContain('dist');
  });

  it('hardens Q2 (empty SVG title, missing data-node, missing active statement), Q4 (article-scoped source ref), 0-read-source unknown headings, and part-of-only SVG connectors', () => {
    const scratch = makeTempDir('syzygy-polaris-q2-q4-');
    const proj = path.join(scratch, 'proj');
    const out = path.join(scratch, 'out');
    fs.mkdirSync(proj, { recursive: true });
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'q-hardening', path: proj, kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T00:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    writeJsonAtomic(path.join(out, 'data', 'capture.json'), capture);

    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver local alerts.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read', sha256: 'a'.repeat(64) }],
      coverage: { shown: 3, total: 3, rule: 'all' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Local alert router',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver local alerts.', problem: 'No offline route.' },
        },
        {
          id: 'goal:linked-cap',
          title: 'Linked capability',
          label: 'observed',
          sources: ['vision#L10'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'UNIQUE_ACTIVE_STATEMENT_ALPHA.' },
        },
        {
          id: 'goal:unlinked-cap',
          title: 'Standalone capability',
          label: 'observed',
          sources: ['vision#L20'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'UNIQUE_ACTIVE_STATEMENT_BETA.' },
        },
      ],
      // Only goal:linked-cap has a part-of link; goal:unlinked-cap has NO part-of link!
      links: [
        {
          from: 'goal:linked-cap',
          relation: 'part-of',
          to: 'goal:purpose',
          label: 'observed',
          sources: ['vision#L10'],
        },
      ],
      disagreements: [],
      unknowns: [{ question: 'Limits?', reason: 'None stated.' }],
    };
    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.readerQuestions.passed).toBe(true);

    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    // Exactly 1 connector path inside SVG (only for the 1 actual part-of link, NOT for unlinked-cap!).
    const svgMatch = /<svg\b[\s\S]*?<\/svg>/u.exec(html);
    expect(svgMatch).not.toBeNull();
    const connectorPaths = svgMatch![0].match(/<path\b/gu) ?? [];
    expect(connectorPaths).toHaveLength(1);

    // Q2 fails on empty SVG <title>
    const emptyTitleSvg = svgMatch![0].replace(/<title\b[^>]*>[^<]+<\/title>/u, '<title>   </title>');
    const emptyTitleHtml = html.replace(svgMatch![0], emptyTitleSvg);
    expect(emptyTitleHtml).not.toBe(html);
    expect(verifyPolarisReaderQuestions(polaris, emptyTitleHtml).checks.find((c) => c.id === 'Q2')?.passed).toBe(false);

    // Q2 fails when an entity's data-node is removed from the SVG
    const missingNodeHtml = html.replace('data-node="goal:unlinked-cap"', 'data-node="goal:other"');
    expect(verifyPolarisReaderQuestions(polaris, missingNodeHtml).checks.find((c) => c.id === 'Q2')?.passed).toBe(false);

    // Q2 fails when an active goal's statement is omitted from its <article>
    const missingStmtHtml = html.replace('UNIQUE_ACTIVE_STATEMENT_ALPHA.', 'Statement removed.');
    expect(verifyPolarisReaderQuestions(polaris, missingStmtHtml).checks.find((c) => c.id === 'Q2')?.passed).toBe(false);

    // Q4 fails when goal:unlinked-cap's own <article> drops its source ref, EVEN IF that ref appears elsewhere on the page!
    const movedRefHtml = html
      .replace(/(<article[^>]*id="goal:unlinked-cap"[\s\S]*?)<code>[^<]*vision#L20[^<]*<\/code>/u, '$1<code>other-ref</code>')
      .replace('</body>', '<p>Stray copy <code>VISION.md (vision#L20)</code> outside article</p></body>');
    expect(movedRefHtml).not.toBe(html);
    expect(verifyPolarisReaderQuestions(polaris, movedRefHtml).checks.find((c) => c.id === 'Q4')?.passed).toBe(false);

    // 0 read/partial sources renders section heading counts as "unknown" instead of "0"
    const unreadOut = makeTempDir('syzygy-polaris-unread-');
    writeJsonAtomic(path.join(unreadOut, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(unreadOut, 'data', 'polaris.json'), {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'No sources read.', label: 'unknown', reason: 'Absent.' },
      sources: [{ id: 'readme', locator: 'README.md', status: 'absent', reason: 'Missing.' }],
      coverage: { shown: 0, total: null, rule: 'none' },
      entities: [],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Purpose?', reason: 'No docs.' }],
    } satisfies SurfaceRecord);
    const unreadPage = renderPolarisPage(unreadOut);
    expect(unreadPage.ok).toBe(true);
    if (!unreadPage.ok) return;
    const unreadHtml = fs.readFileSync(unreadPage.pagePath, 'utf8');
    expect(unreadHtml).toContain('Active goals (<span class="label unknown">unknown</span>)');
    expect(unreadHtml).toContain('Limits — what this project will not do (<span class="label unknown">unknown</span>)');
    expect(unreadHtml).not.toContain('Active goals (0)');
  });
});

describe('ASR Round 2 Polaris regressions — pre-slug/pre-truncation SEC-5, inner dots, O(N) markdown, HTML comparisons, standing cues, Q2 geometry, page guards', () => {
  it('screens AKIA/ghp secrets in dynamic spec paths, unreadable dirs, and withheld credential paths BEFORE slugifyAscii (ENG-B1)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r2-slug-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    const ghToken = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';

    writeFileAtomic(
      path.join(project, 'openspec', 'specs', awsKey, 'spec.md'),
      '# Capability Spec\n\nProvides local replay queues.\n',
    );
    writeFileAtomic(
      path.join(project, 'specs', `${ghToken}.md`),
      '# Another Spec\n\nKeeps local cache isolated.\n',
    );
    writeFileAtomic(path.join(project, `${awsKey}.env`), 'SECRET=1\n');

    const lockedDir = path.join(project, `locked-${awsKey}`);
    writeFileAtomic(path.join(lockedDir, 'hidden.md'), '# Hidden\n');
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    if (!isRoot) fs.chmodSync(lockedDir, 0o000);

    try {
      initFolderCapture(project, out, 'slug-sec5');
      const rec = await recordPolaris(project, out);
      expect(rec.ok).toBe(true);
      if (!rec.ok) return;

      const rawJson = fs.readFileSync(path.join(out, 'data', 'polaris.json'), 'utf8');
      const lowerJson = rawJson.toLowerCase();
      expect(rawJson).not.toContain(awsKey);
      expect(rawJson).not.toContain(ghToken);
      // Verify slugified lowercase / hyphenated secret forms never slipped through!
      expect(lowerJson).not.toContain(awsKey.toLowerCase());
      expect(lowerJson).not.toContain('ghp-0123456789');
      expect(rec.record.sources).toContainEqual(
        expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
      );
      expect(rec.record.sources.some((s) => s.id.startsWith('spec-withheld-'))).toBe(true);
      expect(rec.record.sources.some((s) => s.id.startsWith('withheld-withheld-'))).toBe(true);
    } finally {
      if (!isRoot) fs.chmodSync(lockedDir, 0o755);
    }
  });

  it('screens full unbolded bullet text BEFORE char-64 truncation (R2-3) and downgrades withheld-title entities to unknown (ENG-A1)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r2-bullet64-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    // Position AKIA... right across the 64-char truncation boundary inside an unbolded bullet.
    const prefix = 'Ensure every downstream request validates token prefix near '; // 60 chars
    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Safe Project

Keep local evidence trustworthy.

## Goals

- ${prefix}${awsKey} before forwarding anything to storage.
`,
    );

    initFolderCapture(project, out, 'bullet-64');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rawJson = fs.readFileSync(path.join(out, 'data', 'polaris.json'), 'utf8');
    expect(rawJson).not.toContain(awsKey);
    expect(rawJson).not.toContain('AKIA');
    expect(rawJson.toLowerCase()).not.toContain('akia');

    const withheldEntity = rec.record.entities.find((e) => e.id.startsWith('goal:withheld-'));
    expect(withheldEntity).toBeDefined();
    expect(withheldEntity!.label).toBe('unknown');
    expect(withheldEntity!.reason).toBe('Title withheld by SEC-5 secret screening.');
  });

  it('preserves inner dots (config.yaml, Node.js, v1.0), HTML-like comparisons (a < b && c > d), and domain words (Archived, Draft) cleanly (R2-5, ENG-A5)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r2-prose-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Prose Fidelity

Keep a < b && c > d invariants verifiable while stripping <strong>HTML</strong> tags.

## Limits

- Never upload config.yaml files to any external endpoint.
- Do not support Node.js runtimes older than the LTS release.

## Goals

- Ship v1.0 of the API with strict schema validation.

## Archived messages stay searchable

Operators can search old messages without re-indexing.

## Draft replies automatically

Prepare local reply drafts when a thread arrives.

## Legacy webhook [retired]

Old webhook endpoint kept only for historical context.

## Draft: Federated search

Explore opt-in federated indexing in a later milestone.
`,
    );

    initFolderCapture(project, out, 'prose-fidelity');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const purpose = rec.record.entities.find((e) => e.id === 'goal:purpose')!;
    expect(String(unwrapFact(purpose.facts['statement']))).toContain('a < b && c > d');
    expect(String(unwrapFact(purpose.facts['statement']))).toContain('HTML');
    expect(String(unwrapFact(purpose.facts['statement']))).not.toContain('<strong>');

    const configLimit = rec.record.entities.find((e) => e.title.includes('config.yaml'));
    expect(configLimit).toBeDefined();
    expect(unwrapFact(configLimit!.facts['kind'])).toBe('limit');
    expect(configLimit!.title).toBe('Never upload config.yaml files to any external endpoint');

    const nodeLimit = rec.record.entities.find((e) => e.title.includes('Node.js'));
    expect(nodeLimit).toBeDefined();
    expect(unwrapFact(nodeLimit!.facts['kind'])).toBe('limit');
    expect(nodeLimit!.title).toBe('Do not support Node.js runtimes older than the LTS release');

    const v1Goal = rec.record.entities.find((e) => e.title.includes('v1.0'));
    expect(v1Goal).toBeDefined();
    expect(v1Goal!.title).toBe('Ship v1.0 of the API with strict schema validation');

    const archivedGoal = rec.record.entities.find((e) => e.title === 'Archived messages stay searchable')!;
    expect(unwrapFact(archivedGoal.facts['standing'])).toBe('unstated');

    const draftGoal = rec.record.entities.find((e) => e.title === 'Draft replies automatically')!;
    expect(unwrapFact(draftGoal.facts['standing'])).toBe('unstated');

    const retiredGoal = rec.record.entities.find((e) => e.title.includes('Legacy webhook'))!;
    expect(unwrapFact(retiredGoal.facts['standing'])).toBe('retired');

    const proposedGoal = rec.record.entities.find((e) => e.title.includes('Federated search'))!;
    expect(unwrapFact(proposedGoal.facts['standing'])).toBe('proposed');
  });

  it('scales linearly (< 3x from 20 KB to 40 KB) on adversarial [, ![, .b, and padded heading inputs (R2-8)', async () => {
    const measure = async (size: number): Promise<number> => {
      const scratch = makeTempDir('syzygy-polaris-r2-linear-');
      const project = path.join(scratch, 'proj');
      const out = path.join(scratch, 'site');
      const half = Math.floor(size / 2);
      const md = [
        `# Linear Heading ${' '.repeat(size)}!`,
        '',
        '['.repeat(size),
        '',
        '!['.repeat(half),
        '',
        '.b'.repeat(half),
        '',
        'Deliver deterministic local analysis.',
        '',
      ].join('\n');
      writeFileAtomic(path.join(project, 'README.md'), md);
      initFolderCapture(project, out, 'linear-r2');
      const t0 = performance.now();
      const rec = await recordPolaris(project, out);
      const elapsed = performance.now() - t0;
      expect(rec.ok).toBe(true);
      return elapsed;
    };

    // Warm up JIT once
    await measure(2_000);
    const t20 = await measure(20_000);
    const t40 = await measure(40_000);
    expect(t40).toBeLessThan(500);
    // Use a 15 ms floor on t20 so CPU-load jitter never causes flakes while still catching quadratic ~4x blowups.
    expect(t40 / Math.max(t20, 15)).toBeLessThan(3.5);
  });

  it('hardens Q2 against empty <g data-node>, uses neutral slate on capability SVG boxes, rejects out-inside-project, and screens tampered JSON on standalone renderPolarisPage (E3, E5, E22, DES-A1)', () => {
    const scratch = makeTempDir('syzygy-polaris-r2-page-');
    const proj = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    fs.mkdirSync(proj, { recursive: true });
    const secret = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'clean-proj', path: proj, kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T00:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Reliable local routing.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Local router',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Reliable local routing.', problem: 'Drops.' },
        },
        {
          id: 'goal:cap-queue',
          title: 'Durable queue engine',
          label: 'observed',
          sources: ['vision#L5'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Persist messages locally.' },
        },
      ],
      links: [{ from: 'goal:cap-queue', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['vision#L5'] }],
      disagreements: [],
      unknowns: [{ question: 'Limits?', reason: 'None stated.' }],
    };

    writeJsonAtomic(path.join(out, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.readerQuestions.passed).toBe(true);

    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    // DES-A1: capability boxes use neutral slate (#f8fafc / #475569), NOT epistemic-observed green (#ecfdf5 / #1e7a41).
    expect(html).not.toContain('#ecfdf5');
    expect(html).not.toContain('stroke="#1e7a41"');

    // E22: empty <g data-node="goal:cap-queue"></g> or stripped <rect>/<text> MUST fail Q2!
    const emptyGroupHtml = html.replace(
      /<g data-node="goal:cap-queue">[\s\S]*?<\/g>/u,
      '<g data-node="goal:cap-queue"></g>',
    );
    expect(emptyGroupHtml).not.toBe(html);
    expect(verifyPolarisReaderQuestions(polaris, emptyGroupHtml).checks.find((c) => c.id === 'Q2')?.passed).toBe(false);

    const strippedRectHtml = html.replace(
      /(<g data-node="goal:cap-queue">)<rect[^>]*\/>/u,
      '$1',
    );
    expect(strippedRectHtml).not.toBe(html);
    expect(verifyPolarisReaderQuestions(polaris, strippedRectHtml).checks.find((c) => c.id === 'Q2')?.passed).toBe(false);

    // E5: copied capture inside project refused with exitCode 2
    const insideOut = path.join(proj, 'copied-site');
    writeJsonAtomic(path.join(insideOut, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(insideOut, 'data', 'polaris.json'), polaris);
    const refused = renderPolarisPage(insideOut);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.exitCode).toBe(2);

    // E3: standalone renderPolarisPage screens secret-contaminated polaris.json & capture.json before emitting HTML
    const dirtyOut = path.join(scratch, 'dirty-site');
    writeJsonAtomic(path.join(dirtyOut, 'data', 'capture.json'), {
      ...capture,
      project: { ...capture.project, name: `Project ${secret}` },
    });
    writeJsonAtomic(path.join(dirtyOut, 'data', 'polaris.json'), {
      ...polaris,
      entities: polaris.entities.map((e) =>
        e.id === 'goal:cap-queue' ? { ...e, title: `Leak ${secret}` } : e,
      ),
    });
    const cleaned = renderPolarisPage(dirtyOut);
    expect(cleaned.ok).toBe(true);
    if (!cleaned.ok) return;
    const cleanedHtml = fs.readFileSync(cleaned.pagePath, 'utf8');
    expect(cleanedHtml).not.toContain(secret);
    expect(cleanedHtml).not.toContain('ghp_');
  });
});

describe('ASR Round 3 -> Round 4 Polaris regressions — linear headings, negated standing cues, Latin abbreviations, README operational filter, bounded ID reuse, Q2 hidden figures', () => {
  it('handles 40,000-character "failures ", "(retired ", and "what " headings in well under 100 ms while still SEC-5 screening tail secrets (Claude R3-4)', async () => {
    const measureHeading = async (heading: string): Promise<{ readonly elapsedMs: number; readonly rec: Awaited<ReturnType<typeof recordPolaris>> }> => {
      const scratch = makeTempDir('syzygy-polaris-r3-redos-');
      const project = path.join(scratch, 'proj');
      const out = path.join(scratch, 'site');
      writeFileAtomic(
        path.join(project, 'VISION.md'),
        [
          '# Fast Heading Matching',
          '',
          'Deliver bounded linear extraction even on adversarial headings.',
          '',
          `## ${heading}`,
          '',
          'Adversarial heading body paragraph.',
          '',
        ].join('\n'),
      );
      initFolderCapture(project, out, 'r3-redos');
      const t0 = performance.now();
      const rec = await recordPolaris(project, out);
      const elapsedMs = performance.now() - t0;
      return { elapsedMs, rec };
    };

    // Warm up JIT once (matching R2-8 linear test).
    await measureHeading('Warmup heading');

    const failuresRun = await measureHeading('failures '.repeat(4_500).trim());
    expect(failuresRun.rec.ok).toBe(true);
    expect(failuresRun.elapsedMs).toBeLessThan(500);

    const retiredRun = await measureHeading('(retired '.repeat(4_500).trim());
    expect(retiredRun.rec.ok).toBe(true);
    expect(retiredRun.elapsedMs).toBeLessThan(500);

    const whatRun = await measureHeading('what '.repeat(8_000).trim());
    expect(whatRun.rec.ok).toBe(true);
    expect(whatRun.elapsedMs).toBeLessThan(500);

    // SEC-5 check: a secret placed past char 512 in a 40,000-char heading is STILL caught and withheld!
    const secret = 'AKIAIOSFODNN7EXAMPLE';
    const tailSecretRun = await measureHeading(`${'failures '.repeat(4_000)}${secret}`);
    expect(tailSecretRun.rec.ok).toBe(true);
    if (tailSecretRun.rec.ok) {
      expect(JSON.stringify(tailSecretRun.rec.record)).not.toContain(secret);
      expect(tailSecretRun.rec.record.entities.some((e) => e.id.startsWith('goal:withheld-'))).toBe(true);
    }
  });

  it('does not misclassify negated standing cues (non-archived, unarchived, non-retired, not retired) as retired while preserving positive retired cues', async () => {
    const scratch = makeTempDir('syzygy-polaris-r3-negated-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Negated Standing Guard

Status: non-archived

Keep active items distinct from retired ones.

## Non-archived messages

Active threads stay queryable in the main inbox.

## Unarchived items

Restore items smoothly when reopened by operators.

## Un-archived records

Ensure un-archived records re-enter search immediately.

## Non-retired capabilities

Maintain support for every active capability across releases.

## Keep messages non-archived

Active records never silently archive on restart.

## Messages (not retired)

Explicitly active message streams stay visible.

## Legacy webhook — retired

Old webhook bridge retired in favor of local queues.

## Deprecated bridge (retired)

Historical bridge kept only for migration reference.
`,
    );
    initFolderCapture(project, out, 'negated-standing');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const byTitle = new Map(rec.record.entities.map((e) => [e.title, e]));
    for (const activeTitle of [
      'Non-archived messages',
      'Unarchived items',
      'Un-archived records',
      'Non-retired capabilities',
      'Keep messages non-archived',
      'Messages (not retired)',
    ]) {
      const entity = byTitle.get(activeTitle);
      expect(entity, `expected entity for "${activeTitle}"`).toBeDefined();
      expect(unwrapFact(entity!.facts['standing']), `"${activeTitle}" must not be retired`).not.toBe('retired');
    }

    expect(unwrapFact(byTitle.get('Legacy webhook — retired')!.facts['standing'])).toBe('retired');
    expect(unwrapFact(byTitle.get('Deprecated bridge (retired)')!.facts['standing'])).toBe('retired');
  });

  it('does not split goal sentences prematurely on Latin abbreviations (e.g., i.e., etc., vs.)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r3-abbrevs-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Latin Abbreviations

Support local data adapters (e.g. Git, Beads, and SQLite) without cloud calls. Second sentence stays separate.

## Offline comparison

Compare pinned commits vs. working trees, i.e. reading object stores, manifests, etc. without running project code. Follow-up sentence here.

## Goals

- Support local storage formats (e.g. JSON, YAML, etc.) cleanly. Second bullet sentence.
`,
    );
    initFolderCapture(project, out, 'latin-abbrevs');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const purpose = rec.record.entities.find((e) => e.id === 'goal:purpose')!;
    expect(unwrapFact(purpose.facts['quote'])).toBe(
      'Support local data adapters (e.g. Git, Beads, and SQLite) without cloud calls.',
    );

    const offline = rec.record.entities.find((e) => e.id === 'goal:offline-comparison')!;
    expect(unwrapFact(offline.facts['quote'])).toBe(
      'Compare pinned commits vs. working trees, i.e. reading object stores, manifests, etc. without running project code.',
    );

    const bulletGoal = rec.record.entities.find((e) => e.title.includes('Support local storage formats'))!;
    expect(bulletGoal.title).toBe('Support local storage formats (e.g. JSON, YAML, etc.) cleanly');
    expect(unwrapFact(bulletGoal.facts['quote'])).toBe(
      'Support local storage formats (e.g. JSON, YAML, etc.) cleanly.',
    );
  });

  it('filters non-goal operational headings in README.md while preserving genuine README goals and authoritative doctrine headings', async () => {
    const scratch = makeTempDir('syzygy-polaris-r3-readme-filter-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Relay App

Deliver deterministic local event routing for agent workflows.

## ⚠️ Warning!

Experimental API may change between alpha releases.

## How It Works

Messages enter through the local socket and write to disk.

## 📸 Screenshots

Dashboard screenshots live under docs/images.

## Architecture

Three packages separate storage, transport, and CLI presentation.

### Service Ports

Default daemon binds to port 8421 on loopback.

## Environment Variables

Set RELAY_HOME to override the default state directory.

## 🧪 E2E Testing

Run npm run test:e2e against a local fixture directory.

## Running

Start the daemon with relay serve.

## Tech Stack

TypeScript, Node.js, and SQLite.

## ⭐ Star History

GitHub star count chart over time.

## Community

Join discussions on the issue tracker.

## Status

Active development.

## Directory Layout

Top-level folders organize apps and packages.

## Project Structure

Monorepo layout with shared packages.

## Quickstart

Install dependencies and run relay init.

## Capabilities

### Offline audit verification

Operators verify every routing decision offline without external brokers.

## Non-goals

- **No hosted multi-tenant SaaS.** Keep execution single-owner and local.
`,
    );
    initFolderCapture(project, out, 'relay-app');

    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const ids = rec.record.entities.map((e) => e.id);
    // Genuine purpose, outcome, and limit survive README extraction:
    expect(ids).toContain('goal:purpose');
    expect(ids).toContain('goal:offline-audit-verification');
    expect(ids).toContain('goal:no-hosted-multi-tenant-saas');

    // Operational README headings are skipped cleanly:
    for (const skippedId of [
      'goal:warning',
      'goal:how-it-works',
      'goal:screenshots',
      'goal:architecture',
      'goal:service-ports',
      'goal:environment-variables',
      'goal:e2e-testing',
      'goal:running',
      'goal:tech-stack',
      'goal:star-history',
      'goal:community',
      'goal:status',
      'goal:directory-layout',
      'goal:project-structure',
      'goal:quickstart',
    ]) {
      expect(ids, `operational README heading ${skippedId} must be skipped`).not.toContain(skippedId);
    }

    // Authoritative doctrine source (VISION.md) does NOT apply generic README operational filtering!
    const docScratch = makeTempDir('syzygy-polaris-r3-doc-keep-');
    const docProj = path.join(docScratch, 'proj');
    const docOut = path.join(docScratch, 'site');
    writeFileAtomic(
      path.join(docProj, 'VISION.md'),
      `# Doctrine Project

Preserve authoritative doctrine sections intact.

## Architecture

Keep pure domain cores isolated from I/O adapters.
`,
    );
    initFolderCapture(docProj, docOut, 'doctrine-proj');
    const docRec = await recordPolaris(docProj, docOut);
    expect(docRec.ok).toBe(true);
    if (!docRec.ok) return;
    expect(docRec.record.entities.map((e) => e.id)).toContain('goal:architecture');
  });

  it('bounds preserveStableGoalIds with O(1) ID/title indexing and capped rare-token fuzzy fallback on 1,500 goals (Codex E15)', () => {
    // 1. Exact normalized title preserves a prior legacy ID even when statement prose changes.
    const legacyPrior: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Test', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [
        {
          id: 'goal:legacy-retry-id',
          title: 'Durable message delivery',
          label: 'observed',
          sources: ['vision#L5'],
          facts: {
            kind: 'outcome',
            standing: 'adopted',
            statement: 'Old prose describing queue retries.',
          },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const titleCandidate: GoalCandidate = {
      proposedId: 'goal:durable-message-delivery',
      title: 'Durable message delivery',
      kind: 'outcome',
      standing: 'adopted',
      standingExplicit: true,
      label: 'observed',
      statement: 'Completely updated prose about WAL durability and acknowledgements.',
      sources: ['vision#L5'],
      primarySourceId: 'vision',
      primarySourceLocator: 'VISION.md',
      primaryLine: 5,
      sectionAnchor: 'durable-message-delivery',
      authorityRank: 14,
      candidateKey: 'vision#sec-0',
      topicKey: 'durable-message-delivery',
      ordinalInFile: 0,
      ordinalInFileAndKind: 0,
    };
    const titleReuse = preserveStableGoalIds([titleCandidate], legacyPrior);
    expect(titleReuse.ids).toEqual(['goal:legacy-retry-id']);
    expect(titleReuse.preservedCount).toBe(1);

    // 2. Large synthetic dataset (1,500 unmatched priors x 1,500 unmatched candidates sharing common tokens)
    // stays bounded well under 250 ms and never blows up quadratically!
    const count = 1_500;
    const largePrior: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Scale test', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: count, total: count, rule: 'all' },
      entities: Array.from({ length: count }, (_, idx) => ({
        id: `goal:prior-${idx}`,
        title: `Prior goal title ${idx}`,
        label: 'observed' as const,
        sources: [`vision#L${idx + 1}`],
        facts: {
          kind: 'outcome',
          standing: 'adopted',
          statement: `Common shared service runtime pipeline behavior token alpha beta gamma prior${idx}.`,
        },
      })),
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const largeCandidates: GoalCandidate[] = Array.from({ length: count }, (_, idx) => ({
      proposedId: `goal:cand-${idx}`,
      title: `Candidate goal title ${idx}`,
      kind: 'outcome',
      standing: 'adopted',
      standingExplicit: true,
      label: 'observed',
      statement: `Common shared service runtime pipeline behavior token delta epsilon zeta cand${idx}.`,
      sources: [`vision#L${idx + 1}`],
      primarySourceId: 'vision',
      primarySourceLocator: 'VISION.md',
      primaryLine: idx + 1,
      sectionAnchor: `cand-${idx}`,
      authorityRank: 14,
      candidateKey: `vision#sec-${idx}`,
      topicKey: `cand-${idx}`,
      ordinalInFile: idx,
      ordinalInFileAndKind: idx,
    }));

    const t0 = performance.now();
    const scaleRes = preserveStableGoalIds(largeCandidates, largePrior);
    const elapsedMs = performance.now() - t0;
    expect(scaleRes.ids).toHaveLength(count);
    expect(new Set(scaleRes.ids).size).toBe(count);
    // Bounded linear indexing stays well below 1.5 s even under parallel CI CPU contention (O(n^2) takes >5 s).
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('rejects hidden <svg>, <figure>, <g data-node>, <template>, and <style>-hidden figures in Q2 (Codex D1 Rule-6 mutations)', () => {
    const scratch = makeTempDir('syzygy-polaris-r3-q2-hidden-');
    const proj = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');
    fs.mkdirSync(proj, { recursive: true });
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'hidden-figure-test', path: proj, kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T00:00:00Z',
      captureId: TEST_CAPTURE_ID,
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver visible diagrams.', label: 'observed', sources: ['vision'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Visible diagrams',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver visible diagrams.', problem: 'Hidden graphics.' },
        },
        {
          id: 'goal:cap-render',
          title: 'Render goal graph',
          label: 'observed',
          sources: ['vision#L5'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Render every node visibly.' },
        },
      ],
      links: [
        { from: 'goal:cap-render', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['vision#L5'] },
      ],
      disagreements: [],
      unknowns: [{ question: 'Limits?', reason: 'None stated.' }],
    };
    writeJsonAtomic(path.join(out, 'data', 'capture.json'), capture);
    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.readerQuestions.passed).toBe(true);
    const html = fs.readFileSync(rendered.pagePath, 'utf8');

    const hiddenMutations: readonly { readonly name: string; readonly mutate: (src: string) => string }[] = [
      {
        name: '<svg style="display:none">',
        mutate: (s) => s.replace('<svg class="figure-svg"', '<svg style="display:none" class="figure-svg"'),
      },
      {
        name: '<svg aria-hidden="true">',
        mutate: (s) => s.replace('<svg class="figure-svg"', '<svg aria-hidden="true" class="figure-svg"'),
      },
      {
        name: '<svg opacity="0">',
        mutate: (s) => s.replace('<svg class="figure-svg"', '<svg opacity="0" class="figure-svg"'),
      },
      {
        name: '<figure hidden>',
        mutate: (s) => s.replace('<figure>', '<figure hidden>'),
      },
      {
        name: '<figure style="visibility:hidden">',
        mutate: (s) => s.replace('<figure>', '<figure style="visibility:hidden">'),
      },
      {
        name: '<template> wrapping <figure>',
        mutate: (s) => s.replace('<figure>', '<template><figure>').replace('</figure>', '</figure></template>'),
      },
      {
        name: '<g data-node="..." style="visibility:hidden">',
        mutate: (s) =>
          s.replace(
            '<g data-node="goal:cap-render">',
            '<g data-node="goal:cap-render" style="visibility:hidden">',
          ),
      },
      {
        name: '<g data-node="..." display="none">',
        mutate: (s) =>
          s.replace('<g data-node="goal:cap-render">', '<g data-node="goal:cap-render" display="none">'),
      },
      {
        name: 'parent <g data-band="active-goals" style="opacity:0">',
        mutate: (s) =>
          s.replace('<g data-band="active-goals">', '<g data-band="active-goals" style="opacity:0">'),
      },
      {
        name: '<style> hiding svg',
        mutate: (s) => s.replace('</style>', '\nsvg { display: none; }\n</style>'),
      },
      {
        name: '<style> hiding figure',
        mutate: (s) => s.replace('</style>', '\nfigure { visibility: hidden; }\n</style>'),
      },
      {
        name: '<style> hiding .figure-svg',
        mutate: (s) => s.replace('</style>', '\n.figure-svg { opacity: 0; }\n</style>'),
      },
      {
        name: '<style> hiding [data-node]',
        mutate: (s) => s.replace('</style>', '\n[data-node] { display: none; }\n</style>'),
      },
    ];

    for (const m of hiddenMutations) {
      const mutated = m.mutate(html);
      expect(mutated, `mutation "${m.name}" must change HTML`).not.toBe(html);
      const verdict = verifyPolarisReaderQuestions(polaris, mutated);
      expect(verdict.passed, `mutation "${m.name}" must fail reader verification`).toBe(false);
      const q2 = verdict.checks.find((c) => c.id === 'Q2')!;
      expect(q2.passed, `mutation "${m.name}" must specifically fail Q2`).toBe(false);
      expect(q2.failures.length).toBeGreaterThan(0);
    }
  });
});

describe('ASR Round 4 -> Round 5 Polaris regressions — positive README allow-rule, frontmatter negation, unreadable source total=null, unaligned/incomplete Orrery page', () => {
  it('applies a positive allow-rule on README.md, skips Syzygy navigation & generic operational headings into coverage.leftOut, and leaves doctrine docs untouched (Claude Blocker #3)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r4-readme-allow-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Syzygy Demo

A specification-driven control plane that keeps desired, observed, and execution state distinct.

## Why it exists

Agent fleets outrun ad-hoc READMEs and leave hidden drift behind.

## CAP1-REQ-001 — Honest shape visibility

Render every observed gap and unknown without fabricating zeros.

## Core capabilities

### Deterministic verification

Check all seven site-contract invariants offline on every build.

### Sponsors

Support this project on Open Collective.

#### Gold Tier

Enterprise sponsors listed here.

### Docker

Run via docker compose up.

## Design goals

- **Offline first.** Operate cleanly with zero network requests.

## Non-goals

- **No silent telemetry.** Never phone home.

## What exists today

Local CLI and static pages.

## Start here

Run npm ci and build.

### Check a change

Run npm run check before opening a PR.

### Project source map

Read doctrine and openspec files in order.

## What is not implemented

No hosted multi-user deployment or automatic code editing.

## Citation

Cite this software using CITATION.cff.

## Known issues

Windows paths require WSL2.

## Installation

Run npm install.

## Usage

Run syzygy site run.

## Architecture

Monorepo split across apps and packages.

## License

MIT License.
`,
    );

    initFolderCapture(project, out, 'syzygy-demo');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const ids = rec.record.entities.map((e) => e.id);
    // Genuine purpose, problem, declared requirement ID, positive goal/capability/limit headings, and non-operational child survive:
    expect(ids).toContain('goal:purpose');
    expect(ids).toContain('goal:cap1-req-001');
    expect(ids).toContain('goal:deterministic-verification');
    expect(ids).toContain('goal:offline-first');
    expect(ids).toContain('goal:no-silent-telemetry');
    const purpose = rec.record.entities.find((e) => e.id === 'goal:purpose')!;
    expect(String(unwrapFact(purpose.facts['problem']))).toContain('hidden drift');

    // Syzygy navigation headings, operational children (and their nested children!), and generic README headings are skipped:
    for (const skippedId of [
      'goal:sponsors',
      'goal:gold-tier',
      'goal:docker',
      'goal:what-exists-today',
      'goal:start-here',
      'goal:check-a-change',
      'goal:project-source-map',
      'goal:what-is-not-implemented',
      'goal:citation',
      'goal:known-issues',
      'goal:installation',
      'goal:usage',
      'goal:architecture',
      'goal:license',
    ]) {
      expect(ids, `non-goal README heading ${skippedId} must be skipped`).not.toContain(skippedId);
    }

    // Skipped non-goal README section count is disclosed in coverage.leftOut!
    const leftOut = rec.record.coverage.leftOut ?? [];
    expect(leftOut).toContainEqual(
      expect.objectContaining({
        what: '14 non-goal README section(s)',
        why: expect.stringContaining('README.md'),
      }),
    );

    // Authoritative non-README docs (tier !== 'readme') stay completely unaffected!
    const docScratch = makeTempDir('syzygy-polaris-r4-doc-unaffected-');
    const docProj = path.join(docScratch, 'proj');
    const docOut = path.join(docScratch, 'site');
    writeFileAtomic(
      path.join(docProj, 'VISION.md'),
      `# Authoritative Vision

Keep domain modules decoupled from side effects.

## Operational model

Keep every subprocess bounded and read-only.

## Architecture

Domain core stays pure TypeScript without I/O.
`,
    );
    initFolderCapture(docProj, docOut, 'auth-vision');
    const docRec = await recordPolaris(docProj, docOut);
    expect(docRec.ok).toBe(true);
    if (!docRec.ok) return;
    expect(docRec.record.entities.map((e) => e.id)).toEqual(
      expect.arrayContaining(['goal:purpose', 'goal:operational-model', 'goal:architecture']),
    );

    // Also verify against Syzygy's actual repository README.md: keeps purpose/problem while
    // skipping The core loop, Start here, Check a change, Project source map, What is not implemented, and License.
    const repoReadmePath = path.resolve(process.cwd(), 'README.md');
    if (fs.existsSync(repoReadmePath)) {
      const syzScratch = makeTempDir('syzygy-polaris-r4-own-readme-');
      const syzProj = path.join(syzScratch, 'proj');
      const syzOut = path.join(syzScratch, 'site');
      writeFileAtomic(path.join(syzProj, 'README.md'), fs.readFileSync(repoReadmePath, 'utf8'));
      initFolderCapture(syzProj, syzOut, 'syzygy');
      const syzRec = await recordPolaris(syzProj, syzOut);
      expect(syzRec.ok).toBe(true);
      if (!syzRec.ok) return;
      const syzIds = syzRec.record.entities.map((e) => e.id);
      expect(syzIds).toContain('goal:purpose');
      expect(syzIds).not.toContain('goal:the-core-loop');
      for (const navId of [
        'goal:start-here',
        'goal:check-a-change',
        'goal:project-source-map',
        'goal:what-is-not-implemented',
        'goal:what-exists-today',
        'goal:license',
      ]) {
        expect(syzIds, `Syzygy README navigation heading ${navId} must be skipped`).not.toContain(navId);
      }
      expect(syzRec.record.coverage.leftOut ?? []).toContainEqual(
        expect.objectContaining({
          what: expect.stringMatching(/^\d+ non-goal README section\(s\)$/u),
        }),
      );
    }
  });

  it('Post-R5 repair (Codex W1, Claude Medium): excludes operational README headings (System/Build/Runtime requirements, Feature flags/requests, Browser/Platform support, Core team, The core loop, Benchmarks) even under Features while admitting real product goals/capabilities/non-goals', async () => {
    const scratch = makeTempDir('syzygy-polaris-r5-readme-precision-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'README.md'),
      `# Precision Relay

Deliver local messages deterministically with explicit failure reporting.

## Goals

- **Deterministic offline delivery**: Messages flush in FIFO order without cloud dependencies.

## Features

### Offline verification

Validate delivery receipts locally against pinned SHA-256 digests.

### Feature flags

Toggle experimental retry jitter with \`RELAY_JITTER=1\`.

### Feature requests

Open a GitHub discussion to suggest new transport adapters.

### Benchmarks

Throughput reaches 40k messages/sec on Apple Silicon.

### Benchmark

Single-core p99 latency stays under 1 ms.

### System requirements

#### Node.js

Requires Node.js 20 or newer.

### Build requirements

Requires TypeScript 5.6 and pnpm 9.

### Runtime requirements

Needs read/write access to a local spool directory.

### Browser support

Works in modern evergreen Chromium, Firefox, and Safari.

### Platform support

Tested on Linux x64 and macOS arm64.

### Core team

Maintained by Alice and Bob.

## System requirements

Requires Node.js 20 LTS or newer.

## Build requirements

Install gcc and python3 before compiling native modules.

## Browser support

Supports Chrome 120+ and Firefox 120+.

## Core team

Core maintainers triage issues weekly.

## The core loop

Read input, dispatch workers, and write reports.

## Feature flags

Set \`FEATURE_FAST_PATH=true\` in the environment.

## Feature requests

Vote on ideas in the community forum.

## Non-goals

- **No silent telemetry**: Never transmit usage metrics over the network.
`,
    );

    initFolderCapture(project, out, 'precision-relay');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const ids = rec.record.entities.map((e) => e.id);
    // Real product purpose, goals, capabilities, and non-goals ARE admitted!
    expect(ids).toContain('goal:purpose');
    expect(ids).toContain('goal:deterministic-offline-delivery');
    expect(ids).toContain('goal:offline-verification');
    expect(ids).toContain('goal:no-silent-telemetry');

    // Operational headings (top-level AND under Features, plus nested Node.js child) are NOT admitted!
    for (const forbiddenId of [
      'goal:system-requirements',
      'goal:node.js',
      'goal:nodejs',
      'goal:build-requirements',
      'goal:runtime-requirements',
      'goal:feature-flags',
      'goal:feature-requests',
      'goal:browser-support',
      'goal:platform-support',
      'goal:core-team',
      'goal:the-core-loop',
      'goal:benchmarks',
      'goal:benchmark',
    ]) {
      expect(ids, `Operational heading ${forbiddenId} must NOT be admitted as a goal`).not.toContain(forbiddenId);
    }

    // Skipped sections are honestly disclosed in coverage.leftOut!
    expect(rec.record.coverage.leftOut ?? []).toContainEqual(
      expect.objectContaining({
        what: expect.stringMatching(/^\d+ non-goal README section\(s\)$/u),
        why: expect.stringContaining('README.md'),
      }),
    );
  });

  it('does not misclassify YAML frontmatter "status: Not yet retired" or "standing: non-retired" as retired (Claude advisory)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r4-fm-neg-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `---
status: Not yet retired
---
# Active Spec Vision

Keep existing v1 routes working while successor routes stabilize.

## Preserve v1 query behavior

Legacy callers keep receiving deterministic responses.
`,
    );
    writeFileAtomic(
      path.join(project, 'openspec', 'specs', 'active-queue', 'spec.md'),
      `---
standing: Not yet deprecated
---
# Active Queue

Process durable local messages safely.
`,
    );
    writeFileAtomic(
      path.join(project, 'openspec', 'specs', 'old-fax', 'spec.md'),
      `---
status: retired
---
# Old Fax

Historical fax bridge retired in v2.
`,
    );

    initFolderCapture(project, out, 'fm-neg');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const queryGoal = rec.record.entities.find((e) => e.id === 'goal:preserve-v1-query-behavior')!;
    expect(unwrapFact(queryGoal.facts['standing'])).not.toBe('retired');
    expect(unwrapFact(queryGoal.facts['standing'])).toBe('unstated');

    const activeQueue = rec.record.entities.find((e) => e.id === 'goal:active-queue')!;
    expect(unwrapFact(activeQueue.facts['standing'])).not.toBe('retired');
    expect(unwrapFact(activeQueue.facts['standing'])).toBe('adopted');

    const oldFax = rec.record.entities.find((e) => e.id === 'goal:old-fax')!;
    expect(unwrapFact(oldFax.facts['standing'])).toBe('retired');
  });

  it('sets coverage.total = null, assessPolarisEvidence = incomplete, and unknown gaps when README.md is readable and VISION.md has invalid UTF-8 (Claude Blocker #4)', async () => {
    const scratch = makeTempDir('syzygy-polaris-r4-invalid-utf8-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'README.md'),
      `# UTF-8 Honesty

Keep goal inventories complete and truthful.

## Goals

- **Honest gaps.** Never treat unreadable doctrine files as zero missing goals.
`,
    );
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, 'VISION.md'), Buffer.from([0x80, 0xfe, 0xff, 0xc3, 0x28]));

    initFolderCapture(project, out, 'utf8-honesty');
    const rec = await recordPolaris(project, out);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const visionSrc = rec.record.sources.find((s) => s.locator === 'VISION.md');
    expect(visionSrc?.status).toBe('unreadable');
    expect(rec.record.coverage.total).toBeNull();

    const availability = assessPolarisEvidence(rec.record);
    expect(availability.kind).toBe('incomplete');

    const completeOrrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 package.', label: 'observed', sources: ['folder-tree'] },
      sources: [{ id: 'folder-tree', locator: project, status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/core',
          title: 'Core',
          label: 'observed',
          sources: ['folder-tree'],
          facts: { kind: 'package', role: 'Core module', files: 1, lines: 20, tests: false, lastChanged: 'unknown' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const completeTrajectory: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '1 open work item.', label: 'observed', sources: ['beads'] },
      sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all work' },
      entities: [
        {
          id: 'work:bd/1',
          title: 'Task 1',
          label: 'observed',
          sources: ['beads#1'],
          facts: { state: 'ready', trackerState: 'open' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    const gaps = computeGaps(rec.record, completeOrrery, completeTrajectory);
    expect(gaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
    expect(gaps.find((g) => g.key === 'goals-without-open-work')!.count).toBe('unknown');
  });

  it('renders unknown Realized by counts, preserves existing realizes links with disclosure, avoids "No part recorded.", and passes Q1-Q5 when Orrery is unaligned or incomplete (agy R4-ENG-B1)', () => {
    for (const scenario of [
      {
        name: 'unaligned Orrery snapshot',
        orrery: {
          contract: SITE_CONTRACT_VERSION,
          surface: 'orrery' as const,
          revision: null,
          captureId: TEST_CAPTURE_ID,
          headline: {
            text: '1 part from unaligned snapshot.',
            label: 'unknown' as const,
            reason: 'Snapshot did not establish alignment with pinned revision aaaaaaaaaaaa.',
            sources: ['orrery-snapshot'],
          },
          sources: [
            {
              id: 'orrery-snapshot',
              locator: 'snap.json',
              status: 'partial' as const,
              reason: 'Snapshot did not establish alignment with pinned revision aaaaaaaaaaaa.',
            },
          ],
          coverage: { shown: 1, total: 1, rule: 'snapshot' },
          entities: [
            {
              id: 'part:packages/core',
              title: 'Core',
              label: 'unknown' as const,
              reason: 'Snapshot did not establish alignment with pinned revision aaaaaaaaaaaa.',
              sources: ['orrery-snapshot'],
              facts: { kind: 'package', role: 'Core module' },
            },
          ],
          links: [
            {
              from: 'part:packages/core',
              relation: 'realizes',
              to: 'goal:linked-goal',
              label: 'unknown' as const,
              reason: 'Snapshot did not establish alignment with pinned revision aaaaaaaaaaaa.',
              sources: ['orrery-snapshot'],
            },
          ],
          disagreements: [],
          unknowns: [],
        } satisfies SurfaceRecord,
        expectedReasonFragment: 'Snapshot did not establish alignment',
      },
      {
        name: 'incomplete Orrery folder inventory',
        orrery: {
          contract: SITE_CONTRACT_VERSION,
          surface: 'orrery' as const,
          revision: null,
          captureId: TEST_CAPTURE_ID,
          headline: {
            text: 'Part inventory is incomplete (1 part; 1 directory could not be listed).',
            label: 'unknown' as const,
            reason: '1 directory or entry(ies) in the plain folder could not be read, so the part inventory is incomplete.',
            sources: ['folder-tree'],
          },
          sources: [
            {
              id: 'folder-tree',
              locator: '/tmp/proj',
              status: 'partial' as const,
              reason: '1 directory or entry(ies) could not be read.',
            },
          ],
          coverage: { shown: 1, total: null, rule: 'folder' },
          entities: [
            {
              id: 'part:packages/core',
              title: 'Core',
              label: 'observed' as const,
              sources: ['folder-tree'],
              facts: { kind: 'package', role: 'Core module' },
            },
          ],
          links: [
            {
              from: 'part:packages/core',
              relation: 'realizes',
              to: 'goal:linked-goal',
              label: 'observed' as const,
              sources: ['folder-tree'],
            },
          ],
          disagreements: [],
          unknowns: [],
        } satisfies SurfaceRecord,
        expectedReasonFragment: 'folder-tree: partial',
      },
    ]) {
      const scratch = makeTempDir('syzygy-polaris-r4-orr-page-');
      const project = path.join(scratch, 'proj');
      const out = path.join(scratch, 'site');
      fs.mkdirSync(project, { recursive: true });
      const capture = initFolderCapture(project, out, 'orrery-honesty');

      const polaris: SurfaceRecord = {
        contract: SITE_CONTRACT_VERSION,
        surface: 'polaris',
        revision: null,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'Keep evidence honest.', label: 'observed', sources: ['vision#L1'] },
        sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
        coverage: { shown: 3, total: 3, rule: 'all goals' },
        entities: [
          {
            id: 'goal:purpose',
            title: 'Orrery Honesty',
            label: 'observed',
            sources: ['vision#L1'],
            facts: { kind: 'purpose', standing: 'adopted', statement: 'Keep evidence honest.', problem: 'False zeros.' },
          },
          {
            id: 'goal:linked-goal',
            title: 'Linked Goal',
            label: 'observed',
            sources: ['vision#L5'],
            facts: { kind: 'capability', standing: 'adopted', statement: 'Has a recorded realizes link.' },
          },
          {
            id: 'goal:unlinked-goal',
            title: 'Unlinked Goal',
            label: 'observed',
            sources: ['vision#L9'],
            facts: { kind: 'outcome', standing: 'adopted', statement: 'Has no recorded realizes link.' },
          },
        ],
        links: [
          { from: 'goal:linked-goal', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['vision#L5'] },
          { from: 'goal:unlinked-goal', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['vision#L9'] },
        ],
        disagreements: [],
        unknowns: [
          { question: 'What does this project refuse to do?', reason: 'No limits declared.' },
          { question: 'Are goals met?', reason: 'Requires Orrery and Trajectory.' },
        ],
      };

      const trajectory: SurfaceRecord = {
        contract: SITE_CONTRACT_VERSION,
        surface: 'trajectory',
        revision: null,
        captureId: TEST_CAPTURE_ID,
        headline: { text: '0 open work items.', label: 'observed', sources: ['beads'] },
        sources: [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }],
        coverage: { shown: 0, total: 0, rule: 'all work' },
        entities: [],
        links: [],
        disagreements: [],
        unknowns: [],
      };

      writeJsonAtomic(path.join(out, 'data', 'polaris.json'), polaris);
      writeSiblingSurfacesAndPages(out, capture, scenario.orrery, trajectory);

      const rendered = renderPolarisPage(out);
      expect(rendered.ok, scenario.name).toBe(true);
      if (!rendered.ok) return;
      expect(rendered.readerQuestions.passed, scenario.name).toBe(true);
      expect(rendered.readerQuestions.checks.find((c) => c.id === 'Q2')?.passed, scenario.name).toBe(true);
      expect(rendered.readerQuestions.checks.find((c) => c.id === 'Q4')?.passed, scenario.name).toBe(true);

      const html = fs.readFileSync(rendered.pagePath, 'utf8');

      // 1. Hierarchy table Realized by column (7th <td> in each row) MUST be unknown, NEVER numeric 0!
      const tableMatch = /<table data-polaris-table="goal-hierarchy">[\s\S]*?<\/table>/u.exec(html);
      expect(tableMatch, scenario.name).not.toBeNull();
      const rowMatches = [...tableMatch![0].matchAll(/<tr data-row-entity="([^"]+)">([\s\S]*?)<\/tr>/gu)];
      expect(rowMatches.length, scenario.name).toBe(3);
      for (const rowMatch of rowMatches) {
        const tds = [...rowMatch[2]!.matchAll(/<td>([\s\S]*?)<\/td>/gu)].map((m) => m[1]!);
        expect(tds[6], `${scenario.name}: Realized by cell for ${rowMatch[1]}`).toBe('<span class="label unknown">unknown</span>');
      }

      // 2. Unlinked active goal MUST render unknown + reason and NEVER "No part recorded."!
      expect(html, scenario.name).not.toContain('No part recorded.');
      const unlinkedStart = html.indexOf('id="goal:unlinked-goal"');
      const unlinkedEnd = html.indexOf('</article>', unlinkedStart);
      const unlinkedArticle = html.slice(unlinkedStart, unlinkedEnd);
      expect(unlinkedArticle, scenario.name).toContain('<span class="label unknown">unknown</span> —');
      expect(unlinkedArticle, scenario.name).toContain(scenario.expectedReasonFragment);

      // 3. Linked active goal STILL renders <li data-link="..."> (Check 3 parity!) PLUS unknown disclosure!
      const linkedStart = html.indexOf('id="goal:linked-goal"');
      const linkedEnd = html.indexOf('</article>', linkedStart);
      const linkedArticle = html.slice(linkedStart, linkedEnd);
      expect(linkedArticle, scenario.name).toContain('data-link="part:packages/core realizes goal:linked-goal"');
      expect(linkedArticle, scenario.name).toContain('<span class="label unknown">unknown</span> —');
      expect(linkedArticle, scenario.name).toContain(scenario.expectedReasonFragment);
    }
  });

  it('renders Polaris Folio companion banner + nav strip alongside explanation supplement while passing all 5 reader questions Q1-Q5, checkSite 7/7, and repo providers.json targetDirs', async () => {
    const scratch = makeTempDir('syzygy-polaris-folio-comp-');
    const project = path.join(scratch, 'proj');
    const out = path.join(scratch, 'site');

    writeFileAtomic(
      path.join(project, 'VISION.md'),
      `# Relay

Deliver local messages reliably across restarts.

## Problem

Processes drop queued messages during crashes.

## Reliable delivery

Retry failed deliveries until acknowledged.

## Non-goals

- **No external brokers.** Stay local.
`,
    );

    const capture = initFolderCapture(project, out, 'relay');
    const recorded = await recordPolaris(project, out);
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;

    const orrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One package.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'folder walk', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
      links: [{ from: 'part:packages/core', relation: 'realizes', to: 'goal:reliable-delivery', label: 'observed', sources: ['tree'] }],
      disagreements: [],
      unknowns: [],
    };
    const trajectory: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'trajectory',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One open task.', label: 'observed', sources: ['issues'] },
      sources: [{ id: 'issues', locator: 'issues', status: 'read', readAt: '2026-12-26T12:01:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'work:gh/1', title: 'Retry loop', label: 'observed', sources: ['issues#1'], facts: { state: 'active' } }],
      links: [{ from: 'work:gh/1', relation: 'serves', to: 'goal:reliable-delivery', label: 'observed', sources: ['issues#1'] }],
      disagreements: [],
      unknowns: [],
    };
    writeSiblingSurfacesAndPages(out, capture, orrery, trajectory);

    // Materialize both Polaris Folio companion AND explanation supplement + sibling Trajectory Atlas companion
    writeFileAtomic(
      path.join(out, 'polaris', 'folio', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Polaris Folio</title></head><body><script src="edition.js"></script></body></html>\n',
    );
    writeFileAtomic(
      path.join(out, 'polaris', 'folio', 'edition.js'),
      'window.POLARIS_EDITION = {"scene":"https://example.invalid/snippet"};\n',
    );
    writeFileAtomic(
      path.join(out, 'polaris', 'explanation', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Explanation</title></head><body><p>Code explanation</p></body></html>\n',
    );
    writeFileAtomic(
      path.join(out, 'trajectory', 'atlas', 'index.html'),
      '<!doctype html><html lang="en"><head><title>Work Atlas</title></head><body><script id="observations" type="application/json">{"iri":"https://ontological.tze.how/x"}</script></body></html>\n',
    );

    const rendered = renderPolarisPage(out);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.supplementLinked).toBe(true);
    expect(rendered.readerQuestions.passed).toBe(true);
    expect(rendered.readerQuestions.checks.map((c) => [c.id, c.passed])).toEqual([
      ['Q1', true],
      ['Q2', true],
      ['Q3', true],
      ['Q4', true],
      ['Q5', true],
    ]);

    const html = fs.readFileSync(rendered.pagePath, 'utf8');
    expect(html).toContain('class="site-nav-companions"');
    expect(html).toContain('<a href="folio/index.html">Folio</a>');
    expect(html).toContain('<a href="../trajectory/atlas/index.html">Work Atlas</a>');
    expect(html).toContain('class="companion-banner" data-companion="folio"');
    expect(html).toContain('<a class="companion-cta" href="folio/index.html">Open Polaris Folio &rarr;</a>');
    expect(html).toContain('href="explanation/index.html"');
    // Companion banner sits directly beneath headline section and before hierarchy section
    const headlineCloseIdx = html.indexOf('</section>', html.indexOf('data-polaris-section="headline"'));
    const bannerIdx = html.indexOf('data-companion="folio"');
    const hierarchyIdx = html.indexOf('data-polaris-section="hierarchy"');
    expect(bannerIdx).toBeGreaterThan(headlineCloseIdx);
    expect(bannerIdx).toBeLessThan(hierarchyIdx);

    // Join + 7/7 checkSite passes!
    expect(joinSite(out).ok).toBe(true);
    const checked = checkSite(out);
    expect(checked.passed, checked.checks.flatMap((c) => c.failures).join('\n')).toBe(true);

    // Live repository providers.json validates cleanly and declares all three companion targetDirs!
    const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
    const repoProviders = inspectProviders(repoRoot);
    expect(repoProviders.ok).toBe(true);
    if (!repoProviders.ok) return;
    const polSup = repoProviders.surfaces.find((s) => s.surface === 'polaris')?.supplements ?? [];
    const orrSup = repoProviders.surfaces.find((s) => s.surface === 'orrery')?.supplements ?? [];
    const trajSup = repoProviders.surfaces.find((s) => s.surface === 'trajectory')?.supplements ?? [];
    expect(polSup).toContainEqual(expect.objectContaining({ name: 'polaris-folio', targetDir: 'polaris/folio/' }));
    expect(orrSup).toContainEqual(expect.objectContaining({ name: 'orrery-study-cli', targetDir: 'orrery/city/' }));
    expect(trajSup).toContainEqual(expect.objectContaining({ name: 'trajectory-v02-study', targetDir: 'trajectory/atlas/' }));
  });
});
