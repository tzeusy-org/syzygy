// Hermetic unit tests for Polaris deterministic extraction, credential withholding,
// stable goal ID preservation, disagreement detection, page rendering, and reader questions.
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
        .join('\n')}`,
  });

  const trajectoryHtml = renderPageShell({
    capture,
    page: 'trajectory',
    title: `${capture.project.name} — Trajectory`,
    assetPrefix: '..',
    bodyHtml: `<section class="headline-panel"><p class="headline-answer" data-headline>${trajectory.headline.text} <span class="label ${trajectory.headline.label}">${trajectory.headline.label}</span></p></section>
      ${trajectory.entities
        .map((work) => {
          const items = [
            ...trajectory.links
              .filter((l) => l.relation === 'serves' && l.from === work.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a></li>`),
            ...trajectory.links
              .filter((l) => l.relation === 'touches' && l.from === work.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../orrery/index.html#${l.to}">${l.to}</a></li>`),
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

## Verified offline bundles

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
    // Reworded headings preserved their exact prior goal:<id>s!
    expect(byTitle.get('Guarantee durable message delivery')).toBe('goal:retry-failed-deliveries');
    expect(byTitle.get('Instant crash recovery')).toBe('goal:recover-queue-on-restart');
    expect(byTitle.get('Never open outbound network sockets')).toBe('goal:no-external-network-calls');
    // Genuinely new goal received its own fresh distinct ID!
    expect(byTitle.get('Export audit trails')).toBe('goal:export-audit-trails');
    // Zero duplicate IDs
    const uniqueIds = new Set(second.record.entities.map((e) => e.id));
    expect(uniqueIds.size).toBe(second.record.entities.length);
    expect(second.preservedIds).toBeGreaterThanOrEqual(4);
  });

  it('preserveStableGoalIds matches by content even when a new heading is inserted above a reworded goal', () => {
    const prior: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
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
      headline: { text: 'Keep evidence honest.', label: 'observed', sources: ['readme#L3'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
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
      },
    });
    const inspected = inspectProviders(root);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    const polaris = inspected.surfaces[0]!;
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
    const out = makeTempDir('syzygy-polaris-q2-order-');
    const capture: CaptureRecord = {
      contract: 1,
      project: { name: 'child-first', path: out, kind: 'folder' },
      revision: null,
      uncommitted: null,
      behindRemote: null,
      capturedAt: '2026-12-26T00:00:00Z',
      madeBy: { tool: 'syzygy', provider: 'none' },
    };
    writeJsonAtomic(path.join(out, 'data', 'capture.json'), capture);
    const polaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: null,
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
