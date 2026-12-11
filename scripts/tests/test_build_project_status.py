"""Unittest suite for ``scripts/build_project_status.py``."""

from __future__ import annotations

from collections.abc import Callable
import hashlib
import json
from pathlib import Path
import subprocess
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import (
    ensure_scripts_on_path,
    git_commit_all,
    safe_test_id,
    temp_git_repo,
    write_text,
)

ensure_scripts_on_path()

import build_project_status as mod  # noqa: E402
from syzygy_gov.digest import sha256_file  # noqa: E402
from syzygy_gov.manifest import (  # noqa: E402
    ADOPTION_LEDGER_TITLE,
    ADOPTION_TABLE_DIVIDER,
    ADOPTION_TABLE_HEADER,
)


def _populate_synthetic_repo(repo: Path) -> Path:
    """Populate a minimal hermetic Git repository exercising every generator predicate."""
    write_text(
        repo,
        mod.DOCTRINE_LOG_REL,
        "# Doctrine amendment log\n\n| Id | Date | What changed | Authority |\n"
        "|---|---|---|---|\n"
        "| D1 | 2026-08-01 | Map scope | Owner |\n"
        "| D10 | 2026-11-18 | VIS-4 rewrite | Owner |\n",
    )
    write_text(
        repo,
        mod.INSTALL_RECORD_REL,
        "# Craft-and-care installation record\n\nApproved as **D2** (2026-08-01).\n"
        "**Amendment — 2026-09-27: CC-REV-8 added.**\n",
    )
    write_text(
        repo,
        mod.SDR_REL,
        "# Surface Decision Record\n\nDate: 2026-07-30\n\n"
        "- **SDR-1**: First decision.\n- **SDR-2**: Second decision.\n",
    )
    write_text(repo, mod.LICENSE_REL, "# P-14 ruled — license choice: MIT\n\nDate: 2026-08-18\nMIT.\n")
    write_text(
        repo,
        mod.DECISION_HISTORY_REL,
        "# Decision history\n\n"
        "## Resolved on 2026-08-16 (owner ruling)\n\n"
        "## Resolved on 2026-08-19 (the 2026-08-18 questionnaire rulings)\n\n"
        "## Resolved on 2026-08-19, second sitting (P-45…P-48)\n",
    )
    write_text(
        repo,
        mod.ADOPTIONS_REL,
        f"{ADOPTION_LEDGER_TITLE}\n\n{ADOPTION_TABLE_HEADER}\n{ADOPTION_TABLE_DIVIDER}\n"
        "| A-442 | 2026-12-07 | `deadbeef` | Archive polaris-v1 | Retired | git revert | — |\n",
    )
    write_text(repo, mod.ACCEPTANCE_RECORD_REL, "# Acceptance Act Record\n")

    for _sid, _kind, recs in mod.STANDING_DIRECTION_SPECS:
        for rel in recs:
            m = mod.ISO_DATE_RE.search(rel)
            dt = m.group(1) if m else "2026-08-30"
            stem = Path(rel).stem.replace("-", " ").title()
            write_text(repo, rel, f"# Owner direction — {stem}\n\nDate: {dt}\nBody.\n")

    d10_doc = ".syzygy/governance/contracts/candidates/governance-simplification-d10/PROPOSAL.md"
    d10_prop = f"{mod.D10_PROPOSED}.syzygy/governance/contracts/rfcs/RFC-0005/consent-egress-secrets.md.proposed"
    write_text(repo, d10_doc, "# D10 Proposal\n")
    write_text(repo, d10_prop, "d10 rfc5 body\n")
    d10_doc_sha = sha256_file(repo / d10_doc)
    d10_prop_sha = sha256_file(repo / d10_prop)
    write_text(
        repo,
        mod.D10_MANIFEST,
        f"# D10 manifest\n[package]\n{d10_doc_sha}  {d10_doc}\n{d10_prop_sha}  {d10_prop}\n[base]\n",
    )
    for target in mod.d10_targets(d10_prop):
        write_text(repo, target, "d10 rfc5 body\n")

    rec_old = f"{mod.DECISIONS_REL}/PWB-SPEC-V1-ACT.md"
    rec_new = f"{mod.DECISIONS_REL}/PWB-SPEC-V2-SIGNOFF-v1.0.md"
    rec_arch = f"{mod.DECISIONS_REL}/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.0.md"
    rec_admin = f"{mod.DECISIONS_REL}/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1.md"
    rec_d10 = f"{mod.DECISIONS_REL}/GOVERNANCE-SIMPLIFICATION-D10-ACT.md"
    write_text(repo, rec_old, "# Owner act — PWB spec v1\n\nDate: 2026-09-01\n")
    write_text(repo, rec_new, "# PWB spec v2 — version-tagged sign-off v1.0\n\nDate: 2026-10-15\n")
    write_text(repo, rec_arch, "# Polaris dossier v1.0\n\nDate: 2026-10-06\n")
    write_text(repo, rec_admin, "# Launch-gate administration 1\n\nDate: 2026-08-18\n")
    write_text(repo, rec_d10, "# Governance simplification D10 — owner act\n\nDate: 2026-11-18\n")

    pwb_subj = "openspec/changes/polaris-project-wide-butlers-model/spec.md"
    write_text(repo, pwb_subj, "pwb v2 spec\n")
    pwb_sha = sha256_file(repo / pwb_subj)

    ledger = {
        "schema": mod.LEDGER_SCHEMA,
        "note": "Synthetic ledger",
        "aggregate_record": mod.ACCEPTANCE_RECORD_REL,
        "entry_count": 5,
        "aggregate_block_count": 0,
        "dedicated_record_count": 5,
        "entries": [
            {
                "id": "launch-gate-administration-2026-08-18-capability-1",
                "order": 1,
                "record": {"path": rec_admin, "sha256": sha256_file(repo / rec_admin)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": rec_admin, "sha256": sha256_file(repo / rec_admin), "disposition": "current"}],
                "superseded_by": [],
            },
            {
                "id": "pwb-spec-v1-act",
                "order": 2,
                "record": {"path": rec_old, "sha256": sha256_file(repo / rec_old)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": pwb_subj, "sha256": "0" * 64, "disposition": "superseded"}],
                "superseded_by": ["pwb-spec-v2-signoff-v1-0"],
            },
            {
                "id": "polaris-dossier-local-agent-mode-signoff-v1-0",
                "order": 3,
                "record": {"path": rec_arch, "sha256": sha256_file(repo / rec_arch)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [],
                "superseded_by": [],
            },
            {
                "id": "pwb-spec-v2-signoff-v1-0",
                "order": 4,
                "record": {"path": rec_new, "sha256": sha256_file(repo / rec_new)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": pwb_subj, "sha256": pwb_sha, "disposition": "current"}],
                "superseded_by": [],
            },
            {
                "id": "governance-simplification-d10-act",
                "order": 5,
                "record": {"path": rec_d10, "sha256": sha256_file(repo / rec_d10)},
                "aggregate_block": None,
                "manifest": {"path": mod.D10_MANIFEST, "sha256": sha256_file(repo / mod.D10_MANIFEST)},
                "review_raws": [],
                "subjects": [
                    {"path": d10_doc, "sha256": d10_doc_sha, "disposition": "current"},
                    {"path": d10_prop, "sha256": d10_prop_sha, "disposition": "current"},
                ],
                "superseded_by": [],
            },
        ],
    }
    write_text(repo, mod.ACT_LEDGER_REL, json.dumps(ledger, indent=2) + "\n")

    skeleton = (
        "# Project status\n\n"
        f"{mod.STAMP_BEGIN}\nplaceholder\n{mod.STAMP_END}\n\n"
        "## Acts in force\n\n"
        f"{mod.TABLE_BEGIN}\nplaceholder\n{mod.TABLE_END}\n"
    )
    write_text(repo, mod.STATUS_REL, skeleton)
    rendered, _stamp, _rows = mod.render_updated_status(repo)
    write_text(repo, mod.STATUS_REL, rendered)
    git_commit_all(repo, "synthetic seed", date="2026-12-10T12:00:00Z")
    return repo


def _pad_to_exact_lines(repo: Path, target_lines: int) -> None:
    p = repo / mod.STATUS_REL
    lines = p.read_text(encoding="utf-8").splitlines()
    assert len(lines) < target_lines
    lines.extend("<!-- pad -->" for _ in range(target_lines - len(lines)))
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _mut_stamp_date(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    p.write_text(
        p.read_text(encoding="utf-8").replace("Owner acts as-of: `2026-12-07`", "Owner acts as-of: `2026-09-15`"),
        encoding="utf-8",
    )


def _mut_table_row(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    p.write_text(p.read_text(encoding="utf-8").replace("2 amendments (D1, D10)", "1 amendments (D1)"), encoding="utf-8")


def _mut_exact_150_lines(repo: Path) -> None:
    _pad_to_exact_lines(repo, 150)


def _mut_missing_marker(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    p.write_text(p.read_text(encoding="utf-8").replace(mod.TABLE_END, ""), encoding="utf-8")


def _mut_duplicate_marker(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    p.write_text(p.read_text(encoding="utf-8") + f"\n{mod.STAMP_BEGIN}\n{mod.STAMP_END}\n", encoding="utf-8")


def _mut_inverted_markers(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    txt = p.read_text(encoding="utf-8")
    txt = txt.replace(mod.TABLE_BEGIN, "__TMP_SWAP__").replace(mod.TABLE_END, mod.TABLE_BEGIN).replace("__TMP_SWAP__", mod.TABLE_END)
    p.write_text(txt, encoding="utf-8")


def _mut_new_doctrine_amendment(repo: Path) -> None:
    p = repo / mod.DOCTRINE_LOG_REL
    p.write_text(p.read_text(encoding="utf-8") + "| D14 | 2026-12-11 | New rule | Owner |\n", encoding="utf-8")


def _mut_uncommitted_source_edit(repo: Path) -> None:
    p = repo / mod.LICENSE_REL
    p.write_text(p.read_text(encoding="utf-8") + "extra note\n", encoding="utf-8")


def _mut_missing_a442(repo: Path) -> None:
    write_text(repo, mod.ADOPTIONS_REL, f"{ADOPTION_LEDGER_TITLE}\n")


def _mut_missing_owning_record(repo: Path) -> None:
    (repo / f"{mod.DECISIONS_REL}/PWB-SPEC-V2-SIGNOFF-v1.0.md").unlink()


def _mut_zero_sdr(repo: Path) -> None:
    write_text(repo, mod.SDR_REL, "# Surface Decision Record\n\nDate: 2026-07-30\nNo items.\n")


def _mut_missing_sitting(repo: Path) -> None:
    p = repo / mod.DECISION_HISTORY_REL
    p.write_text(p.read_text(encoding="utf-8").replace("2026-08-16", "2026-01-01"), encoding="utf-8")


def _mut_bad_ledger_schema(repo: Path) -> None:
    p = repo / mod.ACT_LEDGER_REL
    data = json.loads(p.read_text(encoding="utf-8"))
    data["schema"] = "wrong/0"
    p.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def _mut_empty_doctrine_log(repo: Path) -> None:
    write_text(repo, mod.DOCTRINE_LOG_REL, "# Doctrine amendment log\n\nNo rows.\n")


def _mut_missing_d10_manifest(repo: Path) -> None:
    (repo / mod.D10_MANIFEST).unlink()


def _mut_missing_craft_d2(repo: Path) -> None:
    p = repo / mod.INSTALL_RECORD_REL
    p.write_text(p.read_text(encoding="utf-8").replace("**D2**", "unapproved"), encoding="utf-8")


def _mut_missing_license_mit(repo: Path) -> None:
    p = repo / mod.LICENSE_REL
    p.write_text(p.read_text(encoding="utf-8").replace("MIT", "Apache"), encoding="utf-8")


def _mut_title_exceeds_max(repo: Path) -> None:
    p = repo / f"{mod.DECISIONS_REL}/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md"
    long_title = "A" * (mod.TITLE_MAX + 15)
    p.write_text(f"# {long_title}\n\nDate: 2026-12-07\n", encoding="utf-8")


def _mut_broken_link_in_generated_block(repo: Path) -> None:
    p = repo / mod.STATUS_REL
    txt = p.read_text(encoding="utf-8")
    p.write_text(
        txt.replace(mod.TABLE_END, "| Ghost | `2026-12-01` | x | y | [`missing.md`](nonexistent/missing.md) |\n" + mod.TABLE_END),
        encoding="utf-8",
    )


def _mut_bare_status_in_title(repo: Path) -> None:
    p = repo / f"{mod.DECISIONS_REL}/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md"
    p.write_text("# Owner direction — bare `status` token\n\nDate: 2026-12-07\n", encoding="utf-8")
    updated, _s, _r = mod.render_updated_status(repo)
    (repo / mod.STATUS_REL).write_text(updated, encoding="utf-8")


MUTATION_CASES: tuple[tuple[str, Callable[[Path], None], str], ...] = (
    ("P5 stale Owner-acts As-of stamp fails", _mut_stamp_date, "status stamp differs from regeneration"),
    ("P6 altered generated table row fails", _mut_table_row, "acts-in-force table differs from regeneration"),
    ("P2 exact 150-line page fails (<150 ceiling)", _mut_exact_150_lines, "exceeding the <150-line ceiling"),
    ("P1 missing end marker fails", _mut_missing_marker, "markers invalid"),
    ("P1 duplicate marker pair fails", _mut_duplicate_marker, "markers invalid"),
    ("P1 inverted BEGIN/END markers fail", _mut_inverted_markers, "inverted markers"),
    ("P4 added doctrine amendment trips drift check", _mut_new_doctrine_amendment, "differs from regeneration"),
    ("P4 empty doctrine amendment log fails closed", _mut_empty_doctrine_log, "zero doctrine amendment rows"),
    ("P4 missing craft D2 approval marker fails closed", _mut_missing_craft_d2, "owner approval D2 marker absent"),
    ("P4 missing MIT license marker fails closed", _mut_missing_license_mit, "MIT license choice absent"),
    ("P4 title exceeding TITLE_MAX fails closed", _mut_title_exceeds_max, "exceeds TITLE_MAX"),
    ("P5 uncommitted source byte edit trips content digests", _mut_uncommitted_source_edit, "status stamp differs from regeneration"),
    ("P3 missing D10 manifest fails closed", _mut_missing_d10_manifest, "D10 manifest absent"),
    ("P3 missing A-442 fails closed on archived Polaris v1 act", _mut_missing_a442, "A-442 is absent"),
    ("P3 deleted owning record fails closed", _mut_missing_owning_record, "owning record absent"),
    ("P4 unparseable SDR definitions fail closed", _mut_zero_sdr, "zero SDR definitions"),
    ("P4 missing pre-launch sitting heading fails closed", _mut_missing_sitting, "sitting heading(s) missing"),
    ("P3 bad act ledger schema fails closed", _mut_bad_ledger_schema, "act ledger schema mismatch"),
    ("P6b broken link in generated block detected", _mut_broken_link_in_generated_block, "links absent path: nonexistent/missing.md"),
    ("P7 unqualified backticked status in generated table fails", _mut_bare_status_in_title, "unqualified backticked `status`"),
)


class BuildProjectStatusTest(unittest.TestCase):
    def test_01_clean_synthetic_status_and_independent_stamp_hashes(self) -> None:
        with temp_git_repo(branch="main", prefix="project-status-test-") as repo:
            _populate_synthetic_repo(repo)
            findings = mod.verify_project_status(repo)
            body = (repo / mod.STATUS_REL).read_text(encoding="utf-8")
            rows, srcs = mod.derive_in_force_set(repo)
            row_ids = {r.id for r in rows}

            indep_ledger_sha = hashlib.sha256((repo / mod.ACT_LEDGER_REL).read_bytes()).hexdigest()[:12]
            indep_sha_lines = [
                f"{hashlib.sha256((repo / p).read_bytes()).hexdigest()}  {p}" for p in sorted(srcs)
            ]
            indep_inputs_sha = hashlib.sha256(("\n".join(indep_sha_lines) + "\n").encode("utf-8")).hexdigest()[:12]
            indep_blob_lines = []
            for p in sorted(srcs):
                raw = (repo / p).read_bytes()
                oid = hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw).hexdigest()
                indep_blob_lines.append(f"{oid}  {p}")
            indep_blobs_sha = hashlib.sha256(("\n".join(indep_blob_lines) + "\n").encode("utf-8")).hexdigest()[:12]

            d10_row = next((r for r in rows if r.id == "governance-simplification-d10-act"), None)
            self.assertEqual(findings, [])
            self.assertIn("pwb-spec-v2-signoff-v1-0", row_ids)
            self.assertIn("governance-simplification-d10-act", row_ids)
            self.assertNotIn("pwb-spec-v1-act", row_ids)
            self.assertNotIn("polaris-dossier-local-agent-mode-signoff-v1-0", row_ids)
            self.assertNotIn("launch-gate-administration-2026-08-18-capability-1", row_ids)
            self.assertIsNotNone(d10_row)
            assert d10_row is not None
            self.assertEqual(d10_row.owned_paths, 3)
            self.assertIn("3 distinct paths (1 package docs + 2 installed targets)", body)
            self.assertIn(f"ledger `sha256:{indep_ledger_sha}`", body)
            self.assertIn(f"inputs `sha256:{indep_inputs_sha}`", body)
            self.assertIn(f"git-blobs `sha256:{indep_blobs_sha}`", body)
            self.assertIn("supersedes 1 prior act", body)

    def test_02_single_commit_atomic_governed_edit_passes(self) -> None:
        with temp_git_repo(branch="main", prefix="project-status-test-") as repo:
            _populate_synthetic_repo(repo)
            doc_log = repo / mod.DOCTRINE_LOG_REL
            doc_log.write_text(
                doc_log.read_text(encoding="utf-8") + "| D14 | 2026-12-11 | Atomic test | Owner |\n",
                encoding="utf-8",
            )
            dirty_findings = mod.verify_project_status(repo)
            updated, _s, _r = mod.render_updated_status(repo)
            (repo / mod.STATUS_REL).write_text(updated, encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", mod.DOCTRINE_LOG_REL, mod.STATUS_REL], check=True, capture_output=True)
            subprocess.run(
                ["git", "-C", str(repo), "commit", "-q", "-m", "atomic doctrine + status update"],
                check=True,
                capture_output=True,
            )
            post_commit_findings = mod.verify_project_status(repo)
            self.assertTrue(dirty_findings)
            self.assertEqual(post_commit_findings, [])
            self.assertIn("D14", updated)

    def test_03_p2_exact_149_line_page_passes(self) -> None:
        with temp_git_repo(branch="main", prefix="project-status-test-") as repo:
            _populate_synthetic_repo(repo)
            _pad_to_exact_lines(repo, 149)
            self.assertEqual(mod.verify_project_status(repo), [])


def _bind_mutation_case(index: int, label: str, mutate: Callable[[Path], None], expect: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        with temp_git_repo(branch="main", prefix="project-status-test-") as repo:
            _populate_synthetic_repo(repo)
            mutate(repo)
            findings = mod.verify_project_status(repo)
            self.assertTrue(
                any(expect in f for f in findings),
                f"expected {expect!r}, got {findings}",
            )

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(BuildProjectStatusTest, method_name, _test)


for _idx, (_label, _mutate, _expect) in enumerate(MUTATION_CASES, 4):
    _bind_mutation_case(_idx, _label, _mutate, _expect)


if __name__ == "__main__":
    unittest.main()
