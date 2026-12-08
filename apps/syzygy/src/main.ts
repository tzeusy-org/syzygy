// syzygy — the one binary's dispatcher (polaris-explanation 0.2.0, `design.md`, "Where it lives").
//
// A first argument `explain` loads the explain command (`explain/main.ts`), which runs once and exits and opens no port; anything
// else loads the Capability 1 daemon entry (`daemon.ts`), moved there unchanged, which reads the whole argument list as it always
// has. This is the one module that may name both, and it imports neither statically, so neither loads the other's code.
const [first] = process.argv.slice(2);
if (first === 'explain') await import('./explain/main.js');
else await import('./daemon.js');
