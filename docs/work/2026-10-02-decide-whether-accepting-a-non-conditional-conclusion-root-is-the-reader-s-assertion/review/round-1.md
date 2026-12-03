---
verdict: rejected
judges: 1
---

Reviewed by a separate read-only agent that did not write the code, at
`b1bb8c20`. HEAD and `git status` were unchanged before and after.

Checks, run by the reviewer: `pnpm run check` exit 0 (Test Files 154 passed,
5 skipped; Tests 3568 passed, 15 skipped; typecheck, lint, build and the
API-surface check passed); `bash scripts/smoke-test.sh` passed.

## Acceptance criteria

1. Case rows — **met**. `test/evaluation/conditional-inference.test.ts:146-619`
   pins rows 1-20 (10/10b/10c and both inputs of 17) against the spec's
   Proposed column, including the implement-time corrections.
2. Non-conditional acceptances derive nothing — **met** (lines 621-702;
   `propagation.ts:275-279`).
3. Forward only — **met** (lines 704-745; `propagation.ts:292-301`).
4. Reader values never changed — **met** (lines 750-823; `propagation.ts:200-203, 236`).
5. `acceptanceConflicts` — **met as written, but see the defect below**:
   present with both options off, struck and undecided-root premises left
   out, sorted, computed under suppression, conclusion and derivation
   premises included.
6. `D-8` — **met** (`test/grammar/derivable.test.ts:1278-1440`;
   `derivable.ts:520-575`; `types.ts:67`). A probe confirmed it does not throw
   in the default assistive mode either.
7. Order independence — **met in substance**; four single-premise `iff`
   inputs named in criterion 3 are missing from the input list.
8. `canDerive` — **met** (lines 1133-1161; `argument-evaluation.ts:639-656`).
9. Rejection unchanged — **met** (rows 8, 12, 13; striking and conclusion-step
   tests untouched).
10. Carrying unchanged — **met** (`carry.ts` changes only a comment).
11. Whole repository — **met**; the API-surface diff adds only
    `TCoreAcceptanceConflict`, its members and the new field.
12. Documentation — **met except one phrase**: `docs/api-reference.md:409`
    still says `conclusionTrue` is `CONTESTED` "when the reader's inputs
    force it both true and false".

`capabilities.yaml` declares nothing, matching the spec. The merge of `main`
(`38213101`) kept every line of both notes files and changed nothing else.

## Why rejected

`collectAcceptanceConflicts` (`argument-evaluation.ts:222-229, 274-300`)
reads values with `evaluateSubtree` over the variable values alone, while
premise evaluation resolves an internally premise-bound variable through the
premise it is bound to. A probe: premise P1 is `C`, `V` is bound to P1, and
`V → B` is accepted.

- `C` false, `B` false: the premise's `rootValue` is `true`, yet the result
  lists `antecedentUnresolved` for `V` with `neededValue: false`. `V` already
  is false; the conflict does not exist.
- `C` true, `B` false: the premise's `rootValue` is `false`; the spec calls
  for `acceptedPremiseFalse`, but the result reports `antecedentUnresolved`.

Implement must make the conflict check read values the way premise
evaluation does, and pin both inputs with tests.

## Also to take in the same round

- The closure itself (`propagation.ts:128-130`) never fires from a
  premise-bound antecedent: accepted `V → B` with `V`'s premise true leaves
  `B` unknown. The code behaved the same way before this change, but it is
  the cause of the defect above.
- Add the four missing `iff` inputs to the order-independence list.
- Fix the stale phrase at `docs/api-reference.md:409`.

Observations, not defects (the spec followed literally): `canDerive` counts
an accepted `implies`/`iff` even in a struck premise or one whose consequent
fails `D-8`; `antecedentUnresolved` also fires for a conditional whose
consequent fails `D-8`.
