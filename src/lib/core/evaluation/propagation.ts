import type { TCorePropositionalExpression } from "../../schemata/index.js"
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
import { getInternallyBoundPremiseId } from "./premise-resolver.js"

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
     * Resolve the current four-valued value of an expression subtree given the
     * current variable assignments. Does not force-accept nested operators —
     * evaluates them normally.
     */
    const resolveValue = (exprId: string): TCoreQuadrivalentValue => {
        const expr = exprById.get(exprId)
        if (!expr) return null

        if (expr.type === "variable") {
            return vars[expr.variableId] ?? null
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
            return (vars[expr.variableId] ?? null) === null
                ? []
                : [expr.variableId]
        }
        return (childrenOf.get(expr.id) ?? []).flatMap((child) =>
            collectValuedVariableIds(child.id)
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

    /** Join a value into a variable. Returns true iff the variable changed. */
    const joinInto = (
        variableId: string,
        value: TCoreQuadrivalentValue
    ): boolean => {
        const current = vars[variableId] ?? null
        const merged = joinKnowledge(current, value)
        if (merged === current) return false
        vars[variableId] = merged
        return true
    }

    /**
     * Join each premise-bound variable's premise, under the current values,
     * into the variable. Returns true iff any variable changed.
     */
    const readBoundPremises = (): boolean => {
        let anyChanged = false
        for (const [variableId, rootId] of boundRootIds) {
            if (rootId === undefined) continue
            if (joinInto(variableId, resolveValue(rootId))) anyChanged = true
        }
        return anyChanged
    }

    // A premise-bound variable the set values already decide is fixed for the
    // whole run too. Its value was worked out from values that never change,
    // and a connective that settles while some operands are unknown gives the
    // same answer whatever they become, so reading its premise again later
    // cannot contest it.
    let settling = true
    while (settling) settling = readBoundPremises()
    const settledByPremise = new Set(
        [...boundRootIds.keys()].filter((id) => (vars[id] ?? null) !== null)
    )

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
     * reader assigned or one whose premise the set values decide. Returns true
     * iff the variable gained a truth component it did not already have.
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
        if (
            readerAssigned.has(target.variableId) ||
            settledByPremise.has(target.variableId)
        ) {
            return false
        }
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

        return joinInto(target.variableId, written)
    }

    // Sweep the accepted conditionals until nothing changes; a rejection,
    // and every other accepted operator, infers nothing. Both triggers read a
    // truth *component* rather than an exact value, so each can only start
    // holding as the closure learns more, never stop.
    let changed = true
    while (changed) {
        changed = readBoundPremises()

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
        // A premise-bound variable no step wrote into has only its premise's
        // value, which the variables in that premise account for.
        if (boundRootIds.has(varId) && !contributions.has(varId)) continue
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
