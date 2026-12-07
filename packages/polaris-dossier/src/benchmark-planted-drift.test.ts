import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_PRECISION_BOUND,
  PLANTED_CONTROL_ROWS,
  PLANTED_DRIFT_FIXTURE,
  PLANTED_DRIFT_ROWS,
  PLANTED_DRIFT_SCORE_FORMAT,
  runPlantedDriftBenchmark,
  scorePlantedDrift,
  type PlantedDriftFixture,
} from './benchmark-planted-drift.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const BOTH = ['code-content', 'project-documentation'] as const;

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY_V2, true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

describe('R1 benchmark planted-drift fixture and scorer (syzygy-5dhm.121)', () => {
  it('finds all 10 planted drift rows (exact denominator 10/10) with 0 false positives and all 6 controls satisfied', async () => {
    expect(PLANTED_DRIFT_ROWS).toHaveLength(10);
    expect(PLANTED_CONTROL_ROWS).toHaveLength(6);

    const { docsAndCode, score } = await runPlantedDriftBenchmark(V2, BOTH, PLANTED_DRIFT_FIXTURE);
    expect(docsAndCode.state).toBe('derived');
    expect(score.format).toBe(PLANTED_DRIFT_SCORE_FORMAT);
    expect(score.state).toBe('scored');
    if (score.state !== 'scored') throw new Error('expected scored');

    expect(score.found).toBe(10);
    expect(score.total).toBe(10);
    expect(score.recall).toBe(1);
    expect(score.reportedDrift).toBe(10);
    expect(score.falsePositives).toBe(0);
    expect(score.precision).toBe(1);
    expect(score.controlsSatisfied).toBe(6);
    expect(score.controlsTotal).toBe(6);
    expect(score.controlsViolated).toBe(0);
    expect(score.precisionBound).toBe(DEFAULT_PRECISION_BOUND);

    expect(score.byClass.disagrees).toEqual({
      outcome: 'disagrees',
      planted: 2,
      found: 2,
      falsePositives: 0,
      recall: 1,
      precision: 1,
      epistemicStanding: 'observed',
    });
    expect(score.byClass['document-only']).toEqual({
      outcome: 'document-only',
      planted: 5,
      found: 5,
      falsePositives: 0,
      recall: 1,
      precision: 1,
      epistemicStanding: 'observed',
    });
    expect(score.byClass['code-only']).toEqual({
      outcome: 'code-only',
      planted: 3,
      found: 3,
      falsePositives: 0,
      recall: 1,
      precision: 1,
      epistemicStanding: 'observed',
    });
    expect(score.plantedResults.every((r) => r.found && r.matchedRowId !== null)).toBe(true);
    expect(score.falsePositiveRows).toEqual([]);
  });

  it('lowers found cleanly when a planted drift row is repaired in the fixture', async () => {
    // Fix the `--port` default in docs/cli.md from 9000 to 8080 so one planted disagreement disappears.
    const repairedFiles = new Map(PLANTED_DRIFT_FIXTURE.files);
    repairedFiles.set('docs/cli.md', repairedFiles.get('docs/cli.md')!.replace('`9000`', '`8080`'));
    const repairedFixture: PlantedDriftFixture = { ...PLANTED_DRIFT_FIXTURE, files: repairedFiles };

    const { score } = await runPlantedDriftBenchmark(V2, BOTH, repairedFixture);
    expect(score.state).toBe('scored');
    if (score.state !== 'scored') throw new Error('expected scored');
    expect(score.found).toBe(9);
    expect(score.total).toBe(10);
    expect(score.recall).toBe(0.9);
    const portResult = score.plantedResults.find((r) => r.plantedId === 'drift-flag-disagrees')!;
    expect(portResult.found).toBe(false);
    expect(portResult.matchedRowId).toBeNull();
  });

  it('counts unplanted drift as falsePositives and downgrades class epistemicStanding to inferred when precision < precisionBound', async () => {
    // Add an extra unplanted code-only CLI flag in src/cli.ts so `code-only` gets 1 false positive (3 / 4 = 0.75 < 0.9).
    const noisyFiles = new Map(PLANTED_DRIFT_FIXTURE.files);
    noisyFiles.set('src/cli.ts', noisyFiles.get('src/cli.ts')!.replace(
      "program.option('--strict-verify', 'Fail closed');",
      "program.option('--strict-verify', 'Fail closed');\n  program.option('--unplanted-noise', 'Noise');",
    ));
    const noisyFixture: PlantedDriftFixture = { ...PLANTED_DRIFT_FIXTURE, files: noisyFiles };

    const { score } = await runPlantedDriftBenchmark(V2, BOTH, noisyFixture);
    expect(score.state).toBe('scored');
    if (score.state !== 'scored') throw new Error('expected scored');
    expect(score.found).toBe(10);
    expect(score.falsePositives).toBe(1);
    expect(score.precision).toBeCloseTo(10 / 11, 10);
    expect(score.byClass['code-only'].falsePositives).toBe(1);
    expect(score.byClass['code-only'].precision).toBe(0.75);
    expect(score.byClass['code-only'].epistemicStanding).toBe('inferred');
    expect(score.byClass.disagrees.epistemicStanding).toBe('observed');
  });

  it('fails closed to state unknown when docsAndCode is absent or unknown, and rejects invalid precisionBound', () => {
    const missing = scorePlantedDrift(undefined);
    expect(missing).toEqual({
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: PLANTED_DRIFT_FIXTURE.name,
      why: 'docsAndCode member is absent',
      found: 0,
      total: 10,
    });
    const unk = scorePlantedDrift({ format: 'polaris-dossier-docs-and-code/1', state: 'unknown', why: 'corrupt-object' });
    expect(unk.state).toBe('unknown');
    expect(unk.found).toBe(0);
    expect(unk.total).toBe(10);

    expect(() => scorePlantedDrift(undefined, PLANTED_DRIFT_FIXTURE, { precisionBound: 0 })).toThrow('precisionBound');
    expect(() => scorePlantedDrift(undefined, PLANTED_DRIFT_FIXTURE, { precisionBound: 1.5 })).toThrow('precisionBound');
  });

  it('fails closed to state unknown when a planted surface sub-member is explicitly unknown', async () => {
    const { docsAndCode } = await runPlantedDriftBenchmark(V2, BOTH, PLANTED_DRIFT_FIXTURE);
    if (docsAndCode.state !== 'derived') throw new Error('expected derived');

    const cmdUnknown = scorePlantedDrift({
      ...docsAndCode,
      commandsAndFlags: { state: 'unknown', why: 'unreadable-code' },
    }, PLANTED_DRIFT_FIXTURE);
    expect(cmdUnknown).toEqual({
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: PLANTED_DRIFT_FIXTURE.name,
      why: 'commandsAndFlags is unknown: unreadable-code',
      found: 0,
      total: 10,
    });

    const cfgUnknown = scorePlantedDrift({
      ...docsAndCode,
      configurationDefaults: { state: 'unknown', why: 'limits-missing' },
    }, PLANTED_DRIFT_FIXTURE);
    expect(cfgUnknown).toEqual({
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: PLANTED_DRIFT_FIXTURE.name,
      why: 'configurationDefaults is unknown: limits-missing',
      found: 0,
      total: 10,
    });
  });

  it('requires exact outcome and stated docValue when matching planted drift rows', async () => {
    // Change `--port` documented value from 9000 to 7777 (still disagrees with 8080, but wrong planted docValue).
    const wrongValFiles = new Map(PLANTED_DRIFT_FIXTURE.files);
    wrongValFiles.set('docs/cli.md', wrongValFiles.get('docs/cli.md')!.replace('`9000`', '`7777`'));
    const wrongVal = await runPlantedDriftBenchmark(V2, BOTH, { ...PLANTED_DRIFT_FIXTURE, files: wrongValFiles });
    expect(wrongVal.score.state).toBe('scored');
    if (wrongVal.score.state !== 'scored') throw new Error('expected scored');
    expect(wrongVal.score.found).toBe(9);
    expect(wrongVal.score.falsePositives).toBe(1);

    // Wrong outcome: `--port` reported as `document-only` instead of `disagrees` must NOT satisfy `drift-flag-disagrees`.
    const { docsAndCode } = await runPlantedDriftBenchmark(V2, BOTH, PLANTED_DRIFT_FIXTURE);
    if (docsAndCode.state !== 'derived' || docsAndCode.commandsAndFlags?.state !== 'derived') throw new Error('fixture');
    const swappedOutcome = {
      ...docsAndCode,
      commandsAndFlags: {
        ...docsAndCode.commandsAndFlags,
        rows: docsAndCode.commandsAndFlags.rows.map((r) => (r.name === '--port' ? { ...r, outcome: 'document-only' as const } : r)),
      },
    };
    const swappedScore = scorePlantedDrift(swappedOutcome, PLANTED_DRIFT_FIXTURE);
    expect(swappedScore.state).toBe('scored');
    if (swappedScore.state !== 'scored') throw new Error('expected scored');
    expect(swappedScore.found).toBe(9);
    expect(swappedScore.plantedResults.find((r) => r.plantedId === 'drift-flag-disagrees')?.found).toBe(false);
  });
});
