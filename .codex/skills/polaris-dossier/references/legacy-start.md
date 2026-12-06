# Start an ordinary local dossier

Use this workflow when the operator starts a new ordinary run on the
established local entry. Then follow the [bound author workflow](legacy-authoring.md)
for the run it started and the brief it issued.

- `syzygy dossier preflight <url>`; it reads no consent or other record;
  stop if it refuses or is not ready, saying why. Make the clone with the
  commands preflight prints (the remote's trunk), in a new empty directory:
  that one commit, fetched alone, never a full clone. `init` refuses a `.git` that holds more than the commit. It
  does not inspect the working tree, which you read, so put nothing else in
  that directory.
- Ask the operator for the deadline, a token or turn budget, the repair and
  question limits and the model; never choose them. Advise a generous
  deadline: it runs on Syzygy's clock from the brief and must cover the
  review sessions, `render` and `close` too, and no step runs after it.
  Write their answers as the run configuration file, then
  `syzygy dossier init <clone> --url <url> --config <file> --state-root <dir>`.
  If `init` refuses, tell the operator its reason and stop.
  If the brief's execution rule offers the owner's choice, tell the operator that execution for
  this run needs the operator to type `syzygy dossier allow-execution <run>
  --revision <pinned> --declare owner-started-session,owners-own-host,owner-attends`
  personally in another terminal; never run it yourself. The choice covers
  this one run at its pinned revision: never reuse one from an earlier run.
  Then `syzygy dossier brief <run>`.
