# Evaluation and validity

Two questions, two methods:

- `engine.evaluate(assignment, options?)` asks what follows **for one reader**, given the truth values they assign and the steps they accept or reject.
- `engine.checkValidity(options?)` asks whether the conclusion follows **in every case**. It tries every combination of true and false for the free variables (a truth table).

## The assignment

```typescript
type TCoreExpressionAssignment = {
    variables: Record<string, boolean | null> // variable id → value; null or absent = unknown
    operatorAssignments: Record<string, "accepted" | "rejected"> // operator expression id → decision
}
```

- **Variables** are keyed by variable id, not symbol or claim id. To translate, use `getVariableIdsForClaim` and `getClaimIdForVariable`.
- **Operator decisions** record whether the reader agrees with the relationship a step states:
    - `"accepted"` means the reader agrees; it sets no value. Only an accepted `implies` or `iff` is used to infer, and only left to right, into variables the reader left unknown: for an accepted `A → B`, a true `A` makes an unknown `B` true (a false `B` says nothing about `A`); for an accepted `A ↔ B`, `B` takes `A`'s value. The right side must be a variable or a negated variable (`A → ¬B` makes `B` false); anything else gets nothing, and `validate('derivable')` reports it as `D-8`. An accepted `and`, `or`, `xor` or `not` infers nothing — write such an inference as a conditional, for example `¬P → Q` instead of relying on `P ∨ Q`;
    - a value the reader assigned is never changed by inference. When it disagrees with a premise the reader accepted, the result lists the conflict in `acceptanceConflicts`;
    - `"rejected"` **strikes the whole premise** the operator is in, so the premise no longer counts anywhere in the argument. It never makes anything false;
    - no entry means ordinary evaluation.
- `not` operators are not decided. `premise.getDecidableOperatorExpressions()` lists the operators a reader can decide. `canonicalizeOperatorAssignments` expands per-premise decisions into per-operator ones.
- The conclusion premise and derivation premises are never struck. A rejection recorded on a derivation premise, or on an operator nested inside the conclusion premise, is ignored.
- A rejection of the conclusion premise's **root** operator means the reader withholds the final step. A formula (parenthesis) node at the root is looked through, so the operator just inside it is the root. The result then carries `conclusionInferenceRejected: true`. The conclusion premise is not struck, stays out of `struckPremiseIds`, and is still evaluated and reported. Nothing else changes, unless a variable is bound to the conclusion premise: that variable then takes nothing from it, which can change other values.

```typescript
const rootId = engine.getConclusionPremise()!.getRootExpressionId()!
const withheld = engine.evaluate({
    variables: {},
    operatorAssignments: { [rootId]: "rejected" },
})
if (withheld.ok) {
    console.log(withheld.conclusionInferenceRejected) // true, when the root is an operator
    console.log(withheld.struckPremiseIds) // []: the conclusion is not struck
}
```

## Four truth values

A reader assigns three values: `true`, `false` and `null` (unknown). Evaluation can report a fourth, `CONTESTED` (the string `"contested"`). It means two steps the reader accepted fill a variable the reader left unknown both true and false. A value the reader assigned is never contested. It is **not** a kind of unknown. Use `isContested(value)` to test for it, and show it to the reader as a conflict they can resolve by changing an assignment or withdrawing an acceptance.

The operators follow Belnap's four-valued logic: each value records whether we have been told "true", told "false", both, or neither. Restricted to `true`, `false` and `null`, the tables are the usual three-valued (strong Kleene) ones. An argument with no conflict in it therefore behaves as it always did. `CONTESTED` can be reported but never assigned: the assignment type does not allow it.

## Example

Using the argument from [building-arguments.md](building-arguments.md) ("R → W; R; therefore W"):

```typescript
const result = engine.evaluate({
    variables: { "v-rain": true }, // W is left unknown
    operatorAssignments: { "e-implies": "accepted" }, // the reader grants R → W
})
if (result.ok) {
    console.log(result.conclusionTrue) // true: W was derived through the accepted step
    console.log(result.conclusionAttribution)
    // { assertedByReader: false, reachedWithoutAssertion: true }
    console.log(result.survivingSupportingPremiseCount) // 1
    console.log(result.contestedVariableIds) // []
}

const asserted = engine.evaluate({
    variables: { "v-rain": true, "v-wet": true },
    operatorAssignments: {},
})
console.log(asserted.conclusionAttribution)
// { assertedByReader: true, reachedWithoutAssertion: false }: no step was
// granted, so nothing but the reader's own "W is true" makes W true.
```

A conflict, and what striking does, in an argument with premises `A → C`, `A → ¬C` and conclusion `C`:

```typescript
import { isContested } from "@proposit/proposit-core"

// A → C and A → ¬C, both accepted, with A asserted true.
const result = engine.evaluate({
    variables: { vA: true },
    operatorAssignments: { imp1: "accepted", imp2: "accepted" },
})
if (result.ok) {
    // The first step fills C true and the second fills it false. A is the
    // reader's own value and is never contested.
    console.log(result.contestedVariableIds) // ["vC"]
    console.log(isContested(result.variableProvenance?.vC.value)) // true
    console.log(result.conclusionTrue) // "contested"
}

// Rejecting the step in A → ¬C strikes that whole premise.
const struck = engine.evaluate({
    variables: { vA: true },
    operatorAssignments: { imp1: "accepted", imp2: "rejected" },
})
console.log(struck.struckPremiseIds) // [id of the A → ¬C premise]
console.log(struck.conclusionTrue) // true
```

## What a result reports

`evaluate` returns separate facts, not one verdict. The library ships no labels such as "sound" or "refuted"; combining the facts into wording is the application's job. If `ok` is `false`, the argument was not ready to evaluate and `validation` lists why.

| Field                                                                | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conclusionTrue`                                                     | Value of the conclusion premise's root (may be `CONTESTED`).                                                                                                                                                                                                                                                                                                                                                                                                         |
| `conclusionAttribution.assertedByReader`                             | The reader gave `true` or `false` to a claim the conclusion uses. An explicit unknown does not count.                                                                                                                                                                                                                                                                                                                                                                |
| `conclusionAttribution.reachedWithoutAssertion`                      | With those assertions withheld and the reasoning redone, the conclusion still comes out `true`. This, not `survivingSupportingPremisesTrue`, answers "did the argument get there?".                                                                                                                                                                                                                                                                                  |
| `contestedVariableIds`                                               | Every variable that came out `CONTESTED`: two accepted steps filled it both ways. **The only reliable signal of such a conflict**: every aggregate can look clean while one exists.                                                                                                                                                                                                                                                                                  |
| `acceptanceConflicts`                                                | Conflicts between assigned values and a premise the reader accepted, always present. `assignmentContradicted`: an accepted conditional would infer a value that disagrees with an assigned one, which stands; `assignedBy` says whether the reader, an axiom or a default set it. `acceptedPremiseFalse`: any other accepted premise the values make false. `acceptedPremiseInert`: an accepted conditional that infers nothing because its right side breaks `D-8`. |
| `unresolvedAcceptances`                                              | Accepted premises left unknown because inference never runs backward: each names its whole left side, the variables in it and the value it needs. Not conflicts. Always present.                                                                                                                                                                                                                                                                                     |
| `evaluationRulesVersion`                                             | The exported `EVALUATION_RULES_VERSION`. Use the constant in cache keys for stored results.                                                                                                                                                                                                                                                                                                                                                                          |
| `contestedClaimIds`                                                  | Every claim held both true and false: either one of its variables came out `CONTESTED`, or two of its variables settled `true` and `false`. Always present. Variables bound to one claim at different versions count as one claim. A struck premise still counts for the values the reader assigned, not for values it would derive.                                                                                                                                 |
| `struckPremiseIds`                                                   | Premises struck by a rejection. They are still evaluated and returned, so they can be shown crossed out.                                                                                                                                                                                                                                                                                                                                                             |
| `conclusionInferenceRejected`                                        | Present, and `true`, only when the reader rejected the conclusion premise's root operator. Other fields change only through a variable bound to the conclusion premise.                                                                                                                                                                                                                                                                                              |
| `survivingSupportingPremiseCount`, `survivingSupportingPremisesTrue` | Authored supporting premises that were not struck, and whether all of them are true. Derivation premises are left out. **`…True` is `true` when the count is 0**, so always read the two together.                                                                                                                                                                                                                                                                   |
| `isAdmissibleAssignment`                                             | Every surviving constraint premise is true.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `premisesHoldConclusionFalse`                                        | Constraints hold, all surviving support is true, and the conclusion is false, under this one assignment. This is a gap for this reader, not proof the argument is invalid (that is `checkValidity`'s job).                                                                                                                                                                                                                                                           |
| `premiseSetSatisfiable`                                              | Some assignment makes every surviving premise true (ordinary true/false logic, ignoring the reader's values). `null` means "not determined": the search gives up above `SATISFIABILITY_VARIABLE_CEILING` (16) free variables in one connected group. When `false`, no values are carried through steps.                                                                                                                                                              |
| `conclusion`, `supportingPremises`, `constraintPremises`             | Per-premise results: `rootValue`, `expressionValues`, `variableValues`.                                                                                                                                                                                                                                                                                                                                                                                              |
| `claimAttribution`, `variableProvenance`, `propagatedVariableValues` | Detail reported only when diagnostics are on (the default); `claimAttribution` is also omitted when no `implies` or `iff` is accepted. Provenance says whether each value was `asserted`, `derived` (and by which step), `contested` (and by which steps) or `unassigned`.                                                                                                                                                                                           |

Options: `validateFirst` (default `true`), `includeExpressionValues` (default `true`), `includeDiagnostics` (default `true`) and `strictUnknownAssignmentKeys` (default `false`; when `true`, assignment keys no premise uses are rejected).

## Claim types during evaluation

| Bound claim type | In `evaluate`                                                                                                                 | In `checkValidity`                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `normal`         | Reader assigns it. Unassigned means unknown.                                                                                  | Varies over true and false.                   |
| `citation`       | Reader assigns it and may disagree with the source.                                                                           | Held `true`: the source is taken at its word. |
| `axiomatic`      | Always `true`. Assigning any value, even `null`, throws `InvariantViolationError` with `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`. | Held `true`.                                  |

Other variable kinds:

- A premise-bound variable inside the same argument takes its value from the premise it is bound to, so an accepted `V → B` fills `B` once `V`'s premise holds. An accepted `A → V` can also give `V` a value, which carries on to `V → B`, unless the values already set decide `V`'s premise. If inference gives the premise the opposite value, `V` is `CONTESTED`. While `V`'s premise is rejected (for the conclusion premise, its root operator), `V` takes nothing from it, only what accepted conditionals conclude for `V`, and `premiseSetSatisfiable` treats `V` as free to be true or false. A value assigned to `V` itself is ignored, and nothing flows from `V` back into its premise.
- A variable bound to a premise in another argument is assigned by the reader.

### Default assignments

- `deriveDefaultAssignment()` returns a starting value for every variable. Citation and axiomatic claims start `true`. A normal claim starts `true` only when its derivation premise's antecedent is made true by citation or axiomatic claims alone. Everything else starts `null`. It never returns `false`.
- `evaluateWithDefaults(overrides?, options?, operatorAssignments?)` merges your overrides over those defaults and evaluates, passing `operatorAssignments` through to `evaluate`. It drops the axiomatic keys, so it does not trip the axiom rule.
- **With values carried from a response**, the order is defaults, then carried values, then the reader's own: `evaluateWithDefaults(merged.variables, options, merged.operatorAssignments)` with `merged = mergeCarriedInput(explicit, carried)`. Pass only the reader's explicit input as `explicit`, never the defaults, or a citation's default `true` would outrank a carried "the citation is false".

If you build your own assignment from the defaults and call `evaluate` directly, remove the axiom-bound keys but **keep** the citation-bound ones. Dropping those would leave the citations unknown.

## checkValidity

```typescript
const validity = engine.checkValidity({ mode: "exhaustive" })
if (validity.ok) {
    console.log(validity.isValid) // true, false, or undefined if the search was cut short
    console.log(validity.counterexamples) // [{ assignment, result }, …]
}
```

An argument is valid when no assignment makes every constraint premise and every supporting premise true while the conclusion is false. The search covers 2ⁿ assignments, where n counts the free variables (citation- and axiom-bound variables are held `true` and not counted).

Options:

- `mode`: `"firstCounterexample"` (the default) or `"exhaustive"`;
- `maxVariables` and `maxAssignmentsChecked`: safety limits. Hitting one sets `truncated`;
- `includeCounterexampleEvaluations`;
- `validateFirst`.

The result also reports `checkedVariableIds`, `numAssignmentsChecked` and `numAdmissibleAssignments`.

## Checking a response

A response (see [building-arguments.md](building-arguments.md#responses-and-links)) has no conclusion, so `evaluate` and `checkValidity` refuse it: both return `ok: false` with the validation code `ARGUMENT_IS_RESPONSE`. A response is checked instead by two methods on its `ArgumentEngine`. Each takes a snapshot of the target, which the caller supplies:

- `response.checkLink(linkPremiseId, targetSnapshot)` asks whether one link follows from the response's other premises.
- `response.checkResponseCoherent(targetSnapshot)` asks whether all of the response's premises can be true at once.

Both throw when the argument is not a response, and `checkLink` throws when the premise is not one of its links.

**How the checks read a link.** A statement link is not treated as an opaque true-or-false value. Each check builds a combined set of premises in memory, used only for the search:

- every premise of the response is copied in, with each statement-bound variable replaced by a copy of the target expression it names;
- inside those copies, every occurrence of one claim becomes one column (a value to search over), whether it appears in the target or across several links;
- an inference-bound variable stays one column of its own, since whether a step holds does not depend on its parts;
- the response's own citation- and axiom-bound variables are held true, as `checkValidity` holds them. Nothing from the target is held true, because the response may deny it.

Because of this merging, two links on different occurrences of one claim are one thing to the checks. Merging reaches one argument back only. When Z answers Y and Y answers X, Y's own links into X are single columns to Z, so two of Y's links on two occurrences of one claim of X are two separate things for Z's checks.

### checkLink statuses

`checkLink` first asks whether the whole set, the link included, can be true at once. If it can, it asks whether the other premises can be true with the link false. The link itself, and every other link with the same content and the same polarity, are left out of "the other premises", so the same assertion written twice does not support itself.

| `status`       | Meaning                                                                                                                                                                                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `follows`      | The other premises force the link. `supportPremiseIds` is a minimal set it follows from: no premise in it can be removed, though it is not necessarily the smallest such set. `restsOnlyOnLinks` is `true` when the link follows only through links that are themselves unsupported; it is absent when any link is `undetermined`. |
| `asserted`     | The other premises can be true with the link false, so the link stands as a bare assertion. `counterexample` is such an assignment, as a list of `{ column, value }`. `attemptedSupport` is `true` when another premise has the link's content, up to negation, on its consequent side (right of `→`, either side of `↔`).         |
| `incoherent`   | The response's premises cannot all be true, so nothing is said about the link. This agrees with `checkResponseCoherent` for every link of an incoherent response.                                                                                                                                                                  |
| `undetermined` | The search could not decide. `reason` is `"too-many-variables"`: one connected group of columns is larger than the search's ceiling (16). It never throws for size.                                                                                                                                                                |
| `invalid`      | The snapshot is not the argument and version in `respondsTo`, or `validateLinks` reports an error. `problems` lists them. No search is run.                                                                                                                                                                                        |

A column in a counterexample is `{ kind: "claim", claimId }`, `{ kind: "expression", argumentId, expressionId, aspect }` (an inference, or a binding further back) or `{ kind: "premise", argumentId, argumentVersion, premiseId }` (a premise of another argument).

### checkResponseCoherent statuses

- `{ status: "checked", coherent: true }`: the premises can all be true at once.
- `{ status: "checked", coherent: false, unsatisfiablePremiseIds }`: they cannot. `unsatisfiablePremiseIds` is a minimal set that cannot: removing any one of them lets the rest hold.
- `{ status: "checked", coherent: null, reason: "too-many-variables" }`: the search could not decide.
- `{ status: "invalid", problems }`: as for `checkLink`.

For example, "contradict `Q ∧ R`" together with "affirm `Q`" and "affirm `R`" is incoherent: coherence says `false`, and every link checks as `incoherent`.

Continuing the example in [building-arguments.md](building-arguments.md#example), where Y undercuts X's step with `R` and `R → NOT(Xstep)`, and contradicts X's conclusion with nothing behind it:

```typescript
const target = x.snapshot()

console.log(y.checkLink(undercut.getId(), target))
// { status: "follows", supportPremiseIds: ["y-reason", "y-rule"], restsOnlyOnLinks: false }
console.log(y.checkLink(contradict.getId(), target).status) // "asserted"
console.log(y.checkResponseCoherent(target)) // { status: "checked", coherent: true }

const refused = y.evaluate({ variables: {}, operatorAssignments: {} })
console.log(refused.ok) // false
console.log(refused.validation?.issues[0]?.code) // "ARGUMENT_IS_RESPONSE"
```

## Readiness

Both `evaluate` and `checkValidity` first run `validateEvaluability()`. It returns `{ ok, issues }` and checks, among other things, that a conclusion is set and that every operator has enough operands. For a response it does not ask for a conclusion, but `evaluate` and `checkValidity` still refuse a response with `ARGUMENT_IS_RESPONSE`. A premise can be evaluated alone with `premise.evaluate(assignment)`.

Standalone versions of these checks exist for code that does not hold an `ArgumentEngine`: `evaluateArgument`, `checkArgumentValidity` and `isPremiseSetSatisfiable`.
