import type { TCorePropositionalExpression } from "../../schemata/index.js"
import {
    CONTESTED,
    type TCoreContestingStep,
    type TCoreDerivationStep,
    type TCoreExpressionAssignment,
    type TCorePropagationOptions,
    type TCoreQuadrivalentValue,
    type TCoreResolvedVariableValues,
    type TCoreVariableProvenance,
} from "../../types/evaluation.js"
import type { TArgumentEvaluationContext } from "./argument-evaluation.js"
import {
    belnapAnd,
    belnapNot,
    belnapOr,
    belnapXor,
    belnapImplies,
    belnapIff,
    hasFalseComponent,
    hasTrueComponent,
    joinKnowledge,
} from "./belnap.js"
import { inferThrough, listInferenceDirections } from "./consequent.js"
import { getInternallyBoundPremiseId } from "./premise-resolver.js"

/** One truth component (told true, or told false) of one variable. */
interface TTruthComponent {
    variableId: string
    component: boolean
}

/** A value an accepted conditional gives a variable. */
interface TInferredWrite {
    variableId: string
    value: TCoreQuadrivalentValue
    step: TCoreDerivationStep
}

/** A value with one truth component taken away. */
function withoutComponent(
    value: TCoreQuadrivalentValue,
    component: boolean
): TCoreQuadrivalentValue {
    if (value === CONTESTED) return !component
    return value === component ? null : value
}

/** Stable step order, so provenance never depends on visiting order. */
function compareSteps(
    a: { premiseId: string; expressionId: string },
    b: { premiseId: string; expressionId: string }
): number {
    return (
        a.premiseId.localeCompare(b.premiseId) ||
        a.expressionId.localeCompare(b.expressionId)
    )
}

/**
 * Run inference to a fixed point over the conditionals the reader accepted,
 * filling in values for the variables the reader left unknown.
 *
 * Accepting a step says the reader agrees the relationship it states is
 * correct; it asserts no value. Only an accepted `implies` or `iff` is used to
 * infer:
 *
 * - `A → B`, left to right only: an `A` with a true component writes `true`
 *   into `B`. A false `A` writes nothing, and a false `B` writes nothing back
 *   into `A` — there is no modus tollens.
 * - `A ↔ B`, in both directions: a side that is not unknown writes its own
 *   value into the other side.
 *
 * An accepted `and`, `or`, `xor` or `not`, at any depth, infers nothing. The
 * side that receives a value must be a variable or a negated variable, looked
 * through formula nodes (see `listInferenceDirections`); a negated one receives
 * the opposite value, and any other side receives nothing. Grammar rule `D-8`
 * reports a premise with no side to write into. A compound side is only ever
 * evaluated, never written.
 *
 * A rejection is not a truth value either: it strikes the premise it lives
 * in, and the caller excludes that premise here via
 * `options.excludedPremiseIds`, so nothing inside it contributes, and a
 * variable bound to it takes nothing from it. A conclusion premise whose root
 * is rejected is not struck, so the caller lists it in
 * `options.unreadPremiseIds` instead, which stops only the second.
 *
 * **The reader's values always win.** Inference writes only into variables
 * the reader left unknown (absent, or an explicit `null`). A write into a
 * variable the reader assigned does nothing; `evaluateArgument` reports the
 * disagreement in `acceptanceConflicts` instead. Into any other variable, each
 * write **merges** — joins in the knowledge order — rather than overwriting or
 * declining, so two steps filling one unknown variable with opposite values
 * leave it `CONTESTED` instead of letting whichever ran first decide.
 *
 * A variable bound to a premise of this argument has one value, which the
 * result carries in `variables` like any other. When the set values alone
 * decide its premise, it takes that value and no step writes into it.
 * Otherwise its value joins its premise's current value with whatever accepted
 * steps write into it. When its premise is excluded or unread, only what
 * accepted steps write counts. Nothing flows from it back into its premise's variables, and a
 * value seeded on it is ignored.
 *
 * The run is monotone and therefore order-independent: every trigger tests a
 * truth component, which only ever gains components; every write is a join
 * into a variable outside the reader's set; and that set is fixed before the
 * run starts and never changes during it, as are the premise-bound variables
 * the set values decide. The rule must be "assigned by the
 * reader", never "not yet derived" — letting the first derived value win
 * would make the result depend on the order premises are visited in, and
 * attribution's counterfactual (withhold an assertion, re-close, ask again)
 * depends on one answer.
 *
 * Axiomatic-bound variables are forced to `true` by `ArgumentEngine`'s
 * pre-pass before this function runs, so they are in the reader's set:
 * inference never contests an axiom.
 */
export function propagateOperatorConstraints(
    ctx: TArgumentEvaluationContext,
    assignment: TCoreExpressionAssignment,
    options?: TCorePropagationOptions
): TCoreResolvedVariableValues {
    return runClosure(ctx, assignment, options).variables
}

/**
 * `propagateOperatorConstraints` plus the provenance of every value it saw or
 * produced. A value's provenance names the step that gave it first, and a
 * contested value's names every step that gave one of its halves. Neither ever
 * names a step that only hands the value back, as an `iff` can.
 */
export function closeUnderAcceptedOperators(
    ctx: TArgumentEvaluationContext,
    assignment: TCoreExpressionAssignment,
    options?: TCorePropagationOptions
): {
    variables: TCoreResolvedVariableValues
    provenance: Record<string, TCoreVariableProvenance>
} {
    const { variables, explain } = runClosure(ctx, assignment, options)
    return { variables, provenance: explain() }
}

/**
 * The closure itself. `explain` works out the provenance, which a caller that
 * wants only the values can skip.
 */
function runClosure(
    ctx: TArgumentEvaluationContext,
    assignment: TCoreExpressionAssignment,
    options?: TCorePropagationOptions
): {
    variables: TCoreResolvedVariableValues
    explain: () => Record<string, TCoreVariableProvenance>
} {
    const vars: TCoreResolvedVariableValues = { ...assignment.variables }
    for (const variableId of options?.withheldVariableIds ?? []) {
        delete vars[variableId]
    }
    const opAssignments = assignment.operatorAssignments
    const excludedPremiseIds = options?.excludedPremiseIds

    // Every premise's expressions, indexed by id. An excluded premise is
    // indexed too, because the variables it names still need their values: the
    // caller evaluates and reports that premise.
    const exprById = new Map<string, TCorePropositionalExpression>()
    // Premise id -> its root expression's id, for premises a variable bound to
    // them may read. A variable bound to any other premise reads nothing.
    const rootIdOf = new Map<string, string>()
    // Expression id -> the premise it belongs to
    const premiseIdOf = new Map<string, string>()
    // Children lookup: parentId -> sorted children
    const childrenOf = new Map<string, TCorePropositionalExpression[]>()
    // The accepted steps may come only from premises not excluded.
    const inferringExpressions: TCorePropositionalExpression[] = []

    for (const pm of ctx.listPremises()) {
        const excluded = excludedPremiseIds?.has(pm.getId()) === true
        const unread =
            excluded || options?.unreadPremiseIds?.has(pm.getId()) === true
        for (const expr of pm.getExpressions()) {
            exprById.set(expr.id, expr)
            if (expr.parentId === null && !unread) {
                rootIdOf.set(pm.getId(), expr.id)
            }
            premiseIdOf.set(expr.id, pm.getId())
            // Build children map using getChildExpressions for each operator/formula
            if (expr.type === "operator" || expr.type === "formula") {
                childrenOf.set(expr.id, pm.getChildExpressions(expr.id))
            }
            if (!excluded) inferringExpressions.push(expr)
        }
    }

    /**
     * Resolve the four-valued value of an expression subtree under the given
     * variable values. Does not force-accept nested operators —
     * evaluates them normally.
     */
    const resolveValue = (
        exprId: string,
        values: TCoreResolvedVariableValues
    ): TCoreQuadrivalentValue => {
        const expr = exprById.get(exprId)
        if (!expr) return null

        if (expr.type === "variable") {
            return values[expr.variableId] ?? null
        }

        if (expr.type === "formula") {
            const children = childrenOf.get(expr.id) ?? []
            return children.length > 0
                ? resolveValue(children[0].id, values)
                : null
        }

        // operator
        const op = expr.operator
        const children = childrenOf.get(expr.id) ?? []

        // Arity is guarded rather than assumed: this function is reachable
        // from the exported closure, which a caller may hand a tree that
        // never passed `validateEvaluability()`.
        switch (op) {
            case "not":
                return children.length > 0
                    ? belnapNot(resolveValue(children[0].id, values))
                    : null
            case "and":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) =>
                        belnapAnd(acc, resolveValue(child.id, values)),
                    true
                )
            case "or":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) =>
                        belnapOr(acc, resolveValue(child.id, values)),
                    false
                )
            case "xor":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) =>
                        belnapXor(acc, resolveValue(child.id, values)),
                    false
                )
            case "implies": {
                return children.length >= 2
                    ? belnapImplies(
                          resolveValue(children[0].id, values),
                          resolveValue(children[1].id, values)
                      )
                    : null
            }
            case "iff": {
                return children.length >= 2
                    ? belnapIff(
                          resolveValue(children[0].id, values),
                          resolveValue(children[1].id, values)
                      )
                    : null
            }
        }
    }

    /** Variable IDs in an expression subtree that hold a value. */
    const collectValuedVariableIds = (
        exprId: string,
        values: TCoreResolvedVariableValues
    ): string[] => {
        const expr = exprById.get(exprId)
        if (!expr) return []
        if (expr.type === "variable") {
            return (values[expr.variableId] ?? null) === null
                ? []
                : [expr.variableId]
        }
        return (childrenOf.get(expr.id) ?? []).flatMap((child) =>
            collectValuedVariableIds(child.id, values)
        )
    }

    // Each named variable bound to a premise of this argument, with that
    // premise's root (absent when the premise is empty or not read). Its value
    // comes from the premise and from inference, so a value seeded on the
    // variable itself is dropped.
    const boundRootIds = new Map<string, string | undefined>()
    for (const expr of exprById.values()) {
        if (expr.type !== "variable" || boundRootIds.has(expr.variableId)) {
            continue
        }
        const premiseId = getInternallyBoundPremiseId(ctx, expr.variableId)
        if (premiseId === undefined) continue
        boundRootIds.set(expr.variableId, rootIdOf.get(premiseId))
        delete vars[expr.variableId]
    }

    // The variables the reader supplied a value for, after withholding.
    // Inference never writes into them, and the set is fixed for the whole
    // run: that is what keeps the closure monotone, and so order-independent.
    const readerAssigned = new Set<string>()
    for (const [varId, val] of Object.entries(vars)) {
        if (val !== null && val !== undefined) readerAssigned.add(varId)
    }

    /**
     * Join a value into a variable. Returns true iff the variable changed.
     * `keptOut` names one truth component of one variable to drop.
     */
    const joinInto = (
        values: TCoreResolvedVariableValues,
        variableId: string,
        value: TCoreQuadrivalentValue,
        keptOut?: TTruthComponent
    ): boolean => {
        const allowed =
            keptOut?.variableId === variableId
                ? withoutComponent(value, keptOut.component)
                : value
        const current = values[variableId] ?? null
        const merged = joinKnowledge(current, allowed)
        if (merged === current) return false
        values[variableId] = merged
        return true
    }

    /** Each premise-bound variable's value as its premise alone gives it. */
    const readBoundPremises = (
        values: TCoreResolvedVariableValues
    ): { variableId: string; value: TCoreQuadrivalentValue }[] =>
        [...boundRootIds].map(([variableId, rootId]) => ({
            variableId,
            value: rootId === undefined ? null : resolveValue(rootId, values),
        }))

    // A premise-bound variable the set values already decide is fixed for the
    // whole run too. Its value was worked out from values that never change,
    // and a connective that settles while some operands are unknown gives the
    // same answer whatever they become, so reading its premise again later
    // cannot contest it.
    let settling = true
    while (settling) {
        settling = false
        for (const { variableId, value } of readBoundPremises(vars)) {
            if (joinInto(vars, variableId, value)) settling = true
        }
    }
    const settledByPremise = new Set(
        [...boundRootIds.keys()].filter((id) => (vars[id] ?? null) !== null)
    )

    // Every way an accepted conditional may write into a variable that is
    // neither the reader's nor settled, in a stable order. A rejection, and
    // every other accepted operator, infers nothing.
    const inferences = inferringExpressions
        .flatMap((expr) => {
            if (expr.type !== "operator") return []
            const { operator } = expr
            if (operator !== "implies" && operator !== "iff") return []
            if (opAssignments[expr.id] !== "accepted") return []
            return listInferenceDirections(
                expr,
                (parentId) => childrenOf.get(parentId) ?? []
            ).map(({ source, target }) => ({
                operator,
                source,
                target,
                expressionId: expr.id,
                premiseId: premiseIdOf.get(expr.id)!,
            }))
        })
        .filter(
            ({ target }) =>
                !readerAssigned.has(target.variableId) &&
                !settledByPremise.has(target.variableId)
        )
        .sort(compareSteps)

    /** What every accepted conditional writes under the given values. */
    const inferFrom = (values: TCoreResolvedVariableValues): TInferredWrite[] =>
        inferences.flatMap(
            ({ operator, source, target, expressionId, premiseId }) => {
                const value = inferThrough(
                    operator,
                    resolveValue(source.id, values),
                    target
                )
                if (value === null) return []
                const fromVariableIds = [
                    ...new Set(collectValuedVariableIds(source.id, values)),
                ].filter((id) => id !== target.variableId)
                return [
                    {
                        variableId: target.variableId,
                        value,
                        step: { expressionId, premiseId, fromVariableIds },
                    },
                ]
            }
        )

    /**
     * Run every rule until nothing changes. Each round reads the values as
     * they stood at its start and applies all its writes together, so the
     * round a value first appears in does not depend on the order premises
     * are visited in. `firstSteps` records the step that gave each value in
     * that round.
     */
    const runToFixedPoint = (
        keptOut?: TTruthComponent
    ): {
        values: TCoreResolvedVariableValues
        firstSteps: Map<string, TCoreDerivationStep>
    } => {
        const values = { ...vars }
        const firstSteps = new Map<string, TCoreDerivationStep>()
        let changed = true
        while (changed) {
            changed = false
            const premiseReads = readBoundPremises(values)
            const writes = inferFrom(values)
            for (const { variableId, step } of writes) {
                if (
                    (values[variableId] ?? null) === null &&
                    !firstSteps.has(variableId)
                ) {
                    firstSteps.set(variableId, step)
                }
            }
            for (const { variableId, value } of [...premiseReads, ...writes]) {
                if (joinInto(values, variableId, value, keptOut)) changed = true
            }
        }
        return { values, firstSteps }
    }

    /**
     * The steps behind a contested variable. For each truth component, run
     * again with that component kept out of the variable: a step that still
     * gives it does not owe it to the variable itself.
     */
    const listContestingSteps = (variableId: string): TCoreContestingStep[] => {
        const steps = new Map<string, TCoreContestingStep>()
        for (const component of [true, false]) {
            const { values } = runToFixedPoint({ variableId, component })
            for (const write of inferFrom(values)) {
                if (write.variableId !== variableId) continue
                if (
                    !(component
                        ? hasTrueComponent(write.value)
                        : hasFalseComponent(write.value))
                ) {
                    continue
                }
                const { expressionId, premiseId, fromVariableIds } = write.step
                const earlier = steps.get(expressionId)
                steps.set(expressionId, {
                    expressionId,
                    premiseId,
                    fromVariableIds: [
                        ...new Set([
                            ...(earlier?.fromVariableIds ?? []),
                            ...fromVariableIds,
                        ]),
                    ],
                    inferredValue:
                        earlier === undefined ||
                        earlier.inferredValue === component
                            ? component
                            : CONTESTED,
                })
            }
        }
        return [...steps.values()].sort(compareSteps)
    }

    const { values: variables, firstSteps } = runToFixedPoint()

    const explain = (): Record<string, TCoreVariableProvenance> => {
        const provenance: Record<string, TCoreVariableProvenance> = {}
        for (const [variableId, value] of Object.entries(variables)) {
            if (value === CONTESTED) {
                const contestedBy = listContestingSteps(variableId)
                // A premise-bound variable no step contested has only its
                // premise's value, which the variables in that premise
                // account for.
                if (boundRootIds.has(variableId) && contestedBy.length === 0) {
                    continue
                }
                provenance[variableId] = {
                    value,
                    origin: "contested",
                    contestedBy,
                }
                continue
            }
            const derivedBy = firstSteps.get(variableId)
            if (readerAssigned.has(variableId)) {
                provenance[variableId] = { value, origin: "asserted" }
            } else if (derivedBy !== undefined) {
                provenance[variableId] = { value, origin: "derived", derivedBy }
            } else if (!boundRootIds.has(variableId)) {
                provenance[variableId] = { value, origin: "unassigned" }
            }
        }
        return provenance
    }

    return { variables, explain }
}
