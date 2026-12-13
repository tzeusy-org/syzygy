// Operator-owned catalog. Only local graphs named by the operator are considered.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { resolve as path, dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, parse } from '../graph.mjs';
import { authorize, migrate, native, resolve, ordered, digest } from './input.mjs';
import { history } from './activity.mjs';
import { project02 } from './project.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [repo, db, output, catalogPath, mode = 'import'] = process.argv.slice(2);
check(
  repo && db && output && catalogPath && ['import', 'reopen'].includes(mode),
  'expected REPO DIR OUTPUT CATALOG [reopen]',
);
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
check(
  Array.isArray(catalog) && catalog.length && new Set(catalog.map((c) => c.capture)).size === catalog.length,
  'empty or repeated capture',
);
function transact(request) {
  const temp = mkdtempSync(join(tmpdir(), 'trajectory-key-'));
  try {
    const file = join(temp, 'request.json');
    writeFileSync(file, JSON.stringify(request), { mode: 0o600 });
    return JSON.parse(
      execFileSync(join(here, '../store/index'), [repo, db, file], { encoding: 'utf8', maxBuffer: 2000000 }),
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
function verify(rows, authority) {
  authorize(rows, authority);
  const view = project02(rows);
  check(authority.capture === view.root && view.source === authority.identity, 'unregistered capture');
  check(view.digest === authority.digest, 'catalog graph digest mismatch');
  if (authority.synthetic === true) {
    view.synthetic = true;
    view.project = 'Example portfolio · synthetic';
  }
  return view;
}
const prepared = [];
const requests = catalog.map((a) => {
  if (mode === 'reopen') return { capture: a.capture };
  const text = new TextDecoder('utf8', { fatal: true }).decode(
    readFileSync(path(dirname(catalogPath), a.file)),
  );
  const req = resolve(a.legacy ? migrate(parse(text)) : native(text), a);
  prepared.push(verify(req.rows, a));
  return req;
});
history(prepared); // Refuse contradictory run claims before the first commit.
const cases = history(
  requests.map((request, i) => {
    const rows = transact(request);
    if (request.rows) check(digest(ordered(rows)) === digest(request.rows), 'stored triples changed');
    const view = verify(rows, catalog[i]);
    console.log(view.digest);
    return view;
  }),
);
const template = readFileSync(join(here, '../index.html'), 'utf8');
const slot = /(<script id="observations" type="application\/json">)[\s\S]*?(<\/script>)/;
check(slot.test(template), 'missing template slot');
const html = template.replace(
  slot,
  (_, start, end) => start + JSON.stringify(cases).replaceAll('<', '\\u003c') + end,
);
writeFileSync(output, html, { flag: 'wx' });
