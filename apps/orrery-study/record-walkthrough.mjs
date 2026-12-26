#!/usr/bin/env node
/**
 * Runtime kernel-recorded comprehension walkthrough capture & RFC9-45 gate validator
 * (`REQ-orrery-map-surface-009`, `RFC9-45`, `syzygy-ebpy.2`).
 *
 * Emits a schema-valid, SEC-5-screened `kernel-recorded` artifact strictly under a
 * caller-supplied `records/` directory (enforcing symlink reality via `realpathSync`
 * and `lstatSync`) and optionally validates an attributed `decisions/` judgment bundle
 * against verified owner principals and committed `.syzygy/governance/decisions/` records.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyDeterministicClassifier,
  buildKernelWalkthroughExecutionRecord,
  projectCity,
  validateDomainClassifierSpec,
  validateWalkthroughReleaseGate,
  verifyGreyMapLegibility,
} from '../../packages/orrery-core/dist/index.js';
import { loadCommittedOwnerDecisionRefsFromDir } from '../syzygy/dist/orrery/surface.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');

/**
 * Loads committed owner decision IDs from `.syzygy/governance/decisions/*.md`,
 * delegating directly to the consolidated fail-closed loader in `apps/syzygy/src/orrery/surface.ts`.
 */
export function loadCommittedOwnerDecisionRefs(decisionsDir = resolve(REPO_ROOT, '.syzygy/governance/decisions')) {
  return loadCommittedOwnerDecisionRefsFromDir(decisionsDir);
}

function nearestExistingAncestor(targetPath) {
  let current = targetPath;
  for (;;) {
    if (existsSync(current)) return current;
    const parent = dirname(current);
    if (parent === current) return current;
    current = parent;
  }
}

function isWithinDir(root, candidate) {
  return candidate === root || candidate.startsWith(root + sep);
}

/**
 * Parses `--participant id:role:familiarity` from the right so colon-prefixed IDs
 * such as `owner:tze:judge:familiar` or `guest:reader-1:reader:new-to-project` stay intact.
 */
export function parseParticipantArg(raw) {
  const parts = String(raw || '').split(':');
  if (parts.length < 3) {
    return { id: String(raw || '').trim(), role: 'reader', familiarity: 'new-to-project' };
  }
  const familiarity = parts.pop() || 'new-to-project';
  const role = parts.pop() || 'reader';
  const id = parts.join(':').trim();
  return { id, role, familiarity };
}

/**
 * Captures one deterministic kernel-recorded `records/` walkthrough execution artifact
 * from an observed `OrrerySnapshot` and writes it strictly inside `baseDir/records/`
 * (rejecting lexical traversal, symlinked `records/`, and dangling output symlinks).
 */
export function captureWalkthroughExecutionRecord(options) {
  const {
    snapshot,
    classifierSpec = null,
    minClassificationBar = 0.9,
    baseDir,
    artifactPath,
    recordId,
    surface = 'map-3d+tabular',
    participants,
    captureSubmissionIds,
    scenarioContext = 'base',
    lens = 'architecture',
    declaredFilterNarrowingScope = 'none (full home geography)',
    readerFalseBeliefsSupportedByMap = [],
    recordedAt = new Date().toISOString(),
  } = options;

  let effectiveSnapshot = snapshot;
  let appliedClassifierId = null;
  if (classifierSpec !== null && classifierSpec !== undefined) {
    const checked = validateDomainClassifierSpec(classifierSpec);
    if (!checked.ok) {
      return { ok: false, errors: [`Invalid classifier specification: ${checked.error}`] };
    }
    const applied = applyDeterministicClassifier(snapshot, checked.spec, {
      minBar: minClassificationBar,
      enforceBar: false,
    });
    effectiveSnapshot = applied.snapshot;
    appliedClassifierId = checked.spec.id;
  }

  const projection = projectCity(effectiveSnapshot, { viewId: 'home-capability', lensId: lens });
  const legibility = verifyGreyMapLegibility(projection);

  const built = buildKernelWalkthroughExecutionRecord({
    recordId,
    artifactPath,
    project: effectiveSnapshot.projectId,
    surface,
    participants,
    captureSubmissionIds,
    evaluatedSnapshotRevision: effectiveSnapshot.evaluation.snapshotRevision,
    evaluationAsOfInstant: effectiveSnapshot.evaluation.asOfInstant,
    layoutVersion: projection.layoutVersion ?? 'home-v1',
    layoutBaselineDigest: projection.baselineDigest ?? projection.projectionDigest,
    scenarioContext,
    lens,
    declaredFilterNarrowingScope,
    unknownFraction: legibility.unknownFraction,
    readerFalseBeliefsSupportedByMap,
    recordedAt,
  });
  if (!built.ok) {
    return { ok: false, errors: built.errors };
  }

  const rootDir = resolve(baseDir);
  const absOut = resolve(rootDir, built.record.artifactPath);
  const rel = relative(rootDir, absOut);
  if (isAbsolute(rel) || rel.startsWith('..') || !rel.startsWith('records/')) {
    return {
      ok: false,
      errors: [`RFC9-45 fail-closed: output path "${built.record.artifactPath}" escapes records/ under "${rootDir}".`],
    };
  }

  // Symlink reality check: ensure `records/` itself and nearest existing ancestor stay inside `<realRootDir>/records`,
  // and refuse any symlink (including dangling symlink) at `absOut`!
  const realRoot = existsSync(rootDir) ? realpathSync(rootDir) : rootDir;
  const expectedRecordsDir = join(realRoot, 'records');
  const recordsLexical = join(rootDir, 'records');
  try {
    const recStat = lstatSync(recordsLexical);
    if (recStat.isSymbolicLink() || !recStat.isDirectory()) {
      return {
        ok: false,
        errors: [`RFC9-45 fail-closed: records/ under "${rootDir}" is a symbolic link or not a directory.`],
      };
    }
  } catch (cause) {
    if (cause?.code !== 'ENOENT') {
      return { ok: false, errors: [`RFC9-45 fail-closed: cannot inspect records/: ${cause?.message ?? String(cause)}`] };
    }
  }
  const ancestor = nearestExistingAncestor(absOut);
  const realAncestor = realpathSync(ancestor);
  const tail = relative(ancestor, absOut);
  const realTarget = tail === '' ? realAncestor : join(realAncestor, tail);
  if (!isWithinDir(expectedRecordsDir, realTarget) || realTarget === expectedRecordsDir) {
    return {
      ok: false,
      errors: [`RFC9-45 fail-closed: real output path "${realTarget}" escapes "${expectedRecordsDir}".`],
    };
  }
  try {
    const outStat = lstatSync(absOut);
    if (outStat.isSymbolicLink() || !outStat.isFile()) {
      return {
        ok: false,
        errors: [`RFC9-45 fail-closed: target artifact "${built.record.artifactPath}" is a symbolic link or non-regular file.`],
      };
    }
  } catch (cause) {
    if (cause?.code !== 'ENOENT') {
      return { ok: false, errors: [`RFC9-45 fail-closed: cannot inspect target artifact: ${cause?.message ?? String(cause)}`] };
    }
  }

  mkdirSync(dirname(absOut), { recursive: true });
  writeFileSync(absOut, `${JSON.stringify(built.record, null, 2)}\n`, 'utf8');
  return { ok: true, outputPath: absOut, record: built.record, legibility, appliedClassifierId };
}

function parseCliArgs(argv) {
  const opts = {
    validateOnly: false,
    records: [],
    falseBeliefs: [],
    captureIds: [],
    participants: [],
    verifiedOwners: [],
    extraRecords: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for CLI flag "${arg}".`);
      }
      return argv[++i];
    };
    if (arg === '--validate-only') opts.validateOnly = true;
    else if (arg === '--record') opts.records.push(next());
    else if (arg === '--snapshot') opts.snapshotPath = next();
    else if (arg === '--classifier') {
      const val = next();
      if (!val || !val.trim()) {
        throw new Error('CLI flag "--classifier" requires a non-empty file path.');
      }
      opts.classifierPath = val;
    } else if (arg === '--base-dir') opts.baseDir = next();
    else if (arg === '--artifact-path') opts.artifactPath = next();
    else if (arg === '--record-id') opts.recordId = next();
    else if (arg === '--surface') opts.surface = next();
    else if (arg === '--lens') opts.lens = next();
    else if (arg === '--scenario-context') opts.scenarioContext = next();
    else if (arg === '--narrowing') opts.declaredFilterNarrowingScope = next();
    else if (arg === '--recorded-at') opts.recordedAt = next();
    else if (arg === '--capture-id') opts.captureIds.push(next());
    else if (arg === '--false-belief') opts.falseBeliefs.push(next());
    else if (arg === '--participant') {
      opts.participants.push(parseParticipantArg(next()));
    } else if (arg === '--extra-record') opts.extraRecords.push(next());
    else if (arg === '--judgment') opts.judgmentPath = next();
    else if (arg === '--verified-owner') opts.verifiedOwners.push(next());
    else {
      throw new Error(`Unknown CLI argument "${arg}".`);
    }
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let cli;
  try {
    cli = parseCliArgs(process.argv.slice(2));
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exit(2);
  }

  // Read-only validation mode: validates existing execution records + judgment bundle WITHOUT writing or overwriting records/.
  if (cli.validateOnly) {
    const recordPaths = [...cli.records, ...cli.extraRecords];
    if (recordPaths.length === 0 || !cli.judgmentPath) {
      console.error(
        'Usage: node apps/orrery-study/record-walkthrough.mjs --validate-only --record <file> [--extra-record <file>] --judgment <file> --verified-owner <principal>',
      );
      process.exit(2);
    }
    const executionRecords = recordPaths.map((p) => JSON.parse(readFileSync(resolve(p), 'utf8')));
    const judgment = JSON.parse(readFileSync(resolve(cli.judgmentPath), 'utf8'));
    const gateVerdict = validateWalkthroughReleaseGate({
      executionRecords,
      judgment,
      verifiedOwnerPrincipals: cli.verifiedOwners,
      verifiedOwnerAdoptionRefs: loadCommittedOwnerDecisionRefs(),
    });
    console.log(JSON.stringify({ ok: gateVerdict.ok, mode: 'validate-only', recordCount: executionRecords.length, gateVerdict }, null, 2));
    if (!gateVerdict.ok) process.exit(1);
    process.exit(0);
  }

  if (!cli.snapshotPath || !cli.baseDir || !cli.artifactPath || !cli.recordId) {
    console.error(
      'Usage: node apps/orrery-study/record-walkthrough.mjs --snapshot <file> [--classifier <file>] --base-dir <dir> --artifact-path records/<file>.json --record-id <id> --participant <id:role:familiarity> --capture-id <id> [--extra-record <file>] [--judgment <file>] [--verified-owner <principal>]',
    );
    process.exit(2);
  }
  const snapshot = JSON.parse(readFileSync(resolve(cli.snapshotPath), 'utf8'));
  let classifierSpec = null;
  if (cli.classifierPath !== undefined) {
    const parsedCls = JSON.parse(readFileSync(resolve(cli.classifierPath), 'utf8'));
    if (!parsedCls || typeof parsedCls !== 'object' || Array.isArray(parsedCls)) {
      console.error(JSON.stringify({ ok: false, errors: ['Classifier file must contain a JSON object.'] }, null, 2));
      process.exit(1);
    }
    classifierSpec = parsedCls;
  }
  const res = captureWalkthroughExecutionRecord({
    snapshot,
    classifierSpec,
    baseDir: cli.baseDir,
    artifactPath: cli.artifactPath,
    recordId: cli.recordId,
    surface: cli.surface,
    participants: cli.participants,
    captureSubmissionIds: cli.captureIds,
    scenarioContext: cli.scenarioContext,
    lens: cli.lens,
    declaredFilterNarrowingScope: cli.declaredFilterNarrowingScope,
    readerFalseBeliefsSupportedByMap: cli.falseBeliefs,
    recordedAt: cli.recordedAt,
  });
  if (!res.ok) {
    console.error(JSON.stringify(res, null, 2));
    process.exit(1);
  }
  let gateVerdict = null;
  if (cli.judgmentPath) {
    const judgment = JSON.parse(readFileSync(resolve(cli.judgmentPath), 'utf8'));
    const extraRecords = cli.extraRecords.map((p) => JSON.parse(readFileSync(resolve(p), 'utf8')));
    gateVerdict = validateWalkthroughReleaseGate({
      executionRecords: [res.record, ...extraRecords],
      judgment,
      verifiedOwnerPrincipals: cli.verifiedOwners,
      verifiedOwnerAdoptionRefs: loadCommittedOwnerDecisionRefs(),
    });
  }
  console.log(JSON.stringify({ ok: true, outputPath: res.outputPath, record: res.record, gateVerdict }, null, 2));
  if (gateVerdict && !gateVerdict.ok) process.exit(1);
}
