# Implement round 4

Carries out decision N in the spec: an accepted conditional may conclude a variable bound to a premise, and the value carries on. It replaces the choice in round 3 that such a step infers nothing. No review has run since round 2, so rounds 2 to 4 together answer `review/round-1.md`.

## What was done

Commits: `65e0f12d` (spec, plan and QA plan, before the code) and `c25008e3` (code, tests, documentation).

1. **Tests first.** The block "a right side bound to a premise" in `test/evaluation/conditional-inference.test.ts` was rewritten. On the unchanged code 9 of its tests failed. The contradiction-check test passed, as it should, since that check does not change. The binding-cycle test was then rewritten with a step writing into the cycle, and the attribution test with nothing accepted was added after the code.
2. **The closure** works out one value for each named premise-bound variable and returns it in `variables`. Reading a premise is one more monotone rule in the same loop, so nothing recurses and a binding cycle ends.
3. **Premise evaluation, the two report lists and the attribution reruns** read the closure's values. `createPremiseBoundResolver` is now used only by the satisfiability search, which is unchanged. The `readVariable` argument round 2 added to `evaluateSubtree` is gone.
4. **Tests proved by breaking the code.** Letting steps write into a settled variable turned 5 tests red; letting the first value win turned 5 red; skipping the rerun's closure when nothing is accepted turned 1 red. Each change was reverted. The three order-independence inputs added here stayed green under the first-value-wins change, so they guard the result but do not prove the merge; "is contested when inference gives its premise the opposite value" does.
5. **Documentation sync.** Updated: `docs/api-reference.md`, both `upcoming.md` files, `skills/proposit-core/docs/evaluation.md`, the `AGENTS.md` invariant on premise-bound variables, and the JSDoc in `src/lib/types/evaluation.ts`. Not firing: `README.md`, the CLI documents, the smoke test, the interface JSDoc and the example arguments (no signature, rule-code, command or schema change). `docs/api-surface.txt` is unchanged. `EVALUATION_RULES_VERSION` stays 1, because it has not been released.

## Test result

Run on the content committed as `c25008e3`:

- `pnpm run check`: exit 0. Test files 154 passed, 5 skipped; tests 3605 passed, 15 skipped.
- `bash scripts/smoke-test.sh`: exit 0.

## What the plan, the spec and earlier rounds got wrong

- The spec and round 3 treated the lost chain as a consequence of reading `V` through its premise. It followed only from giving `V` nothing else.
- The spec told every reader to use `createPremiseBoundResolver`. That evaluates the premise again and misses what steps concluded, so it could not give one shared value.
- The release notes described the chain as lost. They now compare with the last release; every "before" value in the premise-bound rows was produced by running `main`.

## Open, for the maintainer

**A rejected premise can prove a conclusion through the variable bound to it.** `V` is bound to `X → Y`, which the reader rejected; `V → B` is accepted; `X` and `Y` are true. On `main` `B` stays unknown. Here it comes out true and reached without assertion. Round 2 introduced this by letting a step read `V` through its premise, and the spec's definition of rejection says a rejected premise cannot be used to prove anything. The likely fix is for `V` to take nothing from a struck premise, only what accepted steps write. That would also change what premise evaluation on `main` gives, where a struck premise is still read through `V`, so it was not chosen here. Until it is decided, the release notes' line that rejecting a step is unchanged is not true of this case.

## Records changed

`spec/spec.md`, `plan/plan.md`, and a new QA plan, `comments/20261203T134020Z.md`, replacing `20261203T061715Z.md`. `capabilities.yaml` is unchanged.
