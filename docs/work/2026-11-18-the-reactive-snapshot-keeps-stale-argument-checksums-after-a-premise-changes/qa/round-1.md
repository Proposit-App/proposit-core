---
verdict: accepted
judges: 2
---

# QA round 1

Against the QA plan in comment `20261202T203733Z` (the newest, which replaces
`20261202T201924Z`). Environment as the plan names: this branch's checkout at
`ba1d9074`, dependencies installed, `pnpm run check`. No accounts or services.

Evidence comes from two sources, both run just now:

- `pnpm run check` exited 0: typecheck, lint, `Test Files 151 passed | 5
  skipped (156)`, `Tests 3405 passed | 15 skipped (3420)`, and the build with
  its API-surface check. The named tests were also run on their own with the
  verbose reporter, and every one listed below printed as passed
  (`Tests 101 passed (101)` for the two files).
- **As a consumer would use it:** a script in a separate folder, outside the
  repository, imported the built package (`dist/lib/index.js`), kept a view
  the way `useSyncExternalStore` does (re-reading `getSnapshot()` on each
  notification), made a sequence of edits, and compared the view's argument
  with `getArgument()` after each.

## Scenarios

1. **Editing an argument, then reading the live view — passed.** The tests
   "after an expression is added to a premise", "after a variable is
   added", "after a premise is created", "after a premise is removed",
   "after the conclusion changes", "after a variable is updated", "after a
   variable is removed" (`test/core/reactive.test.ts`) and "refreshes the
   argument in the reactive snapshot" (`test/core/expression-mutations.test.ts`)
   passed. The consumer script printed `match= true` after `addVariable`,
   `createPremise`, `addExpression`, `setConclusionPremise`,
   `updateVariable` and `removePremise`.
2. **`setExtras` / `updateExtras` notify, and the view shows the new
   fields — passed.** "notifies subscriber when the argument's extras are
   set" and "… are updated" passed. In the consumer script the view showed
   `title in view: Hello` after `setExtras` and `Bye` after `updateExtras`,
   with `match= true` both times. The view only changes when a listener is
   told, so the listener was called.
3. **`ensureClaimBoundVariable` for a new claim — passed.** "records a
   variable it creates" and "does nothing when the claim already has a
   variable" passed. Consumer script: `var in view: true renders+ 1` on the
   first call and `second call renders+ 0` on the repeat.
4. **Unchanged argument keeps its object — passed.** "keeps the argument
   object when an edit leaves it unchanged" and "keeps a response's argument
   object when an edit leaves it unchanged" passed. Consumer script: `premise
   title edit keeps argument object: true`.
5. **Derivation premise notification count unchanged — passed.** "adds no
   notification when a derivation premise creates its claim's variable"
   passed. Against the built package, creating a derivation premise
   notified `2` times both when the claim's variable did not exist yet and
   when it already existed, matching the plan's "2, as before".
6. **Everything else unchanged — passed.** `pnpm run check` exited 0 with
   every existing suite passing.

## Not tested

As the plan states: a real React application re-rendering (the store
contract was exercised directly, as above); `PremiseEngine.loadExpressions`;
the number of notifications from `removePremise`; and the notifications sent
during `populateFromCitations` / `populateFromAxioms`, which are unchanged and
whose description in the reference was corrected in implement round 2. None
of these is a product change of this item.

## Against the request

The request asked that `getSnapshot().argument` match `getArgument()` after
`addExpression`, `patchExpressionAppFields`, `addVariable`, `createPremise`
and `removePremise`, and that the identity change be disclosed. All five are
covered above, and the release notes (`docs/release-notes/upcoming.md`)
disclose the identity change. The spec's added scope (extras and
`ensureClaimBoundVariable`) also behaves as specified.
