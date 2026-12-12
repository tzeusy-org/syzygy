# Operator-agent newcomer questions by reading depth

The predecessor for REQ-polaris-generation-035 is its complete effective text in the dossier newcomer probe amendment, version 2.82. [Exact wording diff](REQUIREMENTS.diff). [Replacement requirement](proposed/polaris-generation/spec.md).

| Requirement | Change |
| --- | --- |
| REQ-polaris-generation-035 | Adds one paragraph, three scenarios and one case for version 2.98. The paragraph gives each newcomer question a frozen reading depth (30 seconds: purpose, beneficiary, central thesis, uncertainty; 5 minutes: important capabilities, a limit; everything: one architectural choice). The packet becomes format `/2`, with each question's depth and a copy of each page at the two shorter reads, with deeper wrappers removed. Tags are read as HTML reads them, with a case-insensitive backstop. A malformed depth wrapper leaves the packet unbuilt: one that does not close, a stray `div` end tag, a depth absent or not 1, 2 or 3, or a `</div` in raw text or an attribute value. A shorter-read citation must name a section on that read's copy. Where answers count, the region, review page, machine view and status report answers by read. No inherited sentence or scenario changes. |

Grading is unchanged: every grade stays Unknown (`not-graded`), and the probe stays advice. While no answers count, every rendered line stays the 2.82 text. The question file and its digest (REQ-polaris-generation-033 version 2.27) and the reading depths of REQ-polaris-generation-034 version 2.65 are read, never changed. The probe sends nothing to a provider beyond what the run's declared sessions already send.

A revert restores the 2.82 packet and lines. Answers checked against a 2.98 packet then no longer count at the next render. Sites that are already stored keep their bytes.
