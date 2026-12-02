# Implement round 1

Branch `fix/snapshot-checksums-and-derivation-retarget`, commits
`8492b213`, `ac456089`, `54c22864`, on top of the reactive-snapshot item's
commits (`98aa20fb`). Answers no rejection (first round).

## What was done, by plan step

1. **`PremiseEngine.setDerivedClaimId`** (`src/lib/core/premise-engine.ts`,
   after `patchAndMarkExpression`), marked `@internal`. It refuses a
   non-derivation premise, replaces `derivedClaimId`, and marks the premise
   dirty. It does not call the mutation callback.
2. **`ArgumentEngine.retargetDerivationPremise`** (after `removePremise`),
   following the spec's design steps 1-8 in order, inside `withValidation`
   and ending in `finalizeChanges`. The consequent rule lives in a private
   `unsharedConsequentVariableId(pm, derivedClaimId)`. It is declared in
   `TPremiseCrud` with JSDoc stating, in plain words, that a shared
   consequent variable is left for the caller to rebind with
   `updateVariable` (E-5 and D-1 report the premise until then), and that a
   target claim that already has a derivation premise is not refused but
   reported by the Evaluable tier as E-6. `@since 6.1.0`.
   Ten tests in `test/core/derivation.test.ts`
   (`describe("retargetDerivationPremise")`), one per spec criterion 1-10.
   This is a new feature, so the tests were written with the code. All ten
   passed on their first run, so I broke each behaviour they name and
   confirmed the matching test goes red, then restored the code:
   - never rebinding: "rebinds a consequent variable no other expression
     uses" and "keeps a populated antecedent and rebinds the consequent"
     fail;
   - rebinding even when shared: "leaves a shared consequent variable for
     the caller to rebind" fails;
   - skipping the claim-library check: "refuses a claim that is not in the
     claim library" fails;
   - removing the same-claim early return: "changes nothing when the premise
     already derives the claim" fails.
   Commit `8492b213`.
3. **API surface.** `pnpm run build` failed its check as expected, naming
   exactly `Method lib.ArgumentEngine.retargetDerivationPremise` and
   `Method lib.TPremiseCrud.retargetDerivationPremise`.
   `pnpm run api-surface:update` added those two lines and nothing else (no
   line for `setDerivedClaimId`); `pnpm run build` then passed. Commit
   `ac456089`.
4. **Documentation**, commit `54c22864` (below).
5. **Final checks**, below.

## Test results (run just now, after the last commit)

- `pnpm run test`: `Test Files 151 passed | 5 skipped (156)`,
  `Tests 3405 passed | 15 skipped (3420)`.
- `pnpm run typecheck`: exit 0.
- `pnpm run lint`: exit 0.
- `pnpm run build`: exit 0, API-surface check included.
- A grep of this item's source and test diff for planning language found
  none.

## What the plan or spec got wrong

- **Plan step 3** expected the API surface to gain lines for the method's
  parameters too. The surface lists methods only, so it gained two lines (the
  class method and the interface member). The spec's criterion 11 ("gains
  the method and nothing else") holds.
- **Plan step 4** put the skill paragraph "after the populate bullets". That
  would have split the bullets from the paragraph about their return value
  ("Both return …"), so it went after that paragraph instead.
- **Plan step 2** called the new tests "watched failing first" only in the
  general sense; since this is a feature, they were proved by breaking the
  behaviour afterwards, as listed above.
- Nothing in the spec was contradicted by the code.

## Records

`capabilities.yaml` declares nothing, and nothing changed in the taxonomy or
capability records.

## Documentation

Evaluated every entry the stage lists:

- `docs/api-reference.md` — new `retargetDerivationPremise` section after
  `createPremiseWithId`, stating both caller-facing rules plainly; the
  `CREATE_DERIVATION_CLAIM_NOT_FOUND` row of the error table names the new
  method.
- `README.md#invalid-constructions` — new row in "Premises — Structural
  (thrown on mutation)".
- `src/lib/core/interfaces/argument-engine.interfaces.ts` — the new member's
  JSDoc (step 2).
- `skills/proposit-core/docs/building-arguments.md` — a paragraph in
  "Derivation premises".
- `docs/changelogs/upcoming.md` — `## Added` entry.
- `docs/release-notes/upcoming.md` — `## Added` entry, including that it
  replaces the snapshot-and-`rollback` workaround. The closing line of the
  release notes now reads "The fixes above change no signature or type", so
  it no longer contradicts the new method.
- Not fired: `README.md` (Public-CLI-API), `AGENTS.md`, `CLI_EXAMPLES.md`,
  `scripts/smoke-test.sh`, `premise-engine.interfaces.ts` (the new premise
  method is `@internal` and not in the interface), the shared and library
  interface files, `proposit-core.ts`, `argument-library.ts`,
  `fork-library.ts`, `fork-namespace.ts`, `examples/arguments/*.yaml`,
  `skills/proposit-core/SKILL.md` (its table already routes derivation
  premises to `building-arguments.md`), `skills/proposit-core/docs/cli.md`.
