#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Record/check an owner's version-tagged sign-off of a candidate package.

Compatibility entry point and P115 atomic-transaction adapter delegating all
descriptor loading, review head-binding, findings validation, record/aggregate
rendering, and check/record logic to ``scripts/syzygy_gov/recorder.py`` and
``scripts/syzygy_gov/act_descriptors/versioned-signoffs.json`` (GT-6 /
``syzygy-bpyt.3.2``).
"""
from __future__ import annotations

import argparse
import datetime
import importlib
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import traceback
from dataclasses import dataclass, replace as dataclasses_replace
from typing import Callable

ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

from syzygy_gov import recorder as _recorder  # noqa: E402
from syzygy_gov.digest import git_blob_oid, sha256_hex  # noqa: E402
from syzygy_gov.gitio import run_git  # noqa: E402
from syzygy_gov.manifest import (  # noqa: E402
    DISPOSITION_FINDING_FORMS,
    FINDING_BOLD_RE,
    RAW_FINDING_FORMS,
    ROW_RE,
    VERSIONED_LATER,
    finding_number_set,
    raw_findings_section,
    rows_hash_tree,
    strip_fenced_code,
)
from syzygy_gov.patch import (  # noqa: E402
    DIFF_TARGET_RE as PATCH_TARGET_RE,
    patch_files as _patch_files,
    patch_package_apply,
    patch_package_findings,
)
from syzygy_gov.recorder import (  # noqa: E402
    AGGREGATE_REL,
    CANDIDATES,
    CAP1_CONSENT_EXTENSION_REL,
    COMMIT_LINE_RE,
    DATE_RE,
    DECISIONS,
    DIRECTION_NOTE,
    DIRECTION_REL,
    FINDINGS_HEADING,
    FINDING_OPENER_RE,
    HEAD_KEYWORD_RE,
    HEX64_RE,
    INSTALLED_SHA_LINE_RE,
    INSTANT_RE,
    LABELLED_MANIFEST_RE,
    LABELLED_VERDICT_RE,
    MANIFEST_DIGEST_RE,
    MANIFEST_LINE_RE,
    PACKAGE_DIGEST_RE,
    POC_CHANGE,
    POC_EXTENSION_REL,
    POC_GOVERNING,
    POC_SPEC,
    POC_SUBJECTS,
    Package,
    QUALIFIER_CLAUSES,
    RECORDED_RE,
    SCOPE_A_EXTENSION,
    SCOPE_FIXED,
    SEVERITY_RE,
    SEVERITY_TAG_RE,
    SIBLING_RECORD_RE,
    SUPERSESSION_FIXED,
    TWO_PACKAGE_HEAD_LINES,
    VERDICTS,
    VERDICT_LINE_RE,
    VERSION_RE,
    _d10_applied_superseded,
    _git,
    _later_package_guard,
    _module,
    _rows_hash_tree,
    _verdict_allowed,
    aggregate_copies,
    aggregate_scope,
    aggregate_text,
    applied_rows,
    block_markers,
    check_versioned_signoff as check,
    checked_phrase,
    does_not,
    extension_line,
    extension_present,
    installed_lines,
    names_token,
    note_section,
    options_line,
    package_for,
    package_unchanged,
    parse_head,
    parse_head_form,
    parse_options,
    parse_record,
    parse_two_package_head,
    patch_package_applied,
    qualifier_allowed,
    record_rel,
    recorded_rows,
    recorded_versions,
    render_aggregate,
    render_record,
    review_binds,
    review_findings,
    reviewed_package_digest,
    rows_section,
    split_recap,
    tag_for,
    unconsumed_finding_marks,
    validate_disposition,
    validate_inputs,
    validate_review,
    verify_reviewed,
)


def _patches(root: pathlib.Path, proposed: pathlib.Path) -> list[pathlib.Path]:
    return _patch_files(root / proposed)


def p115_package_apply(root: pathlib.Path) -> int:
    """Existing internal subject-only operation, with its own single ledger."""
    return p115_attempt(root, operation="apply")


def p115_tracked(root: pathlib.Path, head: bytes, index: bytes,
                  exempt: frozenset[pathlib.Path] = frozenset()) -> None:
    """Read actual Git blob bytes/modes, independent of the index stat cache.

    Only the separately checked intended target bodies may be exempted during
    publication. Their tracked modes and every index flag are still checked.
    No index refresh, normalization or optional-lock write is performed.
    """
    entries = {}
    for row in index.split(b"\0"):
        if not row:
            continue
        metadata, path = row.split(b"\t", 1)
        mode, oid, stage = metadata.split()
        if stage != b"0" or mode not in {b"100644", b"100755", b"120000"} or path in entries:
            raise ValueError("P115 tracked checkout has an unsupported index stage, kind or duplicate path")
        entries[path] = mode, oid
    tree = {}
    data = subprocess.run(["git", "ls-tree", "-r", "-z", head.decode().strip()], cwd=root,
                          capture_output=True, check=True).stdout
    for row in data.split(b"\0"):
        if row:
            metadata, path = row.split(b"\t", 1)
            mode, kind, oid = metadata.split()
            if kind != b"blob" or path in tree:
                raise ValueError("P115 tracked checkout has an unsupported HEAD kind or duplicate path")
            tree[path] = mode, oid
    if entries != tree:
        raise ValueError("P115 tracked index bytes/modes do not match the admitted HEAD")
    for option in ("-v", "-f"):
        flags = subprocess.run(["git", "--no-optional-locks", "ls-files", option, "-z"],
                               cwd=root, capture_output=True, check=True).stdout.split(b"\0")
        flags = [row for row in flags if row]
        if (len(flags) != len(entries) or any(row[:2] != b"H " for row in flags)
                or {row[2:] for row in flags} != set(entries)):
            raise ValueError("P115 tracked checkout has unsupported index flags")
    algorithm = subprocess.run(["git", "rev-parse", "--show-object-format"], cwd=root,
                               capture_output=True, text=True, check=True).stdout.strip()
    if algorithm not in {"sha1", "sha256"}:
        raise ValueError("P115 tracked checkout has an unsupported Git object format")
    for raw_path, (mode, oid) in entries.items():
        rel = pathlib.Path(os.fsdecode(raw_path))
        if rel.is_absolute() or ".." in rel.parts:
            raise ValueError("P115 tracked path escapes the checkout")
        path = root / rel
        info = path.lstat()
        if stat.S_ISLNK(info.st_mode):
            actual_mode, body = b"120000", os.fsencode(os.readlink(path))
        elif stat.S_ISREG(info.st_mode):
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode):
                    raise ValueError(f"P115 tracked path is not a regular file: {rel}")
                actual_mode = b"100755" if info.st_mode & 0o111 else b"100644"
                body = stream.read() if rel not in exempt else None
        else:
            raise ValueError(f"P115 tracked path has an unsupported working kind: {rel}")
        if actual_mode != mode:
            raise ValueError(f"P115 tracked working mode differs from the admitted object: {rel}")
        if rel not in exempt:
            actual = git_blob_oid(body, algorithm=algorithm)
            if actual != oid:
                raise ValueError(f"P115 tracked working bytes differ from the admitted object: {rel}")


def p115_clean(root: pathlib.Path) -> tuple[bytes, bytes]:
    """Whole checkout boundary; ignored build outputs are outside this gate."""
    state = subprocess.run(["git", "--no-optional-locks", "status", "--porcelain=v1", "-z",
                            "--untracked-files=all", "--ignore-submodules=none"],
                           cwd=root, capture_output=True, check=True).stdout
    if state:
        raise ValueError("refusing P115 recording: index, worktree and untracked-not-ignored files must be clean")
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root,
                          capture_output=True, check=True).stdout
    index = subprocess.run(["git", "ls-files", "--stage", "-z"], cwd=root,
                           capture_output=True, check=True).stdout
    p115_tracked(root, head, index)
    return head, index


def p115_apply_batch(root: pathlib.Path, journal: pathlib.Path, before: dict,
                       proposed: dict, patches: tuple, evidence: dict) -> None:
    """The identical captured batch runs only in an owned private projection."""
    reference = _module("prepare_three_surface_poc_governedby_reference_recording")
    projection, copies, metadata = (journal / name for name in ("projection", "patches", "git"))
    projection.mkdir()
    copies.mkdir()
    for rel in reference.SUBJECTS:
        path = projection / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(before[rel])
    names = []
    rows = []
    for number, (rel, body) in enumerate(patches):
        path = copies / f"{number}.patch"
        path.write_bytes(body)
        names.append(str(path))
        rows.append({"source": rel.as_posix(), "copy": str(path), "bytes": len(body),
                     "sha256": sha256_hex(body)})
    # Child repository location is closed; credentials/config/PATH and the
    # process environment are unchanged. No parent Git metadata is discovered.
    env = os.environ.copy()
    for name in ("GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE",
                 "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_QUARANTINE_PATH",
                 "GIT_GRAFT_FILE", "GIT_SHALLOW_FILE", "GIT_PREFIX", "GIT_NAMESPACE",
                 "GIT_CEILING_DIRECTORIES", "GIT_DISCOVERY_ACROSS_FILESYSTEM"):
        env.pop(name, None)
    env.update(GIT_DIR=str(metadata), GIT_WORK_TREE=str(projection), GIT_INDEX_FILE=str(metadata / "index"))
    batch = ["git", "apply", "--whitespace=nowarn", "--unidiff-zero"]
    evidence.update(orderedPatches=rows, batchSha256=sha256_hex(json.dumps(
        [(r["source"], r["sha256"]) for r in rows], separators=(",", ":")).encode()),
        cwd=str(projection), gitDir=str(metadata), gitWorkTree=str(projection),
        gitIndexFile=str(metadata / "index"), commands=[])

    def run(argv):
        row = {"argv": argv, "cwd": str(projection), "returncode": None}
        evidence["commands"].append(row)
        done = subprocess.run(argv, cwd=projection, env=env, capture_output=True, text=True)
        row.update(returncode=done.returncode, stdout=done.stdout, stderr=done.stderr)
        return done

    done = run(["git", "init", "--quiet", "--template="])
    if done.returncode:
        raise ValueError("P115 private Git initialization failed: " + done.stderr.strip())
    done = run([*batch, "--check", *names])
    if done.returncode:
        raise ValueError("P115 preflight refused: " + done.stderr.strip())
    if any(p115_read(pathlib.Path(row["copy"])) != body for row, (_rel, body) in zip(rows, patches)):
        raise ValueError("P115 captured private patch copies changed after preflight")
    done = run([*batch, *names])
    if done.returncode:
        raise ValueError(f"P115 batch apply failed ({done.returncode}): " + done.stderr.strip())
    files = set()
    directories = {parent for rel in reference.SUBJECTS for parent in rel.parents if parent != pathlib.Path(".")}
    for path in projection.rglob("*"):
        kind = path.lstat().st_mode
        rel = path.relative_to(projection)
        if stat.S_ISREG(kind):
            files.add(rel)
        elif not stat.S_ISDIR(kind) or rel not in directories:
            raise ValueError("P115 private projection has unexpected/nonregular output: " + str(rel))
    if (files != set(reference.SUBJECTS)
            or any(p115_read(projection / rel) != proposed[rel] for rel in reference.SUBJECTS)
            or p115_read(projection / reference.SUBJECTS[0]) != before[reference.SUBJECTS[0]]
            or sum(p115_read(projection / rel) != before[rel] for rel in reference.SUBJECTS) != 5
            or any(sha256_hex(p115_read(projection / rel)) != sha
                   for sha, rel in reference.manifest_rows(root))):
        raise ValueError("P115 private batch outputs differ from exact six subjects/five changes/manifest")
    evidence["validatedOutputs"] = {str(rel): sha256_hex(proposed[rel])
                                    for rel in reference.SUBJECTS}


def p115_read(path: pathlib.Path) -> bytes | None:
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError(f"P115 transaction path is not a regular file: {path}")
    return path.read_bytes() if path.exists() else None


def p115_identity(path: pathlib.Path) -> tuple[int, int] | None:
    return (path.lstat().st_dev, path.lstat().st_ino) if path.exists() else None


def p115_exception(failure: BaseException) -> dict:
    """Freeze both visible and suppressed diagnostic edges, without locals."""
    pending, identities, nodes = [failure], {id(failure): 0}, []
    for error in pending:
        node = {"id": identities[id(error)],
                "type": type(error).__module__ + "." + type(error).__qualname__,
                "message": str(error), "suppressContext": error.__suppress_context__}
        for name, target in (("cause", error.__cause__), ("context", error.__context__)):
            if target is not None and id(target) not in identities:
                identities[id(target)] = len(pending)
                pending.append(target)
            node[name] = None if target is None else identities[id(target)]
        if isinstance(error, OSError):
            node["errno"] = error.errno
            for field in ("filename", "filename2"):
                value = getattr(error, field)
                kind = type(value).__module__ + "." + type(value).__qualname__
                if value is None:
                    node[field], evidence = None, {"type": kind}
                else:
                    try:
                        raw = os.fsencode(value)
                        node[field] = os.fsdecode(raw)
                        evidence = {"type": kind, "filesystemBytesHex": raw.hex()}
                    except TypeError:
                        # OSError accepts non-path diagnostic objects too.
                        node[field], evidence = repr(value), {"type": kind, "representation": "repr"}
                node[field + "Evidence"] = evidence
        if isinstance(error, subprocess.CalledProcessError):
            # Native captures are diagnostic evidence, including empty/absent
            # values and arbitrary bytes. Do not normalize or replacement-decode.
            def captured(value):
                field = {"type": type(value).__module__ + "." + type(value).__qualname__}
                if value is None:
                    field["value"] = None
                elif isinstance(value, bytes):
                    field["bytesHex"] = value.hex()
                elif isinstance(value, str):
                    field["text"] = value
                elif isinstance(value, os.PathLike):
                    raw = os.fspath(value)
                    field["path"] = ({"type": "builtins.bytes", "bytesHex": raw.hex()}
                                     if isinstance(raw, bytes) else {"type": "builtins.str", "text": raw})
                else:
                    field["representation"] = repr(value)
                return field
            command = error.cmd
            command_evidence = ({"type": type(command).__module__ + "." + type(command).__qualname__,
                                 "items": [captured(value) for value in command]}
                                if isinstance(command, (list, tuple)) else captured(command))
            node["process"] = {"returncode": error.returncode, "command": command_evidence,
                               "stdout": captured(error.stdout), "output": captured(error.output),
                               "stderr": captured(error.stderr)}
        nodes.append(node)
    return {"root": 0, "nodes": nodes, "secondaryExceptions": getattr(failure, "_p115_secondary", []),
            "traceback": "".join(traceback.format_exception(type(failure), failure,
                                                            failure.__traceback__, chain=True))}


def p115_cleanup_stage(staged: pathlib.Path, identity: tuple[int, int]) -> None:
    """Only the regular inode created for this stage may be removed."""
    try:
        info = staged.lstat()
    except FileNotFoundError:
        return  # Replacement consumed the stage; no unlink is necessary.
    if not stat.S_ISREG(info.st_mode) or (info.st_dev, info.st_ino) != identity:
        raise ValueError(f"P115 stage cleanup ownership unproven: {staged}")
    staged.unlink()


def p115_stage(path: pathlib.Path, body: bytes, *, on_stage=lambda path, identity: None) -> pathlib.Path:
    """Close complete bytes on the target filesystem before publication."""
    fd, name = tempfile.mkstemp(prefix=".p115-", dir=path.parent)
    staged = pathlib.Path(name)
    identity = os.fstat(fd).st_dev, os.fstat(fd).st_ino
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
            if path.exists():
                os.fchmod(stream.fileno(), path.stat().st_mode & 0o777)
            stream.flush()
            os.fsync(stream.fileno())
        on_stage(staged, identity)
        return staged
    except BaseException as failure:
        try:
            p115_cleanup_stage(staged, identity)
        except BaseException as cleanup_error:
            failure._p115_secondary = [*getattr(failure, "_p115_secondary", []), p115_exception(cleanup_error)]
        raise


def p115_publish(path: pathlib.Path, body: bytes, *, expected: bytes | None,
                  expected_identity, guard=lambda staged, identity, body: None,
                  published=lambda identity: None) -> None:
    """One bounded native publication; equality alone never grants ownership."""
    token = {}
    staged = p115_stage(path, body, on_stage=lambda _p, identity: token.update(identity=identity))
    operation_error = None
    try:
        if p115_identity(staged) != token["identity"] or p115_read(staged) != body:
            raise ValueError(f"P115 owned stage changed: {staged}")
        guard(staged, token["identity"], body)
        if p115_observe(staged) != (body, token["identity"]):
            raise ValueError(f"P115 owned stage changed: {staged}")
        if p115_observe(path) != (expected, expected_identity):
            raise ValueError(f"P115 publication destination changed: {path}")
        if expected is None:
            os.link(staged, path)  # EEXIST refuses even a same-byte foreign creator.
        else:
            os.replace(staged, path)
        # This must precede fallible private cleanup and caller wrapper faults.
        published(token["identity"])
    except BaseException as failure:
        operation_error = failure
        raise
    finally:
        try:
            p115_cleanup_stage(staged, token["identity"])
        except BaseException as cleanup_error:
            # Retain the first native-unlink error even when a retry cleans up.
            try:
                p115_cleanup_stage(staged, token["identity"])
            except BaseException as retry_error:
                cleanup_error._p115_secondary = [p115_exception(retry_error)]
            if operation_error is None:
                raise
            operation_error._p115_secondary = [*getattr(operation_error, "_p115_secondary", []),
                                              p115_exception(cleanup_error)]


def p115_write(path: pathlib.Path, body: bytes, **publication) -> None:
    p115_publish(path, body, **publication)


@dataclass(frozen=True)
class P115Publication:
    attempt: str
    path: pathlib.Path
    identity: tuple[int, int]
    kind: int
    body: bytes
    sha256: str


def p115_publications(publications: dict) -> dict:
    return {str(rel): {"attempt": token.attempt, "path": str(token.path), "kind": "regular",
                      "device": token.identity[0], "inode": token.identity[1], "sha256": token.sha256}
            for rel, token in publications.items()}


def p115_observe(path: pathlib.Path) -> tuple[bytes | None, tuple[int, int] | None]:
    """One bounded regular-file/absence observation; reader errors are not absence."""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None, None
    if not stat.S_ISREG(info.st_mode):
        raise ValueError(f"P115 recovery path is not a regular file: {path}")
    identity = info.st_dev, info.st_ino
    body = p115_read(path)
    after = path.lstat()
    if body is None or not stat.S_ISREG(after.st_mode) or (after.st_dev, after.st_ino) != identity:
        raise ValueError(f"P115 recovery path changed during observation: {path}")
    return body, identity


def p115_recovery_observation(root: pathlib.Path, before: dict, before_identity: dict,
                               owned_order: list[pathlib.Path], restored: dict, blocked: set,
                               conflicts: list[str], errors: list[dict], identity: str) -> dict:
    """Observe every captured target; known conflicts remain negative without duplication."""
    started = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
    rows = []
    for rel, original in before.items():
        try:
            body, actual_identity = p115_observe(root / rel)
            row = {"path": str(rel), "sha256": None if body is None else sha256_hex(body),
                   "identity": actual_identity, "kind": "absent" if body is None else "regular"}
            if rel not in blocked:
                witnessed = rel not in owned_order or rel in restored
                expected_identity = restored.get(rel) if rel in owned_order else before_identity[rel]
                if not witnessed or body != original or actual_identity != expected_identity:
                    reason = ("restored preimage/identity unverified" if rel in owned_order else
                              "independent change retained; no owned write")
                    conflicts.append(f"{rel}: {reason}")
                    blocked.add(rel)
            row["verified"] = rel not in blocked
        except BaseException as error:
            snapshot = p115_exception(error)
            node = snapshot["nodes"][0]
            row = {"path": str(rel), "verified": False, "kind": "unverified",
                   "error": {k: node[k] for k in ("type", "message", "errno") if k in node}}
            if rel not in blocked:
                conflicts.append(f"{rel}: recovery inspection failed: {error}")
                errors.append(snapshot)
                blocked.add(rel)
        rows.append(row)
    return {"observationId": identity, "startedAt": started,
            "endedAt": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
            "scope": "exclusive-checkout sequential read-only observation; no atomic/CAS/beyond-window guarantee",
            "targetCount": len(before), "targets": rows,
            "complete": not conflicts and not errors and all(r["verified"] for r in rows)}


def p115_recover(root: pathlib.Path, before: dict, outputs: dict, before_identity: dict,
                  owned_order: list[pathlib.Path], publications: dict, *,
                  restored: dict | None = None, blocked: set | None = None) -> tuple[list[str], list[dict]]:
    """Every governed output needs the same successful-native-publication token."""
    conflicts, errors = [], []
    restored = {} if restored is None else restored
    blocked = set() if blocked is None else blocked
    for rel in reversed(owned_order):
        try:
            path, token = root / rel, publications[rel]
            def owned():
                return (token.path == rel and token.kind == stat.S_IFREG
                        and token.body == outputs[rel] and p115_read(path) == token.body
                        and p115_identity(path) == token.identity)
            if not owned():
                conflicts.append(f"{rel}: independently changed or deleted; publication ownership unproven")
                blocked.add(rel)
                continue
            if before[rel] is None:
                if not owned():
                    conflicts.append(f"{rel}: recovery ownership changed")
                    blocked.add(rel)
                    continue
                path.unlink()
                restored[rel] = None  # Only a successful native return witnesses absence.
            else:
                def guard(_staged, _identity, _body):
                    if not owned():
                        raise ValueError(f"{rel}: recovery ownership changed")
                p115_publish(path, before[rel], expected=outputs[rel], expected_identity=token.identity,
                    guard=guard, published=lambda identity: restored.update({rel: identity}))
            if p115_observe(path) != (before[rel], restored[rel]):
                raise ValueError(f"{rel}: recovery native result differs from captured preimage/identity")
        except BaseException as error:
            conflicts.append(f"{rel}: restoration failed: {type(error).__name__}: {error}")
            errors.append(p115_exception(error))
            blocked.add(rel)
    p115_recovery_observation(root, before, before_identity, owned_order, restored, blocked,
                              conflicts, errors, "recovery-loop-observation")
    return conflicts, errors


def p115_payload_inventory(journal: pathlib.Path) -> list[dict]:
    return [{"path": p.name, "bytes": p.stat().st_size,
             "sha256": sha256_hex(p.read_bytes())}
            for p in sorted(journal.iterdir()) if p.is_file()] if journal.exists() else []


def p115_private_inventory(journal: pathlib.Path) -> list[dict]:
    """Recursive private payload is separate from the unchanged preimage list."""
    rows = []
    if journal.exists():
        for path in sorted(journal.rglob("*")):
            rel, kind = path.relative_to(journal).as_posix(), path.lstat().st_mode
            if path.parent == journal and path.name.endswith(".before"):
                continue
            if stat.S_ISREG(kind):
                body = path.read_bytes()
                rows.append({"path": rel, "kind": "regular", "bytes": len(body),
                             "sha256": sha256_hex(body)})
            else:
                rows.append({"path": rel, "kind": "directory" if stat.S_ISDIR(kind) else "nonregular"})
    return rows


def p115_report_receipt(path: pathlib.Path, published: dict, *, completed: bool) -> dict:
    """A pathname is not retention evidence; observe a confirmed publication."""
    try:
        body = p115_read(path)
        if body is None:
            state = "absent"
        elif (published["body"] is None or published["identity"] is None
              or body != published["body"] or p115_identity(path) != published["identity"]):
            state = "unverified"
        else:
            record = json.loads(body)
            phase = record["state"]
            labels = {"failed": "updated failed", "prepared": "older prepared", "completed": "completed"}
            if phase not in labels or completed and phase != "completed":
                state = "unverified"
            else:
                print("P115 verified retained receipt phase: " + labels[phase])
                prefix = ("P115 completed outcome receipt retained: " if completed else
                          "P115 failed-attempt evidence retained: ")
                print(prefix + str(path))
                if not completed and "recoveryObservation" in record:
                    print("P115 retained receipt recovery observation: "
                          + record["recoveryObservation"]["observationId"]
                          + "; historical observation only; final recovery reported separately")
                return {"verified": True, "phase": phase}
    except BaseException as verification_error:
        snapshot = p115_exception(verification_error)
        print("P115 secondary receipt verification error: " + json.dumps(snapshot))
        state = "unverified/read-error"
        print(f"P115 receipt verification: {state}; no retained receipt claimed: {path}")
        return {"verified": False, "state": state, "exception": snapshot}
    print(f"P115 receipt verification: {state}; no retained receipt claimed: {path}")
    return {"verified": False, "state": state}


def p115_record(root: pathlib.Path, pkg: Package, version: str, date: str, quote: str,
                 review_rel: str, disposition_rel: str | None,
                 options: frozenset[str]) -> int:
    return p115_attempt(root, operation="record", pkg=pkg, version=version, date=date,
                        quote=quote, review_rel=review_rel, disposition_rel=disposition_rel, options=options)


def p115_attempt(root: pathlib.Path, *, operation: str, pkg: Package | None = None,
                  version: str = "1.0", date: str | None = None, quote: str = "",
                  review_rel: str | None = None, disposition_rel: str | None = None,
                  options: frozenset[str] = frozenset()) -> int:
    """P115-only provisional publication, receipt commit, then private cleanup.

    Assumes the admitted checkout is exclusively operated. Immediate drift
    checks and no-clobber creation are not a universal CAS or crash guarantee.
    """
    reference = _module("prepare_three_surface_poc_governedby_reference_recording")
    if operation not in {"record", "apply"}:
        raise ValueError("P115 supports only the existing record and internal apply operations")
    pkg = pkg or real_packages()[reference.KEY]
    owned_order, publications = [], {}
    journal = outcome = None
    before, before_identity, outputs, receipt, batch_evidence = {}, {}, {}, {}, {}
    receipt_state = {"body": None, "identity": None}
    committed = False
    try:
        head, index = p115_clean(root)
        paths = (*reference.SUBJECTS, reference.RECORD, reference.AGGREGATE)
        before = {rel: p115_read(root / rel) for rel in paths}
        before_identity = {rel: p115_identity(root / rel) for rel in paths}
        target_identity = dict(before_identity)
        family = reference.family_snapshot(root)
        inputs = {pathlib.Path(p) for p in reference.validation_inputs(root)}
        if review_rel is not None:
            inputs.add(pathlib.Path(review_rel))
        if disposition_rel:
            inputs.add(pathlib.Path(disposition_rel))
        if any(p.is_absolute() or ".." in p.parts for p in inputs):
            raise ValueError("P115 validation inputs must stay inside the repository")
        captured = {rel: p115_read(root / rel) for rel in inputs}
        if version != reference.VERSION or options:
            raise ValueError("P115 recording covers exactly v1.0 with no options")
        if reference.transaction_present(root):
            raise ValueError("P115 transaction is already present or partial")
        if before[reference.AGGREGATE] is None or any(before[p] is None for p in reference.SUBJECTS):
            raise ValueError("P115 transaction requires all six subjects and the aggregate")
        if operation == "record":
            validate_inputs(version, date, quote, pkg)
            commit, verdict = verify_reviewed(root, pkg, review_rel, disposition_rel)
            findings = pkg.check(root) + reference.chain_findings(root, date)
        else:
            findings = reference.recording_findings(root) + reference.chain_findings(root, predecessors_only=True)
        if findings:
            raise ValueError("package does not verify: " + " | ".join(findings))
        patch_paths = _patches(root, reference.CANDIDATE / "proposed")
        if len(patch_paths) != 5 or len(set(patch_paths)) != 5:
            raise ValueError("refusing P115 apply: exact five-patch population changed")
        patches = tuple((path.relative_to(root), p115_read(path)) for path in patch_paths)
        if any(body is None for _rel, body in patches):
            raise ValueError("P115 captured patch is absent")
        current, proposed = reference.load_frozen(root).collect()
        current = {pathlib.Path(p): body for p, body in current.items()}
        proposed = {pathlib.Path(p): body for p, body in proposed.items()}
        if set(current) != set(reference.SUBJECTS) or any(current[p] != before[p] for p in current):
            raise ValueError("P115 validated subjects differ from captured preimages")
        if (set(proposed) != set(reference.SUBJECTS) or any(
                sha256_hex(proposed[pathlib.Path(p)]) != sha
                for sha, p in reference.manifest_rows(root))):
            raise ValueError("P115 proposed outputs differ from the exact six-row manifest")
        outputs = {**before, **proposed}
        if operation == "record":
            disposition = disposition_rel if verdict == "CONFIRM WITH EXCEPTIONS" else None
            outputs[reference.RECORD] = render_record(
                pkg, version, date, quote, review_rel, commit, verdict, disposition,
                root=root, rows=tuple(reference.manifest_rows(root))).encode()
            outputs[reference.AGGREGATE] = (before[reference.AGGREGATE].decode().rstrip("\n")
                + "\n\n" + render_aggregate(pkg, version, date, review_rel, verdict, disposition)).encode()
        expected = dict(before)

        def unchanged(staged=None, identity=None, body=None):
            for rel, value in {**captured, **expected}.items():
                if p115_read(root / rel) != value:
                    raise ValueError(f"P115 transaction input changed: {rel}")
            expected_family = {"files": dict(family["files"]), "aggregate": expected[reference.AGGREGATE]}
            if expected[reference.RECORD] is not None:
                expected_family["files"][reference.RECORD.name] = {"kind": "regular", "body": expected[reference.RECORD]}
            if reference.family_snapshot(root) != expected_family:
                raise ValueError("P115 transaction reserved family changed")
            if any(p115_identity(root / rel) != target_identity[rel] for rel in paths):
                raise ValueError("P115 transaction target identity changed")
            if (subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True,
                               check=True).stdout != head
                    or subprocess.run(["git", "ls-files", "--stage", "-z"], cwd=root,
                                      capture_output=True, check=True).stdout != index):
                raise ValueError("P115 transaction HEAD or index changed")
            p115_tracked(root, head, index, frozenset(paths))
            changed = subprocess.run(["git", "--no-optional-locks", "diff", "--name-only", "-z"], cwd=root,
                                     capture_output=True, check=True).stdout.split(b"\0")
            changed += subprocess.run(["git", "ls-files", "--others", "--exclude-standard", "-z"],
                                      cwd=root, capture_output=True, check=True).stdout.split(b"\0")
            allowed = {rel.as_posix() for rel in paths}
            if staged is not None:
                if p115_identity(staged) != identity or p115_read(staged) != body:
                    raise ValueError("P115 private stage ownership changed")
                # Only this exact verified live stage may be omitted from dirt.
                if staged.is_relative_to(root):
                    allowed.add(staged.relative_to(root).as_posix())
            if any(p and p.decode() not in allowed for p in changed):
                raise ValueError("P115 transaction acquired unrelated worktree changes")

        def persist(guard=lambda staged, identity, body: None):
            receipt["updatedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
            body = (json.dumps(receipt, indent=2) + "\n").encode()
            def published(identity):
                receipt_state.update(body=body, identity=identity)
            p115_publish(outcome, body, expected=receipt_state["body"],
                          expected_identity=receipt_state["identity"], guard=guard, published=published)
            if p115_read(outcome) != body or p115_identity(outcome) != receipt_state["identity"]:
                raise ValueError("P115 outcome receipt failed readback")

        unchanged()
        p115_clean(root)
        git_dir = pathlib.Path(subprocess.run(["git", "rev-parse", "--absolute-git-dir"],
                               cwd=root, capture_output=True, text=True, check=True).stdout.strip())
        recovery = git_dir / "p115-recording-recovery"
        recovery.mkdir(exist_ok=True)
        journal = pathlib.Path(tempfile.mkdtemp(prefix="attempt-", dir=recovery))
        outcome = journal.with_name(journal.name + ".ATTEMPT.json")
        receipt = {"scope": "P115 " + operation + " attempt; selftest calls are synthetic/no owner action",
                   "operation": operation, "batch": batch_evidence,
                   "ranAt": head.decode().strip(), "indexSha256": sha256_hex(index),
                   "attemptId": journal.name,
                   "capturedAt": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
                   "state": "prepared", "paths": [],
                   "validationInputs": {str(p): None if b is None else sha256_hex(b)
                                        for p,b in sorted(captured.items())}}
        for number, rel in enumerate(paths):
            body = before[rel]
            name = journal.name + f"/{number}.before"
            if body is not None:
                (outcome.parent / name).write_bytes(body)
            receipt["paths"].append({"path": rel.as_posix(),
                "before": None if body is None else sha256_hex(body),
                "after": None if outputs[rel] is None else sha256_hex(outputs[rel]),
                "preimage": None if body is None else name})
        persist(unchanged)
        unchanged()
        p115_apply_batch(root, journal, before, proposed, patches, batch_evidence)
        unchanged()
        changed_subjects = tuple(p for p in reference.SUBJECTS if before[p] != outputs[p])
        publish_paths = (*changed_subjects, *((reference.RECORD, reference.AGGREGATE)
                                             if operation == "record" else ()))
        for rel in publish_paths:
            unchanged()
            def published(identity, rel=rel):
                publications[rel] = P115Publication(journal.name, rel, identity, stat.S_IFREG,
                    outputs[rel], sha256_hex(outputs[rel]))
                owned_order.append(rel)
                expected[rel], target_identity[rel] = outputs[rel], identity
            p115_write(root / rel, outputs[rel], expected=expected[rel],
                        expected_identity=target_identity[rel], guard=unchanged, published=published)
        unchanged()
        if not pkg.applied(root):
            raise ValueError("P115 applied postcondition failed")
        if operation == "record":
            findings = reference.signed_findings(root)
            if findings:
                raise ValueError("P115 recorded postcondition failed: " + " | ".join(findings))
        receipt.update(state="completed", postconditions={"sixSubjects": True, "exactRecords": operation == "record",
            "signedChain": operation == "record", "capturedInputsAndIndex": True},
            publications=p115_publications(publications),
            payloadCapturedAtCompletion=p115_payload_inventory(journal),
            privatePayloadCapturedAtCompletion=p115_private_inventory(journal))
        persist(unchanged)
        # Receipt I/O is precommit too: it must not conceal intervening drift.
        unchanged()
        committed = True
    except BaseException as failure:
        original = p115_exception(failure)  # Freeze BEFORE any recovery operation.
        message = f"{type(failure).__name__}: {failure}"
        diagnostic_errors = []
        try:
            print("P115 original exception: " + json.dumps(original))
        except BaseException as diagnostic_error:
            diagnostic_errors.append(p115_exception(diagnostic_error))
        restored, blocked = {}, set()
        conflicts, recovery_errors = p115_recover(root, before, outputs, before_identity,
            owned_order, publications, restored=restored, blocked=blocked)
        observation_prefix = (journal.name if journal is not None else
            "unstarted-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))

        def observe(label):
            return p115_recovery_observation(root, before, before_identity, owned_order,
                restored, blocked, conflicts, recovery_errors, observation_prefix + ":" + label)

        def emit(text):
            try:
                print(text)
            except BaseException as diagnostic_error:
                diagnostic_errors.append(p115_exception(diagnostic_error))
                if "failure diagnostic output unavailable" not in conflicts:
                    conflicts.append("failure diagnostic output unavailable")

        def failure_receipt(observation):
            receipt.update(state="failed", originalError=message, originalException=original,
                recoveryConflicts=list(conflicts), recoveryExceptions=list(recovery_errors),
                diagnosticExceptions=list(diagnostic_errors), recoveryObservation=observation,
                recoveryPublications={str(rel): identity for rel, identity in restored.items()},
                publications=p115_publications(publications))

        def report_receipt():
            try:
                verified = p115_report_receipt(outcome, receipt_state, completed=False)
                if not verified["verified"] and not any("failure receipt" in c for c in conflicts):
                    conflicts.append("failure receipt verification unavailable; no final recovery proof")
                if verified.get("exception") is not None:
                    diagnostic_errors.append(verified["exception"])
            except BaseException as diagnostic_error:
                diagnostic_errors.append(p115_exception(diagnostic_error))
                conflicts.append("failure receipt diagnostic unavailable")

        if diagnostic_errors:
            conflicts.append("original failure diagnostic output unavailable")
        initial_observation = observe("after-recovery")
        if outcome is not None:
            failure_receipt(initial_observation)
            try:
                receipt["privatePayloadOnFailure"] = p115_private_inventory(journal)
            except BaseException as inventory_error:
                receipt["privatePayloadOnFailure"] = None
                receipt["privatePayloadInventoryException"] = p115_exception(inventory_error)
            try:
                persist()
            except BaseException as evidence_error:
                evidence = p115_exception(evidence_error)
                conflicts.append("failure receipt persistence failed; durable failure update unavailable")
                diagnostic_errors.append(evidence)
                emit("P115 secondary evidence error: " + json.dumps(evidence))
                emit("P115 diagnostic fallback: original exception snapshot printed above; "
                     "no durable failure update is claimed")
        for error in recovery_errors:
            emit("P115 secondary recovery error: " + json.dumps(error))
        emit("FAILED P115: " + message)
        if outcome is not None:
            report_receipt()
        # Receipt verification and its output are not preservation evidence.
        # This final read-only observation follows all their effects.
        final_observation = observe("after-receipt-and-diagnostics")
        corrected = False
        if outcome is not None and final_observation["targets"] != initial_observation["targets"]:
            corrected = True
            failure_receipt(final_observation)
            try:
                persist()  # One corrective update, never a persistence retry loop.
            except BaseException as evidence_error:
                diagnostic_errors.append(p115_exception(evidence_error))
                conflicts.append("corrective failure receipt unavailable; retained observation is historical")
                emit("P115 secondary corrective evidence error: " + json.dumps(diagnostic_errors[-1]))
            report_receipt()
            final_observation = observe("after-one-corrective-receipt")
        if final_observation["complete"] and not diagnostic_errors:
            terminal = ("P115 recovery complete; captured preimages preserved at observation "
                + final_observation["observationId"] + " [" + final_observation["startedAt"]
                + " .. " + final_observation["endedAt"] + "]; targets=" + str(len(before))
                + "; exclusive-checkout sequential read-only scope; no atomic/CAS/beyond-window guarantee")
        else:
            emit("P115 final recovery observation: " + json.dumps(final_observation))
            if corrected:
                emit("P115 retained receipt recovery scope: historical observation; "
                     "no current preservation claim beyond the final observation window")
            terminal = "P115 recovery incomplete: " + " | ".join(conflicts)
        # No receipt, inventory or diagnostic read follows a positive line.
        emit(terminal)
        if not isinstance(failure, Exception):
            raise
        return 1
    assert committed  # No governed recovery is permitted beyond this point.
    try:
        shutil.rmtree(journal)
        outcome.unlink()
    except BaseException as cleanup_error:
        cleanup = p115_exception(cleanup_error)
        print("P115 WARNING: recording completed; private cleanup failed: " + json.dumps(cleanup))
        try:
            survivors = p115_payload_inventory(journal)
            receipt.update(payloadSurvivors=survivors, privatePayloadSurvivors=p115_private_inventory(journal))
        except BaseException as inventory_error:
            receipt.update(payloadSurvivors=None, payloadInventoryException=p115_exception(inventory_error))
            print("P115 WARNING: surviving payload inventory unavailable: " + json.dumps(p115_exception(inventory_error)))
        receipt.update(state="completed", cleanupException=cleanup)
        try:
            persist()
        except BaseException as evidence_error:
            print("P115 WARNING: cleanup diagnostic persistence failed: " + json.dumps(p115_exception(evidence_error)))
        p115_report_receipt(outcome, receipt_state, completed=True)
    if operation == "apply":
        print("applied the exact five P115 patches as one preflighted batch")
        return 0
    print(f"wrote {reference.RECORD.as_posix()}; appended exact P115 aggregate block")
    print(f"next: review the logical Git transaction, commit, then `git tag -a {tag_for(pkg, version)}` on that commit")
    return 0



def real_packages() -> dict[str, Package]:
    """Load all 28 version-tagged sign-off descriptors from JSON."""
    return _recorder.load_versioned_signoffs(p115_apply_fn=p115_package_apply)


_GIT_SOURCE_V11 = real_packages()["public-git-source-acquisition-local-agent@1.1"]
GIT_SOURCE_V11_SCOPE = _GIT_SOURCE_V11.record_scope
GIT_SOURCE_V11_SUPERSESSION = _GIT_SOURCE_V11.record_supersession
GIT_SOURCE_V11_DOES_NOT = _GIT_SOURCE_V11.record_does_not
GIT_SOURCE_V11_AGGREGATE = _GIT_SOURCE_V11.record_aggregate_scope


def record(
    root: pathlib.Path,
    pkg: Package,
    version: str,
    date: str,
    quote: str,
    review_rel: str,
    disposition_rel: str | None,
    options: frozenset[str] = frozenset(),
    *,
    instant: str | None = None,
) -> int:
    return _recorder.record_versioned_signoff(
        root, pkg, version, date, quote, review_rel, disposition_rel,
        options, instant=instant, p115_record_fn=p115_record,
    )


# --- selftest ---------------------------------------------------------------

STUB_REVIEW = "docs/reviews/R-STUB-RAW.md"
STUB_DISPOSITION = "pkg/stub/ROUND-1-DISPOSITIONS.md"
STUB_DIR = pathlib.Path("pkg/stub")


STUB_ALSO = pathlib.Path("spec/stub")


def stub_package() -> Package:
    def check_fn(root):
        return ["stub builder failure"] if (root / STUB_DIR / "BROKEN").exists() else []

    def apply_fn(root):
        (root / "applied.txt").write_text("applied\n")
        return 0

    return Package("stub-package", "Stub package", "behavior amendment", STUB_DIR,
                   "STUB", check_fn, apply_fn, lambda root: (root / "applied.txt").exists(),
                   also=(STUB_ALSO,), subject=STUB_ALSO / "spec.md")


STUB_SUBJECT_BYTES = b"specification bytes\n"


def stub_review(commit: str, verdict: str = "CONFIRM", findings: str = "No findings.",
                extra_head: str = "") -> str:
    return (f"# Review — stub-package\nReviewed commit: {commit}\n"
            f"Manifest SHA-256: {sha256_hex(STUB_SUBJECT_BYTES)}\nVerdict: {verdict}\n{extra_head}\n"
            f"## Findings\n\n{findings}\n")


NOTES = ("**Finding 1 — first** (note) evidence\n\n"
         "**Finding 2 — second** (note) evidence\n")


def stub_disposition(review: str = STUB_REVIEW, numbers=(1, 2)) -> str:
    body = "".join(f"### {n} — note\n\nLeft.\n\n" for n in numbers)
    return f"Reviewed record: {review}\n\n{body}"


def make_fixture(tmp: pathlib.Path, review_text=None, disposition_text=None,
                 aggregate: str = "# Record\n",
                 package_files: dict | None = None) -> tuple[pathlib.Path, str]:
    def run(*args):
        subprocess.run(["git", "-C", str(tmp), "-c", "user.email=t@t", "-c", "user.name=t",
                        *args], check=True, capture_output=True)
    run("init", "-q")
    # No automatic gc or maintenance in the fixture: git may detach one after a commit, and it then writes under objects/ while
    # TemporaryDirectory removes the tree ("Directory not empty: 'objects'" in hosted CI, syzygy-y733). Set in the repository's own
    # config, so every later git command in it, the recorder's included, honours it.
    run("config", "gc.auto", "0")
    run("config", "maintenance.auto", "false")
    (tmp / STUB_DIR).mkdir(parents=True)
    (tmp / STUB_DIR / "manifest.txt").write_text("package bytes\n")
    (tmp / STUB_ALSO).mkdir(parents=True)
    (tmp / STUB_ALSO / "spec.md").write_bytes(STUB_SUBJECT_BYTES)
    (tmp / STUB_ALSO / "proposal.md").write_text("proposal bytes\n")
    for name, body in (package_files or {}).items():
        (tmp / STUB_DIR / name).write_text(body)
    (tmp / AGGREGATE_REL).parent.mkdir(parents=True)
    (tmp / AGGREGATE_REL).write_text(aggregate)
    run("add", "-A")
    run("commit", "-qm", "package")
    commit = subprocess.run(["git", "-C", str(tmp), "rev-parse", "HEAD"],
                            capture_output=True, text=True).stdout.strip()
    (tmp / "docs/reviews").mkdir(parents=True)
    (tmp / STUB_REVIEW).write_text(
        review_text(commit) if callable(review_text) else (review_text or stub_review(commit)))
    if disposition_text is not None:
        (tmp / STUB_DISPOSITION).write_text(disposition_text)
    run("add", "-A")
    run("commit", "-qm", "review")
    return tmp, commit


STUB_ROUND1 = "ROUND-1-DISPOSITIONS.md"
STUB_ROUND1_BYTES = b"an earlier round's dispositions, reviewed\n"


def stub_dir_digest(files: dict[str, bytes]) -> str:
    """The brief's directory digest over ``files`` (names under STUB_DIR)."""
    rows = sorted((f"{STUB_DIR.as_posix()}/{name}", body) for name, body in files.items())
    rows.sort(key=lambda row: row[0].encode("utf-8"))
    return sha256_hex("".join(f"{sha256_hex(body)}  {rel}\n" for rel, body in rows).encode())


def package_digest_fixtures(results, refused, run_record, run_check, pkg) -> None:
    """Fixtures for a manifest-less package bound by a `Package digest:` head,
    its applied rows, and the bare-patch package helpers."""
    import dataclasses as _dc
    reviewed = {"manifest.txt": b"package bytes\n", STUB_ROUND1: STUB_ROUND1_BYTES}
    good = stub_dir_digest(reviewed)

    def head(commit, digest_lines=None, verdict="CONFIRM", findings="No findings."):
        lines = digest_lines if digest_lines is not None else [f"Package digest: {good}"]
        return ("# Review — stub-package (directory digest)\n"
                f"Reviewed commit: {commit}\n" + "".join(f"{x}\n" for x in lines)
                + f"Verdict: {verdict}\n\n## Findings\n\n{findings}\n")

    def applied(root):
        rec = root / record_rel(pkg, "1.0")
        if rec.is_file():
            return _rows_hash_tree(root, record_rel(pkg, "1.0"))
        return (root / "applied.txt").exists()

    nomanifest = _dc.replace(pkg, subject=None, package_digest=True, applied=applied,
                             applied_subjects=(pathlib.Path("applied.txt"),))

    def fixture(t, review, extra=None, mutate=None):
        tmp, commit = make_fixture(pathlib.Path(t), review,
                                   package_files={STUB_ROUND1: STUB_ROUND1_BYTES.decode()})
        for name, body in (extra or {}).items():
            (tmp / STUB_DIR / name).write_text(body)
        if mutate:
            mutate(tmp)
        return tmp, commit

    def attempt(name, review, *, package=nomanifest, extra=None, mutate=None, expect=None):
        with tempfile.TemporaryDirectory() as t:
            tmp, _commit = fixture(t, review, extra, mutate)
            code, out = run_record(tmp, package)
            clean = not (tmp / "applied.txt").exists() and not (tmp / record_rel(pkg, "1.0")).exists()
            results.append((f"refused: {name}",
                            code == 1 and clean and (expect is None or expect in out)))

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = fixture(t, head, extra={"ROUND-2-DISPOSITIONS.md": "added after the review\n"})
        code, out = run_record(tmp, nomanifest)
        rec = tmp / record_rel(pkg, "1.0")
        text = rec.read_text() if rec.exists() else ""
        row = f"{sha256_hex(b'applied' + bytes([10]))}  applied.txt\n"
        results.append(("a `Package digest:` head binds a manifest-less package over the reviewed "
                        "file set (a sibling record added since left out), records its applied "
                        "rows, and checks",
                        code == 0 and "## Applied subjects" in text and row in text
                        and run_check(tmp, "1.0", nomanifest) == 0))
        # Same bytes at another path, so only the population predicate decides.
        (tmp / "other.txt").write_text("applied\n")
        rec.write_text(text.replace(row, row.replace("applied.txt", "other.txt")))
        results.append(("--check fails when the record's applied rows name other subjects",
                        run_check(tmp, "1.0", nomanifest) == 1))
        rec.write_text(text)
        (tmp / "applied.txt").write_text("drifted\n")
        results.append(("--check fails when the tree no longer hashes to the recorded rows",
                        run_check(tmp, "1.0", nomanifest) == 1))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = fixture(t, lambda c: head(c, verdict="CONFIRM WITH EXCEPTIONS",
                                                findings=NOTES),
                              extra=None)
        later = (STUB_DIR / "ROUND-3-DISPOSITIONS.md").as_posix()
        (tmp / later).write_text(stub_disposition())
        code, _ = run_record(tmp, nomanifest, disposition_rel=later)
        results.append(("a notes-only `Package digest:` head records with a disposition added "
                        "after the review", code == 0 and run_check(tmp, "1.0", nomanifest) == 0))
    results.append(("parse_head reads a `Package digest:` head as the package form",
                    parse_head_form(head("c" * 40))[2:] == (good, "package")))
    attempt("a head carrying both a manifest and a package digest line",
            lambda c: head(c, [f"Manifest SHA-256: {good}", f"Package digest: {good}"]),
            expect="carries both")
    attempt("a head carrying two package digest lines",
            lambda c: head(c, [f"Package digest: {good}", f"Package digest: {good}"]),
            expect="exactly one `Package digest:`")
    attempt("a manifest-less package offered a manifest head",
            lambda c: head(c, [f"Manifest SHA-256: {good}"]),
            expect="binds only by a `Package digest:`")
    attempt("a manifest package offered a package digest head", head,
            package=pkg, expect="binds only a package that declares")
    attempt("a package digest that is not the reviewed set's",
            lambda c: head(c, [f"Package digest: {'f' * 64}"]), expect="not the directory digest")
    attempt("a reviewed sibling record edited after the review",
            head, mutate=lambda tmp: (tmp / STUB_DIR / STUB_ROUND1).write_text("edited\n"),
            expect="not the directory digest")
    attempt("a reviewed sibling record removed after the review",
            head, mutate=lambda tmp: (tmp / STUB_DIR / STUB_ROUND1).unlink(),
            expect="missing or not a regular file")
    attempt("a digest over the whole directory, sibling record added since included",
            lambda c: head(c, [f"Package digest: " + stub_dir_digest(
                {**reviewed, "ROUND-2-DISPOSITIONS.md": b"added after the review\n"})]),
            extra={"ROUND-2-DISPOSITIONS.md": "added after the review\n"},
            expect="not the directory digest")
    with tempfile.TemporaryDirectory() as t:
        odd = {"a\\b.txt": b"escaped by sha256sum\n"}
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: head(c, [
            f"Package digest: {stub_dir_digest({**reviewed, **odd})}"]),
            package_files={STUB_ROUND1: STUB_ROUND1_BYTES.decode(), "a\\b.txt": odd["a\\b.txt"].decode()})
        code, out = run_record(tmp, nomanifest)
        results.append(("refused: a reviewed path sha256sum would escape is ambiguous",
                        code == 1 and "would be escaped" in out
                        and not (tmp / "applied.txt").exists()))
    attempt("a near-miss package digest line",
            lambda c: head(c, [f"Package Digest: {good}"]),
            expect="exactly one `Manifest SHA-256:`")
    labelled = _dc.replace(pkg, head_label="PWB")
    stub_digest = sha256_hex(STUB_SUBJECT_BYTES)
    attempt("a package digest line inside a two-package head",
            lambda c: (f"# R\nReviewed commit: {c}\nPWB manifest SHA-256: {stub_digest}\n"
                       f"POC manifest SHA-256: {'cd' * 32}\nPWB verdict: CONFIRM\n"
                       f"Package digest: {good}\nPOC verdict: CONFIRM\n\nstub-package\n"),
            package=labelled, expect="no labelled form")

    # The bare-patch helpers: a patch that applies and a declaration the
    # generator reproduces pass; each broken input is a finding.
    def generate(text):
        return f"declaration of {sha256_hex(text.encode())}\n", []

    old, new = "old\n", "new\n"
    spec, gov = pathlib.Path("a/spec.md"), pathlib.Path("a/gov.md")

    def patch(rel, before, after):
        return (f"--- a/{rel.as_posix()}\n+++ b/{rel.as_posix()}\n@@ -1 +1 @@\n"
                f"-{before}+{after}")

    def bare(spec_patch=None, gov_after=None, extra_patch=None):
        t = tempfile.TemporaryDirectory()
        root = pathlib.Path(t.name)
        (root / "a").mkdir()
        (root / spec).write_text(old)
        (root / gov).write_text(generate(old)[0])
        (root / "p").mkdir()
        (root / "p/spec.md.patch").write_text(spec_patch or patch(spec, old, new))
        (root / "p/gov.md.patch").write_text(
            patch(gov, generate(old)[0], gov_after or generate(new)[0]))
        if extra_patch:
            (root / "p/z.patch").write_text(extra_patch)
        return t, root

    def findings_of(root):
        return patch_package_findings(root, pathlib.Path("p"), (gov, spec), spec, gov, generate)

    t, root = bare()
    with t:
        ok = findings_of(root) == []
        import io
        import contextlib
        with contextlib.redirect_stdout(io.StringIO()):
            applied_code = patch_package_apply(root, pathlib.Path("p"), findings_of)
        rec = pathlib.Path("rec.md")
        before_record = patch_package_applied(root, pathlib.Path("p"), rec)
        (root / rec).write_text(f"{sha256_hex(new.encode())}  {spec.as_posix()}\n")
        after_record = patch_package_applied(root, pathlib.Path("p"), rec)
        # A later sign-off re-patches a file the record has no row for: the
        # patches no longer reverse, but the recorded rows still decide.
        (root / gov).write_text("a later sign-off's bytes\n")
        after_record = after_record and patch_package_applied(root, pathlib.Path("p"), rec)
        (root / spec).write_text("drifted\n")
        drifted = patch_package_applied(root, pathlib.Path("p"), rec)
        results.append(("bare patches: check passes, apply writes, applied reads reversal "
                        "before the record and its rows after",
                        ok and applied_code == 0 and (root / spec).exists() and before_record
                        and after_record and not drifted))
    for name, kwargs, expect in (
            ("a patch that does not apply", {"spec_patch": patch(spec, "other\n", new)},
             "does not apply"),
            ("a declaration the generator does not reproduce",
             {"gov_after": "declaration of something else\n"}, "differs from its regeneration"),
            ("a patch targeting no subject", {"extra_patch": patch(pathlib.Path("b/x.md"), old, new)},
             "not exactly one subject")):
        t, root = bare(**kwargs)
        with t:
            found = findings_of(root)
            with contextlib.redirect_stdout(io.StringIO()):
                refused_apply = patch_package_apply(root, pathlib.Path("p"), findings_of)
            results.append((f"bare patches refused: {name}",
                            any(expect in f for f in found) and refused_apply == 1
                            and (root / spec).read_text() == old))
    real = real_packages()
    intent = real["three-surface-poc-governing-intent-amendment"]
    results.append(("the real P-100 entry binds by package digest, records the six POC subjects "
                    "and names the POC extension",
                    intent.package_digest and intent.subject is None
                    and intent.applied_subjects == POC_SUBJECTS and len(POC_SUBJECTS) == 6
                    and intent.extension == POC_EXTENSION_REL
                    and not real["pwb-class-granular-extraction-amendment"].package_digest
                    and not real["pwb-accessible-name-amendment"].package_digest))
    vocabulary = real["three-surface-poc-vocabulary-epistemic-amendment"]
    vocabulary_builder = _module("build_three_surface_poc_vocabulary_epistemic_amendment")
    results.append(("the real P-108 entry binds its builder's manifest and names the POC extension",
                    vocabulary.subject == vocabulary_builder.MANIFEST_OUT
                    and vocabulary.extension == POC_EXTENSION_REL and not vocabulary.package_digest))
    consent = real["cap1-trusted-bootstrap-consent"]
    consent_builder = _module("build_cap1_trusted_bootstrap_consent_adoption")
    results.append(("the real P-109 entry is the CAP1 change itself, binds the builder's review "
                    "subject and names only the CAP1 extension",
                    consent.candidate == consent_builder.CHANGE
                    and consent.subject == consent_builder.SUBJECT
                    and consent.extension == CAP1_CONSENT_EXTENSION_REL
                    and consent.extension != POC_EXTENSION_REL
                    and consent.installed is None and consent.also == ()))


def selftest() -> int:
    pkg = stub_package()
    results: list[tuple[str, bool]] = []
    args = dict(version="1.0", date="2026-10-02", quote='Selected "Sign off" on the stub question',
                review_rel=STUB_REVIEW, disposition_rel=None)

    def run_record(tmp, package=None, **override):
        merged = {**args, **override}
        import io
        import contextlib
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = record(tmp, package or pkg, merged["version"], merged["date"], merged["quote"],
                          merged["review_rel"], merged["disposition_rel"])
        return code, out.getvalue()

    def run_check(tmp, version, package=None):
        import io
        import contextlib
        with contextlib.redirect_stdout(io.StringIO()):
            return check(tmp, package or pkg, version)

    def refused(name, *, review=None, disposition=None, mutate=None, expect=None, package=None,
                **override):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(pathlib.Path(t), review, disposition)
            if mutate:
                mutate(tmp, commit)
            code, out = run_record(tmp, package, **override)
            clean = not (tmp / "applied.txt").exists() and not (tmp / record_rel(pkg, "1.0")).exists()
            results.append((f"refused: {name}",
                            code == 1 and clean and (expect is None or expect in out)))

    # the happy paths, and --check over them
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t))
        code, _ = run_record(tmp)
        rec = tmp / record_rel(pkg, "1.0")
        results.append(("CONFIRM records, applies and writes both records",
                        code == 0 and rec.exists() and (tmp / "applied.txt").exists()
                        and aggregate_copies(tmp, pkg, "1.0") == 1))
        results.append(("check passes over a fresh record", run_check(tmp, "1.0") == 0))
        results.append(("check reports not performed for an unrecorded version",
                        run_check(tmp, "9.9") == 0))
        code2, out2 = run_record(tmp)
        results.append(("refused: version already recorded",
                        code2 == 1 and "already recorded" in out2))
        code3, _ = run_record(tmp, version="1.1")
        results.append(("a second version records beside the first", code3 == 0))
        results.append(("check on the superseded version passes",
                        run_check(tmp, "1.0") == 0 and run_check(tmp, "1.1") == 0))
        original = rec.read_text()
        rec.write_text(original.replace("Stub package", "Edited package", 1))
        results.append(("check fails on an edited record", run_check(tmp, "1.0") == 1))
        rec.write_text(original)
        agg = (tmp / AGGREGATE_REL).read_text()
        (tmp / AGGREGATE_REL).write_text(agg.replace("recorded 2026-10-02", "recorded 2026-10-03", 1))
        results.append(("check fails on an edited aggregate block", run_check(tmp, "1.0") == 1))
        start, end = block_markers(pkg, "1.0")
        block = agg[agg.index(start):agg.index(end) + len(end) + 1]
        (tmp / AGGREGATE_REL).write_text(agg + "\n" + block)
        results.append(("check fails on a duplicated aggregate block", run_check(tmp, "1.0") == 1))
        (tmp / AGGREGATE_REL).write_text(agg)
        (tmp / record_rel(pkg, "1.1")).unlink()
        results.append(("check fails on a partial record (aggregate without dedicated)",
                        run_check(tmp, "1.1") == 1))
        (tmp / "applied.txt").unlink()
        results.append(("check fails when the latest version is not applied",
                        run_check(tmp, "1.0") == 1))

    with tempfile.TemporaryDirectory() as t:
        # A row a later performed sign-off re-patched is history; any other
        # drift still fails.
        root = pathlib.Path(t)
        later_record, later_manifest = next(iter(VERSIONED_LATER.values()))
        own = pathlib.Path("own-manifest.txt")
        target = "subject.md"
        (root / target).write_text("v2\n")
        sha_old, sha_new = sha256_hex(b"v1\n"), sha256_hex(b"v2\n")
        (root / own).write_text(f"{sha_old}  {target}\n")
        results.append(("applied: a row the tree no longer hashes to fails with no later source",
                        not _rows_hash_tree(root, own)))
        (root / later_record).parent.mkdir(parents=True, exist_ok=True)
        (root / later_record).write_text("record\n")
        (root / later_manifest).parent.mkdir(parents=True, exist_ok=True)
        (root / later_manifest).write_text(f"{sha_new}  {target}\n")
        results.append(("applied: a row a later performed sign-off re-patched is history",
                        _rows_hash_tree(root, own)))
        (root / later_manifest).write_text(f"{sha256_hex(b'other')}  {target}\n")
        results.append(("applied: a later manifest digest the tree does not hash to still fails",
                        not _rows_hash_tree(root, own)))

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: stub_review(
            c, "CONFIRM WITH EXCEPTIONS", NOTES), stub_disposition())
        code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
        results.append(("CONFIRM WITH EXCEPTIONS, notes only and dispositioned, records",
                        code == 0 and run_check(tmp, "1.0") == 0))
        results.append(("the disposition record is not package bytes",
                        "Disposition: " + STUB_DISPOSITION in (tmp / record_rel(pkg, "1.0")).read_text()))

    for bad in ("1", "1.0.0", "v1.0", "01.0", "1.00", "1.x", ""):
        refused(f"version {bad!r}", version=bad, expect="major.minor")
    refused("bad date", date="2026-1-2", expect="YYYY-MM-DD")
    refused("empty selection quote", quote="  ", expect="one non-empty line")
    refused("multi-line selection quote", quote="a\nb", expect="one non-empty line")
    refused("selection quote carrying a digest", quote="Sign " + "ab" * 32, expect="digest")
    refused("REVISE verdict", review=lambda c: stub_review(c, "REVISE"), expect="not CONFIRM")
    refused("free-form verdict", review=lambda c: stub_review(c, "APPROVED"), expect="not CONFIRM")
    refused("two verdict lines in the head",
            review=lambda c: f"Reviewed commit: {c}\nManifest SHA-256: {'ab' * 32}\n"
                             f"Verdict: CONFIRM\nVerdict: CONFIRM\n", expect="exactly one `Verdict:`")
    refused("head without a reviewed commit",
            review="# R\nManifest SHA-256: " + "ab" * 32 + "\nVerdict: CONFIRM\n", expect="Reviewed commit")
    refused("head without a manifest line",
            review=lambda c: f"# R\nReviewed commit: {c}\nVerdict: CONFIRM\n", expect="Manifest SHA-256")
    refused("verdict pushed past the four-line head",
            review=lambda c: f"# R\nReviewed commit: {c}\n\nManifest SHA-256: {'ab' * 32}\n"
                             f"\nsome line\nVerdict: CONFIRM\n", expect="exactly one `Verdict:`")
    # A two-package head (the N9 round-2 raw's form): each package binds by
    # its own labelled manifest and verdict line.
    import dataclasses as _dc
    labelled = _dc.replace(pkg, head_label="PWB")
    other_label = _dc.replace(pkg, head_label="POC")
    stub_digest = sha256_hex(STUB_SUBJECT_BYTES)

    def two_head(commit, *, lines=None, findings="No findings.", title=True):
        head = lines if lines is not None else [
            f"Reviewed commit: {commit}",
            f"PWB manifest SHA-256: {stub_digest}",
            f"POC manifest SHA-256: {'cd' * 32}",
            "PWB verdict: CONFIRM",
            "POC verdict: CONFIRM WITH EXCEPTIONS"]
        return (("# Review — stub-package (two halves)\n" if title else "")
                + "\n".join(head) + "\n\nstub-package"
                + f"\n\n## Findings\n\n{findings}\n")

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), two_head)
        code, _ = run_record(tmp, labelled)
        results.append(("a two-package head binds a labelled package by its own lines, and checks",
                        code == 0 and run_check(tmp, "1.0", labelled) == 0
                        and "Review verdict: CONFIRM\n" in (tmp / record_rel(pkg, "1.0")).read_text()))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: two_head(c, findings=NOTES),
                                   stub_disposition())
        swapped = _dc.replace(other_label)
        code, _ = run_record(tmp, _dc.replace(swapped, subject=None),
                             disposition_rel=STUB_DISPOSITION)
        results.append(("the other label reads its own verdict (CONFIRM WITH EXCEPTIONS) "
                        "and needs the disposition",
                        code == 0 and "Review verdict: CONFIRM WITH EXCEPTIONS\n"
                        in (tmp / record_rel(pkg, "1.0")).read_text()))

    def head_lines(commit, **change):
        lines = {"commit": f"Reviewed commit: {commit}",
                 "pwb_manifest": f"PWB manifest SHA-256: {stub_digest}",
                 "poc_manifest": f"POC manifest SHA-256: {'cd' * 32}",
                 "pwb_verdict": "PWB verdict: CONFIRM",
                 "poc_verdict": "POC verdict: CONFIRM"}
        lines.update(change)
        return [v for v in lines.values() if v is not None]

    refused("two-package head: a package with no head label",
            review=lambda c: two_head(c), expect="declares none")
    refused("two-package head: a label the head does not carry",
            review=lambda c: two_head(c), package=_dc.replace(pkg, head_label="CAP"),
            expect="carries no `CAP` lines")
    refused("two-package head: an unlabelled manifest line beside the labelled ones",
            review=lambda c: two_head(c, lines=head_lines(
                c, poc_verdict=f"Manifest SHA-256: {stub_digest}")),
            package=labelled, expect="unlabelled")
    refused("two-package head: an unlabelled verdict line beside the labelled ones",
            review=lambda c: two_head(c, lines=head_lines(c, poc_verdict="Verdict: CONFIRM")),
            package=labelled, expect="unlabelled")
    refused("two-package head: a label with a manifest line and no verdict line",
            review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=None)),
            package=labelled, expect="each label needs both")
    refused("two-package head: one label only",
            review=lambda c: two_head(c, lines=head_lines(
                c, poc_manifest=f"PWB manifest SHA-256: {stub_digest}",
                poc_verdict="PWB verdict: CONFIRM")),
            package=labelled, expect="carries 1 labels, not 2")
    refused("two-package head: a repeated label (untitled head)",
            review=lambda c: two_head(c, title=False, lines=head_lines(c)[:2]
                                      + [f"PWB manifest SHA-256: {stub_digest}"]
                                      + head_lines(c)[2:]),
            package=labelled, expect="repeats the lines of label(s) ['PWB']")
    refused("two-package head: a stray label with one line",
            review=lambda c: two_head(c, lines=head_lines(
                c, pwb_verdict=f"CAP manifest SHA-256: {'ef' * 32}")),
            package=labelled, expect="each label needs both")
    refused("two-package head: a near-miss verdict line",
            review=lambda c: two_head(c, lines=head_lines(c, pwb_verdict="PWB Verdict: CONFIRM")),
            package=labelled, expect="no labelled form")
    refused("two-package head: a near-miss digest line",
            review=lambda c: two_head(c, lines=head_lines(
                c, poc_manifest=f"POC manifest sha256: {'cd' * 32}")),
            package=labelled, expect="no labelled form")
    refused("two-package head: two reviewed-commit lines",
            review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=f"Reviewed commit: {c}")),
            package=labelled, expect="exactly one `Reviewed commit:`")
    refused("two-package head: this label's verdict REVISE",
            review=lambda c: two_head(c, lines=head_lines(c, pwb_verdict="PWB verdict: REVISE")),
            package=labelled, expect="not CONFIRM")
    refused("two-package head: the other label's digest is not this subject's",
            review=lambda c: two_head(c, lines=head_lines(
                c, pwb_manifest=f"PWB manifest SHA-256: {'cd' * 32}",
                poc_manifest=f"POC manifest SHA-256: {stub_digest}")),
            package=labelled, expect="head digest is not the sha256")
    refused("two-package head: a verdict line pushed past the six-line head",
            review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=None)
                                      + ["Reviewer: x", "POC verdict: CONFIRM"]),
            package=labelled, expect="each label needs both")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), two_head)
        results.append(("a single-package head still reads its four lines (no label needed)",
                        parse_head(stub_review(commit)) == (commit, "CONFIRM", stub_digest)))
    # A package signed under a Scope A extension names the direction.
    extended = _dc.replace(pkg, extension=DECISIONS / "EXTENSION.md")
    refused("an extension direction that is missing", package=extended,
            expect="missing Scope A extension direction")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t))
        (tmp / DECISIONS / "EXTENSION.md").write_text("direction\n")
        code, _ = run_record(tmp, extended)
        text = (tmp / record_rel(pkg, "1.0")).read_text()
        agg = (tmp / AGGREGATE_REL).read_text()
        ok = (code == 0 and "Scope A extension: `" + (DECISIONS / "EXTENSION.md").as_posix() in text
              and "extended by `" in agg and run_check(tmp, "1.0", extended) == 0)
        (tmp / DECISIONS / "EXTENSION.md").unlink()
        results.append(("an extension direction is named in both records; --check refuses "
                        "once it is gone", ok and run_check(tmp, "1.0", extended) == 1))
    real_pair = real_packages()
    results.append(("the real N9 pair bind by labels PWB and POC, and only the POC half "
                    "names the extension",
                    real_pair["pwb-anchor-resolution-amendment"].head_label == "PWB"
                    and real_pair["pwb-anchor-resolution-amendment"].extension is None
                    and real_pair["three-surface-poc-block-provenance-amendment"].head_label == "POC"
                    and real_pair["three-surface-poc-block-provenance-amendment"].extension
                    == POC_EXTENSION_REL))
    package_digest_fixtures(results, refused, run_record, run_check, pkg)
    refused("missing review raw", review_rel="docs/reviews/none-RAW.md", expect="missing review raw")
    refused("reviewed commit unknown to the repository",
            review=lambda c: stub_review("1" * 40), expect="not in this repository")
    revise_findings = "**Finding 1 — first** (revise) evidence\n"
    refused("a revise-severity finding under CONFIRM WITH EXCEPTIONS",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", revise_findings),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="non-note")
    refused("a blocking finding under CONFIRM WITH EXCEPTIONS",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                         "**Finding 1 — first** (blocking) evidence\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="non-note")
    refused("an ASCII-hyphen revise finding under CONFIRM WITH EXCEPTIONS",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                         "**Finding 1 - first** (revise) evidence\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="non-note")
    for qualified in ("(note, for the owner's view)", "(note, for the owner)",
                      "(note: reported for the owner, not resolved)"):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(pathlib.Path(t), lambda c, q=qualified: stub_review(
                c, "CONFIRM WITH EXCEPTIONS",
                f"**Finding 1 — first** {q} evidence\n\n**Finding 2 — second** (note) evidence\n"),
                stub_disposition())
            code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
            results.append((f"a qualified note {qualified} reads as a note and records",
                            code == 0 and run_check(tmp, "1.0") == 0))
    for qualified in ("(blocking, for the owner)", "(revise: before sign-off)", "(revise — owner)"):
        refused(f"a qualified non-note {qualified} stays non-note",
                review=lambda c, q=qualified: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                                          f"**Finding 1 — first** {q} evidence\n"),
                disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
                expect="non-note")
    for qualified in ("(note, editorial)", "(note: not resolved)",
                      "(note, for the owner\u2019s view)"):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(pathlib.Path(t), lambda c, q=qualified: stub_review(
                c, "CONFIRM WITH EXCEPTIONS",
                f"**Finding 1 — first** {q} evidence\n\n**Finding 2 — second** (note) evidence\n"),
                stub_disposition())
            code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
            results.append((f"an allowed qualifier {qualified} records", code == 0))
    for qualified in ("(note_blocking)", "(note, blocker)", "(note, revises the clause)",
                      "(note, REVISE)", "(note, Blocking)", "(note, non-blocking)",
                      "(note — for the owner)", "(note for the owner)",
                      "(note, for the owner, blocking)"):
        refused(f"a note qualifier outside the allow-list {qualified} is ambiguous",
                review=lambda c, q=qualified: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                                          f"**Finding 1 — first** {q} evidence\n"),
                disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
                expect="ambiguous")
    refused("a note whose qualifier names a stronger severity",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                         "**Finding 1 — first** (note, but revise-level) evidence\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="ambiguous")
    refused("a severity word run into another word",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                         "**Finding 1 — first** (notes) evidence\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="no (blocking|revise|note) severity")
    refused("a finding with no severity",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 — first** evidence\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="no (blocking|revise|note) severity")
    refused("CONFIRM WITH EXCEPTIONS with no countable finding",
            review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "No findings.\n"),
            disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
            expect="no countable finding")
    # R-364-2 F5: a finding in a form the classifier does not read, or a
    # blocking/revise tag it did not consume, refuses; so does a bare CONFIRM
    # over its own blocking finding. Each base below records once the
    # offending line is gone (the notes-only fixture above).
    one_note = "**Finding 1 — first** (note) evidence\n\n"
    for form in ("### Finding 2 - x (blocking)", "- **Finding 2 - x** (blocking)",
                 "**F2 - x** (blocking)", "### F2 — x", "1) Finding 2: x",
                 "Finding 2 reads as a note. [revise]", "Severity: blocking"):
        refused(f"an unread finding form {form!r}",
                review=lambda c, f=form: stub_review(c, "CONFIRM WITH EXCEPTIONS",
                                                     one_note + f + "\n"),
                disposition=stub_disposition(numbers=(1,)), disposition_rel=STUB_DISPOSITION,
                expect="form the classifier does not read")
    refused("a bare CONFIRM over its own blocking finding",
            review=lambda c: stub_review(c, "CONFIRM", "**Finding 1 — first** (blocking) evidence\n"),
            expect="contradicts its own findings")
    refused("a bare CONFIRM over a blocking finding in an unread form",
            review=lambda c: stub_review(c, "CONFIRM", "### F1 — first (revise)\n"),
            expect="form the classifier does not read")
    refused("a bare CONFIRM with no findings section",
            review=lambda c: stub_review(c).replace("## Findings", "## Notes"),
            expect="missing its configured raw findings heading")
    with tempfile.TemporaryDirectory() as t:
        prose = ("No finding is blocking or revise; it is not revise-level. Round-2 Finding 1\n"
                 "Finding 2) is cited, and F20 row was read. Not blocking.\n")
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: stub_review(
            c, "CONFIRM WITH EXCEPTIONS", NOTES + "\n" + prose), stub_disposition())
        code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
        results.append(("prose naming severities and cross-referencing findings is not a "
                        "finding form", code == 0))
    cwe = lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", NOTES)  # noqa: E731
    refused("CONFIRM WITH EXCEPTIONS without --disposition", review=cwe, expect="needs --disposition")
    refused("CONFIRM WITH EXCEPTIONS with a missing disposition file", review=cwe,
            disposition_rel="pkg/stub/ROUND-9-DISPOSITIONS.md", expect="missing disposition record")
    refused("disposition missing a finding", review=cwe, disposition=stub_disposition(numbers=(1,)),
            disposition_rel=STUB_DISPOSITION, expect="do not match")
    refused("disposition with an extra finding", review=cwe,
            disposition=stub_disposition(numbers=(1, 2, 3)), disposition_rel=STUB_DISPOSITION,
            expect="do not match")
    refused("disposition naming another raw", review=cwe,
            disposition=stub_disposition(review="docs/reviews/other-RAW.md"),
            disposition_rel=STUB_DISPOSITION, expect="does not name the reviewed raw")

    def edit_package(tmp, commit):
        (tmp / STUB_DIR / "manifest.txt").write_text("edited after the review\n")

    def add_package_file(tmp, commit):
        (tmp / STUB_DIR / "new.txt").write_text("new\n")

    def edit_also(tmp, commit):
        (tmp / STUB_ALSO / "proposal.md").write_text("edited after the review\n")

    def add_also_file(tmp, commit):
        (tmp / STUB_ALSO / "new.md").write_text("untracked\n")

    def add_also_sibling(tmp, commit):
        (tmp / STUB_ALSO / "ROUND-9-DISPOSITIONS.md").write_text("not a candidate record\n")

    def edit_subject(tmp, commit):
        (tmp / STUB_ALSO / "spec.md").write_text("edited after the review\n")

    refused("a file added to a declared further directory", mutate=add_also_file,
            expect="package bytes changed")
    refused("a sibling-named record inside a further directory is package bytes",
            mutate=add_also_sibling, expect="package bytes changed")
    refused("the reviewed subject edited after the review", mutate=edit_subject,
            expect="head digest is not the sha256")
    refused("a head digest that is not the subject's",
            review=lambda c: stub_review(c).replace(sha256_hex(STUB_SUBJECT_BYTES), "f" * 64),
            expect="head digest is not the sha256")
    refused("a raw that does not name the package",
            review=lambda c: stub_review(c).replace("stub-package", "other-package"),
            expect="does not name the package")
    aliased = dataclasses_replace(pkg, review_alias="build_stub.py")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: stub_review(c).replace(
            "stub-package", "the builder build_stub.py"))
        code, _ = run_record(tmp, aliased)
        results.append(("a raw naming the package only by its declared alias records", code == 0))
    refused("a raw naming neither the package nor its declared alias",
            review=lambda c: stub_review(c).replace("stub-package", "build_other.py"),
            package=aliased, expect="or `build_stub.py`")
    # R-364-2 F4: the key and the alias bind only as whole tokens outside a fence.
    for name, swap in (("only a longer name `<key>-v2`", "stub-package-v2"),
                       ("only a dotted extension `<key>.v2`", "stub-package.v2"),
                       ("only a prefixed name", "old-stub-package"),
                       ("the key only inside a fence", None)):
        refused(f"a raw naming {name}",
                review=lambda c, s=swap: (
                    stub_review(c).replace("stub-package", s) if s else
                    stub_review(c).replace("stub-package", "R") + "\n```\nstub-package\n```\n"),
                expect="does not name the package")
    refused("a raw naming the alias only as a longer name",
            review=lambda c: stub_review(c).replace("stub-package", "build_stub.py_old"),
            package=aliased, expect="or `build_stub.py`")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), lambda c: stub_review(c).replace(
            "stub-package", "candidates/stub-package/, the package."))
        code, _ = run_record(tmp)
        results.append(("a raw naming the key as a path segment records", code == 0))
    refused("the reviewed subject missing",
            mutate=lambda tmp, commit: (tmp / STUB_ALSO / "spec.md").unlink(),
            expect="reviewed subject " + (STUB_ALSO / "spec.md").as_posix() + " is missing")
    real = real_packages()["polaris-dossier-local-agent-mode"]
    results.append(("the real dossier package binds its builder's proposed spec as the subject",
                    real.subject is not None
                    and real.subject == _module("build_polaris_dossier_local_agent_mode").PROPOSED_SPEC))

    # Versioned entries, options and a computed subject (dossier v1.1).
    import contextlib
    import dataclasses
    import io
    packages = real_packages()
    results.append(("package_for selects a key@version entry and falls back to the key",
                    package_for(packages, "polaris-dossier-local-agent-mode", "1.1")
                    is packages["polaris-dossier-local-agent-mode@1.1"]
                    and package_for(packages, "polaris-dossier-local-agent-mode", "1.0")
                    is packages["polaris-dossier-local-agent-mode"]))
    real11 = packages["polaris-dossier-local-agent-mode@1.1"]
    v11 = _module("build_polaris_dossier_local_agent_mode_v1_1")
    results.append(("the real v1.1 entry shares v1.0's key and record stem, binds the computed "
                    "subject and offers n6",
                    real11.key == real.key and real11.record_stem == real.record_stem
                    and real11.subject == v11.SPEC and real11.subject_bytes is not None
                    and real11.options == tuple(v11.OPTIONS) and real11.apply_with is not None
                    and real11.applied_options is not None))
    real12 = packages["polaris-dossier-local-agent-mode@1.2"]
    v12 = _module("build_polaris_dossier_local_agent_mode_v1_2")
    results.append(("the real v1.2 entry shares v1.0's key and record stem, binds the computed "
                    "subject in its own candidate directory and offers no option",
                    package_for(packages, real.key, "1.2") is real12
                    and real12.key == real.key and real12.record_stem == real.record_stem
                    and real12.candidate == v12.CANDIDATE and real12.subject == v12.SPEC
                    and real12.subject_bytes is not None and real12.options == ()
                    and real12.apply_with is None and real12.applied_options is None))
    real13 = packages["polaris-dossier-local-agent-mode@1.3"]
    v13 = _module("build_polaris_dossier_local_agent_mode_v1_3")
    results.append(("the real v1.3 entry shares v1.0's key and record stem, binds the computed "
                    "subject in its own candidate directory and offers no option",
                    package_for(packages, real.key, "1.3") is real13
                    and real13.key == real.key and real13.record_stem == real.record_stem
                    and real13.candidate == v13.CANDIDATE and real13.subject == v13.SPEC
                    and real13.subject_bytes is not None and real13.options == ()
                    and real13.apply_with is None and real13.applied_options is None))
    # Polaris v1 specification deltas (v1.4..v1.7 and launch-consent v1.1..v1.2):
    # keep all descriptor/routing structural assertions; the pre-A-442 v10.apply
    # replay fixture is no longer runnable after Polaris v1 archival (tag
    # polaris-v1-final, AGENT-ADOPTIONS.md A-442).
    for ver, mod_name in (
        ("1.4", "build_polaris_dossier_local_agent_mode_v1_4"),
        ("1.5", "build_polaris_dossier_local_agent_mode_v1_5"),
        ("1.6", "build_polaris_dossier_local_agent_mode_v1_6"),
        ("1.7", "build_polaris_dossier_local_agent_mode_v1_7"),
    ):
        real_v = packages[f"polaris-dossier-local-agent-mode@{ver}"]
        mod_v = _module(mod_name)
        results.append((
            f"the real v{ver} entry extends the existing no-option spec-binding route",
            package_for(packages, real.key, ver) is real_v
            and real_v.key == real.key and real_v.record_stem == real.record_stem
            and real_v.candidate == mod_v.CANDIDATE and real_v.subject == mod_v.SPEC
            and real_v.subject_bytes is not None and real_v.options == ()
            and real_v.apply_with is None and real_v.applied_options is None,
        ))
    real_lc = packages["polaris-dossier-launch-consent"]
    for ver, mod_name in (
        ("1.1", "build_polaris_dossier_launch_consent_v1_1"),
        ("1.2", "build_polaris_dossier_launch_consent_v1_2"),
    ):
        real_lcv = packages[f"polaris-dossier-launch-consent@{ver}"]
        mod_lcv = _module(mod_name)
        results.append((
            f"the real launch-consent v{ver} entry shares v1.0's key and record stem, "
            "binds the computed subject in its own candidate directory and offers no option",
            package_for(packages, real_lc.key, ver) is real_lcv
            and package_for(packages, real_lc.key, "1.0") is real_lc
            and real_lcv.key == real_lc.key and real_lcv.record_stem == real_lc.record_stem
            and real_lcv.candidate == mod_lcv.CANDIDATE and real_lcv.subject == mod_lcv.SPEC
            and real_lcv.subject_bytes is not None and real_lcv.options == ()
            and real_lcv.apply_with is None and real_lcv.applied_options is None,
        ))
    taken: list[frozenset[str]] = []

    def apply_with(root, options):
        taken.append(options)
        (root / "applied.txt").write_text(f"applied {sorted(options)}\n")
        return 0

    def applied_options(root):
        text = (root / "applied.txt").read_text()
        return frozenset(["n6"]) if "n6" in text else frozenset()

    optioned = dataclasses.replace(pkg, options=("n6",), apply_with=apply_with,
                                   applied_options=applied_options)

    def run(package, tmp, *, options=frozenset(), version="1.0"):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = record(tmp, package, version, args["date"], args["quote"], STUB_REVIEW,
                          None, options)
        return code, out.getvalue()

    def checked(package, tmp, version="1.0"):
        with contextlib.redirect_stdout(io.StringIO()):
            return check(tmp, package, version)

    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, _ = run(optioned, tmp, options=frozenset({"n6"}))
        rec = tmp / record_rel(optioned, "1.0")
        results.append(("an option taken is applied and named in the record",
                        code == 0 and taken[-1] == frozenset({"n6"})
                        and "\nOptions: n6\n" in rec.read_text()
                        and checked(optioned, tmp) == 0))
        rec.write_text(rec.read_text().replace("Options: n6", "Options: none"))
        results.append(("an edited options line fails --check", checked(optioned, tmp) == 1))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, _ = run(optioned, tmp)
        results.append(("no option taken: the record says none",
                        code == 0 and taken[-1] == frozenset()
                        and "\nOptions: none\n" in (tmp / record_rel(optioned, "1.0")).read_text()))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, out = run(optioned, tmp, options=frozenset({"n7"}))
        results.append(("refused: an option the package does not offer",
                        code == 1 and "not this package's" in out and not (tmp / "applied.txt").exists()))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, out = run(pkg, tmp, options=frozenset({"n6"}))
        results.append(("refused: an option for a package that offers none",
                        code == 1 and "offers none" in out))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, _ = run(pkg, tmp)
        results.append(("a package without options writes no options line",
                        code == 0 and "Options:" not in (tmp / record_rel(pkg, "1.0")).read_text()))
        results.append(("a package without a record note writes no consequences section",
                        "Consequences recorded" not in (tmp / record_rel(pkg, "1.0")).read_text()))
    noted = dataclasses.replace(pkg, record_note="Signing re-stales the stub pins.\n")
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, _ = run(noted, tmp)
        rec = tmp / record_rel(noted, "1.0")
        ok = (code == 0 and "## Consequences recorded with the sign-off\n\nSigning re-stales the "
              "stub pins.\n" in rec.read_text() and checked(noted, tmp) == 0)
        rec.write_text(rec.read_text().replace("re-stales the stub pins", "leaves the pins"))
        results.append(("a record note is rendered, and an edit to it fails --check",
                        ok and checked(noted, tmp) == 1))
    # The subject file holds other bytes than the reviewed ones (the installed
    # predecessor); only the computed bytes match the review head.
    on_disk = dataclasses.replace(pkg, subject=STUB_DIR / "manifest.txt")
    computed = dataclasses.replace(on_disk, subject_bytes=lambda root: STUB_SUBJECT_BYTES)
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, _ = run(computed, tmp)
        results.append(("a computed subject equal to the reviewed bytes records", code == 0))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(pathlib.Path(t))
        code, out = run(on_disk, tmp)
        results.append(("refused: the same subject hashed from disk, not computed",
                        code == 1 and "head digest is not the sha256" in out))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t))
        wrong = dataclasses.replace(pkg, subject_bytes=lambda root: b"other bytes\n")
        code, out = run(wrong, tmp)
        results.append(("refused: a computed subject that is not the reviewed bytes",
                        code == 1 and "head digest is not the sha256" in out
                        and not (tmp / "applied.txt").exists()))

    refused("package edited after the review", mutate=edit_package, expect="package bytes changed")
    refused("a declared further directory edited after the review", mutate=edit_also,
            expect="package bytes changed")
    refused("a package file added after the review", mutate=add_package_file,
            expect="package bytes changed")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), package_files={"BROKEN": "x\n"})
        code, out = run_record(tmp)
        results.append(("refused: builder check failing, before anything is applied",
                        code == 1 and "does not verify" in out
                        and not (tmp / "applied.txt").exists()))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t), None, stub_disposition())
        (tmp / STUB_DISPOSITION).write_text(stub_disposition() + "edited note\n")
        code, _ = run_record(tmp)
        results.append(("an edited sibling disposition record is not package bytes", code == 0))

    with tempfile.TemporaryDirectory() as t:
        tmp = pathlib.Path(t)
        entry = pathlib.Path("declarations/ENTRY.json")
        (tmp / "declarations").mkdir()
        entry_bytes = b'{"entry": 1}\n'
        (tmp / entry).write_bytes(entry_bytes)
        base = stub_package()
        reg = Package(base.key, base.title, "registry entry", base.candidate, base.record_stem,
                      base.check, base.apply, base.applied, installed=entry)
        args = ("1.0", "2026-10-06", "Extend Scope A to this entry and sign v1.0", "r.md", "c" * 40, "CONFIRM", None)
        at = dict(root=tmp, instant="2026-10-06T09:30:00Z")
        first = render_record(reg, *args, **at)
        results.append(("a registry-entry record names the installed entry and its SHA-256",
                        "Installed entry SHA-256: " + sha256_hex(entry_bytes) in first
                        and "approves no registry or policy byte" not in first))
        results.append(("a registry-entry record carries RFC3-16(b) items 4, 6, 8 and 9",
                        all(line in first for line in (
                            "Recorded at (UTC): 2026-10-06T09:30:00Z",
                            "Act type: `adopt-registry-entry`",
                            "Supersession / revocation:",
                            "A1 audit-record identity (RFC3-16(b) item 9): **explicitly absent**"))))
        (tmp / entry).write_bytes(b'{"entry": 2}\n')
        results.append(("an edit to the installed entry changes its record's regeneration",
                        render_record(reg, *args, **at) != first))
        plain = render_record(base, *args, **at)
        results.append(("a package without an installed entry renders no entry lines",
                        "Installed entry" not in plain and "approves no registry or policy byte" in plain
                        and "Scope A extension" not in plain))
        results.append(("a registry-entry record names the Scope A extension",
                        'Scope A extension: the owner\'s selection quoted above names it ("Extend Scope A")' in first))
        reg_block = render_aggregate(reg, "1.0", "2026-10-06", "r.md", "CONFIRM", None)
        results.append(("the aggregate block of a registry entry says it is one of the acts a read "
                        "needs, and no longer that it widens no read",
                        "one of the separate acts a read needs" in reg_block and "widens no consent, read" not in reg_block
                        and "widens no consent, read" in render_aggregate(base, "1.0", "2026-10-06", "r.md", "CONFIRM", None)))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(pathlib.Path(t))
        entry = pathlib.Path("declarations/ENTRY.json")
        base = stub_package()

        def install(root):
            (root / entry).parent.mkdir(parents=True, exist_ok=True)
            (root / entry).write_text('{"entry": 1}\n')
            return 0
        reg = Package(base.key, base.title, "registry entry", base.candidate, base.record_stem,
                      base.check, install, lambda root: (root / entry).is_file(),
                      also=base.also, subject=base.subject, installed=entry)
        import io
        import contextlib
        with contextlib.redirect_stdout(io.StringIO()):
            no_extension = record(tmp, reg, "1.0", "2026-10-02", "Sign it", STUB_REVIEW, None,
                                  instant="2026-10-02T09:30:00Z")
            off_date = record(tmp, reg, "1.0", "2026-10-02", "Extend Scope A and sign it", STUB_REVIEW, None,
                              instant="2026-10-03T00:00:00Z")
            wrote = record(tmp, reg, "1.0", "2026-10-02", "Extend Scope A and sign it", STUB_REVIEW, None,
                           instant="2026-10-02T09:30:00Z")
            checked = check(tmp, reg, "1.0")
            rec = tmp / record_rel(reg, "1.0")
            signed = rec.read_text(encoding="utf-8")
            rec.write_text(signed.replace("Owner selection: Extend Scope A and sign it",
                                          "Owner selection: Sign it"), encoding="utf-8")
            requoted = check(tmp, reg, "1.0")
            rec.write_text(signed, encoding="utf-8")
            (tmp / entry).write_text('{"entry": 2}\n')
            drifted = check(tmp, reg, "1.0")
        results.append(("a registry-entry sign-off refuses a quote not naming the Scope A extension "
                        "and an instant off its date, then records and checks, and an edit to the "
                        "installed entry fails its check",
                        no_extension == 1 and off_date == 1 and wrote == 0 and checked == 0 and drifted == 1))
        results.append(("--check refuses a registry-entry record whose quote no longer names the "
                        "Scope A extension", requoted == 1))
        # A later version replaces the entry at the same path: v1.0's record
        # still regenerates (its own SHA-256), and v1.1's binds the new bytes.
        (tmp / entry).write_text('{"entry": 1}\n')

        def install2(root):
            (root / entry).write_text('{"entry": 2}\n')
            return 0
        reg = dataclasses_replace(reg, replaced_bytes=lambda root: b'{"entry": 1}\n')
        reg2 = dataclasses_replace(reg, apply=install2,
                                   applied=lambda root: (root / entry).read_text() == '{"entry": 2}\n',
                                   record_scope="SCOPE-V11", record_supersession="SUPERSEDES-V10",
                                   record_does_not="DOES-NOT-V11\n", record_aggregate_scope="AGG-V11")
        with contextlib.redirect_stdout(io.StringIO()):
            wrote2 = record(tmp, reg2, "1.1", "2026-10-03", "Extend Scope A and sign v1.1", STUB_REVIEW,
                            None, instant="2026-10-03T09:30:00Z")
            old_ok = check(tmp, reg, "1.0")
            new_ok = check(tmp, reg2, "1.1")
            kept = (tmp / record_rel(reg, "1.0")).read_text(encoding="utf-8")
            v11_text = (tmp / record_rel(reg2, "1.1")).read_text(encoding="utf-8")
            v11_block = render_aggregate(reg2, "1.1", "2026-10-03", STUB_REVIEW, "CONFIRM", None)
            # Round-1 Finding 3, probe B: a forged SHA-256 line in the replaced
            # record, regenerated consistently, must fail.
            rec10 = tmp / record_rel(reg, "1.0")
            rec10.write_text(kept.replace(sha256_hex(b'{"entry": 1}\n'), "0" * 64), encoding="utf-8")
            forged = check(tmp, reg, "1.0")
            rec10.write_text(kept, encoding="utf-8")
            unheld = check(tmp, dataclasses_replace(reg, replaced_bytes=None), "1.0")
            (tmp / entry).write_text('{"entry": 3}\n')
            new_drift = check(tmp, reg2, "1.1")
        results.append(("a registry entry replaced by a recorded later version keeps its earlier "
                        "record checkable by that record's own SHA-256, and the later record binds "
                        "the installed bytes",
                        wrote2 == 0 and old_ok == 0 and new_ok == 0 and new_drift == 1
                        and "Installed entry SHA-256: " + sha256_hex(b'{"entry": 1}\n') in kept))
        results.append(("a replaced version's record with a forged SHA-256 line fails --check, held to "
                        "the later version's base bytes; one naming no such bytes fails closed",
                        forged == 1 and unheld == 1))
        results.append(("a version's own scope, supersession and does-not text replace the fixed lines "
                        "in its record and aggregate, and the fixed lines stay for a version naming none",
                        "Scope: SCOPE-V11\n" in v11_text and "Supersession / revocation: SUPERSEDES-V10\n" in v11_text
                        and "DOES-NOT-V11\n" in v11_text and "nothing wider" not in v11_text
                        and "supersedes nothing" not in v11_text and "widens no egress, write" not in v11_text
                        and "AGG-V11" in v11_block and "widens no write, egress" not in v11_block
                        and "nothing wider" in kept and "supersedes nothing" in kept
                        and "widens no egress, write or execution" in kept))
    real_reg = real_packages()["public-git-source-acquisition-local-agent"]
    results.append(("the real registry package installs its builder's entry and binds the sitting manifest",
                    real_reg.installed == _module("build_public_git_source_acquisition_local_agent").INSTALLED
                    and real_reg.subject == _module(
                        "build_public_git_source_acquisition_local_agent").SITTING_MANIFEST))
    all_real = real_packages()
    real_reg11 = all_real["public-git-source-acquisition-local-agent@1.1"]
    gs11 = _module("build_public_git_source_acquisition_local_agent_v1_1")
    with tempfile.TemporaryDirectory() as temporary:
        import contextlib
        import io
        fixture_root = gs11._fixture(pathlib.Path(temporary))
        try:
            routed = real_reg11.check(fixture_root) == [] and not real_reg11.applied(fixture_root)
            with contextlib.redirect_stdout(io.StringIO()):
                routed = routed and real_reg11.apply(fixture_root) == 0
            routed = (routed and real_reg11.applied(fixture_root)
                      and (fixture_root / gs11.INSTALLED).read_bytes()
                      == (fixture_root / gs11.PROPOSED).read_bytes())
        except (ValueError, gs11.Refusal):
            routed = False
    results.append(("the real registry entry v1.1 shares v1.0's key, record stem and installed path, "
                    "binds its proposed entry in its own candidate directory and routes to its builder",
                    package_for(all_real, real_reg.key, "1.1") is real_reg11
                    and package_for(all_real, real_reg.key, "1.0") is all_real[real_reg.key]
                    and real_reg11.key == real_reg.key and real_reg11.record_stem == real_reg.record_stem
                    and real_reg11.installed == real_reg.installed == gs11.INSTALLED
                    and real_reg11.candidate == gs11.CANDIDATE and real_reg11.subject == gs11.PROPOSED
                    and real_reg11.subject_bytes is None and real_reg11.options == ()
                    and routed))
    results.append(("the real registry entry v1.1 carries its own scope, supersession and does-not text, "
                    "and v1.0 holds a replaced record to v1.1's base bytes while v1.0 renders the fixed text",
                    # Round-2 Finding 4: the four texts the signed record will
                    # carry, pinned in full as literals, so that no edit to them
                    # passes unseen; the review brief names them as reviewed bytes.
                    real_reg11.record_scope == (
                        "the entry's own subject, read authority, fetch, tags and state-directory\n"
                        "writes, which for a copy-class run admit the one local copy its fetch\n"
                        "declaration names; nothing wider")
                    and real_reg11.record_supersession == (
                        "supersedes version 1.0 of this entry, whose record\n"
                        "(PUBLIC-GIT-SOURCE-ACQUISITION-LOCAL-AGENT-SIGNOFF-v1.0.md) stays the record of\n"
                        "that version and its bytes; revoked only by a later exact owner act naming it")
                    and real_reg11.record_does_not == (
                        "It approves the registry entry named above at exactly the SHA-256 above and\n"
                        "no other byte: a later edit at that path is unsigned. It is one of the\n"
                        "separate acts a read needs; it gives no observation consent, adopts no\n"
                        "classification or screening policy, widens no network egress and no write to\n"
                        "an observed or external system, and authorizes no implementation. Against\n"
                        "version 1.0 it widens, in a copy-class run alone, local execution and a local\n"
                        "write: the Git processes the entry's fetch declaration names and the copy's\n"
                        "directory its stateDirectoryWrites declaration names; and in that run it reads\n"
                        "that copy in place of the operator's clone. For every launch-consented run it\n"
                        "closes in words the reads Syzygy makes of the operator's clone. Every exclusion\n"
                        "of the acts in force stands.\n")
                    and real_reg11.record_aggregate_scope == (
                        "This sign-off approves the registry entry its dedicated record names, at the\n"
                        "SHA-256 recorded there, under the Scope A extension the owner's selection\n"
                        "names, and supersedes version 1.0. That is one of the separate acts a read\n"
                        "needs. It gives no observation consent and widens no network egress; against\n"
                        "version 1.0 it widens, in a copy-class run alone, local execution and a local\n"
                        "write, and reads that copy in place of the operator's clone, as its record\n"
                        "says. It authorizes no implementation, and a later version of the package is\n"
                        "signed separately.")
                    and real_reg.record_scope is None and real_reg.record_supersession is None
                    and real_reg.record_does_not is None and real_reg.record_aggregate_scope is None
                    and real_reg.replaced_bytes is not None
                    and real_reg.replaced_bytes(ROOT) == (ROOT / gs11.BASE).read_bytes()))

    # A declared prior-round recap closes the findings section (P-108's
    # round-2 raw): read before it, and fail closed on anything inside it.
    opener = "**Round-1 findings, closed or not**"
    recap_raw = ("## Findings\n\n**Finding 10 — a note** (note)\nbody\n\n" + opener + "\n\n"
                 "1. *old one* — **closed.**\n2. *old two* — **closed.**\n")

    def recap_result(text, end):
        try:
            return review_findings(text, end)
        except ValueError as exc:
            return str(exc)
    results.append(("recap: undeclared, the recap's numbered list is read as findings and refuses",
                    "carry no (blocking|revise|note) severity" in str(recap_result(recap_raw, None))))
    results.append(("recap: declared, only the findings before it are read",
                    recap_result(recap_raw, opener) == {10: "note"}))
    results.append(("recap: a declared opener absent from the section refuses",
                    "opens 0 lines" in str(recap_result(recap_raw.replace(opener, "Recap"), opener))))
    results.append(("recap: a declared opener on two lines refuses",
                    "opens 2 lines" in str(recap_result(recap_raw + opener + "\n", opener))))
    results.append(("recap: a finding inside the recap refuses",
                    "recap carries a finding" in str(recap_result(
                        recap_raw + "**Finding 11 — hidden** (note)\n", opener))))
    results.append(("recap: a revise tag inside the recap refuses",
                    "recap carries a finding" in str(recap_result(
                        recap_raw + "3. *old three* (revise) still open\n", opener))))
    results.append(("the real P-108 entry declares its raw's recap opener",
                    real_packages()["three-surface-poc-vocabulary-epistemic-amendment"].findings_end
                    == "**Round-1 findings, closed or not, at the reviewed bytes**"))

    failing = 0
    for name, ok in results:
        failing += 0 if ok else 1
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    print(f"{len(results)} fixtures, {failing} failing")
    return 0 if failing == 0 else 1





def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--record", metavar="PACKAGE")
    mode.add_argument("--check", metavar="PACKAGE")
    mode.add_argument("--selftest", action="store_true")
    parser.add_argument("--version")
    parser.add_argument("--date")
    parser.add_argument("--review", help="the retained raw review, repo-relative")
    parser.add_argument("--disposition", help="the record beside the package (notes-only)")
    parser.add_argument("--owner-selection-quote", dest="quote")
    parser.add_argument(
        "--instant",
        help="UTC YYYY-MM-DDTHH:MM:SSZ on --date (default now); "
        "recorded only for a package that installs a registry entry",
    )
    parser.add_argument(
        "--option", action="append", default=[],
        help="an option the owner took (repeatable; the package declares them)",
    )
    args = parser.parse_args(argv)
    if args.selftest:
        return selftest()
    packages = real_packages()
    key = args.record or args.check
    if key not in packages:
        print(f"unknown package {key!r}; covered: {sorted(k for k in packages if '@' not in k)}")
        return 2
    if not args.version:
        parser.error("--version is required")
    pkg = package_for(packages, key, args.version)
    if args.check:
        return check(ROOT, pkg, args.version)
    for needed in ("date", "review", "quote"):
        if not getattr(args, needed):
            flag = "--owner-selection-quote" if needed == "quote" else f"--{needed}"
            parser.error(f"{flag} is required with --record")
    return record(
        ROOT, pkg, args.version, args.date, args.quote,
        args.review, args.disposition, frozenset(args.option), instant=args.instant,
    )


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
