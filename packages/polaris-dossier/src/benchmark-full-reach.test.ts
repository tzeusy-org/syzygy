import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@syzygy/support';
import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_ARMS,
  EQUAL_REACH_ARM,
  FULL_REACH_ARM,
  FULL_REACH_MANIFEST_FORMAT,
  PLAIN_OPPONENT_ARMS,
  PUBLISHED_BENCHMARK_RESULTS_FORMAT,
  buildFullReachDetectorScreen,
  checkPublicCorpusSubject,
  classifyFullReachEntry,
  fullReachManifestRefusals,
  fullReachTreeDigest,
  publishResultsByArm,
  publishedResultsRefusals,
  unsafePathReason,
  type FullReachManifest,
  type PublishedArmResult,
} from './benchmark-full-reach.js';
import { BENCHMARK_RECORD_FORMAT_V4, PROTOCOL_MODEL, scoreBenchmarkV4, type BenchmarkVerdictV4 } from './benchmark-win-rule-v4.js';
import { corpusSeal, type Corpus } from './corpus.js';
import { DOSSIER_POLICY_PATH } from './policy-snapshot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CORPUS_V2 = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs/polaris-generation/dossier-corpus-v2.json'), 'utf8'),
) as Corpus;
const POLICY_BYTES = fs.readFileSync(path.join(ROOT, DOSSIER_POLICY_PATH));
const PROTOCOL_SHA = 'a'.repeat(64);

function makeVerdict(opponent: 'equal-reach' | 'full-reach' | 'budget-matched', subject: { repository: string; commit: string }, run: string): BenchmarkVerdictV4 {
  const tally = { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 };
  const share = { awarded: 10, possible: 10 };
  const alone = { comprehension: share, depth: share, tasks: share, notStated: 0, words: 500 };
  const asking = { comprehension: share, depth: share, correct: 10, tokens: 1000, seconds: 60 };
  const scored = scoreBenchmarkV4({
    format: BENCHMARK_RECORD_FORMAT_V4,
    protocolSha256: PROTOCOL_SHA,
    subject,
    run,
    pass: 1,
    opponent,
    models: {
      polaris: [PROTOCOL_MODEL],
      opponent: [PROTOCOL_MODEL],
      mayAsk: [PROTOCOL_MODEL],
      sourceReader: [PROTOCOL_MODEL],
      others: [PROTOCOL_MODEL],
    },
    artifactAlone: { polaris: alone, opponent: alone },
    claims: { polaris: tally, opponent: tally },
    cost: { polarisTokens: 5000, opponentTokens: 2000 },
    reportedCost: { polarisSeconds: 120, opponentSeconds: 60, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
    withAsking: { polaris: asking, sourceReader: asking },
  }, PROTOCOL_SHA);
  if (!scored.ok) throw new Error(`fixture record refused: ${scored.refusals.join('; ')}`);
  return scored.verdict;
}

function makeManifest(entry = CORPUS_V2.entries[1]!): FullReachManifest {
  const secretDigest = sha256('config/secret.env');
  const retained = [{ path: 'README.md', sha256: sha256('# readme\n') }];
  return {
    format: FULL_REACH_MANIFEST_FORMAT,
    arm: FULL_REACH_ARM,
    subject: {
      corpusId: entry.id,
      repository: entry.repository,
      visibility: 'public',
      commit: entry.commit,
    },
    corpus: {
      format: CORPUS_V2.format,
      version: CORPUS_V2.version,
      sealSha256: CORPUS_V2.seal.sha256,
    },
    policy: {
      path: DOSSIER_POLICY_PATH,
      policyId: 'polaris-butlers-project-shape-secrets',
      policyVersion: 'dossier-declared-source/3.0.0',
      sha256: sha256(POLICY_BYTES),
      detectorCounts: { policy: 10, scope: 4, configuration: 5, total: 19 },
    },
    counts: {
      filesInCommit: 2,
      filesRetained: 1,
      retainedBytes: 9,
      filesOmitted: 1,
      omittedByReason: {
        'secret-detector-match': 1,
        'not-utf8-or-binary': 0,
        'not-a-regular-file': 0,
      },
    },
    omittedSecretPathDigests: [secretDigest],
    treeDigest: fullReachTreeDigest(retained),
    outGitMetadataOmitted: true,
  };
}

describe('public corpus eligibility gate', () => {
  it('admits every public entry of dossier-corpus-v2.json at its pinned commit', () => {
    const publicEntries = CORPUS_V2.entries.filter((entry) => entry.visibility === 'public');
    expect(publicEntries.length).toBeGreaterThan(0);
    for (const entry of publicEntries) {
      const check = checkPublicCorpusSubject(CORPUS_V2, entry.repository, entry.commit);
      expect(check.ok).toBe(true);
      if (check.ok) {
        expect(check.match.entry.id).toBe(entry.id);
        expect(check.match.corpus.sealSha256).toBe(CORPUS_V2.seal.sha256);
      }
    }
  });

  it('refuses synthetic corpus entries (C14), private entries, non-corpus repos, wrong commits, and tampered seals', () => {
    const synthetic = CORPUS_V2.entries.find((entry) => entry.visibility === 'synthetic')!;
    const syntheticCheck = checkPublicCorpusSubject(CORPUS_V2, synthetic.repository, synthetic.commit);
    expect(syntheticCheck.ok).toBe(false);
    if (!syntheticCheck.ok) expect(syntheticCheck.why).toContain('public corpus repositories only');

    const privateCorpus = structuredClone(CORPUS_V2) as unknown as {
      entries: { visibility: string; repository: string; commit: string }[];
      seal: { sha256: string };
    };
    privateCorpus.entries[0]!.visibility = 'private';
    privateCorpus.seal.sha256 = corpusSeal(privateCorpus as unknown as Corpus);
    const privateCheck = checkPublicCorpusSubject(privateCorpus, privateCorpus.entries[0]!.repository, privateCorpus.entries[0]!.commit);
    expect(privateCheck.ok).toBe(false);
    if (!privateCheck.ok) expect(privateCheck.why).toContain('visibility private');

    const nonCorpus = checkPublicCorpusSubject(CORPUS_V2, 'https://github.com/example/not-in-corpus', 'a'.repeat(40));
    expect(nonCorpus.ok).toBe(false);
    if (!nonCorpus.ok) expect(nonCorpus.why).toContain('not in the corpus');

    const wrongCommit = checkPublicCorpusSubject(CORPUS_V2, CORPUS_V2.entries[0]!.repository, 'b'.repeat(40));
    expect(wrongCommit.ok).toBe(false);
    if (!wrongCommit.ok) expect(wrongCommit.why).toContain('is pinned to');

    const tampered = structuredClone(CORPUS_V2) as unknown as { seal: { sha256: string } };
    tampered.seal.sha256 = '0'.repeat(64);
    const tamperedCheck = checkPublicCorpusSubject(tampered, CORPUS_V2.entries[0]!.repository, CORPUS_V2.entries[0]!.commit);
    expect(tamperedCheck.ok).toBe(false);
    if (!tamperedCheck.ok) expect(tamperedCheck.why).toContain('seal.sha256');
  });
});

describe('full-reach secret-detector-only screening', () => {
  it('compiles all unchanged policy + scope + configuration detectors and keeps non-secret files equal-reach drops', () => {
    const loaded = buildFullReachDetectorScreen(POLICY_BYTES);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const { screen } = loaded;
    expect(screen.detectorCounts.policy).toBeGreaterThan(0);
    expect(screen.detectorCounts.scope).toBeGreaterThan(0);
    expect(screen.detectorCounts.configuration).toBeGreaterThan(0);
    expect(screen.detectorCounts.total).toBe(
      screen.detectorCounts.policy + screen.detectorCounts.scope + screen.detectorCounts.configuration,
    );

    const files: Record<string, Uint8Array> = {
      'src/app.ts': Buffer.from('export const x = 1;\n', 'utf8'),
      '.env.example': Buffer.from('PORT=8080\nLOG_LEVEL=info\n', 'utf8'),
      'data/custom.unlisted': Buffer.from('plain text in unlisted extension\n', 'utf8'),
      'web/widget.html': Buffer.from('<div><script>alert(1)</script></div>\n', 'utf8'),
      'secrets/aws.txt': Buffer.from(`aws = "${['AKIA', 'IOSFODNN7EXAMPLE'].join('')}"\n`, 'utf8'),
      'config/redis.conf': Buffer.from('requirepass my-secret-password\n', 'utf8'),
      'assets/image.bin': Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]),
      'assets/utf16.txt': Uint8Array.from([0x41, 0x00, 0x4b, 0x00, 0x49, 0x00, 0x41, 0x00]),
    };

    const classify = (p: string, mode = '100644', type = 'blob') =>
      classifyFullReachEntry(screen, { mode, type, oid: 'a'.repeat(40), path: p }, () => files[p]!);

    // Non-secret files (including denied-path, unknown-extension, active-content) are KEPT.
    expect(classify('src/app.ts').outcome).toBe('keep');
    expect(classify('.env.example').outcome).toBe('keep');
    expect(classify('data/custom.unlisted').outcome).toBe('keep');
    expect(classify('web/widget.html').outcome).toBe('keep');

    // Secret-detector-matched files (base policy + scope directive + secret path) are OMITTED.
    expect(classify('secrets/aws.txt')).toEqual({ outcome: 'omit', reason: 'secret-detector-match', pathSensitive: false });
    expect(classify('config/redis.conf')).toEqual({ outcome: 'omit', reason: 'secret-detector-match', pathSensitive: false });
    const secretPath = `keys/${['AKIA', 'IOSFODNN7EXAMPLE'].join('')}.txt`;
    expect(classifyFullReachEntry(screen, { mode: '100644', type: 'blob', oid: 'a'.repeat(40), path: secretPath }, () => Buffer.from('clean')))
      .toEqual({ outcome: 'omit', reason: 'secret-detector-match', pathSensitive: true });

    // Non-UTF-8 and NUL-byte (UTF-16/binary) files are OMITTED fail-closed per SEC-5.
    expect(classify('assets/image.bin')).toEqual({ outcome: 'omit', reason: 'not-utf8-or-binary', pathSensitive: false });
    expect(classify('assets/utf16.txt')).toEqual({ outcome: 'omit', reason: 'not-utf8-or-binary', pathSensitive: false });

    // Symlinks and submodules are OMITTED as non-regular entries.
    expect(classify('src/app.ts', '120000', 'blob')).toEqual({ outcome: 'omit', reason: 'not-a-regular-file', pathSensitive: false });
    expect(classify('deps/sub', '160000', 'commit')).toEqual({ outcome: 'omit', reason: 'not-a-regular-file', pathSensitive: false });
  });

  it('refuses unsafe paths, .git entries, malformed policies, and detector runtime errors fail-closed', () => {
    for (const bad of ['', '/etc/passwd', '../escape', 'a/../b', 'a//b', '.git/config', 'sub/.GIT/hooks', 'a\nb', 'a\0b', 'a\\b']) {
      expect(unsafePathReason(bad)).toBeDefined();
    }
    expect(unsafePathReason('src/ok.ts')).toBeUndefined();

    expect(buildFullReachDetectorScreen(Buffer.from('not json')).ok).toBe(false);
    expect(buildFullReachDetectorScreen(Buffer.from(JSON.stringify({ policyId: 'x', policyVersion: '1', publicSourceScope: {}, detectors: [] }))).ok).toBe(false);

    // SEC-5: policies missing scopeDetectors or configurationDetectors must be refused.
    const realPolicyDoc = JSON.parse(POLICY_BYTES.toString('utf8')) as {
      publicSourceScope: Record<string, unknown>;
    };
    const withoutScope = structuredClone(realPolicyDoc);
    delete withoutScope.publicSourceScope['scopeDetectors'];
    const noScopeLoad = buildFullReachDetectorScreen(Buffer.from(JSON.stringify(withoutScope)));
    expect(noScopeLoad.ok).toBe(false);
    if (!noScopeLoad.ok) expect(noScopeLoad.why).toContain('scopeDetectors');

    const withoutConfig = structuredClone(realPolicyDoc);
    delete withoutConfig.publicSourceScope['configurationDetectors'];
    const noConfigLoad = buildFullReachDetectorScreen(Buffer.from(JSON.stringify(withoutConfig)));
    expect(noConfigLoad.ok).toBe(false);
    if (!noConfigLoad.ok) expect(noConfigLoad.why).toContain('configurationDetectors');

    const throwingScreen = { matchesSecret: () => { throw new Error('detector crashed'); } };
    const refused = classifyFullReachEntry(throwingScreen, { mode: '100644', type: 'blob', oid: 'a'.repeat(40), path: 'src/a.ts' }, () => Buffer.from('ok'));
    expect(refused.outcome).toBe('refuse');
  });
});

describe('full-reach manifest and per-arm published results validation', () => {
  it('validates a well-formed full-reach manifest and rejects tampered counts or non-public subjects', () => {
    const manifest = makeManifest();
    expect(fullReachManifestRefusals(manifest, CORPUS_V2)).toEqual([]);

    expect(fullReachManifestRefusals({ ...manifest, arm: EQUAL_REACH_ARM }, CORPUS_V2).length).toBeGreaterThan(0);
    expect(fullReachManifestRefusals({ ...manifest, outGitMetadataOmitted: false }, CORPUS_V2).length).toBeGreaterThan(0);
    expect(fullReachManifestRefusals({ ...manifest, omittedSecretPathDigests: [] }, CORPUS_V2).length).toBeGreaterThan(0);
    expect(fullReachManifestRefusals({
      ...manifest,
      subject: { ...manifest.subject, repository: 'https://github.com/example/other' },
    }, CORPUS_V2).length).toBeGreaterThan(0);
    // SEC-5: zero policy, scope, or configuration detector counts must be refused.
    expect(fullReachManifestRefusals({
      ...manifest,
      policy: { ...manifest.policy, detectorCounts: { policy: 10, scope: 0, configuration: 5, total: 15 } },
    }, CORPUS_V2).some((r) => r.includes('detectorCounts'))).toBe(true);
    expect(fullReachManifestRefusals({
      ...manifest,
      policy: { ...manifest.policy, detectorCounts: { policy: 10, scope: 4, configuration: 0, total: 14 } },
    }, CORPUS_V2).some((r) => r.includes('detectorCounts'))).toBe(true);
    expect(fullReachManifestRefusals({
      ...manifest,
      policy: { ...manifest.policy, detectorCounts: { policy: 0, scope: 4, configuration: 5, total: 9 } },
    }, CORPUS_V2).some((r) => r.includes('detectorCounts'))).toBe(true);
  });

  it('publishes results strictly partitioned per arm and rejects missing, unknown, or mixed arms', () => {
    expect(BENCHMARK_ARMS).toContain(FULL_REACH_ARM);
    expect(PLAIN_OPPONENT_ARMS).toEqual(['equal-reach', 'full-reach', 'budget-matched']);

    const entry = CORPUS_V2.entries[1]!;
    const subject = { repository: entry.repository, commit: entry.commit };
    const manifest = makeManifest(entry);

    const equalResult: PublishedArmResult = {
      arm: EQUAL_REACH_ARM,
      subject,
      protocolSha256: PROTOCOL_SHA,
      run: 'run-1',
      verdict: makeVerdict(EQUAL_REACH_ARM, subject, 'run-1'),
    };
    const fullResult: PublishedArmResult = {
      arm: FULL_REACH_ARM,
      subject,
      protocolSha256: PROTOCOL_SHA,
      run: 'run-1',
      verdict: makeVerdict(FULL_REACH_ARM, subject, 'run-1'),
      fullReachManifest: manifest,
    };

    const published = publishResultsByArm([equalResult, fullResult], { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });
    expect(published.ok).toBe(true);
    if (published.ok) {
      expect(published.published.format).toBe(PUBLISHED_BENCHMARK_RESULTS_FORMAT);
      expect(Object.keys(published.published.byArm).sort()).toEqual(['equal-reach', 'full-reach']);
      expect(published.published.byArm['equal-reach']).toHaveLength(1);
      expect(published.published.byArm['full-reach']).toHaveLength(1);
    }

    // Missing or unknown arm is refused.
    const missingArm = publishResultsByArm([{ ...equalResult, arm: '' as 'equal-reach' }], { protocolSha256: PROTOCOL_SHA });
    expect(missingArm.ok).toBe(false);
    const unknownArm = publishResultsByArm([{ ...equalResult, arm: 'plain' as 'equal-reach' }], { protocolSha256: PROTOCOL_SHA });
    expect(unknownArm.ok).toBe(false);

    // Mixed arm: equal-reach verdict labelled as full-reach is refused.
    const mixedVerdict = publishResultsByArm([{ ...fullResult, verdict: makeVerdict(EQUAL_REACH_ARM, subject, 'run-1') }], { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });
    expect(mixedVerdict.ok).toBe(false);

    // Mixed bucket: equal-reach result placed under full-reach bucket is refused.
    const mixedBucketRefusals = publishedResultsRefusals({
      format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
      protocolSha256: PROTOCOL_SHA,
      byArm: {
        'full-reach': [equalResult],
      },
    }, { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });
    expect(mixedBucketRefusals.some((r) => r.includes('mixed arm'))).toBe(true);

    // full-reach without fullReachManifest is refused.
    const noManifest = publishResultsByArm([{ ...fullResult, fullReachManifest: null }], { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });
    expect(noManifest.ok).toBe(false);

    // equal-reach with a fullReachManifest attached is refused.
    const strayManifest = publishResultsByArm([{ ...equalResult, fullReachManifest: manifest }], { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });
    expect(strayManifest.ok).toBe(false);

    // Duplicate (arm, subject, run) is refused.
    const duplicate = publishResultsByArm([equalResult, equalResult], { protocolSha256: PROTOCOL_SHA });
    expect(duplicate.ok).toBe(false);
  });

  it('validates verdict.terms, lost, open, verdict consistency, and reported against mixed or forged terms', () => {
    const entry = CORPUS_V2.entries[1]!;
    const subject = { repository: entry.repository, commit: entry.commit };
    const manifest = makeManifest(entry);
    const baseVerdict = makeVerdict(FULL_REACH_ARM, subject, 'run-1');
    const wrap = (verdict: unknown) => publishedResultsRefusals({
      format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
      protocolSha256: PROTOCOL_SHA,
      byArm: {
        'full-reach': [{
          arm: FULL_REACH_ARM,
          subject,
          protocolSha256: PROTOCOL_SHA,
          run: 'run-1',
          verdict,
          fullReachManifest: manifest,
        }],
      },
    }, { corpus: CORPUS_V2, protocolSha256: PROTOCOL_SHA });

    expect(wrap(baseVerdict)).toEqual([]);

    // Mixed term: equal-reach truth term smuggled inside a full-reach verdict.
    const mixedTruth = structuredClone(baseVerdict);
    (mixedTruth.terms.truth as { against: string }).against = EQUAL_REACH_ARM;
    expect(wrap(mixedTruth).some((r) => r.includes('terms.truth.against'))).toBe(true);

    // Mixed term: non-source-reader against on comprehension.
    const badComprehension = structuredClone(baseVerdict);
    (badComprehension.terms.comprehension as { against: string }).against = FULL_REACH_ARM;
    expect(wrap(badComprehension).some((r) => r.includes('terms.comprehension.against'))).toBe(true);

    // Missing dimension or extra unexpected dimension in terms.
    const missingTerm = structuredClone(baseVerdict) as unknown as { terms: Record<string, unknown> };
    delete missingTerm.terms['cost'];
    expect(wrap(missingTerm).some((r) => r.includes('terms.cost'))).toBe(true);

    const extraTerm = structuredClone(baseVerdict) as unknown as { terms: Record<string, unknown> };
    extraTerm.terms['bogus'] = { outcome: 'pass', why: 'x', against: FULL_REACH_ARM };
    expect(wrap(extraTerm).some((r) => r.includes('unexpected dimension'))).toBe(true);

    // Malformed term outcome / empty why.
    const badOutcome = structuredClone(baseVerdict);
    (badOutcome.terms.cost as { outcome: string }).outcome = 'maybe';
    expect(wrap(badOutcome).some((r) => r.includes('terms.cost.outcome'))).toBe(true);
    const emptyWhy = structuredClone(baseVerdict);
    (emptyWhy.terms.cost as { why: string }).why = '';
    expect(wrap(emptyWhy).some((r) => r.includes('terms.cost.why'))).toBe(true);

    // Contradictory verdict / lost / open relative to terms.
    const forgedWin = structuredClone(baseVerdict);
    (forgedWin.terms.cost as { outcome: string }).outcome = 'loss';
    expect(wrap(forgedWin).some((r) => r.includes('.lost'))).toBe(true);
    expect(wrap(forgedWin).some((r) => r.includes('.verdict: expected loss'))).toBe(true);

    const forgedOpen = structuredClone(baseVerdict);
    (forgedOpen.open as string[]).push('truth');
    expect(wrap(forgedOpen).some((r) => r.includes('.open'))).toBe(true);

    const dupLost = structuredClone(baseVerdict);
    (dupLost.terms.cost as { outcome: string }).outcome = 'loss';
    (dupLost as { verdict: string }).verdict = 'loss';
    (dupLost as unknown as { lost: string[] }).lost = ['cost', 'cost'];
    expect(wrap(dupLost).some((r) => r.includes('duplicate dimensions'))).toBe(true);

    // Missing reported object is refused.
    const noReported = structuredClone(baseVerdict) as unknown as Record<string, unknown>;
    noReported['reported'] = null;
    expect(wrap(noReported).some((r) => r.includes('.reported'))).toBe(true);
  });
});
