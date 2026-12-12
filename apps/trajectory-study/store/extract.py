"""Run only inside the isolated Git reader. Expose regular core blobs to the build."""
import hashlib
import io
import os
from pathlib import Path
import subprocess

COMMIT = "cc3ff462ac90cf1094552974896a0b9da4ce0dfd"
# SHA-256 of the NUL-separated recursive ls-tree listing at COMMIT.
MANIFEST = "95a3fa52a9ec0460d1dc06d2426c10c1c9181b7d1d712c08702ed024ac305e34"


def extract():
    objects = Path("/objects")
    for entry in objects.rglob("*"):
        if entry.is_symlink() or entry.name in ("alternates", "http-alternates"):
            raise ValueError("indirect object store")
    subprocess.run(["git", "init", "-q", "--bare", "--template=", "."], check=True)
    os.environ["GIT_OBJECT_DIRECTORY"] = str(objects)
    git = ["git", "--no-replace-objects"]
    listing = subprocess.check_output([*git, "ls-tree", "-rz", COMMIT, "--", "core/"])
    if hashlib.sha256(listing).hexdigest() != MANIFEST:
        raise ValueError("core tree mismatch")
    files = []
    for record in listing.rstrip(b"\0").split(b"\0"):
        meta, path = record.split(b"\t", 1)
        mode, kind, oid = meta.split()
        if (mode != b"100644" or kind != b"blob" or not path.startswith(b"core/")
                or any(p in (b"", b".", b"..") for p in path.split(b"/"))):
            raise ValueError("invalid core entry")
        files.append((oid, Path("/out") / path.decode()))

    # No worktree, attributes, archive, smudge, textconv or replace refs.
    stream = io.BytesIO(subprocess.check_output(
        [*git, "cat-file", "--batch"], input=b"".join(oid + b"\n" for oid, _ in files)
    ))
    for oid, path in files:
        actual, kind, size = stream.readline().split()
        body = stream.read(int(size))
        digest = hashlib.sha1(b"blob " + size + b"\0" + body).hexdigest().encode()
        if actual != oid or kind != b"blob" or digest != oid or stream.read(1) != b"\n":
            raise ValueError("invalid blob")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as file:
            file.write(body)
    if stream.read(1):
        raise ValueError("unexpected batch output")


if __name__ == "__main__":
    extract()
