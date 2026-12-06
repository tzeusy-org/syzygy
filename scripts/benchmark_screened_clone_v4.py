#!/usr/bin/env python3
"""Benchmark protocol version 4: make the one shared, screened clone every session of a subject reads (syzygy-5dhm.144).

The protocol is docs/polaris-generation/BENCHMARK-v4.md; this file is frozen with it.

    python3 scripts/benchmark_screened_clone_v4.py --tree <screened tree> --build <build.json> --subject <repository> --out <new directory>
    python3 scripts/benchmark_screened_clone_v4.py --selftest

The screened tree is what scripts/dossier_pilot_screened_tree.mjs wrote for the subject's pinned commit, and --build is the JSON that
script printed when it wrote it: the pinned commit and the policy digest are taken from it, and the tree is refused unless its file
count and bytes equal the build's `written` figures (so a raw clone passed by mistake is refused). This script copies it, byte for
byte, into --out and makes --out a Git repository with exactly one commit whose tree is that copy, so that the dossier run
(`syzygy polaris --clone <out> <url>`), the plain arm, the key, the readers and the claim checker all read the same files. The commit is
deterministic: the same tree, subject, commit and policy digest always give the same commit id.
- every blob is written with `git hash-object --no-filters`, so no attribute, filter or line-ending rule of the tree changes a byte;
  in the staging repository `.git/info/attributes` unsets text, eol, filter, ident and working-tree-encoding for every path;
- every file is mode 100644; executable bits are not kept (the screened tree writes 0644 already);
- author and committer are fixed (`Benchmark screened copy <screened-copy@invalid>`, 2000-01-01T00:00:00Z), and the message names the
  subject, the pinned commit and the policy digest;
- Git runs with no system or global configuration, no hooks and no signing, and nothing from the tree is executed;
- the commit is made in a staging repository, then handed over in the form a launched run's `init` admits
  (`packages/polaris-dossier/src/clone-shape.ts`): --out is made with `git init --template=`, the one commit is fetched into it alone
  (`fetch --depth=1` from the staging repository) and checked out detached, so it holds no ref, remote or other object. Every file is
  then written again from the staged bytes, so a line-ending or other attribute of the tree that a checkout applies changes nothing a
  session reads (`git status` in such a clone may then list the file), and every file is hashed again and compared with its blob;
  the staging repository is then removed;
- --out must not exist, and must not lie inside a Git work tree; the tree must hold no symbolic link, special file, `.git` entry or
  empty directory;
- after the commit, every working-tree file is hashed again and compared with its blob, and the committed paths with the tree's (as
  sets of strings: Git orders paths by bytes, not as this script walks them);
- the clone is built under a working name beside --out and renamed to --out only when verified, so a refusal leaves no --out.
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

# The selftest tree's ids, computed independently from Git's object format (SHA-1 over `<type> <length>\0<body>`), not by this script.
PINNED_COMMIT = '1fdf10fd007bdde2e9efdbbbb54dd2fc3ef792ec'
PINNED_TREE = '9c7f925afbb4bd5ed4914059fe3499a004c1d038'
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
        if path.is_dir() and not any(path.iterdir()):
            raise Refusal(f'the tree holds an empty directory, which a commit cannot hold: {path.relative_to(tree)}')
        if path.is_file():
            rel = path.relative_to(tree)
            if '.git' in rel.parts:
                raise Refusal('the tree holds a .git entry')
            relative = rel.as_posix()
            if '\n' in relative:
                raise Refusal('a path holds a newline')
            out.append(relative)
    return out


def make(tree: pathlib.Path, subject: str, build: dict, out: pathlib.Path) -> dict:
    commit, policy = build.get('commit'), build.get('policySha256')
    if not isinstance(commit, str) or not re.fullmatch(r'[0-9a-f]{40}', commit) or not isinstance(policy, str) or not re.fullmatch(r'[0-9a-f]{64}', policy):
        raise Refusal('the build names no full commit id and policy SHA-256')
    if not tree.is_dir():
        raise Refusal('--tree is not a directory')
    if out.exists() or out.is_symlink():
        raise Refusal(f'{out} already exists')
    if inside_work_tree(out.parent):
        raise Refusal('--out lies inside a Git work tree')
    paths = files_of(tree)
    if not paths:
        raise Refusal('the tree is empty')
    written = build.get('written') or {}
    if written.get('files') != len(paths) or written.get('bytes') != sum((tree / p).stat().st_size for p in paths):
        raise Refusal('the tree\'s file count or bytes differ from what the screened-tree build wrote')
    # Built beside --out under a working name and renamed only when verified, so a refusal leaves no --out behind.
    work = out.with_name(f'.{out.name}.building')
    final = out.with_name(f'.{out.name}.final')
    if work.exists() or work.is_symlink():
        raise Refusal(f'{work} already exists')
    if final.exists() or final.is_symlink():
        raise Refusal(f'{final} already exists')
    shutil.copytree(tree, work, symlinks=False)
    try:
        git(work, ['init', '-q', '--initial-branch=main'])
        (work / '.git' / 'info').mkdir(exist_ok=True)
        (work / '.git' / 'info' / 'attributes').write_text(ATTRIBUTES, encoding='utf-8')
        # Each path is given as `./<path>`, so a name opening with a quote is never read as a C-quoted path.
        listing = ''.join(f'./{path}\n' for path in paths).encode('utf-8')
        oids = git(work, ['hash-object', '-w', '--no-filters', '--stdin-paths'], listing).split()
        if len(oids) != len(paths):
            raise Refusal('git hash-object did not hash every file')
        index = ''.join(f'100644 {oid}\t{path}\0' for oid, path in zip(oids, paths)).encode('utf-8')
        git(work, ['update-index', '-z', '--add', '--index-info'], index)
        tree_id = git(work, ['write-tree']).strip()
        message = f'Screened copy of {subject} at {commit}, screening policy sha256 {policy}\n'.encode('utf-8')
        commit_id = git(work, ['commit-tree', tree_id], message).strip()
        git(work, ['update-ref', 'refs/heads/main', commit_id])
        # Verify: the committed tree is the working tree, byte for byte.
        listed = {}
        for entry in git(work, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']).split('\0'):
            if entry:
                meta, path = entry.split('\t', 1)
                listed[path] = meta.split()[2]
        if sorted(listed) != sorted(paths):
            raise Refusal('the commit does not list exactly the tree\'s files')
        rehashed = git(work, ['hash-object', '--no-filters', '--stdin-paths'], listing).split()
        if any(listed[path] != oid for path, oid in zip(paths, rehashed)):
            raise Refusal('a working-tree file differs from its committed blob')
        if git(work, ['status', '--porcelain', '--untracked-files=all']).strip():
            raise Refusal('the clone\'s working tree is not clean after the commit')
        # Hand over the form a launched run's init admits (packages/polaris-dossier/src/clone-shape.ts): a repository made with an
        # empty template, the one commit fetched into it alone, and HEAD detached at it, with no ref, no remote and no other object.
        git(out.parent, ['init', '-q', '--template=', str(final)])
        git(final, ['fetch', '-q', '--depth=1', work.resolve().as_uri(), commit_id])
        git(final, ['checkout', '-q', '--detach', 'FETCH_HEAD'])
        # A checkout applies the tree's own attributes (a line-ending rule, say); the files are then written again from the staged
        # bytes, which are the blobs, so every session reads exactly what was committed.
        for path in paths:
            (final / path).write_bytes((work / path).read_bytes())
        if git(final, ['rev-parse', 'HEAD']).strip() != commit_id:
            raise Refusal('the handed-over clone is not at the commit')
        on_disk = sorted(p.relative_to(final).as_posix() for p in final.rglob('*') if p.is_file() and p.relative_to(final).parts[0] != '.git')
        if on_disk != sorted(paths):
            raise Refusal('the handed-over clone\'s files are not the tree\'s')
        handed = git(final, ['hash-object', '--no-filters', '--stdin-paths'], listing).split()
        if any(listed[path] != oid for path, oid in zip(paths, handed)):
            raise Refusal('a handed-over file differs from its committed blob')
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        shutil.rmtree(final, ignore_errors=True)
        raise
    shutil.rmtree(work)
    final.rename(out)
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
        (tree / 'src-notes.txt').write_bytes(b'n\n')  # sorts before src/ by bytes, after it as a path
        (tree / '"quoted name.txt').write_bytes(b'q\n')
        (tree / '.gitattributes').write_bytes(b'* text eol=crlf\n*.c filter=nope\n')
        build = {'commit': 'c' * 40, 'policySha256': 'd' * 64, 'written': {'files': 5, 'bytes': 48}}
        one = make(tree, 'github.com/o/r', build, root / 'one')
        # The expected ids are literals (PINNED_*): any change to the identity, the date, the message, the modes or the bytes moves them.
        if (one['commit'], one['tree']) != (PINNED_COMMIT, PINNED_TREE):
            failures.append(f"the commit or tree id moved: {one['commit']} {one['tree']}")
        if (root / 'one' / 'src' / 'a.c').read_bytes() != b'int a;\r\n':
            failures.append('a CRLF file changed')
        shape = subprocess.run(['git', '-C', str(root / 'one'), 'for-each-ref'], capture_output=True, text=True, env=git_env()).stdout
        head = (root / 'one' / '.git' / 'HEAD').read_text(encoding='utf-8').strip()
        if shape.strip() or head != PINNED_COMMIT or (root / 'one' / '.git' / 'info').exists() or (root / 'one' / '.git' / 'hooks').exists():
            failures.append(f'the clone is not in the handed-over form (refs {shape.strip()!r}, HEAD {head})')
        if one['files'] != 5 or not one['holdsGitattributes']:
            failures.append(f'counts or the attributes flag are wrong: {one}')
        other = make(tree, 'github.com/o/r', {**build, 'commit': 'e' * 40}, root / 'three')
        if other['commit'] == one['commit'] or other['tree'] != one['tree']:
            failures.append('the pinned commit does not move the commit id alone')
        pct = root / 'has%20pct'
        pct.mkdir()
        pct_clone = make(tree, 'github.com/o/r', build, pct / 'cloned')
        if (pct_clone['commit'], pct_clone['tree']) != (PINNED_COMMIT, PINNED_TREE):
            failures.append(f"a path containing % did not fetch cleanly: {pct_clone}")
        pre_final = root / '.pre.final'
        pre_final.mkdir()
        (pre_final / 'sentinel.txt').write_bytes(b'keep\n')
        refusals = {
            'existing out': lambda: make(tree, 'r', build, root / 'one'),
            'existing final': lambda: make(tree, 'r', build, root / 'pre'),
            'short commit': lambda: make(tree, 'r', {**build, 'commit': 'c' * 12}, root / 'x1'),
            'missing tree': lambda: make(root / 'absent', 'r', build, root / 'x2'),
            'inside a work tree': lambda: make(tree, 'r', build, root / 'one' / 'nested'),
            'a file count the build did not write': lambda: make(tree, 'r', {**build, 'written': {'files': 6, 'bytes': 48}}, root / 'x4'),
            'bytes the build did not write': lambda: make(tree, 'r', {**build, 'written': {'files': 5, 'bytes': 47}}, root / 'x5'),
        }
        link = root / 'linked'
        shutil.copytree(tree, link)
        (link / 'l').symlink_to('README.md')
        refusals['a symbolic link'] = lambda: make(link, 'r', build, root / 'x3')
        hollow = root / 'hollow'
        shutil.copytree(tree, hollow)
        (hollow / 'empty').mkdir()
        refusals['an empty directory'] = lambda: make(hollow, 'r', build, root / 'x6')
        subgit = root / 'subgit'
        shutil.copytree(tree, subgit)
        (subgit / 'src' / '.git').write_bytes(b'gitdir: /tmp/x\n')
        refusals['a regular file named sub/.git'] = lambda: make(subgit, 'r', {**build, 'written': {'files': 6, 'bytes': 63}}, root / 'x9')
        for name, attempt in refusals.items():
            try:
                attempt()
                failures.append(f'{name} was not refused')
            except Refusal:
                pass
        if not (pre_final / 'sentinel.txt').is_file() or (pre_final / 'sentinel.txt').read_bytes() != b'keep\n':
            failures.append('refusing a pre-existing .final directory deleted or altered it')
        global git
        real_git = git

        def make_failing_git(fail_cmd):
            def failing_git(repo, args, data=None):
                if args[0] == fail_cmd:
                    raise Refusal(f'a git {fail_cmd} step failed (selftest)')
                return real_git(repo, args, data)
            return failing_git

        for fail_cmd, target in (('write-tree', 'x7'), ('checkout', 'x8')):
            git = make_failing_git(fail_cmd)
            try:
                make(tree, 'r', build, root / target)
                failures.append(f'a failing git {fail_cmd} step was not refused')
            except Refusal:
                pass
            finally:
                git = real_git
        if any(p.name.startswith('x') or p.name.endswith('.building') or (p.name.endswith('.final') and p != pre_final) for p in root.iterdir()):
            failures.append(f'a refused build left a directory behind: {sorted(p.name for p in root.iterdir())}')
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


def main() -> int:
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--tree', required=True)
    parser.add_argument('--subject', required=True)
    parser.add_argument('--build', required=True)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    try:
        build = json.loads(pathlib.Path(args.build).read_text(encoding='utf-8'))
        print(json.dumps(make(pathlib.Path(args.tree).resolve(), args.subject, build if isinstance(build, dict) else {}, pathlib.Path(args.out).resolve())))
    except Refusal as refusal:
        print(f'refused: {refusal}', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
