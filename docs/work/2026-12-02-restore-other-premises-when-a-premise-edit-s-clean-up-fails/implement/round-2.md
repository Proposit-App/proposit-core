# Implementation, second round

Answers the rejection in `review/round-1.md`, all four points.

## What changed, by point

1. **A restore could leave the argument less valid.** A failed premise edit now takes back everything that changed in the argument while it ran, so the result is exactly the state before the edit. There is no check of whether the old state is still allowed, because it always is. An edit to the argument already copies the whole argument before it runs; that copy is kept until the surrounding edit ends instead of being dropped. This covers variables, bindings, premises, the conclusion, extras and `rollback`, and the edited premise as well as the others. The special cases for removed variables and removed premises are gone.
2. **A failed nested edit left the outer edit's premise changed.** An edit a subscriber makes now has undos of its own, also for a premise that is being edited. What the failed edit had added to the changes normalization was collecting is dropped too, so the outer changeset matches the engine.
3. **Documents.** `docs/api-reference.md`, the release notes and the changelog say that a subscriber's changes are undone with the edit.
4. **Comments.** With point 1 fixed, "undone completely" is true. The comments now also name subscribers' changes.

The code is `ArgumentEngine.undoingOnError` and `PremiseEngine.withValidation`.

## Also fixed

`ArgumentEngine.setExtras` kept its change when a subscriber threw, unlike every other edit. It is now undone.

## Tests

In `test/core/rollback.test.ts`. The 13 new tests for points 1 and 2, and the one for `setExtras`, failed before the code they cover and pass now. They replace four tests that expected a subscriber's removal of a premise or variable to survive a failed edit. Five deliberately wrong versions of the code each made tests fail.

A temporary random test, not committed, ran 6,000 arguments whose subscribers made nested edits, some failing and some caught. All of about 26,000 failed edits restored the exact earlier state, and all 2,458 changesets compared matched the engine.

`pnpm run check` passes: 3515 tests passed, 15 skipped. `bash scripts/smoke-test.sh` passes.

## What the spec and plan got wrong

Both are corrected.

- The spec listed undoing a subscriber's changes to variables and premises as a non-goal. That was the cause of point 1.
- The first round said undoing them would take a copy of the variables on every premise edit. It does not: the copy already exists.
- One copy is new: a premise being edited is copied again when an edit made by a subscriber changes it.

## For the maintainer

A subscriber's change to the argument no longer survives when the edit it was told about fails. Example: a subscriber hears about an edit to `p4`, calls `removeVariable("v")` and saves that removal, and the edit to `p4` then fails. The engine has `v` again, and the saved copy does not.

Not undone: a change of `behavior`, and expressions loaded with `PremiseEngine.loadExpressions`, which skips all checks.

## Records changed

None: `capabilities.yaml` declares no capability or taxonomy change.
