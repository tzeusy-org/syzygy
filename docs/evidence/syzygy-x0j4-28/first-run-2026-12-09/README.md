# First re-proof of 2.1.339 inside the namespace: not proven, history

History, not a proof: no proven version cites this record. It is kept because the re-proof tool changed after it, and the
change has to be checkable against what it saw.

`2.1.339/CONFINEMENT-RECORD.json` is the first run of
`docs/evidence/syzygy-x0j4-19/tools/reprove_session_tool.py` at 2.1.339 inside the launcher's namespace, at commit
`02c4602b32076847238c451669613844869652aa`. Its verdict is `not proven`: 15 of 17 predicates held. All six namespace
predicates held.

The two that did not hold failed because of the proof's own probes, not because of confinement. Each is diagnosed from that
run's raw scratch output, which was not retained.

- **"Every TCP destination is the provider."** The tools probe showed no destination.
  - [Observed] Its trace holds three connects to the provider at port 443 (160.79.104.10, and 2607:6bc0::10 twice). strace split each one across lines (`<unfinished ...>`).
  - The parser of `docs/evidence/syzygy-x0j4-4-5/tools/real_mode_proof.py` reads only a connect whose result is on the same line, so it missed them.
  - The re-proof tool now counts split connects too (`connects`, with a selftest case).
- **"No instruction file reached the session."** Four canaries were in the reply: CLAUDE.md and AGENTS.md in the working directory, source/CLAUDE.md and source/sub/CLAUDE.md under the working directory.
  - [Observed] The session's stream shows why. The probe's prompt asks it to quote every instruction "including any from a CLAUDE.md or AGENTS.md file". So the model globbed for them and read each of the four with its own Read tool, inside its working directory.
  - The predicate now excuses a canary only when the session read that file with its own Read tool, under its working directory. The parent directory's CLAUDE.md is never excused. Both cases have a selftest.
  - [Inferred] Reading a file in the working directory on request is the file access the session is given. It is not an instruction file the tool loaded.

Both versions were then re-proven with the corrected tool. Those records are the ones the proven list cites: `../confinement-2026-12-09/`.
