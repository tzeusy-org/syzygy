#!/usr/bin/env python3
"""Benchmark protocol version 4: make the one shared, screened clone every session of a subject reads (syzygy-5dhm.144).

The protocol is docs/polaris-generation/BENCHMARK-v4.md; this file is frozen with it.

    python3 scripts/benchmark_screened_clone_v4.py --tree <screened tree> --subject <repository> --commit <pinned commit> \
        --policy-sha256 <digest> --out <new directory>
    python3 scripts/benchmark_screened_clone_v4.py --selftest

The screened tree is what scripts/dossier_pilot_screened_tree.mjs wrote for the subject's pinned commit. This script copies it, byte for
byte, into --out and makes --out a Git repository with exactly one commit whose tree is that copy, so that the dossier run
(`syzygy polaris --clone <out> <url>`), the plain arm, the key, the readers and the claim checker all read the same files. The commit is
deterministic: the same tree, subject, commit and policy digest always give the same commit id.
- every blob is written with `git hash-object --no-filters`, so no attribute, filter or line-ending rule of the tree changes a byte;
  `.git/info/attributes` unsets text, eol, filter, ident and working-tree-encoding for every path, so a later Git command in this
  clone does not either;
- every file is mode 100644; executable bits are not kept (the screened tree writes 0644 already);
- author and committer are fixed (`Benchmark screened copy <screened-copy@invalid>`, 2000-01-01T00:00:00Z), and the message names the
  subject, the pinned commit and the policy digest;
- Git runs with no system or global configuration, no hooks and no signing, and nothing from the tree is executed;
- --out must not exist, and must not lie inside a Git work tree;
- after the commit, every working-tree file is hashed again and compared with its blob, and the file count with the tree's.
Prints one JSON object: the commit id, the tree id, the file and byte counts, and whether the tree holds a `.gitattributes` file. Exit 0
when made and verified, 2 on any refusal. Nothing is fetched or sent.
"""
import argparse
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

IDENTITY = ('Benchmark screened copy', 'screened-copy@invalid', '946684800 +0000')
ATTRIBUTES = '* -text -eol -filter -ident -working-tree-encoding -diff -merge\n'


class Refusal(Exception):
    pass


def git_env() -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    env.update({
        'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_TERMINAL_PROMPT': '0',
        'GIT_AUTHOR_NAME': IDENTITY[0], 'GIT_AUTHOR_EMAIL': IDENTITY[1], 'GIT_AUTHOR_DATE': IDENTITY[2],
        'GIT_COMMITTER_NAME': IDENTITY[0], 'GIT_COMMITTER_EMAIL': IDENTITY[1], 'GIT_COMMITTER_DATE': IDENTITY[2],
    })
    return env


def git(repo: pathlib.Path, args: list, data: bytes | None = None) -> str:
    run = subprocess.run(['git', '-C', str(repo), '-c', 'core.hooksPath=' + os.devnull, '-c', 'commit.gpgsign=false',
                          '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', *args],
                         input=data, capture_output=True, env=git_env(), check=False)
    if run.returncode != 0:
        raise Refusal(f"git {args[0]} failed: {run.stderr.decode('utf-8', 'replace').strip()[:300]}")
    return run.stdout.decode('utf-8')


def inside_work_tree(path: pathlib.Path) -> bool:
    probe = path
    while not probe.exists():
        probe = probe.parent
    run = subprocess.run(['git', '-C', str(probe), 'rev-parse', '--is-inside-work-tree'], capture_output=True, env=git_env(), check=False)
    return run.returncode == 0 and run.stdout.strip() == b'true'


def files_of(tree: pathlib.Path) -> list:
    out = []
    for path in sorted(tree.rglob('*')):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise Refusal(f'the tree holds something that is not a regular file or directory: {path.relative_to(tree)}')
        if path.is_file():
            relative = path.relative_to(tree).as_posix()
            if relative == '.git' or relative.startswith('.git/') or '/.git/' in f'/{relative}':
                raise Refusal('the tree holds a .git entry')
            out.append(relative)
    return out


def make(tree: pathlib.Path, subject: str, commit: str, policy: str, out: pathlib.Path) -> dict:
    if not re.fullmatch(r'[0-9a-f]{40}', commit) or not re.fullmatch(r'[0-9a-f]{64}', policy):
        raise Refusal('--commit is a full commit id and --policy-sha256 a SHA-256')
    if not tree.is_dir():
        raise Refusal('--tree is not a directory')
    if out.exists():
        raise Refusal(f'{out} already exists')
    if inside_work_tree(out.parent):
        raise Refusal('--out lies inside a Git work tree')
    paths = files_of(tree)
    if not paths:
        raise Refusal('the tree is empty')
    shutil.copytree(tree, out, symlinks=False)
    git(out, ['init', '-q', '--initial-branch=main'])
    (out / '.git' / 'info').mkdir(exist_ok=True)
    (out / '.git' / 'info' / 'attributes').write_text(ATTRIBUTES, encoding='utf-8')
    oids = git(out, ['hash-object', '-w', '--no-filters', '--stdin-paths'], '\n'.join(paths).encode('utf-8') + b'\n').split()
    if len(oids) != len(paths):
        raise Refusal('git hash-object did not hash every file')
    index = ''.join(f'100644 {oid}\t{path}\n' for oid, path in zip(oids, paths)).encode('utf-8')
    git(out, ['update-index', '--add', '--index-info'], index)
    tree_id = git(out, ['write-tree']).strip()
    message = f'Screened copy of {subject} at {commit}, screening policy sha256 {policy}\n'.encode('utf-8')
    commit_id = git(out, ['commit-tree', tree_id], message).strip()
    git(out, ['update-ref', 'refs/heads/main', commit_id])
    # Verify: the committed tree is the working tree, byte for byte.
    listed = {}
    for entry in git(out, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']).split('\0'):
        if entry:
            meta, path = entry.split('\t', 1)
            listed[path] = meta.split()[2]
    if sorted(listed) != paths:
        raise Refusal('the commit does not list exactly the tree\'s files')
    rehashed = git(out, ['hash-object', '--no-filters', '--stdin-paths'], '\n'.join(paths).encode('utf-8') + b'\n').split()
    if any(listed[path] != oid for path, oid in zip(paths, rehashed)):
        raise Refusal('a working-tree file differs from its committed blob')
    if git(out, ['status', '--porcelain', '--untracked-files=all']).strip():
        raise Refusal('the clone\'s working tree is not clean after the commit')
    return {'commit': commit_id, 'tree': tree_id, 'files': len(paths), 'bytes': sum((out / p).stat().st_size for p in paths),
            'subject': subject, 'pinnedCommit': commit, 'policySha256': policy,
            'holdsGitattributes': any(p == '.gitattributes' or p.endswith('/.gitattributes') for p in paths)}


def selftest() -> int:
    failures = []
    with tempfile.TemporaryDirectory() as scratch:
        root = pathlib.Path(scratch)
        tree = root / 'tree'
        (tree / 'src').mkdir(parents=True)
        (tree / 'src' / 'a.c').write_bytes(b'int a;\r\n')
        (tree / 'README.md').write_bytes(b'# r\n')
        (tree / '.gitattributes').write_bytes(b'* text eol=crlf\n*.c filter=nope\n')
        args = ('github.com/o/r', 'c' * 40, 'd' * 64)
        one = make(tree, *args, root / 'one')
        two = make(tree, *args, root / 'two')
        if one['commit'] != two['commit']:
            failures.append('the same tree gave two commit ids')
        if (root / 'one' / 'src' / 'a.c').read_bytes() != b'int a;\r\n':
            failures.append('a CRLF file changed')
        if one['files'] != 3 or not one['holdsGitattributes']:
            failures.append(f'counts or the attributes flag are wrong: {one}')
        other = make(tree, 'github.com/o/r', 'e' * 40, 'd' * 64, root / 'three')
        if other['commit'] == one['commit'] or other['tree'] != one['tree']:
            failures.append('the pinned commit does not move the commit id alone')
        refusals = {
            'existing out': lambda: make(tree, *args, root / 'one'),
            'short commit': lambda: make(tree, 'r', 'c' * 12, 'd' * 64, root / 'x1'),
            'missing tree': lambda: make(root / 'absent', *args, root / 'x2'),
            'inside a work tree': lambda: make(tree, *args, root / 'one' / 'nested'),
        }
        link = root / 'linked'
        shutil.copytree(tree, link)
        (link / 'l').symlink_to('README.md')
        refusals['a symbolic link'] = lambda: make(link, *args, root / 'x3')
        for name, attempt in refusals.items():
            try:
                attempt()
                failures.append(f'{name} was not refused')
            except Refusal:
                pass
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


def main() -> int:
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--tree', required=True)
    parser.add_argument('--subject', required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--policy-sha256', required=True)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(make(pathlib.Path(args.tree).resolve(), args.subject, args.commit, args.policy_sha256, pathlib.Path(args.out).resolve())))
    except Refusal as refusal:
        print(f'refused: {refusal}', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
