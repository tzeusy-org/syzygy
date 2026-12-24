"""Check a package that ``package.py`` made, without running it or unpacking it:
``python3 scripts/agentic_ci/verify_package.py DIRECTORY``.

It shares no code with the builder, so a mistake there is not repeated here. It reads every byte of the
directory and reports a digest that differs, a file nobody listed or that is missing, an archive entry that is
not a plain file or a link inside the package, any byte of the archive that is neither content nor the plainest
header for it, and, in any content, a path under the directories ``HOST_PATH`` names, where homes, temporary files and the build
sandbox live. A checkout somewhere else, such as ``/srv``, would not be noticed. The last line is ``package: N files, M failed``.

Exit 0: the package is what its receipt says. Exit 1: it is not. Exit 2: wrong usage.
"""

from __future__ import annotations

import hashlib
import io
import json
import pathlib
import posixpath
import re
import sys
import tarfile

FORMAT = "syzygy-package/1"
FIELDS = {"format", "name", "version", "status", "run", "source", "toolchain", "inputs", "outputs", "contents", "links"}
SHA256 = re.compile(r"[0-9a-f]{64}")
# Where homes, checkouts, temporary directories and the build sandbox live.
HOST_PATH = re.compile(rb"(?:/(?:home|Users)/[\w.-]+|/root/|/mnt/|/private/|/var/(?:tmp|folders)/|/tmp/|file:///|[A-Za-z]:\\+Users\\)[\w./-]*")
# Written in the source as an example, not left by a build. Add a literal here only after reading where it comes from.
WRITTEN_IN_SOURCE = {b"/tmp/sd"}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def host_paths(where: str, data: bytes) -> list[str]:
    found = {match.group(0) for match in HOST_PATH.finditer(data)} - WRITTEN_IN_SOURCE
    return [f"{where}: holds a host path: {path.decode('utf-8', 'replace')}" for path in sorted(found)]


def receipt_problems(release: dict) -> list[str]:
    problems = []
    if set(release) != FIELDS or release["format"] != FORMAT:
        return [f"release.json: not a {FORMAT} receipt with exactly its fields"]
    source = release["source"]
    if set(source) != {"commit", "tree"} or not all(re.fullmatch(r"[0-9a-f]{40}", str(oid)) for oid in source.values()):
        problems.append("release.json: names no source commit and tree")
    for field, needed in (("inputs", "package-lock.json"), ("outputs", "syzygy.tar"), ("contents", None)):
        digests = release[field]
        if not digests or (needed and needed not in digests) or not all(SHA256.fullmatch(str(digest)) for digest in digests.values()):
            problems.append(f"release.json: {field} lacks a SHA-256 it must name")
    if not {"node", "npm", "typescript"} <= set(release["toolchain"]):
        problems.append("release.json: does not name the tools that built it")
    return problems


def archive_problems(packed: bytes, release: dict) -> tuple[int, list[str]]:
    problems, seen, end = [], set(), 0
    with tarfile.open(fileobj=io.BytesIO(packed), mode="r:") as tar:
        for entry in tar:
            name = entry.name
            if name in seen:
                problems.append(f"{name}: occurs twice")
            seen.add(name)
            end = entry.offset_data + (entry.size + 511) // 512 * 512
            if (entry.uid, entry.gid, entry.uname, entry.gname, entry.mtime, entry.mode, entry.pax_headers) != (0, 0, "", "", 0, 0o644, {}):
                problems.append(f"{name}: its header says something of the host that built it")
            if entry.tobuf(tarfile.USTAR_FORMAT) != packed[entry.offset : entry.offset_data]:
                problems.append(f"{name}: its header holds more than its fields say")
            if packed[entry.offset_data + entry.size : end].strip(b"\0"):
                problems.append(f"{name}: hides bytes in its padding")
            if posixpath.normpath(name) != name or not name.startswith("syzygy/"):
                problems.append(f"{name}: lies outside the package")
            if entry.issym():
                target = posixpath.normpath(posixpath.join(posixpath.dirname(name), entry.linkname))
                if release["links"].get(name) != entry.linkname:
                    problems.append(f"{name}: a link the receipt does not list")
                if entry.linkname.startswith("/") or not any(each.startswith(f"{target}/") for each in release["contents"]):
                    problems.append(f"{name}: links to nothing in the package")
            elif entry.isreg():
                data = tar.extractfile(entry).read()  # type: ignore[union-attr]
                if name not in release["contents"]:
                    problems.append(f"{name}: a file the receipt does not list")
                elif sha256(data) != release["contents"][name]:
                    problems.append(f"{name}: its digest is not the receipt's")
                problems += host_paths(name, data)
            else:
                problems.append(f"{name}: neither a plain file nor a link")
    problems += [f"{name}: listed, but not in the archive" for name in sorted({*release["contents"], *release["links"]} - seen)]
    if packed[end:].strip(b"\0"):
        problems.append("syzygy.tar: holds bytes after its last entry")
    return len(seen), problems


def verify(directory: pathlib.Path) -> tuple[int, list[str]]:
    found = {path.name for path in directory.iterdir()}
    if found != {"release.json", "syzygy.tar"} or any(path.is_symlink() or not path.is_file() for path in directory.iterdir()):
        return 0, [f"holds {', '.join(sorted(found)) or 'nothing'}; a package is exactly the files release.json and syzygy.tar"]
    text, packed = (directory / "release.json").read_bytes(), (directory / "syzygy.tar").read_bytes()
    try:
        release = json.loads(text)
        problems = receipt_problems(release)
        if problems:
            return 0, problems
        if set(release["outputs"]) != {"syzygy.tar"} or release["outputs"]["syzygy.tar"] != sha256(packed):
            problems.append("syzygy.tar: its digest is not the receipt's")
        if directory.resolve().name != sha256(text):
            problems.append("the directory is not named by the SHA-256 of its release.json")
        files, wrong = archive_problems(packed, release)
    except (ValueError, TypeError, AttributeError, KeyError, tarfile.TarError) as error:
        return 0, [f"cannot be read as a package: {error!r}"]
    return files, problems + host_paths("release.json", text) + wrong


def main(argv: list[str]) -> int:
    if len(argv) != 1 or not pathlib.Path(argv[0]).is_dir():
        print("usage: verify_package.py DIRECTORY", file=sys.stderr)
        return 2
    files, problems = verify(pathlib.Path(argv[0]))
    for problem in problems:
        print(f"FAIL {problem}")
    print(f"package: {files} files, {len(problems)} failed")
    return 1 if problems or files == 0 else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
