**CC-REV-1 verdict — REVISE**  
Reviewed `8e932c0320ea1cbff31c16261618c19d5df2f5bd`, classes 2 and 3. Static inspection only.

**High impact — unsupported plan conflict.** [Observed] `README.md` requires dates in the same declared planning calendar. `after.ttl` declares none, `shapes.ttl` provides no calendar field, and `exposure.rq` checks only `?finish > ?start`. `check.py` nevertheless expects a three-day conflict. [Inferred] The example turns missing evidence into a positive finding. Define a shared calendar explicitly at capture scope or require matching calendar identifiers on both observations. Test missing and incompatible calendars as Unknown.

[Observed] The historical key fragment and fixture derivation follow REQ-bundle-activation-002’s “RFC 8785 canonical form of the object holding exactly `rule` … and `key`” for the ASCII examples. The proposal distinguishes durable IDs, mutable aliases and board placements, preserves profile 1, and identifies outstanding admission and persistence work. [Unknown] Cross-capture binding and withdrawal behavior remain unverified.
