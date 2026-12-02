# Spec: report a claim held both ways as a claim-level contested roll-up

## Capability changes

None in a ledger. The project keeps no capabilities ledger, so `capabilities.yaml` is empty. The change itself is a new, additive field on the result of argument evaluation (`ArgumentEngine.evaluate` and the standalone `evaluateArgument`): a sorted list of the claims the evaluation holds both true and false. No taxonomy term is added; "claim" and "contested" are already the library's own words (`proposit-core.taxonomy/argument/claim`, and the `CONTESTED` value in `src/lib/types/evaluation.ts`).

## Problem

Grounded in the code at the branch point (`63fa0aeb`):

- A claim may be bound by several variables. `getVariableIdsForClaim` (`src/lib/core/argument/claim-variables.ts:155-170`) returns every claim-bound variable whose `claimId` matches, and nothing in `addVariable` prevents a second one (see the invariant "A claim may bind more than one variable" in `AGENTS.md`).
- Evaluation values each variable independently. `evaluateArgument` (`src/lib/core/evaluation/argument-evaluation.ts:209`) runs constraint propagation once (`closeUnderAcceptedOperators`, `:363-365`) and reads each variable's settled value from `propagation.variables` / `propagation.provenance`.
- The only conflict it reports is per variable: `contestedVariableIds` (`argument-evaluation.ts:440-446`, declared at `src/lib/types/evaluation.ts:300`, returned at `argument-evaluation.ts:588`) lists the variables whose own value came out `CONTESTED`, meaning one variable was driven both true and false. It is reported unconditionally, not behind `includeDiagnostics`, because "a contested value can leave every aggregate above reading clean" (`argument-evaluation.ts:440-442`).
- Two different variables of one claim can settle to `true` and `false`. Each is then individually clean, so `contestedVariableIds` is empty, every aggregate can read clean, and nothing in the result says the argument holds that claim both ways. A consumer detects this today by walking each claim's variables and joining their values itself.
- The evaluation context (`TArgumentEvaluationContext`, `argument-evaluation.ts:45-69`) offers `getVariable(id)` but no claim lookup, so the grouping has to be done from each variable's own `claimId`.

**Sweep.** The defect class is "a claim-level fact computed as if a claim had one variable". `grep -rn "claimId ===" src` (excluding `claim-variables.ts`, which is the accessor itself) finds four sites, none of which is this defect: `derivation-validation.ts:44-50` already collects every matching variable; `argument-engine.ts:1308-1318` is `ensureClaimBoundVariable`, whose documented contract is to reuse the first match; `response/link-reference.ts:55-59` compares one known variable's claim; `response/links.ts:194-212` groups links by claim (by `claimId` alone). No other evaluation output is keyed by claim: `claimAttribution`, despite its name, is keyed by variable id (`types/evaluation.ts:308-317`) and is out of scope here.

## Goals

1. `evaluateArgument`'s successful result carries a new field, `contestedClaimIds: string[]`, listing every claim the evaluation holds both ways.
2. It is computed inside the engine from the same settled values `contestedVariableIds` reads, so it does not depend on `includeDiagnostics` or on the optional `propagatedVariableValues` field.
3. It is always present on an `ok: true` result, exactly as `contestedVariableIds` is.
4. Nothing else about evaluation changes.

## Non-goals

- Enforcing one variable per claim in `addVariable` or anywhere else. The two-variable shape is deliberate (an authored variable plus a derivation-synthesized one).
- A validation rule or violation code. The maintainer chose a reported fact, not a failure.
- A per-claim value map (the joined value of every claim). The request asks for the ids whose join is contested; a consumer that wants the full map can still build it.
- Changing `contestedVariableIds`, `claimAttribution`, any aggregate, or the satisfiability question.
- `checkValidity`. It enumerates total assignments of free variables and reports counterexamples; it does not return the evaluation result's contested fields today, and this item does not add them.
- The CLI's text output of `analysis evaluate` (`src/cli/commands/analysis.ts:546-566`), which prints neither contested field today. Its `--json` output prints the whole result and so gains the field with no CLI change.

## Design

**The field.** Add to `TCoreArgumentEvaluationResult` (`src/lib/types/evaluation.ts`), directly after `contestedVariableIds`:

```ts
contestedClaimIds?: string[]
```

Optional in the type for the same reason as its neighbour (the type also describes `ok: false` results), always set when `ok`. Its doc comment states: claim ids whose bound variables, joined, come out `CONTESTED`; sorted; always present when `ok` and not gated on `includeDiagnostics`; covers the case `contestedVariableIds` cannot see (two variables of one claim settling oppositely) and also every claim with a variable listed there.

**Which variables are grouped.** The claim-bound variables among `referencedVariableIds` (`argument-evaluation.ts:288-295`): every variable named by an expression of a premise the evaluation reads (conclusion, supporting and constraint premises; naked-Q derivation premises are already invisible to the context, `src/lib/core/argument-engine.ts:2893-2931`) for which `ctx.getVariable(id)` returns a claim-bound variable. A variable the reader assigned but no evaluated premise names is not part of what the argument asserts and is not counted. Premise-bound variables are not claims and are never counted.

**Which value each variable contributes.** Its settled value after propagation, `propagation.variables[id] ?? null` (the same value `propagation.provenance[id].value` records, `src/lib/core/evaluation/propagation.ts:441-467`). This is the value `contestedVariableIds` reads, and it already reflects derivation being suppressed when the premise set is unsatisfiable (`argument-evaluation.ts:358-365`) and the struck premises.

**The join.** Group the variables by `claimId`, fold each group's values with `joinKnowledge` (`src/lib/core/evaluation/belnap.ts:60-70`, the knowledge-order join where `null` adds nothing, `true` joined with `false` is `CONTESTED`, and `CONTESTED` absorbs everything), and emit the claim ids whose result is `CONTESTED`, sorted with the default string sort, as `contestedVariableIds` is.

Consequences, each of which is an acceptance criterion below: two variables of one claim at `true` and `false` produce the claim; one variable at `CONTESTED` produces its claim even if it is the claim's only variable; `true` with `null` (one variable unknown) does not produce the claim; agreeing variables do not.

**Claim versions.** Decided here, as the request asked: **variables bound to the same `claimId` at different `claimVersion`s count as one claim.** Reasons, from the code:

- Every claim-keyed accessor the library already exposes groups by `claimId` alone: `getVariableIdsForClaim` (`claim-variables.ts:155-170`), `getClaimIdForVariable` (`claim-variables.ts:172-185`), and the response checks that merge links by claim (`response/links.ts:194-212`, which build the key from `claimId` only).
- A claim's versions are revisions of one claim in a `VersionedLibrary`, not separate claims; the variable carries the version only to pin which revision it reads.
- An argument whose variables bind one claim at two versions is already treated as malformed by `collectArgumentReferencedClaims` (`src/lib/core/review-helpers.ts:47-81`, which throws `InvalidArgumentStructureError`). Reporting such a claim as contested when its variables disagree makes the condition visible; splitting by version would hide exactly the disagreement this field exists to report.

The roll-up reports claim ids only, never a version, so it has nothing to say about which version disagreed.

**Where the code goes.** Compute it next to `contestedVariableIds` in `evaluateArgument` and return it beside it. No change to `TArgumentEvaluationContext`: `ctx.getVariable(id)` gives each variable's `claimId`. `ArgumentEngine.evaluate` (`argument-engine.ts:2934-2981`) passes the result through unchanged, so it gains the field with no edit.

**Documentation.** `docs/api-reference.md`: the evaluation result table (beside the `contestedVariableIds` row, line 381) gains a `contestedClaimIds` row, and the paragraph at line 356 that tells readers to read `contestedVariableIds` mentions the claim-level field. `docs/api-surface.txt` is regenerated. Release notes and changelog entries are written at implement.

## Acceptance criteria

Each test builds its own argument from the existing fixtures (for example `test/core/fixtures.ts`), with two variables bound to one claim where the criterion needs it, and evaluates through `ArgumentEngine.evaluate`.

1. **Two variables of one claim, opposite values.** A claim `C` bound by variables `a` and `b`, each named by some premise; the reader assigns `a = true` and `b = false`, with no accepted operator. The result is `ok`, `contestedClaimIds` equals `[C]`, and `contestedVariableIds` equals `[]`. This test is written first and fails before the change (the field is `undefined`).
2. **The same case reached by propagation.** As 1, but `b` is unassigned and an accepted operator forces it `true` while the reader assigns `a = false`. `contestedClaimIds` equals `[C]` and `contestedVariableIds` equals `[]`.
3. **One variable driven both ways.** A claim `D` with a single variable `d` that accepted operators force both true and false (an existing contested-variable setup, for example from `test/evaluation/confluence.test.ts`). `contestedVariableIds` contains `d` and `contestedClaimIds` contains `D`.
4. **Agreement and partial knowledge are not reported.** In one argument: a claim whose two variables are both `true`; a claim whose two variables are `true` and unassigned; a claim with one variable at `false`. `contestedClaimIds` equals `[]`.
5. **Always present.** For an `ok` evaluation with no contested claim, `contestedClaimIds` is `[]` (present, not `undefined`), both with default options and with `includeDiagnostics: false`.
6. **Different versions of one claim count as one claim.** Variables `a` (claim `C` version 0) and `b` (claim `C` version 1), assigned `true` and `false`: `contestedClaimIds` equals `[C]`.
7. **Only variables an evaluated premise names count.** A claim bound by `a` (named by a premise) and `b` (named by no premise); the reader assigns `a = true`, `b = false` with `strictUnknownAssignmentKeys` off. `contestedClaimIds` equals `[]`.
8. **Sorted.** Two contested claims whose ids sort differently from their creation order come out in sorted order.
9. **No existing result changes.** Every existing test passes without being edited (`pnpm run test`). In addition, tests 1 and 2 assert by value the result's `conclusionTrue`, `isAdmissibleAssignment`, `premisesHoldConclusionFalse` and `premiseSetSatisfiable`, and each of those assertions also passes against the unchanged code (checked by running them before the change, alongside the failing assertion on the new field).
10. `pnpm run check` passes, and `docs/api-surface.txt` differs from `63fa0aeb` only by the new property.

## Risks

- **A consumer may read the new field as a verdict.** It is a report: an argument with a contested claim still evaluates, and no aggregate moves. The doc comment and the API reference say so.
- **Claim versions merged.** If a consumer intends two versions of one claim in one argument to be independent propositions, it will see them reported as contested when they disagree. The design section records why the library groups by `claimId`; the release notes state it.
- **A variable named by no premise is ignored.** A consumer joining over every variable it knows of, rather than over what the argument names, can get a different answer for a variable the argument does not use. The doc comment states the scope.
- **Cost.** One pass over `referencedVariableIds` with a map lookup per variable; negligible next to propagation.
