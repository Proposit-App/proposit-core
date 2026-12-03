# Implement round 1

The first implement round. It answers no rejection: there is no earlier review or qa round.

## What was done

Commit on `feat/root-acceptance-attribution`: `6fb707ec` Only accepted conditionals infer, forward only, and a reader's values always win.

1. **New behaviour tests, seen failing first.** `test/evaluation/conditional-inference.test.ts` (new, 69 tests) holds the case table (one test per spec row 1-20, with rows 10/10b/10c and 17's two inputs folded as the spec lists them), non-conditional acceptances at a root, nested in a conditional's antecedent and nested under a conjunction, forward-only inference, reader values, the conflict field, order independence (300 fresh builds plus a reversed build per input) and attribution gating. `test/grammar/derivable.test.ts` gains a `D-8` block (17 tests). On the unchanged code the two files gave 58 failed, 53 passed. Every case-table test failed, all twelve non-conditional tests, every forward-only test except the `iff` forward cases, every conflict test, four of the six reader-value tests, the first attribution test, and the four `D-8` Invalid cases plus the conclusion-premise test. Passing on the unchanged code: the `D-8` Valid and derivation cases, the "never throws" case, the `iff` forward cases, the second attribution case, all ten order-independence tests (the old closure was order-independent too), and three reader-value tests whose reader-assigned variables the old rules happened not to write into (`(¬C) ∧ Q` with `C` true, where the old `and` rule wrote only into `Q`; `A → B` with `B` false, where modus tollens wrote only into `A`; and the explicit-`null` case). Those three pin the reader set against future rules rather than this change. The order-independence tests were proved by changing the new closure to let the first derived value win: the two-inferences input went red; the change was reverted.
2. **Propagation restricted.** `src/lib/core/evaluation/propagation.ts`: the loop acts only on an accepted `implies` or `iff`; the `not`, `and`, `or`, `xor` cases and both backward directions are gone. `writeConsequent` replaces `resolveLeafVariableId` and `mergeIntoChild`; it writes through a variable or a negated variable and declines any write into the reader set (`readerAssigned`, fixed before the run). The shape test is `resolveConsequentTarget` in the new `src/lib/core/evaluation/consequent.ts`, beside `resolveInferenceRoot`. The doc comment was rewritten. With the new test files excluded, exactly the 20 tests the spec lists failed, in the six files it names.
3. **Old tests rewritten** to the new behaviour, each saying why: five in `operator-decisions.test.ts` (plus two new ones: a conditional contradicting the reader, and two conditionals contesting an unknown variable; the `iff` test is retitled to left-to-right), two in `evaluation.test.ts` (one becomes two), six in `confluence.test.ts` on the fixture `A → X`, `B → ¬X`, one in `contested-claims.test.ts`, one in `response-carry.test.ts` (retitled), and `xor-propagation.test.ts` replaced by `xor-acceptance.test.ts` (`git mv`, one test). No grammar, core or integration test with a compound consequent expected a clean `validate`; none needed rewriting.
4. **`D-8`.** `"D-8"` in `GrammarRuleCodeSchema`; `validateD8` in `derivable.ts`, added to `validateDerivable`. It skips derivation premises and reports the consequent.
5. **`acceptanceConflicts`.** `TCoreAcceptanceConflict` and the field in `src/lib/types/evaluation.ts` (exported through the existing `export *`); `collectAcceptanceConflicts` in `argument-evaluation.ts`. The trigger and written value use the closure's own rules over the propagated assignment (`evaluateSubtree`, the same evaluator); `acceptedPremiseFalse` reads the premise evaluation's `rootValue`. `docs/api-surface.txt` gained 16 lines: the type, its members and the field.
6. **`canDerive`** counts only an accepted `implies`/`iff`. Carrying's stated reasons updated in `carry.ts` and `response.ts`; behaviour unchanged.
7. **Documentation sync** (one pass at the end, every entry evaluated). Fired and updated: `docs/api-reference.md` (meaning of accepting and rejecting, a new "Where values are inferred" section replacing the old divergence paragraph, `CONTESTED`, the facts table with `acceptanceConflicts` and a `TCoreAcceptanceConflict` table, `claimAttribution`, the conclusion-step paragraph, carrying, `mergeCarriedInput`, provenance, the grammar-code lists); `docs/Proposit_Grammar.md` (§2.1 Derivable definition, a `D-8` section in §3.3, the §6.2 code list); `README.md` and `README.md#invalid-constructions` (operator decisions, the CLI `set-operator` text, the `IFF` derivation-root note, a `D-8` row); `AGENTS.md` (two invariants rewritten, one added, the carrying entry's last sentences); `src/lib/types/evaluation.ts` JSDoc; `skills/proposit-core/docs/evaluation.md` (decisions, `CONTESTED`, the `A → C`/`A → ¬C` example now contests `C`, table rows); `skills/proposit-core/docs/grammar.md` (`D-8` row); `skills/proposit-core/SKILL.md`; `skills/proposit-core/docs/building-arguments.md` (carrying bullet); `CLI_EXAMPLES.md` (what accepting does); `docs/release-notes/upcoming.md` (stored result fields change, before/after for rows 1, 9, 13, 15, 19, 20, rewrites as conditionals, the new field, `D-8` and Derivable-gating consumers; no version); `docs/changelogs/upcoming.md`. A comment in `src/cli/commands/graph.ts` was corrected too. Not firing: `skills/proposit-core/docs/cli.md`, `scripts/smoke-test.sh` (the CLI prints no conflict list; the smoke test passes unchanged), the interface JSDoc files and the library JSDoc files (no signature changes), `examples/arguments/*.yaml` (no schema change; `test/cli/examples.test.ts` passes unchanged, so no example's expected value moved). The criterion 12 search was run over `AGENTS.md`, `README.md`, `docs/api-reference.md`, `docs/Proposit_Grammar.md`, `src/` and `skills/`; every remaining hit is correct under the new rules.

Self-review against the shipped-code rule: no new comment, test title or string names the item, a row, a step or a decision letter.

## Test result

Run just now on `6fb707ec` plus this round file:

- `pnpm run check`: exit 0. `Test Files 153 passed | 5 skipped (158)`, `Tests 3539 passed | 15 skipped (3554)`; typecheck, lint, build and the API-surface check pass.
- `bash scripts/smoke-test.sh`: exit 0, `SMOKE TEST PASSED`.
- `pnpm exec vitest run test/cli/examples.test.ts`: 29 passed.

## What the plan or spec got wrong

Each is corrected in place in the document, marked "Corrected at implement".

- **Spec, note on `claimAttribution`:** it listed rows 1-4 as going from `{}` to omitted. Row 1 accepts `M → N`, so attribution is still computed and stays `{}`. The note now says rows 2-4; the row 1 test asserts `{}`.
- **Plan step 1, casts:** the casts were skipped; vitest does not type-check, so the two new test files failed `typecheck` until steps 4-5, with nothing committed in between.
- **Plan step 1, expected pass list:** rows 7, 8, 12, 13 and 17 failed as whole tests, since each asserts `acceptanceConflicts` in the same test. The order-independence tests passed on the unchanged code, since the old closure was order-independent too; they were proved red by breaking the new closure instead.
- **Plan step 3, contested-reader tests:** "an `assignmentContradicted` entry" does not fit two of the three. The `operator-decisions` test is built on an accepted `and`, which infers nothing, so it lists `acceptedPremiseFalse` (a separate `A → B` test lists `assignmentContradicted`). The `evaluation.test.ts` test calls `propagateOperatorConstraints`, which returns no conflict list.
- **Plan step 3, confluence "every aggregate reads clean":** under the new rules every premise that writes a contested variable itself evaluates contested, so no aggregate can read `true` while one exists. The test is rebuilt as "reports a contested variable that every aggregate hides": a third supporting premise the reader's values make false turns the supporting aggregate plain `false`. The point is kept, but the aggregate reads `false`, not `true`, and the conflict list holds that third premise's entry. `docs/api-reference.md` and the `contestedVariableIds` JSDoc now say a contested value can hide behind a `false` aggregate.
- **Plan step 5, API surface:** the surface file does not list union members, so the `D-8` literal does not appear in its diff.
- **Plan step 7, entries not firing:** `CLI_EXAMPLES.md` said accepting any operator "propagates constraints to unknown variables", and `SKILL.md` lines 38-39, `building-arguments.md`'s carrying bullet, `grammar.md`'s code table, `README.md`'s "two-way-propagation" note and a `graph.ts` comment all described the old rules. All were corrected.

Nothing in the spec's decisions A-J or the four confirmed points turned out impossible to build as written.

## Records changed

- `capabilities.yaml`: unchanged (empty); this project records no capabilities and no taxonomy entry changes, as the spec says.
- `spec/spec.md` and `plan/plan.md`: the corrections above.

## Rejections answered

None; this is the first round.
