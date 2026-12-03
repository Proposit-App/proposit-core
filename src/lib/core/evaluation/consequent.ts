import type { TCorePropositionalExpression } from "../../schemata/index.js"
import type { TCoreQuadrivalentValue } from "../../types/evaluation.js"
import { belnapNot, hasTrueComponent } from "./belnap.js"

/**
 * The variable an inference writes into, and whether the write is negated.
 */
export interface TConsequentTarget {
    /** The variable that side names. */
    variableId: string
    /** `true` when that side is `not` over the variable. */
    negated: boolean
}

/**
 * Walk down through `formula` (parenthesis) nodes. Returns `undefined` when a
 * formula node does not hold exactly one child.
 */
function lookThroughFormulas(
    expression: TCorePropositionalExpression,
    getChildren: (parentId: string) => readonly TCorePropositionalExpression[]
): TCorePropositionalExpression | undefined {
    let cursor: TCorePropositionalExpression | undefined = expression
    while (cursor?.type === "formula") {
        const children = getChildren(cursor.id)
        cursor = children.length === 1 ? children[0] : undefined
    }
    return cursor
}

/**
 * The variable an inference may write into through one side of an `implies` or
 * `iff`, or `undefined` when it may write into nothing there.
 *
 * A side qualifies when, looking through formula nodes, it is a variable or a
 * `not` over a variable. Anything else — a conjunction, a double negation, a
 * negated compound — receives no inferred value.
 */
export function resolveConsequentTarget(
    side: TCorePropositionalExpression,
    getChildren: (parentId: string) => readonly TCorePropositionalExpression[]
): TConsequentTarget | undefined {
    const inner = lookThroughFormulas(side, getChildren)
    if (inner === undefined) return undefined
    if (inner.type === "variable") {
        return { variableId: inner.variableId, negated: false }
    }
    if (inner.type !== "operator" || inner.operator !== "not") return undefined
    const operands = getChildren(inner.id)
    if (operands.length !== 1) return undefined
    const operand = lookThroughFormulas(operands[0], getChildren)
    if (operand?.type !== "variable") return undefined
    return { variableId: operand.variableId, negated: true }
}

/** One way an accepted conditional may carry a value. */
export interface TInferenceDirection {
    /** The side whose value is read. It may be compound. */
    source: TCorePropositionalExpression
    /** The side that receives a value. */
    receiver: TCorePropositionalExpression
    /** The variable in `receiver` that is written. */
    target: TConsequentTarget
}

/**
 * Every way an accepted conditional may carry a value: left to right for
 * `implies`, and into either side for `iff`, left to right first. A side that
 * is not a variable or a negated variable receives nothing, so the list can be
 * empty; such a premise infers nothing.
 *
 * The closure, grammar rule `D-8` and the `acceptanceConflicts` check all read
 * this list, so they cannot disagree about which premises infer.
 */
export function listInferenceDirections(
    root: TCorePropositionalExpression,
    getChildren: (parentId: string) => readonly TCorePropositionalExpression[]
): TInferenceDirection[] {
    if (root.type !== "operator") return []
    if (root.operator !== "implies" && root.operator !== "iff") return []
    const operands = getChildren(root.id)
    if (operands.length < 2) return []
    const [left, right] = operands
    const candidates =
        root.operator === "implies"
            ? [{ source: left, receiver: right }]
            : [
                  { source: left, receiver: right },
                  { source: right, receiver: left },
              ]
    return candidates.flatMap((candidate) => {
        const target = resolveConsequentTarget(candidate.receiver, getChildren)
        return target === undefined ? [] : [{ ...candidate, target }]
    })
}

/**
 * The value an accepted conditional carries when its source side has
 * `sourceValue`. `A → B` carries only the true component: a false `A` says
 * nothing about `B`. `A ↔ B` carries the whole value. A negated receiving side
 * gives its variable the opposite.
 */
export function inferThrough(
    operator: "implies" | "iff",
    sourceValue: TCoreQuadrivalentValue,
    target: TConsequentTarget
): TCoreQuadrivalentValue {
    const carried: TCoreQuadrivalentValue =
        operator === "iff"
            ? sourceValue
            : hasTrueComponent(sourceValue)
              ? true
              : null
    return target.negated ? belnapNot(carried) : carried
}

/**
 * The root a premise's inference reads: its root expression with formula
 * nodes looked through. Returns `undefined` for an empty premise or a
 * malformed formula node.
 */
export function resolveInferenceRoot(
    expressions: readonly TCorePropositionalExpression[],
    getChildren: (parentId: string) => readonly TCorePropositionalExpression[]
): TCorePropositionalExpression | undefined {
    const root = expressions.find((expression) => expression.parentId === null)
    return root === undefined
        ? undefined
        : lookThroughFormulas(root, getChildren)
}
