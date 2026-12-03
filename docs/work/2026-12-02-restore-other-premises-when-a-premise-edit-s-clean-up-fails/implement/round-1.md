# Implementation: restore other premises when a premise edit's normalization fails

Branch `fix/premise-edit-clean-up`. This is the first round; it answers no rejection.

## What to review

1. **The restore** (`2cdb32b9` and the commit that adds this round). A failed edit through a premise object, and a failed `engine.normalize()`, leave every premise as it was. `ArgumentEngine.undoingPremisesOnError` does it; `PremiseEngine.withValidation` hands it each edit and how to undo that edit.
2. **`6e4eac7a`**, made earlier on this branch: an edit to a detached premise throws the new exported `DetachedPremiseError`, which carries `premiseId`. Tests: `test/core/snapshots.test.ts`, "PremiseEngine — detached".
3. **`d931c6a9`**, made earlier on this branch: restored variables report the snapshot's own `generateId`, or none, in both `rollback` and `fromSnapshot`. Test: `test/core/rollback.test.ts`, "reporting no id generator for a snapshot without one".

Items 2 and 3 refine the in-place rollback and are not in this item's spec. This round did not change them.

## Step by step

- **Step 1.** The tests are in `test/core/rollback.test.ts`, "a failed premise edit restores the other premises". On the unchanged code, those for criteria 1-4, 6 and 7 failed because other premises stayed changed. Those for criteria 8 and 9 passed, as expected; each then failed against a deliberately wrong implementation (copying every premise; undoing a successful edit).
- **Step 2.** Built as the corrected plan describes.
- **Step 3.** The test for criterion 5 failed with step 2 in place and passed once `normalize` was wrapped.
- **Documentation.** `docs/api-reference.md`, the JSDoc of `TExpressionMutations` and `normalize`, the release notes and the changelog. No other entry's trigger fires. `docs/api-surface.txt` did not change in this round.

These deliberately wrong versions also made tests fail: one set of copies for the outermost edit only; keeping the last copy instead of the first; restoring without holding notifications; restoring a removed premise; restoring a premise that uses a removed variable.

## Test result

`pnpm run check` passes: 3505 tests passed, 15 skipped; 153 test files passed, 5 skipped. `bash scripts/smoke-test.sh` passes.

## What the spec and plan got wrong

All are corrected in both documents.

- **One set of copies was not enough.** A subscriber can make an edit during another edit and catch its failure. With one set for the outermost edit, that failed edit left other premises changed. Each edit now keeps its own copies and hands them on when it succeeds.
- **The edited premise was to notify before the others were restored.** Subscribers would have seen a partly restored argument. There is now one notification, after everything is back.
- **A final check that throws** left the edited premise changed. It is now undone.
- **A subscriber removing a variable during an edit that fails.** As designed, the restore brought back expressions using the removed variable, in arguments that were valid before this change. Such a premise is now left as it is. This also repairs the same fault in the edited premise, which existed before.

## Known limit

In that last case the failed edit is not fully undone: premises that used the removed variable keep what the edit and normalization had done to them. Undoing it fully would take a copy of the argument's variables on every premise edit.

## Records changed

None: `capabilities.yaml` declares no capability or taxonomy change.
