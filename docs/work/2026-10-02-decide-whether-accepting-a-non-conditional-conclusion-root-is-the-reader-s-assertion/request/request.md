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

(Rewritten again 2026-12-02 after the maintainer answered every open
question; see the last `## Added` note for the text it replaces.)

- Only accepted conditional steps (`implies`, `iff`) infer values. Accepting
  an `and`, `or`, `xor` or `not` step, at a premise's root or nested, never
  sets a value. An author who wants such an inference writes it as a
  conditional: every inference then has an explicit direction, and nothing is
  lost, since any such inference can be written as extra conditional premises
  plus premises that restrict the values.
- Inference runs forward only: an accepted `A → B` with `A` true gives `B`
  true; an accepted `A ↔ B` gives `A`'s value to an unknown `B`. Nothing is
  inferred backward (no modus tollens, nothing from `B` to `A` in an `iff`).
- A reader's values always win: inference fills only variables the reader
  left unknown (an explicit unknown counts as unknown). A value comes out
  contested only when two inferences disagree about an unknown variable.
- Every conflict between the reader's values and a premise the reader
  accepted is listed in one new, always-present result field: a value the
  reader assigned that an accepted inference disagrees with, and an accepted
  premise that would need a value it will not infer (for example an accepted
  `A → B` with `B` false and `A` unknown). This is a public API addition.
- The right side of a conditional must be a single variable or a negated
  variable. Anything else is reported by a new grammar rule (never thrown on
  edit, so existing arguments still load), and such a premise infers nothing.
  Writing to a negated variable gives the variable the opposite value.
- Rejecting an operator or a whole premise still strikes the premise: it is
  left out of everything, including the check for a contradictory premise set,
  and nothing is asserted about values. The conclusion premise and derivation
  premises keep their exceptions.
- Carrying answers into the argument a response answers behaves as before;
  only its stated reasons change.
- These change result fields consumers may store, for inputs that can be
  written today, so the release notes must say so. The version is decided at
  release.

## Out of scope

- Splitting a compound right side of a conditional into its parts.
- Printing the new conflict field in the command-line output.
- Choosing the version number.

## Constraints

- Attribution must keep reading the reader's assertions from what the reader
  supplied; nothing the reader supplied may be credited to the argument (the
  invariants in `AGENTS.md` on forced-true variables and on carried values).
- A conditional root's forward inference into a variable consequent the
  reader left unknown must report exactly as it does now, and so must
  derivation premises. (Until the last answers this read "Derivation premises
  and conditional roots must report exactly as they do now"; backward
  inference and compound right sides now change.)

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

## Added

2026-12-02: the maintainer replaced the decision recorded in the comment of
the same day. In the maintainer's words: "Accepting the root operator should
not coerce variable values. Accepting the premise root operator really just
says that the formula is usable to infer variable values, but only for
variables which have unknown assignments. Accepting premise `(not C) and Q` is
not mutually exclusive with the user assigning `true` to C or `false` to Q.
Furthermore, we only propagate values for inference operators, which that
premise does not have. If the root operator of that premise was rejected, it
wouldn't impact how unknown variables are assigned values since it's not an
inference operator." The same answer covers an accepted `and` nested inside an
if-then premise (`A → (B ∧ C)`), which today forces B and C whatever A is.

The problem described under "What and why" stands; the fix is no longer to
count the acceptance as the reader's assertion but to stop the acceptance
forcing anything. The "Out of scope" entry "Any change to what propagation
forces" no longer holds: the change is to propagation. The constraint that
attribution reads the reader's assertions from what the reader supplied still
holds, and is now met without counting operator decisions.

The Product changes above replace these bullets, kept here as the record:

> - When a reader's acceptance of an `and` or `not` root is what makes the
>   conclusion true, the evaluation result reports the conclusion as the
>   reader's (`assertedByReader: true`) and not as reached on the argument's own
>   merits (`reachedWithoutAssertion: false`). This changes a result field
>   consumers may store, for inputs that can be written today, so it must be in
>   the release notes.
> - Accepting a conditional (`implies`, `iff`) root keeps counting as the
>   argument's merit, as it does now.
> - Carrying stops refusing an accepted `and`/`not` root, if spec confirms it is
>   then safe; otherwise that stays as it is and spec says why. (Assumption made
>   by the item's author, not the maintainer: the work is small enough to keep
>   in this item.)

## Added

2026-12-02, later the same day: the maintainer gave the meaning behind the
decision (comment `20261202T224454Z.md`). Accepting an operator, or a whole
premise, says the reader agrees the relationships between the variables are
correct; the reader may still assign values that make the formula false, which
shows them a contradiction in their own analysis. Rejecting says the
relationship is wrong, not anything about the values. Through the requester,
the maintainer confirmed that inference never changes a value the reader
assigned. Whether `or` and `xor` count as inference connections is still open. The
Product changes above were revised to match; the version they replace read,
for its last bullet: "Rejecting an `and` or `not` root still strikes the
premise; it forces nothing, as before." followed by a bullet leaving `or`/`xor`,
contesting a reader's value, and compound consequents to spec.

## Added

2026-12-02, later again: the maintainer answered every open question, and the
item was retitled "Only conditionals infer, and a reader's values always win".
The answers: only `implies` and `iff` infer; forward only; reader values
always win; one new always-present field for conflicts; conditional right
sides limited to a variable or a negated variable, with a new grammar rule;
rejection, its two exceptions and carrying unchanged; one item; version
decided later. The Product changes and Out of scope above replace the
following, kept here as the record:

> ## Product changes
>
> (Rewritten 2026-12-02 after the maintainer changed the decision; see the
> `## Added` note at the end for the text it replaces.)
>
> - Accepting an `and` or `not` step, at a premise's root or nested, no longer
>   forces any variable value. Only accepted inference steps (`implies`, `iff`)
>   derive values. So accepting the root of a conclusion `Q ∧ R`, with nothing
>   else given, leaves the conclusion unknown instead of reporting it true and
>   reached on the argument's own merits. This changes result fields consumers
>   may store (`conclusionTrue`, the attribution fields, propagated values and
>   provenance, the contested lists), for inputs that can be written today, so
>   it must be in the release notes.
> - Accepting a conditional (`implies`, `iff`) root keeps deriving values and
>   keeps counting as the argument's merit, as it does now.
> - Inference fills only what the reader left unknown: a value the reader
>   assigned is never changed or contested by an accepted step. When the
>   reader's own values make an accepted formula false, the result reports that
>   as a contradiction in the reader's analysis instead of contesting their
>   values.
> - Rejecting an operator or a whole premise still strikes the premise: the
>   relationship is thrown out and cannot be used to prove anything; nothing is
>   asserted about values.
> - Whether `or` and `xor` steps keep deriving values (disjunctive
>   syllogism) is still open with the maintainer. Whether an inference into a compound consequent
>   (`A → (B ∧ C)`) fixes its parts, and whether the contradiction report is a
>   new result field, are for spec to state precisely and put to the maintainer.
>
> ## Out of scope
>
> - `or` and `xor` roots: an accepted one forces nothing on its own, and does not
>   show the problem.
> - Rejected operators: a rejection strikes its premise and asserts nothing; that
>   rule does not change.
> - Any change to what propagation forces.
>
> ## Out of scope
>
> - `or` and `xor` roots: an accepted one forces nothing on its own, and does not
>   show the problem.
> - Rejected operators: a rejection strikes its premise and asserts nothing; that
>   rule does not change.
> - Any change to what propagation forces.
