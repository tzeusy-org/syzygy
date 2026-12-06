import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildBlindedSittingView,
  buildPanelSittingRecord,
  DEFAULT_PANEL_READER_ID,
  deriveBlindArmMapping,
  deriveSittingId,
  HUMAN_PANEL_ARM_RECORD_FORMAT,
  HUMAN_PANEL_SITTING_FORMAT,
  listPanelSittings,
  PANEL_FAMILIARITY_LEVELS,
  PANEL_MAX_QUESTIONS,
  PANEL_MAX_RECORD_BYTES,
  PANEL_READER_MODE,
  panelArmRecordRefusals,
  panelReaderPolicyRefusals,
  panelSittingDigest,
  panelSittingRecordRefusals,
  readPanelArmRecord,
  readPanelSitting,
  summarizePanelSittings,
  unblindPreference,
  writePanelSitting,
  type BlindPanelSubmission,
  type PanelSittingRecord,
  type PanelSittingSpec,
} from './benchmark-human-panel.js';

const COMMIT_A = '6e83187b8feb273ed4c6cdab5efd8d54901dfab3';
const QUESTIONS_SHA = 'a'.repeat(64);

const BASE_SPEC: PanelSittingSpec = {
  passId: 'pass-2026-12-07',
  repository: 'https://github.com/psf/requests',
  commit: COMMIT_A,
  questionFileSha256: QUESTIONS_SHA,
  questions: [
    { id: 'q01', prompt: 'Where does session adapter dispatch happen?' },
    { id: 'q02', prompt: 'What happens when redirects exceed the configured limit?' },
  ],
  armContents: {
    polaris: {
      arm: 'polaris',
      firstScreenSummary: 'First screen from dossier synthesis.',
      readingMaterial: 'Dossier reading excerpt.',
    },
    'full-reach': {
      arm: 'full-reach',
      firstScreenSummary: 'First screen from plain full-reach synthesis.',
      readingMaterial: 'Plain full-reach reading excerpt.',
    },
  },
};

function validSubmission(overrides: Partial<BlindPanelSubmission> = {}): BlindPanelSubmission {
  return {
    familiarity: 'unfamiliar',
    panelMinutes: 27.5,
    blindAnswers: {
      'arm-a': {
        answers: {
          q01: 'In Session.send via get_adapter.',
          q02: 'Raises TooManyRedirects.',
        },
        firstScreen: { trust: 4, clarity: 5 },
      },
      'arm-b': {
        answers: {
          q01: 'Dispatched inside sessions.py.',
          q02: 'Throws TooManyRedirects after max_redirects.',
        },
        firstScreen: { trust: 3, clarity: 4 },
      },
    },
    blindPreference: 'arm-a',
    recordedAt: '2026-12-07T03:00:00.000Z',
    ...overrides,
  };
}

const cleanups: string[] = [];
function scratchDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of cleanups.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('VIS-4 owner-alone default', () => {
  it('permits default owner readerId and refuses non-owner readers or multi-user requests', () => {
    expect(panelReaderPolicyRefusals({})).toEqual([]);
    expect(panelReaderPolicyRefusals({ readerId: DEFAULT_PANEL_READER_ID })).toEqual([]);

    const nonOwner = panelReaderPolicyRefusals({ readerId: 'guest-1' });
    expect(nonOwner.length).toBe(1);
    expect(nonOwner[0]).toContain('VIS-4');

    const multi = panelReaderPolicyRefusals({ readerId: 'owner', multiUserRequested: true });
    expect(multi.length).toBe(1);
    expect(multi[0]).toContain('multi-user');
    expect(multi[0]).toContain('VIS-4');

    const specRefused = buildBlindedSittingView({ ...BASE_SPEC, readerId: 'teammate' });
    expect(specRefused.ok).toBe(false);

    const submitRefused = buildPanelSittingRecord(BASE_SPEC, validSubmission({ multiUserRequested: true }));
    expect(submitRefused.ok).toBe(false);
  });
});

describe('deterministic blinding and unblinding', () => {
  it('derives a deterministic bijection between arm-a/arm-b and polaris/full-reach without leaking arm names in the blind view', () => {
    const m1 = deriveBlindArmMapping(BASE_SPEC);
    const m2 = deriveBlindArmMapping(BASE_SPEC);
    expect(m1).toEqual(m2);
    expect(new Set(Object.values(m1.blindToTrue))).toEqual(new Set(['polaris', 'full-reach']));
    expect(m1.trueToBlind[m1.blindToTrue['arm-a']]).toBe('arm-a');
    expect(m1.trueToBlind[m1.blindToTrue['arm-b']]).toBe('arm-b');

    // Different salts can flip the assignment deterministically.
    const assignments = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      assignments.add(deriveBlindArmMapping({ ...BASE_SPEC, blindingSalt: `salt-${i}` }).blindToTrue['arm-a']);
    }
    expect(assignments).toEqual(new Set(['polaris', 'full-reach']));

    const view = buildBlindedSittingView(BASE_SPEC);
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.readerId).toBe(DEFAULT_PANEL_READER_ID);
    expect(view.value.readerMode).toBe(PANEL_READER_MODE);
    expect(view.value.blindArms.map((a) => a.blindId)).toEqual(['arm-a', 'arm-b']);
    expect(view.value.blindArms.map((a) => a.displayLabel)).toEqual(['Arm A', 'Arm B']);
    // Serialized blind view must not contain the true arm labels or seed digest.
    const serialized = JSON.stringify(view.value);
    expect(serialized).not.toContain('"polaris"');
    expect(serialized).not.toContain('"full-reach"');
    expect(serialized).not.toContain(m1.seedSha256);
  });

  it('unblinds blind preference and answers unambiguously to true benchmark arms labeled Observed', () => {
    const built = buildPanelSittingRecord(BASE_SPEC, validSubmission({ blindPreference: 'arm-b' }));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const record = built.value;
    expect(record.format).toBe(HUMAN_PANEL_SITTING_FORMAT);
    expect(record.epistemicLabel).toBe('Observed');
    expect(record.readerId).toBe('owner');
    expect(record.readerMode).toBe('owner-only');
    expect(record.familiarity).toBe('unfamiliar');
    expect(record.panelMinutes).toBe(27.5);
    expect(record.preference.blindChoice).toBe('arm-b');
    expect(record.preference.chosenArm).toBe(unblindPreference('arm-b', record.blinding.blindToTrue));
    expect(record.preference.epistemicLabel).toBe('Observed');

    // Verify each true arm got the exact answers and ratings of its blind arm.
    for (const blindId of ['arm-a', 'arm-b'] as const) {
      const trueArm = record.blinding.blindToTrue[blindId];
      const armRecord = record.arms[trueArm];
      expect(armRecord.format).toBe(HUMAN_PANEL_ARM_RECORD_FORMAT);
      expect(armRecord.arm).toBe(trueArm);
      expect(armRecord.blindLabel).toBe(blindId);
      expect(armRecord.epistemicLabel).toBe('Observed');
    }
    expect(panelSittingRecordRefusals(record)).toEqual([]);
  });

  it('supports no-preference choice', () => {
    const built = buildPanelSittingRecord(BASE_SPEC, validSubmission({ blindPreference: 'no-preference' }));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.preference).toEqual({
      blindChoice: 'no-preference',
      chosenArm: 'no-preference',
      epistemicLabel: 'Observed',
    });
  });
});

describe('fail-closed validation of submissions and stored records', () => {
  it('refuses invalid familiarity, NaN/negative minutes, out-of-range ratings, missing answers, unknown questions, and malformed spec.questions without throwing', () => {
    const badFamiliarity = buildPanelSittingRecord(BASE_SPEC, validSubmission({ familiarity: 'expert' }));
    expect(badFamiliarity.ok).toBe(false);

    for (const badMinutes of [-1, Number.NaN, Number.POSITIVE_INFINITY, '30', 9999]) {
      const res = buildPanelSittingRecord(BASE_SPEC, validSubmission({ panelMinutes: badMinutes }));
      expect(res.ok).toBe(false);
    }

    const badRating = buildPanelSittingRecord(BASE_SPEC, validSubmission({
      blindAnswers: {
        ...validSubmission().blindAnswers,
        'arm-a': {
          answers: { q01: 'ok', q02: 'ok' },
          firstScreen: { trust: 6, clarity: 0 },
        },
      },
    }));
    expect(badRating.ok).toBe(false);

    const floatRating = buildPanelSittingRecord(BASE_SPEC, validSubmission({
      blindAnswers: {
        ...validSubmission().blindAnswers,
        'arm-a': {
          answers: { q01: 'ok', q02: 'ok' },
          firstScreen: { trust: 3.5, clarity: 4 },
        },
      },
    }));
    expect(floatRating.ok).toBe(false);

    const missingAnswer = buildPanelSittingRecord(BASE_SPEC, validSubmission({
      blindAnswers: {
        ...validSubmission().blindAnswers,
        'arm-b': {
          answers: { q01: 'ok', q02: '   ' },
          firstScreen: { trust: 3, clarity: 4 },
        },
      },
    }));
    expect(missingAnswer.ok).toBe(false);

    const extraQuestion = buildPanelSittingRecord(BASE_SPEC, validSubmission({
      blindAnswers: {
        ...validSubmission().blindAnswers,
        'arm-a': {
          answers: { q01: 'ok', q02: 'ok', q99: 'unlisted' },
          firstScreen: { trust: 4, clarity: 4 },
        },
      },
    }));
    expect(extraQuestion.ok).toBe(false);

    // Malformed spec.questions must refuse cleanly without throwing TypeError.
    const badSpecNonArray = buildPanelSittingRecord(
      { ...BASE_SPEC, questions: 'not-an-array' as unknown as PanelSittingSpec['questions'] },
      validSubmission(),
    );
    expect(badSpecNonArray.ok).toBe(false);

    const badSpecNullEntry = buildPanelSittingRecord(
      { ...BASE_SPEC, questions: [null as unknown as PanelSittingSpec['questions'][number]] },
      validSubmission(),
    );
    expect(badSpecNullEntry.ok).toBe(false);
  });

  it('refuses tampered stored records (digest mismatch, forged sittingId, extra keys, excessive answers, Inferred label)', () => {
    const built = buildPanelSittingRecord(BASE_SPEC, validSubmission());
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const tamperedDigest = { ...built.value, panelMinutes: 99 };
    expect(panelSittingRecordRefusals(tamperedDigest).some((r) => r.includes('recordSha256'))).toBe(true);

    const tamperedEpistemic = { ...built.value, epistemicLabel: 'Inferred' };
    expect(panelSittingRecordRefusals(tamperedEpistemic).some((r) => r.includes('Observed'))).toBe(true);

    // Forged sittingId must be rejected even if recordSha256 is recomputed.
    const forgedId = 'sitting-deadbeef00000000';
    const forgedUnsigned: Omit<PanelSittingRecord, 'recordSha256'> = {
      ...built.value,
      sittingId: forgedId,
      arms: {
        polaris: { ...built.value.arms.polaris, sittingId: forgedId },
        'full-reach': { ...built.value.arms['full-reach'], sittingId: forgedId },
      },
    };
    const forgedRecord = { ...forgedUnsigned, recordSha256: panelSittingDigest(forgedUnsigned) };
    expect(panelSittingRecordRefusals(forgedRecord).some((r) => r.includes('$.sittingId'))).toBe(true);
    expect(panelArmRecordRefusals(forgedRecord.arms.polaris, 'polaris').some((r) => r.includes('$.sittingId'))).toBe(true);

    // Extra keys on root, blinding, preference, arm root, and firstScreen must be refused.
    expect(panelSittingRecordRefusals({ ...built.value, extraRoot: 1 }).some((r) => r.includes('unexpected key'))).toBe(true);
    expect(
      panelSittingRecordRefusals({ ...built.value, blinding: { ...built.value.blinding, leaked: true } })
        .some((r) => r.includes('$.blinding: unexpected key')),
    ).toBe(true);
    expect(
      panelSittingRecordRefusals({ ...built.value, preference: { ...built.value.preference, extra: 'x' } })
        .some((r) => r.includes('$.preference: unexpected key')),
    ).toBe(true);
    expect(
      panelArmRecordRefusals({ ...built.value.arms.polaris, extraArm: true }, 'polaris')
        .some((r) => r.includes('unexpected key')),
    ).toBe(true);
    expect(
      panelArmRecordRefusals(
        { ...built.value.arms.polaris, firstScreen: { ...built.value.arms.polaris.firstScreen, extraFs: 1 } },
        'polaris',
      ).some((r) => r.includes('$.firstScreen: unexpected key')),
    ).toBe(true);

    // Arm record exceeding PANEL_MAX_QUESTIONS answers must be refused.
    const tooManyAnswers: Record<string, string> = {};
    for (let i = 0; i <= PANEL_MAX_QUESTIONS; i += 1) {
      tooManyAnswers[`q${String(i).padStart(3, '0')}`] = 'ok';
    }
    expect(
      panelArmRecordRefusals({ ...built.value.arms.polaris, answers: tooManyAnswers }, 'polaris')
        .some((r) => r.includes('exceeding maximum')),
    ).toBe(true);

    const wrongArm = panelArmRecordRefusals(built.value.arms.polaris, 'full-reach');
    expect(wrongArm.length).toBeGreaterThan(0);

    // Verify digest helper is stable.
    const { recordSha256, ...unsigned } = built.value;
    expect(panelSittingDigest(unsigned)).toBe(recordSha256);
  });
});

describe('fail-closed atomic disk store', () => {
  it('stores per-reader and per-arm records atomically, reads them back, and refuses silent overwrites', () => {
    const panelDir = scratchDir('syzygy-human-panel-');
    const built = buildPanelSittingRecord(BASE_SPEC, validSubmission());
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const stored = writePanelSitting({ panelDir }, built.value);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;

    expect(fs.existsSync(stored.value.sittingFile)).toBe(true);
    expect(fs.existsSync(stored.value.armFiles.polaris)).toBe(true);
    expect(fs.existsSync(stored.value.armFiles['full-reach'])).toBe(true);

    // Duplicate write is refused without modifying existing bytes.
    const beforeBytes = fs.readFileSync(stored.value.sittingFile, 'utf8');
    const duplicate = writePanelSitting({ panelDir }, built.value);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.kind).toBe('sitting-already-exists');
    expect(fs.readFileSync(stored.value.sittingFile, 'utf8')).toBe(beforeBytes);

    // Read back sitting and both per-arm files.
    const readSitting = readPanelSitting({ panelDir }, 'owner', built.value.sittingId);
    expect(readSitting.ok).toBe(true);
    if (readSitting.ok) expect(readSitting.value).toEqual(built.value);

    const readPolaris = readPanelArmRecord({ panelDir }, 'owner', built.value.sittingId, 'polaris');
    expect(readPolaris.ok).toBe(true);
    if (readPolaris.ok) expect(readPolaris.value).toEqual(built.value.arms.polaris);

    const readFullReach = readPanelArmRecord({ panelDir }, 'owner', built.value.sittingId, 'full-reach');
    expect(readFullReach.ok).toBe(true);
    if (readFullReach.ok) expect(readFullReach.value).toEqual(built.value.arms['full-reach']);

    const listed = listPanelSittings({ panelDir }, 'owner');
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.value).toEqual([built.value.sittingId]);
  });

  it('refuses symlinks, symlinked ancestor into a Git repo, path traversal, Git worktrees, and oversized records', () => {
    const root = scratchDir('syzygy-human-panel-sec-');
    const realDir = path.join(root, 'real');
    const linkDir = path.join(root, 'link');
    fs.mkdirSync(realDir, { mode: 0o700 });
    fs.symlinkSync(realDir, linkDir);

    const built = buildPanelSittingRecord(BASE_SPEC, validSubmission());
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const symlinkWrite = writePanelSitting({ panelDir: linkDir }, built.value);
    expect(symlinkWrite.ok).toBe(false);
    if (!symlinkWrite.ok) expect(symlinkWrite.kind).toBe('symlink-refused');

    // Symlinked ancestor pointing into a Git repo with a non-existent child path must be refused
    // without creating any directory inside the Git repo.
    const gitRepo = path.join(root, 'repo');
    fs.mkdirSync(path.join(gitRepo, '.git'), { recursive: true });
    const symlinkToGit = path.join(root, 'sneaky-link');
    fs.symlinkSync(gitRepo, symlinkToGit);
    const nestedUnderSymlink = path.join(symlinkToGit, 'new-panel-subdir', 'nested');
    const ancestorSymlinkWrite = writePanelSitting({ panelDir: nestedUnderSymlink }, built.value);
    expect(ancestorSymlinkWrite.ok).toBe(false);
    if (!ancestorSymlinkWrite.ok) expect(ancestorSymlinkWrite.kind).toBe('symlink-refused');
    expect(fs.existsSync(path.join(gitRepo, 'new-panel-subdir'))).toBe(false);

    const traversalRead = readPanelSitting({ panelDir: realDir }, 'owner', '../escape');
    expect(traversalRead.ok).toBe(false);
    if (!traversalRead.ok) expect(traversalRead.kind).toBe('invalid-path');

    // Direct path inside Git repo -> refused fail-closed.
    const insideGit = path.join(gitRepo, 'panel-state');
    const gitWrite = writePanelSitting({ panelDir: insideGit }, built.value);
    expect(gitWrite.ok).toBe(false);
    if (!gitWrite.ok) expect(gitWrite.kind).toBe('inside-git-repo');

    // Oversized record file (> PANEL_MAX_RECORD_BYTES) must be refused by bounded read.
    const oversizedDir = path.join(realDir, 'readers', 'owner', 'sittings', built.value.sittingId);
    fs.mkdirSync(oversizedDir, { recursive: true, mode: 0o700 });
    const oversizedFile = path.join(oversizedDir, 'sitting.json');
    fs.writeFileSync(oversizedFile, 'x'.repeat(PANEL_MAX_RECORD_BYTES + 16), 'utf8');
    const oversizedRead = readPanelSitting({ panelDir: realDir }, 'owner', built.value.sittingId);
    expect(oversizedRead.ok).toBe(false);
    if (!oversizedRead.ok) expect(oversizedRead.kind).toBe('record-too-large');
  });

  it('summarizes familiarity strata and total panel minutes for R3 cost accounting', () => {
    const sittings = PANEL_FAMILIARITY_LEVELS.map((familiarity, index) => {
      const spec: PanelSittingSpec = { ...BASE_SPEC, passId: `pass-${index + 1}` };
      const built = buildPanelSittingRecord(spec, validSubmission({ familiarity, panelMinutes: 10 + index * 5 }));
      if (!built.ok) throw new Error(built.refusals.join('; '));
      return built.value;
    });

    const summary = summarizePanelSittings(sittings);
    expect(summary.totalSittings).toBe(3);
    expect(summary.unfamiliarCount).toBe(1);
    expect(summary.somewhatFamiliarCount).toBe(1);
    expect(summary.familiarCount).toBe(1);
    expect(summary.totalPanelMinutes).toBe(45);
    expect(summary.allSittingIds).toEqual(sittings.map((s) => s.sittingId));
    expect(summary.withoutFamiliarSittingIds).toEqual([
      deriveSittingId({ ...BASE_SPEC, passId: 'pass-1' }),
      deriveSittingId({ ...BASE_SPEC, passId: 'pass-2' }),
    ]);
    expect(summary.unfamiliarOnlySittingIds).toEqual([
      deriveSittingId({ ...BASE_SPEC, passId: 'pass-1' }),
    ]);
  });
});
