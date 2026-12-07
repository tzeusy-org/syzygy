"""Read-only: how often does Butlers' normal dispatch already carry a warrant?

Population: non-epic beads closed in the DAYS days before the export's
latest closed_at. Predicates are literal and printed in the output.
"""
import json, re, subprocess, sys, datetime, collections, hashlib

EXPORT, REPO, REF, DAYS = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
REQ = re.compile(r"REQ-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}")
SPECPATH = re.compile(r"openspec/(?:specs|changes)/[A-Za-z0-9_./-]+")
FIELDS = ("description", "acceptance_criteria", "notes", "design", "close_reason")


def git(*a):
    return subprocess.run(["git", "-C", REPO, *a], capture_output=True, text=True, check=True).stdout


def ts(s):
    return datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))


beads = [json.loads(l) for l in open(EXPORT) if l.strip()]
closed = [b for b in beads if b.get("status") == "closed" and b.get("closed_at") and b.get("issue_type") != "epic"]
latest = max(ts(b["closed_at"]) for b in closed)
start = latest - datetime.timedelta(days=DAYS)
pop = [b for b in closed if ts(b["closed_at"]) >= start]

# requirement identifiers defined in the specs at REF
spec_text = git("grep", "-h", "-o", "-E", r"REQ-[a-z0-9]+(-[a-z0-9]+)*-[0-9]{3}", REF, "--", "openspec/specs")
defined = set(spec_text.split())

# bead ids named in commit subjects on REF since the window start (with slack)
since = (start - datetime.timedelta(days=30)).isoformat()
subjects = git("log", REF, f"--since={since}", "--format=%H %s")
named = collections.defaultdict(list)
for line in subjects.splitlines():
    h, _, s = line.partition(" ")
    for m in re.findall(r"\[(bu-[a-z0-9.]+)\]", s):
        named[m].append(h)

heads = [l for l in git("grep", "-h", "-E", "^### Requirement", REF, "--", "openspec/specs").splitlines()]
wsub = git("log", REF, f"--since={start.isoformat()}", "--format=%s").splitlines()
rows = []
for b in pop:
    text = " ".join(str(b.get(k) or "") for k in FIELDS)
    reqs = set(REQ.findall(text))
    rows.append({
        "id": b["id"],
        "cites_req": bool(reqs),
        "cites_spec_path": bool(SPECPATH.search(text)),
        "req_resolves": bool(reqs & defined),
        "all_reqs_resolve": bool(reqs) and reqs <= defined,
        "commit": b["id"] in named,
    })

n = len(rows)
c = lambda f: sum(1 for r in rows if f(r))
out = {
    "subject": {"repository": "butlers", "ref": REF, "commit": git("rev-parse", REF).strip(),
                "trackerExportSha256": hashlib.sha256(open(EXPORT, "rb").read()).hexdigest(),
                "trackerExportBeads": len(beads)},
    "window": {"days": DAYS, "start": start.isoformat(), "end": latest.isoformat()},
    "predicates": {
        "population": "status closed, issue_type not epic, closed_at within the window",
        "requirementRegex": REQ.pattern, "specPathRegex": SPECPATH.pattern,
        "fieldsSearched": list(FIELDS),
        "definedRequirement": "identifier matched by the requirement regex in any file under openspec/specs at the ref",
        "commitNamesItem": "a commit subject on the ref carrying [<bead id>] exactly, since window start minus 30 days",
    },
    "definedRequirementIdentifiers": len(defined),
    "requirementHeadings": {
        "predicate": "lines starting '### Requirement' under openspec/specs at the ref",
        "total": len(heads), "carryingRequirementIdentifier": sum(1 for h in heads if REQ.search(h)),
    },
    "commitsInWindow": {
        "predicate": "commits on the ref since the window start; naming = subject carries [bu-...]",
        "total": len(wsub), "namingAWorkItem": sum(1 for x in wsub if re.search(r"\[bu-[a-z0-9.]+\]", x)),
    },
    "counts": {
        "closedInWindow": n,
        "citesRequirementIdentifier": c(lambda r: r["cites_req"]),
        "citesRequirementOrSpecPath": c(lambda r: r["cites_req"] or r["cites_spec_path"]),
        "citesRequirementThatResolves": c(lambda r: r["req_resolves"]),
        "everyCitedRequirementResolves": c(lambda r: r["all_reqs_resolve"]),
        "mergedCommitNamesItem": c(lambda r: r["commit"]),
        "resolvingRequirementAndCommit": c(lambda r: r["req_resolves"] and r["commit"]),
        "neitherWarrantNorCommit": c(lambda r: not (r["cites_req"] or r["cites_spec_path"]) and not r["commit"]),
    },
    "examples": {
        "resolvingRequirementAndCommit": [r["id"] for r in rows if r["req_resolves"] and r["commit"]][:5],
        "commitButNoWarrant": [r["id"] for r in rows if r["commit"] and not (r["cites_req"] or r["cites_spec_path"])][:5],
    },
}
print(json.dumps(out, indent=2))
