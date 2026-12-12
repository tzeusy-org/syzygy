**Verdict — FIX**

[Observed] Reviewed `43ef42d2707e1ff3f221b6b06d7d88af69996d44` in local Chrome. The study’s inline palette governs this surface.

- **Keyboard focus, bias 4.** In Ledger at 1440 × 900, open Tags and Tab past the checkboxes. The menu stays open over the first two work links. Escape sends focus back to Tags. Close facets when focus leaves the group (`index.html:1178–1188`).
- **Legibility, biases 3 and 4.** At 390 px, the five-column Ledger and Roadmap tables squeeze Owners into 37 px and stretch the heading row to 122 px. Give tables a readable minimum width inside the existing scroll region or stack each record (`index.html:589–606`).
- **Input preservation.** Reload after selecting Owner 1 resets the count from 10/13 to 13/13. Preserve safe facet choices per snapshot where permitted. Redrawing also resets the work list scroll position (`index.html:881–893,1139–1142`).

[Observed] Atlas and Roadmap use horizontal dependency lanes on desktop. Status symbols reinforce colors. Owner multiselect, combined tag/status filtering, empty results and reset worked. Keyboard activation of Workbench A + B identified 10 affected and explicitly labeled the assumption hypothetical. Inference, slice limits and unknown approval remain visible.

[Unknown] Full AA contrast and assistive technology behavior need dedicated checks. Destructive recovery is inapplicable to this read-only study.
