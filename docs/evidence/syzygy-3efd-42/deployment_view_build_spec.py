#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.77 (syzygy-3efd.42): a deployment view Syzygy derives from what the
repository's Compose files, Kubernetes manifests and Terraform configurations declare, drawn on the infrastructure map and, where a
deployment page draws no placement of its own, on that page; omitted with its reason where nothing is declared.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: deployment_view_build_spec.py <worktree> <out>.

1. No line of the requirement is amended in place.
2. Seven paragraphs immediately after the paragraph that keeps an earlier-schema draft as the predecessor checks and renders it (design
   D1 to D7): schema v26; rule `deployment-view` version 1; page-view table `polaris-dossier-page-views-v2`; where the view is drawn;
   the page-view findings under table v2; brief v34; earlier schemas and the provider mode.
3. The scenarios, last in the requirement. Every schema literal of the predecessor comes from its constants (`PRED_SCHEMA`); a rebuild
   over a later predecessor changes the predecessor constants and retires every review of the earlier build (rule 10).
"""
import pathlib
import sys

V = '2.77'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# Drafted over page views 2.74 (A-372) on main at 46aa4aaa2, rebuilt over the decision-record harvest 2.75 (syzygy-3efd.46) at 10759ec70
# and over the glossary terms 2.76 (syzygy-ea4w.8, schema v25, brief v33) at 19c2dac61; each rebuild changed these constants alone.
# Brief v33 carries brief v32's page-view paragraph unchanged, so brief v34's paragraph still follows it.
PREDECESSOR = 'openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier glossary terms'
PRED_VERSION = '2.76'
PRED_NAME = 'glossary terms'
PRED_SCHEMA = 'v25'
PRED_BRIEF = 'v33'
# The paragraph that keeps an earlier draft as the predecessor checks and renders it; the new text goes immediately after it.
ANCHOR = 'A draft in schema v23 or earlier SHALL be checked and rendered exactly as this requirement checked and rendered it before version 2.74'
# The paragraph of the predecessor's brief that brief v34's paragraph follows.
PRED_BRIEF_PARAGRAPH = 'the page-view paragraph brief v32 carries'

src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier deployment view: what the repository declares it deploys, drawn by Syzygy'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. For a draft of schema v26, Syzygy draws a deployment view, by rule "
            "`deployment-view` version 1, from the services, objects, resources and modules the repository's Compose files, "
            "Kubernetes manifests and Terraform configurations declare: one figure on the infrastructure map, every element of it "
            "derived and Inferred, and the same figure on each produced page of `pageType` `deployment` that draws no placement of "
            "its own, which page-view table `polaris-dossier-page-views-v2` counts as that page's view. Where the tree declares "
            "nothing, the view is omitted with that reason, and where what it declares cannot be established, the view is Unknown, "
            "never guessed. Brief v34 says so. A draft of schema " + PRED_SCHEMA + " or earlier keeps its findings and its bytes. Every sentence and "
            "scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

INFRA_RULES = '`compose-file`, `kubernetes-manifest` and `terraform-configuration`'
NONE_SENTENCE = ('No deployment view is drawn: no Compose file, Kubernetes manifest or Terraform configuration of the tree declares a '
                 'service, an object, a resource or a module.')
UNKNOWN_HEAD = 'The deployment view is Unknown:'
PARTIAL_HEAD = 'This view may be incomplete:'
# Each reason, in the order the rule tries them, with the words that state it; every reason but `manifests` takes NOT_DECLARED in the
# Unknown sentence.
REASONS = {
    'manifests': 'the infrastructure files of the tree are not established at this render',
    'withheld': 'a candidate file of these rules is left out because its path matches a secret detector',
    'set-apart': 'a candidate file of these rules is set apart as vendored, generated or test content',
    'unread': 'a candidate file of these rules is Unknown, or is read and counted and not listed',
    'values-left-out': 'a value in a file of these rules was left out by the value check, so its fact is not recorded',
    'not-listed': 'facts of the manifest files are counted and not listed',
}
NOT_DECLARED = ', and no fact recorded declares a service, an object, a resource or a module'
QUESTION = 'What does the repository declare it deploys, and what depends on what?'
CAPTION = 'Deployment view: what the Compose, Kubernetes and Terraform files declare'

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v26` (version {V}) is a schema-{PRED_SCHEMA} draft in every respect: it adds, '
    'removes and changes no member, and its draft schema is the schema-' + PRED_SCHEMA + ' schema with only its version constant and the '
    'table that the description of `pageType` names, `polaris-dossier-page-views-v2` in place of `polaris-dossier-page-views-v1`, changed. '
    'What differs is how Syzygy reads and renders it: a v26 draft is read against page-view table `polaris-dossier-page-views-v2` '
    '(below) where a draft of an earlier schema that carries `pageType` is read against table `polaris-dossier-page-views-v1`, and '
    'the render of a v26 draft carries the deployment view (below) where the render of an earlier draft carries none. The schema '
    'version is the switch, so that a draft written before this version is read and rendered as it was written to be.'
)

RULE = (
    f'Rule `deployment-view` version 1 (version {V}) is a projection, pure and Syzygy\'s own: from the declared manifest facts of '
    'version 2.7 as one derivation holds them (the render\'s member where it renders, the facts check derives where it checks), it '
    f'takes the listed facts of the three recognizers {INFRA_RULES} of version 2.14, and of no other recognizer (a make target or a '
    'CMake target says what is built, not where it runs), and gives the deployment view: boxes, arrows, a state and a reason. It '
    'reads no field those recognizers do not read and no body: no Compose network, volume, environment value or env file, no '
    'Kubernetes selector, `data`, `stringData` or `spec`, and no Terraform reference or argument but a module\'s `source`. Its '
    'boxes are, in the order the facts are listed: one per `service` fact, labelled `service <service>`, or `service <service>: '
    '<image>` where the same file lists exactly one `service-image` fact naming that service; one per `kubernetes-object` fact, '
    'labelled `<kind> <name>`, or `<kind> with no name` where its name is null; one per `terraform-resource` fact, labelled '
    '`<type> <name>`; and one per `terraform-module` fact, labelled `module <name>`. A `kubernetes-object` of kind `Secret` gives '
    'a box of its kind and name alone, the two values version 2.14\'s list already shows, and nothing of its data, which no '
    'recognizer reads. Its arrows are, in the order the facts are listed, one per `service-depends-on` fact whose `from` and `to` '
    'each name a `service` fact of the same file, from the first box of that file naming `from` to the first naming `to`, '
    'labelled `depends on`; a `service-depends-on` fact naming a service its file does not declare draws no arrow and stays in '
    'the map\'s list. A `service-port` fact draws nothing and stays in the list. Every box and arrow is Inferred, as the fact it '
    'is drawn from is, and carries that fact\'s identity as `data-manifest-id`: the view states what files declare, never what is '
    'deployed, runs, is reachable or depends on what at run time, and never joins a box of one file to a box of another. Its '
    'reason is the first of these that applies, read from the member and from its entries of the three recognizers: '
    '`manifests` where the member is not established; `withheld` where an entry\'s `secretPathsLeftOut` is more than 0; '
    '`set-apart` where an entry\'s `setApart` is more than 0; `unread` where an entry\'s `unknown` or `filesNotListed` is more '
    'than 0; `values-left-out` where an entry\'s `valuesLeftOut` is more than 0; `not-listed` where the member\'s '
    '`factsNotListed` is more than 0; and null where none applies. Its state is exactly one of four: `drawn` where it has 1 to 25 '
    'boxes; `too-many` where it has more than 25 boxes, the bound of a computed map\'s figure (version 2.9); `none-declared` '
    'where it has no box and its reason is null, so the member is established, over the three entries `secretPathsLeftOut`, '
    '`setApart`, `unknown`, `valuesLeftOut` and `filesNotListed` are each 0, and the member\'s `factsNotListed` is 0: Syzygy '
    'read every file that could declare a deployment and recorded every fact it read, and none declares one; and `unknown` where '
    'it has no box and its reason is not null. An absent declaration is `none-declared` only where nothing could have hidden one '
    '(VIS-2): it is never inferred from silence. A `drawn` or `too-many` view whose reason is not null is partial: what it shows '
    'was declared, and something of the files it rests on was not read or not recorded. Two derivations of the same member give '
    'the same view.'
)

TABLE = (
    f'Page-view table `polaris-dossier-page-views-v2` (version {V}) is data: table `polaris-dossier-page-views-v1` of version '
    '2.74 with one entry more, and every v1 row unchanged. Its six page types, their names and the figure kinds each row lists are '
    'v1\'s, in v1\'s order. The entry it adds is on the `deployment` row: the derived view `deployment-view`, which says that the '
    'deployment view of rule `deployment-view` version 1, where its state is `drawn`, is that row\'s view on a page that draws no '
    'figure of the row\'s kinds. No other row names a derived view. Table v1 is not changed by this version and stays the table a '
    f'draft of schema {PRED_SCHEMA} or earlier that carries `pageType` is read against; table v2 is the table a v26 draft is read against. A change to a row, a kind or '
    'a derived view is a new table version, and a change to the rule is a new rule version, each by a change to this requirement.'
)

DRAWN = (
    'For a v26 draft, the deployment view SHALL be drawn, and its absence stated, as follows. On the infrastructure map, the '
    'coverage line, which for an earlier draft ends `No figure is drawn: no rule of this version draws one from these facts.`, '
    f'ends instead `The deployment view below is drawn by rule deployment-view version 1 from the facts of compose-file, '
    f'kubernetes-manifest and terraform-configuration.`; then, immediately before `<h2>Every declared fact</h2>`, where the state '
    f'is `drawn`, one figure, drawn as version 2.9 draws a computed map\'s figure: `<figure class="computed-map" '
    f'data-visual-provenance="computed" data-map="infrastructure">`, its drawing and its text form switched by the map\'s container '
    f'query, its legend listing the line style of an Inferred element, and its tally reading `<b> boxes and <a> arrows, derived by '
    f'Syzygy: 0 observed, <n> inferred, 0 unknown.`, `<b>` and `<a>` written as version 2.9 writes a count; its caption is '
    f'`{CAPTION}` and its fixed question, as version 2.74 gives one to each figure Syzygy draws itself, is `{QUESTION}`; where it '
    f'is `too-many`, `<p class="map-note"><n> deployment boxes are declared: too many to draw in one figure, so they are listed '
    f'below.</p>`; where it is `none-declared`, `<p class="deployment-omitted" data-deployment-view="none-declared">'
    f'{NONE_SENTENCE}</p>`; and where it is `unknown`, `<p class="deployment-omitted" data-deployment-view="unknown" '
    f'data-epistemic="unknown">{UNKNOWN_HEAD} <words>.</p>`, `<words>` being, for `manifests`, `{REASONS["manifests"]}`, and for '
    f'each other reason its words followed by `{NOT_DECLARED}`: `{REASONS["withheld"]}` for `withheld`, `{REASONS["set-apart"]}` '
    f'for `set-apart`, `{REASONS["unread"]}` for `unread`, `{REASONS["values-left-out"]}` for `values-left-out` and '
    f'`{REASONS["not-listed"]}` for `not-listed`; where the member is not established, that sentence follows the map\'s `Not '
    f'established.` sentence. Where the view is partial, `<p class="deployment-partial" data-epistemic="unknown">{PARTIAL_HEAD} '
    f'<words>.</p>`, `<words>` its reason\'s words alone, follows the figure or the `too-many` note. On each produced section or '
    'deep dive of `pageType` `deployment` that has no figure of the `placement` kind table v2 lists for that row, produced and '
    'homed on it, and only where the state is `drawn`, the same figure SHALL be drawn immediately after the figures whose home '
    'the page is, where the page\'s own figures go, with the same caption, question, boxes, arrows, legend, tally, marks and '
    'identities, followed by the partial sentence where the view is partial. Such a page that carries no `viewOmitted` passes '
    'check only where check\'s view is `drawn`; where the render\'s view is not `drawn` there (the render read a member check did '
    'not), the page SHALL hold in that place, instead of the figure, `<p class="deployment-omitted" data-deployment-view="<state>" '
    'data-epistemic="unknown">The deployment view is Unknown at this render: check drew it from the tree, and this render did not '
    'derive it.</p>`, `<state>` the render\'s state, and never nothing. There the figure is drawn in one form: its drawing, in a '
    '`<div class="diagram-scroll">`, followed by its text form, an `<ol class="deployment-list">` of the same items, each ending '
    'with the words ` (inferred)`, since no rule on that page marks an Inferred item, both always shown, so that the page needs '
    'no size query. This amends version 2.9\'s statement that a map figure\'s two forms are '
    'switched by a container query, which holds on a map page and not on a deployment page; version 2.9\'s sentence that no page '
    'but a map page carries a map style rule holds unchanged. A deployment page that shows the view changes in these bytes '
    'alone: the figure, the partial sentence where it applies, that Unknown sentence where it applies, and, where its figure\'s question is the first on the page, the '
    'figure-question style rule version 2.74 gives a page holding one. The figure\'s index is `map-infrastructure-1` on the map, '
    'and `_deployment-section-<id>` or `_deployment-deep-dive-<id>` on a section or deep dive whose id is `<id>`; as for every '
    'map figure, the index gives the caption the id `diagram-title-<index>`, the text form the id `diagram-text-<index>`, the '
    'drawing `aria-labelledby` and `aria-describedby` naming those two, and its arrowhead marker the id `arrow-<index>`. A '
    'diagram\'s identity is a handle, whose first character is a letter or a digit, so an index beginning `_` is never a draft '
    'figure\'s and none of these ids is one a draft figure on the page takes. A page that draws a placement of its own shows that '
    'figure and not the derived one, and no page of an earlier draft, and no page of any type but `deployment`, shows it. The '
    'copy on a deployment page is a map figure, as version 2.9 states one, and not a figure of the draft: check\'s figure fit '
    'does not list it, the reading ledger does not count it, and it takes no entry in the fidelity verdict, the name index or '
    'the contents; the size report measures each page as rendered, so the page\'s measures include it. `machine.json` SHALL '
    'carry, for a v26 draft, inside `computedMaps`, a member `deploymentView`: `{"rule": "deployment-view", "ruleVersion": 1, '
    '"state", "reason", "boxes", "arrows"}`, `state` and `reason` the view\'s, and `boxes` and `arrows` its counts (0 where it is '
    'not `drawn` or `too-many`, the boxes it would hold where it is `too-many`, and no arrow then), and `computedMaps.'
    'infrastructure.figures` counts the figure on the infrastructure map, 1 where the state is `drawn` and 0 otherwise. Which '
    'pages show the view is not published as a member: the figure on a page is all that says so, and no page, `machine.json` or '
    'published record holds a `pageType` value. The figure\'s labels are the facts\' values as the member holds them, which the '
    'member admits and value-checks as version 2.7 states, so the figure shows nothing the infrastructure map\'s list does not.'
)

FINDINGS = (
    'For a v26 draft Syzygy SHALL report the findings of kind `page-view` and `figure-question` as version 2.74 states them for a '
    'v24 draft, read against table v2, and with this one difference: a produced page of `pageType` `deployment` that has no figure '
    'of the `placement` kind, produced and homed on it, has its view where the deployment view\'s state, as check derives it from '
    'the facts it derives, is `drawn`. So such a page that carries no `viewOmitted` draws no finding, and one that carries a '
    '`viewOmitted` draws the finding of kind `page-view` at its `viewOmitted` with the detail `` <place>: Syzygy draws the '
    'deployment view the repository declares on this page; remove `viewOmitted` ``. Where the state is `too-many`, '
    '`none-declared` or `unknown`, the page owes its view as version 2.74 states, and draws the same finding with the same detail '
    'where it has none and gives no reason: the author draws a `placement` from what the repository says, or says in '
    '`viewOmitted` why the page has none. Check derives the facts the view rests on from the same pinned tree, admitted by the '
    'same bound policy, by the same recognizers as the render, so the state check reads is the state the render draws; check '
    'records no state and publishes none, and the render never reads one from a check record.'
)

BRIEF_PARAGRAPH = (
    'Where the repository declares its deployment in Compose files, Kubernetes manifests or Terraform configurations, Syzygy '
    'draws a deployment view from those declarations on the infrastructure map, and on each page whose `pageType` is '
    '`deployment` and that draws no `placement` of its own; that page then has its view, so give it no `viewOmitted`. A '
    '`placement` you draw replaces it on your page. Where the repository declares nothing, or what it declares cannot be read, '
    'Syzygy draws none and says why on the infrastructure map: then draw a `placement` from what the repository says, or say in '
    '`viewOmitted` why the page has none.'
)

BRIEF = (
    f'Brief v34 SHALL issue schema v26; it is brief {PRED_BRIEF} changed only in its version line, its draft-schema line, which names '
    f'schema v26 and that schema\'s digest, its naming of page-view table `polaris-dossier-page-views-v1`, which becomes '
    f'`polaris-dossier-page-views-v2`, and one paragraph placed immediately after {PRED_BRIEF_PARAGRAPH}, which reads: '
    f'"{BRIEF_PARAGRAPH}" Every statement above of what brief {PRED_BRIEF} carries, equals or differs by holds of brief v34 apart from '
    f'those differences, and brief v34 prints its readability heading and guidance as brief {PRED_BRIEF} prints them. The success '
    'report and the brief record SHALL name brief v34.'
)

EARLIER = (
    f'A draft in schema {PRED_SCHEMA} or earlier SHALL be checked and rendered exactly as this requirement checked and rendered it '
    f'before version {V}, the same findings and the same bytes of every page, of `machine.json` and of every record check writes: '
    'its infrastructure map draws no figure and ends its coverage line as before, `computedMaps` carries no `deploymentView`, and '
    'a deployment page of a draft carrying `pageType` is read against table v1. The provider mode is unaffected: the provider '
    'stages\' closed draft schema gains no member, and the rendered bytes the provider golden pins do not change. The rule, its '
    'labels, states, reasons and bound, table v2, the sentences, the figure\'s caption and question, the member and the finding\'s '
    'detail above are this version\'s, and a change to any of them is a change to this requirement.'
)

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', SCHEMA, '', RULE, '', TABLE, '', DRAWN, '', FINDINGS, '', BRIEF, '', EARLIER]

SCENARIOS = f'''
#### Scenario: A Compose file yields a deployment view whose every element is derived

- **WHEN** a schema-v26 draft that passes check is rendered over a tree whose one candidate file of the three recognizers is `compose.yaml`, declaring the services `web`, with the image `nginx:1.25`, the port `8080:80` and a `depends_on` naming `db`, and `db`, with the image `postgres:16`
- **THEN** the infrastructure map holds, immediately before `<h2>Every declared fact</h2>`, one figure with `data-visual-provenance="computed"` and `data-map="infrastructure"`, whose caption is `{CAPTION}` followed by `<span class="figure-question">{QUESTION}</span>`, with two boxes, `service web: nginx:1.25` and `service db: postgres:16`, and one arrow, `depends on`, from the first to the second, each box and the arrow Inferred and carrying the `data-manifest-id` of the fact it is drawn from, and the tally `2 boxes and 1 arrow, derived by Syzygy: 0 observed, 3 inferred, 0 unknown.`
- **AND** its coverage line ends `The deployment view below is drawn by rule deployment-view version 1 from the facts of compose-file, kubernetes-manifest and terraform-configuration.`, `machine.json`'s `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "drawn", "reason": null, "boxes": 2, "arrows": 1}}` and `computedMaps.infrastructure.figures` is 1
- **AND** the port draws no box and stays in the map's list

#### Scenario: A Kubernetes manifest and a Terraform configuration yield their objects, resources and modules

- **WHEN** a schema-v26 draft that passes check is rendered over a tree whose candidate files of the three recognizers are a Kubernetes manifest at the path deploy/app.yaml, declaring a `Deployment` named `api` and a `Service` named `api`, and a Terraform configuration at the path infra/main.tf, declaring the resource `aws_instance` `web` and the module `vpc` from source `./modules/vpc`
- **THEN** the infrastructure map's deployment figure holds four boxes, in this order, `Deployment api`, `Service api`, `aws_instance web` and `module vpc`, and no arrow, and `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "drawn", "reason": null, "boxes": 4, "arrows": 0}}`

#### Scenario: A tree that declares nothing yields the reasoned omission

- **WHEN** a schema-v26 draft that passes check, holding a produced section `dp` of `pageType` `deployment` that carries the `viewOmitted` `Nothing in the repository says where it runs.`, is rendered over a tree with no candidate file of `compose-file`, `kubernetes-manifest` or `terraform-configuration`
- **THEN** the infrastructure map holds `<p class="deployment-omitted" data-deployment-view="none-declared">{NONE_SENTENCE}</p>` and no figure, `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "none-declared", "reason": null, "boxes": 0, "arrows": 0}}`, `computedMaps.infrastructure.figures` is 0, and no page holds a deployment figure
- **AND** the same draft without the `viewOmitted` draws a finding of kind `page-view` at `$.sections[0].pageType` with the detail `` section dp: page type deployment owes a figure of kind placement, produced and homed on it; draw one, or say why it has none in `viewOmitted` ``

#### Scenario: A declaration that cannot be read makes the view Unknown, never absent

- **WHEN** a schema-v26 draft that passes check is rendered over a tree whose one candidate file of the three recognizers is a `compose.yaml` that the reader refuses (it uses an alias), so its file entry is Unknown and it lists no fact
- **THEN** the infrastructure map holds `<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">{UNKNOWN_HEAD} {REASONS["unread"]}{NOT_DECLARED}.</p>` and no figure, and `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "unknown", "reason": "unread", "boxes": 0, "arrows": 0}}`
- **AND** a produced section of `pageType` `deployment` that draws no `placement` and carries no `viewOmitted` draws the finding of kind `page-view` at its `pageType`, as where nothing is declared

#### Scenario: A file Syzygy did not read, or a value it did not record, never yields an absent declaration

- **WHEN** a schema-v26 draft that passes check is rendered over a tree whose one candidate file of the three recognizers is a `docker-compose.yml` under a `tests/` directory, which version 2.7 sets apart and does not read
- **THEN** the infrastructure map holds `<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">{UNKNOWN_HEAD} {REASONS["set-apart"]}{NOT_DECLARED}.</p>`, no figure and no sentence that nothing is declared, and `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "unknown", "reason": "set-apart", "boxes": 0, "arrows": 0}}`
- **AND** where the tree's one candidate is instead a `compose.yaml` whose one service's name is longer than the value bound of version 2.7, so no `service` fact is recorded and the entry's `valuesLeftOut` is 1, the map holds the same sentence with the words for `values-left-out` and `computedMaps.deploymentView.reason` is `values-left-out`
- **AND** where the tree's one candidate is a `compose.yaml` whose path matches a secret detector, the reason is `withheld`

#### Scenario: A view resting on a file that was not read says it may be incomplete

- **WHEN** a schema-v26 draft that passes check, holding a produced section `dp` of `pageType` `deployment` that is the home of no diagram, is rendered over a tree holding the `compose.yaml` of the Compose scenario and a second `compose.yaml` under `b/` that the reader refuses
- **THEN** the infrastructure map holds the deployment figure, followed by `<p class="deployment-partial" data-epistemic="unknown">{PARTIAL_HEAD} {REASONS["unread"]}.</p>`, and `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "drawn", "reason": "unread", "boxes": 2, "arrows": 1}}`
- **AND** the page that renders `dp` holds the same figure followed by the same sentence

#### Scenario: Too many declared boxes are listed, not drawn

- **WHEN** a schema-v26 draft that passes check is rendered over a tree whose one candidate file of the three recognizers is a `compose.yaml` declaring 26 services and no image
- **THEN** the infrastructure map holds `<p class="map-note">26 deployment boxes are declared: too many to draw in one figure, so they are listed below.</p>`, no figure, and all 26 `service` facts in its list, and `computedMaps.deploymentView` is `{{"rule": "deployment-view", "ruleVersion": 1, "state": "too-many", "reason": null, "boxes": 26, "arrows": 0}}`

#### Scenario: A deployment page that draws no placement shows the derived view as its own

- **WHEN** a schema-v26 draft holds a produced section `run` of `pageType` `runtime`, the home of a produced `flow`, and a produced section `dp` of `pageType` `deployment`, the home of no diagram and carrying no `viewOmitted`, and is checked and rendered over the tree of the Compose scenario
- **THEN** check reports no finding of kind `page-view`, and the page that renders `dp` holds, immediately after the figures whose home `dp` is, the deployment figure whose caption has the id `diagram-title-_deployment-section-dp`, with the same caption, question, boxes, arrow, tally and identities as the infrastructure map's, drawn in one form, its drawing followed by `<ol class="deployment-list" id="diagram-text-_deployment-section-dp">`, each of whose items ends with ` (inferred)`, and the page carries no map style rule, and the page that renders `run` holds no deployment figure
- **AND** where the render instead reads a member that is not `derived`, while check read the derived one, the page that renders `dp` holds, in place of the figure, `<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown at this render: check drew it from the tree, and this render did not derive it.</p>`
- **AND** where `dp` instead carries the `viewOmitted` `Nothing is deployed.`, check reports a finding of kind `page-view` at `$.sections[1].viewOmitted` with the detail `` section dp: Syzygy draws the deployment view the repository declares on this page; remove `viewOmitted` ``
- **AND** where `dp` is instead the home of a produced `placement`, its page shows that placement and no deployment figure, while the infrastructure map still holds its own

#### Scenario: Table v2 is table v1 with one derived view, read by schema v26 alone

- **WHEN** the draft of the scenario before, with `dp` the home of no diagram and carrying no `viewOmitted`, is written in schema v24 instead, every other byte the same, and checked over the same tree
- **THEN** check reads it against table v1 and reports a finding of kind `page-view` at `$.sections[1].pageType` with the detail `` section dp: page type deployment owes a figure of kind placement, produced and homed on it; draw one, or say why it has none in `viewOmitted` ``
- **AND** table v2's six rows name the same page types and the same kinds, in the same order, as table v1's, and only its `deployment` row names a derived view, `deployment-view`

#### Scenario: An earlier schema keeps its bytes

- **WHEN** a draft of schema {PRED_SCHEMA} that passes check is rendered over the tree of the Compose scenario
- **THEN** its infrastructure map holds no figure and its coverage line ends `No figure is drawn: no rule of this version draws one from these facts.`, `computedMaps` carries no member `deploymentView` and `computedMaps.infrastructure.figures` is 0, and every page, `machine.json` and every record check writes is byte for byte what this requirement gave it before version {V}

#### Scenario: Brief v34 says where the deployment view comes from

- **WHEN** the agent brief is issued for an operator-agent run
- **THEN** the brief is `polaris-dossier-brief-v34`, issuing schema `polaris-dossier-local-draft-v26`, and equals brief {PRED_BRIEF} for the same run except its version line, its draft-schema line, its naming of table `polaris-dossier-page-views-v2` in place of `polaris-dossier-page-views-v1`, and one paragraph immediately after {PRED_BRIEF_PARAGRAPH}, which reads "{BRIEF_PARAGRAPH}"
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
