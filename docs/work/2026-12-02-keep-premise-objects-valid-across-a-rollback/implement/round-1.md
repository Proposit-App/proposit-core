# Implement round 1

Branch `fix/rollback-in-place`, starting from `9411f26e`. Answers no
rejection (this is the first round).

## What was done, step by step

1. **Reset methods** (`c59b5b8e`). `@internal`
   `VariableManager.resetFromSnapshot` and `PremiseEngine.resetFromSnapshot`;
   both `fromSnapshot` methods now build through them. The premise reset
   clears the checksum caches. Tests in `test/core/snapshots.test.ts`
   ("VariableManager — resetting in place from a snapshot", "PremiseEngine —
   resetting in place from a snapshot"). These are new internal methods, so
   no test could fail before them; each was mutation-checked instead:
   removing the four checksum-cache lines from the premise reset turned the
   premise test red (only after the test was changed to read checksums
   before calling `snapshot()`, which flushes them — see below).
2. **Detaching and `detached`** (`17f9d9fa`). Public read-only
   `PremiseEngine.detached`, declared on `TPremiseIdentity`; `@internal`
   `detach()`; private `assertAttached()` first in `withValidation` and in
   `loadExpressions`. Tests: "PremiseEngine — detached" in
   `test/core/snapshots.test.ts` (standalone premise not detached; every one
   of the 15 edit methods refuses; reads keep working). New feature, so
   mutation-checked: removing the guard, and separately removing the
   variable copy in `detach()`, each turned the tests red.
3. **Premise-level complete undo** (`380fb585`). `PremiseEngine.withValidation`
   undoes on every error; `restoreFromPremiseSnapshot` calls `markDirty()`;
   `onMutate` calls go through a counting `announceMutation()`, and a failed
   edit that had announced announces again after restoring.
   Failed first, on `17f9d9fa`:
    - "a rejected premise edit restores checksums and tells subscribers" —
      `expected 'da315e5f' to be '142b6623'` (the premise's
      `combinedChecksum` was still the refused state's).
    - "an error from a nested step undoes the premise edit" —
      `expected [ { id: 'x1', … } ] to deeply equal []` (expression kept).
4. **Rollback in place, tests** and 5. **implementation** (`7eb5a233`).
   `rollbackInternal` resets the variable store, the expression index and
   each surviving premise engine; detaches the rest before the shared store
   changes; `withValidation` and `rollback` pass the premise engines live
   when they began (`livePremises`). Stale comments at the normalization
   re-entrance guard, `asClaimVariableContext` and
   `PremiseEngine.asReadContext` rewritten. Failed first, on `380fb585`
   (7 failed, 9 passed of 16):
    - "a failed edit leaves a held derivation premise showing the restored
      claim" — `expected 'c2' to be 'c1'`.
    - "rollback restores a held premise in place" — `getPremise("p1")` was
      not the held object.
    - "a held premise reads the restored variables" — `expected [ …(2) ] to
      include 'v1'`.
    - "for a custom configuration through JSON, onto a default engine" —
      `snapshot().variables.config` lacked `generateId` (see below).
    - "a premise the rollback removes is detached" — `expected false to be
      true`.
    - "a failed edit that re-created a premise keeps the original object" and
      "a rejected rollback keeps every held premise" — not the held object.
    - Passed on first run: the five other equality scenarios, "live and
      restored premises are not detached", "rollback notifies once, after the
      engine is restored". Mutation-checked: skipping the reset of kept
      premises turned 9 tests red, including four equality scenarios;
      ignoring `livePremises` in `withValidation` turned the two
      re-creation/removal tests red; notifying at the start of the restore
      turned "rollback notifies once" red.
6. **Complete undo and notifications at the argument level** (`d1bd8831`).
   `withValidation` undoes on every error; a `deliveries` counter in
   `notifySubscribers`; `TObservableState` captured when an edit begins and
   put back by the restore, notifying only if a delivery happened during the
   edit; `rollback` runs inside `holdNotifications`. Failed first, on
   `7eb5a233`:
    - "a nested failure undoes the outer edit" — `hasPremise("p9")`:
      `expected true to be false`.
    - "a refused edit that changed nothing notifies no one › when the edit
      throws a plain error" — `expected 1 to be +0` calls.
    - "a rejected rollback notifies no one" — `expected 2 to be +0` calls.
    - Passed on first run: "… when the edit throws an
      InvariantViolationError" and "a failed edit subscribers heard about
      notifies again". Mutation-checked: forcing the "notify" branch turned
      the three no-notification tests red (the InvariantViolationError one
      included); forcing the "stay silent" branch turned "notifies again"
      red.
7. **Detach in `removePremise`** (`ccef20b9`). Failed first, on `d1bd8831`:
   "a premise removed with removePremise refuses edits" — `held.detached`:
   `expected false to be true` (the probe on `5099eca6` had shown the edit
   succeeding and `engine.hasExpression("x1")` true). "a failed removePremise
   restores the same object" passed on first run; ignoring `livePremises`
   turns it red (above).
8. **Full check.** `pnpm run check` exit 0; `bash scripts/smoke-test.sh`
   exit 0 ("SMOKE TEST PASSED"). `git diff 5099eca6 -- docs/api-surface.txt`
   adds exactly `Accessor lib.PremiseEngine.detached (get)` and
   `Property lib.TPremiseIdentity.detached`.

**Documentation** (`7a2d25b1`), every entry from `tcw work docs`:
`docs/api-reference.md` (`detached` entry; `rollback`; `removePremise`; the
failed-mutation paragraph under `validateInvariants`; four headings naming
`PremiseManager`, not one), `README.md#invalid-constructions` (a thrown-error
row, the `removePremise` cascade row, a sentence on undo), `AGENTS.md` (the
invariant), both interface JSDoc files, `skills/proposit-core/SKILL.md`,
`skills/proposit-core/docs/persistence.md` and `building-arguments.md`,
`docs/release-notes/upcoming.md` and `docs/changelogs/upcoming.md`. Not
fired: `README.md` [Public-CLI-API], `CLI_EXAMPLES.md`,
`scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md`,
`shared.interfaces.ts`, `library.interfaces.ts`, `proposit-core.ts`,
`argument-library.ts`, `fork-library.ts`, `fork-namespace.ts`,
`examples/arguments/*.yaml`.

## Test result

Run just now on `de28af1d`:

```
pnpm exec vitest run
 Test Files  153 passed | 5 skipped (158)
      Tests  3484 passed | 15 skipped (3499)

pnpm exec vitest run test/core/rollback.test.ts test/core/snapshots.test.ts
 Test Files  2 passed (2)
      Tests  59 passed (59)
```

## What the plan or spec got wrong

- The API surface gains two lines, not one: the interface property
  `TPremiseIdentity.detached` is listed as well as the accessor. Plan step 2
  and step 8 corrected.
- Plan step 5 reset the variable store with the snapshot's own `config`.
  After a JSON round trip that config has no `generateId`, while
  `fromSnapshot` gives the store the engine's options, so the restored
  `snapshot()` did not equal the fresh one. The reset now passes the
  configuration the constructor uses. Plan step 5 corrected.
- The step 1 checksum test, as planned, could not fail: `snapshot()` flushes
  checksums, so asserting after it hid stale caches. It now reads checksums
  before `snapshot()`.
- The plan named one `PremiseManager` heading in `docs/api-reference.md`;
  there were four. Two docs (`README.md`'s cascade table and
  `building-arguments.md`) also said removing the conclusion leaves none,
  when the lowest-id remaining premise becomes it; corrected in the same
  commit.

## Records changed

- `capabilities.yaml`: unchanged (empty: no user-facing capability).
- `spec/spec.md`: the non-goal for the cross-premise clean-up gap now names
  `proposit-core.work/2026-12-02-restore-other-premises-when-a-premise-edit-s-clean-up-fails`
  (`de28af1d`).
- `plan/plan.md`: the two corrections above.
