#!/usr/bin/env node
// One-shot Polaris Folio CLI (`polaris <repo-or-url>` plus build, validate, verify-branches, benchmark, atlas).
import { lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleAtlas, type FolioBundleFiles } from '../core/bundle.js';
import type { PolarisFolioEditionInput } from '../core/edition.js';
import { validateAtlasInput, validateEdition } from '../core/validate.js';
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

const BOOLEAN_FLAGS = new Set(['serve', 'browser', 'synthetic', 'strip-coords', 'help', 'version', 'h', 'v']);
const VALUE_FLAGS = new Set([
  'commit',
  'journey',
  'out',
  'save-edition',
  'edition',
  'stand-in',
  'collection-href',
  'host',
  'port',
  'policy',
  'repo',
  'corpus',
  'json',
  'md',
  'entries',
  'title',
  'subtitle',
]);

interface ParsedArgs {
  readonly positionals: string[];
  readonly flags: Record<string, string | boolean>;
  readonly error?: string;
}

function parseArgv(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      const key = eq !== -1 ? tok.slice(2, eq) : tok.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        if (eq !== -1) return { positionals, flags, error: `Flag --${key} does not accept a value` };
        flags[key] = true;
      } else if (VALUE_FLAGS.has(key)) {
        if (eq !== -1) {
          const val = tok.slice(eq + 1);
          if (val.length === 0) return { positionals, flags, error: `Flag --${key} requires a non-empty value` };
          flags[key] = val;
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith('--')) {
            return { positionals, flags, error: `Flag --${key} requires a value` };
          }
          flags[key] = next;
          i += 1;
        }
      } else {
        return { positionals, flags, error: `Unknown flag --${key}` };
      }
    } else if (tok === '-h') {
      flags['help'] = true;
    } else if (tok === '-v') {
      flags['version'] = true;
    } else if (tok.startsWith('-')) {
      return { positionals, flags, error: `Unknown flag ${tok}` };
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

function parsePort(portStr: string | undefined, defaultPort: number): number {
  if (portStr === undefined) return defaultPort;
  if (!/^\d+$/u.test(portStr)) {
    throw new Error(`Invalid --port ${JSON.stringify(portStr)}: expected an integer in 0..65535`);
  }
  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid --port ${JSON.stringify(portStr)}: expected an integer in 0..65535`);
  }
  return port;
}

/**
 * Canonicalizes a path in exact POSIX top-down order (including non-existent tails, dangling symlinks,
 * and relative `../` symlinks reached through symlinked ancestor directories).
 */
function canonicalizePath(targetPath: string): string {
  const abs = resolve(targetPath);
  const parsed = parse(abs);
  let current = parsed.root;
  const queue = abs.slice(parsed.root.length).split(sep).filter((s) => s.length > 0);
  let hops = 0;

  while (queue.length > 0) {
    const seg = queue.shift()!;
    if (seg === '.') continue;
    if (seg === '..') {
      current = dirname(current);
      continue;
    }
    const next = join(current, seg);
    let st;
    try {
      st = lstatSync(next);
    } catch {
      current = next;
      while (queue.length > 0) {
        const rem = queue.shift()!;
        if (rem === '.') continue;
        if (rem === '..') current = dirname(current);
        else current = join(current, rem);
      }
      return current;
    }
    if (st.isSymbolicLink()) {
      hops += 1;
      if (hops > 40) {
        throw new Error(`SEC-4 refusal: symlink depth limit exceeded while resolving ${targetPath}`);
      }
      const linkTarget = readlinkSync(next);
      if (isAbsolute(linkTarget)) {
        const lp = parse(linkTarget);
        current = lp.root;
        const linkSegs = linkTarget.slice(lp.root.length).split(sep).filter((s) => s.length > 0);
        queue.unshift(...linkSegs);
      } else {
        const linkSegs = linkTarget.split(sep).filter((s) => s.length > 0);
        queue.unshift(...linkSegs);
      }
      continue;
    }
    current = next;
  }
  return current;
}

function isSameOrInside(candidatePath: string, containerDir: string): boolean {
  const c = canonicalizePath(candidatePath);
  const root = canonicalizePath(containerDir);
  return c === root || c.startsWith(`${root}${sep}`);
}

function parseJsonSafe(raw: string, label: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    // Never echo raw JSON snippets in SyntaxError messages (avoids leaking secret-shaped tokens locally).
    throw new Error(`Invalid JSON syntax in ${label}`);
  }
}

function assertNotWritingIntoSubjectRepo(outPath: string, repoDir: string, isRemoteClone: boolean, label: string): void {
  if (isRemoteClone) return;
  if (isSameOrInside(outPath, repoDir)) {
    throw new Error(
      `SEC-4 refusal: ${label} (${resolve(outPath)}) must not write inside the target repository (${resolve(repoDir)})`,
    );
  }
}

/** Writes strictly the 5 known Folio bundle files atomically without recursively deleting arbitrary directories. */
function writeBundleDir(outDir: string, files: FolioBundleFiles): void {
  const resolvedOut = resolve(outDir);
  mkdirSync(resolvedOut, { recursive: true });
  const names: readonly (keyof FolioBundleFiles)[] = ['index.html', 'polaris.css', 'polaris.js', 'edition.js', 'manifest.json'];
  const staged: { readonly tmp: string; readonly dest: string }[] = [];
  for (const name of names) {
    const tmp = join(resolvedOut, `.${name}.polaris-tmp-${process.pid}`);
    writeFileSync(tmp, files[name], 'utf8');
    staged.push({ tmp, dest: join(resolvedOut, name) });
  }
  for (const { tmp, dest } of staged) {
    renameSync(tmp, dest);
  }
}

export async function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): Promise<number> {
  const { positionals, flags, error } = parseArgv(argv);

  if (error !== undefined) {
    io.stderr(`${error}\n${usage()}`);
    return 2;
  }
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
        const raw = parseJsonSafe(readFileSync(editionPath, 'utf8'), editionPath);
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
        assertNotWritingIntoSubjectRepo(outDir, repo.repoDir, repo.isRemoteClone, '--out');
        const session = await runAuthorSession({
          repoDir: repo.repoDir,
          repoName: repo.repoName,
          commit: repo.commit,
          ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
          policy,
          editionPath,
          ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
        });
        if (!session.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: session.diagnostics, disclosure: session.disclosure }, null, 2));
          return 1;
        }
        writeBundleDir(outDir, session.bundle.files);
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
        const raw = parseJsonSafe(readFileSync(editionPath, 'utf8'), editionPath);
        const needed = collectReferencedPaths(raw);
        const snap = await readPinnedSources(repo.repoDir, repo.commit, policy, { onlyPaths: needed });
        const validated = validateEdition(raw, snap.sources, { screenText: createEditionTextScreener(policy) });
        if (!validated.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: validated.diagnostics }, null, 2));
          return 1;
        }
        const report = verifyBranches(validated.edition as PolarisFolioEditionInput, snap.sources);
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
        const loaded = parseJsonSafe(readFileSync(corpusPath, 'utf8'), corpusPath) as BenchmarkSubjectSpec[];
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
      const policy = loadScreeningPolicy(policyPath);
      const rawEntries = parseJsonSafe(readFileSync(entriesPath, 'utf8'), entriesPath);
      const title = strFlag(flags, 'title');
      const subtitle = strFlag(flags, 'subtitle');
      const validated = validateAtlasInput(rawEntries, {
        ...(title !== undefined ? { title } : {}),
        ...(subtitle !== undefined ? { subtitle } : {}),
        screenText: createEditionTextScreener(policy),
      });
      if (!validated.ok) {
        io.stderr(JSON.stringify({ ok: false, diagnostics: validated.diagnostics }, null, 2));
        return 1;
      }
      const html = bundleAtlas({
        entries: validated.entries,
        ...(title !== undefined ? { title } : {}),
        ...(subtitle !== undefined ? { subtitle } : {}),
      });
      mkdirSync(resolve(outDir), { recursive: true });
      writeFileSync(join(resolve(outDir), 'index.html'), html, 'utf8');
      io.stdout(`Atlas written to ${join(resolve(outDir), 'index.html')} (${validated.entries.length} entries)`);
      return 0;
    }

    // Default one-shot mode: `polaris <repo-or-url> ...`
    let servePort = 8765;
    if (flags['serve'] === true) {
      const host = strFlag(flags, 'host') ?? '127.0.0.1';
      const check = validateServeHost(host);
      if (!check.ok) {
        io.stderr(check.reason);
        return 1;
      }
      servePort = parsePort(strFlag(flags, 'port'), 8765);
    }

    const target = cmd;
    const policy = loadScreeningPolicy(policyPath);
    const repo = await resolveTargetRepository(target, {
      ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
    });

    const explicitOut = strFlag(flags, 'out');
    const defaultOutCandidate = resolve('.polaris-folio', repo.repoName);
    const outDir =
      explicitOut
      ?? (!repo.isRemoteClone && isSameOrInside(defaultOutCandidate, repo.repoDir)
        ? join(tmpdir(), 'polaris-folio-out', repo.repoName)
        : defaultOutCandidate);
    const saveEdition = strFlag(flags, 'save-edition');

    try {
      assertNotWritingIntoSubjectRepo(outDir, repo.repoDir, repo.isRemoteClone, '--out');
      if (saveEdition !== undefined) {
        assertNotWritingIntoSubjectRepo(saveEdition, repo.repoDir, repo.isRemoteClone, '--save-edition');
      }

      const session = await runAuthorSession({
        repoDir: repo.repoDir,
        repoName: repo.repoName,
        commit: repo.commit,
        ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
        policy,
        ...(strFlag(flags, 'journey') !== undefined ? { journey: strFlag(flags, 'journey') } : {}),
        ...(strFlag(flags, 'edition') !== undefined ? { editionPath: strFlag(flags, 'edition') } : {}),
        ...(strFlag(flags, 'stand-in') !== undefined ? { standInDir: strFlag(flags, 'stand-in') } : {}),
        ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
      });

      if (!session.ok) {
        io.stderr(
          JSON.stringify(
            { ok: false, attempts: session.attempts, diagnostics: session.diagnostics, disclosure: session.disclosure },
            null,
            2,
          ),
        );
        return 1;
      }

      writeBundleDir(outDir, session.bundle.files);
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
        const srv = await startFolioServer(outDir, { host, port: servePort });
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
