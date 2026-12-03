# Implement round 5

Carries out decision O in the spec, the maintainer's answer to the question `handoff-20261203T134726Z.md` left open: a rejected premise cannot help prove a conclusion through a variable bound to it. No review has run since round 1 of review, so rounds 2 to 5 together answer `review/round-1.md`.

## What was done

Commits: `dfb50549` (spec, plan and QA plan) and `13f2c754` (code, tests, documentation).

1. **Tests first.** The new block "a variable bound to a rejected premise" in `test/evaluation/conditional-inference.test.ts` has six tests: the maintainer's example, a second variable bound to a premise that names the first, the chain `A → V`, `V → B` through a rejected premise, premise evaluation and attribution, the conflict and unresolved checks, and suppressed inference. On the unchanged code all six failed on their assertions. A seventh new test, an order-independence input with a rejected premise, passed before the change too, so it guards the result but does not prove the fix.
2. **The closure** (`propagation.ts`): a variable bound to a premise in `excludedPremiseIds` reads nothing from it, when settling and afterwards.
3. **`evaluateArgument`** passes only the struck premises as `excludedPremiseIds`. When contradictory premises suppress inference, it runs the closure with no operator decisions, where it used to exclude every premise. Putting the old exclusion back turned the suppressed-inference test red.
4. **Documentation sync**, by hand against the list in the stage prompt; the `documentation-sync` skill was not invoked. Updated: `docs/api-reference.md`, both `upcoming.md` files, `skills/proposit-core/docs/evaluation.md`, the `AGENTS.md` invariant on premise-bound variables, and the JSDoc on `excludedPremiseIds` and `struckPremiseIds`. The API surface is unchanged. `EVALUATION_RULES_VERSION` stays 1, because it has not been released.

The `brain-style` skill was not available in the session; the code follows its surroundings and the lint rules.

## Test result

Run on the content committed as `13f2c754`:

- `pnpm run check`: exit 0. Test files 154 passed, 5 skipped; tests 3612 passed, 15 skipped.
- `bash scripts/smoke-test.sh`: exit 0.

## What the plan, the spec and earlier rounds got wrong

- The spec said a struck premise is left out of the satisfiability check entirely. It is not one of the premises tested, but a surviving premise that names a variable bound to it still reads it.
- The release notes said rejecting a step was unchanged. Running an exported copy of `main` shows a case that changes: conclusion `V ∨ D`, `V` bound to the rejected `X → Y`, `X` and `Y` true, was true and is now unknown.

## Open, for the maintainer

**Should the contradiction check also ignore a rejected premise read through a variable?** `P0` is `X ∧ Y`, rejected, and `V` is bound to it. The other premises are `V`, `¬X` and `A → B`, all accepted, and `A` is true. The check reads `V` as `X ∧ Y`, finds that it contradicts `¬X`, and stops all inference, so `B` is unknown. With an ordinary claim in place of `V`, `B` is true. `main` gives the same results. Changing it needs a choice: in that check, `V` is either free to be true or false, or unknown. The two differ for the premises `V` and `¬V`. The check was left as it was.

## Records changed

`spec/spec.md`, `plan/plan.md`, and a new QA plan, `comments/20261203T145550Z.md`, replacing `20261203T134020Z.md`. `capabilities.yaml` is unchanged.
