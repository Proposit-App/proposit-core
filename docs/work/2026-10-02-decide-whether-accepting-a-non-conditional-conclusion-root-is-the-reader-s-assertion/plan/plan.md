# Plan: only conditionals infer, and a reader's values always win

The spec follows the maintainer's decisions A-J of 2026-12-02. The maintainer confirmed the spec's four proposals on 2026-12-02: the third conflict kind `acceptedPremiseFalse` is kept, `D-8` sits at the Derivable tier and covers the conclusion premise, and a compound antecedent gets one entry naming the whole left side. Line numbers refer to the branch point, commit `5099eca6`.

This is a decided change of behaviour rather than a bug fix. Each changed case is still written first and seen failing on the unchanged code, so the tests prove the change rather than just describe it.

All TypeScript follows the `brain-style` skill (TypeScript sub-skill). Test titles and code comments describe behaviour, and never name this item, its stages or its review rounds.

## Steps

1. **Write the new behaviour tests and see them fail.**

   File: `test/evaluation/conditional-inference.test.ts` (new). It builds arguments with `buildArgument` and the operators from `./fixtures.js`. Whole-premise decisions come from `canonicalizeOperatorAssignments(ctx, { premiseScope: { [premiseId]: "accepted" } })`, with `ctx` built as `evalCtxFrom` does at `test/core/operator-decisions.test.ts:565-579`. Ids of nested operators come from `getChildExpressions`.

   It contains:
   - **`describe("the case table")`:** one `it` per row 1-20 of the spec, asserting the "Proposed" `conclusionTrue`, `conclusionAttribution`, `contestedVariableIds` (mapped to variable names) and the exact `acceptanceConflicts` entries. Row 9 also asserts the premise's `rootValue` (`false`). Row 13 also asserts `struckPremiseIds` and `survivingSupportingPremiseCount` (0). Rows 5 and 6 assert one `D-8` violation from `validate("derivable")`; the other rows assert none.
   - **`describe("an accepted step that is not a conditional derives nothing")`:** spec criterion 2.
   - **`describe("inference runs left to right only")`:** criterion 3.
   - **`describe("inference never changes a value the reader assigned")`:** criterion 4, including the explicit-`null` case.
   - **`describe("conflicts between the reader and an accepted premise")`:** criterion 5: always present, not gated, struck and undecided-root premises left out, sorting, and the suppression case.
   - **`describe("the closure gives one answer whatever the order")`:** criterion 7, using 300 fresh builds and the premises added in reverse, as `test/evaluation/confluence.test.ts:60-140` does.
   - **`describe("claim attribution needs an inference")`:** criterion 8.

   File: `test/grammar/derivable.test.ts`: a `describe("D-8")` block for criterion 6, following the file's existing per-rule blocks.

   `acceptanceConflicts` and the `D-8` code do not exist yet. Read the field through a cast and compare the code as a plain string in this step, so the files type-check; step 5 removes the casts. (At implement the casts were skipped: vitest does not type-check, so the new files were left failing `pnpm run typecheck` until steps 4 and 5 added the field and the code, and nothing was committed in between.)

   Done when, on the unchanged code, `pnpm exec vitest run test/evaluation/conditional-inference.test.ts test/grammar/derivable.test.ts` gives the lists below. (Corrected at implement: rows 7, 8, 12, 13 and 17 failed as whole tests, because each asserts `acceptanceConflicts` in the same test; and the order-independence tests passed, because the old closure was order-independent too. Those were proved by making the new closure let the first derived value win, which turned the two-inferences case red, and reverting.)
   - **pass:** rows 7, 8, 12, 13 and 17 apart from their `acceptanceConflicts` assertions; the `iff` forward cases of criterion 3; the second case of criterion 8; the existing `derivable.test.ts` tests; the `D-8` "Valid" cases (no violation is reported because the rule does not exist);
   - **fail:** everything else.

   Record the failing list in the implement notes.

2. **Restrict propagation to forward `implies`/`iff` and fix the reader's values.**

   File: `src/lib/core/evaluation/propagation.ts`.
   - In the loop (lines 263-425), act only on an accepted `implies` or `iff`. Delete the `not`, `and`, `or` and `xor` cases (lines 282-370) and the `xor` comment.
   - In the `implies` case, delete the backward half (lines 386-395). In the `iff` case, keep only the left-to-right direction.
   - `userAssigned` (lines 209-214) becomes the reader set, with a comment saying inference never writes into it. Compute it after `withheldVariableIds` is applied, as today.
   - Replace `resolveLeafVariableId` and `mergeIntoChild` (lines 176-193 and 229-254) with one consequent write. It looks through formula nodes; at a variable it writes the value; at `not` over a variable (through formula nodes) it writes the opposite value (`CONTESTED` stays `CONTESTED`); at anything else it writes nothing. At the variable it returns without recording anything if the variable is in the reader set, and otherwise records the step and joins the value. It returns whether the variable gained a truth component. Export the shape test ("is this consequent a variable or a negated variable, and which variable and polarity") from a small module, `src/lib/core/evaluation/consequent.ts`, so step 4's validator and step 5's conflict check use the same definition.
   - Rewrite the doc comments at lines 24-64 to say: only accepted `implies`/`iff` steps derive values, forward only; they fill only variables the reader left unknown; a consequent must be a variable or a negated variable, and any other consequent receives nothing; `CONTESTED` arises only when two steps fill the same unknown variable both ways; why the run is still monotone and order-independent (the reader set is fixed for the whole run). Delete the paragraph "A reader's own assertion takes part in the merge". Keep the axiom paragraph, reworded: an axiom is in the reader set, so it is never contested.

   Done when `pnpm exec vitest run`, with step 1's files excluded, fails exactly the 20 tests listed under Risks in the spec, each for the old behaviour it pins, and `pnpm run typecheck` passes. If any other test fails, check it against the spec's Design before adding it to step 3's list.

3. **Rewrite the tests that pinned the old behaviour.**

   Files: `test/core/operator-decisions.test.ts`, `test/core/evaluation.test.ts`, `test/evaluation/confluence.test.ts`, `test/evaluation/contested-claims.test.ts`, `test/evaluation/xor-propagation.test.ts`, `test/core/response-carry.test.ts`.
   - **Removed-rule tests** (`and`, `or`, `not` accepted; "propagates accepted AND"; "implies accepted, consequent false -> antecedent derived false") become "derives nothing" tests on the same inputs. The modus tollens one also asserts the `antecedentUnresolved` entry once step 5 lands.
   - **`xor-propagation.test.ts`**: its five parity tests become one test that an accepted `xor` derives nothing, and the file is renamed `xor-acceptance.test.ts` (`git mv`).
   - **Tests where a step contests a reader's value** ("a granted step contradicting the reader's assignment contests it", "merges a granted step with a contradicting reader assignment", "contests a reader assertion a granted step contradicts"): each becomes two tests. One asserts that the reader's value stands and an `assignmentContradicted` entry is listed. One rebuilds a conflict between two inferences (`A → C` and `A → ¬C`, `A` true, so `C` is contested), which keeps the merge covered. (Corrected at implement: the first of these is built on an accepted `and`, which infers nothing, so its rewrite lists `acceptedPremiseFalse`, and a separate `A → B` test lists `assignmentContradicted`; the second calls `propagateOperatorConstraints`, which returns no conflict list, so its rewrite asserts only that the reader's value stands; the third's two-inference partner is the rebuilt confluence fixture.)
   - **`confluence.test.ts`**: its conflicting chain (`A → X`, `X → F`, `A` true, `F` false) relies on the contrapositive. Rebuild the file's shared fixture on two premises whose consequents meet: `A → X` and `B → ¬X`, with `A` and `B` true, so `X` is contested by two steps while `A` and `B` stay `asserted`. Each of its six tests keeps its point on the new fixture ("reports contested variables even when every aggregate reads clean" keeps showing that only the contested list records that conflict). (Corrected at implement: under the new rules every premise that writes a contested variable itself evaluates contested, so no aggregate can read `true` while one exists. The test is rebuilt as "reports a contested variable that every aggregate hides": a third supporting premise the reader's values make false turns the supporting aggregate plain `false`, which hides the contested one; that premise's own `assignmentContradicted` entry is the only conflict listed, and `X` is recorded only in `contestedVariableIds`.)
   - **`contested-claims.test.ts`**, "reports the claim of a variable that is itself contested": rebuilt on the same two-inference shape.
   - **`response-carry.test.ts`**, "a carried value the argument's accepted steps contradict comes out contested": now expects the carried value to stand and an `assignmentContradicted` entry. Retitle it to say so.
   - **Grammar tests**: run `pnpm exec vitest run test/grammar test/core test/integration` and record any test whose argument has a compound consequent and expects a clean `validate("derivable")` or `validate("presentable")` (after step 4 it will not be clean). Rewrite each argument's consequent to a variable unless the test is about compound consequents.

   Done when `pnpm exec vitest run` passes apart from the `acceptanceConflicts`, `D-8` and `canDerive` assertions, which steps 4-6 finish.

4. **Add grammar rule `D-8`.**

   Files:
   - `src/lib/grammar/types.ts`: add `Type.Literal("D-8")` to `GrammarRuleCodeSchema` and update the comment "(D-1..D-6 — 'D-7' reserved)".
   - `src/lib/grammar/validators/derivable.ts`: `validateD8`, using step 2's shape test. It skips derivation premises (`D-1` covers them) and premises whose root is not `implies`/`iff`, and reports `premiseId` and `expressionId` (the consequent). Add it to `validateDerivable`.

   Done when criterion 6's tests pass and `pnpm exec vitest run test/grammar` passes.

5. **Add `acceptanceConflicts`.**

   Files:
   - `src/lib/types/evaluation.ts`: the `TCoreAcceptanceConflict` union exactly as in the spec's Design, with JSDoc for each kind; the field `acceptanceConflicts?: TCoreAcceptanceConflict[]` after `contestedClaimIds`, documented as always present when `ok`, not gated, and sorted. Export the type from `src/lib/index.ts` beside the other evaluation types.
   - `src/lib/core/evaluation/argument-evaluation.ts`: compute it after the closure, from the propagated assignment, `assignment.variables` (the reader set: non-null values after withholding, the same rule the closure uses), the decisions and `struckIds`. For each premise not struck whose root is `"accepted"`: evaluate the antecedent and consequent with the same value reader the closure uses (`resolveValue`); apply the three conditions in the spec's order. (Corrected at implement round 2: neither reader resolved a premise-bound variable through its premise, as premise evaluation does. The check now passes premise evaluation's resolver to `evaluateSubtree`, and the closure's `resolveValue` reads such a variable through its premise. Step 10 replaces this.) Sort, and add the field to the returned result.

   Done when all of step 1's files pass after the casts are removed, `pnpm exec vitest run` passes, and `pnpm run api-surface:update` records exactly the new type and the new field (check the diff of `docs/api-surface.txt`). (Corrected at implement: the surface file does not list the members of a union type, so the `D-8` literal does not appear in it.)

6. **Count only conditional acceptances in `canDerive`, and update carrying's reasons.**

   - `src/lib/core/evaluation/argument-evaluation.ts`, lines 482-484: build one map from expression id to operator across `ctx.listPremises()`; `canDerive` is true when derivation is not suppressed and some accepted id is an `implies` or `iff`. Update the `claimAttribution` comment at lines 531-532.
   - `src/lib/core/response/carry.ts`, comment at lines 245-247, and `src/lib/types/response.ts`, the `nonConditionalRoot` text at lines 286-287: only an accepted conditional root is used to infer, and a reinforce says the step holds, so a reinforce elsewhere has nothing to carry. Behaviour unchanged.

   Done when criterion 8's tests pass, `pnpm run typecheck` passes and `test/core/response-carry.test.ts` passes.

7. **Documentation Sync.** Invoke the `tcw:documentation-sync` skill. These entries fire:

   - **`docs/api-reference.md`** [Public-API]:
     - line 332: what `"accepted"` and `"rejected"` mean, in the maintainer's terms;
     - line 368 ("Where `CONTESTED` comes from"): only two steps filling one unknown variable both ways contest it; a reader's value is never changed, and a conflict with it is listed in `acceptanceConflicts`. Replace the "accept `¬A`" example;
     - lines 370-377: only the forward `implies` and left-to-right `iff` rules remain; the `or` bullet and the divergence paragraph about disjunctive syllogism and the contrapositive go;
     - line 402 (the `contestedVariableIds` row), and new rows for `acceptanceConflicts` and its three kinds;
     - line 418: "its nested accepted operators keep propagating" goes;
     - line 1880: carrying's reasons; line 1894: the `mergeCarriedInput` sentence "A value the argument's accepted steps contradict comes out `CONTESTED`" now says the value stands and the conflict is listed;
     - lines 2097-2099: a derived value never overrides a reader's `true` or `false`; it may fill an explicit unknown;
     - the entries for `propagateOperatorConstraints` and `closeUnderAcceptedOperators`, and the grammar-code list if the page has one.
   - **`docs/Proposit_Grammar.md`**: a `#### D-8` section in §3.3 in the existing format (rule, Invalid, Valid, Validator); the §2.1 Derivable definition gains "and the consequent of every conditional premise"; the §6.2 code list gains `D-8`.
   - **`README.md#invalid-constructions`** [Validation-Rules]: a `D-8` row under "Premises — Evaluable / Derivable violations" (line 914).
   - **`README.md`** [Public-CLI-API]: search for "accepted" and "contested", and fix each claim about what accepting forces or what gets contested.
   - **`src/lib/types/evaluation.ts`** (public types' JSDoc): line 276; `contestedVariableIds` and `contestedClaimIds`; `claimAttribution` (lines 326-334); the `contestedBy` sentence at lines 404-410 about one component coming from the reader goes.
   - **`skills/proposit-core/docs/evaluation.md`** [Public-Engine-API]: lines 18-24 (what accepting and rejecting mean, forward only); line 40 (`CONTESTED`); the example at lines 73-87 (`C` is contested rather than `A`); the rows at lines 104-107, plus a row for `acceptanceConflicts`. If the skill lists grammar codes, add `D-8`.
   - **`AGENTS.md`** [Routing]:
     - rewrite "Constraint propagation merges, it never overwrites and never declines to write" (line 83): it now declines to write into a variable the reader assigned; two steps filling one unknown variable both ways leave it `CONTESTED`; order-independence rests on the reader set being fixed for the run and on triggers reading truth components;
     - rewrite "An operator decision is never a truth value" (line 81) to the maintainer's meaning;
     - rewrite the last sentence of the carried-values entry (line 86);
     - add one invariant: "**Only an accepted `implies` or `iff` infers, forward only, into a variable or negated-variable consequent the reader left unknown.**" It says why the reader set must be fixed, that `canonicalizeOperatorAssignments` accepts every nested operator (so any rule keyed on a nested operator fires on every whole-premise acceptance), and that a conflict with the reader is listed in `acceptanceConflicts`, never shown as `CONTESTED`.
   - **`docs/changelogs/upcoming.md`** [Any-Code-Change]: "Changed" (propagation rules, forward only, reader values fixed, `canDerive`) and "Added" (`acceptanceConflicts`, `TCoreAcceptanceConflict`, `D-8`).
   - **`docs/release-notes/upcoming.md`** [Public-API]: that stored result fields change (decision J), which inputs move, with before and after for spec rows 1, 9, 13, 15, 19 and 20; that reader values are never contested any more and where conflicts are reported instead; how to write an `or`-based, backward or compound-consequent inference as conditionals; the new field; `D-8` and its effect on a consumer that validates at Derivable before storing. The version is left for the maintainer.

   Entries evaluated and not firing:
   - `CLI_EXAMPLES.md`, `skills/proposit-core/docs/cli.md`, `scripts/smoke-test.sh`: they accept `implies` steps only, and the CLI prints no conflict list. Confirm in step 8. (Corrected at implement: `CLI_EXAMPLES.md` described accepting as "propagates constraints to unknown variables" for any operator, and was reworded. `skills/proposit-core/SKILL.md` lines 38-39, `skills/proposit-core/docs/building-arguments.md`'s carrying bullet, `skills/proposit-core/docs/grammar.md`'s code table, `README.md`'s "two-way-propagation" note on `IFF` derivation roots, and the contested comment in `src/cli/commands/graph.ts` also described the old rules and were corrected.)
   - The interface JSDoc files: no signature changes.
   - `examples/arguments/*.yaml`: no schema change, and no compound consequent (checked).
   - `skills/proposit-core/SKILL.md`: line 43 stays true. Re-read it in case it mentions contested values.
   - `proposit-core.ts`, `argument-library.ts`, `fork-library.ts`, `fork-namespace.ts`: untouched.

   Done when every listed file is updated and the search in spec criterion 12 finds no remaining wrong claim.

8. **Whole-repository check.**

   Done when:
   - `pnpm run check` passes;
   - `bash scripts/smoke-test.sh` passes after the build;
   - `test/cli/examples.test.ts` passes. It evaluates the example arguments, so if an expected value there moves, check it against the spec before updating it, and list it in the release notes.

9. **Split the unresolved entries out, report inert premises, and version the rules** (decisions K-M, added 2026-12-03; where earlier steps describe `antecedentUnresolved`, this step replaces them).

   - Tests first, in `test/evaluation/conditional-inference.test.ts` and the suites that pin conflict entries.
   - `src/lib/types/evaluation.ts`: the types, fields, constant and the `defaultVariableIds` option.
   - `src/lib/core/evaluation/argument-evaluation.ts`: one pass returns both lists.
   - `src/lib/core/argument-engine.ts`: `evaluateWithDefaults` passes `defaultVariableIds`.
   - Documentation Sync again, with the release-note points the first consumer's review asked for, and an `AGENTS.md` invariant saying when the rules version is raised.

   Done when spec criteria 1, 5 and 11 hold, and `pnpm run check` and the smoke test pass.

10. **Let an accepted step conclude a premise-bound variable** (decision N, added 2026-12-03; replaces round 3's choice that `A → V` infers nothing, and every earlier note here about reading such a variable through `createPremiseBoundResolver`).

    - Tests first, in `test/evaluation/conditional-inference.test.ts`: spec criterion 13. The test that pins the lost chain is replaced.
    - `src/lib/core/evaluation/propagation.ts`: drop a seeded value on a premise-bound variable, settle the ones the set values decide, and join the others' premise values in the main loop.
    - `src/lib/core/evaluation/argument-evaluation.ts`: premise evaluation, the report check and the attribution reruns read the closure's values. `evaluateSubtree` loses the `readVariable` argument added for the report check.
    - Documentation Sync again: the release notes compare with the last release, so the text about a lost chain goes.

    Done when spec criterion 13 holds, criteria 1-12 still hold, and `pnpm run check` and the smoke test pass.

11. **Take nothing from a rejected premise through a variable bound to it** (decision O, added 2026-12-03).

    - Tests first, in `test/evaluation/conditional-inference.test.ts`: the rejected-premise part of spec criterion 13.
    - `src/lib/core/evaluation/propagation.ts`: a variable bound to a premise in `excludedPremiseIds` reads nothing from it.
    - `src/lib/core/evaluation/argument-evaluation.ts`: pass only the struck premises there. Suppression passes no operator decisions instead of excluding every premise.
    - The satisfiability check does not change; the spec records the open question about it. (Step 12 replaces this.)
    - Documentation Sync again, including the release-notes line that says rejecting a step is unchanged.

    Done when spec criterion 13 holds, criteria 1-12 still hold, and `pnpm run check` and the smoke test pass.

12. **Free a variable bound to a rejected premise in the contradiction check, and treat a rejected conclusion the same way** (decisions P and Q, added 2026-12-03).

    - Tests first, in `test/evaluation/conditional-inference.test.ts`: the two new parts of spec criterion 13.
    - `src/lib/core/evaluation/satisfiability.ts` and `premise-resolver.ts`: a premise-bound variable listed in `freeVariableIds` is a column, read from the row.
    - `src/lib/core/evaluation/propagation.ts`: the option `unreadPremiseIds`.
    - `src/lib/core/evaluation/argument-evaluation.ts`: work out the rejected premises once, and use that set in the search, the closure and the attribution reruns.
    - Documentation Sync again, including every sentence saying that a rejected conclusion changes nothing else.

    Done when spec criterion 13 holds, criteria 1-12 still hold, and `pnpm run check` and the smoke test pass.

## Traceability

| Spec criterion | Steps |
| --- | --- |
| 1 (case rows) | 1, 2, 4, 5 |
| 2, 3 (non-conditionals derive nothing; forward only) | 1, 2 |
| 4 (reader values fixed) | 1, 2, 3 |
| 5 (`acceptanceConflicts`, `unresolvedAcceptances`) | 1, 5, 9 |
| 6 (`D-8`) | 1, 4 |
| 7 (order independence) | 1, 2 |
| 8 (`canDerive`) | 1, 6 |
| 9 (rejection unchanged) | 1 (rows 8, 12, 13), 2 (striking and conclusion-step suites unmodified) |
| 10 (carrying) | 3, 6 |
| 11 | 5, 8 |
| 12 | 7 |
| 13 (premise-bound variables) | 10, 11, 12 |

## Verification

- **The command-line view.** No automated test drives `analysis evaluate` on these inputs. QA runs the QA plan's scenarios by hand after `pnpm run build`. The CLI does not print `acceptanceConflicts`; the QA plan checks propagated values and premise values instead, and `validate` output for `D-8`.
- **Stored results in consumers.** Which stored results move for real users cannot be checked here. The release notes state the input shapes that move.
