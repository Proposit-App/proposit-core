# Plan: restore other premises when a premise edit's normalization fails

Implements `spec/spec.md` beside this folder. "Criterion N" is its acceptance
criterion N. `AE` is `src/lib/core/argument-engine.ts`, `PE` is
`src/lib/core/premise-engine.ts`; line numbers are at `d931c6a9`.

The maintainer answered the spec's decisions on 2026-12-03; every step and
criterion applies. No test title, comment or message may
mention the work item, its stages, or `docs/work`. A failing test is committed
with the step that makes it pass, so every commit leaves the tests green.

## Step 1: failing tests

In `test/core/rollback.test.ts`, add
`describe("a failed premise edit restores the other premises")` with criteria
1-4 and 6-9, using `ARG`, `aLib`, `makeVar`, `makeVarExpr` and `makeOpExpr` from
`test/core/fixtures.ts`. Build the arguments in permissive behavior. Load the
one for criterion 1 through `JSON.parse(JSON.stringify(engine.snapshot()))` and
`ArgumentEngine.fromSnapshot(json, lib, "ignore", generateId)`.

Done when criteria 1-4, 6 and 7 have been run (criterion 7 fails only if `p1` is
also compared with its state before the edit, so compare it) and the failures
are recorded for the implement round, and criteria 8 and 9 pass.

## Step 2: keep and restore the copies

Rewritten to match what was built; the spec's Design says why it changed.

`PE`:

1. Add a private field `editScope` with two functions, `run(undo, edit)` and
   `coversPremise()`, and an `@internal` `setEditScope` beside `setOnMutate`.
   Clear the field in `detach` (`PE:198`).
2. In `withValidation` (`PE:326`), move the edit and its check into a local
   `edit` function that throws on failure and undoes nothing. Pass it and `undo`
   to `editScope.run`; with none set, run `edit` and call `undo` if it throws.
3. Run an edit directly, without a copy, only when this premise is already being
   edited and `coversPremise()` is true.

`AE`:

1. Add a private field `undos`, an ordered map from what changed to how to undo
   it, and a private method `undoingOnError(edit, undos)`. It sets the field
   while `edit` runs. On failure it calls every undo, latest first, with
   notifications held, and rethrows. On success it adds them to the enclosing
   map, if there is one, except keys that map already has and anything after a
   whole-argument undo.
2. In `wirePremiseEngine` (`AE:424`), set the edit scope to call it.
3. Run `withValidation`, `rollback`, `setExtras`, `ensureClaimBoundVariable`
   and `patchExpressionAppFields` through it.
4. In `notifySubscribers`, give the listeners a map of their own, which never
   covers a premise.

Done when criteria 1-4, 6-9, 10 and 11 pass, with every other test.

## Step 3: `engine.normalize()`

Add criterion 5's test and watch it fail. In `normalize` (`AE:2351`), call
`this.undoingOnError(() => normalizeArgument(this, tier))`. Done when it
passes.

## Documentation Sync

- `docs/api-reference.md`: in the paragraph on failed mutations (line 564), say
  what a failed edit on a `PremiseEngine` puts back, subscribers' changes
  included.
- `src/lib/core/interfaces/premise-engine.interfaces.ts`: the `TExpressionMutations`
  comment says a failed mutation leaves "the premise" as it was; say "the
  argument", and that this includes subscribers' changes.
- `AE` JSDoc of `normalize`: a failed call leaves the argument as it was.
- `docs/release-notes/upcoming.md`: entries under "Fixed".
- `docs/changelogs/upcoming.md`: entries under "Fixed".
- `AGENTS.md`: every path that changes the argument runs inside `undoingOnError`.
- `README.md`, `CLI_EXAMPLES.md`, the smoke test, the examples and
  `skills/`: no trigger fires (no public signature, rule or command changes).

## Verification

`pnpm run check` and `bash scripts/smoke-test.sh` (criterion 12). `git diff`
shows no change to `docs/api-surface.txt`: both additions are private or
`@internal`.
