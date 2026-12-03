# API Reference

## `ArgumentEngine`

### `new ArgumentEngine(argument, claimLibrary, options?)`

Creates an engine scoped to `argument` (`{ id, version }`, without `checksum` — it is computed lazily). Requires a `claimLibrary` implementing `TClaimLookup` (used to validate claim references on variables). The engine takes no citation library: the connection libraries are passed to the methods that read them, such as `populateFromCitations`. As of v0.10.0 the previously separate `sourceLibrary` and `claimSourceLibrary` are gone — sources are now claims with `type: 'citation'` and live in the unified `ClaimLibrary`. Accepts an optional `options?: TLogicEngineOptions` parameter with `checksumConfig?: TCoreChecksumConfig` (configures which fields are included in entity checksums), `positionConfig?: TCorePositionConfig` (configures the position range for expression ordering — defaults to signed int32: `[-2147483647, 2147483647]` with initial `0`), `behavior?: 'assistive' | 'permissive'` and `generateId?: () => string`.

With the default type parameters the argument accepts only the core fields, and TypeScript rejects extra keys such as `title` or `description` in an object literal. To carry fields of your own, widen the type parameter (`ArgumentEngine<TCoreArgument & { title: string }>`, or the matching parameter on `PropositCore`). `TLogicEngineOptions` is the universal config type accepted by all engine/manager classes.

---

### `createPremise(options?)` → `TCoreMutationResult<PremiseEngine>`

Creates a new `PremiseEngine`, registers it with the engine, and returns it wrapped in a mutation result with the changeset. If no conclusion is currently set, the new premise is automatically designated as the conclusion (reflected in the changeset's `roles` field). In a [response](#response-arguments) it is not: a response has no conclusion.

Also auto-creates a premise-bound variable for the new premise, included in the changeset's `variables.added`.

**Typed-bag form (preferred since v0.11.0):**

```typescript
engine.createPremise({
    type: "freeform" | "derivation", // default: "freeform"
    derivedClaimId: string, // required when type === "derivation"
    extras: Record<string, unknown>, // optional extension fields
    symbol: string, // optional auto-created variable symbol
})
```

When `type === "derivation"`, the engine looks up `derivedClaimId` in the claim library, materializes a claim-bound variable for it via `ensureClaimBoundVariable` (if one does not already exist), and initializes the expression tree to **naked-Q form** — a single variable expression at the root referencing the consequent.

**Legacy positional form (still supported for backward compatibility):**

```typescript
engine.createPremise(extras?, symbol?)  // always creates a freeform premise
```

Throws:

- `CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID` — when `type === "derivation"` and `derivedClaimId` is absent.
- `CREATE_DERIVATION_CLAIM_NOT_FOUND` — when `type === "derivation"` and the claim is not in the library.

---

### `createPremiseWithId(id, options?)` → `TCoreMutationResult<PremiseEngine>`

Same as `createPremise` but accepts an explicit `id` as the first argument instead of generating one. Mirrors `createPremise` in both typed-bag and legacy positional forms. Throws if a premise with the given ID already exists.

---

### `retargetDerivationPremise(premiseId, claimId)` → `TCoreMutationResult<TPremise>`

Points a derivation premise at another claim: its `derivedClaimId` becomes `claimId`. Everything else about the premise is kept: its id, type, extra fields (such as a title), its own premise-bound variable, and every expression. The antecedent is not rebuilt for the new claim; call `populateFromCitations` or `populateFromAxioms` for that.

**The concluded variable.** The variable in the consequent slot (the root of a naked-Q premise, or the second child of an `implies` or `iff` root) is moved to `claimId`, at the claim's current version, only when that cannot change any other premise: it is bound to the old derived claim, and no other expression in the argument names it. **A consequent variable that another expression also uses is left bound to the old claim, for you to rebind with `updateVariable`**, which moves every premise that uses it. Until you do, `validate("evaluable")` reports E-5 and `validate("derivable")` reports D-1 for the premise. Rebinding first and retargeting second reaches the same state. A consequent already bound to `claimId`, or one that cannot be found because the premise is malformed, is left alone.

**A claim that already has a derivation premise is not refused.** The argument then has two derivation premises for that claim, which the Evaluable tier reports as E-6 for both, exactly as when such a premise is created with `createPremise`. `removeDuplicateDerivationPremises` resolves it. This follows the engine's rule that a mutation throws only on a Structural violation.

Returns the premise's data after the change, and a changeset listing the premise (with its recomputed checksum) under `premises.modified` and, when the concluded variable was moved, that variable under `variables.modified`. Subscribers are notified once. Retargeting to the claim the premise already derives changes nothing and returns an empty changeset.

Throws:

- `CREATE_DERIVATION_CLAIM_NOT_FOUND` (an `InvariantViolationError`) — when `claimId` is not in the claim library. Nothing changes.
- `Error` — when no premise has `premiseId`, or the premise is not a derivation premise.

_Since v6.1.0._

---

### `ensureClaimBoundVariable(claimId)` → `TClaimBoundVariable`

Idempotent lookup-or-create for a claim-bound variable. If a claim-bound variable for `claimId` already exists in this argument, it is returned as-is. Otherwise a new variable is created with a fresh UUID, the current version of the claim from the `ClaimLibrary`, and an auto-generated symbol (`"P0"`, `"P1"`, ...) with collision avoidance.

Used internally by derivation premise initialization but also available to callers that need to pin a claim as a propositional variable without creating a full premise.

Creating a variable is an edit like any other: the argument's checksums are recomputed on the next read, the reactive snapshot (`getSnapshot`) lists the variable, and subscribers are notified once. Finding an existing variable changes nothing and notifies no one. The method returns the variable rather than a changeset, so a caller that persists changesets records a created variable itself.

Throws `CLAIM_NOT_FOUND` when `claimId` is not present in the claim library.

_Since v0.11.0._

---

### `validateDerivationStructures()` → `TInvariantValidationResult`

Returns the derivation-specific subset of `validateEvaluability` checks. Only `type: "derivation"` premises are inspected; freeform premises are ignored. Useful for pre-checking derivation structure before entering the full evaluation pipeline, without requiring a conclusion or complete role state.

In v1.0 this method's checks have been folded into the four-tier grammar — derivation-premise shape lives at the Derivable tier (D-1..D-6) and naked-Q is a **valid Derivable state** (no longer a `DERIVATION_STRUCTURE_INVALID_AT_EVALUATION` throw). For new code, prefer `engine.validate('derivable')` and filter the returned `TViolation[]` by `code` starting with `D-`. The `validateDerivationStructures()` wrapper is retained for backwards compatibility.

---

### `removePremise(premiseId)` → `TCoreMutationResult<TCorePremise>`

Removes a premise and clears its role assignments. When the removed premise was the conclusion of a standard argument, the remaining premise with the lowest id becomes the conclusion; a [response](#response-arguments) promotes nothing. Also cascade-deletes any premise-bound variables targeting the removed premise (which in turn cascade-deletes their referencing expressions). Returns the removed premise data. The changeset lists the premise, its own expressions, and everything the cascade removed or changed.

The removed premise's `PremiseEngine` is [detached](#detached--boolean): a caller still holding it can read it as it was when it was removed, but every edit through it throws, and it no longer reads the argument's later variables. If the removal itself fails and is undone, the same object comes back, still attached.

---

### `getPremise(premiseId)` → `PremiseEngine | undefined`

Returns the `PremiseEngine` for the given ID, or `undefined`.

---

### `hasPremise(premiseId)` → `boolean`

Returns `true` if a premise with the given ID exists.

---

### `listPremises()` → `PremiseEngine[]`

Returns all premises sorted by ID.

---

### `listPremiseIds()` → `string[]`

Returns all premise IDs sorted alphabetically.

---

### `addVariable(variable)` → `TCoreMutationResult<TPropositionalVariable>`

Registers a claim-bound variable (without `checksum` — it is computed lazily) for use across all premises. The variable must include `claimId: string` and `claimVersion: number` fields referencing a valid entry in the `ClaimLibrary`. Throws if the `id` or `symbol` already exists, if `argumentId`/`argumentVersion` don't match the engine's argument, or if the claim reference is not found in the claim library. Only accepts claim-bound variables — use `bindVariableToPremise` for premise-bound variables.

---

### `bindVariableToPremise(variable)` → `TCoreMutationResult<TPropositionalVariable>`

Registers a premise-bound variable whose truth value is derived from another premise's evaluation. The variable must include `boundPremiseId`, `boundArgumentId`, and `boundArgumentVersion` fields. Throws if the `id` or `symbol` already exists, if `boundPremiseId` does not reference an existing premise, if `boundArgumentId` does not match this argument, or if binding would create a circular dependency.

During evaluation, a premise-bound variable takes the bound premise's root value. An accepted conditional that concludes the variable can also give it a value, when the values already set do not decide the premise (see [Where values are inferred](#where-values-are-inferred)). If the bound premise is empty, or the reader rejected it (for the conclusion premise, its root operator), it contributes nothing, and the variable is `null` (unknown) unless such a conditional fills it. Circularity detection is transitive — if premise A's variable Q is bound to premise B, and premise B uses a variable R bound to premise A, the binding is rejected.

---

### `bindVariableToExternalPremise(variable)` → `TCoreMutationResult<TPropositionalVariable>`

Registers a premise-bound variable that references a premise in a **different** argument. The variable must include `boundPremiseId`, `boundArgumentId`, and `boundArgumentVersion` fields, where `boundArgumentId` does NOT match this engine's argument (use `bindVariableToPremise` for internal bindings). Calls `canBind(boundArgumentId, boundArgumentVersion)` for validation.

External bindings are evaluator-assigned during evaluation — they are NOT lazily resolved. They appear as free variables in truth-table generation (like claim-bound variables). The binding is navigational: it tells the reader where the proposition is defined, but the evaluator assigns the truth value.

---

### `bindVariableToArgument(variable, conclusionPremiseId)` → `TCoreMutationResult<TPropositionalVariable>`

Convenience method for binding a variable to another argument's conclusion. Sets `boundPremiseId` to the provided `conclusionPremiseId` and delegates to `bindVariableToExternalPremise`. The caller resolves the conclusion premise ID from their knowledge of the target argument.

---

### `canBind(boundArgumentId, boundArgumentVersion)` → `boolean` _(protected)_

Returns whether this engine allows binding to the specified external argument version. Default returns `true`. Override in subclasses to inject validation policy (e.g., only allow binding to published argument versions). Called by `bindVariableToExternalPremise` and `bindVariableToExpression` before registration, and by `rebaseResponse` for the newer target version; each throws if `false`.

---

### `getVariablesBoundToPremise(premiseId)` → `TPropositionalVariable[]`

Returns the premise-bound variables bound to the given premise of this argument. A variable bound into another argument is never included, even when that argument's premise has the same ID. This is a linear scan over all variables.

---

### `updateVariable(variableId, updates)` → `TCoreMutationResult<TPropositionalVariable>`

Updates variable fields. For claim-bound variables, allowed updates are `symbol`, `claimId`, `claimVersion` (`claimId` and `claimVersion` must be provided together). For premise-bound variables, allowed updates are `symbol`, `boundPremiseId`, `boundArgumentId`, `boundArgumentVersion`. Throws if updates include fields from the wrong binding type. For expression-bound variables, `symbol` may change, but any change to a binding field (`boundExpressionId`, `boundAspect`, `boundArgumentId`, `boundArgumentVersion`) throws, since only `rebaseResponse` re-points one, and no update converts a variable to or from the expression-bound shape. Returns a mutation result with the modified variable.

---

### `removeVariable(variableId)` → `TCoreMutationResult<TPropositionalVariable>`

Removes the variable and cascade-deletes all expressions referencing it across every premise (including subtree deletion and operator collapse). Returns a mutation result with the removed variable.

---

### `getVariables()` → `TPropositionalVariable[]`

Returns all registered variables sorted by ID, with checksums.

---

### `getVariable(variableId)` → `TPropositionalVariable | undefined`

Returns a variable by ID in O(1) time, or `undefined` if not found.

---

### `hasVariable(variableId)` → `boolean`

Returns `true` if a variable with the given ID exists. O(1).

---

### `getVariableBySymbol(symbol)` → `TPropositionalVariable | undefined`

Returns the variable with the given symbol in O(1) time, or `undefined` if no variable has that symbol.

---

### `buildVariableIndex(keyFn)` → `Map<K, TVar>`

Builds a `Map` keyed by a caller-supplied function over all variables. Useful for indexing by extension fields (e.g. `statementId`). The caller should cache the result — this is O(n) per call.

```typescript
// Example: index variables by a custom extension field
const byStatementId = engine.buildVariableIndex((v) => v.statementId)
```

---

### `getExpression(expressionId)` → `TPropositionalExpression | undefined`

Returns an expression by ID from any premise in O(1) time. Uses the shared expression index internally.

---

### `hasExpression(expressionId)` → `boolean`

Returns `true` if an expression with the given ID exists in any premise. O(1).

---

### `getExpressionPremiseId(expressionId)` → `string | undefined`

Returns the ID of the premise containing the given expression, or `undefined`. O(1).

---

### `findPremiseByExpressionId(expressionId)` → `PremiseEngine | undefined`

Returns the `PremiseEngine` instance that contains the given expression, or `undefined`. O(1).

---

### `getAllExpressions()` → `TPropositionalExpression[]`

Returns all expressions across all premises, sorted by ID.

---

### `getExpressionsByVariableId(variableId)` → `TPropositionalExpression[]`

Returns all expressions that reference the given variable ID, across all premises.

---

### `listRootExpressions()` → `TPropositionalExpression[]`

Returns the root expression from each premise that has one.

---

### `patchExpressionAppFields(expressionId, fields)` → `void`

Patches application-specific fields onto an expression across all premises,
then marks the expression and its ancestors dirty so the next checksum flush
recomputes from the patched values. Resolves the owning premise internally,
replaces the expression with a patched copy, and marks it dirty — callers cannot
patch without marking (stale checksum) or mark without patching (no-op). An
expression object or `snapshot()` obtained before the call keeps its old fields;
call `getExpression` again to see the new ones. The argument then treats the
patch as a change like any other: its cached checksums are recomputed on the next
read, its reactive snapshot (`getSnapshot`) is rebuilt for that premise, its
subscribers are notified, and a patch that fails is undone. Throws if
`expressionId` is unknown.

A field whose value is `undefined` is **deleted** rather than assigned, so
clearing one restores the shape and the checksum the entity had before it was
set. The same rule holds everywhere caller-supplied fields are spread into an
entity: `setExtras` on both `ArgumentEngine` and `PremiseEngine` (and therefore
both `updateExtras`), and the `ArgumentParser` `map*` hooks.

The `fields` parameter is typed as `Partial<TExpr>`, generic over the engine's
expression type parameter (which consumers extend with app-level fields like
`creatorId` / `createdOn`). Only fields present in the engine's
`checksumConfig.expressionFields` will affect the entity checksum on the
next `flushChecksums()` call.

Added in **2.3.1**.

---

### `setConclusionPremise(premiseId)` → `TCoreMutationResult<TCoreArgumentRoleState>`

Designates a premise as the conclusion. Throws if the premise does not exist, and throws for a [response](#response-arguments), which has no conclusion.

---

### `clearConclusionPremise()` → `TCoreMutationResult<TCoreArgumentRoleState>`

Removes the conclusion role assignment.

---

### `getConclusionPremise()` → `PremiseEngine | undefined`

Returns the conclusion `PremiseEngine`, if one has been set.

---

### `listSupportingPremises()` → `PremiseEngine[]`

Returns all supporting premises, sorted by ID. What counts as supporting depends on the kind of argument:

- **Standard argument:** inference premises (rooted at `implies` or `iff`) that are not the conclusion, derived automatically.
- **Response:** every premise that is not a link (see [Response arguments](#response-arguments)). A response has no conclusion to support; its other premises are the reasoning its links may rest on.

> **Not a list of what the author offered in support.** In a standard argument the selection is by tree shape, not authorship: every citation- or axiom-backed derivation premise is rooted at `implies` (`IMPLIES(source, Q)`) and so is included. That makes the result the wrong input for any total meant to speak for what the author offered in support. Test authorship with `getPremiseType() === "derivation"`.

---

### `getRoleState()` → `TCoreArgumentRoleState`

Returns `{ conclusionPremiseId? }`. Supporting premises are derived from expression type, not stored in role state.

---

### `collectReferencedVariables()`

Returns a cross-premise summary of every variable referenced by expressions, keyed by `id` and `symbol`.

---

### `validateEvaluability()` → `TValidationResult`

Checks whether the argument is structurally ready to evaluate. Returns `{ ok, issues }`. The sweep includes a derivation premise pre-flight: every `type: "derivation"` premise is checked against the Derivable-tier rules (D-1..D-6 — see `docs/Proposit_Grammar.md` §3.3). **Naked-Q derivation premises are valid in v1.0** and are skipped by `evaluate()` / `checkValidity()` rather than being rejected (this replaces the pre-1.0 `DERIVATION_STRUCTURE_INVALID_AT_EVALUATION` throw). Use `validateDerivationStructures()` to isolate derivation checks, or prefer `engine.validate('derivable')` for the full Derivable-tier violation list.

As of v0.12.0, `evaluate()` and `checkValidity()` additionally run a claim-type pre-pass on their assignment input. If the assignment contains an entry for a claim-bound variable whose bound claim has `type === "axiomatic"`, the call is rejected with `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN` before any evaluation work runs. This is enforced inside `ArgumentEngine` (not in the standalone evaluator), so the structural `TArgumentEvaluationContext` interface is unchanged. As of v0.12.1, key presence is checked via `Object.hasOwn`, so an explicit `undefined` value in the assignment map is rejected too.

---

### `evaluate(assignment, options?)` → `TArgumentEvaluationResult`

Evaluates all relevant premises under the given expression assignment (`TCoreExpressionAssignment`). The assignment contains `variables` (a `Record<string, boolean | null>`) and `operatorAssignments` (a `Record<string, "accepted" | "rejected">` mapping operator expression IDs to a reader's decision about that step).

**An operator decision is not a truth value.** `"accepted"` says the reader agrees that the relationship the formula states between its variables is correct; it asserts no value. An accepted `implies` or `iff` may then be used to infer values for variables the reader left unknown, an `implies` from left to right and an `iff` in both directions (see [Where values are inferred](#where-values-are-inferred)); an accepted `and`, `or`, `xor` or `not` infers nothing. The reader may still assign values that make an accepted premise false, and evaluation lists that in `acceptanceConflicts`. `"rejected"` says the relationship is wrong and **strikes the whole premise the operator lives in** from the evaluated set, so it cannot be used anywhere in the argument to prove anything — it says nothing about the variables' values, and in particular never forces the expression or its children to `false`. An absent entry means normal evaluation. As of v4.0.0 evaluation emits a set of orthogonal facts rather than a single named grade; see [Evaluation facts](#evaluation-facts) below.

A rejection of the conclusion premise's **root** operator is the one exception to striking: the reader withholds the final step, which is reported as `conclusionInferenceRejected: true` and strikes nothing. See [Evaluation facts](#evaluation-facts).

For a [response](#response-arguments), `evaluate()` returns `ok: false` with the validation code `ARGUMENT_IS_RESPONSE`: a response has no conclusion to evaluate against. Check it with `checkLink` and `checkResponseCoherent` instead.

---

#### Three values in, four values out

A reader assigns one of three values — `true`, `false` or `null` (unknown). Evaluation may report a fourth, `CONTESTED`, when two accepted inferences fill a variable the reader left unknown with opposite values. It is not a shade of unknown: an unknown value is one nobody has spoken to, a contested one has been spoken to twice, in opposite directions.

```typescript
const CONTESTED = "contested"
type TCoreTrivalentValue = boolean | null // what a reader assigns
type TCoreQuadrivalentValue = TCoreTrivalentValue | typeof CONTESTED // what evaluation reports
type TCoreResolvedVariableValues = Record<string, TCoreQuadrivalentValue>
interface TCoreResolvedAssignment {
    variables: TCoreResolvedVariableValues
    operatorAssignments: Record<string, TCoreOperatorAssignment>
}
```

`TCoreExpressionAssignment.variables` stays `TCoreTrivalentValue`, so `CONTESTED` cannot be fed back in as an assignment — that is a compile error, not a runtime check. `TCoreResolvedAssignment` carries what closure produced and is what `PremiseEngine.evaluate` accepts; a reader's assignment is assignable to it, never the reverse. Use `isContested(value)` to narrow.

The four values are Belnap's `FOUR` — each is the set of things we have been told about a proposition: `null` is "told neither", `true` is "told true", `false` is "told false", `CONTESTED` is "told both". Conjunction is told true iff both conjuncts are and told false iff either is; disjunction is dual; negation swaps the two components; `a → b` is `¬a ∨ b` and `a ↔ b` is `(a → b) ∧ (b → a)`, exactly as before. Rows are the left operand:

| `∧`   | T   | F   | N   | B   |     | `∨`   | T   | F   | N   | B   |     | `→`   | T   | F   | N   | B   |     | `↔`   | T   | F   | N   | B   |
| ----- | --- | --- | --- | --- | --- | ----- | --- | --- | --- | --- | --- | ----- | --- | --- | --- | --- | --- | ----- | --- | --- | --- | --- |
| **T** | T   | F   | N   | B   |     | **T** | T   | T   | T   | T   |     | **T** | T   | F   | N   | B   |     | **T** | T   | F   | N   | B   |
| **F** | F   | F   | F   | F   |     | **F** | T   | F   | N   | B   |     | **F** | T   | T   | T   | T   |     | **F** | F   | T   | N   | B   |
| **N** | N   | F   | N   | F   |     | **N** | T   | N   | N   | T   |     | **N** | T   | N   | N   | T   |     | **N** | N   | N   | N   | T   |
| **B** | B   | F   | F   | B   |     | **B** | T   | B   | T   | B   |     | **B** | T   | B   | T   | B   |     | **B** | B   | B   | T   | B   |

(`T` = `true`, `F` = `false`, `N` = `null`, `B` = `CONTESTED`.) Restricted to `{T, F, N}` every table is the strong-Kleene table it has always been, so nothing changes for an argument with no conflict in it.

#### Where values are inferred

Only an accepted `implies` or `iff` infers:

- an accepted `A → B` infers from left to right only. It writes `true` into `B` whenever `A` is **told true** (so also when `A` is `CONTESTED`). A false `A` writes nothing, and a false `B` writes nothing back into `A`: there is no modus tollens;
- an accepted `A ↔ B` infers in both directions. Each side that is not unknown writes its value into the other.

The side that receives a value must be a variable or a negated variable (formula nodes looked through); a negated one receives the opposite value. A compound side is evaluated, never written, so an accepted `A ↔ (B ∧ C)` with `B` and `C` true gives `A` true, but `A` true gives `B` and `C` nothing. Grammar rule `D-8` reports a premise with no side to write into: an `implies` with any other consequent, or an `iff` with two compound sides. An accepted `and`, `or`, `xor` or `not`, at any depth, infers nothing. An author who wants such an inference writes it as a conditional: disjunctive syllogism ("`P ∨ Q` and not `P`, so `Q`") becomes the premise `¬P → Q`; a backward step `B` false, so `A` false, becomes `¬B → ¬A`; a compound consequent `A → (B ∧ C)` becomes the two premises `A → B` and `A → C`.

**The reader's values always win.** Inference writes only into variables the reader left unknown — absent, or an explicit `null`. A variable the reader assigned keeps the reader's value whatever an accepted step implies, its provenance is `asserted`, and it is never `CONTESTED`. When an accepted premise disagrees with the reader's values, the disagreement is listed in `acceptanceConflicts` (see [Evaluation facts](#evaluation-facts)). Axiom-bound variables, which the engine seeds `true`, count as assigned, so inference never contests an axiom.

**Variables bound to a premise of the same argument.** Let `V` be bound to premise `P`. `V` has one value, and inference, premise evaluation, `acceptanceConflicts`, `unresolvedAcceptances` and attribution all read it:

- when the values already set (the reader's, axioms and defaults) decide `P`, `V` has `P`'s value and no inference changes it. An accepted `A → V` that disagrees with it evaluates `false` and is listed as `acceptedPremiseFalse`;
- otherwise `V` joins `P`'s current value with whatever accepted conditionals conclude for it. So with `A → V` and `V → B` accepted and `A` true, `B` comes out true even while `P` is unknown. Two opposite values leave `V` `CONTESTED`;
- when the reader rejected `P`, `V` takes nothing from it, only what accepted conditionals conclude for `V`. `P` counts as rejected when it is struck, and when it is the conclusion premise and its root operator is rejected. With `P` being `X → Y`, rejected, and `V → B` accepted, setting `X` and `Y` true leaves `B` unknown. The contradiction check (`premiseSetSatisfiable`) does not read `P` through `V` either: there `V` can be true or false, like an ordinary claim.

Nothing flows from `V` back into the variables of `P`, and a value the reader sets on `V` itself is ignored. The result carries `V`'s value in `assignment.variables`.

**Where `CONTESTED` comes from.** Each inference merges what it writes into the variable's current value — the join of the knowledge order — instead of overwriting it or declining to write. Two inferences that fill one unknown variable with opposite values (`A → C` and `A → ¬C`, `A` true) therefore leave it `CONTESTED`, with both steps named in `variableProvenance[C].contestedBy`, rather than letting whichever premise sorted first decide. A contested value travels through an `iff` too, so a claim the reader set can contest the claim on the other side: with `C → A` and `A ↔ B` accepted, `C` true and `B` false, `A` is contested and `B` stays false. The closure reaches the same fixed point whatever order it visits premises in: each trigger reads a truth _component_, which only ever gains components, and the set of reader-assigned variables is fixed before the run starts, as are the premise-bound variables the set values decide.

The forward rule of `implies` fires on a `CONTESTED` antecedent — it is told true, among other things — and that is modus ponens off a contested premise, invalid in Belnap's FDE. **This is a deliberate divergence.** Propagation and evaluation answer different questions: evaluation asks what a formula displays and uses the FDE tables above unmodified, while propagation asks what a step the reader _accepted_ licenses. Refusing to carry an accepted step through a conflict would freeze every downstream variable at `null`, and the exact-value alternative ("fire only when `A` is exactly `true`") is not monotone in the knowledge order — a variable later becoming contested would retract the derivation.

Because only the told-true component travels forward through `implies`, a contested variable can produce an uncontested `true` downstream, and a contested premise can hide behind a `false` aggregate. Read `contestedVariableIds`, never the aggregates, to find out whether anything is contested. `contestedClaimIds` answers the same question by claim, including a claim whose separate variables settled true and false.

**Rendering it.** `CONTESTED` must not be shown as a flavour of unknown. It means _two steps you accepted, run on your inputs, fill this both true and false_ — a state only the reader can resolve, by changing an assignment or withdrawing an acceptance. `variableProvenance[id].contestedBy` names the steps to point at.

Claim-type-aware pre-pass (v0.12.0): before delegating to the standalone evaluator, `ArgumentEngine.evaluate` walks all claim-bound variables. If the caller's assignment includes any entry (as determined by `Object.hasOwn`) for any axiomatic-bound variable, evaluation aborts with `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`. Otherwise the engine builds an effective assignments map: caller entries unchanged, plus a forced `true` for every axiomatic-bound variable. Citation- and normal-bound variables continue to behave exactly as today (caller assigns; unassigned → `null`).

Options:

- `validateFirst` (default `true`) — run validation before evaluating.
- `includeExpressionValues` (default `true`) — include per-expression truth maps.
- `includeDiagnostics` (default `true`) — include inference diagnostics.
- `strictUnknownAssignmentKeys` (default `false`) — reject assignment keys not referenced by evaluated premises.
- `forcedTrueVariableIds` — variable IDs the reader cannot be credited with: never read back as reader assertions, and left out of the reached-without-assertion counterfactual. `ArgumentEngine.evaluate` supplies its axiomatic-bound set automatically; standalone callers of `evaluateArgument` pass their own. Unless the next option is given, these are also pinned `true` in the satisfiability search.
- `satisfiabilityForcedTrueVariableIds` — variable IDs pinned `true` in the premise-set satisfiability search, when that set differs from the one above. Defaults to it. `ArgumentEngine.evaluate` supplies every **grounded** variable here — citation as well as axiomatic — because whether the premises can hold together is a question about the argument, and a cited claim is taken at its source's word, exactly as `checkValidity` does. The two are separate deliberately: a reader may disagree with a source, so their assignment on a citation-bound variable is their own assertion and a citation must stay out of `forcedTrueVariableIds`. Widening that one instead is the mistake this option exists to prevent — it silently strips the reader's attribution and inverts the counterfactual.
- `defaultVariableIds` — variable IDs whose assigned value is a default nobody confirmed. Read only to report `assignedBy: "default"` in `acceptanceConflicts`; it changes no value and no attribution. `evaluateWithDefaults` supplies it; a caller that merges `deriveDefaultAssignment()` itself passes its own.
- `premiseSetSatisfiable` — a satisfiability answer the caller already has, which skips the search.

---

### Evaluation facts

`TCoreArgumentEvaluationResult` reports independent facts; composing them into a label is the consumer's job, and core ships no label strings. The two questions a consumer normally asks — what is the conclusion's truth value, and did the argument reach it — are answered by different fields and must not be collapsed.

| Field                                           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `conclusionTrue`                                | Truth value of the conclusion premise's root. `CONTESTED` only when a variable it reads is contested: two accepted inferences filled a variable the reader left unknown both true and false.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `contestedVariableIds`                          | Variable IDs whose value came out `CONTESTED`, sorted: variables the reader left unknown that two accepted inferences filled both ways. A variable bound to a premise of the same argument is listed only when an accepted step concluded a value for it. Always present; **not** diagnostics-gated. The only fact that always records a conflict between inferences — every aggregate on this table can read clean while one exists. A conflict between the reader's values and an accepted premise is in `acceptanceConflicts` instead.                                                                                                                          |
| `contestedClaimIds`                             | Claim IDs whose bound variables, joined, come out `CONTESTED`, sorted. Always present; **not** diagnostics-gated. Catches two variables of one claim settling `true` and `false`, which `contestedVariableIds` cannot see because each is clean on its own, and also lists the claim of every contested variable. Only claim-bound variables an evaluated premise names count; variables bound to one claim at different versions count as one claim. A premise the reader struck still counts for the values the reader assigned its variables, though not for values it would have derived. A report, not a verdict: no other field moves.                       |
| `acceptanceConflicts`                           | Every conflict between the reader's values and a premise the reader accepted, as `TCoreAcceptanceConflict` entries (below). Always present (`[]` when there is none); **not** gated on `includeDiagnostics` or `includeExpressionValues`. Looks only at premises that are not struck and whose root operator is accepted — the conclusion premise and derivation premises included; a premise whose root is undecided is left out even when a nested operator is accepted. A premise appears at most once across this list and `unresolvedAcceptances`. Computed whether or not derivation is suppressed. Sorted by `premiseId`, then `kind`, then `expressionId`. |
| `unresolvedAcceptances`                         | Accepted premises left unknown because inference cannot write into one of their sides, as `TCoreUnresolvedAcceptance` entries (below). Not conflicts. Covers the same premises as `acceptanceConflicts`, and is always present and never gated. Sorted by `premiseId`, then `expressionId`.                                                                                                                                                                                                                                                                                                                                                                        |
| `evaluationRulesVersion`                        | The exported `EVALUATION_RULES_VERSION` that produced the result, an integer raised whenever the same argument and input can evaluate to a different result. Always present. Put the constant in the key of any cache of results.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `conclusionAttribution.assertedByReader`        | The reader supplied a value for at least one claim the conclusion premise references, on any variable bound to it. An explicit _unknown_ is a decision, not an assertion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `conclusionAttribution.reachedWithoutAssertion` | Withhold every one of those claim assignments (on every variable bound to those claims), recompute closure from what is left, and the conclusion premise root still comes back `true`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `struckPremiseIds`                              | Premises struck by a rejection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `survivingSupportingPremiseCount`               | Authored supporting premises that were not struck. Derivation premises are excluded — they are engine wiring, not authored support — so this can be `0` for an argument whose supporting premises are all derivations.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `survivingSupportingPremisesTrue`               | Every surviving _authored_ supporting premise is true; derivation premises are excluded. **Vacuously `true` when the count is `0`** — read the two together, and never read this as "the argument worked". The count is `0` either when the reader struck every authored supporting premise or when the argument has none — which includes an argument whose supporting premises are all derivations.                                                                                                                                                                                                                                                              |
| `isAdmissibleAssignment`                        | Every surviving constraint premise is true. A blocking fact, not a label.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `premisesHoldConclusionFalse`                   | Constraints satisfied, every surviving supporting premise true, conclusion false. A reader-relative gap under one assignment — _not_ a countermodel to entailment, which is the stronger claim `checkValidity` answers. `null` when the argument had supporting premises and the reader struck every one: the case was withheld, not weighed.                                                                                                                                                                                                                                                                                                                      |
| `premiseSetSatisfiable`                         | Some total assignment makes every surviving premise true. `null` means "not determined" (past the search ceiling).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `conclusionInferenceRejected`                   | Present, and `true`, when the reader rejected the conclusion premise's root operator: they withhold the final step, so the conclusion is not established for them. Absent otherwise. Other fields change only through a variable bound to the conclusion premise — see below.                                                                                                                                                                                                                                                                                                                                                                                      |
| `claimAttribution`                              | Per-claim attribution, one entry per reader-asserted claim-bound variable. The question is asked with the reader's values withheld from every variable bound to the same claim. Diagnostics-gated, and omitted when nothing can be inferred: no `implies` or `iff` is accepted, or derivation is suppressed.                                                                                                                                                                                                                                                                                                                                                       |
| `variableProvenance`                            | Where each propagated value came from. Diagnostics-gated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**`TCoreAcceptanceConflict`.** A union discriminated by `kind`; every entry has `kind`, `premiseId` and `expressionId`. Values are read after inference has run, as premise evaluation reads them. A value assigned to a variable bound to a premise of the same argument is ignored, so nothing is listed as contradicting it.

| `kind`                   | Reported when                                                                                                                                                                                                                                                                                                           | Other fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assignmentContradicted` | The root is an accepted `implies` or `iff`, and the variable it would infer into was assigned a value that disagrees with what the step would write. When an `iff` could write into either side and both were assigned and disagree, the entry is about the right side. Example: `A → B` accepted, `A` true, `B` false. | `expressionId` is the root; `variableId` (the variable the step would have written); `assignedValue`; `assignedBy` (`"reader"`, `"axiom"` for a variable in `forcedTrueVariableIds`, or `"default"` for one in `defaultVariableIds`); `inferredValue` (`true` or `false`, after a negated side's flip: always the opposite of `assignedValue`, and the half that disagrees when the other side is contested); `fromVariableIds`, the other side's variables whose values the step consumed. |
| `acceptedPremiseInert`   | The root is an accepted `implies` or `iff` that fails `D-8`, so it infers nothing, and the premise is not `false`. Never reported for a derivation premise. Example: `A → (B ∧ C)`.                                                                                                                                     | `expressionId` is the right side.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `acceptedPremiseFalse`   | The accepted premise evaluates `false` and no `assignmentContradicted` entry explains it — an accepted `and`, `or`, `xor` or `not` root, or a conditional `D-8` reports or that concludes a variable bound to a premise. Example: `(¬C) ∧ Q` accepted with `C` true.                                                    | `expressionId` is the root.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**`TCoreUnresolvedAcceptance`.** The premise holds only if one side takes a value nobody gave it and inference cannot write: an `implies` whose consequent is `false` while its antecedent is unknown (it needs `false`), or an `iff` with one compound side that is unknown while the other is `true` or `false` (it needs the same value). An `iff` between two single claims is never listed. `expressionId` is the whole side and `neededValue` what it needs as a whole. `variableIds` lists every variable in it, once each, in reading order; it does not say that each of them needs a value.

**Striking.** A premise is struck iff any expression in it carries `operatorAssignments[expressionId] === "rejected"`, with two exclusions: the **conclusion premise is never struck**, and **derivation premises are never struck** (engine wiring is not a user-authored inferential step). A rejection recorded against either is ignored — observably, because `struckPremiseIds` reports what was actually struck.

**The conclusion step.** A rejection of the conclusion premise's **root** operator sets `conclusionInferenceRejected: true`. Formula (parenthesis) nodes at the root are looked through: when the root is a formula, the step is the operator just inside it. A rejection recorded on a root that is a single claim, which has no operator, sets it too. The conclusion premise is not struck, stays out of `struckPremiseIds`, and is evaluated and reported as usual — an operator decision is never a truth value. The rejection changes values in one way only: a variable bound to the conclusion premise takes nothing from it, as for a struck premise, and everything worked out from that variable changes with it. In an argument with no such variable, every other field keeps the value it has without the rejection. With one, even `conclusionTrue` can change: let the conclusion be `X ∧ Y`, with `V` bound to it, and let `V`, `¬X` and `A → Y` be accepted, with `A` and `X` true. Accepted, the conclusion makes `V` and `¬X` contradictory, so nothing is inferred and it is unknown; rejected, `V` is free, `Y` is inferred and it is true. A rejection of a **nested** operator inside the conclusion premise is still ignored and sets nothing. A struck premise is excluded from the aggregates, from constraint propagation, and from the satisfiability search, but is **still evaluated and still returned** in `supportingPremises` / `constraintPremises`, so a consumer can render it crossed out. A variable bound to a struck premise takes no value from it, and the satisfiability search lets that variable be true or false.

**Engine limitation.** Striking is per premise; the operator id is provenance for the objection, never a different evaluation rule. So a premise of the shape `A ∧ (B → C)` asserts `A` outright _and_ embodies a step, and striking it discards both. Placing inference operators at the root of a premise's tree avoids this; the engine imposes no such restriction, and a partial strike is not offered because it would leave a hole in a formula. (`(A ∧ B) → C` is unaffected — it asserts only the conditional.)

**Attribution** is computed by intervention followed by fresh derivational closure: the reader's assignment is withheld from the seed and the closure is recomputed from the remaining inputs, never by deleting a provenance tag from an already-derived value. Closure only ever adds information and is the least fixed point of a monotone consequence operator on the knowledge order, so it has exactly one answer and mutually supporting premises cannot certify each other: with `A → B` and `B → A` both accepted and `A` asserted true, withholding `A` derives nothing. The conclusion asks whether its root comes back `true`; an intermediate claim asks whether the **same value** returns.

**Satisfiability and derivation suppression.** `premiseSetSatisfiable` is classical satisfiability over the **surviving** premise set alone, ignoring the reader's assignment entirely — a different question from the four-valued partial evaluation the rest of the pipeline does, and in particular it cannot see a conflict that arises only from the reader's assertions plus the steps they granted (a disagreement with the reader's own values is listed in `acceptanceConflicts`, and one between two inferences in `contestedVariableIds`, both above). It is a truth-table walk over the premises, split into groups that share no variable and walked one group at a time, with a ceiling of `SATISFIABILITY_VARIABLE_CEILING` (16) free variables applied to the largest group rather than to their total — above which the answer is `null` ("not determined": do not suppress and do not warn). `null` is also the answer when no row came out all-true and some row could not be settled, since "unsatisfiable" and "unevaluable" are different claims. When it is `false`, constraint propagation is skipped entirely — the conclusion then reports only what the reader asserted, and every provenance entry reads `asserted` or `unassigned`. Striking the contradicting premise can restore both satisfiability and derivation.

---

### `checkValidity(options?)` → `TValidityCheckResult`

Runs a truth-table search over all 2ⁿ assignments (n = distinct referenced variable count). Returns `isValid` (`true`, `false`, or `undefined` if truncated), counterexamples, and statistics. Here `counterexample` genuinely denotes a countermodel — this is the exhaustive entailment check, distinct from the reader-relative `premisesHoldConclusionFalse` fact a single `evaluate()` reports.

For a [response](#response-arguments), `checkValidity()` returns `ok: false` with the validation code `ARGUMENT_IS_RESPONSE`, as `evaluate()` does.

Premise-set satisfiability is computed **once**, before the row loop, and threaded into each row's evaluation. The generated assignments carry no operator decisions, so nothing is ever struck and the premise set is identical on every row; recomputing it per row would make the search 2ⁿ × 2ⁿ.

Claim-type-aware enumeration: the variable enumeration set excludes every **grounded** claim-bound variable — one whose bound claim has `type === "axiomatic"` **or** `type === "citation"`. Their value is fixed at `true` and they are not a free choice. Counts (`numAdmissibleAssignments`, counterexample search space) are computed against the reduced enumeration set, so an argument with `k` claim-bound variables of which `g` are grounded enumerates `2^(k - g)` assignments rather than `2^k`.

**Citations were free choices until v4.0.1 and are given now.** A citation claim reports what a source says, so a failing case that exists only because the source said the opposite is not a fact about this argument. This is the reading the default assignment always used (`D(claim)` seeds citation and axiomatic alike to `true`); `checkValidity` had carved out only the axiomatic half. An argument whose sole countermodel required a cited claim to be false now returns `isValid: true`.

**Validity and evaluation treat a citation differently, deliberately.** `checkValidity` generates its own rows and ignores the reader's assignment entirely, so there a citation is given. `evaluate()` answers the reader's question, where a citation is only _seeded_ `true` by the default assignment and the reader may assign it either way — so `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN` still applies to axiomatic-bound variables **only**, and assigning a citation-bound variable remains legal.

Options:

- `mode` (`"firstCounterexample"` | `"exhaustive"`, default `"firstCounterexample"`) — stop at first counterexample or continue exhaustively.
- `maxVariables` — safety limit on the number of variables.
- `maxAssignmentsChecked` — safety limit on the number of assignments evaluated.
- `includeCounterexampleEvaluations` (default `false`) — attach full evaluation payloads to counterexamples.
- `validateFirst` (default `true`) — run validation before the search.

---

### `deriveDefaultAssignment()` → `TCoreVariableAssignment` (since 3.1.0)

Derives a default truth-value assignment for **every** variable in the argument, from claim type and immediate support structure alone. Values are `true` or `null` (unknown) — **never `false`**. The returned map (`Record<string, boolean | null>`) is variable-keyed.

`D(claim)` for the variable backing claim `c`:

1. `c` is a **citation** or **axiomatic** claim → `true`.
2. `c` is a **normal** claim → locate its derivation premise (the `implies`/`iff` inference whose consequent is `c`'s variable). Seed each variable referenced in that premise's **immediate antecedent** `true` iff it is itself bound to a citation/axiomatic claim, else `null`, then Kleene-evaluate the antecedent once. Antecedent `true` → `true`; otherwise `null`. **One level, no recursion** — only the immediate antecedent claims' types are inspected, never their own supports. This makes AND/OR/mixed support fall out for free (`cite ∧ cite` → `true`; `cite ∧ normal` → `null`; `cite ∨ normal` → `true`).
3. Anything else — no derivation premise, a naked-Q (unpopulated) derivation, or a premise-bound variable → `null`.

Because a normal claim's consequent is `null` until it is transitively grounded, feeding the map to `evaluate()` with the argument's inferences accepted lights up transitively-grounded consequents via propagation (`null → true`) with no further work.

**Interaction with the axiomatic pre-pass.** The map reports axiomatic-bound variables as `true`, in agreement with `evaluate`'s force-true pre-pass — but those keys must **not** be passed to `evaluate()` directly (it rejects any explicit axiom assignment with `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`). Use `evaluateWithDefaults` (which drops them), or strip axiomatic-bound keys before calling `evaluate` yourself.

Consumers key their state by `claimId`; translate with `getVariableIdForClaim` / `getClaimIdForVariable`.

---

### `evaluateWithDefaults(overrides?, options?, operatorAssignments?)` → `TArgumentEvaluationResult` (since 3.1.0)

Convenience that merges caller `overrides` (`TCoreVariableAssignment`) over `deriveDefaultAssignment()` and calls `evaluate` in one step. `operatorAssignments` (6.0.0) is passed to `evaluate` unchanged; without it no operator decision is made, as before. Default-sourced **axiomatic-bound** keys are dropped before evaluation (the engine force-sets them `true`), so the defaults and the pre-pass agree without tripping `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`. An `override` that names an axiomatic variable is left intact, so `evaluate` still enforces the one-way rule. `options` is the same `TCoreArgumentEvaluationOptions` accepted by `evaluate`; each default no override replaced is added to its `defaultVariableIds`.

**Axiom vs. citation asymmetry (important for consumers).** Only **axiomatic**-bound variables are engine-forced: `evaluate` force-sets them `true` and rejects any explicit assignment for them. **Citation**-bound variables are _free_ — the engine does not force them and does not reject an explicit citation assignment. Both read as `true` under `deriveDefaultAssignment`, but the axiom `true` comes from the engine while the **citation `true` is supplied by the map** and is therefore _kept_ (never dropped) when evaluating — dropping it would leave the citation unknown. Consequence for a consumer building its own effective assignment and calling `evaluate` directly: strip axiomatic-bound keys, but **keep** citation-bound keys. Because citations are not locked, a citation default is reviewer-overridable; an axiom is not.

**With values carried from a response** (see "Carrying a reader's answers"), the order is defaults, then carried values, then the reader's own: `evaluateWithDefaults(merged.variables, options, merged.operatorAssignments)`, where `merged = mergeCarriedInput(explicit, carried)` and `explicit` is the reader's explicit input only. Passing defaults as the reader's own input would let a citation's default `true` outrank a carried "the citation is false".

---

### `getVariableIdsForClaim(claimId)` → `string[]` (since 4.1.0)

Returns the IDs of **every** claim-bound variable bound to `claimId`, in the engine's id-sorted variable order, or `[]` when the claim binds none. **Pure lookup — never creates a variable** (contrast `ensureClaimBoundVariable`).

**A claim may bind more than one variable.** `addVariable` enforces no per-claim uniqueness, so an argument can carry several variables standing for the same proposition — and evaluation reaches and values each of them independently, so two variables on one claim can end up with different (even opposite) settled values. Any translation that must not lose one of them — reading propagated values back onto a claim, deciding what a claim's chip should show — belongs on this accessor, not the singular one below.

---

### `getVariableIdForClaim(claimId)` → `string | undefined` (since 3.1.0)

Returns the ID of the **lowest-id** claim-bound variable bound to `claimId`, or `undefined` if none exists. **Pure lookup — never creates a variable** (contrast `ensureClaimBoundVariable`). This accessor and its inverse are the documented seam for translating between the variable-keyed evaluation surface (`deriveDefaultAssignment`, `evaluate`) and consumers' `claimId`-keyed state.

It answers for one variable, and a claim may bind several. The pick is deterministic and snapshot-stable — variables enumerate sorted by id — but it is arbitrary _with respect to the claim_: lowest-id is not "the authored one" and not "the one an evaluation settled". Use it where a claim is known to bind one variable, or where any of them will do; use `getVariableIdsForClaim` otherwise.

---

### `getClaimIdForVariable(variableId)` → `string | undefined` (since 3.1.0)

Returns the `claimId` a claim-bound variable is bound to, or `undefined` when the variable is unknown or premise-bound (premise-bound variables have no claim). Inverse of `getVariableIdForClaim`.

---

### `getExtras()` → `Record<string, unknown>`

Returns the argument's extra metadata (all fields except `id`, `version`, `respondsTo`, and checksums). `respondsTo` belongs to the engine, not to the extras; see [Response arguments](#response-arguments).

---

### `setExtras(extras)` → `TCoreMutationResult<Record<string, unknown>>`

Replaces all extra metadata on the argument. Structural fields (`id`, `version`, `respondsTo`, checksums) are preserved and cannot be overwritten. Throws if `extras` has a `respondsTo` key: dropping it would silently turn a response into a standard argument, and setting it would bypass every check a response is built under. Only `rebaseResponse` changes it. Returns the new extras and a changeset with the updated argument in `changes.argument`. Subscribers are notified, and the reactive snapshot shows the new extras.

A key whose value is `undefined` is **dropped**, not stored. Clearing a field
therefore restores the exact shape — and the exact checksum — the entity had
before it was set, which is what `updateExtras({ field: undefined })` relies on.

---

### `updateExtras(updates)` → `TCoreMutationResult<Record<string, unknown>>`

Shallow-merges `updates` into the existing extras. Equivalent to `setExtras({ ...getExtras(), ...updates })`. Returns the merged extras and a changeset with the updated argument.

---

### `subscribe(listener)` → `() => void`

Registers a listener that is called synchronously after every mutation (including mutations through child `PremiseEngine` instances). Returns an unsubscribe function. Compatible with React's `useSyncExternalStore`.

---

### `getSnapshot()` → `TReactiveSnapshot`

Returns a `TReactiveSnapshot` with structurally-shared sub-objects. Unchanged slices keep the same object reference between calls, enabling fine-grained React selectors via `useSyncExternalStore`. The snapshot is lazily rebuilt only when dirty regions exist.

The `argument` entry is what `getArgument()` returns, checksums included. Those checksums cover every premise, variable and the conclusion role, so the entry is a new object after nearly every edit to the argument's content; it keeps its identity only while every one of its fields is unchanged.

---

### `snapshot()` → `TArgumentEngineSnapshot`

Returns a serialisable snapshot of the full engine state (`{ argument, variables, premises, conclusionPremiseId, config }`). Each premise snapshot includes its metadata and expression snapshot. Can be used to reconstruct the engine via `ArgumentEngine.fromSnapshot()` or to restore state in place via `rollback()`.

---

### `static fromSnapshot(snapshot, claimLibrary, checksumVerification?, generateId?)` → `ArgumentEngine`

Reconstructs an `ArgumentEngine` from a previously captured snapshot. Requires the same `claimLibrary` (implementing `TClaimLookup`) that would be passed to the constructor. Creates a `VariableManager` from the snapshot's variable data, then passes it as a dependency to each `PremiseEngine.fromSnapshot()`. **Accepts any Structural-valid snapshot** — lower-tier violations (Evaluable, Derivable, Presentable) are queryable post-load via `engine.validate(tier)` rather than rejected at load time. Truly broken (non-Structural) snapshots throw `InvariantViolationError`. The optional `checksumVerification` (`"ignore" | "strict"`) controls whether stored checksums are verified or ignored on load; the optional `generateId` overrides the snapshot's persisted ID generator.

> `behavior` is intentionally not serialized into the snapshot — a restored engine defaults to `'assistive'`. The fork path (`forkArgumentEngine` / `PropositCore.forkArgument`) threads the source engine's `behavior` through explicitly so fork callers don't lose the setting. Non-fork callers may pass an explicit `behavior` via `setBehavior()` after restoration.

---

### `validate(tier)` → `readonly TViolation[]`

Runs the four-tier grammar validator and returns every violation from the Structural tier down to `tier` (`'structural' | 'evaluable' | 'derivable' | 'presentable'`). Each violation is `{ tier, code, message, argumentId?, premiseId?, expressionId?, variableId?, claimId? }`. See [Grammar and engine behavior](#grammar-and-engine-behavior).

---

### `validateInvariants()` → `TInvariantValidationResult`

Runs a comprehensive invariant validation sweep on the entire argument. Delegates to `VariableManager.validate()` and each `PremiseEngine.validate()` (which delegates to `ExpressionManager.validate()`), then checks argument-level invariants: schema conformance, argument ownership on all entities, claim-bound variable references, internal premise-bound variable references, circularity detection, conclusion premise existence, checksum consistency, and the response invariants (`ARG_RESPONDS_TO_ITSELF`, `ARG_EXPRESSION_BINDING_OUTSIDE_RESPONSE`, `VAR_BINDING_AMBIGUOUS`; see [Response arguments](#response-arguments)). Returns `{ ok: boolean, violations: TInvariantViolation[] }`. Called automatically after every mutation via the `withValidation` bracket — can also be called explicitly at any time.

When a mutation fails — this check reports a violation, or the mutation throws any error, including an `InvariantViolationError` from a nested mutation — the whole mutation is undone and the engine is back to exactly the state it had before it. Premise objects callers hold stay the engine's own, as for [`rollback`](#rollbacksnapshot--void). Subscribers are notified about the undo only if they were notified during the failed mutation, and each undo decides this on its own: when a nested mutation fails after notifying and the mutation around it is undone too, subscribers are notified for each undo. A refused mutation that changed nothing notifies no one, and `getSnapshot()` keeps returning the same object. The same holds for a failed edit made directly on a `PremiseEngine` and for a failed `normalize()`: the edited premise, every other premise that normalization changed, and everything a subscriber changed in the argument while the edit ran (its premises, variables, conclusion and extras) are put back. If the attempt had already notified subscribers, they are notified again once all of it is back. A subscriber that saves the changesets of its own edits should therefore expect the edit it was told about to fail and take them back. An edit that a subscriber makes during another edit, and that fails, is undone on its own: the other edit carries on from where it was, and its changeset does not include what was undone. The `behavior` setting is not part of this; a change to it stays.

---

### `rollback(snapshot)` → `void`

Restores the engine's internal state in place from a previously captured snapshot. Validates the restored state at the Structural tier; if Structural validation fails, the pre-rollback state is restored, subscribers are not notified, and `InvariantViolationError` is thrown. A snapshot that fails to load partway (for example, two variables with the same symbol) is handled the same way: the pre-rollback state is restored, no one is notified, and the loading error is rethrown. The result equals what `fromSnapshot` builds from the same snapshot — the same `snapshot()`, checksums and `getSnapshot()` — but the existing instance is changed rather than replaced.

In place means the objects the engine already holds are reset rather than rebuilt: its variable store, its expression index, and the `PremiseEngine` of every premise the snapshot contains. A premise object a caller obtained before the rollback is still what `getPremise` returns afterwards, shows the restored state, and edits through it reach the engine. A premise object whose premise the snapshot does not contain is [detached](#detached--boolean). The premises take the snapshot's own `generateId` where the snapshot carries one; a snapshot without one (for example, one that went through JSON) leaves them using the engine's. `snapshot()` then reports no `generateId` for what was restored, so two engines rolled back to the same JSON data give equal snapshots. On success subscribers are notified once, after the engine is fully restored. If a subscriber throws when it gets that notification, `rollback` throws the subscriber's error, but the rollback is not undone: the engine keeps the state of the snapshot.

One case gives a new object: take a snapshot, remove a premise with `removePremise`, then `rollback` to the snapshot. The removed premise's object was detached when it was removed, so the rollback builds a new `PremiseEngine` for it; call `getPremise` again rather than reusing the old one. (A failed mutation that removes a premise is different: undoing it brings back the original object.)

---

### `static fromData(argument, claimLibrary, variables, premises, expressions, roles, config?, checksumVerification?)` → `ArgumentEngine`

Bulk-loads an engine from flat arrays (as returned by DB queries). Requires a `claimLibrary` (implementing `TClaimLookup`). Groups expressions by `premiseId`, creates a shared `VariableManager`, creates each `PremiseEngine` with its expressions loaded in BFS order, and sets roles. Generic type parameters are inferred from the arguments. Accepts any **Structural-valid** input; throws `InvariantViolationError` on Structural failures. Lower-tier violations are queryable post-load via `engine.validate(tier)`.

---

### `canFork()` → `boolean` _(public)_

Returns whether this argument may be forked. Default implementation returns `true`. Override in subclasses to inject validation policy (e.g., only allow forking published arguments). Called by `PropositCore.forkArgument()` and `forkArgumentEngine()` before any work; throws if `false`.

---

## `PropositCore`

Top-level orchestrator that owns all six libraries and provides unified snapshot/restore, validation, and cross-library operations. Recommended entry point for new applications.

### `new PropositCore(options?)`

Creates a new `PropositCore` instance. All libraries are constructed automatically in dependency order (claims → citations → axioms → origins → forks → arguments). Pass a `TPropositCoreOptions` object to inject pre-constructed library instances or shared configuration (`checksumConfig`, `positionConfig`, `behavior`).

Public library fields (all single-word nouns):

- `core.claims` — `ClaimLibrary`
- `core.citations` — `ClaimCitationLibrary` (renamed from `claimCitations` in v0.12.0)
- `core.axioms` — `ClaimAxiomLibrary` (new in v0.12.0)
- `core.origins` — `OriginLibrary`
- `core.forks` — `ForkLibrary`
- `core.arguments` — `ArgumentLibrary`

The three origin type parameters (`TOriginDocument`, `TOriginLink`, `TOriginAnchor`) are appended at the **end** of the `PropositCore` and `TPropositCoreOptions` parameter lists rather than inserted beside the other libraries, so existing code that spells out all twelve arguments keeps its bindings.

As of v0.10.0 the previously separate `sources` and `claimSources` libraries are gone — sources are now claims with `type: 'citation'` and the citation graph lives in `core.citations`. As of v0.12.0 `core.axioms` holds an analogous graph for axiomatic claims (see `ClaimAxiomLibrary` below).

---

### `forkArgument(argumentId, newArgumentId, options?)` → `{ engine, remapTable, claimRemap, argumentFork }`

Full fork orchestration:

1. Retrieves the source engine from `ArgumentLibrary`; calls `engine.canFork()`.
2. Walks the combined citation + axiom connection graph from the source engine's claim-bound variables — a single BFS that consults `core.citations.getConnectionsForClaim` and `core.axioms.getConnectionsForClaim` at each frontier pop. Computes the closure of claims that must be cloned (`'normal'`, `'citation'`, and `'axiomatic'`). The unified BFS guarantees that axioms reachable via multi-hop citation paths (and vice versa) end up in the closure — important for cases like "normal claim B is cited by normal claim C, and B is also axiom-backed; forking C clones B and the backing axiom."
3. Clones every claim in the closure into the unified `ClaimLibrary`.
4. Clones every citation connection whose dependent endpoint is in the closure into `ClaimCitationLibrary`, remapping both endpoints. Cloned connections pin `claimVersion: 0` / `supportingClaimVersion: 0`.
5. Clones every axiom connection whose dependent endpoint is in the closure into `ClaimAxiomLibrary`, with the same remapping and version-pin behavior.
6. Forks the engine via `forkArgumentEngine()` with new UUIDs.
7. Remaps variable claim references to point at the cloned claims.
8. Registers the forked engine in `ArgumentLibrary`.
9. Creates fork records in all five `ForkLibrary` namespaces.

Options extend `TForkArgumentOptions` with per-namespace extras (`argumentForkExtras`, `premiseForkExtras`, `expressionForkExtras`, `variableForkExtras`, `claimForkExtras`), an optional `forkId`, and `respondsToSnapshot` (below).

**Forking a response.** A response's checks read a claim it shares with the argument it answers as one proposition, so a clone would make it a second, independent one and change what they answer. A fork of a response therefore keeps every claim the argument it answers uses, at the version it answers: those claims stay out of the closure and out of `claimRemap`, the fork's variables keep binding them, and a cloned claim's connection to one points at the kept claim. The response's other claims are cloned as usual. The argument answered is read from `options.respondsToSnapshot` when it is that argument at that version, otherwise from `ArgumentLibrary` when it holds that version; if neither does, `forkArgument` throws rather than guess which claims are shared.

Returns:

- `engine` — the new `ArgumentEngine`
- `remapTable` — `TForkRemapTable` mapping original entity IDs to new IDs
- `claimRemap` — `Map<string, string>` mapping original claim IDs to cloned claim IDs (covers `'normal'`, `'citation'`, and `'axiomatic'` claims)
- `argumentFork` — the created `TArgFork` record

> The legacy `sourceRemap` field is gone — citation-typed claims are remapped through `claimRemap` alongside normal claims, since sources are no longer a separate entity type. Axiomatic claims also ride in `claimRemap` — there is no separate `axiomRemap`.

---

### `diffArguments(argumentIdA, argumentIdB, options?)` → `TCoreArgumentDiff`

Computes a structural diff between two managed arguments. Automatically injects fork-aware entity matchers derived from `ForkLibrary` records — when argument B is a fork of argument A, entities are paired by fork provenance rather than by ID. Caller-provided matchers in `options` take precedence over the fork-aware defaults.

Each modified entity carries a `state` field discriminating `"modified-own"` (the entity itself changed) from `"modified-within"` (only contained children or references changed). The `"modified-within"` state also marks premises whose variables changed elsewhere — reference-edge propagation that surfaces downstream impacts of a claim edit.

**Id-stability contract:** The `modified-own`/`modified-within` states are only expressible when an entity's id survives a content edit. Every version-producing path must preserve the id of any entity that logically persists across a version bump; mint a new id only for something genuinely new; drop an id only for something genuinely gone.

---

### `snapshot()` → `TPropositCoreSnapshot`

Returns a serializable snapshot of the entire system state (all six libraries: `claims`, `citations`, `axioms`, `origins`, `forks`, `arguments`). The snapshot slot for citations renamed from `claimCitations` to `citations` in v0.12.0; the `axioms` slot was added in the same version.

---

### `static fromSnapshot(snapshot, config?)` → `PropositCore`

Restores a `PropositCore` from a snapshot. Libraries are restored in dependency order. Performs unknown-typed pre-checks before any typed coercion: throws `LEGACY_MISSING_AXIOM_SLOT` when the `axioms` slot is absent, and throws `LEGACY_CLAIM_CITATION_SHAPE` when the snapshot still uses the legacy `claimCitations` wrapper key. Both signal that the v0.12 CLI migration must run before non-CLI consumers can load the snapshot.

The `origins` slot is deliberately **not** guarded that way: a snapshot lacking it is restored with an empty `OriginLibrary`. Absence is unambiguous — no earlier field ever held origin data, so nothing could have been dropped — and refusing would break consumers that adopt this release before persisting origin data of their own.

---

### `validate()` → `TInvariantValidationResult`

Runs invariant validation across all six libraries and merges the results.

---

## `ArgumentLibrary`

Engine registry with lifecycle management. Stores `ArgumentEngine` instances keyed by argument ID. Constructed and wired by `PropositCore`, but can be used standalone.

### `new ArgumentLibrary(libraries, options?)`

Creates an empty library. `libraries` must include `claimLibrary` and `claimCitationLibrary`. `options` is the shared `TLogicEngineOptions` applied to all created engines.

---

### `create(argument)` → `ArgumentEngine`

Constructs a new `ArgumentEngine` for the given argument (without `checksum` — it is computed lazily) and stores it. Throws if an engine with the same argument ID already exists. With the default type parameters TypeScript rejects keys beyond the core argument fields (`id`, `version`); widen the argument type parameter to add your own.

---

### `register(engine)` → `void`

Stores a pre-built `ArgumentEngine` in the library. Used internally by `PropositCore.forkArgument()` after forking. Throws if an engine with the same argument ID already exists.

---

### `get(argumentId)` → `ArgumentEngine | undefined`

Returns the engine for the given ID, or `undefined`.

---

### `getAll()` → `ArgumentEngine[]`

Returns all managed engines.

---

### `remove(argumentId)` → `ArgumentEngine`

Removes and returns the engine for the given ID. Throws if not found.

---

### `snapshot()` → `TArgumentLibrarySnapshot`

Returns a serializable snapshot containing all engine snapshots.

---

### `validate()` → `TInvariantValidationResult`

Merges invariant validation results from all managed engines.

---

### `static fromSnapshot(snapshot, libraries, options?)` → `ArgumentLibrary`

Restores an `ArgumentLibrary` from a snapshot by calling `ArgumentEngine.fromSnapshot()` for each engine snapshot.

---

## `ForkLibrary`

Unified store for fork provenance records, organized into five namespaces. Fork records are immutable after creation and carry no checksums.

### `new ForkLibrary()`

Creates an empty library with five `ForkNamespace` instances:

- `forks.arguments` — argument fork records (`TCoreArgumentForkRecord`)
- `forks.premises` — premise fork records (`TCorePremiseForkRecord`)
- `forks.expressions` — expression fork records (`TCoreExpressionForkRecord`)
- `forks.variables` — variable fork records (`TCoreVariableForkRecord`)
- `forks.claims` — claim fork records (`TCoreClaimForkRecord`)

As of v0.10.0 the legacy `forks.sources` namespace is gone — citation-typed claims now travel through `forks.claims` alongside normal claims.

---

### `snapshot()` → `TForkLibrarySnapshot`

Returns a serializable snapshot of all five namespaces. Pre-v0.10.0 snapshots that contained a `sources` namespace are not supported by `fromSnapshot`; callers must convert them via the CLI migration before invoking `fromSnapshot`. Any stray `sources` key on an input snapshot is silently ignored.

---

### `static fromSnapshot(snapshot)` → `ForkLibrary`

Restores a `ForkLibrary` from a snapshot.

---

### `validate()` → `TInvariantValidationResult`

Validates all fork records across all five namespaces.

---

## `ForkNamespace<T>`

Standalone reusable class for managing fork records of a single entity type. Keyed by `entityId`.

### `new ForkNamespace(schema?)`

Creates an empty namespace. Accepts an optional Typebox schema for validation (defaults to `CoreEntityForkRecordSchema`).

---

### `create(record)` → `T`

Stores a fork record. Throws if a record with the same `entityId` already exists.

---

### `get(entityId)` → `T | undefined`

Returns the fork record for the given entity ID.

---

### `getAll()` → `T[]`

Returns all fork records.

---

### `getByForkId(forkId)` → `T[]`

Returns all records belonging to the given fork operation.

---

### `remove(entityId)` → `T`

Removes and returns the fork record for the given entity ID. Throws if not found.

---

### `snapshot()` → `T[]`

Returns all records as an array.

---

### `static fromSnapshot(records, schema?)` → `ForkNamespace<T>`

Restores a namespace from an array of records.

---

### `validate()` → `TInvariantValidationResult`

Validates all records against the namespace schema.

---

## `forkArgumentEngine(engine, newArgumentId, libraries, options?)` → `{ engine, remapTable }`

Standalone low-level function for argument forking without fork record management or claim cloning. Creates an independent copy of the source engine with new UUIDs for all entities. Internal references (expression `parentId`, `premiseId`, `variableId`, premise-bound variable `boundPremiseId`, conclusion role) are remapped to the new IDs. A variable bound into another argument (`bindVariableToExternalPremise`) is copied with its binding unchanged, since the premise it names is not part of the fork. Does NOT set `forkedFrom*` fields on entities (those fields were removed from entity schemas) and does NOT create fork records — use `PropositCore.forkArgument()` for full orchestration. The forked engine starts at version `0`.

- `engine` — the source `ArgumentEngine`
- `newArgumentId` — ID for the new argument
- `libraries` — `{ claimLibrary, claimCitationLibrary }` for the new engine
- `options?` — `TForkArgumentOptions`

Returns `{ engine, remapTable }` where `engine` is the new `ArgumentEngine` and `remapTable` maps original entity IDs to their forked counterparts.

Options (`TForkArgumentOptions`):

- `generateId?: () => string` — custom ID generator (defaults to `crypto.randomUUID`)
- `checksumConfig?: TCoreChecksumConfig` — override checksum config (defaults to source's config)
- `positionConfig?: TCorePositionConfig` — override position config (defaults to source's config)
- `behavior?: "assistive" | "permissive"` — override the forked engine's behavior (defaults to the source engine's behavior)

---

### `toDisplayString()` → `string`

Renders the full argument as a multi-line string. Each premise is prefixed with its role label (`[Conclusion]`, `[Supporting]`, or `[Constraint]`) followed by the premise's `toDisplayString()` output.

---

## `ClaimCitationLibrary<TCitation>`

Global standalone repository for citation connections between claims (renamed from `ClaimSourceLibrary` in v0.10.0; renamed terminology and field set in v0.12.0). Implements the generic `TClaimConnectionLibraryManagement<TCitation>` interface (which extends `TClaimConnectionLookup<TCitation>`). A citation is a directed support edge `(claimId@claimVersion → supportingClaimId@supportingClaimVersion)` in the global claim-citation graph. Create-or-delete only — no update path.

Pass an instance to `ArgumentEngine` constructor (and `fromSnapshot`) as the third parameter; on `PropositCore` it lives at `core.citations`.

> **Renamed in v0.12.0.** The previous edge-endpoint vocabulary (`citingClaimId`/`citingClaimVersion`/`sourceClaimId`/`sourceClaimVersion`) was renamed to the generic connection vocabulary (`claimId`/`claimVersion`/`supportingClaimId`/`supportingClaimVersion`). The reverse-lookup method `getCitationsForSourceClaim` was removed (no production callers); `getCitationsForCitingClaim` was renamed to `getConnectionsForClaim`. The snapshot wrapper field renamed from `claimCitations` to `connections`.

### `new ClaimCitationLibrary(claimLookup, options?)`

Creates an empty library. Takes a single `claimLookup` (implementing `TClaimLookup`) — both endpoints of every citation reference the unified claim library. Accepts an optional `{ checksumConfig? }` parameter.

---

### `add(citation)` → `TCitation`

Adds a new citation connection (without `checksum` — it is computed automatically). The `citation` parameter is `Omit<TCitation, "checksum">`. Validates:

- Both `claimId@claimVersion` and `supportingClaimId@supportingClaimVersion` resolve in the claim lookup (`CITATION_CLAIM_REF_NOT_FOUND`, `CITATION_SUPPORTING_REF_NOT_FOUND`).
- The supporting-side claim has `type: 'citation'` (`CITATION_SUPPORTING_NOT_CITATION_TYPE`).
- The citation does not introduce a cycle in the global claim-citation graph (`CITATION_CYCLE_DETECTED`). Cycle detection is ID-only — versions don't disambiguate.
- No citation with the given `id` already exists (`CITATION_DUPLICATE_ID`).

---

### `remove(id)` → `TCitation`

Removes a citation by ID and returns the removed entity. Throws if the citation does not exist.

---

### `get(id)` → `TCitation | undefined`

Returns a citation by ID, or `undefined` if not found.

---

### `getConnectionsForClaim(claimId)` → `TCitation[]`

Returns all citation connections where the given claim is the supported (dependent) endpoint. Renamed from `getCitationsForCitingClaim` in v0.12.0.

---

### `getAll()` → `TCitation[]`

Returns all citations.

---

### `filter(predicate)` → `TCitation[]`

Returns citations matching the given predicate.

---

### `validate()` → `TInvariantValidationResult`

Validates all citations: schema conformance, both endpoints resolve in the claim lookup, supporting-side endpoints have `type: 'citation'`. Called automatically after every mutation.

---

### `snapshot()` → `TClaimConnectionLibrarySnapshot<TCitation>`

Returns a serialisable snapshot `{ connections: TCitation[] }`. The wrapper field renamed from `claimCitations` to `connections` in v0.12.0.

---

### `static fromSnapshot(snapshot, claimLookup, options?)` → `ClaimCitationLibrary<TCitation>`

Reconstructs a `ClaimCitationLibrary` from a previously captured snapshot. Performs an unknown-typed pre-check on the raw input: throws `LEGACY_CLAIM_CITATION_SHAPE` when the snapshot still uses the legacy `claimCitations` wrapper key or contains entities with the legacy `citingClaimId`/`sourceClaimId` field names — both signals that the v0.12 CLI migration has not yet been run. Does not re-validate citations against the lookup once the shape check passes.

---

## `ClaimAxiomLibrary<TAxiom>`

_Since v0.12.0._

Global standalone repository for axiom-invocation connections between claims. Implements the generic `TClaimConnectionLibraryManagement<TAxiom>` interface. An axiom connection is a directed support edge `(claimId@claimVersion → supportingClaimId@supportingClaimVersion)` where the dependent (`claimId`) endpoint must be a `'normal'` claim and the supporting (`supportingClaimId`) endpoint must be an `'axiomatic'` claim. Create-or-delete only — no update path.

Lives on `PropositCore` at `core.axioms`. Constructor signature is identical to `ClaimCitationLibrary`.

> **No cycle detection.** Unlike `ClaimCitationLibrary`, this library does not run cycle detection. Axiomatic claims cannot appear on the dependent side (`AXIOM_CLAIM_NOT_NORMAL_TYPE` blocks that), so cycles are structurally impossible. This is an intentional asymmetry between the two connection libraries.

### `new ClaimAxiomLibrary(claimLookup, options?)`

Creates an empty library. Takes a single `claimLookup` (implementing `TClaimLookup`) — both endpoints of every axiom connection reference the unified claim library. Accepts an optional `{ checksumConfig? }` parameter (uses `claimAxiomFields` from the config when present, otherwise falls back to `claimCitationFields`).

---

### `add(axiom)` → `TAxiom`

Adds a new axiom connection (without `checksum` — it is computed automatically). The `axiom` parameter is `Omit<TAxiom, "checksum">`. Validates:

- No axiom with the given `id` already exists (`AXIOM_DUPLICATE_ID`).
- Both `claimId@claimVersion` and `supportingClaimId@supportingClaimVersion` resolve in the claim lookup (`AXIOM_CLAIM_REF_NOT_FOUND`, `AXIOM_SUPPORTING_REF_NOT_FOUND`).
- The dependent-side claim has `type: 'normal'` (`AXIOM_CLAIM_NOT_NORMAL_TYPE`). Citation claims and axiomatic claims cannot themselves be backed by axioms.
- The supporting-side claim has `type: 'axiomatic'` (`AXIOM_SUPPORTING_NOT_AXIOMATIC_TYPE`).

No cycle check (see note above).

---

### `remove(id)` → `TAxiom`

Removes an axiom connection by ID and returns the removed entity. Throws if the connection does not exist.

---

### `get(id)` → `TAxiom | undefined`

Returns an axiom connection by ID, or `undefined` if not found.

---

### `getConnectionsForClaim(claimId)` → `TAxiom[]`

Returns all axiom connections where the given claim is the dependent (supported) endpoint.

---

### `getAll()` → `TAxiom[]`

Returns all axiom connections.

---

### `filter(predicate)` → `TAxiom[]`

Returns axiom connections matching the given predicate.

---

### `validate()` → `TInvariantValidationResult`

Validates all axiom connections: schema conformance, both endpoints resolve in the claim lookup, supporting-side endpoints have `type: 'axiomatic'`, dependent-side endpoints have `type: 'normal'`. Called automatically after every mutation.

---

### `snapshot()` → `TClaimConnectionLibrarySnapshot<TAxiom>`

Returns a serialisable snapshot `{ connections: TAxiom[] }` — same wrapper shape as `ClaimCitationLibrary.snapshot()`.

---

### `static fromSnapshot(snapshot, claimLookup, options?)` → `ClaimAxiomLibrary<TAxiom>`

Reconstructs a `ClaimAxiomLibrary` from a previously captured snapshot. Does not re-validate axioms against the lookup. Use `validate()` afterwards if you need to detect snapshots that were tampered with.

---

## `OriginLibrary<TDocument, TLink, TAnchor>`

Holds the source texts arguments were built from, their per-argument-version links, and the spans individual argument parts derive from. Implements `TOriginLibraryManagement`, which extends the narrow read-only `TOriginLookup`. Lives on `PropositCore` as `core.origins`.

The document text is **opaque content**: the library stores, normalizes, digests, measures, and index-slices it, and never parses, renders, formats, or interprets it. Documents are immutable — there is no update path, because every anchor is an offset into a document's exact text. Correcting a source means replacing the document, which invalidates its anchors by design.

Like the claim-connection libraries, `OriginLibrary` mints no identifiers — callers supply them. It takes no argument lookup: `ArgumentLibrary` is constructed after it, so cross-checking argument existence would invert the dependency order. Anchor and link targets are therefore not verified against a real argument; everything decidable from the library's own contents is.

### `new OriginLibrary(options?)`

Creates an empty origin library. `options.checksumConfig` supplies the `originDocumentFields` / `originLinkFields` / `originAnchorFields` sets used for entity checksums; each falls back to `DEFAULT_CHECKSUM_CONFIG`.

---

### `addDocument(document)` → `TDocument`

Stores a source text. Takes the entity without `checksum` or `digest`: the library applies `normalizeOriginText` to `document.text` and computes the SHA-256 `digest` of the result itself, so every document in the library shares one coordinate system and one identity rule. Throws `ORIGIN_DOCUMENT_DUPLICATE_ID` on a repeated id.

The document's entity checksum covers its `digest` rather than its `text` — the digest already identifies the content, and hashing it costs a pass over 64 characters instead of the whole body. Attributing a document (an IEEE reference on the open `additionalProperties` slot) therefore leaves its checksum unchanged.

---

### `addLink(link)` → `TLink`

Attaches a document to one argument version with a `stance` of `'representation'` or `'seed'`. Throws `ORIGIN_DOCUMENT_REF_NOT_FOUND` when the document does not resolve, and `ORIGIN_LINK_DUPLICATE_ID` on a repeated id.

Removing a link that still has anchors throws `ORIGIN_ANCHOR_LINK_NOT_FOUND` — see `addAnchor`.

---

### `addAnchor(anchor)` → `TAnchor`

Records the span of a document one argument part derives from. `targetType` is `'expression' | 'argument'`. A global claim is excluded, because a claim is shared by reference across arguments and its provenance is a property of _this_ argument's use of it. A premise is excluded because it has no content of its own: its claims, through their expressions, carry the provenance. Before 5.3.0 `'premise'` was accepted; `addAnchor` now refuses it with `ORIGIN_ANCHOR_SCHEMA_INVALID`, and `validate()` reports one restored from a snapshot the same way.

Positions are counted in Unicode code points. The library rejects an anchor whose `[startCodePoint, endCodePoint)` slice of the document does **not** equal its own `exact` quote (`ORIGIN_ANCHOR_QUOTE_MISMATCH`), and one whose span leaves the document (`ORIGIN_ANCHOR_SPAN_OUT_OF_RANGE`). A mis-measured anchor therefore fails at creation rather than highlighting the wrong passage.

An anchor also requires a link: its `(argumentId, argumentVersion, documentId)` must already have one, or it is rejected with `ORIGIN_ANCHOR_LINK_NOT_FOUND`. The link carries the stance, and the stance is what decides whether unanchored content means anything, so an anchor without one is provenance no consumer can interpret. The same check makes removing a link that still has anchors a violation.

**Origin entities never enter a `TCoreChangeset`, so `orderChangeset` gives a persistence layer no FK ordering for them.** Write them in dependency order by hand: documents, then links, then anchors — and delete in reverse.

---

### `removeDocument(id)` → `TDocument` · `removeLink(id)` → `TLink` · `removeAnchor(id)` → `TAnchor`

Remove an entity, returning it. `removeDocument` throws `ORIGIN_DOCUMENT_IN_USE` while any link or anchor still references the document.

Every mutator runs under a validating wrapper: a rejected call restores the library to its pre-call state and throws `InvariantViolationError`.

---

### `getDocument(id)` · `getLink(id)` · `getAnchor(id)` → entity `| undefined`

### `getLinksForArgument(argumentId, argumentVersion)` → `TLink[]`

### `getAnchorsForArgument(argumentId, argumentVersion)` → `TAnchor[]`

### `getAnchorsForTarget(targetType, targetId)` → `TAnchor[]`

### `getAllDocuments()` · `getAllLinks()` · `getAllAnchors()` → entity arrays

---

### `validate()` → `TInvariantValidationResult`

Checks every entity against its schema, then: that each document's stored text is in normalized form (`ORIGIN_DOCUMENT_TEXT_NOT_NORMALIZED`) and matches its digest (`ORIGIN_DOCUMENT_DIGEST_MISMATCH`); that every link and anchor resolves to a document; that every anchor's span lies inside its document and slices out its own quote. One code-point index is built per document and reused across that document's anchors.

---

### `snapshot()` → `TOriginLibrarySnapshot`

Returns `{ documents, links, anchors }`.

---

### `static fromSnapshot(snapshot, options?)` → `OriginLibrary`

Reconstructs the library and rebuilds its indexes. Does not re-validate; call `validate()` afterwards to detect a tampered snapshot.

---

## Origin text utilities

Exported from the package root and used by `OriginLibrary`; an application can call them directly.

### `normalizeOriginText(text)` → `string`

Normalizes a source text for **encoding**, never for content.

**Does:** folds every line-break form (CRLF, lone CR, NEL, U+2028, U+2029) to LF; strips the byte-order mark, control characters other than LF and tab, bidirectional controls, zero-width characters, tag characters, and stray variation selectors; composes to Unicode NFC; trims leading and trailing whitespace.

**Preserves:** emoji ZWJ sequences, keycap sequences, variation selectors after a pictograph, emoji component, or CJK ideograph, Mongolian free variation selectors after Mongolian script, and emoji tag sequences.

**Does not:** collapse internal whitespace, reflow paragraphs, fold smart quotes or dashes, case-fold, or strip punctuation, diacritics, emoji, or non-ASCII characters.

Idempotent, which is what makes it safe to apply both at an application's import boundary and again on document creation. The step order is load-bearing — line breaks fold before stripping (a lone CR is itself a control character), and stripping precedes NFC (removing an invisible character can leave a base letter next to a combining mark, which composing first would leave for a second pass).

> Every stored anchor is an offset into text this function produced. **Treat any later change to it as a data migration, not a bug fix.**

---

### `sliceByCodePoints(text, startCodePoint, endCodePoint)` → `string`

Slices by **code-point** offsets, the unit anchor positions are recorded in. `String.prototype.slice` on the same offsets is wrong for any text containing an astral-plane character — and right for every ASCII test, which is why the fields are named `startCodePoint` / `endCodePoint` and why this helper exists. Offsets are clamped rather than rejected; range checking against a document belongs to `OriginLibrary.validate()`.

---

### `codePointLength(text)` → `number`

The number of Unicode code points in a string — not its UTF-16 `length`.

---

### `buildCodePointIndex(text)` → `TCodePointIndex` · `sliceByCodePointsIndexed(index, start, end)` → `string`

Build the index once per document and reuse it across that document's anchors; `sliceByCodePoints` scans the whole string on every call.

---

### `sha256Hex(text)` → `string`

SHA-256 of a string's UTF-8 encoding, as 64 lowercase hex characters. Synchronous and runtime-agnostic — a hand-written implementation rather than `crypto.subtle.digest` (asynchronous, and absent from a bare React Native runtime) or `node:crypto`. The algorithm is standard, so a consumer digesting the same bytes with Web Crypto gets the same string.

Used for content identity only, never for authentication. The 32-bit FNV-1a `computeHash` remains the hash behind sync-detection checksums.

---

## The `enthymeme` annotation

An optional, `true`-only field on `CorePropositionalVariableExpressionSchema`: the author's declaration that this content goes unspoken in the natural-language original. It is deliberately **not** part of the origin library, because it must be expressible on an argument with no source text at all.

Only variable expressions carry it. Premises did too before 5.3.0; a premise has no content of its own, so the mark belongs to its claims' expressions. `CorePremiseSchema` no longer declares the field, and the default `premiseFields` checksum set no longer includes it, so a premise still holding the key hashes as if unmarked.

Set it through `ArgumentEngine.patchExpressionAppFields(expressionId, { enthymeme: true })`. No new mutator exists, and none is needed.

The schema is `Type.Optional(Type.Literal(true))` — the field is present and `true`, or absent. Both `null` and `false` are rejected: each is a _present_ value, and a present key changes the entity's checksum. `false` is refused explicitly because it is the likelier of the two to arrive by accident, from an unchecked form control or an ORM default.

`"enthymeme"` is included in the default `expressionFields` checksum set. Adding it was backward compatible with **no migration**, because `entityChecksum` includes a field only when the key is present on the entity and `createChecksumConfig` unions additional fields onto the defaults. That guarantee is conditional:

> **An unmarked entity must omit the key entirely.** Persisting `enthymeme: null` — or `false` — makes the key present, changes the checksum of every variable expression in existence, and breaks hierarchical checksums and sync detection. `Type.Optional(Type.Literal(true))` is what refuses both at the schema boundary, and unmarking must delete the field rather than set it to `false`.

`validate('presentable')` reports `P-6`, at no lower tier, for either misuse: a mark on a **premise-bound** variable expression, whose truth is derived from another premise's evaluation rather than asserted; and a mark on an **operator or formula** expression, which the TypeScript types forbid but the open entity schemas admit at runtime. Per the standing rule that only Structural violations throw, neither throws at mutation time.

Clearing the mark **deletes** the key rather than setting it to `undefined`, so the entity returns to the exact shape — and the exact checksum — it had before it was marked. `patchExpressionAppFields(id, { enthymeme: undefined })` does this, as does a premise's `updateExtras` for any field it clears.

---

## Generic claim-connection interfaces

_Since v0.12.0._

Both `ClaimCitationLibrary` and `ClaimAxiomLibrary` implement the same generic interfaces, so consumer code can be written polymorphically.

| Interface                                  | Description                                                                                                                                                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TClaimConnectionLookup<TConn>`            | Narrow read-only interface — `getConnectionsForClaim(claimId): TConn[]`, `get(id): TConn \| undefined`. Implemented by both citation and axiom libraries.                                                                           |
| `TClaimConnectionLibraryManagement<TConn>` | Full management interface extending `TClaimConnectionLookup`. Adds `add`, `remove`, `getAll`, `filter`, `snapshot`, `validate`. Both libraries satisfy this contract identically — no per-library extras leak through this surface. |
| `TClaimConnectionLibrarySnapshot<TConn>`   | Snapshot wrapper type `{ connections: TConn[] }` shared by both library snapshot shapes.                                                                                                                                            |

The `TConn` parameter defaults to `TCoreClaimConnection`; pass an extended app-layer type to narrow it. The `emptyClaimConnectionLookup<TConn>()` factory returns an empty lookup that type-checks at any narrowing.

---

## `ClaimLibrary<TClaim>`

Global versioned repository for claim entities (unified across the legacy `Claim`/`Source` split as of v0.10.0). Implements `TClaimLibraryManagement<TClaim>` (which extends `TClaimLookup<TClaim>`). Pass an instance to `ArgumentEngine` constructor and `fromSnapshot` to enable claim reference validation on variables.

Each claim has:

- A `version` (starting at `0`) and a `frozen` flag — freezing locks the current version and auto-creates a new mutable copy at the next version number.
- An immutable `type: 'normal' | 'citation'` discriminator. `'normal'` claims are primary-reasoning propositions; `'citation'` claims represent external/cited content (the unified replacement for the former separate `Source` entity, and the only kind allowed on the source side of a citation edge).

### `new ClaimLibrary(options?)`

Creates an empty library. Accepts an optional `{ checksumConfig?, generateId? }` parameter.

---

### `create(claim)` → `TClaim`

Creates a new claim at version `0` (unfrozen). The `claim` parameter omits `version`, `frozen`, and `checksum` fields — these are set automatically. The `type` field is required and is fixed for the lifetime of the claim. `id` may be omitted (auto-generated). Throws if a claim with the given ID already exists. With the default `TClaim`, TypeScript rejects keys beyond the core claim fields, such as `text` or `title`; create the library as `ClaimLibrary<TCoreClaim & { text: string }>` (or widen `TClaim` on `PropositCore`) to add your own.

---

### `update(id, updates)` → `TClaim`

Updates fields on the latest (unfrozen) version of a claim. Throws if the claim does not exist or its latest version is frozen. Rejects any update that changes the immutable `type` field with `CLAIM_TYPE_IMMUTABLE`.

---

### `freeze(id)` → `{ frozen: TClaim; current: TClaim }`

Marks the current version as frozen and creates the next mutable version (incrementing version number, copying all fields except `frozen`). Returns both the frozen and new current entity. Throws if the claim does not exist or is already frozen.

---

### `get(id, version)` → `TClaim | undefined`

Returns a specific version of a claim, or `undefined` if not found.

---

### `getCurrent(id)` → `TClaim | undefined`

Returns the latest version of a claim, or `undefined` if not found.

---

### `getAll()` → `TClaim[]`

Returns all claim entities across all versions and IDs.

---

### `getVersions(id)` → `TClaim[]`

Returns all versions of a given claim ID, sorted by version number ascending.

---

### `validate()` → `TInvariantValidationResult`

Validates all claims: schema conformance, frozen claims have successor versions. Called automatically after every mutation.

---

### `snapshot()` → `TClaimLibrarySnapshot<TClaim>`

Returns a serialisable snapshot `{ claims: TClaim[] }` containing all claim entities across all versions.

---

### `static fromSnapshot(snapshot, options?)` → `ClaimLibrary<TClaim>`

Reconstructs a `ClaimLibrary` from a previously captured snapshot. Pre-screens for legacy (pre-v0.10.0) claim entries that lack the required `type` field and emits `LEGACY_CLAIM_MISSING_TYPE` so the caller gets a clear migration signal rather than a generic schema error.

---

## `PremiseEngine` (renamed from `PremiseManager`)

### `deleteExpressionsUsingVariable(variableId)` → `TCoreMutationResult<TPropositionalExpression[]>`

Removes all expressions referencing the given variable, with subtree deletion and operator collapse. Returns a mutation result with the removed expressions.

---

### `getReferencedVariableIds()` → `Set<string>`

Returns the set of variable IDs actually used in this premise's expression tree.

---

### `getVariables()` → `TPropositionalVariable[]`

Returns all argument-level variables (shared across premises via the engine's `VariableManager`) sorted by ID, with checksums.

---

### `addExpression(expression)` → `TCoreMutationResult<TPropositionalExpression>`

Adds an expression (without `checksum` — it is computed lazily) to the tree with an explicit numeric position. Validates argument membership, variable references, root uniqueness, and structural constraints (operator type, child limits, position uniqueness, operator nesting). This is the low-level escape hatch — prefer `appendExpression` or `addExpressionRelative` for most use cases.

A non-`not` operator placed directly under another operator does not throw: in `assistive` behavior AN-1 inserts the `formula` buffer, and in `permissive` behavior the shape is reported as `P-1` by `validate('presentable')`.

**Build trees in `permissive` behavior.** In the default `assistive` behavior the engine tidies the tree after every mutation, and AN-3 removes an operator that has no children yet — so adding an operator and then its children one call at a time fails with "Parent expression … does not exist". Call `engine.setBehavior('permissive')`, add the nodes, then `engine.setBehavior('assistive')` and `engine.normalize()`. The same applies to `appendExpression` and `addExpressionRelative`.

---

### `appendExpression(parentId, expression)` → `TCoreMutationResult<TPropositionalExpression>`

Appends an expression as the last child of `parentId` (or as a root if `parentId` is `null`). Position is computed automatically using the engine's `positionConfig`: `initial` for the first child, or the midpoint between the last child's position and `max` for subsequent children. The `expression` argument omits the `position` field (`TExpressionWithoutPosition`).

Does not throw when a non-`not` operator becomes a direct child of another operator (see `addExpression`, which also explains why trees should be built in `permissive` behavior).

---

### `addExpressionRelative(siblingId, relativePosition, expression)` → `TCoreMutationResult<TPropositionalExpression>`

Inserts an expression before or after an existing sibling. `relativePosition` is `"before"` or `"after"`. Position is computed as the midpoint between the sibling and its neighbor (or `config.min`/`config.max` at the boundaries). The `expression` argument omits the `position` field (`TExpressionWithoutPosition`).

Does not throw when a non-`not` operator becomes a direct child of another operator (see `addExpression`).

---

### `removeExpression(expressionId, deleteSubtree)` → `TCoreMutationResult<TPropositionalExpression | undefined>`

With `deleteSubtree: true`, removes the expression and all its descendants. With `deleteSubtree: false`, removes only the expression and promotes its single child (if any) into its slot; this throws if the expression has more than one child, or if the promoted child is an `implies`/`iff` that would leave the root. Returns the removed expression, or `undefined` if not found.

The method itself does not collapse the surviving parent. In `assistive` behavior AN-3 then removes an operator or formula left with no children and replaces one left with a single child by that child; in `permissive` behavior the parent stays as it is and an under-filled operator is reported as `E-1` by `validate('evaluable')`.

---

### `insertExpression(expression, leftNodeId?, rightNodeId?)` → `TCoreMutationResult<TPropositionalExpression>`

Splices `expression` into the tree. At least one of `leftNodeId` / `rightNodeId` must be provided. `leftNodeId` becomes position 0 and `rightNodeId` position 1 under the new expression.

Does not throw when a non-`not` operator becomes a direct child of another operator (see `addExpression`).

---

### `wrapExpression(operator, newSibling, leftNodeId?, rightNodeId?)` → `TCoreMutationResult<TPropositionalExpression>`

Wraps an existing expression with a new operator and a new sibling in a single atomic operation. The operator takes the existing node's slot in the tree. Both the existing node and the new sibling become children of the operator. Exactly one of `leftNodeId` / `rightNodeId` must be provided — it identifies the existing node and which child slot it occupies.

Does not throw when a non-`not` operator becomes a direct child of another operator (see `addExpression`).

---

### `loadExpressions(expressions)` → `void`

Bulk-loads expressions into the premise's tree, bypassing the operator nesting check. Intended for restoring persisted data that may predate the nesting restriction. Expressions are added in the order provided; callers should supply them in BFS order (parents before children). Does not emit mutation results or trigger subscribers.

---

### `getExpression(id)` → `TPropositionalExpression | undefined`

Returns an expression by ID.

---

### `getExpressions()` → `TPropositionalExpression[]`

Returns all expressions sorted by ID.

---

### `getChildExpressions(parentId)` → `TPropositionalExpression[]`

Returns children of `parentId` sorted by position.

---

### `getDecidableOperatorExpressions()` → `TCorePropositionalExpression[]`

Returns the operator expressions a reviewer can accept or reject, in pre-order depth-first tree order. Excludes `"not"` operators (NOT is flipped via render-time negation, not voted on) and skips formula nodes. Returns `[]` for empty premises and premises with no operators. Also available on `TEvaluablePremise`.

---

### `getRootExpression()` → `TPropositionalExpression | undefined`

Returns the root expression, if one exists.

---

### `getRootExpressionId()` → `string | undefined`

Returns the root expression ID.

---

### `getPremiseType()` → `string`

Returns the premise's stored `type`: `"freeform"` or `"derivation"`. Whether the premise is an inference or a constraint is a different question, answered from the root expression by `isInference()` (root is `implies` or `iff`) and `isConstraint()`.

---

### `getId()` → `string`

Returns this premise's ID.

---

### `detached` → `boolean`

Read-only. `true` once this premise is no longer part of its argument — it was removed with `removePremise`, or a rollback restored a state without it. A detached premise keeps answering reads as it was when it left (its expressions, its data, its variables at that moment), but every edit through it throws a [`DetachedPremiseError`](#detachedpremiseerror), and it no longer follows the argument's later changes. `false` for every premise the argument holds and for a premise engine built on its own.

---

### `getTitle()` → `string | undefined`

Returns this premise's optional title.

---

### `validateEvaluability()` → `TValidationResult`

Validates the premise structure (root presence, child counts, variable declarations, binary positions).

---

### `evaluate(assignment, options?)` → `TPremiseEvaluationResult`

Evaluates the expression tree under the given assignment. Throws if the premise is not valid. Returns `{ rootValue, expressionValues, variableValues, inferenceDiagnostic }`.

---

### `toDisplayString()` → `string`

Returns the expression tree rendered with standard logical notation (¬ ∧ ∨ → ↔). Missing operands render as `(?)`.

---

### `walkFormulaTree<T>(visitor)` → `T`

Walks the premise's expression tree and invokes the visitor for each node, returning the caller-defined result type. Returns `visitor.empty()` when the premise has no root expression.

```typescript
interface TFormulaTreeVisitor<T> {
    variable(symbol: string, variableId: string): T
    operator(type: TCoreLogicalOperatorType, children: T[]): T
    formula(child: T): T
    empty(): T
}
```

Mirrors the internal traversal of `toDisplayString()` but delegates rendering to the caller, enabling arbitrary output types (e.g. React component trees, AST nodes).

---

### `toPremiseData()` → `TPremise`

Returns a serialisable premise object (`{ id, argumentId, argumentVersion, checksum }` plus any extension fields). Does not include `rootExpressionId`, expressions, or variables — use `getRootExpressionId()`, `getExpressions()`, and `getReferencedVariableIds()` for those.

---

### `setExtras(extras)` → `TCoreMutationResult<Record<string, unknown>>`

Replaces all extra metadata on the premise. Structural fields (`id`, `argumentId`, `argumentVersion`, checksums) are preserved and cannot be overwritten. Returns the new extras and a changeset with the modified premise in `changes.premises.modified`.

A key whose value is `undefined` is **dropped**, not stored. Clearing a field
therefore restores the exact shape — and the exact checksum — the entity had
before it was set, which is what `updateExtras({ field: undefined })` relies on.

---

### `updateExtras(updates)` → `TCoreMutationResult<Record<string, unknown>>`

Shallow-merges `updates` into the existing extras. Equivalent to `setExtras({ ...getExtras(), ...updates })`. Returns the merged extras and a changeset with the modified premise.

---

### `validate()` → `TInvariantValidationResult`

Runs invariant validation on this premise and its expression tree. Delegates to `ExpressionManager.validate()` for structural checks, then verifies premise schema, root expression consistency, and variable references (via callback from ArgumentEngine). Called automatically after every mutation.

---

### `snapshot()` → `TPremiseEngineSnapshot`

Returns a snapshot of the premise's owned state (premise metadata, expression snapshot, config). Excludes dependencies (argument, variables) owned by the parent `ArgumentEngine`.

---

### `static fromSnapshot(snapshot, argument, variables, expressionIndex?)` → `PremiseEngine`

Reconstructs a `PremiseEngine` from a snapshot, with the argument and `VariableManager` passed as dependencies. An optional `expressionIndex` map (expressionId → premiseId) is populated with the restored expressions.

---

## Derivation premise APIs on `ArgumentEngine`

_Added in v1.0._ The pre-1.0 `ManagedDerivationPremiseEngine` subclass and its `populateFromSupports` helper are **removed**. Derivation-premise canonical shape is now enforced by the Derivable-tier rules (D-1..D-6 — see `docs/Proposit_Grammar.md` §3.3) and surfaced through `engine.validate('derivable')`. Mutations on derivation premises go through the regular `PremiseEngine` and never throw on Derivable violations. The replacement APIs live on `ArgumentEngine` (not on a subclass).

### `populateFromCitations(derivedClaimId, citationLib)` → `TPopulateResult`

Factory that constructs the per-claim derivation premise's expression tree in its **fully populated** form from the relevant citation connections, and **replaces** the existing naked-Q tree. The first parameter is the **derived claim's id**, not the premise id: the engine finds the derivation premise whose `derivedClaimId` matches, and throws if there is none.

- `n = 0` citation connections — `kind: 'no-op'`; the premise stays in naked-Q form.
- `n = 1` citation connection — produces `IMPLIES(VariableExpression(S1), VariableExpression(Q))` (D-2 single-citation form).
- `n ≥ 2` citation connections — produces `IMPLIES(formula(OR(VariableExpression(S1), …, VariableExpression(Sn))), VariableExpression(Q))` (D-1 populated form; the `formula` buffer between `IMPLIES` and `OR` is inserted by AN-1 in `assistive` behavior).

For each connection, calls `engine.ensureClaimBoundVariable(supportingClaimId)` to materialize the claim-bound variable.

Listeners registered with `subscribe` are notified once, after the tree is complete, and never see it empty or partly built; a call that builds nothing (`kind: 'no-op'`) notifies no one. The same holds for `populateFromAxioms`.

Return shape (`TPopulateResult`):

```ts
{
  kind: 'populated' | 'no-op',
  state: TCoreDerivationPremise,
  resolved?: readonly TViolation[],
}
```

If the target premise is **not naked-Q** (already populated), the factory **no-ops and returns `{ kind: 'no-op', state }`** — it does **not** throw. D-3 (no mixing axioms and citations) is a non-Structural rule, so mutations never throw on it. To switch grounding kinds, the caller must explicitly empty the antecedent via a clearing repair primitive first; this satisfies the no-changes-without-consent principle while still respecting the Structural-only mutation-throw contract.

### `populateFromAxioms(derivedClaimId, axiomLib)` → `TPopulateResult`

Same factory pattern as `populateFromCitations`, and likewise takes the derived claim's id, but reads from the global axiom library (`core.axioms`) and produces an axiom-grounded antecedent. Like the citation variant, returns `{ kind: 'no-op', state }` on already-populated premises instead of throwing.

A typical "populate this derivation premise from whichever grounding kind exists" flow runs `populateFromCitations` first; if it produces `kind: 'populated'`, the subsequent `populateFromAxioms` call no-ops (the target is no longer naked-Q). If no citations exist, `populateFromAxioms` takes effect with whatever axiom connections are present. This matches D-3's "no mixing" rule.

---

## Response arguments

A **response** is an argument that answers exactly one other argument, pinned to one version of it, and has no conclusion of its own. Every argument that is not a response is a **standard argument**. The argument a response answers is its **target**.

This section writes versions as `{argument}.{version}`: `X.3` is argument X at version 3. Every reference from a response to another argument is an `(argumentId, argumentVersion)` pair.

### What makes an argument a response

An argument is a response exactly when it carries `respondsTo: { argumentId, argumentVersion }` (type `TCoreArgumentReference`). The field is optional on `CoreArgumentSchema`, and absent, never `null`, on a standard argument: a stored `null` fails the schema when the argument loads, and an engine built or rolled back directly from one leaves the key out, so it is a standard argument with the same checksum as one without the key. The engine keeps its own copy, taken by the constructor and by `rollback`, and `getArgument`, `snapshot` and `getRespondsTo` each return a fresh one, so mutating what they return changes nothing. A response is created by passing the field to the constructor:

```typescript
import { ArgumentEngine } from "@proposit/proposit-core"

// Y.1 answers X.3.
const response = new ArgumentEngine(
    {
        id: "y",
        version: 1,
        respondsTo: { argumentId: "x", argumentVersion: 3 },
    },
    claimLibrary
)

response.isResponse() // true
response.getRespondsTo() // { argumentId: "x", argumentVersion: 3 }
```

`getRespondsTo()` returns `undefined` for a standard argument.

`respondsTo` belongs to the engine, like `id` and `version`. It is fixed when the engine is built, and only `rebaseResponse` changes it. `getExtras()` leaves it out, `setExtras()` keeps it, and `setExtras()` throws if its input names it. `respondsTo.argumentId` must differ from the argument's own id (rule S-15).

A response has no conclusion, and the engine never gives it one:

- `createPremise` and `createPremiseWithId` do not make the first premise the conclusion;
- `removePremise` promotes no other premise to conclusion;
- `setConclusionPremise` throws;
- `evaluate()` and `checkValidity()` return `ok: false` with the validation code `ARGUMENT_IS_RESPONSE`. A response is checked with `checkLink` and `checkResponseCoherent` instead.

A response stored with a conclusion still loads, so that the data can be repaired, and rule E-8 reports it. `validateEvaluability()` does not report `ARGUMENT_NO_CONCLUSION` for a response, and rule E-7 passes for a response with no conclusion.

Forking a response produces a response with the same `respondsTo`, and copies its expression-bound variables with their bindings unchanged. `diffArguments` reports a change to `respondsTo`, and a change to any expression-binding field of a variable.

### Expression-bound variables and their two aspects

An **expression-bound variable** is the third member of the variable union (type `TExpressionBoundVariable`, schema `CoreExpressionBoundVariableSchema`). It stands for one expression of the target. Besides the base variable fields it carries:

| Field                  | Meaning                                                                           |
| ---------------------- | --------------------------------------------------------------------------------- |
| `boundExpressionId`    | The expression of the target it stands for.                                       |
| `boundArgumentId`      | The target's id. Must equal `respondsTo.argumentId` (rule S-15).                  |
| `boundArgumentVersion` | The target's version. Must equal `respondsTo.argumentVersion` (rule E-10).        |
| `boundAspect`          | `"statement"` or `"inference"` (type `TBoundAspect`, schema `BoundAspectSchema`). |

The **aspect** says which question about the expression the variable stands for:

- **`"statement"`**: is the expression true? Any expression may be bound this way.
- **`"inference"`**: does the step this operator makes hold? Only an operator expression may be bound this way: any operator, including `not`, and including operators inside derivation premises.

`isExpressionBound(v)` narrows the union to this member; it recognises the member by the presence of `boundExpressionId`. Only a response may hold one (rule S-15).

A variable's **raw referent** is the triple `(boundArgumentId, boundExpressionId, boundAspect)`. No two variables of one response may share a raw referent (rule E-9).

### Links and the four moves

A **link** is a premise of a response whose whole content is a single expression-bound variable `x`, or `NOT(x)`. A link makes one of four **moves** (type `TLinkMove`), read from its content alone. Nothing else is stored, so a link cannot disagree with its own content.

|                                           | Attack                   | Support            |
| ----------------------------------------- | ------------------------ | ------------------ |
| **Statement aspect**: is it true?         | **contradict**: `NOT(x)` | **affirm**: `x`    |
| **Inference aspect**: does the step hold? | **undercut**: `NOT(s)`   | **reinforce**: `s` |

Every other premise of a response is an ordinary premise: claim-bound reasoning, a derivation premise, or a formula that uses an expression-bound variable inside a larger expression, such as `R → NOT(x)`.

#### `bindVariableToExpression(variable)` → `TCoreMutationResult<TPropositionalVariable>`

Adds an expression-bound variable to a response. Throws when:

- the argument is not a response;
- `boundArgumentId` or `boundArgumentVersion` differs from `respondsTo`;
- `canBind(boundArgumentId, boundArgumentVersion)` returns `false`.

When a variable with the same raw referent already exists, that variable is returned and nothing is added. The binder sees no target, so it cannot tell that two expressions are occurrences of one claim; the checks merge those (see below).

```typescript
const { result: x } = response.bindVariableToExpression({
    id: "y-v-q",
    argumentId: "y",
    argumentVersion: 1,
    symbol: "Lq",
    boundExpressionId: "x-q", // an expression of X.3
    boundArgumentId: "x",
    boundArgumentVersion: 3,
    boundAspect: "statement",
})

// The contradict link NOT(x).
const { result: link } = response.createPremiseWithId("y-contradict-q")
link.addExpression({
    id: "y-not",
    argumentId: "y",
    argumentVersion: 1,
    premiseId: "y-contradict-q",
    parentId: null,
    position: 0,
    type: "operator",
    operator: "not",
})
link.addExpression({
    id: "y-q",
    argumentId: "y",
    argumentVersion: 1,
    premiseId: "y-contradict-q",
    parentId: "y-not",
    position: 0,
    type: "variable",
    variableId: x.id,
})
```

This example adds the `not` before its child, which needs an engine built with `behavior: "permissive"`. Under the default `"assistive"` behavior, auto-normalization removes an operator left without children.

`updateVariable` refuses any change to an expression-bound variable's `boundExpressionId`, `boundAspect`, `boundArgumentId` or `boundArgumentVersion`, and refuses converting a variable to or from the expression-bound shape. Only `rebaseResponse` re-points a binding.

When loading (`fromSnapshot`, `fromData`), the binder skips its version check and its duplicate check, so a stored version mismatch loads and is reported by E-10, and a stored duplicate loads and is reported by E-9. Both load paths build the base `ArgumentEngine`, so a subclass's `canBind` is not consulted, and a response whose target the consumer no longer offers still loads.

#### `listLinks(response)` → `TResponseLink[]`

Every link of a response, in premise order, each as `{ premiseId, variableId, boundExpressionId, boundAspect, move }`. Empty for a standard argument. A premise `p` whose variable is claim-bound is not a link.

#### `validateLinks(response, targetSnapshot)` → `TLinkValidationResult`

Checks a response's bindings against the snapshot of its target. Throws unless `targetSnapshot.argument` has the id and version `respondsTo` names. Returns `{ ok, violations }`, where `ok` is `true` when no violation has severity `"error"`. Each `TLinkViolation` is `{ code, severity, message, variableId?, premiseIds?, expressionId?, claimId? }`.

| Code (`TLinkViolationCode`)      | Severity | Meaning                                                                                                                                                                                                         |
| -------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LINK_VERSION_MISMATCH`          | error    | A binding names another version of the target (rule E-10). The binding is not looked up in the snapshot supplied.                                                                                               |
| `LINK_EXPRESSION_MISSING`        | error    | The bound expression is not in the target snapshot.                                                                                                                                                             |
| `LINK_INFERENCE_ON_NON_OPERATOR` | error    | An inference-aspect binding names an expression that is not an operator.                                                                                                                                        |
| `LINK_SAME_CLAIM`                | info     | Two or more links bind different occurrences of one claim in the same aspect. This is legal, and the checks treat them as one. A consumer that counts a response's links by claim must merge them the same way. |
| `LINK_TARGET_MISMATCH`           | error    | Never returned by `validateLinks`, which throws instead. `checkLink` and `checkResponseCoherent` report it, in an `invalid` result, when the snapshot is not the target.                                        |

#### `elementsWithinPremise(targetSnapshot, premiseId)` → `TPremiseElements`

Every expression id in one premise of a snapshot, and the claim ids of its claim-bound variable expressions, as `{ expressionIds, claimIds }`. Bindings to other premises are not followed. Throws when the snapshot has no such premise.

### Claims a response shares with the argument it answers

A response's claim-bound variables may use any claim in the claim library, including claims the target uses. A claim means one proposition wherever it is used, so a response that reasons from P, or copies the target's derivation premise for P with the same cited sources, is asserting the same P the target uses:

```
X:  P → Q,  Q → R,  S → P (derivation, S cited)
Y:  S → P (derivation, S cited),  P → NOT(r),  NOT(r)      r: R's expression in X
```

Only a link answers the target. `P → NOT(r)` and Y's copy of the derivation premise are Y's reasons, not moves against X; Y answers only through the link `NOT(r)`.

- **Checks.** A shared claim is one column (step 2 and step 4 below use the same column key), so the checks read it as one proposition. `checkLink` on `NOT(r)` above `follows`, because S is held true and so P holds. Without the derivation premise it is `asserted`. A response that uses P and also contradicts the target's P is `incoherent`.
- **Rebasing.** `classifyBindings` and `rebaseResponse` never look at claim-bound variables: a newer target version that starts or stops using a claim the response uses needs no decision.
- **`LINK_SAME_CLAIM`** is unaffected. It is about two links, not about claim-bound variables.

### Checking a response

Two `ArgumentEngine` methods ask questions of a response's content. Each takes the target snapshot, which the consumer supplies; core never fetches one.

#### `checkLink(linkPremiseId, targetSnapshot)` → `TLinkCheckResult`

Asks whether a link follows from the response's other premises, derivation premises included. Throws when the argument is not a response, or when `linkPremiseId` is not one of its links.

#### `checkResponseCoherent(targetSnapshot)` → `TResponseCoherenceResult`

Asks whether all of the response's premises can be true at once. Throws when the argument is not a response.

#### What the checks search

The checks never treat a statement link as an opaque true-or-false value. Each builds a **combined premise set** in memory, used only for the search and never stored:

1. The response's premises are copied, leaving out unpopulated (naked-Q) derivation premises.
2. Each statement-aspect variable is **expanded**: replaced by a copy of the target subtree it names. Inside the copy, the target's variables become **columns**, the things the search assigns true or false:
    - a claim-bound variable becomes one column per claim id, so two occurrences of one claim, in the target or across links, are the same column;
    - a variable bound to another premise of the target is replaced, recursively, by a copy of that premise's formula;
    - a variable bound to a premise of a third argument stays one column;
    - when the target is itself a response, each of its own expression-bound variables stays one column.
3. Each inference-aspect variable stays one column, keyed by its raw referent. Whether a step holds is not a function of its parts.
4. The response's own claim-bound variables that share a claim id become one column.

Because everything the search reads has been copied in, no premise reaches into another argument, and the satisfiability search's grouping by shared columns stays exact.

**Seeding.** A column from the response's own citation- or axiom-bound variables is held true, as `checkValidity` holds them. Columns from the target are never held; the response may deny them.

A link's **merged referent** is its content after expansion and merging, without the `NOT`. Two links with the same merged referent and the same polarity are one assertion written twice, and never support each other. Two with the same merged referent and opposite polarities contradict each other.

**Preconditions.** Both checks answer `invalid`, with the problems and without searching, when the snapshot is not the target (`LINK_TARGET_MISMATCH`), or when `validateLinks` reports any violation of severity `"error"`.

#### `checkLink` results

The order of decision:

1. Can the whole combined set, the link included, be true at once? If not, the result is `incoherent`: the response contradicts itself, so nothing is said about the link. This agrees with `checkResponseCoherent` for every link of an incoherent response. If the search cannot decide, the result is `undetermined`.
2. Can the other premises be true while the link's content is false? The link itself, and every link with the same merged referent and polarity, are left out of "the other premises". If they cannot, the result is `follows`. If they can, it is `asserted`. If the search cannot decide, it is `undetermined`.

| `status`       | Fields                                                 | Meaning                                                                                                                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `follows`      | `supportPremiseIds`, `restsOnlyOnLinks?`               | The link follows from the other premises. `supportPremiseIds` is a minimal set it follows from: no premise in it can be removed. It is not necessarily the smallest such set.                                                                                                                                                 |
| `asserted`     | `attemptedSupport`, `counterexample`                   | The other premises can be true with the link's content false, so the link stands as a base assertion. `counterexample` is one such assignment, as `TColumnValue[]`: each `{ column, value }`, where `column` (`TColumnReference`) is a claim, an unexpanded expression of another argument, or a premise of another argument. |
| `incoherent`   | none                                                   | The response's premises cannot all be true together.                                                                                                                                                                                                                                                                          |
| `undetermined` | `reason: "too-many-variables"` (`TUndeterminedReason`) | A group of interacting columns is larger than the search ceiling. A check never throws for size.                                                                                                                                                                                                                              |
| `invalid`      | `problems`                                             | A precondition failed; `problems` are the `TLinkViolation`s of severity `"error"`.                                                                                                                                                                                                                                            |

**`attemptedSupport`** is `true` when another premise has the link's merged referent on its consequent side: to the right of `→`, or on either side of `↔`, at any depth, compared up to negation: `NOT`s above the consequent and above the referent itself are both set aside. This matters when the referent is itself a negation, as it is for a link of a **reply** (a response whose target is a response): the reply's link binds the answered link's content, `NOT(x)` for a contradict link, and a reason concluding `NOT(NOT(x))`, `NOT(x)` or `x` is about it. So `{R → NOT(x), NOT(x)}` gives `asserted` with `attemptedSupport: true` (an attempt at support whose antecedent `R` is not asserted), while `{NOT(x)}` alone gives `attemptedSupport: false`. Inference referents count.

**`restsOnlyOnLinks`** is `true` when the link follows but is not **grounded**. A link is grounded when it is `asserted`, or when it follows from the premises that are not links together with links already grounded, repeated until nothing changes. Links sharing a merged referent and polarity count as one link here, and `incoherent`, `undetermined` and `invalid` links are never grounded. For example, in `{NOT(x), NOT(y), NOT(y) → NOT(x), NOT(x) → NOT(y)}` both links follow, each from the other, and both rest only on links; adding `R` and `R → NOT(y)` grounds both. The field is left out, rather than guessed, when any link of the response is `undetermined`. The analysis is computed once per response and target snapshot, and reused until the response changes.

#### `checkResponseCoherent` results

| Result                                                                | Meaning                                                                                                              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `{ status: "checked", coherent: true }`                               | The premises can all be true at once.                                                                                |
| `{ status: "checked", coherent: false, unsatisfiablePremiseIds }`     | They cannot. `unsatisfiablePremiseIds` is a minimal set that cannot: removing any one of them lets the rest be true. |
| `{ status: "checked", coherent: null, reason: "too-many-variables" }` | The search could not decide.                                                                                         |
| `{ status: "invalid", problems }`                                     | A precondition failed.                                                                                               |

The two checks use the same combined set and the same seeding, so they never disagree. For example, a response that contradicts `Q ∧ R` and affirms both `Q` and `R` is incoherent: coherence answers `false`, and `checkLink` answers `incoherent` for every one of its links.

```typescript
const target = x3.snapshot() // the consumer supplies X.3

response.checkLink("y-contradict-q", target)
// { status: "asserted", attemptedSupport: false,
//   counterexample: [{ column: { kind: "claim", claimId: "claim-q" }, value: true }] }

response.checkResponseCoherent(target)
// { status: "checked", coherent: true }
```

#### The search ceiling

The checks use the same grouped search as evaluation (`findSatisfyingAssignment`). Premises are split into groups that share no column, and each group is walked over its own columns. `SATISFIABILITY_VARIABLE_CEILING` (16) bounds the columns of the largest group, not the total: two independent groups of 10 columns each are decided, while a single group of 17 answers `undetermined` (or `coherent: null`). Finding a minimal support set, finding a minimal contradictory set, and grounding each run the search once per premise or link, so a response with many links in one large group is slow just under the ceiling.

### Bringing a response up to a newer target version

Publishing a newer version of a target changes nothing in a response that answers an older one. Telling the response's author that a newer version exists, and offering to answer it, is the consumer's job, since core does not know which versions exist.

**Id stability, which rebasing relies on.** A consumer that copies an argument into a new version must keep the id of every entity that persists (every premise, expression and variable), and mint new ids only for what is new. This is the id-stability contract `diffArguments` already relies on. Classification matches a target's expressions across versions by id, so a target version whose ids were all regenerated reports every binding `removed`.

**The unit of work is the expression-bound variable**, not the link premise. One variable can serve several premises (in `{R, R → NOT(x), NOT(x)}`, `x` is used by two), so classification and decisions are per variable, and each entry lists the premises that use it.

#### Worked example

Y.1 answers X.3. The author of X publishes X.4. Y.1 still answers X.3, and is never modified. The author of Y accepts the offer to answer X.4:

1. The consumer copies Y.1 into a new draft version, Y.2, keeping every entity id, as it does for any new version. Y.2's `respondsTo` still names X.3, and its bindings still name version 3.
2. It loads Y.2 into an engine and asks what happened to each binding between X.3 and X.4:

    ```typescript
    import { classifyBindings } from "@proposit/proposit-core"

    const classification = classifyBindings(y2, x3Snapshot, x4Snapshot)
    // classification.bindings: one entry per expression-bound variable
    ```

3. It shows the author every entry that needs a decision, and passes the answers to the mutation:

    ```typescript
    const { result, changes } = y2.rebaseResponse(x3Snapshot, x4Snapshot, {
        bindings: {
            "y-v-step": { action: "keep" }, // the step changed; answer the new one
            "y-v-r": { action: "retarget", expressionId: "x-r2" },
            "y-v-gone": { action: "drop" },
        },
    })
    // `result` is the classification the rebase acted on. Persist `changes`:
    // the argument with respondsTo = X.4, and every variable, premise and
    // expression re-pointed, added or removed.
    ```

The same applies one level down. If Z.0 answers Y.1, it keeps answering Y.1 until Z's author chooses to make a Z.1 that answers Y.2.

#### `classifyBindings(response, targetFrom, targetTo, options?)` → `TBindingClassificationResult`

Classifies each expression-bound variable of `response` between two snapshots of its target, and returns `{ bindings }`. The response's claim-bound variables are not classified: a claim the response shares with either version is the same proposition in both (see "Claims a response shares with the argument it answers"), so rebasing never touches it. Throws when the argument is not a response, when the two snapshots are not versions of one argument, when the response answers neither version, or when a binding names any other version.

Each variable is judged against the snapshot of the version it is bound to. One already bound to `targetTo`'s version is `alreadyRebased`, or `removed` when its expression is missing from `targetTo`; this is how a partly saved rebase is finished. Every other variable must be bound to `targetFrom`'s version.

Each entry of `bindings` (`TBindingClassification`), in variable order, carries the fields of `TBindingClassificationBase` — `variableId`, `boundExpressionId`, `boundAspect`, `boundArgumentVersion`, `premises` — and one `status`:

| `status`         | Meaning                                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unchanged`      | The expression id is in `targetTo`, with the same structural fingerprint, the same position (below), and every reference it makes into a third argument either the same or re-pinned with no change. Re-pointed without a decision. |
| `changed`        | The expression id is in `targetTo`, but something differs; `reasons` says what. Needs a decision.                                                                                                                                   |
| `removed`        | The expression id is absent from `targetTo`. Needs a decision.                                                                                                                                                                      |
| `alreadyRebased` | Already bound to `targetTo`, and its expression is there. Needs nothing.                                                                                                                                                            |

`reasons` (`TBindingChangeReason[]`) holds one or more of:

- `content`: the bound subtree's structure differs (an operator, a child order, a claim version), or something it references in a third argument differs between the two versions it is pinned to;
- `position`: the expression's position differs, in exactly one of three ways: its position class differs (see `positionClassOf`), for example an unchanged operator moved from a premise root to a nested place, or a conclusion premise that changed between freeform and derivation; it is nested (`nested`) in both versions, and its premise is the conclusion in one and not the other; or it is in a derivation premise (`inDerivation`) in both versions, and it is the root operator of that premise while the premise is the conclusion in one version but not the other. Carrying ignores an undercut nested in the conclusion but strikes the premise for one nested anywhere else, and carries an undercut of a derivation premise's root operator only when that premise is the conclusion, so each of the last two moves changes what an answer on the link carries;
- `outsideReferenceRepinned`: something the subtree references in a third argument is pinned to a different version in `targetTo`, and the snapshots needed to compare the two versions were not supplied.

`premises` (`TBindingPremiseUse[]`) lists every premise that dropping the variable would remove, each as `{ premiseId, isLink, cascaded }`. `cascaded: true` marks a premise reached only because it uses a variable bound to another premise in the list: removing a premise removes the variables bound to it, and every expression that uses them.

**`options.outsideSnapshots`** (type `TClassifyBindingsOptions`) supplies snapshots of other arguments, each identified by its own id and version. Suppose Z.0 answers Y.1, and Y.2 moved from X.3 to X.4, so Y's link expressions now reference X.4 instead of X.3. When Z is brought from Y.1 to Y.2:

- with X.3 and X.4 both supplied, the referenced X element (the expression, with its aspect, or the root of an externally bound premise) is compared across them. When it exists in both with the same fingerprint, claim versions included, and the same position, judging its own outside references the same way, the re-pin counts as no change and the binding can be `unchanged`. Otherwise the binding is `changed` with reason `content`;
- with either version missing, the binding is `changed` with reason `outsideReferenceRepinned`. Core cannot fetch the argument, so it never assumes the change does not matter.

Classification therefore reaches as far back as the snapshots supplied. The checks above still reach one argument back.

**Either version order works.** Nothing compares the two version numbers, so `targetTo` may be the older version: for example, to show the author of a response pinned to X.4 what differs from X.3. Every label then reads from `targetFrom` to `targetTo`. `removed` means "absent from `targetTo`", which in that direction means the expression was added in the newer version.

#### `rebaseResponse(targetFrom, targetTo, decisions, options?)` → `TCoreMutationResult<TBindingClassificationResult>`

An `ArgumentEngine` mutation that moves a response to `targetTo`. `decisions` is a `TRebaseDecisions`, `{ bindings? }`, keyed by variable id, and `options` is the same `TClassifyBindingsOptions` as above. The mutation computes the classification again, as `classifyBindings` does, and returns it as `result`. Then:

- `respondsTo` becomes `targetTo`'s id and version;
- every `unchanged` variable is re-pointed to `targetTo`'s version;
- every `changed` or `removed` variable takes its decision from `decisions.bindings` (`TBindingDecision`):
    - `{ action: "keep" }` re-points it to the same expression, accepting the new content. Not allowed for a `removed` variable;
    - `{ action: "retarget", expressionId }` binds it, in the same aspect, to another expression of `targetTo`;
    - `{ action: "drop" }` removes the variable and every premise its entry lists, links or not, since a premise cannot keep a variable that no longer means anything;
- the response's claim-bound variables are left alone, whether or not either version uses their claims.

It throws, and changes nothing, when:

- this argument is not a response, or the snapshots are not versions of the argument it answers;
- `canBind` refuses `targetTo`;
- a binding that needs a decision has none, or a decision names a variable that needs none;
- `keep` is given for a `removed` binding;
- `retarget` names an expression absent from `targetTo`;
- a `keep` or `retarget` would bind an expression another variable already binds in the same aspect, which rule E-9 forbids; drop one of the two instead.

**Postcondition.** Before returning, it checks that every expression-bound variable is bound to `targetTo`'s version and names an expression present in `targetTo`, and that `validateLinks` against `targetTo` reports no error it did not report before the rebase (compared by code, variable id and expression id). If the check fails, the mutation throws and the whole rebase is rolled back.

`changes` holds the argument with its new `respondsTo`, every variable re-pointed, added or removed, and every premise and expression the drops removed. The consumer persists it like the changeset of any other mutation.

**A reader's answers do not follow a rebase.** `carryAnswers` keys a reader's answers by link premise id, and a rebase keeps premise ids. After a `keep` or `retarget`, a stored answer on that link speaks about the new content; after a `drop` it names no link, and an `agree` on it is reported `notALink`. Core cannot tell, because answers carry no version. Keep a reader's answers per version of the response, or invalidate those on links whose binding was `changed`, `removed` or retargeted.

#### `structuralFingerprint(snapshot, expressionId)` → `string`

A hash over the structure of the subtree rooted at one expression. Stored checksums cannot be used to compare versions, because an expression's checksum includes its argument version, parent id, premise id and variable id. The fingerprint covers each node's type, operator and child order, and for each variable its referent:

- claim-bound: the claim id and claim version;
- bound to a premise of the same argument: that premise's root structure, followed recursively;
- bound to a premise of another argument: that argument's id and the premise id;
- expression-bound: the argument id, expression id and aspect.

It ignores the argument's own ids and versions, and leaves out the versions of other arguments, so moving another argument to a new version does not change it; those versions are compared separately, through `outsideSnapshots`. Throws when the snapshot has no such expression, or when bindings between its premises form a cycle.

#### `positionClassOf(snapshot, expressionId)` → `TPositionClass`

Where an expression sits in its argument: `"freeformRoot"` (the root of a premise that is neither the conclusion nor a derivation premise), `"conclusionRoot"`, `"nested"` (below the root of a premise that is not a derivation premise), or `"inDerivation"` (anywhere in a derivation premise). Formula (parenthesis) nodes above an expression are looked through: an operator whose only ancestors are formulas is its premise's root. Throws when the snapshot has no such expression.

### Link references

A `TLinkReference` names a link from outside the response that holds it: `{ argumentId, argumentVersion, premiseId }`, where the argument is the response and `premiseId` is the link premise.

#### `linkTargetsElement(reference, response, targetSnapshot, element)` → `boolean`

Whether a referenced link is about an element of the target. `element` (`TLinkElement`) is `{ kind: "claim", claimId }` or `{ kind: "expression", expressionId }`. True when the reference names a link of `response` and:

- for a claim, the link binds a variable expression of that claim, at any version of the claim;
- for an expression, the link binds that expression, or the root of the premise that contains it. The root is read through formula nodes, as `positionClassOf` reads it, so an undercut of the operator just inside a premise's root formula is about the whole premise.

A reference to another argument, another version, or a premise that is not a link is never about anything. Throws when `targetSnapshot` is not the target of `response`.

### Carrying a reader's answers

A reader who agrees with a response's links has asserted what those links say about the argument answered. Carrying puts that into the reader's input for the argument answered, one step at a time along a chain of answers: Z answers Y, which answers X, is carried Z into Y, then Y into X.

#### `carryAnswers(targetSnapshot, linkAnswers, targetClaims, options?)` → `TCarryResult`

An `ArgumentEngine` method on the response. `linkAnswers` is `Record<premiseId, TLinkAnswer>`, where `TLinkAnswer` is `"agree" | "disagree"`; a link with no entry is unanswered. `targetClaims` is a `TClaimLookup` that resolves the answered argument's claims at the versions it binds, used to tell which are axioms; a snapshot carries no claims, and the response's own library need not hold them.

It answers `{ status: "invalid", problems }` when the engine is not a response, the snapshot is not the argument and version `respondsTo` names (`LINK_TARGET_MISMATCH`), or `validateLinks` reports an error. Otherwise `{ status: "carried", into, sources, notCarried, ... }`:

- into a standard argument, `intoResponse: false` with `variables: Record<variableId, boolean>` and `operatorAssignments: Record<expressionId, "accepted" | "rejected">`;
- into another response, `intoResponse: true` with `linkAnswers: Record<premiseId, TLinkAnswer>`;
- `sources`: one `TCarriedSource` per carried value, `{ kind: "variable" | "operator" | "linkAnswer", id, value, linkPremiseIds }`, naming every link the value came from;
- `notCarried`: one `TNotCarried` per `agree` answer that carried nothing, `{ premiseId, reason, conflictsWith? }`;
- `collisions`: one `TCarryCollision` per value a carried link would have carried that the reader's own links carry the other way (see **The reader's own answers** below). Empty unless `options.ownLinkPremiseIds` is given.

Every `agree` answer appears in `sources` or `notCarried`. It never throws on an answer it cannot carry.

**Only `agree` answers carry.** A disagreed or unanswered link carries nothing, and neither does a link that merely evaluates true. Only links carry, never a response's other premises: agreeing with a move is not agreeing with every reason given for it, even when a reason is a claim of the argument answered.

**Statement links.** An affirm says its bound expression E is true, a contradict that it is false. E is expanded the way the checks expand it (claims become one column each, a variable bound to another premise of the argument expands into that premise, a premise of a third argument is one column), and read with **every column free**: nothing outside E enters, not the response's premises, not the claims the response grounds, not the target's axioms. The rows where E has the link's value then fall into one of four cases:

- **a cube**: some columns each have one fixed value and the rest are free. The link carries exactly those fixed values. Affirming `Q ∧ R` carries Q and R true; contradicting `Q ∨ R` carries both false; contradicting `P → Q` carries P true and Q false.
- **not a cube**, as with contradicting `Q ∧ R` or affirming `P → Q`: `notExpressible`;
- **no rows**: `impossible`; **every row**: `vacuous`;
- more columns than `SATISFIABILITY_VARIABLE_CEILING`: `tooLarge`.

This deliberately differs from `checkLink` when the response grounds a claim E also uses: `checkLink` holds that claim true, but carrying does not, so a link's carried meaning never depends on the response's own reasons. A response that cites S and contradicts the target's `S ∧ Q` carries nothing (`notExpressible`).

A fixed claim value goes onto **every** variable bound to that claim in the premises evaluation reads (an unpopulated naked-Q derivation premise is not one). When `targetClaims` cannot resolve such a variable's claim at its version, the whole link is `unknownClaim`: whether the claim is an axiom cannot be told, and `evaluate` throws on an assigned axiom. An axiom-bound variable, decided at its own claim version, is skipped when the value is `true`; a `false` value makes the whole link `axiom`, and so does a link whose every value is skipped. A citation-bound variable is carried: a reader may disagree with a source. A fixed value of a premise of a third argument goes onto the variable bound to it.

**Inference links.** A reinforce carries `accepted` and an undercut `rejected`, following what evaluation does with the decision:

| The bound operator                             | Reinforce carries              | Undercut carries                               |
| ---------------------------------------------- | ------------------------------ | ---------------------------------------------- |
| root of a freeform premise, `implies` or `iff` | `accepted`                     | `rejected`: the premise is struck              |
| root of a freeform premise, any other operator | nothing (`nonConditionalRoot`) | `rejected`: the premise is struck              |
| nested in a freeform premise                   | nothing (`nestedReinforce`)    | `rejected`: the premise is struck              |
| root of the conclusion, `implies` or `iff`     | `accepted`                     | `rejected`: sets `conclusionInferenceRejected` |
| root of the conclusion, any other operator     | nothing (`nonConditionalRoot`) | `rejected`: sets `conclusionInferenceRejected` |
| nested in the conclusion                       | nothing (`nestedReinforce`)    | nothing (`ignoredInConclusion`)                |
| root of a derivation premise                   | `accepted`                     | nothing (`derivationOperator`)                 |
| nested in a derivation premise                 | nothing (`nestedReinforce`)    | nothing (`derivationOperator`)                 |

A derivation premise that is the conclusion breaks D-6, but D-6 is a Derivable-tier rule, so the argument still evaluates, and evaluation reads a rejection of that premise's root as withholding the final step. Its root therefore follows the conclusion rows: an undercut carries `rejected` and sets `conclusionInferenceRejected`. An operator below its root follows the derivation row (`derivationOperator`), which evaluation ignores either way.

"Root" is read through formula nodes, as `positionClassOf` reads it. A reinforce says an inference step holds, and accepting an operator says the reader agrees with the relationship it states. Only an accepted conditional root is used to infer, so reinforcing a conditional's step is exactly what accepting it means; at any other root, or below a root, an acceptance infers nothing, so a reinforce there has nothing to carry. A rejection asserts nothing: it strikes the premise it lives in, so carrying one never asserts more than the link.

**Into another response.** When the argument answered is itself a response, the result is answers on its links. Each of its links is `x` or `NOT(x)` for one of its expression-bound variables, and the expansion keeps `x` as a column, so whenever an agreed statement link fixes `x`, that value answers every link on `x`: `x` true agrees with an affirm or reinforce link on it and disagrees with a contradict or undercut link, and `x` false the reverse. Values of claims are dropped, since the response answered is never evaluated. A link fixing no `x` is `noLinkReached`; an inference link on a link's `NOT` is `linkStep`, and one on any other operator `noLinkReached`. Agreeing with a link that fixes `x` true when the answered response holds only the contradict link `NOT(x)` therefore disagrees with that link, and carries nothing further.

**Conflicts.** When agreed links of one response fix one variable, decide one operator, or answer one link both ways, every link involved carries nothing (`conflict`, with `conflictsWith` naming the others): carrying only the uncontested part of a link would assert less than it says. This happens only in a response `checkResponseCoherent` calls incoherent; carrying does not require coherence.

**The reader's own answers.** Partway along a chain, a response's answers are of two kinds: the reader's own, and those carried into it from a response answering it. `options.ownLinkPremiseIds` names the reader's own. They settle first, among themselves: two that disagree both carry nothing (`conflict`). A carried link that would carry a value the reader's surviving links carry the other way is then dropped, whole (`overriddenByOwn`, with `conflictsWith` naming the reader's links), and each value it disagreed on is reported in `collisions` with the reader's value as `own`. An own link dropped in a conflict of its own carries nothing, so it outranks nothing. The carried links left settle among themselves last. So the reader's value wins at every step of the chain, as `mergeCarriedInput` makes it win at the last. Without the option every answer counts as the reader's own, and a carried link and a reader's link that disagree both carry nothing.

**Reasons a link carries nothing** (`TNotCarriedReason`): `axiom`, `unknownClaim`, `notExpressible`, `impossible`, `vacuous`, `tooLarge`, `nestedReinforce`, `nonConditionalRoot`, `ignoredInConclusion`, `derivationOperator`, `linkStep`, `noLinkReached`, `conflict`, `overriddenByOwn`, and `notALink` for an `agree` keyed by a premise id that is not a link of this response: a premise that is not a link, or an id the response does not hold at all, such as one from before a fork re-keyed its premises or a link a rebase dropped (a `disagree` there is not reported). Into a standard argument, `noLinkReached` means the link's values reach no variable evaluation reads, for example a claim used only in an unpopulated naked-Q derivation premise.

#### `mergeCarriedInput(own, carried)` → `TMergedCarriedInput`

Adds a `carried` result to the reader's own **explicit** input for the argument it was carried into: `own` is `{ variables?, operatorAssignments?, linkAnswers? }`. Returns `{ variables, operatorAssignments, linkAnswers, collisions }`. The reader's value wins every collision, and each `TCarryCollision` gives `kind`, `id`, `own`, `carried` and the source links. An explicit `null` ("not sure") is not a value: a carried value replaces it without a collision. A value the argument's accepted steps contradict stands at evaluation, as any reader value does, and the disagreement is listed in `acceptanceConflicts`. The merged input never contains `CONTESTED`. It does not check that `own` is for `carried.into`. `collisions` also takes in the `carried` result's own `collisions`, the ones settled inside `carryAnswers`: one whose carried value the reader's explicit input here repeats is left out, since that link did not lose, and one the input overrules names the input's value as `own`. Each key has at most one collision.

**Carried values are the reader's assertions.** They enter `variables` and `operatorAssignments`, so evaluation's attribution counts them exactly as the reader's own: `assertedByReader` and `claimAttribution` include them, and a conclusion reached through one is not reached without the reader's assertion. Which link a value came from lives in `sources`, not in the evaluation result.

```typescript
// Z answers Y, which answers X. The reader agreed with some of Z's links,
// and answered some of Y's links themselves.
const intoY = z.carryAnswers(ySnapshot, readerAnswersOnZ, claims)
if (intoY.status === "carried" && intoY.intoResponse) {
    const onY = mergeCarriedInput({ linkAnswers: readerAnswersOnY }, intoY)
    // Name the reader's own answers on Y, so a value carried in from Z never
    // cancels one: the carried link is dropped and reported in collisions.
    const intoX = y.carryAnswers(xSnapshot, onY.linkAnswers, claims, {
        ownLinkPremiseIds: Object.keys(readerAnswersOnY),
    })
    if (intoX.status === "carried" && !intoX.intoResponse) {
        const merged = mergeCarriedInput(readerInputOnX, intoX)
        const result = x.evaluateWithDefaults(
            merged.variables,
            undefined,
            merged.operatorAssignments
        )
    }
}
```

### Persisting responses: the cross-argument reference

An expression-bound variable names an expression in another argument, through `(boundArgumentId, boundArgumentVersion, boundExpressionId)`, exactly as an externally premise-bound variable names a premise in another argument. A consumer adding a database foreign key for it should point the key at the stored expression of that argument version. `orderChangeset` orders operations within one argument only; since a target exists before any response to it, the ordering needs no change.

### Validation

The grammar rules responses add or change (see `docs/Proposit_Grammar.md` for the full inventory):

| Rule   | Tier       | Meaning                                                                                                                                                                                                                                       |
| ------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `S-3`  | Structural | **Widened.** Every variable has exactly one kind of reference: a claim, a premise, or an expression. Not two, and not none. The rule used to know only claims and premises, so a consumer that reacts to S-3 must now expect the third shape. |
| `S-15` | Structural | A response's `respondsTo` names an argument other than itself; only a response holds expression-bound variables; and each binds into the argument the response answers.                                                                       |
| `E-8`  | Evaluable  | A response has no conclusion premise.                                                                                                                                                                                                         |
| `E-9`  | Evaluable  | No two expression-bound variables of a response share a raw referent.                                                                                                                                                                         |
| `E-10` | Evaluable  | Every expression-bound variable of a response is bound to `respondsTo.argumentVersion`. A mismatch loads, so that a partly saved rebase can be finished.                                                                                      |

S-15, and the more-than-one-kind case of S-3, are also invariants, checked by `validateInvariants()` on every mutation and on load, so data that breaks them never loads. Their invariant codes (`TInvariantViolation.code`):

| Code                                      | Meaning                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ARG_RESPONDS_TO_ITSELF`                  | `respondsTo.argumentId` is the argument's own id.                                                        |
| `ARG_EXPRESSION_BINDING_OUTSIDE_RESPONSE` | An expression-bound variable is in a standard argument, or binds into an argument other than the target. |
| `VAR_BINDING_AMBIGUOUS`                   | A variable has more than one kind of reference.                                                          |

A stored variable with more than one kind of reference fails to load through `fromSnapshot` or `fromData` with an `InvariantViolationError` carrying `VAR_BINDING_AMBIGUOUS`, which names that problem rather than a later one such as a duplicate symbol.

### Limitations

- **The checks reach one argument back.** Z, answering Y, sees only Y's snapshot. Two links of Y on two occurrences of one claim of X are two columns for Z, so Z may affirm one and contradict the other without being reported incoherent. Likewise, a response cannot deny a source cited two steps back: links reach only the immediate target, and rules D-4 and D-5 forbid placing the response's own citation variable under `NOT`. D-4 and D-5 do not restrict expression-bound variables, so a response may contradict or undercut anything in its target that rests on a source or an axiom.
- **Responses are a library feature.** The CLI does not create or store them.

---

## Error Codes

### Derivation premise errors

| Code                                          | When thrown                                                                                                                                     |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DERIVATION_ROOT_OPERATOR_INVALID`            | S-14. Mutation would set a `type: "derivation"` premise's root operator to anything other than `variable`, `implies`, or `iff`.                 |
| `CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID` | `createPremise({ type: "derivation" })` called without `derivedClaimId`.                                                                        |
| `CREATE_DERIVATION_CLAIM_NOT_FOUND`           | `createPremise({ type: "derivation", derivedClaimId })` or `retargetDerivationPremise(premiseId, claimId)` but the claim is not in the library. |
| `CLAIM_NOT_FOUND`                             | `ensureClaimBoundVariable(claimId)` but claim is not in the library.                                                                            |
| `LEGACY_PREMISE_MISSING_TYPE`                 | Snapshot restore encountered a premise record without the `type` field (pre-v0.11 data). Use this as a migration trigger.                       |

The pre-1.0 codes `DERIVATION_TYPE_MISMATCH`, `DERIVATION_STRUCTURE_INVALID`, `DERIVATION_STRUCTURE_INVALID_AT_EVALUATION`, `DERIVATION_CONSEQUENT_LOCKED`, and `DERIVATION_ANTECEDENT_NON_EMPTY` are **removed in v1.0**. The conditions they covered are now handled by:

- The four-tier grammar's Derivable rules (D-1..D-6, D-8) surfaced through `engine.validate('derivable')` — see `docs/Proposit_Grammar.md` §3.3.
- `S-14` (derivation premise root operator) thrown at mutation time.
- The factory methods (`populateFromCitations` / `populateFromAxioms`) returning `{ kind: 'no-op' }` on already-populated premises instead of throwing.
- Naked-Q being a **valid Derivable state** in v1.0 (no longer an evaluation throw).

---

## Standalone Functions

### `diffArguments(engineA, engineB, options?)` → `TCoreArgumentDiff`

Compares two `ArgumentEngine` instances and returns a structured diff covering argument metadata, variables, premises (with nested expression diffs), and role changes. Each entity category reports added, removed, and modified items with field-level change details.

Modified entities carry a `state` field on the `TCoreEntityFieldDiff` record:

| State               | Meaning                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `"added"`           | Entity exists in engine B but not in engine A (array membership in `added`)                               |
| `"removed"`         | Entity exists in engine A but not in engine B (array membership in `removed`)                             |
| `"modified-own"`    | Entity exists in both but its own fields changed (comparison found changes)                               |
| `"modified-within"` | Entity exists in both but only contained children changed, or it references a modified variable elsewhere |

The `"modified-within"` state marks premises that reference variables changed in the commit — reference-edge propagation that surfaces downstream impacts of a claim edit.

Options allow plugging custom comparators per entity type via `TCoreDiffOptions`:

```typescript
import { diffArguments, defaultCompareVariable } from "@proposit/proposit-core"

const diff = diffArguments(engineA, engineB, {
    compareVariable: (before, after) => {
        // Wrap the default comparator with custom logic
        return defaultCompareVariable(before, after)
    },
})
```

Default comparators exported: `defaultCompareArgument`, `defaultCompareVariable`, `defaultComparePremise`, `defaultCompareExpression`.

**Id-stability contract:** The `modified-own`/`modified-within` states are only expressible when an entity's id survives a content edit. Every version-producing path must preserve the id of any entity that logically persists across a version bump; mint a new id only for something genuinely new; drop an id only for something genuinely gone.

`TCoreDiffOptions` also accepts optional entity matchers (`premiseMatcher`, `variableMatcher`, `expressionMatcher`) for custom entity pairing. When provided, matchers override the default ID-based pairing. For fork-aware diffing, use `PropositCore.diffArguments()` instead — it injects fork-aware matchers automatically from `ForkLibrary` records.

---

### `analyzePremiseRelationships(engine, focusedPremiseId)` → `TCorePremiseRelationshipAnalysis`

Analyzes how every other premise in the argument relates to a focused premise, classifying each as:

| Category        | Meaning                                                                  |
| --------------- | ------------------------------------------------------------------------ |
| `supporting`    | Consequent feeds into the focused premise's antecedent (helps it fire)   |
| `contradicting` | Infers values that negate the focused premise's antecedent or consequent |
| `restricting`   | Constrains shared variables without clear support or contradiction       |
| `downstream`    | Takes the focused premise's consequent as input (inference flows away)   |
| `unrelated`     | No variable overlap, even transitively                                   |

Each result includes per-variable relationship details and a `transitive` flag.

```typescript
import { analyzePremiseRelationships } from "@proposit/proposit-core"

const analysis = analyzePremiseRelationships(engine, conclusionPremiseId)
for (const r of analysis.premises) {
    console.log(`${r.premiseId}: ${r.relationship}`)
}
```

---

### `buildPremiseProfile(premise)` → `TCorePremiseProfile`

Builds a profile of a premise's variable appearances, recording each variable's side (`antecedent` or `consequent`) and polarity (`positive` or `negative`, determined by negation depth). Used internally by `analyzePremiseRelationships` but also exported for direct use.

---

### `collectArgumentReferencedClaims(ctx)` → `TCollectArgumentReferencedClaimsResult`

Returns every distinct claim referenced by any variable in any premise of the argument.

- **ctx**: `TArgumentEvaluationContext`
- **returns**: `{ claimIds: string[], byId: Record<string, { claimVersion, variableIds, premiseIds }> }`

Ordering: supporting premises first (in `listSupportingPremises()` order), then the conclusion premise, then any remaining premises (constraints). Within a premise, claims appear in the order their first-referencing variable appears in the expression tree (pre-order DFS). A claim shared across premises is emitted once at its first occurrence.

Variables without a bound claim (e.g. premise-bound variables) are skipped silently.

Throws `InvalidArgumentStructureError` if two variables bind the same `claimId` with different `claimVersion`s.

---

### `canonicalizeOperatorAssignments(ctx, input)` → `Record<string, TCoreOperatorAssignment>`

Expands `premiseScope` decisions into per-expression operator assignments via `TEvaluablePremise.getDecidableOperatorExpressions()`, then layers `expressionOverrides` on top.

- **ctx**: `TArgumentEvaluationContext`
- **input**: `{ premiseScope: Record<string, "accepted" | "rejected">, expressionOverrides?: Record<string, "accepted" | "rejected"> }`
- **returns**: expression-id → accepted/rejected map

A `not` operator is never decided, so it is left out. Accepting a premise whose root is `not` therefore records nothing for that root, and neither `acceptanceConflicts` nor `unresolvedAcceptances` reports anything about the premise.

An override whose parent premise is NOT in `premiseScope` is still applied. Output keys are exactly those expression ids that ended up with an assignment — not every expression in the argument.

Throws `UnknownExpressionError` for any override id missing from the argument. Throws `NotOperatorNotDecidableError` (with `reason: "is-not-operator"` for `"not"` operators, or `reason: "not-an-operator-type"` for variable/formula expressions).

---

### `TCoreArgumentEvaluationResult.propagatedVariableValues?: TCoreResolvedVariableValues`

Optional map of the evaluator's authoritative propagated variable values. Populated only when `evaluateArgument` is called with `includeDiagnostics: true`. Key set matches `referencedVariableIds` (claim-bound and externally-bound premise variables only); still-unresolved variables appear with value `null`. Variables bound to a premise of the same argument are NOT included in this map; their values are in `assignment.variables`.

---

### `TCoreArgumentEvaluationResult.variableProvenance?: Record<string, TCoreVariableProvenance>`

Where each of those values came from, under the same `includeDiagnostics` gate. It has every key of `propagatedVariableValues`, and also one for some variables bound to a premise of the same argument (below), so every variable in `contestedVariableIds` has an entry.

```typescript
type TCoreValueOrigin = "asserted" | "derived" | "contested" | "unassigned"

interface TCoreDerivationStep {
    expressionId: string // the accepted operator that produced the value
    premiseId: string // the premise that operator lives in
    fromVariableIds: string[] // the values the step consumed, never the variable it gives a value to
}

interface TCoreContestingStep extends TCoreDerivationStep {
    inferredValue: boolean | "contested" // what the step gave this variable
}

interface TCoreVariableProvenance {
    value: TCoreQuadrivalentValue
    origin: TCoreValueOrigin
    derivedBy?: TCoreDerivationStep // present iff origin === "derived"
    contestedBy?: TCoreContestingStep[] // present iff origin === "contested"
}
```

`"asserted"` is reserved for a reader-supplied `true` or `false`; an explicit _unknown_ reads `"unassigned"`, as does a variable nobody supplied and nothing derived. `"contested"` takes precedence over both and is reported whenever the value is `CONTESTED`. Only one **immediate** step is recorded per derived value, the one that gave the value first — walk `fromVariableIds` transitively to reconstruct a chain, rather than storing whole chains and duplicating the graph. An accepted `iff` runs both ways, but a step that only hands a value back is never recorded, so following `derivedBy` never goes in a circle. A derived value never overrides a reader's `true` or `false`; it may fill an explicit unknown, and is then `"derived"`, not a collision: the reader accepted the step that produced it. A variable the reader assigned is always `"asserted"` and never `"contested"`.

`contestedBy` lists each accepted step once, with the `inferredValue` it gave this variable after the flip for a negated side: `true`, `false`, or `"contested"` when it gave both. `fromVariableIds` is empty when the step reads only the variable itself, as `X → ¬X` does. The two halves of a contested value come from separate places, so a walk that continues through `contestedBy` can revisit a variable: keep a set of the ones already visited. A variable bound to a premise of the same argument has an entry only when an accepted step gave it a value before its premise did or at the same time, or when its value is contested and an accepted step gave it a value.

Since only an accepted operator can propagate, provenance discharges the engine's obligation never to present a derived value as the reader's own.

---

### `isPremiseSetSatisfiable(ctx, input)` → `TCoreTrivalentValue`

The standalone satisfiability walk `evaluate()` uses. `input` is `{ premises, freeVariableIds, forcedTrueVariableIds? }`: the premises that must come out true together, the variable IDs available to enumerate over, and the IDs pinned `true` in every row (which get no column). A variable bound to a premise of the same argument takes that premise's value, unless you list it in `freeVariableIds`: then it is varied like any other. `evaluate()` lists the ones bound to a premise the reader rejected.

The premises are split into **groups that share no variable**, and each group is walked over its own columns, so the cost is the sum of the groups' truth tables rather than their product. Two premises land in the same group when some variable is reachable from both — reachable, not merely named: an internally premise-bound variable pulls in everything its bound premise reaches, so premises coupled only through one are correctly kept together. One listed in `freeVariableIds` is a column itself and pulls in nothing from its premise. A variable no premise can reach gets no column at all.

`SATISFIABILITY_VARIABLE_CEILING` bounds the **largest group**, not the total, so an argument with more free variables than the ceiling can still be answered when it decomposes. Returns `null` when a group exceeds the ceiling, and `null` rather than `false` when no row in a group came out all-true and at least one row could not be settled. A `false` from any single group settles the whole set, even beside a group too large to have been walked.

Every reduction is answer-preserving: the result matches a single flat walk over all the variables at once. No SAT-solver dependency — grouping shrinks the input rather than replacing the method, and the ceiling bounds the worst case.

> A premise's evaluation must depend only on the variables it reaches. `TEvaluablePremise.evaluate` states this, and the grouping is why it matters: a premise walked without a variable it secretly consults can report satisfiable for a set that is not.

---

### `findSatisfyingAssignment(ctx, input)` → `TSatisfyingAssignmentResult`

The same search as `isPremiseSetSatisfiable`, with the same `input`, answering with a **witness** — one satisfying assignment — when there is one:

```typescript
type TSatisfyingAssignmentResult =
    | { satisfiable: true; assignment: Record<string, boolean> }
    | { satisfiable: false }
    | { satisfiable: null }
```

The witness merges the first satisfying row of each group. It holds a value for every variable the walk varied (every free variable some premise reaches) and `true` for every forced-true variable. A free variable no premise reaches is absent: no premise reads it, so any value satisfies. The answer is `{ satisfiable: null }` exactly where `isPremiseSetSatisfiable` returns `null`, including when a group exceeds `SATISFIABILITY_VARIABLE_CEILING`; no witness is offered for a set the search could not finish. `isPremiseSetSatisfiable` is this function's `satisfiable` field. The response checks (`checkLink`, `checkResponseCoherent`) use it to report a counterexample.

---

### `composeChangesets(first, then)` → `TCoreChangeset`

Combines two changesets made one after the other — the changesets of two successive mutations — into the one changeset that describes both. Each entity lands in one bucket: added then modified stays added (with the later value), added then removed disappears, modified then removed becomes removed, removed then added becomes modified, and otherwise the later entry wins. `roles` and `argument` take the later value when present. Use it to combine a sequence of mutations for one persistence call. `mergeChangesets` is for changesets that are independent of each other, and throws when an id lands in two buckets, which a sequence can legitimately produce.

---

### `orderChangeset(changeset)` → `TOrderedOperation[]`

Turns a changeset into a flat list of persistence operations (`insert`, `update` or `delete`, each tagged with its entity kind) that can be run one after another against a relational store that checks foreign keys immediately and cascades nothing. Every row a new row refers to exists before that row is inserted, and every row that refers to a doomed row is gone or detached before that row is deleted. An empty changeset gives an empty list.

The foreign keys it orders around are: an expression's `premiseId`, `variableId` and `parentId`; a variable's `boundPremiseId` and `argumentId`; and a premise's `argumentId`.

**It cannot see what the store holds.** A removed expression's entry carries its parent at the moment of removal, not necessarily the parent the stored row names, because another change in the same changeset may have moved it first. So every removed expression is detached before any expression is deleted. The detach is an update carrying only `id`, `parentId: null` and `position: 0` — never the removed entry itself, whose other fields may be stale or name a variable that has not been inserted yet. Position 0 is where a root sits, as a consumer's CHECK constraint may require. Two duties follow for the store:

- **Write only the fields an update carries.** A detach is not a whole row.
- **Check a one-root-per-premise rule at the end of the transaction**, not per statement (for example as a deferred constraint trigger). Until the deletes run, a premise can briefly have several roots.

**Updates that need an insert first.** An expression update pointing at a parent, variable or premise that the same changeset inserts is moved to the root first and applied in full after the inserts. One that is late only because of its new parent is written whole, with the parent cleared, in that first step, so it leaves its old variable before any delete. One naming a new variable or premise can only be detached, so the variable and premise deletes wait until after its full update: the stored row still names its old variable and premise, and a store whose keys cascade would otherwise delete it.

**Variable updates** run between the variable deletes and the premise deletes, so a rebound variable leaves its old premise before that premise is deleted (a bound-premise key that cascades would otherwise take the variable and its expressions with it), and a rename can take a symbol a removed variable frees. A variable bound to a premise the changeset inserts is updated after the premise inserts, and the premise deletes wait for it. When the deletes wait for an expression update, all of these run after the inserts instead.

A changeset with no variable update and no expression update needing an insert keeps the plain order: premise updates, expression reparenting and detaches, expression deletes, variable deletes, premise deletes, premise inserts, variable inserts, expression inserts (parents before children), then argument and role-state updates.

**Known exceptions**, only while the deletes wait and only for a store that checks the rule per statement. The inserts then run while the removed rows still exist, so each is a unique rule meeting a row not yet deleted or renamed:

- an inserted variable reusing the symbol of a removed variable, or of one being renamed, breaks a symbols-unique-per-argument rule (both only when the variable deletes wait);
- an inserted conclusion premise, while the removed conclusion premise still exists, breaks a one-conclusion-per-argument rule, which cannot be deferred.

Origin entities never enter a `TCoreChangeset`, so this ordering does not cover them; see the `OriginLibrary` section.

---

### `parseFormula(input)` → `TFormulaAST`

Parses a logical formula string into an AST. Supports standard logical notation with operators `not`/`¬`, `and`/`∧`, `or`/`∨`, `implies`/`→`, `iff`/`↔`, and parentheses for grouping. A word operator must stand as a whole word, so `NotRaining` is one symbol, not `not Raining`.

```typescript
import { parseFormula } from "@proposit/proposit-core"
import type { TFormulaAST } from "@proposit/proposit-core"

const ast: TFormulaAST = parseFormula("(P and Q) implies R")
```

---

### `DEFAULT_CHECKSUM_CONFIG`

Readonly default checksum configuration with `Set<string>` fields for each entity type (`expressionFields`, `variableFields`, `premiseFields`, `argumentFields`, `roleFields`, `claimFields`, `claimCitationFields`). Used by `ArgumentEngine`, `PremiseEngine`, `ClaimLibrary`, and `ClaimCitationLibrary` when no custom config is provided.

**Fields hashed under every configuration.** Three fields are added to the field set in force whatever the configuration says: `respondsTo` among argument fields, and `boundExpressionId` and `boundAspect` among variable fields. The field set in force is the configured set when the configuration names one, and the default otherwise, together with these fields. This applies wherever a checksum is computed — creation, rollback, snapshot restore and `"strict"` verification — including under a configuration stored before the fields existed, or a partial one that omits `argumentFields` or `variableFields`. Each field is hashed only when present, and all three are absent on every standard argument and every claim- or premise-bound variable, so no existing checksum changes; a stored configuration still detects a rebase. `DEFAULT_CHECKSUM_CONFIG` itself lists all three, along with `boundArgumentId` and `boundArgumentVersion` (shared with premise-bound variables).

---

### `createChecksumConfig(additional)` → `TCoreChecksumConfig`

Merges additional fields into the defaults via set union. The `additional` parameter has the same shape as `TCoreChecksumConfig` — any omitted fields inherit the defaults from `DEFAULT_CHECKSUM_CONFIG`.

```typescript
import {
    createChecksumConfig,
    DEFAULT_CHECKSUM_CONFIG,
} from "@proposit/proposit-core"

// Add a custom field to expression checksums while keeping all defaults
const config = createChecksumConfig({
    expressionFields: new Set(["myCustomField"]),
})
```

---

### `normalizeChecksumConfig(config)` → `TCoreChecksumConfig | undefined`

Ensures all fields on a `TCoreChecksumConfig` are `Set<string>` instances, converting from arrays or other iterables as needed. Returns `undefined` when passed `undefined`. Useful after JSON round-trips where `Set` values are serialized as arrays. Called automatically by `fromSnapshot`, `fromData`, and `rollback`, but exported for consumers who deserialize checksum configs independently.

```typescript
import { normalizeChecksumConfig } from "@proposit/proposit-core"

// After JSON round-trip, Set fields become arrays
const deserialized = JSON.parse(storedConfig)
const config = normalizeChecksumConfig(deserialized.checksumConfig)
// config.premiseFields is now a Set<string>
```

---

### `serializeChecksumConfig(config)` → `TCoreChecksumConfig | undefined`

Converts all `Set<string>` fields on a `TCoreChecksumConfig` to `string[]` arrays for JSON-safe serialization. Returns `undefined` when passed `undefined`. Called automatically by all `snapshot()` methods (`ArgumentEngine`, `PremiseEngine`, `ExpressionManager`, `VariableManager`), but exported for consumers who serialize checksum configs independently.

```typescript
import { serializeChecksumConfig } from "@proposit/proposit-core"

const serialized = serializeChecksumConfig(engine.getChecksumConfig())
// serialized.premiseFields is now a string[] — safe for JSON.stringify
```

---

## Grammar and engine behavior

_The pre-1.0 `grammarConfig` / `TGrammarOptions` / `TAutoNormalizeConfig` / `resolveAutoNormalize` / `DEFAULT_GRAMMAR_CONFIG` / `PERMISSIVE_GRAMMAR_CONFIG` surface is **removed in v1.0**._ Expression-tree shape is now driven by the four-tier grammar (Structural ⊇ Evaluable ⊇ Derivable ⊇ Presentable — see `docs/Proposit_Grammar.md` §3 for the full rule inventory) together with a single engine setting.

### `engine.behavior: 'assistive' | 'permissive'`

Controls whether the auto-normalization (AN) post-hook runs after each successful Structural mutation.

- **`'assistive'`** (default): runs AN-1..AN-4 after every successful mutation. AN preserves Presentable — if the pre-mutation state was Presentable, the post-mutation state is Presentable. (See `docs/Proposit_Grammar.md` §4.)
  The changeset a mutation returns includes what AN then changed, in any premise: expressions it removed (including ones the call itself had just added, which then appear in no bucket), formula buffers it added, and expressions and premises it moved or whose checksums changed.
- **`'permissive'`**: AN does not run. Mutations execute exactly as described; the engine guarantees Structural integrity only. Lower-tier violations (Evaluable, Derivable, Presentable) are queryable via `validate(tier)` and never throw.

Set at construction:

```ts
const engine = new ArgumentEngine(arg, claims, { behavior: "permissive" })
```

Or at runtime via `engine.setBehavior(...)`. Switching `permissive → assistive` does **not** auto-run a global `normalize()` pass; the UI prompts the user explicitly before invoking `engine.normalize()`.

### Wire-format types

| Export             | Description                                                                                                                                                                                                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TGrammarTier`     | `'structural' \| 'evaluable' \| 'derivable' \| 'presentable'` (string-literal union).                                                                                                                                                                                                   |
| `TGrammarRuleCode` | Union of `'S-1'`..`'S-15'`, `'E-1'`+`'E-3'`..`'E-10'`, `'D-1'`..`'D-6'`, `'D-8'`, `'P-1'`..`'P-5'`. Codes `E-2` and `D-7` are reserved (not reused). S-15, E-8, E-9 and E-10 concern [response arguments](#response-arguments), and S-3 now accepts a third kind of variable reference. |
| `TViolation`       | `{ tier, code, message, argumentId?, premiseId?, expressionId?, variableId?, claimId?, … }`. Returned by `engine.validate(tier)`.                                                                                                                                                       |

All three types are defined as TypeBox schemas + derived TS types in `src/lib/grammar/types.ts` and exported from the package root.

---

## Position Utilities

Constants, types, and a helper for midpoint-based position computation, exported from `utils/position.ts`:

| Export                    | Value / Signature                                              | Description                                           |
| ------------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| `POSITION_MIN`            | `-2147483647`                                                  | Default lower bound (signed int32).                   |
| `POSITION_MAX`            | `2147483647`                                                   | Default upper bound (signed int32).                   |
| `POSITION_INITIAL`        | `0`                                                            | Default position for first children.                  |
| `DEFAULT_POSITION_CONFIG` | `{ min, max, initial }`                                        | Default `TCorePositionConfig` matching the above.     |
| `TCorePositionConfig`     | `{ min, max, initial }`                                        | Type for configurable position range.                 |
| `TLogicEngineOptions`     | `{ checksumConfig?, positionConfig?, behavior?, generateId? }` | Universal config type for all engine/manager classes. |
| `midpoint(a, b)`          | `a + (b - a) / 2`                                              | Overflow-safe midpoint of two positions.              |

~52 bisections at the same insertion point before losing floating-point precision.

---

## Hierarchical checksums

Every hierarchical entity (expression, premise, argument) carries three checksum fields:

| Field                | Meaning                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `checksum`           | Meta hash of the entity's own data only, driven by `checksumConfig`.                                           |
| `descendantChecksum` | Derived from children's `combinedChecksum` values; `null` for leaves.                                          |
| `combinedChecksum`   | Equals `checksum` when `descendantChecksum` is `null`, otherwise `computeHash(checksum + descendantChecksum)`. |

Dirty flags propagate bottom-up on mutation; recomputation is lazy via `flushChecksums()`. Variables are non-hierarchical (a single `checksum`). Argument role state is folded into the argument's meta `checksum`. Per-collection checksums are exposed via `getCollectionChecksum()`. `fromSnapshot` / `fromData` accept `checksumVerification?: "ignore" | "strict"` to verify or ignore stored checksums on load.

---

## `ArgumentParser`

```typescript
class ArgumentParser<
    TArg extends TCoreArgument = TCoreArgument,
    TPremise extends TCorePremise = TCorePremise,
    TExpr extends TCorePropositionalExpression = TCorePropositionalExpression,
    TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
    TClaim extends TCoreClaim = TCoreClaim,
    TCitation extends TCoreClaimConnection = TCoreClaimConnection,
    TAxiom extends TCoreClaimConnection = TCoreClaimConnection,
>
```

Validates a structured LLM response (`TParsedArgumentResponse`) and builds an `ArgumentEngine` populated with claims, variables, premises, expression trees, and citation/axiom support edges. Exported from `@proposit/proposit-core` alongside the parsing schemas; lives in `src/lib/parsing/argument-parser.ts`.

The seven generic parameters mirror the entity types carried through `ArgumentEngine` (`TArg`, `TPremise`, `TExpr`, `TVar`, `TClaim`) plus the two connection-edge types (`TCitation`, `TAxiom`). All seven default to the corresponding core schemata; extension authors widen them by subclassing and passing a custom response schema built via `buildParsingResponseSchema()`.

The protected `mapArgument` / `mapClaim` / `mapVariable` / `mapPremise` / `mapClaimCitation` / `mapClaimAxiom` hooks let subclasses inject extension fields onto the entities created during `build()`. Each hook receives the parsed slice (and, for connection hooks, both endpoints plus their resolved UUIDs) and returns a `Record<string, unknown>` spread onto the entity before insertion.

### `new ArgumentParser(responseSchema?)`

Constructs a parser. The optional `responseSchema: TSchema` defaults to `ParsedArgumentResponseSchema`. Subclasses that extend any of the parsed-entity shapes should pass the schema produced by `buildParsingResponseSchema({ claimSchema?, variableSchema?, premiseSchema?, parsedArgumentSchema?, responseSchema? })` so that `validate()` accepts the extended payload.

---

### `validate(raw)` → `TParsedArgumentResponse`

Validates raw LLM output against the response schema. Runs `clampMaxLengths(responseSchema, raw)` first (truncates string fields that exceed their declared `maxLength` rather than rejecting) and then `Value.Parse(responseSchema, raw)`. Throws if the payload still fails schema validation after clamping.

---

### `build(response, options?)` → `TArgumentParserResult<...>`

Main entry point. Constructs an `ArgumentEngine`, a `ClaimLibrary`, a `ClaimCitationLibrary`, and a `ClaimAxiomLibrary` from a validated `TParsedArgumentResponse`.

- **response**: `TParsedArgumentResponse` — must have a non-null `argument`; throws otherwise.
- **options**: `TParserBuildOptions` — `{ strict?: boolean (default true), generateId?: () => string }`. Defaults: `strict: true`, `generateId: defaultGenerateId` (the same `globalThis.crypto.randomUUID()` shim used by `ArgumentEngine`).

Returns `{ engine, claimLibrary, claimCitationLibrary, claimAxiomLibrary, warnings }`. The four libraries are independent instances owned by the result — none are registered into a `PropositCore`; callers wire them up as they see fit.

**Build phases:**

1. **Formula parse + structural validation.** Each premise's `formula` string is parsed via `parseFormula`; the AST is then walked to enforce the root-only constraint for `implies`/`iff`. Failures emit `FORMULA_PARSE_ERROR` or `FORMULA_STRUCTURE_ERROR`.
2. **Argument creation.** A fresh `TArg` is built from `genId()` plus the result of `mapArgument(parsed)`.
3. **Claim library population.** Every parsed claim is inserted into a new `ClaimLibrary` with its `type` discriminator (`'normal' | 'citation' | 'axiomatic'`); the `miniId` → `{ id, version }` map is retained for downstream resolution. The two connection libraries are constructed against the populated claim library.
4. **Engine construction.** `ArgumentEngine` is built with `behavior: 'assistive'` (the default) and the caller-supplied `generateId`.
5. **Variables.** Each parsed variable is resolved against `claimMiniId`. Unresolved miniIds emit `UNRESOLVED_CLAIM_MINIID`; in non-strict mode the variable is dropped and its symbol removed from the declared-symbol set so downstream formula checks fire as `UNDECLARED_VARIABLE_SYMBOL`.
6. **Premises and expression trees.** Each surviving parsed premise becomes a `PremiseEngine` via `engine.createPremise(mapPremise(parsed))`; the formula AST is then walked into expression objects (operator/variable/formula nodes) under `parentId: null` at `POSITION_INITIAL`.
7. **Conclusion designation.** `setConclusionPremise` is invoked for the premise whose `miniId` matches `arg.conclusionPremiseMiniId`. An unresolvable miniId emits `UNRESOLVED_CONCLUSION_MINIID`.
8. **Formula-inferred support edges.** See below.

**Formula-inferred support edges.** For each premise whose root is `implies` or `iff` (the only legal root forms once root-only validation passes), the right-hand operand of the root is treated as the consequent and must itself be a claim-bound variable expression — premises whose consequent is not a variable are skipped. Every claim-bound variable referenced anywhere in the left-hand (antecedent) subtree contributes a candidate support edge `(consequentClaimId → supportingClaimId)`. The supporting claim's `type` decides where the edge lands:

- `type: 'citation'` → `ClaimCitationLibrary.add(...)` via `mapClaimCitation`.
- `type: 'axiomatic'` → `ClaimAxiomLibrary.add(...)` via `mapClaimAxiom`.
- `type: 'normal'` → no edge (normal claims contribute reasoning but are not stored as connection records).

Edges are deduped within `build()` by `(claimId, supportingClaimId)` — one library `add` per unique pair, even when the same antecedent variable appears multiple times across premises. The libraries themselves enforce their own invariants on `add()` (claim-ref resolution, type discriminator, cycle detection for citations, duplicate-id). In strict mode any library error rethrows; in non-strict mode it is captured as `CITATION_EDGE_REJECTED` or `AXIOM_EDGE_REJECTED`, with `context.libraryErrorCode` carrying the underlying violation code.

**Strict vs non-strict mode.** With `strict: true` (the default) the first error of any kind throws and `build()` aborts. With `strict: false`, every recoverable failure pushes a `TParserWarning` onto `result.warnings` and processing continues — useful when caller wants the best-effort tree the LLM intended even if a few entities were malformed. Conditions that participate in this distinction:

- Formula parse failure (`FORMULA_PARSE_ERROR`)
- Nested `implies`/`iff` or other root-only violations (`FORMULA_STRUCTURE_ERROR`)
- Variable referencing an undeclared claim miniId (`UNRESOLVED_CLAIM_MINIID`)
- Formula referencing a symbol that was not declared (or was dropped earlier in this pass) (`UNDECLARED_VARIABLE_SYMBOL`)
- Conclusion premise miniId that does not resolve (`UNRESOLVED_CONCLUSION_MINIID`)
- Citation/axiom library rejecting an edge on `add()` (`CITATION_EDGE_REJECTED`, `AXIOM_EDGE_REJECTED`)

---

### `mapArgument(parsed)` → `Record<string, unknown>` _(protected)_

Returns extension fields to spread onto the argument entity. Default returns `{}`. Override in subclasses to surface app-layer metadata from the parsed envelope (e.g., titles, descriptions).

---

### `mapClaim(parsed)` → `Record<string, unknown>` _(protected)_

Returns extension fields to spread onto every claim inserted into the claim library. Default returns `{}`.

---

### `mapVariable(parsed)` → `Record<string, unknown>` _(protected)_

Returns extension fields to spread onto every variable inserted into the engine. Default returns `{}`.

---

### `mapPremise(parsed)` → `Record<string, unknown>` _(protected)_

Returns extension fields forwarded to `engine.createPremise({ ...extras })`. Default returns `{}`.

---

### `mapClaimCitation(dep, sup, depId, supId)` → `Record<string, unknown>` _(protected)_

Returns extension fields to spread onto every citation connection added to `ClaimCitationLibrary`. Called once per `(consequentClaim, antecedentCitationClaim)` pair surfaced during formula-inferred edge construction. `dep` and `sup` are the parsed-claim forms (so `additionalProperties: true` extension data is available); `depId` and `supId` are the resolved UUIDs. Default returns `{}`.

---

### `mapClaimAxiom(dep, sup, depId, supId)` → `Record<string, unknown>` _(protected)_

Returns extension fields to spread onto every axiom connection added to `ClaimAxiomLibrary`. Called once per `(consequentClaim, antecedentAxiomaticClaim)` pair surfaced during formula-inferred edge construction. Same parameter conventions as `mapClaimCitation`. Default returns `{}`.

---

## Pipeline & providers

_Since v1.1.0._

The pipeline framework runs a DAG of processing stages — some deterministic, some backed by an LLM — and reports structured per-stage failures. It is **provider-agnostic**: stages depend only on the abstract `TLlmProvider` interface, and concrete providers are shipped as optional subpath extensions. `src/lib/` carries zero third-party SDK imports, and the providers under `src/extensions/` call their APIs with plain `fetch`, so no provider needs an SDK installed.

The framework primitives, the `TLlmProvider` interface, the OpenAI provider, the failure-code constants, and the default ingestion-pipeline factories are all re-exported from the package root for single-import ergonomics. The two concrete providers additionally have dedicated subpath exports (`@proposit/proposit-core/extensions/openai`, `@proposit/proposit-core/extensions/chat-completions`) for callers that prefer to tree-shake provider machinery.

### `TLlmProvider`

```typescript
type TLlmProvider = {
    respond<T>(req: TLlmRequest<T>): Promise<TLlmResponse<T>>
}
```

The single-method abstraction every stage calls. `respond<T>` takes a structured-output request and returns the parsed output plus token usage. The framework never depends on a concrete provider — pass any `TLlmProvider` implementation (production OpenAI, the dev-only chat-completions provider, or a test mock) as the `llm` dependency to `executePipeline`.

**Usage on a thrown error.** A provider that throws after the model produced a response it was billed for (malformed or empty output, a cut-off response) should put that usage on the error as a `tokenUsage` property holding a `TLlmTokenUsage`; when one call made several billed requests, the sum of all of them. `llmStage` reads it the way it reads the `retryReason` tag and adds it to the stage's token usage; a value that is not a well-formed `TLlmTokenUsage` is ignored, and so is one on a returned response. Both bundled providers do this.

```typescript
type TLlmRequest<T> = {
    /** Free-form for forward-compat. The known set is `TLlmModel`. */
    model: string
    reasoningEffort?: TReasoningEffort
    systemPrompt: string
    userMessage: string
    outputSchema: TSchema
    tools?: readonly TToolSpec[]
    maxOutputTokens?: number
    signal?: AbortSignal
    onResponseCreated?: (responseId: string) => void // fired the moment the id is known, before respond() resolves (mid-flight)
    onTextDelta?: (text: string) => void // fired once per chunk of assistant output text as it streams, never accumulated
    _typeMarker?: T // phantom — always `undefined` at runtime
}

type TLlmResponse<T> = {
    output: T
    tokenUsage: TLlmTokenUsage // { input, output, reasoning? }
    rawResponseId?: string
}
```

`model` is a free-form `string` (not constrained to the `TLlmModel` literal union `"gpt-6-sol" | "gpt-6-luna" | "gpt-5.5" | "gpt-5.4" | "gpt-5.4-mini" | "gpt-5.4-nano"`) so callers can target any backend model — including a local model alias like `"local-coder"` — without a core change. `onResponseCreated` (since v1.10.0) is an optional callback a provider may invoke **mid-flight**, as soon as the upstream response id is known and before `respond()` resolves; the OpenAI provider fires it in either streaming mode (the default foreground stream, and background-stream mode) from the first `response.created` SSE event so a caller can persist the id before a possible crash. A call with function tools makes one request per round and returns the last round's id, so the provider leaves the callback uncalled there and the id arrives at completion. It is invoked at most once per call; synchronous providers leave it uncalled and surface the id only via `TLlmResponse.rawResponseId` at completion. `onTextDelta` (since 6.0.0) is invoked once per chunk of assistant output text as it arrives, before `respond()` resolves. Chunks are passed as received and never accumulated; for a structured-output request they are pieces of the JSON envelope, not readable prose. The OpenAI provider invokes it in either streaming mode; the poll-only background path, the synchronous path and the chat-completions provider never do. A pipeline stage sets it itself and republishes each chunk as `stage:llm-text-delta`, so a pipeline caller listens to `onEvent` instead. `TReasoningEffort` is `"none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max"`. Not every model takes every value: `minimal` is a GPT-5 setting that GPT-6 rejects, and `none`, `xhigh` and `max` are GPT-6 settings. The OpenAI provider and `submitBackgroundResponse` send `low` in place of `minimal` to any `gpt-6*` model, so a configured `minimal` never fails a run. `_typeMarker` is a phantom field with no runtime presence; it exists solely so the type system can carry the structured-output type `T` from `outputSchema` into `TLlmResponse<T>`. Providers and mocks ignore it.

`TToolSpec` is a discriminated union over `kind`:

| `kind`        | Shape                                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `web_search`  | `{ kind: "web_search" }`                                                                                                                       |
| `file_search` | `{ kind: "file_search"; vectorStoreId: string }`                                                                                               |
| `mcp`         | `{ kind: "mcp"; serverUrl: string; toolName? }`                                                                                                |
| `function`    | `{ kind: "function"; name; description; parameters: TSchema; handler: (args) => … }` — local function tool driven by the provider's agent loop |

No ingestion stage uses tools today; the surface is provided for callers composing custom pipelines.

---

### `executePipeline(pipeline, input, deps)` → `Promise<TPipelineResult<TOutput>>`

Orchestrates a `TPipeline`'s stage DAG and returns the assembled result. `deps` is `TExecutePipelineDeps`:

- `llm: TLlmProvider` — required; the provider every `llmStage` calls.
- `generateId?: () => string` — ID generator threaded into `ctx.generateId` (defaults to `globalThis.crypto.randomUUID`).
- `signal?: AbortSignal` — mid-flight cancellation. Aborted stages surface as `skipped`, not `failed`, so callers can distinguish cancellation from a genuine error.
- `onEvent?: (event: TPipelineEvent) => void` — observability hook (see `TPipelineEvent` below).
- `concurrencyLimit?: number` — max stages run in parallel. Default `4`.

The executor validates `input` against `pipeline.inputSchema` and the DAG (cycle / self-dep / unknown-dep / duplicate-id checks) up front. DAG-misconfiguration and input-schema rejection throw `PipelineConfigurationError`; everything else is reported as a `TProcessingFailure` rather than thrown. Each stage output is validated against its `outputSchema`; a schema-invalid output retries per the retry policy, then becomes a `failed` outcome with code `OUTPUT_SCHEMA_INVALID`. Failure propagation is required-vs-optional aware: a `failed`/`skipped` upstream marks required dependents as `skipped`, while `optional(id)`-wrapped dependents still run (with `ctx.get(id)` returning `undefined`). `pipeline.finalize` has its own `dependsOn`; when any required dep is `skipped` or `failed`, finalize is bypassed and the result carries `output: null`.

`PipelineConfigurationError.code` is one of `DAG_CYCLE`, `SELF_DEP`, `UNKNOWN_DEP`, `UNKNOWN_STAGE` (thrown by `executeStage` — see below), `DUPLICATE_STAGE_ID`, `GET_OUTSIDE_DEPS`, or `STATUS_OUTSIDE_DEPS`.

### `executeStage(pipeline, stageId, upstream, input, deps)` → `Promise<TExecuteStageResult>` (since v1.11.0)

Runs **one** stage of `pipeline` against a caller-supplied map of its upstream stages' records, without re-running the whole DAG. Built for a durable orchestrator that runs each stage in a separate process/invocation and persists typed stage outputs between stages: to run stage N, hand it stage N's upstream `{ outcome, output? }` records and `executeStage` reproduces the monolithic run's `ctx.get` / `ctx.stageStatus` semantics exactly. `deps` is `TExecuteStageDeps` — the same as `TExecutePipelineDeps` minus `concurrencyLimit` (one stage runs at a time).

- `upstream: Readonly<Record<string, TStageOutcomeRecord>>` — the upstream records keyed by stage id. Each is `{ outcome, output? }` (see `TStageOutcomeRecord`). The caller may pass a **superset**; `executeStage` uses the stage's own `dependsOn` to pick the relevant ones, and defensively drops `output` for any record whose `outcome !== "completed"` so a stale persisted output cannot leak into a skipped/failed dependency.
- `input` is validated + parsed via `Value.Parse(pipeline.inputSchema, input)` and the **parsed** value seeds `ctx.input`, identical to what `executePipeline` seeds (a stage reading `ctx.input` sees the same value it would in the monolithic run). A schema mismatch throws (caller bug).

`executeStage` emits the per-stage events only — `stage:start`, `stage:llm-request`, `stage:llm-response-created`, `stage:llm-text-delta`, `stage:llm-call`, `stage:retry`, `stage:end` — and **no `pipeline:*` bookends** (run-level events are the orchestrator's concern). It throws `PipelineConfigurationError` (`UNKNOWN_STAGE`) when `stageId` is not in `pipeline.stages`, and throws a `PipelineConfigurationError` (`GET_OUTSIDE_DEPS` / `STATUS_OUTSIDE_DEPS`) **out directly** when the stage reads a non-dependency — both are caller bugs surfaced rather than swallowed into the result's `failures`. It does **not** decide whether the stage _should_ run given its upstream outcomes: a `failed`/`skipped` required upstream just means `ctx.get` returns `undefined` for it; the "required dep failed → skip this stage" decision belongs to the caller's scheduler.

### `executeFinalize(pipeline, upstream, input, deps)` → `Promise<TExecuteFinalizeResult<TOutput>>` (since v1.11.0)

Runs `pipeline.finalize` against the caller-supplied upstream records — the symmetric counterpart to `executeStage` for the multi-parent finalize step. `input` is parsed via `Value.Parse(pipeline.inputSchema, input)` (same parity guarantee as `executeStage`); the finalize `ctx` is built with `pipeline.finalize.dependsOn` as its allowed-dep set; the required-finalize-dep gate and the `FINALIZE_UNCAUGHT_ERROR` capture match `executePipeline`'s finalize exactly (`output` stays `null` when any required finalize dep is not `completed`, or when finalize itself throws). `executeFinalize` emits **no events** (finalize is not a stage — it has no `stage:*` lifecycle — and there are no `pipeline:*` bookends). It is `async` purely for signature symmetry with `executeStage`; `TPipelineFinalize.run` stays **synchronous** and the wrapper resolves its result. A `ctx.get`-on-non-dep error raised inside finalize is captured as a `FINALIZE_UNCAUGHT_ERROR` failure (output `null`), mirroring `executePipeline` — the throw-out disposition is specific to `executeStage`'s single-stage path.

**Serialize/rehydrate contract.** A stage's serialized form is `{ outcome, output? }` (`TStageOutcomeRecord`) where `output` is the value the stage's `outputSchema` accepts and is **JSON round-trippable**; `output` is present iff `outcome === "completed"`. Rehydration reads the persisted record back into a `TStageOutcomeRecord` and passes it in `upstream`. The pipeline's finalize output is likewise JSON round-trippable (it is persisted + parsed downstream). Because the unit carries the **outcome** alongside the output, a `skipped`/`failed` upstream (no output) is distinguishable from a `completed`-with-`undefined`-output upstream, so both `ctx.get` (output for `completed` only) and `ctx.stageStatus` reproduce monolithic-run semantics across invocations.

### `launchStage(pipeline, stageId, upstream, input, deps, attempt?)` → `Promise<TLaunchStageResult>` (since v1.11.0)

The **launch** half of the launch/complete split for an **LLM-background stage** — for a durable orchestrator that cannot block a single step for an LLM call's full duration. `launchStage` rehydrates `ctx` from `upstream` + the parsed `input`, builds the stage's request from its prompt, and **submits the background response via `deps.submitBackgroundResponse`, returning `{ responseId, status }` WITHOUT awaiting completion** (the caller persists `responseId`, builds a durable hook keyed on it, and suspends; later, after the response completes, it calls `completeStage`).

- `deps.submitBackgroundResponse` is **required** here (a structurally-typed dep — see `TExecuteStageDeps`); `launchStage` throws `PipelineConfigurationError` if it is absent.
- `stageId` must name an **LLM stage** (built by `llmStage`); a deterministic / non-LLM stage throws (it carries no LLM config). Run deterministic stages via `executeStage`.
- Emits `stage:start`, `stage:llm-request`, and `stage:llm-response-created` (from the submit's returned id) — **NO `stage:llm-call` / `stage:end`** (the completion side emits those, in a later invocation).
- `attempt` (default 1) lets a re-launch rebuild the retry-suffixed user message for attempt 2+. (The exact prior-attempt validation error does not cross the durable suspend, so the re-launch suffix carries a generic prior-error note; the suffix wrapper text matches the in-process loop's phrasing.)

### `completeStage(pipeline, stageId, retrieved, deps, attempt?, context?)` → `Promise<TExecuteStageResult>` (since v1.11.0)

The **complete** half: given the **retrieved** background response (from the OpenAI extension's `retrieveResponse`), validate it into a `TExecuteStageResult`. `retrieved.output` is **RAW assistant text**, so `completeStage` parses it against the stage's `outputSchema` first (a parse throw is a retryable `schema_validation` failure), then `Value.Check`s the parsed object. A non-`completed` status is classified per the table below. Emits `stage:llm-call` + `stage:end` (**NO `stage:start`** — that fired in the launch invocation). `tokenUsage` comes from `retrieved.tokenUsage` (the per-`ctx` token side-channel cannot bridge the two invocations): a copy holding `input`, `output` and `reasoning` when present, or no usage at all when it is missing or malformed (the `stage:llm-call` event then reports `{ input: 0, output: 0 }`). `stageId` must name an LLM stage.

`context` (since v5.2.0) is `{ upstream, input }` — the same records and input the launch was given. With it, a stage's content check (`llmStage`'s `checkOutput`) runs here exactly as it does in-process; a refused output is `failed` with `retryReason: "schema_validation"` and the check's own `code` and `message`. Without it only the schema is checked, so a stage with a content check accepts what the in-process loop would have asked again for.

On a **retryable** failure the result carries `retryReason` (a reason code, not a boolean); a **fail-fast** failure carries none. The durable orchestrator's re-launch predicate is therefore just `retryReason != null && retryCount < maxAttempts` — core already did the `retryOn` filtering.

**`completeStage` status/reason → outcome + `retryReason`:**

| `retrieved.status`                    | `incompleteReason`  | `outcome`     | `retryReason`                 |
| ------------------------------------- | ------------------- | ------------- | ----------------------------- |
| `completed` + parses + schema-valid   | —                   | `completed`   | —                             |
| `completed` + parse throws (bad JSON) | —                   | `failed`      | `schema_validation`           |
| `completed` + schema-invalid          | —                   | `failed`      | `schema_validation`           |
| `incomplete`                          | `max_output_tokens` | `failed`      | `transient`                   |
| `incomplete`                          | `content_filter`    | `failed`      | **none (fail-fast)**          |
| `incomplete`                          | other / unspecified | `failed`      | `transient`                   |
| `failed`                              | —                   | `failed`      | **none (fail-fast)**          |
| `cancelled`                           | —                   | **`skipped`** | none (no `ProcessingFailure`) |

This mapping is a deliberate `lib/`-side **mirror** of the OpenAI provider's classification (`src/lib/pipelines/` may not import the extension's classifier — the zero-SDK-import boundary); a contract test pins the mirror to the provider so it cannot drift silently. A `cancelled` response settles as `skipped` (not `failed`, no `ProcessingFailure`) so the consumer can distinguish a cancel from an error.

**Launch/complete event-split is a cross-invocation contract.** The per-stage events are NOT a balanced start/end pair within one invocation: `launchStage` emits `stage:start` + `stage:llm-request` + `stage:llm-response-created` (no end), and `completeStage` emits `stage:llm-call` + `stage:end` (no start). An `onEvent` consumer must NOT assume a start↔end pairing per invocation — the pair spans the launch + complete calls.

### `isLlmStage(stage)` → `boolean` (since v1.11.1)

The routing predicate for an out-of-process orchestrator driving a pipeline stage-by-stage. Returns `true` iff `stage` is an **LLM-background stage** — one built by `llmStage` that carries the resolved LLM config and is therefore driven by `launchStage` / `completeStage`; `false` for deterministic and sub-pipeline stages (drive those with `executeStage`). It **mirrors exactly** the guard `launchStage` / `completeStage` apply internally, so a consumer can route each stage to the right driver up front — `deterministic: !isLlmStage(stage)` — instead of maintaining a hand-written stage-id allowlist that drifts from the pipeline, or catching the thrown `PipelineConfigurationError` as control flow.

The predicate keys on the **carrier of the returned stage**, not on whether a stage ever touches an LLM internally. A factory that builds an inner `llmStage` and invokes its `run` but returns a plain `{ id, dependsOn, outputSchema, run }` literal (the default `conclusion-selection` stage) carries no config, so `isLlmStage` returns `false` for it — agreeing with `launchStage`, which rejects it and requires `executeStage`.

`llmStage` takes an optional `checkOutput(output, ctx)` (since v5.2.0), run once an output matches the schema. Returning `{ code, message }` (`TLlmOutputCheckFailure`) refuses the output: it is retried exactly like a schema mismatch — under the stage's retry policy, so only when `schema_validation` is in `retryOn` — and when the attempts run out the stage fails with that code and message, so the message should be one a reader can be shown.

> The seam that backs the in-process `llmStage` loop and the launch/complete split (the prompt-build + parse/validate functions, and the internal config carrier on `llmStage`'s returned stage) is **package-internal**. `llmStage`'s public return type stays `TStage<TOutput>` — it does NOT widen.

---

### Framework types

| Type                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TPipeline<TInput, TOutput>`      | `{ id, version, inputSchema, outputSchema, stages, finalize }`. The unit `executePipeline` runs.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TStage<TOutput>`                 | `{ id, dependsOn, outputSchema, run(ctx) }`. A single DAG node. Build via `deterministicStage` / `llmStage` / `subPipelineStage`.                                                                                                                                                                                                                                                                                                                                                                                      |
| `TStageContext`                   | Passed to each stage's `run`: `input`, `get<T>(stageId)`, `stageStatus(stageId)`, `llm`, `generateId`, `signal`, `emit(event)`, `addFailure(f)`.                                                                                                                                                                                                                                                                                                                                                                       |
| `TProcessingFailure`              | `{ stage, code, message, severity: "warning" \| "error", context? }`. The structured failure record. `code` is a bare `string` — match it against the exported failure-code constants.                                                                                                                                                                                                                                                                                                                                 |
| `TPipelineResult<TOutput>`        | `{ output: TOutput \| null, failures, stageOutcomes, tokenUsage? }`. `output` is `null` when finalize was bypassed. `tokenUsage` sums every stage's usage, including stages that failed or were cancelled after starting, and every attempt whose output was rejected.                                                                                                                                                                                                                                                 |
| `TPipelineEvent`                  | Discriminated union over `kind`: `pipeline:start` / `pipeline:end` / `stage:start` / `stage:end` / `stage:retry` / `stage:llm-request` / `stage:llm-response-created` / `stage:llm-text-delta` / `stage:llm-call`.                                                                                                                                                                                                                                                                                                     |
| `TDepSpec` / `TOptionalDep`       | A dependency is a bare stage-id `string` or an `optional(id)` wrapper. `optional(id)`, `isOptionalDep`, `depId` are exported helpers.                                                                                                                                                                                                                                                                                                                                                                                  |
| `TRetryPolicy` / `TRetryReason`   | Retry configuration; `TRetryReason` is `"schema_validation" \| "transient" \| "rate_limit" \| "quota_exhausted"`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TStageOutcomeRecord`             | The rehydration unit for one upstream stage: `{ outcome: TStageStatus, output? }`. `output` is present iff `outcome === "completed"` and is JSON round-trippable. Consumed by `executeStage` / `executeFinalize` / `launchStage`.                                                                                                                                                                                                                                                                                      |
| `TExecuteStageDeps`               | `{ llm, generateId?, signal?, onEvent?, submitBackgroundResponse? }`. The `deps` for `executeStage` / `executeFinalize` / `launchStage` / `completeStage`. `submitBackgroundResponse?` is the **submit-only background-response capability** (required by `launchStage`, ignored by the others), referenced by **function type only** so `src/lib/` takes no OpenAI-extension import; the consumer supplies the concrete `extensions/openai`#`submitBackgroundResponse`.                                               |
| `TExecuteStageResult`             | `{ outcome: TStageStatus, output?, failures, tokenUsage?, retryReason? }`. The result of `executeStage` and `completeStage`. `output` is present only when `outcome === "completed"`. `tokenUsage` is the sum over every attempt the provider reported usage for, whatever the outcome (rejected attempts and failed stages included); it is absent when no attempt did. `retryReason` (a `TRetryReason` code) is set only by `completeStage` on a RETRYABLE failure — run-to-completion `executeStage` never sets it. |
| `TExecuteFinalizeResult<TOutput>` | `{ output: TOutput \| null, failures }`. The result of `executeFinalize`; `output` is `null` when a required finalize dep was not completed or finalize threw.                                                                                                                                                                                                                                                                                                                                                         |
| `TLlmOutputCheckFailure`          | `{ code: string, message: string }`. What an `llmStage` `checkOutput` returns to refuse an output that matched the schema; see `checkOutput` below.                                                                                                                                                                                                                                                                                                                                                                    |
| `TLaunchStageResult`              | `{ responseId: string, status: TResponseStatus }`. The result of `launchStage` — the submitted background response's id + submit-time status (may already be terminal on a cached/small submit).                                                                                                                                                                                                                                                                                                                       |
| `TResponseStatus`                 | `"queued" \| "in_progress" \| "completed" \| "failed" \| "incomplete" \| "cancelled"`. The framework-side mirror of the provider's response-status union (structurally identical to the OpenAI extension's `TResponseStatus`).                                                                                                                                                                                                                                                                                         |
| `TRetrievedResponse`              | The framework-side structural shape `completeStage` consumes: `{ status, output?, tokenUsage?, rawResponseId, incompleteReason?, errorMessage? }`. `output` is the **raw assistant text**. The OpenAI extension's `retrieveResponse` returns a structurally-compatible object.                                                                                                                                                                                                                                         |

The `stage:llm-request` event (since v1.8.0) fires from `llmStage` **before** each LLM-call attempt resolves — emitted inside the retry loop after the attempt counter increments and the request is built, immediately before the provider call. It carries `{ stageId, attempt, prompts: { system, user }, at }`, where `prompts.user` is the message as-sent on this attempt (including any retry-suffix appended after a prior schema-validation failure). It lets a consumer surface a stage's Input the instant the call starts, without waiting for the post-call `stage:llm-call`. A retried attempt fires a second `stage:llm-request` with the incremented `attempt`; deterministic stages emit none. Per-attempt ordering is `stage:start → stage:llm-request → [stage:llm-response-created] → stage:llm-text-delta* → stage:llm-call → stage:end`.

The `stage:llm-response-created` event (since v1.10.0) carries `{ stageId, attempt, responseId, at }` and fires from `llmStage` as soon as a provider surfaces a response id, always **before** `stage:llm-call` on the same attempt. **In either streaming mode, for a call that makes a single request (no function tools), the event fires _mid-flight_ — while the LLM call is still streaming, before it resolves** — driven by the provider's `onResponseCreated` callback (wired from the first `response.created` SSE event; see the OpenAI provider below). In background+stream mode this is the load-bearing recovery guarantee: a consumer persists the id _before_ a possible crash, so a call interrupted mid-generation can be re-fetched from the upstream's stored copy (`retrieveResponse`) rather than blindly re-run (which would double-spend). A foreground stream learns its id just as early, but its response is not guaranteed to keep generating once the caller disconnects. In synchronous / poll modes, and for a function-tool loop, the provider does not invoke the mid-flight callback, so the id surfaces only at completion (still on the same attempt, just before `stage:llm-call`) — a strictly weaker guarantee: a sync call crashing mid-generation loses its id and must re-run. The event fires on every attempt whose id is learned — including schema-validation retries — with the id belonging to that specific attempt, at most once per attempt.

The `stage:llm-text-delta` event (since 6.0.0) carries `{ stageId, attempt, delta, at }` and fires from `llmStage` once per chunk of assistant output text, while the call is still streaming, in the order the provider delivered them — after `stage:llm-request` and before `stage:llm-call` on the same attempt. `delta` is one chunk, never accumulated; joined in order, an attempt's chunks are the raw text the model wrote, which for a structured-output stage is JSON, not prose. A stage with function tools makes one request per round within an attempt, and every round's text streams, so text the model wrote before calling a tool precedes the final answer under the same `attempt`. **A retried attempt streams its text again from the beginning**, so a consumer accumulating text must start over whenever `attempt` changes. Once the caller's signal aborts, no further delta is emitted. It fires only where the provider holds a live stream: the OpenAI provider's default foreground stream and background-stream mode. The poll-only background path, the synchronous path, the chat-completions provider and `launchStage` (which never holds the stream) emit none. Inside a `subPipelineStage`, its `stageId` is prefixed like every other per-stage event.

The `stage:llm-call` event (since v1.2.0) fires after every LLM-call attempt, carrying the actual `prompts` sent (including the retry-suffix appended on attempt 2+), the raw `output`, the call's `tokenUsage`, an optional `validationError` set whenever the output failed `outputSchema` validation, and (since v1.10.0) an optional `rawResponseId` when the provider surfaces one. Its presence is the validation-fail signal; the payload shape is otherwise identical on success and failure. Deterministic stages and the thrown-error branch do not emit it. Every attempt's usage also counts toward the stage's `stage:end` `tokenUsage`, whether its output was accepted or rejected, and so does the `tokenUsage` a thrown provider error carries, though that attempt emits no `stage:llm-call`. `stage:end` carries the total for every outcome reached after the stage started (`completed`, `failed`, or `skipped` by a cancellation), whenever some attempt reported usage.

### `DEFAULT_RETRY_POLICY`

```typescript
const DEFAULT_RETRY_POLICY: TRetryPolicy = {
    maxAttempts: 2,
    backoffMs: 500,
    retryOn: ["schema_validation", "transient"],
    maxAppendedErrorBytes: 2048,
}
```

The policy `llmStage` applies unless overridden. Note that `rate_limit` and `quota_exhausted` are **not** in the default `retryOn` — both fail fast on attempt 1. (A retryable transient and a schema-validation failure each get one retry.)

### Failure-code constants

Exported from the SDK-free `src/lib/pipelines/failure-codes.ts` (and re-exported from the package root) so a consumer's AI-budget breaker can match an imported value rather than a message substring. `TProcessingFailure.code` is a bare `string`; these are the stable wire-format values it takes for LLM-stage failures.

| Constant                  | Meaning                                                                                                                  | Retryable?                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| `OUTPUT_SCHEMA_INVALID`   | Stage output failed local TypeBox `outputSchema` validation.                                                             | Yes (one retry by default)    |
| `LLM_TRANSIENT_ERROR`     | Transient provider failure (5xx, network).                                                                               | Yes (by default)              |
| `LLM_RATE_LIMITED`        | Transient provider throttling (HTTP 429, non-quota).                                                                     | No (not in default `retryOn`) |
| `LLM_QUOTA_EXHAUSTED`     | Persistent provider budget exhaustion (OpenAI `insufficient_quota` 429). The signal a global AI-budget breaker trips on. | No (fail-fast)                |
| `LLM_NON_RETRYABLE_ERROR` | Unrecoverable provider failure (e.g. 400/401/403).                                                                       | No                            |
| `LLM_UNKNOWN_ERROR`       | Retry loop exited without captured error context (defensive).                                                            | —                             |

---

### `@proposit/proposit-core/extensions/openai`

The **production default** provider. Calls the OpenAI Responses API over raw `fetch`, so the `openai` SDK is not needed, with an inlined TypeBox → strict-mode JSON Schema converter and a function-tool agent loop.

#### `createOpenAiResponsesProvider(options)` → `TLlmProvider`

```typescript
type TCreateOpenAiResponsesProviderOptions = {
    apiKey: string
    baseUrl?: string // default https://api.openai.com/v1/responses
    fetch?: TOpenAiFetch // defaults to globalThis.fetch; inject for tests / polyfills
    maxToolCallRounds?: number // function-tool agent-loop cap; default 6
    stream?: boolean // stream response over SSE; default true; no data-retention implications
    backgroundMode?: boolean // submit-then-poll; requires store:true (NOT ZDR-compatible); no-tools V1 only; default false
    backgroundStreamMode?: boolean // background + live SSE: a single create with {background:true, stream:true, store:true}; the id arrives in the first `response.created` SSE event and is surfaced mid-flight via TLlmRequest.onResponseCreated; response keeps running server-side after a connection drop and is resumable to completion via reconnectStream; no-tools V1 only; default false; takes priority over backgroundMode when both are set
    backgroundPollIntervalMs?: number // poll interval (ms) when backgroundMode is true; default 2000
}
```

Throws at construction if no `fetch` is available and none is injected. The provider routes HTTP 429s with a structured `insufficient_quota` body to `QuotaExhaustedLlmError` (`retryReason: "quota_exhausted"`, code `LLM_QUOTA_EXHAUSTED`); every other or unparseable 429 stays `RateLimitLlmError` (the safe default).

#### `retrieveResponse(id, options)` → `Promise<TRetrievedResponse>`

```typescript
type TResponseStatus =
    | "queued" | "in_progress" | "completed"
    | "failed" | "incomplete" | "cancelled"

type TRetrievedResponse = {
    status: TResponseStatus
    output?: string        // present when status === "completed" and a message item was returned
    tokenUsage?: TLlmTokenUsage
    rawResponseId: string  // the id that was retrieved
    incompleteReason?: string // (since v1.11.0) incomplete_details.reason, when status === "incomplete"
    errorMessage?: string     // (since v1.11.0) error.message, when status === "failed"
}

await retrieveResponse("resp_abc", { apiKey, fetch?, baseUrl?, signal? })
```

Retrieves a stored OpenAI response by id. Throws `ResponseNotFoundError` (HTTP 404) when the response has aged out of the ~10-minute retention window — callers should clear the stored id, settle the stage as failed, and surface a retry. Throws `TransientLlmError` on 5xx or network errors. A 404 surfacing inside the background poll loop also throws `ResponseNotFoundError`. The additive `incompleteReason` / `errorMessage` fields (since v1.11.0) surface `incomplete_details.reason` / `error.message` so a completion-side consumer (`completeStage`) can classify the outcome.

`retrieveResponse` is a **passive read**: it reports the current status but does **not** advance a still-generating background response — a `queued` / `in_progress` response left to passive polling can stall indefinitely (it is only driven forward by an active stream consumer). To finish a dropped response, use `reconnectStream` (below).

#### `reconnectStream(id, options)` → `Promise<TRetrievedResponse>`

```typescript
await reconnectStream("resp_abc", {
    apiKey,
    startingAfter?, // SSE cursor; default 0 (replay from the start of the stored stream)
    fetch?,
    baseUrl?,
    signal?,
})
```

Reconnects to a stored background response via `GET /responses/{id}?stream=true&starting_after=<cursor>` and **consumes the SSE stream to its terminal event**, returning the same `TRetrievedResponse` shape. This is the operation that actually drives a dropped background response to completion: resuming the stream makes the server continue generation through to a terminal status, where a passive `retrieveResponse` GET would leave it sitting in `queued` / `in_progress`. Throws `ResponseNotFoundError` on 404 (aged out); `TransientLlmError` on 5xx, network errors, or a stream that ends with no terminal event (a second drop mid-reconnect — retry by reconnecting again). Honors `signal` (an abort propagates as an `AbortError`).

#### `cancelResponse(id, options)` → `Promise<TRetrievedResponse>`

```typescript
await cancelResponse("resp_abc", { apiKey, fetch?, baseUrl?, signal? })
```

Cancels a stored, in-flight background response via `POST /responses/{id}/cancel`, returning the resulting `TRetrievedResponse` (typically `status: "cancelled"`). Use this to stop a response when a stage is abandoned (resync timeout) or an import is cancelled, so generation does not keep running — and billing — server-side after the consumer has given up on it. **Idempotent** per the Responses API: cancelling twice, or cancelling an already-terminal response, just returns the final `Response` (so callers need not guard against double-cancel). Throws `ResponseNotFoundError` on 404 (aged out); `TransientLlmError` on 5xx or network errors. Honors `signal` (an abort propagates as an `AbortError`).

#### `submitBackgroundResponse(req, options)` → `Promise<{ responseId, status }>` (since v1.11.0)

```typescript
await submitBackgroundResponse(req, { apiKey, baseUrl?, fetch?, signal? })
// → { responseId: string, status: TResponseStatus }
```

Submits a background OpenAI response (`{ background: true, store: true }`) and returns its `responseId` + submit-time `status` **without polling or streaming to completion** — the submit-only half of the existing `backgroundMode`. It is the provider capability the pipeline's `launchStage` consumes: the caller drives the response to completion later via `retrieveResponse` (typically after a durable suspend keyed on the returned `responseId`). **Terminal-on-submit fast-path:** a small/cached request can come back already terminal on the submit POST — this function still returns `{ responseId, status }` for that case (no throw, no poll; a `cancelled` submit envelope is returned, not thrown, unlike `runBackground`). **No-tools precondition:** a tool-bearing request throws `NonRetryableLlmError`. Throws `TransientLlmError` when the submit envelope carries no id, or on network errors.

The retrieval / lifecycle functions (`retrieveResponse`, `reconnectStream`, `cancelResponse`, `submitBackgroundResponse`) and `TRetrievedResponse` / `TResponseStatus` are exported from the `@proposit/proposit-core/extensions/openai` subpath.

**Error classes** (re-exported from the package root and this subpath; `instanceof`-matchable for finer-grained observability): `NonRetryableLlmError`, `QuotaExhaustedLlmError`, `RateLimitLlmError`, `ResponseNotFoundError`, `SchemaValidationLlmError`, `ToolLoopExhaustedError`, `TransientLlmError`. `ResponseNotFoundError` **extends `NonRetryableLlmError`** (carries no `retryReason` tag → fail-fast, behavior-preserving for the prior generic-404 path; `status: 404`). Every one of these classes carries an optional `tokenUsage` when the provider threw after a response it was billed for (malformed answer or function-call JSON, no answer text, an `incomplete` or `failed` envelope, an unknown function tool, too many tool rounds), or when a later round of a function-tool loop failed after earlier rounds were billed (an HTTP error status, a network failure, a stream that ended early): the usage of every billed round of that call so far. The property is absent when nothing was billed. An error that comes from the caller in a later round — an abort, an error a function-tool handler throws, or an error the `onTextDelta` callback throws — is passed on unchanged and carries none of the earlier rounds' usage, so that usage is not counted. The subpath also exports `typeboxToOpenAiSchema` (the strict-mode converter) and its `TOpenAiJsonSchema` type.

---

### `@proposit/proposit-core/extensions/chat-completions`

A second concrete `TLlmProvider` for running the LLM stack against any OpenAI-compatible `/v1/chat/completions` endpoint — a local [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server` by default (model alias `local-coder` on `http://127.0.0.1:46373/v1`), the HF router, or any other OpenAI-compatible chat backend by swapping `baseUrl` + token. Runs at zero API cost against a local server. **Dev/test only — production stays on OpenAI, which remains the default everywhere.**

Surfaced **only** at the `@proposit/proposit-core/extensions/chat-completions` subpath — never the package root — because its error classes intentionally share names with the OpenAI ones and would collide. It talks to the endpoint over **raw `fetch`** with no SDK and **no new dependency** (it is _not_ SDK-coupled). It is synchronous and structured-output-only: one POST per call, no streaming/background/poll, no function-tool loop.

#### `createChatCompletionsProvider(config?)` → `TLlmProvider`

```typescript
type TChatCompletionsProviderConfig = {
    baseUrl?: string // endpoint base (incl. /v1), default http://127.0.0.1:46373/v1
    model?: string // model identifier, default local-coder
    apiKey?: string // bearer token, default a throwaway (local servers ignore it)
    requestTimeoutMs?: number // per-request timeout via AbortSignal.timeout, default 1_200_000 (20 min); 0 disables
    fetch?: TChatCompletionsFetch // injectable fetch; default globalThis.fetch
}
```

The provider POSTs to `{baseUrl}/chat/completions` with the request's system + user messages and a `response_format: { type: "json_schema", json_schema: { name, schema } }` built from the request's `outputSchema` via the lax converter (below). Behavioral notes vs. the OpenAI Responses provider: `maxOutputTokens` maps to `max_tokens` (positive only); `reasoningEffort` is ignored (no chat-completions analogue); `temperature` is fixed at `0` for deterministic structured output; `rawResponseId` is left undefined (a chat-completions response carries no durable id we surface); `signal` is honored (composed with the timeout signal via `AbortSignal.any`). A request carrying `tools` fails fast with `NonRetryableLlmError` — this provider serves the structured-output ingestion path only.

**`requestTimeoutMs` (default `1_200_000` = 20 min)** bounds a call via `AbortSignal.timeout(ms)` — local generations on a large reasoning model legitimately take minutes per structured-extraction stage. The timeout signal is composed with any caller `signal` (`AbortSignal.any`), so either one aborts the request. There is no `undici`/dispatcher machinery; set `requestTimeoutMs: 0` to disable the timeout entirely.

**Error classes** are surfaced from this subpath only and mirror the OpenAI names as **distinct classes** (the framework classifies by the `retryReason` tag, not class identity): `NonRetryableLlmError`, `RateLimitLlmError`, `QuotaExhaustedLlmError`, `SchemaValidationLlmError`, `TransientLlmError`, plus `classifyHttpError` / `classifyFetchError`. `classifyHttpError` routes HTTP-status families: 5xx → `TransientLlmError`; 429 → `QuotaExhaustedLlmError` when the body code/type is `insufficient_quota` (fail-fast) else `RateLimitLlmError`; 400 / 401 / 403 / other 4xx → `NonRetryableLlmError`; 422 → `SchemaValidationLlmError` (the model's output failed server-side schema enforcement; a re-roll may succeed). `SchemaValidationLlmError` carries an optional `tokenUsage` (the response's usage) when it rejects a response that arrived with empty or malformed content; it is absent on a 422. `classifyFetchError` maps a low-level `fetch` failure (server unreachable, connection reset, the request timeout firing) to `TransientLlmError`, so the default `retryOn: ["transient"]` retries a down/slow local server rather than failing it. The subpath also exports `typeboxToJsonSchema` (a standard-JSON-schema converter — `Type.Optional` keys are omitted from `required`, with no forced `additionalProperties: false`) and its `TChatCompletionsJsonSchema` type.

---

### Ingestion pipelines

The pipelines that turn natural-language text into a `TParsedArgumentResponse` (consumable by `ArgumentParser.build()`, above). They ship on **two dedicated subpaths** (not the package root):

- `@proposit/proposit-core/pipelines/ingestion` — the `createScholarPipeline` / `createScribePipeline` factories + their option types.
- `@proposit/proposit-core/pipelines/base` — the shared task contract + helpers: `finalizeResponseV2`, `resolveLlmStageOptions`, `basicsExtension`, the stage factories + `STAGE_IDS`, `deriveRoles`, and the per-extension canonicalization schema builders + the fallback-conclusion helper (below).

Both factories take the same `extension: TIngestionExtension` and emit the same `TParsedArgumentResponse`, so a caller can swap them without changing downstream parsing.

#### `createScholarPipeline(extension, options?)` → `TPipeline<TIngestionInput, TParsedArgumentResponse>`

The thorough pipeline: a 12-stage DAG (4 deterministic + 8 LLM) — `segmentation` → claim/citation/axiom detection → canonicalization → classification / reference-validation / variable-assignment → relation-extraction → conclusion-selection → formula-compilation → formula-validation → `finalize`. `options` is `TCreateScholarPipelineOptions` (`{ llm?: TIngestionLlmOptions }`). Its `pipelineId` is `argument-ingestion-scholar`.

#### `createScribePipeline(extension, options?)` → `TPipeline<TIngestionInput, TParsedArgumentResponse>`

The fast, low-cost pipeline: two cheap LLM calls (`extract` → `structure`) feed scholar's deterministic backend + `finalizeResponseV2`, so it emits the identical output shape with ~2 LLM calls instead of ~8. `extract` produces the canonical claim set (the same per-extension shape scholar's canonicalizer emits) and `structure` produces the relation graph + conclusion candidates + the titles for the premises they become; deterministic adapter stages republish those under the six standard stage-output slots the shared backend reads. Both stages default to `gpt-6-sol`, overridable per stage via `llm`. `options` is `TCreateScribePipelineOptions` (`{ llm?: TIngestionLlmOptions }`). Its `pipelineId` is `argument-ingestion-scribe`. Every citation claim `extract` produces backs a normal claim in `derivationBacking`: the one `extract` names for it in `sourceSupport`, or — when neither that nor any `structure` relation attaches it — the normal claim whose mention overlaps it most, else the nearest one in the same sentence, else the nearest one stated before it. Axiomatic claims are attached by the same rules, except that an axiom is never attached to a claim a citation backs (grammar rule D-3): that case is reported as a `SOURCE_ATTACHMENT_MIXED` warning. A source that none of these places is reported as a `SOURCE_ATTACHMENT_UNATTACHED` warning, a named target that is not a normal claim as `SOURCE_ATTACHMENT_INVALID_TARGET`, and a pairing whose source is not a citation or axiomatic claim as `SOURCE_ATTACHMENT_INVALID_SOURCE`. A citation's `url` is kept only when the input contains it as written (the case of the scheme and host, `http` for `https` or the reverse, and a trailing slash, aside), and is then stored as the input writes it; otherwise it becomes `""`, the citation is kept, and a `SOURCE_URL_NOT_IN_TEXT` warning is recorded with `context.miniId` and `context.url`. Citations whose urls name the same page — compared with an archive copy (`web.archive.org/web/<timestamp>/<url>`) unwrapped to its original, `http` and `https` alike, the host lowercased and without a leading `www.`, a trailing `index.html`/`index.htm` and a trailing `/` dropped, and `dx.doi.org` read as `doi.org` with the DOI percent-decoded; the fragment still counts — are merged into the first of them that is not an archive copy (else the first), which takes their mentions and backs every claim any of them backed; a `SOURCE_DUPLICATE_MERGED` warning is recorded with `context.keptMiniId` and `context.mergedMiniIds`.

#### `basicsExtension`

The default `TIngestionExtension` (the schema bundle a factory consumes). Pairs with `@proposit/proposit-core/extensions/basics` for the basic argument schemas. A `TIngestionExtension` carries `responseSchema` (the LLM's full output schema) plus per-entity extension slots (`claimSchema`, `variableSchema`, `premiseSchema`, `argumentSchema`) that the stages compose.

#### Reusable stage helpers (on `@proposit/proposit-core/pipelines/base`)

- `buildResponseSchema(extension)` / `buildClaimRecordSchema(claimSchema)` — build the **per-extension** canonicalization output schema (the canonical-claims envelope, and a single claim record with the canonicalizer fields injected into the extension's claim shape). The cheap `scribe.extract` stage uses these so its output carries the extension's claim fields; consumers building their own canonicalization-shaped stage can too.
- `selectFallbackConclusion(classifications, relations)` — the deterministic relation-graph conclusion pick (highest in-degree pure-sink normal claim, document-order tiebreak; `null` when no candidate). Used to resolve a single `conclusionMiniId` when the model names none; exported so an alternate pipeline producing conclusion candidates in one call can reproduce the identical resolution.
- `locateSourceAnchor(input, quote, hintUtf16)` / `SOURCE_ANCHOR_CONTEXT_CHARS` / `SOURCE_ANCHOR_NOTE_CODES` — see [Source anchors](#source-anchors).

#### Premise titles

Both pipelines give every premise a `title`, and both prefer one the model authored over one assembled from the premise's parts.

The authored title names the **inferential move** — what the step does in the argument — as a short noun phrase (`Residence as tacit consent`), not a restatement of the claim it concludes. It rides on structured output the pipelines already produce, so it costs no extra model call: a relation entry carries the `title` of the premise it compiles into (`relation-extraction` for the thorough pipeline, `structure` for the fast one), and the `conclusion-selection` slot carries the title for the conclusion premise.

Resolution, per premise:

- The authored title is trimmed. Empty or whitespace-only counts as **absent**, and so does a title naming a claim by its internal id (a word like `c1`), which a reader never sees.
- It is clamped to 80 characters (an over-long one is truncated with an ellipsis, never rejected — strict structured output ignores JSON-Schema `maxLength`, and discarding a completed run over a long string is the worse failure).
- Absent, the title is **composed** from the LLM-authored claim titles behind the premise: `If "<antecedent>" and "<antecedent>" then "<consequent>"` for a relation-derived premise, and the conclusion claim's own title for the conclusion premise. Composition is the floor, so a model that omits the field never fails a run.

**No two premises share a title.** A relation-derived premise whose authored title repeats an earlier premise's (case and surrounding space ignored) is composed instead, as the conclusion is when its title repeats a step's. If the composed title repeats one too, it is kept and finalize records a `PREMISE_TITLE_DUPLICATE` warning naming the premise.

**The conclusion title is used only when it describes the resolved conclusion.** The model authors one conclusion title, for `conclusionCandidates[0]`. The resolved `conclusionMiniId` is the first candidate that is a known normal claim, or `selectFallbackConclusion`'s relation-graph pick when the model names none usable — so it is not necessarily that first candidate. `finalizeResponseV2` uses the authored title only when `conclusionMiniId === conclusionCandidates[0]`, and composes otherwise. A composed conclusion title can be redundant; it is never about a different claim.

`title` is a required field on `RelationExtractionOutputSchema`'s relation entries and on both conclusion-selection schemas, so a consumer-built stage filling those slots must supply it — `""` selects composition.

#### When the model finds no argument

Once at least two canonical claims are normal (each counted once, typed by its classification when it has one, as the prompts list them), the stage that proposes the argument's structure must name at least one relation — and, in the fast pipeline's `structure` stage, at least one conclusion candidate. `checkArgumentStructure` enforces it as the `checkOutput` of scribe's `structure` stage and scholar's `relation-extraction` stage. Both prompts ask for the connections the author actually makes and forbid inventing support, so a text whose claims genuinely do not connect gets an empty answer, one retry, and then the plain failure. An empty answer is asked for again once (the default retry policy), in-process and — when `completeStage` is given `context` — out of process. If the second answer is empty too the stage fails with `NO_ARGUMENT_STRUCTURE` and the message "Couldn't work out how these claims connect to a conclusion." (`NO_ARGUMENT_STRUCTURE_FAILURE`), and the run has no output. A run that still ends without a conclusion some other way — fewer than two normal claims, or candidates that resolve to no claim — returns `argument: null` with that same sentence as `failureText`.

#### Source anchors

Both pipelines attach an optional `sourceAnchors` array to the claims in their finalized output, referring each back to the text the pipeline was given. Premises carry none: a premise has no content of its own. (Before 5.3.0, a premise compiled from a relation carried an anchor for the relation's `evidence.quote`.)

```typescript
type TIngestionSourceAnchor = {
    quote: string // the input's own text for the range
    startUtf16: number // JS string index of the first character
    endUtf16: number // JS string index one past the last
    prefix: string // up to 32 characters before the quote
    suffix: string // up to 32 characters after the quote
}
```

**`quote` is authoritative; the offsets are a convenience.** They are named `…Utf16` because they are JS string indices — UTF-16 code units, not Unicode code points — so a consumer counting code points must convert. A consumer that stores its own normalized copy of the document should re-locate the quote there rather than reusing these numbers, and use `prefix`/`suffix` to pick the right occurrence when a quote repeats.

`input.slice(startUtf16, endUtf16) === quote` holds for every emitted anchor: offsets are produced by locating the quote in the input, never copied from the model. A quote that cannot be located yields **no anchor** rather than one at an unverified offset, and an entity with no resolvable anchor **omits the key entirely** rather than carrying an empty array.

Each claim carries one anchor per mention that resolved to it, in `mentionIds` order and deduped by range.

`prefix` and `suffix` are always well-formed UTF-16. The window is measured in code units, so a non-BMP character straddling its boundary would otherwise strand a lone surrogate — which Postgres rejects on insert into `json`/`jsonb` and a `TextEncoder` round-trip silently rewrites to U+FFFD, breaking the re-locate path the context exists to serve. The window shrinks by one code unit instead, so an emoji on the boundary is dropped whole rather than halved.

##### `locateSourceAnchor(input, quote, hintUtf16)` → `TSourceAnchorMatch | undefined`

The locator behind the above, exported for consumers doing the same job over their own stored text. It returns `{ anchor: TIngestionSourceAnchor; occurrences: number; approximate?: TApproximateAnchorRule }`, where `occurrences` is how many candidate ranges the hint chose between — greater than one means the quote is not unique in the input and the result is a tie-break rather than a certainty — and `approximate` is set only when the quote was not in the input as written.

Empty and whitespace-only quotes return `undefined`; the quote is trimmed before matching. The ladder is exact match, then a whitespace-insensitive retry where any run of whitespace matches any other (a model that flattens a line break to a space still resolves), then both again with the quote's first character re-cased. Last comes a conservative approximate match over words, with Unicode composition (NFC), quote marks, dashes, ellipses, case and each word's edge punctuation folded, whose rule `approximate` names. Words break at whitespace and at em and en dashes ("ended—and" is "ended and"), and a dash standing alone is no word:

- `"normalized"` / `"reworded"` — the passage with the fewest changed words (none, or some). Accepted only when the quote has at least five words, at most one word in eight changed and three in all, and no separate passage matches as well; two equally good passages give `undefined`.
- `"joined"` — only when no passage qualifies: the quote's longest run of words found word for word in the input, when it is at least eight words, at least half the quote, and found in exactly one place. The anchor covers that run alone. A run the input repeats, or two different runs of that length, give `undefined`; a shorter run is too likely to be a stock phrase ("one of the most important") to say where the quote came from.

An approximate match therefore always has `occurrences: 1`: where passages tie there is no match to report.

On any hit other than an exact one the returned `quote` is the input's text for the matched range, never the model's wording, which is what preserves the slice invariant.

`hintUtf16` chooses among repeated occurrences — the occurrence whose start is nearest wins — and never affects _whether_ a quote matches, so a wrong hint degrades to a different occurrence of the same text rather than to a wrong span. `SOURCE_ANCHOR_CONTEXT_CHARS` (32) is the amount of surrounding input carried on each side, clamped at both ends of the input.

##### Resolution notes

Finalize reports each resolution it could not make cleanly, each claim it never tried to resolve, and each mention no claim references, through `ctx.addFailure`, so they arrive on `PipelineResult.failures`. All are `severity: "warning"` and none stops assembly; the codes are exported as `SOURCE_ANCHOR_NOTE_CODES`. None is emitted when finalize ends on one of its failure paths (no canonical claims, or no conclusion); they are reported only for an argument it assembles.

| Code                              | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SOURCE_ANCHOR_UNRESOLVED`        | The quote was not found in the input. No anchor was emitted. `context` carries the quote plus the `mentionId` it came from.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SOURCE_ANCHOR_AMBIGUOUS`         | The quote occurs more than once. When it is in the input as written, the occurrence nearest the reported position was used and `context` adds `occurrences` and the chosen `startUtf16`. When it is only approximately there and several passages match it equally, no anchor was emitted and `context` adds `occurrences` (the number of passages) with no `startUtf16`.                                                                                                                                                                                                                                            |
| `SOURCE_ANCHOR_APPROXIMATE`       | The quote is not in the input as written; it was anchored to the nearest passage. `context` adds `rule` (`normalized`, `reworded` or `joined`), the `anchoredQuote` actually stored, and its `startUtf16`.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `SOURCE_ANCHOR_INPUT_UNAVAILABLE` | The pipeline input carried no `text`, so no quote was looked up at all. Emitted **once**, in place of the per-quote notes, and it carries no quote — the cause is the input shape, not the model.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `SOURCE_ANCHOR_NOT_ATTEMPTED`     | A claim none of whose `mentionIds` names a mention the mention stage produced, so it was never looked up. One per such claim; `context` is `{ claimMiniId }`. Emitted only when the mention stage ran and the input carried text — a pipeline with no mention stage, or an input with no text, gets no note of this kind. A claim whose `mentionIds` is empty is also reported, earlier, as `CLAIM_MENTION_LIST_EMPTY` by claim-reference validation; only this code covers ids that name no produced mention.                                                                                                       |
| `SOURCE_ANCHOR_MENTION_UNCLAIMED` | A mention the mention stage produced that no claim's `mentionIds` names. Every such mention should belong to some claim, so this is a model output that broke that rule: the passage is linked to no claim. One per mention id; `context` is `{ mentionId, quote }`. Emitted whether or not the quote resolved (a failed resolution is also reported, as `SOURCE_ANCHOR_UNRESOLVED`), and only when the mention stage ran and the input carried text. One mistyped id can produce this and `SOURCE_ANCHOR_NOT_ATTEMPTED` together: the claim names an id no mention has, and the mention it meant goes unreferenced. |

A mention id the mention stage emitted more than once is resolved from its first copy only, and later copies are ignored, so each id gets at most one `SOURCE_ANCHOR_UNRESOLVED`, `SOURCE_ANCHOR_AMBIGUOUS` or `SOURCE_ANCHOR_APPROXIMATE` note and at most one anchor. The first copy wins even when it fails to resolve and a later one would have. `SOURCE_ANCHOR_MENTION_UNCLAIMED`, when it applies, quotes the first copy too. No note reports the repeat itself.

Watching the unresolved rate is how a consumer detects a model that has started paraphrasing instead of quoting, which would otherwise take anchor coverage toward zero in silence.

**Reported offsets are located, not trusted — on both halves of the hint.** A mention's position in the input is `segment start + mention offset within the segment`, and finalize derives _both_ terms by finding verbatim text rather than reading the model's numbers. The prompts require segment and mention text be copied verbatim, and the reported numbers are measurably wrong: segment starts run short by one on several segments of the recorded corpus, and a mention offset within its segment is off by as much as 14 where the model miscounts past a markdown link. That error is invisible until a quote repeats, at which point it selects the wrong occurrence.

The model's number is kept as a tie-breaker only: among the verbatim matches, the one nearest the reported position wins. Segments are scanned left to right behind a cursor so a segment whose text repeats earlier does not collapse onto the earlier copy, and the cursor advances past a segment that could not be found so the _next_ segment's scan cannot reach back into it. Either term falls back to its reported number only when its text cannot be located at all.

Assembling the anchors makes **no** LLM call: it reads stage outputs the pipelines already produce.

`finalizeResponseV2` reads the pipeline input only for this. Any input shape that does not carry a `text: string` yields no anchors rather than an error, so a consumer pipeline with a different `inputSchema` can reuse the assembler unchanged; it emits one `SOURCE_ANCHOR_INPUT_UNAVAILABLE` note in place of per-quote notes, so the report names the input rather than blaming the model.

#### LLM-options seam — `TIngestionLlmOptions` / `TLlmStageOptionsOverride`

Both factories accept an `llm?: TIngestionLlmOptions` knob that threads per-stage LLM overrides through every LLM stage without forking the stages:

```typescript
type TIngestionLlmOptions = {
    defaults?: TLlmStageOptionsOverride // applies to every LLM stage
    overrides?: Record<string, TLlmStageOptionsOverride> // keyed by stage id
}

type TLlmStageOptionsOverride = {
    maxOutputTokens?: number
    reasoningEffort?: TReasoningEffort // OpenAI-specific; ignored by the chat-completions provider
    model?: string
    retry?: Partial<TRetryPolicy> // since v1.8.0
}
```

The merge order is **stage-override > pipeline-default > the stage's built-in default**. The `retry?` knob overrides a stage's framework retry policy; it is carried straight through to `llmStage`, which shallow-merges it over `DEFAULT_RETRY_POLICY` (the seam itself does not merge — last-writer-wins on the whole `retry` object, like the scalar knobs). Its primary use is a "no-auto-retry" toggle that drops `"transient"` from `retryOn`; note that doing so disables the retry for **all** transient causes — network timeouts, 5xx, AND `incomplete/max_output_tokens` truncation — not timeouts alone. The `model?` knob is the load-bearing seam for retargeting a whole pipeline at a different backend in one line — e.g. pointing scholar at a local model for cost-free local development:

```typescript
import { createScholarPipeline } from "@proposit/proposit-core/pipelines/ingestion"
import { basicsExtension } from "@proposit/proposit-core/pipelines/base"
import { createChatCompletionsProvider } from "@proposit/proposit-core/extensions/chat-completions"

const pipeline = createScholarPipeline(basicsExtension, {
    llm: { defaults: { model: "local-coder" } },
})
// then run with a local provider as the `llm` dependency:
// await executePipeline(pipeline, { text }, { llm: createChatCompletionsProvider() })
```

Every scholar and scribe stage defaults to `gpt-6-sol` when no override is supplied (since v5.2.0), and keeps its own reasoning effort: `relation-extraction` `high`, `claim-canonicalization` and `conclusion-selection` `medium`, and the rest — scribe's two stages included — the model's default.

---

## Citation dates

A reference date in the IEEE citation extension (`@proposit/proposit-core/extensions/citations/ieee`) is one of two kinds.

- **A calendar date**: a day, month or year as written, with no time of day or zone. Every reference date except an access date is one, including each type's `year`.
- **An instant**: the six `accessedDate` fields (Website, OnlineDocument, Blog, SocialMedia, Video, Podcast) stay `EncodableDate`, a JavaScript `Date`, and render by their UTC day.

### `CalendarDate` and `calendarDateType(options?)`

`CalendarDate` is the TypeBox schema of a calendar date, exported from the package root: an ISO 8601 string at one of three precisions, `"1787"`, `"1787-11"` or `"1787-11-22"`. Its static type is `string`. It needs no codec: it encodes, decodes, hashes and round-trips through JSON as itself.

The whole check is a refinement: the shape, a month of 01-12, and a day that exists in that month and year, leap years included. The relaxed IEEE schemas, which strip `pattern`, therefore still refuse `"87"`, `"1787-13"` or an ISO timestamp.

`calendarDateType(options)` builds the same schema with extra schema options, such as a `description`.

### `parseCalendarDate(value)` → `TCalendarDateParts`

Reads a calendar date into `{ year, month?, day?, precision }` (`TCalendarDateParts`), where `precision` is a `TCalendarDatePrecision`: `"year" | "month" | "day"`. Throws a `TypeError` naming the value if it is not a calendar date.

### `calendarDateFromInstant(value, precision?, timeZone?)` → `string`

The calendar date of an instant: `value` is a `Date`, or the ISO string `JSON.stringify` writes one as, which names its zone (`Z` or an offset). It is read in `timeZone`, default `"UTC"`, and cut to `precision`, default `"day"`.

- **Already converted.** A string that is already a calendar date comes back unchanged, cut to `precision` only when it is longer: `"1787-11"` stays `"1787-11"` even at `"day"`. A conversion can therefore run over a partly converted store, or twice, without inventing a month or day.

- **Converting stored instants.** Dates stored as 5.4.2 advised, midnight UTC of the day meant, convert with the default zone.
- **Data from before 5.4.2.** Data stored at local midnight converts with the zone it was written in. The UTC rule would give the previous day east of UTC.
- **Errors.** It throws a `RangeError` for a year outside 0000-9999 or an unknown zone, and a `TypeError` for something that is not an instant, including a date-time string that names no zone (`"1787-11-22T00:00:00"`), which would otherwise be read in the process's own zone.

### Fields

| Kind                      | Fields                                                                                                                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calendar date             | `date` on Standard, Patent, NewspaperArticle, ConferencePaper, ConferenceProceedings, Blog, Presentation, Interview, PersonalCommunication, Email, CourtCase and GovernmentPublication; SocialMedia `postDate`; Video `releaseDate` (optional); Law `dateEnacted` |
| Optional calendar date    | `year` on Book, BookChapter, Handbook, TechnicalReport, Thesis, Dictionary, Encyclopedia, JournalArticle, MagazineArticle, Dataset, Software, Preprint, Course, Datasheet and ProductManual                                                                       |
| Instant (`EncodableDate`) | `accessedDate` on Website, OnlineDocument, Blog, SocialMedia (optional), Video and Podcast                                                                                                                                                                        |

### Rendering

`formatCitationParts` renders a calendar date at its stored precision: "1787", "Nov. 1787" or "Nov. 22, 1787". `formatCalendarDate(value)` does the same for a bare value. No `Date` is built, so the process time zone never moves the day. The month abbreviations follow IEEE's current Reference Guide ("Sep.", "Jun.", "Jul.").

- **A `year`** prints whatever precision is stored. IEEE's own examples print "Oct. 2011" for a journal article and "1964" for a book; the formatter does not cut a stored month or day to suit the type.
- **An undated source**, with no `year`, renders "(n.d.)" in the year's place, as the guide asks. The segment role is `year` either way.
- **Where the year sits** follows the guide's form for each type. Most types end with it, as a Book does: `A. Brown, Logic, Boston, MA, USA: Acme, 2024.` A Dataset puts it right after the authors, or after the title when there are none: `A. Brown, 2024, "Climate Data", Zenodo, …`. Software and Course put it in parentheses, set off by periods: right after the title for Software (`A. Brown. MyApp. (2024). ver. 1.0. …`) and right after the instructor for a Course (`A. Brown. (2024). Intro to CS, MIT, …`). The parentheses are separate `prefix` and `suffix` segments, so the `year` segment still holds the bare date, and an undated source shows "(n.d.)" once, never "((n.d.))".
- **A period is never doubled.** A "." or ". " separator drops its period when the text before it already ends in one, so an author with a "Jr." suffix, or a list cut to "et al.", reads `A. Brown Jr. MyApp. (2024). …`, never `Jr.. MyApp`. Text whose last period belongs to it keeps the separator's period: a URL, a DOI, or text ending in an ellipsis ("...").
- **An invalid value fails at formatting.** Core never checks a citation against the IEEE schema when it loads one, so an unconverted value can reach the formatter. A calendar-date field holding anything that is not a calendar date — a `Date`, an ISO timestamp, `"c. 1787"` — throws a `TypeError` naming the field, for example `Citation field "year" is not a calendar date: "c. 1787"`.

## Types

### `TExpressionInput`

A version of `TPropositionalExpression` with the `checksum` field omitted. Uses a distributive conditional type to preserve discriminated-union narrowing across the `variable`/`operator`/`formula` variants. Used as the input type for `addExpression` and `insertExpression`.

---

### `TExpressionWithoutPosition`

A version of `TPropositionalExpression` with both the `position` and `checksum` fields omitted. Uses a distributive conditional type to preserve discriminated-union narrowing across the `variable`/`operator`/`formula` variants. Used as the input type for `appendExpression` and `addExpressionRelative`.

---

### Parser Types

Types exported from `@proposit/proposit-core` alongside `ArgumentParser`. Source: `src/lib/parsing/`.

#### `TArgumentParserResult`

```typescript
type TArgumentParserResult<
    TArg extends TCoreArgument = TCoreArgument,
    TPremise extends TCorePremise = TCorePremise,
    TExpr extends TCorePropositionalExpression = TCorePropositionalExpression,
    TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
    TClaim extends TCoreClaim = TCoreClaim,
    TCitation extends TCoreClaimConnection = TCoreClaimConnection,
    TAxiom extends TCoreClaimConnection = TCoreClaimConnection,
> = {
    engine: ArgumentEngine<TArg, TPremise, TExpr, TVar, TClaim>
    claimLibrary: ClaimLibrary<TClaim>
    claimCitationLibrary: ClaimCitationLibrary<TCitation>
    claimAxiomLibrary: ClaimAxiomLibrary<TAxiom>
    warnings: TParserWarning[]
}
```

Return value of `ArgumentParser.build()`. The four libraries are independent instances; the caller decides how to register them (e.g., into a `PropositCore`). `warnings` is always defined — empty in strict mode (errors throw instead), populated in non-strict mode with one entry per recoverable failure.

#### `TParserBuildOptions`

```typescript
type TParserBuildOptions = {
    strict?: boolean // default: true
    generateId?: () => string // default: globalThis.crypto.randomUUID()
}
```

Per-call options to `ArgumentParser.build()`. `strict: true` throws on the first error; `strict: false` collects warnings and continues. `generateId` supplies UUIDs for every new entity created during the build.

#### `TParserWarning`

```typescript
type TParserWarning = {
    code: TParserWarningCode
    message: string
    context: Record<string, string>
}
```

A single recoverable issue surfaced by a non-strict `build()`. `context` carries the salient identifiers for the failure site (e.g., `premiseMiniId`, `formula`, `variableMiniId`, `claimMiniId`, `symbol`, `conclusionPremiseMiniId`, `claimId`, `supportingClaimId`, `libraryErrorCode`).

#### `TParserWarningCode`

```typescript
type TParserWarningCode =
    | "UNRESOLVED_CLAIM_MINIID"
    | "UNRESOLVED_CONCLUSION_MINIID"
    | "UNDECLARED_VARIABLE_SYMBOL"
    | "FORMULA_PARSE_ERROR"
    | "FORMULA_STRUCTURE_ERROR"
    | "CITATION_EDGE_REJECTED"
    | "AXIOM_EDGE_REJECTED"
```

| Code                           | Source                                      | Meaning                                                                                                                                                 |
| ------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNRESOLVED_CLAIM_MINIID`      | Variable processing                         | A `TParsedVariable.claimMiniId` does not match any `TParsedClaim.miniId`. The variable is dropped; its symbol falls out of the declared-symbol set.     |
| `UNRESOLVED_CONCLUSION_MINIID` | Conclusion assignment                       | `arg.conclusionPremiseMiniId` did not resolve to any premise. The engine is left without a conclusion premise (use `setConclusionPremise` after-build). |
| `UNDECLARED_VARIABLE_SYMBOL`   | Formula symbol resolution                   | A formula references a symbol that was never declared, or was declared but dropped earlier in this pass (see `UNRESOLVED_CLAIM_MINIID`).                |
| `FORMULA_PARSE_ERROR`          | `parseFormula` failure                      | The premise's `formula` string is not a valid logical formula. The premise is skipped.                                                                  |
| `FORMULA_STRUCTURE_ERROR`      | Root-only check (`implies`/`iff` placement) | The AST has `implies` or `iff` nested below the root. The premise is skipped.                                                                           |
| `CITATION_EDGE_REJECTED`       | `ClaimCitationLibrary.add()` threw          | A formula-inferred citation edge was rejected — `context.libraryErrorCode` carries the violation code (`CITATION_CYCLE_DETECTED`, etc.).                |
| `AXIOM_EDGE_REJECTED`          | `ClaimAxiomLibrary.add()` threw             | A formula-inferred axiom edge was rejected — `context.libraryErrorCode` carries the violation code (`AXIOM_CLAIM_NOT_NORMAL_TYPE`, etc.).               |

#### `TParsedArgumentResponse`

```typescript
type TParsedArgumentResponse = {
    argument: TParsedArgument | null
    uncategorizedText: string | null
    selectionRationale: string | null
    failureText: string | null
}
```

Top-level envelope returned by an LLM after structured-output parsing. `argument: null` is legal at the schema level but causes `build()` to throw with `"Cannot build: argument is null."`. The other three fields carry meta-commentary from the LLM and are not consumed by `build()`. The underlying TypeBox schema has `additionalProperties: true`, so extension fields survive `validate()`. The shipped `buildParsingPrompt` (`CORE_PROMPT`) instructs the model to extract a best-effort argument from anything containing at least one proposition — a half-baked or one-sided input still yields a non-null `argument` — and to reserve `argument: null` + `failureText` for input with no extractable proposition (empty/garbage); completeness is judged by a separate review step, not refused at parse time.

#### `TParsedArgument`

```typescript
type TParsedArgument = {
    claims: TParsedClaim[] // minItems: 1
    variables: TParsedVariable[] // minItems: 1
    premises: TParsedPremise[] // minItems: 1
    conclusionPremiseMiniId: string
}
```

The inner argument payload. `additionalProperties: true` on the schema preserves any extension fields the LLM emits.

#### `TParsedClaim`

```typescript
type TParsedClaim = {
    miniId: string
    role: "premise" | "conclusion" | "intermediate"
    type: "normal" | "citation" | "axiomatic"
}
```

A claim as emitted by the LLM. `miniId` is a short identifier scoped to the response; the parser resolves it to a real UUID via `claimLibrary.create()`. `additionalProperties: true` preserves extension fields, which `mapClaim` can pluck out. Note: the pre-v0.12.2 `citationMiniIds` field was removed — support edges are now formula-derived (see `ArgumentParser.build`).

The ingestion pipelines additionally attach an optional `sourceAnchors: TIngestionSourceAnchor[]` to each claim they emit — see [Source anchors](#source-anchors). It rides through as an extension field, so a `mapClaim` implementation that plucks fields by name must name it explicitly or it is silently dropped.

#### `TParsedVariable`

```typescript
type TParsedVariable = {
    miniId: string
    symbol: string
    claimMiniId: string
}
```

A propositional variable. `claimMiniId` references a `TParsedClaim.miniId` in the same envelope; unresolved references emit `UNRESOLVED_CLAIM_MINIID`. `additionalProperties: true`.

#### `TParsedPremise`

```typescript
type TParsedPremise = {
    miniId: string
    formula: string
}
```

A premise. `formula` is a string in `parseFormula` notation (`not`/`¬`, `and`/`∧`, `or`/`∨`, `implies`/`→`, `iff`/`↔`, parentheses). `implies` and `iff` must appear at the root. `additionalProperties: true`.

---

### Snapshot Types

Hierarchical snapshot types for capturing and restoring engine state:

| Type                                     | Contains                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TExpressionManagerSnapshot`             | `expressions` (with checksums), `config`                                                                                                                           |
| `TVariableManagerSnapshot`               | `variables`, `config`                                                                                                                                              |
| `TPremiseEngineSnapshot`                 | `premise` metadata, `rootExpressionId`, `expressions` snapshot, `config`                                                                                           |
| `TArgumentEngineSnapshot`                | `argument`, `variables` snapshot, `premises` snapshots, `conclusionPremiseId`, `config`                                                                            |
| `TReactiveSnapshot`                      | `argument`, `variables` (Record by ID), `premises` (Record by ID with expressions), `roles`                                                                        |
| `TReactivePremiseSnapshot`               | `premise`, `expressions` (Record by ID), `rootExpressionId`                                                                                                        |
| `TClaimLibrarySnapshot`                  | `claims` (all versions of all claims; `'normal'`, `'citation'`, and `'axiomatic'`)                                                                                 |
| `TClaimConnectionLibrarySnapshot<TConn>` | `connections` (all connection records); shared shape for both citation and axiom libraries — wrapper key renamed from `claimCitations` to `connections` in v0.12.0 |
| `TArgumentLibrarySnapshot`               | `arguments` (array of `TArgumentEngineSnapshot`)                                                                                                                   |
| `TForkLibrarySnapshot`                   | Five arrays (`arguments`, `premises`, `expressions`, `variables`, `claims`)                                                                                        |
| `TPropositCoreSnapshot`                  | All five library snapshots in one object: `claims`, `citations`, `axioms` (new in v0.12.0), `forks`, `arguments`                                                   |

`TReactiveSnapshot` is the type returned by `getSnapshot()` — optimized for React with Record-based lookups and structural sharing. The other snapshot types are for serialization and restoration.

Each snapshot captures only what the class **owns**. Dependencies (e.g., variables for a premise) are excluded and must be passed separately during restoration via `fromSnapshot()`.

---

### Variable Types

Variables are a union of three members (`TCorePropositionalVariable = TClaimBoundVariable | TPremiseBoundVariable | TExpressionBoundVariable`). The union has no discriminator field: members are told apart by which keys are present, through the type guards `isClaimBound(v)`, `isPremiseBound(v)` and `isExpressionBound(v)`. Rule S-3 requires exactly one kind of reference per variable. Code that handles only the first two members must now expect the third.

| Type                                | Description                                                                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TClaimBoundVariable`               | Claim-bound variable with `claimId`/`claimVersion` referencing a global claim                                                                                                         |
| `TPremiseBoundVariable`             | Premise-bound variable with `boundPremiseId`/`boundArgumentId`/`boundArgumentVersion`; resolved during evaluation                                                                     |
| `TExpressionBoundVariable`          | Expression-bound variable with `boundExpressionId`/`boundArgumentId`/`boundArgumentVersion`/`boundAspect`; only in a response, standing for one expression of the argument it answers |
| `TBoundAspect`                      | `"statement" \| "inference"`: what an expression-bound variable stands for                                                                                                            |
| `CoreClaimBoundVariableSchema`      | Typebox schema for claim-bound variables                                                                                                                                              |
| `CorePremiseBoundVariableSchema`    | Typebox schema for premise-bound variables                                                                                                                                            |
| `CoreExpressionBoundVariableSchema` | Typebox schema for expression-bound variables                                                                                                                                         |
| `BoundAspectSchema`                 | Typebox schema for `TBoundAspect`                                                                                                                                                     |
| `isClaimBound(v)`                   | Type guard — returns `true` if variable has `claimId`                                                                                                                                 |
| `isPremiseBound(v)`                 | Type guard — returns `true` if variable has `boundPremiseId`                                                                                                                          |
| `isExpressionBound(v)`              | Type guard — returns `true` if variable has `boundExpressionId`                                                                                                                       |

An expression-bound variable is never evaluated by `evaluate()` or `checkValidity()`, which refuse a response; only the response checks read it. See [Response arguments](#response-arguments).

Premise-bound variables enable hierarchical argument structure: variable Q bound to premise P1 derives its truth value from P1's evaluation. **Internal bindings** (same argument) are worked out during `evaluate()` and `checkValidity()` — they are NOT free variables. During `evaluate()`, an accepted conditional that concludes Q can also give it a value. **External bindings** (different argument, created via `bindVariableToExternalPremise`) are evaluator-assigned and ARE included in truth-table generation as free variables. `isExternallyBound(v, argumentId)` distinguishes the two at runtime. Circular bindings (direct or transitive) are rejected at bind time for internal bindings; external bindings have no cycle concern since they're evaluator-assigned.

---

### Fork Types

| Type                             | Description                                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `TForkArgumentOptions`           | Options for `forkArgumentEngine`: `generateId`, `checksumConfig`, `positionConfig`, `behavior`                 |
| `TForkRemapTable`                | Maps original entity IDs to forked counterparts: `argumentId`, `premises`, `expressions`, `variables` (Maps)   |
| `TCoreEntityForkRecord`          | Base fork record (`{ entityId, forkedFromEntityId, forkedFromArgumentId, forkedFromArgumentVersion, forkId }`) |
| `TCoreArgumentForkRecord`        | Alias for `TCoreEntityForkRecord` (no extra fields)                                                            |
| `TCorePremiseForkRecord`         | Alias for `TCoreEntityForkRecord` (no extra fields)                                                            |
| `TCoreExpressionForkRecord`      | Extends base with `forkedFromPremiseId`                                                                        |
| `TCoreVariableForkRecord`        | Alias for `TCoreEntityForkRecord` (no extra fields)                                                            |
| `TCoreClaimForkRecord`           | Extends base with `forkedFromEntityVersion` (claim version that was cloned)                                    |
| `TForkLibrarySnapshot`           | Snapshot type for `ForkLibrary` (five arrays, one per namespace)                                               |
| `TArgumentLibrarySnapshot`       | Snapshot type for `ArgumentLibrary` (`{ arguments: TArgumentEngineSnapshot[] }`)                               |
| `TPropositCoreSnapshot`          | Snapshot type for `PropositCore` (all four library snapshots)                                                  |
| `CoreEntityForkRecordSchema`     | Typebox schema for `TCoreEntityForkRecord`                                                                     |
| `CoreExpressionForkRecordSchema` | Typebox schema for `TCoreExpressionForkRecord`                                                                 |
| `CoreClaimForkRecordSchema`      | Typebox schema for `TCoreClaimForkRecord`                                                                      |

Fork provenance lives entirely in `ForkLibrary` — entity schemas (argument, premises, expressions, variables) do NOT carry `forkedFrom*` or `forkId` fields. Use `ForkLibrary.arguments.get(entityId)` (or the appropriate namespace) to look up whether an entity was forked and from which original.

---

### Claim, Citation, and Axiom Types

As of v0.10.0 the previously separate `Source` / `ClaimSourceAssociation` types are gone — sources are claims with `type: 'citation'`. As of v0.12.0 the citation-specific edge interfaces collapsed into a generic `TCoreClaimConnection` shape with neutral field names. Citation and axiom connections share that single shape; the supporting-side type-discriminator constraint is enforced by the owning library (`ClaimCitationLibrary` requires `type: 'citation'`; `ClaimAxiomLibrary` requires `type: 'axiomatic'` and `type: 'normal'` on the dependent side).

The `type` discriminator literal schemas are exported individually for use in app-layer extensions: `CoreClaimNormalTypeSchema` / `TCoreClaimNormalType`, `CoreClaimCitationTypeSchema` / `TCoreClaimCitationType`, `CoreClaimAxiomaticTypeSchema` / `TCoreClaimAxiomaticType`. The union schema is `CoreClaimTypeSchema` / `TCoreClaimType`.

| Type                                       | Description                                                                                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TCoreClaim`                               | Base claim entity (`{ id, version, frozen, checksum, type: 'normal' \| 'citation' \| 'axiomatic' }`); `type` is immutable post-creation                     |
| `TCoreClaimType`                           | Discriminator union (`'normal' \| 'citation' \| 'axiomatic'`)                                                                                               |
| `TCoreClaimConnection`                     | Generic support edge `{ id, claimId, claimVersion, supportingClaimId, supportingClaimVersion, checksum }`; specialised by which library holds it            |
| `TClaimLookup`                             | Narrow read-only interface for claim lookups (`get(id, version)`)                                                                                           |
| `TClaimLibraryManagement`                  | Full management interface for `ClaimLibrary` (extends `TClaimLookup`; adds `create`, `update`, `freeze`, `getCurrent`, `getAll`, `getVersions`, `snapshot`) |
| `TClaimConnectionLookup<TConn>`            | Narrow read-only interface for connection lookups (`getConnectionsForClaim`, `get`); implemented by both citation and axiom libraries                       |
| `TClaimConnectionLibraryManagement<TConn>` | Full management interface for a connection library (extends `TClaimConnectionLookup`; adds `add`, `remove`, `getAll`, `filter`, `snapshot`, `validate`)     |
| `TClaimLibrarySnapshot`                    | Snapshot type for `ClaimLibrary` state (`{ claims: TClaim[] }`)                                                                                             |
| `TClaimConnectionLibrarySnapshot<TConn>`   | Snapshot type for both connection libraries (`{ connections: TConn[] }`); the wrapper key renamed from `claimCitations` to `connections` in v0.12.0         |

## Errors

### Claim, citation, and axiom error codes

These codes are emitted as `TInvariantViolation.code` values by `ClaimLibrary`, `ClaimCitationLibrary`, and `ClaimAxiomLibrary`. Unless noted otherwise, the citation codes are the v0.12.0 renames; the previous code names (`CITATION_CITING_REF_NOT_FOUND`, `CITATION_SOURCE_REF_NOT_FOUND`, `CITATION_SOURCE_NOT_CITATION_TYPE`) were dropped without a deprecation alias.

| Code                                    | Source                                                            | Meaning                                                                                                                                                              |
| --------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLAIM_TYPE_IMMUTABLE`                  | `ClaimLibrary.update()`                                           | An update tried to change a claim's `type` discriminator after creation.                                                                                             |
| `LEGACY_CLAIM_MISSING_TYPE`             | `ClaimLibrary.fromSnapshot()`                                     | A claim entry in the snapshot lacks the `type` field (pre-v0.10 data); migration required.                                                                           |
| `CITATION_SCHEMA_INVALID`               | `ClaimCitationLibrary.validate()`                                 | A citation does not match `CoreClaimConnectionSchema`.                                                                                                               |
| `CITATION_DUPLICATE_ID`                 | `ClaimCitationLibrary.add()`                                      | A citation with the given `id` already exists.                                                                                                                       |
| `CITATION_CLAIM_REF_NOT_FOUND`          | `ClaimCitationLibrary.add/validate()`                             | The citation's `claimId@claimVersion` does not resolve in the claim lookup.                                                                                          |
| `CITATION_SUPPORTING_REF_NOT_FOUND`     | `ClaimCitationLibrary.add/validate()`                             | The citation's `supportingClaimId@supportingClaimVersion` does not resolve in the claim lookup.                                                                      |
| `CITATION_SUPPORTING_NOT_CITATION_TYPE` | `ClaimCitationLibrary.add/validate()`                             | The supporting-side claim has `type !== 'citation'`. Only citation-typed claims are valid as the supporting endpoint.                                                |
| `CITATION_CYCLE_DETECTED`               | `ClaimCitationLibrary.add()`                                      | Adding the citation would introduce a cycle in the global claim-citation graph (ID-only — versions ignored).                                                         |
| `CITATION_NOT_FOUND`                    | `ClaimCitationLibrary.remove()`                                   | Calling `remove(id)` with an id that does not exist in the citation library.                                                                                         |
| `AXIOM_SCHEMA_INVALID`                  | `ClaimAxiomLibrary.validate()`                                    | An axiom connection does not match `CoreClaimConnectionSchema`.                                                                                                      |
| `AXIOM_DUPLICATE_ID`                    | `ClaimAxiomLibrary.add()`                                         | An axiom connection with the given `id` already exists.                                                                                                              |
| `AXIOM_CLAIM_REF_NOT_FOUND`             | `ClaimAxiomLibrary.add/validate()`                                | The axiom's `claimId@claimVersion` does not resolve in the claim lookup.                                                                                             |
| `AXIOM_SUPPORTING_REF_NOT_FOUND`        | `ClaimAxiomLibrary.add/validate()`                                | The axiom's `supportingClaimId@supportingClaimVersion` does not resolve in the claim lookup.                                                                         |
| `AXIOM_SUPPORTING_NOT_AXIOMATIC_TYPE`   | `ClaimAxiomLibrary.add/validate()`                                | The supporting-side claim has `type !== 'axiomatic'`. Only axiomatic-typed claims are valid as the supporting endpoint.                                              |
| `AXIOM_CLAIM_NOT_NORMAL_TYPE`           | `ClaimAxiomLibrary.add/validate()`                                | The dependent-side claim has `type !== 'normal'`. Citation and axiomatic claims cannot themselves be backed by axioms.                                               |
| `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`   | `ArgumentEngine.evaluate/checkValidity`                           | Caller passed an explicit assignment for a claim-bound variable whose claim has `type='axiomatic'`. Reject the axiom in the antecedent via `toggleNegation` instead. |
| `AXIOM_NOT_FOUND`                       | `ClaimAxiomLibrary.remove()`                                      | Calling `remove(id)` with an id that does not exist in the axiom library.                                                                                            |
| `LEGACY_CLAIM_CITATION_SHAPE`           | `ClaimCitationLibrary.fromSnapshot` / `PropositCore.fromSnapshot` | Snapshot uses pre-v0.12 wrapper key (`claimCitations`) or per-entity legacy field names (`citingClaimId`/`sourceClaimId`). Run the v0.12 CLI migration.              |
| `LEGACY_MISSING_AXIOM_SLOT`             | `PropositCore.fromSnapshot`                                       | Snapshot lacks an `axioms` slot (pre-v0.12 data). Run the v0.12 CLI migration.                                                                                       |

### `DetachedPremiseError`

Thrown by every edit made through a `PremiseEngine` whose [`detached`](#detached--boolean) property is `true`: its premise is no longer part of its argument. Nothing changes. Exposes `premiseId: string`.

### `InvalidArgumentStructureError`

Thrown when an argument's structural invariants preclude a review-helper operation — e.g., two variables binding to the same claim with different versions. Carries a human-readable message.

### `UnknownExpressionError`

Thrown by `canonicalizeOperatorAssignments` when an override references an expression id not present in any premise. Exposes `expressionId: string`.

### `NotOperatorNotDecidableError`

Thrown by `canonicalizeOperatorAssignments` when an override targets an expression that cannot carry an accept/reject assignment. Exposes `expressionId: string` and `reason: TNotOperatorNotDecidableReason` (`"is-not-operator"` for `"not"` operators, `"not-an-operator-type"` for variable/formula expressions).

---
