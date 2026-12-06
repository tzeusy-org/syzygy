# Attended operator view design

[Inferred] The entry remains the existing Polaris URL command and local
supervisor. The view projects observations from the same run and attempt
through its terminal and plain-text surfaces. VIS-2 controls observation and
Unknown. RFC7-33 and RFC7-34 govern discoverable and accessible local
navigation. SEC-2 and SEC-5 still govern Syzygy's admitted bytes. The design
adds a presentation obligation within these boundaries.

| Observed state | First cue and available action | Evidence needed |
| --- | --- | --- |
| Ordinary system wait | Run and attempt, as-of instant, stage, deadline, named limit values or reasoned Unknown, and no operator action required | Same-attempt observations revalidated for this evaluation |
| Detached live attempt | Observed detach start, original deadline and attach action | Current same-attempt detach observation |
| Reattached | Same run and attempt as the detach cue and one observed interval; repeated attach is effect-free | Two verified ordered endpoints bound to that attempt |
| Missing, stale or foreign state | Unknown with reason and safe help | An admissible observation for a stronger claim |
| Current eligible Author clarification | Author action and usable keyboard help, or plain-text recovery on the available local path | Same-attempt eligibility revalidated for this evaluation and actual supported focus route |
| Stop requested | Outstanding termination check; no resume action | Current evidence for each owned session required by checked resume |
| Stop verified | Checked resume when all ordinary gates still allow it | Verified stop, original unexpired deadline and ordinary inputs |
| Deadline expired | Bounded refusal and safe help | Original deadline and a known current time |

[Observed] At the protected v2.85 tree, `polaris.ts` checks the declared
deadline, attaches to the tmux session, and presents the stage and a general
Author-window hint. The retained stop output asserts that all sessions ended
after an unchecked tmux termination request. The author brief and draft check govern the
author's clarification limit; the view has no verified eligibility/answer
receipt. The live attach and stop observations, attempt endpoint evidence,
and available keyboard route still require implementation proof.
[Source](https://github.com/tzeusy-org/syzygy/blob/687d1bfe88d0dda90764e909295062627931f649/packages/polaris-dossier/src/polaris.ts)
[Author brief](https://github.com/tzeusy-org/syzygy/blob/687d1bfe88d0dda90764e909295062627931f649/packages/polaris-dossier/src/brief.ts#L377)

[Inferred] A safe question cue can use an admitted same-attempt eligibility
fact without quoting its body or observing a raw terminal transcript. The
operator may interact directly with the existing Author session under the
brief. A cue or focus move performs no input or process effect. When the
implementation cannot establish the fact or a supported focus route, the
corresponding Unknown or recovery cue preserves the underlying interaction.
The inherited draft check retains its own recorded-clarification rule.

[Inferred] The historical attended design called for a first acknowledgement.
This successor applies that timing to the existing stage report and adds
run and attempt identities, evaluated limits and the supported action. A detach leaves
the workflow running, repeat attach stays idempotent, and a stopped or
expired state identifies the safe recovery currently supported. A keyboard
route is presented where present and remains visible without color. Existing
configuration and question limits remain authoritative. Literal colors,
shortcuts and exact terminal copy are left to the local implementation.
[Prior independently reviewed design](../polaris-dossier-one-command-run/ATTENDED-VIEW-DESIGN.md)
[Implementation witnesses](VERIFICATION.md)
