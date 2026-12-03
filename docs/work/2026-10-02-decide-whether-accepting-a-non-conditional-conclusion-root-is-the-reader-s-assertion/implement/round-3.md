# Implement round 3

Adds the maintainer's decisions of 2026-12-03 (K, L and M in the spec) and the points from the first consumer's review. No review has run since round 2, so this round and round 2 together answer `review/round-1.md`. It also corrects round 2.

## What was done

Commits: `eab394de` (spec, plan and QA plan, before the code) and `61423aad` (code, tests, documentation).

1. **Tests first.** The existing pins moved to the new shape and 11 tests were added in `test/evaluation/conditional-inference.test.ts`. Before the code changed, 25 tests in the two edited files failed. One new test passed at once, the one saying `A → V` carries nothing on to `V → B`; a probe run with round 1's closure gives `B` true, so it would fail there.
2. **Two lists from one pass.** `collectAcceptanceReports` returns `acceptanceConflicts` and `unresolvedAcceptances`, with at most one entry per premise across both.
3. **`acceptedPremiseInert`**, reported when the premise is not false, and never for a derivation premise.
4. **`fromVariableIds` and `assignedBy`** on `assignmentContradicted`. Evaluation can tell the sources apart without touching attribution. `"axiom"` comes from `forcedTrueVariableIds`, so a variable a caller adds to that set also reads as `"axiom"`. `"default"` comes from a new option, `defaultVariableIds`, which `evaluateWithDefaults` fills and which nothing else reads. A caller that merges the defaults itself must pass it.
5. **`EVALUATION_RULES_VERSION`** (1) and `evaluationRulesVersion` on every successful result, with an `AGENTS.md` invariant saying when to raise it.
6. **A defect from round 2, fixed.** A value the reader set on a premise-bound variable, which evaluation ignores, was still listed as contradicted while the premise evaluated true.
7. **Documentation sync.** Updated: `docs/api-reference.md`, both `upcoming.md` files, `skills/proposit-core/docs/evaluation.md`, `AGENTS.md`, the `evaluateWithDefaults` interface JSDoc, and `docs/api-surface.txt`. Not firing: the CLI documents and smoke test (no CLI change), `README.md` (what it says stays true), and the example arguments.

## Test result

Run on the content committed as `61423aad`:

- `pnpm run check`: exit 0. Test files 154 passed, 5 skipped; tests 3592 passed, 15 skipped.
- `bash scripts/smoke-test.sh`: exit 0.

## What the plan, the spec and round 2 got wrong

- **Round 2 removed an inference and did not say so.** With `A → V` and `V → B` accepted, `V` bound to premise `C`, `A` true and `C` unknown, `B` used to come out true and now stays unknown. This follows from giving `V` its premise's value. The spec and release notes now say it. Both "before" values in the release notes' premise-bound rows were checked by running commit `5099eca6`.
- **Round 2 said such a left side "always read as unknown" before.** It also read a value set on `V`, or written into it by another accepted step.
- **Round 2 said a value written into `V` shows in `propagatedVariableValues` and `variableProvenance`.** It does not. It can show in `assignment.variables` and `contestedVariableIds`.
- The spec's single conflict list is replaced by decisions K and L.

## Open, for the maintainer

Should an accepted `A → V`, a conditional that concludes a sub-conclusion, carry on to `V → B`? Today it does not, and the closure still writes a value into `V` that no evaluation reads. Allowing it would mean changing premise evaluation too.

## Records changed

`spec/spec.md`, `plan/plan.md`, and a new QA plan, `comments/20261203T061715Z.md`, replacing `20261202T231453Z.md`. `capabilities.yaml` is unchanged.
