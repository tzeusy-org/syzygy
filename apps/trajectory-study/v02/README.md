# Persistent atlas study • 0.2

Open the [work log](WORK-LOG.md) for per-item model calls, cache usage and tool activity. Try **Provision accounts** in the synthetic May examples.

[Observed] This is the working subset of the [proposal](../v02-proposal/README.md).
The [study catalog](study.json) contains two migrated Butlers slices and two
synthetic examples. The [older builder](../CONTRACT.md) still accepts profile 1.
Both operate offline. The three-surface POC and its sources are unchanged.

## Reproduce from the study directory

Run `npm ci` and `npm run build:poc` from the repository root first. Follow
the [storage prerequisites](../store/README.md). Supply the absolute local
checkout path in ONTOLOGICAL. The following commands start from apps/trajectory-study.

```sh
work=$(mktemp -d "$HOME/trajectory.XXXXXXXX")
node v02/build.mjs "$ONTOLOGICAL" "$work/db" "$work/atlas.html" v02/study.json
node v02/build.mjs "$ONTOLOGICAL" "$work/db" "$work/replay.html" v02/study.json reopen
cmp "$work/atlas.html" "$work/replay.html"
cmp index.html "$work/replay.html"
node --test verify.mjs
node verify-browser.mjs
python3 -I store/verify_index.py "$ONTOLOGICAL"
```

Keep the private database outside any web root. Supply new HTML output paths.
The importer validates the catalog's inputs before writing. Each capture is
an independent transaction. A later refusal can leave a committed prefix.
Replay is safe. The second command reads existing support and requires no
input graphs. Each capture reads one committed generation. Use a single
operator during an export. HTML is an immutable copy. A withdrawal requires
rebuilding with a catalog that omits the withdrawn capture and replacing
old copies. It cannot recall previously downloaded pages.

## Input and trust

The catalog is a trusted local operator decision. It pins capture IRI,
source identity, allowed issuer IRIs and the SHA-256 digest of the resolved
graph. The graph cannot add an issuer. It may use its capture IRI for
capture-local identities. Source revisions are unique per producer within
the index. Reuse of the same pair for another capture is refused. An issuer
is a namespace. No publisher authentication is implied.

For a new producer, prepare one N-Triples graph and a separate catalog entry
using the same shape as the synthetic examples. The file path is relative to
the catalog. Review the graph before pinning the digest. The following prints
only a digest, with the proposed entry in a separate file.

```sh
node --input-type=module - graph.nt entry.json <<'JS'
import {readFileSync as read} from 'node:fs';
import {native,resolve} from './v02/input.mjs';
import {project02} from './v02/project.mjs';
const [, , file, config] = process.argv;
const text = new TextDecoder('utf8', {fatal:true}).decode(read(file));
console.log(project02(resolve(native(text), JSON.parse(read(config))).rows).digest);
JS
```

Use the same screened, bounded [N-Triples subset](../CONTRACT.md) with
the following changes for the [work vocabulary](../v02-proposal/vocabulary.ttl).

- One Snapshot with profile "0.2", one PROV activity, scope IRI, coverage
  and a UTC observedAt typed xsd:dateTime. Use seconds, optional fractional
  seconds and Z or +00:00. Target and planned dates are local YYYY-MM-DD
  typed xsd:date. Spell datatype IRIs in full. The string-only storage
  bridge keeps the lexical values with the datatype implied by predicate.
- Supply typed issuer keys for durable subjects. Local graph handles are
  resolved before insertion using the [five key rules](../v02-proposal/rules.json).
  Ontological checks the derived IRIs. Memberships, activity, observations
  and relations receive capture-local IRIs. Use a distinct opaque scope
  outside the subject set. Give each work item and outcome one observation
  in scope. A board observation uses a matching membership as context.
  Board statuses can each match a filter. Assignment facets use scope-level
  observations. Display keys never join entities.
- Use relations in capture scope. Work-to-work Requires feeds the dependency
  map. Candidate links to outcomes stay inferred. RequiredFor can connect
  work directly or connect a milestone that requires work. Only a direct
  milestone path with FinishBeforeStart, a planned finish, a target start
  and matching explicit calendars permits day subtraction. A positive result
  is a plan conflict. Unknown evidence never establishes readiness.
  Scenarios change work edges locally and leave recorded plans intact.
  Other relation types are retained without influencing blocker counts.
- The legacy flag accepts only validated profile 1 input. It uses stable
  source IRIs as native identifiers under a dedicated issuer. Old day-only
  dates, anonymous facets and presentation hints remain study extensions
  in the original namespace. No precision or cross-capture owner identity
  is invented. Native files cannot supply these extensions.

[Observed] The digest covers distinct resolved rows in JSON array order
after sorting their JSON strings by UTF-16 code unit. Dates in storage
are strings. The HTML contains the projected slice including hidden work.
Filtering is never access control. This remains a bounded study using
Ontological's SQLite test backend. External references, live syncing,
forecasting, arbitrary custom fields and automatic cross-issuer merges
are outside this experiment.

## Review

[Observed] The [independent review](REVIEW-RAW.md) of `a41dd0216`
returned REVISE. Subsequent changes check issuer membership against an
array of exact IRIs on both import and reopen. They reject unresolved
and competing scalar references before local handles can collapse to
one resolved IRI. Both defects have negative fixtures in the study tests.
