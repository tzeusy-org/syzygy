#!/usr/bin/env python3
"""Build POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json (syzygy-3efd.102).

Its specification predecessor is version 4.0.0 (REQ-polaris-generation-046
version 2.17), but it is built from version 3.0.0's bytes. Version 4.0.0 differs
from 3.0.0 only in its D11 texts (agentSessions, rawBodyHandling.rule and the
predecessor record), which the runtime screen does not implement: it pins
3.0.0's source-visibility texts by digest, and 4.0.0's binding awaits F-3
delivery of the D11 disclosure companion. Building from 3.0.0 keeps 5.0.0
loadable by the screen that runs today. REQ-polaris-generation-033's D11
disclosure applies whatever policy a run binds.

Every field is version 3.0.0's except: policyVersion; successor.predecessor (now v4);
successor.decisionRecords (the 2026-12-07 owner ruling this version applies);
governance-text-by-name's governanceTextTokens (gains decision, decisions);
contentClassification.withheldTokens (loses decision, decisions);
contentClassification.withheldStems (loses decision); and the descriptive
`indeterminate` text, whose withheld-word example list loses "decision".
docExcludedTokens is unchanged: Stage 1 keeps every such path out of
project-documentation, and classDecision's invariant (governanceTextTokens is
within docExcludedTokens) holds. No detector, denied path, active-content rule,
unclassifiable exclusion or pinned rule text changes.

Usage: python3 docs/evidence/syzygy-3efd-102/build_policy_v5.py [--check]
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
POLICIES = ROOT / ".syzygy/governance/policies"
V3 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json"
V3_SHA256 = "1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e"
V4 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json"
V5 = POLICIES / "POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json"
V4_SHA256 = "d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9"

OLD_INDETERMINATE = "(decision, governance, policy, security, conduct, doctrine and principle records)"
NEW_INDETERMINATE = "(governance, policy, security, conduct, doctrine and principle records)"


def build() -> bytes:
    if hashlib.sha256(V4.read_bytes()).hexdigest() != V4_SHA256:
        raise SystemExit("v4 bytes differ from the reviewed predecessor digest")
    raw = V3.read_bytes()
    if hashlib.sha256(raw).hexdigest() != V3_SHA256:
        raise SystemExit("v3 bytes differ from the reviewed digest")
    policy = json.loads(raw)
    policy["policyVersion"] = "dossier-declared-source/5.0.0"
    successor = policy["successor"]
    successor["predecessor"] = {
        "path": ".syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json",
        "sha256": V4_SHA256,
        "policyVersion": "dossier-declared-source/4.0.0",
        "relation": (
            "Version 5.0.0 follows version 4.0.0 in REQ-polaris-generation-046 but is built from version 3.0.0's bytes "
            "(SHA-256 1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e), whose classification and screening "
            "predicates version 4.0.0 kept exactly. It differs from version 3.0.0 only in policyVersion, this predecessor record, "
            "decisionRecords, governance-text-by-name's governanceTextTokens (decision and decisions added), withheldTokens "
            "(decision and decisions removed), withheldStems (decision removed) and the indeterminate text's list of withheld "
            "words. It keeps version 3.0.0's agentSessions and rawBodyHandling texts only because the running screen implements them; "
            "this retracts nothing of D11. Version 4.0.0's agentSessions and rawBodyHandling texts remain the specified successor texts "
            "and await the F-3 delivery of the raw-read disclosure; the policy version that lands with F-3 combines version 4.0.0's D11 "
            "texts with version 5.0.0's decision-record lists. Where those texts differ SEC-2 and SEC-5 as "
            "amended by D11 govern, with REQ-polaris-generation-033's D11 disclosure applying whatever policy a run binds. "
            "REQ-polaris-generation-046 determines which policy a run binds. The preceding files remain the exact policy bytes for "
            "runs that bound them. The owner decision, reversal and readmission entries below retain version 3.0.0's classification "
            "provenance."
        ),
    }
    # Insert decisionRecords right after ownerDecision, keeping every other key's order.
    reordered = {}
    for key, value in successor.items():
        reordered[key] = value
        if key == "ownerDecision":
            reordered["decisionRecords"] = {
                "ownerRuling": "Stop withholding them",
                "recordedAt": "2026-12-07",
                "recordedOn": "bead syzygy-3efd.102 (comment of 2026-12-07); the owner chose this answer to the question whether paths whose names carry decision or decisions stay withheld",
                "what": (
                    "decision and decisions leave withheldTokens and decision leaves withheldStems; decision and decisions join "
                    "governanceTextTokens and stay in docExcludedTokens, so a Markdown, reStructuredText, MDX or AsciiDoc document "
                    "under docs/decisions/ (the MADR default) or named like 0001-record-architecture-decisions.md (Nygard) is "
                    "governance-text by governance-text-by-name, as a document under docs/adr/ already is, and a configuration or "
                    "code path is no longer refused for those words alone"
                ),
                "boundary": (
                    "the ruling is applied as an agent-adopted policy version; no secret detector, configuration detector, scope "
                    "detector, denied path, active-content rule, unclassifiable exclusion, strict-UTF-8, NUL or resource-limit rule, "
                    "private-object rule or other withheld word, stem or evidence word changes, and every body the change places is "
                    "screened as any second-stage body is"
                ),
            }
    policy["successor"] = reordered
    scope = policy["publicSourceScope"]
    classification = scope["contentClassification"]
    by_name = [rule for rule in classification["rules"] if rule.get("id") == "governance-text-by-name"]
    if len(by_name) != 1:
        raise SystemExit("expected exactly one governance-text-by-name rule")
    tokens = by_name[0]["governanceTextTokens"]
    if "decision" in tokens or "decisions" in tokens:
        raise SystemExit("governanceTextTokens already carries decision")
    at = tokens.index("adrs") + 1
    by_name[0]["governanceTextTokens"] = tokens[:at] + ["decision", "decisions"] + tokens[at:]
    for field, removed in (("withheldTokens", ("decision", "decisions")), ("withheldStems", ("decision",))):
        values = classification[field]
        if not all(value in values for value in removed):
            raise SystemExit(f"{field} lacks an entry this build removes")
        classification[field] = [value for value in values if value not in removed]
    text = classification["indeterminate"]
    if text.count(OLD_INDETERMINATE) != 1:
        raise SystemExit("indeterminate text does not carry the withheld-word list once")
    classification["indeterminate"] = text.replace(OLD_INDETERMINATE, NEW_INDETERMINATE)
    return (json.dumps(policy, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def main() -> int:
    built = build()
    if "--check" in sys.argv[1:]:
        if not V5.exists() or V5.read_bytes() != built:
            print("v5 differs from its build", file=sys.stderr)
            return 1
        print(f"v5 matches its build: sha256 {hashlib.sha256(built).hexdigest()}")
        return 0
    V5.write_bytes(built)
    print(f"wrote {V5.relative_to(ROOT)} sha256 {hashlib.sha256(built).hexdigest()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
