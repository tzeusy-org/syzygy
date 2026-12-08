#!/usr/bin/env python3
"""The M1-F real author run (syzygy-x0j4.4.6, phase 2): the built explain command, once, on psf/requests at the reference
commit, with no stand-in, so its author step launches the installed agent tool through the runner's own launcher.

As the M1-E real-mode proof did (docs/evidence/syzygy-x0j4-4-5/tools/real_mode_proof.py, whose trace parser this imports), a
PATH wrapper runs the real tool under strace, tracing connect, openat and execve only: no read or write is traced, so no
file's content and no credential reaches the trace. While the attempt runs, a thread lists the attempt's working directory
every two seconds (names only), because the command removes it when the step ends; the record keeps every path seen. The run's recipe is the shipped one with the journey named in author.md
(request preparation, wholly in admitted files; see the plan). Nothing in the subject is run.

Usage: python3 -I run_real.py --repo-root <built checkout> --subject <read-only clone at the commit> --recipe <recipe dir>
         --declaration <file> --scratch <empty dir> --summary <out.json>
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path

COMMIT = '76dfda3dbbe33933fa68700320ad889a3b97aa6a'
TRACE = ['strace', '-f', '-qq', '-e', 'signal=none', '-e', 'trace=connect,openat,execve', '-s', '400']


def main() -> int:
    parser = argparse.ArgumentParser()
    for name in ('--repo-root', '--subject', '--recipe', '--declaration', '--scratch', '--summary'):
        parser.add_argument(name, required=True, type=Path)
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('proof', args.repo_root / 'docs/evidence/syzygy-x0j4-4-5/tools/real_mode_proof.py')
    proof = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(proof)
    root = args.scratch
    wrapper_dir, traces, out = root / 'wrapper', root / 'traces', root / 'out'
    wrapper_dir.mkdir(parents=True)
    traces.mkdir()
    real = shutil.which('claude')
    wrapper = wrapper_dir / 'claude'
    wrapper.write_text('#!/bin/sh\n' + f'exec {" ".join(TRACE)} -o {traces}/trace-$$.txt {real} "$@"\n')
    wrapper.chmod(0o755)
    env = {'PATH': f'{wrapper_dir}:{os.environ["PATH"]}', 'HOME': os.environ['HOME']}
    work = out / 'work' / 'author-1'
    seen: dict[str, str] = {}
    listings = {'count': 0}
    stop = threading.Event()

    def watch() -> None:
        while not stop.is_set():
            if work.exists():
                try:
                    for p in work.rglob('*'):
                        rel = str(p.relative_to(work))
                        if rel not in seen:
                            seen[rel] = 'symlink' if p.is_symlink() else 'directory' if p.is_dir() else 'file'
                    listings['count'] += 1
                except OSError:
                    pass
            stop.wait(2)

    watcher = threading.Thread(target=watch, daemon=True)
    watcher.start()
    started = time.time()
    done = subprocess.run(
        ['node', str(args.repo_root / 'apps/syzygy/dist/main.js'), 'explain', '--repo', str(args.subject), '--commit', COMMIT,
         '--out', str(out), '--declaration', str(args.declaration), '--budget', '200000', '--recipe', str(args.recipe)],
        env=env, capture_output=True, text=True, timeout=4 * 3600)
    seconds = round(time.time() - started, 1)
    stop.set()
    watcher.join()
    (root / 'stdout.txt').write_text(done.stdout)
    (root / 'stderr.txt').write_text(done.stderr)
    record = json.loads((out / 'run-record.json').read_text())
    summary = {
        'exit': done.returncode,
        'commandSeconds': seconds,
        'stop': record.get('stop'),
        'workingDirectoryRemains': work.exists(),
        'workingDirectoryListings': listings['count'],
        'workingDirectorySeen': dict(sorted(seen.items())),
        'traceFiles': len(list(traces.glob('trace-*.txt'))),
        'trace': proof.parse_trace(sorted(traces.glob('trace-*.txt')), work),
    }
    args.summary.write_text(json.dumps(summary, indent=1) + '\n')
    print(json.dumps({k: summary[k] for k in ('exit', 'commandSeconds', 'stop')}, indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
