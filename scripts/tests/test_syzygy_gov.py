#!/usr/bin/env python3
"""Focused unit tests for the stdlib-only scripts/syzygy_gov package."""

from __future__ import annotations

import ast
import dataclasses
import io
import json
import pathlib
import re
import sys
import tempfile
import tokenize
import unittest
from contextlib import redirect_stderr, redirect_stdout

_TESTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import (  # noqa: E402
    REPO_ROOT,
    SCRIPTS_DIR,
    ensure_scripts_on_path,
    git_commit_all,
    init_temp_git_repo,
    repin_tree_framing_scratch,
)

ensure_scripts_on_path()

from syzygy_gov import (  # noqa: E402
    battery,
    digest,
    gitio,
    manifest,
    package,
    patch,
    recorder,
    report,
    selftest,
)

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


def _pre312_fstring_violations(source: str, filename: str) -> list[str]:
    """Return PEP-701 f-string constructs invalid on Python 3.10/3.11.

    On Python 3.10/3.11, ``ast.parse`` itself rejects PEP-701 f-strings with
    ``SyntaxError``. On Python 3.12+, where PEP-701 is enabled natively, walk
    ``tokenize.generate_tokens`` across ``FSTRING_START``/``FSTRING_END``
    boundaries so backslashes (including line continuations), comments, raw
    newlines in single-quoted f-strings, and reuse of any enclosing f-string's
    quote delimiter inside expression spans are rejected, including inside
    implicitly concatenated and nested f-strings.
    """
    try:
        ast.parse(source, filename=filename)
    except SyntaxError as exc:
        return [f"{filename}:{exc.lineno}: SyntaxError: {exc.msg}"]
    if sys.version_info < (3, 12):
        return []

    violations: list[str] = []
    lines = source.splitlines()
    # Each stack frame is [enclosing_quote, brace_depth].
    stack: list[list[object]] = []
    fstart = getattr(tokenize, "FSTRING_START", None)
    fmiddle = getattr(tokenize, "FSTRING_MIDDLE", None)
    fend = getattr(tokenize, "FSTRING_END", None)
    assert fstart is not None and fmiddle is not None and fend is not None
    prev_end: tuple[int, int] = (1, 0)

    for tok in tokenize.generate_tokens(io.StringIO(source).readline):
        lineno = tok.start[0]
        # Backslash line continuations inside {...} are consumed by tokenize;
        # check before any token-specific early continue (fstart, fend, '{', '}')
        # so continuations before '}', '{', or nested f-strings cannot bypass it.
        if any(int(d) > 0 for _, d in stack) and tok.type != fmiddle and prev_end[0] < lineno:
            for skipped_ln in range(prev_end[0], lineno):
                if skipped_ln - 1 < len(lines) and lines[skipped_ln - 1].rstrip("\r\n").endswith("\\"):
                    violations.append(
                        f"{filename}:{skipped_ln}: line-continuation backslash in f-string expression"
                    )
        if tok.type == fstart:
            for q, depth in stack:
                if depth > 0 and q and q in tok.string:
                    violations.append(
                        f"{filename}:{lineno}: matching quote {q!r} in f-string expression: {tok.string!r}"
                    )
            m = re.search(r"('''|\"\"\"|'|\")$", tok.string)
            stack.append([m.group(1) if m else "", 0])
            prev_end = tok.end
            continue
        if tok.type == fend:
            if stack:
                stack.pop()
            for q, depth in stack:
                if depth > 0 and q and q in tok.string:
                    violations.append(
                        f"{filename}:{lineno}: matching quote {q!r} in f-string expression: {tok.string!r}"
                    )
            prev_end = tok.end
            continue
        if not stack:
            prev_end = tok.end
            continue

        top_q, top_depth = stack[-1]
        if tok.type == tokenize.OP and tok.string == "{":
            stack[-1][1] = int(top_depth) + 1
            prev_end = tok.end
            continue
        if tok.type == tokenize.OP and tok.string == "}" and int(top_depth) > 0:
            stack[-1][1] = int(top_depth) - 1
            prev_end = tok.end
            continue

        outer_active = [(q, int(d)) for q, d in stack[:-1] if int(d) > 0]
        top_active = int(top_depth) > 0
        if not top_active and not outer_active:
            prev_end = tok.end
            continue

        if tok.type == tokenize.COMMENT:
            violations.append(
                f"{filename}:{lineno}: comment in f-string expression: {tok.string!r}"
            )

        if "\\" in tok.string and (tok.type != fmiddle or bool(outer_active)):
            violations.append(
                f"{filename}:{lineno}: backslash in f-string expression: {tok.string!r}"
            )

        raw_nl_text = tok.string
        if tok.type == fmiddle and not outer_active:
            raw_nl_text = raw_nl_text.replace("\\\r\n", "").replace("\\\n", "")
        if tok.type in (tokenize.NL, tokenize.NEWLINE) or "\n" in raw_nl_text or "\r" in raw_nl_text:
            for q, d in stack:
                if int(d) > 0 and isinstance(q, str) and len(q) == 1:
                    violations.append(
                        f"{filename}:{lineno}: newline in single-quoted f-string expression"
                    )
                    break

        for q, d in stack:
            if int(d) > 0 and isinstance(q, str) and q and q in tok.string:
                if tok.type == fmiddle and not outer_active and q == top_q:
                    cleaned = re.sub(r"\\.", "", tok.string)
                    if q not in cleaned:
                        continue
                violations.append(
                    f"{filename}:{lineno}: matching quote {q!r} in f-string expression: {tok.string!r}"
                )

        prev_end = tok.end
    return violations


class StdlibBoundaryTest(unittest.TestCase):
    def _allowed(self, internal: frozenset[str] = frozenset({"syzygy_gov"})) -> frozenset[str]:
        return (PY310_STDLIB_ALLOWLIST & set(sys.stdlib_module_names)) | internal

    def test_package_uses_python_310_stdlib_only(self) -> None:
        gov_internal = frozenset({"syzygy_gov"})
        checks_internal = frozenset({"syzygy_gov", "governance_checks"})
        script_modules = frozenset(
            p.stem for p in SCRIPTS_DIR.glob("*.py") if not p.stem.startswith("test_")
        )
        tests_internal = frozenset({"syzygy_gov", "governance_checks", "support"}) | script_modules

        scan_groups = [
            (
                "scripts/syzygy_gov",
                sorted((SCRIPTS_DIR / "syzygy_gov").glob("*.py")),
                [
                    "__init__.py",
                    "battery.py",
                    "digest.py",
                    "gitio.py",
                    "manifest.py",
                    "package.py",
                    "patch.py",
                    "recorder.py",
                    "report.py",
                    "selftest.py",
                ],
                self._allowed(gov_internal),
            ),
            (
                "scripts/governance_checks",
                sorted((SCRIPTS_DIR / "governance_checks").glob("*.py")),
                [
                    "__init__.py",
                    "banners.py",
                    "battery_and_boundaries.py",
                    "common.py",
                    "contracts.py",
                    "currency.py",
                    "hygiene.py",
                    "links.py",
                    "measurements.py",
                    "meta.py",
                    "registry.py",
                    "substrate.py",
                    "vocabulary.py",
                ],
                self._allowed(checks_internal),
            ),
            (
                "scripts/check_governance.py",
                [SCRIPTS_DIR / "check_governance.py"],
                ["check_governance.py"],
                self._allowed(checks_internal),
            ),
            (
                "scripts/tests",
                sorted((SCRIPTS_DIR / "tests").glob("*.py")),
                [
                    "__init__.py",
                    "support.py",
                    "test_adoption_collisions.py",
                    "test_build_capability_1_spec_dependencies.py",
                    "test_build_directive_register.py",
                    "test_build_evidence_index.py",
                    "test_build_polaris_dossier_local_agent_mode_v1_7.py",
                    "test_build_polaris_explanation_spec_dependencies.py",
                    "test_build_polaris_project_wide_spec_dependencies.py",
                    "test_build_project_status.py",
                    "test_build_pwb_behavior_contract_repin_tree_framing.py",
                    "test_build_pwb_registry_loaded_profile_amendment.py",
                    "test_build_three_surface_poc_spec_dependencies.py",
                    "test_check_act_ledger.py",
                    "test_check_docs_review_campaign_partition.py",
                    "test_check_governance.py",
                    "test_check_merge_conflict_markers.py",
                    "test_check_polaris_explanation_spec.py",
                    "test_check_polaris_response_ceiling_reading.py",
                    "test_check_quotations.py",
                    "test_polaris_reading_plan.py",
                    "test_record_versioned_signoff.py",
                    "test_run_battery.py",
                    "test_spent_round_routing_behavior.py",
                    "test_syzygy_gov.py",
                    "test_syzygy_gov_package.py",
                    "test_syzygy_gov_recorder.py",
                ],
                self._allowed(tests_internal),
            ),
        ]

        total_scanned = 0
        for label, py_files, expected_names, allowed in scan_groups:
            self.assertEqual(
                [p.name for p in py_files],
                expected_names,
                f"Unexpected file membership in {label}",
            )
            for py_file in py_files:
                self.assertTrue(py_file.is_file(), f"Missing guarded file: {py_file}")
                src = py_file.read_text(encoding="utf-8")
                bad = _non_310_imports(src, str(py_file), allowed)
                self.assertEqual(
                    bad, [], f"{label}/{py_file.name} imports non-3.10-stdlib modules: {bad}"
                )
                fstr_bad = _pre312_fstring_violations(src, str(py_file))
                self.assertEqual(
                    fstr_bad,
                    [],
                    f"{label}/{py_file.name} uses PEP-701 f-strings unsupported on Python 3.10/3.11: {fstr_bad}",
                )
                total_scanned += 1
        self.assertEqual(total_scanned, 51)

    def test_rejects_pep701_fstrings(self) -> None:
        # Must catch backslashes, matching quotes (including implicit concat and
        # nested f-strings), comments, and single-quoted newlines inside f-string
        # expressions on both Python 3.10/3.11 (SyntaxError) and Python 3.12+.
        bad_backslash = 'x = f"a {fn(\'hi\\\\n\')}"\n'
        bad_quote = 'x = f"a {fn("hi")}"\n'
        bad_concat_quote = 'x = ("prefix " f"a {d["k"]}")\n'
        bad_comment = 'x = f"""a {(\n    1 # comment\n)}"""\n'
        bad_single_nl = 'x = f"a {(\n    1 + 2\n)}"\n'
        bad_line_cont = 'x = f"""a {1 + \\\n2}"""\n'
        bad_cont_single_rbrace = 'x = f"a {1 \\\n}"\n'
        bad_cont_triple_rbrace = 'x = f"""a {1 \\\n}"""\n'
        bad_cont_lbrace = 'x = f"""a {0 or \\\n{1: 2}}"""\n'
        bad_cont_nested_sq = 'x = f"""a { \\\nf\'b\'}"""\n'
        bad_cont_nested_dq = 'x = f\'\'\'a { \\\nf"b"}\'\'\'\n'
        bad_cont_after_fend = 'x = f"""a {f\'b\' \\\n}"""\n'
        good_fstr = (
            's = "hi\\n"\n'
            'x = f"a {fn(s)}"\n'
            'y = f"""a {d["k"]}"""\n'
            'z1 = f"a \\\n{1}"\n'
            'z2 = f"""{1:a \\\nb}"""\n'
            'z3 = f"""{1:a \\\n}"""\n'
            'z4 = f"{1:a \\\n}"\n'
        )
        self.assertTrue(_pre312_fstring_violations(bad_backslash, "<mutant-bs>"))
        self.assertTrue(_pre312_fstring_violations(bad_quote, "<mutant-q>"))
        self.assertTrue(_pre312_fstring_violations(bad_concat_quote, "<mutant-concat-q>"))
        self.assertTrue(_pre312_fstring_violations(bad_comment, "<mutant-comment>"))
        self.assertTrue(_pre312_fstring_violations(bad_single_nl, "<mutant-nl>"))
        self.assertTrue(_pre312_fstring_violations(bad_line_cont, "<mutant-cont>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_single_rbrace, "<mutant-cont-srb>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_triple_rbrace, "<mutant-cont-trb>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_lbrace, "<mutant-cont-lb>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_nested_sq, "<mutant-cont-nsq>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_nested_dq, "<mutant-cont-ndq>"))
        self.assertTrue(_pre312_fstring_violations(bad_cont_after_fend, "<mutant-cont-fend>"))
        self.assertEqual(_pre312_fstring_violations(good_fstr, "<good>"), [])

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
        # Verify noop patch rejection & stray non-.patch file rejection
        # (full 25+9 engine & order fixtures live in test_syzygy_gov_package.py)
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
            repin_tree_framing_scratch(clean)
            tf_built = tf.PACKAGE.build(clean)
            tf_committed = (repo_root / tf.OUT).read_text(encoding="utf-8")
            self.assertEqual(tf_built.manifest_text, tf_committed)
            self.assertEqual(tf.check(clean), [])

            reg_base = (clean / tf.SUBJECTS[0].path).read_bytes()
            lp_built = lp.PACKAGE.build(repo_root, base_overrides={lp.SUBJECT: reg_base})
            lp_committed = (repo_root / lp.OUT).read_text(encoding="utf-8")
            self.assertEqual(lp_built.manifest_text, lp_committed)

        # Unified v1.7 check path through PatchPackage
        self.assertEqual(v17.check(repo_root), v17.PACKAGE.verify(repo_root)[0])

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


class ActRecorderTest(unittest.TestCase):
    def test_descriptor_catalogs_validate_strictly(self) -> None:
        vs = recorder.load_versioned_signoffs()
        pa = recorder.load_phrase_acts()
        self.assertEqual(len(vs), 28)
        self.assertEqual(len(pa), 7)

        with tempfile.TemporaryDirectory() as tmp:
            t = pathlib.Path(tmp)
            # Bad schema rejected
            bad_schema = t / "bad_schema.json"
            bad_schema.write_text(json.dumps({"schema": "wrong/1", "kind": "phrase_act", "entries": []}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "invalid catalog schema"):
                recorder.load_phrase_acts(bad_schema)
            with self.assertRaisesRegex(ValueError, "invalid catalog schema"):
                recorder.load_versioned_signoffs(bad_schema)

            # Wrong kind rejected
            bad_kind = t / "bad_kind.json"
            bad_kind.write_text(json.dumps({"schema": recorder.CATALOG_SCHEMA, "kind": "other", "entries": [{}]}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "expected kind"):
                recorder.load_phrase_acts(bad_kind)
            with self.assertRaisesRegex(ValueError, "expected kind"):
                recorder.load_versioned_signoffs(bad_kind)

            # Unknown key and bad adapter in versioned signoff rejected
            raw_vs = json.loads(recorder.VERSIONED_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_vs["entries"][0]["unknown_field"] = 1
            p_unk = t / "vs_unk.json"
            p_unk.write_text(json.dumps(raw_vs), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "unknown keys"):
                recorder.load_versioned_signoffs(p_unk)

            raw_vs2 = json.loads(recorder.VERSIONED_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_vs2["entries"][0]["builder"] = {"adapter": "bogus"}
            p_adp = t / "vs_adp.json"
            p_adp.write_text(json.dumps(raw_vs2), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "unknown builder adapter"):
                recorder.load_versioned_signoffs(p_adp)

            # Missing nested builder keys raise ValueError (not KeyError)
            for idx_mod, mut_builder in (
                (0, {"adapter": "legacy_manifest"}),
                (3, {"adapter": "tuple_manifest", "module": "m"}),
                (11, {"adapter": "bare_patch_package", "dep_module": "m"}),
            ):
                raw_m = json.loads(recorder.VERSIONED_CATALOG_PATH.read_text(encoding="utf-8"))
                raw_m["entries"][idx_mod]["builder"] = mut_builder
                pm = t / f"vs_missing_{idx_mod}.json"
                pm.write_text(json.dumps(raw_m), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "missing or invalid"):
                    recorder.load_versioned_signoffs(pm)

            # Unknown key, invalid layout, invalid aggregate.kind, invalid bind_target, missing nested review/section keys
            raw_pa = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_pa["entries"][0]["unknown_field"] = True
            pa_unk = t / "pa_unk.json"
            pa_unk.write_text(json.dumps(raw_pa), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "unknown keys"):
                recorder.load_phrase_acts(pa_unk)

            raw_pa2 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_pa2["entries"][0]["layout"] = "bogus_layout"
            pa_lay = t / "pa_lay.json"
            pa_lay.write_text(json.dumps(raw_pa2), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "invalid layout"):
                recorder.load_phrase_acts(pa_lay)

            raw_pa3 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_pa3["entries"][0]["aggregate"]["kind"] = "bogus_agg"
            pa_agg = t / "pa_agg.json"
            pa_agg.write_text(json.dumps(raw_pa3), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "invalid aggregate kind"):
                recorder.load_phrase_acts(pa_agg)

            raw_pa4 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            raw_pa4["entries"][0]["review"]["bind_target"] = "wrong_target"
            pa_bt = t / "pa_bt.json"
            pa_bt.write_text(json.dumps(raw_pa4), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "invalid review bind_target"):
                recorder.load_phrase_acts(pa_bt)

            raw_pa5 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            del raw_pa5["entries"][0]["review"]["path"]
            pa_rpath = t / "pa_rpath.json"
            pa_rpath.write_text(json.dumps(raw_pa5), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "missing or invalid"):
                recorder.load_phrase_acts(pa_rpath)

            raw_pa6 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            del raw_pa6["entries"][0]["review"]["require_commit"]
            pa_rrc = t / "pa_rrc.json"
            pa_rrc.write_text(json.dumps(raw_pa6), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "missing or non-boolean"):
                recorder.load_phrase_acts(pa_rrc)

            raw_pa7 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            # entry[2] is sectioned_ceremony
            raw_pa7["entries"][2]["sections"][0] = "not-a-dict"
            pa_sec = t / "pa_sec.json"
            pa_sec.write_text(json.dumps(raw_pa7), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "each section must be a JSON object"):
                recorder.load_phrase_acts(pa_sec)

            raw_pa8 = json.loads(recorder.PHRASE_CATALOG_PATH.read_text(encoding="utf-8"))
            del raw_pa8["entries"][2]["sections"][0]["heading"]
            pa_sh = t / "pa_sh.json"
            pa_sh.write_text(json.dumps(raw_pa8), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "missing or invalid"):
                recorder.load_phrase_acts(pa_sh)

    def test_migrated_clis_refuse_selftest_flag(self) -> None:
        import build_polaris_dossier_local_agent_mode_v1_7 as v17
        import build_pwb_behavior_contract_repin_tree_framing as tf
        import build_pwb_registry_loaded_profile_amendment as lp
        import record_versioned_signoff as rvs

        for label, entry in (
            ("syzygy_gov.package", package.cli_main),
            ("syzygy_gov.recorder", recorder.main),
            ("record_versioned_signoff", rvs.main),
            ("build_pwb_registry_loaded_profile_amendment", lp.main),
            ("build_pwb_behavior_contract_repin_tree_framing", tf.main),
            ("build_polaris_dossier_local_agent_mode_v1_7", v17.main),
        ):
            with self.subTest(cli=label):
                err = io.StringIO()
                with redirect_stderr(err), self.assertRaises(SystemExit) as ctx:
                    entry(["--selftest"])
                self.assertEqual(ctx.exception.code, 2, f"{label} --selftest exited {ctx.exception.code}")

    def test_golden_byte_identity_all_committed_shapes(self) -> None:
        import check_act_ledger

        repo_root = SCRIPTS_DIR.parent
        dec = repo_root / recorder.DECISIONS
        agg = recorder.aggregate_text(repo_root)

        # 1. ALL 27 committed *-SIGNOFF-v*.md records + 27 aggregate blocks + act_ledger.json parity
        ledger_data = json.loads((SCRIPTS_DIR / "syzygy_gov/act_ledger.json").read_text(encoding="utf-8"))
        ledger_by_record = {
            e["record"]["path"]: e for e in ledger_data["entries"] if e.get("record")
        }
        rendered_by_id: dict[str, dict[str, object]] = {}
        vs = recorder.load_versioned_signoffs()
        signoffs = sorted(dec.glob("*-SIGNOFF-v*.md"))
        self.assertEqual(len(signoffs), 27)
        for path in signoffs:
            txt = path.read_text(encoding="utf-8")
            fields = recorder.parse_record(txt)
            pkg_key = next(
                line.split(": ", 1)[1] for line in txt.splitlines() if line.startswith("Package: ")
            )
            ver = next(
                line.split(": ", 1)[1] for line in txt.splitlines() if line.startswith("Version: ")
            )
            pkg = recorder.package_for(vs, pkg_key, ver)
            self.assertIsNotNone(pkg, f"missing descriptor for {pkg_key}@{ver}")
            assert pkg is not None
            disp = None if fields["Disposition"] == "none" else fields["Disposition"]
            recorder.validate_inputs(ver, fields["Date"], fields["Owner selection"], pkg)
            commit, verdict = recorder.validate_review(
                repo_root, fields["Review"], disp, pkg.head_label, pkg.findings_end
            )
            self.assertEqual((commit, verdict), (fields["Reviewed commit"], fields["Review verdict"]))
            inst_vals = recorder.RECORDED_RE.findall(txt)
            instant = inst_vals[0] if (pkg.installed is not None and len(inst_vals) == 1) else None
            versions = recorder.recorded_versions(repo_root, pkg)
            latest = versions[-1] == tuple(int(x) for x in ver.split("."))
            repl_sha = None
            if pkg.installed is not None and not latest:
                shas = recorder.INSTALLED_SHA_LINE_RE.findall(txt)
                self.assertEqual(len(shas), 1)
                repl_sha = shas[0]
                assert pkg.replaced_bytes is not None
                self.assertEqual(digest.sha256_hex(pkg.replaced_bytes(repo_root)), repl_sha)
            rendered = recorder.render_record(
                pkg, ver, fields["Date"], fields["Owner selection"], fields["Review"],
                commit, verdict, disp, recorder.parse_options(pkg, txt),
                root=repo_root, instant=instant,
                rows=recorder.recorded_rows(pkg, txt), installed_sha=repl_sha,
            )
            self.assertEqual(txt, rendered, f"record mismatch: {path.name}")
            block = recorder.render_aggregate(pkg, ver, fields["Date"], fields["Review"], verdict, disp)
            self.assertEqual(agg.count(block), 1, f"aggregate block mismatch: {path.name}")
            lrow = recorder.render_versioned_ledger_row(
                repo_root, pkg, ver, rendered, block, fields["Review"]
            )
            lref = ledger_by_record[path.relative_to(repo_root).as_posix()]
            self.assertEqual(set(lrow.keys()), set(lref.keys()))
            self.assertEqual(lrow["id"], lref["id"])
            self.assertEqual(lrow["order"], lref["order"])
            self.assertEqual(lrow["record"], lref["record"])
            self.assertEqual(lrow["aggregate_block"], lref["aggregate_block"])
            self.assertEqual(lrow["manifest"], lref["manifest"], f"manifest mismatch: {path.name}")
            self.assertEqual(lrow["review_raws"], lref["review_raws"])
            self.assertEqual(lrow["subjects"], lref["subjects"], f"subjects mismatch: {path.name}")
            self.assertEqual(lrow["superseded_by"], lref["superseded_by"], f"superseded_by mismatch: {path.name}")
            for subj in lrow["subjects"]:
                self.assertIn(
                    subj.get("disposition"),
                    check_act_ledger.VALID_DISPOSITIONS,
                    f"invalid subject disposition in {path.name}: {subj}",
                )
            rendered_by_id[lrow["id"]] = lrow

        # 2. ALL 7 distinct phrase-act shapes (record + aggregate + ledger row parity vs act_ledger.json)
        pa = recorder.load_phrase_acts()
        self.assertEqual(len(pa), 7)
        for key, desc in sorted(pa.items()):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = recorder.check_phrase_act(repo_root, desc)
            self.assertEqual(rc, 0, f"{key} failed: {buf.getvalue()}")
            rec_txt = (repo_root / desc.record_path).read_text(encoding="utf-8")
            slots = recorder.parse_phrase_act_record(desc, rec_txt)
            _exp, man_sha = recorder.resolve_phrase_expected_digest(repo_root, desc)
            rev_sha = recorder.validate_phrase_review(repo_root, desc, man_sha)
            agg_blk = recorder.render_phrase_aggregate(
                desc, slots, record_text=rec_txt, manifest_sha=man_sha, review_sha=rev_sha
            )
            lrow = recorder.render_phrase_ledger_row(
                repo_root, desc, slots, rec_txt, agg_blk, man_sha
            )
            lref = ledger_by_record[desc.record_path.as_posix()]
            self.assertEqual(set(lrow.keys()), set(lref.keys()))
            self.assertEqual(lrow["id"], lref["id"])
            self.assertEqual(lrow["order"], lref["order"])
            self.assertEqual(lrow["record"], lref["record"])
            self.assertEqual(lrow["aggregate_block"], lref["aggregate_block"])
            self.assertEqual(lrow["manifest"], lref["manifest"], f"manifest mismatch: {key}")
            self.assertEqual(lrow["review_raws"], lref["review_raws"])
            self.assertEqual(lrow["subjects"], lref["subjects"], f"subjects mismatch: {key}")
            self.assertEqual(lrow["superseded_by"], lref["superseded_by"], f"superseded_by mismatch: {key}")
            for subj in lrow["subjects"]:
                self.assertIn(
                    subj.get("disposition"),
                    check_act_ledger.VALID_DISPOSITIONS,
                    f"invalid subject disposition in {key}: {subj}",
                )
            rendered_by_id[lrow["id"]] = lrow

        # 2b. Full check_act_ledger structural + cryptographic verification with all 34 rendered rows substituted
        self.assertEqual(len(rendered_by_id), 34)
        substituted_ledger = dict(ledger_data)
        substituted_ledger["entries"] = [
            rendered_by_id.get(e["id"], e) for e in ledger_data["entries"]
        ]
        with tempfile.TemporaryDirectory() as ltmp:
            tmp_ledger = pathlib.Path(ltmp) / "act_ledger.json"
            tmp_ledger.write_text(json.dumps(substituted_ledger, indent=2) + "\n", encoding="utf-8")
            ledger_findings = check_act_ledger.verify_ledger(
                repo_root, ledger_rel=str(tmp_ledger)
            )
        self.assertEqual(ledger_findings, [], f"check_act_ledger findings: {ledger_findings}")

        # 3. Structural audit of ALL 49 decisions/*-ACT.md files (41 phrase + 8 non-phrase)
        summary, audit_findings = recorder.audit_all_phrase_act_records(repo_root)
        self.assertEqual(audit_findings, [])
        self.assertEqual(summary["total_act_files"], 49)
        self.assertEqual(summary["phrase_act_files"], 41)
        self.assertEqual(summary["non_phrase_act_files"], 8)

    def test_every_review_and_record_predicate_fails_closed(self) -> None:
        # Input validation predicates
        with self.assertRaises(ValueError):
            recorder.validate_inputs("01.0", "2026-10-02", "Selected A")
        with self.assertRaises(ValueError):
            recorder.validate_inputs("1.0", "2026-1-2", "Selected A")
        with self.assertRaises(ValueError):
            recorder.validate_inputs("1.0", "2026-10-02", "line1\nline2")
        with self.assertRaises(ValueError):
            recorder.validate_inputs("1.0", "2026-10-02", "Sign " + "a" * 64)
        reg_pkg = recorder.load_versioned_signoffs()["public-git-source-acquisition-local-agent"]
        with self.assertRaises(ValueError):
            recorder.validate_inputs("1.0", "2026-10-02", "Selected v1.0 without extension", reg_pkg)

        # Head-binding predicates (4-line single, 6-line two-package, package digest)
        commit = "a" * 40
        sha = "b" * 64
        good_head = f"# R\nReviewed commit: {commit}\nManifest SHA-256: {sha}\nVerdict: CONFIRM\n"
        self.assertEqual(recorder.parse_head(good_head), (commit, "CONFIRM", sha))
        with self.assertRaises(ValueError):
            recorder.parse_head(f"# R\nReviewed commit: {commit}\nManifest SHA-256: {sha}\nVerdict: REVISE\n")
        with self.assertRaises(ValueError):
            recorder.parse_head(f"# R\nReviewed commit: {commit}\nManifest SHA-256: {sha}\nExtra line\nVerdict: CONFIRM\n")
        with self.assertRaisesRegex(ValueError, "carries both"):
            recorder.parse_head(f"Reviewed commit: {commit}\nManifest SHA-256: {sha}\nPackage digest: {sha}\nVerdict: CONFIRM\n")
        with self.assertRaises(ValueError):
            recorder.parse_phrase_review_head(
                f"Title: x\nVerdict: CONFIRM\nReviewer: a\nOther: b\nManifest SHA-256: {sha}\n",
                require_commit=False,
            )
        with self.assertRaisesRegex(ValueError, "must carry `Manifest SHA-256:`"):
            recorder.parse_phrase_review_head(
                f"# R\nReviewed commit: {commit}\nPackage digest: {sha}\nVerdict: CONFIRM\n",
                require_commit=True,
            )

        two_head = (
            f"# R\nReviewed commit: {commit}\n"
            f"PWB manifest SHA-256: {sha}\nPOC manifest SHA-256: {'c' * 64}\n"
            "PWB verdict: CONFIRM\nPOC verdict: CONFIRM WITH EXCEPTIONS\n"
        )
        self.assertEqual(recorder.parse_head(two_head, "PWB"), (commit, "CONFIRM", sha))
        with self.assertRaisesRegex(ValueError, "declares none"):
            recorder.parse_head(two_head, None)
        with self.assertRaisesRegex(ValueError, "carries no `OTHER`"):
            recorder.parse_head(two_head, "OTHER")
        with self.assertRaisesRegex(ValueError, "unlabelled"):
            recorder.parse_head(
                f"Reviewed commit: {commit}\n"
                f"PWB manifest SHA-256: {sha}\nPOC manifest SHA-256: {'c' * 64}\n"
                "PWB verdict: CONFIRM\nPOC verdict: CONFIRM\nVerdict: CONFIRM\n",
                "PWB",
            )

        # Findings, qualifier, unconsumed marks, recap, and token guards
        self.assertTrue(recorder.qualifier_allowed(", editorial"))
        self.assertFalse(recorder.qualifier_allowed(", blocking"))
        self.assertFalse(recorder.qualifier_allowed(" editorial"))
        with self.assertRaises(ValueError):
            recorder.review_findings("## Findings\n\n### Finding 1 — hidden (blocking)\n")
        with self.assertRaises(ValueError):
            recorder.review_findings("## Findings\n\n**Finding 1 — a** (note, blocking)\n")
        recap_body = "## Findings\n\n**Finding 1 — a** (note)\n\n**Recap**\n\n1. old\n"
        self.assertEqual(recorder.review_findings(recap_body, "**Recap**"), {1: "note"})
        with self.assertRaises(ValueError):
            recorder.review_findings(recap_body + "**Finding 2 — leaked** (note)\n", "**Recap**")
        self.assertTrue(recorder.names_token("Reviewed `foo-bar`.", "foo-bar"))
        self.assertFalse(recorder.names_token("Reviewed `foo-bar-v2`.\n```\nfoo-bar\n```\n", "foo-bar"))

        # Phrase string & prose_numbered disposition checks
        self.assertEqual(recorder.parse_phrase_string(f"ADOPT X: {sha}", "ADOPT X"), ("ADOPT X", sha))
        with self.assertRaises(ValueError):
            recorder.parse_phrase_string(f"WRONG X: {sha}", "ADOPT X")
        with self.assertRaises(ValueError):
            recorder.parse_phrase_string("ADOPT X: not-a-sha", "ADOPT X")

        # Validate review + prose_numbered disposition failures in temp tree
        with tempfile.TemporaryDirectory() as tmp:
            t = pathlib.Path(tmp)
            man = t / "MANIFEST.txt"
            man.write_text(f"{sha}  target.json\n", encoding="utf-8")
            msha = digest.sha256_file(man)
            raw = t / "docs/reviews/R-RAW.md"
            raw.parent.mkdir(parents=True)
            raw.write_text(
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {msha}\n"
                "Verdict: CONFIRM WITH EXCEPTIONS\n\n"
                "## Findings\n\n**Finding 1 — n** (note)\n",
                encoding="utf-8",
            )
            disp = t / "DISP.md"
            disp.write_text("No raw citation.\n1. **Note one.**\n", encoding="utf-8")
            desc = recorder.PhraseActDescriptor(
                key="k", title="T", record_path=recorder.DECISIONS / "K-ACT.md",
                layout="flat_mirror", phrase_prefix="ADOPT K",
                digest_source="manifest_row", manifest_path=pathlib.Path("MANIFEST.txt"),
                digest_target="target.json", has_date=False, has_instant=False,
                has_exact_digest_header=False, headers=(),
                phrase_intro="Intro:", body_paragraphs=("Body.",),
                aggregate=recorder.PhraseAggregateSpec(kind="marker_mirror", marker="K"),
                review=recorder.PhraseReviewSpec(
                    path="docs/reviews/R-RAW.md", disposition="DISP.md",
                    disposition_mode="prose_numbered", require_commit=True,
                    validate_findings=True, bind_target="manifest_file",
                ),
            )
            with self.assertRaisesRegex(ValueError, "does not cite"):
                recorder.validate_phrase_review(t, desc, msha)
            disp.write_text("Cites `docs/reviews/R-RAW.md`.\n1. **One**\n2. **Extra**\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "do not match"):
                recorder.validate_phrase_review(t, desc, msha)
            disp.write_text("Cites `docs/reviews/R-RAW.md`.\n1. **One**\n", encoding="utf-8")
            self.assertEqual(recorder.validate_phrase_review(t, desc, msha), digest.sha256_file(raw))

            # Finding 2: prose_numbered must fail closed on zero findings AND on blocking findings
            raw_zero = (
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {msha}\n"
                "Verdict: CONFIRM WITH EXCEPTIONS\n\n## Findings\n\nNo findings.\n"
            )
            raw.write_text(raw_zero, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "no countable finding"):
                recorder.validate_phrase_review(t, desc, msha)

            raw_blk = (
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {msha}\n"
                "Verdict: CONFIRM WITH EXCEPTIONS\n\n## Findings\n\n**Finding 1 — bad** (blocking)\n"
            )
            raw.write_text(raw_blk, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "non-note findings"):
                recorder.validate_phrase_review(t, desc, msha)

            raw_confirm_blk = (
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {msha}\n"
                "Verdict: CONFIRM\n\n## Findings\n\n**Finding 1 — bad** (blocking)\n"
            )
            raw.write_text(raw_confirm_blk, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "contradicts"):
                recorder.validate_phrase_review(t, desc, msha)

            # Finding 2: standard mode with require_commit=False + validate_findings=True works without Reviewed commit
            std_nocommit_desc = dataclasses.replace(
                desc,
                review=recorder.PhraseReviewSpec(
                    path="docs/reviews/R-RAW.md", disposition="STD-DISP.md",
                    disposition_mode="standard", require_commit=False,
                    validate_findings=True, bind_target="manifest_file",
                ),
            )
            (t / "STD-DISP.md").write_text(
                "Reviewed record: docs/reviews/R-RAW.md\n\n### 1 — note\n\nRetained.\n",
                encoding="utf-8",
            )
            raw.write_text(
                f"Title: Review\nManifest SHA-256: {msha}\nVerdict: CONFIRM WITH EXCEPTIONS\nReviewer: a\n\n"
                "## Findings\n\n**Finding 1 — n** (note)\n",
                encoding="utf-8",
            )
            self.assertEqual(recorder.validate_phrase_review(t, std_nocommit_desc, msha), digest.sha256_file(raw))
            raw.write_text(
                f"Title: Review\nManifest SHA-256: {msha}\nVerdict: CONFIRM WITH EXCEPTIONS\nReviewer: a\n\n"
                "## Findings\n\nNo findings.\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "no countable finding"):
                recorder.validate_phrase_review(t, std_nocommit_desc, msha)

            # Finding 3: duplicate manifest rows refused by resolve_phrase_expected_digest
            dup_man = t / "DUP-MANIFEST.txt"
            dup_man.write_text(f"{sha}  target.json\n{sha}  target.json\n", encoding="utf-8")
            dup_desc = dataclasses.replace(desc, manifest_path=pathlib.Path("DUP-MANIFEST.txt"))
            with self.assertRaisesRegex(ValueError, "holds 2 rows"):
                recorder.resolve_phrase_expected_digest(t, dup_desc)

            # Bare CONFIRM contradicting blocking finding fails
            raw.write_text(
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {msha}\nVerdict: CONFIRM\n\n"
                "## Findings\n\n**Finding 1 — bad** (blocking)\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "contradicts"):
                recorder.validate_review(t, "docs/reviews/R-RAW.md", None)

            # Direct unit pins for parse_phrase_act_record, validate_phrase_review, and check_phrase_act
            sec_desc = recorder.PhraseActDescriptor(
                key="k-sec", title="T", record_path=recorder.DECISIONS / "K-SEC-ACT.md",
                layout="sectioned_ceremony", phrase_prefix="ADOPT K",
                digest_source="manifest_file", manifest_path=pathlib.Path("MANIFEST.txt"),
                has_date=True, has_instant=True, instant_label="Recorded at (UTC)",
                has_exact_digest_header=True,
                headers=(("Date", "{date}"), ("Recorded at (UTC)", "{instant}"), ("Exact digest (SHA-256)", "`{digest}`")),
                sections=(recorder.PhraseSectionSpec(heading="Ceremony", kind="template", body="```text\n{phrase}\n```"),),
                aggregate=recorder.PhraseAggregateSpec(kind="marker_mirror", marker="K-SEC"),
                review=recorder.PhraseReviewSpec(
                    path="docs/reviews/R-RAW.md", require_commit=True,
                    validate_findings=False, bind_target="manifest_file",
                ),
            )
            with self.assertRaisesRegex(ValueError, "does not match expected"):
                recorder.parse_phrase_act_record(
                    sec_desc,
                    f"# T\n\nDate: 2026-10-02\n\nRecorded at (UTC): 2026-10-02T10:00:00Z\n\n"
                    f"Exact digest (SHA-256): `{msha}`\n\n```text\nWRONG K: {msha}\n```\n",
                )
            with self.assertRaisesRegex(ValueError, "carries 2"):
                recorder.parse_phrase_act_record(
                    sec_desc,
                    f"# T\n\nDate: 2026-10-02\n\nRecorded at (UTC): 2026-10-02T10:00:00Z\n\n"
                    f"Exact digest (SHA-256): `{msha}`\nExact digest (SHA-256): `{msha}`\n\n"
                    f"```text\nADOPT K: {msha}\n```\n",
                )
            with self.assertRaisesRegex(ValueError, "disagrees with phrase digest"):
                recorder.parse_phrase_act_record(
                    sec_desc,
                    f"# T\n\nDate: 2026-10-02\n\nRecorded at (UTC): 2026-10-02T10:00:00Z\n\n"
                    f"Exact digest (SHA-256): `{'e' * 64}`\n\n```text\nADOPT K: {msha}\n```\n",
                )
            with self.assertRaisesRegex(ValueError, "does not match `Date`"):
                recorder.parse_phrase_act_record(
                    sec_desc,
                    f"# T\n\nDate: 2026-10-02\n\nRecorded at (UTC): 2026-10-03T10:00:00Z\n\n"
                    f"Exact digest (SHA-256): `{msha}`\n\n```text\nADOPT K: {msha}\n```\n",
                )
            raw.write_text(
                f"# R\nReviewed commit: {commit}\nManifest SHA-256: {'1' * 64}\nVerdict: CONFIRM\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "does not equal manifest SHA-256"):
                recorder.validate_phrase_review(t, sec_desc, msha)

            # Direct check_phrase_act & record_phrase_act pins
            (t / recorder.DECISIONS).mkdir(parents=True, exist_ok=True)
            (t / recorder.AGGREGATE_REL).write_text("# Record\n", encoding="utf-8")
            plain_desc = dataclasses.replace(sec_desc, review=None)
            buf_dt = io.StringIO()
            with redirect_stdout(buf_dt):
                self.assertEqual(
                    recorder.record_phrase_act(
                        t, plain_desc, f"ADOPT K: {msha}",
                        date="2026-10-02", instant="2026-10-03T10:00:00Z",
                    ),
                    1,
                )
            self.assertIn("must fall on --date", buf_dt.getvalue())

            buf = io.StringIO()
            with redirect_stdout(buf):
                self.assertEqual(
                    recorder.record_phrase_act(
                        t, plain_desc, f"ADOPT K: {msha}",
                        date="2026-10-02", instant="2026-10-02T10:00:00Z",
                    ),
                    0,
                )
            # Duplicate aggregate block must trigger exact copies != 1 error message
            orig_agg = (t / recorder.AGGREGATE_REL).read_text(encoding="utf-8")
            (t / recorder.AGGREGATE_REL).write_text(orig_agg + "\n" + orig_agg, encoding="utf-8")
            buf_dup = io.StringIO()
            with redirect_stdout(buf_dup):
                self.assertEqual(recorder.check_phrase_act(t, plain_desc), 1)
            self.assertIn("appears 2 time(s)", buf_dup.getvalue())
            (t / recorder.AGGREGATE_REL).write_text(orig_agg, encoding="utf-8")

            # Mutate manifest on disk while record + aggregate still match old digest -> ONLY slots.digest != expected_digest catches it!
            man.write_text(f"{sha}  tampered.json\n", encoding="utf-8")
            buf_man = io.StringIO()
            with redirect_stdout(buf_man):
                self.assertEqual(recorder.check_phrase_act(t, plain_desc), 1)
            self.assertIn("does not equal expected manifest", buf_man.getvalue())

            # Negative fixtures for audit_all_phrase_act_records
            (t / recorder.DECISIONS / "BAD-HDR-ACT.md").write_text(
                f"# Bad hdr\n\nExact digest (SHA-256): `{'e' * 64}`\n\n```text\nADOPT BAD: {msha}\n```\n",
                encoding="utf-8",
            )
            _sum_bad, audit_errs = recorder.audit_all_phrase_act_records(t)
            self.assertTrue(any("!= phrase digest" in e for e in audit_errs), audit_errs)
            self.assertTrue(any("absent from" in e for e in audit_errs), audit_errs)

            # Versioned sign-off check_versioned_signoff copies != 1 pin:
            # add a second marker block with a *differing* body so agg.count(exact_block) == 1
            # while copies == 2 — ONLY `copies != 1` catches it!
            with tempfile.TemporaryDirectory() as vs_dir:
                vt = pathlib.Path(vs_dir)
                init_temp_git_repo(vt)
                (vt / recorder.DECISIONS).mkdir(parents=True, exist_ok=True)
                (vt / recorder.AGGREGATE_REL).write_text("# Record\n", encoding="utf-8")
                (vt / "pkg/s").mkdir(parents=True, exist_ok=True)
                (vt / "pkg/s/STUB-MANIFEST.txt").write_text("bytes\n", encoding="utf-8")
                s_sha = digest.sha256_file(vt / "pkg/s/STUB-MANIFEST.txt")
                c_sha = git_commit_all(vt, "init")
                r_rel = "docs/reviews/R-S-RAW.md"
                (vt / r_rel).parent.mkdir(parents=True, exist_ok=True)
                (vt / r_rel).write_text(
                    f"# Review — s-pkg\nReviewed commit: {c_sha}\nManifest SHA-256: {s_sha}\n"
                    "Verdict: CONFIRM\n\n## Findings\n\nNo findings.\n",
                    encoding="utf-8",
                )
                spkg = recorder.Package(
                    key="s-pkg", title="S pkg", kind="behavior amendment",
                    candidate=pathlib.Path("pkg/s"), record_stem="S-PKG",
                    check=lambda r: [],
                    apply=lambda r: ((r / "applied.txt").write_text("ok\n", encoding="utf-8"), 0)[1],
                    applied=lambda r: (r / "applied.txt").is_file(),
                    subject=pathlib.Path("pkg/s/STUB-MANIFEST.txt"),
                )
                with redirect_stdout(io.StringIO()):
                    self.assertEqual(
                        recorder.record_versioned_signoff(
                            vt, spkg, "1.0", "2026-10-02", 'Selected "v1.0"', r_rel, None
                        ),
                        0,
                    )
                start_m, end_m = recorder.block_markers(spkg, "1.0")
                cur_agg = (vt / recorder.AGGREGATE_REL).read_text(encoding="utf-8")
                (vt / recorder.AGGREGATE_REL).write_text(
                    cur_agg + f"\n{start_m}\n## Altered duplicate\n{end_m}\n",
                    encoding="utf-8",
                )
                buf_vdup = io.StringIO()
                with redirect_stdout(buf_vdup):
                    self.assertEqual(recorder.check_versioned_signoff(vt, spkg, "1.0"), 1)
                self.assertIn("aggregate copies=2", buf_vdup.getvalue())

    def test_cli_and_record_versioned_signoff_facade_parity(self) -> None:
        import record_versioned_signoff as rvs

        self.assertIs(rvs.Package, recorder.Package)
        self.assertIs(rvs.check, recorder.check_versioned_signoff)
        self.assertIs(rvs.render_record, recorder.render_record)
        self.assertIs(rvs.render_aggregate, recorder.render_aggregate)
        self.assertIs(rvs.review_findings, recorder.review_findings)
        self.assertIs(rvs.validate_disposition, recorder.validate_disposition)
        self.assertEqual(sorted(rvs.real_packages().keys()), sorted(recorder.load_versioned_signoffs().keys()))

        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = recorder.main(["--list"])
        self.assertEqual(rc, 0)
        self.assertIn("versioned_signoff (28 descriptors):", buf.getvalue())
        self.assertIn("phrase_act (7 descriptors):", buf.getvalue())

        buf2 = io.StringIO()
        with redirect_stdout(buf2):
            rc2 = recorder.main(["--render", "contract-readability-restyle"])
        self.assertEqual(rc2, 0)
        rendered_json = json.loads(buf2.getvalue())
        self.assertEqual(rendered_json["key"], "contract-readability-restyle")
        self.assertEqual(
            rendered_json["record_sha256"],
            digest.sha256_file(
                SCRIPTS_DIR.parent / ".syzygy/governance/decisions/CONTRACT-READABILITY-RESTYLE-ADOPTION-ACT.md"
            ),
        )


if __name__ == "__main__":
    unittest.main()
