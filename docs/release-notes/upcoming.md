# Upcoming release notes

## Added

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
  expression object from `getExpression`, call `getExpression` again after
  the patch to see the new fields.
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
