"""Separate historical PWB receipt checking from effective recorded-draft adoption."""

from contextlib import contextmanager
import datetime
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile

from check_pwb_recorded_generation_draft import (
    EXTENSION, EXTENSION_SHA256, POLICY, REGISTRY, ROOT, SHAPE, SPECIFICATION,
    Refusal, digest, verify,
)


UNION = "openspec/changes/polaris-project-wide-butlers-model/GOVERNING-DEPENDENCIES.md"
LEDGER = ".syzygy/governance/decisions/AGENT-ADOPTIONS.md"
PROTECTED = "refs/remotes/origin/main"
PREDECESSOR = "ba021a9890613e24a7140e18c5c65fc7e0920494"
TAG = SHAPE["specification"]["version"]
ORIGIN = "https://github.com/tzeusy-org/syzygy"
REMOTE_MAIN = b"refs/heads/main"
REMOTE_TAG = f"refs/tags/{TAG}".encode()
REMOTE_PEELED = REMOTE_TAG + b"^{}"
BASE_DIGESTS = {
    SPECIFICATION: "44f4ad77e62525595be5839883ac491d26bdd6859f353f91edc1d48903011ed2",
    UNION: "69915806cf79f2a220ae2f2d94b180664f12e96bd72206af71602622bef11c14",
}
PACKAGE = (EXTENSION, REGISTRY, SPECIFICATION, POLICY, UNION)
UNION_DIGEST = "8e3d6a9cc67ece0f2c6c4180d04b6a19a8451a4243a60c7e779ce53a3e9b1d0e"
SNAPSHOT = "https://github.com/tzeusy-org/syzygy/blob/"
OID = re.compile(rb"[0-9a-f]{40}")
ROW_ID = re.compile(rb"A-[1-9][0-9]*")
ROW_COMMIT = re.compile(rb"`([0-9a-f]{40})`")
ROW_DATE = re.compile(rb"[0-9]{4}-[0-9]{2}-[0-9]{2}")


def git(root, *args):
    result = subprocess.run(["git", "-C", str(root), *args], capture_output=True,
                            env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1",
                                 "GIT_GRAFT_FILE": os.devnull})
    return result.stdout if result.returncode == 0 else None


def revision(root, name):
    result = git(root, "rev-parse", "--verify", f"{name}^{{commit}}")
    oid = result.strip() if result else b""
    return oid.decode() if OID.fullmatch(oid) else None


def ancestor(root, before, after):
    return git(root, "merge-base", "--is-ancestor", before, after) is not None


def blob(root, commit, path):
    entry = git(root, "ls-tree", "-z", commit, "--", path)
    if not entry or not entry.startswith(b"100644 blob "):
        return None
    return git(root, "show", f"{commit}:{path}")


def regular_file(root, path):
    parent = root
    parts = Path(path).parts
    try:
        for part in parts[:-1]:
            parent /= part
            if not stat.S_ISDIR(parent.lstat().st_mode):
                return None
        target = parent / parts[-1]
        return target.read_bytes() if stat.S_ISREG(target.lstat().st_mode) else None
    except OSError:
        return None


def package_bytes(root):
    return {path: regular_file(root, path) for path in PACKAGE}


def exact_package(data):
    try:
        verify(*(data[path] for path in PACKAGE[:-1]), extension_digest=EXTENSION_SHA256)
    except Refusal:
        return False
    return data[UNION] is not None and digest(data[UNION]) == UNION_DIGEST


def protected_predecessor(objects, protected):
    if not ancestor(objects, PREDECESSOR, protected):
        return None
    files = {path: blob(objects, PREDECESSOR, path) for path in BASE_DIGESTS}
    if any(body is None or digest(body) != BASE_DIGESTS[path] for path, body in files.items()):
        return None
    return files


def historical_subjects(root):
    """Return only the two immutable old subjects for a recognized package.

    Receipt checks can run during PR inspection. This function never reads an
    adoption row or tag and establishes no authority for the new subjects.
    """
    root = Path(root)
    if not exact_package(package_bytes(root)):
        return None
    objects = root if (root / ".git").exists() else ROOT
    protected = revision(objects, PROTECTED)
    return protected_predecessor(objects, protected) if protected else None


def rows(ledger):
    if ledger is None:
        return []
    return [line for line in ledger.splitlines() if line.startswith(b"| A-")]


def cells(line):
    return [part.strip() for part in line.split(b"|")[1:-1]]


def claims(ledger):
    """Treat the version tag or exact immutable extension link as a claim."""
    tag = f"`{TAG}`".encode()
    extension_link = re.compile(rb"\]\(" + re.escape(SNAPSHOT.encode())
                                + rb"[0-9a-f]{40}/" + re.escape(EXTENSION.encode()) + rb"\)")
    result = []
    for line in rows(ledger):
        fields = cells(line)
        if tag in fields[6:] or (len(fields) >= 4 and extension_link.search(fields[3])):
            result.append(line)
    return result


def valid_date(date):
    if not ROW_DATE.fullmatch(date):
        return False
    try:
        datetime.date.fromisoformat(date.decode())
    except ValueError:
        return False
    return True


def source_transition(root, commit, old, current):
    parents = git(root, "rev-list", "--parents", "-n1", commit)
    if not parents:
        return False
    parts = parents.split()
    if len(parts) != 2:
        return False
    parent = parts[1].decode()
    if not ancestor(root, PREDECESSOR, parent):
        return False
    if (any(blob(root, parent, path) != body for path, body in old.items())
            or git(root, "ls-tree", "-z", parent, "--", EXTENSION) != b""
            or any(blob(root, parent, path) != current[path] for path in (REGISTRY, POLICY))):
        return False
    return all(blob(root, commit, path) == body for path, body in current.items())


@contextmanager
def origin_transport():
    """Use a clean HTTPS client context for the public owned repository."""
    with tempfile.TemporaryDirectory(prefix="pwb-adoption-origin-") as temporary:
        directory = Path(temporary).resolve()
        environment = {
            "PATH": os.defpath,
            "LC_ALL": "C",
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_SYSTEM": os.devnull,
            "GIT_DIR": str(directory / "absent.git"),
            "GIT_ALLOW_PROTOCOL": "https",
            "GIT_TERMINAL_PROMPT": "0",
        }
        yield directory, environment


def advertised_refs():
    """Read just these refs from canonical origin. Never fetch or modify refs."""
    try:
        with origin_transport() as (directory, environment):
            result = subprocess.run(
                ["git", "-c", "http.followRedirects=false", "-c", "http.sslVerify=true",
                 "ls-remote", ORIGIN, REMOTE_MAIN.decode(), REMOTE_TAG.decode(), REMOTE_PEELED.decode()],
                cwd=directory, stdin=subprocess.DEVNULL, capture_output=True,
                timeout=30, env=environment,
            )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


def parse_advertisement(raw):
    if raw is None:
        return None
    refs = {}
    for line in raw.splitlines():
        oid, separator, ref = line.partition(b"\t")
        if (not separator or not OID.fullmatch(oid) or ref in refs
                or ref not in {REMOTE_MAIN, REMOTE_TAG, REMOTE_PEELED}):
            return None
        refs[ref] = oid.decode()
    if REMOTE_MAIN not in refs or (REMOTE_PEELED in refs and REMOTE_TAG not in refs):
        return None
    return refs


def tag_binds(root, refs, source_oid):
    tag_oid = refs.get(REMOTE_TAG)
    peeled = refs.get(REMOTE_PEELED)
    if tag_oid is None:
        return False
    kind = git(root, "cat-file", "-t", tag_oid)
    if kind == b"commit\n":
        return peeled is None and tag_oid == source_oid
    if kind != b"tag\n" or peeled != source_oid:
        return False
    data = git(root, "cat-file", "-p", tag_oid)
    expected = [f"object {source_oid}".encode(), b"type commit", f"tag {TAG}".encode()]
    return data is not None and data.splitlines()[:3] == expected


def adoption_state(root, advertisement):
    """Resolve effectiveness from canonical origin's exact advertised refs.

    The default historical receipt path never calls this function and uses
    the trusted fetched base already present in a full checkout.
    """
    root = Path(root)
    current = package_bytes(root)
    if not exact_package(current):
        return "invalid", "working subjects differ from the exact candidate package"
    if not (root / ".git").exists():
        return "invalid", "effective verification requires the checked-out Git repository"
    refs = parse_advertisement(advertisement)
    if refs is None:
        return "invalid", "canonical origin's exact protected refs are unavailable or ambiguous"
    head, protected = revision(root, "HEAD"), refs[REMOTE_MAIN]
    old = protected_predecessor(root, protected)
    if not head or old is None:
        return "invalid", "the exact advertised protected predecessor is unavailable locally"
    if any(blob(root, head, path) != body for path, body in current.items()):
        return "invalid", "working subjects differ from the checked-out commit"

    protected_ledger = blob(root, protected, LEDGER)
    if protected_ledger is None:
        return "invalid", "protected ledger is unavailable"
    scoped = claims(protected_ledger)
    if not scoped and REMOTE_TAG not in refs:
        return "pending", "no protected adoption row or advertised version tag"
    if len(scoped) != 1 or len(cells(scoped[0])) != 7:
        return "invalid", "expected one scoped seven-column protected adoption row"
    row = scoped[0]
    identity, date, source, change, why, inverse, row_tag = cells(row)
    commit = ROW_COMMIT.fullmatch(source)
    if (not ROW_ID.fullmatch(identity) or not valid_date(date) or commit is None or not why
            or row_tag != f"`{TAG}`".encode()):
        return "invalid", "protected adoption row has malformed identity, date, source, rationale or tag"
    source_oid = commit[1].decode()
    if (inverse != f"`git revert {source_oid}`".encode()
            or any(f"]({SNAPSHOT}{source_oid}/{path})".encode() not in change
                   for path in (SPECIFICATION, EXTENSION))):
        return "invalid", "protected adoption row does not bind both exact source subjects and inverse"
    for ledger in (protected_ledger, blob(root, head, LEDGER), regular_file(root, LEDGER)):
        if claims(ledger) != [row] or [line for line in rows(ledger) if cells(line)[0] == identity] != [row]:
            return "invalid", "scoped row differs across working, checked-out and protected ledgers"
    if not tag_binds(root, refs, source_oid):
        return "invalid", "advertised version tag does not directly name the protected row's source"
    if not ancestor(root, source_oid, protected) or not ancestor(root, source_oid, head):
        return "invalid", "exact source is outside protected or checked-out history"
    if not source_transition(root, source_oid, old, current):
        return "invalid", "tagged source does not carry the exact PWB package transition"
    if any(blob(root, protected, path) != body for path, body in current.items()):
        return "invalid", "protected subjects differ from the exact adopted package"
    return "effective", source_oid
