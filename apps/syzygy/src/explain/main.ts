// The process entry of `syzygy explain`, loaded by the dispatcher (`../main.ts`) when the first argument is `explain`. It hands
// the words after `explain` to the command and exits with its status.
import { explain } from './command.js';

process.exitCode = await explain(process.argv.slice(3), {
  stdout: (text) => { process.stdout.write(text); },
  stderr: (text) => { process.stderr.write(text); },
});
