"""CG-19: substrate lock pin completeness, forge hygiene, and drift consistency."""

from __future__ import annotations

import re

from governance_checks.common import SUBSTRATE_LOCK, Cap, mutate, read
from governance_checks.registry import check

LOCK_META_KEYS = ("version", "as_of", "recomputed_in_session")
LOCK_NONPIN_SECTIONS = ("not_locked", "verification")
LOCK_FORGE_ALLOW = ("github.com",)
LOCK_LOCATOR_FIELDS = ("repository", "source", "url", "root_path")
LOCATOR_SCAN_FIELDS = LOCK_LOCATOR_FIELDS
LOCK_DISPOSITIONS = ("open", "absorbed", "declined", "superseded", "surfaced")
SHA1_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
LOCAL_LOCATOR = re.compile(r"^(/|~|\./|\.\./)|^file://|/home/|/Users/|%USERPROFILE%")
GITHUB_PATH_SEG = r"[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?"


def _yaml_lite(text):
    """Indentation parser for the YAML subset used by the substrate lock.

    Returns (data, errors); anything unclassifiable is returned as an error.
    """
    rows = []
    for n, raw in enumerate(text.splitlines(), 1):
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        rows.append([n, len(raw) - len(raw.lstrip()), raw.strip()])
    errors = []
    kv = re.compile(r"^([A-Za-z_][\w.\-]*):\s*(.*)$")

    def parse(pos, indent):
        if pos >= len(rows) or rows[pos][1] < indent:
            return {}, pos
        if rows[pos][2].startswith("- "):
            out = []
            while (pos < len(rows) and rows[pos][1] == indent
                   and rows[pos][2].startswith("- ")):
                n, ind, s = rows[pos]
                inner, rest = ind + 2, s[2:]
                if not kv.match(rest):
                    out.append(rest.strip('"'))
                    pos += 1
                    continue
                rows[pos] = [n, inner, rest]
                item, pos = parse(pos, inner)
                out.append(item)
            return out, pos
        out = {}
        while pos < len(rows) and rows[pos][1] == indent:
            n, _, s = rows[pos]
            if s.startswith("- "):
                break
            m = kv.match(s)
            if not m:
                errors.append(f"line {n}: unparseable — {s[:60]}")
                pos += 1
                continue
            key, val = m.group(1), m.group(2).strip()
            pos += 1
            if val in (">-", ">", ">+", "|", "|-", "|+"):
                buf = []
                while pos < len(rows) and rows[pos][1] > indent:
                    buf.append(rows[pos][2])
                    pos += 1
                out[key] = " ".join(buf)
            elif val == "":
                if pos < len(rows) and rows[pos][1] > indent:
                    out[key], pos = parse(pos, rows[pos][1])
                else:
                    out[key] = {}
            else:
                out[key] = val.strip('"')
        return out, pos

    data, end = parse(0, 0)
    if end < len(rows):
        errors.append(f"line {rows[end][0]}: parse stopped early — "
                      f"{rows[end][2][:60]}")
    return data, errors


def _lock_revision_groups(name, pin):
    """The (label, group) pairs a git-pinned substrate declares."""
    groups = [(f"{name}.{k}", v) for k, v in pin.items()
              if isinstance(v, dict) and "commit" in v]
    if groups:
        return groups
    return [(name, pin)] if "commit" in pin else []


def _lock_url_findings(owner, field, val):
    """Forge grammar against `LOCK_FORGE_ALLOW`."""
    m = re.match(r"^(\w+)://([^/]+)(/.*)?$", val)
    if not m:
        return [f"`{owner}.{field}` — `{val}` is not a parseable URL"]
    scheme, host, path = m.group(1), m.group(2), m.group(3) or ""
    out = []
    if scheme != "https":
        out.append(f"`{owner}.{field}` — scheme `{scheme}`; only `https` is "
                   f"resolvable without credentials")
    if "@" in host or ":" in host:
        out.append(f"`{owner}.{field}` — host `{host}` carries userinfo or a "
                   f"port; a pin must be a plain public locator")
    if host not in LOCK_FORGE_ALLOW:
        out.append(f"`{owner}.{field}` — host `{host}` is outside the forge "
                   f"allowlist {LOCK_FORGE_ALLOW}; adding a forge is a "
                   f"deliberate edit, never a silent widening")
        return out
    segs = [s for s in path.split("/") if s]
    if len(segs) != 2:
        out.append(f"`{owner}.{field}` — `{path or '/'}` is not `owner/repo` "
                   f"({len(segs)} segment(s)); a tree or blob URL is not a "
                   f"repository locator")
    elif not all(re.fullmatch(GITHUB_PATH_SEG, s) for s in segs):
        out.append(f"`{owner}.{field}` — `{path}` is not a valid owner/repo "
                   f"pair for {host}")
    elif path.endswith("/") or segs[-1].endswith(".git"):
        out.append(f"`{owner}.{field}` — `{path}` carries a `.git` suffix or "
                   f"trailing slash; pin the canonical form")
    return out


def _lock_drift_findings(name, pin, groups):
    """Derive drift from adopted-vs-installed, then check the assertion."""
    named = {k.rsplit(".", 1)[-1]: g for k, g in groups}
    adopted, installed = named.get("adopted"), named.get("installed")
    drift = pin.get("drift") if isinstance(pin.get("drift"), dict) else None
    if not (adopted and installed):
        return []

    def digests(g):
        return {e.get("path"): e.get("sha256")
                for e in (g.get("relevant_paths") or [])
                if isinstance(e, dict) and e.get("path")}

    a, i = digests(adopted), digests(installed)
    shared = set(a) & set(i)
    differing = {p for p in shared if a[p] != i[p]}
    only_one = (set(a) ^ set(i))
    derived = bool(differing) or adopted.get("commit") != installed.get("commit")
    out = []
    if only_one:
        out.append(f"`{name}` — {len(only_one)} path(s) present in one "
                   f"revision group and absent from the other "
                   f"({', '.join(sorted(only_one))}); an added or removed file "
                   f"is drift this table's shape cannot describe")
    if derived and not drift:
        out.append(f"`{name}` — adopted and installed differ, and the pin "
                   f"declares no `drift:` group; silent drift is the defect "
                   f"this lock exists to prevent")
        return out
    if not drift:
        return out
    asserted = str(drift.get("detected", "")).lower() == "true"
    if asserted != derived:
        out.append(f"`{name}` — `drift.detected: {drift.get('detected')}` but "
                   f"the recorded digests and commits say "
                   f"{'differ' if derived else 'agree'}")
    listed = {}
    for e in drift.get("changed_paths") or []:
        if isinstance(e, dict) and e.get("path"):
            listed[e["path"]] = e
    for p in sorted(differing):
        if not any(p.endswith(q) or q.endswith(p) for q in listed):
            out.append(f"`{name}` — `{p}` differs between the two revision "
                       f"groups and is absent from `drift.changed_paths`")
    for q, e in sorted(listed.items()):
        match = [p for p in shared if p.endswith(q) or q.endswith(p)]
        if not match:
            continue
        claimed = str(e.get("material", "")).lower() == "true"
        actually = match[0] in differing
        if claimed and not actually:
            out.append(f"`{name}` — `{q}` is marked `material: true` but is "
                       f"byte-identical in both revision groups; a "
                       f"materiality claim over identical content is a false "
                       f"record")
        if not claimed and actually:
            out.append(f"`{name}` — `{q}` is marked `material: false` but its "
                       f"digests differ between the two groups")
    if "status" in drift and "disposition" not in drift:
        out.append(f"`{name}` — drift group uses the ambiguous key `status:`; "
                   f"rename to `disposition:` (term registry §1, CG-22)")
    disposition = str(drift.get("disposition", "")).strip()
    first = (re.split(r"[\s—:,-]", disposition, maxsplit=1)[0].lower()
             if disposition else "")
    if not disposition:
        out.append(f"`{name}` — declares drift with no `disposition`; silent "
                   f"drift is the defect this lock exists to prevent")
    elif first not in LOCK_DISPOSITIONS:
        out.append(f"`{name}` — `drift.disposition: {disposition}` does not "
                   f"open with a disposition from {LOCK_DISPOSITIONS}")
    return out


def cg19_substrate_lock(res, body=None, policy=None):
    """Substrate pins are complete, well-formed, and internally consistent."""
    label = "CG-19  substrate pins complete and well-formed; drift consistent"
    text = body if body is not None else read(SUBSTRATE_LOCK)
    if not text:
        res.add("WARN", label, 0, 0, "check",
                note=f"{SUBSTRATE_LOCK} unreadable")
        return
    data, parse_errors = _yaml_lite(text)
    findings = [f"lock does not parse — {e}" for e in parse_errors]
    examined = 0
    population = []

    pins = {}
    for key, val in data.items():
        examined += 1
        if key in LOCK_META_KEYS or key in LOCK_NONPIN_SECTIONS:
            continue
        if not isinstance(val, dict):
            findings.append(f"`{key}` — top-level key is neither a declared "
                            f"metadata scalar {LOCK_META_KEYS}, a declared "
                            f"non-pin section {LOCK_NONPIN_SECTIONS}, nor a "
                            f"pin block; unclassified is unverified")
            continue
        pins[key] = val

    for name, pin in pins.items():
        groups = _lock_revision_groups(name, pin)
        version_declared = "installed_version" in pin
        examined += 1
        if not groups and not version_declared:
            findings.append(f"`{name}` — declares neither a `commit` "
                            f"(git-pinned) nor an `installed_version` "
                            f"(version-declared); unclassifiable pins are "
                            f"unverified, not passing")
            continue
        population.append(f"{name} — {'git-pinned' if groups else 'version-declared'}, "
                          f"{len(pin)} field(s)")
        if version_declared and not groups:
            examined += 1
            if not pin.get("digest_or_lock_reference"):
                findings.append(f"`{name}` — version-declared with no "
                                f"`digest_or_lock_reference` saying why "
                                f"nothing is pinned")
        if groups:
            examined += 1
            vis = pin.get("visibility")
            if vis is None:
                findings.append(f"`{name}` — git-pinned with no `visibility`; "
                                f"undeclared is Unknown, and Unknown is not "
                                f"public")
            elif vis != "public":
                findings.append(f"`{name}` — `visibility: {vis}`; a "
                                f"non-public substrate is not resolvable from "
                                f"a clone")
        holders, seen_ids = [], set()
        for owner, holder in [(name, pin)] + groups:
            if id(holder) in seen_ids:
                continue
            seen_ids.add(id(holder))
            holders.append((owner, holder))
        for field in LOCATOR_SCAN_FIELDS:
            for owner, holder in holders:
                val = holder.get(field)
                if not isinstance(val, str):
                    continue
                examined += 1
                if LOCAL_LOCATOR.search(val):
                    findings.append(
                        f"`{owner}.{field}` — `{val}` is machine-local; a "
                        f"public URL elsewhere in the block does not make the "
                        f"locator resolvable")
                elif field != "root_path" and "://" in val:
                    findings.extend(_lock_url_findings(owner, field, val))
        for gname, g in groups:
            examined += 1
            missing = [f for f in ("root_path", "git_tree", "relevant_paths")
                       if not g.get(f)]
            if missing:
                findings.append(f"`{gname}` — git-pinned revision group "
                                f"missing {', '.join(missing)}")
            for field, rx, kind in (("commit", SHA1_RE, "git object id"),
                                    ("git_tree", SHA1_RE, "git object id")):
                val = g.get(field)
                if val is None:
                    continue
                examined += 1
                if not rx.match(str(val)):
                    findings.append(
                        f"`{gname}.{field}` — `{val}` is not a full "
                        f"lowercase 40-hex {kind}; an abbreviation that is "
                        f"unambiguous today can collide later")
            root = g.get("root_path") or ""
            for entry in g.get("relevant_paths") or []:
                if not isinstance(entry, dict):
                    continue
                examined += 1
                p, digest = entry.get("path"), entry.get("sha256")
                if not digest:
                    findings.append(f"`{gname}` — listed path `{p}` carries "
                                    f"no `sha256`; an unpinned file inside a "
                                    f"pinned tree is unverifiable")
                elif not SHA256_RE.match(str(digest)):
                    findings.append(f"`{gname}` — `{p}` has `sha256: "
                                    f"{digest}`, not 64 lowercase hex")
                if p and LOCAL_LOCATOR.search(p):
                    findings.append(f"`{gname}` — path `{p}` is machine-local; "
                                    f"a valid digest does not launder it")
                elif p and root and not p.startswith(root.rstrip("/") + "/") \
                        and p != root:
                    findings.append(f"`{gname}` — path `{p}` is outside the "
                                    f"group's `root_path: {root}`")
        findings.extend(_lock_drift_findings(name, pin, groups))
        examined += 1

    status = "FAIL" if findings else ("OK" if examined else "WARN")
    res.add(status, label, examined, len(findings), "predicate evaluation",
            note=None if examined else "no pins classified",
            details=findings)
    res.add("WARN", "CG-19b substrate pin population", len(population), 0,
            "pin", note="report-only — a pin leaving this list is visible "
                        "here even when CG-19 stays green",
            details=sorted(population))


def _cg19_fixtures():
    h40, h40b, h64, h64b = "a" * 40, "b" * 40, "c" * 64, "d" * 64

    def cg19(body):
        cap = Cap()
        cg19_substrate_lock(cap, body=body)
        return cap.rows[0]

    def gitpin(name="th_x", repo="https://github.com/o/r", vis="public",
               commit=h40, tree=h40b, root="skills/th", paths=None, extra=""):
        rows = paths if paths is not None else [(f"{root}/SKILL.md", h64)]
        body = (f"{name}:\n  repository: {repo}\n  visibility: {vis}\n"
                f"  commit: {commit}\n  root_path: {root}\n"
                f"  git_tree: {tree}\n  relevant_paths:\n")
        for p, d in rows:
            body += f"    - path: {p}\n"
            if d is not None:
                body += f"      sha256: {d}\n"
        return body + extra

    def drift(a_commit=h40, i_commit=h40b, a_sha=h64, i_sha=h64b,
              drift_block=None, listed_material="true", extra=""):
        d = drift_block if drift_block is not None else (
            "  drift:\n    detected: true\n    disposition: OPEN — surfaced\n"
            "    changed_paths:\n      - path: skills/th/bar.md\n"
            f"        material: {listed_material}\n"
            "        change: whatever\n")
        return (f"th_e:\n  repository: https://github.com/o/r\n"
                f"  visibility: public\n"
                f"  adopted:\n    commit: {a_commit}\n"
                f"    root_path: skills/th\n    git_tree: {h40}\n"
                f"    relevant_paths:\n      - path: skills/th/bar.md\n"
                f"        sha256: {a_sha}\n"
                f"  installed:\n    commit: {i_commit}\n"
                f"    root_path: skills/th\n    git_tree: {h40b}\n"
                f"    relevant_paths:\n      - path: skills/th/bar.md\n"
                f"        sha256: {i_sha}\n" + d + extra)

    matrix = [
        ("F1a CG-19 unclassified top-level key detected",
         "version: 1\nmystery_substrate:\n  note: hi\n", "FAIL"),
        ("F1b CG-19 empty lock warns, never passes",
         "# only a comment\n", "WARN"),
        ("F2a CG-19 git-pin missing git_tree/relevant_paths detected",
         f"th_x:\n  repository: https://github.com/o/r\n  visibility: public\n"
         f"  commit: {h40}\n  root_path: a/b\n", "FAIL"),
        ("F2b CG-19 version-declared with no digest reference detected",
         'th_x:\n  repository: https://github.com/o/r\n'
         '  installed_version: "1.0"\n', "FAIL"),
        ("F2c CG-19 (negative) real version-declared pin accepted",
         'openspec:\n  distribution: "npm: @x/y"\n'
         '  repository: https://github.com/Fission-AI/OpenSpec\n'
         '  installed_version: "1.3.1"\n'
         '  digest_or_lock_reference: >-\n    None pinned; nothing is\n'
         '    generated from it yet.\n', "OK"),
        ("F3a CG-19 abbreviated commit detected",
         gitpin(commit="61bd8fa"), "FAIL"),
        ("F3b CG-19 non-hex git_tree detected", gitpin(tree="HEAD"), "FAIL"),
        ("F3c CG-19 uppercase sha256 detected",
         gitpin(paths=[("skills/th/SKILL.md", "C" * 64)]), "FAIL"),
        ("F3d CG-19 40-char non-hex commit detected",
         gitpin(commit="a" * 39 + "z"), "FAIL"),
        ("F4a CG-19 listed path with no sha256 detected",
         gitpin(paths=[("skills/th/SKILL.md", None)]), "FAIL"),
        ("F4b CG-19 machine-local path with valid digest detected",
         gitpin(paths=[("/home/tze/.claude/skills/th/SKILL.md", h64)]), "FAIL"),
        ("F4c CG-19 path outside its root_path detected",
         gitpin(paths=[("skills/other/thing.md", h64)]), "FAIL"),
        ("F5a CG-19 local repository with URL in prose detected",
         gitpin(repo="/home/tze/.dotfiles/ai-bootstrap",
                extra="  note: see https://example.com/x\n"), "FAIL"),
        ("F5b CG-19 machine-local root_path with real repo URL detected",
         gitpin(root="~/.claude/skills/th",
                paths=[("~/.claude/skills/th/SKILL.md", h64)]), "FAIL"),
        ("F5c CG-19 (negative) real lock's prose `~/` mentions not flagged",
         read(SUBSTRATE_LOCK), "OK"),
        ("F6a CG-19 one-segment repository URL detected",
         gitpin(repo="https://github.com/Tzeusy"), "FAIL"),
        ("F6b CG-19 tree URL as repository locator detected",
         gitpin(repo="https://github.com/o/r/tree/main/skills"), "FAIL"),
        ("F6c CG-19 non-https scheme detected",
         gitpin(repo="ssh://git@github.com/o/r"), "FAIL"),
        ("F6d CG-19 host outside the forge allowlist detected",
         gitpin(repo="https://not-a-real-host.invalid/o/r"), "FAIL"),
        ("F6e CG-19 (negative) well-formed pin to a nonexistent repo passes "
         "— the residual limit, kept executable",
         gitpin(repo="https://github.com/NoSuchOrg9/no-such-repo-9"), "OK"),
        ("F7a CG-19 private substrate detected", gitpin(vis="private"), "FAIL"),
        ("F7b CG-19 undeclared visibility detected",
         mutate(gitpin(), "  visibility: public\n", ""), "FAIL"),
        ("F8a CG-19 undeclared drift over differing digests detected",
         drift(drift_block=""), "FAIL"),
        ("F8b CG-19 differing path absent from changed_paths detected",
         drift(drift_block="  drift:\n    detected: true\n"
                           "    disposition: OPEN\n    changed_paths:\n"
                           "      - path: skills/th/other.md\n"
                           "        material: true\n"), "FAIL"),
        ("F8c CG-19 materiality claimed over identical content detected",
         drift(i_sha=h64, i_commit=h40b, listed_material="true"), "FAIL"),
        ("F8d CG-19 drift.detected false while commits differ detected",
         drift(drift_block="  drift:\n    detected: false\n"
                           "    disposition: OPEN\n"), "FAIL"),
        ("F8e CG-19 drift disposition read from inside the drift group",
         drift(drift_block="  drift:\n    detected: true\n"
                           "    disposition: resolved\n    changed_paths:\n"
                           "      - path: skills/th/bar.md\n"
                           "        material: true\n",
               extra="  build_disposition: open\n"), "FAIL"),
        ("F8g CG-19 legacy ambiguous `status:` drift key detected",
         drift(drift_block="  drift:\n    detected: true\n"
                           "    status: OPEN\n    changed_paths:\n"
                           "      - path: skills/th/bar.md\n"
                           "        material: true\n"), "FAIL"),
        ("F8f CG-19 path present in one revision group only detected",
         mutate(drift(),
                "      - path: skills/th/bar.md\n        sha256: " + h64b,
                "      - path: skills/th/added.md\n        sha256: " + h64b),
         "FAIL"),
    ]
    return [(label, cg19(body)[0] == want) for label, body, want in matrix]


@check(
    "CG-19",
    owner=(
        "record: `GOVERNANCE-SUBSTRATE-LOCK.yaml` §verification — the "
        "lock's own rule that a pin is complete, public, and not "
        "machine-local. The lock's header calls itself \"record, never "
        "authority\"; no doctrine clause covers substrate pinning. "
        "The lock declares no vocabulary of its own: `LOCK_META_KEYS`, "
        "`LOCK_NONPIN_SECTIONS`, `LOCK_FORGE_ALLOW` and "
        "`LOCK_DISPOSITIONS` are this file's (RD-6 F-3 row 7)"
    ),
    fixtures=(_cg19_fixtures,),
    order=19,
)
def _run_cg19(ctx):
    cg19_substrate_lock(ctx.res)
