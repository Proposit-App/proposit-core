import { isPremiseBound } from "../../schemata/index.js"
import type {
    TCoreQuadrivalentValue,
    TCoreResolvedAssignment,
} from "../../types/evaluation.js"
import type { TArgumentEvaluationContext } from "./argument-evaluation.js"

/**
 * The premise of this argument a variable is bound to, or `undefined` for any
 * other variable. Evaluation takes such a variable's value from that premise
 * and from inference, and ignores a value assigned to the variable itself.
 */
export function getInternallyBoundPremiseId(
    ctx: TArgumentEvaluationContext,
    variableId: string
): string | undefined {
    const variable = ctx.getVariable(variableId)
    return variable !== undefined &&
        isPremiseBound(variable) &&
        variable.boundArgumentId === ctx.argumentId
        ? variable.boundPremiseId
        : undefined
}

/**
 * Build a resolver that lazily evaluates internally premise-bound variables
 * by evaluating their bound premise's expression tree under the same
 * assignment. Claim-bound and externally-bound variables are read straight
 * from the assignment.
 *
 * It infers nothing, so it is for the satisfiability search only. After
 * inference has run, a premise-bound variable's value is in the closure's
 * result, which includes what accepted steps concluded for it.
 *
 * A premise-bound variable in `freeVariableIds` is read from the assignment
 * instead, so its premise has no part in the result.
 *
 * Results are cached per variable for the resolver's lifetime, so one resolver
 * belongs to one assignment — a counterfactual re-close needs its own.
 */
export function createPremiseBoundResolver(
    ctx: TArgumentEvaluationContext,
    assignment: TCoreResolvedAssignment,
    freeVariableIds?: ReadonlySet<string>
): (variableId: string) => TCoreQuadrivalentValue {
    const cache = new Map<string, TCoreQuadrivalentValue>()
    const resolver = (variableId: string): TCoreQuadrivalentValue => {
        if (cache.has(variableId)) {
            return cache.get(variableId)!
        }
        const boundPremiseId = getInternallyBoundPremiseId(ctx, variableId)
        if (
            boundPremiseId === undefined ||
            freeVariableIds?.has(variableId) === true
        ) {
            return assignment.variables[variableId] ?? null
        }
        const boundPremise = ctx.getPremise(boundPremiseId)
        if (!boundPremise) {
            cache.set(variableId, null)
            return null
        }
        const premiseResult = boundPremise.evaluate(assignment, { resolver })
        const value = premiseResult?.rootValue ?? null
        cache.set(variableId, value)
        return value
    }
    return resolver
}
