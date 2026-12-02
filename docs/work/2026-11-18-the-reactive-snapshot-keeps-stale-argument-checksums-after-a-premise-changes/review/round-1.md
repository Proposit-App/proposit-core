---
verdict: rejected
judges: 1
---

# Review round 1

Reviewed by a separate read-only reviewer agent that did not write the code, in
a frozen checkout at `1ced1a4b` (commits `4551365f`..`98aa20fb`). The
dispatching session wrote this round from that report.

The code is correct: every acceptance criterion is met. The round is rejected
only for three small defects in this change that should not reach qa.

## Checks run

- `pnpm run typecheck`: exit 0.
- `pnpm run lint`: exit 0.
- `pnpm run test`: 151 files passed, 5 skipped; 3395 tests passed, 15 skipped.
- `pnpm run build`: exit 0, including the export-documentation and API-surface
  checks; `docs/api-surface.txt` unchanged.
- An independent probe against the built library made 15 edits in a row (in
  both `permissive` and `assistive` modes) and compared `getSnapshot()` with
  the live engine after each; every comparison matched, including from inside
  a listener and after a rollback.

## Acceptance criteria

1. Met. Seven tests in `test/core/reactive.test.ts` plus the patch case in
   `test/core/expression-mutations.test.ts`. At `63fa0aeb` `markReactiveDirty`
   set the argument flag only when the changeset carried an argument entry, so
   all fail there (confirmed by reading). Every path that changes the argument,
   the conclusion or the variable set reaches `markDirty()`, which now sets the
   flag (`argument-engine.ts:2697`).
2. Met. `setExtras` and `updateExtras` notify exactly once and the snapshot
   carries the new fields.
3. Met. `ensureClaimBoundVariable` records a created variable (one
   notification, variable present, collection checksum current) and does
   nothing when the variable exists (no notification, same snapshot object).
4. Met as corrected in the spec: creating a derivation premise notifies the
   same number of times (2) whether or not the claim already had a variable.
5. Met. The argument object is kept when no field changed; `respondsTo` is
   compared by `argumentId` and `argumentVersion`, which is complete because
   the schema forbids other properties.
6. Met. Existing suites pass unchanged.

## Capabilities

`capabilities.yaml` declares nothing, which fits: the project keeps no
capability records and the taxonomy has no entry for the reactive snapshot.

## What implement must fix

1. **A comment now sits above the wrong function.** The JSDoc for
   `sameArgumentEntry` was inserted between the `//` comment explaining
   `withOwnRespondsTo` and that function (`src/lib/core/argument-engine.ts`,
   about lines 3379-3413), so the comment reads as describing
   `sameArgumentEntry` and `withOwnRespondsTo` has lost it. Move
   `sameArgumentEntry` and its JSDoc so each comment sits on its own function.
2. **The QA plan contradicts the corrected criterion 4.** Scenario 5 of the QA
   plan (comment `20261202T201924Z`) says creating a derivation premise
   notifies "exactly once"; the code and the corrected criterion give 2, the
   same as before. Post a revised QA plan naming the one it replaces, stating
   that the count is unchanged whether or not the claim already had a
   variable.
3. **The "Atomicity contract" comment in `src/lib/grammar/populate-from.ts`
   (about lines 31-41) is false.** It says no listener fires between the
   build's mutations, but each `removeExpression`/`addExpression` inside
   `buildWithoutAutoNormalization` runs the premise's mutation callback, which
   notifies subscribers, so listeners can see a half-built tree. This predates
   the change but sits squarely in the notification behaviour this change
   corrects. Confirm with a test or probe, then make the comment describe
   what actually happens; do not change the notification behaviour itself
   here.
