# Plan: keep premise objects valid across a rollback

Implements the revised spec beside this folder (`spec/spec.md`, including its
2026-12-02 amendment). Branch `fix/rollback-in-place`. Line numbers are at
`5099eca6`; `AE` is `src/lib/core/argument-engine.ts`, `PE` is
`src/lib/core/premise-engine.ts`, `VM` is `src/lib/core/variable-manager.ts`.
"Criterion N" is the spec's acceptance criterion N.

This is a bug fix, so each behaviour change is preceded by a test that fails
against the unchanged code, and the failure output is recorded for the
implement round. A failing-test step is committed together with the step that
makes it pass, so every commit leaves `pnpm run test` green. Invoke the
`brain-style` skill (TypeScript) before writing code. No test title, comment
or message may mention the work item, its stages, or `docs/work`.

Order: the building blocks first (steps 1-2: in-place resets, then detaching
and the `detached` property); then the premise-level rollback fix, which is
self-contained (step 3); then the riskiest change, the argument-level restore
in place, isolated once its blocks and reproduction tests exist (steps 4-5);
then complete undo and notifications, which build on the in-place restore
(step 6); then `removePremise` (step 7); check (step 8); documentation last.

## Shared test helpers

New file `test/core/rollback.test.ts` (created in step 3), building state from
`test/core/fixtures.ts` (`ARG`, `aLib`, `makeVar`, `makeVarExpr`,
`makeOpExpr`). At its top:

```ts
class TestEngine extends ArgumentEngine {
    public failNextCheck = false
    public override validateInvariants(): TInvariantValidationResult {
        if (this.failNextCheck) {
            this.failNextCheck = false
            return {
                ok: false,
                violations: [
                    {
                        code: "TEST_FORCED_FAILURE",
                        message: "forced by the test",
                        entityType: "argument",
                        entityId: ARG.id,
                    },
                ],
            }
        }
        return super.validateInvariants()
    }
    public runChecked<T>(fn: () => T): T {
        return this.withValidation(fn)
    }
}
```

Plus `countCalls(engine)`, which subscribes a listener incrementing and
returning a `{ calls: number }` record, and
`expectSameAsFresh(engine, snapshot, claimLibrary)`, which builds
`ArgumentEngine.fromSnapshot(snapshot, claimLibrary)` and asserts criterion 4:
`engine.snapshot()` `toEqual` the fresh one's; `getArgument()` `checksum`,
`descendantChecksum`, `combinedChecksum` equal; `getSnapshot()` `toEqual` the
fresh one's and `Object.keys(getSnapshot().premises)` equal in order;
`listPremiseIds()` and `getVariables()` `toEqual`.

## Step 1: reset a variable store and a premise object in place

**Changes** `src/lib/core/variable-manager.ts`,
`src/lib/core/premise-engine.ts`, `test/core/snapshots.test.ts`.

- `VariableManager.resetFromSnapshot(snapshot: TVariableManagerSnapshot<TVar>): void`,
  `@internal` in its JSDoc: new empty `variables` and `variablesBySymbol`
  maps, `config = snapshot.config`, then `addVariable` for each of
  `snapshot.variables`. `fromSnapshot` (`VM:259-267`) becomes
  `new VariableManager(snapshot.config)` plus `resetFromSnapshot(snapshot)`.
- `PremiseEngine.resetFromSnapshot(snapshot, argument, variables, expressionIndex?, generateId?): void`,
  `@internal`, same parameters as `fromSnapshot` (`PE:1703-1715`). It
  computes the normalized config exactly as `fromSnapshot` does
  (`PE:1718-1729`) and sets every field the constructor (`PE:146-155`) and
  `fromSnapshot` (`PE:1735-1749`) set: `premise` (a copy of
  `snapshot.premise`), `argument`, `checksumConfig`, `variables`,
  `expressions` (`ExpressionManager.fromSnapshot(snapshot.expressions, generateId)`),
  `rootExpressionId`, `expressionIndex`, `generateId`
  (`normalizedConfig?.generateId ?? defaultGenerateId`); then
  `rebuildVariableIndex()`; then adds each expression to `expressionIndex`
  when given. It clears the inherited checksum caches (`checksumDirty = true`;
  `cachedMetaChecksum`, `cachedDescendantChecksum`, `cachedCombinedChecksum`
  to `undefined`). It leaves the engine callbacks alone. `fromSnapshot`
  becomes construction plus `pe.resetFromSnapshot(...)` with the same
  arguments.
- Tests beside the existing `VariableManager` and `PremiseEngine` snapshot
  blocks in `test/core/snapshots.test.ts`:
  - "resets a variable store in place to what fromSnapshot builds": reset a
    store from a snapshot of a different store with a non-default
    `checksumConfig`; its `snapshot()` and `validate()` equal those of
    `VariableManager.fromSnapshot` of that snapshot.
  - "resets a premise in place to what fromSnapshot builds": reset a premise
    with an operator tree from a snapshot of another state of the same id;
    `snapshot()`, `checksum()`, `combinedChecksum()`, `getExpressions()`,
    `getRootExpressionId()`, `getReferencedVariableIds()` equal those of
    `PremiseEngine.fromSnapshot`, and the given index holds exactly the
    snapshot's expression ids.

**Done when** the new tests and `pnpm run test`, `pnpm run typecheck` pass and
`pnpm run build` leaves `docs/api-surface.txt` unchanged. A refactor with new
internal methods, so its tests are written alongside. Commit: "Reset a
variable store and a premise engine in place from a snapshot".

## Step 2: detaching a premise object, and the `detached` property

**Changes** `src/lib/core/premise-engine.ts`,
`src/lib/core/interfaces/premise-engine.interfaces.ts`,
`docs/api-surface.txt`, `test/core/snapshots.test.ts`.

- Private field `removedFromArgument = false`; public getter
  `get detached(): boolean` returning it, with JSDoc (true once the premise
  this object stood for was removed from its argument; edits then throw;
  reads keep working; a standalone premise engine is never detached).
- In `TPremiseIdentity` (`premise-engine.interfaces.ts`), add
  `readonly detached: boolean` with the same JSDoc.
- `detach(): void`, `@internal`: when already detached return; otherwise
  `variables = VariableManager.fromSnapshot(this.variables.snapshot())`,
  `expressionIndex = undefined`; `onMutate`, `mutationFollowUp`,
  `circularityCheck`, `emptyBoundPremiseCheck`, `variableIdsCallback`,
  `argumentValidateCallback` set to `undefined`; `removedFromArgument = true`.
- `resetFromSnapshot` (step 1) sets `removedFromArgument = false`.
- Private `assertAttached(): void` throwing
  `new Error(\`Premise "${this.premise.id}" is no longer part of its argument (its detached property is true): it was removed and can no longer be changed.\`)`
  when detached; called first in `withValidation` (`PE:270`, before the
  `insideValidation` shortcut) and in `loadExpressions` (`PE:1586`).
- `pnpm run api-surface:update`; the diff must be exactly two added lines,
  `Accessor lib.PremiseEngine.detached (get)` and
  `Property lib.TPremiseIdentity.detached` (criterion 18). (Corrected during
  implement: the interface property is listed too.)
- Tests in the `PremiseEngine` block of `test/core/snapshots.test.ts`:
  - "a detached premise refuses every edit": a premise from
    `PremiseEngine.fromSnapshot` over a shared store and index, then
    `detach()`; `detached` is `true`; each of the fifteen edit methods named
    in the spec's "Detached premise objects" throws with
    `detached property is true`, and `snapshot()` is unchanged after each.
  - "a detached premise keeps answering reads": `getId`, `toPremiseData`,
    `getExpressions`, `getVariables`, `checksum` return their pre-`detach`
    values; removing a variable from the shared store afterwards does not
    change `getVariables()`.
  - "a standalone premise engine is not detached" (part of criterion 7).

**Done when** the tests and `pnpm run check` pass. Commit: "Let a premise
engine be detached from its argument, and report it".

## Step 3: a failed premise edit is undone completely

**Changes** `test/core/rollback.test.ts` (created with the helpers),
`src/lib/core/premise-engine.ts`.

- Failing tests first, in `describe("PremiseEngine failed edits", …)`:
  - "a rejected premise edit restores checksums and tells subscribers"
    (criterion 15): engine in permissive behaviour, `v1`, premise `p1`; read
    `before = pm.combinedChecksum()` and `engine.getSnapshot()`;
    `countCalls`, plus a listener recording
    `engine.getSnapshot().premises.p1.expressions`; then
    `pm.setArgumentValidateCallback(() => failingResult)`;
    `pm.addExpression(makeVarExpr("x1", "v1", { premiseId: "p1" }))` throws;
    `pm.combinedChecksum() === before`; calls is 2; the second recorded
    expressions object is empty.
  - "an error from a nested step undoes the premise edit" (criterion 16):
    after creation, `pm.setMutationFollowUp(() => { throw new
    InvariantViolationError([forcedViolation]) })`; `pm.addExpression(...)`
    throws `InvariantViolationError`; `pm.getExpressions()` is empty and
    `engine.hasExpression("x1")` is false.
  Run and record: both fail.
- Fix in `premise-engine.ts`:
  - A private counter `mutationAnnouncements` and a private
    `announceMutation()` that, when `onMutate` is set, increments it and calls
    it. Replace the four `this.onMutate?.()` calls (`PE:356`, `PE:540`,
    `PE:1400`, `PE:1766`) with `this.announceMutation()`.
  - `restoreFromPremiseSnapshot` (`PE:248-268`) ends with `this.markDirty()`.
  - `withValidation`: record `announcedBefore = this.mutationAnnouncements`;
    run `fn` in its own `try`; on any error restore, then, if
    `mutationAnnouncements !== announcedBefore`, call `announceMutation()`,
    then rethrow. Run the check outside that `try`; on failure restore,
    announce under the same condition, throw `InvariantViolationError`. The
    `finally` resetting `insideValidation` stays around both.

**Done when** both tests pass and `pnpm run test` passes. Commit: "Undo a
failed premise edit completely and tell subscribers".

## Step 4: failing tests for rollback in place

**Changes** `test/core/rollback.test.ts`.

`describe("ArgumentEngine rollback keeps premise objects", …)`:

1. "a failed edit leaves a held derivation premise showing the restored
   claim" (criterion 1): claims `c1`, `c2` (type `normal`) added to `aLib()`;
   `TestEngine`, permissive; hold `createPremise({ type: "derivation",
   derivedClaimId: "c1" }).result`; `failNextCheck = true`;
   `retargetDerivationPremise(id, "c2")` throws `InvariantViolationError`;
   `held.toPremiseData()` has `derivedClaimId: "c1"`; `getPremise(id)` is
   `held`.
2. "rollback restores a held premise in place" (criterion 2).
3. "a held premise reads the restored variables" (criterion 3): snapshot
   with `v1`; `removeVariable("v1")`, `addVariable(v2)`; `rollback`;
   `held.getVariables()` ids include `v1`, not `v2`; `held.addExpression` on
   `v1` succeeds.
4. "the restored engine equals one loaded from the snapshot", one `it` per
   scenario (a)-(f) of criterion 4, each ending in `expectSameAsFresh`. (f)
   uses `checksumConfig: { variableFields: new Set(["id", "symbol"]),
   premiseFields: new Set(["id", "argumentId"]) }` and a `positionConfig`.
5. "a premise the rollback removes is detached" (criterion 5).
6. "live and restored premises are not detached" (rest of criterion 7).
7. "a failed edit that re-created a premise keeps the original object"
   (criterion 9), through `runChecked`.
8. "a rejected rollback keeps every held premise" (object part of criterion
   10): snapshot with `conclusionPremiseId: "nonexistent"` and no `p1`;
   `getPremise("p1")` is `held`; an edit through `held` reaches the engine.
9. "rollback notifies once, after the engine is restored" (criterion 14).

Run and record. Expected: 1, 2, 3, 5, 7, 8 fail; 4, 6, 9 may pass already
(they pin what must keep holding). Not committed alone.

## Step 5: restore in place

**Changes** `src/lib/core/argument-engine.ts`.

- `rollbackInternal(snapshot, options?: { livePremises?: Map<string, PremiseEngine<…>> })`,
  its whole body inside `this.holdNotifications(() => { … })`:
  1. `reused`: for each `premiseSnap`, `options?.livePremises?.get(id) ??
     this.premises.get(id)` when defined.
  2. `detach()` every object in `this.premises.values()` and
     `options?.livePremises?.values()` that is not a value of `reused`.
  3. Restore `argument`, `checksumConfig`, `positionConfig` (`AE:2745-2749`).
  4. `this.variables.resetFromSnapshot(...)` with the snapshot's variables
     and the configuration the constructor gives a new store
     (`checksumConfig`, `positionConfig`, `generateId`), not the snapshot's
     own `config`. (Corrected during implement: the snapshot's own config
     lacks `generateId` after JSON, so the restored `snapshot()` differed
     from the one `fromSnapshot` builds.)
  5. `this.expressionIndex.clear()`.
  6. `this.premises = new Map()`; per `premiseSnap` in order,
     `reused.get(id)?.resetFromSnapshot(premiseSnap, this.argument,
     this.variables, this.expressionIndex)` or `PremiseEngine.fromSnapshot(...)`
     with the same arguments; set it in the map.
  7. Keep `AE:2762-2774`.
- `withValidation`: `const livePremises = new Map(this.premises)` beside
  `snap`, passed to both `rollbackInternal` calls.
- `rollback`: `livePremises` beside `preRollbackSnap`, passed only to the
  corrective call.
- Rewrite the comments the spec lists (`AE:255-257`, `AE:3363-3368`,
  `PE:1608-1617`).

**Done when** every step 4 test passes, `pnpm run test` and
`pnpm run typecheck` pass, no existing test edited. Commit steps 4-5:
"Restore premise engines, the variable store and the expression index in
place on rollback".

## Step 6: undo failed edits completely, and notify only when needed

**Changes** `test/core/rollback.test.ts`, `src/lib/core/argument-engine.ts`.

- Failing tests first, `describe("ArgumentEngine failed edits", …)`:
  - "a nested failure undoes the outer edit" (criterion 11).
  - "a refused edit that changed nothing notifies no one", (a) and (b) of
    criterion 12; each reads `getSnapshot()` first and asserts `toBe` after.
  - "a failed edit subscribers heard about notifies again" (criterion 13).
  - Extend step 4's test 8 with the notification part of criterion 10 (no
    call; `getSnapshot()` `toBe` the earlier object).
  Run and record: 11, 12(a) and 10's notification part fail; 12(b) and 13
  pass already.
- Fix:
  - Private `deliveries = 0`, incremented in `notifySubscribers`
    (`AE:436-444`) just before the listener loop (the end of a hold reaches
    that loop through the same method, so it is counted once).
  - Private type `TObservableState` (fields `cachedReactiveSnapshot`,
    `reactiveDirty` with its own copy of `premiseIds`, `deliveries`,
    `notificationOwed`), with private `captureObservableState()` and
    `restoreObservableState(saved)`.
  - `rollbackInternal` options gain `observed?: TObservableState`. With it,
    step 7 of the restore changes: after `markDirty()` (which keeps
    `revision` rising), restore `cachedReactiveSnapshot` and `reactiveDirty`
    from `observed` instead of setting everything dirty; then, when
    `this.deliveries === observed.deliveries`, set
    `notificationOwed = observed.notificationOwed` and do not notify;
    otherwise call `notifySubscribers()`. Without it, behaviour is step 5's.
  - `withValidation` (`AE:543-567`): capture `observed` after `snap` and
    `livePremises`; run `fn` in an inner `try` whose `catch` calls
    `rollbackInternal(snap, { livePremises, observed })` for every error and
    rethrows; then the check, outside that `try`, rolling back with the same
    options and throwing `InvariantViolationError` on failure; the outer
    `finally` still calls `restorePremiseValidation()`.
  - `rollback` (`AE:2730-2740`): body inside `holdNotifications`; capture
    `observed` with `livePremises` before the first restore; pass both to the
    corrective restore.
- Run the whole suite. Any existing test asserting a notification or a new
  `getSnapshot()` object after a refused edit that changed nothing is updated
  to the new behaviour and listed in the implement round (criterion 17).

**Done when** the new tests and `pnpm run test` pass. Commit: "Undo a failed
edit completely and notify only when subscribers saw it".

## Step 7: detach on removePremise

**Changes** `test/core/rollback.test.ts`, `src/lib/core/argument-engine.ts`.

- Tests first:
  - "a premise removed with removePremise refuses edits" (criterion 6):
    hold `p2`, `removePremise("p2")`, then `countCalls`;
    `held.detached` is `true`; `held.addExpression(makeVarExpr("x1", "v1", {
    premiseId: "p2" }))` throws with `detached property is true`;
    `engine.hasExpression("x1")` is false; `engine.snapshot()` `toEqual` the
    one taken right after the removal; no calls; `held.toPremiseData()` and
    `held.getExpressions()` equal their pre-removal values.
  - "a failed removePremise restores the same object" (criterion 8), with
    `TestEngine` and `failNextCheck`.
  Run against step 6's code and record: the first fails; the second passes
  (nothing detaches yet) and guards this step.
- In `removePremise`, call `pm.detach()` right after
  `this.premises.delete(premiseId)` (`AE:1172`). Confirm by reading that
  nothing later in `removePremise`, or in `rebaseResponse` (`AE:1745-1751`),
  edits `pm` afterwards.

**Done when** both tests and `pnpm run test` pass. Commit: "Detach a premise
engine when its premise is removed".

## Step 8: full check

`pnpm run check` passes; `git diff 5099eca6 -- docs/api-surface.txt` shows
only the two `detached` lines (the accessor and the interface property). Formatting fixes from
`pnpm run prettify` go in the commit they belong to.

## Documentation Sync

Run with the `documentation-sync` skill after step 8, as one commit:
"Document the detached property, in-place rollback and complete undo of
failed edits". Every entry from `tcw work docs`, with its decision:

- `docs/api-reference.md` [Public-API] — **fires** (new public property,
  changed behaviour). Add a `detached` entry in the `PremiseEngine` section.
  `rollback(snapshot)` (`:564-566`): premise objects stay the engine's
  objects; one whose premise the snapshot lacks is detached; a rejected
  rollback notifies no one; the accepted limit (snapshot, `removePremise`,
  `rollback` brings the premise back as a new object). `removePremise`
  (`:92-94`): the removed premise's object is detached. `validateInvariants`
  paragraph (`:560`): a failed edit is undone completely, nested edits
  included, and notifies only if subscribers heard of it. `getPremise`
  (`:98`): fix the return type name `PremiseManager` to `PremiseEngine`.
- `README.md#invalid-constructions` [Validation-Rules] — **fires** (a new
  thrown error, a cascade behaviour). Note on the `removePremise(id)` cascade
  row (`README.md:985`) that the removed premise's object is detached, and a
  row for "editing a premise object whose premise was removed" in the
  thrown-errors table.
- `README.md` [Public-CLI-API] — does not fire: no CLI or concept change.
- `AGENTS.md` [Routing] — **fires** (maintainer confirmed): one entry in
  "Invariants easy to violate": a rollback restores in place, never
  replacing the variable store, the expression index or a live premise
  object, and after a failed edit puts back the pre-edit reactive caches,
  which is sound only because the restore is exact; a premise leaving the
  argument is detached; route to `rollback` in `docs/api-reference.md`.
- `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`,
  `skills/proposit-core/docs/cli.md` [Public-CLI-API] — do not fire.
- `src/lib/core/interfaces/argument-engine.interfaces.ts`
  [Public-Engine-API] — **fires**: `rollback` JSDoc (`:989-997`) and
  `removePremise` JSDoc (`:232-256`).
- `src/lib/core/interfaces/premise-engine.interfaces.ts`
  [Public-Engine-API] — **fires**: `detached` (added in step 2), and one
  sentence on `TExpressionMutations` and on `setExtras` / `updateExtras`: on a
  detached premise every edit throws.
- `shared.interfaces.ts`, `library.interfaces.ts`, `proposit-core.ts`,
  `argument-library.ts`, `fork-library.ts`, `fork-namespace.ts` — do not
  fire.
- `examples/arguments/*.yaml` [Argument-Schema] — does not fire.
- `skills/proposit-core/SKILL.md` [Public-API] — **fires**: add to its
  common mistakes that a removed premise's object is detached (check
  `detached` before editing a premise object kept across edits).
- `skills/proposit-core/docs/*.md` [Public-Engine-API] — **fires**:
  `persistence.md:28` (premise objects stay valid; the new-object limit) and
  `building-arguments.md:171` (removed premise's object is detached).
- `docs/release-notes/upcoming.md` [Public-API] — **fires**: new
  `PremiseEngine.detached`; held premise objects survive failed edits and
  `rollback`; failed edits are undone completely; refused edits that changed
  nothing no longer notify; editing a removed premise's object now throws.
- `docs/changelogs/upcoming.md` [Any-Code-Change] — **fires**: Added
  (`detached`), Fixed (in-place rollback, complete undo, premise checksum
  after a failed premise edit, notifications), Changed (internal resets;
  `fromSnapshot` shares them).

## Verification

Done by reading and recorded in the implement round:

1. **No argument rollback during a premise's own edit.** `grep -n
   "withValidation\|rollback\|removePremise\|createPremise"
   src/lib/grammar/*.ts` shows assistive normalization edits premises only
   through `PremiseEngine` methods. If it now reaches
   `ArgumentEngine.withValidation`, stop and report.
2. **No other holder of the shared objects.** `grep -rn
   "expressionIndex\|new VariableManager\|VariableManager.fromSnapshot"
   src/lib` shows only the engine, premise engines and per-call contexts.
3. **Every listener call goes through `notifySubscribers`**, so the
   `deliveries` count is complete: `grep -n "listener"
   src/lib/core/argument-engine.ts`.
4. **The QA plan** (the newest `QA plan` comment on the item) is run as a
   script against `pnpm run build` output.
5. **The stage report raises** the remaining non-goal: a premise edit whose
   normalization changed other premises is restored only on the edited
   premise.
