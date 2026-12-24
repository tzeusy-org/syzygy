// Proves an offline `npm ci` left out only packages this platform cannot use (CC-LAND-2). Usage, from the installed root:
//   node scripts/agentic_ci/verify_install.mjs <npm package directory>
//
// `npm ci --offline` silently omits an optional package whose archive is missing from the cache, so a successful install does not
// prove a complete one. This compares the lockfile with the packages on disk and asks npm's own platform check about each gap. It
// does not trust `node_modules/.package-lock.json` for that: npm lists the packages it left out there too.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [npmDirectory] = process.argv.slice(2);
if (npmDirectory === undefined) throw new Error('usage: verify_install.mjs <npm package directory>');
const { checkEngine, checkPlatform } = createRequire(join(npmDirectory, 'package.json'))('npm-install-checks');
const npmVersion = JSON.parse(readFileSync(join(npmDirectory, 'package.json'), 'utf8')).version;

const locked = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
const recorded = JSON.parse(readFileSync('node_modules/.package-lock.json', 'utf8')).packages;
const onDisk = (path) => existsSync(join(path, 'package.json'));
const unusable = (entry) => {
  try {
    checkPlatform(entry);
    checkEngine(entry, npmVersion, process.version);
    return false;
  } catch (error) {
    if (error.code === 'EBADPLATFORM' || error.code === 'EBADENGINE') return true;
    throw error;
  }
};

// npm drops a package's own optional dependencies with it, so a gap below an unusable package is explained too.
const external = Object.entries(locked).filter(([path, entry]) => path.startsWith('node_modules/') && entry.link !== true);
const missing = external.filter(([path]) => !onDisk(path));
const unexplained = missing.filter(([, entry]) => !(entry.optional === true && unusable(entry)));
const changed = external.filter(([path, entry]) => onDisk(path) && recorded[path]?.integrity !== entry.integrity);
for (const [path] of unexplained) console.log(`FAIL ${path}: locked and usable here, but not installed`);
for (const [path] of changed) console.log(`FAIL ${path}: installed with a different integrity hash`);
const failed = unexplained.length + changed.length;
console.log(`install: ${external.length} locked, ${external.length - missing.length} installed, ${missing.length - unexplained.length} not for this platform, ${failed} failed`);
process.exitCode = failed === 0 && external.length > 0 ? 0 : 1;
