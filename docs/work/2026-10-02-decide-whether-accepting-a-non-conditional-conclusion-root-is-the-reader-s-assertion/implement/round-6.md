# Implement round 6

Carries out decisions P and Q in the spec, the maintainer's answers of 2026-12-03. The first answers the question round 5 left open. No review has run since round 1 of review, so rounds 2 to 6 together answer `review/round-1.md`.

## What was done

Commits: `76883332` (spec, plan and QA plan) and `e2bb6832` (code, tests, documentation).

1. **Tests first.** Two new blocks in `test/evaluation/conditional-inference.test.ts`: "the contradiction check and a variable bound to a rejected premise" and "a variable bound to a rejected conclusion". Of the first 12 tests, 7 failed on the unchanged code, each on the value it names. The other 5 guard results that must not change (`V` with `¬V`, two kinds of coupling, a nested rejection, a derivation premise). Each of those 5 was seen to fail when the code was deliberately broken in a scratch copy. Two more tests were added after the code: a variable the caller pins `true`, and the effect under "Open" below. Both fail on the previous code (`9af2c0e0`), run in a scratch copy.
2. **The search** (`satisfiability.ts`, `premise-resolver.ts`): a premise-bound variable listed in `freeVariableIds` is a column, read from the row. Its premise is not followed, so that premise's variables neither join the group nor count toward the ceiling.
3. **The closure** (`propagation.ts`): a new option, `unreadPremiseIds`, for premises a bound variable takes nothing from. The conclusion is listed there and not in `excludedPremiseIds`, which would also drop its own accepted steps.
4. **`evaluateArgument`** works out the rejected premises once: the struck ones, plus the conclusion when its root is rejected. The search, the closure and the attribution reruns all use that set.
5. **Documentation sync**, by hand against the list in the stage prompt; the `documentation-sync` skill was not invoked. Updated: `AGENTS.md` (two invariants), `docs/api-reference.md`, both `upcoming.md` files, `skills/proposit-core/docs/evaluation.md`, JSDoc, and `docs/api-surface.txt` (one new line, `unreadPremiseIds`). `EVALUATION_RULES_VERSION` stays 1, because it has not been released.

The `brain-style` skill could not be invoked in the session; its TypeScript document was read from disk.

## Test result

Run on the content committed as `e2bb6832`:

- `pnpm run check`: exit 0. Test files 154 passed, 5 skipped; tests 3626 passed, 15 skipped.
- `bash scripts/smoke-test.sh`: exit 0.

## What the plan, the spec and earlier rounds got wrong

- The documentation said that rejecting the conclusion's root changes no other field. That is now true only when no variable is bound to the conclusion premise.
- A caller of `isPremiseSetSatisfiable` or `findSatisfyingAssignment` who lists a premise-bound variable in `freeVariableIds` now gets a free variable. Before, it got a column that the search then ignored. The release notes say so.

## Open, for the maintainer

**Rejecting the conclusion can turn the conclusion true.** It follows from P and Q together. The conclusion is `X ∧ Y`, and `V` is bound to it. `V`, `¬X` and `A → Y` are accepted, and `A` and `X` are true. With the conclusion accepted, `V` and `¬X` contradict each other, nothing is inferred, and the conclusion is unknown. With it rejected, `V` is free, `Y` is inferred, and `conclusionTrue` is true, beside `conclusionInferenceRejected: true`. On `main` it is unknown both ways. It was built as the decisions say, and one test pins it.

## Records changed

`spec/spec.md`, `plan/plan.md`, and a new QA plan, `comments/20261203T151011Z.md`, replacing `20261203T145550Z.md`. `capabilities.yaml` is unchanged.
