"""Shared screened RDF transport and offline sandbox for the study store."""
import json
from pathlib import Path
import re
import shutil
import subprocess

RUST = Path.home() / ".rustup/toolchains/1.88.0-x86_64-unknown-linux-gnu"
HERE = Path(__file__).resolve().parent
OP = "https://ontological.tze.how/namespaces/core/provenance#"
STRING = "http://www.w3.org/2001/XMLSchema#string"
CLEAN = {"PATH": "/usr/bin:/bin", "GIT_CONFIG_NOSYSTEM": "1"}


def triples(rows):
    """The transport covers IRIs and simple strings only."""
    if not isinstance(rows, list) or not 1 <= len(rows) <= 900:
        raise ValueError("expected a non-empty triple array")
    unique = set()
    for row in rows:
        if not isinstance(row, list) or len(row) != 4 or not all(
            isinstance(t, str) and t.strip() and t.isprintable() for t in row
        ):
            raise ValueError("invalid triple")
        s, p, kind, obj = row
        if kind not in ("iri", "literal"):
            raise ValueError("unsupported term")
        for iri in ([s, p, obj] if kind == "iri" else [s, p]):
            if not re.fullmatch(r'https?://[^/\s?#]+[^\s<>"{}|^\\]*', iri):
                raise ValueError("expected an absolute HTTP(S) IRI")
        unique.add(tuple(row))
    screen(rows)
    return sorted(unique)


def screen(rows):
    """Fail closed before staging a write and again on image export."""
    node = shutil.which("node")
    if not node:
        raise ValueError("scanner unavailable")
    subprocess.run([node, HERE / "screen.mjs"], input=json.dumps(rows).encode(),
                   env=CLEAN, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   timeout=30, check=True)


def support(rows):
    """One capture per graph. An incomplete or split source must not lend support."""
    identity = [(s, k, v) for s, p, k, v in rows if p == OP + "sourceIdentity"]
    revision = [(s, k, v) for s, p, k, v in rows if p == OP + "sourceRevision"]
    if not identity and not revision:
        return None  # The transport alone can attest only to the snapshot and digest.
    if (len(identity) != 1 or len(revision) != 1 or identity[0][:2] != revision[0][:2]
            or identity[0][1] != "literal"):
        raise ValueError("expected one source pair")
    return {"identity": identity[0][2], "revision": revision[0][2]}


def encode(row):
    s, p, kind, obj = row
    term = {"iri": obj} if kind == "iri" else {"literal": {"datatype": STRING, "value": obj}}
    return {"s": {"iri": s}, "p": {"iri": p}, "o": term}


def decode(t):
    obj = t["o"]
    if "iri" in obj:
        kind, value = "iri", obj["iri"]
    else:
        kind, value = "literal", obj["literal"]["value"]
    row = [t["s"]["iri"], t["p"]["iri"], kind, value]
    if encode(row) != t:
        raise ValueError("unsupported stored term")
    return row


def sandbox(repo, scratch, data, name):
    objects = repo.absolute() / ".git" / "objects"
    if objects.resolve(strict=True) != objects or not objects.is_dir():
        raise ValueError("expected a local Git object directory without symlinks")
    base = [
        "bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--clearenv",
        "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin",
        "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
        "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp",
        "--setenv", "HOME", "/tmp", "--setenv", "PATH", "/rust/bin:/usr/bin",
    ]
    # Never mount the source object database in the compiler or runtime sandbox.
    extracted = scratch / "extracted"
    extracted.mkdir()
    subprocess.run([*base, "--setenv", "GIT_CONFIG_NOSYSTEM", "1",
                    "--ro-bind", objects, "/objects", "--bind", extracted, "/out",
                    "--ro-bind", HERE / "extract.py", "/extract.py", "--chdir", "/tmp",
                    "/usr/bin/python3", "-I", "/extract.py"],
                   env=CLEAN, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=60, check=True)
    cmd = [*base,
        "--setenv", "CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER", "gcc",
        "--setenv", "CARGO_PROFILE_DEV_DEBUG", "0",
        "--ro-bind", RUST, "/rust", "--ro-bind", extracted / "core", "/core",
        "--ro-bind", HERE / "Cargo.toml", "/manifest",
        "--ro-bind", HERE / "bridge.rs", "/source",
        "--ro-bind", HERE / "index.rs", "/index.rs",
        "--ro-bind", HERE.parent / "v02-proposal/rules.json", "/rules.json",
        "--bind", data, "/data", "--chdir", "/tmp",
        "/bin/sh", "-ec", 'cp /manifest Cargo.toml; cp /source bridge.rs; '
        'cp /index.rs index.rs; '
        'cargo build --quiet --offline; exec target/debug/roundtrip "$1"', "bridge", name,
    ]
    return subprocess.check_output(cmd, env=CLEAN, stdin=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, timeout=120)
