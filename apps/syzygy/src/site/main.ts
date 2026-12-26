// Process entry for `syzygy site`, loaded by `../main.ts` when the first argument is `site`.
import { runSiteCli, type SiteCliIo } from './command.js';

const io: SiteCliIo = {
  stdout: (text) => { process.stdout.write(text); },
  stderr: (text) => { process.stderr.write(text); },
};

process.exitCode = await runSiteCli(process.argv.slice(3), io);
