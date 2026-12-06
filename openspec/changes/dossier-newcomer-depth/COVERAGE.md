# Newcomer depth acceptance coverage

| Behavior | Verification |
| --- | --- |
| Each question carries its frozen depth and read | `newcomer-probe.test.ts` and `newcomer-depth.test.ts`, the question schema tests with literal depths |
| Shorter-read copies omit exactly the deeper parts | `newcomer-depth.test.ts`, depth views over controlled pages: each depth, nested wrappers, no wrapper |
| A malformed wrapper leaves the packet unbuilt | `newcomer-depth.test.ts`: an unclosed wrapper of each depth, a stray `div` end tag, a wrapper with no `data-depth` and one with `data-depth` 4, a `</div` in each raw-text element and in an attribute value, and the backstop; `newcomer-probe-run.test.ts`: the refusal at render, `review-packet` and `review-check` |
| Tags read as HTML reads them | `newcomer-depth.test.ts`: upper-case and slash-separated names, no space after a quote, a name inside a value, a repeated attribute |
| Status figures need each question once | `newcomer-depth.test.ts`: frozen answers with an unknown, repeated, missing or extra question |
| A shorter-read citation must be on that read's copy | `newcomer-depth.test.ts`, `validateNewcomerAnswers` over a section placed inside a 5-minute wrapper, since current renders put none there |
| Answers reported by read | `newcomer-depth.test.ts`, a fixture graded per depth; status line over frozen answers in `status.test.ts` |
| Lines unchanged while no answers count; grades Unknown | `newcomer-probe.test.ts` literals; the dossier golden digests unchanged; the provider golden unchanged |
