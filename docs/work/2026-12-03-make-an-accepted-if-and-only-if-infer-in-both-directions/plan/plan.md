# Plan: an accepted "if and only if" infers in both directions

TypeScript follows the `brain-style` skill. Comments and test titles describe behaviour only.

## Steps

1. **Write the failing tests.** In `test/evaluation/conditional-inference.test.ts`, replace the three tests that assert `iff` does not run right to left, and add the spec's cases 1 to 17. In `test/evaluation/provenance.test.ts`, add criteria 3 to 6. In `test/grammar/derivable.test.ts`, add the `D-8` cases for `iff`. In `test/evaluation/attribution.test.ts`, add criterion 7. Done when the cases the spec marks "unchanged" pass, and the rest fail for the reason the spec gives. Commit the tests together with the step that makes them pass.

2. **Record where values come from without circles.** `src/lib/core/evaluation/propagation.ts`: run the closure in rounds, and work out `derivedBy` and `contestedBy` as the spec says, still with one-way `iff`. Done when the `implies` loop test and the single-entry `contestedBy` test pass, and no existing test fails.

3. **Attribute by claim.** `src/lib/core/evaluation/argument-evaluation.ts`: withhold every variable of a claim together, and count them all in the conclusion's `assertedByReader`. Done when `A2 → B` with `B → A` is no longer reached, and existing attribution tests pass.

4. **Infer in both directions.** `propagation.ts`: use one list of inference directions, from `src/lib/core/evaluation/consequent.ts`. `src/lib/grammar/validators/derivable.ts`: `D-8` uses the same list. `argument-evaluation.ts` and `src/lib/types/evaluation.ts`: the conflict and unresolved rules, and `inferredValue: boolean`. Run `pnpm run api-surface:update`. Done when every test from step 1 passes.

5. **Documentation Sync.**
   - `AGENTS.md`: the invariants on which steps infer and on propagation, plus the rule that provenance comes from the round a value first appeared in.
   - `docs/api-reference.md`: "Where values are inferred", "Where `CONTESTED` comes from", the result tables, the provenance types, attribution, and `canonicalizeOperatorAssignments` (`not` is left out, so accepting a premise whose root is `not` reports nothing).
   - `docs/Proposit_Grammar.md`, `README.md` (its "Invalid Constructions" row for `D-8` included), `CLI_EXAMPLES.md`, `skills/proposit-core/SKILL.md`, `skills/proposit-core/docs/evaluation.md` and `grammar.md`.
   - JSDoc in `src/lib/types/evaluation.ts`, `src/lib/core/review-helpers.ts`, `src/lib/core/interfaces/argument-engine.interfaces.ts` and `src/lib/grammar/validators/derivable.ts`.
   - `docs/release-notes/v6.1.0.md`: the rules, the before and after table, the rewriting advice and the field descriptions. `docs/changelogs/v6.1.0.md`. Not `upcoming.md`: this is part of the unpublished 6.1.0.
   - No change: `examples/arguments/*.yaml`, `scripts/smoke-test.sh` and `skills/proposit-core/docs/cli.md`, because no schema or command changes.

   Done when the search in criterion 8 finds no outdated sentence.

6. **Final checks.** `pnpm run check`, then `bash scripts/smoke-test.sh`. Write the implement round, commit and push.

## Verification

Tests cannot check the wording of the documents: read every hit of the criterion 8 search. Compare the release notes' "Before" column with the last published version, not with this branch.
