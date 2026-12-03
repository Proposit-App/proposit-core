# Implement round 2

Answers the rejection in `review/round-1.md`: the blocking defect (the conflict check read a premise-bound antecedent differently from premise evaluation) and the three items it asked to take in the same round (the closure never firing from a premise-bound antecedent, four missing order-independence inputs, the stale `conclusionTrue` phrase).

## What was done

Commit on `feat/root-acceptance-attribution`: `7e223fb7` Read a premise-bound variable through its premise in inference and the conflict check.

1. **Tests first, seen failing.** `test/evaluation/fixtures.ts`: `buildArgument` takes `premiseBoundVariables` (`{ name, premise }`), binding a variable to one of `premises` right after that premise is built. `test/evaluation/conditional-inference.test.ts` gains the block "an antecedent bound to a premise" (7 tests): premise `p0` is `C`, `V` is bound to it, `p1` is `V → B` (or `V ↔ B`), every premise accepted.
    - `C` true: `B` derived `true` from `p1`'s root with `fromVariableIds: [V]`, conclusion reached without assertion, no conflicts.
    - `V ↔ B`, `C` false: `B` derived `false`.
    - A chain where inference fills `C` (`A → C`, `A` true): `V` follows it and `B` becomes `true`.
    - The reader sets `V` itself `true`, `C` unknown: `B` stays unknown and the premise's `rootValue` is `null`, as premise evaluation gives it.
    - `C` false, `B` false (the reviewer's first probe): `rootValue` `true` and no conflicts.
    - `C` true, `B` false (the reviewer's second probe): `rootValue` `false` and one `assignmentContradicted` entry for `B` (assigned `false`, inferred `true`).
    - `C` unknown, `B` false: one `antecedentUnresolved` entry naming `V`, needed `false`.

   On the unchanged code: 6 failed, 1 passed (the last, which the old code already got right). The two conflict pins were also proved separately: with both fixes in place, changing the conflict check back to reading values straight from the propagated assignment turned the `C` false / `B` false test, the `C` true / `B` false test and the `↔` test red; the change was reverted.
2. **Conflict check (the blocking defect).** `collectAcceptanceConflicts` (`src/lib/core/evaluation/argument-evaluation.ts`) now reads every value through the resolver premise evaluation uses (`createPremiseBoundResolver` over the propagated assignment, the same instance the premise evaluations get). `evaluateSubtree` takes an optional `readVariable` argument for this; its only other caller (`claim-variables.ts`) is unchanged. Each entry now agrees with the premise's `rootValue`.
3. **Closure (the root cause).** Done. `closeUnderAcceptedOperators` (`src/lib/core/evaluation/propagation.ts`) reads a variable bound to a premise of the same argument through `readVariable`, which evaluates that premise's root over the closure's current values, the same rule as `createPremiseBoundResolver`; any other variable is read as before. So a step fires from a premise-bound antecedent once its premise holds, and a value seeded on the bound variable itself is ignored, as premise evaluation ignores it. Why the closure stays monotone and order-independent: the bound premise's value is a composition of the Belnap connectives over the current values, each monotone in the knowledge order, so it only gains truth components as the run learns more; the triggers still test truth components; writes are unchanged (joins, never into a reader-assigned variable). The expression index now holds every premise, so a struck premise a variable is bound to is still read (premise evaluation reads it too); only accepted steps from premises not excluded fire. A binding cycle, which validation already reports, reads as unknown instead of recursing. `fromVariableIds` lists a premise-bound variable when its premise has a value. Case rows 1-20 are unchanged: their tests pass untouched.
4. **Order independence.** Four inputs added to the list: `A ↔ B` with `A` true, with `A` false, with `B` false, and `A ↔ ¬B` with `A` false (the existing `B` true and `A ↔ ¬B` with `A` true inputs were renamed to match). A premise-bound input is not in that list: the reversed build would put the bound premise after the premise naming its variable, which the engine cannot build. Its order independence follows from the monotonicity argument above.
5. **Documentation sync**, every entry evaluated. Fired and updated: `docs/api-reference.md` (the `conclusionTrue` row now says `CONTESTED` only when a variable it reads is contested by two accepted inferences; "Where values are inferred" says how a premise-bound antecedent is read; the `TCoreAcceptanceConflict` paragraph says values are read the way premise evaluation reads them); `docs/release-notes/upcoming.md` (an explicit Changed bullet: an accepted conditional whose left side is a variable bound to another premise of the same argument, a sub-conclusion used as an antecedent, now infers where before that left side always read as unknown, so results for such arguments change; a value set on the bound variable itself is ignored; and a before/after table row, conclusion `B`, premises `C` and `V → B`, `V` bound to `C`, reader `C` true: `null` / no / no / none before, `true` / no / yes / none after, the before value matching the new test's failure on the unchanged code); `docs/changelogs/upcoming.md`; `skills/proposit-core/docs/evaluation.md` (the premise-bound bullet); `AGENTS.md` (a new invariant: everything that reads a value during evaluation reads a premise-bound variable through its premise; two readers got this wrong). Not firing: `README.md` and its invalid-constructions section (no rule, error or CLI change), `CLI_EXAMPLES.md`, `scripts/smoke-test.sh` and `skills/proposit-core/docs/cli.md` (no CLI change), the interface and library JSDoc files and `SKILL.md` (no signature or concept change), `examples/arguments/*.yaml` (no schema change). `docs/api-surface.txt` is unchanged: `evaluateSubtree` is not exported from the package.

Self-review against the shipped-code rule: no new comment, test title or string names the item, a row, a step, a decision letter or the review.

## Test result

Run just now, at the commit above plus this round file:

- `pnpm run check`: exit 0. Typecheck, lint, build and the API-surface check passed. Test Files 154 passed, 5 skipped (159); Tests 3581 passed, 15 skipped (3596). `test/evaluation/conditional-inference.test.ts` went from 69 to 80 tests (the 7 premise-bound tests and the 4 order-independence inputs; none removed). Review round 1 counted 3568 passed; the other 2 came with the merge of `main` before this round.
- `bash scripts/smoke-test.sh`: passed.

## What the plan or spec got wrong

- **Spec, Design, "The forward step"**, and **plan step 5** both said to read the antecedent with the closure's `resolveValue` "as today". That reader looked every variable up in the assignment, while premise evaluation reads a premise-bound variable through its premise, so the closure never fired from such a variable and the conflict check, which the plan told to share the reader, disagreed with `rootValue`. Both documents now carry a correction note saying the reader resolves a premise-bound variable through its premise.
- **Spec, "The new conflict field"**, said values are read "from the propagated assignment"; corrected to "through the resolver premise evaluation uses".
- **Not a spec error, but a correction to the rejection:** `review/round-1.md` says that for `C` true and `B` false "the spec calls for `acceptedPremiseFalse`". The spec's rule for `assignmentContradicted` applies there: the root is an accepted `implies`, its consequent passes `D-8`, the forward step fires (`V` is true through its premise), and the reader's `B` disagrees with the `true` it would write. `acceptedPremiseFalse` is reported only when no `assignmentContradicted` entry exists. The test pins `assignmentContradicted`.

## Records changed

- `spec/spec.md` and `plan/plan.md`: the correction notes above.
- `capabilities.yaml`: unchanged; the spec declares no capability change, and this round adds none.

## Left as observed, not changed

- An accepted step whose consequent is itself a premise-bound variable (`A → V`) still writes into `V` in the closure, and that value is reported in `propagatedVariableValues` and `variableProvenance`, but premise evaluation and every other read ignore it, since `V` takes its premise's value. This predates the item, nothing in the spec or the review addresses it, and deciding whether such a consequent should infer nothing (or be reported by `D-8`) is a behaviour decision for the maintainer.
