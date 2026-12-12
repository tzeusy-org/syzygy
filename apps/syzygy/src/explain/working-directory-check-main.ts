// The entry of the working-directory checker (`working-directory-check.ts`; syzygy-x0j4.14). CHECKER ONLY: the dispatcher
// (`../main.ts`) never loads it, and nothing the command loads imports it. It prints each finding on its own line and exits 0
// when there is none, 1 when there is one, and 2 when it cannot check.
//
// Usage: node apps/syzygy/dist/explain/working-directory-check-main.js <run-record.json> [<recipe dir>]
import { checkWorkingDirectories } from './working-directory-check.js';

const [recordFile, recipeDirectory, ...rest] = process.argv.slice(2);
if (recordFile === undefined || rest.length > 0) {
  process.stderr.write('usage: working-directory-check-main <run-record.json> [<recipe dir>]\n');
  process.exitCode = 2;
} else {
  try {
    const findings = await checkWorkingDirectories(recordFile, recipeDirectory);
    for (const finding of findings) process.stdout.write(`${finding}\n`);
    process.stdout.write(findings.length === 0 ? 'every listed working directory held what it should have\n' : `${findings.length} finding(s)\n`);
    process.exitCode = findings.length === 0 ? 0 : 1;
  } catch (cause) {
    process.stderr.write(`working-directory-check: cannot check: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    process.exitCode = 2;
  }
}
