import type { TCoreArgumentRoleState } from "../schemata/index.js"

export type { TCoreArgumentRoleState }

/**
 * The fourth truth value: two steps the reader accepted, run on the reader's
 * assignments, fill a variable the reader left unknown both true and false.
 *
 * Only evaluation produces it. A reader assigns `TCoreTrivalentValue`, and the
 * assignment types below deliberately exclude this literal so a caller cannot
 * feed it back in.
 */
export const CONTESTED = "contested"

/**
 * The version of the rules evaluation follows, carried on every successful
 * result as `evaluationRulesVersion`. It is raised whenever the same argument
 * and input can evaluate to a different result, so a consumer that stores
 * results can put it in the key it stores them under. A result without the
 * field was produced before the rules were versioned.
 */
export const EVALUATION_RULES_VERSION = 1

/** The type of {@link CONTESTED}. */
export type TCoreContestedValue = typeof CONTESTED

/** Three-valued truth value: true, false, or null (unset/unknown). */
export type TCoreTrivalentValue = boolean | null

/**
 * Four-valued truth value — the three a reader may assign, plus
 * {@link CONTESTED}, which only evaluation can produce.
 */
export type TCoreQuadrivalentValue = TCoreTrivalentValue | TCoreContestedValue

/** Narrows a four-valued truth value to {@link CONTESTED}. */
export function isContested(
    value: TCoreQuadrivalentValue | undefined
): value is TCoreContestedValue {
    return value === CONTESTED
}

/** Maps variable IDs to three-valued truth values. */
export type TCoreVariableAssignment = Record<string, TCoreTrivalentValue>

/** Maps variable IDs to the four-valued results constraint closure produced. */
export type TCoreResolvedVariableValues = Record<string, TCoreQuadrivalentValue>

/**
 * Operator decision recorded by a reader.
 *
 * `"accepted"` says the reader agrees the relationship the formula states is
 * correct; it asserts no value. An accepted `implies` may then infer values
 * from left to right, and an accepted `iff` in both directions, for variables
 * the reader left unknown; an accepted `and`, `or`, `xor` or `not` infers
 * nothing. `"rejected"` says the
 * relationship is wrong and **strikes the whole premise the operator lives
 * in** from the evaluated set — it asserts nothing about values, and in
 * particular never forces the expression or its children to `false`.
 */
export type TCoreOperatorAssignment = "accepted" | "rejected"

/** Full expression assignment: variable truth values and operator acceptance states. */
export interface TCoreExpressionAssignment {
    /** Variable ID → true/false/null (null = unset/not sure). */
    variables: TCoreVariableAssignment
    /** Operator expression ID → accepted/rejected. Unset operators evaluate normally. */
    operatorAssignments: Record<string, TCoreOperatorAssignment>
}

/**
 * An assignment carrying the values constraint closure resolved, which may
 * include {@link CONTESTED}. Evaluation feeds its own closure output back into
 * premise evaluation through this type; a reader supplies
 * {@link TCoreExpressionAssignment}, which is assignable to this one but never
 * the reverse.
 */
export interface TCoreResolvedAssignment {
    /** Variable ID → true/false/null/contested. */
    variables: TCoreResolvedVariableValues
    /** Operator expression ID → accepted/rejected. Unset operators evaluate normally. */
    operatorAssignments: Record<string, TCoreOperatorAssignment>
}

/** Severity level for validation issues. */
export type TCoreValidationSeverity = "error" | "warning"

/** Machine-readable codes for all validation issues. */
export type TCoreValidationCode =
    | "ARGUMENT_NO_CONCLUSION"
    | "ARGUMENT_IS_RESPONSE"
    | "ARGUMENT_CONCLUSION_NOT_FOUND"
    | "ARGUMENT_VARIABLE_ID_SYMBOL_MISMATCH"
    | "ARGUMENT_VARIABLE_SYMBOL_AMBIGUOUS"
    | "PREMISE_EMPTY"
    | "PREMISE_ROOT_MISSING"
    | "PREMISE_ROOT_MISMATCH"
    | "EXPR_CHILD_COUNT_INVALID"
    | "EXPR_BINARY_POSITIONS_INVALID"
    | "EXPR_VARIABLE_UNDECLARED"
    | "ASSIGNMENT_MISSING_VARIABLE"
    | "ASSIGNMENT_UNKNOWN_VARIABLE"
    | "SOURCE_VARIABLE_ASSOCIATION_INVALID_VARIABLE"
    | "SOURCE_EXPRESSION_ASSOCIATION_INVALID_PREMISE"
    | "SOURCE_EXPRESSION_ASSOCIATION_INVALID_EXPRESSION"
    | "SOURCE_ORPHANED"
    | "EXPR_BOUND_PREMISE_EMPTY"
    | "DERIVATION_STRUCTURE_INVALID"

export interface TCoreValidationIssue {
    /** Machine-readable issue code for callers/tests/UI logic. */
    code: TCoreValidationCode
    /** Severity level; `error` blocks evaluation/validity checks. */
    severity: TCoreValidationSeverity
    /** Human-readable explanation of the issue. */
    message: string
    /** Premise associated with the issue, when applicable. */
    premiseId?: string
    /** Expression associated with the issue, when applicable. */
    expressionId?: string
    /** Variable associated with the issue, when applicable. */
    variableId?: string
}

export interface TCoreValidationResult {
    /** `true` iff no `error`-severity issues are present. */
    ok: boolean
    /** Full list of validation findings (errors and warnings). */
    issues: TCoreValidationIssue[]
}

export interface TCoreDirectionalVacuity {
    /** Truth value of the antecedent for this directional implication view. */
    antecedentTrue: TCoreQuadrivalentValue
    /** Truth value of the consequent for this directional implication view. */
    consequentTrue: TCoreQuadrivalentValue
    /** Result of evaluating `antecedent -> consequent`. */
    implicationValue: TCoreQuadrivalentValue
    /** `true` iff the implication is true because the antecedent is false; `null` if indeterminate. */
    isVacuouslyTrue: TCoreQuadrivalentValue
    /** `true` iff the antecedent was true (the implication "fired"); `null` if indeterminate. */
    fired: TCoreQuadrivalentValue
}

export type TCorePremiseInferenceDiagnostic =
    | {
          kind: "implies"
          premiseId: string
          rootExpressionId: string
          leftValue: TCoreQuadrivalentValue
          rightValue: TCoreQuadrivalentValue
          rootValue: TCoreQuadrivalentValue
          antecedentTrue: TCoreQuadrivalentValue
          consequentTrue: TCoreQuadrivalentValue
          isVacuouslyTrue: TCoreQuadrivalentValue
          fired: TCoreQuadrivalentValue
          firedAndHeld: TCoreQuadrivalentValue
      }
    | {
          kind: "iff"
          premiseId: string
          rootExpressionId: string
          leftValue: TCoreQuadrivalentValue
          rightValue: TCoreQuadrivalentValue
          rootValue: TCoreQuadrivalentValue
          leftToRight: TCoreDirectionalVacuity
          rightToLeft: TCoreDirectionalVacuity
          bothSidesTrue: TCoreQuadrivalentValue
          bothSidesFalse: TCoreQuadrivalentValue
      }

export interface TCorePremiseEvaluationResult {
    /** ID of the evaluated premise. */
    premiseId: string
    /** Premise classification derived from the root expression. */
    premiseType: "inference" | "constraint"
    /** Root expression ID, if the premise has a root. */
    rootExpressionId?: string
    /** Truth value of the root expression, if the premise was evaluable. */
    rootValue?: TCoreQuadrivalentValue
    /** Per-expression truth values keyed by expression ID. */
    expressionValues: Record<string, TCoreQuadrivalentValue>
    /** Referenced variable truth values keyed by variable ID. */
    variableValues: Record<string, TCoreQuadrivalentValue>
    /** Inference-specific diagnostics for `implies`/`iff` roots. */
    inferenceDiagnostic?: TCorePremiseInferenceDiagnostic
}

export interface TCoreArgumentEvaluationOptions {
    /** Reject assignment keys that are not referenced by the evaluated premises. */
    strictUnknownAssignmentKeys?: boolean
    /** Include per-expression truth maps in premise results (may be verbose). */
    includeExpressionValues?: boolean
    /** Include inference diagnostics in premise results. */
    includeDiagnostics?: boolean
    /** Run argument/premise evaluability validation before evaluating. */
    validateFirst?: boolean
    /**
     * Variable IDs the reader did not assign and cannot be credited with —
     * typically axiomatic-bound variables, which the engine forces true. They
     * are never treated as reader assertions and are left out of the
     * reached-without-assertion counterfactual. Unless
     * `satisfiabilityForcedTrueVariableIds` is given, they are also pinned
     * `true` in every row of the premise-set satisfiability search.
     */
    forcedTrueVariableIds?: ReadonlySet<string>
    /**
     * Variable IDs pinned `true` in the premise-set satisfiability search,
     * when that set differs from `forcedTrueVariableIds`. Defaults to it.
     *
     * The two are separate because a citation belongs in one and not the
     * other. Asking whether the premises can hold at all takes a cited claim
     * at its source's word, so a citation is pinned here. But a reader may
     * disagree with a source, and their assignment on a citation-bound
     * variable is their own assertion — so a citation must stay out of
     * `forcedTrueVariableIds`, which is what decides that.
     */
    satisfiabilityForcedTrueVariableIds?: ReadonlySet<string>
    /**
     * Variable IDs whose assigned value is a default nobody confirmed. Read
     * only to fill `assignedBy` on an `assignmentContradicted` entry; it
     * changes no value and nothing attribution credits to the reader.
     * `ArgumentEngine.evaluateWithDefaults` supplies it. A caller that merges
     * `deriveDefaultAssignment()` itself passes its own, or those values are
     * reported as the reader's.
     */
    defaultVariableIds?: ReadonlySet<string>
    /**
     * Premise-set satisfiability computed by the caller. Supplying it skips
     * the search — `checkArgumentValidity` computes it once and threads it
     * through its truth-table rows, where the surviving set never varies.
     */
    premiseSetSatisfiable?: TCoreTrivalentValue
}

export interface TCoreArgumentEvaluationResult {
    /** `false` means evaluation could not be completed (typically validation failure). */
    ok: boolean
    /** Validation output when `ok === false`, or when validation was requested and included. */
    validation?: TCoreValidationResult
    /** The assignment used for this evaluation, after constraint closure. */
    assignment?: TCoreResolvedAssignment
    /** All variable IDs referenced across evaluated supporting/conclusion/constraint premises. */
    referencedVariableIds?: string[]
    /** Evaluation result for the designated conclusion premise. */
    conclusion?: TCorePremiseEvaluationResult
    /** Evaluation results for premises designated as supporting the argument. */
    supportingPremises?: TCorePremiseEvaluationResult[]
    /** Evaluation results for constraint premises (used to determine admissibility). */
    constraintPremises?: TCorePremiseEvaluationResult[]
    /**
     * IDs of premises struck from the evaluated set because the reader
     * rejected an operator inside them. Struck premises are still evaluated
     * and still present in `supportingPremises` / `constraintPremises`, so a
     * consumer can render them crossed out — they are simply excluded from the
     * aggregates, from constraint propagation, and from the satisfiability
     * search. A variable bound to a struck premise takes no value from it, and
     * the satisfiability search lets that variable be true or false.
     *
     * The conclusion premise and derivation premises are never struck.
     */
    struckPremiseIds?: string[]
    /** Number of supporting premises that were not struck. */
    survivingSupportingPremiseCount?: number
    /** `true` iff every surviving constraint premise evaluates to true. */
    isAdmissibleAssignment?: TCoreQuadrivalentValue
    /**
     * `true` iff every surviving supporting premise evaluates to true.
     *
     * Vacuously `true` when every supporting premise is struck — read it
     * together with `survivingSupportingPremiseCount`, and never as
     * "the argument worked". Whether the argument reached its conclusion is
     * `conclusionAttribution`, not this field.
     */
    survivingSupportingPremisesTrue?: TCoreQuadrivalentValue
    /** The truth value of the conclusion premise root expression. */
    conclusionTrue?: TCoreQuadrivalentValue
    /**
     * `true` iff constraints are satisfied, every surviving supporting premise
     * is true, and the conclusion is false.
     *
     * A reader-relative gap under one assignment — **not** a countermodel to
     * entailment, which is the stronger claim `checkValidity` answers.
     *
     * It rests on `survivingSupportingPremisesTrue`, which is vacuously `true`
     * when nothing survives, so this field is `null` when the argument had
     * supporting premises and the reader struck every one of them: the case was
     * withheld, not weighed and found wanting. An argument authored with no
     * supporting premises at all is the entailment-from-nothing case and still
     * reports `true` for a false conclusion.
     */
    premisesHoldConclusionFalse?: TCoreQuadrivalentValue
    /**
     * Present, and `true`, when the reader rejected the conclusion premise's
     * root operator: they withhold the final inference, so the conclusion is
     * not established for them.
     *
     * The conclusion premise is not struck: it stays out of
     * `struckPremiseIds` and is evaluated and reported as usual, because an
     * operator decision is never a truth value. The rejection changes values
     * in one way only: a variable bound to the conclusion premise takes
     * nothing from it, as for a struck premise, and what is worked out from
     * that variable changes with it. A rejection of a nested operator inside the
     * conclusion premise is ignored and sets nothing.
     */
    conclusionInferenceRejected?: true
    /**
     * Variable IDs whose value came out {@link CONTESTED}, sorted: variables
     * the reader left unknown that two accepted inferences filled with
     * opposite values. A variable the reader assigned is never listed — a
     * conflict between the reader and an accepted premise is in
     * `acceptanceConflicts`. A variable bound to a premise of the same
     * argument is listed only when an accepted step concluded a value for it.
     * Always present when `ok`, and **not** gated on `includeDiagnostics`.
     *
     * Read this rather than inferring a conflict from the aggregates above.
     * An accepted `implies` carries only the told-true component forward, so
     * a contested variable can yield an uncontested `true` downstream, and a
     * contested premise can hide behind a `false` aggregate, leaving
     * `conclusionTrue`, `isAdmissibleAssignment`,
     * `survivingSupportingPremisesTrue`, `premisesHoldConclusionFalse` and
     * `premiseSetSatisfiable` all reading clean. A non-empty array is the one
     * fact that always records it.
     *
     * Variable-keyed, covering every premise in the argument rather than only
     * `referencedVariableIds`. `variableProvenance[id].contestedBy` names the
     * accepted steps behind each entry.
     */
    contestedVariableIds?: string[]
    /**
     * Claim IDs whose bound variables, joined, come out {@link CONTESTED},
     * sorted. Always present when `ok`, and **not** gated on
     * `includeDiagnostics`.
     *
     * A claim may bind several variables, and evaluation values each on its
     * own, so two variables of one claim can settle `true` and `false` while
     * neither is contested: `contestedVariableIds` stays empty and every
     * aggregate can read clean. This list reports that claim. It also lists
     * the claim of every variable in `contestedVariableIds`.
     *
     * Only claim-bound variables named by a premise the evaluation reads are
     * counted. Variables bound to one claim at different claim versions count
     * as one claim. A premise the reader struck still counts for the values
     * the reader assigned its variables, though not for values it would have
     * derived. A report, never a verdict: no other field moves because a
     * claim is listed here.
     */
    contestedClaimIds?: string[]
    /**
     * Every conflict between the reader's values and a premise the reader
     * accepted. Always present when `ok` (an empty array when there is
     * nothing to report), and **not** gated on `includeDiagnostics` or
     * `includeExpressionValues`.
     *
     * Inference never changes a value the reader assigned, so a premise the
     * reader accepted can disagree with the reader's own values without
     * anything coming out {@link CONTESTED}. This list is where that
     * disagreement is reported. A conflict between two inferences is not
     * listed here; it leaves the variable contested, in
     * `contestedVariableIds`.
     *
     * Only premises that are not struck and whose root operator the reader
     * accepted are looked at, the conclusion premise and derivation premises
     * included. A premise whose root is undecided is left out even when a
     * nested operator in it is accepted. Values are read after inference has
     * run, and the list is computed whether or not inference was suppressed
     * by an unsatisfiable premise set. A premise appears at most once across
     * this list and `unresolvedAcceptances`. Sorted by `premiseId`, then
     * `kind`, then `expressionId`.
     *
     * It also lists an accepted conditional that can infer nothing
     * (`acceptedPremiseInert`).
     */
    acceptanceConflicts?: TCoreAcceptanceConflict[]
    /**
     * Accepted premises left unknown because inference cannot write into one
     * of their sides: each holds only if that side takes a value nobody gave
     * it. The side is the left one of an `implies`, or the compound one of an
     * `iff`.
     * Not a conflict. Covers the same premises as `acceptanceConflicts`, and
     * like it is always present when `ok` and never gated. Sorted by
     * `premiseId`, then `expressionId`.
     */
    unresolvedAcceptances?: TCoreUnresolvedAcceptance[]
    /**
     * The {@link EVALUATION_RULES_VERSION} that produced this result. Always
     * present when `ok`.
     */
    evaluationRulesVersion?: number
    /**
     * Where the conclusion's truth came from. `assertedByReader` records that
     * the reader supplied a value for at least one claim the conclusion
     * premise references; `reachedWithoutAssertion` withholds all of them,
     * re-runs constraint propagation from the reduced seed, and reports
     * whether the conclusion premise root still comes back `true`.
     */
    conclusionAttribution?: TCoreValueAttribution
    /**
     * Per-claim attribution, one entry per reader-asserted claim-bound
     * variable. `reachedWithoutAssertion` here asks whether the **same value**
     * returns once the reader's own assignment of that variable is withheld —
     * the conclusion asks whether it comes back `true`. Populated only when
     * `includeDiagnostics: true`, and omitted entirely when nothing can be
     * derived — no `implies` or `iff` is accepted, or derivation is
     * suppressed — since every answer would then be `false`.
     */
    claimAttribution?: Record<string, TCoreValueAttribution>
    /**
     * `true` iff some total assignment makes every surviving premise true.
     * Asked of the surviving premise set alone, ignoring the reader's own
     * assignment. `null` means "not determined" — the premise set has more
     * free variables than the search ceiling.
     *
     * When `false`, constraint propagation is skipped entirely: nothing is
     * derived, and the conclusion reports only what the reader asserted.
     */
    premiseSetSatisfiable?: TCoreTrivalentValue
    /**
     * Evaluator's authoritative propagated variable values across the whole
     * argument. Populated only when `includeDiagnostics: true`. Key set
     * matches `referencedVariableIds`; still-unresolved variables appear
     * with value `null`.
     */
    propagatedVariableValues?: TCoreResolvedVariableValues
    /**
     * Where each propagated value came from. Has every key of
     * `propagatedVariableValues`. A variable bound to a premise of the same
     * argument also has an entry when an accepted step gave it a value before
     * its premise did or at the same time, or when its value is contested and
     * an accepted step gave it a value. So every variable in
     * `contestedVariableIds` has an entry. Populated only when
     * `includeDiagnostics: true`.
     */
    variableProvenance?: Record<string, TCoreVariableProvenance>
}

/**
 * Where an assigned value came from: the reader, an axiom (any variable in
 * `forcedTrueVariableIds`), or a default nobody confirmed (any variable in
 * `defaultVariableIds`).
 */
export type TCoreAssignedBy = "reader" | "axiom" | "default"

/**
 * An accepted premise whose value is unknown because inference cannot write
 * into one of its sides; an entry of
 * `TCoreArgumentEvaluationResult.unresolvedAcceptances`.
 */
export interface TCoreUnresolvedAcceptance {
    premiseId: string
    /**
     * The whole side that needs a value: the left side of an accepted
     * `implies`, or the compound side of an accepted `iff`.
     */
    expressionId: string
    /**
     * Every variable in that side, once each, in reading order. It does
     * not say that each of them needs a value.
     */
    variableIds: string[]
    /** The value that side as a whole needs for the premise to hold. */
    neededValue: boolean
}

/**
 * One conflict between the reader's values and a premise the reader accepted;
 * an entry of `TCoreArgumentEvaluationResult.acceptanceConflicts`.
 * Discriminated by `kind`.
 */
export type TCoreAcceptanceConflict =
    | {
          /**
           * The premise's accepted `implies` or `iff` would infer a value
           * for a variable that disagrees with the value the variable was
           * assigned. The assigned value stands. When an `iff` could write
           * into either side and both were assigned and disagree, the entry
           * is about the right side.
           */
          kind: "assignmentContradicted"
          premiseId: string
          /** The premise's root `implies` or `iff`. */
          expressionId: string
          /** The variable the step would have written. */
          variableId: string
          /** The value the variable was assigned. */
          assignedValue: boolean
          /** Who assigned it. Only `"reader"` is a value someone gave. */
          assignedBy: TCoreAssignedBy
          /**
           * The value the step would have given the variable, after a negated
           * side's flip. Always the opposite of `assignedValue`: when the
           * other side is contested, this is the half that disagrees.
           */
          inferredValue: boolean
          /**
           * The other side's variables whose values the step consumed, as on
           * `TCoreDerivationStep`.
           */
          fromVariableIds: string[]
      }
    | {
          /**
           * The accepted premise evaluates `false` under the reader's values,
           * and no `assignmentContradicted` entry explains it — typically a
           * premise that does not infer, such as an accepted `and` or `or`,
           * a conditional `D-8` reports, or one that
           * concludes a variable bound to a premise the values make false.
           */
          kind: "acceptedPremiseFalse"
          premiseId: string
          /** The premise's root. */
          expressionId: string
      }
    | {
          /**
           * The premise's accepted `implies` or `iff` infers nothing, because
           * it has no side it may write into (grammar rule `D-8`): the right
           * side of the `implies`, or both sides of the `iff`, are something
           * other than a variable or a negated variable. Reported when the
           * premise is not `false`; never for a derivation premise.
           */
          kind: "acceptedPremiseInert"
          premiseId: string
          /** The right side. */
          expressionId: string
      }

/** Whether a value was supplied by the reader, and whether it holds without that. */
export interface TCoreValueAttribution {
    /** `true` iff the reader supplied `true` or `false`. An explicit unknown is a decision, not an assertion. */
    assertedByReader: boolean
    /**
     * `true` iff the value still holds once the reader's own assertion is
     * withheld, on every variable bound to the same claim, and closure is
     * recomputed.
     */
    reachedWithoutAssertion: boolean
}

/** Where a propagated variable value came from. */
export type TCoreValueOrigin =
    | "asserted"
    | "derived"
    | "contested"
    | "unassigned"

/** The accepted step that produced a derived value. */
export interface TCoreDerivationStep {
    /** The accepted `implies` or `iff` that produced the value. */
    expressionId: string
    /** The premise that operator lives in. */
    premiseId: string
    /**
     * Variable IDs whose values the step consumed, never the variable it gives
     * a value to. One immediate step is recorded per value; walk these
     * transitively to reconstruct a chain. Following `derivedBy` never goes in
     * a circle. A contested variable's two halves come from separate places,
     * so a walk that continues through `contestedBy` can revisit a variable:
     * keep a set of the ones already visited.
     */
    fromVariableIds: string[]
}

/** One accepted step behind a contested value, and what it gave. */
export interface TCoreContestingStep extends TCoreDerivationStep {
    /**
     * The value the step gave this variable, after the flip for a negated
     * side: `true`, `false`, or {@link CONTESTED} when it gave both.
     */
    inferredValue: boolean | TCoreContestedValue
}

export interface TCoreVariableProvenance {
    /** The variable's value after propagation. */
    value: TCoreQuadrivalentValue
    /**
     * `"contested"` whenever the value is {@link CONTESTED}, whatever else
     * contributed; otherwise `"asserted"` for a reader-supplied `true`/`false`,
     * `"derived"` for anything propagation produced, `"unassigned"` for a value
     * still unresolved.
     */
    origin: TCoreValueOrigin
    /**
     * The step that gave the value first, so never one that only hands the
     * value back; present iff `origin === "derived"`.
     */
    derivedBy?: TCoreDerivationStep
    /**
     * Every accepted step that contributed a truth component to a contested
     * value, once each and in a stable order, with what it gave. A step that
     * only hands a component back is left out. Present iff
     * `origin === "contested"`. Only a variable the reader left unknown can be
     * contested, so both components come from steps, except that a variable
     * bound to a premise of the same argument may take one from its premise.
     * `derivedBy` is absent for a contested value: naming one producing step
     * is a lie once two steps disagree.
     */
    contestedBy?: TCoreContestingStep[]
}

/** Options for `propagateOperatorConstraints`. */
export interface TCorePropagationOptions {
    /**
     * Premise IDs that contribute nothing, such as the premises the reader
     * rejected. Their accepted steps infer nothing, and a variable bound to
     * one of them takes no value from it, only what accepted steps in other
     * premises conclude for that variable. To stop all inference while bound
     * variables keep reading their premises, pass no accepted operators
     * instead of excluding every premise.
     */
    excludedPremiseIds?: ReadonlySet<string>
    /**
     * Premise IDs that a variable bound to one of them takes no value from,
     * while their own accepted steps still infer. `evaluateArgument` lists the
     * conclusion premise here when the reader rejected its root operator.
     * Premises in `excludedPremiseIds` are never read either and need not be
     * repeated.
     */
    unreadPremiseIds?: ReadonlySet<string>
    /**
     * Variable IDs dropped from the seed before closure runs. Used by the
     * attribution counterfactual: withhold an assertion, then recompute from
     * the remaining inputs rather than deleting a value after the fact.
     */
    withheldVariableIds?: ReadonlySet<string>
}

export interface TCoreValidityCheckOptions {
    /** Stop at first counterexample or continue exhaustively. */
    mode?: "firstCounterexample" | "exhaustive"
    /** Safety limit for the number of variables used in truth-table generation. */
    maxVariables?: number
    /** Safety limit for generated assignments checked before truncating. */
    maxAssignmentsChecked?: number
    /** Include full evaluation payloads for captured counterexamples. */
    includeCounterexampleEvaluations?: boolean
    /** Run evaluability validation before truth-table search. */
    validateFirst?: boolean
    /**
     * IDs to exclude from the 2^n enumeration. Used for axiomatic-bound
     * variables that are forced-true by the engine — they do not appear as
     * free choices in the truth-table search.
     */
    excludedVariableIds?: Set<string>
    /**
     * IDs that are fixed to `true` in every generated assignment. Typically
     * the same set as `excludedVariableIds` — axiomatic-bound variables are
     * both excluded from enumeration and pinned to `true` in each row.
     */
    forcedTrueVariableIds?: Set<string>
}

export interface TCoreCounterexample {
    /** Assignment under which the argument fails to preserve truth. */
    assignment: TCoreResolvedAssignment
    /** Full argument evaluation result for that assignment. */
    result: TCoreArgumentEvaluationResult
}

export interface TCoreValidityCheckResult {
    /** `false` means the validity check could not run to completion. */
    ok: boolean
    /** Validation output when `ok === false`. */
    validation?: TCoreValidationResult
    /** Validity result when known; may be omitted if truncated before conclusion. */
    isValid?: boolean
    /** Variable IDs used to generate the checked assignments. */
    checkedVariableIds?: string[]
    /** Total number of assignments evaluated (including inadmissible ones). */
    numAssignmentsChecked?: number
    /** Number of assignments satisfying all constraints. */
    numAdmissibleAssignments?: number
    /** Counterexamples found (one or many depending on mode/options). */
    counterexamples?: TCoreCounterexample[]
    /** `true` iff checking stopped due to a configured limit. */
    truncated?: boolean
}
