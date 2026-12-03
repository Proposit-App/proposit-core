---
verdict: accepted
judges: 2
---

# Qa round 1

A separate agent that neither wrote nor reviewed the code tested the built package at `78a7c6de`, and compared it with built copies of v6.0.3 and of the `v6.1.0` tag. The main session recorded its verdict.

- Every scenario of the QA plan **passed**. Scenario 1 was also run through the command-line tool, except for the compound left side.
- The maintainer's later decision, that an `iff` works into whichever side is a single claim: **passed**, with `A ↔ (B ∧ C)`, its reverse, a negated side, and an `iff` with no single side.
- The release notes: **passed**. All 15 rows of the before/after table match, and so do the statements about `iff`, `D-8`, `contestedBy`, `inferredValue` and attribution by claim.
- The examples in `skills/proposit-core/docs/evaluation.md`: **passed**.
- 3,000 random arguments in two premise orders: no reader value changed and no result depended on the order.

One documentation mismatch, older than this item: `conclusionInferenceRejected` is described as present only when the conclusion's root operator is rejected, but a rejected root that is a single variable sets it too.

Not run: speed on very large arguments, which the plan excludes.
