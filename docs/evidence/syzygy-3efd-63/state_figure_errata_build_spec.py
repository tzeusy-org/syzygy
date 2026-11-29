#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of the state figure errata, version 2.68 (syzygy-3efd.63): the claim-ledger
equality 2.83 text with five wordings of the state figures 2.67 and one of the running example 2.66 corrected to what the code
does and what those versions themselves require elsewhere.

Built from the 2.83 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: state_figure_errata_build_spec.py <worktree> <out>.

1. 2.67's kind table: in a draft that takes the model of version 2.24 (schema v12, and v14 or later; v13 descends from v10
   and takes none) a graph kind's record is a `view` of the system model, so the graph record is named by its layout and
   its two forms, never as `nodes` and `edges` alone; and 2.67's state record says it carries its members in place of a
   graph kind's record, not in place of `nodes` and `edges`.
2. 2.67's brief v31 paragraph: the old names "draw as a graph, as before", the bytes brief v31 issues.
3. 2.67's scenario "A state figure that names no state, or leaves one unused, is refused": the v23 flow `map` carries
   `transitions` beside its `view`, and its finding says a flow diagram takes `view` (v23 takes the model).
4. 2.67's scenario "The old kind names stay graph kinds": the v23 copy renders every file the v20 draft renders but the
   overview and the size report, which reading depth (version 2.65) changes, each figure the same bytes; and the
   state-machine's finding says it takes `view`.
5. 2.66's statement of a v22 draft with no example and no analogy: its fidelity packet differs by the analogy sentence and by
   the analogy's two halves in the list of claims, both of which 2.66's own analogy paragraph requires of every v22 draft.
"""
import pathlib
import sys

V = '2.68'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-claim-ledger-equality/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier claim-ledger equality'
PRED_VERSION = '2.83'
PRED_NAME = 'claim-ledger equality'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier state figure errata: the graph record named as a view, the v23 copy\'s bytes and the v22 packet stated'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. An erratum of seven wordings, six of the state figures of "
            "version 2.67 and one of the running example of version 2.66, each corrected to what the requirement already "
            "requires elsewhere: in a draft that takes the model of version 2.24 (schema v12, and v14 or later) a graph "
            "kind's record is a `view` of the system model, so a state figure carries its members in place of that record, "
            "a v23 flow or "
            "state-machine diagram takes `view`, and the old kind names draw as a graph; the v23 copy of a v20 draft "
            "differs from it in the overview and the size report, which reading depth changes; and a v22 draft's fidelity "
            "packet names an analogy's likeness and limit in its list of claims. No draft schema, brief version, finding or "
            "page byte moves beyond the brief v31 paragraph's last sentence. Every other sentence and scenario of the "
            "predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")
text = '\n'.join(lines)


def once(old, new):
    global text
    assert text.count(old) == 1, (text.count(old), old[:100])
    text = text.replace(old, new, 1)


# 1. The kind table.
once("The graph record, `nodes` and `edges` drawn by the graph layout, is taken by",
     "The graph record, drawn by the graph layout, a `view` of the system model in a draft that takes the model of "
     "version 2.24 (schema v12, and v14 or later) and `nodes` and `edges` in any other, is taken by")
once("`state`, a state figure, which carries its own members in place of `nodes` and `edges`, every other member",
     "`state`, a state figure, which carries its own members in place of a graph kind's record, every other member")
# 2. Brief v31's paragraph, as brief v31 issues it.
once("`lifecycle` and `state-machine` are still accepted and draw as a graph of `nodes` and `edges`, as before.\"",
     "`lifecycle` and `state-machine` are still accepted and draw as a graph, as before.\"")
# 3. The refusal scenario's flow diagram.
once("of kind `flow`, carries `transitions` beside its `nodes` and `edges`, and the draft has no other fault",
     "of kind `flow`, carries `transitions` beside its `view`, and the draft has no other fault")
once("`` the diagram \"map\": a flow diagram takes `nodes` and `edges`, not `transitions` ``",
     "`` the diagram \"map\": a flow diagram takes `view`, not `transitions` ``")
# 4. The old-names scenario.
once("and the v23 draft takes no finding and renders those bytes apart from any byte that names the draft's schema or digest",
     "and the v23 draft takes no finding and renders every file the v20 draft renders, byte for byte, but `index.html`, "
     "`size-report.html` and `size-report.json`, which differ because a draft of schema v21 or later asks for reading depth "
     "(version 2.65), so its overview wraps its parts at their depths; each diagram's own figure is the same bytes in both")
once("`` the diagram \"machine\": a state-machine diagram takes `nodes` and `edges`, not `states` ``",
     "`` the diagram \"machine\": a state-machine diagram takes `view`, not `states` ``")
# 5. 2.66's v22 packet.
once("and its fidelity packet written, exactly as it apart from any byte that names the draft's schema or digest and the "
     "packet's analogy sentence.",
     "and its fidelity packet written, exactly as it apart from any byte that names the draft's schema or digest, the "
     "packet's analogy sentence, and the words naming an analogy's likeness and limit in the packet's list of the claims a "
     "presentation element carries, both of which the packet of every v22 draft carries; such a draft carries no "
     "`example.passesBy`, so its packet carries no pass-by sentence.")

# The corrected brief paragraph is the one brief v31 issues: the requirement quotes it whole.
para_at = text.index('which reads: "Draw the states something can be in')
para = text[para_at + len('which reads: "'):text.index('"', text.index('as before.', para_at))]
assert para.endswith('draw as a graph, as before.'), para[-60:]
out.write_text(text, encoding='utf-8')
print(out, len(text.split('\n')))
