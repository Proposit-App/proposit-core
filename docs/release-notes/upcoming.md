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
    - **An accepted conditional whose left side is a variable bound to
      another premise of the same argument now infers.** This is a
      sub-conclusion used as an antecedent: `V` is bound with
      `bindVariableToPremise` to a premise, and `V → B` is accepted. Before,
      inference always read such a left side as unknown (or read a value set
      on `V` itself, which premise evaluation ignores), so `V → B` never
      filled `B`. Now `V` takes its premise's value, exactly as premise
      evaluation gives it, and a value set on `V` itself is ignored here too.
      Evaluation results for arguments with such a premise can change; see
      the last row of the table below.

    Rejecting a step is unchanged: it strikes the whole premise, the conclusion
    premise and derivation premises are never struck, and struck premises stay
    out of the contradiction check.

    Before and after, with every premise accepted as a whole premise. Each
    result is `conclusionTrue` / `assertedByReader` / `reachedWithoutAssertion`
    / `contestedVariableIds`:

    | Input                                                                       | Before                               | After                                                                      |
    | --------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
    | conclusion `Q ∧ R` accepted, nothing set                                    | `true` / no / yes / none             | `null` / no / no / none                                                    |
    | conclusion `B`, premise `A → B`, reader `A` true and `B` false              | `"contested"` / yes / yes / `A`, `B` | `false` / yes / yes / none, and an `assignmentContradicted` entry for `B`  |
    | conclusion `B`, premise `A → B` **rejected**, reader `A` and `B` true       | `true` / yes / no / none             | unchanged                                                                  |
    | conclusion `C`, premise `(A ∧ B) → C`, nothing set                          | `true` / no / yes / none             | `null` / no / no / none                                                    |
    | conclusion `A`, premise `A → B`, reader `B` false                           | `false` / no / no / none             | `null` / no / no / none, and an `antecedentUnresolved` entry for `A`       |
    | conclusion `B`, premise `(A ∧ C) → B`, reader `B` false                     | `"contested"` / yes / yes / `B`      | `false` / yes / no / none, and an `antecedentUnresolved` entry for `A ∧ C` |
    | conclusion `B`, premises `C` and `V → B`, `V` bound to `C`, reader `C` true | `null` / no / no / none              | `true` / no / yes / none (`B` inferred from `V`)                           |

    **If you relied on an inference that no longer happens,** write it as a
    conditional:
    - "`P ∨ Q` and not `P`, so `Q`" becomes the premise `¬P → Q`;
    - "`B` is false, so `A` is false" from `A → B` becomes `¬B → ¬A`;
    - `A ↔ B` used right to left becomes `B ↔ A`, or a second premise;
    - `A → (B ∧ C)` becomes the two premises `A → B` and `A → C`.

## Added

- **`acceptanceConflicts` on evaluation results.** Every successful result of
  `evaluate` and `evaluateArgument` now carries `acceptanceConflicts`, a
  sorted list of `TCoreAcceptanceConflict` entries: each conflict between the
  reader's own values and a premise the reader accepted. It is always present
  (an empty array when there is nothing to report), including with
  `includeDiagnostics: false`. Three kinds:
    - `assignmentContradicted`: an accepted conditional would infer a value
      for its right side's variable that disagrees with the value the reader
      set. The reader's value stands; the entry gives the variable, the
      assigned value and the inferred value.
    - `antecedentUnresolved`: the premise holds only if its left side takes a
      value inference will not supply, because inference never runs backward
      (`A → B` with `B` false and `A` unknown: `A` would need to be false). A
      compound left side is one entry naming the whole left side.
    - `acceptedPremiseFalse`: any other accepted premise the reader's values
      make false, such as `(¬C) ∧ Q` accepted with `C` true.

    Only premises that are not struck and whose root operator is accepted are
    looked at. Where you used a reader's value coming out `CONTESTED` to show a
    conflict with an accepted step, read this field instead.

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
  but every edit through it throws.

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
