# Spec: keep premise objects valid across a rollback

All line numbers are for `src/lib/core/argument-engine.ts` (written `AE`),
`src/lib/core/premise-engine.ts` (`PE`) and `src/lib/core/variable-manager.ts`
(`VM`) at commit `5099eca6`.

## Amendment, 2026-12-02

The maintainer answered the first version's open questions:

- Removed premise objects refuse edits and keep answering reads, for both
  rollback and `removePremise`, as first specified. **Added:** a public
  read-only `detached` property, so a caller can check before editing; the
  edit error names it. This is a public API addition.
- **Added:** a failed edit is undone completely, including when an inner
  step throws `InvariantViolationError`, and a rollback notifies subscribers
  only when they could have seen something that the rollback took back. A
  refused edit that changed nothing notifies no one and leaves the reactive
  snapshot's object identities as they were.
- Accepted limit: snapshot, `removePremise`, `rollback(snapshot)` brings the
  premise back as a new object. Documented.
- The `AGENTS.md` invariant is added.

The sections below are the revised spec.

## Capability changes

None in the capabilities ledger: this project has no capability records
(`tcw capabilities list` prints nothing), and no taxonomy term is added or
changed. The existing term `proposit-core.taxonomy/argument/premise` covers the
objects concerned. `capabilities.yaml` therefore declares empty lists.

The changes a consumer can see:

1. A premise object (`PremiseEngine`) obtained before a failed edit, or
   before a call to `rollback(snapshot)`, is still the engine's object for that
   premise afterwards: it shows the restored state, and edits made through it
   reach the engine.
2. A premise object whose premise has left the argument, through
   `removePremise` or because a rollback restored a state without it, is
   detached: `premise.detached` is `true`, every edit through it throws an error
   that names the property, and its read methods keep answering as the premise
   was when it left.
3. **New public API:** `PremiseEngine.detached`, a read-only boolean
   property (a getter), declared on the `TPremiseIdentity` interface.
4. A failed edit leaves the argument exactly as it was before the edit,
   including an edit that called another edit which failed.
5. A failed edit, or a rejected `rollback`, that subscribers never heard about
   notifies no one, and `getSnapshot()` returns the same object as before it.
6. A failed edit on a premise object (for example `premise.addExpression`
   rejected by the argument's check) no longer leaves that premise reporting
   the rejected state's checksum, and tells subscribers when it takes back a
   change they were told about.

## Problem

### The reported defect

`withValidation` (`AE:543-567`) snapshots the engine, runs the edit, and on a
failed final check, or any error other than `InvariantViolationError`, calls
`rollbackInternal(snap)` (`AE:555`, `AE:561`). The public `rollback(snapshot)`
(`AE:2730-2740`) calls the same method, twice when the restored state fails its
check.

`rollbackInternal` (`AE:2742-2775`) replaces rather than restores:

- `this.variables = VariableManager.fromSnapshot(...)` (`AE:2750`): a new
  variable store.
- `this.premises = new Map()` and `this.expressionIndex = new Map()`
  (`AE:2751-2752`): a new premise map and a new expression index.
- every premise is rebuilt with `PremiseEngine.fromSnapshot` (`AE:2753-2761`):
  a new object per premise.

Every `PremiseEngine` holds the variable store and the expression index by
reference (`PE:116`, `PE:121`, set in the constructor at `PE:151`, `PE:154`),
and the engine hands these objects to callers. After a rollback the object a
caller holds still shows the rejected change while `engine.getPremise(id)`
returns a different object; it still points at the old store and index, so an
edit through it reaches neither; and it is still wired to the engine
(`wirePremiseEngine`, `AE:391-409`), so such an edit marks the engine dirty and
notifies subscribers about a change the engine does not contain.

Confirmed on 2026-12-02 with a probe against `5099eca6`: after
`engine.rollback(snap)` the held object was not `engine.getPremise("p1")`, it
held one expression where the engine's premise held none, and a following
`held.addExpression` failed with "already has a root expression".

### The same defect through `removePremise`

`removePremise` (`AE:1158-1223`) deletes the premise from the map (`AE:1172`)
and its expressions from the index (`AE:1168-1171`), but leaves the removed
object wired to the engine and sharing its store and index. Confirmed by probe
on `5099eca6`: after `removePremise("p2")`, `heldP2.addExpression(...)`
succeeded, left `engine.hasExpression("x1") === true` and
`engine.getExpressionPremiseId("x1") === "p2"` for a premise the engine does
not hold, and `validateInvariants()` reported nothing.

### Half-applied edits

`withValidation` does not roll back when the edit throws
`InvariantViolationError` (`AE:559-563`). The exclusion exists so the
validation failure at `AE:554-557`, which already rolled back, is not rolled
back twice, but it also skips every `InvariantViolationError` thrown by the
edit itself. When an edit calls another edit (`rebaseResponse` calls
`removePremise`, `AE:1745-1751`; every `withValidation` call nests, since only
`restoringFromSnapshot` short-circuits it, `AE:544-546`) and the inner one
fails its check, the inner one rolls back to its own start and throws
`InvariantViolationError`, and the outer one leaves its own earlier changes in
place. A subclass reaches this directly through the protected
`withValidation`.

`PremiseEngine.withValidation` (`PE:270-293`) has the same exclusion
(`PE:286`). A premise edit runs its follow-up, which in assistive behaviour
normalizes the argument and may edit other premises, each through its own
`withValidation`; one of those failing its check throws
`InvariantViolationError` past the outer premise, which then keeps its change
although the call threw.

### Failed premise edits leave stale checksums and silent subscribers

Confirmed by probe on `5099eca6`: a premise edit rejected by the argument's
check (forced with the public `setArgumentValidateCallback`) restores the
premise's expressions (`restoreFromPremiseSnapshot`, `PE:248-268`) but not
its checksum caches, so `premise.combinedChecksum()` returned the rejected
state's checksum until something flushed it. The edit had already called the
engine's mutation callback (`finalizeExpressionMutation`, `PE:1766`), so
subscribers were told of the change (one notification), and were never told
it was taken back.

### Notifications after a refused edit

Every rollback marks the whole reactive snapshot dirty and notifies
(`AE:2766-2774`). A refused edit that changed nothing (for example
`createPremiseWithId` with an id that exists, `AE:1020-1022`, which throws a
plain `Error` and so is rolled back) therefore notifies every subscriber and
makes the next `getSnapshot()` a new object, though nothing changed.

### Sweep for the same defects elsewhere

Repository-wide over `src/lib/`:

- **Held objects cut off by a restore.** The other `withValidation` restores
  (`versioned-library.ts:42-68`, `origin-library.ts:173-190`,
  `claim-citation-library.ts:46-75`, `claim-axiom-library.ts:54-77`,
  `fork-namespace.ts:28-44`) replace maps of plain, immutable entity records;
  none of those classes hands out a live object holding a reference into the
  replaced map. `PremiseEngine.withValidation` restores in place on the same
  object. `this.premises` is only replaced at `AE:2751`; a premise only leaves
  the map at `AE:1172` and in `rollbackInternal`.
- **Objects a caller can hold that can become detached.** The library hands
  out live engine objects in two places: `PremiseEngine` (from
  `createPremise`, `createPremiseWithId`, `getPremise`, `listPremises`,
  `listSupportingPremises`, `getConclusionPremise`, and
  `findPremiseByExpressionId`, `AE:2050-2056`) and `ArgumentEngine` (from `ArgumentLibrary`
  `create`, `get`, `getAll`, `remove`, and `PropositCore.forkArgument`).
  `PropositCore`'s libraries are `readonly` fields never replaced
  (`proposit-core.ts:149-171`), and `ForkLibrary`'s namespaces likewise
  (`fork-library.ts:33-48`). Only `PremiseEngine` shares state with an owner
  that can drop it. An `ArgumentEngine` owns all its state; `ArgumentLibrary`
  `remove` (`argument-library.ts:117-128`) returns the engine for further use,
  fully working, and it may be registered again. So `ArgumentEngine` never
  becomes detached.
- **`InvariantViolationError` skipping the rollback.** The five library
  `withValidation` methods share the exclusion, but in every library edit each
  `InvariantViolationError` is thrown before the edit writes anything
  (`claim-citation-library.ts:84-153`, `:170-180`;
  `claim-axiom-library.ts:92-155`, `:172-182`; `origin-library.ts:259-279`,
  `:297-311`, `:324-338`, `:362-384`, `:395-404`, `:416-425`; `claim-library.ts`
  `update` checks before calling `super.update`, `:67-87`;
  `versioned-library.ts` and `fork-namespace.ts` throw plain `Error`s, also
  before writing), and no library edit calls another edit. The exclusion
  cannot leave a library half-changed, so those libraries are left as they
  are.

### What else holds the replaced objects

- **Variable store.** The engine (`AE:247`), every premise object
  (`PE:116`), and per-call contexts (`asCycleContext`, `AE:352-357`;
  `asClaimVariableContext`, `AE:3363-3373`).
- **Expression index.** The engine (`AE:278`) and every premise object
  (`PE:121`).
- **Argument entity.** Each premise object holds the engine's argument object
  (`PE:119`, `PE:148`), replaced by `rollbackInternal` (`AE:2745`). A premise
  reads only its `id` and `version` (`PE:1650-1657`;
  `premise/evaluation.ts:91`). `setExtras` (`AE:871`) and `rebaseResponse`
  (`AE:1759`) also replace it without telling the premises; harmless, since
  neither changes `id` or `version`, and left alone. A rollback can change them,
  so a premise kept across a rollback takes the restored argument.

## Goals

1. After any rollback, through a failed edit or `rollback(snapshot)`, every
   premise object the engine held before it whose premise id is in the
   restored state is the engine's object for that premise:
   `engine.getPremise(id) === held`, it reads the restored state, and edits
   through it reach the engine.
2. The engine and every premise it holds keep the same variable store and
   expression index objects across a rollback.
3. The restored engine is indistinguishable from
   `ArgumentEngine.fromSnapshot(snapshot, sameClaimLibrary)` through
   `snapshot()`, the argument's checksums, `getSnapshot()` content, and the
   premise and variable lists.
4. A premise object whose premise has left the engine is detached:
   `detached` is `true`, every edit through it throws, it no longer touches the
   engine, and its reads describe the premise as it was when it left.
5. A failed edit and a rejected `rollback` undo detachment: a premise object
   live when they began is live and unchanged afterwards.
6. A failed edit is undone completely, whatever it threw and however deeply
   its steps nest.
7. A failed edit or rejected `rollback` notifies subscribers once if, and only
   if, a notification reached them while it ran; otherwise it notifies no one
   and `getSnapshot()` returns the identical object it returned before.
   A successful `rollback(snapshot)` notifies exactly once, after the engine
   is fully restored.
8. A failed premise-level edit leaves the premise's checksums correct, and
   tells the engine (so subscribers) when it takes back a change the engine
   was told about.

## Non-goals

- Which edits are validated, or what validation checks.
- Bringing back a premise object detached by an earlier, successful edit
  (accepted limit). After `snapshot()`, `removePremise("p2")`,
  `rollback(snapshot)`, premise `p2` is back as a new object and the old one
  stays detached. The engine does not remember removed objects, which would
  keep every removed premise alive for the engine's lifetime.
- When subscribers hear about a successful edit. An edit may notify part way
  through (for example `finalizeChanges`, `AE:465-473`); that stays.
- A `detached` property on `ArgumentEngine`. It would always be `false`: an
  engine owns its state, and `ArgumentLibrary.remove` hands it back working,
  so a property that can never change would suggest a state that does not
  exist. Plain records (premise, expression, variable entities) are copies and
  get nothing.
- **A premise edit whose normalization changed other premises.** A premise
  edit is checked and restored per premise (`PE:270-293`): if its follow-up
  normalization edited other premises and the edit then fails its check, only
  the edited premise is restored. Making a premise edit an argument-wide
  rollback means taking a whole-argument snapshot on every premise edit, a
  cost decision for the maintainer, and it is not reproduced (normalization of
  other premises after an edit to one is rare). Raised in the stage report.
- Library `withValidation` methods (see the sweep).

## Design

### The `detached` property

`PremiseEngine` gets `public get detached(): boolean`, declared on
`TPremiseIdentity` in `src/lib/core/interfaces/premise-engine.interfaces.ts`
as `readonly detached: boolean`. The name is the maintainer's; the repository
lint (`eslint.config.mjs:111`, `default: camelCase`) and the `brain-style`
skill have no boolean-prefix rule, and the class already exposes a getter the
same way (`ArgumentEngine.behavior`, listed as `Accessor lib.ArgumentEngine.behavior (get)`
in `docs/api-surface.txt`). The private state behind it is a field named
`removedFromArgument`, so the getter and the field do not collide.

It is `true` exactly when the premise this object stood for was removed from
the argument that held it and not restored to it on this object. A premise
engine built on its own (its constructor, `PremiseEngine.fromSnapshot`) is not
detached. It becomes `false` again only through Goal 5.

### Restoring in place

`rollbackInternal` keeps the same variable store, the same expression index
and, for every premise id present both before and after, the same premise
object. In order:

1. **Choose which objects survive.** For each premise in the snapshot, reuse
   the object that was live when the snapshot was taken if the caller passes
   that record (see "Which objects were live"), and otherwise the object live
   now under that id. Every object live now, or live when the snapshot was
   taken, that is not chosen will be detached.
2. **Detach the objects that do not survive**, before anything shared is
   changed, so each keeps a copy of the variables as they were.
3. **Restore the argument entity and configuration** as today
   (`AE:2745-2749`).
4. **Restore the variable store in place** to exactly what
   `VariableManager.fromSnapshot(snapshot.variables)` would hold (`VM:259-267`),
   configuration included, through a new method marked `@internal`, so it
   stays out of `docs/api-surface.txt` (checked by
   `scripts/check-api-surface.mjs`).
5. **Clear the expression index in place.**
6. **Restore each premise in snapshot order.** A reused object is reset to
   exactly the state `PremiseEngine.fromSnapshot(premiseSnap, argument,
   variables, expressionIndex)` would give a new one (`PE:1703-1751`), with its
   checksum caches cleared and not detached, through a new `@internal` method
   that `fromSnapshot` also uses, so the two cannot drift apart. An id with no
   object to reuse gets a new object from `PremiseEngine.fromSnapshot`. The
   premise map is rebuilt in snapshot order, as today, because
   `getSnapshot().premises` lists premises in map order (`AE:674-686`) and
   `fromSnapshot` inserts in snapshot order (`AE:2499-2509`).
7. **Wire every premise, restore the conclusion, mark everything dirty**, as
   today (`AE:2762-2773`).
8. **Notify** as "Notifications" below says, with the whole of
   `rollbackInternal` running inside `holdNotifications` (`AE:452-463`) so no
   subscriber can read a half-restored engine.

### Which objects were live

`withValidation` records a shallow copy of `this.premises` when it takes its
snapshot and passes it to `rollbackInternal`. The public `rollback` records
one before its first restore and passes it to its corrective restore. So if a
failed edit removed `p2`, or removed and re-created it, the restore reuses,
and so reattaches, the object the caller held before the edit and detaches the
one the edit created. When no record is passed (the first restore inside the
public `rollback`, whose snapshot may be arbitrarily old), only currently live
objects are reused.

### Detached premise objects

A premise object is detached in `removePremise`, at the moment its premise is
deleted from the map, and in `rollbackInternal` step 2. Detaching clears every
engine callback `wirePremiseEngine` set (`AE:391-409`), gives the object its
own copy of the variable store as it is at that moment, drops its reference to
the engine's expression index, and sets `removedFromArgument`. Detaching an
already detached object does nothing.

On a detached object every method that changes the premise throws a plain
`Error`, before changing anything, with the message
`Premise "<id>" is no longer part of its argument (its detached property is true): it was removed and can no longer be changed.`
That covers every method run through `PremiseEngine.withValidation`
(`addExpression`, `appendExpression`, `addExpressionRelative`,
`insertExpression`, `updateExpression`, `removeExpression`,
`reparentExpression`, `wrapExpression`, `wrapInFormula`, `toggleNegation`,
`changeOperator`, `deleteExpressionsUsingVariable`, `setExtras`,
`updateExtras`) and `loadExpressions` (`PE:1586-1602`). The check runs first,
before the nested-call shortcut at `PE:271-273`. No error code is added.

Every read keeps working and describes the premise as it was when it left. One
limit: evaluation can ask the argument whether a premise a variable is bound to
is empty (`emptyBoundPremiseCheck`, `AE:365-382`); a detached object has no
argument to ask, exactly like a premise engine built on its own.

### Undoing a failed edit completely

`ArgumentEngine.withValidation` rolls back on every error the edit throws,
`InvariantViolationError` included, and rolls back once on a failed final
check. The final check moves out of the `try` that catches the edit's errors,
so the two paths cannot both roll back. An inner edit that fails rolls back to
its own start and throws; the outer edit catches that and rolls back to its
start, so the whole call is undone.

`PremiseEngine.withValidation` is changed the same way, and its restore
(`restoreFromPremiseSnapshot`) also clears the premise's checksum caches
(`markDirty`), so checksums are recomputed from the restored state.

### Notifications

The engine counts deliveries: a private counter incremented each time
listeners are actually called (`notifySubscribers` outside a hold, and the
single call at the end of the outermost hold).

**Failed edit.** When `withValidation` takes its snapshot it also saves the
observable caches: `cachedReactiveSnapshot`, a copy of `reactiveDirty`
(including a copy of its `premiseIds` set, which is changed in place), the
delivery count, and `notificationOwed`. After the in-place restore, the engine
holds exactly the state it held when those were saved (Goal 3, checked by
criterion 4), so the saved caches describe it exactly: the restore puts them
back instead of marking everything dirty. Then:

- if the delivery count is unchanged, no subscriber was told anything during
  the edit: `notificationOwed` is put back to its saved value and no one is
  notified, so `getSnapshot()` returns the same object as before the edit;
- otherwise a subscriber may hold a view of the rejected state: the engine
  notifies (once, or by leaving one owed when inside a hold), and
  `getSnapshot()` returns the pre-edit object, which differs from what that
  subscriber last read.

The engine's checksum caches and `revision` are not restored: the rollback
marks the engine dirty as today, checksums are recomputed to the same values,
and `revision` keeps rising, because putting it back could let the response
check cache (`AE:3312-3315`) match an entry computed for the rejected state.

**Rejected `rollback(snapshot)`.** The public `rollback` runs inside
`holdNotifications` and saves the same caches before its first restore; the
corrective restore puts them back and applies the same rule. Because the hold
delays the first restore's notification, a rejected rollback notifies no one
and leaves `getSnapshot()` unchanged.

**Successful `rollback(snapshot)`.** Marks everything dirty and notifies once,
as today (`test/core/reactive.test.ts:293`, `:554`).

**Failed premise edit.** `PremiseEngine.withValidation` notes whether the
attempt called the engine's mutation callback (`onMutate`). If it did, after
restoring it calls `onMutate` once more, so the engine marks the premise dirty
in its reactive snapshot and notifies; if it did not, it calls nothing.

### Comments that become false

- `AE:3366-3367` says "only a rollback replaces the variable manager";
  nothing does now.
- `PE:1615-1616` says the premise's `argument` "is the engine's own object,
  never replaced"; a rollback replaces it.
- `AE:255-257` names a `restoreFromSnapshot` wiring site that does not exist.
- `AE:548-549` and the catch at `AE:559-563` are rewritten with the new
  control flow.

## Acceptance criteria

Each is a test unless marked otherwise. "Fresh engine" means
`ArgumentEngine.fromSnapshot(snapshot, claimLibrary)` from the same snapshot
and claim library. "Test engine" is a test subclass of `ArgumentEngine` whose
`validateInvariants` can be made to fail once and which exposes the protected
`withValidation`.

1. **Failed edit, held derivation premise (the reported case).** Hold a
   derivation premise created with `derivedClaimId: "c1"`; make the check fail;
   `retargetDerivationPremise(id, "c2")` throws `InvariantViolationError`;
   then `held.toPremiseData().derivedClaimId === "c1"` and
   `engine.getPremise(id) === held`. Fails on `5099eca6`.
2. **`rollback(snapshot)`, held premise.** Hold `p1`, snapshot, add an
   expression through `held`, roll back: `getPremise("p1") === held`,
   `held.getExpressions()` is empty, and a further `held.addExpression` is
   visible through `getPremise("p1")`, `hasExpression`,
   `getExpressionPremiseId(...) === "p1"`, with `validateInvariants().ok`.
   Fails on `5099eca6`.
3. **Shared objects survive.** After a rollback restoring different variables,
   `held.getVariables()` lists the snapshot's variables, and
   `held.addExpression` on a variable only the snapshot has succeeds. Fails on
   `5099eca6`.
4. **Equal to a fresh engine.** After the rollback, `engine.snapshot()`
   `toEqual` the fresh one's; `getArgument()` `checksum`,
   `descendantChecksum`, `combinedChecksum` are equal; `getSnapshot()`
   `toEqual` the fresh one's, with the keys of `premises` in the same order;
   `listPremiseIds()` and `getVariables()` are equal. For: (a) a premise
   changed; (b) a premise added after the snapshot; (c) a premise removed;
   (d) a premise removed and re-created with the same id; (e) variables added,
   removed and renamed, premise-bound ones included; (f) a source engine with
   non-default `checksumConfig` and `positionConfig`, its snapshot through
   `JSON.parse(JSON.stringify(...))`, rolled back onto a default-configured
   engine.
5. **Removed by rollback.** A premise created after the snapshot: after
   `rollback(snapshot)`, `held.detached` is `true`;
   `held.addExpression(...)`, `held.setExtras({})` and
   `held.loadExpressions([])` each throw an `Error` whose message contains
   `detached property is true`; `engine.snapshot()` is unchanged by each
   attempt and no subscriber is called; `held.getId()`,
   `held.toPremiseData()` and `held.getExpressions()` return what they did
   before the rollback.
6. **Removed by `removePremise`.** As criterion 5 for `removePremise`, and
   after the attempted edit `engine.hasExpression(<new id>)` is false. Fails
   on `5099eca6`.
7. **`detached` is false for live and standalone objects.** A premise from
   `createPremise`, one restored by a rollback, and one built with
   `PremiseEngine.fromSnapshot` all report `false`.
8. **Failed edit undoes detachment.** Hold `p2`; make the check fail;
   `removePremise("p2")` throws; `getPremise("p2") === held`, `held.detached`
   is `false`, and an edit through `held` reaches the engine.
9. **Removed and re-created inside one failed edit.** Through the test
   engine's `withValidation`: remove `p2`, create a new `p2`, throw a plain
   `Error`. Afterwards `getPremise("p2")` is the object held before, and the
   created one has `detached === true` and refuses edits.
10. **Rejected `rollback` keeps every object and notifies no one.** Hold `p1`;
    call `rollback` with a snapshot that fails its check and lacks `p1`. It
    throws; `getPremise("p1") === held`; an edit through `held` reaches the
    engine; a subscriber added before the call was not called; `getSnapshot()`
    returns the object it returned before the call. Fails on `5099eca6`.
11. **Nested failure undoes the outer edit.** Through the test engine's
    `withValidation`: create premise `p9`, make the check fail, add a variable
    (the inner edit fails its check and throws `InvariantViolationError`). The
    call throws `InvariantViolationError`, and afterwards `hasPremise("p9")`
    is false and `engine.snapshot()` `toEqual` the snapshot taken before the
    call. Fails on `5099eca6` (`p9` remains).
12. **A refused edit that changed nothing notifies no one.**
    (a) `createPremiseWithId` with an existing id throws; (b) `createPremise`
    with `type: "derivation"` and an unknown `derivedClaimId` throws
    `InvariantViolationError`. In both, a subscriber is not called and
    `getSnapshot()` returns the identical object (`toBe`) it returned before.
    (a) fails on `5099eca6` (notified, new object); (b) passes before and after.
13. **A failed edit that subscribers heard about notifies again.** Through
    the test engine's `withValidation`: create a premise (which notifies), then
    throw. The subscriber is called once for the creation and once for the
    rollback, and on the second call `getSnapshot()` `toEqual` the snapshot
    taken before the edit and no longer lists the premise.
14. **Successful rollback notifies once.** A counting subscriber is called
    exactly once by a `rollback(snapshot)` that changes premises and
    variables, and during that call `getSnapshot()` already `toEqual` the
    fresh engine's.
15. **Failed premise edit.** A premise whose argument check is forced to fail
    with `setArgumentValidateCallback`: `addExpression` throws; then
    `premise.combinedChecksum()` equals its value before the call, and the
    subscriber was called twice (the change, then its reversal), with
    `getSnapshot().premises[id].expressions` empty on the second call. Fails on
    `5099eca6` (checksum differs; one call).
16. **Nested premise failure undoes the outer premise edit.** A premise
    object whose mutation follow-up (`setMutationFollowUp`, `@internal`, set by
    the test after the engine wired it) throws `InvariantViolationError`:
    `addExpression` throws and the premise has no new expression afterwards.
    Fails on `5099eca6`.
17. **Existing tests pass**, including the rollback cases in
    `test/core/snapshots.test.ts`, `reactive.test.ts`, `checksums.test.ts`,
    `validation.test.ts` and `engine-basics.test.ts`. Any existing test that
    asserts a notification or a new `getSnapshot()` object after a refused edit
    that changed nothing encodes the old behaviour; it is updated and listed in
    the implement round. `pnpm run check` passes.
18. **API surface.** After `pnpm run build`, the only change to
    `docs/api-surface.txt` is the added line for the `PremiseEngine.detached`
    accessor; the reset and detach methods are `@internal`.
19. **Documentation** (by reading): `docs/api-reference.md` documents
    `PremiseEngine.detached`, the `rollback`, `removePremise` and
    `withValidation` behaviour, and the new-object limit; the interface JSDoc,
    `skills/proposit-core/docs/persistence.md:28`, release notes and
    `AGENTS.md` say the same.

## Risks

- **Drift between the in-place reset and `fromSnapshot`.** Mitigated by one
  shared code path and criterion 4.
- **Restoring the reactive caches relies on the restore being exact.** If the
  restored state ever differed from the pre-edit state, `getSnapshot()` would
  return a stale object. Criterion 4 pins exactness through every public read,
  and criteria 12 and 13 pin both notification branches.
- **Rollback while a premise's own edit is still running.** A premise edit's
  follow-up runs before its own `withValidation` finishes. If that follow-up
  rolled the argument back, the premise's own restore would apply to a live
  object. No library path does this (normalization edits premises, never the
  argument through `ArgumentEngine.withValidation`); both restores aim at a
  state before the failed edit. Checked by reading at implement.
- **More rollbacks.** Edits that refuse their input with
  `InvariantViolationError` now roll back, at the same cost a plain `Error`
  already pays. With the cache restore they are invisible to subscribers.
- **Behaviour changes.** Code that kept editing a removed premise's object
  now gets an error; subscribers are no longer notified for refused edits that
  changed nothing. Both are called out in the release notes. The minor version
  rises because of the new public property.
