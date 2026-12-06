#!/usr/bin/env python3
"""Verify the frozen, prospective recorded-draft registry extension."""

import argparse
import copy
from hashlib import sha256
import json
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parents[1]
REGISTRY_HOME = ".syzygy/governance/declarations/adapter-registry"
EXTENSION = f"{REGISTRY_HOME}/POLARIS-BUTLERS-RECORDED-GENERATION-DRAFT-EXTENSION-v1.json"
REGISTRY = f"{REGISTRY_HOME}/POLARIS-BUTLERS-PROJECT-SHAPE-OBSERVER-CANDIDATE.json"
POLICY = (".syzygy/governance/policies/"
          "POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json")
SPECIFICATION = (
    "openspec/changes/polaris-project-wide-butlers-model/specs/"
    "polaris-project-wide-butlers-model/spec.md"
)
EXTENSION_SHA256 = "0c8748de373b45b18613e7f20db1bd4767dcb0202bca5865d858bd03fc27249e"
LIMIT = "maxGenerationDraftResponseBytes"
BASE_LIMITS = {
    "maxHumanResponseBytes": 2097152,
    "maxMachineResponseBytes": 16777216,
    "maxBriefingResponseBytes": 20480,
}
SUBJECT = {
    "observingProject": "project:syzygy",
    "observedRepository": "repository:butlers-configured-poc",
    "observerId": "polaris-butlers-project-shape",
    "observerVersion": "1.2.0-candidate.1",
}
# Version 1 is a closed schema for this entry and member. A successor
# changes its version and pins together in a separately adopted change.
SHAPE = {
    "schemaVersion": 1,
    "extensionId": "polaris-butlers-recorded-generation-draft",
    "extensionVersion": "1.0",
    "member": "GET /polaris/draft/<runId>",
    "subject": SUBJECT,
    "baseRegistry": {
        "path": REGISTRY,
        "sha256": "f2b3573cfe35169f449a9eed36b4c3330ef037d6668bab0548dd5d5939293556",
        "version": "1.2.0-candidate.1",
    },
    "specification": {
        "path": SPECIFICATION,
        "sha256": "74a76ed70434c5f96cda5aa37a24e0a68567144ad77364b4786adb8a554284f4",
        "id": "polaris-project-wide-butlers-model",
        "version": "pwb-recorded-generation-draft-amendment-v1.0",
    },
    "screeningPolicy": {
        "path": POLICY,
        "sha256": "44153bbe210c7a724f224f2bc1c9255db43cf0887b6ad22dd24884514f21bbe8",
        "id": "polaris-butlers-project-shape-secrets",
        "version": "1.9.0-public-source-candidate.1.none.code-all.redact-span.v5-bcd.v6-p.v7-s.v8-pv",
    },
    "resourceLimits": {LIMIT: 65536},
}


class Refusal(ValueError):
    """A prospective registry binding cannot be established."""


def digest(body):
    return sha256(body).hexdigest()


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Refusal("duplicate JSON field")
        result[key] = value
    return result


def decode(body):
    try:
        return json.loads(body.decode("utf-8"), object_pairs_hook=unique_keys)
    except (UnicodeError, json.JSONDecodeError) as error:
        raise Refusal("invalid UTF-8 JSON") from error


def canonical(value):
    # Preserve JSON type distinctions such as 1, 1.0 and true.
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def verify(extension, registry, specification, policy, *, extension_digest):
    """Return the dedicated cap after exact checks, without activating a route.

    The caller supplies the reviewed extension digest. A runtime caller also
    needs the effective adoption and ordinary machine, screening and record
    admission established outside this review checker.
    """
    if extension is None:
        raise Refusal("extension missing")
    if digest(extension) != extension_digest:
        raise Refusal("extension digest mismatch")
    if canonical(decode(extension)) != canonical(SHAPE):
        raise Refusal("extension shape or declared authority mismatch")
    for name, data in (("baseRegistry", registry), ("specification", specification),
                       ("screeningPolicy", policy)):
        if data is None or digest(data) != SHAPE[name]["sha256"]:
            raise Refusal(f"{name} bytes missing or mismatched")

    base, screening = decode(registry), decode(policy)
    entry, = base["entries"]
    limits = entry["resourceLimits"]
    if (base["registryVersion"] != SHAPE["baseRegistry"]["version"]
            or entry["subject"] != {k: SUBJECT[k] for k in ("observingProject", "observedRepository")}
            or entry["observerId"] != SUBJECT["observerId"]
            or entry["observerVersion"] != SUBJECT["observerVersion"]
            or LIMIT in limits
            or {key: limits.get(key) for key in BASE_LIMITS} != BASE_LIMITS):
        raise Refusal("base observer or evaluation limits mismatch")
    if (screening["policyId"] != SHAPE["screeningPolicy"]["id"]
            or screening["policyVersion"] != SHAPE["screeningPolicy"]["version"]
            or screening["policyOwningProject"] != SUBJECT["observingProject"]):
        raise Refusal("screening policy identity mismatch")
    return SHAPE["resourceLimits"][LIMIT]


def read_subjects():
    return tuple(path.read_bytes() if path.is_file() and not path.is_symlink() else None
                 for path in (ROOT / rel for rel in (EXTENSION, REGISTRY, SPECIFICATION, POLICY)))


def selftest(subjects):
    trials = (
        ("schema version", ("schemaVersion",), True),
        ("extension version", ("extensionVersion",), "1.1"),
        ("wrong member", ("member",), "GET /api/poc"),
        ("wrong observer", ("subject", "observerId"), "another-observer"),
        ("wrong observer version", ("subject", "observerVersion"), "1.3.0"),
        ("wrong project", ("subject", "observingProject"), "project:other"),
        ("wrong repository", ("subject", "observedRepository"), "repository:other"),
        ("wrong registry path", ("baseRegistry", "path"), EXTENSION),
        ("wrong registry digest", ("baseRegistry", "sha256"), "0" * 64),
        ("wrong registry version", ("baseRegistry", "version"), "1.3.0"),
        ("wrong spec path", ("specification", "path"), "openspec/spec.md"),
        ("wrong spec digest", ("specification", "sha256"), "0" * 64),
        ("wrong spec version", ("specification", "version"), "other-v1.0"),
        ("wrong policy identity", ("screeningPolicy", "id"), "another-policy"),
        ("wrong policy version", ("screeningPolicy", "version"), "other-v1.0"),
        ("wrong policy path", ("screeningPolicy", "path"), REGISTRY),
        ("wrong policy digest", ("screeningPolicy", "sha256"), "0" * 64),
        ("borrowed human cap", ("resourceLimits", LIMIT), 2097152),
        ("borrowed machine cap", ("resourceLimits", LIMIT), 16777216),
        ("borrowed briefing cap", ("resourceLimits", LIMIT), 20480),
        ("floating-point cap", ("resourceLimits", LIMIT), 65536.0),
        ("overriding base key", ("resourceLimits", "maxMachineResponseBytes"), 65536),
        ("unknown top-level key", ("extra",), False),
    )
    witnesses = []

    def rejects(name, changed, expected_digest, reason, old, new):
        try:
            verify(*changed, extension_digest=expected_digest)
        except Refusal as exc:
            witnesses.append({"name": name, "old": old, "new": new, "reason": str(exc),
                              "passed": str(exc) == reason})
        else:
            witnesses.append({"name": name, "old": old, "new": new, "passed": False})

    extension, registry, spec, policy = subjects
    if verify(*subjects, extension_digest=EXTENSION_SHA256) != 65536:
        raise Refusal("unmutated editorial response cap is wrong")
    for name, loc, new in trials:
        changed = copy.deepcopy(decode(extension))
        parent = changed if len(loc) == 1 else changed[loc[0]]
        old = parent.get(loc[-1], "absent")
        parent[loc[-1]] = new
        body = canonical(changed).encode()
        rejects(name, (body, registry, spec, policy), digest(body),
                "extension shape or declared authority mismatch", old, new)
    original = canonical(decode(extension)).encode()
    duplicate = original.replace(b'"schemaVersion":1', b'"schemaVersion":1,"schemaVersion":1')
    assert duplicate != original
    rejects("duplicate schema field", (duplicate, registry, spec, policy), digest(duplicate),
            "duplicate JSON field", '"schemaVersion":1', '"schemaVersion":1,"schemaVersion":1')
    rejects("extension bytes drift", (extension + b"\n", registry, spec, policy), EXTENSION_SHA256,
            "extension digest mismatch", "exact bytes", "exact bytes plus LF")
    rejects("extension absent", (None, registry, spec, policy), EXTENSION_SHA256,
            "extension missing", "exact bytes", "absent")
    for index, name in enumerate(("baseRegistry", "specification", "screeningPolicy"), 1):
        for missing in (True, False):
            changed = list(subjects)
            changed[index] = None if missing else changed[index] + b"\n"
            rejects(name, changed, EXTENSION_SHA256, f"{name} bytes missing or mismatched",
                    "exact bytes", "absent" if missing else "exact bytes plus LF")
    for witness in witnesses:
        print(json.dumps(witness, sort_keys=True))
    print(f"{sum(w['passed'] for w in witnesses)}/{len(witnesses)} incompatible inputs refused")
    return int(not all(w["passed"] for w in witnesses))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="validate only the exact static binding (default)")
    mode.add_argument("--selftest", action="store_true")
    mode.add_argument("--effective", action="store_true",
                      help="require canonical origin to advertise the protected row and exact version tag")
    args = parser.parse_args()
    if args.effective:
        from pwb_recorded_draft_provenance import adoption_state, advertised_refs
        state, reason = adoption_state(ROOT, advertised_refs())
        print(f"Recorded generation draft adoption {state}: {reason}")
        return int(state != "effective")
    try:
        subjects = read_subjects()
        if args.selftest:
            return selftest(subjects)
        cap = verify(*subjects, extension_digest=EXTENSION_SHA256)
    except (Refusal, OSError) as exc:
        print(f"Recorded generation draft extension refused: {exc}", file=sys.stderr)
        return 1
    print(f"Recorded generation draft binding verifies at {cap} bytes; adoption is checked separately")
    return 0


if __name__ == "__main__":
    sys.exit(main())
