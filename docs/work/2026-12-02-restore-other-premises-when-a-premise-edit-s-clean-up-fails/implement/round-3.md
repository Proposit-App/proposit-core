# Implementation, third round

Answers the rejection in `review/round-2.md`, all four points.

## What changed, by point

1. **A subscriber's failed edit after a successful one to the same premise.** It is now undone on its own. The undos of listeners' edits no longer count as covering a premise (`coversPremise` and `listenerUndos` in `argument-engine.ts`). This holds whoever made the first change: the same subscriber, another one, normalization after an edit to a different premise, or a `normalize()` call. Each has a test.
2. **`ensureClaimBoundVariable` and `patchExpressionAppFields`** run inside `undoingOnError`. Neither copies a premise: the first removes the variable it made, the second puts the previous expression object back. A patch now stores a patched copy of the expression, so snapshots and kept copies do not change with it.
3. **A refused `setExtras`** notifies only if subscribers had heard of the change, and `getSnapshot()` returns the same object.
4. **`rollback`**: `docs/api-reference.md` says that a rollback is not undone when a subscriber throws on being told of it. The behaviour is unchanged.

## Tests

16 new tests in `test/core/rollback.test.ts`. 15 failed before the code changed and pass now. The other one checks that a caller still reads the patched fields from the engine, and passed before too.

A temporary random test, not committed, ran 12,000 arguments whose subscribers made nested edits of every kind, some failing and some caught. All of about 211,000 failed edits restored the exact earlier state, and no reactive snapshot was stale. A shorter run of the same test on the code before this round found over 3,000 failed edits that were not restored. The test ignores one expression index entry, for an id it puts in two premises; that is its own work item.

`pnpm run check` passes: 3531 tests passed, 15 skipped. `bash scripts/smoke-test.sh` passes.

## What the spec and plan got wrong

Both left out the two methods in point 2 and the case in point 1. Both are corrected.

## For the maintainer

An expression object read with `getExpression` before a patch no longer shows the patched fields; read it again. Objects returned by an edit (`result` and `changes`) did not show them before either. The release notes say so.

## Records changed

None: `capabilities.yaml` declares no capability or taxonomy change.
