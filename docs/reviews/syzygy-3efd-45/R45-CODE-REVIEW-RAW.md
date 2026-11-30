# Review: syzygy-3efd.45 declarative recognizers code
Verdict: REVISE
Reviewed commit: 5c3d839ace7dccc029272180e53495410218d9f8
Reviewer: fresh-context general-purpose agent, 2026-11-30

Base: `git merge-base origin/main 5c3d839ac` = 6e9a048cd5886e9e2efa5941fa2214f22f617c45. Diff: 36 files, +10,407 / -113.
The worktree was a detached clone at the reviewed commit, with `npm ci` run in it. I read the code, I did not edit it, and I removed every probe and mutant before cleanup.

## Battery run [Observed]

- `npm ci`: exit 0.
- `npm run check`: exit 0. Unit tier: 266 test files passed; 6,311 tests passed and 1 skipped, out of 6,312.
- Targeted unit tier, 7 files and 155 tests, all passed:
  - `reference-tables.test.ts` (24);
  - `shape-packs.test.ts` (20);
  - the four `manifest-*` test files;
  - `dossier-render-provider-golden.test.ts` (1).
- Targeted integration tier (`vitest run --project integration`), all passed:
  - `packages/polaris-dossier/src/check.test.ts`: 329 tests;
  - `apps/.../reference-tables-redis-shaped.test.ts`: 4 tests.
- Provider golden: `git diff 6e9a048cd 5c3d839ac -- apps/three-surface-poc/src/polaris-generation/` touches only three new files: `redis-shaped-fixture.ts`, `reference-table-pack.fixture.json` and `reference-tables-redis-shaped.test.ts`. The golden test and its JSON are byte-unchanged.
- No shipped pack is of format 3. No `polaris-dossier-shape-pack/3` JSON exists under `packages/polaris-dossier/`. `check.test.ts` asserts `shipped.referenceTables` is undefined, and that the check record (`checks/rev-2.json`) does not contain `referenceTables`.
- The reference-tables code is unchanged since the author's mutation round 4. That round ran at `e182b06ee`, and the only later commit (`5c3d839ac`) adds evidence JSON alone.

## Security checks [Observed unless marked]

- **The parser is hand-written, not a dependency.** `manifest-json.ts`, `manifest-toml.ts` and `manifest-yaml.ts` import only `./manifest-model.js`. They contain no `eval`, `new Function`, `JSON.parse`, `require` or dynamic `import()`. The branch changes no `package-lock.json` and adds no dependency to `packages/polaris-dossier/package.json`; it adds only the two `exports` entries, `./reference-tables` and `./shape-packs`.
- **The parse tree holds only plain values.** It is a tree of `MNode` plain objects, and a tag is a flag in the reader, never a constructor. A row key such as `__proto__` or `constructor` comes back as a string value (probe), never as a property write.
- **Hostile YAML is refused.** I probed `recognizeRows` directly. Every case below gave `beyond-reader`, with no rows and nothing constructed:
  - a billion-laughs body (anchors and aliases at four levels);
  - `!!python/object/new` on an unread member;
  - a tag on a key, on a sequence item and in flow;
  - a verbatim tag `!<tag:...>`;
  - an anchor alone, in block and in flow;
  - an alias in flow;
  - a merge key in flow;
  - a `%TAG` directive;
  - a second document.
- **One tagged case gives `field-type`, and that is conformant.** `!!python/object/apply` *on a row value* gives `field-type`. The row value is not a mapping, and the clause's order puts `field-type` before `beyond-reader`. No object is built.
- **TOML dates are refused.** A TOML date, time or local date in an unread member or inside an array gives `beyond-reader`.
- **The depth bound holds for TOML.** A value at level 64 parses, and one at level 65 gives `beyond-reader`, through arrays and through dotted keys. Past the reader's 256, `Stop` gives `beyond-reader`. A JSON body nested 5,000 deep gives `beyond-reader`, with no stack overflow.
- **Secret paths are never read.** `disposeCandidates` (`manifest-facts.ts`) tests `secretOrUnder` before the set-apart rule. The test's reader double throws on any path it was not told to expect. These cases are covered: a secret directory prefix, and a secret basename under `vendor/` (counted as a secret path, not set apart). Mutants M5 and M6 below confirm it.
- **Every key and cell is screened.** Each passes `refusedValue` (`reference-tables.ts:156`): the 256-code-unit bound, control characters, and `screenBody` with no path. A matched row is counted in `valuesLeftOut` and never named.
- **Bounds:** 400 reads (`Math.min(100, 400 - reads)`), 16 tables, 1,000 rows across the member and 100 files per table, each overflow counted. See finding 1 for the byte bound.

## Findings

1. **Blocking. The stated byte bound does not hold** (`reference-tables.ts:156`; `design.md:136`; spec `proposed/polaris-generation/spec.md:74`).
   - **The clause.** "so its rows and files, encoded as JSON without whitespace, take fewer than 15,000,000 bytes whatever the tree holds".
   - **The design's premise.** "none a control character, so at most 3 bytes each".
   - **Why the premise fails.** A JSON body may write a lone surrogate as the escape `\ud800`. `readJson` decodes it into a one-code-unit string. `refusedValue` admits it: it is not a control character, and the detector does not match it. `JSON.stringify` then re-escapes it as 6 bytes.
   - [Observed] A key and a cell of 256 lone surrogates each survive `recognizeRows`. The worst row encodes to 3,124 bytes for the key and one cell.
   - [Observed] The worst-case tree I built for one table encodes its `rows` and `files` to **15,360,460 bytes**, already over the 15,000,000 bound with only one table. It held 20 files of 60 rows each, eight columns, values of `\ud800`×254–255 and CJK paths of 496 code units.
   - [Inferred] With 16 tables of 100 long non-citable paths, the total is higher still.
   - **Repair, preferred.** Refuse a value that holds a lone surrogate (a well-formedness test on the string) in `refusedValue`, counted in `valuesLeftOut`. Add a fixture that pins the refusal, and state it in the clause beside the control-character rule.
   - **Repair, alternative.** Re-derive the bound at 6 bytes per code unit and amend design §Bounds and the clause. Either way, measure the worst case by script, not by arithmetic.

2. **Note. The equivalence of the `declares-any-v3` survivor holds only by convention** (`reference-tables.ts:75`; `check.ts:280`).
   - **The author's claim.** The survivor is equivalent "for every pack check can be given". That rests on every injected pack passing `injectedPackSet`.
   - **What the code does.** `check.ts:280` takes `deps.shapePacks` as given and never validates it. `CheckDeps.shapePacks` is typed `readonly ShapePack[]`, and the package now exports `./shape-packs`, so any caller can inject a v3 pack with `recognizers: []` or with the member absent.
   - **Effect under the mutant.** [Inferred, from reading the code] With such a pack:
     - the unlisted-tree arm emits the Unknown member where the original emits none;
     - `deriveReferenceTables` reaches `pack.recognizers!.map` and throws a `TypeError` where the member is absent.
   - **Judgement.** The mutant is equivalent over the validated population, not over check's input type. The clause says each injected pack is "refused where it breaks a rule above as a shipped pack would be", but check does not do the refusing.
   - **Repair.** Have `checkSubject` run `injectedPackSet(deps.shapePacks)`, or `shapePackRefusal` on each pack, before it uses them. The equivalence is then real. Alternatively, record it as conditional and keep a direct test of `declaresRecognizer` on a v3 pack with no recognizers.

3. **Note. No test covers an alias alone in an unread block member** (`manifest-yaml.ts:376-377`).
   - [Observed] I mutated `beyond = true` to `beyond = beyond` in the block-value alias arm. All six unit test files passed, so the mutant survived.
   - [Observed] Under that mutant, `R:\n  k: {}\nz: *q\n` (rows `['R']`) returns `ok: true` with one row. Unmutated, it gives `beyond-reader`. The clause says "holds, anywhere, an alias".
   - **Why the tests miss it.** Every test alias sits beside an anchor, and the anchor sets the flag on its own.
   - **Repair.** Add three fixtures with an anchor-free alias in an unread member, one in each position: block value, flow item and key.

4. **Note. A member named `#` collides with the reader's array-element marker** (`reference-tables.ts:111-113`; `manifest-model.ts`, where duplicates are paths with `'#'` for an array element).
   - A member name may be `#` under the grammar.
   - [Observed] `recognizeRows('[{"a":{},"a":{}}]', {format: 'json', rows: ['#'], columns: []})` gives `duplicate-key`. The clause calls for `field-type`, because the root is not a mapping, and the repeated name lies in no mapping the recognizer reads. With `rows: ['x']`, the same body gives `field-type`.
   - **Repair.** Have `isRead` accept a duplicate path only when its elements are mapping keys. For example, carry array steps as a non-string marker in `duplicates`, or reject a path whose `'#'` step comes from an array. Add the fixture.

5. **Note. An empty or whitespace-only YAML body gives `syntax`, not `field-type`** (`manifest-yaml.ts:42`).
   - [Observed] `''` and `'\n'` give `syntax`. A comment-only body (`'# c\n'`) gives `field-type`.
   - The clause says `field-type` "where the document has no value". An empty stream is valid YAML 1.2, so `syntax` ("not valid in its format") does not fit.
   - [Inferred] The behaviour is inherited from the shared 2.7/2.14 reader, which the clause names as the reader to use.
   - **Repair.** Make the reader return a valueless root for an empty stream, which the version 2.14 recognizers would also see. Or state in the clause that an empty body is `syntax`. Either way, pin it with a fixture.

6. **Note. The 64-level depth test covers JSON and YAML only** (`reference-tables.test.ts:272`).
   - The clause and the brief require the bound for TOML too.
   - [Observed] My probes show TOML conforms: 64 levels pass and 65 levels give `beyond-reader`, through arrays and through dotted keys.
   - [Inferred] No test would catch a TOML-only regression.
   - **Repair.** Add the TOML pair to that test.

## Conformance spot-checks against the clauses [Observed]

- **Path grammar.** "no segment holding more than one `*`" is `segment.split('*').length <= 2`. "longer than the two together, so `*` stands for at least one character and never for a `/`": `matchesPathPattern` compares segment counts, then length, prefix and suffix. The tests cover `.json`, `ab` and a path one segment deeper.
- **`id` and `key`.** `[a-z][a-z0-9-]*` with a length of at most 64. The empty string is refused by the regex.
- **Member names.** 1 to 256 code units, no control character.
- **Columns.** Distinct, at most 8. `rows` holds at most 8 names.
- **Key-only table.** With `columns: []`, rows carry `cells: []`. A row whose value is not a mapping is still `field-type`, as the clause states.
- **Field-type.** An explicit null gives `field-type`: JSON `null`, and YAML `~`, `null` or an empty value. So do a number column, an integer YAML key, a non-mapping or absent rows route, and a JSON `null` or array root.
- **Duplicates.**
  - A JSON duplicate in the root or in a row mapping gives `duplicate-key`, even for an unnamed member, as the clause says ("each row's mapping").
  - A JSON duplicate in an unread mapping is accepted.
  - A TOML duplicate in an unread table gives `syntax`.
- **TOML span.** `[R.a]`, then `[R.b]`, then `[R.a.sub]` gives `a` lines 1–6 and `b` lines 3–4. That matches "from the first to the last line … contiguous or not".
- **Empty versus Unknown table.** `complete` is `secretPathsLeftOut`, `unknown` and `valuesLeftOut` all 0. A parse failure is a named Unknown file and makes the table incomplete.
- **Unknown member.** `referenceTablesUnknown` is used only on the list-failure arm, and only when `packSet.some(declaresRecognizer)`. `structureUnknown` arises only on that arm (`check.ts:297`).
- **Ordering.** The member is spread right after `structureRecord` (`check.ts:574`).
- **Literals.** The expected values in `reference-tables.test.ts` and in the check tests are hand-written literals.
- **The `manifest-facts.ts` refactor.** `disposeCandidates` and `readAdmittedText` reproduce the removed inline loop order: secret, set-apart, citable, symbolic link, path screen, class, read limit. The manifest suites pass unchanged.

## Rule-6 mutations

Ten mutants. Each was applied singly, run against the six unit files (`reference-tables`, `shape-packs` and the four `manifest-*` suites), then reverted. `git status` was clean afterwards. [Observed]

| # | Mutant (file: old → new) | Result |
|---|---|---|
| M1 | `manifest-yaml.ts` block-value alias: `beyond = true;` → `beyond = beyond;` | **survived** (finding 3) |
| M2 | `manifest-yaml.ts` anchor/tag properties: `beyond = true;` → `beyond = beyond;` | killed (scenario 6 and the kubernetes anchor test) |
| M3 | `reference-tables.ts`: `level + 1 > REFERENCE_DEPTH_LIMIT` → `... > REFERENCE_DEPTH_LIMIT + 1` | killed (64/65 depth test) |
| M4 | `reference-tables.ts`: `parsed.beyond \|\| walk.beyond \|\| deep` → drop `\|\| deep` | killed (depth test) |
| M5 | `manifest-facts.ts` `disposeCandidates`: `if (secretOrUnder(...))` → `if (false && secretOrUnder(...))` | killed (secret-path tests in reference-tables and manifest-facts) |
| M6 | `reference-tables.ts` `refusedValue`: drop `\|\| screen.screenBody(value) === 'secret-detector-match'` | killed (detector-as-text test) |
| M7 | `reference-tables.ts` column: `!walk.is(found.value, 'string') ? null` → `found.value.kind !== 'string' ? null` | killed (explicit-null scenario 2, and the parse-failure test) |
| M8 | `reference-tables.ts`: `REFERENCE_ROWS_LISTED - listed)` → `REFERENCE_ROWS_LISTED)` | killed (1,000 rows across the member) |
| M9 | `REFERENCE_ROWS_LISTED = 1_000` → `1_001` | killed (two row-bound tests) |
| M10 | `Math.min(INFRA_READ_LIMIT, REFERENCE_READ_LIMIT - reads)` → `INFRA_READ_LIMIT` | killed (400-read test) |

Score: 9 killed out of 10.

The author's survivor, `declares-any-v3`, holds as equivalent only over packs that pass `injectedPackSet`, not over `CheckDeps.shapePacks` as typed. See finding 2.

## Not verified

- I did not run the e2e tier or `npm run check:all`, and I did not run the `PROJECT-STATUS.md` governance battery.
- I did not re-run the author's mutation driver or rounds 1–4. Their records were read, not re-derived.
- Finding 1 is measured over one table. The 16-table worst case is arithmetic [Inferred].
- I did not review the spec, the governance and adoption rows, the `scripts/check_spec_reconciliation.py` and `count_polaris_effective_scenarios.py` changes, or the redis-shaped fixture's content beyond its passing test.
- I did not audit `withoutWithheldIdentities` for how it treats the new member.
