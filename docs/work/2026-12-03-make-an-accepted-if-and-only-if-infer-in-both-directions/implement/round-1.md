# Implement round 1

Commit `1553492d`. It answers no rejection.

## What was done

1. **Tests first.** On the unchanged code 19 of the first new tests failed, for the reasons the spec gives. Two more were added after the code: the random mix of conditionals, and the premise-bound variable whose value comes from a step and its premise in the same round. Both went red when the code was changed to record a step from any round, and the random mix also when `fromVariableIds` was allowed to name the variable itself.
2. **Provenance.** `propagation.ts` runs in rounds, and works out `derivedBy` and `contestedBy` as the spec says. `contestedBy` entries have the new type `TCoreContestingStep`, with `inferredValue`.
3. **Attribution** withholds every variable of a claim together.
4. **Both directions.** `listInferenceDirections` in `consequent.ts` says which sides an accepted conditional may write into. The closure, `D-8` and the conflict check use it.
5. **Documents.** All those in the plan. The "before" values of the new rows in the 6.1.0 release notes were measured by running v6.0.3.

## Test result

- `pnpm run check`: exit 0. 3,700 tests passed and 15 were skipped (the live ones), and the `RUN` line names this worktree.
- `bash scripts/smoke-test.sh`: passed.

## What the plan or spec got wrong

- The new tests are in a new file, `test/evaluation/biconditional-inference.test.ts`, not spread over three existing ones.
- Steps 2 to 4 are one commit. The right-to-left rule and the provenance rules change the same loop.
- The plan put `README.md#invalid-constructions` under "no change" at first. Its `D-8` row did change.
- `review-helpers.ts` needed only JSDoc. `argument-engine.interfaces.ts` needed nothing: it says nothing about direction.
- Four existing tests that pinned one-way `iff`, or `iff` as inert when only its right side is compound, now pin the new rules.

## Records

No capability or taxonomy records changed.

## Left open

The tag `v6.1.0` already exists, on a commit without this change.
