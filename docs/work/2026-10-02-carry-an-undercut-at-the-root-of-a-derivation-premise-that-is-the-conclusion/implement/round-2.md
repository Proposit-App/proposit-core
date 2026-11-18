# Implement round 2

Code commit: `19cbc8ef` on `fix/carry-conclusion-derivation-undercut`.

## Rejections answered

`review/round-1.md`, defects A and B.

## What was done

1. **Failing test first.** `test/core/response-rebase.test.ts`, in "a change of what an answer on the link carries is a change of position": a new builder `withConclusionOfType` makes the conclusion premise `implies(and(S, T), D)` either as a freeform premise or as a derivation premise deriving D, with the same expression ids (the test asserts the root's id is equal in both). Two cases, "the root of a conclusion that changes from a freeform premise to a derivation premise" and "… from a derivation premise to a freeform premise". A response undercuts the root, and `classifyBindings` must report `{ status: "changed", reasons: ["position"] }`. Run against the round-1 code (`4f65129c`), both failed with the result the reviewer saw:

    ```
     ❯ test/core/response-rebase.test.ts (53 tests | 2 failed | 51 skipped) 19ms
           × the root of a conclusion that changes from a freeform premise to a derivation premise 16ms
           × the root of a conclusion that changes from a derivation premise to a freeform premise 2ms
    -   "reasons": [
    -     "position",
    -   ],
    -   "status": "changed",
    +   "status": "unchanged",
    ```

2. **Defect A fix.** `bindingPositionOf` (`src/lib/core/response/fingerprint.ts`) now labels the root of a derivation premise that is the conclusion `derivationConclusionRoot`, distinct from both `conclusionRoot` and `inDerivation`. Every refinement now splits one position class in two, so two expressions in different classes always get different labels; the doc comment says so and why the root is not merged with `conclusionRoot`. The label is internal: it is only compared in `rebase.ts`, and the public `positionClassOf` and `TPositionClass` are unchanged. Both new tests went green, and the round-1 into/out-of tests stayed green (`146 passed` across the rebase and carry files). The plausible wrong fix for this pin is the round-1 code itself (mapping to `conclusionRoot`), which is what step 1 ran against.

3. **Defect B and the wording.** `position` now says it fires in exactly one of three ways: the position class differs; the expression is `nested` in both versions and its premise is the conclusion in one but not the other; or it is `inDerivation` in both and is the root of that premise while the premise is the conclusion in one version but not the other. Updated in:
    - `docs/api-reference.md`, the `position` bullet under `classifyBindings`;
    - the `TBindingChangeReason` JSDoc in `src/lib/types/response.ts`;
    - the `compareSubtrees` and `classifyBindings` doc comments in `src/lib/core/response/rebase.ts`, which described the same rule and had the same gap.

    Also in `src/lib/types/response.ts`: the `TPositionClass` doc said `conclusionRoot` is "the root of the conclusion premise", which is false for a derivation conclusion (`positionClassOf` returns `inDerivation` there). It now adds "when that is not a derivation premise".

4. **Changelog.** `docs/changelogs/upcoming.md`'s second entry said `bindingPositionOf` counts the root as `conclusionRoot`; it now names the separate label, why, and the wording change. `docs/release-notes/upcoming.md` says only that rebasing notices the conclusion role moving, which is still true; unchanged.

## Test result

`pnpm run check`, run just now on the committed tree (after `pnpm run prettify`), exit 0:

```
 Test Files  148 passed | 5 skipped (153)
      Tests  3338 passed | 15 skipped (3353)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
[info] html generated at ./docs/api
[info] json generated at ./.typedoc/api.json
```

`docs/api-surface.txt` is unchanged; the API-surface check passed.

## What the plan or spec got wrong

The plan's step 5 (followed in round 1) mapped the derivation conclusion root to `conclusionRoot`. That merged two position classes and so reversed an existing `position` result for a conclusion premise changing between freeform and derivation. The right shape is a separate label; the plan's intent (report the conclusion role moving on a derivation root) is unchanged. The `TPositionClass` doc's `conclusionRoot` line was already imprecise before this item and is fixed here.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change.

## Autonomous decisions

- Defect A fix: code (own internal label) rather than doc rewording. Reviewer leaned code; coordinator agreed; chosen because it keeps the published contract true and changes no existing result.
- Also corrected the `TPositionClass` `conclusionRoot` description and the two `rebase.ts` doc comments describing `position`, since they had the same gap as the JSDoc the review named.
