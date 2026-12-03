---
verdict: rejected
judges: 6
---

# Review round 2

A separate agent that did not write the code reviewed it, read-only, at `8f45cf3f`. It reviewed the whole difference from `main`, including implement rounds 2 to 6, which had had no review.

## Checks

`pnpm run check` exited 0 (3626 tests passed, 15 skipped). `bash scripts/smoke-test.sh` exited 0. The tree was clean afterwards.

The reviewer also wrote its own version of the inference rules and a brute-force contradiction check, and compared both with `engine.evaluate` on 54,000 random small arguments, with rejected premises, rejected conclusions and variables bound to them. There were no mismatches. Every argument was also built in reverse order, with the same main results. 20,000 arguments with hand-made bindings, many of them circular, all finished.

The defect of review round 1 is fixed.

## Acceptance criteria

1 to 11 and 13: met. The tests are in `test/evaluation/conditional-inference.test.ts`, and `test/grammar/derivable.test.ts` for criterion 6.

12 (documentation): **not met**. `capabilities.yaml` lists no records, so there is none to compare.

## Why it is rejected

Two passages still give the old meaning of `CONTESTED`. Failing case for both: accept `A → B` with `A` true and `B` false. `contestedVariableIds` is empty, and the conflict is in `acceptanceConflicts`.

1. The JSDoc on `evaluate` in `src/lib/core/interfaces/argument-engine.interfaces.ts` says `CONTESTED` covers what the reader's assignments and the steps they granted force both true and false, and that the two contested lists are the facts to read for a conflict.
2. `docs/api-reference.md`, under "Satisfiability and derivation suppression", says a conflict between the reader's assertions and the steps they granted shows up as `CONTESTED`.

## Noted, not a defect

Two variables bound to the same rejected premise are independent in the contradiction check, as two variables of one claim are. The spec covers only one such variable.
