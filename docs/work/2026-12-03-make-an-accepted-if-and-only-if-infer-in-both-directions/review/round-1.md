---
verdict: rejected
judges: 1
---

# Review round 1

A separate agent that did not write the code reviewed it, read-only, at `22ba32ea`.

## Checks

`pnpm run check` exited 0 (3700 tests passed, 15 skipped). `bash scripts/smoke-test.sh` passed.

The reviewer compared its own version of the rules with the code on 50,000 random arguments, each in two premise orders, and found no mismatch in values, conflicts, unresolved entries, `contestedBy` or attribution, and no circle in `derivedBy`. On 4,000 arguments with no `iff` and no repeated claim, values and attribution are identical to `main`.

## Acceptance criteria

1 to 7 and 9: met. 8 (documents): no statement is left saying `iff` works one way, but three new statements are wrong. `capabilities.yaml` lists no records.

## Why it is rejected

1. `README.md`, in the table of invalid constructions, says the opposite of `D-8` for `implies`: read literally, it makes `A → B` invalid.
2. The JSDoc on `acceptedPremiseInert` has the same error.
3. "When both sides of an `iff` were assigned and disagree, the entry is about the right side" is false when the right side is compound: for `A ↔ (B ∧ C)` with `A` true, `B` false and `C` true, the entry is about `A`. It appears in the JSDoc on `TCoreAcceptanceConflict`, `docs/api-reference.md` and the release notes.

## Notes

- Some comments and one grammar paragraph run past the usual line length.
- Explaining contested values gets slow when very many variables are contested: 201 in one chain of `iff` premises took 4.2 seconds, against 51 ms on `main`. Ordinary arguments are unaffected.
