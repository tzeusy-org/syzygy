#!/usr/bin/env python3
"""Hermetic Git fixtures for the recorded-draft adoption boundary."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import pwb_recorded_draft_provenance as prov


class AdoptionTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory(prefix="pwb-draft-adoption-")
        self.addCleanup(scratch.cleanup)
        self.repo = Path(scratch.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "user.name", "PWB fixture")
        self.git("config", "commit.gpgsign", "false")
        self.git("config", "tag.gpgsign", "false")
        for path in (prov.REGISTRY, prov.POLICY, prov.SPECIFICATION, prov.UNION):
            self.write(path, prov.blob(prov.ROOT, prov.PREDECESSOR, path))
        self.write(prov.LEDGER, b"# Synthetic adoption fixture\n")
        self.base = self.commit("Protected predecessor")
        self.git("update-ref", prov.PROTECTED, self.base)
        self.addCleanup(patch.stopall)
        patch.object(prov, "PREDECESSOR", self.base).start()
        for path, body in prov.package_bytes(prov.ROOT).items():
            self.write(path, body)
        self.source = self.commit("Exact successor sources")

    def git(self, *arguments):
        return subprocess.check_output(["git", "-C", str(self.repo), *arguments]).decode().strip()

    def write(self, path, body):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)

    def commit(self, message):
        self.git("add", "--all")
        self.git("commit", "-qm", message)
        return self.git("rev-parse", "HEAD")

    def row(self, source=None, *, tag=None, extension=prov.EXTENSION):
        source = source or self.source
        tag = prov.TAG if tag is None else tag
        link = lambda path: f"[subject]({prov.SNAPSHOT}{source}/{path})"
        return (f"| A-1 | 2026-12-06 | `{source}` | {link(prov.SPECIFICATION)} {link(extension)} "
                f"| Establish the dedicated editorial ceiling | `git revert {source}` | `{tag}` |\n").encode()

    def record(self, row):
        self.write(prov.LEDGER, (self.repo / prov.LEDGER).read_bytes() + row)
        return self.commit("Synthetic protected recording")

    def advertise(self, protected, tag=None, peeled=None):
        refs = {prov.REMOTE_MAIN: protected, prov.REMOTE_TAG: tag, prov.REMOTE_PEELED: peeled}
        return b"".join(oid.encode() + b"\t" + ref + b"\n" for ref, oid in refs.items() if oid)

    def state(self, protected, tag=None, peeled=None):
        return prov.adoption_state(self.repo, self.advertise(protected, tag, peeled))

    def test_exact_prospective_package_verifies_historical_subjects_only(self):
        history = prov.historical_subjects(self.repo)
        self.assertEqual({path: prov.digest(body) for path, body in history.items()}, prov.BASE_DIGESTS)
        self.assertEqual(self.state(self.base)[0], "pending")
        self.assertIsNone(prov.historical_subjects(self.repo / "absent"))

    def test_absent_or_altered_extension_refuses_both_paths(self):
        present = (self.repo / prov.EXTENSION).read_bytes()
        for variant in (None, present + b"\n"):
            with self.subTest(variant="absent" if variant is None else "drift"):
                if variant is None:
                    (self.repo / prov.EXTENSION).unlink()
                else:
                    self.write(prov.EXTENSION, variant)
                self.assertIsNone(prov.historical_subjects(self.repo))
                self.assertEqual(self.state(self.base)[0], "invalid")

    def test_exact_protected_row_and_lightweight_tag_establish_adoption(self):
        protected = self.record(self.row())
        self.assertEqual(self.state(protected, self.source), ("effective", self.source))

    def test_exact_annotated_tag_establishes_adoption(self):
        protected = self.record(self.row())
        self.git("tag", "-a", prov.TAG, self.source, "-m", "Synthetic version")
        tag_object = self.git("rev-parse", f"refs/tags/{prov.TAG}")
        self.assertEqual(self.state(protected, tag_object, self.source), ("effective", self.source))
        self.assertEqual(self.state(protected, tag_object)[0], "invalid")

    def test_local_tag_and_branch_only_row_remain_pending(self):
        self.record(self.row())
        self.git("tag", prov.TAG, self.source)
        self.assertEqual(self.state(self.base)[0], "pending")
        self.assertEqual(self.state(self.base, self.source)[0], "invalid")
        self.assertIsNotNone(prov.historical_subjects(self.repo))

    def test_disk_only_row_does_not_create_adoption(self):
        self.write(prov.LEDGER, self.row())
        self.assertEqual(self.state(self.base)[0], "pending")
        self.assertEqual(self.state(self.base, self.source)[0], "invalid")
        self.assertIsNotNone(prov.historical_subjects(self.repo))

    def test_dirty_row_cannot_replace_protected_row(self):
        protected = self.record(self.row())
        self.write(prov.LEDGER, self.row().replace(b"editorial ceiling", b"changed rationale"))
        self.assertEqual(self.state(protected, self.source)[0], "invalid")

    def test_protected_row_with_wrong_version_refuses(self):
        protected = self.record(self.row(tag="different-v1.0"))
        self.assertEqual(self.state(protected, self.source)[0], "invalid")

    def test_missing_or_wrong_advertised_tag_refuses(self):
        protected = self.record(self.row())
        for tag in (None, self.base, protected):
            with self.subTest(tag=tag):
                self.assertEqual(self.state(protected, tag)[0], "invalid")

    def test_unrelated_protected_subject_refuses(self):
        protected = self.record(self.row(extension=prov.REGISTRY))
        self.assertEqual(self.state(protected, self.source)[0], "invalid")

    def test_protected_row_cannot_name_an_arbitrary_resolving_descendant(self):
        self.write("unrelated.txt", b"unrelated\n")
        wrong_source = self.commit("Unrelated descendant")
        protected = self.record(self.row(source=wrong_source))
        self.assertEqual(self.state(protected, wrong_source)[0], "invalid")
        graft = self.repo / "synthetic-grafts"
        graft.write_text(f"{wrong_source} {self.base}\n")
        with patch.dict(os.environ, {"GIT_GRAFT_FILE": str(graft)}):
            self.assertEqual(self.git("-c", "advice.graftFileDeprecated=false",
                                      "rev-list", "--parents", "-n1", wrong_source),
                             f"{wrong_source} {self.base}")
            self.assertEqual(self.state(protected, wrong_source)[0], "invalid")

    def test_duplicate_protected_claim_refuses(self):
        protected = self.record(self.row() + self.row().replace(b"A-1", b"A-2"))
        self.assertEqual(self.state(protected, self.source)[0], "invalid")

    def test_prior_mismatch_refuses_both_paths(self):
        protected = self.record(self.row())
        with patch.object(prov, "BASE_DIGESTS", {**prov.BASE_DIGESTS, prov.SPECIFICATION: "0" * 64}):
            self.assertIsNone(prov.historical_subjects(self.repo))
            self.assertEqual(self.state(protected, self.source)[0], "invalid")

    def test_unprotected_prior_refuses_historical_replay(self):
        self.git("update-ref", "-d", prov.PROTECTED)
        self.assertIsNone(prov.historical_subjects(self.repo))

    def test_origin_transport_ignores_local_and_inherited_url_substitution(self):
        replacement = "https://untrusted.invalid/syzygy"
        self.git("config", f"url.{replacement}.insteadOf", prov.ORIGIN)
        args = ["git", "ls-remote", "--get-url", prov.ORIGIN]
        self.assertEqual(subprocess.check_output(args, cwd=self.repo).decode().strip(), replacement)

        ambient = {
            "GIT_CONFIG_COUNT": "1",
            "GIT_CONFIG_KEY_0": "url.https://another.invalid/syzygy.insteadOf",
            "GIT_CONFIG_VALUE_0": prov.ORIGIN,
            "GIT_SSL_NO_VERIFY": "1",
            "HTTPS_PROXY": "http://untrusted.invalid/",
        }
        with tempfile.TemporaryDirectory() as workdir:
            self.assertEqual(subprocess.check_output(args, cwd=workdir, env={**os.environ, **ambient})
                             .decode().strip(), "https://another.invalid/syzygy")
        with patch.dict(os.environ, ambient):
            with prov.origin_transport() as (directory, environment):
                self.assertEqual(subprocess.check_output(args, cwd=directory, env=environment)
                                 .decode().strip(), prov.ORIGIN)
                self.assertTrue(ambient.keys().isdisjoint(environment))
            response = subprocess.CompletedProcess([], 0, stdout=self.advertise(self.base))
            with patch.object(prov.subprocess, "run", return_value=response) as request:
                self.assertEqual(prov.advertised_refs(), response.stdout)
            call = request.call_args
            self.assertEqual(call.args[0], [
                "git", "-c", "http.followRedirects=false", "-c", "http.sslVerify=true",
                "ls-remote", prov.ORIGIN, prov.REMOTE_MAIN.decode(), prov.REMOTE_TAG.decode(),
                prov.REMOTE_PEELED.decode(),
            ])
            self.assertEqual(call.kwargs["env"]["GIT_ALLOW_PROTOCOL"], "https")
            self.assertTrue(ambient.keys().isdisjoint(call.kwargs["env"]))

    def test_absent_or_ambiguous_advertisement_refuses(self):
        exact = self.advertise(self.base)
        for value in (None, b"", exact + exact, exact + b"malformed", self.advertise("1" * 40)):
            with self.subTest(value=value):
                self.assertEqual(prov.adoption_state(self.repo, value)[0], "invalid")


if __name__ == "__main__":
    unittest.main(verbosity=2)
