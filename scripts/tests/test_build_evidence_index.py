"""Unittest suite for ``scripts/build_evidence_index.py``."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import tempfile
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, temp_git_repo, write_files

ensure_scripts_on_path()

import build_evidence_index as mod  # noqa: E402
from syzygy_gov.digest import sha256_text  # noqa: E402
from syzygy_gov.selftest import init_temp_git_repo  # noqa: E402
import subprocess  # noqa: E402

E = mod.EVIDENCE_PREFIX


def _fixture_inputs() -> tuple[dict[str, str], dict[str, str]]:
    bound_body = '{"commit": "abcdef1", "verdict": "PASS", "subject": "x/y.ts"}\n'
    bound_digest = sha256_text(bound_body)
    dig_body = '{"kind": "digest-only"}\n'
    dig_digest = sha256_text(dig_body)
    nested_body = "nested, named by digest only\n"
    nested_digest = sha256_text(nested_body)
    dual_body = '{"kind": "path-cited and digest-cited"}\n'
    dual_digest = sha256_text(dual_body)
    snapshot_row = json.dumps({k: None for k in mod.ROW_KEYS} | {"path": E + "snapped-2026-01-01.json"})
    files = {
        E + "bound-2026-01-01.json": bound_body,
        E + "gov-2026-01-01-v2.json": "{}\n",
        E + "code-2026-01-01.json": "{}\n",
        E + "raw-2026-01-01.json": "{}\n",
        E + "evraw-2026-01-01.json": "{}\n",
        E + "doc-2026-01-01.json": "{}\n",
        E + "digest-2026-01-01.json": dig_body,
        E + "evo-2026-01-01.json": "{}\n",
        E + "listed-2026-01-01.json": "{}\n",
        E + "lonely-2026-01-01-final.json": "{}\n",
        E + "twotail-v3-final.json": "{}\n",
        E + "wrapped-2026-01-01.json": "{}\n",
        E + "stem-only-2026-01-01.json": "{}\n",
        E + "selfnamed-2026-01-01.json": '{"path": "docs/evidence/selfnamed-2026-01-01.json"}\n',
        E + "snapped-2026-01-01.json": "{}\n",
        E + "fam/r1/deep.log": "x\n",
        E + "fam/r1/nested.json": nested_body,
        E + "fam/README.md": "Subject: the fam run\nReviewed commit: 1234567abc\n**Verdict:** CONFIRM\n\nsee `r1/deep.log` and evo-2026-01-01.json.\n",
        E + "fam/HISTORY-1-RAW.md": "cites evraw-2026-01-01.json\n",
        E + "other/main-changed.txt": "docs/evidence/listed-2026-01-01.json\nscripts/tool.py\n",
        E + "pointed-2026-01-01.json": "{}\n",
        E + "fam/POINTER.txt": "pointed-2026-01-01.json\n",
        E + "other/KEPT.sha256": f"{dig_digest.upper()}  ./copy\n",
        ".syzygy/decisions/ACT.md": f"digest {bound_digest}\n`docs/evidence/gov-2026-01-01-v2.json`\n",
        "scripts/tool.py": "# reads docs/evidence/code-2026-01-01.json\n",
        "docs/reviews/R-1-RAW.md": f"Anchor: raw-2026-01-01.json:3\n| `nested.json` | `{nested_digest}` |\n",
        "docs/README.md": "See doc-2026-01-01.json. And `docs/evidence/wrapped-2026-01-01.\njson` here. And stem-only-2026-01-01 only.\n",
        "docs/retention/SNAPSHOT.jsonl": snapshot_row + "\n",
        E + "dual-2026-01-01.json": dual_body,
        E + "other/KEPT2.sha256": f"{dual_digest}  dual-2026-01-01.json\n",
        E + "mixed-target-2026-01-01.json": "{}\n",
        E + "other/mixed.txt": "docs/evidence/mixed-target-2026-01-01.json\nsome prose on a second line\n",
        E + "spec-target-2026-01-01.json": "{}\n",
        "openspec/changes/x/spec.md": "cites spec-target-2026-01-01.json\n",
        E + "subj-obj-2026-01-01.json": '{"subject": {"path": "a/b.ts"}}\n',
        E + "subj-bad-2026-01-01.json": '{"subject": {"path": 3}}\n',
        E + "commits-2026-01-01.json": '{"commit": "NOTHEX", "head": "def5678", "headCommit": "1234abc"}\n',
        E + "empty-a-2026-01-01.json": "",
        E + "empty-b-2026-01-01.json": "",
        "docs/EMPTY.md": f"the empty input digest {mod.EMPTY_SHA256}\n",
        E + "dirfam/r1/inside.json": "x\n",
        E + "dirfam/r1/other.json": "y\n",
        E + "dirfam/top.json": "z\n",
        "docs/NOTES.md": "see the runs under `dirfam/r1/` only\n",
        E + "dirself/a.json": "x\n",
        E + "dirself/NOTE.txt": "this is the dirself/ run\n",
    }
    links = {E + "link-2026-01-01.json": "code-2026-01-01.json"}
    return files, links


def _rows(root: Path) -> dict[str, dict]:
    text, _ = mod.build(root)
    return {r["path"]: r for r in map(json.loads, text.splitlines())}


class BuildEvidenceIndexTest(unittest.TestCase):
    fixture_dir: Path
    rows: dict[str, dict]
    first_text: str

    @classmethod
    def setUpClass(cls) -> None:
        files, links = _fixture_inputs()
        cls.fixture_dir = Path(tempfile.mkdtemp(prefix="evidence-index-test-"))
        init_temp_git_repo(cls.fixture_dir)
        write_files(cls.fixture_dir, files=files, links=links)
        subprocess.run(["git", "-C", str(cls.fixture_dir), "add", "-A"], check=True, capture_output=True)
        cls.first_text, _ = mod.build(cls.fixture_dir)
        cls.rows = {r["path"]: r for r in map(json.loads, cls.first_text.splitlines())}

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.fixture_dir, ignore_errors=True)

    def _rel(self, name: str) -> str:
        return self.rows[E + name]["reliance"]

    def test_01_act_bound_digest_in_governed_file(self) -> None:
        self.assertEqual(self._rel("bound-2026-01-01.json"), "act-bound")

    def test_02_governed_citer_path_in_syzygy(self) -> None:
        self.assertEqual(self._rel("gov-2026-01-01-v2.json"), "governed-citer")

    def test_03_code_reference_path_in_scripts(self) -> None:
        self.assertEqual(self._rel("code-2026-01-01.json"), "code-reference")

    def test_04_raw_review_citer_basename_in_raw_md(self) -> None:
        self.assertEqual(self._rel("raw-2026-01-01.json"), "raw-review-citer")

    def test_05_raw_review_citer_under_docs_evidence(self) -> None:
        self.assertEqual(self._rel("evraw-2026-01-01.json"), "raw-review-citer")

    def test_06_docs_citer_basename_in_docs_readme(self) -> None:
        self.assertEqual(self._rel("doc-2026-01-01.json"), "docs-citer")

    def test_07_digest_cited_uppercase_in_sibling_manifest(self) -> None:
        self.assertEqual(self._rel("digest-2026-01-01.json"), "digest-cited")

    def test_08_digest_cited_nested_file_named_in_raw(self) -> None:
        self.assertEqual(self._rel("fam/r1/nested.json"), "digest-cited")

    def test_09_evidence_only_cited_from_inside_docs_evidence(self) -> None:
        self.assertEqual(self._rel("evo-2026-01-01.json"), "evidence-only")

    def test_10_listed_only_named_in_path_dump(self) -> None:
        self.assertEqual(self._rel("listed-2026-01-01.json"), "listed-only")

    def test_11_evidence_only_one_token_file_without_slash_not_listing(self) -> None:
        self.assertEqual(self._rel("pointed-2026-01-01.json"), "evidence-only")

    def test_12_none_no_citer(self) -> None:
        self.assertEqual(self._rel("lonely-2026-01-01-final.json"), "none")

    def test_13_wrapped_code_span_joins_across_line_break(self) -> None:
        self.assertEqual(self._rel("wrapped-2026-01-01.json"), "docs-citer")

    def test_14_stem_without_extension_is_not_citation(self) -> None:
        self.assertEqual(self._rel("stem-only-2026-01-01.json"), "none")

    def test_15_same_directory_relative_path_cites(self) -> None:
        self.assertEqual(self._rel("fam/r1/deep.log"), "evidence-only")

    def test_16_self_citation_by_path_does_not_count(self) -> None:
        self.assertEqual(self._rel("selfnamed-2026-01-01.json"), "none")

    def test_17_index_snapshot_is_not_citer(self) -> None:
        self.assertEqual(self._rel("snapped-2026-01-01.json"), "none")

    def test_18_symlink_is_not_a_row(self) -> None:
        self.assertNotIn(E + "link-2026-01-01.json", self.rows)

    def test_19_family_date_and_version_tokens_cut(self) -> None:
        self.assertEqual(self.rows[E + "gov-2026-01-01-v2.json"]["family"], "gov")
        self.assertEqual(self.rows[E + "lonely-2026-01-01-final.json"]["family"], "lonely")

    def test_20_family_every_trailing_version_token_cut(self) -> None:
        self.assertEqual(self.rows[E + "twotail-v3-final.json"]["family"], "twotail")

    def test_21_family_nested_file_takes_its_directory(self) -> None:
        self.assertEqual(self.rows[E + "fam/r1/deep.log"]["family"], "fam")

    def test_22_json_fields_subject_commit_verdict(self) -> None:
        b = self.rows[E + "bound-2026-01-01.json"]
        self.assertEqual((b["subject"], b["commit"], b["verdict"]), ("x/y.ts", "abcdef1", "PASS"))

    def test_23_markdown_fields_subject_commit_verdict(self) -> None:
        m = self.rows[E + "fam/README.md"]
        self.assertEqual((m["subject"], m["commit"], m["verdict"]), ("the fam run", "1234567abc", "CONFIRM"))

    def test_24_digest_cited_outranks_evidence_only(self) -> None:
        self.assertEqual(self._rel("dual-2026-01-01.json"), "digest-cited")

    def test_25_listing_needs_every_line_bare(self) -> None:
        self.assertEqual(self._rel("mixed-target-2026-01-01.json"), "evidence-only")

    def test_26_openspec_is_governed_citer(self) -> None:
        self.assertEqual(self._rel("spec-target-2026-01-01.json"), "governed-citer")

    def test_27_json_subject_object_string_path(self) -> None:
        self.assertEqual(self.rows[E + "subj-obj-2026-01-01.json"]["subject"], "a/b.ts")

    def test_28_json_subject_object_non_string_path_is_null(self) -> None:
        self.assertIsNone(self.rows[E + "subj-bad-2026-01-01.json"]["subject"])

    def test_29_json_commit_first_valid_key_wins(self) -> None:
        self.assertEqual(self.rows[E + "commits-2026-01-01.json"]["commit"], "def5678")

    def test_30_empty_input_digest_cites_no_file(self) -> None:
        self.assertEqual(self._rel("empty-a-2026-01-01.json"), "none")
        self.assertEqual(self._rel("empty-b-2026-01-01.json"), "none")

    def test_31_directory_named_covers_subtree(self) -> None:
        self.assertEqual(self._rel("dirfam/r1/inside.json"), "directory-named")
        self.assertEqual(self._rel("dirfam/r1/other.json"), "directory-named")

    def test_32_directory_named_sibling_above_stays_none(self) -> None:
        self.assertEqual(self._rel("dirfam/top.json"), "none")

    def test_33_directory_named_citer_inside_does_not_count(self) -> None:
        self.assertEqual(self._rel("dirself/a.json"), "none")
        self.assertEqual(self._rel("dirself/NOTE.txt"), "none")

    def test_34_one_row_per_tracked_regular_file_under_docs_evidence(self) -> None:
        self.assertEqual(len(self.rows), 38)

    def test_35_byte_stable_on_rerun(self) -> None:
        self.assertEqual(mod.build(self.fixture_dir)[0], self.first_text)

    def test_36_removed_citation_changes_class(self) -> None:
        files, links = _fixture_inputs()
        with temp_git_repo(files=files, links=links, stage_only=True, prefix="evidence-index-mut-") as root:
            (root / "docs/README.md").write_text("nothing here\n", encoding="utf-8")
            self.assertEqual(_rows(root)[E + "doc-2026-01-01.json"]["reliance"], "none")


if __name__ == "__main__":
    unittest.main()
