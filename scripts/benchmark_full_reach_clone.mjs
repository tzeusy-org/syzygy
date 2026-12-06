#!/usr/bin/env node
// Full-reach plain arm builder & published-results validator (pursuit 2026-11-21b R1 slice 6, syzygy-5dhm.100).
//
// Builds a clean, `.git`-free full-reach copy of a pinned commit from a PUBLIC CORPUS repository,
// omitting ONLY files matched by the unchanged secret detectors (policy + scope + configuration),
// plus fail-closed non-UTF-8 / binary-NUL blobs and non-regular entries (symlinks / submodules) per SEC-5.
// Every other regular UTF-8 file (including files equal-reach drops for denied-path, unknown-extraction-class,
// or active-content) is retained byte-for-byte.
//
//   node scripts/benchmark_full_reach_clone.mjs --clone <local clone> --subject <repo URL> --commit <40-hex> --out <new dir> \
//       [--corpus <corpus.json>] [--policy-file <policy.json>] [--manifest-out <new file>]
//   node scripts/benchmark_full_reach_clone.mjs --validate-published <results.json> [--corpus <corpus.json>] [--protocol-sha256 <64-hex>]
//   node scripts/benchmark_full_reach_clone.mjs --selftest
//
// Safety & SEC-5 invariants:
// - Public corpus repositories ONLY: validates the sealed corpus document and refuses any non-corpus,
//   private, synthetic, or unpinned repository before reading a single blob.
// - Never weakens secret detection: loads and compiles ALL unchanged secret detectors from the bound
//   dossier policy (base detectors + scopeDetectors + configurationDetectors). Fails closed on any
//   detector compilation or runtime error.
// - Never overwrites or deletes a pre-existing `--out` or staging `.building` directory; refuses `--out`
//   inside any Git work tree; refuses symlinks and `.git` entries; builds under a new sibling staging
//   directory and renames to `--out` only after full on-disk verification.
// - Never emits secret content or raw paths of secret-flagged files in logs or manifests (only SHA-256
//   digests of omitted secret paths are recorded).
// - Runs Git with no system/global config, no hooks, no lazy fetch, and no network access.
// Exit 0 on success, 1 on validation refusal (--validate-published), 2 on build refusal or usage error.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SCRIPT), '..');
const MODULE_SRC = path.join(ROOT, 'packages/polaris-dossier/src/benchmark-full-reach.ts');
const DEFAULT_CORPUS_REL = 'docs/polaris-generation/dossier-corpus-v2.json';
const DEFAULT_POLICY_REL = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json';
const MAX_BUFFER = 1 << 28;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

class Refusal extends Error {}
const refuse = (why) => { throw new Refusal(why); };

function existsOrSymlink(target) {
  try {
    fs.lstatSync(target);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

function cleanGitEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  env['GIT_CONFIG_NOSYSTEM'] = '1';
  env['GIT_CONFIG_GLOBAL'] = os.devNull;
  env['GIT_NO_LAZY_FETCH'] = '1';
  env['GIT_NO_REPLACE_OBJECTS'] = '1';
  env['GIT_TERMINAL_PROMPT'] = '0';
  env['GIT_OPTIONAL_LOCKS'] = '0';
  return env;
}

function insideGitWorkTree(targetPath) {
  let probe = path.resolve(targetPath);
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  try {
    const out = execFileSync('git', ['-C', probe, 'rev-parse', '--is-inside-work-tree', '--is-inside-git-dir'], {
      env: cleanGitEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    return out.split(/\r?\n/u).some((line) => line.trim() === 'true');
  } catch {
    return false;
  }
}

function resolveGitDir(clonePath) {
  const resolved = path.resolve(clonePath);
  if (!fs.existsSync(resolved)) refuse(`--clone does not exist: ${resolved}`);
  const stat = fs.lstatSync(resolved);
  if (stat.isSymbolicLink() || !stat.isDirectory()) refuse('--clone must be a local Git directory (not a symlink)');
  const dotGit = path.join(resolved, '.git');
  if (existsOrSymlink(dotGit)) {
    const dotStat = fs.lstatSync(dotGit);
    if (dotStat.isSymbolicLink() || !dotStat.isDirectory()) refuse('--clone/.git must be a regular directory (not a symlink or gitfile)');
    return dotGit;
  }
  return resolved;
}

function gitOf(gitDir) {
  const env = cleanGitEnv();
  return (args) => {
    try {
      return execFileSync('git', [
        '--git-dir', gitDir,
        '--no-replace-objects',
        '-c', 'core.fsmonitor=false',
        '-c', `core.hooksPath=${os.devNull}`,
        ...args,
      ], { env, maxBuffer: MAX_BUFFER, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      const detail = error && error.stderr ? Buffer.from(error.stderr).toString('utf8').trim().slice(0, 200) : 'git command failed';
      refuse(`git ${args[0]} failed: ${detail}`);
    }
  };
}

export function parseLsTree(raw) {
  const entries = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let start = 0; start < raw.length;) {
    let end = raw.indexOf(0, start);
    if (end < 0) end = raw.length;
    const bytes = raw.subarray(start, end);
    start = end + 1;
    if (bytes.length === 0) continue;
    let record;
    try { record = decoder.decode(bytes); } catch { refuse('a tree path is not strict UTF-8'); }
    const tab = record.indexOf('\t');
    const head = tab < 0 ? [] : record.slice(0, tab).split(' ');
    if (head.length !== 3 || !/^[0-7]{6}$/u.test(head[0]) || !/^[0-9a-f]{40,64}$/u.test(head[2])) {
      refuse('an ls-tree record is not of the expected form');
    }
    entries.push({ mode: head[0], type: head[1], oid: head[2], path: record.slice(tab + 1) });
  }
  return entries;
}

function readBoundedRegularFile(filePath, label) {
  let stat;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    refuse(`${label} cannot be read: ${filePath}`);
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    refuse(`${label} must be a regular file (not a symlink or directory)`);
  }
  if (stat.size > MAX_JSON_BYTES) {
    refuse(`${label} exceeds ${MAX_JSON_BYTES} bytes`);
  }
  const bytes = fs.readFileSync(filePath);
  if (bytes.length > MAX_JSON_BYTES) {
    refuse(`${label} exceeds ${MAX_JSON_BYTES} bytes`);
  }
  return bytes;
}

function readCommittedFile(relPath, label) {
  const abs = path.join(ROOT, relPath);
  const onDisk = readBoundedRegularFile(abs, label);
  try {
    const committed = execFileSync('git', ['-C', ROOT, '--no-replace-objects', 'show', `HEAD:${relPath}`], {
      env: cleanGitEnv(),
      maxBuffer: MAX_JSON_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!committed.equals(onDisk)) refuse(`${label} ${relPath} differs from committed HEAD bytes`);
  } catch (error) {
    if (error instanceof Refusal) throw error;
    refuse(`could not verify committed ${label} ${relPath} against HEAD`);
  }
  return onDisk;
}

function parseJsonBytes(bytes, label) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    refuse(`${label} is not valid UTF-8 JSON`);
  }
}

function readJsonFile(filePath, label = filePath) {
  return parseJsonBytes(readBoundedRegularFile(filePath, label), label);
}

function readCorpusJson(corpusPath) {
  if (corpusPath !== undefined) {
    return readJsonFile(path.resolve(corpusPath), '--corpus');
  }
  return parseJsonBytes(readCommittedFile(DEFAULT_CORPUS_REL, 'default corpus'), DEFAULT_CORPUS_REL);
}

function readPolicyBytes(policyFile) {
  if (policyFile !== undefined) {
    const resolved = path.resolve(policyFile);
    return { policyPath: path.relative(ROOT, resolved) || resolved, bytes: readBoundedRegularFile(resolved, '--policy-file') };
  }
  return { policyPath: DEFAULT_POLICY_REL, bytes: readCommittedFile(DEFAULT_POLICY_REL, 'default policy') };
}

async function loadFullReachModule() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'full-reach-mod-'));
  try {
    const out = path.join(dir, 'mod.mjs');
    await build({
      entryPoints: [MODULE_SRC],
      bundle: true,
      format: 'esm',
      platform: 'node',
      conditions: ['source'],
      outfile: out,
      logLevel: 'silent',
    });
    return await import(pathToFileURL(out).href);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function isInside(parentDir, candidate) {
  const rel = path.relative(parentDir, candidate);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

export async function buildFullReachCopy(mod, options) {
  const { clone, subject, commit, out, corpusPath, policyFile, manifestOut } = options;
  const corpus = readCorpusJson(corpusPath);
  const corpusCheck = mod.checkPublicCorpusSubject(corpus, subject, commit);
  if (!corpusCheck.ok) refuse(corpusCheck.why);

  const outDir = path.resolve(out);
  if (existsOrSymlink(outDir)) refuse(`${outDir} already exists`);
  if (insideGitWorkTree(path.dirname(outDir))) refuse('--out lies inside a Git repository');

  const workDir = path.join(path.dirname(outDir), `.${path.basename(outDir)}.building`);
  if (existsOrSymlink(workDir)) refuse(`${workDir} already exists`);

  const manifestPath = manifestOut === undefined ? undefined : path.resolve(manifestOut);
  if (manifestPath !== undefined) {
    if (existsOrSymlink(manifestPath)) refuse(`${manifestPath} already exists`);
    if (isInside(outDir, manifestPath) || isInside(workDir, manifestPath)) {
      refuse('--manifest-out must lie outside --out');
    }
  }

  const { policyPath, bytes: policyBytes } = readPolicyBytes(policyFile);
  const screenLoad = mod.buildFullReachDetectorScreen(policyBytes);
  if (!screenLoad.ok) refuse(screenLoad.why);
  const { screen } = screenLoad;

  const gitDir = resolveGitDir(clone);
  const git = gitOf(gitDir);
  let resolvedCommit = '';
  try {
    resolvedCommit = git(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]).toString('utf8').trim();
  } catch {
    resolvedCommit = '';
  }
  if (resolvedCommit !== commit) refuse(`the clone does not hold commit ${commit}`);

  const entries = parseLsTree(git(['ls-tree', '-r', '-z', '--full-tree', commit]));
  // Read blobs transiently so secret-flagged or binary-omitted payloads are never cached in memory.
  const bytesOf = (entry) => git(['cat-file', 'blob', entry.oid]);

  const kept = [];
  const omittedByReason = {
    'secret-detector-match': 0,
    'not-utf8-or-binary': 0,
    'not-a-regular-file': 0,
  };
  const omittedSecretPathDigests = [];

  for (const entry of entries) {
    const result = mod.classifyFullReachEntry(screen, entry, bytesOf);
    if (result.outcome === 'refuse') refuse(result.why);
    if (result.outcome === 'omit') {
      omittedByReason[result.reason] += 1;
      if (result.reason === 'secret-detector-match') {
        omittedSecretPathDigests.push(sha256(Buffer.from(entry.path, 'utf8')));
      }
      continue;
    }
    const target = path.resolve(workDir, entry.path);
    if (!target.startsWith(`${workDir}${path.sep}`)) refuse('a tree path would escape the output directory');
    kept.push({ path: entry.path, target, bytes: result.bytes, sha256: result.sha256 });
  }

  if (kept.length === 0) refuse('full-reach copy would be empty');
  omittedSecretPathDigests.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  let manifestWritten = false;
  fs.mkdirSync(workDir, { recursive: false });
  try {
    for (const file of kept) {
      fs.mkdirSync(path.dirname(file.target), { recursive: true });
      fs.writeFileSync(file.target, file.bytes, { flag: 'wx', mode: 0o644 });
    }

    // Verify on disk: no symlinks, no empty dirs, no .git entries, exact byte-for-byte SHA-256 match.
    const verified = [];
    let verifiedBytes = 0;
    const walk = (dir) => {
      const dirents = fs.readdirSync(dir, { withFileTypes: true });
      if (dirents.length === 0) refuse('staging tree contains an empty directory');
      for (const dirent of dirents) {
        if (dirent.name.toLowerCase() === '.git') refuse('staging tree contains a .git entry');
        const full = path.join(dir, dirent.name);
        const lstat = fs.lstatSync(full);
        if (lstat.isSymbolicLink()) refuse('staging tree contains a symbolic link');
        if (lstat.isDirectory()) walk(full);
        else if (lstat.isFile()) {
          const rel = path.relative(workDir, full).split(path.sep).join('/');
          const diskBytes = fs.readFileSync(full);
          verifiedBytes += diskBytes.length;
          verified.push({ path: rel, sha256: sha256(diskBytes) });
        } else {
          refuse('staging tree contains a non-regular file');
        }
      }
    };
    walk(workDir);

    const expectedMap = new Map(kept.map((f) => [f.path, f.sha256]));
    if (verified.length !== kept.length) refuse('on-disk file count differs from kept file count');
    for (const file of verified) {
      if (expectedMap.get(file.path) !== file.sha256) refuse('on-disk file digest differs from committed blob');
    }

    const filesOmitted = omittedByReason['secret-detector-match'] + omittedByReason['not-utf8-or-binary'] + omittedByReason['not-a-regular-file'];
    const manifest = {
      format: mod.FULL_REACH_MANIFEST_FORMAT,
      arm: mod.FULL_REACH_ARM,
      subject: {
        corpusId: corpusCheck.match.entry.id,
        repository: corpusCheck.match.entry.repository,
        visibility: 'public',
        commit,
      },
      corpus: corpusCheck.match.corpus,
      policy: {
        path: policyPath,
        policyId: screen.policyId,
        policyVersion: screen.policyVersion,
        sha256: screen.policySha256,
        detectorCounts: screen.detectorCounts,
      },
      counts: {
        filesInCommit: entries.length,
        filesRetained: verified.length,
        retainedBytes: verifiedBytes,
        filesOmitted,
        omittedByReason,
      },
      omittedSecretPathDigests,
      treeDigest: mod.fullReachTreeDigest(verified),
      outGitMetadataOmitted: true,
    };

    const manifestProblems = mod.fullReachManifestRefusals(manifest, corpus);
    if (manifestProblems.length > 0) refuse(`constructed manifest failed validation: ${manifestProblems.join('; ')}`);

    if (manifestPath !== undefined) {
      fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
      manifestWritten = true;
    }
    fs.renameSync(workDir, outDir);
    return manifest;
  } catch (error) {
    if (manifestWritten && manifestPath !== undefined) {
      fs.rmSync(manifestPath, { force: true });
    }
    fs.rmSync(workDir, { recursive: true, force: true });
    throw error;
  }
}

async function selftest() {
  const mod = await loadFullReachModule();
  const failures = [];
  const check = (name, ok) => { if (!ok) failures.push(name); };
  const expectRefused = async (name, fn) => {
    try {
      await fn();
      failures.push(`${name}: was not refused`);
    } catch (error) {
      if (!(error instanceof Refusal)) failures.push(`${name}: unexpected error ${error}`);
    }
  };

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'full-reach-selftest-'));
  try {
    // Build a synthetic Git repo containing:
    // 1. normal code file (kept)
    // 2. denied-path file with no secret: .env.example (dropped by equal-reach, KEPT by full-reach)
    // 3. unknown-extraction-class file: data/notes.custom (dropped by equal-reach, KEPT by full-reach)
    // 4. active-content file: web/demo.html with <script> (dropped by equal-reach, KEPT by full-reach)
    // 5. secret-flagged body file: config/creds.txt with an AWS access key id (OMITTED by full-reach)
    // 6. secret-flagged config-directive file: config/redis.conf with requirepass (OMITTED by full-reach)
    // 7. binary / NUL-byte file: assets/blob.bin (OMITTED fail-closed by full-reach)
    // 8. symlink: link.txt -> src/app.ts (OMITTED by full-reach)
    const repo = path.join(scratch, 'repo');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'data'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'web'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'config'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'assets'), { recursive: true });

    fs.writeFileSync(path.join(repo, 'src/app.ts'), 'export const answer = 42;\n');
    fs.writeFileSync(path.join(repo, '.env.example'), 'PORT=8080\nHOST=localhost\n');
    fs.writeFileSync(path.join(repo, 'data/notes.custom'), 'non-standard extension retained in full-reach\n');
    fs.writeFileSync(path.join(repo, 'web/demo.html'), '<html><body><script>console.log(1)</script></body></html>\n');
    // Synthetic AWS access key pattern matching base detector (never a real credential).
    const fakeAwsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    fs.writeFileSync(path.join(repo, 'config/creds.txt'), `key = "${fakeAwsKey}"\n`);
    fs.writeFileSync(path.join(repo, 'config/redis.conf'), 'requirepass supersecretvalue123\n');
    fs.writeFileSync(path.join(repo, 'assets/blob.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]));
    fs.symlinkSync('src/app.ts', path.join(repo, 'link.txt'));

    const env = {
      ...cleanGitEnv(),
      GIT_AUTHOR_NAME: 'Selftest', GIT_AUTHOR_EMAIL: 'selftest@invalid', GIT_AUTHOR_DATE: '946684800 +0000',
      GIT_COMMITTER_NAME: 'Selftest', GIT_COMMITTER_EMAIL: 'selftest@invalid', GIT_COMMITTER_DATE: '946684800 +0000',
    };
    const runGit = (args) => execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', ...args], { env, encoding: 'utf8' });
    runGit(['init', '-q', '--initial-branch=main']);
    runGit(['add', '-A']);
    runGit(['commit', '-q', '-m', 'synthetic']);
    const commit = runGit(['rev-parse', 'HEAD']).trim();

    // Load the committed default v2 corpus and substitute C01's commit with our synthetic commit, re-sealing it.
    const realCorpus = readCorpusJson(undefined);
    const corpusCopy = structuredClone(realCorpus);
    corpusCopy.entries[0].commit = commit;
    // Re-seal using canonical JSON helper from corpus module via a quick deterministic override:
    const { corpusSeal } = await (async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-mod-'));
      try {
        const out = path.join(dir, 'corpus.mjs');
        await build({
          entryPoints: [path.join(ROOT, 'packages/polaris-dossier/src/corpus.ts')],
          bundle: true, format: 'esm', platform: 'node', conditions: ['source'], outfile: out, logLevel: 'silent',
        });
        return await import(pathToFileURL(out).href);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    })();
    corpusCopy.seal.sha256 = corpusSeal(corpusCopy);
    const corpusFile = path.join(scratch, 'corpus.json');
    fs.writeFileSync(corpusFile, JSON.stringify(corpusCopy));

    const outDir = path.join(scratch, 'full-reach-out');
    const manifestFile = path.join(scratch, 'manifest.json');
    const manifest = await buildFullReachCopy(mod, {
      clone: repo,
      subject: corpusCopy.entries[0].repository,
      commit,
      out: outDir,
      corpusPath: corpusFile,
      manifestOut: manifestFile,
    });

    check('arm is full-reach', manifest.arm === 'full-reach');
    check('outGitMetadataOmitted is true', manifest.outGitMetadataOmitted === true);
    check('no .git inside out', !fs.existsSync(path.join(outDir, '.git')));
    check('kept exactly 4 non-secret UTF-8 files', manifest.counts.filesRetained === 4);
    check('omitted 2 secret-flagged files', manifest.counts.omittedByReason['secret-detector-match'] === 2);
    check('omitted 1 binary/non-utf8 file', manifest.counts.omittedByReason['not-utf8-or-binary'] === 1);
    check('omitted 1 symlink', manifest.counts.omittedByReason['not-a-regular-file'] === 1);
    check('normal file kept', fs.existsSync(path.join(outDir, 'src/app.ts')));
    check('denied-path file without secret kept', fs.existsSync(path.join(outDir, '.env.example')));
    check('unknown-extension file kept', fs.existsSync(path.join(outDir, 'data/notes.custom')));
    check('active-content file kept', fs.existsSync(path.join(outDir, 'web/demo.html')));
    check('secret body file omitted', !fs.existsSync(path.join(outDir, 'config/creds.txt')));
    check('secret config directive file omitted', !fs.existsSync(path.join(outDir, 'config/redis.conf')));
    check('binary file omitted', !fs.existsSync(path.join(outDir, 'assets/blob.bin')));
    check('symlink omitted', !existsOrSymlink(path.join(outDir, 'link.txt')));
    const manifestText = fs.readFileSync(manifestFile, 'utf8');
    check('manifest leaks no secret or raw secret path', !manifestText.includes(fakeAwsKey) && !manifestText.includes('creds.txt') && !manifestText.includes('redis.conf'));

    // Pre-existing .building directory must be refused and NEVER deleted.
    const preBuilding = path.join(scratch, '.target.building');
    fs.mkdirSync(preBuilding);
    fs.writeFileSync(path.join(preBuilding, 'keep.txt'), 'keep\n');
    await expectRefused('pre-existing .building', () => buildFullReachCopy(mod, {
      clone: repo, subject: corpusCopy.entries[0].repository, commit, out: path.join(scratch, 'target'), corpusPath: corpusFile,
    }));
    check('pre-existing .building preserved', fs.readFileSync(path.join(preBuilding, 'keep.txt'), 'utf8') === 'keep\n');

    await expectRefused('existing --out', () => buildFullReachCopy(mod, {
      clone: repo, subject: corpusCopy.entries[0].repository, commit, out: outDir, corpusPath: corpusFile,
    }));
    await expectRefused('non-corpus repo', () => buildFullReachCopy(mod, {
      clone: repo, subject: 'https://github.com/unknown/not-in-corpus', commit, out: path.join(scratch, 'x1'), corpusPath: corpusFile,
    }));
    const syntheticEntry = corpusCopy.entries.find((e) => e.visibility === 'synthetic');
    await expectRefused('synthetic corpus repo', () => buildFullReachCopy(mod, {
      clone: repo, subject: syntheticEntry.repository, commit: syntheticEntry.commit, out: path.join(scratch, 'x2'), corpusPath: corpusFile,
    }));
    await expectRefused('inside git work tree', () => buildFullReachCopy(mod, {
      clone: repo, subject: corpusCopy.entries[0].repository, commit, out: path.join(repo, 'nested-out'), corpusPath: corpusFile,
    }));
    await expectRefused('inside git dir', () => buildFullReachCopy(mod, {
      clone: repo, subject: corpusCopy.entries[0].repository, commit, out: path.join(repo, '.git', 'nested-out'), corpusPath: corpusFile,
    }));
    const corpusLink = path.join(scratch, 'corpus-link.json');
    fs.symlinkSync(corpusFile, corpusLink);
    await expectRefused('symlink corpus file', () => buildFullReachCopy(mod, {
      clone: repo, subject: corpusCopy.entries[0].repository, commit, out: path.join(scratch, 'x3'), corpusPath: corpusLink,
    }));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    process.stdout.write(`selftest FAIL\n  ${failures.join('\n  ')}\n`);
    return 1;
  }
  process.stdout.write('selftest PASS\n');
  return 0;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--selftest') { out.selftest = true; continue; }
    const value = argv[i + 1];
    if (value === undefined) refuse(`${flag} requires a value`);
    const map = {
      '--clone': 'clone',
      '--subject': 'subject',
      '--commit': 'commit',
      '--out': 'out',
      '--corpus': 'corpusPath',
      '--policy-file': 'policyFile',
      '--manifest-out': 'manifestOut',
      '--validate-published': 'validatePublished',
      '--protocol-sha256': 'protocolSha256',
    };
    if (map[flag] === undefined) refuse(`unknown flag ${flag}`);
    out[map[flag]] = value;
    i += 1;
  }
  return out;
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.selftest) return await selftest();
  const mod = await loadFullReachModule();
  if (options.validatePublished !== undefined) {
    const doc = readJsonFile(path.resolve(options.validatePublished), '--validate-published');
    const corpus = readCorpusJson(options.corpusPath);
    const refusals = mod.publishedResultsRefusals(doc, { corpus, protocolSha256: options.protocolSha256 });
    if (refusals.length > 0) {
      process.stdout.write(`${JSON.stringify({ ok: false, refusals }, null, 2)}\n`);
      return 1;
    }
    process.stdout.write(`${JSON.stringify({ ok: true, arms: Object.keys(doc.byArm).sort() }, null, 2)}\n`);
    return 0;
  }
  for (const key of ['clone', 'subject', 'commit', 'out']) {
    if (options[key] === undefined) refuse(`--${key} is required`);
  }
  const manifest = await buildFullReachCopy(mod, options);
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
  return 0;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === SCRIPT) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`benchmark_full_reach_clone: ${error instanceof Refusal ? 'refused' : 'error'}: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exit(2);
    },
  );
}
