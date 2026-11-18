---
verdict: rejected
judges: 1
---

# Review round 1

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report and accepted both of its defects. The worktree's `git status` was clean before and after.

## Checks run

- `pnpm run check` exited 0: "Test Files 148 passed | 5 skipped (153)", "Tests 3336 passed | 15 skipped (3351)". The API-surface check passed.
- Fail-before: the reviewer restored `carry.ts` and `fingerprint.ts` from `59019808` in a scratch copy. The result was "Tests 3 failed | 141 passed". The carry root test failed on `notCarried("L")`, and both "moves into/out of the conclusion role" rebase tests got `unchanged`.

## Acceptance criteria

1. **An undercut at the root of a derivation-premise conclusion carries `rejected`, matching `evaluate`: met.** This was proven on the exact field the fix changes.
2. **An undercut below that root reports `derivationOperator`, and evaluation ignores it: met.**
3. **A reinforce at that root carries `accepted`: met.**
4. **Rebase notices a derivation premise gaining or losing the conclusion role: met.**
5. **Existing tests are unchanged: met.**
6. **`pnpm run check` passes: met.**

The reviewer compared `carry.ts:244-266` with `argument-evaluation.ts:302-337` and found no position where carrying and evaluation still disagree. `bindingPositionOf` is used only in memory, at `rebase.ts:83`. Nothing stored or checksummed changes.

## Defects (both belong to this change)

**A. Rebase now contradicts its published contract.**

`bindingPositionOf` (`src/lib/core/response/fingerprint.ts:298-309`) maps the root of a derivation premise that is the conclusion to `conclusionRoot`.

Take a conclusion root whose premise is a freeform premise in one version and a derivation premise in the next, with the same expression ids. Old code: `{status: "changed", reasons: ["position"]}`. New code: `{status: "unchanged"}`. The reviewer reproduced this by running both.

`docs/api-reference.md:1736` defines `position` as a change of position class (see `positionClassOf`), and `positionClassOf` differs here. The changelog does not mention the reversal. It is hard to reach, because premise type is fixed at creation, but it is still a silent reversal against the written contract.

**B. The `TBindingChangeReason` JSDoc is wrong.**

In `src/lib/types/response.ts`, around line 177, it still says "`position`: the bound expression's position class differs." That is now wrong in both directions: it fires where the class stays the same, and does not fire in defect A's case.

## What implement must do

1. Fix A in code. Give the root of a derivation premise that is the conclusion its own internal label in `bindingPositionOf`, distinct from both `conclusionRoot` and `inDerivation`. A change of premise type at the conclusion root then still reports `position`, and the new into/out-of tests still pass. Pin it with a test using the probe above (freeform conclusion root → derivation conclusion root, same ids, undercut on the root; expect `changed` / `["position"]`).
   - The reviewer leaned towards this over rewording the documentation, because it keeps the published wording true and changes no existing result. The coordinator agrees.
2. Update the `position` wording in both `docs/api-reference.md:1736` and the `TBindingChangeReason` JSDoc so they describe exactly when `position` fires. That includes a nested expression whose premise gains or loses the conclusion role, and a derivation-premise conclusion root.
