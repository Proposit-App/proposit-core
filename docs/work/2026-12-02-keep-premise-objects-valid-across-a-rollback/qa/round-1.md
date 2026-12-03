---
verdict: accepted
judges: 2
---

QA against the QA plan of 2026-12-02 (`comments/20261202T224142Z.md`), run
by the lead session on branch `fix/rollback-in-place` after review round 2.
Each scenario is a step of one Node script that imports the package as a
consumer would, from a fresh `pnpm run build` (`dist/lib/index.js`), with no
test helpers. A rejection by "the application" (scenarios 1 and 5) is made
the way a consumer would add its own rule: a subclass of `ArgumentEngine`
whose `validateInvariants` reports a violation on demand. The script lives
outside the repository; its results are summarized below.

1. Premise kept across a failed edit — **passed**. A held derivation premise
   (claim `c1`), retarget to `c2` refused: the held object still shows `c1`,
   is the object `getPremise` returns, and `detached` is false.
2. Premise kept across a rollback — **passed**. After snapshot, an edit
   through the held object, and rollback: the held object has no
   expressions; a later `addExpression` through it shows up via `getPremise`
   and `getExpressionPremiseId`.
3. Premise the rollback removes — **passed**. Gone from the engine; `detached`
   true; an edit fails with "Premise "p2" is no longer part of its argument
   (its detached property is true) …"; reads still show its expression; the
   engine's `snapshot()` is unchanged by the attempt.
4. Premise removed with `removePremise` — **passed**. `detached` true, the same
   error, and the engine does not list the expression.
5. Failed edit undone completely — **passed**. Creating a premise and then
   adding a variable inside one edit, refused at the final check:
   `snapshot()` equals the state before, and the new premise is absent.
6. Refused edit that changed nothing is silent — **passed**. Creating a
   duplicate premise id throws; the listener is not called; `getSnapshot()`
   returns the same object.
7. Rolled-back engine matches a fresh one — **passed**. After removing,
   adding and editing premises then rolling back: `snapshot()`, the three
   argument checksums and `getSnapshot()` equal those of
   `ArgumentEngine.fromSnapshot` on the same snapshot.

Extra, beyond the plan (the defect review round 1 found): a rollback to a
snapshot with two variables sharing a symbol throws "Variable symbol "Q"
already exists" and leaves the engine as it was — the held premise live, no
notification, `validateInvariants().ok` true — **passed**.

Script output on the branch: every check PASS, "ALL SCENARIOS PASSED".

Contrast: the same script against a build of `main` (d488aecd) fails
scenario 1 (the held object shows `c2`, is not the engine's, and has no
`detached`) and scenario 2 (the held object still shows the rolled-back
expression), then stops with "Premise "p1" already has a root expression."
So the scenarios distinguish the fix from the old behaviour.

Not run: none. The plan's "not tested" list (performance on very large
arguments; a premise edit whose automatic normalization changed other
premises and then failed, which is its own item; notifications during
successful edits) is unchanged.
