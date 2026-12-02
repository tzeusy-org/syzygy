# Polaris dossier architecture

[Observed] The brief asks for a newcomer’s guide shaped around the repository. It keeps commit pinning, screening, quotation verification, a fidelity review and a durable run record in the runner. The Polaris skill chooses and authors the pages and assesses their design.

[Inferred] The interface below is a proposed implementation of that brief.

## Runner and skill interface

```text
start(repository, revision, declared policy and provider)
  → RunSession

RunSession.source.list()
  → admitted source references and safe exclusion summaries

RunSession.source.read(admitted source reference)
  → exact bytes from the pinned commit

RunSession.submit(dossier draft)
  → frozen candidate with check results, or check failures

RunSession.fidelityPacket(frozen candidate)
  → review packet or recorded preparation failure

RunSession.close(completed candidate and review outcome, or failure reason)
  → durable receipt and dossier availability
```

A session owns one read-only clone and the resolved full commit ID. The runner pins the commit once and uses that pin for observation, links, anchor verification and review. The runner treats the clone as data and runs no repository code. It records which policy version was applied and supplies the skill with a run-scoped source catalog. Ordinary authoring reads use admitted references. The catalog and dossier surface carry a safe summary of exclusions, including unclassifiable inputs. Exclusion records disclose only screened metadata.

The runner keeps its observation and admission interfaces screened. A dossier session’s own raw reads sit outside that interface under the existing D11 exception. The run and its dossier disclose that those reads are unscreened. A raw read grants no admission for quoting, indexing, rendering or sending its bytes. For any content sent to a provider, including review inputs and authored text, the runner’s egress boundary applies the existing screening and provider authority. If classification or destination authorization fails, that send stops and the run records the obstacle without retaining the refused payload.

A dossier draft carries an ordered list of pages. Each page supplies a stable slug, title, reader question, structured body, and any supporting source references. Quote elements carry an anchor of commit ID, path, byte start and end, and a digest of the selected bytes. The renderer uses the verified bytes for the displayed quotation. Before freezing a candidate the runner checks the page structure, links, screening and every quote anchor against the pinned admitted source. For a quote, it verifies source identity, admission, range and digest, and rejects ambiguous decoding or a mismatch. Verification failure yields diagnostics the skill can act on. Retries submit fresh candidates under the same run pin.

## How the skill chooses pages

The skill begins with the reader’s likely first questions and the evidence the repository can answer. It selects and orders the strongest pages, writes them, then reads the rendered draft as a newcomer. Its design review checks whether each page answers its title question early, provides enough context to follow the answer and earns its place in the reading order. The skill revises the draft before handing it off for source fidelity review.

| Page kind | Reader question | Design bar |
| --- | --- | --- |
| Using it | How do I get a useful result from this? | Lead with a supported example. Name the inputs, expected result and any prerequisite the reader needs. Describe behavior as documented when the example was read from source. |
| How it works | What happens between the input and the result? | Trace one representative path through the code with source links. Explain the important transformation or decision in the order it happens. |
| When to use it | What is this for, and when would I reach for it? | Identify a concrete use case and any evidenced limit that affects adoption. Keep this page only when it helps a reader decide. |
| Extending it | Where would I make a change, and what must I preserve? | Point to a real change surface and explain the contract the reader must preserve. Ground any verification advice in the repository. |

These kinds guide the skill. It can choose a different kind when it has a clear reader question and a design bar for it. The runner accepts a structurally valid page list without a template of named sections. For a one-file package, the skill starts with “Using it” and “How it works.” It adds a third or fourth reading page only when the material supports a distinct reader question, and drops unsupported sections. If evidence cannot support a useful answer, the skill identifies the gap and the run records it. The landing view can be as simple as a title and the ordered reading links.

## Fidelity and disposition

The runner freezes the screened dossier as it will be read and supplies a fidelity packet naming the run, the pinned commit, the policy identity, the candidate digest, and the evidence needed to check the candidate’s descriptions and quotations. The reviewer sees those exact candidate bytes and admitted source evidence. The runner retains and counts the reviewer’s verdict verbatim against the packet digest. Count by distinct review record so a retry cannot double-count a verdict. Keep findings and a refused, missing or invalid review visible in the run record. A changed candidate needs a new fidelity packet and a verdict bound to that packet to support a reviewed claim.

Closing a run produces an immutable receipt keyed by run ID. The receipt records the pin, policy and candidate identities when available, safe screening and exclusion evidence, anchor check results, design review outcome, fidelity packet and verdict identities and counts, and the disposition with its reason. Artifacts used to make status claims are addressed by digest. Persist those artifacts before recording the terminal receipt. A retry of the same close operation returns the existing receipt. An interrupted or failed run can close with a reason and the durable evidence reached so far.

The disposition says whether a dossier was produced and what checks and review it actually received. Show failed checks and fidelity findings where the reader can see them. When a required screen or anchor check fails, withhold that candidate. A mechanically valid draft with missing review has Unknown fidelity and is recorded as unreviewed. The disposition follows existing requirements for making a candidate available. A recorded unfavorable verdict remains visible with the affected candidate. Any positive claim about fidelity needs a qualifying verdict on the displayed candidate. Other status claims need their own evidence and declared currency bound, evaluated at an identified as-of instant. The receipt preserves that instant and evidence identity so reopening it cannot silently change a status. A missing bound or current evidence yields Unknown.

The skill’s design review addresses readability and page choice. A fidelity review addresses the relationship between the frozen dossier and its admitted source. VIS-3’s fresh-reader review applies independently to normative artifacts. If this interface becomes normative, that review records whether a fresh reader can restate its intent and constraints, and any failure is surfaced and repaired before the artifact is relied on in Syzygy.

## Verification examples

- A one-file fixture with a documented invocation and an implementation path produces two useful reading pages. A fixture with an evidenced extension point can earn another.
- Moving the branch after pinning leaves the run’s source reads and anchor checks bound to the original commit. Changing a quote range or digest prevents the candidate from passing.
- A fixture policy match and an unclassifiable input yield safe exclusion records. A D11 raw read leaves the disclosure present and still cannot become an admitted quote by itself.
- A review on an earlier candidate leaves a changed candidate’s fidelity Unknown. Replaying a review result or closing twice preserves the same evidence count. An interrupted run retains its completed checks and its incomplete disposition.

The sketched interface preserves the supplied trust boundary. Any behavioral adoption follows VIS-4, with a default-branch adoption row and a version tag for a specification. The four owner decision classes remain governed by VIS-4.

## Comparison with protected source

The opening sketch is the verbatim independent result over the owner goal, kept core and VIS-2/3/4 and SEC-5. It was frozen before the implementation comparison against protected `6e3a7f5ff4f0f760fe2618b7a913d900f51c51b8`. Sketch SHA-256 `533d0ea637f5ae3cb666665f3992b72fdcce5f2180016869d2a2bd668d80191f`, input SHA-256 `f61ffe76131ff4b4f660898b0cb7381468ab8553a33eb9e125dd6881b73b1874`. The comparison worktree uses protected `545e70ffda02460b26fe8cf54749f809c0602472`, whose intervening PWB change leaves the dossier boundary and scenario inputs unchanged.

Use the sketch's operations as roles of the existing CLI and artifact contracts. Keep the wire and command names of the applicable version until the successor specifies their integration. The current `syzygy polaris <url>` acquisition and pinning and `syzygy dossier init` supplied-clone check produce one run identity, revision and policy binding. `brief` hands that identity, the applicable version, bounded authoring terms, and the checked artifact shape to the skill. The skill submits an ordered, locally rendered site or structured draft for `check` and uses existing `verify` for quoted/source text. The core owns source admission, exact reference/quote verification, byte identities, bounds, and inert delivery. The skill only calls for already permitted reads. It receives typed outcomes and safe diagnostics.

The independent inventory and fidelity flow uses `session-prompt`, `inventory-check`, `review-packet` and `review-check` with separate contexts and screened inputs. The D11 raw-clone view belongs solely to the authoring context and its declared provider. The run record, human appendix and machine form of every rendered page disclose that the authoring session read the raw clone unscreened and that a secret in it may have reached the run's declared provider. Uncaptured transmissions are Unknown. A run that renders no page still records the disclosure. Everything returned to a Syzygy surface or store remains subject to SEC-5. [SEC-2 and SEC-5](../../../.syzygy/governance/doctrine/security.md#non-negotiable-rules) [A-378 and A-380](../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md)

Matching or unclassifiable material is excluded at the affected boundary. Refuse the read, reference, storage, display or send that would carry it and keep excluded bytes out of the output and provider payload. A candidate that fails a required screen or anchor check stays withheld. Where an otherwise admissible view can display the exclusion, retain a safe reason without the rejected material. An ordinary lack of current admitted support is a scoped Unknown under VIS-2. The terminal command `close` retains the actual ready, incomplete, refused or stopped result and its evidence. Close, cancel, budget, and source/admission failures remain visible on their actual attempt. [Current command surface](../../../packages/polaris-dossier/src/cli.ts)

An authored page carries a stable slug, title, one reader question and ordered claim blocks or sections. Every load-bearing claim has an anchored, non-normative or epistemically labeled designation. The anchored form identifies the relevant block or section and each specific covering anchor. Each typed anchor binds the target class, durable identifier, optional fragment and state at authorship. Keep the block and anchor set small enough to identify which target supports which claim. Both projections preserve these associations, target state, epistemic labels and reasons, including any changed or unavailable target. [RFC7-2, RFC7-9, RFC7-10 and RFC7-13](../../../.syzygy/governance/contracts/rfcs/RFC-0007/narrative-contract.md)

The core checks citation identity, admission, target revision or evaluation and fragment or range resolution for unquoted references as well as excerpts. A quoted source span also resolves the pinned object, repository-relative path, exact range and selected-byte digest through the existing quote check. The independent fidelity reviewer judges whether the admitted target supports the surrounding assertion. A resolvable citation alone establishes no support. Both projections retain the checked distinctions and source provenance. The skill links to the existing exact-source evidence surface and the reader can follow the links by keyboard. [RFC7-33 and RFC7-34](../../../.syzygy/governance/contracts/rfcs/RFC-0007/rendering-and-surface.md)

### Observed baselines

| Subject | Population | Size | Reading material |
| --- | --- | --- | --- |
| is-plain-obj, advertised run `run-9e2acca857292a066359ae88c3801da5`, Syzygy `5bf8fdae7` | Tracker reports 26 HTML files. Site bytes unavailable at the named location. | Unknown | Tracker reports overview, two Poles, one deep dive and glossary carry authored reading material. |
| Synthetic one-file project, Syzygy `5bf8fdae797ef8e625972d76b68b28483db9bc49` | 19 HTML files through ordinary local check and render, including one exact-source file. | 602,034 bytes | The fixture nominates `index.html` (39,729 bytes) for its main argument. The renderer census does not classify authorship. |
| Redis, `run-ffe579c77dc21d9f6dd87ca6e2bc9301` | 15 retained pages in the published census, with 30 individual source routes deliberately excluded. | 14,227 words in the retained population. Byte total Unknown. | Six reader, two navigation, and seven run pages by the route classification below. Authorship distribution is Unknown. |

[Observed] The one-file [census](../../../docs/evidence/syzygy-jcgd-4/one-file-baseline.json) contains each HTML file's byte count and digest, and its [test-only fixture patch](../../../docs/evidence/syzygy-jcgd-4/one-file-fixture.patch) identifies the measurement. Apply that test-only patch in a scratch checkout of the measured commit with `git apply --unidiff-zero`. Its Vitest case writes the census to the local absolute path in `SYZYGY_LEAN_CENSUS`. The field `carriesDraftReadingContent` records the fixture's nominated main-argument route. It is declared by the fixture and does not measure whether other pages use draft-derived material. The measured paths, bytes and digests supply a controlled comparator for the unavailable historical site. The retained Redis [per-page record](../../../docs/evidence/pursuit-2026-11-21b/pilot/runs-page-words.json) binds the 15-page set to site digest `277985f62793973d2f3dd54faf6ab30dc6356f6c4248f6a82b7c83664456fef6`. The site's old bytes are unavailable in this session. `python3 scripts/dossier_pilot_runs.py --check` independently rederived the retained counts for six runs, five with sites. Neither measurement estimates real future readership or site quality. The later pilot owns that observation.

[Observed] The Redis evidence stores path and word counts. Applying the repository's separate [route classification](../../../scripts/dossier_page_classes.json) to those measured paths gives the following split.

| Class | Measured paths |
| --- | --- |
| Reader (6) | `index.html`, `glossary.html`, `poles/1.html`, `poles/2.html`, `poles/3.html`, `deep-dives/mechanism-deep-dive.html` |
| Navigation (2) | `contents.html`, `sources/index.html` |
| Run (7) | `appendix.html`, `clarifications.html`, `discovery.html`, `executions.html`, `review.html`, `size-report.html`, `understanding.html` |

### Page families and component disposition

The decision applies to default production of standalone pages for the successor. The skill may choose supported content for an identifiable reading question. The legacy artifact stays addressable under its recorded version. “Small” and “large” below are reader tasks, with baseline evidence informing their placement.

| Current family | Small repository reader question | Larger repository reader question | Proposed disposition |
| --- | --- | --- | --- |
| Overview, Poles, deep dives, sections, figures and walks | How do I use it and how does it work? | What is the essential workflow, and where can I trace an individual decision? | Survive as authored page choices. Keep accessible evidence, rather than a fixed page count on large projects. |
| Glossary | Which one term must I know to use this? | Where can I look up a domain term with multiple uses? | Survive when needed. Use first-use definitions for a small vocabulary and a reference page when readers return to it. |
| Contents | What is the next page? | Which major topic answers my question? | Retire standalone contents. Keep ordered page navigation and a local in-page contents list when useful. |
| Find by task, name index | Where do I start a common task? | Where is the maintenance task or exact named symbol? | Retire always-generated pages. An authored task or reference can survive when a task population warrants it. |
| Directory, unit, CI and infrastructure maps, atlas and deployment views | Which part matters to my one workflow? | Which components connect, where do they run, and where is that claim supported? | Retire automatic map/atlas routes. Use an authored figure or architectural page for a specific evidenced question. Admit supporting facts through their current screen and preserve their labels. |
| Test names | What verifies the behavior I care about? | Where are the admitted test declarations for the area I maintain? | Retire automatic standalone page. Survives as an authored reference when a distinct test-finding task warrants it. Keep bounded recognition and uncertainty as supporting data where warranted. |
| Rough edges, docs and code, release timeline, cliffs | Which evidenced limitation changes my next step? | What changed, where is the gap, or which limit should I plan around? | Retire automatic reference pages. Surface a material, supported limitation or release difference in its relevant reading page. |
| Size report, coverage, salience | Does this small guide answer my question? | Which bound, support extent or omitted population affects this account? | Retire default standalone size, coverage and salience reports. Retain useful measurements in the run record and link any needed evidence note from the affected reading page. |
| Execution history, discovery, clarifications, and understanding | Where can I check what this claim rests on? | What did the run observe, omit, ask or execute, and how did that affect the account? | Retire their automatic reading-directory pages. Preserve separate, identifiable records and meaningful linked disclosure, including an observed/inferred split and source exclusion. |
| Review and appendix | Can I rely on this statement and what is unresolved? | Which exact evidence, finding or omission governs this part of the guide? | Survive through one linked run appendix with its evidence anchors and review status. Keep full review and readiness records independently addressable. |
| Sources index and exact-source routes | Can I verify the cited words? | Which admitted source supplied the exact text and targeted range? | Survive as evidence destinations outside main reading navigation. Preserve pinned anchors and screening decisions. |

[Observed] In the 545e70ff tree, the package file census counts 136 TypeScript files in `packages/polaris-dossier/src` and 41 in `apps/three-surface-poc/src/polaris-generation` after excluding `.test.ts` and `.testkit.ts`. These counts locate a comparison surface.

| Component | Disposition | Constraint |
| --- | --- | --- |
| `packages/polaris-dossier` run, source, check, verifier, reference, session, and review seams | Justified | Pin consistency, admitted source, explicit failure and stable receipts are externally observable contract obligations. Bounded recognizers serve those obligations where the required checked facts use them. |
| `packages/polaris-dossier` fixed reading brief, page-specific population and display advice helpers | Residue at the new boundary | The skill owns reading questions and choice. Any required witness produced today by these helpers must remain reachable while .7 routes it to the successor or gives a retirement disposition. |
| `apps/three-surface-poc/src/polaris-generation` inert templates, navigation accessibility, source anchor and protected provider paths | Justified | Machine/human parity, exact source links, inert text and the applicable provider-mode and governed publication requirements remain supported. |
| `apps/three-surface-poc/src/polaris-generation` default page and atlas construction for the local skill form | Residue at the new boundary | A local verified shell and skill-selected pages cover the reader questions. Old versioned output remains reachable. |
| Polaris skill router and page authoring rubric | Gap | The successor needs an ordered, per-run page list and evidence-backed page authority linked to its review. Existing work syzygy-jcgd.6 owns the skill change. |

### Review and migration

The skill's own rereading in the sketch is author preparation. The independent rendered-design reviewer evaluates the exact frozen site and issues the design verdict the core counts with its dispositions and artifact identity. The independent fidelity verdict evaluates claims against their admitted evidence. A changed draft or site receives a newly bound review before the changed bytes carry a positive review claim.

The design reviewer compares every emitted page route, including unlinked routes, with the frozen reading-page list and the identified set of deliberate evidence destinations. Account for each route once as a distinct supported reader question or an explicit evidence obligation. For a reading page, record its first-glance question, where the answer starts, and its route to the reader's next action. An unplanned populated report and a zero-only reading section fail the review. An identified review record or exact-source destination satisfies its evidence role when it resolves under the same disclosure and access rules. The reviewer checks a real narrow view and keyboard path with scripts off. Summarize a significant omission once in the appendix and link its safe disclosure from affected passages. Use a named next action for a refusal.

Version choice binds at init/brief and keeps its source policy and exact artifact shapes. Finish in-flight runs with their original renderer and checks. Start the successor only through its separate version and explicitly routed entry. Reopen archived pages, site hashes, verdicts and review anchors under their recorded identity. The later pilot compares old and new core receipts and the cold reader's actual navigation on one small and one mid-size source. Rollback removes the successor routing for new runs while preserving receipts already bound to that version. The spec and trim work items name any compatibility exit conditions before removing an old reader path.
