# Flamegraphs from profile data committed in the repository

When a repository at its pinned revision holds committed profile data (collapsed stacks, pprof text output, or speedscope JSON), the `performance-and-cost` pillar should render it as a static inert SVG icicle/flamegraph with text labels for frames, one-meaning module colouring, caption naming the committed path (`profile as committed in <path>`), and epistemic label `Inferred` for current behaviour. When no committed profile data is admitted, the figure is omitted with an explicit reason.

Amend `REQ-polaris-generation-034` (version 2.99) with rule `committed-profile` version 1, bounded parsing caps, fail-closed SEC-5 screening over paths, blobs, and parsed frame names, responsive figure-fit at 1440 and 390 CSS px, AA contrast in light and dark themes, and zero-script rendering. Draft schema v30, brief v38, earlier schemas before v28, withheld draft layers, and the provider mode golden stay unchanged.
