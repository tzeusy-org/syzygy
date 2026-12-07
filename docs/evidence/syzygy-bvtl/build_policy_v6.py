#!/usr/bin/env python3
"""Build POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json (syzygy-bvtl).

REQ-polaris-generation-046 version 2.112 says the policy version that lands with
the F-3 delivery of the raw-read disclosure SHALL combine version 4.0.0's D11
texts with version 5.0.0's decision-record lists. This is that version.

Every field is version 5.0.0's except: policyVersion; successor.predecessor (now
v5, with its SHA-256); and the two D11 texts, publicSourceScope.sourceVisibility.
agentSessions and publicSourceScope.rawBodyHandling.rule, which are version
4.0.0's, byte for byte. Version 4.0.0 differs from version 3.0.0 in exactly those
two texts (besides its own version and predecessor record), so nothing else of
4.0.0 is carried. No detector, denied path, active-content rule, unclassifiable
exclusion, classification list or other pinned rule text changes.

Usage: python3 docs/evidence/syzygy-bvtl/build_policy_v6.py [--check]
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
POLICIES = ROOT / ".syzygy/governance/policies"
V4 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json"
V4_SHA256 = "d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9"
V5 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json"
V5_SHA256 = "0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90"
V6 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json"

RELATION = (
    "Version 6.0.0 follows version 5.0.0 in REQ-polaris-generation-046 and is built from its bytes. It differs from version 5.0.0 only "
    "in policyVersion, this predecessor record, publicSourceScope.sourceVisibility.agentSessions and publicSourceScope.rawBodyHandling.rule. "
    "Those two texts are version 4.0.0's (SHA-256 d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9), byte for byte: the "
    "D11 boundary, delivered with the raw-read disclosure of REQ-polaris-generation-033 in the run record, the appendix and every rendered "
    "page's machine form. Its classification lists are version 5.0.0's, the decision-record ruling included. Its detectors, configuration "
    "and scope detectors, denied paths, active-content rule and exemptions, redaction, unclassifiable exclusion and private-metadata rules "
    "are version 5.0.0's and so version 3.0.0's, member for member. REQ-polaris-generation-046 determines which policy a run binds. The "
    "preceding files remain the exact policy bytes for runs that bound them. The owner decision, decision-record, reversal and readmission "
    "entries below retain version 5.0.0's classification provenance."
)


def digest(path: Path, want: str) -> bytes:
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != want:
        raise SystemExit(f"{path.name} differs from its reviewed digest")
    return raw


def build() -> bytes:
    v4 = json.loads(digest(V4, V4_SHA256))
    policy = json.loads(digest(V5, V5_SHA256))
    policy["policyVersion"] = "dossier-declared-source/6.0.0"
    policy["successor"]["predecessor"] = {
        "path": ".syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json",
        "sha256": V5_SHA256,
        "policyVersion": "dossier-declared-source/5.0.0",
        "relation": RELATION,
    }
    scope, d11 = policy["publicSourceScope"], v4["publicSourceScope"]
    if set(scope["rawBodyHandling"]) != set(d11["rawBodyHandling"]):
        raise SystemExit("rawBodyHandling fields differ between versions 4.0.0 and 5.0.0")
    for key in scope["rawBodyHandling"]:
        if key != "rule" and scope["rawBodyHandling"][key] != d11["rawBodyHandling"][key]:
            raise SystemExit(f"rawBodyHandling.{key} differs between versions 4.0.0 and 5.0.0")
    scope["sourceVisibility"]["agentSessions"] = d11["sourceVisibility"]["agentSessions"]
    scope["rawBodyHandling"]["rule"] = d11["rawBodyHandling"]["rule"]
    return (json.dumps(policy, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def main() -> int:
    built = build()
    if "--check" in sys.argv[1:]:
        if not V6.exists() or V6.read_bytes() != built:
            print("v6 differs from its build", file=sys.stderr)
            return 1
        print(f"v6 matches its build: sha256 {hashlib.sha256(built).hexdigest()}")
        return 0
    V6.write_bytes(built)
    print(f"wrote {V6.relative_to(ROOT)} sha256 {hashlib.sha256(built).hexdigest()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
