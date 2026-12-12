// Usage: node build.mjs ONTOLOGICAL STORE OUTPUT SNAPSHOT.nt [MORE.nt...]
// Pass @snapshot-id instead of a file to reproduce a projection from the store.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, project } from './graph.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const [repo, db, out, ...inputs] = process.argv.slice(2);
if (!inputs.length) throw Error('Expected ONTOLOGICAL STORE OUTPUT and at least one .nt file or @id');
const sha = (text) => createHash('sha256').update(text).digest('hex');
const canonical = (rows) => JSON.stringify([...new Set(rows.map((row) => JSON.stringify(row)))].sort());
const read = (id, ...file) =>
  JSON.parse(
    execFileSync(join(root, 'store/roundtrip'), [repo, db, id, ...file], {
      encoding: 'utf8',
      maxBuffer: 2000000,
    }),
  );
const cases = inputs.map((input) => {
  let data;
  if (input.startsWith('@')) {
    const id = input.slice(1);
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Expected a snapshot digest');
    data = read(id);
    if (sha(canonical(data)) !== id) throw Error('Stored graph digest mismatch');
  } else {
    const triples = parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(input)));
    project(triples);
    const id = sha(canonical(triples));
    const temp = mkdtempSync(join(tmpdir(), 'trajectory-'));
    try {
      const file = join(temp, 'triples.json');
      writeFileSync(file, JSON.stringify(triples), { mode: 0o600 });
      read(id, file);
      data = read(id);
    } finally {
      rmSync(temp, { recursive: true });
    }
    if (canonical(data) !== canonical(triples)) throw Error('Storage round trip changed graph');
  }
  const snapshot = project(data);
  snapshot.digest = sha(canonical(data));
  console.log('@' + snapshot.digest);
  return snapshot;
});
if (new Set(cases.map((c) => c.root)).size !== cases.length) throw Error('Repeated snapshot identity');
const template = readFileSync(join(root, 'index.html'), 'utf8');
const pattern = /(<script id="observations" type="application\/json">)[\s\S]*?(<\/script>)/;
if (!pattern.test(template)) throw Error('Missing snapshot slot');
const html = template.replace(
  pattern,
  (_, start, end) => start + JSON.stringify(cases).replaceAll('<', '\\u003c') + end,
);
writeFileSync(out, html, { flag: 'wx' });
