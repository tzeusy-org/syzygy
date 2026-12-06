#!/usr/bin/env python3
"""Benchmark protocol version 4: the tree-facts file, the reproducible basis a claim checker gets for counting claims (syzygy-5dhm.144).

The protocol is docs/polaris-generation/BENCHMARK-v4.md; this file is frozen with it.

    python3 scripts/benchmark_tree_facts_v4.py <shared clone> --out <facts.json>
    python3 scripts/benchmark_tree_facts_v4.py --selftest

It reads the shared clone's working tree (the `.git` directory left out) and writes, for the tree as a whole and for every directory:
- `ownFiles`, `ownBytes`: the regular files directly in it, and their bytes;
- `allFiles`, `allBytes`: every regular file at any depth under it;
- `ownLines`, `allLines`: newline counts over the same files (a final line with no newline counts as one line);
and, per file extension (the text after the basename's last `.`, or `(none)`), its file and byte counts. Directories are keyed by their
path with a trailing `/`; the tree itself is `(root)`. Every figure is counted from the bytes on disk, nothing is estimated, and the same
tree always gives the same file. Nothing from the tree is executed, and nothing is sent anywhere.
"""
import argparse
import json
import pathlib
import sys
import tempfile

FORMAT = 'polaris-benchmark-tree-facts/4'


def lines_of(data: bytes) -> int:
    return data.count(b'\n') + (1 if data and not data.endswith(b'\n') else 0)


def facts(root: pathlib.Path) -> dict:
    dirs, extensions = {}, {}

    def bucket(key: str) -> dict:
        return dirs.setdefault(key, {'ownFiles': 0, 'ownBytes': 0, 'ownLines': 0, 'allFiles': 0, 'allBytes': 0, 'allLines': 0})

    bucket('(root)')
    for path in sorted(root.rglob('*')):
        relative = path.relative_to(root)
        if relative.parts[0] == '.git' or path.is_symlink():
            continue
        if path.is_dir():
            bucket(relative.as_posix() + '/')
            continue
        if not path.is_file():
            continue
        data = path.read_bytes()
        size, lines = len(data), lines_of(data)
        parents = ['(root)'] + ['/'.join(relative.parts[:n]) + '/' for n in range(1, len(relative.parts))]
        for key in parents:
            row = bucket(key)
            row['allFiles'] += 1
            row['allBytes'] += size
            row['allLines'] += lines
        own = bucket(parents[-1])
        own['ownFiles'] += 1
        own['ownBytes'] += size
        own['ownLines'] += lines
        ext = relative.name.rsplit('.', 1)[1] if '.' in relative.name.lstrip('.') else '(none)'
        row = extensions.setdefault(ext, {'files': 0, 'bytes': 0})
        row['files'] += 1
        row['bytes'] += size
    return {'format': FORMAT, 'directories': dict(sorted(dirs.items())), 'extensions': dict(sorted(extensions.items()))}


def selftest() -> int:
    failures = []
    with tempfile.TemporaryDirectory() as scratch:
        root = pathlib.Path(scratch)
        (root / 'src' / 'lib').mkdir(parents=True)
        (root / '.git').mkdir()
        (root / '.git' / 'HEAD').write_bytes(b'ref\n')
        (root / 'README').write_bytes(b'a\nb')
        (root / 'src' / 'a.py').write_bytes(b'x\n')
        (root / 'src' / 'lib' / 'b.py').write_bytes(b'yy\nzz\n')
        (root / '.env.example').write_bytes(b'')
        got = facts(root)
        expect = {
            '(root)': {'ownFiles': 2, 'ownBytes': 3, 'ownLines': 2, 'allFiles': 4, 'allBytes': 11, 'allLines': 5},
            'src/': {'ownFiles': 1, 'ownBytes': 2, 'ownLines': 1, 'allFiles': 2, 'allBytes': 8, 'allLines': 3},
            'src/lib/': {'ownFiles': 1, 'ownBytes': 6, 'ownLines': 2, 'allFiles': 1, 'allBytes': 6, 'allLines': 2},
        }
        if got['directories'] != expect:
            failures.append(f"directories {got['directories']}")
        if got['extensions'] != {'(none)': {'files': 1, 'bytes': 3}, 'example': {'files': 1, 'bytes': 0}, 'py': {'files': 2, 'bytes': 8}}:
            failures.append(f"extensions {got['extensions']}")
        if facts(root) != got:
            failures.append('not repeatable')
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


def main() -> int:
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('clone')
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    root = pathlib.Path(args.clone)
    if not root.is_dir():
        parser.error('the clone is not a directory')
    result = facts(root)
    pathlib.Path(args.out).write_text(json.dumps(result, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({'directories': len(result['directories']), 'files': result['directories']['(root)']['allFiles']}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
