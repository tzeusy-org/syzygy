#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const entry = join(root, 'dist', 'cli', 'main.js');
if (!existsSync(entry)) {
  process.stderr.write('trajectory is not built. Run "npm run build" from the repository root first.\n');
  process.exit(2);
}
const { runCli } = await import(entry);
const code = await runCli(process.argv.slice(2));
if (typeof code === 'number' && code !== 0) process.exit(code);
