#!/usr/bin/env node
// One-shot Polaris Folio CLI (`polaris <repo-or-url>` plus build, validate, verify-branches, benchmark, atlas).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleAtlas, type FolioBundleFiles } from '../core/bundle.js';
import type { AtlasEntry, PolarisFolioEditionInput } from '../core/edition.js';
import { validateEdition } from '../core/validate.js';
import { runAuthorSession } from './author.js';
import { renderBenchmarkMarkdown, runBenchmark, type BenchmarkSubjectSpec } from './benchmark.js';
import { buildSyntheticTwoDecisionFixture, verifyBranches } from './branch-verify.js';
import { collectReferencedPaths, readPinnedSources, resolveTargetRepository } from './git-pin.js';
import { createEditionTextScreener, loadScreeningPolicy } from './screen.js';
import { startFolioServer, validateServeHost } from './serve.js';

export const POLARIS_CLI_VERSION = '1.0.0' as const;

export interface CliIo {
  readonly stdout: (msg: string) => void;
  readonly stderr: (msg: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => process.stdout.write(`${msg}\n`),
  stderr: (msg) => process.stderr.write(`${msg}\n`),
};

function usage(): string {
  return `polaris ${POLARIS_CLI_VERSION} — One-shot Polaris Folio CLI

Usage:
  polaris <repo-or-url> [--commit <rev>] [--journey <topic>] [--out <dir>] [--save-edition <json>]
                        [--edition <json> | --stand-in <dir>] [--collection-href <href>]
                        [--serve] [--host <ip>] [--port <n>] [--policy <path>]
  polaris build <edition.json> --repo <path> [--commit <rev>] --out <dir> [--collection-href <href>]
  polaris validate <edition.json> --repo <path> [--commit <rev>]
  polaris verify-branches [--synthetic | <edition.json> --repo <path> [--commit <rev>]]
  polaris benchmark [--corpus <json>] [--browser] [--strip-coords] [--json <path>] [--md <path>]
  polaris atlas --entries <json> --out <dir> [--title <text>] [--subtitle <text>]
`;
}

interface ParsedArgs {
  readonly positionals: string[];
  readonly flags: Record<string, string | boolean>;
}

function parseArgv(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const booleanFlags = new Set(['serve', 'browser', 'synthetic', 'strip-coords', 'help', 'version', 'h', 'v']);

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        if (booleanFlags.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith('--')) {
            flags[key] = true;
          } else {
            flags[key] = next;
            i += 1;
          }
        }
      }
    } else if (tok === '-h') {
      flags['help'] = true;
    } else if (tok === '-v') {
      flags['version'] = true;
    } else {
      positionals.push(tok);
    }
  }
  return { positionals, flags };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function writeBundleDir(outDir: string, files: FolioBundleFiles): void {
  const resolvedOut = resolve(outDir);
  rmSync(resolvedOut, { recursive: true, force: true });
  mkdirSync(resolvedOut, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(resolvedOut, name), content, 'utf8');
  }
}

export async function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): Promise<number> {
  const { positionals, flags } = parseArgv(argv);

  if (flags['version'] === true) {
    io.stdout(`polaris ${POLARIS_CLI_VERSION}`);
    return 0;
  }
  if (flags['help'] === true || positionals.length === 0) {
    io.stdout(usage());
    return 0;
  }

  const cmd = positionals[0]!;
  const policyPath = strFlag(flags, 'policy');

  try {
    if (cmd === 'validate') {
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      if (!editionPath || !repoTarget) {
        io.stderr('Usage: polaris validate <edition.json> --repo <path> [--commit <rev>]');
        return 2;
      }
      const policy = loadScreeningPolicy(policyPath);
      const repo = await resolveTargetRepository(repoTarget, {
        ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
      });
      try {
        const raw: unknown = JSON.parse(readFileSync(editionPath, 'utf8'));
        const needed = collectReferencedPaths(raw);
        const snap = await readPinnedSources(repo.repoDir, repo.commit, policy, {
          onlyPaths: needed,
          ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
        });
        const res = validateEdition(raw, snap.sources, { screenText: createEditionTextScreener(policy) });
        if (!res.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: res.diagnostics }, null, 2));
          return 1;
        }
        io.stdout(
          JSON.stringify(
            {
              ok: true,
              commit: repo.commit,
              stats: { ...res.stats, pinnedFiles: Object.keys(snap.sources).length },
              withheldFiles: snap.withheldFiles.length,
              redactedSpanFiles: snap.redactedSpanFiles.length,
            },
            null,
            2,
          ),
        );
        return 0;
      } finally {
        repo.cleanup();
      }
    }

    if (cmd === 'build') {
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      const outDir = strFlag(flags, 'out');
      if (!editionPath || !repoTarget || !outDir) {
        io.stderr('Usage: polaris build <edition.json> --repo <path> [--commit <rev>] --out <dir>');
        return 2;
      }
      const policy = loadScreeningPolicy(policyPath);
      const repo = await resolveTargetRepository(repoTarget, {
        ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
      });
      try {
        const session = await runAuthorSession({
          repoDir: repo.repoDir,
          repoName: basename(repo.repoDir),
          commit: repo.commit,
          ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
          policy,
          editionPath,
          ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
        });
        if (!session.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: session.diagnostics }, null, 2));
          return 1;
        }
        writeBundleDir(outDir, session.bundle.files);
      const saveEdition = strFlag(flags, 'save-edition');
      if (saveEdition !== undefined) {
        const { sources: _s, disclosure: _d, ...authoredEdition } = session.bundle.edition;
        writeFileSync(resolve(saveEdition), `${JSON.stringify(authoredEdition, null, 2)}\n`, 'utf8');
      }
        io.stdout(
          JSON.stringify(
            {
              ok: true,
              outDir: resolve(outDir),
              commit: repo.commit,
              bundleDigest: session.bundle.manifest.bundleDigest,
              stats: session.bundle.manifest.stats,
            },
            null,
            2,
          ),
        );
        return 0;
      } finally {
        repo.cleanup();
      }
    }

    if (cmd === 'verify-branches') {
      if (flags['synthetic'] === true || positionals.length === 1) {
        const synth = buildSyntheticTwoDecisionFixture();
        const t = verifyBranches(synth.trueEdition, synth.sources);
        const f = verifyBranches(synth.falseCommentTrapEdition, synth.sources);
        const u = verifyBranches(synth.unknownEdition, synth.sources);
        const passed =
          t.status === 'pass'
          && f.status === 'fail'
          && f.defects.some((d) => d.code === 'comment-gate-conflation')
          && u.status === 'unknown';
        io.stdout(JSON.stringify({ ok: passed, true: t, falseCommentTrap: f, unknown: u }, null, 2));
        return passed ? 0 : 1;
      }
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      if (!editionPath || !repoTarget) {
        io.stderr('Usage: polaris verify-branches [--synthetic | <edition.json> --repo <path>]');
        return 2;
      }
      const policy = loadScreeningPolicy(policyPath);
      const repo = await resolveTargetRepository(repoTarget, {
        ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
      });
      try {
        const raw = JSON.parse(readFileSync(editionPath, 'utf8')) as PolarisFolioEditionInput;
        const needed = collectReferencedPaths(raw);
        const snap = await readPinnedSources(repo.repoDir, repo.commit, policy, { onlyPaths: needed });
        const report = verifyBranches(raw, snap.sources);
        io.stdout(JSON.stringify(report, null, 2));
        return report.status === 'fail' ? 1 : 0;
      } finally {
        repo.cleanup();
      }
    }

    if (cmd === 'benchmark') {
      const policy = loadScreeningPolicy(policyPath);
      const corpusPath = strFlag(flags, 'corpus');
      const subjects: BenchmarkSubjectSpec[] = [];
      if (corpusPath !== undefined) {
        const loaded = JSON.parse(readFileSync(corpusPath, 'utf8')) as BenchmarkSubjectSpec[];
        subjects.push(...loaded);
      } else {
        const synth = buildSyntheticTwoDecisionFixture();
        subjects.push({
          id: 'synthetic-dispatch-gate',
          label: 'synthetic/dispatch-gate',
          origin: 'built-in-synthetic',
          inline: { edition: synth.trueEdition, sources: synth.sources },
        });
      }
      const report = await runBenchmark(subjects, policy, {
        browser: flags['browser'] === true,
        stripCoordinates: flags['strip-coords'] === true,
      });
      const jsonOut = strFlag(flags, 'json');
      if (jsonOut !== undefined) {
        writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      }
      const mdOut = strFlag(flags, 'md');
      const md = renderBenchmarkMarkdown(report);
      if (mdOut !== undefined) {
        writeFileSync(mdOut, md, 'utf8');
      }
      io.stdout(md);
      return report.passed ? 0 : 1;
    }

    if (cmd === 'atlas') {
      const entriesPath = strFlag(flags, 'entries');
      const outDir = strFlag(flags, 'out');
      if (!entriesPath || !outDir) {
        io.stderr('Usage: polaris atlas --entries <json> --out <dir> [--title <text>] [--subtitle <text>]');
        return 2;
      }
      const entries = JSON.parse(readFileSync(entriesPath, 'utf8')) as AtlasEntry[];
      const html = bundleAtlas({
        entries,
        ...(strFlag(flags, 'title') !== undefined ? { title: strFlag(flags, 'title') } : {}),
        ...(strFlag(flags, 'subtitle') !== undefined ? { subtitle: strFlag(flags, 'subtitle') } : {}),
      });
      mkdirSync(resolve(outDir), { recursive: true });
      writeFileSync(join(resolve(outDir), 'index.html'), html, 'utf8');
      io.stdout(`Atlas written to ${join(resolve(outDir), 'index.html')} (${entries.length} entries)`);
      return 0;
    }

    // Default one-shot mode: `polaris <repo-or-url> ...`
    if (flags['serve'] === true) {
      const host = strFlag(flags, 'host') ?? '127.0.0.1';
      const check = validateServeHost(host);
      if (!check.ok) {
        io.stderr(check.reason);
        return 1;
      }
    }
    const target = cmd;
    const policy = loadScreeningPolicy(policyPath);
    const repo = await resolveTargetRepository(target, {
      ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
    });
    const outDir = strFlag(flags, 'out') ?? resolve('.polaris-folio', basename(repo.repoDir));

    try {
      const session = await runAuthorSession({
        repoDir: repo.repoDir,
        repoName: basename(repo.repoDir),
        commit: repo.commit,
        ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
        policy,
        ...(strFlag(flags, 'journey') !== undefined ? { journey: strFlag(flags, 'journey') } : {}),
        ...(strFlag(flags, 'edition') !== undefined ? { editionPath: strFlag(flags, 'edition') } : {}),
        ...(strFlag(flags, 'stand-in') !== undefined ? { standInDir: strFlag(flags, 'stand-in') } : {}),
        ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
      });

      if (!session.ok) {
        io.stderr(JSON.stringify({ ok: false, attempts: session.attempts, diagnostics: session.diagnostics }, null, 2));
        return 1;
      }

      writeBundleDir(outDir, session.bundle.files);
      const saveEdition = strFlag(flags, 'save-edition');
      if (saveEdition !== undefined) {
        const { sources: _s, disclosure: _d, ...authoredEdition } = session.bundle.edition;
        writeFileSync(resolve(saveEdition), `${JSON.stringify(authoredEdition, null, 2)}\n`, 'utf8');
      }
      io.stdout(
        JSON.stringify(
          {
            ok: true,
            outDir: resolve(outDir),
            commit: repo.commit,
            attempts: session.attempts,
            bundleDigest: session.bundle.manifest.bundleDigest,
            stats: session.bundle.manifest.stats,
          },
          null,
          2,
        ),
      );

      if (flags['serve'] === true) {
        const host = strFlag(flags, 'host') ?? '127.0.0.1';
        const portStr = strFlag(flags, 'port');
        const port = portStr !== undefined ? Number(portStr) : 8765;
        const srv = await startFolioServer(outDir, { host, port });
        io.stdout(`Serving Polaris Folio (${srv.kind}) at ${srv.url} — Ctrl+C to stop`);
        await new Promise<void>((res) => {
          const stop = (): void => {
            void srv.close().finally(() => res());
          };
          process.once('SIGINT', stop);
          process.once('SIGTERM', stop);
        });
      }
      return 0;
    } finally {
      repo.cleanup();
    }
  } catch (err) {
    io.stderr(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

const isDirectEntry =
  process.argv[1] !== undefined && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isDirectEntry) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
