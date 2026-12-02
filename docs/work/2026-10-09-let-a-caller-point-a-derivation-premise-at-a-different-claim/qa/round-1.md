---
verdict: accepted
judges: 1
---

# QA round 1

Against the QA plan in comment `20261202T202104Z` (the only one). Environment
as the plan names: this branch's checkout at `cc7a3b60`, dependencies
installed. No accounts or services.

Evidence, all from just now:

- `pnpm run check` exited 0 at `ba1d9074` (typecheck, lint,
  `Tests 3405 passed | 15 skipped (3420)`, build with the API-surface check),
  run for the other item's qa in this worktree. `git diff --stat ba1d9074
  HEAD -- src test` is empty, so the same code is under test here.
- The ten `retargetDerivationPremise` tests in `test/core/derivation.test.ts`,
  run on their own with the verbose reporter: `Tests 10 passed`.
- **As a consumer would use it:** a script in a separate folder, outside the
  repository, imported the built package (`dist/lib/index.js`). Unlike the
  tests, which use the `permissive` behaviour, it used the default
  (`assistive`) engine. It built claims `A` and `B` (normal) and `S`
  (citation), a freeform conclusion, and a derivation premise for `A` titled
  "Why A", then ran each scenario.

## Scenarios

1. **Unshared consequent — passed.** Script: `derives: B title: Why A same
   exprs: true var claim: B derivable: none changed premises: 1 vars: 1`.
   Test "rebinds a consequent variable no other expression uses" passed.
2. **Populated premise — passed.** After `populateFromCitations("A", …)` and
   the retarget, the source expressions were unchanged (`sources unchanged:
   true`), the concluded variable was bound to `B`, and the derivable check
   reported nothing for the premise. Test "keeps a populated antecedent and
   rebinds the consequent" passed.
3. **Shared consequent, either order — passed.** With the conclusion naming
   the same variable:
   - retarget first: right after the retarget the evaluable check reported
     `E-5` for the premise; after `updateVariable` moved the variable to `B`,
     both evaluable and derivable reported nothing.
   - rebind first: after the retarget, nothing was reported.
   Both orders ended with the variable bound to `B` and the premise deriving
   `B`. Tests "leaves a shared consequent variable for the caller to rebind"
   and "needs no rebinding when the caller rebound the variable first"
   passed.
4. **Unknown claim — passed.** Script: `error: CREATE_DERIVATION_CLAIM_NOT_FOUND
   unchanged: true` (the snapshot before and after were identical). Test
   "refuses a claim that is not in the claim library" passed.
5. **Freeform premise or unknown id — passed.** Script: `Premise "…" is not a
   derivation premise.`, `Premise "nope" does not exist.`, `unchanged: true`.
   Test "refuses a freeform premise and an unknown premise" passed.
6. **Same claim — passed.** Script: `changes: {} notified: 0`. Test "changes
   nothing when the premise already derives the claim" passed.
7. **Target already derived — passed.** Script: `E-6 on both: true true`; the
   call did not throw. Test "allows a claim that already has a derivation
   premise, reported as E-6" passed.
8. **Listener, live view, persistence — passed.** Script: `notified: 1 live
   view derives: B stored copy matches: true` (a snapshot taken before the
   call, updated from the returned changeset and restored with
   `fromSnapshot`, equals the live engine's snapshot). Tests "notifies once
   and updates the reactive snapshot and checksums" and "returns a changeset
   that brings a stored copy up to date" passed.

**Did not change — passed.** The full suite passes unchanged (above), and
`docs/api-surface.txt` gained only `Method lib.ArgumentEngine.retargetDerivationPremise`
and `Method lib.TPremiseCrud.retargetDerivationPremise` (implement round 1,
step 3, with the build's API-surface check passing since).

## Not tested

As the plan states: rebuilding a premise's sources for the new claim (a
separate step with the existing populate methods), and a command-line
command, which this change does not add. Neither is part of this item's
product change.

## Against the request

The request asked for a way to change a derivation premise's derived claim
while keeping its id, variable, expression tree and extra fields, with the
same claim check as creation and a normal changeset. Scenarios 1, 2, 4 and 8
show each of those. The two questions the request's 2026-12-02 addition left
to the spec are settled as the spec decided and as documented (scenarios 3
and 7).
