---
verdict: rejected
judges: 1
---

# Review round 1

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report. The reviewer recommended `accepted`. The coordinator records `rejected` for one small gap the reviewer classed as a separate change; the decision is explained below. The worktree's `git status` was clean afterwards.

## Checks run

- `pnpm run check` exited 0: "Test Files 149 passed | 5 skipped (154)", "Tests 3335 passed | 15 skipped (3350)". The API-surface check passed, and `docs/api-surface.txt` has no diff since `59019808`.
- Fail-before: the reviewer ran the new test file against the source at `59019808` in a scratch copy. Result: "Tests 3 failed | 2 passed (5)".
  - The edited-response test was called 6 times, not 11.
  - The same-response collision test got `asserted`, not `follows`.
  - The cross-response collision test threw `Premise "z.p2" is not a link.`

## Acceptance criteria

1. **A response edited many times against one snapshot holds one entry: met** (`test/core/response-check-cache.test.ts:106-130`).
2. **Two responses with colliding checksums get their own analyses: met** (`:178-215`).
3. **An unchanged response reuses its analysis: met** (`:93-104`).
4. **The checks pass and the public API is unchanged: met.**

## What else the reviewer checked

- **Callers.** The only path that builds the cache input is `asResponseCheckInput`, and it always passes the engine itself. `TResponseCheckInput` is internal.
- **Growth.** There is at most one entry per engine per snapshot the caller keeps alive. Both levels are WeakMaps, so nothing is kept alive by the cache.
- **Mocks.** They wrap the real functions, so the real analysis runs.
- **Wording.** No planning language, and no other repository named.
- **Records.** `capabilities.yaml` declares nothing, which is correct for an internal cache.

## Defect taken into this change

`ArgumentEngine.patchExpressionAppFields` (`src/lib/core/argument-engine.ts:1914`) changes an expression in a premise, but never calls the argument's own `markDirty()`.

- **Why it matters for the cache.** The fix's revision counter therefore does not move. Its `fields` are an unfiltered `Partial<TExpr>`, so the call can change `operator`, `variableId` or `parentId`.
- **Failure scenario.** Under a `checksumConfig` that leaves such a field out of the hash, `checkLink` against the same snapshot then serves a stale analysis, with no collision needed. With the default checksum settings, the checksum catches it.
- **Why it matters beyond the cache.** It also skips clearing the argument's cached checksums, which `markDirty()` does.
- **Why it belongs here.** The reviewer classed this as a separate change, since it is not a regression. The coordinator is taking it in, under the rule to fix what is found in the work that found it. The fix is one call, on the exact path this change relies on.

**What implement must do:**
- Call `this.markDirty()` in `patchExpressionAppFields` after the patch.
- Write the failing test first: a response engine with a `checksumConfig` whose `expressionFields` leave out `operator`; `patchExpressionAppFields` changes an operator; `checkLink` must reflect it.
- Add a changelog line.

**Left alone:** `PremiseEngine.loadExpressions`. It is a restore path called on a premise, and it cannot reach its argument without new plumbing. Whether it should notify its owning argument is a behaviour question for the maintainer, so it is recorded as an open question rather than changed here.

## Autonomous decisions

- **Is the `patchExpressionAppFields` gap part of this change or a separate one?** The reviewer said separate and non-blocking. The coordinator chose this change, because the fix is one line on a path the new cache key depends on.
- **Should `loadExpressions` notify its argument?** Deferred. It is blocked on a maintainer decision about whether a restore path should notify the argument and its subscribers.
