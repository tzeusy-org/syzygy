import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { FIXTURE_SCREEN, LATER, PLANTED_SECRET, REAL_ROOT, fixtureSources, fullFixtureRun, makeClone, type FullRunStep } from './full-run.testkit.js';
import { runDossierCli } from './cli.js';
import { NEWCOMER_EXCLUDED_PAGES } from './newcomer-probe.js';
import type { DossierRenderer } from './render.js';
import { newcomerProbeLine } from './status.js';
import { seenSessionIds } from './review.js';
import { WITHHELD_VERDICT_BYTES } from './verdict-screen.js';

// syzygy-fnry.7, REQ-polaris-generation-035 version 2.82, through the ordinary steps with a scripted stand-in reader: no model runs. The
// newcomer session is handed the rendered pages alone, answers six of the seven questions with the page locations it used, and the
// render after its answers are checked states them on the review page, the seventh Unknown, every grade Unknown, readiness unchanged.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const SECTION = /<section\b[^>]*\bid="([^"]+)"/u;

let run: string;
let clone: string;
let steps: readonly FullRunStep[];
let handed: { directory: string; entries: string[]; packet: Doc } | undefined;
beforeAll(async () => {
  const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  const renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
  const dir = tempDir('dossier-newcomer-');
  const made = makeClone(path.join(dir, 'repo'));
  clone = made.clone;
  const out = await fullFixtureRun({
    clone, commit: made.commit, stateRoot: path.join(dir, 'state'), renderer,
    newcomer: (packet, packetSha256) => {
      const located = (packet['files'] as { path: string; content: string }[]).flatMap((file) => { const match = SECTION.exec(file.content); return match === null ? [] : [{ page: file.path, sectionId: match[1]! }]; });
      const where = located[0]!;
      return {
        schema: 'polaris-dossier-newcomer-answers/1', packetSha256, sessionId: 'newcomer-1',
        answers: (packet['questions'] as { id: string }[]).map(({ id }) => (id === 'uncertainty'
          ? { questionId: id, kind: 'cannot-answer', reason: 'No page names an open question.', attemptedPaths: [where.page] }
          : { questionId: id, kind: 'answered', text: `Stand-in answer to ${id}.`, citations: [where], attemptedPaths: [where.page] })),
      };
    },
  });
  run = out.run;
  steps = out.steps;
  const prompt = steps.find((step) => step.argv.includes('newcomer') && step.argv[0] === 'session-prompt')!;
  const directory = (JSON.parse(prompt.stdout) as Doc)['directory'] as string;
  handed = { directory, entries: fs.readdirSync(directory).sort(), packet: JSON.parse(fs.readFileSync(path.join(directory, 'packet.json'), 'utf8')) as Doc };
}, 240_000);

const lastSite = (): string => {
  const renders = steps.filter((step) => step.argv[0] === 'render');
  return (JSON.parse(renders[renders.length - 1]!.stdout) as Doc)['site'] as string;
};

describe('the newcomer reader probe, end to end with a stand-in reader (version 2.82)', () => {
  it('hands the session its packet of reading pages, and none of the run\'s account and report pages, the clone\'s path or the machine view', () => {
    expect(handed!.entries).toEqual(['packet.json', 'packet.sha256', 'verdict.json']);
    const files = handed!.packet['files'] as { path: string; content: string }[];
    expect(files.length).toBeGreaterThan(0);
    expect(files.some((file) => file.path.startsWith('sources/'))).toBe(true);
    for (const file of files) {
      expect(NEWCOMER_EXCLUDED_PAGES.has(file.path), file.path).toBe(false);
      expect(file.path.endsWith('.html'), file.path).toBe(true);
      expect(file.content, file.path).not.toContain('data-review-status-region');
    }
    const bytes = fs.readFileSync(path.join(handed!.directory, 'packet.json'), 'utf8');
    expect(bytes).not.toContain(clone);
    // The run directory is named once, in the check command the criteria give the session to run; the packet carries nothing from it.
    expect(bytes.split(run).length - 1).toBe(1);
    expect(bytes).toContain(`syzygy dossier review-check ${run} --kind newcomer`);
    expect(bytes).not.toContain('"reviewStatus"');
  });

  it('checks the answers, records the launch form, and the render after shows them on the review page alone', () => {
    const check = steps.find((step) => step.argv[0] === 'review-check' && step.argv.includes('newcomer'))!;
    expect((JSON.parse(check.stdout) as Doc)['outcome']).toBe('validated');
    expect((JSON.parse(check.stdout) as Doc)['observed']).toMatchObject({ verdictNamesPacket: true, citationsResolve: true, label: 'Observed' });
    // Version 2.98: the report says that keeping to each question's read is Inferred.
    expect((JSON.parse(check.stdout) as Doc)['inferred']['basis']).toContain('that the reader answered each question from its own read (30 seconds, 5 minutes or everything) and nothing deeper: Syzygy checks only that a shorter-read citation names a section that read shows (Observed, as reported) (version 2.98)');
    const site = lastSite();
    const review = fs.readFileSync(path.join(site, 'review.html'), 'utf8');
    expect(review).toContain('Newcomer reader probe: one counts');
    expect(review).toContain('the reader answered 6 of 7 questions');
    expect(review).toContain('Newcomer answer, purpose (read for 30 seconds): Stand-in answer to purpose. (from ');
    // Version 2.98: the counted answers by read; this fixture's draft marks no reading depth.
    expect(review).toContain('the reader answered 6 of 7 questions (by read: 30 seconds 3 of 4, 5 minutes 2 of 2, everything 1 of 1, and no page marks a reading depth, so every read was the whole page), each answer');
    expect(review).toContain('Newcomer answer, an uncertainty (read for 30 seconds): Unknown, the reader could not answer: No page names an open question; grade Unknown (not-graded).');
    expect(review).toContain('; grade Unknown (not-graded)).');
    const index = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
    expect(index).toContain('Newcomer reader probe: one counts');
    expect(index).not.toContain('Newcomer answer, purpose');
  });

  it('records each answer in the machine view, the unanswered one Unknown, and never changes readiness', () => {
    const machine = JSON.parse(fs.readFileSync(path.join(lastSite(), 'machine.json'), 'utf8')) as Doc;
    const status = machine['reviewStatus'] as { id: string; label: string; text: string }[];
    const answers = status.filter((item) => item.id.startsWith('review-status/newcomer/'));
    expect(answers.map((item) => item.label)).toEqual(['Inferred', 'Inferred', 'Inferred', 'Inferred', 'Inferred', 'Inferred', 'Unknown']);
    const probe = status.find((item) => item.id === 'review-status/newcomer')!;
    expect(probe.text).toContain('never blocks the run and never makes it ready');
    const report = JSON.parse(steps[steps.length - 1]!.stdout) as Doc;
    expect(report['reviewsStillRequired']).toEqual(['inventory', 'fidelity review', 'rendered-design review']);
    expect(report['newcomerProbe']).toContain('by its own answers the reader answered 6 of 7 questions (by read: 30 seconds 3 of 4, 5 minutes 2 of 2, everything 1 of 1), the rest Unknown, every answer ungraded (Inferred');
  });

  it('knows every session of the run that has seen the project, so none can answer as a newcomer', () => {
    expect([...seenSessionIds(run)]).toEqual([
      ['authoring-session-1', 'the authoring session'], ['inventory-1', 'the inventory session'],
      ['design-reviewer-1', 'a rendered-design review session'], ['reviewer-1', 'a fidelity review session'],
    ]);
  });

  // Last in this block: it alters the frozen answers of the shared run.
  it('states the count only from frozen answers that still have the digest their check recorded', () => {
    expect(newcomerProbeLine(run)).toContain('the reader answered 6 of 7 questions');
    const frozen = fs.readdirSync(path.join(run, 'reviews')).filter((name) => /^newcomer-verdict-[0-9]+\.json$/u.test(name));
    expect(frozen).toHaveLength(1);
    const file = path.join(run, 'reviews', frozen[0]!);
    fs.chmodSync(file, 0o600);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"cannot-answer"', '"answered"'));
    expect(newcomerProbeLine(run)).toMatch(/^Newcomer reader probe: Unknown; the frozen newcomer answers [0-9]+ cannot be read or no longer have the digest their check recorded/u);
  });
});

describe('a page change outside the region retires the newcomer answers (version 2.82)', () => {
  let retiredSite: string;
  beforeAll(async () => {
    const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
    const base = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
    // After the reader answers, every later render adds one comment to the index page's body, outside the review-status region.
    let changed = false;
    const renderer: DossierRenderer = (input) => {
      const { files } = base(input);
      if (!changed) return { files };
      const next = new Map(files);
      next.set('index.html', files.get('index.html')!.replace('</body>', '<!-- a later edition -->\n</body>'));
      return { files: next };
    };
    const dir = tempDir('dossier-newcomer-retired-');
    const made = makeClone(path.join(dir, 'repo'));
    const out = await fullFixtureRun({
      clone: made.clone, commit: made.commit, stateRoot: path.join(dir, 'state'), renderer,
      newcomer: (packet, packetSha256) => {
        const located = (packet['files'] as { path: string; content: string }[]).flatMap((file) => { const match = SECTION.exec(file.content); return match === null ? [] : [{ page: file.path, sectionId: match[1]! }]; });
        const where = located[0]!;
        changed = true;
        return {
          schema: 'polaris-dossier-newcomer-answers/1', packetSha256, sessionId: 'newcomer-1',
          answers: (packet['questions'] as { id: string }[]).map(({ id }) => ({ questionId: id, kind: 'answered', text: `Stand-in answer to ${id}.`, citations: [where], attemptedPaths: [where.page] })),
        };
      },
    });
    const renders = out.steps.filter((step) => step.argv[0] === 'render');
    retiredSite = (JSON.parse(renders[renders.length - 1]!.stdout) as Doc)['site'] as string;
  }, 240_000);

  it('states the probe and every question Unknown at the render whose pages changed', () => {
    const review = fs.readFileSync(path.join(retiredSite, 'review.html'), 'utf8');
    expect(fs.readFileSync(path.join(retiredSite, 'index.html'), 'utf8')).toContain('<!-- a later edition -->');
    expect(review).toContain('Newcomer reader probe: none counts (newcomer answers 0 no longer validate against the packet built from these pages (stale-packet)');
    expect(review).not.toContain('Stand-in answer to');
    const status = (JSON.parse(fs.readFileSync(path.join(retiredSite, 'machine.json'), 'utf8')) as Doc)['reviewStatus'] as { id: string; label: string }[];
    expect(status.filter((item) => item.id.startsWith('review-status/newcomer')).map((item) => item.label)).toEqual(Array(8).fill('Unknown'));
  });
});

describe('newcomer answers a secret detector matches, with a path outside the packet, are withheld and never count (version 2.82)', () => {
  let retained: { run: string; steps: readonly FullRunStep[] };
  beforeAll(async () => {
    const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
    const renderer = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
    const dir = tempDir('dossier-newcomer-screened-');
    const made = makeClone(path.join(dir, 'repo'));
    retained = await fullFixtureRun({
      clone: made.clone, commit: made.commit, stateRoot: path.join(dir, 'state'), renderer, newcomerCheckExit: 1,
      newcomer: (packet, packetSha256) => {
        const located = (packet['files'] as { path: string; content: string }[]).flatMap((file) => { const match = SECTION.exec(file.content); return match === null ? [] : [{ page: file.path, sectionId: match[1]! }]; });
        const where = located[0]!;
        return {
          schema: 'polaris-dossier-newcomer-answers/1', packetSha256, sessionId: 'newcomer-1',
          answers: (packet['questions'] as { id: string }[]).map(({ id }) => (id === 'limit'
            ? { questionId: id, kind: 'cannot-answer', reason: `The pages show only ${PLANTED_SECRET}.`, attemptedPaths: [where.page] }
            : { questionId: id, kind: 'answered', text: `Stand-in answer to ${id}.`, citations: [where], attemptedPaths: id === 'purpose' ? ['README.md'] : [where.page] })),
        };
      },
    });
  }, 240_000);

  it('records a schema problem, freezes the fixed document, and renders every question Unknown', () => {
    const check = retained.steps.find((step) => step.argv[0] === 'review-check' && step.argv.includes('newcomer'))!;
    const report = JSON.parse(check.stdout) as Doc;
    expect(report['outcome']).toBe('refused');
    const problems = (report['problems'] as { kind: string; at: string }[]).map((problem) => `${problem.kind} ${problem.at}`);
    expect(problems).toContain('schema $.answers[5].reason');
    expect(problems).toContain('unresolved-reference $.answers[0].attemptedPaths[0]');
    expect(report['observed']).toMatchObject({ verdictNamesPacket: true, citationsResolve: false, label: 'Observed' });
    expect(check.stdout).not.toContain(PLANTED_SECRET);
    expect(fs.readFileSync(path.join(retained.run, 'reviews', 'newcomer-verdict-0.json'))).toEqual(Buffer.from(WITHHELD_VERDICT_BYTES));
    const renders = retained.steps.filter((step) => step.argv[0] === 'render');
    const site = (JSON.parse(renders[renders.length - 1]!.stdout) as Doc)['site'] as string;
    const review = fs.readFileSync(path.join(site, 'review.html'), 'utf8');
    expect(review).not.toContain(PLANTED_SECRET);
    expect(review).toContain('Newcomer reader probe: none counts');
  });
});

describe('a depth wrapper that does not close leaves the newcomer packet unbuilt, with why, at render, review-packet and review-check (version 2.98)', () => {
  let broken: { run: string; steps: readonly FullRunStep[]; commit: string; reader: string };
  // After the reader answers, every later render leaves one 5-minute depth wrapper open on the index page, outside the review-status region.
  const OPENED = '<div class="depth" data-depth="2"><p>An unclosed part.</p>';
  beforeAll(async () => {
    const module = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
    const base = ((await import(module)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
    let changed = false;
    const renderer: DossierRenderer = (input) => {
      const { files } = base(input);
      if (!changed) return { files };
      const next = new Map(files);
      next.set('index.html', files.get('index.html')!.replace('</body>', `${OPENED}\n</body>`));
      return { files: next };
    };
    const dir = tempDir('dossier-newcomer-unclosed-');
    const made = makeClone(path.join(dir, 'repo'));
    let reader = '';
    const out = await fullFixtureRun({
      clone: made.clone, commit: made.commit, stateRoot: path.join(dir, 'state'), renderer,
      newcomer: (packet, packetSha256) => {
        const located = (packet['files'] as { path: string; content: string }[]).flatMap((file) => { const match = SECTION.exec(file.content); return match === null ? [] : [{ page: file.path, sectionId: match[1]! }]; });
        const where = located[0]!;
        changed = true;
        return {
          schema: 'polaris-dossier-newcomer-answers/1', packetSha256, sessionId: 'newcomer-1',
          answers: (packet['questions'] as { id: string }[]).map(({ id }) => ({ questionId: id, kind: 'answered', text: `Stand-in answer to ${id}.`, citations: [where], attemptedPaths: [where.page] })),
        };
      },
    });
    const prompt = out.steps.find((step) => step.argv.includes('newcomer') && step.argv[0] === 'session-prompt')!;
    reader = (JSON.parse(prompt.stdout) as Doc)['directory'] as string;
    broken = { ...out, commit: made.commit, reader };
  }, 240_000);

  const cli = async (argv: readonly string[]): Promise<{ exit: number; out: Doc }> => {
    let stdout = '';
    const exit = await runDossierCli([...argv, '--json'], { stdout: (text) => { stdout += text; }, stderr: () => undefined }, {
      env: {}, now: () => LATER, sources: fixtureSources(broken.commit), loadScreen: async () => FIXTURE_SCREEN,
    });
    return { exit, out: JSON.parse(stdout) as Doc };
  };

  it('states at render why the packet is not built, naming the wrapper', () => {
    const site = lastRenderSite(broken.steps);
    const index = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
    expect(index).toContain(OPENED);
    const review = fs.readFileSync(path.join(site, 'review.html'), 'utf8');
    expect(review).toMatch(/Newcomer reader probe: none counts \(the newcomer packet is not built: index\.html cannot be read for 30 seconds: a depth 2 wrapper at offset [0-9]+ does not close\); advice only/u);
    expect(review).not.toContain('Stand-in answer to');
  });

  it('refuses review-packet and review-check with the same why', async () => {
    const packet = await cli(['review-packet', broken.run, '--kind', 'newcomer']);
    expect(packet.exit).not.toBe(0);
    expect(packet.out).toMatchObject({ command: 'review-packet', outcome: 'refused', stage: 'depth' });
    expect(packet.out['reason']).toMatch(/^index\.html cannot be read for 30 seconds: a depth 2 wrapper at offset [0-9]+ does not close$/u);
    const check = await cli(['review-check', broken.run, '--kind', 'newcomer', '--verdict', path.join(broken.reader, 'verdict.json')]);
    expect(check.exit).not.toBe(0);
    expect(JSON.stringify(check.out)).toMatch(/index\.html cannot be read for 30 seconds: a depth 2 wrapper at offset [0-9]+ does not close/u);
  });
});

function lastRenderSite(steps: readonly FullRunStep[]): string {
  const renders = steps.filter((step) => step.argv[0] === 'render');
  return (JSON.parse(renders[renders.length - 1]!.stdout) as Doc)['site'] as string;
}
