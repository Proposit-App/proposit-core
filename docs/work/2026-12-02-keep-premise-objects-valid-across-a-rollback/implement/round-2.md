# Implement round 2

Answers review round 1 (`review/round-1.md`, rejected).

## What was done

1. **A rollback whose snapshot fails to load is undone.** `ArgumentEngine.rollback`
   (`src/lib/core/argument-engine.ts`) now wraps the first `rollbackInternal`
   in a `try`: any error it throws runs the same corrective restore as a failed
   final check (`rollbackInternal(preRollbackSnap, restore)`, which reattaches
   the recorded premise objects) and is rethrown. The whole call still runs
   inside `holdNotifications`, so no one is notified.
   - Test first: `test/core/rollback.test.ts` "a rollback whose snapshot fails
     to load leaves the engine as it was" — a snapshot whose variables repeat a
     symbol, after a premise was created and edited. It failed before the fix
     (the engine's `snapshot()` differed: checksums changed because a variable
     was missing and the premise was detached), and fails again with the fix
     stashed; it passes with it. It checks `snapshot()` equals the state before
     the call, the held premise is still the engine's and not detached,
     `validateInvariants().ok`, zero subscriber calls, and that an edit through
     the held premise works.
   - The same fix covers a premise snapshot that fails to load, which already
     broke the engine before this change.
2. **Documentation.** `docs/api-reference.md` (`rollback`: the loading-error
   case; the failed-mutation paragraph: each undo applies the notification
   rule on its own, so a nested failure inside an undone outer edit notifies
   once per undo), `docs/release-notes/upcoming.md` and
   `docs/changelogs/upcoming.md`.
3. **Test tidiness.** Removed the "stale" index entry in
   `test/core/snapshots.test.ts` "resets a premise in place to what
   fromSnapshot builds", which was added and deleted before use.

Not changed: the `removePremise` test still tries only `addExpression`; every
edit method on a detached premise is already covered by "a detached premise
refuses every edit".

## Test result

`pnpm run check`, run just now: exit 0; Test Files 153 passed, 5 skipped;
Tests 3485 passed, 15 skipped; build and API-surface check passed (no
API-surface change). `bash scripts/smoke-test.sh`: "All CLI features exercised
successfully."

## What the plan or spec got wrong

The plan did not consider a restore that throws partway; it treated a failed
final check as the only way `rollback` could fail after starting. Spec goal 7's
"notifies subscribers once" holds per undo, not per outer call when a nested
failure had notified; the documentation now says so.

## Records

No capability or taxonomy records change (`capabilities.yaml` declares none).
