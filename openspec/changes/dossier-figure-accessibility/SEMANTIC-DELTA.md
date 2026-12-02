# Figure accessibility 2.86 semantic delta

[Observed] The predecessor is the complete MODIFIED REQ-polaris-generation-034 in term order 2.78, A-376, SHA-256 38ca0948ee5727ac1a7ad5d7afff48ecf594acac5d0ff3fc4d2e752e5cf48486.
The 522 predecessor scenarios are carried in their original order. Three paragraphs are inserted before the first scenario, and three scenarios are appended.

The change applies to the existing provider figures and draft preview graph. The admissible output differences are enumerated below. The D13 change classes are none.

## Added requirement text and scenarios

> A produced provider-mode drawing that uses `aria-labelledby` and `aria-describedby` SHALL use those references to name the drawing by its visible figure caption and describe it by its existing text alternative. Each reference SHALL resolve to exactly one target on the same page and inside that figure. The caption carries `diagram-title-N` and a wrapper around the existing lists carries `diagram-text-N`, where N is the diagram's index in the draft. The wrapper contains the text alternative's lists alone.
>
> A produced diagram in the draft preview SHALL also point its description at a wrapper around its existing lists. The disclosure summary and the separately expandable Mermaid source sit outside that wrapper. The existing caption supplies the accessible name.
>
> For this amendment the provider-mode output moves only by the caption IDs and the description wrappers on affected HTML pages and by the recomputed byte counts in `size-report.html` and `size-report.json`. On the same inputs, the operator-agent dossier, provider manifest, diagram drawing and text, epistemic markings and citations keep their previous bytes. The corrected provider golden is the baseline for inherited comparisons that exercise just an operator-agent change. The preview adds only the list wrapper and moves its description ID from the disclosure to that wrapper.
>
> #### Scenario: A provider-mode drawing has its own accessible name and description
>
> - **WHEN** a provider-mode dossier page contains a produced SVG figure with a caption and text alternative
> - **THEN** the drawing's accessible name is the visible caption and each naming and description reference resolves once in the same figure
> - **AND** the target of the description contains its component and relationship lists without the disclosure summary or Mermaid source
>
> #### Scenario: The provider golden changes only for accessible figure targets and byte counts
>
> - **WHEN** the same provider inputs are rendered with the previous and corrected renderers
> - **THEN** the files and content differ only by the figure caption IDs, the wrappers for the existing lists and the resulting byte counts in the HTML and JSON size reports
> - **AND** the provider golden records the corrected files' digests from the renderer
>
> #### Scenario: The draft preview describes the drawing by the text alternative alone
>
> - **WHEN** a draft preview draws a graph with a caption, component and relationship lists, and a Mermaid disclosure
> - **THEN** the drawing names its caption and its description points to the element containing just the lists
> - **AND** the summary and Mermaid source can still be expanded in their existing disclosure structure
