---
verdict: rejected
judges: 1
---

# Review round 1

A separate agent that did not write the code reviewed it, read-only. The main session then reproduced defects 1 and 2 with a temporary test before recording this verdict.

Reviewed: `2cdb32b9` and `dcf80223` (this item), and `6e4eac7a` and `d931c6a9` (the two earlier refinements).

## Checks

`pnpm run check` exited 0 (3505 tests passed, 15 skipped). `bash scripts/smoke-test.sh` exited 0. The tree was clean afterwards.

## Acceptance criteria

All ten are met. The tests are in `test/core/rollback.test.ts`.

- 1 to 7: met (lines 708, 718, 749, 777, 822, 831 and 846). Each test fails on the code before this item and passes now.
- 8 and 9: met (lines 942 and 962). Both tests pass before and after, as the spec says.
- 10: met, by the checks above.

`capabilities.yaml` lists no records, so there is none to compare.

## Why it is rejected

1. **A restore can create a circular binding, and the argument then refuses later edits.** This is a regression. In permissive behavior, variable `b` is bound to premise `p0`, `p3` is just `b`, and `p4` is empty. During `getPremise("p4").updateExtras(...)` a subscriber removes `p3`'s expression, rebinds `b` to `p3`, then throws. `p3` is restored to `b` while `b` stays bound to `p3`. `validateInvariants()` reports `ARG_CIRCULARITY_DETECTED`, and the next `addVariable` throws. Before this item, `p3` stayed empty and `addVariable` worked. `undo` in `PremiseEngine.withValidation` checks only that the old state's variables exist. The edited premise itself has the same problem when a subscriber removes a variable and binds a new one with the same id; that was so before this item, and one check should cover both.
2. **A failed nested edit leaves the outer edit's premise changed.** The outer edit is on `p1`, which is `NOT(NOT(V))`. A subscriber edits `p3` during it, which fails with S-10, and catches the error. `p1` is already reduced to `V`. The outer edit then succeeds with a changeset that lists nothing removed, so a caller that saves changesets keeps two expressions the engine no longer has. `withValidation` returns early when a premise is already being edited, so nothing is kept to undo the nested edit's change to it. The behavior is older than this item, but the spec covers nested edits.
3. **The documents miss a behavior change.** When a subscriber successfully edits another premise during an edit that then fails, that edit is now undone too. Only the spec's Risks section says so. `docs/api-reference.md` (under `validateInvariants()`) mentions only premises that normalization changed, and the release notes do not mention it.
4. **Two comments promise too much.** `TExpressionMutations` says a failed edit is "undone completely", and both `normalize` comments say "every premise is left as it was". Neither mentions the exception for removed variables.

## The recorded limit

When a subscriber only removes a variable, the argument stays valid, as the spec says: about 6,100 random failed edits produced no invariant violation. Removing a variable and reusing its id is not safe (point 1).

## The two earlier refinements

No defect in either.
