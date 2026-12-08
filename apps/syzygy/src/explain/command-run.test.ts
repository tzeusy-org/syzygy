// The command as a whole, run against a fixture clone: what the production dependencies answer, a start whose output directory
// cannot be created, and where git's own messages go. Integration tier: each test spawns git.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { productionDependencies } from './command.js';
import {
  dependencies, listing, readJson, runExplain, scratchWithSubject, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';

const deps = dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted));

describe('a run on the production dependencies', () => {
  it('stops blocked, with its admitted set Unknown', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'production-run');
    const result = await runExplain(
      ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      productionDependencies(),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['stop'] as Record<string, unknown>)['reason']).toBe('evidence or access blocked');
    expect(Object.keys(record['admitted'] as object)).toEqual(['unknown']);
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
    ['a revision that names no commit', 'existing', 'no-such-revision'],
    ['a clone path that does not exist', 'missing', 'HEAD'],
  ])('%s: the recorded and published reason names no path of the clone', async (_case, clone, revision) => {
    const { scratch, subject } = scratchWithSubject();
    const repo = clone === 'existing' ? subject : join(scratch, 'no-such-clone');
    const out = join(scratch, 'run');
    const result = await runExplain(
      ['--repo', repo, '--commit', revision, '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      deps,
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['subject'] as Record<string, unknown>)['commit']).toEqual({
      unknown: `the revision ${JSON.stringify(revision)} does not resolve to exactly one commit in the clone`,
    });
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
