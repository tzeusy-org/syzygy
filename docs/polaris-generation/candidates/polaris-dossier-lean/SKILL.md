---
name: polaris-dossier-lean
description: Choose a reading path for a local Polaris dossier and load the page guidance that answers its reader's next question. Use this candidate when rehearsing the lean Polaris skill without starting a dossier run.
metadata:
  owner: tze
  authors: [OpenAI Codex]
  status: draft
---

# Polaris dossier reading plan

This package rehearses the [A-384 direction](../../../../openspec/changes/polaris-lean-rescope/proposal.md). The current run brief and artifact schema govern every real dossier. Use the active Polaris dossier skill for run acquisition, drafting, checking and terminal disposition until the successor is effective.

1. Start with the intended reader and a pinned, admitted source summary. A page earns a place when it answers a distinct question with admitted evidence. A file count helps describe scope. It supplies no answer on its own.
2. For a compact project, start with **Using it** and **How it works** when both have support. Add overview or a deeper reading page only if it answers a different question. A map needs several admitted source units, a practical relationship question and evidence of the relation. A figure may answer the question on a page already selected.
3. Run the [reading-plan helper](../../../../scripts/polaris_reading_plan.py) from the Syzygy checkout with one JSON object on stdin. Provide `fileCount` and `unitCount` from the admitted metadata, using null for unknown counts. Set `audience` to `newcomer`, `maintainer` or `operator`. Mark `usage`, `mechanism`, `overview`, `deep-dive` and `map` as `supported`, `unknown` or `withheld` in `support`. A `supported` value records your evidence judgment. It confers no source admission or verification. The output names both proposed pages and gaps.
4. Resolve the package from this file's actual directory. Follow only the links for selected questions, one or two at a time as you draft. If a question fits none of the kinds, state the question, its reader and its admitted evidence before inventing a page. If the reader's first question lacks evidence, record the affected gap and reason.
5. Keep a short first answer, links reaching the pinned supporting evidence, and a question-led reading order. Give a material Unknown or safe omission a visible reason. Screen everything returned to a surface or store. The core verifies citation and quote identities. Independent design and fidelity reviewers judge the exact frozen site and its evidence. Recheck any changed candidate.

| Reader question | Page guidance |
| --- | --- |
| How do I use it? | [Using it](subskills/polaris-usage/SKILL.md) |
| How does it work? | [How it works](subskills/polaris-mechanism/SKILL.md) |
| What does this project do for me? | [Overview](subskills/polaris-overview/SKILL.md) |
| Which specific decision or boundary should I trace? | [Deep dive](subskills/polaris-deep-dive/SKILL.md) |
| Which units connect for the task I need to do? | [Map](subskills/polaris-map/SKILL.md) |
