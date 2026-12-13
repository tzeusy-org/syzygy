**REVISE** · CC-REV-1 · `f323393b1508aff6116d0369e11a1e8815148ae5`

[Observed] The desktop overview makes leverage legible immediately. Direct dependents, furthest reach, slice size and candidate links are distinguishable. The synthetic conflict explicitly leaves actual delay unknown.

[Observed] At 390 px, Outcome links starts around 2,010 px down, after the entire heat map. Selecting an outcome scrolls back to the map (`index.html:3234–3245`), separating the action from its updated result. [Inferred] This makes comparing exposure unnecessarily difficult. Move Outcome links above the matrix on phones and show its count beside Selected work. Design-bar biases 1 and 7.

[Observed] Furthest reach redraws and focuses the selected pin with `preventScroll: true` (`index.html:3214–3219`). On a short phone viewport the pin can be above the screen. Scroll it into view when needed and test keyboard activation at 390 × 667. Design-bar bias 4.

[Unknown] I inspected the browser checks and screenshots without rerunning the existing flows or verifying screen-reader speech.
