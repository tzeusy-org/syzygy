#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'client', 'trajectory-client.js'), 'utf8');
const out = `// Generated from client/trajectory-client.js via scripts/sync-client.mjs — do not edit by hand.\nexport const TRAJECTORY_CLIENT_JS: string = ${JSON.stringify(src)};\n`;
writeFileSync(join(root, 'src', 'core', 'client-source.ts'), out, 'utf8');
