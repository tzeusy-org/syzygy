# Newcomer probe acceptance coverage

| Behavior | Verification |
| --- | --- |
| The packet holds the site alone, and only a change outside the region changes it | `newcomer-probe.test.ts`, the packet tests over controlled render files; `newcomer-probe-run.test.ts`, the packet a fixture run hands its stand-in reader |
| Answers carry resolvable page locations | `newcomer-probe.test.ts`, `validateNewcomerAnswers` over answer documents written in the test |
| Missing answers render Unknown, never zero | `newcomer-probe.test.ts`, the region items while none count; `newcomer-probe-run.test.ts`, the rendered pages and machine view |
| A session that has seen the project is refused | `newcomer-probe.test.ts`, each seen session's identifier; `newcomer-probe-run.test.ts`, `seenSessionIds` over a fixture run |
| Screened words never shown or frozen | `newcomer-probe-run.test.ts`, answers carrying a detector match: a `schema` problem, the fixed withheld document frozen, nothing shown |
| Never waits | `waiting-sessions.test.ts`, `await` refuses a newcomer session's directory |
| Advice and ungraded | `newcomer-probe-run.test.ts`, readiness and the reviews still required after a probe; every grade Unknown |
| Rendered bytes move only inside the region | The golden digest tests, with the moves recorded under `docs/evidence/syzygy-fnry-7/`; the provider golden unchanged |
