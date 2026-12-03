---
verdict: accepted
judges: 3
---

# Qa round 1

A separate agent that neither wrote nor reviewed the code tested the built package at `d8035ecd`, through its public exports, and compared with a built copy of `ef991f96`. The main session recorded its verdict.

## QA plan

1. A refused edit leaves the whole argument alone: **passed**. Before, premise 1 changed.
2. A refused `normalize()` leaves the whole argument alone: **passed**. Before, premise 1 changed.
3. A successful edit still tidies, and a refused one can be retried: **passed**.

## Statements in the release notes

All **passed**: what a failed premise edit takes back (11 kinds of subscriber change); a subscriber's own failed edit; `setExtras`, `updateExtras`, `ensureClaimBoundVariable` and `patchExpressionAppFields` when a subscriber throws; objects held before `patchExpressionAppFields`; `DetachedPremiseError`; and plain snapshots from an engine loaded from JSON. In three of the runs where tidying failed, the subscriber's own edit was refused too, so those runs tested less.

Not run: speed on very large arguments, which the plan excludes.
