# Ask the newcomer each question at its reading depth

Version 2.65 gave every page three reads: 30 seconds, 5 minutes and everything. Version 2.82 asks a newcomer reader seven questions over the whole site. Nothing yet asks whether the 30-second read answers the questions a 30-second reader has.

Amend REQ-polaris-generation-035 so that each newcomer question carries a reading depth and the probe reports its answers by read. The packet gives each question its depth and gives the reader a copy of each page as the shorter reads show it. The reader answers each question from its own read. Syzygy checks that a shorter-read answer cites a section that read shows. Where answers count, the region, the review page, the machine view and `syzygy dossier status` state how many questions of each read the reader answered.

Grading is unchanged: every grade stays Unknown, `not-graded`, and the probe stays advice (syzygy-3efd.53, built on syzygy-fnry.7).
