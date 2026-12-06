# Newcomer depth acceptance coverage

| Behavior | Verification |
| --- | --- |
| Each question carries its frozen depth and read | `newcomer-probe.test.ts` and `newcomer-depth.test.ts`, the question schema tests with literal depths |
| Shorter-read copies omit exactly the deeper parts | `newcomer-depth.test.ts`, depth views over controlled pages: each depth, nested wrappers, no wrapper |
| A malformed wrapper leaves the packet unbuilt | `newcomer-depth.test.ts`: an unclosed wrapper of each depth, a stray `div` end tag, a wrapper with no `data-depth` and one with `data-depth` 4 |
| A shorter-read citation must be on that read's copy | `newcomer-depth.test.ts`, `validateNewcomerAnswers` over a section placed inside a 5-minute wrapper, since current renders put none there |
| Answers reported by read | `newcomer-depth.test.ts`, a fixture graded per depth; status line over frozen answers in `status.test.ts` |
| Lines unchanged while no answers count; grades Unknown | `newcomer-probe.test.ts` literals; the dossier golden digests unchanged; the provider golden unchanged |
