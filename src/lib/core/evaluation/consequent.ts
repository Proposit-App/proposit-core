import type { TCorePropositionalExpression } from "../../schemata/index.js"

/**
 * The variable an inference writes into, and whether the write is negated.
 */
export interface TConsequentTarget {
    /** The variable the consequent names. */
    variableId: string
    /** `true` when the consequent is `not` over the variable. */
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
 * The variable an accepted `implies` or `iff` may write into through its
 * consequent (the right side), or `undefined` when it may write into nothing.
 *
 * A consequent qualifies when, looking through formula nodes, it is a variable
 * or a `not` over a variable. Anything else — a conjunction, a double
 * negation, a negated compound — receives no inferred value. Grammar rule
 * `D-8` reports such a consequent, and evaluation's conflict check uses the
 * same definition, so the three can never disagree about which premises
 * infer.
 */
export function resolveConsequentTarget(
    consequent: TCorePropositionalExpression,
    getChildren: (parentId: string) => readonly TCorePropositionalExpression[]
): TConsequentTarget | undefined {
    const inner = lookThroughFormulas(consequent, getChildren)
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
