# Count a reader's acceptance of an `and` or `not` root as the reader's assertion

## What and why

A reader can accept or reject each step (operator) of an argument. When a
premise's root is `and` or `not` and the reader accepts it, evaluation takes
that acceptance to force the operands: every operand of an accepted `and` is
true, and the operand of an accepted `not` is false. At the conclusion's root,
that forces the conclusion itself.

Attribution, the part of the result that says whether the conclusion was
reached on the argument's own merits or because the reader said so
(`conclusionAttribution`), counts only variable values as the reader's. So a
reader who accepts the root of a conclusion `Q ∧ R`, and gives nothing else,
gets `assertedByReader: false` and `reachedWithoutAssertion: true`: the
argument is credited with a conclusion the reader simply agreed to. The same
happens through a freeform supporting premise `Q ∧ R` with its root accepted
and conclusion `Q`. Reproduced (on the branch where response arguments were
built, commit `0e7b6ea3`) with these inputs:

- conclusion `and(Q, R)`, one unrelated premise `M → N`,
  `operatorAssignments: { [conclusionRoot]: "accepted" }`, no variable values:
  `conclusionTrue: true`, `assertedByReader: false`,
  `reachedWithoutAssertion: true`;
- the same with conclusion `not(C)`: the same result;
- a freeform supporting premise `Q ∧ R` with its root accepted, conclusion
  `Q`, no values: the same result.

The maintainer decided on 2026-12-02 that accepting an `and` or `not` root is
the reader's assertion of what it forces, and that attribution must count it.

A related limit exists only because of this gap. Carrying a reader's answers
from a response argument into the argument it answers (`carryAnswers`) carries
an accepted step only at a conditional root (`implies`, `iff`) and reports any
other as `nonConditionalRoot`, precisely so that a carried `and`/`not`
acceptance could not be credited to the argument. Once attribution counts the
acceptance, that refusal no longer protects anything.

## Product changes

- When a reader's acceptance of an `and` or `not` root is what makes the
  conclusion true, the evaluation result reports the conclusion as the
  reader's (`assertedByReader: true`) and not as reached on the argument's own
  merits (`reachedWithoutAssertion: false`). This changes a result field
  consumers may store, for inputs that can be written today, so it must be in
  the release notes.
- Accepting a conditional (`implies`, `iff`) root keeps counting as the
  argument's merit, as it does now.
- Carrying stops refusing an accepted `and`/`not` root, if spec confirms it is
  then safe; otherwise that stays as it is and spec says why. (Assumption made
  by the item's author, not the maintainer: the work is small enough to keep
  in this item.)

## Out of scope

- `or` and `xor` roots: an accepted one forces nothing on its own, and does not
  show the problem.
- Rejected operators: a rejection strikes its premise and asserts nothing; that
  rule does not change.
- Any change to what propagation forces.

## Constraints

- Attribution must keep reading the reader's assertions from what the reader
  supplied; nothing the reader supplied may be credited to the argument (the
  invariants in `AGENTS.md` on forced-true variables and on carried values).
- Derivation premises and conditional roots must report exactly as they do now.

## References

- Original request, preserved in git history before this rewrite — the
  reviewer's reproduction and its line references.
- `src/lib/core/evaluation/argument-evaluation.ts`: `isReaderAsserted` and the
  reached-without-assertion run, where the gap is.
- `src/lib/core/evaluation/propagation.ts`: how an accepted `and`/`not` forces
  its operands.
- `src/lib/core/response/carry.ts`: the `nonConditionalRoot` refusal.
- `AGENTS.md`, the invariants on `forcedTrueVariableIds` and on carried values.
- The maintainer's decision, in this item's comment of 2026-12-02.
