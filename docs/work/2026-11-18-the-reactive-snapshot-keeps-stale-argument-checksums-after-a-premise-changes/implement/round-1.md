# Implement round 1

Branch `fix/snapshot-checksums-and-derivation-retarget`, commits
`4551365f`..`98aa20fb` on top of `2fedb48a`. Answers no rejection (first
round).

## What was done, by plan step

1. **Failing tests.** Added "getSnapshot argument entry follows every edit"
   to `test/core/reactive.test.ts` (seven edits) and "refreshes the argument
   in the reactive snapshot" to `test/core/expression-mutations.test.ts`
   (patch on `makeAppEngine()`, whose checksum fields include `creatorId`).
   Run against unchanged code: all eight failed, nothing else did
   (`Tests 7 failed | 29 passed (36)` and `Tests 1 failed | 57 passed (58)`).
   The removal tests at first passed on unchanged code: removing the premise
   or variable added after the last snapshot returns the checksums to the
   stale value the snapshot still held, so the assertion could not tell. They
   now build both premises (or variables) before the first snapshot, and
   fail as they should.
2. **`markDirty()` sets `reactiveDirty.argument`**, with a comment; the
   `changes.argument` branch of `markReactiveDirty` is removed (its only
   caller, `finalizeChanges`, calls `markDirty()` first). The eight tests
   pass. The narrower fix the request proposed (the premise callback and
   `patchExpressionAppFields` only) would leave the `addVariable`,
   `createPremise`, `removePremise`, `setConclusionPremise`,
   `updateVariable` and `removeVariable` tests failing, since those paths go
   through neither. Commit `4551365f`.
3. **Argument object kept when unchanged.** Two tests (a plain argument and a
   response) failed after step 2 (`expected … to be …`, `Object.is`). Added
   private `currentArgumentEntry` and module helper `sameArgumentEntry`
   (same keys, `Object.is` values, `respondsTo` by `argumentId` and
   `argumentVersion`). Checked the response test against the plausible wrong
   version (comparing `respondsTo` by identity): it fails, as it should; then
   restored. Commit `1e6db37b`.
4. **`setExtras` notifies.** Two tests (`setExtras`, `updateExtras`) failed
   with `expected +0 to be 1`; one `notifySubscribers()` added after the
   argument is stamped. Commit `fccefecf`.
5. **`ensureClaimBoundVariable` records a created variable.** Its body moved
   to private `findOrCreateClaimBoundVariable` returning `{ variable,
   created }`; the public method calls `markDirty()`, sets
   `reactiveDirty.variables` and notifies when `created`.
   `createPremiseWithId` uses the private method and its `created` flag (the
   `variablesBefore` set is gone). "records a variable it creates" failed
   before the fix (`expected +0 to be 1`). The derivation-premise test was
   checked against the wrong version (calling the public method from
   `createPremiseWithId`): it fails; restored. Commit `cf6f7ed6`.
6. **Documentation**, commit `98aa20fb` (see below).
7. **Final checks**, below.

I wrote the fixes myself in this session rather than handing them to
subagents, as the stage text suggests; each reproduction test was written and
seen failing first.

## Test results (run just now, after the last commit)

- `pnpm run test`: `Test Files 151 passed | 5 skipped (156)`,
  `Tests 3395 passed | 15 skipped (3410)`.
- `pnpm run typecheck`: exit 0.
- `pnpm run lint`: exit 0 ("All matched files use Prettier code style!").
- `pnpm run build`: exit 0, including `check-api-surface.mjs`;
  `docs/api-surface.txt` is unchanged, as expected for no signature change.
- A grep of the source and test diff for planning language found none.

## What the plan or spec got wrong

- **Spec criterion 4 and design point 4** said creating a derivation premise
  "notifies exactly once (unchanged)". It already notifies twice at
  `63fa0aeb`: once from `finalizeChanges`, once from the premise's own
  mutation callback when the naked-Q expression is appended. The test now
  pins what the change must not alter: the count is the same whether or not
  the claim already had a variable. Spec and plan are corrected in place,
  each with a note.
- **Plan step 1**'s removal tests needed the setup described in step 1 above;
  the plan's version could not fail.
- **Plan step 3** expected the snapshot code to change in place; a private
  method (`currentArgumentEntry`) was needed because a `let` with an
  optional previous value did not type-check against `TArg`. Same behaviour.

## Records

`capabilities.yaml` declares nothing, and nothing changed in the taxonomy or
capability records.

## Documentation

Evaluated every entry the stage lists:

- `docs/changelogs/upcoming.md` — created, `## Fixed`, four entries.
- `docs/release-notes/upcoming.md` — created, `## Fixed`, three entries,
  including the disclosure that `snapshot.argument` changes identity after
  nearly every edit and keeps it when nothing in it changed.
- `docs/api-reference.md` — `ensureClaimBoundVariable`, `setExtras` and
  `getSnapshot()` sections.
- `src/lib/core/interfaces/argument-engine.interfaces.ts` — JSDoc of
  `ensureClaimBoundVariable`, `getSnapshot` and `setExtras`.
- `skills/proposit-core/docs/persistence.md` — "Reacting to changes".
- Not fired: `README.md` (both entries; its reactive example states nothing
  contradicted), `AGENTS.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`,
  the premise, shared and library interface files, `proposit-core.ts`,
  `argument-library.ts`, `fork-library.ts`, `fork-namespace.ts`,
  `examples/arguments/*.yaml`, `skills/proposit-core/SKILL.md`,
  `skills/proposit-core/docs/cli.md`: no CLI, schema, rule, error code,
  invariant or library-level change.

The derivation-premise item in this worktree will add its entries to the same
two `upcoming.md` files.
