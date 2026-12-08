// resolvePathIntent, kept from the archived Polaris v1 dossier package (packages/polaris-dossier/src/state-directory.ts at tag
// polaris-v1-final) because the daemon entry judges its state directory with it (RTF-1). The function is unchanged. Since
// syzygy-x0j4.4.1 the explain command judges its output directory and its declaration with it too: like argv.ts, it is a helper
// of the binary's two entries and belongs to neither.
import * as fs from 'node:fs';
import * as path from 'node:path';

type PathIntent =
  | { readonly resolved: true; readonly realPath: string }
  | { readonly resolved: false; readonly reason: 'symlink-loop' | 'path-unreadable'; readonly detail: string };

/** Resolve symbolic links component by component without requiring the target to exist, so a
 * dangling link is judged by where it would land. Loops and unreadable components are refusals.
 * The daemon judges its state directory with it (RTF-1); the explain command, its output directory. */
export function resolvePathIntent(absolutePath: string): PathIntent {
  let candidate = path.resolve(absolutePath);
  const visited = new Set<string>();
  for (;;) {
    const parsed = path.parse(candidate);
    const components = candidate.slice(parsed.root.length).split(path.sep).filter((part) => part !== '');
    let current = parsed.root;
    let rewritten = false;
    for (let index = 0; index < components.length; index++) {
      current = path.join(current, components[index]!);
      let stats: fs.Stats;
      try {
        stats = fs.lstatSync(current);
      } catch (cause) {
        const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
        if (code === 'ENOENT') return { resolved: true, realPath: candidate };
        return { resolved: false, reason: 'path-unreadable', detail: `filesystem inspection failed at ${current} (${code})` };
      }
      if (!stats.isSymbolicLink()) continue;
      if (visited.has(current)) return { resolved: false, reason: 'symlink-loop', detail: `symbolic link cycle revisits ${current}` };
      visited.add(current);
      let target: string;
      try {
        target = fs.readlinkSync(current);
      } catch (cause) {
        return { resolved: false, reason: 'path-unreadable', detail: `symbolic link target could not be read at ${current} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
      }
      candidate = path.resolve(path.isAbsolute(target) ? target : path.resolve(path.dirname(current), target),
        ...components.slice(index + 1));
      rewritten = true;
      break;
    }
    if (!rewritten) return { resolved: true, realPath: candidate };
  }
}
