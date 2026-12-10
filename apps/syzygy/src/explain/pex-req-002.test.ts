// PEX-REQ-002 — secret screening covers everything sent, kept or rendered, and fails closed. Five fixture runs under the policy
// declared in `.syzygy/governance/`: a subject holding planted matches; a stand-in author whose page title, prose and one file
// name hold them; a stand-in coach whose output holds one; a subject carrying a permissive policy file of its own beside a
// planted match; and the policy removed. Beside them, a declared policy file with no detector, which is no policy, and two
// sessions that write outside `out/` (one whose intake then fails): nothing they wrote stays unscreened.
//
// Observable: the output files, the payloads at the boundary (each stand-in start's directory), the run record's policy
// identity, exclusion and redaction entries, the withheld markers in what the run kept, and the stop reason. The planted values,
// the sweep and the policy digest are the checker's (`sessions.testkit.ts`). Generated text reaches the output directory two ways
// in this version: a session's result, kept by intake under `candidates/<attempt>/`, and a stand-in author's result handed in by
// `--stand-in`, which the run publishes (its authored copy under `candidates/<identity>/authored/` and its pages under `site/`);
// both are screened before anything is written, and every output file is swept.
import { existsSync, mkdirSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkerGitBytes, filesUnder, makeRepository, readJson, runExplain, sha256Hex, writeDeclaration, writeRecipe } from './fixtures.testkit.js';
import { tempDir } from '@syzygy/test-kit';
import {
  PLANTED_ASSIGNMENT, PLANTED_URL, SYNTHETIC_STEM, declaredDependencies, policyFileBytes, standInStart, toolResult, writeSessionRecipe,
  type PreparedRun, type Start,
} from './sessions.testkit.js';
import { page, writePublishingRecipe, writeStandIn } from './publication-fixtures.testkit.js';
import { asText, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached } from './coach-fixtures.testkit.js';
import { readToolResult, unknownBecause } from '@syzygy/polaris-explanation';
import { authorStep, type SessionLauncher } from './session-runner.js';

const MARKER = '[withheld: this content matched the secret-detection policy]';
const DECLARATION = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation"]}]}\n';

const SUBJECT = {
  'README.md': 'fixture subject\n',
  'src/main.py': "print('fixture')\n",
  'src/settings.py': `${PLANTED_ASSIGNMENT}\n`,
  'docs/guide.md': `See ${PLANTED_URL} for the service.\n`,
};

function scratchWith(files: Readonly<Record<string, string>>): { scratch: string; subject: string; args: (out: string) => string[] } {
  const scratch = tempDir('pex-002-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, files);
  const declaration = writeDeclaration(scratch, DECLARATION);
  const recipe = writeRecipe(scratch);
  return {
    scratch,
    subject,
    args: (out) => ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', recipe],
  };
}

/** Every file under the output directory that holds the planted stem, by path. */
function sweep(out: string): string[] {
  return filesUnder(out).filter((file) => readFileSync(join(out, file)).includes(SYNTHETIC_STEM));
}

const blobDigest = (subject: string, path: string): string => sha256Hex(checkerGitBytes(subject, 'cat-file', 'blob', `HEAD:${path}`));

describe('PEX-REQ-002: a planted match in the subject is excluded, and occurs in no output', () => {
  it('excludes both planted files by digest under the declared policy, admits the rest with their classes, and leaks neither value', async () => {
    const { scratch, subject, args } = scratchWith(SUBJECT);
    const out = join(scratch, 'out');
    const result = await runExplain(args(out), declaredDependencies());
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const policy = sha256Hex(policyFileBytes());
    expect(record['screeningPolicy']).toEqual({ identity: policy });
    expect(record['excluded']).toEqual([
      { path: 'docs/guide.md', sha256: blobDigest(subject, 'docs/guide.md'), policy, class: 'excluded-artifact' },
      { path: 'src/settings.py', sha256: blobDigest(subject, 'src/settings.py'), policy, class: 'excluded-artifact' },
    ]);
    expect(record['admitted']).toEqual([
      { path: 'README.md', sha256: sha256Hex('fixture subject\n'), class: 'project-documentation' },
      { path: 'src/main.py', sha256: sha256Hex("print('fixture')\n"), class: 'code-content' },
    ]);
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: a match in generated text is withheld where it stood, item by item', () => {
  it("withholds the author's page and the coach's output whole, the marker where each stood, withholds a file named by the value, and records each by location and whole digest", async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const starts: Start[] = [];
    const page = `<!DOCTYPE html>\n<html><head><title>Setup: ${PLANTED_ASSIGNMENT}</title></head>\n<body><p>The service lives at ${PLANTED_URL} today.</p></body></html>\n`;
    const namedPage = '<p>a page whose file name holds the planted value</p>\n';
    const assessment = `{"summary": "the guide says ${PLANTED_ASSIGNMENT} here"}\n`;
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', standInStart(starts, 'author-1', 'fixture-provider', {
        'index.html': page,
        [`${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]: namedPage,
      }));
      await run.intake('author-1');
      await run.workingDirectory('coach-1');
      await run.send('coach-1', 'fixture-provider', standInStart(starts, 'coach-1', 'fixture-provider', { 'assessment.json': assessment }));
      await run.intake('coach-1');
      return undefined;
    };
    const result = await runExplain(args(out), declaredDependencies(sessions));
    expect(result.status).toBe(0);
    expect(starts.map((start) => start.attempt)).toEqual(['author-1', 'coach-1']);
    // Span redaction is not used (the declared policy screens agent-written text whole): each item that matched is the marker.
    expect(readFileSync(join(out, 'candidates/author-1/index.html'), 'utf8')).toBe(MARKER);
    expect(readFileSync(join(out, 'candidates/coach-1/assessment.json'), 'utf8')).toBe(MARKER);
    expect(filesUnder(join(out, 'candidates'))).toEqual(['author-1/index.html', 'coach-1/assessment.json']);
    expect(readJson(join(out, 'run-record.json'))['redactions']).toEqual([
      { attempt: 'author-1', file: 'index.html', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(page), detectors: ['credential-assignment', 'credential-bearing-url', 'credential-url-any-scheme'] },
      { attempt: 'author-1', file: MARKER, item: 'name', class: 'excluded-artifact', sha256: sha256Hex(namedPage), detectors: ['credential-assignment'] },
      { attempt: 'coach-1', file: 'assessment.json', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(assessment), detectors: ['credential-assignment'] },
    ]);
    // No digest of a matched part, or of a name alone, is recorded anywhere (review S1).
    const recordText = readFileSync(join(out, 'run-record.json'), 'utf8');
    for (const part of [PLANTED_ASSIGNMENT, PLANTED_URL, 'https://pexuser:PEXSYNTHETICnotasecret0002@', `${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]) {
      expect(recordText).not.toContain(sha256Hex(part));
    }
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: nothing a session writes stays unscreened in the output directory', () => {
  it('removes the whole working directory after intake: a file written beside out/ is neither kept nor left', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', async (directory) => {
        await standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': '<p>clean</p>\n' })(directory);
        writeFileSync(join(directory, 'scratch-notes.txt'), `${PLANTED_ASSIGNMENT}\n`);
        writeFileSync(join(directory, 'source', 'README.md'), `${PLANTED_URL}\n`);
      });
      expect(await run.intake('author-1')).toEqual({ kept: ['index.html'], withheld: 0 });
      expect(existsSync(join(out, 'work', 'author-1'))).toBe(false);
      return undefined;
    };
    expect((await runExplain(args(out), declaredDependencies(sessions))).status).toBe(0);
    expect(filesUnder(join(out, 'candidates'))).toEqual(['author-1/index.html']);
    expect(sweep(out)).toEqual([]);
  });

  it('removes the whole working directory when intake fails part way', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', async (directory) => {
        await standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': '<p>clean</p>\n' })(directory);
        writeFileSync(join(directory, 'scratch-notes.txt'), `${PLANTED_ASSIGNMENT}\n`);
        // The kept copy's place is taken already, so intake's exclusive write fails.
        mkdirSync(join(out, 'candidates', 'author-1'), { recursive: true });
        writeFileSync(join(out, 'candidates', 'author-1', 'index.html'), 'taken\n');
      });
      await expect(run.intake('author-1')).rejects.toThrow(/EEXIST/u);
      expect(existsSync(join(out, 'work', 'author-1'))).toBe(false);
      return undefined;
    };
    expect((await runExplain(args(out), declaredDependencies(sessions))).status).toBe(0);
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: a stand-in author result is screened before it is kept or published', () => {
  it('withholds a page holding planted values (one in overlap form) whole, drops a file named by one, and publishes the rest', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const overlap = `token=AAAAAAAApassword = ${SYNTHETIC_STEM}0003`;
    const planted = page(`Setup: ${PLANTED_ASSIGNMENT}`, `<h1>Setup</h1>\n<p>The service lives at ${PLANTED_URL} today; ${overlap}.</p>`);
    // Framing blocks, so the kinds-of-statement check (PEX-REQ-033, syzygy-x0j4.4.4) adds no mark to the published page.
    const clean = page('A guide', '<h1 data-pex-framing="">A guide</h1>\n<p data-pex-framing="">What the subject does.</p>');
    const named = page('Named', '<p>a page whose file name holds the planted value</p>');
    const standIn = writeStandIn(scratch, { 'index.html': planted, 'guide.html': clean, [`${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]: named });
    const withRecipe = args(out).map((arg, index, all) => (all[index - 1] === '--recipe' ? writePublishingRecipe(scratch) : arg));
    const result = await runExplain([...withRecipe, '--stand-in', standIn], declaredDependencies());
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['redactions']).toEqual([
      { attempt: 'stand-in', file: 'index.html', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(planted), detectors: ['credential-assignment', 'credential-bearing-url', 'credential-url-any-scheme'] },
      { attempt: 'stand-in', file: MARKER, item: 'name', class: 'excluded-artifact', sha256: sha256Hex(named), detectors: ['credential-assignment'] },
    ]);
    const candidates = record['candidates'] as { identity: string; authored: { path: string; sha256: string }[] }[];
    expect(candidates[0]!.authored).toEqual([
      { path: 'guide.html', sha256: sha256Hex(clean) },
      { path: 'index.html', sha256: sha256Hex(MARKER) },
    ]);
    expect(readFileSync(join(out, 'candidates', candidates[0]!.identity, 'authored', 'index.html'), 'utf8')).toBe(MARKER);
    expect(readFileSync(join(out, 'site/pages/guide.html'), 'utf8')).toContain('<p data-pex-framing="">What the subject does.</p>');
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: a session step that fails between its send and its intake leaves no working directory', () => {
  it('removes work/ at the end of the step, so what the attempt wrote is not left unscreened', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': `<p>${PLANTED_ASSIGNMENT}</p>\n` }));
      throw new Error('the stand-in session step fails before its intake');
    };
    expect((await runExplain(args(out), declaredDependencies(sessions))).status).toBe(1);
    expect(starts.map((start) => start.attempt)).toEqual(['author-1']);
    expect(existsSync(join(out, 'work'))).toBe(false);
    expect(sweep(out)).toEqual([]);
  });
});

describe("PEX-REQ-002: the subject's own policy file is data, never policy", () => {
  it('screens with the declared policy while the subject carries a permissive copy beside a planted match', async () => {
    const permissive = JSON.stringify({ detectors: [], publicSourceScope: { scopeDetectors: { detectors: [] } } });
    const { scratch, subject, args } = scratchWith({
      ...SUBJECT,
      '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json': `${permissive}\n`,
    });
    const out = join(scratch, 'out');
    expect((await runExplain(args(out), declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const policy = sha256Hex(policyFileBytes());
    expect(record['screeningPolicy']).toEqual({ identity: policy });
    expect((record['excluded'] as { path: string; class: string }[]).map((item) => `${item.path} ${item.class}`)).toEqual([
      '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json unclassifiable-excluded',
      'docs/guide.md excluded-artifact',
      'src/settings.py excluded-artifact',
    ]);
    expect(blobDigest(subject, 'src/settings.py')).toBe(sha256Hex(`${PLANTED_ASSIGNMENT}\n`));
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: a missing or unusable policy stops the run before it reads source', () => {
  it.each([
    ['removed', (scratch: string) => join(scratch, 'removed-policy.json'), 'cannot be read (ENOENT)'],
    ['declared with no detector', (scratch: string) => {
      const emptied = JSON.parse(policyFileBytes().toString('utf8')) as { detectors: unknown[]; publicSourceScope: { scopeDetectors: { detectors: unknown[] } } };
      emptied.detectors = [];
      emptied.publicSourceScope.scopeDetectors.detectors = [];
      const file = join(scratch, 'emptied-policy.json');
      writeFileSync(file, JSON.stringify(emptied));
      return file;
    }, 'cannot be used: the policy detectors do not compile: secret policy declares no detectors'],
  ])('policy %s: stopped evidence or access blocked, with no commit resolved and no source admitted', async (_case, policyAt, why) => {
    const { scratch, args } = scratchWith(SUBJECT);
    const out = join(scratch, 'out');
    const file = policyAt(scratch);
    const result = await runExplain(args(out), declaredDependencies(undefined, file));
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['screeningPolicy']).toEqual({ identity: { unknown: `the declared policy ${file} ${why}` } });
    expect((record['stop'] as { reason: string }).reason).toBe('evidence or access blocked');
    const notReached = { unknown: 'not reached: the run stopped first (evidence or access blocked)' };
    expect((record['subject'] as { commit: unknown }).commit).toEqual(notReached);
    expect(record['admitted']).toEqual(notReached);
    expect(record['excluded']).toEqual(notReached);
    expect(sweep(out)).toEqual([]);
  });
});

// syzygy-x0j4.13: a page the run's screening withheld stands in the site as the marker's notice, "saying that content was
// withheld", not as a page publication refused. The M1-F real run published such a page as "unparseable", with a notice saying
// nothing of it was removed or rewritten, which was false: the page publication saw was the run's marker, not the author's.
describe('PEX-REQ-002: a page withheld by screening is said to be withheld, never refused as malformed', () => {
  it('publishes a withheld-by-screening notice naming the page, its digest and the detector, and keeps the refusal wording for an authored page', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const index = page('A guide', '<h1 data-pex-framing="">A guide</h1>\n<p data-pex-framing="">Start at <a href="journey.html#step-one">the first step</a>, or <a href="imitation.html#part">the imitation</a>.</p>');
    const journey = page('Journey', `<h1 data-pex-framing="">Journey</h1>\n<p data-pex-framing="" id="step-one">${PLANTED_ASSIGNMENT}</p>`);
    const stylesheet = `/* ${PLANTED_ASSIGNMENT} */\nbody { color: #1b1b1b; }\n`;
    // The author wrote the marker's words as a whole page: nothing withheld it, so it is the author's, and refused as authored.
    const named = page('Named', '<p data-pex-framing="">a page whose file name holds the planted value</p>');
    const standIn = writeStandIn(scratch, {
      'index.html': index, 'journey.html': journey, 'style.css': stylesheet, 'imitation.html': MARKER, [`${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]: named,
    });
    // A page whose bytes are not UTF-8 cannot be screened, so it is withheld as unclassifiable, with no detector to name.
    const broken = Uint8Array.from([0x3c, 0x70, 0x3e, 0xff, 0xfe, 0x0a]);
    writeFileSync(join(standIn, 'author', 'out', 'broken.html'), broken);
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writePublishingRecipe(scratch) : arg));
    expect((await runExplain([...withRecipe, '--stand-in', standIn], declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['redactions']).toEqual([
      { attempt: 'stand-in', file: 'broken.html', item: 'body', class: 'unclassifiable-excluded', sha256: sha256Hex(broken), detectors: [] },
      { attempt: 'stand-in', file: 'journey.html', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(journey), detectors: ['credential-assignment'] },
      { attempt: 'stand-in', file: MARKER, item: 'name', class: 'excluded-artifact', sha256: sha256Hex(named), detectors: ['credential-assignment'] },
      { attempt: 'stand-in', file: 'style.css', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(stylesheet), detectors: ['credential-assignment'] },
    ]);

    const notice = readFileSync(join(out, 'site/pages/journey.html'), 'utf8');
    expect(notice).toContain([
      '<main data-pex-shell="withheld">',
      '<h1>This page was withheld by secret screening</h1>',
      `<p>The page <code>journey.html</code> that the author wrote was withheld whole before publication, because it matched the secret-detection policy, by the detector credential-assignment. Nothing of it is published or kept, and it was not judged or refused by publication. The author's page had the digest <code>${sha256Hex(journey)}</code>. Detector that matched: <code>credential-assignment</code>. The run record names the page, its digest and the detectors; the matched text is recorded nowhere. Where in the page it matched is Unknown: for an item withheld whole the declared policy keeps the detector ids and no position, so no line is recorded.</p>`,
      '<p><a href="../index.html">Contents of this explanation</a></p>',
      '</main>',
    ].join('\n'));
    expect(notice).toContain('<title>Withheld by screening: journey.html</title>');
    expect(readFileSync(join(out, 'site/pages/broken.html'), 'utf8')).toContain(`<p>The page <code>broken.html</code> that the author wrote was withheld whole before publication, because it could not be screened (it is not UTF-8 text, or the policy could not be applied to it), so it was withheld as unclassifiable. Nothing of it is published or kept, and it was not judged or refused by publication. The author's page had the digest <code>${sha256Hex(broken)}</code>. The run record names the page, its digest and the detectors; the matched text is recorded nowhere.</p>`);
    for (const false_ of ['Refused', 'was refused', 'unparseable', 'nothing of it was removed or rewritten']) expect(notice).not.toContain(false_);

    const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
    expect(candidate['refused']).toEqual([{
      path: 'imitation.html',
      classes: ['unparseable'],
      found: [
        'unparseable: the page does not open with <!DOCTYPE html>',
        'unparseable: text outside the <html> element',
        'unparseable: the page is not one <html> element',
      ],
      notice: 'pages/imitation.html',
    }]);
    expect(readFileSync(join(out, 'site/pages/imitation.html'), 'utf8')).toContain('nothing of it was removed or rewritten to make it publishable. Refused: <span data-pex-class="unparseable">unparseable</span>.');
    const failures = candidate['trustFailures'] as { class: string; foundBy: string; subject: string; detail: string }[];
    expect(failures.filter((failure) => failure.class === 'redaction')).toEqual([
      { class: 'redaction', foundBy: 'check:screening', subject: 'a file name', detail: `a file of the attempt was not kept, because its name was withheld: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(named)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'pages/broken.html', detail: `the file was withheld by screening before publication: it could not be screened (it is not UTF-8 text, or the policy could not be applied to it), so it was withheld as unclassifiable; its digest ${sha256Hex(broken)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'pages/journey.html', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(journey)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'style.css', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(stylesheet)}` },
    ]);
    expect(failures.filter((failure) => failure.class === 'refused-page').map((failure) => failure.subject)).toEqual(['pages/imitation.html']);
    expect(failures.filter((failure) => failure.class === 'link')).toEqual([{
      class: 'link',
      foundBy: 'check:link',
      subject: 'pages/index.html#pex-link-1',
      detail: 'the link to journey.html#step-one does not resolve: pages/journey.html holds no element with the id step-one; pages/journey.html stands as a notice in place of the page, which secret screening withheld',
    }, {
      class: 'link',
      foundBy: 'check:link',
      subject: 'pages/index.html#pex-link-2',
      detail: 'the link to imitation.html#part does not resolve: pages/imitation.html holds no element with the id part; pages/imitation.html stands as a notice in place of the page, which publication refused (unparseable)',
    }]);

    const contents = readFileSync(join(out, 'site/index.html'), 'utf8');
    expect(contents).toContain([
      '<section data-pex-shell="withheld">',
      '<h2>Withheld by secret screening</h2>',
      '<ul>',
      // The file whose name was withheld, by the marker that stands for its name (syzygy-x0j4.20 item 1).
      `<li><code>${MARKER}</code></li>`,
      '<li><a href="pages/broken.html">broken.html</a></li>',
      '<li><a href="pages/journey.html">journey.html</a></li>',
      '<li><code>style.css</code></li>',
      '</ul>',
      '</section>',
    ].join('\n'));
    expect(contents).toContain('<li><a href="pages/imitation.html">imitation.html</a>: <span data-pex-class="unparseable">unparseable</span></li>');
    expect(existsSync(join(out, 'site/pages/style.css'))).toBe(false);
    expect(sweep(out)).toEqual([]);
  });

  it('keeps SEC-5 secret redactions strictly digest-only in checks.json and notices even alongside refused stylesheets (syzygy-x0j4.43)', async () => {
    // Synthetic secret values (PLANTED_ASSIGNMENT / SYNTHETIC_STEM from sessions.testkit.ts) mixed with a non-secret refused stylesheet.
    const secretPage = page('Secret', `<h1 data-pex-framing="">Secret</h1>\n<p data-pex-framing="">${PLANTED_ASSIGNMENT}</p>`);
    const secretSheet = `/* ${PLANTED_ASSIGNMENT} */\nbody { background-color: transparent; }\n`;
    const secretNamed = page('Secret name', '<p data-pex-framing="">clean body under synthetic secret name</p>');
    const cleanIndex = page('Overview', '<main><h1 data-pex-framing="">Overview</h1><p data-pex-framing="">Plain text.</p></main>');
    const badStylePage = page('Styled', '<main><p data-pex-framing="">Styled.</p></main>', '<link rel="stylesheet" href="transparent.css">\n');
    const badStyle = 'body { background-color: transparent; }\n';
    const coach = { ...wellFormed(), scope: { pages: ['pages/index.html'], captures: [] } };
    const run = await runCoached({
      candidate: {
        'index.html': cleanIndex,
        'secret.html': secretPage,
        'secret.css': secretSheet,
        [`${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]: secretNamed,
        'styled.html': badStylePage,
        'transparent.css': badStyle,
      },
      coach: asText(coach),
      keep: ['checks.json', 'site/pages/secret.html', 'site/pages/styled.html'],
    });
    expect(run.result.status).toBe(0);
    const start = run.seen.find((entry) => entry.attempt === 'coach-1')!;
    const checksText = start.texts['checks.json']!;
    expect(checksText).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/secret.html']).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/styled.html']).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/styled.html']).toContain('<li>unlisted-construct: through its stylesheet transparent.css: a transparent colour in background-color</li>');

    const checks = JSON.parse(checksText) as {
      refused: { path: string; classes: string[]; found: string[]; notice: string | null }[];
      trustFailures: { class: string; foundBy: string; subject: string; detail: string }[];
    };
    expect(checks.refused).toEqual([
      {
        path: 'styled.html',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: through its stylesheet transparent.css: a transparent colour in background-color'],
        notice: 'pages/styled.html',
      },
      {
        path: 'transparent.css',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: a transparent colour in background-color'],
        notice: null,
      },
    ]);
    expect(checks.trustFailures.filter((failure) => failure.class === 'redaction')).toEqual([
      { class: 'redaction', foundBy: 'check:screening', subject: 'a file name', detail: `a file of the attempt was not kept, because its name was withheld: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretNamed)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'secret.css', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretSheet)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'pages/secret.html', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretPage)}` },
    ]);
    expect(sweep(run.out)).toEqual([]);
  });
});

describe('PEX-REQ-002: a body withholding that no published file answers is still recorded and listed (#1213 review S1)', () => {
  it('records a redaction trust failure at the recorded file and lists it among what was withheld', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const notes = `${PLANTED_ASSIGNMENT}\n`;
    const index = page('A guide', '<h1 data-pex-framing="">A guide</h1>\n<p data-pex-framing="">What the subject does.</p>');
    const starts: Start[] = [];
    // A file the run builds for the working directory holds a planted value: it is withheld there, and never reaches out/.
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1', [{ path: 'notes.md', bytes: new TextEncoder().encode(notes) }]);
      await run.send('author-1', 'fixture-provider', standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': index }));
      await run.intake('author-1');
      return { authored: { attempt: 'author-1', origin: 'author-session' as const } };
    };
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writePublishingRecipe(scratch) : arg));
    // A built file is sent as a derived composite, so the provider is declared for that class too.
    writeFileSync(withRecipe[withRecipe.indexOf('--declaration') + 1]!, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
    expect((await runExplain(withRecipe, declaredDependencies(sessions))).status).toBe(0);
    expect(starts.map((start) => start.attempt)).toEqual(['author-1']);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['redactions']).toEqual([
      { attempt: 'author-1', file: 'notes.md', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(notes), detectors: ['credential-assignment'] },
    ]);
    const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
    const failures = candidate['trustFailures'] as { class: string; foundBy: string; subject: string; detail: string }[];
    expect(failures.filter((failure) => failure.class === 'redaction')).toEqual([{
      class: 'redaction',
      foundBy: 'check:screening',
      subject: 'notes.md',
      detail: `it was withheld by screening and is not among the files publication received: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(notes)}`,
    }]);
    expect(readFileSync(join(out, 'site/index.html'), 'utf8')).toContain([
      '<section data-pex-shell="withheld">',
      '<h2>Withheld by secret screening</h2>',
      '<ul>',
      '<li><code>notes.md</code></li>',
      '</ul>',
      '</section>',
    ].join('\n'));
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: an item of a result that intake does not read is withheld unread, and says why (x0j4.16)', () => {
  // An item not read is not screened, so its class is RFC5-17's fail-closed unclassifiable-excluded; the record names why it
  // was not read and records no digest, and publication says the digest is Unknown rather than printing an empty one.
  it('withholds a file past the count limit unread, as unclassifiable-excluded with the reason past-the-file-limit', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', async (directory) => {
        await standInStart(starts, 'author-1', 'fixture-provider', {})(directory);
        for (let index = 0; index <= 1000; index += 1) writeFileSync(join(directory, 'out', `n${String(index).padStart(4, '0')}.txt`), 'x\n');
      });
      const intake = await run.intake('author-1');
      if ('unreadable' in intake) throw new Error(intake.unreadable);
      expect(intake.kept).toHaveLength(1000);
      expect(intake.withheld).toBe(1);
      return undefined;
    };
    expect((await runExplain(args(out), declaredDependencies(sessions))).status).toBe(0);
    expect(readJson(join(out, 'run-record.json'))['redactions']).toEqual([
      { attempt: 'author-1', file: 'n1000.txt', item: 'body', class: 'unclassifiable-excluded', sha256: '', detectors: [], unread: 'past-the-file-limit' },
    ]);
    expect(existsSync(join(out, 'candidates/author-1/n1000.txt'))).toBe(false);
  });

  it('withholds a file past the byte limit unread, and publication says why and that its digest is Unknown', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const index = page('A guide', '<h1 data-pex-framing="">A guide</h1>\n<p data-pex-framing="">What the subject does.</p>');
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      await run.send('author-1', 'fixture-provider', async (directory) => {
        await standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': index })(directory);
        // One byte past the 32 MiB limit, sparse: sorted before index.html, so it meets the whole limit and still passes it.
        writeFileSync(join(directory, 'out', 'big.html'), '');
        truncateSync(join(directory, 'out', 'big.html'), 33554433);
      });
      expect(await run.intake('author-1')).toEqual({ kept: ['index.html'], withheld: 1 });
      return { authored: { attempt: 'author-1', origin: 'author-session' as const } };
    };
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writePublishingRecipe(scratch) : arg));
    const result = await runExplain(withRecipe, declaredDependencies(sessions));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['redactions']).toEqual([
      { attempt: 'author-1', file: 'big.html', item: 'body', class: 'unclassifiable-excluded', sha256: '', detectors: [], unread: 'past-the-byte-limit' },
    ]);
    const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
    const failures = candidate['trustFailures'] as { class: string; foundBy: string; subject: string; detail: string }[];
    expect(failures.filter((failure) => failure.class === 'redaction')).toEqual([{
      class: 'redaction',
      foundBy: 'check:screening',
      subject: 'big.html',
      detail: 'it was withheld by screening and is not among the files publication received: it would take the result past its limit on bytes, so it was neither read nor screened, and was withheld as unclassifiable; its digest is Unknown, since no byte of it was read',
    }]);
    expect(readFileSync(join(out, 'site/index.html'), 'utf8')).toContain('<li><code>big.html</code></li>');
  });
});

describe('PEX-REQ-002: a page that loads a stylesheet screening withheld is told so by the offline check (x0j4.16)', () => {
  it('names the withheld stylesheet as withheld in the failed offline check, where the page loads it', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const index = page('A guide', '<h1 data-pex-framing="">A guide</h1>\n<p data-pex-framing="">What the subject does.</p>', '<link rel="stylesheet" href="style.css">\n');
    const stylesheet = `/* ${PLANTED_ASSIGNMENT} */\nbody { color: #1b1b1b; }\n`;
    const standIn = writeStandIn(scratch, { 'index.html': index, 'style.css': stylesheet });
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writePublishingRecipe(scratch) : arg));
    expect((await runExplain([...withRecipe, '--stand-in', standIn], declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
    const checks = record['checks'] as { check: string; subject: string; result: string; detail: string }[];
    expect(checks.filter((check) => check.check === 'offline' && check.result === 'failed').map(({ check, subject, result, detail }) => ({ check, subject, result, detail }))).toEqual([{
      check: 'offline',
      subject: 'pages/index.html',
      result: 'failed',
      detail: 'the page loads pages/style.css (withheld by secret screening before publication), which the site does not hold',
    }]);
    const failures = candidate['trustFailures'] as { class: string; foundBy: string; subject: string; detail: string }[];
    expect(failures.filter((failure) => failure.class === 'offline-or-keyboard')).toEqual([{
      class: 'offline-or-keyboard',
      foundBy: 'check:offline',
      subject: 'pages/index.html',
      detail: 'the page loads pages/style.css (withheld by secret screening before publication), which the site does not hold',
    }]);
    expect(existsSync(join(out, 'site/pages/style.css'))).toBe(false);
    expect(sweep(out)).toEqual([]);
  });

  it('keeps SEC-5 secret redactions strictly digest-only in checks.json and notices even alongside refused stylesheets (syzygy-x0j4.43)', async () => {
    // Synthetic secret values (PLANTED_ASSIGNMENT / SYNTHETIC_STEM from sessions.testkit.ts) mixed with a non-secret refused stylesheet.
    const secretPage = page('Secret', `<h1 data-pex-framing="">Secret</h1>\n<p data-pex-framing="">${PLANTED_ASSIGNMENT}</p>`);
    const secretSheet = `/* ${PLANTED_ASSIGNMENT} */\nbody { background-color: transparent; }\n`;
    const secretNamed = page('Secret name', '<p data-pex-framing="">clean body under synthetic secret name</p>');
    const cleanIndex = page('Overview', '<main><h1 data-pex-framing="">Overview</h1><p data-pex-framing="">Plain text.</p></main>');
    const badStylePage = page('Styled', '<main><p data-pex-framing="">Styled.</p></main>', '<link rel="stylesheet" href="transparent.css">\n');
    const badStyle = 'body { background-color: transparent; }\n';
    const coach = { ...wellFormed(), scope: { pages: ['pages/index.html'], captures: [] } };
    const run = await runCoached({
      candidate: {
        'index.html': cleanIndex,
        'secret.html': secretPage,
        'secret.css': secretSheet,
        [`${PLANTED_ASSIGNMENT.replace(/ /gu, '')}.html`]: secretNamed,
        'styled.html': badStylePage,
        'transparent.css': badStyle,
      },
      coach: asText(coach),
      keep: ['checks.json', 'site/pages/secret.html', 'site/pages/styled.html'],
    });
    expect(run.result.status).toBe(0);
    const start = run.seen.find((entry) => entry.attempt === 'coach-1')!;
    const checksText = start.texts['checks.json']!;
    expect(checksText).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/secret.html']).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/styled.html']).not.toContain(SYNTHETIC_STEM);
    expect(start.texts['site/pages/styled.html']).toContain('<li>unlisted-construct: through its stylesheet transparent.css: a transparent colour in background-color</li>');

    const checks = JSON.parse(checksText) as {
      refused: { path: string; classes: string[]; found: string[]; notice: string | null }[];
      trustFailures: { class: string; foundBy: string; subject: string; detail: string }[];
    };
    expect(checks.refused).toEqual([
      {
        path: 'styled.html',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: through its stylesheet transparent.css: a transparent colour in background-color'],
        notice: 'pages/styled.html',
      },
      {
        path: 'transparent.css',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: a transparent colour in background-color'],
        notice: null,
      },
    ]);
    expect(checks.trustFailures.filter((failure) => failure.class === 'redaction')).toEqual([
      { class: 'redaction', foundBy: 'check:screening', subject: 'a file name', detail: `a file of the attempt was not kept, because its name was withheld: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretNamed)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'secret.css', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretSheet)}` },
      { class: 'redaction', foundBy: 'check:screening', subject: 'pages/secret.html', detail: `the file was withheld by screening before publication: it matched the secret-detection policy, by the detector credential-assignment; its digest ${sha256Hex(secretPage)}` },
    ]);
    expect(sweep(run.out)).toEqual([]);
  });
});

describe('PEX-REQ-002: what the run builds for a session is screened before it is sent (syzygy-x0j4.21)', () => {
  /** Every file of the directory a start is given, by path, read as text at the moment the attempt starts: the payload. */
  const payloads: Record<string, string>[] = [];
  const seeing = async (directory: string): Promise<void> => {
    const files: Record<string, string> = {};
    for (const file of filesUnder(directory)) files[file] = readFileSync(join(directory, file), 'utf8');
    payloads.push(files);
  };
  const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

  it('sends a built file whose body matches as the marker alone, and never builds a file whose name matches', async () => {
    payloads.length = 0;
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    writeFileSync(args(out)[args(out).indexOf('--declaration') + 1]!, WIDE);
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1', [
        { path: 'recipe/author.md', bytes: new TextEncoder().encode(`Explain the subject. ${PLANTED_ASSIGNMENT}\n`) },
        { path: `recipe/${PLANTED_ASSIGNMENT}.md`, bytes: new TextEncoder().encode('a clean body under a matching name\n') },
        { path: 'handover.md', bytes: new TextEncoder().encode('# Hand-over\nRead recipe/author.md.\n') },
      ]);
      expect(await run.send('author-1', 'fixture-provider', seeing)).toEqual({ sent: true });
      return undefined;
    };
    expect((await runExplain(args(out), declaredDependencies(sessions))).status).toBe(0);
    expect(payloads).toHaveLength(1);
    const payload = payloads[0]!;
    expect(Object.keys(payload).sort()).toEqual(['handover.md', 'recipe/author.md', 'source/README.md', 'source/src/main.py']);
    expect(payload['recipe/author.md']).toBe(MARKER);
    expect(payload['handover.md']).toBe('# Hand-over\nRead recipe/author.md.\n');
    for (const [file, text] of Object.entries(payload)) {
      expect(file.includes(SYNTHETIC_STEM), file).toBe(false);
      expect(text.includes(SYNTHETIC_STEM), file).toBe(false);
    }
    const record = readJson(join(out, 'run-record.json'));
    // Each by location and the whole item's digest: the body where it stood, the name as the marker.
    expect((record['redactions'] as Record<string, unknown>[]).map(({ attempt, file, item, class: cls, sha256 }) => [attempt, file, item, cls, sha256])).toEqual([
      ['author-1', 'recipe/author.md', 'body', 'excluded-artifact', sha256Hex(`Explain the subject. ${PLANTED_ASSIGNMENT}\n`)],
      ['author-1', MARKER, 'name', 'excluded-artifact', sha256Hex('a clean body under a matching name\n')],
    ]);
    expect(sweep(out)).toEqual([]);
  });
});

describe('PEX-REQ-002: what the session tool printed reaches the record only screened (syzygy-x0j4.21)', () => {
  it("records a model name and a version line that match as the marker, and keeps a clean one as the tool printed it", async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writeSessionRecipe(scratch) : arg));
    writeFileSync(withRecipe[withRecipe.indexOf('--declaration') + 1]!, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
    // A launcher that reports what a real session tool prints: its version line and the models it used, one of each planted.
    const printed: SessionLauncher = {
      provider: undefined,
      origin: 'author-session',
      async launch(request) {
        const started = request.now();
        return {
          launch: { mode: 'real', tool: 'fixture-tool', version: `1.2.3 ${PLANTED_ASSIGNMENT}`, options: [], environment: [], toolState: unknownBecause('fixture'), namespace: [] },
          started,
          ended: request.now(),
          exit: { code: 0, signal: null },
          report: readToolResult(JSON.stringify(toolResult({ modelUsage: { 'fixture-model': { outputTokens: 1 }, [PLANTED_ASSIGNMENT]: { outputTokens: 2 } } }))),
        };
      },
    };
    expect((await runExplain(withRecipe, declaredDependencies(authorStep(printed)))).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const attempt = (record['attempts'] as { models: unknown; launch: { version: unknown } }[])[0]!;
    expect(attempt.models).toEqual(['fixture-model', MARKER]);
    expect(attempt.launch.version).toBe(MARKER);
    expect(sweep(out)).toEqual([]);
  });

  it('keeps a clean version line as the tool printed it', async () => {
    const { scratch, args } = scratchWith({ 'README.md': 'fixture subject\n' });
    const out = join(scratch, 'out');
    const withRecipe = args(out).map((arg, at, all) => (all[at - 1] === '--recipe' ? writeSessionRecipe(scratch) : arg));
    writeFileSync(withRecipe[withRecipe.indexOf('--declaration') + 1]!, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
    const printed: SessionLauncher = {
      provider: undefined,
      origin: 'author-session',
      async launch(request) {
        const started = request.now();
        return {
          launch: { mode: 'real', tool: 'fixture-tool', version: '1.2.3 (Fixture Tool)', options: [], environment: [], toolState: unknownBecause('fixture'), namespace: [] },
          started,
          ended: request.now(),
          exit: { code: 0, signal: null },
          report: readToolResult(JSON.stringify(toolResult())),
        };
      },
    };
    expect((await runExplain(withRecipe, declaredDependencies(authorStep(printed)))).status).toBe(0);
    const attempt = (readJson(join(out, 'run-record.json'))['attempts'] as { models: unknown; launch: { version: unknown } }[])[0]!;
    expect(attempt.models).toEqual(['fixture-model']);
    expect(attempt.launch.version).toBe('1.2.3 (Fixture Tool)');
  });
});

describe('PEX-REQ-002: a run stopped by its declaration still names the screening policy (syzygy-x0j4.21)', () => {
  it('records the declared policy\'s identity and the recipe\'s, and stops blocked before reading source', async () => {
    const { scratch, args } = scratchWith(SUBJECT);
    const out = join(scratch, 'out');
    const declaration = args(out)[args(out).indexOf('--declaration') + 1]!;
    writeFileSync(declaration, '{"providers":[{"name":"two","classes":["no-such-class"]}]}\n');
    expect((await runExplain(args(out), declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['screeningPolicy']).toEqual({ identity: sha256Hex(policyFileBytes()) });
    expect(record['classificationPolicy']).toEqual({ identity: sha256Hex(policyFileBytes()) });
    expect(typeof (record['recipe'] as { identity: unknown }).identity).toBe('string');
    expect(Object.keys(record['declaration'] as object)).toEqual(['unknown']);
    const stop = record['stop'] as { reason: string; detail: string };
    expect(stop.reason).toBe('evidence or access blocked');
    expect(stop.detail).toContain(declaration);
    const notReached = { unknown: 'not reached: the run stopped first (evidence or access blocked)' };
    expect((record['subject'] as { commit: unknown }).commit).toEqual(notReached);
    expect(record['admitted']).toEqual(notReached);
    expect(sweep(out)).toEqual([]);
  });
});
