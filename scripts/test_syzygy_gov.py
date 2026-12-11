#!/usr/bin/env python3
"""Focused unit tests for the stdlib-only scripts/syzygy_gov package."""

from __future__ import annotations

import ast
import io
import json
import pathlib
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from syzygy_gov import battery, digest, gitio, manifest, package, patch, report, selftest  # noqa: E402

#: Frozen Python 3.10 standard-library top-level module allowlist so tests
#: running on Python 3.11–3.14 reject all post-3.10 stdlib additions
#: (``tomllib``, ``annotationlib``, ``compression``, ``_zstd``, etc.).
PY310_STDLIB_ALLOWLIST = frozenset({
    "__future__", "_abc", "_aix_support", "_ast", "_bisect", "_blake2",
    "_bootsubprocess", "_bz2", "_codecs", "_codecs_cn", "_codecs_hk",
    "_codecs_iso2022", "_codecs_jp", "_codecs_kr", "_codecs_tw",
    "_collections", "_collections_abc", "_compat_pickle", "_compression",
    "_contextvars", "_crypt", "_csv", "_ctypes", "_curses", "_curses_panel",
    "_datetime", "_dbm", "_decimal", "_elementtree", "_functools", "_gdbm",
    "_hashlib", "_heapq", "_imp", "_io", "_json", "_locale", "_lsprof",
    "_lzma", "_markupbase", "_md5", "_msi", "_multibytecodec",
    "_multiprocessing", "_opcode", "_operator", "_osx_support", "_overlapped",
    "_pickle", "_posixshmem", "_posixsubprocess", "_py_abc", "_pydecimal",
    "_pyio", "_queue", "_random", "_scproxy", "_sha1", "_sha256", "_sha3",
    "_sha512", "_signal", "_sitebuiltins", "_socket", "_sqlite3", "_sre",
    "_ssl", "_stat", "_statistics", "_string", "_strptime", "_struct",
    "_symtable", "_thread", "_threading_local", "_tkinter", "_tracemalloc",
    "_uuid", "_warnings", "_weakref", "_weakrefset", "_winapi", "_zoneinfo",
    "abc", "aifc", "antigravity", "argparse", "array", "ast", "asynchat",
    "asyncio", "asyncore", "atexit", "audioop", "base64", "bdb", "binascii",
    "binhex", "bisect", "builtins", "bz2", "cProfile", "calendar", "cgi",
    "cgitb", "chunk", "cmath", "cmd", "code", "codecs", "codeop",
    "collections", "colorsys", "compileall", "concurrent", "configparser",
    "contextlib", "contextvars", "copy", "copyreg", "crypt", "csv", "ctypes",
    "curses", "dataclasses", "datetime", "dbm", "decimal", "difflib", "dis",
    "distutils", "doctest", "email", "encodings", "ensurepip", "enum",
    "errno", "faulthandler", "fcntl", "filecmp", "fileinput", "fnmatch",
    "fractions", "ftplib", "functools", "gc", "genericpath", "getopt",
    "getpass", "gettext", "glob", "graphlib", "grp", "gzip", "hashlib",
    "heapq", "hmac", "html", "http", "idlelib", "imaplib", "imghdr", "imp",
    "importlib", "inspect", "io", "ipaddress", "itertools", "json", "keyword",
    "lib2to3", "linecache", "locale", "logging", "lzma", "mailbox", "mailcap",
    "marshal", "math", "mimetypes", "mmap", "modulefinder", "msilib",
    "msvcrt", "multiprocessing", "netrc", "nis", "nntplib", "nt", "ntpath",
    "nturl2path", "numbers", "opcode", "operator", "optparse", "os",
    "ossaudiodev", "pathlib", "pdb", "pickle", "pickletools", "pipes",
    "pkgutil", "platform", "plistlib", "poplib", "posix", "posixpath",
    "pprint", "profile", "pstats", "pty", "pwd", "py_compile", "pyclbr",
    "pydoc", "pydoc_data", "pyexpat", "queue", "quopri", "random", "re",
    "readline", "reprlib", "resource", "rlcompleter", "runpy", "sched",
    "secrets", "select", "selectors", "shelve", "shlex", "shutil", "signal",
    "site", "smtpd", "smtplib", "sndhdr", "socket", "socketserver", "spwd",
    "sqlite3", "sre_compile", "sre_constants", "sre_parse", "ssl", "stat",
    "statistics", "string", "stringprep", "struct", "subprocess", "sunau",
    "symtable", "sys", "sysconfig", "syslog", "tabnanny", "tarfile",
    "telnetlib", "tempfile", "termios", "textwrap", "this", "threading",
    "time", "timeit", "tkinter", "token", "tokenize", "trace", "traceback",
    "tracemalloc", "tty", "turtle", "turtledemo", "types", "typing",
    "unicodedata", "unittest", "urllib", "uu", "uuid", "venv", "warnings",
    "wave", "weakref", "webbrowser", "winreg", "winsound", "wsgiref",
    "xdrlib", "xml", "xmlrpc", "zipapp", "zipfile", "zipimport", "zlib",
    "zoneinfo",
})


def _non_310_imports(source: str, filename: str, allowed: frozenset[str]) -> list[str]:
    """Return any top-level imports in ``source`` outside ``allowed``."""
    tree = ast.parse(source, filename=filename)
    bad: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                top = alias.name.split(".")[0]
                if top not in allowed:
                    bad.append(top)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            top = node.module.split(".")[0]
            if top not in allowed:
                bad.append(top)
    return bad


class StdlibBoundaryTest(unittest.TestCase):
    def _allowed(self) -> frozenset[str]:
        return (PY310_STDLIB_ALLOWLIST & set(sys.stdlib_module_names)) | {"syzygy_gov"}

    def test_package_uses_python_310_stdlib_only(self) -> None:
        pkg_dir = SCRIPTS_DIR / "syzygy_gov"
        allowed = self._allowed()
        py_files = sorted(pkg_dir.glob("*.py"))
        self.assertEqual(
            [p.name for p in py_files],
            [
                "__init__.py",
                "battery.py",
                "digest.py",
                "gitio.py",
                "manifest.py",
                "package.py",
                "patch.py",
                "report.py",
                "selftest.py",
            ],
        )
        for py_file in py_files:
            bad = _non_310_imports(
                py_file.read_text(encoding="utf-8"), str(py_file), allowed
            )
            self.assertEqual(
                bad, [], f"{py_file.name} imports non-3.10-stdlib modules: {bad}"
            )

    def test_rejects_post_310_stdlib_and_third_party_modules(self) -> None:
        allowed = self._allowed()
        for post_310 in ("tomllib", "annotationlib", "compression", "_zstd"):
            self.assertNotIn(post_310, allowed)
            self.assertEqual(
                _non_310_imports(f"import {post_310}\n", "<mutant>", allowed),
                [post_310],
            )
        self.assertEqual(
            _non_310_imports("from compression import zstd\nimport yaml\n", "<mutant>", allowed),
            ["compression", "yaml"],
        )


class BatteryManifestTest(unittest.TestCase):
    def test_parse_battery_text_valid_and_invalid(self) -> None:
        raw = json.dumps({
            "schema": battery.SCHEMA_VERSION,
            "stages": [
                {
                    "name": "core",
                    "commands": [
                        {"name": "c1", "command": "python3   scripts/a.py  --check"},
                        {"name": "o1", "command": "git tag --list 'doctrine-*'", "kind": "orientation"},
                    ],
                },
            ],
        })
        stages, findings = battery.parse_battery_text(raw)
        self.assertEqual(findings, [])
        self.assertEqual(len(stages), 1)
        self.assertEqual(stages[0].commands[0].command, "python3 scripts/a.py --check")

        bad_kind = json.dumps({
            "schema": battery.SCHEMA_VERSION,
            "stages": [{"name": "core", "commands": [{"name": "c1", "command": "python3 a.py", "kind": "invalid"}]}],
        })
        _st, bad_findings = battery.parse_battery_text(bad_kind)
        self.assertTrue(any("invalid kind" in f for f in bad_findings))

        no_py = json.dumps({
            "schema": battery.SCHEMA_VERSION,
            "stages": [{"name": "core", "commands": [{"name": "c1", "command": "echo hi"}]}],
        })
        _st2, no_py_findings = battery.parse_battery_text(no_py)
        self.assertTrue(any("zero python3 checks" in f for f in no_py_findings))


class DigestTest(unittest.TestCase):
    def test_hex_text_and_file_match_known_vector(self) -> None:
        empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        self.assertEqual(digest.sha256_hex(b""), empty)
        self.assertEqual(digest.sha256_text(""), empty)
        self.assertEqual(
            digest.git_blob_oid(b"hello\n"),
            b"ce013625030ba8dba906f756967f9e9ca394464a",
        )
        payload = b"syzygy-gov\n" * 8000
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "blob.bin"
            p.write_bytes(payload)
            self.assertEqual(digest.sha256_file(p), digest.sha256_hex(payload))
            self.assertEqual(digest.sha256_file(p, chunk_size=17), digest.sha256_hex(payload))


class ManifestTest(unittest.TestCase):
    def test_parse_and_format_manifest_rows_round_trip(self) -> None:
        subjects = [pathlib.Path("a.md"), pathlib.Path("dir/b.md")]
        bodies = {subjects[0]: b"alpha\n", subjects[1]: b"beta\n"}
        rendered = manifest.format_manifest_rows(subjects, bodies)
        rows = manifest.parse_manifest_rows("# header\n" + rendered)
        self.assertEqual(
            rows,
            [(digest.sha256_hex(b"alpha\n"), "a.md"), (digest.sha256_hex(b"beta\n"), "dir/b.md")],
        )

    def test_strip_fenced_code_and_finding_extraction(self) -> None:
        raw = (
            "## Findings\n"
            "1. Real finding one.\n"
            "```md\n"
            "2. Fenced example.\n"
            "## Next\n"
            "```\n"
            "**Finding 3 — Bold finding**\n"
            "## Summary\n"
            "4. Outside findings section.\n"
        )
        section = manifest.raw_findings_section(raw, "## Findings")
        self.assertEqual(manifest.finding_number_set(section, label="review"), {1, 3})
        with self.assertRaises(ValueError):
            manifest.finding_number_set("1. A\n1. Duplicate\n", label="review")
        with self.assertRaises(ValueError):
            manifest.raw_findings_section(raw, None)
        with self.assertRaises(ValueError):
            manifest.raw_findings_section(raw, "## Missing")

    def test_rows_hash_tree_and_later_rows(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            subj = root / "subject.md"
            subj.write_bytes(b"v2\n")
            m1 = pathlib.Path("m1.txt")
            v1_sha = digest.sha256_hex(b"v1\n")
            v2_sha = digest.sha256_hex(b"v2\n")
            (root / m1).write_text(f"{v1_sha}  subject.md\n", encoding="utf-8")
            self.assertFalse(manifest.rows_hash_tree(root, m1))
            later_rec, later_man = next(iter(manifest.VERSIONED_LATER.values()))
            (root / later_rec).parent.mkdir(parents=True, exist_ok=True)
            (root / later_man).parent.mkdir(parents=True, exist_ok=True)
            (root / later_rec).write_text("signed\n", encoding="utf-8")
            (root / later_man).write_text(f"{v2_sha}  subject.md\n", encoding="utf-8")
            self.assertTrue(manifest.rows_hash_tree(root, m1))
            self.assertFalse(manifest.rows_hash_tree(root, m1, package_guard=lambda _r, _p: False))

    def test_d10_manifest_parsing_and_targets(self) -> None:
        rel = manifest.D10_PROPOSED + ".syzygy/governance/contracts/rfcs/RFC-0001/a.md.proposed"
        self.assertEqual(
            manifest.d10_targets(rel),
            [
                ".syzygy/governance/contracts/rfcs/RFC-0001/a.md",
                ".syzygy/governance/contracts/candidates/rfcs/RFC-0001/a.md",
            ],
        )
        pkg, base = manifest.parse_d10_manifest(
            "# comment\n[package]\n"
            + f"{'a' * 64}  p.md\n"
            + "[base]\n"
            + "absent  t.md\n"
        )
        self.assertEqual(pkg, {"p.md": "a" * 64})
        self.assertEqual(base, {"t.md": "absent"})
        with self.assertRaises(ValueError):
            manifest.parse_d10_manifest("bad line\n")

    def test_adoption_table_rows_and_date_validation(self) -> None:
        self.assertTrue(manifest.valid_adoption_date("2026-11-18"))
        self.assertFalse(manifest.valid_adoption_date("2026-02-30"))
        self.assertFalse(manifest.valid_adoption_date("2026/11/18"))
        doc = "\n".join([
            manifest.ADOPTION_LEDGER_TITLE,
            "",
            "```md",
            manifest.ADOPTION_TABLE_HEADER,
            manifest.ADOPTION_TABLE_DIVIDER,
            "| A-0 | 2026-01-01 | `aaaaaaa` | fenced | why | rev | — |",
            "```",
            manifest.ADOPTION_TABLE_HEADER,
            manifest.ADOPTION_TABLE_DIVIDER,
            "| A-1 | 2026-11-18 | `bbbbbbb` | real | why | rev | — |",
            "<!-- comment stops later tables -->",
            "| A-2 | 2026-11-19 | `ccccccc` | ignored | why | rev | — |",
        ])
        self.assertEqual(
            manifest.adoption_table_rows_text(doc),
            ["| A-1 | 2026-11-18 | `bbbbbbb` | real | why | rev | — |"],
        )


class GitioAndPatchTest(unittest.TestCase):
    def test_git_reader_history_archive_and_patch_round_trip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp) / "repo"
            selftest.init_temp_git_repo(root, branch="main")
            target = root / "doc.md"
            v1 = b"line one\n\nline two\n"
            v2 = b"line one\n\nline two updated\n"
            target.write_bytes(v1)
            gitio.run_git(root, "add", "doc.md", check=True)
            gitio.run_git(root, "commit", "-q", "-m", "v1", check=True)
            c1 = gitio.resolve_rev("HEAD", root)

            target.write_bytes(v2)
            gitio.run_git(root, "commit", "-qam", "v2", check=True)

            reader, cache = gitio.make_git_reader(c1, root)
            self.assertEqual(reader("doc.md"), v1)
            self.assertIsNone(reader("missing.md"))
            self.assertIn("doc.md", cache)
            self.assertEqual(gitio.git_stdout_lines(root, "rev-parse", "--short", c1), [c1[:7]])
            self.assertIsNone(gitio.git_bytes(root, "rev-parse", "--verify", "deadbeef"))

            revs = gitio.git_history(root)("doc.md")
            self.assertEqual(len(revs), 2)
            self.assertEqual(revs[0][1], v2.decode("utf-8"))
            self.assertEqual(revs[1][1], v1.decode("utf-8"))

            dest = pathlib.Path(tmp) / "archive"
            dest.mkdir()
            rc, err = gitio.extract_git_archive(root, c1, dest)
            self.assertEqual(rc, 0, err)
            self.assertEqual((dest / "doc.md").read_bytes(), v1)

            diff_text = patch.unified_patch(pathlib.Path("doc.md"), v1, v2)
            self.assertNotIn("\n \n", diff_text)
            pdir = pathlib.Path(tmp) / "patches"
            pdir.mkdir()
            pfile = pdir / "01-doc.patch"
            pfile.write_text(diff_text, encoding="utf-8")
            self.assertEqual(patch.patch_files(pdir), [pfile])
            self.assertEqual(patch.patch_target(pfile), pathlib.Path("doc.md"))
            applied = patch.apply_patches({pathlib.Path("doc.md"): v1}, [pfile])
            self.assertEqual(applied[pathlib.Path("doc.md")], v2)
            self.assertEqual(
                patch.package_patches(pathlib.Path(tmp), "patches"),
                {"doc.md": ["patches/01-doc.patch"]},
            )


class ReportAndSelftestHelpersTest(unittest.TestCase):
    def test_raw_review_and_gfm_table_helpers(self) -> None:
        self.assertTrue(report.is_raw_review("docs/reviews/R-EXAMPLE-1-RAW.md"))
        self.assertFalse(report.is_raw_review("docs/reviews/R-EXAMPLE-1.md"))
        self.assertTrue(
            report.is_raw_review(
                ".syzygy/governance/contracts/candidates/round-1/reviews/r1.md"
            )
        )
        lines = ["| Col A | Col B |", "| --- | :---: |", "| x \\| y | z |"]
        self.assertEqual(report.gfm_table_start(lines, 0, [False, False, False]), 2)
        self.assertIsNone(report.gfm_table_start(lines, 0, [True, False, False]))
        self.assertEqual(report.gfm_row_cells(lines[2]), ("x \\| y", "z"))
        self.assertTrue(report.gfm_data_row("   plain continuation"))
        self.assertFalse(report.gfm_data_row("    indented code"))

    def test_reconciliation_report_and_spec_delta_parser(self) -> None:
        rep = report.ReconciliationReport()
        rep.add("R1", "check one", 3, [])
        rep.add("R2", "check two", 2, ["bad row"], note="strict")
        rep.warn("R3", "advisory", 1, ["note"])
        self.assertEqual(rep.failed, {"R2"})
        self.assertIn("FAIL  R2  check two — 2 examined, 1 findings — strict", rep.lines)
        self.assertIn("WARN  R3  advisory — 1 examined, 1 findings", rep.lines)

        spec = (
            "## ADDED Requirements\n"
            "### Requirement: Foo\n"
            "#### Scenario: S1\n"
            "#### Scenario: S2\n"
            "## MODIFIED Requirements\n"
            "### Requirement: Bar\n"
            "#### Scenario: S3\n"
        )
        delta = report.parse_spec_delta_regex(spec, "spec.md")
        self.assertEqual([(r.name, r.scenario_count) for r in delta.added], [("Foo", 2)])
        self.assertEqual([(r.name, r.scenario_count) for r in delta.modified], [("Bar", 1)])
        self.assertEqual(delta.section_kinds(), {"ADDED", "MODIFIED"})
        with self.assertRaises(report.ScenarioCountError):
            report.parse_spec_delta_regex("no sections here\n", "empty.md")

    def test_selftest_refused_assert_raises_and_expect_runner(self) -> None:
        self.assertEqual(selftest.refused(lambda: (_ for _ in ()).throw(ValueError("boom"))), "boom")
        self.assertIsNone(selftest.refused(lambda: 42))
        self.assertEqual(
            selftest.assert_raises(lambda: (_ for _ in ()).throw(ValueError("bad input")), match="bad"),
            "bad input",
        )
        with self.assertRaises(AssertionError):
            selftest.assert_raises(lambda: "ok")
        buf = io.StringIO()
        with redirect_stdout(buf):
            runner = selftest.ExpectRunner()
            runner.expect("good", True, 1)
            runner.expect("bad", False, 2)
        self.assertEqual((runner.total, runner.failed), (2, 1))
        self.assertEqual(buf.getvalue(), "ok    good: 1\nFAIL  bad: 2\n")


class PatchPackageTest(unittest.TestCase):
    def test_descriptor_validation_and_registry(self) -> None:
        descriptors = package.list_descriptors()
        ids = [package.PackageDescriptor.from_json(p).id for p in descriptors]
        self.assertEqual(
            ids,
            [
                "polaris-dossier-local-agent-mode-v1-7",
                "pwb-behavior-contract-repin-tree-framing",
                "pwb-registry-loaded-profile-amendment",
            ],
        )
        base_valid = {
            "schema": package.DESCRIPTOR_SCHEMA,
            "id": "valid-pkg",
            "candidate_dir": "candidates/valid",
            "subjects": [{"key": "s", "path": "a.md", "patch": "a.md.patch"}],
            "manifest": {"path": "candidates/valid/M.txt", "format": "sha256_manifest"},
        }
        self.assertEqual(package.PackageDescriptor.from_dict(base_valid).id, "valid-pkg")
        for bad in (
            {**base_valid, "schema": "wrong/1"},
            {**base_valid, "candidate_dir": "../escape"},
            {**base_valid, "candidate_dir": "/abs/path"},
            {**base_valid, "subjects": [{"key": "dup", "path": "a.md"}, {"key": "dup", "path": "b.md"}]},
            {**base_valid, "manifest": {"format": "sha256_manifest"}},
            {**base_valid, "version_chain": {"versions": [{"version": "1.0", "status": "performed", "record": "../bad.md"}]}},
        ):
            with self.assertRaises(ValueError):
                package.PackageDescriptor.from_dict(bad)

    def test_lifecycle_states_operations_and_rule6_mutations(self) -> None:
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = package.engine_selftest()
        self.assertEqual(rc, 0, buf.getvalue())
        self.assertIn("0 failing", buf.getvalue())

        # Also verify noop patch rejection & stray non-.patch file rejection
        with tempfile.TemporaryDirectory() as tmp:
            tree = pathlib.Path(tmp)
            subj = pathlib.Path("doc.md")
            cand = pathlib.Path("cand/noop")
            man = cand / "MANIFEST.txt"
            (tree / subj).write_bytes(b"hello\n")
            (tree / cand / "proposed").mkdir(parents=True)
            (tree / cand / "proposed/doc.md.patch").write_text(
                "--- a/doc.md\n+++ b/doc.md\n@@ -1 +1 @@\n-hello\n+hello\n",
                encoding="utf-8",
            )
            desc = package.PackageDescriptor.from_dict(
                {
                    "schema": package.DESCRIPTOR_SCHEMA,
                    "id": "noop-test",
                    "candidate_dir": cand.as_posix(),
                    "subjects": [{"key": "doc", "path": subj.as_posix(), "patch": "doc.md.patch"}],
                    "manifest": {"path": man.as_posix(), "format": "sha256_manifest"},
                    "base_resolution": {"mode": "direct", "allow_noop": False, "exact_patch_population": True},
                }
            )
            pkg = package.PatchPackage(desc, root=tree)
            built = pkg.build()
            assert built.manifest_text is not None
            (tree / man).write_text(built.manifest_text, encoding="utf-8")
            findings, _ = pkg.verify()
            self.assertTrue(any("changes nothing" in f for f in findings), findings)

            (tree / cand / "proposed/stray.txt").write_text("stray\n", encoding="utf-8")
            pop_findings = pkg.patch_population_findings()
            self.assertTrue(any("population" in f for f in pop_findings), pop_findings)

    def test_migrated_descriptors_golden_byte_identity(self) -> None:
        repo_root = SCRIPTS_DIR.parent
        import build_polaris_dossier_local_agent_mode_v1_7 as v17
        import build_pwb_behavior_contract_repin_tree_framing as tf
        import build_pwb_registry_loaded_profile_amendment as lp

        # 1. repin-tree-framing & 2. loaded-profile over replayed pre-act base
        with tempfile.TemporaryDirectory() as tmp:
            clean = pathlib.Path(tmp) / "clean"
            tf._scratch(clean)
            tf_built = tf.PACKAGE.build(clean)
            tf_committed = (repo_root / tf.OUT).read_text(encoding="utf-8")
            self.assertEqual(tf_built.manifest_text, tf_committed)
            self.assertEqual(tf.check(clean), [])

            reg_base = (clean / tf.SUBJECTS[0].path).read_bytes()
            lp_built = lp.PACKAGE.build(repo_root, base_overrides={lp.SUBJECT: reg_base})
            lp_committed = (repo_root / lp.OUT).read_text(encoding="utf-8")
            self.assertEqual(lp_built.manifest_text, lp_committed)
            spec_text = (repo_root / lp.SPEC).read_text(encoding="utf-8")
            lp_count, lp_failures = lp.run_domain_selftest(
                reg_base, lp_built.proposed[lp.SUBJECT], spec_text, include_behaviour=False
            )
            self.assertGreaterEqual(lp_count, 100)
            self.assertEqual(lp_failures, [])

        # Unified v1.7 check path through PatchPackage & non-archived domain selftest
        self.assertEqual(v17.check(repo_root), v17.PACKAGE.verify(repo_root)[0])
        v17_buf = io.StringIO()
        with redirect_stdout(v17_buf):
            self.assertEqual(v17.selftest(), 0, v17_buf.getvalue())
        self.assertIn("0 failing", v17_buf.getvalue())

        # 3. polaris-dossier-local-agent-mode-v1-7 over drafted base commit 243467c5f
        cand = repo_root / ".syzygy/governance/contracts/candidates/polaris-dossier-local-agent-mode-v1-7"
        committed_subjects = (cand / "PROPOSED-SUBJECTS.json").read_text(encoding="utf-8")
        orig_subjects = [
            ("spec", "openspec/changes/polaris-dossier-local-agent-mode/specs/polaris-generation/spec.md", "spec.md.patch"),
            ("design", "openspec/changes/polaris-dossier-local-agent-mode/design.md", "design.md.patch"),
            ("proposal", "openspec/changes/polaris-dossier-local-agent-mode/proposal.md", "proposal.md.patch"),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            scratch = pathlib.Path(tmp)
            raw = json.loads(
                (SCRIPTS_DIR / "syzygy_gov/descriptors/polaris-dossier-local-agent-mode-v1-7.json").read_text(
                    encoding="utf-8"
                )
            )
            raw["subjects"] = [{"key": k, "path": p, "patch": pf} for k, p, pf in orig_subjects]
            raw["delta"]["spec_path"] = orig_subjects[0][1]
            v17_pkg = package.PatchPackage(package.PackageDescriptor.from_dict(raw), root=scratch)
            for _k, rel, pf in orig_subjects:
                blob = gitio.git_show_blob(repo_root, "243467c5f", rel)
                self.assertIsNotNone(blob, f"missing base blob 243467c5f:{rel}")
                assert blob is not None
                (scratch / rel).parent.mkdir(parents=True, exist_ok=True)
                (scratch / rel).write_bytes(blob)
                (scratch / v17_pkg.descriptor.proposed_dir / pf).parent.mkdir(parents=True, exist_ok=True)
                (scratch / v17_pkg.descriptor.proposed_dir / pf).write_bytes(
                    (cand / "proposed" / pf).read_bytes()
                )
            v17_built = v17_pkg.build(scratch)
            self.assertEqual(v17_built.manifest_text, committed_subjects)
            spec_rel = pathlib.Path(orig_subjects[0][1])
            aff = package.compute_affected_ids(v17_built.base[spec_rel], v17_built.proposed[spec_rel])
            delta_text = (cand / "SEMANTIC-DELTA.md").read_text(encoding="utf-8")
            self.assertIn(f"```affected-ids\n{aff}```", delta_text)

        # CLI --list and --manifest-digest smoke check via cli_main
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(package.cli_main(["--list"]), 0)
        self.assertIn("pwb-behavior-contract-repin-tree-framing", out.getvalue())

    def test_pwb_requirement_amendment_bridge_compatibility(self) -> None:
        import pwb_requirement_amendment as pra

        self.assertIs(pra.Amendment, package.Amendment)
        self.assertIs(pra.all_orders_findings, package.all_orders_findings)
        with tempfile.TemporaryDirectory() as tmp:
            t = pathlib.Path(tmp)
            rel = pathlib.Path("fixture.txt")
            patches = pra._fixture_patches(t, rel, pra.ORDER_FIXTURE_PATCHES)
            self.assertEqual(pra.all_orders_findings(pra.ORDER_FIXTURE_BASE, patches[:1], rel), [])
            divergent = pra.all_orders_findings(pra.ORDER_FIXTURE_BASE, patches, rel)
            self.assertEqual(
                divergent,
                ["pending spec patches give 2 different results across the 2! application orders"],
            )


if __name__ == "__main__":
    unittest.main()
