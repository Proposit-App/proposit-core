---
verdict: accepted
judges: 2
---

Reviewed by a separate read-only agent that did not write the code, at commit `d1d013c9` (fix in `74c91e7d`). It ran `pnpm run check` (exit 0; Test Files 153 passed, 5 skipped; Tests 3485 passed, 15 skipped; build, typedoc and the API-surface check passed) and `bash scripts/smoke-test.sh` ("SMOKE TEST PASSED"). HEAD and `git status` were unchanged before and after. R = `test/core/rollback.test.ts`, S = `test/core/snapshots.test.ts`.

## The review round 1 defect

`ArgumentEngine.rollback` (`src/lib/core/argument-engine.ts:2805-2810`) now runs the corrective restore for any error the first restore throws, and rethrows that error. A throwaway probe threw at six points inside `rollbackInternal`: after the detach loop, partway through the variable store, partway through a reused premise after another was reset, while building a new premise, a premise snapshot with no expression list (a real `TypeError` from loading), and a dangling parent that fails the final check. In every case `snapshot()` equalled the state before the call, `getSnapshot()` returned the identical object, every held premise was `getPremise`'s again with `detached` false (including one the bad snapshot had detached), the expression index and variable store were intact, `validateInvariants().ok` held, no subscriber was called, and edits through held premises reached the engine. Where the probe threw a known error object, the rethrown error was that same object. With the fix reverted in a throwaway copy, the five load-failure cases and R "a rollback whose snapshot fails to load leaves the engine as it was" fail.

The corrective restore loads a snapshot the engine produced moments earlier and overwrites every partial write from scratch; the reviewer found no input that makes it throw, and if it did, the result would be no worse than before this change.

## Acceptance criteria

1. Failed edit, held derivation premise — **met** (R, suite green).
2. `rollback(snapshot)`, held premise — **met** (R).
3. Shared objects survive — **met** (R).
4. Equal to a fresh engine — **met** (R, cases a-f).
5. Removed by rollback — **met** (R).
6. Removed by `removePremise` — **met** (R; every edit method covered in S "a detached premise refuses every edit").
7. `detached` false for live and standalone objects — **met** (R, S).
8. Failed edit undoes detachment — **met** (R).
9. Removed and re-created inside one failed edit — **met** (R).
10. Rejected `rollback` keeps every object and notifies no one — **met**, now also when the snapshot fails to load (R new test, plus the probe above).
11. Nested failure undoes the outer edit — **met** (R).
12. A refused edit that changed nothing notifies no one — **met** (R).
13. A failed edit subscribers heard about notifies again — **met** (R).
14. Successful rollback notifies once — **met** (R).
15. Failed premise edit — **met** (R).
16. Nested premise failure — **met** (R).
17. Existing tests pass — **met** (`pnpm run check` exit 0). This round's only other test change removes an unused "stale" index entry from S, which review round 1 asked for.
18. API surface — **met** as recorded in round 1; the API-surface check passed with no change this round.
19. Documentation — **met**. `docs/api-reference.md` covers a rollback whose snapshot fails to load and the notify-once-per-undo rule for nested failures; the changelog and release notes say the same. No private repository names or planning labels.

`capabilities.yaml` declares no capability or taxonomy changes, which matches the spec and the code.

## Findings

Belongs to this change: none blocking. One low, optional point — the new R test asserted only `toThrow()` — was taken after the review: the test now matches the variable store's own "Variable symbol … already exists" message (test-only change, committed with this round).

Needs a separate change: none new. The clean-up of other premises after a failed premise edit already has its own item.
