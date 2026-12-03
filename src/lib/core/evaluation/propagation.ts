import {
    isPremiseBound,
    type TCorePropositionalExpression,
} from "../../schemata/index.js"
import {
    CONTESTED,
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
import { resolveConsequentTarget } from "./consequent.js"

/**
 * Run inference to a fixed point over the conditionals the reader accepted,
 * filling in values for the variables the reader left unknown.
 *
 * Accepting a step says the reader agrees the relationship it states is
 * correct; it asserts no value. Only an accepted `implies` or `iff` is used to
 * infer, and only **forward**, from its antecedent (left side) to its
 * consequent (right side):
 *
 * - `A → B`: an antecedent with a true component writes `true` into `B`. A
 *   false antecedent writes nothing, and a false `B` writes nothing back into
 *   `A` — there is no modus tollens.
 * - `A ↔ B`: an antecedent that is not unknown writes its own value into
 *   `B`. Nothing flows from `B` back to `A`.
 *
 * An accepted `and`, `or`, `xor` or `not`, at any depth, infers nothing. A
 * consequent must be a variable or a negated variable, looked through formula
 * nodes (see `resolveConsequentTarget`); a negated one receives the opposite
 * value, and any other consequent receives nothing. Grammar rule `D-8`
 * reports such a premise. The antecedent may be compound: it is only ever
 * evaluated, never written.
 *
 * A rejection is not a truth value either: it strikes the premise it lives
 * in, and the caller excludes that premise here via
 * `options.excludedPremiseIds`, so nothing inside it contributes.
 *
 * **The reader's values always win.** Inference writes only into variables
 * the reader left unknown (absent, or an explicit `null`). A write into a
 * variable the reader assigned does nothing; `evaluateArgument` reports the
 * disagreement in `acceptanceConflicts` instead. Into any other variable, each
 * write **merges** — joins in the knowledge order — rather than overwriting or
 * declining, so two steps filling one unknown variable with opposite values
 * leave it `CONTESTED` instead of letting whichever ran first decide.
 *
 * The run is monotone and therefore order-independent: every trigger tests a
 * truth component, which only ever gains components; every write is a join
 * into a variable outside the reader's set; and that set is fixed before the
 * run starts and never changes during it. The rule must be "assigned by the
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
    return closeUnderAcceptedOperators(ctx, assignment, options).variables
}

/**
 * `propagateOperatorConstraints` plus the provenance of every value it saw or
 * produced. The two share one closure, so a tag is recorded where the value is
 * actually set rather than reconstructed afterwards.
 */
export function closeUnderAcceptedOperators(
    ctx: TArgumentEvaluationContext,
    assignment: TCoreExpressionAssignment,
    options?: TCorePropagationOptions
): {
    variables: TCoreResolvedVariableValues
    provenance: Record<string, TCoreVariableProvenance>
} {
    const vars: TCoreResolvedVariableValues = { ...assignment.variables }
    for (const variableId of options?.withheldVariableIds ?? []) {
        delete vars[variableId]
    }
    const opAssignments = assignment.operatorAssignments
    const excludedPremiseIds = options?.excludedPremiseIds

    // Every premise's expressions, indexed by id, for reading values. An
    // excluded premise is still read when a variable is bound to it, exactly
    // as premise evaluation reads it.
    const exprById = new Map<string, TCorePropositionalExpression>()
    // Expression id -> the premise it belongs to
    const premiseIdOf = new Map<string, string>()
    // Children lookup: parentId -> sorted children
    const childrenOf = new Map<string, TCorePropositionalExpression[]>()
    // The accepted steps may come only from premises not excluded.
    const inferringExpressions: TCorePropositionalExpression[] = []

    for (const pm of ctx.listPremises()) {
        const excluded = excludedPremiseIds?.has(pm.getId()) === true
        for (const expr of pm.getExpressions()) {
            exprById.set(expr.id, expr)
            premiseIdOf.set(expr.id, pm.getId())
            // Build children map using getChildExpressions for each operator/formula
            if (expr.type === "operator" || expr.type === "formula") {
                childrenOf.set(expr.id, pm.getChildExpressions(expr.id))
            }
            if (!excluded) inferringExpressions.push(expr)
        }
    }

    // Variables whose bound premise is being read, so a binding cycle (which
    // validation reports, but the exported closure may still be handed)
    // reads as unknown instead of recursing forever.
    const readingBoundVariableIds = new Set<string>()

    /**
     * The current value of a variable, read the way premise evaluation reads
     * it (`createPremiseBoundResolver`): a variable bound to a premise of
     * this argument takes that premise's value, evaluated over the current
     * values; any other variable is read from them directly. Reading a bound
     * premise is monotone in the knowledge order, as every connective is, so
     * a step that fires from such a variable never stops firing as the
     * closure learns more.
     */
    const readVariable = (variableId: string): TCoreQuadrivalentValue => {
        const variable = ctx.getVariable(variableId)
        if (
            variable === undefined ||
            !isPremiseBound(variable) ||
            variable.boundArgumentId !== ctx.argumentId
        ) {
            return vars[variableId] ?? null
        }
        const boundRoot = ctx
            .getPremise(variable.boundPremiseId)
            ?.getExpressions()
            .find((expr) => expr.parentId === null)
        if (
            boundRoot === undefined ||
            readingBoundVariableIds.has(variableId)
        ) {
            return null
        }
        readingBoundVariableIds.add(variableId)
        try {
            return resolveValue(boundRoot.id)
        } finally {
            readingBoundVariableIds.delete(variableId)
        }
    }

    /**
     * Resolve the current four-valued value of an expression subtree given the
     * current variable assignments. Does not force-accept nested operators —
     * evaluates them normally.
     */
    const resolveValue = (exprId: string): TCoreQuadrivalentValue => {
        const expr = exprById.get(exprId)
        if (!expr) return null

        if (expr.type === "variable") {
            return readVariable(expr.variableId)
        }

        if (expr.type === "formula") {
            const children = childrenOf.get(expr.id) ?? []
            return children.length > 0 ? resolveValue(children[0].id) : null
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
                    ? belnapNot(resolveValue(children[0].id))
                    : null
            case "and":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) => belnapAnd(acc, resolveValue(child.id)),
                    true
                )
            case "or":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) => belnapOr(acc, resolveValue(child.id)),
                    false
                )
            case "xor":
                return children.reduce<TCoreQuadrivalentValue>(
                    (acc, child) => belnapXor(acc, resolveValue(child.id)),
                    false
                )
            case "implies": {
                return children.length >= 2
                    ? belnapImplies(
                          resolveValue(children[0].id),
                          resolveValue(children[1].id)
                      )
                    : null
            }
            case "iff": {
                return children.length >= 2
                    ? belnapIff(
                          resolveValue(children[0].id),
                          resolveValue(children[1].id)
                      )
                    : null
            }
        }
    }

    /** Variable IDs in an expression subtree that currently hold a value. */
    const collectValuedVariableIds = (exprId: string): string[] => {
        const expr = exprById.get(exprId)
        if (!expr) return []
        if (expr.type === "variable") {
            return readVariable(expr.variableId) === null
                ? []
                : [expr.variableId]
        }
        return (childrenOf.get(expr.id) ?? []).flatMap((child) =>
            collectValuedVariableIds(child.id)
        )
    }

    // The variables the reader supplied a value for, after withholding.
    // Inference never writes into them, and the set is fixed for the whole
    // run: that is what keeps the closure monotone, and so order-independent.
    const readerAssigned = new Set<string>()
    for (const [varId, val] of Object.entries(vars)) {
        if (val !== null && val !== undefined) readerAssigned.add(varId)
    }

    /**
     * Every accepted step that contributed a component to a variable, keyed
     * by the step's expression and the truth component it wrote. A step is recorded each
     * time its rule fires, whether or not the merge changed anything, and the
     * record is overwritten — so at the fixed point every entry carries
     * `fromVariableIds` read off the converged state rather than off whatever
     * was known the first time the rule happened to run.
     */
    const contributions = new Map<
        string,
        Map<string, { step: TCoreDerivationStep; value: boolean }>
    >()

    /**
     * Write an inferred value through a consequent into its variable, and
     * record the step. A negated consequent receives the opposite value
     * (`CONTESTED` stays `CONTESTED`). A consequent that is not a variable or
     * a negated variable receives nothing, and neither does a variable the
     * reader assigned. Returns true iff the variable gained a truth component
     * it did not already have.
     */
    const writeConsequent = (
        consequent: TCorePropositionalExpression,
        value: TCoreQuadrivalentValue,
        step: TCoreDerivationStep
    ): boolean => {
        const target = resolveConsequentTarget(
            consequent,
            (parentId) => childrenOf.get(parentId) ?? []
        )
        if (target === undefined) return false
        if (readerAssigned.has(target.variableId)) return false
        const written = target.negated ? belnapNot(value) : value
        if (written === null) return false

        let byStep = contributions.get(target.variableId)
        if (!byStep) {
            byStep = new Map()
            contributions.set(target.variableId, byStep)
        }
        // One record per step and truth component, so a step that writes
        // `CONTESTED` is recorded as contributing both.
        for (const component of [true, false]) {
            if (
                component
                    ? hasTrueComponent(written)
                    : hasFalseComponent(written)
            ) {
                byStep.set(`${step.expressionId}|${String(component)}`, {
                    step,
                    value: component,
                })
            }
        }

        const current = vars[target.variableId] ?? null
        const merged = joinKnowledge(current, written)
        if (merged === current) return false
        vars[target.variableId] = merged
        return true
    }

    // Sweep the accepted conditionals until nothing changes; a rejection,
    // and every other accepted operator, infers nothing. Both triggers read a
    // truth *component* rather than an exact value, so each can only start
    // holding as the closure learns more, never stop.
    let changed = true
    while (changed) {
        changed = false

        for (const expr of inferringExpressions) {
            const exprId = expr.id
            if (expr.type !== "operator") continue
            if (expr.operator !== "implies" && expr.operator !== "iff") continue
            if (opAssignments[exprId] !== "accepted") continue

            const children = childrenOf.get(exprId) ?? []
            if (children.length < 2) continue
            const [antecedent, consequent] = children
            const antecedentValue = resolveValue(antecedent.id)
            const step: TCoreDerivationStep = {
                expressionId: exprId,
                premiseId: premiseIdOf.get(exprId)!,
                fromVariableIds: [
                    ...new Set(collectValuedVariableIds(antecedent.id)),
                ],
            }

            // `A → B` carries only the true component forward: a false `A`
            // says nothing about `B`. `A ↔ B` carries `A`'s whole value.
            const inferred: TCoreQuadrivalentValue =
                expr.operator === "implies"
                    ? hasTrueComponent(antecedentValue)
                        ? true
                        : null
                    : antecedentValue
            if (inferred === null) continue
            if (writeConsequent(consequent, inferred, step)) changed = true
        }
    }

    /** Stable step order, so provenance never depends on visitation order. */
    const sortSteps = (
        entries: { step: TCoreDerivationStep; value: boolean }[]
    ): TCoreDerivationStep[] =>
        [...entries]
            .sort(
                (a, b) =>
                    a.step.premiseId.localeCompare(b.step.premiseId) ||
                    a.step.expressionId.localeCompare(b.step.expressionId) ||
                    String(a.value).localeCompare(String(b.value))
            )
            .map((entry) => entry.step)

    const provenance: Record<string, TCoreVariableProvenance> = {}
    for (const varId of new Set([
        ...Object.keys(vars),
        ...contributions.keys(),
    ])) {
        const value = vars[varId] ?? null
        const steps = sortSteps([...(contributions.get(varId)?.values() ?? [])])
        if (value === CONTESTED) {
            provenance[varId] = {
                value,
                origin: "contested",
                contestedBy: steps,
            }
        } else if (readerAssigned.has(varId)) {
            provenance[varId] = { value, origin: "asserted" }
        } else if (value !== null && steps.length > 0) {
            provenance[varId] = {
                value,
                origin: "derived",
                derivedBy: steps[0],
            }
        } else {
            provenance[varId] = { value, origin: "unassigned" }
        }
    }

    return { variables: vars, provenance }
}
