"""Unittest suite for ``scripts/check_act_ledger.py``."""

from __future__ import annotations

from collections.abc import Callable
import copy
import json
from pathlib import Path
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id, temp_tree, write_text

ensure_scripts_on_path()

import build_act_ledger as ledger_builder  # noqa: E402
import check_act_ledger as mod  # noqa: E402
import d10_supersession  # noqa: E402
from syzygy_gov.digest import sha256_hex, sha256_text  # noqa: E402
from syzygy_gov.manifest import (  # noqa: E402
    ADOPTION_LEDGER_TITLE,
    ADOPTION_TABLE_DIVIDER,
    ADOPTION_TABLE_HEADER,
)

POC_REL = f"{d10_supersession.POC_CHANGE}/spec.md"
POC_V1_BYTES = b"poc pre-d10 body\n"


def _make_synthetic_repo(tmp: Path) -> tuple[Path, dict[str, object]]:
    """Build a minimal hermetic repository exercising every ledger predicate."""
    rec1_rel = f"{ledger_builder.DECISIONS_REL}/SAMPLE-FIRST-ACT.md"
    rec2_rel = f"{ledger_builder.DECISIONS_REL}/SAMPLE-SECOND-ACT.md"
    man2_rel = ".syzygy/governance/contracts/candidates/sample/MANIFEST.txt"
    raw2_rel = "docs/reviews/R-SAMPLE-1-RAW.md"
    subj_rel = "openspec/changes/sample/spec.md"
    arch_orig_rel = "openspec/changes/polaris-sample/spec.md"
    arch_dest_rel = "openspec/changes/archive/polaris-v1/polaris-sample/spec.md"

    rec1_text = "# Sample First Act\n\nDate: 2026-09-01\nProse binding v1.\n"
    rec2_text = "# Sample Second Act\n\nDate: 2026-09-10\nProse binding v2.\n"
    subj_v1_bytes = b"version 1 spec body\n"
    subj_v2_text = "version 2 spec body\n"
    poc_v2_text = "poc post-d10 adopted body\n"
    arch_text = "archived polaris v1 body\n"
    raw2_text = "Verdict: CONFIRM\n"
    man2_text = f"{sha256_text(subj_v2_text)}  {subj_rel}\n"

    blk1_body = (
        "## Sample First Act — 2026-09-01\n"
        f"Record: `{rec1_rel}`\n"
    )
    blk2_body = (
        "<!-- SAMPLE-SECOND:BEGIN -->\n"
        "## Sample Second Act — 2026-09-10\n"
        f"Record: `{rec2_rel}`\n"
        "<!-- SAMPLE-SECOND:END -->\n"
    )
    agg_text = f"# Acceptance Act Record\n\n{blk1_body}\n{blk2_body}"
    adoptions_text = (
        f"{ADOPTION_LEDGER_TITLE}\n\n"
        f"{ADOPTION_TABLE_HEADER}\n"
        f"{ADOPTION_TABLE_DIVIDER}\n"
        "| A-442 | 2026-11-29 | `deadbeef` | Archive polaris-v1 | Retired | git revert | — |\n"
    )

    write_text(tmp, rec1_rel, rec1_text)
    write_text(tmp, rec2_rel, rec2_text)
    write_text(tmp, man2_rel, man2_text)
    write_text(tmp, raw2_rel, raw2_text)
    write_text(tmp, subj_rel, subj_v2_text)
    write_text(tmp, POC_REL, poc_v2_text)
    write_text(tmp, arch_dest_rel, arch_text)
    write_text(tmp, ledger_builder.AGGREGATE_REL, agg_text)
    write_text(tmp, d10_supersession.ADOPTIONS, adoptions_text)

    ledger: dict[str, object] = {
        "schema": mod.SCHEMA_VERSION,
        "note": "Synthetic test ledger.",
        "aggregate_record": ledger_builder.AGGREGATE_REL,
        "entry_count": 2,
        "aggregate_block_count": 2,
        "dedicated_record_count": 2,
        "entries": [
            {
                "id": "sample-first-act",
                "order": 1,
                "record": {"path": rec1_rel, "sha256": sha256_text(rec1_text)},
                "aggregate_block": {
                    "kind": "heading",
                    "heading": "## Sample First Act — 2026-09-01",
                    "sha256": sha256_text(blk1_body),
                },
                "manifest": None,
                "review_raws": [],
                "subjects": [
                    {
                        "path": subj_rel,
                        "sha256": sha256_hex(subj_v1_bytes),
                        "disposition": "superseded",
                    },
                ],
                "superseded_by": ["sample-second-act"],
            },
            {
                "id": "sample-second-act",
                "order": 2,
                "record": {"path": rec2_rel, "sha256": sha256_text(rec2_text)},
                "aggregate_block": {
                    "kind": "marker",
                    "start_marker": "<!-- SAMPLE-SECOND:BEGIN -->",
                    "end_marker": "<!-- SAMPLE-SECOND:END -->",
                    "sha256": sha256_text(blk2_body),
                },
                "manifest": {"path": man2_rel, "sha256": sha256_text(man2_text)},
                "review_raws": [{"path": raw2_rel, "sha256": sha256_text(raw2_text)}],
                "subjects": [
                    {
                        "path": subj_rel,
                        "sha256": sha256_text(subj_v2_text),
                        "disposition": "current",
                    },
                    {
                        "path": POC_REL,
                        "sha256": sha256_hex(POC_V1_BYTES),
                        "disposition": "d10-adopted",
                    },
                    {
                        "path": arch_orig_rel,
                        "sha256": sha256_text(arch_text),
                        "disposition": "archived-polaris-v1",
                        "archive_path": arch_dest_rel,
                    },
                ],
                "superseded_by": [],
            },
        ],
    }
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")
    return tmp, ledger


def _ok_d10(_root: Path) -> str | None:
    return "recorded"


def _ok_poc(_root: Path, _chg: str) -> tuple[dict[str, bytes], list[str]] | None:
    return ({POC_REL: POC_V1_BYTES}, [])


def _mut_record_prose(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / f"{ledger_builder.DECISIONS_REL}/SAMPLE-FIRST-ACT.md"
    p.write_text(p.read_text(encoding="utf-8").replace("binding v1.", "binding v1!"), encoding="utf-8")


def _mut_subject_byte(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / "openspec/changes/sample/spec.md"
    p.write_text(p.read_text(encoding="utf-8") + "drift\n", encoding="utf-8")


def _mut_aggregate_block(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / ledger_builder.AGGREGATE_REL
    p.write_text(p.read_text(encoding="utf-8").replace("2026-09-10", "2026-09-11"), encoding="utf-8")


def _mut_superseded_empty(tmp: Path, ledger: dict[str, object]) -> None:
    ledger["entries"][0]["superseded_by"] = []  # type: ignore[index]
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")


def _mut_superseded_wrong_target(tmp: Path, ledger: dict[str, object]) -> None:
    ledger["entries"][1]["subjects"] = [  # type: ignore[index]
        s for s in ledger["entries"][1]["subjects"]  # type: ignore[index]
        if s["path"] != "openspec/changes/sample/spec.md"
    ]
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")


def _mut_superseded_cycle(tmp: Path, ledger: dict[str, object]) -> None:
    ledger["entries"][0]["superseded_by"] = ["sample-first-act"]  # type: ignore[index]
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")


def _mut_dangling_sibling_edge(tmp: Path, ledger: dict[str, object]) -> None:
    ledger["entries"][0]["superseded_by"] = ["sample-second-act", "ghost-entry"]  # type: ignore[index]
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")


def _mut_manifest_byte(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / ".syzygy/governance/contracts/candidates/sample/MANIFEST.txt"
    p.write_text(p.read_text(encoding="utf-8") + "# extra\n", encoding="utf-8")


def _mut_review_raw_byte(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / "docs/reviews/R-SAMPLE-1-RAW.md"
    p.write_text("Verdict: REVISE\n", encoding="utf-8")


def _mut_uncovered_record(tmp: Path, _ledger: dict[str, object]) -> None:
    write_text(tmp, f"{ledger_builder.DECISIONS_REL}/UNCOVERED-NEW-ACT.md", "# Uncovered\n")


def _mut_uncovered_agg_block(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / ledger_builder.AGGREGATE_REL
    p.write_text(
        p.read_text(encoding="utf-8") + "\n<!-- EXTRA-ACT:BEGIN -->\n## Extra\n<!-- EXTRA-ACT:END -->\n",
        encoding="utf-8",
    )


def _mut_missing_a442(tmp: Path, _ledger: dict[str, object]) -> None:
    write_text(tmp, d10_supersession.ADOPTIONS, f"{ADOPTION_LEDGER_TITLE}\n")


def _mut_fenced_fake_a442(tmp: Path, _ledger: dict[str, object]) -> None:
    fake = (
        f"{ADOPTION_LEDGER_TITLE}\n\n"
        "```md\n"
        f"{ADOPTION_TABLE_HEADER}\n"
        f"{ADOPTION_TABLE_DIVIDER}\n"
        "| A-442 | 2026-11-29 | `deadbeef` | Fake fenced row | Test | git revert | — |\n"
        "```\n"
        f"{ADOPTION_TABLE_HEADER}\n"
        f"{ADOPTION_TABLE_DIVIDER}\n"
        "| A-1 | 2026-11-18 | `aaaaaaaa` | Other row | Test | git revert | — |\n"
    )
    write_text(tmp, d10_supersession.ADOPTIONS, fake)


def _mut_missing_archive_path(tmp: Path, _ledger: dict[str, object]) -> None:
    (tmp / "openspec/changes/archive/polaris-v1/polaris-sample/spec.md").unlink()


def _mut_archive_bytes(tmp: Path, _ledger: dict[str, object]) -> None:
    p = tmp / "openspec/changes/archive/polaris-v1/polaris-sample/spec.md"
    p.write_text(p.read_text(encoding="utf-8") + "tampered archive\n", encoding="utf-8")


def _mut_schema_count(tmp: Path, ledger: dict[str, object]) -> None:
    ledger["entry_count"] = 999
    write_text(tmp, ledger_builder.LEDGER_REL, json.dumps(ledger, indent=2) + "\n")


CASES: tuple[
    tuple[
        str,
        Callable[[Path, dict[str, object]], None] | None,
        str | None,
        Callable[[Path], str | None],
        Callable[[Path, str], tuple[dict[str, bytes], list[str]] | None],
    ],
    ...,
] = (
    ("clean synthetic ledger passes", None, None, _ok_d10, _ok_poc),
    ("P3 mutated record prose fails", _mut_record_prose, "record digest mismatch", _ok_d10, _ok_poc),
    ("P6 mutated current subject fails", _mut_subject_byte, "subject digest mismatch", _ok_d10, _ok_poc),
    ("P4 mutated aggregate block fails", _mut_aggregate_block, "aggregate block digest mismatch", _ok_d10, _ok_poc),
    ("P7 superseded_by emptied fails", _mut_superseded_empty, "superseded_by is empty", _ok_d10, _ok_poc),
    (
        "P7 superseded path missing in successor fails",
        _mut_superseded_wrong_target,
        "no entry along superseded_by declares",
        _ok_d10,
        _ok_poc,
    ),
    ("P7 superseded_by non-later cycle fails", _mut_superseded_cycle, "non-later entry", _ok_d10, _ok_poc),
    (
        "P7 dangling superseded_by sibling edge fails",
        _mut_dangling_sibling_edge,
        "names unknown entry 'ghost-entry'",
        _ok_d10,
        _ok_poc,
    ),
    ("P5 mutated manifest fails", _mut_manifest_byte, "manifest digest mismatch", _ok_d10, _ok_poc),
    ("P5 mutated review raw fails", _mut_review_raw_byte, "review raw digest mismatch", _ok_d10, _ok_poc),
    ("P2 uncovered dedicated record fails", _mut_uncovered_record, "uncovered dedicated act record", _ok_d10, _ok_poc),
    ("P2 uncovered aggregate block fails", _mut_uncovered_agg_block, "uncovered aggregate block", _ok_d10, _ok_poc),
    ("P8 d10 not recorded fails", None, "D10 is not recorded", lambda _r: None, _ok_poc),
    (
        "P8 un-rowed post-D10 POC edit fails",
        None,
        "missing adoption row",
        _ok_d10,
        lambda _r, _c: ({POC_REL: POC_V1_BYTES}, ["missing adoption row"]),
    ),
    (
        "P8 POC anchor digest mismatch fails",
        None,
        "POC anchor digest mismatch",
        _ok_d10,
        lambda _r, _c: ({POC_REL: b"tampered anchor\n"}, []),
    ),
    ("P9 missing A-442 row fails", _mut_missing_a442, "adoption row A-442 is absent", _ok_d10, _ok_poc),
    ("P9 fenced fake A-442 row fails", _mut_fenced_fake_a442, "adoption row A-442 is absent", _ok_d10, _ok_poc),
    ("P9 deleted archive_path fails", _mut_missing_archive_path, "archive_path absent", _ok_d10, _ok_poc),
    ("P9 mutated archive_path bytes fail", _mut_archive_bytes, "archived-polaris-v1 digest mismatch", _ok_d10, _ok_poc),
    ("P1 tampered entry_count fails", _mut_schema_count, "entry_count mismatch", _ok_d10, _ok_poc),
)


class CheckActLedgerTest(unittest.TestCase):
    pass


def _bind_case(
    index: int,
    label: str,
    mutate: Callable[[Path, dict[str, object]], None] | None,
    expect_substr: str | None,
    d10_fn: Callable[[Path], str | None],
    poc_fn: Callable[[Path, str], tuple[dict[str, bytes], list[str]] | None],
) -> None:
    def _test(self: unittest.TestCase) -> None:
        with temp_tree(prefix="act-ledger-test-") as tmp:
            _tmp, ledger = _make_synthetic_repo(tmp)
            if mutate is not None:
                mutate(tmp, copy.deepcopy(ledger))
            findings = mod.verify_ledger(tmp, d10_state_fn=d10_fn, d10_amendment_fn=poc_fn)
            if expect_substr is None:
                self.assertEqual(findings, [])
            else:
                self.assertTrue(
                    any(expect_substr in f for f in findings),
                    f"expected {expect_substr!r}, got {findings}",
                )

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(CheckActLedgerTest, method_name, _test)


for _idx, _case in enumerate(CASES, 1):
    _bind_case(_idx, *_case)


if __name__ == "__main__":
    unittest.main()
