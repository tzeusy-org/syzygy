#!/usr/bin/env node
// Live proof for syzygy-x0j4.42 (Recipe v13, sessions.coach.maxTurns=30 + coach.md turn-pacing):
// Runs the built `syzygy explain` command with the unchanged shipped Recipe v13 against M3-C Pair 1's
// exact retained 6 authored files (psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a, Pair 1
// candidate 5b20459280... under Recipe v12), using `--stand-in <author-out> --live coach`, real
// proven Claude Code 2.1.341 inside bubblewrap 0.11.1 + Landlock, and real Chromium-1255 layout captures.
//
// Usage: node docs/evidence/syzygy-x0j4-42/tools/prove_coach_pair1.mjs [--repo <local-psf-requests-clone>] [--scratch <dir>]
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const EVIDENCE_DIR = path.join(ROOT, 'docs/evidence/syzygy-x0j4-42');
const PAIR1_DIR = path.join(ROOT, 'docs/evidence/syzygy-x0j4/m3c/pair-1/looped/output');
const PAIR1_RECORD_PATH = path.join(PAIR1_DIR, 'run-record.json');
const PAIR1_AUTHORED_DIR = path.join(PAIR1_DIR, 'candidates/author-1');
const RECIPE_DIR = path.join(ROOT, 'packages/polaris-explanation/recipe');
const BROWSER = process.env.SYZYGY_EXPLAIN_BROWSER
  ?? '/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const SUBJECT_REPO_URL = 'https://github.com/psf/requests.git';
const SUBJECT_COMMIT = '76dfda3dbbe33933fa68700320ad889a3b97aa6a';
const EXPECTED_TREE = 'a8f1d6ead92f7257e9312909e23406609acfdc49';

const { recipeIdentity } = await import(path.join(ROOT, 'packages/polaris-explanation/dist/recipe-identity.js'));
const { sha256 } = await import(path.join(ROOT, 'packages/support/dist/sha256.js'));

function parseArgs(argv) {
  let repo = undefined;
  let scratch = '/tmp/x0j4-42';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--repo' && i + 1 < argv.length) {
      repo = argv[++i];
    } else if (argv[i] === '--scratch' && i + 1 < argv.length) {
      scratch = argv[++i];
    } else {
      throw new Error(`unexpected argument: ${argv[i]}`);
    }
  }
  return { repo, scratch };
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function distBinding() {
  const distDirs = [
    path.join(ROOT, 'apps/syzygy/dist'),
    ...readdirSync(path.join(ROOT, 'packages'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(ROOT, 'packages', e.name, 'dist'))
      .filter((d) => existsSync(d)),
  ].sort();
  const rows = [];
  for (const dir of distDirs) {
    for (const file of walkFiles(dir)) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      rows.push(`${rel}\0${sha256File(file)}`);
    }
  }
  rows.sort();
  return {
    commit: execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    trackedClean: execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }) === '',
    distFiles: rows.length,
    distSha256: createHash('sha256').update(rows.join('\n')).digest('hex'),
  };
}

function readShippedRecipe() {
  const names = readdirSync(RECIPE_DIR).sort();
  const files = names.map((name) => ({ path: name, bytes: readFileSync(path.join(RECIPE_DIR, name)) }));
  const identity = recipeIdentity(files);
  const perFile = Object.fromEntries(files.map((f) => [f.path, sha256(f.bytes)]));
  return { identity, files: perFile };
}

function verifyPair1Inputs() {
  const pair1Record = JSON.parse(readFileSync(PAIR1_RECORD_PATH, 'utf8'));
  const pair1Candidate = pair1Record.candidates[0];
  const pair1Coach = pair1Record.attempts.find((a) => a.attempt === 'coach-1');
  const expectedAuthored = new Map(pair1Candidate.authored.map((f) => [f.path, f.sha256]));
  const diskFiles = readdirSync(PAIR1_AUTHORED_DIR).sort();
  if (diskFiles.length !== expectedAuthored.size) {
    throw new Error(`Pair 1 authored file count mismatch: disk=${diskFiles.length}, record=${expectedAuthored.size}`);
  }
  const verifiedAuthored = {};
  for (const name of diskFiles) {
    const digest = sha256File(path.join(PAIR1_AUTHORED_DIR, name));
    if (digest !== expectedAuthored.get(name)) {
      throw new Error(`Pair 1 authored digest mismatch for ${name}: disk=${digest}, record=${expectedAuthored.get(name)}`);
    }
    verifiedAuthored[name] = digest;
  }
  const nonSourceHandedOver = pair1Coach.workingDirectory.handedOver
    .filter((entry) => entry.kind === 'file' && !entry.path.startsWith('source/'))
    .map((entry) => ({ path: entry.path, size: entry.size }));
  const sourceHandedOverCount = pair1Coach.workingDirectory.handedOver
    .filter((entry) => entry.kind === 'file' && entry.path.startsWith('source/')).length;
  return {
    pair1RecordSha256: sha256File(PAIR1_RECORD_PATH),
    pair1RecipeIdentity: pair1Record.recipe.identity,
    pair1CandidateIdentity: pair1Candidate.identity,
    pair1AuthoredFiles: verifiedAuthored,
    pair1Coach: {
      attempt: pair1Coach.attempt,
      limits: pair1Coach.limits,
      models: pair1Coach.models,
      started: pair1Coach.started,
      ended: pair1Coach.ended,
      elapsedSeconds: Number(((Date.parse(pair1Coach.ended) - Date.parse(pair1Coach.started)) / 1000).toFixed(2)),
      end: pair1Coach.end,
      turns: pair1Coach.turns,
      resultTaken: pair1Coach.resultTaken,
      usage: pair1Coach.usage,
      costUsd: pair1Coach.costUsd,
      nonSourcePacketFilesCount: nonSourceHandedOver.length,
      nonSourcePacketFiles: nonSourceHandedOver,
      sourcePacketFilesCount: sourceHandedOverCount,
      outFilesAtEnd: pair1Coach.workingDirectory.atEnd.filter((e) => e.path.startsWith('out/')).length,
    },
    pair1Stop: pair1Record.stop,
    pair1Admitted: pair1Record.admitted,
    pair1ChecksCount: pair1Record.checks.length,
  };
}

function prepareSubjectClone(requestedRepo, scratch) {
  const repoDir = requestedRepo ?? path.join(scratch, 'subject');
  if (!requestedRepo) {
    rmSync(repoDir, { recursive: true, force: true });
    execFileSync('git', ['clone', '--quiet', SUBJECT_REPO_URL, repoDir], { stdio: 'inherit' });
    execFileSync('git', ['-C', repoDir, 'checkout', '--quiet', '--detach', SUBJECT_COMMIT], { stdio: 'inherit' });
  }
  const head = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const tree = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
  if (head !== SUBJECT_COMMIT) throw new Error(`subject HEAD ${head} !== ${SUBJECT_COMMIT}`);
  if (tree !== EXPECTED_TREE) throw new Error(`subject tree ${tree} !== ${EXPECTED_TREE}`);
  return { repoDir, head, tree };
}

const { repo: requestedRepo, scratch } = parseArgs(process.argv.slice(2));
mkdirSync(scratch, { recursive: true });
const xdgDir = path.join(scratch, 'xdg');
const outDir = path.join(scratch, 'out');
const standInDir = path.join(scratch, 'standin');
const declPath = path.join(scratch, 'declaration.json');

rmSync(outDir, { recursive: true, force: true });
rmSync(standInDir, { recursive: true, force: true });
mkdirSync(xdgDir, { recursive: true });
mkdirSync(path.join(standInDir, 'author', 'out'), { recursive: true });

const binding = distBinding();
const recipeV13 = readShippedRecipe();
const pair1 = verifyPair1Inputs();
const subject = prepareSubjectClone(requestedRepo, scratch);

// Stage Pair 1's exact 6 authored files into stand-in author/out/.
cpSync(PAIR1_AUTHORED_DIR, path.join(standInDir, 'author', 'out'), { recursive: true });
writeFileSync(
  declPath,
  `${JSON.stringify({
    providers: [{
      name: 'anthropic',
      classes: ['code-content', 'code-structure', 'project-documentation', 'governance-text', 'derived-composites'],
    }],
  })}\n`,
);

const startedWall = Date.now();
const explainProc = spawnSync(
  process.execPath,
  [
    path.join(ROOT, 'apps/syzygy/dist/main.js'),
    'explain',
    '--repo', subject.repoDir,
    '--commit', SUBJECT_COMMIT,
    '--out', outDir,
    '--declaration', declPath,
    '--budget', '300000',
    '--stand-in', standInDir,
    '--live', 'coach',
  ],
  {
    env: {
      ...process.env,
      SYZYGY_EXPLAIN_BROWSER: BROWSER,
      XDG_RUNTIME_DIR: xdgDir,
    },
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  },
);
const elapsedWallSeconds = Number(((Date.now() - startedWall) / 1000).toFixed(2));

if (explainProc.status !== 0) {
  process.stderr.write(`syzygy explain failed with exit=${explainProc.status}\nSTDOUT:\n${explainProc.stdout}\nSTDERR:\n${explainProc.stderr}\n`);
  process.exit(1);
}

const runRecordPath = path.join(outDir, 'run-record.json');
const runRecordBytes = readFileSync(runRecordPath);
const runRecordSha256 = createHash('sha256').update(runRecordBytes).digest('hex');
const stdoutLines = explainProc.stdout.trim().split('\n').filter(Boolean);
const stdoutLastLine = stdoutLines.at(-1) ?? '';
const runRecord = JSON.parse(runRecordBytes.toString('utf8'));

if (stdoutLastLine !== runRecordSha256) {
  throw new Error(`printed digest mismatch: stdout=${stdoutLastLine}, file=${runRecordSha256}`);
}

// Run independent working-directory-check CLI against the run record and shipped Recipe v13.
const wdProc = spawnSync(
  process.execPath,
  [
    path.join(ROOT, 'apps/syzygy/dist/explain/working-directory-check-main.js'),
    runRecordPath,
    RECIPE_DIR,
  ],
  { encoding: 'utf8' },
);
const wdOutput = wdProc.stdout.trim().split('\n').filter(Boolean);

const coachAttempt = runRecord.attempts.find((a) => a.attempt === 'coach-1');
const assessmentRecord = runRecord.assessments[0];
const candidateRecord = runRecord.candidates[0];
const capturesRecord = runRecord.captures[0];
const assessmentFilePath = path.join(outDir, 'candidates/coach-1/assessment.json');
const rawAssessmentText = readFileSync(assessmentFilePath, 'utf8');
const rawAssessmentSha256 = createHash('sha256').update(rawAssessmentText).digest('hex');

// Verify all proof predicates fail-closed.
const checksFailed = runRecord.checks.filter((c) => c.result !== 'passed');
const checksByKind = {};
for (const c of runRecord.checks) {
  checksByKind[c.check] = (checksByKind[c.check] ?? 0) + 1;
}
const admittedMatchesPair1 = JSON.stringify(runRecord.admitted) === JSON.stringify(pair1.pair1Admitted);
const authoredMatchesPair1 = JSON.stringify(
  Object.fromEntries(candidateRecord.authored.map((f) => [f.path, f.sha256])),
) === JSON.stringify(pair1.pair1AuthoredFiles);
const capturesSucceeded = capturesRecord?.outcomes?.filter((o) => 'file' in o).length ?? 0;

const predicates = {
  printedDigestMatches: stdoutLastLine === runRecordSha256,
  recipeIdentityMatchesShippedV13: runRecord.recipe.identity === recipeV13.identity,
  admittedSetMatchesPair1: admittedMatchesPair1,
  authoredFilesByteIdenticalToPair1: authoredMatchesPair1,
  zeroRefusedPages: candidateRecord.refused.length === 0,
  zeroCandidateTrustFailures: candidateRecord.trustFailures.length === 0,
  allChecksPassed: checksFailed.length === 0 && runRecord.checks.length === pair1.pair1ChecksCount,
  threeCapturesSucceeded: capturesSucceeded === 3,
  coachMaxTurnsIs30: coachAttempt?.limits?.maxTurns === 30,
  coachWallClockIs900: coachAttempt?.limits?.wallClockSeconds === 900,
  coachEndedCompleted: coachAttempt?.end === 'completed',
  coachTurnsBelow30: typeof coachAttempt?.turns === 'number' && coachAttempt.turns < 30,
  coachResultTaken: coachAttempt?.resultTaken === true,
  assessmentValidTrue: assessmentRecord?.valid === true,
  assessmentSha256MatchesKeptFile: assessmentRecord?.sha256 === rawAssessmentSha256,
  sixDimensionsPresent: Array.isArray(assessmentRecord?.dimensions) && assessmentRecord.dimensions.length === 6,
  repairsAtMost3: Array.isArray(assessmentRecord?.repairs) && assessmentRecord.repairs.length <= 3,
  workingDirectoryCheckZeroFindings: wdProc.status === 0,
};

mkdirSync(EVIDENCE_DIR, { recursive: true });
writeFileSync(path.join(EVIDENCE_DIR, 'pair1-coach-v13-assessment.json'), rawAssessmentText);
writeFileSync(path.join(EVIDENCE_DIR, 'pair1-coach-v13-run-record.json'), runRecordBytes);

const proofRecord = {
  format: 'syzygy-x0j4.42/pair1-coach-proof/1',
  bead: 'syzygy-x0j4.42',
  date: '2026-12-10',
  summary: 'Live proof of Recipe v13 (sessions.coach.maxTurns=30 + coach.md turn-budget pacing) on M3-C Pair 1 exact 6 authored files (psf/requests@76dfda3d) via built syzygy explain --stand-in --live coach.',
  toolBinding: binding,
  subject: {
    repository: SUBJECT_REPO_URL,
    commit: subject.head,
    tree: subject.tree,
    admittedCount: runRecord.admitted.length,
    excludedCount: runRecord.excluded.length,
    admittedSetMatchesPair1: admittedMatchesPair1,
  },
  recipeComparison: {
    v12: {
      version: 12,
      identity: pair1.pair1RecipeIdentity,
      coachMaxTurns: pair1.pair1Coach.limits.maxTurns,
      coachWallClockSeconds: pair1.pair1Coach.limits.wallClockSeconds,
    },
    v13: {
      version: 13,
      identity: recipeV13.identity,
      unchangedShipped: true,
      coachMaxTurns: coachAttempt.limits.maxTurns,
      coachWallClockSeconds: coachAttempt.limits.wallClockSeconds,
      files: recipeV13.files,
    },
  },
  pair1V12FailureRootCause: {
    sourceRunRecord: 'docs/evidence/syzygy-x0j4/m3c/pair-1/looped/output/run-record.json',
    sourceRunRecordSha256: pair1.pair1RecordSha256,
    v12CandidateIdentity: pair1.pair1CandidateIdentity,
    authoredFiles: pair1.pair1AuthoredFiles,
    coachAttempt: pair1.pair1Coach,
    stop: pair1.pair1Stop,
    diagnosis: 'Candidate 5b20459280... had 22 non-source packet files (5 authored HTML pages, 1 authored CSS, 5 shell files including 107 KB evidence.html, 3 Chromium layout captures, handover.md, profile.md, 3 recipe files, 153 KB checks.json with 772 entries, relationships.json, captures.json) plus 50 admitted source files (11 distinct files cited across 158 references). With sessions.coach.maxTurns=15, coach-1 hit turn-limit at turn 15 in 50.4s (out of 900s wall clock) with 0 files written under out/, stopping a 0-trust-failure site as recipe defect.',
  },
  v13LiveProof: {
    retainedRunRecord: 'docs/evidence/syzygy-x0j4-42/pair1-coach-v13-run-record.json',
    runRecordSha256,
    stdoutLastLine,
    retainedAssessment: 'docs/evidence/syzygy-x0j4-42/pair1-coach-v13-assessment.json',
    assessmentSha256: rawAssessmentSha256,
    candidateIdentity: candidateRecord.identity,
    candidateNote: 'Candidate identity hashes commit + recipeIdentity + authored files; authored files are byte-identical to Pair 1 v12 candidate 5b20459280... while recipeIdentity changed from v12 to v13.',
    authoredFilesCount: candidateRecord.authored.length,
    authoredFilesByteIdenticalToPair1: authoredMatchesPair1,
    checksTotal: runRecord.checks.length,
    checksFailed: checksFailed.length,
    checksByKind,
    capturesCount: capturesSucceeded,
    captures: capturesRecord.outcomes,
    elapsedWallSeconds,
    stop: runRecord.stop,
    loop: runRecord.loop,
    coachAttempt: {
      attempt: coachAttempt.attempt,
      tool: coachAttempt.launch.tool,
      toolVersion: coachAttempt.launch.version,
      limits: coachAttempt.limits,
      models: coachAttempt.models,
      started: coachAttempt.started,
      ended: coachAttempt.ended,
      elapsedSeconds: Number(((Date.parse(coachAttempt.ended) - Date.parse(coachAttempt.started)) / 1000).toFixed(2)),
      end: coachAttempt.end,
      exit: coachAttempt.exit,
      turns: coachAttempt.turns,
      resultTaken: coachAttempt.resultTaken,
      usage: coachAttempt.usage,
      costUsd: coachAttempt.costUsd,
      charged: coachAttempt.charged,
      nonSourcePacketFilesCount: coachAttempt.workingDirectory.handedOver.filter((e) => e.kind === 'file' && !e.path.startsWith('source/')).length,
      sourcePacketFilesCount: coachAttempt.workingDirectory.handedOver.filter((e) => e.kind === 'file' && e.path.startsWith('source/')).length,
    },
    assessment: {
      valid: assessmentRecord.valid,
      origin: assessmentRecord.origin,
      sha256: assessmentRecord.sha256,
      scope: assessmentRecord.scope,
      dimensions: assessmentRecord.dimensions,
      relationshipsCount: assessmentRecord.relationships.length,
      relationships: assessmentRecord.relationships,
      trustFailuresCount: assessmentRecord.trustFailures.length,
      trustFailures: assessmentRecord.trustFailures,
      repairsCount: assessmentRecord.repairs.length,
      repairs: assessmentRecord.repairs,
      question: assessmentRecord.question,
    },
    workingDirectoryCheck: {
      exit: wdProc.status,
      clean: wdProc.status === 0,
      findingsCount: wdProc.status === 0 ? 0 : wdOutput.length,
      output: wdOutput,
      stderr: wdProc.stderr.trim(),
    },
  },
  predicates,
  allPredicatesHeld: Object.values(predicates).every(Boolean),
};

const proofPath = path.join(EVIDENCE_DIR, 'pair1-coach-v13-proof-2026-12-10.json');
writeFileSync(proofPath, `${JSON.stringify(proofRecord, null, 2)}\n`);

process.stdout.write(JSON.stringify({
  proofPath: path.relative(ROOT, proofPath),
  allPredicatesHeld: proofRecord.allPredicatesHeld,
  predicates,
  v12RecipeIdentity: recipeV13.identity !== pair1.pair1RecipeIdentity ? pair1.pair1RecipeIdentity : 'SAME',
  v13RecipeIdentity: recipeV13.identity,
  coachEnd: coachAttempt.end,
  coachTurns: coachAttempt.turns,
  coachMaxTurns: coachAttempt.limits.maxTurns,
  coachModels: coachAttempt.models,
  coachUsage: coachAttempt.usage,
  coachCostUsd: coachAttempt.costUsd,
  assessmentValid: assessmentRecord.valid,
  dimensions: assessmentRecord.dimensions.map((d) => ({ dimension: d.dimension, score: d.score, reason: d.reason ?? null })),
  relationshipsCount: assessmentRecord.relationships.length,
  trustFailuresCount: assessmentRecord.trustFailures.length,
  repairsCount: assessmentRecord.repairs.length,
  workingDirectoryCheckClean: wdProc.status === 0,
}, null, 2) + '\n');

if (!proofRecord.allPredicatesHeld) {
  process.stderr.write('One or more proof predicates failed!\n');
  process.exit(1);
}
