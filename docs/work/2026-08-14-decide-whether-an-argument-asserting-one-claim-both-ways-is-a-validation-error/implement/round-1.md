# Implement round 1

Answers no rejection: this is the first round.

## What was done

Commits on `fix/contested-claims-and-token-usage`, after the move commit `e1315f68`:

- `a69406d8` Report claims an evaluation holds both true and false (plan steps 1-3)
- `46957128` Record contestedClaimIds in the API surface (plan step 4)
- `ef3c3637` Document the contested-claims roll-up (Documentation Sync)

1. **Test builder** (`test/evaluation/fixtures.ts`). `TBuildArgumentInput.extraVariables` binds a further variable `var-<name>` to an existing claim `claim-<claim>`. It freezes the claim until the requested version exists, then calls `engine.addVariable`, and registers the name so `v(name)` resolves to it. `pnpm run typecheck` passed with no test using it yet.

2. **Failing tests first** (`test/evaluation/contested-claims.test.ts`, eight tests, one per spec criterion 1-8). Run against the unchanged code with `pnpm exec vitest run test/evaluation/contested-claims.test.ts`, all eight failed on the new field:

   ```
   × reports a claim whose two variables are answered true and false
     AssertionError: expected undefined to deeply equal [ 'claim-A' ]
   × reports a claim whose second variable is derived the other way
     AssertionError: expected undefined to deeply equal [ 'claim-A' ]
   × reports the claim of a variable that is itself contested
     AssertionError: the given combination of arguments (undefined and string) is invalid for this assertion
   × does not report agreeing or partly unknown claims   expected undefined to deeply equal []
   × is always present, with diagnostics on or off       expected undefined to deeply equal []
   × counts two versions of one claim as one claim       expected undefined to deeply equal [ 'claim-A' ]
   × ignores a variable no premise names                 expected undefined to deeply equal []
   × lists contested claims in sorted order              expected undefined to deeply equal [ 'claim-M', 'claim-Z' ]
         Tests  8 failed (8)
   ```

   Criterion 9 asks that the aggregate assertions in tests 1 and 2 also hold before the change. I checked this with a throwaway copy of the file with the `toEqual(["claim-A"])` lines removed (`pnpm exec vitest run … -t "answered true and false|derived the other way"`): `Tests 2 passed | 6 skipped`. The copy was deleted afterwards.

3. **The roll-up** (`src/lib/types/evaluation.ts`, `src/lib/core/evaluation/argument-evaluation.ts`). The type gains `contestedClaimIds?: string[]`, documented after `contestedVariableIds`. `evaluateArgument` computes it straight after `contestedVariableIds`. For each claim-bound variable in `referencedVariableIds`, it takes `propagation.variables[id] ?? null` and joins it into a map keyed by `claimId` with `joinKnowledge`. It then emits the claim ids whose join is `CONTESTED`, sorted, and returns them beside `contestedVariableIds`. The comment above both fields now says both are reported unconditionally. All eight tests then passed.

   **Checking the tests catch plausible wrong fixes**, with each mutation reverted afterwards:
   - Iterating every assigned variable (`Object.keys(propagation.variables)`) instead of `referencedVariableIds`: `× ignores a variable no premise names`, 1 failed / 7 passed.
   - Keying the map by `claimId@claimVersion`: `× counts two versions of one claim as one claim`, 1 failed / 7 passed.

   One slip while doing this: my first revert used `git checkout` on the source file, which also threw away the uncommitted implementation. I restored it from a copy taken just before the mutations and re-ran the suite (`Tests 8 passed (8)`). No other file was affected.

4. **API surface.** The first `pnpm run build` failed as expected: `new in the docs: Property lib.TCoreArgumentEvaluationResult.contestedClaimIds`. Then `pnpm run api-surface:update`. `git diff 839c4cbc -- docs/api-surface.txt` is exactly one added line, `+Property lib.TCoreArgumentEvaluationResult.contestedClaimIds`, and the second `pnpm run build` passed (exit 0).

## Documentation Sync

Every entry was evaluated:

- `docs/api-reference.md` [Public-API]: fired. Added a `contestedClaimIds` row after `contestedVariableIds` in the evaluation-result table, and a sentence after "Read `contestedVariableIds`, never the aggregates…".
- `skills/proposit-core/docs/*.md` [Public-Engine-API]: fired for `evaluation.md`, which gains a result-table row. `pipelines.md` and the others describe nothing that changed.
- `src/lib/core/interfaces/argument-engine.interfaces.ts` [Public-Engine-API]: the signature is unchanged, but the `evaluate` JSDoc describes `CONTESTED`, so it gains one sentence naming both contested lists.
- `docs/release-notes/upcoming.md` [Public-API]: fired. Created, with an `## Added` entry in the style of `v6.0.3.md`.
- `docs/changelogs/upcoming.md` [Any-Code-Change]: fired. Created, with an `## Added` entry.
- `skills/proposit-core/SKILL.md` [Public-API]: not fired. There is no new concept, entry point or export, and its "four values" note stays true.
- `README.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md` [Public-CLI-API]: not fired. No command, flag or text output changed. The `--json` output gains the field through the result object.
- `README.md#invalid-constructions` [Validation-Rules]: not fired. No rule, error or code was added.
- `AGENTS.md` [Routing]: not fired. There is no new easy-to-violate invariant, and "A claim may bind more than one variable" already covers why grouping is by claim. There is no new doc route.
- The other interface and library JSDoc entries and `examples/arguments/*.yaml`: not fired. No signature or schema changed.

## Test result (run just now, at `ef3c3637`)

`pnpm run check` exited 0:

```
 Test Files  152 passed | 5 skipped (157)
      Tests  3388 passed | 15 skipped (3403)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
```

`bash scripts/smoke-test.sh` exited 0 (`SMOKE TEST PASSED`). Its output contains `"contestedClaimIds": []`, from the `analysis evaluate --json` call in section 9e, which is the plan's CLI verification.

## What the plan or spec got wrong

- **Plan, test 3:** it said to check that "every claim in `contestedClaimIds` is the claim of some variable in `contestedVariableIds`". The test asserts the stronger, equivalent form for that argument: the set of contested variables' claims, sorted, equals `contestedClaimIds`. This works because each claim there has one variable.
- **Plan, test 1's aggregates:** they were to be "read off the first run". I wrote them by hand instead (`conclusionTrue` true, `isAdmissibleAssignment` false because the constraint `A2 ∧ B` is false, `premisesHoldConclusionFalse` false, `premiseSetSatisfiable` true), then confirmed them against the unchanged code as step 2 describes.
- **Plan, step 2's "done when":** it predicted that tests 4, 5 and 7 fail on `toEqual([])` and the rest on their claim list. That held. Test 3 failed earlier than predicted, on `toContain` against `undefined`; it is still a failure on the new field.
- The spec needed no correction.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change, and none was made.
