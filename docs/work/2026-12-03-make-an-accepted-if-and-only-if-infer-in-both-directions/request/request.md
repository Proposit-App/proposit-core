# Make an accepted if-and-only-if infer in both directions

An accepted `A ↔ B` should give `A` its value from `B`, as well as `B` its value from `A`. The maintainer decided this on 2026-12-03. It replaces the part of the earlier decision that had `iff` infer left to right only. `implies` keeps inferring left to right only.

Reason: "if and only if" states both directions, so accepting it means agreeing to both. Example: "A triangle is equilateral if and only if all its angles are 60°. Its angles are all 60°. So it is equilateral." The argument is valid, but the conclusion comes out unknown today, because the "if and only if" has "equilateral" on its left.

## Product changes

- A reader who accepts an "if and only if" step and knows its right side gets its left side worked out, when that is a single claim, or "not" one claim, the reader left unknown.
- A value the reader set is still never changed. A disagreement is still reported in `acceptanceConflicts`.
- Evaluation results can change for arguments that use "if and only if".

## Also in this item

- When an accepted `iff` has a contested side, its step is listed twice in `variableProvenance[id].contestedBy`. List it once.
- Document that a premise whose main step is `not` is left out when a whole premise is accepted through `canonicalizeOperatorAssignments`, so nothing is reported about its acceptance.

## Origin

A follow-up to `proposit-core.work/2026-10-02-decide-whether-accepting-a-non-conditional-conclusion-root-is-the-reader-s-assertion`. The `iff` question came from outside opinions the maintainer asked for before the release; the last two points were reported by a consumer checking the release candidate.

## References

- `src/lib/core/evaluation/propagation.ts`: where accepted conditionals infer.
- `docs/api-reference.md`, "Evaluation": the rules this changes.
