---
verdict: rejected
judges: 2
---

# Review round 2

A separate agent that did not write the code reviewed it, read-only, at `222e338f`. The main session then checked each defect against the code.

## Checks

`pnpm run check` exited 0 (3515 tests passed, 15 skipped). `bash scripts/smoke-test.sh` exited 0. The tree was clean afterwards.

The reviewer also ran random edits with subscribers that edit and throw. About 22,400 failed outermost edits all restored the exact state, reactive snapshot, premise objects and expression index. Copies were released when the edit ended, and 3,000 edits took 90 ms, against 87 ms before.

## Acceptance criteria

1 to 10 and 12: met (criterion 10 for the changes it lists). 11: **not met**, see defect 1. `capabilities.yaml` lists no records, so there is none to compare.

## Why it is rejected

1. **A subscriber's failed edit is not undone when the same premise was already changed successfully during that notification.** `p1` is `NOT(NOT(V))`. A subscriber told about an edit to `p1` edits `p1` successfully, then makes a second edit to it that fails with S-10 and catches the error. `p1` is left changed, and the outer changeset lists nothing removed. `notifySubscribers` gives all listeners one map of undos, so after the first edit `coversPremise` answers true and the second runs with no copy, no undo and no final check. The code before this item did the same, but the spec (goal 6, criterion 11) and the release notes say it is fixed.
2. **`ensureClaimBoundVariable` and `patchExpressionAppFields` do not run inside `undoingOnError`.** Their changes survive a failed outer edit, and their own when a subscriber throws. `patchExpressionAppFields` also changes the expression object in place, and the kept copies share that object, so the change survives even a whole-argument undo. The behaviour is older than this item, but the documents now say otherwise (`AGENTS.md`, `docs/api-reference.md`, the `TExpressionMutations` comment and the changelog).
3. **A refused `setExtras` can notify subscribers who heard nothing.** Its undo always notifies, and `getSnapshot()` then returns a new object. New in this item, and minor.
4. **The documents leave out one exception.** A `rollback` that fails because a subscriber threw is not undone. The behaviour is older than this item and stays; `docs/api-reference.md` should say so.

All four are unlikely in ordinary use.
