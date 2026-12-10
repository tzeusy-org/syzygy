"""Compute hexadecimal SHA-256 digests used by governance tooling."""

from __future__ import annotations

import hashlib
import os


def sha256_hex(data: bytes) -> str:
    """Hash the exact bytes and return the lowercase SHA-256 digest."""
    return hashlib.sha256(data).hexdigest()


def sha256_text(text: str, *, encoding: str = "utf-8") -> str:
    """Encode text and return the lowercase SHA-256 digest of its bytes."""
    return hashlib.sha256(text.encode(encoding)).hexdigest()


def sha256_file(path: os.PathLike[str] | str, *, chunk_size: int = 65536) -> str:
    """Stream a file in chunks and return its lowercase SHA-256 digest."""
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(chunk_size), b""):
            h.update(chunk)
    return h.hexdigest()


def git_blob_oid(data: bytes, *, algorithm: str = "sha1") -> bytes:
    """Return the ASCII hex Git blob object ID for ``data`` under ``algorithm``."""
    return hashlib.new(
        algorithm, b"blob " + str(len(data)).encode("ascii") + b"\0" + data
    ).hexdigest().encode("ascii")
