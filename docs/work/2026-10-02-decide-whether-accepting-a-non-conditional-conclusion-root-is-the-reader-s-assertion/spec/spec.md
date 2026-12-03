# Spec: only conditionals infer, and a reader's values always win

Line numbers refer to the code at the branch point, commit `5099eca6`. Every "today" value in this spec was produced by running the branch-point code: throwaway tests built with `test/evaluation/fixtures.ts`, with every decidable operator of each premise accepted (the decisions a whole-premise acceptance produces), deleted afterwards. The test counts under Risks come from temporarily changing `propagation.ts` on the branch point to the proposed rules (without the new field or grammar rule), running the whole suite, then restoring the file.

The decisions this spec follows are the maintainer's, all of 2026-12-02. They are recorded in the request's `## Added` notes and in the item's comments `20261202T223912Z.md` and `20261202T224454Z.md`. The last set of answers (lettered A to J below, in the order the maintainer gave them) settles every question earlier drafts left open. Earlier drafts of this spec were never approved or committed.

## The decisions

- **A. Only `implies` and `iff` infer.** `and`, `or`, `xor` and `not` never infer, at any depth. An author who wants such an inference writes it as a conditional. Reason: the direction of every inference is then explicit, and no capability is lost, since any inference those operators drew (for example disjunctive syllogism, "`P ∨ Q` and not `P`, so `Q`") can be written as extra conditional premises (`¬P → Q`) plus premises that restrict the values.
- **B. Inference runs forward only, left to right.**
    - Accepted `A → B`: `A` true gives `B` true. `A` false gives nothing.
    - Accepted `A ↔ B`: `A`'s value is given to an unknown `B` (true gives true, false gives false). Nothing flows from `B` to `A`.
    - No backward reasoning: no modus tollens (`B` false giving `A` false), and no right-to-left `iff`.
- **C. The reader's values always win.** Inference writes only into variables the reader left unknown; an explicit `null` counts as unknown. `CONTESTED` arises only when two inferences disagree about an unknown variable.
- **D. Conflicts between the reader and an accepted premise are reported in one new, always-present result field.** It replaces the `contradictedOperatorIds` an earlier draft proposed. Two kinds were decided: an assigned value an inference disagrees with, and an accepted premise that needs a value it will not infer. This spec proposes the field's name and shape, how the second kind treats a compound antecedent, and a third kind for the case the first two miss (see Design).
- **E. A consequent must be a single variable or a negated variable.** "Consequent" means the right side of an `implies` or `iff`. Anything else is reported by a new grammar rule, at a tier that never throws on edit, and such a premise infers nothing. Antecedents (the left side) may be compound; they are only evaluated. Writing to a negated-variable consequent gives the variable the opposite value. A compound consequent is never split into its parts.
- **F. A rejected premise is left out of the satisfiability (contradiction) check entirely.** This is today's behaviour (confirmed below).
- **G. Rejection keeps its two exceptions.** The conclusion premise is never struck: rejecting its root marks the final inference rejected (`conclusionInferenceRejected`). Derivation premises ignore rejections.
- **H. Carrying keeps its behaviour.** Only its stated reasons are updated.
- **I. All of this stays in one item.**
- **J. The version is decided later.** The release notes say that stored result fields change.

The maintainer confirmed this spec's four proposals on 2026-12-02, after seeing the case table below: keep the third conflict kind `acceptedPremiseFalse`; put `D-8` at the Derivable tier; have `D-8` cover the conclusion premise too; and report a compound antecedent as one `antecedentUnresolved` entry naming the whole left side. (Decision K later moved that entry to `unresolvedAcceptances`.)

On 2026-12-03, after the first consumer's review, the maintainer decided three more things. They replace the earlier layout, which put three kinds in one list:

- **K.** A premise left unknown because inference will not run backward is not a conflict. It leaves `acceptanceConflicts` and gets its own always-present field, `unresolvedAcceptances`, whose entries name every variable of the left side.
- **L.** An accepted `implies` or `iff` whose right side fails `D-8` infers nothing, and the result says so: a new kind, `acceptedPremiseInert`.
- **M.** Every successful result carries `evaluationRulesVersion`, an integer raised whenever inference or evaluation rules change, also exported as a constant.

Later on 2026-12-03 the maintainer decided one more thing. It replaces the choice implement round 3 recorded, that an accepted `A → V` infers nothing, which rested on a wrong account of what the code did before this item:

- **N.** An accepted conditional may conclude a variable bound to a premise of the same argument. With `A → V` and `V → B` accepted and `A` true, `B` comes out true, as it did before this item. Premise evaluation may change so that everything reads the same value for `V`. The rule is under "Variables bound to a premise".

The maintainer then answered the question implement round 4 left open, also on 2026-12-03:

- **O.** A rejected premise cannot help prove a conclusion through a variable bound to it. While a premise is rejected (struck), a variable `V` bound to it takes nothing from it, only what accepted steps write into `V`. Example: `P0` is `X → Y`, rejected; `V` is bound to `P0`; `V → B` is accepted; the reader sets `X` and `Y` true. `B` is unknown and is not reached without assertion. The maintainer accepts that this changes an existing result, because premise evaluation before this item did read a struck premise through `V`.

The maintainer answered two more questions on 2026-12-03, after implement round 5:

- **P.** The contradiction (satisfiability) check must also ignore a rejected premise read through a variable. In that check, a variable bound to a rejected premise is free to be true or false, like an ordinary claim. Accepting both `V` and `¬V` is still a contradiction.
- **Q.** The same rule covers a rejected conclusion. The conclusion premise is still never struck, and is still evaluated and reported as before, with `conclusionInferenceRejected`. But while its root is rejected, a variable bound to it takes nothing from it, and by P is free in the contradiction check. Example: the conclusion is `X → Y`, rejected; `V` is bound to it; `V → B` is accepted; `X` and `Y` are true. `B` is unknown. A rejection nested inside the conclusion is still ignored, and so are rejections inside derivation premises.

### What accepting and rejecting mean

These are the maintainer's definitions, and everything above follows from them.

- **Accepting** an operator, or a whole premise (the usual case, through `canonicalizeOperatorAssignments`), says the reader agrees the relationship the formula states between its variables is correct. An accepted `implies` or `iff` may then be used to infer values, for unknown variables only. Accepting asserts no value. The reader may still assign values that make an accepted formula false, and evaluation shows them that as a conflict in their own analysis.
- **Rejecting** an operator, or a whole premise, says the relationship is wrong. It says nothing about the variables' values. The premise is thrown out and cannot be used anywhere in the argument to prove anything. Example: `A → B`, with A "the sky is blue" and B "the earth is round". Both are true, but the relationship is nonsense.

## Capability changes

None in the capabilities ledger: this project records no capabilities, and `capabilities.yaml` stays empty. No taxonomy entry changes.

Several things change publicly:

- what `evaluate`, `evaluateArgument`, `propagateOperatorConstraints` and `closeUnderAcceptedOperators` derive, and when a value comes out `CONTESTED`;
- **new result fields** `acceptanceConflicts` (`TCoreAcceptanceConflict`), `unresolvedAcceptances` (`TCoreUnresolvedAcceptance`) and `evaluationRulesVersion`, the constant `EVALUATION_RULES_VERSION`, the evaluation option `defaultVariableIds`, and the propagation option `unreadPremiseIds`: **public API additions**;
- **a new grammar rule code**, `D-8`: an addition to the `TGrammarRuleCode` wire format. A new code is additive, but a consumer that switches over every code exhaustively will need a case for it.

## Problem

### What accepting an operator does today

`closeUnderAcceptedOperators` (`src/lib/core/evaluation/propagation.ts:78`) is the closure every evaluation runs. It visits every operator whose decision is `"accepted"`, at any depth (line 265), and applies one rule per operator (lines 281-424):

| Operator | Rule today | After this change |
| --- | --- | --- |
| `not` (282-289) | operand made false | nothing |
| `and` (290-297) | every operand made true | nothing |
| `or` (298-316) | an operand whose siblings are all known false is made true | nothing |
| `xor` (317-370) | an operand whose siblings are all readable gets the parity remainder | nothing |
| `implies` (371-398) | antecedent known true ⇒ consequent true; consequent known false ⇒ antecedent false | the forward half only |
| `iff` (399-423) | each side's known truth components carried to the other | left to right only |

Every rule writes only into an operand that is a variable, looked through formula (parenthesis) nodes (`resolveLeafVariableId`, lines 180-193). An operand that is itself an operator receives nothing. So today `A → ¬C` with `A` true derives nothing for `C` (row 11).

Every write joins the new value with what is already there (`mergeIntoChild`, lines 234-254), in the knowledge order. That order ranks values by how much they say: unknown, then true or false, then both (`CONTESTED`). The reader's own values are joined like any other; lines 209-214 only tag them for provenance. So a step that disagrees with a value the reader assigned turns it `CONTESTED`, which `AGENTS.md:83` documents as intended: "a reader's own `true` can come back contested".

`implies` and `iff` exist only at a premise's root. The engine refuses them anywhere else (`src/lib/core/expression-manager.ts:320`, `src/lib/core/expression-manager/checks.ts:171`).

### Why that is wrong under the decisions

1. **Acceptance sets values.** The `and` and `not` rules read nothing, and every rule applies at any depth. `canonicalizeOperatorAssignments` (`src/lib/core/review-helpers.ts:185`, lines 193-199) expands a whole-premise acceptance to every decidable operator in the premise, nested ones included. So accepting a conclusion `Q ∧ R` with nothing given reports the conclusion true and reached on the argument's own merits (row 1), and accepting `(A ∧ B) → C` with nothing given makes `A`, `B` and `C` true (row 15).
2. **Inference overrides the reader.** Accepting `A → B` with the reader's `A` true and `B` false turns both into `CONTESTED`: forward from `A`, backward from `B` (row 9).
3. **Inference runs backward.** `A → B` with `B` false derives `A` false (row 19), and `A ↔ B` with `B` set derives `A` (row 18). Decision B removes both.

### What the result reports today about an accepted premise the reader's values make false

- **`rootValue`** of the premise's entry in `supportingPremises`, `constraintPremises` or `conclusion` (`src/lib/types/evaluation.ts:167`).
- **`inferenceDiagnostic`** (lines 132-157), only with `includeDiagnostics`: for an `implies` root, `fired` and `firedAndHeld`.
- **The aggregates** `survivingSupportingPremisesTrue` and `isAdmissibleAssignment`, which cannot say which premise is the problem and also move for undecided premises.

None of these says that a premise was accepted and conflicts with the reader. A consumer has to join `operatorAssignments` with per-premise values. Today the always-present signal of a conflict is `contestedVariableIds`, which `docs/api-reference.md:402` calls "the only fact that always records a conflict". Once a reader's values can no longer be contested, it stops recording this kind of conflict. That is the gap decision D fills.

### Rejection today, checked against decisions F and G

`argument-evaluation.ts:298-366` already does what F and G describe, so rejection does not change:

- A `"rejected"` on any expression of a premise strikes the whole premise (lines 303-317).
- A struck premise is left out of the satisfiability search (lines 341-356; this is F), of the closure (`closureExclusions`, lines 360-366) and of the aggregates.
- It asserts nothing about values: no rule reads `"rejected"`, and `propagation.ts:265` skips everything not accepted.
- **The conclusion premise is never struck.** A rejection of its root sets `conclusionInferenceRejected` (lines 319-338) and changes nothing else; a nested rejection in it is ignored (G).
- **A derivation premise is never struck.** A rejection inside one is ignored (line 307) (G).

### Where the rules are relied on

The search covered `grep -rn '"accepted"' src` and `grep -rn closeUnderAcceptedOperators src`:

- `propagation.ts`: the rules, the merge, the provenance tags, and the doc comments (lines 24-64, 209-254, 256-465);
- `argument-evaluation.ts`: the main closure (line 364), the attribution counterfactual (line 496), and `canDerive` (lines 482-484), which gates `claimAttribution` (line 534);
- `carry.ts:244-254`, which refuses a reinforce anywhere but a conditional root;
- the CLI, which only parses and prints (`src/cli/commands/analysis.ts:49-56`, `graph.ts:243`);
- the exports (`src/lib/index.ts:86-87`).

Premise evaluation (`src/lib/core/premise/evaluation.ts`) and the satisfiability walk (`satisfiability.ts:295`) never read decisions.

## Goals

1. An accepted `and`, `or`, `xor` or `not`, at any depth, derives nothing (A).
2. An accepted `implies` or `iff` derives forward only (B), into a consequent that is a variable or a negated variable (E).
3. A variable the reader assigned `true` or `false` keeps that value whatever any accepted step implies; a variable the reader left unknown (absent or `null`) is filled by inference; two inferences that disagree about it leave it `CONTESTED` (C).
4. Every conflict between the reader's values and a premise the reader accepted is listed in `acceptanceConflicts` (D).
5. A consequent that is not a variable or a negated variable is reported as `D-8` and the premise infers nothing (E).
6. `canDerive` counts only accepted `implies`/`iff`, so `claimAttribution` is omitted when nothing can be derived, as its documentation says.
7. Rejection, satisfiability and carrying behave as today (F, G, H), except that a variable bound to a rejected premise takes nothing from it, in inference and in the contradiction check, and the same holds for a rejected conclusion (O, P, Q).
8. Every document that says an accepted non-conditional operator forces values, that inference runs backward, or that inference can contest a reader's value is corrected.

## Non-goals

- **Attribution's mechanism.** `isReaderAsserted` and the withheld rerun are unchanged. Withholding a reader's value makes that variable unknown, so inference may fill it, which is exactly the question the rerun asks.
- **Which operators a reader may decide.** `getDecidableOperatorExpressions` keeps every operator but `not`. Accepting a non-conditional operator asserts agreement and derives nothing; rejecting one still strikes its premise.
- **Splitting a compound consequent.** Decision E: such a premise is reported and infers nothing.
- **Satisfiability and suppression.** Unchanged, except for a variable bound to a rejected premise (P, Q).
- **The command-line output.** The CLI does not print `acceptanceConflicts`. Whether it should is a separate question.
- **The version number** (J).

## Design

### Propagation

- **Rules.** The loop (lines 263-425) acts only on an accepted `implies` or `iff`. The `not`, `and`, `or` and `xor` cases are deleted (lines 282-370), with the `xor` comment. The backward half of `implies` (lines 386-395) and the right-to-left direction of `iff` are deleted.
- **The forward step.** Read the left operand's value with `resolveValue`, as today; a compound left operand is evaluated, never written. A variable bound to a premise of the same argument has the value described under "Variables bound to a premise". Then:
    - `implies`: if the left value has a true component, write `true` into the consequent;
    - `iff`: if the left value is not unknown, write the left value into the consequent.

  Both triggers are truth-component tests, as today. A contested left value writes `CONTESTED` through `iff`, and `true` through `implies` (its true component), exactly as today's forward halves do.
- **The consequent write.** Formula nodes are looked through. If the consequent is a variable, the value is written to it; if it is `not` over a variable, the opposite value is written to the variable (`CONTESTED` stays `CONTESTED`). Anything else receives nothing: that premise infers nothing (E), and `D-8` reports it.
- **The reader set.** Before the loop, the closure records the variables holding a non-null value in its seed: `assignment.variables`, after `withheldVariableIds` is applied. It already exists as `userAssigned` (lines 211-214); it becomes load-bearing instead of a provenance tag only.
    - A write into a variable in the reader set does nothing: no value change and no recorded contribution.
    - A write into any other variable joins in the knowledge order, as today.
- **Why the closure is still order-independent.** The triggers are unchanged truth-component tests. Each write is one join into a variable outside the reader set. The reader set never changes during the run. So the state outside the reader set only ever gains truth components, every rule is monotone in that state, and the run reaches the same fixed point in any visiting order. The rule must be "assigned by the reader", never "not yet derived": if the first derived value won, the result would depend on visiting order.
- **Provenance.** A reader-set variable is always `asserted` and never `contested`. A filled variable is `derived`, naming the step. A variable two steps fill both ways is `contested`, naming both. Lines 441-465 keep their logic.
- **Axioms and defaults.** The engine seeds axiom-bound variables `true` in `assignment.variables` before the closure runs (`argument-engine.ts:3143-3152`), so they are in the reader set: inference never contests an axiom, and an accepted step that implies one false is reported as a conflict. The same holds for any value `evaluateWithDefaults` seeds, such as a citation's default `true`.

### Variables bound to a premise (decisions N to Q)

`V` is a variable bound to a premise of the same argument.

1. **Settled by the set values.** Before any step runs, the closure works out each such variable's premise from the set values alone (the reader's, axioms and defaults). Where that gives `true` or `false`, the variable is settled: steps never write into it, exactly like a variable the reader assigned.
2. **Otherwise joined.** The variable's value is the join, in the knowledge order, of its premise's current value and whatever accepted steps write into it. Two opposite values give `CONTESTED`. A struck premise has no part in rule 1 or rule 2: it never settles `V` and gives `V` no value, so `V` has only what accepted steps write into it (decision O). A conclusion premise whose root is rejected is treated the same way here, though it is not struck (decision Q). Derivation premises are never struck (decision G), so a variable bound to one still reads it.
3. **One value, read everywhere.** The closure returns the value with every other variable's. Premise evaluation, the conflict and unresolved checks and the attribution reruns read it from there; a rerun reads its own closure's values. `createPremiseBoundResolver` is left to the satisfiability search, which infers nothing.
4. **Nothing flows backward** from `V` into the variables of its premise. A value the reader sets on `V` itself is ignored.
5. **Reports.** An accepted `A → V` that disagrees with a settled `V` makes its premise false and is listed as `acceptedPremiseFalse`. It is never `assignmentContradicted`, because nobody assigned `V`. `D-8` accepts `V` as a right side, so the premise is not inert.

**How it is computed.** Reading a premise is one more monotone rule: join the premise's current value into `V`, in the same loop as the accepted steps. A settled value cannot change later: it was worked out from values that are fixed for the run, and a connective that gives `true` or `false` while some operands are unknown gives the same value whatever they become. So the run reaches one fixed point in any visiting order, a variable bound to a premise that names another bound variable follows it, and a binding cycle (which the engine refuses to build) terminates.

**Which premises are struck.** The closure's `excludedPremiseIds` lists premises that contribute nothing, and `evaluateArgument` passes exactly the struck ones. When a contradictory premise set suppresses inference, the closure runs with no operator decisions instead, so variables bound to other premises keep their values.

**The contradiction (satisfiability) check (decision P).** A rejected premise is not one of the premises tested, and no premise that is tested reads it through `V`. `V` is a column of its own in that search: it can be true or false in any row, it puts the premises that name it (directly, or through another bound variable) in one group, and it no longer brings in the rejected premise's variables. Example: `P0` is `X ∧ Y`, rejected; `V` is bound to `P0`; the premises `V`, `¬X` and `A → B` are accepted; `A` is true. The premises can hold together, so `B` is true. `V` and `¬V`, both accepted, still contradict each other.

**A rejected conclusion (decision Q).** The conclusion premise is never struck, so it is not in `excludedPremiseIds`. While its root is rejected, the closure is told not to read it through a new option, `unreadPremiseIds`, which leaves the premise's own accepted steps alone. The conclusion is evaluated and reported as before. Its value can still change where it depends on what `V` feeds: let the conclusion be `X ∧ Y`, with `V` bound to it, and `V`, `¬X` and `A → Y` accepted, with `A` and `X` true. Not rejected, the premises contradict each other, nothing is inferred and the conclusion is unknown. Rejected, `V` is free, `Y` is inferred and the conclusion is true.

**Provenance.** `closeUnderAcceptedOperators` gives such a variable a provenance entry only when an accepted step wrote into it, and `contestedVariableIds` lists it only then. A premise contested on its own account is already recorded by the contested variables in it.

### Contested values after the change

- **`contestedVariableIds`** lists only variables outside the reader set that two inferences fill both ways. With forward-only inference that needs two premises whose consequents are the same variable, as in row 16 (`A → C` and `A → ¬C`, `A` true), or a step into a premise-bound variable that disagrees with what inference made of its premise.
- **`contestedClaimIds`** still joins per claim. Two variables of one claim can still settle opposite ways, one by the reader and one by inference, or both by the reader; that still lists the claim.
- **`docs/api-reference.md:402`** is reworded: `contestedVariableIds` records conflicts between inferences; conflicts between the reader and an accepted premise are in `acceptanceConflicts`.

### The conflict and unresolved fields (decisions D, K and L)

Two fields on `TCoreArgumentEvaluationResult`, both always present when `ok` (an empty array when there is nothing to report), never gated on `includeDiagnostics` or `includeExpressionValues`:

- `acceptanceConflicts: TCoreAcceptanceConflict[]`, sorted by `premiseId`, then `kind`, then `expressionId`;
- `unresolvedAcceptances: TCoreUnresolvedAcceptance[]`, sorted by `premiseId`, then `expressionId`.

**Which premises they look at:** every premise that is not struck and whose **root** expression's decision is `"accepted"`, the conclusion premise and derivation premises included. A premise whose root is undecided is not looked at, even if a nested operator in it is accepted. Values are those the closure returns, which premise evaluation reads too. Both are computed under suppression too.

**At most one entry per premise across both fields.**

```ts
type TCoreAcceptanceConflict =
    | {
          kind: "assignmentContradicted"
          premiseId: string
          expressionId: string // the root
          variableId: string // the consequent's variable
          assignedValue: boolean
          assignedBy: "reader" | "axiom" | "default"
          inferredValue: TCoreQuadrivalentValue
          fromVariableIds: string[] // as on TCoreDerivationStep
      }
    | {
          kind: "acceptedPremiseFalse"
          premiseId: string
          expressionId: string // the root
      }
    | {
          kind: "acceptedPremiseInert"
          premiseId: string
          expressionId: string // the right side
      }

interface TCoreUnresolvedAcceptance {
    premiseId: string
    expressionId: string // the whole left side
    variableIds: string[] // every variable in it, once each, in reading order
    neededValue: boolean // what the left side as a whole needs
}
```

Checked in this order, for each premise:

1. **Right side fails `D-8`** (root `implies` or `iff`): `acceptedPremiseFalse` when the premise's value is `false`, otherwise `acceptedPremiseInert`. Never an `unresolvedAcceptances` entry. A derivation premise never reports inert; `D-1` covers it.
2. **`assignmentContradicted`:** the forward step fires, and the consequent's variable holds an assigned value that the written value (after the negation flip) disagrees with. Row 9. A value assigned to a variable bound to a premise of the same argument does not count: evaluation ignores it.
3. **`unresolvedAcceptances`:** the antecedent is unknown, and the premise needs it to take a value: `false` for an `implies` whose consequent is `false`; the consequent's value for an `iff` whose consequent is `true` or `false`. Rows 18 to 20. `variableIds` lists the variables in the left side and does not claim that each needs a value. A contested side is not reported here.
4. **`acceptedPremiseFalse`:** the premise's value is `false` and nothing above explains it. Rows 4 and 10c. An `and`, `or`, `xor` or `not` root is never inert: it only restricts values.

**`assignedBy`.** `"axiom"` when the variable is in `forcedTrueVariableIds` (the set that already says who cannot be credited); `"default"` when it is in the new option `defaultVariableIds`, which `evaluateWithDefaults` fills with the defaults no override replaced; otherwise `"reader"`. Attribution never reads `defaultVariableIds`, so what counts as the reader's assertion does not change. A caller that passes `deriveDefaultAssignment()` to `evaluate` itself must supply `defaultVariableIds`, or those values read as the reader's.

### The rules version (decision M)

`EVALUATION_RULES_VERSION` is exported and starts at 1; every `ok` result carries it as `evaluationRulesVersion`. It is raised whenever the same argument and input can evaluate to a different result.

### The new grammar rule (decision E)

**`D-8` — Inference consequent is a variable or a negated variable.** Derivable tier.

- **Rule.** In every premise whose root is `implies` or `iff`, the root's second operand (position 1), looked through formula nodes, is a `variable` expression, or a `not` whose operand, looked through formula nodes, is a `variable` expression.
- **Invalid:** `A → (B ∧ C)`; `A ↔ (B ∨ C)`; `A → ¬¬B`; `A → ¬(B ∧ C)`.
- **Valid:** `A → B`; `(A ∧ C) → B`; `A → ¬B`; `A ↔ ¬B`; `A → (B)` (a formula buffer is looked through; `P-3` reports the buffer separately).
- **Violation:** `tier: "derivable"`, `code: "D-8"`, with `premiseId` and `expressionId` set to the consequent expression.
- **Validator:** `validateD8` in `src/lib/grammar/validators/derivable.ts`, added to `validateDerivable`. The code is added to `GrammarRuleCodeSchema` in `src/lib/grammar/types.ts`.

**Why Derivable.** Evaluable would make `evaluate()` refuse every argument holding such a premise, but the decision is that the premise still evaluates and only infers nothing. Presentable is for cosmetic and clarity rules, and this is not cosmetic: the premise cannot do what an inference is for. Derivable is the tier for "a well-formed Proposit argument", which this is. The engine has no gate at Derivable, so nothing throws and every existing argument still loads and evaluates; a consumer that validates at Derivable before storing would start refusing such arguments until they are rewritten, and the release notes say so. The code `D-7` is reserved, so the next free code is `D-8`.

**Derivation premises and naked-Q.** A populated derivation premise is `IMPLIES(source, Q)` with `Q` a variable at position 1, so it always passes `D-8`. A naked-Q derivation premise has a `variable` root, so `D-8` does not apply. `D-1` already requires a derivation premise's consequent to be a bare variable, so `D-8` skips derivation premises, so that one defect is never reported twice.

**Overlap with existing rules.** `S-5` only says where `implies`/`iff` may sit, `S-8` their arity, `E-5` that a derivation premise has a consequent, and `D-1` a derivation premise's shape; none speaks to an authored premise's consequent. `P-2` (no double negation) also reports `A → ¬¬B`; both reports are correct, for different reasons.

**Who is affected.** `examples/arguments/*.yaml` has no compound consequent (checked). The conclusion premise is covered too: a conclusion such as `A → (B ∧ C)` is reported. Users who wrote such a premise lose a result they had through the nested accepted `and` (row 6); the release notes say how to rewrite it, as two premises `A → B` and `A → C`.

### Evaluation

- **`canDerive`** (`argument-evaluation.ts:482-484`): derivation is not suppressed, and some accepted operator is an `implies` or `iff`.
- **`acceptanceConflicts`** is computed after the closure and the premise evaluations, from the propagated assignment, the decisions and `struckIds`.

- **Premise evaluation** reads a premise-bound variable's value from the closure's result instead of evaluating its premise again (decision N).

Nothing else in `evaluateArgument` changes.

### Carrying (decision H)

`carryInference` keeps carrying a reinforce as `accepted` only at a conditional root; `nonConditionalRoot` and `nestedReinforce` stay. The stated reason changes from "an accepted `and` forces its children true" to: only an accepted conditional root is used to infer, and a reinforce says the step holds (the maintainer's decision of 2026-10-02), so a reinforce elsewhere has nothing to carry into inference. Places: `docs/api-reference.md:1880`, `src/lib/types/response.ts:286-287`, `carry.ts:245-247`, `AGENTS.md:86`.

### Cases

Arguments are built with `buildArgument`; every premise is accepted as a whole premise (every operator but `not`) unless the row says otherwise. Each result is four values, in this order: `conclusionTrue` / `assertedByReader` (T or F) / `reachedWithoutAssertion` (T or F) / `contestedVariableIds` by name. The last column is the proposed `acceptanceConflicts`, any `unresolvedAcceptances` entry ("unresolved"), and any `D-8` report.

| # | Input | Today | Proposed | Conflicts and `D-8` |
| --- | --- | --- | --- | --- |
| 1 | conclusion `Q ∧ R` accepted; premise `M → N`; nothing given | `true` / F / T / [] | `null` / F / F / [] | none |
| 2 | conclusion `¬C`, its `not` accepted per operator (a `not` is never offered, but `evaluate` takes it); nothing given | `true` / F / T / [] | `null` / F / F / [] | none |
| 3 | conclusion `Q`; premise `Q ∧ R`; nothing given | `true` / F / T / [] | `null` / F / F / [] | none |
| 4 | conclusion `Q`; premise `(¬C) ∧ Q`; reader `C` true | `true` / F / T / [] (`Q` forced true) | `null` / F / F / [] | `acceptedPremiseFalse` on the premise |
| 5 | conclusion `C`; premise `A → (B ∧ C)`; nothing given | `true` / F / T / [] (`B`, `C` forced by the nested `and`) | `null` / F / F / [] | `acceptedPremiseInert` on `B ∧ C`; `D-8` on `B ∧ C` |
| 6 | **compound consequent:** as 5, reader `A` true | `true` / F / T / [] (by the nested `and`) | `null` / F / F / [] (the premise infers nothing) | `acceptedPremiseInert` on `B ∧ C`; `D-8` on `B ∧ C` |
| 7 | conclusion `Q`; premise `P → Q`; reader `P` true | `true` / F / T / [] | unchanged | none |
| 8 | conclusion `Q`; premise `Q ∧ R`, **rejected**; nothing given | `null` / F / F / [] (struck) | unchanged | none (struck) |
| 9 | **assigned value contradicted:** conclusion `B`; premise `A → B`; reader `A` true, `B` false | `CONTESTED` / T / T / [A, B] | `false` / T / T / []; the premise's `rootValue` is `false` | `assignmentContradicted`: `B`, assigned `false`, inferred `true` |
| 10 | conclusion `Q`; premise `P ∨ Q`; reader `P` false | `true` / F / T / [] | `null` / F / F / [] | none (the premise is unknown) |
| 10b | conclusion `Q`; premise `P ⊻ Q`; reader `P` false | `true` / F / T / [] | `null` / F / F / [] | none |
| 10c | conclusion `Q`; premise `P ∨ Q`; reader `P` false, `Q` false | `CONTESTED` / T / T / [P, Q] | `false` / T / F / [] | `acceptedPremiseFalse` on the premise |
| 11 | **negated consequent:** conclusion `¬C`; premise `A → ¬C`; reader `A` true | `null` / F / F / [] (nothing reaches `C`) | `true` / F / T / [] (`C` derived `false`) | none |
| 12 | conclusion `Q`; premises `P → Q`, `P`, `¬P`; reader `P` true | `null` / F / F / [] (contradictory set: nothing derived) | unchanged. Rejecting `¬P` gives `true` / F / T / [], today and after | none |
| 13 | **sky/earth:** conclusion `B`; premise `A → B`, **rejected**; reader `A` true, `B` true | `true` / T / F / []; premise struck, `survivingSupportingPremiseCount` 0 | unchanged: the conclusion is the reader's, and the argument reaches nothing | none (struck) |
| 14 | conclusion `Q`; premises `P → Q`, `Q → R`; reader `P` true, `R` false | `CONTESTED` / F / F / [P, Q, R] | `true` / F / T / [] (`Q` derived forward; nothing runs back from `R`) | `assignmentContradicted` on `Q → R`: `R`, assigned `false`, inferred `true` |
| 15 | conclusion `C`; premise `(A ∧ B) → C`; nothing given | `true` / F / T / [] (`A`, `B` forced by the nested `and`, then `C`) | `null` / F / F / [] | none |
| 16 | conclusion `C`; premises `A → C`, `A → ¬C`; reader `A` true (the example in `skills/proposit-core/docs/evaluation.md:73-87`) | `true` / F / T / [A] | `CONTESTED` / F / F / [C] | none (the conflict is between two inferences, and is in `contestedVariableIds`) |
| 17 | **`iff` forward:** conclusion `B`; premise `A ↔ B`; reader `A` true | `true` / F / T / [] | unchanged. With `A` false: `false` / F / F / [] today and after | none |
| 18 | **`iff` with `B` set, `A` unknown:** conclusion `A`; premise `A ↔ B`; reader `B` true | `true` / F / T / [] (`A` derived right to left) | `null` / F / F / [] | unresolved: the `A` expression, variables [`A`], needed `true` |
| 19 | **`implies` with `B` false, `A` unknown:** conclusion `A`; premise `A → B`; reader `B` false | `false` / F / F / [] (`A` derived by modus tollens) | `null` / F / F / [] | unresolved: the `A` expression, variables [`A`], needed `false` |
| 20 | conclusion `B`; premise `(A ∧ C) → B`; reader `B` false | `CONTESTED` / T / T / [B] (`A`, `C` forced by the nested `and`, then `B`) | `false` / T / F / [] | unresolved: the `A ∧ C` expression, variables [`A`, `C`], needed `false` |

**Notes on the rows:**

- **Rows 9 and 13** are the maintainer's two examples.
- **Row 9's `reachedWithoutAssertion: true`** beside `conclusionTrue: false` is the field's existing meaning: with the reader's `B` withheld, the argument alone reaches `B` true. It is unchanged from today.
- **`claimAttribution`** goes from `{}` to omitted in rows 2-4, 10, 10b and 10c, because nothing conditional is accepted there (Goal 6). Row 1 keeps `{}`: its premise `M → N` is accepted, so something could be derived. (Corrected at implement: this note first listed rows 1-4.)
- **Row 17 with `A` false**: today's value is inferred from the rule as written, and the step-1 tests confirm it.

## Acceptance criteria

All cases are built with `buildArgument` from `test/evaluation/fixtures.ts`, with whole-premise decisions from `canonicalizeOperatorAssignments`, and evaluated with `engine.evaluate` at default options.

1. **Case rows.** Every row 1-20 gives the "Proposed" values for `conclusionTrue`, `conclusionAttribution` and `contestedVariableIds`, and exactly the listed `acceptanceConflicts` and `unresolvedAcceptances` entries (all fields). Rows 5 and 6 report one `D-8` violation from `validate("derivable")`, naming the consequent; every other row reports none.
2. **Non-conditional acceptances derive nothing.** `and`, `or`, `xor` and `not`, each at a root, nested under an `implies` antecedent, and nested under another `and`, each with an input that would trigger the old rule: with the acceptance, `propagatedVariableValues` equals the result without it, and no provenance step names the operator.
3. **Forward only.** `A → B` with `B` false, and `A ↔ B` with `B` set, derive nothing for `A`. `A ↔ B` with `A` true and with `A` false gives `B` the same value, and `A ↔ ¬B` gives `B` the opposite.
4. **Reader values are never changed.** In rows 4, 9, 10c, 14, 19 and 20, every variable the reader assigned has exactly the reader's value in `propagatedVariableValues`, origin `asserted`, and is never in `contestedVariableIds`. An explicit `null` from the reader is filled by inference (`P → Q` accepted, `P` true, `Q: null` gives `Q` true, origin `derived`).
5. **`acceptanceConflicts` and `unresolvedAcceptances`.** Both present (possibly empty), with `evaluationRulesVersion` equal to the exported constant, on every `ok` result, including with `includeDiagnostics` and `includeExpressionValues` both false. Never lists a struck premise, or a premise whose root is undecided while a nested operator is accepted. Sorted as the Design says. Under suppression (row 12's premises with `A → B` added, accepted, reader `A` true and `B` false) it still lists the `assignmentContradicted` entry. At most one entry per premise across both. `assignedBy` is right for a reader's value, an axiom and an untouched default, and attribution is the same with and without `defaultVariableIds`.
6. **`D-8`.** Each Invalid example in the Design gives one `D-8` violation; each Valid example gives none; a populated derivation premise and a naked-Q derivation premise give none; `validate("evaluable")` never includes `D-8`; adding a compound consequent through the engine does not throw.
7. **Order independence.** For each input in criteria 3 and 4 and row 16, 300 fresh builds (random ids change the order premises sort in), plus the premises added in reverse, give one result, conflicts included. This is the method of `test/evaluation/confluence.test.ts:60-140`.
8. **`canDerive`.** With only an `and` accepted and `Q` true, `claimAttribution` is `undefined`. With `P → Q` also accepted, it is present.
9. **Rejection unchanged.** Rows 8, 12 and 13 hold. `test/evaluation/striking.test.ts` and `test/evaluation/conclusion-step.test.ts` pass without modification.
10. **Carrying unchanged.** `carryAnswers` gives the same output. `test/core/response-carry.test.ts` passes, with one exception: the `mergeCarriedInput` test "a carried value the argument's accepted steps contradict comes out contested" asserts an evaluation result, not carrying output, and is changed to expect the carried value to stand and an `assignmentContradicted` entry.
11. **Whole repository.** `pnpm run check` passes. The API surface changes only by the fields, types, constant and option listed under Capability changes, and the `D-8` literal, recorded with `pnpm run api-surface:update`.
12. **Documentation.** After the change, `AGENTS.md`, `README.md`, `docs/api-reference.md`, `docs/Proposit_Grammar.md`, `src/` and `skills/` contain no claim that an accepted `and`, `not`, `or` or `xor` forces a value, that inference runs backward (modus tollens, right-to-left `iff`), or that an inference can contest or change a value the reader assigned. Search for "accepted `and`", "accepted `not`", "accepted `A ∨ B`", "accept `¬A`", "forces its children", "contrapositive", "modus tollens", "backward", "reader's own" and "contested", and read each hit.
13. **Variables bound to a premise.** With `V` bound to premise `C`, and `A → V` and `V → B` accepted:
    - `A` true, `C` unknown: `B` is `true`, both conditionals evaluate `true`, the conclusion `B` is reached without assertion, and nothing is reported. `A → ¬V` with `V ↔ B` gives `B` false.
    - `A` true, `C` false: `V` stays `false`, `B` stays unknown, and `A → V` is the only entry, `acceptedPremiseFalse`.
    - `A` true, and inference makes `C` false: `V` is `CONTESTED` and listed in `contestedVariableIds`.
    - `C` keeps its own value in every case, and a value set on `V` changes nothing.
    - With `W` bound to a premise naming `V`, `W` follows `V`.
    - An attribution rerun that withholds the value settling `V` lets the step write into `V`.
    - `premiseSetSatisfiable` is the same with and without the acceptances.
    - With `V` bound to a rejected `X ∧ Y`, and `A` true: accepted `V`, `¬X` and `A → B` give `B` true; accepted `V`, `¬V` and `A → B` are contradictory and leave `B` unknown. The same holds through `W`, bound to `V ∨ D`. Two premises that share only `V`, directly or through another bound variable, are tested together. The rejected premise's own variables do not count toward the search ceiling.
    - With `V` bound to a rejected conclusion `X → Y`, `V → B` accepted, and `X` and `Y` true: `B` is unknown, in an attribution rerun too, and the conclusion's own result is the same as when it is accepted. A rejection nested in the conclusion, or in a derivation premise, does not stop `V` reading it.
    - With `V` bound to a rejected `X → Y`, and `X` and `Y` true: an accepted `V → B` leaves `B` unknown and not reached without assertion; so does a chain through `W`, bound to `V ∧ D`; a conclusion `V ∨ D` is unknown, and with `D` true it is not reached without assertion; and `A → V` with `A` true still gives `B` true, whatever `X` and `Y` are. A variable bound to a premise that is not rejected keeps its value when inference is suppressed.
    - Each gives one result over 300 fresh builds and with the conditionals added in reverse. A binding cycle given to `closeUnderAcceptedOperators` terminates, with one answer in either premise order.

## Risks

- **Existing tests pin the old rules.** With the proposed rules applied to `propagation.ts` alone on the branch point, 20 existing tests fail in six files:
    - removed rules: `test/core/operator-decisions.test.ts` (`and`, `or`, `not` accepted; and "implies accepted, consequent false -> antecedent derived false"), `test/core/evaluation.test.ts` ("propagates accepted AND"), `test/evaluation/xor-propagation.test.ts` (all five);
    - a reader's value contested: `operator-decisions.test.ts` ("a granted step contradicting the reader's assignment contests it"), `evaluation.test.ts` ("merges a granted step with a contradicting reader assignment"), `test/core/response-carry.test.ts` (one test), `test/evaluation/confluence.test.ts` (six tests, all built on a chain that needs the backward rule or contests a reader's value), `test/evaluation/contested-claims.test.ts` ("reports the claim of a variable that is itself contested").

  Each is inverted (the rule now derives nothing, or the reader's value stands and a conflict entry is listed) or rebuilt on two inferences that fill one unknown variable both ways (row 16's shape), so the merge keeps its coverage. `D-8` may fail grammar tests that expect a clean `validate("derivable")` or `validate("presentable")` on a compound consequent; plan step 3 measures that.
- **Consumers that stored results.** Results move for any input with a non-conditional acceptance (whole-premise acceptance is the common source), with backward inference, or where the reader's values disagree with an accepted inference. `CONTESTED` reader values disappear. The release notes give before and after values for rows 1, 9, 13, 15, 19 and 20.
- **Lost results.** Users relying on disjunctive syllogism through an accepted `or`, on modus tollens, or on a compound consequent lose those values. The release notes say how to write each as conditionals.
- **Consumers gating on Derivable.** A consumer that validates at Derivable before storing would refuse an argument with a compound consequent until it is rewritten. The release notes say so.
- **Monotonicity.** It rests on the reader set, and the premise-bound variables the set values settle, being fixed for the whole run. The `AGENTS.md` rewrite states this, and criterion 7 pins it.
