// The entry of the calibration's pairwise judgement (`calibration-pairwise.ts`; syzygy-x0j4.5.2). CALIBRATION ONLY: the
// dispatcher (`../main.ts`) never loads it, and nothing the command's loop loads imports it. It runs `syzygy explain` with the
// words after `--`, giving the command the pairwise step in place of the author step and the installed agent tool as its
// launcher, then writes the judgements to the result file. The run record of that run, in its output directory, records each
// attempt, its send and what it was charged.
//
// Usage: node apps/syzygy/dist/explain/calibration-pairwise-main.js
//          <label> <site dir> <label> <site dir> <result file> -- <explain arguments, no --stand-in>
import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { explain, productionDependencies } from './command.js';
import { pairwiseStep, type PairwiseJudgement } from './calibration-pairwise.js';
import { realLauncher } from './session-runner.js';

const args = process.argv.slice(2);
const split = args.indexOf('--');
if (split !== 5 || args.slice(split + 1).includes('--stand-in')) {
  process.stderr.write('usage: calibration-pairwise-main <label> <site> <label> <site> <result file> -- <explain arguments, no --stand-in>\n');
  process.exitCode = 2;
} else {
  const [firstLabel, firstSite, secondLabel, secondSite, resultFile] = args as [string, string, string, string, string];
  const judgements: PairwiseJudgement[] = [];
  const status = await explain(args.slice(split + 1), {
    stdout: (text) => { process.stdout.write(text); },
    stderr: (text) => { process.stderr.write(text); },
  }, {
    ...productionDependencies(),
    sessions: pairwiseStep({
      sites: [{ label: firstLabel, site: path.resolve(firstSite) }, { label: secondLabel, site: path.resolve(secondSite) }],
      launcher: realLauncher(),
      judged: (judgement) => { judgements.push(judgement); },
    }),
  });
  await writeFile(resultFile, `${JSON.stringify({ format: 'syzygy-calibration/pairwise-result/1', status, judgements }, null, 2)}\n`, { flag: 'wx' });
  process.exitCode = status;
}
