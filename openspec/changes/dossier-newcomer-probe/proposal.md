# Ask a newcomer what the rendered site taught them

The reader-test engine and the scripted benchmark grader exist, but no session that has only the rendered site ever answers the seven frozen questions. Every review a run has today measures the dossier against its own sources or its own pages; none asks whether a newcomer can learn the project from the site.

Amend REQ-polaris-generation-035 with a third review kind, the newcomer reader probe. An operator-started session gets the reading pages of the latest render, outside the review-status region, without the run's account and report pages, and the question file's seven evaluation questions. It answers each question with the page locations it used, or says why it cannot answer. Syzygy validates the answers and binds them to the pages. It shows them on the review page and in the machine view, and shows every missing answer as Unknown.

This version grades nothing and changes no readiness rule. The probe is advice. Grading against fidelity-confirmed claims and the independent inventory, and any readiness input, wait for a later version (syzygy-fnry.7, second slice).
