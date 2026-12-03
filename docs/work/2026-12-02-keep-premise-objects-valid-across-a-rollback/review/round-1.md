---
verdict: rejected
judges: 1
---

Reviewed by a separate read-only agent that did not write the code, at commit
`071670e2`. It ran `pnpm run check` (exit 0; 153 test files passed, 5 skipped;
3484 tests passed, 15 skipped; build, typedoc and the API-surface check
passed) and `bash scripts/smoke-test.sh` ("SMOKE TEST PASSED"). HEAD and
`git status` were unchanged before and after. Test files: R =
`test/core/rollback.test.ts`, S = `test/core/snapshots.test.ts`.

## Acceptance criteria

1. Failed edit, held derivation premise — **met** (R:131).
2. `rollback`, held premise — **met** (R:155).
3. Shared objects survive — **met** (R:173; variable store reset in place,
   expression index cleared in place).
4. Equal to a fresh engine — **met** (R:190-289, cases a-f; a separate probe
   matched `snapshot()` and `getSnapshot()` against `fromSnapshot`).
5. Removed by rollback — **met** (R:291).
6. Removed by `removePremise` — **met** (detach at argument-engine.ts:1234).
   The R:497 test tries only `addExpression`; every edit method is covered on
   a detached premise in S "a detached premise refuses every edit".
7. `detached` false for live and standalone objects — **met** (R:327, S).
8. Failed edit undoes detachment — **met** (R:523).
9. Removed and re-created inside one failed edit — **met** (R:344).
10. Rejected `rollback` keeps every object and notifies no one — **met**
    (R:368, R:478) for a rollback refused by the final check. **Not met** for
    a rollback whose restore throws while loading; see below.
11. Nested failure undoes the outer edit — **met** (R:408).
12. A refused edit that changed nothing notifies no one — **met** (R:426,
    R:440).
13. A failed edit subscribers heard about notifies again — **met** (R:458).
14. Successful rollback notifies once — **met** (R:386).
15. Failed premise edit — **met** (R:85).
16. Nested premise failure — **met** (R:113).
17. Existing tests pass — **met**; only an import line in S changed.
18. API surface — **met in substance**: two lines, not one; the second
    (`TPremiseIdentity.detached`) follows from the spec's own design, and
    implement round 1 records the correction.
19. Documentation — **met**, except that the promise of an exact undo does not
    hold for the defect below.

`capabilities.yaml` declares no capabilities or taxonomy changes, which
matches the spec.

## Why rejected

`ArgumentEngine.rollback` runs its corrective restore only when
`validateInvariants()` fails afterwards. When the first `rollbackInternal`
throws partway (for example a snapshot whose variables repeat a symbol, so
`VariableManager.addVariable` throws), nothing is undone. Since this change
detaches the premises that will not survive before it resets the shared
variable store, that throw now leaves a premise in the engine's own map that
is detached and refuses edits, a variable missing from the store, and
`validateInvariants()` failing. On `main` the same input left the engine
usable. A premise snapshot that fails to load already broke the engine on
`main`; the same fix covers it.

What implement must do: in `rollback`, run the corrective restore for any
error the first restore throws, and add a test with a snapshot that fails to
load after a premise was created.

## Smaller points to fold into the same round

- Nested failures notify once per rollback (inner and outer), so a subscriber
  can be called more times than on `main`. This follows from the design; the
  documentation should say so rather than read as "once per call".
- In S "resets a premise in place to what fromSnapshot builds", a "stale"
  index entry is set up and then deleted before use, so it proves nothing.

Needs a separate change: nothing new (the cross-premise clean-up gap is
already its own item).
