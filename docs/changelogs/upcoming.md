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
- `closeUnderAcceptedOperators` works out the value of each variable bound to
  a premise of the same argument and returns it in `variables`. A variable
  whose premise the seed decides is fixed for the run; any other joins its
  premise's current value, in the main loop, with what accepted steps write
  into it. A value seeded on the variable itself is dropped. Before, the
  closure never read the premise. Such a variable has a provenance entry only
  when a step wrote into it. A variable bound to a premise in
  `excludedPremiseIds` takes nothing from that premise, only what accepted
  steps write into it.
- `evaluateArgument` passes only the struck premises as `excludedPremiseIds`.
  When a contradictory premise set suppresses inference, it runs the closure
  with no operator decisions instead of excluding every premise, so variables
  bound to premises that are not struck keep their values.
- `evaluateArgument` also passes the new `unreadPremiseIds`: the struck
  premises, plus the conclusion premise when its root operator is rejected. A
  variable bound to one of them takes nothing from it. Unlike
  `excludedPremiseIds`, it leaves the premise's own accepted steps alone.
- The satisfiability search (`isPremiseSetSatisfiable`,
  `findSatisfyingAssignment`): a variable bound to a premise of the same
  argument that is listed in `freeVariableIds` is now a column, read from the
  row instead of from its premise, and its premise's variables are not pulled
  into the group. `evaluateArgument` lists the variables bound to a rejected
  premise. `createPremiseBoundResolver` takes the free ids as an optional third
  argument.
- `evaluateArgument` evaluates premises, and the attribution counterfactual,
  with the closure's values rather than `createPremiseBoundResolver`, which is
  now used only by the satisfiability search. `assignment.variables` on the
  result therefore holds each named premise-bound variable's value.
- `evaluateArgument`: `canDerive` (which gates `claimAttribution` and the
  attribution shortcut) is true only when an `implies` or `iff` is accepted
  and derivation is not suppressed.
- Carrying (`src/lib/core/response/carry.ts`, `nonConditionalRoot` in
  `src/lib/types/response.ts`): behaviour unchanged; the stated reason is
  now that only an accepted conditional root is used to infer.

- Comments that described rollback as replacing the variable manager or the
  premise engines (`ArgumentEngine` normalization re-entrance guard and
  `asClaimVariableContext`, `PremiseEngine.asReadContext`) now describe the
  in-place restore.
- Docs: `README.md`'s `removePremise` cascade row said the conclusion
  becomes unset; it states the lowest-id promotion, as does
  `skills/proposit-core/docs/building-arguments.md`. `docs/api-reference.md`
  headings for `getPremise`, `listPremises`, `getConclusionPremise` and
  `listSupportingPremises` named the old `PremiseManager` type.

## Added

- `TCoreArgumentEvaluationResult.acceptanceConflicts`
  (`TCoreAcceptanceConflict`) and `.unresolvedAcceptances`
  (`TCoreUnresolvedAcceptance`), both computed by `collectAcceptanceReports` in
  `argument-evaluation.ts` after the closure and premise evaluations, over
  every premise that is not struck and whose root (formula nodes looked
  through) is accepted. At most one entry per premise across the two. Values
  are read with `evaluateSubtree` from the closure's result. Computed under
  suppression too.
- `EVALUATION_RULES_VERSION` (1) and `evaluationRulesVersion` on every `ok`
  result.
- `TCoreArgumentEvaluationOptions.defaultVariableIds`, filled by
  `evaluateWithDefaults` and read only for `assignedBy` (`TCoreAssignedBy`) on
  `assignmentContradicted`.
- `TCorePropagationOptions.unreadPremiseIds`.
- `getInternallyBoundPremiseId` (internal, `premise-resolver.ts`): the one test
  for a variable bound to a premise of the same argument.
- Grammar rule `D-8` (`validateD8` in
  `src/lib/grammar/validators/derivable.ts`, added to `validateDerivable`;
  `"D-8"` added to `GrammarRuleCodeSchema`). Skips derivation premises.
- Tests: new `test/evaluation/conditional-inference.test.ts` (the before/after
  cases, non-conditional acceptances, forward-only inference, reader values,
  conflicts, premise-bound antecedents and consequents, order independence, attribution
  gating); `buildArgument` in `test/evaluation/fixtures.ts` takes
  `premiseBoundVariables`; a `D-8` block in
  `test/grammar/derivable.test.ts`. `test/evaluation/xor-propagation.test.ts`
  is replaced by `xor-acceptance.test.ts`; tests in `operator-decisions`,
  `evaluation`, `confluence`, `contested-claims` and `response-carry` that
  pinned the removed rules or a contested reader value now pin the new
  behaviour, with the merge covered by two conditionals filling one unknown
  variable both ways.

- `PremiseEngine.detached` (public read-only getter, declared on
  `TPremiseIdentity`), backed by a private `removedFromArgument` flag. A new
  `@internal` `PremiseEngine.detach()` gives the premise its own copy of the
  variables (`VariableManager.fromSnapshot(this.variables.snapshot())`),
  drops the expression index and all six callbacks, and sets the flag; it is
  idempotent. A private `assertAttached()` runs first in `withValidation`
  (ahead of the nested-call shortcut) and in `loadExpressions`, so every
  edit throws on a detached premise: the new exported
  `DetachedPremiseError` (`src/lib/core/detached-premise-error.ts`), with a
  `premiseId`. Tests: `test/core/snapshots.test.ts`
  ("PremiseEngine — detached").
- `@internal` `VariableManager.resetFromSnapshot` and
  `PremiseEngine.resetFromSnapshot`, which reset an existing object from a
  snapshot; both `fromSnapshot` methods now build through them, so the two
  paths cannot drift. `PremiseEngine.resetFromSnapshot` clears the checksum
  caches and clears the detached flag.

## Fixed

- `ArgumentEngine.rollbackInternal` (behind `rollback` and every failed
  edit) resets the variable store, the expression index and every surviving
  `PremiseEngine` in place instead of replacing them, then re-wires each
  premise. Premise engines whose premise the snapshot lacks are detached
  before the shared store changes. `withValidation` and `rollback` record
  the premise engines live when they began (`livePremises`) and prefer them,
  so an edit that removed or re-created a premise restores the caller's
  object. The variable store is now reset with the configuration the
  constructor gives it, so the restored `snapshot()` equals the one
  `fromSnapshot` builds. Each premise generates ids with the snapshot's own
  `generateId` where the snapshot carries one, and otherwise (for example
  after JSON) with the engine's. The variable store, which never generates
  ids, reports the snapshot's own or none
  (`ArgumentEngine.restoredVariableConfig`, shared with `fromSnapshot`,
  which used to report the engine's for a snapshot without one). Tests: new
  `test/core/rollback.test.ts`.
- `ArgumentEngine.removePremise` detaches the removed `PremiseEngine`;
  editing it used to succeed and leave `expressionIndex` naming a premise
  the argument no longer held.
- `ArgumentEngine.withValidation` and `PremiseEngine.withValidation` undo on
  every error, including an `InvariantViolationError` from a nested edit;
  both had rethrown that one without restoring.
- A failed premise edit, and a failed `ArgumentEngine.normalize()`, put back
  everything that changed in the argument while they ran. The new private
  `ArgumentEngine.undoingOnError` runs every edit and keeps how to undo each
  change made inside it (`undos`), in order; on failure it undoes them latest
  first, with notifications held, so subscribers are notified once. An edit
  to a premise already copied that premise, and an edit to the argument the
  whole argument, so those copies are kept rather than new ones made. After
  the first whole-argument copy nothing more is kept. `withValidation`,
  `rollback`, `setExtras`, `ensureClaimBoundVariable` and
  `patchExpressionAppFields` run through it too, so the last three are now
  undone when a subscriber throws. They copy nothing: each puts back the one
  thing it changed, then what subscribers could see
  (`restoreObservableState`, shared with `rollbackInternal`).
- `PremiseEngine.patchAndMarkExpression` stores a patched copy of the
  expression (`replaceExpression`, also new on `ExpressionManager`) instead
  of changing the stored object, which snapshots and the copies kept for
  undoing share.
- `notifySubscribers` gives listeners' edits undos of their own, and a premise
  edit made by a listener while that premise is being edited now copies it
  (`PremiseEngine.withValidation`, `coversPremise`), so it is undone when it
  fails even if the listener catches the error, and also when listeners had
  already changed that premise (`listenerUndos`). A failed nested edit also no
  longer leaves its entries in the changeset of the normalization it
  interrupted.
- `PremiseEngine.withValidation` hands its edit and its undo to the argument
  through the new `@internal` `setEditScope`, and now also undoes when the
  check after the edit throws rather than reporting violations. Tests:
  `test/core/rollback.test.ts` ("a failed premise edit restores the other
  premises", "ArgumentEngine setExtras", "ArgumentEngine
  ensureClaimBoundVariable", "ArgumentEngine patchExpressionAppFields").
- `PremiseEngine.restoreFromPremiseSnapshot` now calls `markDirty()`, so a
  failed premise edit no longer leaves cached checksums describing the
  refused state.
- Notifications after a failed edit: `notifySubscribers` counts deliveries
  (`deliveries`). `withValidation` captures the observable state
  (`TObservableState`: the cached reactive snapshot, a copy of
  `reactiveDirty`, `deliveries`, `notificationOwed`) and the restore puts it
  back, notifying only when a delivery happened during the edit. `rollback`
  now runs inside `holdNotifications`, so a rejected rollback notifies no
  one and a successful one notifies once. `rollback` also undoes its restore
  when the restore itself throws (a snapshot that fails to load partway), not
  only when the final check fails. Each undo applies the notification rule on
  its own, so a nested failure that had notified, inside an outer edit that is
  undone too, notifies once per undo. On a premise, `onMutate` calls go
  through a private `announceMutation()` that counts them; a failed premise
  edit that had announced a change announces again after restoring.
