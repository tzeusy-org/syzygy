// The command as a whole, run against a fixture clone: what the production dependencies answer, a start whose output directory
// cannot be created, and where git's own messages go. Integration tier: each test spawns git.
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { productionDependencies } from './command.js';
import {
  dependencies, listing, readJson, runExplain, scratchWithSubject, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';

const POLICY_FILE = fileURLToPath(new URL('../../../../.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json', import.meta.url));
const deps = dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted));

describe('a run on the production dependencies', () => {
  it('screens with the declared policy file: its digest recorded, each file of the commit admitted with its class or withheld', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'production-run');
    const result = await runExplain(
      ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      productionDependencies(),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const digest = createHash('sha256').update(readFileSync(POLICY_FILE)).digest('hex');
    expect(record['screeningPolicy']).toEqual({ identity: digest });
    expect(record['classificationPolicy']).toEqual({ identity: digest });
    const decided = {
      admitted: (record['admitted'] as Array<Record<string, string>>).map(({ path, class: kind }) => `${path} ${kind}`),
      excluded: (record['excluded'] as Array<Record<string, string>>).map(({ path, class: kind }) => `${path} ${kind}`),
    };
    // The planted file matches no detector, but no classification rule places a `.env` file, so it is withheld fail-closed.
    expect(decided).toEqual({
      admitted: ['README.md project-documentation', 'src/main.py code-content'],
      excluded: ['secrets/planted.env unclassifiable-excluded'],
    });
  });
});

describe('an output directory the command cannot create', () => {
  it('refuses the start with exit 2 and a message, not an uncaught failure', async () => {
    const { scratch, subject } = scratchWithSubject();
    const locked = join(scratch, 'locked');
    mkdirSync(locked);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', join(locked, 'run'), '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)];
    chmodSync(locked, 0o500);
    try {
      const before = listing(scratch);
      const result = await runExplain(args, deps);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(`syzygy explain: refused to start: the output directory ${join(locked, 'run')} cannot be created (EACCES)\n`);
      expect(listing(scratch)).toEqual(before);
    } finally {
      chmodSync(locked, 0o700);
    }
  });
});

describe("git's own message reaches the operator's terminal, never the record or the site", () => {
  it.each([
    ['a revision that names no commit', 'existing', 'no-such-revision', 'the revision "no-such-revision" does not resolve to exactly one commit in the clone'],
    // Since the #1235 review N1 the clone is first checked to be the path named, so a missing one stops there.
    ['a clone path that does not exist', 'missing', 'HEAD', 'the path named is not a clone: git finds no repository whose top is that path'],
  ])('%s: the recorded and published reason names no path of the clone', async (_case, clone, revision, reason) => {
    const { scratch, subject } = scratchWithSubject();
    const repo = clone === 'existing' ? subject : join(scratch, 'no-such-clone');
    const out = join(scratch, 'run');
    const result = await runExplain(
      ['--repo', repo, '--commit', revision, '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      deps,
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['subject'] as Record<string, unknown>)['commit']).toEqual({ unknown: reason });
    expect(readFileSync(join(out, 'site', 'source.html'), 'utf8')).not.toContain(scratch);
    if (clone === 'missing') expect(result.stderr).toContain(`syzygy explain: git said: `);
  });
});

describe("the command's git reads none of the operator's git settings", () => {
  it('ignores an inherited GIT_ variable and an unreadable global or XDG configuration', async () => {
    const { scratch, subject } = scratchWithSubject();
    const home = join(scratch, 'home');
    mkdirSync(join(home, '.config', 'git'), { recursive: true });
    // Configuration git cannot parse: read by any git call that loads it, it fails the call.
    writeFileSync(join(home, '.gitconfig'), '[core\nbroken = \n');
    writeFileSync(join(home, '.config', 'git', 'config'), '[core\nbroken = \n');
    const saved = { HOME: process.env['HOME'], XDG_CONFIG_HOME: process.env['XDG_CONFIG_HOME'], GIT_DIR: process.env['GIT_DIR'] };
    process.env['HOME'] = home;
    process.env['XDG_CONFIG_HOME'] = join(home, '.config');
    process.env['GIT_DIR'] = join(scratch, 'no-such-git-directory');
    try {
      const out = join(scratch, 'run');
      const result = await runExplain(
        ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
        deps,
      );
      expect(result.status).toBe(0);
      const commit = (readJson(join(out, 'run-record.json'))['subject'] as Record<string, unknown>)['commit'];
      expect(commit).toMatch(/^[0-9a-f]{40}$/u);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
