---
verdict: accepted
judges: 2
---

# Review round 2

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report. The worktree was clean at `346fa36b` before and after.

## Checks run

- `pnpm run check` exited 0:
  - "All matched files use Prettier code style!"
  - "Test Files 149 passed | 5 skipped (154)"
  - "Tests 3338 passed | 15 skipped (3353)"
  - the API-surface check passed, and `docs/api-surface.txt` has no diff since `59019808`.
- **Fail before the fix:** the three new tests, run against the source at `aee81edf`, gave "Tests 3 failed | 60 passed (63)":
  - the operator-patch `checkLink` test got `asserted`, expected `follows`;
  - the collection-checksum test got the same checksum before and after;
  - the subscriber test got 0 notifications, expected 1.
- **Each added line is needed:** removing any one of the four added lines fails at least one test:

  | Line removed | Result |
  |---|---|
  | `flushChecksums` | 1 failed |
  | `reactiveDirty.add` | 1 failed |
  | `notifySubscribers` | 1 failed |
  | `markDirty` | 2 failed |

## Round-1 defect: fixed

`patchExpressionAppFields` (`src/lib/core/argument-engine.ts:1927-1936`) now calls four things:
- `pm.flushChecksums()`;
- `markDirty()`;
- it records the premise as changed for the reactive snapshot;
- `notifySubscribers()`.

The last three are the same calls, in the same order, as the premise mutate callback (`:397-400`). The flush comes first, as in every premise path that fires that callback.

## The behaviour change

After a patch, subscribers are now notified and `getSnapshot()` is rebuilt for that premise. This is disclosed accurately in three places:
- `docs/release-notes/upcoming.md`;
- `docs/api-reference.md`;
- the interface JSDoc.

No caller inside the library uses the method in a loop or a batch, and there is no transaction API it could escape. The CLI makes one call and has no subscribers.

## Other checks

- **Fixture:** `test/core/response-fixtures.ts` gains an optional `checksumConfig`, which is backward compatible.
- **Wording:** no planning language, and no other repository named.
- **Records:** `capabilities.yaml` declares nothing, which is correct.

## Separate changes, not part of this item

**(a) The reactive snapshot keeps stale argument checksums after any premise mutation.** This was already present at `59019808`.
- **Cause:** `buildReactiveSnapshot` reuses `prev.argument` unless `reactiveDirty.argument` is set. Premise mutations set only `premiseIds` (`argument-engine.ts:398`, `:563-564`).
- **Confirmed by probe:** after an ordinary `addExpression`, the snapshot's `argument.combinedChecksum` stays at the old value while `getArgument()` returns the new one.
- **Why it is separate:** it is unrelated to the response-check cache. Fixing it gives `snapshot.argument` a new object on every expression edit, a reactive-snapshot behaviour change that needs its own disclosure.
- **Action:** filed as its own work item.

**(b) `patchExpressionAppFields` accepts structural fields** (`parentId`, `variableId`, `operator`). When given them, it skips:
- the expression index sync;
- the normalization follow-up;
- validation.

This is an open question for the maintainer: should it refuse those fields? `implement/round-2.md` records it.

## Autonomous decisions

- **The verdict:** the reviewer recommended accepted, and the coordinator agreed.
- **Defect (a):** the reviewer said separate, and that it could be taken in under the fix-what-you-find rule. The coordinator filed it separately. It is unrelated to this item's cache and carries a consumer-visible behaviour change of its own.
