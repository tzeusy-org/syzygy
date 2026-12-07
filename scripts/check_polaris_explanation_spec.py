#!/usr/bin/env python3
"""Check the candidate polaris-explanation specification's own bookkeeping.

Read-only. It prints computed counts and exits non-zero on any finding.

    check_polaris_explanation_spec.py             run the checks
    check_polaris_explanation_spec.py --selftest  mutate inputs, expect findings

What it checks, each against a stated population:

1. The ceiling: at most 24 requirements and at most 40 scenarios, counted
   per group; every requirement has a Group line, a named CC-SPEC-4 form,
   the five CC-SPEC-4 bullets and at least one scenario. A requirement
   retired in place (``— (retired)`` in its heading) is not counted and
   must hold no scenario.
2. CONTRACT-COVERAGE.md: every accepted clause of RFC 0001-0009 in the
   generated contract index is in exactly one part, the Part A clause set
   equals the union of the requirements' ``contracts`` warrants, and every
   Part A row is ``covered`` or ``N/A`` with a reason (none left Unknown).
3. CAPABILITY-COVERAGE.md: every obligation of the specification's scope
   table has exactly one row in one of the three sets; every requirement it
   names exists; every requirement is named by at least one row.
4. tasks.md: every requirement it names exists, and every requirement is
   named by at least one task.
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_polaris_explanation_spec_dependencies as deps

ROOT = deps.ROOT
CHANGE = deps.CHANGE
INDEX = os.path.join(ROOT, ".syzygy", "governance", "contracts", "candidates",
                     "05-CONTRACT-INDEX.yaml")

MAX_REQUIREMENTS = 24
MAX_SCENARIOS = 40
FORMS = ("event-response", "state projection/query", "invariant", "prohibition",
         "lifecycle transition")
BULLETS = ("**Case**", "**Observable**", "**Oracle**", "**Oracle independence**",
           "**Falsifier**")
SETS = ("covered", "lawfully out of scope", "Unknown / unresolved")
RETIRED = "(retired)"

REQ_HEAD = re.compile(r"^### Requirement: (PEX-REQ-\d{3}) — ", re.M)
SCENARIO = re.compile(r"^#### Scenario: ", re.M)
REQ_ID = re.compile(r"PEX-REQ-\d{3}")
INDEX_ROW = re.compile(r"\{id: (RFC(\d+)-[0-9a-z()]+), module: ")
CLAUSE_CELL = re.compile(r"^\| (RFC\d+-\d+(?:\([a-z]\))?) \|", re.M)


def read(name):
    with open(os.path.join(CHANGE, name), encoding="utf-8") as handle:
        return handle.read()


def section(text, heading):
    """The text from one ``## `` heading that starts with ``heading`` to the next."""
    match = re.search(r"^## " + re.escape(heading) + r"[^\n]*\n", text, re.M)
    if match is None:
        return None
    following = re.search(r"^## ", text[match.end():], re.M)
    end = match.end() + following.start() if following else len(text)
    return text[match.end():end]


def requirements(spec):
    heads = list(REQ_HEAD.finditer(spec))
    tail = re.search(r"^## Non-goals", spec, re.M)
    stop = tail.start() if tail else len(spec)
    out = []
    for i, head in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else stop
        out.append((head.group(1), spec[head.end():end]))
    return out


def check_spec(spec, findings):
    every = requirements(spec)
    reqs = []
    for rid, body in every:
        heading = re.search(r"^### Requirement: " + rid + r" — ([^\n]*)", spec, re.M).group(1)
        if heading.startswith(RETIRED):
            if SCENARIO.search(body):
                findings.append(f"{rid}: retired, but still holds a scenario")
        else:
            reqs.append((rid, body))
    groups = {}
    total_scenarios = 0
    for rid, body in reqs:
        flat = " ".join(body.split())
        group = re.search(r"Group: ([^.]+)\. Form: \*\*([^*]+)\*\*", flat)
        if group is None:
            findings.append(f"{rid}: no `Group: … Form: **…**` line")
            name = "(no group)"
        else:
            name = group.group(1)
            if group.group(2) not in FORMS:
                findings.append(f"{rid}: form {group.group(2)!r} is not a CC-SPEC-4 form")
        for bullet in BULLETS:
            if body.count(f"- {bullet}:") != 1:
                findings.append(f"{rid}: expected exactly one `{bullet}` bullet")
        n = len(SCENARIO.findall(body))
        if n == 0:
            findings.append(f"{rid}: no scenario")
        total_scenarios += n
        entry = groups.setdefault(name, [0, 0])
        entry[0] += 1
        entry[1] += n
    if len(SCENARIO.findall(spec)) != sum(len(SCENARIO.findall(b)) for _r, b in every):
        findings.append("a scenario sits outside every requirement")
    if len(reqs) > MAX_REQUIREMENTS:
        findings.append(f"{len(reqs)} requirements exceed the ceiling of {MAX_REQUIREMENTS}")
    if total_scenarios > MAX_SCENARIOS:
        findings.append(f"{total_scenarios} scenarios exceed the ceiling of {MAX_SCENARIOS}")
    ceiling = f"at most {MAX_REQUIREMENTS} requirements and at most {MAX_SCENARIOS} scenarios"
    if ceiling not in " ".join(spec.replace("*", "").split()):
        findings.append("the reader notes do not state the ceiling this script enforces")
    return [rid for rid, _ in reqs], groups, total_scenarios


def check_contracts(coverage, spec, findings):
    with open(INDEX, encoding="utf-8") as handle:
        population = [cid for cid, n in INDEX_ROW.findall(handle.read()) if int(n) <= 9]
    if len(population) != len(set(population)):
        findings.append("the contract index repeats a clause identifier")
    parts = {}
    for label in ("Part A", "Part B1", "Part B2"):
        body = section(coverage, label)
        if body is None:
            findings.append(f"CONTRACT-COVERAGE.md has no `## {label}` section")
            parts[label] = []
        else:
            parts[label] = CLAUSE_CELL.findall(body)
    a_set = set(parts["Part A"])
    for label in ("Part B1", "Part B2"):
        repeated = {c for c in parts[label] if parts[label].count(c) > 1}
        if repeated:
            findings.append(f"{label} repeats: {sorted(repeated)}")
    placed = {}
    for label, clauses in (("Part A", a_set), ("Part B1", set(parts["Part B1"])),
                           ("Part B2", set(parts["Part B2"]))):
        for clause in clauses:
            placed.setdefault(clause, []).append(label)
    for clause, where in sorted(placed.items()):
        if len(where) > 1:
            findings.append(f"{clause} is in more than one part: {where}")
    missing = sorted(set(population) - set(placed))
    extra = sorted(set(placed) - set(population))
    if missing:
        findings.append(f"{len(missing)} accepted clause(s) in no part: {missing[:8]}")
    if extra:
        findings.append(f"{len(extra)} clause(s) not in the accepted population: {extra[:8]}")
    parsed, errors = deps.parse(spec)
    for error in errors:
        findings.append(f"warrants: {error}")
    union = {c for _rid, warrants in parsed for c in warrants["contracts"]}
    if union != a_set:
        findings.append("Part A clause set differs from the `contracts` warrant union: "
                        f"only in Part A {sorted(a_set - union)}, "
                        f"only in warrants {sorted(union - a_set)}")
    part_a = section(coverage, "Part A") or ""
    rows = [line for line in part_a.splitlines() if CLAUSE_CELL.match(line)]
    covered = 0
    for line in rows:
        disposition = line.split(" | ")[2]
        if disposition == "covered":
            covered += 1
            if not REQ_ID.search(line.split(" | ")[3]):
                findings.append(f"Part A row covered by no named requirement: {line[:60]}")
        elif not disposition.startswith("N/A — "):
            findings.append(f"Part A row neither covered nor N/A with a reason: {line[:60]}")
    return len(population), {k: len(set(v)) for k, v in parts.items()}, len(rows), covered


def check_capability(table, spec, req_ids, findings):
    scope = section(spec, "Scope") or ""
    declared = re.findall(r"^\| (O-\d+) \|", scope, re.M)
    if not declared:
        findings.append("the specification's Scope section declares no obligation")
    rows = re.findall(r"^\| (O-\d+) \| [^|]+ \| ([^|]+) \| ([^|]+) \|$", table, re.M)
    seen = [o for o, _s, _r in rows]
    for obligation in declared:
        if seen.count(obligation) != 1:
            findings.append(f"{obligation}: {seen.count(obligation)} rows in CAPABILITY-COVERAGE.md")
    for obligation in sorted(set(seen) - set(declared)):
        findings.append(f"{obligation}: in CAPABILITY-COVERAGE.md but not declared in Scope")
    sizes = dict.fromkeys(SETS, 0)
    named = set()
    for obligation, in_set, cell in rows:
        in_set = in_set.strip()
        if in_set not in SETS:
            findings.append(f"{obligation}: set {in_set!r} is not one of the three")
            continue
        sizes[in_set] += 1
        cited = REQ_ID.findall(cell)
        if in_set == "covered" and not cited:
            findings.append(f"{obligation}: covered, but names no requirement")
        if in_set == "lawfully out of scope" and not re.search(r"NG-\d+", cell):
            findings.append(f"{obligation}: out of scope, but names no non-goal")
        for rid in cited:
            if rid not in req_ids:
                findings.append(f"{obligation}: names {rid}, which does not exist")
            named.add(rid)
    for rid in req_ids:
        if rid not in named:
            findings.append(f"{rid}: named by no row of CAPABILITY-COVERAGE.md")
    return len(declared), sizes


def check_tasks(tasks, req_ids, findings):
    cited = set(REQ_ID.findall(tasks))
    for rid in sorted(cited - set(req_ids)):
        findings.append(f"tasks.md names {rid}, which does not exist")
    for rid in req_ids:
        if rid not in cited:
            findings.append(f"{rid}: named by no task")
    return len(re.findall(r"^- \[[ x]\] ", tasks, re.M))


def run(spec, coverage, table, tasks):
    findings = []
    req_ids, groups, scenarios = check_spec(spec, findings)
    population, parts, a_rows, a_covered = check_contracts(coverage, spec, findings)
    obligations, sizes = check_capability(table, spec, req_ids, findings)
    n_tasks = check_tasks(tasks, req_ids, findings)
    lines = [f"requirements: {len(req_ids)} of at most {MAX_REQUIREMENTS}; "
             f"scenarios: {scenarios} of at most {MAX_SCENARIOS}"]
    for name, (n_req, n_scn) in groups.items():
        lines.append(f"  {name}: {n_req} requirement(s), {n_scn} scenario(s)")
    lines.append(f"contract clauses: {population} accepted; Part A {parts['Part A']}, "
                 f"Part B1 {parts['Part B1']}, Part B2 {parts['Part B2']}; "
                 f"Part A rows {a_rows}, of which covered {a_covered}")
    lines.append(f"capability obligations: {obligations}; "
                 + ", ".join(f"{name} {sizes[name]}" for name in SETS))
    lines.append(f"tasks: {n_tasks}")
    return findings, lines


def load():
    return (read(os.path.join("specs", deps.CAPABILITY, "spec.md")),
            read("CONTRACT-COVERAGE.md"), read("CAPABILITY-COVERAGE.md"), read("tasks.md"))


def selftest():
    spec, coverage, table, tasks = load()
    base_findings, _ = run(spec, coverage, table, tasks)
    if base_findings:
        print("SELFTEST NEEDS A CLEAN TREE: the unmutated inputs have findings")
        return 1
    extra = "\n#### Scenario: extra\n\n- **WHEN** x\n- **THEN** y\n"
    first_yaml = spec.index("```yaml")
    mutations = [
        ("three more scenarios pass the ceiling",
         (spec[:first_yaml] + extra * 3 + spec[first_yaml:], coverage, table, tasks)),
        ("a requirement loses its Oracle bullet",
         (spec.replace("- **Oracle**:", "- **Oracle** :", 1), coverage, table, tasks)),
        ("a form that is not a CC-SPEC-4 form",
         (spec.replace("Form: **prohibition**", "Form: **wish**", 1), coverage, table, tasks)),
        ("a clause dropped from Part B2",
         (spec, coverage.replace("\n| RFC9-1 |", "\n| RFC9-9999 |", 1), table, tasks)),
        ("a clause placed in two parts",
         (spec, coverage.replace("\n| RFC9-2 |", "\n| RFC5-14 |", 1), table, tasks)),
        ("a contracts warrant with no Part A row",
         (spec.replace("contracts: [RFC1-19]", "contracts: [RFC1-19, RFC8-19]", 1),
          coverage, table, tasks)),
        ("a Part A row left Unknown",
         (spec, coverage.replace(" | covered | PEX-REQ-005 |", " | **Unknown** | — |", 1),
          table, tasks)),
        ("a retired requirement that keeps a scenario",
         (spec.replace("### Requirement: PEX-REQ-053 — ",
                       "### Requirement: PEX-REQ-053 — (retired) ", 1),
          coverage, table, tasks)),
        ("an obligation with no coverage row",
         (spec, coverage, table.replace("\n| O-30 |", "\n| O-99 |", 1), tasks)),
        ("a coverage row naming a missing requirement",
         (spec, coverage, table.replace("PEX-REQ-053", "PEX-REQ-099", 1), tasks)),
        ("a task naming a missing requirement",
         (spec, coverage, table, tasks.replace("PEX-REQ-053", "PEX-REQ-099", 1))),
    ]
    failed = 0
    for label, inputs in mutations:
        if inputs == (spec, coverage, table, tasks):
            print(f"SELFTEST FAILED: mutation changed nothing: {label}")
            failed += 1
            continue
        findings, _ = run(*inputs)
        if not findings:
            print(f"SELFTEST FAILED: mutation passed: {label}")
            failed += 1
    if failed:
        return 1
    print(f"selftest: {len(mutations)} mutations, each produced a finding")
    return 0


def main(argv):
    if "--selftest" in argv:
        return selftest()
    findings, lines = run(*load())
    for line in lines:
        print(line)
    if findings:
        print(f"FAIL — {len(findings)} finding(s):")
        for finding in findings:
            print(f"  {finding}")
        return 1
    print("OK — no finding")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
