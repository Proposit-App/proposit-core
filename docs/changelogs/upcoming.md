# Upcoming changelog

## Changed

- `closeUnderAcceptedOperators` (`src/lib/core/evaluation/propagation.ts`),
  and so `propagateOperatorConstraints` and `evaluateArgument`: the loop acts
  only on an accepted `implies` or `iff`. The `not`, `and`, `or` and `xor`
  rules are removed, as are the backward half of `implies` (modus tollens) and
  the right-to-left direction of `iff`. `implies` writes `true` into its
  consequent when the antecedent has a true component; `iff` writes the
  antecedent's value when it is not unknown.
- The consequent write (`writeConsequent`, replacing `mergeIntoChild` and
  `resolveLeafVariableId`) looks through formula nodes and writes into a
  variable, or the opposite value into a `not` over a variable; any other
  consequent receives nothing. The shape test is `resolveConsequentTarget` in
  the new internal module `src/lib/core/evaluation/consequent.ts`, shared with
  `D-8` and the conflict check.
- The reader set (variables with a non-null seed value after
  `withheldVariableIds`) is now load-bearing: a write into it does nothing and
  records no contribution, so a reader-assigned variable is always
  `asserted` and never `CONTESTED`. Writes elsewhere still join in the
  knowledge order; a step writing `CONTESTED` through `iff` is recorded as
  contributing both components.
- `evaluateArgument`: `canDerive` (which gates `claimAttribution` and the
  attribution shortcut) is true only when an `implies` or `iff` is accepted
  and derivation is not suppressed.
- Carrying (`src/lib/core/response/carry.ts`, `nonConditionalRoot` in
  `src/lib/types/response.ts`): behaviour unchanged; the stated reason is
  now that only an accepted conditional root is used to infer.

## Added

- `TCoreAcceptanceConflict` and `TCoreArgumentEvaluationResult.acceptanceConflicts`
  (`src/lib/types/evaluation.ts`), computed by `collectAcceptanceConflicts` in
  `argument-evaluation.ts` after the closure and premise evaluations, over
  every premise that is not struck and whose root (formula nodes looked
  through) is accepted. Values are read with `evaluateSubtree` over the
  propagated assignment, matching the closure's reader; the premise value for
  `acceptedPremiseFalse` is the premise evaluation's `rootValue`. Computed
  under suppression too; sorted by premise, kind, expression.
- Grammar rule `D-8` (`validateD8` in
  `src/lib/grammar/validators/derivable.ts`, added to `validateDerivable`;
  `"D-8"` added to `GrammarRuleCodeSchema`). Skips derivation premises.
- Tests: new `test/evaluation/conditional-inference.test.ts` (the before/after
  cases, non-conditional acceptances, forward-only inference, reader values,
  conflicts, order independence, attribution gating); a `D-8` block in
  `test/grammar/derivable.test.ts`. `test/evaluation/xor-propagation.test.ts`
  is replaced by `xor-acceptance.test.ts`; tests in `operator-decisions`,
  `evaluation`, `confluence`, `contested-claims` and `response-carry` that
  pinned the removed rules or a contested reader value now pin the new
  behaviour, with the merge covered by two conditionals filling one unknown
  variable both ways.
