# Start an ordinary local dossier

Use this workflow when the operator starts a new ordinary run on the
established local entry. Then follow the [bound author workflow](legacy-authoring.md)
for the run it started and the brief it issued.

1. `syzygy dossier preflight <url>`. It reads no consent or other record;
   if it refuses or is not ready, tell the operator why and stop.
2. Make the clone with the commands preflight prints (the remote's trunk),
   in a new empty directory the operator agrees: that one commit,
   fetched alone, never a full clone. `init` refuses a `.git` that holds
   more than the commit. It does not inspect the working tree, which you
   read, so put nothing else in that directory.
3. Ask the operator, in one AskUserQuestion, for the deadline, a token or
   turn budget, the repair-cycle limit, the question limit and the model.
   Offer presets; never pick for them. Advise a generous deadline: it runs
   on Syzygy's clock from the brief and must cover the review sessions,
   `render` and `close` as well as the drafting, and no step runs after it.
   Write their answers as the run configuration file.
4. `syzygy dossier init <clone> --url <url> --config <file> --state-root <dir>`.
   If `init` refuses, tell the operator its reason and stop.
   Only if the brief's execution rule offers the owner's choice, tell the operator that if
   the owner wants you to build and run the project for this run, the
   operator types `syzygy dossier allow-execution <run> --revision <pinned>
   --declare owner-started-session,owners-own-host,owner-attends`
   personally, in a new terminal or after `!`, before you continue. Never
   run that command yourself, never ask for it otherwise, and never assume
   the answer. The choice covers this one run at its pinned revision: never
   reuse one from an earlier run. Then `syzygy dossier brief <run>`; read `brief.md` and
   `draft.schema.json`.
