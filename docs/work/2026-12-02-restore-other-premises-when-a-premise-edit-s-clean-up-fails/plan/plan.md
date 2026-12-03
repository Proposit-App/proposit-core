# Plan: restore other premises when a premise edit's normalization fails

Implements `spec/spec.md` beside this folder. "Criterion N" is its acceptance
criterion N. `AE` is `src/lib/core/argument-engine.ts`, `PE` is
`src/lib/core/premise-engine.ts`; line numbers are at `d931c6a9`.

Start only once the maintainer has answered the spec's decisions. If decision 1
is no, skip step 3 and criterion 5. No test title, comment or message may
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

`PE`:

1. Add a private field `editScope?: <T>(undo: () => void, edit: () => T) => T`
   and an `@internal` `setEditScope` beside `setOnMutate`. Clear the field in
   `detach` (`PE:198`).
2. In `withValidation` (`PE:326`), move everything from
   `this.insideValidation = true` to the end into a local `attempt` function,
   and end with
   `return this.editScope ? this.editScope(undo, attempt) : attempt()`.
3. Make `undo` (`PE:333`) return at once when `removedFromArgument` is true.

`AE`:

1. Add a private field
   `premiseUndos: Map<PremiseEngine<TArg, TPremise, TExpr, TVar>, () => void> | undefined`
   and a private method:

    ```ts
    private undoingPremisesOnError<T>(fn: () => T): T {
        if (this.premiseUndos !== undefined) return fn()
        const undos = new Map<
            PremiseEngine<TArg, TPremise, TExpr, TVar>,
            () => void
        >()
        this.premiseUndos = undos
        try {
            return fn()
        } catch (error) {
            this.holdNotifications(() => {
                for (const undo of undos.values()) undo()
            })
            throw error
        } finally {
            this.premiseUndos = undefined
        }
    }
    ```

2. In `wirePremiseEngine` (`AE:424`), call `pe.setEditScope((undo, edit) => …)`:
   with `premiseUndos` unset, return `this.undoingPremisesOnError(edit)`;
   otherwise run `edit()`, and only after it succeeds store `undo` for `pe` if
   none is stored.

Done when criteria 1-4 and 6-9 pass, with every other test.

## Step 3: `engine.normalize()`

Add criterion 5's test and watch it fail. In `normalize` (`AE:2351`), call
`this.undoingPremisesOnError(() => normalizeArgument(this, tier))`. Done when it
passes.

## Documentation Sync

- `docs/api-reference.md`: in the paragraph on failed mutations (line 564), say
  a failed edit on a `PremiseEngine` also restores every premise normalization
  changed.
- `src/lib/core/interfaces/premise-engine.interfaces.ts`: the `TExpressionMutations`
  comment says a failed mutation leaves "the premise" as it was; say "the
  argument's premises".
- `AE` JSDoc of `normalize`: a failed call leaves the premises as they were.
- `docs/release-notes/upcoming.md`: one entry under "Fixed".
- `docs/changelogs/upcoming.md`: one entry under "Fixed".
- `README.md`, `AGENTS.md`, `CLI_EXAMPLES.md`, the smoke test, the examples and
  `skills/`: no trigger fires (no public signature, rule, command or invariant
  changes).

## Verification

`pnpm run check` and `bash scripts/smoke-test.sh` (criterion 10). `git diff`
shows no change to `docs/api-surface.txt`: both additions are private or
`@internal`.
