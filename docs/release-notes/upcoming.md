# Upcoming release notes

## Changed

- **Accepting a step now means agreeing with it, not asserting a value, and
  only conditionals infer.** This changes what `evaluate`,
  `evaluateArgument`, `propagateOperatorConstraints` and
  `closeUnderAcceptedOperators` derive, so **evaluation results you stored
  before this release can change when the same input is evaluated again**:
  `conclusionTrue`, `conclusionAttribution`, `contestedVariableIds`,
  `contestedClaimIds`, `claimAttribution`, `propagatedVariableValues`,
  `variableProvenance`, the premise values and the aggregates built on them.
  The rules are now:
    - Accepting an operator, or a whole premise, says the reader agrees the
      relationship the formula states is correct. It sets no value.
    - Only an accepted `implies` or `iff` is used to infer, and only left to
      right: an accepted `A → B` with `A` true gives `B` true, and an accepted
      `A ↔ B` gives `B` the value of `A`. Nothing runs backward: a false `B`
      no longer makes `A` false, and `B` no longer gives `A` its value.
    - An accepted `and`, `or`, `xor` or `not`, at any depth, infers nothing.
      Accepting a whole premise accepts every operator in it, so this is the
      change most stored results will feel.
    - The right side of a conditional must be a single variable or a negated
      variable. `A → ¬C` with `A` true now gives `C` false (before, it gave
      nothing). Any other right side gives nothing.
    - Inference fills only variables the reader left unknown (absent or
      `null`). **A value the reader assigned is never changed and never comes
      out `CONTESTED` any more**; the disagreement is listed in the new
      `acceptanceConflicts` field instead. `CONTESTED` now means only that two
      accepted inferences filled one unknown variable with opposite values.
    - `claimAttribution` is now omitted when no `implies` or `iff` is
      accepted, as its documentation always said.
    - **A variable bound to another premise of the same argument now takes
      part in inference with that premise's value.** This is a sub-conclusion:
      `V` is bound to a premise with `bindVariableToPremise`. Before, inference
      did not look at `V`'s premise, so an accepted `V → B` gave `B` nothing
      when the premise held. Now it gives `B` true. An accepted `A → V` still
      gives `V` a value that carries on to `V → B`, but no longer when the
      values already set decide `V`'s premise: then `V` keeps its premise's
      value, and an `A → V` that disagrees is listed in `acceptanceConflicts`
      as `acceptedPremiseFalse`. The premises themselves now read the same
      value for `V` as inference does, and a value you set on `V` itself is
      ignored everywhere. See the rows of the table below that name `V`.
    - **A variable bound to a premise the reader rejected takes nothing from
      that premise.** It has only the value accepted conditionals conclude for
      it. Before, the premises still read the rejected premise's value through
      the variable, so a rejected premise could help prove the conclusion.
      The same holds for a variable bound to the conclusion premise while the
      conclusion's root operator is rejected.
    - **The contradiction check (`premiseSetSatisfiable`) no longer reads a
      rejected premise through a variable bound to it.** There the variable can
      be true or false, like an ordinary claim. Before, a rejected premise
      could make the others look contradictory, which stopped all inference.
      If you call `isPremiseSetSatisfiable` or `findSatisfyingAssignment`
      yourself, a variable bound to a premise of the same argument is now varied
      like any other when you list it in `freeVariableIds`. Leave it out to have
      it take its premise's value.

    Otherwise rejecting a step is unchanged: it strikes the whole premise, the
    conclusion premise and derivation premises are never struck, and struck
    premises are not among those the contradiction check tests. Rejecting the
    conclusion's root operator still sets `conclusionInferenceRejected`, and the
    conclusion is still evaluated. If a variable is bound to the conclusion
    premise, the rejection can now change other results, `conclusionTrue`
    included.

    Before and after, with every operator in each premise accepted, which is
    what accepting a whole premise does. If you accept only root operators,
    you will see fewer changes. Each result is `conclusionTrue` /
    `assertedByReader` / `reachedWithoutAssertion` / `contestedVariableIds`:

    | Input                                                                                              | Before                               | After                                                                       |
    | -------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------- |
    | conclusion `Q ∧ R` accepted, nothing set                                                           | `true` / no / yes / none             | `null` / no / no / none                                                     |
    | conclusion `B`, premise `A → B`, reader `A` true and `B` false                                     | `"contested"` / yes / yes / `A`, `B` | `false` / yes / yes / none, and an `assignmentContradicted` entry for `B`   |
    | conclusion `B`, premise `A → B` **rejected**, reader `A` and `B` true                              | `true` / yes / no / none             | unchanged                                                                   |
    | conclusion `C`, premise `(A ∧ B) → C`, nothing set                                                 | `true` / no / yes / none             | `null` / no / no / none                                                     |
    | conclusion `A`, premise `A → B`, reader `B` false                                                  | `false` / no / no / none             | `null` / no / no / none, and an `unresolvedAcceptances` entry for `A`       |
    | conclusion `B`, premise `(A ∧ C) → B`, reader `B` false                                            | `"contested"` / yes / yes / `B`      | `false` / yes / no / none, and an `unresolvedAcceptances` entry for `A ∧ C` |
    | conclusion `B`, premises `C` and `V → B`, `V` bound to `C`, reader `C` true                        | `null` / no / no / none              | `true` / no / yes / none (`B` inferred from `V`)                            |
    | as above plus premise `A → V`, reader `A` true and `C` unknown                                     | `true` / no / yes / none             | unchanged                                                                   |
    | as above, reader `A` true and `C` false                                                            | `true` / no / yes / none             | `null` / no / no / none, and an `acceptedPremiseFalse` entry for `A → V`    |
    | conclusion `V ∨ D`, `V` bound to `X → Y` **rejected**, reader `X` and `Y` true                     | `true` / no / yes / none             | `null` / no / no / none                                                     |
    | conclusion `B`, premises `V`, `¬X` and `A → B`, `V` bound to `X ∧ Y` **rejected**, reader `A` true | `null` / no / no / none              | `true` / no / yes / none                                                    |

    **If you store or show results:**
    - If you recompute stored decisions when they are viewed, readers will see
      a different verdict wherever one relied on an accepted `and`, `or`,
      `xor` or `not`, on a false `B` making `A` false, or on an `iff` read
      right to left.
    - Results stored by earlier versions lack the new fields described below.
    - A plain `false` for the whole argument can sit beside a contested
      variable. Read `contestedVariableIds` to find out whether anything is
      contested.

    **If you relied on an inference that no longer happens,** write it as a
    conditional:
    - "`P ∨ Q` and not `P`, so `Q`" becomes the premise `¬P → Q`;
    - "`B` is false, so `A` is false" from `A → B` becomes `¬B → ¬A`;
    - `A ↔ B` used right to left becomes `B ↔ A`, or a second premise;
    - `A → (B ∧ C)` becomes the two premises `A → B` and `A → C`.

## Added

- **`unreadPremiseIds` on `TCorePropagationOptions`.** Premises a variable bound
  to them takes nothing from, while their own accepted steps still infer. If you
  call `closeUnderAcceptedOperators` or `propagateOperatorConstraints` yourself,
  list the conclusion premise here when the reader rejected its root operator.
- **`acceptanceConflicts` on evaluation results.** Every successful result of
  `evaluate` and `evaluateArgument` carries this sorted list of
  `TCoreAcceptanceConflict` entries. It is always present, empty when there is
  nothing to report. Three kinds:
    - `assignmentContradicted`: an accepted conditional would infer a value
      for its right side's variable that disagrees with the value already set.
      The set value stands. The entry gives the variable, both values, and
      `fromVariableIds`, the left-side variables the step fired from.
      `inferredValue` can be `"contested"`, when an `iff` has a contested left
      side.
    - `acceptedPremiseFalse`: any other accepted premise the values make
      false, such as `(¬C) ∧ Q` accepted with `C` true.
    - `acceptedPremiseInert`: an accepted conditional that infers nothing
      because its right side breaks rule `D-8` (below).

    **An `assignmentContradicted` entry can report a value the reader never
    typed.** Axiom-bound values, and the values `evaluateWithDefaults` fills in,
    count as set. Check `assignedBy` (`"reader"`, `"axiom"` or `"default"`)
    before telling someone "you set this". If you merge
    `deriveDefaultAssignment()` yourself and call `evaluate`, pass the new
    option `defaultVariableIds`, or those values are reported as the reader's.

    Only premises that are not struck and whose root operator is accepted are
    looked at. Where you used a reader's value coming out `CONTESTED` to show a
    conflict with an accepted step, read this field instead.

- **`unresolvedAcceptances` on evaluation results.** Accepted premises left
  unknown because inference never runs right to left: with `A → B` accepted,
  `B` false and `A` unknown, the premise holds only if `A` is false. These are
  not conflicts. Each entry names the whole left side, the value it needs
  (`neededValue`) and every variable in it (`variableIds`), which does not mean
  that each variable needs a value. Always present. A premise appears at most
  once across this list and `acceptanceConflicts`.

- **`evaluationRulesVersion` on evaluation results, and the constant
  `EVALUATION_RULES_VERSION`.** An integer raised whenever the same argument
  and input can evaluate to a different result. Put the constant in the key of
  any cache of evaluation results.

- **Grammar rule `D-8`: the right side of a conditional is a variable or a
  negated variable.** `validate("derivable")` and `validate("presentable")`
  now report `D-8` on any `implies` or `iff` premise, the conclusion
  included, whose right side is anything else (`A → (B ∧ C)`, `A → ¬¬B`),
  naming that right side. Such a premise infers nothing. It never throws on
  edit, and the argument still loads and evaluates. Derivation premises are
  left to `D-1`. `D-8` is a new value of `TGrammarRuleCode`: code that
  switches over every code needs a case for it, and **a consumer that
  validates at the Derivable tier before storing an argument will now refuse
  one with such a premise** until it is rewritten.

- **Tell whether a premise object still belongs to its argument.**
  `PremiseEngine` has a new read-only `detached` property. It becomes `true`
  when the premise leaves its argument: when it is removed with
  `removePremise`, or when a `rollback` restores a state that does not
  contain it. A detached premise still answers reads as it was when it left,
  but every edit through it throws the new exported `DetachedPremiseError`,
  which carries the `premiseId`, so you can catch exactly this case.

## Fixed

- **Premise objects you hold stay valid after a failed edit or a
  `rollback`.** Both used to replace every `PremiseEngine` with a new object,
  so one you had kept showed the state from before the rollback, and edits
  through it went nowhere the argument could see. The engine now restores
  its premises in place: the object you hold is still the one `getPremise`
  returns, and it shows the restored state. One case still gives a new
  object: take a snapshot, remove a premise with `removePremise`, then
  `rollback` to the snapshot. The removed premise's object was detached when
  it was removed, so call `getPremise` again for it.
- **Editing a removed premise's object now throws.** It used to succeed and
  leave the argument believing it held an expression it did not. If you
  keep premise objects across edits, check `detached` before editing one, or
  get it again with `getPremise`.
- **A failed edit is undone completely.** An edit that failed because a
  nested step threw an `InvariantViolationError` used to keep the changes it
  had made before that step; it is now undone like any other failure. A
  failed edit made directly on a premise also restores that premise's
  checksums, which had kept describing the refused state.
- **A failed edit on a premise no longer changes the rest of the argument.**
  In `assistive` behavior, editing one premise also tidies the others. If
  that tidying failed partway, for example because your `generateId` returned
  an id already in use, the edit was refused but the premises tidied before
  the failure stayed changed. They are now restored too. A call to
  `normalize()` that fails leaves the argument as it was.
- **A failed premise edit also takes back what your subscribers changed
  during it.** If a subscriber edits the argument when it is told about a
  premise edit, and that premise edit then fails, the subscriber's changes
  are undone with it: to premises, variables, the conclusion and the
  argument's extras. Before, they stayed, unless they were to the edited
  premise. If a subscriber saves its own changes as it makes them, save them
  after the outer edit has succeeded instead.
- **A subscriber's own failed edit is undone completely.** If a subscriber
  made an edit during another edit and caught its error, part of the failed
  edit could stay in the premise being edited, and the outer edit's changeset
  did not report it.
- **`setExtras`, `updateExtras`, `ensureClaimBoundVariable` and
  `patchExpressionAppFields` on an argument are undone when a subscriber
  throws**, like every other edit.
- **`patchExpressionAppFields` no longer changes objects you already hold.**
  It used to write the new fields into the expression object itself, so they
  also appeared in a `snapshot()` taken earlier, and rolling back to that
  snapshot kept them. It now replaces the expression. If you keep an
  expression object from `getExpression`, or from an edit's `result`, call
  `getExpression` again after the patch to see the new fields.
- **Subscribers hear about a failed edit only if they heard about the
  change.** An edit that was refused before it changed anything, and a
  `rollback` that was itself refused, used to notify subscribers and give
  `getSnapshot()` a new object. They now notify no one, and `getSnapshot()`
  returns the same object as before. When a failed edit had already
  notified subscribers, they are notified again once it is undone, so they
  see the change taken back.
- **A `rollback` to a snapshot that fails to load leaves the engine as it
  was.** If loading the snapshot throws partway, for example because two of
  its variables share a symbol, the engine is put back as it was before the
  call, notifies no one, and the error is rethrown.
- **An engine loaded from JSON data reports plain data.** `snapshot()` on an
  engine built with `fromSnapshot` from JSON data used to include a
  `generateId` function under `variables.config`. It no longer does, unless
  you passed a `generateId` yourself, so that snapshot can be given to
  `structuredClone` and compares equal to one from an engine rolled back to
  the same data. A premise created afterwards still adds its own
  `generateId` to the snapshot.
