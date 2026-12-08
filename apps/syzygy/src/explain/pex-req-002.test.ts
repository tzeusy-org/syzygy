// PEX-REQ-002 — secret screening covers everything sent, kept or rendered, and fails closed. Five fixture runs under the policy
// declared in `.syzygy/governance/`: a subject holding planted matches; a stand-in author whose page title, prose and one file
// name hold them; a stand-in coach whose output holds one; a subject carrying a permissive policy file of its own beside a
// planted match; and the policy removed. Beside them, a declared policy file with no detector, which is no policy.
//
// Observable: the output files, the payloads at the boundary (each stand-in start's directory), the run record's policy
// identity, exclusion and redaction entries, the withheld markers in what the run kept, and the stop reason. The planted values,
// the sweep and the policy digest are the checker's (`sessions.testkit.ts`). The site of this version publishes no candidate
// (publication is task 1.6), so a redaction's marker is observed in the kept candidate under `candidates/`, the one place the
// run keeps generated text; the site's own pages are swept with every other output file.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkerGitBytes, filesUnder, makeRepository, readJson, runExplain, sha256Hex, writeDeclaration, writeRecipe } from './fixtures.testkit.js';
import { tempDir } from '@syzygy/test-kit';
import {
  PLANTED_ASSIGNMENT, PLANTED_URL, SYNTHETIC_STEM, declaredDependencies, policyFileBytes, standInStart, type PreparedRun, type Start,
} from './sessions.testkit.js';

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

describe('PEX-REQ-002: a match in generated text is redacted where it stood', () => {
  it("redacts the author's title and prose and the coach's output in place, withholds a file named by the value, and records each", async () => {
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
    expect(readFileSync(join(out, 'candidates/author-1/index.html'), 'utf8')).toBe(
      `<!DOCTYPE html>\n<html><head><title>Setup: ${MARKER}</title></head>\n<body><p>The service lives at ${MARKER}example.invalid/ today.</p></body></html>\n`,
    );
    expect(readFileSync(join(out, 'candidates/coach-1/assessment.json'), 'utf8')).toBe(`{"summary": "the guide says ${MARKER} here"}\n`);
    expect(filesUnder(join(out, 'candidates'))).toEqual(['author-1/index.html', 'coach-1/assessment.json']);
    expect(readJson(join(out, 'run-record.json'))['redactions']).toEqual([
      { attempt: 'author-1', file: 'index.html', class: 'redacted-span', line: 2, column: 27, sha256: sha256Hex('password = PEXSYNTHETICnotasecret0001') },
      { attempt: 'author-1', file: 'index.html', class: 'redacted-span', line: 3, column: 31, sha256: sha256Hex('https://pexuser:PEXSYNTHETICnotasecret0002@') },
      { attempt: 'author-1', file: MARKER, class: 'excluded-artifact', sha256: sha256Hex(namedPage) },
      { attempt: 'coach-1', file: 'assessment.json', class: 'redacted-span', line: 1, column: 29, sha256: sha256Hex('password = PEXSYNTHETICnotasecret0001') },
    ]);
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
