// syzygy — the one binary's dispatcher (polaris-explanation 0.2.0, `design.md`, "Where it lives").
//
// A first argument `explain` loads the explain command (`explain/main.ts`), `site` loads the Syzygy site platform
// harness (`site/main.ts`), and anything else loads the Capability 1 daemon entry (`daemon.ts`). None is imported
// statically, so each subcommand loads only its own modules.
const [first] = process.argv.slice(2);
if (first === 'explain') await import('./explain/main.js');
else if (first === 'site') await import('./site/main.js');
else await import('./daemon.js');
