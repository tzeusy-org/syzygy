"""Unittest suite for ``scripts/record_versioned_signoff.py`` (181 fixtures)."""

from __future__ import annotations

import contextlib
import dataclasses
import io
from pathlib import Path
import sys
import tempfile
import unittest

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import (  # noqa: E402
    ensure_scripts_on_path,
    git_commit_all,
    init_temp_git_repo,
    make_fixture_suite,
)

ensure_scripts_on_path()

import record_versioned_signoff as rvs  # noqa: E402
from syzygy_gov.digest import sha256_hex  # noqa: E402
from syzygy_gov.gitio import run_git  # noqa: E402

STUB_REVIEW = "docs/reviews/R-STUB-RAW.md"
STUB_DISPOSITION = "pkg/stub/ROUND-1-DISPOSITIONS.md"
STUB_DIR = Path("pkg/stub")
STUB_ALSO = Path("spec/stub")
STUB_SUBJECT_BYTES = b"specification bytes\n"
NOTES = (
    "**Finding 1 \u2014 first** (note) evidence\n\n"
    "**Finding 2 \u2014 second** (note) evidence\n"
)
STUB_ROUND1 = "ROUND-1-DISPOSITIONS.md"
STUB_ROUND1_BYTES = b"an earlier round's dispositions, reviewed\n"


def stub_package() -> rvs.Package:
    def check_fn(root: Path) -> list[str]:
        return ["stub builder failure"] if (root / STUB_DIR / "BROKEN").exists() else []

    def apply_fn(root: Path) -> int:
        (root / "applied.txt").write_text("applied\n", encoding="utf-8")
        return 0

    return rvs.Package(
        "stub-package",
        "Stub package",
        "behavior amendment",
        STUB_DIR,
        "STUB",
        check_fn,
        apply_fn,
        lambda root: (root / "applied.txt").exists(),
        also=(STUB_ALSO,),
        subject=STUB_ALSO / "spec.md",
    )


def stub_review(
    commit: str,
    verdict: str = "CONFIRM",
    findings: str = "No findings.",
    extra_head: str = "",
) -> str:
    return (
        f"# Review \u2014 stub-package\nReviewed commit: {commit}\n"
        f"Manifest SHA-256: {sha256_hex(STUB_SUBJECT_BYTES)}\nVerdict: {verdict}\n{extra_head}\n"
        f"## Findings\n\n{findings}\n"
    )


def stub_disposition(review: str = STUB_REVIEW, numbers=(1, 2)) -> str:
    body = "".join(f"### {n} \u2014 note\n\nLeft.\n\n" for n in numbers)
    return f"Reviewed record: {review}\n\n{body}"


def make_fixture(
    tmp: Path,
    review_text=None,
    disposition_text=None,
    aggregate: str = "# Record\n",
    package_files: dict | None = None,
) -> tuple[Path, str]:
    init_temp_git_repo(tmp, name="t", email="t@t")
    run_git(tmp, "config", "gc.auto", "0", check=True)
    run_git(tmp, "config", "maintenance.auto", "false", check=True)
    (tmp / STUB_DIR).mkdir(parents=True)
    (tmp / STUB_DIR / "manifest.txt").write_text("package bytes\n", encoding="utf-8")
    (tmp / STUB_ALSO).mkdir(parents=True)
    (tmp / STUB_ALSO / "spec.md").write_bytes(STUB_SUBJECT_BYTES)
    (tmp / STUB_ALSO / "proposal.md").write_text("proposal bytes\n", encoding="utf-8")
    for name, body in (package_files or {}).items():
        (tmp / STUB_DIR / name).write_text(body, encoding="utf-8")
    (tmp / rvs.AGGREGATE_REL).parent.mkdir(parents=True)
    (tmp / rvs.AGGREGATE_REL).write_text(aggregate, encoding="utf-8")
    commit = git_commit_all(tmp, "package", name="t", email="t@t")
    (tmp / "docs/reviews").mkdir(parents=True)
    (tmp / STUB_REVIEW).write_text(
        review_text(commit) if callable(review_text) else (review_text or stub_review(commit)),
        encoding="utf-8",
    )
    if disposition_text is not None:
        (tmp / STUB_DISPOSITION).write_text(disposition_text, encoding="utf-8")
    git_commit_all(tmp, "review", name="t", email="t@t")
    return tmp, commit


def stub_dir_digest(files: dict[str, bytes]) -> str:
    """The brief's directory digest over ``files`` (names under STUB_DIR)."""
    rows = sorted((f"{STUB_DIR.as_posix()}/{name}", body) for name, body in files.items())
    rows.sort(key=lambda row: row[0].encode("utf-8"))
    return sha256_hex("".join(f"{sha256_hex(body)}  {rel}\n" for rel, body in rows).encode())


def _package_digest_fixtures(results, refused, run_record, run_check, pkg) -> None:
    """Fixtures for a manifest-less package bound by a `Package digest:` head."""
    del refused
    reviewed = {"manifest.txt": b"package bytes\n", STUB_ROUND1: STUB_ROUND1_BYTES}
    good = stub_dir_digest(reviewed)

    def head(commit, digest_lines=None, verdict="CONFIRM", findings="No findings."):
        lines = digest_lines if digest_lines is not None else [f"Package digest: {good}"]
        return (
            "# Review \u2014 stub-package (directory digest)\n"
            f"Reviewed commit: {commit}\n" + "".join(f"{x}\n" for x in lines)
            + f"Verdict: {verdict}\n\n## Findings\n\n{findings}\n"
        )

    def applied(root):
        rec = root / rvs.record_rel(pkg, "1.0")
        if rec.is_file():
            return rvs._rows_hash_tree(root, rvs.record_rel(pkg, "1.0"))
        return (root / "applied.txt").exists()

    nomanifest = dataclasses.replace(
        pkg,
        subject=None,
        package_digest=True,
        applied=applied,
        applied_subjects=(Path("applied.txt"),),
    )

    def fixture(t, review, extra=None, mutate=None):
        tmp, commit = make_fixture(
            Path(t), review, package_files={STUB_ROUND1: STUB_ROUND1_BYTES.decode()}
        )
        for name, body in (extra or {}).items():
            (tmp / STUB_DIR / name).write_text(body, encoding="utf-8")
        if mutate:
            mutate(tmp)
        return tmp, commit

    def attempt(name, review, *, package=nomanifest, extra=None, mutate=None, expect=None):
        with tempfile.TemporaryDirectory() as t:
            tmp, _commit = fixture(t, review, extra, mutate)
            code, out = run_record(tmp, package)
            clean = not (tmp / "applied.txt").exists() and not (tmp / rvs.record_rel(pkg, "1.0")).exists()
            results.append((
                f"refused: {name}",
                code == 1 and clean and (expect is None or expect in out),
            ))

    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = fixture(t, head, extra={"ROUND-2-DISPOSITIONS.md": "added after the review\n"})
        code, _out = run_record(tmp, nomanifest)
        rec = tmp / rvs.record_rel(pkg, "1.0")
        text = rec.read_text(encoding="utf-8") if rec.exists() else ""
        row = f"{sha256_hex(b'applied' + bytes([10]))}  applied.txt\n"
        results.append((
            "a `Package digest:` head binds a manifest-less package over the reviewed "
            "file set (a sibling record added since left out), records its applied "
            "rows, and checks",
            code == 0 and "## Applied subjects" in text and row in text
            and run_check(tmp, "1.0", nomanifest) == 0,
        ))
        (tmp / "other.txt").write_text("applied\n", encoding="utf-8")
        rec.write_text(text.replace(row, row.replace("applied.txt", "other.txt")), encoding="utf-8")
        results.append((
            "--check fails when the record's applied rows name other subjects",
            run_check(tmp, "1.0", nomanifest) == 1,
        ))
        rec.write_text(text, encoding="utf-8")
        (tmp / "applied.txt").write_text("drifted\n", encoding="utf-8")
        results.append((
            "--check fails when the tree no longer hashes to the recorded rows",
            run_check(tmp, "1.0", nomanifest) == 1,
        ))

    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = fixture(
            t,
            lambda c: head(c, verdict="CONFIRM WITH EXCEPTIONS", findings=NOTES),
            extra=None,
        )
        later = (STUB_DIR / "ROUND-3-DISPOSITIONS.md").as_posix()
        (tmp / later).write_text(stub_disposition(), encoding="utf-8")
        code, _ = run_record(tmp, nomanifest, disposition_rel=later)
        results.append((
            "a notes-only `Package digest:` head records with a disposition added after the review",
            code == 0 and run_check(tmp, "1.0", nomanifest) == 0,
        ))

    results.append((
        "parse_head reads a `Package digest:` head as the package form",
        rvs.parse_head_form(head("c" * 40))[2:] == (good, "package"),
    ))
    attempt(
        "a head carrying both a manifest and a package digest line",
        lambda c: head(c, [f"Manifest SHA-256: {good}", f"Package digest: {good}"]),
        expect="carries both",
    )
    attempt(
        "a head carrying two package digest lines",
        lambda c: head(c, [f"Package digest: {good}", f"Package digest: {good}"]),
        expect="exactly one `Package digest:`",
    )
    attempt(
        "a manifest-less package offered a manifest head",
        lambda c: head(c, [f"Manifest SHA-256: {good}"]),
        expect="binds only by a `Package digest:`",
    )
    attempt(
        "a manifest package offered a package digest head",
        head,
        package=pkg,
        expect="binds only a package that declares",
    )
    attempt(
        "a package digest that is not the reviewed set's",
        lambda c: head(c, [f"Package digest: {'f' * 64}"]),
        expect="not the directory digest",
    )
    attempt(
        "a reviewed sibling record edited after the review",
        head,
        mutate=lambda tmp: (tmp / STUB_DIR / STUB_ROUND1).write_text("edited\n", encoding="utf-8"),
        expect="not the directory digest",
    )
    attempt(
        "a reviewed sibling record removed after the review",
        head,
        mutate=lambda tmp: (tmp / STUB_DIR / STUB_ROUND1).unlink(),
        expect="missing or not a regular file",
    )
    attempt(
        "a digest over the whole directory, sibling record added since included",
        lambda c: head(
            c,
            [
                "Package digest: "
                + stub_dir_digest({**reviewed, "ROUND-2-DISPOSITIONS.md": b"added after the review\n"})
            ],
        ),
        extra={"ROUND-2-DISPOSITIONS.md": "added after the review\n"},
        expect="not the directory digest",
    )
    with tempfile.TemporaryDirectory() as t:
        odd = {"a\\b.txt": b"escaped by sha256sum\n"}
        tmp, _commit = make_fixture(
            Path(t),
            lambda c: head(c, [f"Package digest: {stub_dir_digest({**reviewed, **odd})}"]),
            package_files={STUB_ROUND1: STUB_ROUND1_BYTES.decode(), "a\\b.txt": odd["a\\b.txt"].decode()},
        )
        code, out = run_record(tmp, nomanifest)
        results.append((
            "refused: a reviewed path sha256sum would escape is ambiguous",
            code == 1 and "would be escaped" in out and not (tmp / "applied.txt").exists(),
        ))
    attempt(
        "a near-miss package digest line",
        lambda c: head(c, [f"Package Digest: {good}"]),
        expect="exactly one `Manifest SHA-256:`",
    )
    labelled = dataclasses.replace(pkg, head_label="PWB")
    stub_digest = sha256_hex(STUB_SUBJECT_BYTES)
    attempt(
        "a package digest line inside a two-package head",
        lambda c: (
            f"# R\nReviewed commit: {c}\nPWB manifest SHA-256: {stub_digest}\n"
            f"POC manifest SHA-256: {'cd' * 32}\nPWB verdict: CONFIRM\n"
            f"Package digest: {good}\nPOC verdict: CONFIRM\n\nstub-package\n"
        ),
        package=labelled,
        expect="no labelled form",
    )

    def generate(text):
        return f"declaration of {sha256_hex(text.encode())}\n", []

    old, new = "old\n", "new\n"
    spec, gov = Path("a/spec.md"), Path("a/gov.md")

    def patch(rel, before, after):
        return f"--- a/{rel.as_posix()}\n+++ b/{rel.as_posix()}\n@@ -1 +1 @@\n-{before}+{after}"

    def bare(spec_patch=None, gov_after=None, extra_patch=None):
        t = tempfile.TemporaryDirectory()
        root = Path(t.name)
        (root / "a").mkdir()
        (root / spec).write_text(old, encoding="utf-8")
        (root / gov).write_text(generate(old)[0], encoding="utf-8")
        (root / "p").mkdir()
        (root / "p/spec.md.patch").write_text(spec_patch or patch(spec, old, new), encoding="utf-8")
        (root / "p/gov.md.patch").write_text(
            patch(gov, generate(old)[0], gov_after or generate(new)[0]), encoding="utf-8"
        )
        if extra_patch:
            (root / "p/z.patch").write_text(extra_patch, encoding="utf-8")
        return t, root

    def findings_of(root):
        return rvs.patch_package_findings(root, Path("p"), (gov, spec), spec, gov, generate)

    t, root = bare()
    with t:
        ok = findings_of(root) == []
        with contextlib.redirect_stdout(io.StringIO()):
            applied_code = rvs.patch_package_apply(root, Path("p"), findings_of)
        rec = Path("rec.md")
        before_record = rvs.patch_package_applied(root, Path("p"), rec)
        (root / rec).write_text(f"{sha256_hex(new.encode())}  {spec.as_posix()}\n", encoding="utf-8")
        after_record = rvs.patch_package_applied(root, Path("p"), rec)
        (root / gov).write_text("a later sign-off's bytes\n", encoding="utf-8")
        after_record = after_record and rvs.patch_package_applied(root, Path("p"), rec)
        (root / spec).write_text("drifted\n", encoding="utf-8")
        drifted = rvs.patch_package_applied(root, Path("p"), rec)
        results.append((
            "bare patches: check passes, apply writes, applied reads reversal "
            "before the record and its rows after",
            ok and applied_code == 0 and (root / spec).exists()
            and before_record and after_record and not drifted,
        ))
    for name, kwargs, expect in (
        ("a patch that does not apply", {"spec_patch": patch(spec, "other\n", new)}, "does not apply"),
        (
            "a declaration the generator does not reproduce",
            {"gov_after": "declaration of something else\n"},
            "differs from its regeneration",
        ),
        (
            "a patch targeting no subject",
            {"extra_patch": patch(Path("b/x.md"), old, new)},
            "not exactly one subject",
        ),
    ):
        t, root = bare(**kwargs)
        with t:
            found = findings_of(root)
            with contextlib.redirect_stdout(io.StringIO()):
                refused_apply = rvs.patch_package_apply(root, Path("p"), findings_of)
            results.append((
                f"bare patches refused: {name}",
                any(expect in f for f in found)
                and refused_apply == 1
                and (root / spec).read_text(encoding="utf-8") == old,
            ))

    real = rvs.real_packages()
    intent = real["three-surface-poc-governing-intent-amendment"]
    results.append((
        "the real P-100 entry binds by package digest, records the six POC subjects "
        "and names the POC extension",
        intent.package_digest
        and intent.subject is None
        and intent.applied_subjects == rvs.POC_SUBJECTS
        and len(rvs.POC_SUBJECTS) == 6
        and intent.extension == rvs.POC_EXTENSION_REL
        and not real["pwb-class-granular-extraction-amendment"].package_digest
        and not real["pwb-accessible-name-amendment"].package_digest,
    ))
    vocabulary = real["three-surface-poc-vocabulary-epistemic-amendment"]
    vocabulary_builder = rvs._module("build_three_surface_poc_vocabulary_epistemic_amendment")
    results.append((
        "the real P-108 entry binds its builder's manifest and names the POC extension",
        vocabulary.subject == vocabulary_builder.MANIFEST_OUT
        and vocabulary.extension == rvs.POC_EXTENSION_REL
        and not vocabulary.package_digest,
    ))
    consent = real["cap1-trusted-bootstrap-consent"]
    consent_builder = rvs._module("build_cap1_trusted_bootstrap_consent_adoption")
    results.append((
        "the real P-109 entry is the CAP1 change itself, binds the builder's review "
        "subject and names only the CAP1 extension",
        consent.candidate == consent_builder.CHANGE
        and consent.subject == consent_builder.SUBJECT
        and consent.extension == rvs.CAP1_CONSENT_EXTENSION_REL
        and consent.extension != rvs.POC_EXTENSION_REL
        and consent.installed is None
        and consent.also == (),
    ))


def _collect_fixtures() -> list[tuple[str, bool]]:
    """Run all 181 fixtures extracted from ``scripts/record_versioned_signoff.py``."""
    pkg = stub_package()
    results: list[tuple[str, bool]] = []
    args = dict(
        version="1.0",
        date="2026-10-02",
        quote='Selected "Sign off" on the stub question',
        review_rel=STUB_REVIEW,
        disposition_rel=None,
    )

    def run_record(tmp, package=None, **override):
        merged = {**args, **override}
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = rvs.record(
                tmp,
                package or pkg,
                merged["version"],
                merged["date"],
                merged["quote"],
                merged["review_rel"],
                merged["disposition_rel"],
            )
        return code, out.getvalue()

    def run_check(tmp, version, package=None):
        with contextlib.redirect_stdout(io.StringIO()):
            return rvs.check(tmp, package or pkg, version)

    def refused(name, *, review=None, disposition=None, mutate=None, expect=None, package=None, **override):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(Path(t), review, disposition)
            if mutate:
                mutate(tmp, commit)
            code, out = run_record(tmp, package, **override)
            clean = not (tmp / "applied.txt").exists() and not (tmp / rvs.record_rel(pkg, "1.0")).exists()
            results.append((
                f"refused: {name}",
                code == 1 and clean and (expect is None or expect in out),
            ))

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t))
        code, _ = run_record(tmp)
        rec = tmp / rvs.record_rel(pkg, "1.0")
        results.append((
            "CONFIRM records, applies and writes both records",
            code == 0 and rec.exists() and (tmp / "applied.txt").exists()
            and rvs.aggregate_copies(tmp, pkg, "1.0") == 1,
        ))
        results.append(("check passes over a fresh record", run_check(tmp, "1.0") == 0))
        results.append(("check reports not performed for an unrecorded version", run_check(tmp, "9.9") == 0))
        code2, out2 = run_record(tmp)
        results.append(("refused: version already recorded", code2 == 1 and "already recorded" in out2))
        code3, _ = run_record(tmp, version="1.1")
        results.append(("a second version records beside the first", code3 == 0))
        results.append((
            "check on the superseded version passes",
            run_check(tmp, "1.0") == 0 and run_check(tmp, "1.1") == 0,
        ))
        original = rec.read_text(encoding="utf-8")
        rec.write_text(original.replace("Stub package", "Edited package", 1), encoding="utf-8")
        results.append(("check fails on an edited record", run_check(tmp, "1.0") == 1))
        rec.write_text(original, encoding="utf-8")
        agg = (tmp / rvs.AGGREGATE_REL).read_text(encoding="utf-8")
        (tmp / rvs.AGGREGATE_REL).write_text(
            agg.replace("recorded 2026-10-02", "recorded 2026-10-03", 1), encoding="utf-8"
        )
        results.append(("check fails on an edited aggregate block", run_check(tmp, "1.0") == 1))
        start, end = rvs.block_markers(pkg, "1.0")
        block = agg[agg.index(start) : agg.index(end) + len(end) + 1]
        (tmp / rvs.AGGREGATE_REL).write_text(agg + "\n" + block, encoding="utf-8")
        results.append(("check fails on a duplicated aggregate block", run_check(tmp, "1.0") == 1))
        (tmp / rvs.AGGREGATE_REL).write_text(agg, encoding="utf-8")
        (tmp / rvs.record_rel(pkg, "1.1")).unlink()
        results.append(("check fails on a partial record (aggregate without dedicated)", run_check(tmp, "1.1") == 1))
        (tmp / "applied.txt").unlink()
        results.append(("check fails when the latest version is not applied", run_check(tmp, "1.0") == 1))

    with tempfile.TemporaryDirectory() as t:
        root = Path(t)
        later_record, later_manifest = next(iter(rvs.VERSIONED_LATER.values()))
        own = Path("own-manifest.txt")
        target = "subject.md"
        (root / target).write_text("v2\n", encoding="utf-8")
        sha_old, sha_new = sha256_hex(b"v1\n"), sha256_hex(b"v2\n")
        (root / own).write_text(f"{sha_old}  {target}\n", encoding="utf-8")
        results.append((
            "applied: a row the tree no longer hashes to fails with no later source",
            not rvs._rows_hash_tree(root, own),
        ))
        (root / later_record).parent.mkdir(parents=True, exist_ok=True)
        (root / later_record).write_text("record\n", encoding="utf-8")
        (root / later_manifest).parent.mkdir(parents=True, exist_ok=True)
        (root / later_manifest).write_text(f"{sha_new}  {target}\n", encoding="utf-8")
        results.append((
            "applied: a row a later performed sign-off re-patched is history",
            rvs._rows_hash_tree(root, own),
        ))
        (root / later_manifest).write_text(f"{sha256_hex(b'other')}  {target}\n", encoding="utf-8")
        results.append((
            "applied: a later manifest digest the tree does not hash to still fails",
            not rvs._rows_hash_tree(root, own),
        ))

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(
            Path(t), lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", NOTES), stub_disposition()
        )
        code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
        results.append((
            "CONFIRM WITH EXCEPTIONS, notes only and dispositioned, records",
            code == 0 and run_check(tmp, "1.0") == 0,
        ))
        results.append((
            "the disposition record is not package bytes",
            "Disposition: " + STUB_DISPOSITION in (tmp / rvs.record_rel(pkg, "1.0")).read_text(encoding="utf-8"),
        ))

    for bad in ("1", "1.0.0", "v1.0", "01.0", "1.00", "1.x", ""):
        refused(f"version {bad!r}", version=bad, expect="major.minor")
    refused("bad date", date="2026-1-2", expect="YYYY-MM-DD")
    refused("empty selection quote", quote="  ", expect="one non-empty line")
    refused("multi-line selection quote", quote="a\nb", expect="one non-empty line")
    refused("selection quote carrying a digest", quote="Sign " + "ab" * 32, expect="digest")
    refused("REVISE verdict", review=lambda c: stub_review(c, "REVISE"), expect="not CONFIRM")
    refused("free-form verdict", review=lambda c: stub_review(c, "APPROVED"), expect="not CONFIRM")
    refused(
        "two verdict lines in the head",
        review=lambda c: f"Reviewed commit: {c}\nManifest SHA-256: {'ab' * 32}\nVerdict: CONFIRM\nVerdict: CONFIRM\n",
        expect="exactly one `Verdict:`",
    )
    refused(
        "head without a reviewed commit",
        review="# R\nManifest SHA-256: " + "ab" * 32 + "\nVerdict: CONFIRM\n",
        expect="Reviewed commit",
    )
    refused(
        "head without a manifest line",
        review=lambda c: f"# R\nReviewed commit: {c}\nVerdict: CONFIRM\n",
        expect="Manifest SHA-256",
    )
    refused(
        "verdict pushed past the four-line head",
        review=lambda c: f"# R\nReviewed commit: {c}\n\nManifest SHA-256: {'ab' * 32}\n\nsome line\nVerdict: CONFIRM\n",
        expect="exactly one `Verdict:`",
    )

    labelled = dataclasses.replace(pkg, head_label="PWB")
    other_label = dataclasses.replace(pkg, head_label="POC")
    stub_digest = sha256_hex(STUB_SUBJECT_BYTES)

    def two_head(commit, *, lines=None, findings="No findings.", title=True):
        head = lines if lines is not None else [
            f"Reviewed commit: {commit}",
            f"PWB manifest SHA-256: {stub_digest}",
            f"POC manifest SHA-256: {'cd' * 32}",
            "PWB verdict: CONFIRM",
            "POC verdict: CONFIRM WITH EXCEPTIONS",
        ]
        return (
            ("# Review \u2014 stub-package (two halves)\n" if title else "")
            + "\n".join(head)
            + "\n\nstub-package"
            + f"\n\n## Findings\n\n{findings}\n"
        )

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t), two_head)
        code, _ = run_record(tmp, labelled)
        results.append((
            "a two-package head binds a labelled package by its own lines, and checks",
            code == 0 and run_check(tmp, "1.0", labelled) == 0
            and "Review verdict: CONFIRM\n" in (tmp / rvs.record_rel(pkg, "1.0")).read_text(encoding="utf-8"),
        ))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t), lambda c: two_head(c, findings=NOTES), stub_disposition())
        swapped = dataclasses.replace(other_label)
        code, _ = run_record(tmp, dataclasses.replace(swapped, subject=None), disposition_rel=STUB_DISPOSITION)
        results.append((
            "the other label reads its own verdict (CONFIRM WITH EXCEPTIONS) and needs the disposition",
            code == 0
            and "Review verdict: CONFIRM WITH EXCEPTIONS\n"
            in (tmp / rvs.record_rel(pkg, "1.0")).read_text(encoding="utf-8"),
        ))

    def head_lines(commit, **change):
        lines = {
            "commit": f"Reviewed commit: {commit}",
            "pwb_manifest": f"PWB manifest SHA-256: {stub_digest}",
            "poc_manifest": f"POC manifest SHA-256: {'cd' * 32}",
            "pwb_verdict": "PWB verdict: CONFIRM",
            "poc_verdict": "POC verdict: CONFIRM",
        }
        lines.update(change)
        return [v for v in lines.values() if v is not None]

    refused("two-package head: a package with no head label", review=lambda c: two_head(c), expect="declares none")
    refused(
        "two-package head: a label the head does not carry",
        review=lambda c: two_head(c),
        package=dataclasses.replace(pkg, head_label="CAP"),
        expect="carries no `CAP` lines",
    )
    refused(
        "two-package head: an unlabelled manifest line beside the labelled ones",
        review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=f"Manifest SHA-256: {stub_digest}")),
        package=labelled,
        expect="unlabelled",
    )
    refused(
        "two-package head: an unlabelled verdict line beside the labelled ones",
        review=lambda c: two_head(c, lines=head_lines(c, poc_verdict="Verdict: CONFIRM")),
        package=labelled,
        expect="unlabelled",
    )
    refused(
        "two-package head: a label with a manifest line and no verdict line",
        review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=None)),
        package=labelled,
        expect="each label needs both",
    )
    refused(
        "two-package head: one label only",
        review=lambda c: two_head(
            c,
            lines=head_lines(
                c, poc_manifest=f"PWB manifest SHA-256: {stub_digest}", poc_verdict="PWB verdict: CONFIRM"
            ),
        ),
        package=labelled,
        expect="carries 1 labels, not 2",
    )
    refused(
        "two-package head: a repeated label (untitled head)",
        review=lambda c: two_head(
            c,
            title=False,
            lines=head_lines(c)[:2] + [f"PWB manifest SHA-256: {stub_digest}"] + head_lines(c)[2:],
        ),
        package=labelled,
        expect="repeats the lines of label(s) ['PWB']",
    )
    refused(
        "two-package head: a stray label with one line",
        review=lambda c: two_head(c, lines=head_lines(c, pwb_verdict=f"CAP manifest SHA-256: {'ef' * 32}")),
        package=labelled,
        expect="each label needs both",
    )
    refused(
        "two-package head: a near-miss verdict line",
        review=lambda c: two_head(c, lines=head_lines(c, pwb_verdict="PWB Verdict: CONFIRM")),
        package=labelled,
        expect="no labelled form",
    )
    refused(
        "two-package head: a near-miss digest line",
        review=lambda c: two_head(c, lines=head_lines(c, poc_manifest=f"POC manifest sha256: {'cd' * 32}")),
        package=labelled,
        expect="no labelled form",
    )
    refused(
        "two-package head: two reviewed-commit lines",
        review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=f"Reviewed commit: {c}")),
        package=labelled,
        expect="exactly one `Reviewed commit:`",
    )
    refused(
        "two-package head: this label's verdict REVISE",
        review=lambda c: two_head(c, lines=head_lines(c, pwb_verdict="PWB verdict: REVISE")),
        package=labelled,
        expect="not CONFIRM",
    )
    refused(
        "two-package head: the other label's digest is not this subject's",
        review=lambda c: two_head(
            c,
            lines=head_lines(
                c,
                pwb_manifest=f"PWB manifest SHA-256: {'cd' * 32}",
                poc_manifest=f"POC manifest SHA-256: {stub_digest}",
            ),
        ),
        package=labelled,
        expect="head digest is not the sha256",
    )
    refused(
        "two-package head: a verdict line pushed past the six-line head",
        review=lambda c: two_head(c, lines=head_lines(c, poc_verdict=None) + ["Reviewer: x", "POC verdict: CONFIRM"]),
        package=labelled,
        expect="each label needs both",
    )
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t), two_head)
        results.append((
            "a single-package head still reads its four lines (no label needed)",
            rvs.parse_head(stub_review(commit)) == (commit, "CONFIRM", stub_digest),
        ))

    extended = dataclasses.replace(pkg, extension=rvs.DECISIONS / "EXTENSION.md")
    refused("an extension direction that is missing", package=extended, expect="missing Scope A extension direction")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t))
        (tmp / rvs.DECISIONS / "EXTENSION.md").write_text("direction\n", encoding="utf-8")
        code, _ = run_record(tmp, extended)
        text = (tmp / rvs.record_rel(pkg, "1.0")).read_text(encoding="utf-8")
        agg = (tmp / rvs.AGGREGATE_REL).read_text(encoding="utf-8")
        ok = (
            code == 0
            and "Scope A extension: `" + (rvs.DECISIONS / "EXTENSION.md").as_posix() in text
            and "extended by `" in agg
            and run_check(tmp, "1.0", extended) == 0
        )
        (tmp / rvs.DECISIONS / "EXTENSION.md").unlink()
        results.append((
            "an extension direction is named in both records; --check refuses once it is gone",
            ok and run_check(tmp, "1.0", extended) == 1,
        ))

    real_pair = rvs.real_packages()
    results.append((
        "the real N9 pair bind by labels PWB and POC, and only the POC half names the extension",
        real_pair["pwb-anchor-resolution-amendment"].head_label == "PWB"
        and real_pair["pwb-anchor-resolution-amendment"].extension is None
        and real_pair["three-surface-poc-block-provenance-amendment"].head_label == "POC"
        and real_pair["three-surface-poc-block-provenance-amendment"].extension == rvs.POC_EXTENSION_REL,
    ))
    _package_digest_fixtures(results, refused, run_record, run_check, pkg)

    refused("missing review raw", review_rel="docs/reviews/none-RAW.md", expect="missing review raw")
    refused("reviewed commit unknown to the repository", review=lambda c: stub_review("1" * 40), expect="not in this repository")
    revise_findings = "**Finding 1 \u2014 first** (revise) evidence\n"
    refused(
        "a revise-severity finding under CONFIRM WITH EXCEPTIONS",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", revise_findings),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="non-note",
    )
    refused(
        "a blocking finding under CONFIRM WITH EXCEPTIONS",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 \u2014 first** (blocking) evidence\n"),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="non-note",
    )
    refused(
        "an ASCII-hyphen revise finding under CONFIRM WITH EXCEPTIONS",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 - first** (revise) evidence\n"),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="non-note",
    )
    for qualified in (
        "(note, for the owner's view)",
        "(note, for the owner)",
        "(note: reported for the owner, not resolved)",
    ):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(
                Path(t),
                lambda c, q=qualified: stub_review(
                    c,
                    "CONFIRM WITH EXCEPTIONS",
                    f"**Finding 1 \u2014 first** {q} evidence\n\n**Finding 2 \u2014 second** (note) evidence\n",
                ),
                stub_disposition(),
            )
            code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
            results.append((
                f"a qualified note {qualified} reads as a note and records",
                code == 0 and run_check(tmp, "1.0") == 0,
            ))
    for qualified in ("(blocking, for the owner)", "(revise: before sign-off)", "(revise \u2014 owner)"):
        refused(
            f"a qualified non-note {qualified} stays non-note",
            review=lambda c, q=qualified: stub_review(
                c, "CONFIRM WITH EXCEPTIONS", f"**Finding 1 \u2014 first** {q} evidence\n"
            ),
            disposition=stub_disposition(numbers=(1,)),
            disposition_rel=STUB_DISPOSITION,
            expect="non-note",
        )
    for qualified in ("(note, editorial)", "(note: not resolved)", "(note, for the owner\u2019s view)"):
        with tempfile.TemporaryDirectory() as t:
            tmp, commit = make_fixture(
                Path(t),
                lambda c, q=qualified: stub_review(
                    c,
                    "CONFIRM WITH EXCEPTIONS",
                    f"**Finding 1 \u2014 first** {q} evidence\n\n**Finding 2 \u2014 second** (note) evidence\n",
                ),
                stub_disposition(),
            )
            code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
            results.append((f"an allowed qualifier {qualified} records", code == 0))
    for qualified in (
        "(note_blocking)",
        "(note, blocker)",
        "(note, revises the clause)",
        "(note, REVISE)",
        "(note, Blocking)",
        "(note, non-blocking)",
        "(note \u2014 for the owner)",
        "(note for the owner)",
        "(note, for the owner, blocking)",
    ):
        refused(
            f"a note qualifier outside the allow-list {qualified} is ambiguous",
            review=lambda c, q=qualified: stub_review(
                c, "CONFIRM WITH EXCEPTIONS", f"**Finding 1 \u2014 first** {q} evidence\n"
            ),
            disposition=stub_disposition(numbers=(1,)),
            disposition_rel=STUB_DISPOSITION,
            expect="ambiguous",
        )
    refused(
        "a note whose qualifier names a stronger severity",
        review=lambda c: stub_review(
            c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 \u2014 first** (note, but revise-level) evidence\n"
        ),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="ambiguous",
    )
    refused(
        "a severity word run into another word",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 \u2014 first** (notes) evidence\n"),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="no (blocking|revise|note) severity",
    )
    refused(
        "a finding with no severity",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "**Finding 1 \u2014 first** evidence\n"),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="no (blocking|revise|note) severity",
    )
    refused(
        "CONFIRM WITH EXCEPTIONS with no countable finding",
        review=lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", "No findings.\n"),
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="no countable finding",
    )

    one_note = "**Finding 1 \u2014 first** (note) evidence\n\n"
    for form in (
        "### Finding 2 - x (blocking)",
        "- **Finding 2 - x** (blocking)",
        "**F2 - x** (blocking)",
        "### F2 \u2014 x",
        "1) Finding 2: x",
        "Finding 2 reads as a note. [revise]",
        "Severity: blocking",
    ):
        refused(
            f"an unread finding form {form!r}",
            review=lambda c, f=form: stub_review(c, "CONFIRM WITH EXCEPTIONS", one_note + f + "\n"),
            disposition=stub_disposition(numbers=(1,)),
            disposition_rel=STUB_DISPOSITION,
            expect="form the classifier does not read",
        )
    refused(
        "a bare CONFIRM over its own blocking finding",
        review=lambda c: stub_review(c, "CONFIRM", "**Finding 1 \u2014 first** (blocking) evidence\n"),
        expect="contradicts its own findings",
    )
    refused(
        "a bare CONFIRM over a blocking finding in an unread form",
        review=lambda c: stub_review(c, "CONFIRM", "### F1 \u2014 first (revise)\n"),
        expect="form the classifier does not read",
    )
    refused(
        "a bare CONFIRM with no findings section",
        review=lambda c: stub_review(c).replace("## Findings", "## Notes"),
        expect="missing its configured raw findings heading",
    )
    with tempfile.TemporaryDirectory() as t:
        prose = (
            "No finding is blocking or revise; it is not revise-level. Round-2 Finding 1\n"
            "Finding 2) is cited, and F20 row was read. Not blocking.\n"
        )
        tmp, commit = make_fixture(
            Path(t), lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", NOTES + "\n" + prose), stub_disposition()
        )
        code, _ = run_record(tmp, disposition_rel=STUB_DISPOSITION)
        results.append(("prose naming severities and cross-referencing findings is not a finding form", code == 0))

    cwe = lambda c: stub_review(c, "CONFIRM WITH EXCEPTIONS", NOTES)  # noqa: E731
    refused("CONFIRM WITH EXCEPTIONS without --disposition", review=cwe, expect="needs --disposition")
    refused(
        "CONFIRM WITH EXCEPTIONS with a missing disposition file",
        review=cwe,
        disposition_rel="pkg/stub/ROUND-9-DISPOSITIONS.md",
        expect="missing disposition record",
    )
    refused(
        "disposition missing a finding",
        review=cwe,
        disposition=stub_disposition(numbers=(1,)),
        disposition_rel=STUB_DISPOSITION,
        expect="do not match",
    )
    refused(
        "disposition with an extra finding",
        review=cwe,
        disposition=stub_disposition(numbers=(1, 2, 3)),
        disposition_rel=STUB_DISPOSITION,
        expect="do not match",
    )
    refused(
        "disposition naming another raw",
        review=cwe,
        disposition=stub_disposition(review="docs/reviews/other-RAW.md"),
        disposition_rel=STUB_DISPOSITION,
        expect="does not name the reviewed raw",
    )

    def edit_package(tmp, commit):
        del commit
        (tmp / STUB_DIR / "manifest.txt").write_text("edited after the review\n", encoding="utf-8")

    def add_package_file(tmp, commit):
        del commit
        (tmp / STUB_DIR / "new.txt").write_text("new\n", encoding="utf-8")

    def edit_also(tmp, commit):
        del commit
        (tmp / STUB_ALSO / "proposal.md").write_text("edited after the review\n", encoding="utf-8")

    def add_also_file(tmp, commit):
        del commit
        (tmp / STUB_ALSO / "new.md").write_text("untracked\n", encoding="utf-8")

    def add_also_sibling(tmp, commit):
        del commit
        (tmp / STUB_ALSO / "ROUND-9-DISPOSITIONS.md").write_text("not a candidate record\n", encoding="utf-8")

    def edit_subject(tmp, commit):
        del commit
        (tmp / STUB_ALSO / "spec.md").write_text("edited after the review\n", encoding="utf-8")

    refused("a file added to a declared further directory", mutate=add_also_file, expect="package bytes changed")
    refused("a sibling-named record inside a further directory is package bytes", mutate=add_also_sibling, expect="package bytes changed")
    refused("the reviewed subject edited after the review", mutate=edit_subject, expect="head digest is not the sha256")
    refused(
        "a head digest that is not the subject's",
        review=lambda c: stub_review(c).replace(sha256_hex(STUB_SUBJECT_BYTES), "f" * 64),
        expect="head digest is not the sha256",
    )
    refused(
        "a raw that does not name the package",
        review=lambda c: stub_review(c).replace("stub-package", "other-package"),
        expect="does not name the package",
    )
    aliased = dataclasses.replace(pkg, review_alias="build_stub.py")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(
            Path(t), lambda c: stub_review(c).replace("stub-package", "the builder build_stub.py")
        )
        code, _ = run_record(tmp, aliased)
        results.append(("a raw naming the package only by its declared alias records", code == 0))
    refused(
        "a raw naming neither the package nor its declared alias",
        review=lambda c: stub_review(c).replace("stub-package", "build_other.py"),
        package=aliased,
        expect="or `build_stub.py`",
    )
    for name, swap in (
        ("only a longer name `<key>-v2`", "stub-package-v2"),
        ("only a dotted extension `<key>.v2`", "stub-package.v2"),
        ("only a prefixed name", "old-stub-package"),
        ("the key only inside a fence", None),
    ):
        refused(
            f"a raw naming {name}",
            review=lambda c, s=swap: (
                stub_review(c).replace("stub-package", s)
                if s
                else stub_review(c).replace("stub-package", "R") + "\n```\nstub-package\n```\n"
            ),
            expect="does not name the package",
        )
    refused(
        "a raw naming the alias only as a longer name",
        review=lambda c: stub_review(c).replace("stub-package", "build_stub.py_old"),
        package=aliased,
        expect="or `build_stub.py`",
    )
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(
            Path(t), lambda c: stub_review(c).replace("stub-package", "candidates/stub-package/, the package.")
        )
        code, _ = run_record(tmp)
        results.append(("a raw naming the key as a path segment records", code == 0))
    refused(
        "the reviewed subject missing",
        mutate=lambda tmp, commit: (tmp / STUB_ALSO / "spec.md").unlink(),
        expect="reviewed subject " + (STUB_ALSO / "spec.md").as_posix() + " is missing",
    )

    real = rvs.real_packages()["polaris-dossier-local-agent-mode"]
    results.append((
        "the real dossier package binds its builder's proposed spec as the subject",
        real.subject is not None
        and real.subject == rvs._module("build_polaris_dossier_local_agent_mode").PROPOSED_SPEC,
    ))

    packages = rvs.real_packages()
    results.append((
        "package_for selects a key@version entry and falls back to the key",
        rvs.package_for(packages, "polaris-dossier-local-agent-mode", "1.1")
        is packages["polaris-dossier-local-agent-mode@1.1"]
        and rvs.package_for(packages, "polaris-dossier-local-agent-mode", "1.0")
        is packages["polaris-dossier-local-agent-mode"],
    ))
    real11 = packages["polaris-dossier-local-agent-mode@1.1"]
    v11 = rvs._module("build_polaris_dossier_local_agent_mode_v1_1")
    results.append((
        "the real v1.1 entry shares v1.0's key and record stem, binds the computed subject and offers n6",
        real11.key == real.key
        and real11.record_stem == real.record_stem
        and real11.subject == v11.SPEC
        and real11.subject_bytes is not None
        and real11.options == tuple(v11.OPTIONS)
        and real11.apply_with is not None
        and real11.applied_options is not None,
    ))
    real12 = packages["polaris-dossier-local-agent-mode@1.2"]
    v12 = rvs._module("build_polaris_dossier_local_agent_mode_v1_2")
    results.append((
        "the real v1.2 entry shares v1.0's key and record stem, binds the computed "
        "subject in its own candidate directory and offers no option",
        rvs.package_for(packages, real.key, "1.2") is real12
        and real12.key == real.key
        and real12.record_stem == real.record_stem
        and real12.candidate == v12.CANDIDATE
        and real12.subject == v12.SPEC
        and real12.subject_bytes is not None
        and real12.options == ()
        and real12.apply_with is None
        and real12.applied_options is None,
    ))
    real13 = packages["polaris-dossier-local-agent-mode@1.3"]
    v13 = rvs._module("build_polaris_dossier_local_agent_mode_v1_3")
    results.append((
        "the real v1.3 entry shares v1.0's key and record stem, binds the computed "
        "subject in its own candidate directory and offers no option",
        rvs.package_for(packages, real.key, "1.3") is real13
        and real13.key == real.key
        and real13.record_stem == real.record_stem
        and real13.candidate == v13.CANDIDATE
        and real13.subject == v13.SPEC
        and real13.subject_bytes is not None
        and real13.options == ()
        and real13.apply_with is None
        and real13.applied_options is None,
    ))
    for ver, mod_name in (
        ("1.4", "build_polaris_dossier_local_agent_mode_v1_4"),
        ("1.5", "build_polaris_dossier_local_agent_mode_v1_5"),
        ("1.6", "build_polaris_dossier_local_agent_mode_v1_6"),
        ("1.7", "build_polaris_dossier_local_agent_mode_v1_7"),
    ):
        real_v = packages[f"polaris-dossier-local-agent-mode@{ver}"]
        mod_v = rvs._module(mod_name)
        results.append((
            f"the real v{ver} entry extends the existing no-option spec-binding route",
            rvs.package_for(packages, real.key, ver) is real_v
            and real_v.key == real.key
            and real_v.record_stem == real.record_stem
            and real_v.candidate == mod_v.CANDIDATE
            and real_v.subject == mod_v.SPEC
            and real_v.subject_bytes is not None
            and real_v.options == ()
            and real_v.apply_with is None
            and real_v.applied_options is None,
        ))
    real_lc = packages["polaris-dossier-launch-consent"]
    for ver, mod_name in (
        ("1.1", "build_polaris_dossier_launch_consent_v1_1"),
        ("1.2", "build_polaris_dossier_launch_consent_v1_2"),
    ):
        real_lcv = packages[f"polaris-dossier-launch-consent@{ver}"]
        mod_lcv = rvs._module(mod_name)
        results.append((
            f"the real launch-consent v{ver} entry shares v1.0's key and record stem, "
            "binds the computed subject in its own candidate directory and offers no option",
            rvs.package_for(packages, real_lc.key, ver) is real_lcv
            and rvs.package_for(packages, real_lc.key, "1.0") is real_lc
            and real_lcv.key == real_lc.key
            and real_lcv.record_stem == real_lc.record_stem
            and real_lcv.candidate == mod_lcv.CANDIDATE
            and real_lcv.subject == mod_lcv.SPEC
            and real_lcv.subject_bytes is not None
            and real_lcv.options == ()
            and real_lcv.apply_with is None
            and real_lcv.applied_options is None,
        ))

    taken: list[frozenset[str]] = []

    def apply_with(root, options):
        taken.append(options)
        (root / "applied.txt").write_text(f"applied {sorted(options)}\n", encoding="utf-8")
        return 0

    def applied_options(root):
        text = (root / "applied.txt").read_text(encoding="utf-8")
        return frozenset(["n6"]) if "n6" in text else frozenset()

    optioned = dataclasses.replace(pkg, options=("n6",), apply_with=apply_with, applied_options=applied_options)

    def run(package, tmp, *, options=frozenset(), version="1.0"):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = rvs.record(tmp, package, version, args["date"], args["quote"], STUB_REVIEW, None, options)
        return code, out.getvalue()

    def checked(package, tmp, version="1.0"):
        with contextlib.redirect_stdout(io.StringIO()):
            return rvs.check(tmp, package, version)

    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, _ = run(optioned, tmp, options=frozenset({"n6"}))
        rec = tmp / rvs.record_rel(optioned, "1.0")
        results.append((
            "an option taken is applied and named in the record",
            code == 0 and taken[-1] == frozenset({"n6"})
            and "\nOptions: n6\n" in rec.read_text(encoding="utf-8")
            and checked(optioned, tmp) == 0,
        ))
        rec.write_text(rec.read_text(encoding="utf-8").replace("Options: n6", "Options: none"), encoding="utf-8")
        results.append(("an edited options line fails --check", checked(optioned, tmp) == 1))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, _ = run(optioned, tmp)
        results.append((
            "no option taken: the record says none",
            code == 0 and taken[-1] == frozenset()
            and "\nOptions: none\n" in (tmp / rvs.record_rel(optioned, "1.0")).read_text(encoding="utf-8"),
        ))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, out = run(optioned, tmp, options=frozenset({"n7"}))
        results.append((
            "refused: an option the package does not offer",
            code == 1 and "not this package's" in out and not (tmp / "applied.txt").exists(),
        ))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, out = run(pkg, tmp, options=frozenset({"n6"}))
        results.append(("refused: an option for a package that offers none", code == 1 and "offers none" in out))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, _ = run(pkg, tmp)
        rec_txt = (tmp / rvs.record_rel(pkg, "1.0")).read_text(encoding="utf-8")
        results.append(("a package without options writes no options line", code == 0 and "Options:" not in rec_txt))
        results.append(("a package without a record note writes no consequences section", "Consequences recorded" not in rec_txt))
    noted = dataclasses.replace(pkg, record_note="Signing re-stales the stub pins.\n")
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, _ = run(noted, tmp)
        rec = tmp / rvs.record_rel(noted, "1.0")
        ok = (
            code == 0
            and "## Consequences recorded with the sign-off\n\nSigning re-stales the stub pins.\n"
            in rec.read_text(encoding="utf-8")
            and checked(noted, tmp) == 0
        )
        rec.write_text(
            rec.read_text(encoding="utf-8").replace("re-stales the stub pins", "leaves the pins"),
            encoding="utf-8",
        )
        results.append(("a record note is rendered, and an edit to it fails --check", ok and checked(noted, tmp) == 1))

    on_disk = dataclasses.replace(pkg, subject=STUB_DIR / "manifest.txt")
    computed = dataclasses.replace(on_disk, subject_bytes=lambda root: STUB_SUBJECT_BYTES)
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, _ = run(computed, tmp)
        results.append(("a computed subject equal to the reviewed bytes records", code == 0))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        code, out = run(on_disk, tmp)
        results.append((
            "refused: the same subject hashed from disk, not computed",
            code == 1 and "head digest is not the sha256" in out,
        ))
    with tempfile.TemporaryDirectory() as t:
        tmp, _commit = make_fixture(Path(t))
        wrong = dataclasses.replace(pkg, subject_bytes=lambda root: b"other bytes\n")
        code, out = run(wrong, tmp)
        results.append((
            "refused: a computed subject that is not the reviewed bytes",
            code == 1 and "head digest is not the sha256" in out and not (tmp / "applied.txt").exists(),
        ))

    refused("package edited after the review", mutate=edit_package, expect="package bytes changed")
    refused("a declared further directory edited after the review", mutate=edit_also, expect="package bytes changed")
    refused("a package file added after the review", mutate=add_package_file, expect="package bytes changed")
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t), package_files={"BROKEN": "x\n"})
        code, out = run_record(tmp)
        results.append((
            "refused: builder check failing, before anything is applied",
            code == 1 and "does not verify" in out and not (tmp / "applied.txt").exists(),
        ))
    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t), None, stub_disposition())
        (tmp / STUB_DISPOSITION).write_text(stub_disposition() + "edited note\n", encoding="utf-8")
        code, _ = run_record(tmp)
        results.append(("an edited sibling disposition record is not package bytes", code == 0))

    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        entry = Path("declarations/ENTRY.json")
        (tmp / "declarations").mkdir()
        entry_bytes = b'{"entry": 1}\n'
        (tmp / entry).write_bytes(entry_bytes)
        base = stub_package()
        reg = rvs.Package(
            base.key, base.title, "registry entry", base.candidate, base.record_stem,
            base.check, base.apply, base.applied, installed=entry,
        )
        r_args = ("1.0", "2026-10-06", "Extend Scope A to this entry and sign v1.0", "r.md", "c" * 40, "CONFIRM", None)
        at = dict(root=tmp, instant="2026-10-06T09:30:00Z")
        first = rvs.render_record(reg, *r_args, **at)
        results.append((
            "a registry-entry record names the installed entry and its SHA-256",
            "Installed entry SHA-256: " + sha256_hex(entry_bytes) in first
            and "approves no registry or policy byte" not in first,
        ))
        results.append((
            "a registry-entry record carries RFC3-16(b) items 4, 6, 8 and 9",
            all(
                line in first
                for line in (
                    "Recorded at (UTC): 2026-10-06T09:30:00Z",
                    "Act type: `adopt-registry-entry`",
                    "Supersession / revocation:",
                    "A1 audit-record identity (RFC3-16(b) item 9): **explicitly absent**",
                )
            ),
        ))
        (tmp / entry).write_bytes(b'{"entry": 2}\n')
        results.append((
            "an edit to the installed entry changes its record's regeneration",
            rvs.render_record(reg, *r_args, **at) != first,
        ))
        plain = rvs.render_record(base, *r_args, **at)
        results.append((
            "a package without an installed entry renders no entry lines",
            "Installed entry" not in plain
            and "approves no registry or policy byte" in plain
            and "Scope A extension" not in plain,
        ))
        results.append((
            "a registry-entry record names the Scope A extension",
            'Scope A extension: the owner\'s selection quoted above names it ("Extend Scope A")' in first,
        ))
        reg_block = rvs.render_aggregate(reg, "1.0", "2026-10-06", "r.md", "CONFIRM", None)
        results.append((
            "the aggregate block of a registry entry says it is one of the acts a read "
            "needs, and no longer that it widens no read",
            "one of the separate acts a read needs" in reg_block
            and "widens no consent, read" not in reg_block
            and "widens no consent, read" in rvs.render_aggregate(base, "1.0", "2026-10-06", "r.md", "CONFIRM", None),
        ))

    with tempfile.TemporaryDirectory() as t:
        tmp, commit = make_fixture(Path(t))
        entry = Path("declarations/ENTRY.json")
        base = stub_package()

        def install(root):
            (root / entry).parent.mkdir(parents=True, exist_ok=True)
            (root / entry).write_text('{"entry": 1}\n', encoding="utf-8")
            return 0

        reg = rvs.Package(
            base.key, base.title, "registry entry", base.candidate, base.record_stem,
            base.check, install, lambda root: (root / entry).is_file(),
            also=base.also, subject=base.subject, installed=entry,
        )
        with contextlib.redirect_stdout(io.StringIO()):
            no_extension = rvs.record(
                tmp, reg, "1.0", "2026-10-02", "Sign it", STUB_REVIEW, None, instant="2026-10-02T09:30:00Z"
            )
            off_date = rvs.record(
                tmp, reg, "1.0", "2026-10-02", "Extend Scope A and sign it", STUB_REVIEW, None,
                instant="2026-10-03T00:00:00Z",
            )
            wrote = rvs.record(
                tmp, reg, "1.0", "2026-10-02", "Extend Scope A and sign it", STUB_REVIEW, None,
                instant="2026-10-02T09:30:00Z",
            )
            checked_rc = rvs.check(tmp, reg, "1.0")
            rec = tmp / rvs.record_rel(reg, "1.0")
            signed = rec.read_text(encoding="utf-8")
            rec.write_text(
                signed.replace("Owner selection: Extend Scope A and sign it", "Owner selection: Sign it"),
                encoding="utf-8",
            )
            requoted = rvs.check(tmp, reg, "1.0")
            rec.write_text(signed, encoding="utf-8")
            (tmp / entry).write_text('{"entry": 2}\n', encoding="utf-8")
            drifted = rvs.check(tmp, reg, "1.0")
        results.append((
            "a registry-entry sign-off refuses a quote not naming the Scope A extension "
            "and an instant off its date, then records and checks, and an edit to the "
            "installed entry fails its check",
            no_extension == 1 and off_date == 1 and wrote == 0 and checked_rc == 0 and drifted == 1,
        ))
        results.append((
            "--check refuses a registry-entry record whose quote no longer names the Scope A extension",
            requoted == 1,
        ))
        (tmp / entry).write_text('{"entry": 1}\n', encoding="utf-8")

        def install2(root):
            (root / entry).write_text('{"entry": 2}\n', encoding="utf-8")
            return 0

        reg = dataclasses.replace(reg, replaced_bytes=lambda root: b'{"entry": 1}\n')
        reg2 = dataclasses.replace(
            reg,
            apply=install2,
            applied=lambda root: (root / entry).read_text(encoding="utf-8") == '{"entry": 2}\n',
            record_scope="SCOPE-V11",
            record_supersession="SUPERSEDES-V10",
            record_does_not="DOES-NOT-V11\n",
            record_aggregate_scope="AGG-V11",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            wrote2 = rvs.record(
                tmp, reg2, "1.1", "2026-10-03", "Extend Scope A and sign v1.1", STUB_REVIEW, None,
                instant="2026-10-03T09:30:00Z",
            )
            old_ok = rvs.check(tmp, reg, "1.0")
            new_ok = rvs.check(tmp, reg2, "1.1")
            kept = (tmp / rvs.record_rel(reg, "1.0")).read_text(encoding="utf-8")
            v11_text = (tmp / rvs.record_rel(reg2, "1.1")).read_text(encoding="utf-8")
            v11_block = rvs.render_aggregate(reg2, "1.1", "2026-10-03", STUB_REVIEW, "CONFIRM", None)
            rec10 = tmp / rvs.record_rel(reg, "1.0")
            rec10.write_text(kept.replace(sha256_hex(b'{"entry": 1}\n'), "0" * 64), encoding="utf-8")
            forged = rvs.check(tmp, reg, "1.0")
            rec10.write_text(kept, encoding="utf-8")
            unheld = rvs.check(tmp, dataclasses.replace(reg, replaced_bytes=None), "1.0")
            (tmp / entry).write_text('{"entry": 3}\n', encoding="utf-8")
            new_drift = rvs.check(tmp, reg2, "1.1")
        results.append((
            "a registry entry replaced by a recorded later version keeps its earlier "
            "record checkable by that record's own SHA-256, and the later record binds "
            "the installed bytes",
            wrote2 == 0 and old_ok == 0 and new_ok == 0 and new_drift == 1
            and "Installed entry SHA-256: " + sha256_hex(b'{"entry": 1}\n') in kept,
        ))
        results.append((
            "a replaced version's record with a forged SHA-256 line fails --check, held to "
            "the later version's base bytes; one naming no such bytes fails closed",
            forged == 1 and unheld == 1,
        ))
        results.append((
            "a version's own scope, supersession and does-not text replace the fixed lines "
            "in its record and aggregate, and the fixed lines stay for a version naming none",
            "Scope: SCOPE-V11\n" in v11_text
            and "Supersession / revocation: SUPERSEDES-V10\n" in v11_text
            and "DOES-NOT-V11\n" in v11_text
            and "nothing wider" not in v11_text
            and "supersedes nothing" not in v11_text
            and "widens no egress, write" not in v11_text
            and "AGG-V11" in v11_block
            and "widens no write, egress" not in v11_block
            and "nothing wider" in kept
            and "supersedes nothing" in kept
            and "widens no egress, write or execution" in kept,
        ))

    real_reg = rvs.real_packages()["public-git-source-acquisition-local-agent"]
    results.append((
        "the real registry package installs its builder's entry and binds the sitting manifest",
        real_reg.installed == rvs._module("build_public_git_source_acquisition_local_agent").INSTALLED
        and real_reg.subject == rvs._module("build_public_git_source_acquisition_local_agent").SITTING_MANIFEST,
    ))
    all_real = rvs.real_packages()
    real_reg11 = all_real["public-git-source-acquisition-local-agent@1.1"]
    gs11 = rvs._module("build_public_git_source_acquisition_local_agent_v1_1")
    with tempfile.TemporaryDirectory() as temporary:
        fixture_root = gs11._fixture(Path(temporary))
        try:
            routed = real_reg11.check(fixture_root) == [] and not real_reg11.applied(fixture_root)
            with contextlib.redirect_stdout(io.StringIO()):
                routed = routed and real_reg11.apply(fixture_root) == 0
            routed = (
                routed
                and real_reg11.applied(fixture_root)
                and (fixture_root / gs11.INSTALLED).read_bytes() == (fixture_root / gs11.PROPOSED).read_bytes()
            )
        except (ValueError, gs11.Refusal):
            routed = False
    results.append((
        "the real registry entry v1.1 shares v1.0's key, record stem and installed path, "
        "binds its proposed entry in its own candidate directory and routes to its builder",
        rvs.package_for(all_real, real_reg.key, "1.1") is real_reg11
        and rvs.package_for(all_real, real_reg.key, "1.0") is all_real[real_reg.key]
        and real_reg11.key == real_reg.key
        and real_reg11.record_stem == real_reg.record_stem
        and real_reg11.installed == real_reg.installed == gs11.INSTALLED
        and real_reg11.candidate == gs11.CANDIDATE
        and real_reg11.subject == gs11.PROPOSED
        and real_reg11.subject_bytes is None
        and real_reg11.options == ()
        and routed,
    ))
    results.append((
        "the real registry entry v1.1 carries its own scope, supersession and does-not text, "
        "and v1.0 holds a replaced record to v1.1's base bytes while v1.0 renders the fixed text",
        real_reg11.record_scope == (
            "the entry's own subject, read authority, fetch, tags and state-directory\n"
            "writes, which for a copy-class run admit the one local copy its fetch\n"
            "declaration names; nothing wider"
        )
        and real_reg11.record_supersession == (
            "supersedes version 1.0 of this entry, whose record\n"
            "(PUBLIC-GIT-SOURCE-ACQUISITION-LOCAL-AGENT-SIGNOFF-v1.0.md) stays the record of\n"
            "that version and its bytes; revoked only by a later exact owner act naming it"
        )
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
            "of the acts in force stands.\n"
        )
        and real_reg11.record_aggregate_scope == (
            "This sign-off approves the registry entry its dedicated record names, at the\n"
            "SHA-256 recorded there, under the Scope A extension the owner's selection\n"
            "names, and supersedes version 1.0. That is one of the separate acts a read\n"
            "needs. It gives no observation consent and widens no network egress; against\n"
            "version 1.0 it widens, in a copy-class run alone, local execution and a local\n"
            "write, and reads that copy in place of the operator's clone, as its record\n"
            "says. It authorizes no implementation, and a later version of the package is\n"
            "signed separately."
        )
        and real_reg.record_scope is None
        and real_reg.record_supersession is None
        and real_reg.record_does_not is None
        and real_reg.record_aggregate_scope is None
        and real_reg.replaced_bytes is not None
        and real_reg.replaced_bytes(rvs.ROOT) == (rvs.ROOT / gs11.BASE).read_bytes(),
    ))

    opener = "**Round-1 findings, closed or not**"
    recap_raw = (
        "## Findings\n\n**Finding 10 \u2014 a note** (note)\nbody\n\n" + opener + "\n\n"
        "1. *old one* \u2014 **closed.**\n2. *old two* \u2014 **closed.**\n"
    )

    def recap_result(text, end):
        try:
            return rvs.review_findings(text, end)
        except ValueError as exc:
            return str(exc)

    results.append((
        "recap: undeclared, the recap's numbered list is read as findings and refuses",
        "carry no (blocking|revise|note) severity" in str(recap_result(recap_raw, None)),
    ))
    results.append((
        "recap: declared, only the findings before it are read",
        recap_result(recap_raw, opener) == {10: "note"},
    ))
    results.append((
        "recap: a declared opener absent from the section refuses",
        "opens 0 lines" in str(recap_result(recap_raw.replace(opener, "Recap"), opener)),
    ))
    results.append((
        "recap: a declared opener on two lines refuses",
        "opens 2 lines" in str(recap_result(recap_raw + opener + "\n", opener)),
    ))
    results.append((
        "recap: a finding inside the recap refuses",
        "recap carries a finding" in str(recap_result(recap_raw + "**Finding 11 \u2014 hidden** (note)\n", opener)),
    ))
    results.append((
        "recap: a revise tag inside the recap refuses",
        "recap carries a finding" in str(recap_result(recap_raw + "3. *old three* (revise) still open\n", opener)),
    ))
    results.append((
        "the real P-108 entry declares its raw's recap opener",
        rvs.real_packages()["three-surface-poc-vocabulary-epistemic-amendment"].findings_end
        == "**Round-1 findings, closed or not, at the reviewed bytes**",
    ))

    return results


def load_tests(
    loader: unittest.TestLoader,
    standard_tests: unittest.TestSuite,
    pattern: str | None,
) -> unittest.TestSuite:
    del loader, pattern
    suite = unittest.TestSuite()
    suite.addTests(standard_tests)
    suite.addTests(
        make_fixture_suite(
            "RecordVersionedSignoffFixtureTest",
            _collect_fixtures(),
            label="record_versioned_signoff",
            expected_count=181,
            width=3,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
