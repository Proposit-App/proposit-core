# Implement round 3

Code commit: `de4229f0` on `fix/carry-conclusion-derivation-undercut`.

## Rejections answered

`review/round-2.md`, defects 1 and 2.

## What was done

1. **Failing test first (defect 1).** `test/core/response-rebase.test.ts`, in "a change of what an answer on the link carries is a change of position": "a variable at the root of a derivation conclusion that gains sources above it is unchanged". It is the reviewer's probe: v3's conclusion is a derivation premise that is just `q` (deriving Q); v4's is `implies(and(S, T), q)`, also deriving Q, with `q` keeping its expression id (the test asserts the ids are equal). A response has a statement link on `q`, and `classifyBindings` from v3 to v4 must report `unchanged`. Run against the round-2 code (`1c935087`), before any fix:

    ```
     ❯ test/core/response-rebase.test.ts (54 tests | 1 failed | 53 skipped) 15ms
           × a variable at the root of a derivation conclusion that gains sources above it is unchanged 14ms
    AssertionError: expected 'changed' to be 'unchanged' // Object.is equality
          Tests  1 failed | 53 skipped (54)
    ```

    The assertion is on `status`, the field the label comparison writes through `reasons.add("position")`.

2. **Defect 1 fix.** `bindingPositionOf` (`src/lib/core/response/fingerprint.ts`) now gives `derivationConclusionRoot` only when the expression is an **operator** at the root of a derivation premise that is the conclusion. A variable, or a formula node, at that position keeps `inDerivation`, as at `59019808`. The doc comment says so and why: only an operator there carries a rejected final step. After the fix the new test passes (`Tests  1 passed | 53 skipped (54)`), and the rebase and carry files together pass (`Tests  147 passed (147)`), including the round-1 and round-2 pins (a derivation premise's root moving into and out of the conclusion role; a conclusion changing between freeform and derivation).

3. **Wording.** The third way `position` fires now says "the root operator of that (derivation) premise" in:
    - the `TBindingChangeReason` JSDoc in `src/lib/types/response.ts`;
    - the `position` bullet under `classifyBindings` in `docs/api-reference.md` (also "an undercut of a derivation premise's root operator" in the same sentence);
    - the `compareSubtrees` and `classifyBindings` doc comments in `src/lib/core/response/rebase.ts`, which state the same rule.

    Checked against the code: the labels are `freeformRoot`, `conclusionRoot`, `nested`, `nestedInConclusion`, `inDerivation`, `derivationConclusionRoot`. Each refinement splits one position class, so two labels differ exactly when the class differs, or both are `nested` and conclusion membership differs, or both are `inDerivation` and exactly one is an operator at the root of a derivation premise that is the conclusion. The three-way list is now exact.

4. **Defect 2.** The public `positionClassOf` doc comment now says "the root of the conclusion premise when that is not a derivation premise", matching `TPositionClass`.

5. **Changelog.** `docs/changelogs/upcoming.md`'s second entry now says "root operator" and that a variable at that root keeps `inDerivation`, so gaining sources above it is not reported. `docs/release-notes/upcoming.md` does not describe the label; unchanged. `docs/api-reference.md:1849` describes carrying an undercut, which is always on an operator; unchanged.

No planning language and no other repository named in the added lines.

## Test result

`pnpm run check`, run just now (after `pnpm run prettify`), exit 0:

```
 Test Files  148 passed | 5 skipped (153)
      Tests  3339 passed | 15 skipped (3354)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
[info] html generated at ./docs/api
```

`docs/api-surface.txt` is unchanged; the API-surface check passed.

## What the plan or spec got wrong

Round 2's fix (not the plan) labelled any root expression of a derivation conclusion, where only an operator there changes what an answer carries. The plan's intent, reporting the conclusion role moving on a derivation premise's root operator, is unchanged; no plan edit is needed.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change.

## Autonomous decisions

- A formula node at the root of a derivation conclusion also keeps `inDerivation`, as the coordinator's brief asked; only an operator is labelled.
