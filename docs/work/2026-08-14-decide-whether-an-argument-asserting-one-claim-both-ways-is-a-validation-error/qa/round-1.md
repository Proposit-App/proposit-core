---
verdict: accepted
judges: 1
---

# QA round 1

This round runs the newest QA plan, the comment of 2026-12-02T20:22:38Z (`20261202T202238Z`), which replaces the one of 20:18:06.

## How the scenarios were run

Each scenario was run the way a consumer of the package would run it. A plain Node script imports the built package entry point (`dist/index.js`) and drives it through `ClaimLibrary`, `ArgumentEngine.addVariable`, `createPremise`, `addExpression` and `evaluate` only. It does not use the test helpers. The script is `scratchpad/qa-contested/run.mjs`, outside the repository.

Two builds were compared:

- **"New":** this branch's build from `pnpm run check` at `d5e2d053`. Every source change of this item is in it; later commits touch only `docs/work/`.
- **"Old":** a build of the pre-change commit `839c4cbc`. It was made in a scratch copy (`git archive`, then peggy and `tsc -p tsconfig.build.json`) and deleted afterwards.

`diff old.json new.json` shows that the only differences between the two runs are the added `contestedClaimIds` lines. Every other field compared is identical in every scenario: `ok`, `contestedVariableIds`, `conclusionTrue`, `isAdmissibleAssignment`, `survivingSupportingPremisesTrue`, `premisesHoldConclusionFalse` and `premiseSetSatisfiable`.

## Scenarios

**A — two variables of one claim, answered true and false: passed.** Claim A is bound by `var-A` (the conclusion) and `var-A2` (in the premise `A2 ∧ B`). The reader answers A true, A2 false and B true. New: `ok: true`, `contestedClaimIds: ["claim-A"]`, `contestedVariableIds: []`. Every aggregate is the same as the old build.

**B — one variable answered false, the other derived true: passed.** The premise is `P → A2`, accepted. The reader answers A false and P true. `assignment.variables["var-A2"]` is `true` (derived). New: `contestedClaimIds: ["claim-A"]`, `contestedVariableIds: []`.

**C — one variable forced both ways: passed.** The premises are `A → X` and `X → F`, both accepted. The reader answers A true and F false. `contestedVariableIds: ["var-A", "var-F", "var-X"]` is the same as the old build. The new `contestedClaimIds` is `["claim-A", "claim-F", "claim-X"]`: the variable `X` and its claim are both reported, along with the rest of the chain.

**D — two versions of one claim, answered oppositely: passed.** Claim A was frozen once so that version 1 exists. `var-A` is bound at version 0 and `var-A2` at version 1, answered true and false. New: `contestedClaimIds: ["claim-A"]`, so the claim is listed once.

**E — CLI JSON output: passed.** `bash scripts/smoke-test.sh` exited 0 (`SMOKE TEST PASSED`). Its log contains `"contestedClaimIds": [],` twice: at line 624, from section 9e's `analysis evaluate --json`, and again at line 1009 from a later evaluate.

## Should not change

- **Agreeing, unanswered and single-variable claims are not listed: passed.** In one argument, claim A's two variables are both true, claim B has one variable true and one unanswered, and claim C has one variable at false. `contestedClaimIds: []`.
- **The empty list is present with diagnostics off: passed.** The same argument evaluated with `includeDiagnostics: false` gives `contestedClaimIds: []`, an array rather than absent.
- **Every other evaluation field is as before: passed.** This is the old-versus-new comparison above, across all five evaluations. The full suite also passes with no existing test edited, as recorded in implement round 1.
- **The CLI's plain-text evaluate output is unchanged: passed.**
  - `git diff --stat 839c4cbc HEAD -- src/cli` is empty.
  - The smoke test's section 9e prints the same eight lines as before: `admissible`, `surviving support`, `struck premises`, `conclusion true`, `asserted by you`, `reached without`, `premises hold, conclusion false` and `premises satisfiable`. None of them mentions the new field.

## Not tested, as the plan states

- **A contested claim through the CLI:** no CLI command binds a second variable to an existing claim.
- **`checkValidity`:** it reports no contested fields.
- **Consumers' own detection code:** it lives outside this library.

None of these is a product change this item makes.

## Verdict

Accepted. Every scenario and every "should not change" check passed. The behaviour matches the request's decision: a claim-level roll-up beside `contestedVariableIds`, reported unconditionally, additive, with no verdict changing.
