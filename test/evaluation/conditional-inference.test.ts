// Accepting a step says the reader agrees the relationship it states is
// correct; it asserts no value. Only an accepted `implies` or `iff` is used to
// infer, only left to right, and only into a variable the reader left unknown.
// When the reader's own values conflict with a premise they accepted, the
// result lists the conflict in `acceptanceConflicts` instead of changing the
// reader's value.

import { describe, expect, it } from "vitest"
import type {
    TArgumentEvaluationContext,
    TEvaluablePremise,
} from "../../src/lib/core/evaluation/argument-evaluation.js"
import {
    canonicalizeOperatorAssignments,
    closeUnderAcceptedOperators,
    EVALUATION_RULES_VERSION,
} from "../../src/lib/index.js"
import type { ArgumentEngine } from "../../src/lib/index.js"
import { isClaimBound } from "../../src/lib/schemata/index.js"
import {
    CONTESTED,
    type TCoreArgumentEvaluationOptions,
    type TCoreArgumentEvaluationResult,
    type TCoreOperatorAssignment,
} from "../../src/lib/types/evaluation.js"
import {
    and,
    buildArgument,
    iff,
    implies,
    not,
    or,
    v,
    xor,
    type TBuildArgumentInput,
    type TBuiltArgument,
    type TNode,
} from "./fixtures.js"

type TReader = Record<string, boolean | null>
type TDecisions = Record<string, TCoreOperatorAssignment>

function contextOf(engine: ArgumentEngine): TArgumentEvaluationContext {
    return {
        argumentId: engine.getArgument().id,
        conclusionPremiseId: engine.getRoleState().conclusionPremiseId,
        getConclusionPremise: () =>
            engine.getConclusionPremise() as TEvaluablePremise | undefined,
        listSupportingPremises: () =>
            engine.listSupportingPremises() as TEvaluablePremise[],
        listPremises: () => engine.listPremises() as TEvaluablePremise[],
        getVariable: (id) => engine.getVariable(id),
        getPremise: (id) =>
            engine.getPremise(id) as TEvaluablePremise | undefined,
        validateEvaluability: () => engine.validateEvaluability(),
    }
}

/** The decisions a whole-premise decision on each listed premise produces. */
function wholePremise(
    built: TBuiltArgument,
    premiseIds: string[],
    decision: TCoreOperatorAssignment = "accepted"
): TDecisions {
    return canonicalizeOperatorAssignments(contextOf(built.engine), {
        premiseScope: Object.fromEntries(
            premiseIds.map((premiseId) => [premiseId, decision])
        ),
    })
}

/** Every premise, the conclusion included, accepted as a whole premise. */
function acceptEverything(built: TBuiltArgument): TDecisions {
    return wholePremise(built, [built.conclusionPremiseId, ...built.premiseIds])
}

function evaluate(
    built: TBuiltArgument,
    reader: TReader,
    decisions: TDecisions = acceptEverything(built),
    options?: TCoreArgumentEvaluationOptions
): TCoreArgumentEvaluationResult {
    return built.engine.evaluate(
        {
            variables: Object.fromEntries(
                Object.entries(reader).map(([name, value]) => [
                    built.variableId(name),
                    value,
                ])
            ),
            operatorAssignments: decisions,
        },
        options
    )
}

/** The claim name a test gave a variable. */
function nameOf(built: TBuiltArgument, variableId: string): string {
    const variable = built.engine.getVariable(variableId)
    return variable !== undefined && isClaimBound(variable)
        ? variable.claimId.replace(/^claim-/, "")
        : variableId
}

/** The id of the expression at `position` under `parentId`. */
function childOf(
    built: TBuiltArgument,
    premiseId: string,
    parentId: string,
    position = 0
): string {
    return built.engine.getPremise(premiseId)!.getChildExpressions(parentId)[
        position
    ].id
}

/** The four facts every case row reports. */
function outcome(
    built: TBuiltArgument,
    result: TCoreArgumentEvaluationResult
): {
    conclusionTrue: unknown
    assertedByReader: unknown
    reachedWithoutAssertion: unknown
    contested: string[]
} {
    expect(result.ok).toBe(true)
    return {
        conclusionTrue: result.conclusionTrue,
        assertedByReader: result.conclusionAttribution?.assertedByReader,
        reachedWithoutAssertion:
            result.conclusionAttribution?.reachedWithoutAssertion,
        contested: (result.contestedVariableIds ?? [])
            .map((id) => nameOf(built, id))
            .sort(),
    }
}

function d8Violations(built: TBuiltArgument): { expressionId?: string }[] {
    return built.engine
        .validate("derivable")
        .filter((violation) => violation.code === "D-8")
}

/** The value evaluation settled on for a named variable. */
function valueOf(
    built: TBuiltArgument,
    result: TCoreArgumentEvaluationResult,
    name: string
): unknown {
    return result.propagatedVariableValues?.[built.variableId(name)]
}

describe("the case table", () => {
    it("an accepted conjunction conclusion is not true on its own", () => {
        const built = buildArgument({
            conclusion: and(v("Q"), v("R")),
            premises: [implies(v("M"), v("N"))],
        })
        const result = evaluate(built, {})
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        // The accepted conditional could infer, so attribution is computed.
        expect(result.claimAttribution).toEqual({})
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted negation conclusion forces nothing", () => {
        const built = buildArgument({ conclusion: not(v("C")) })
        const result = evaluate(
            built,
            {},
            { [built.conclusionRootId]: "accepted" }
        )
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted conjunction premise does not make its operands true", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [and(v("Q"), v("R"))],
        })
        const result = evaluate(built, {})
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted premise the reader's values make false is listed, and nothing is forced", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [and(not(v("C")), v("Q"))],
        })
        const result = evaluate(built, { C: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseFalse",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
            },
        ])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("a compound consequent is reported by D-8, with nothing given", () => {
        const built = buildArgument({
            conclusion: v("C"),
            premises: [implies(v("A"), and(v("B"), v("C")))],
        })
        const result = evaluate(built, {})
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseInert",
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0],
                    1
                ),
            },
        ])
        expect(result.unresolvedAcceptances).toEqual([])
        expect(d8Violations(built)).toEqual([
            expect.objectContaining({
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0],
                    1
                ),
            }),
        ])
    })

    it("a premise with a compound consequent infers nothing even when it fires", () => {
        const built = buildArgument({
            conclusion: v("C"),
            premises: [implies(v("A"), and(v("B"), v("C")))],
        })
        const result = evaluate(built, { A: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(valueOf(built, result, "B")).toBeNull()
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseInert",
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0],
                    1
                ),
            },
        ])
        expect(result.unresolvedAcceptances).toEqual([])
        expect(d8Violations(built)).toHaveLength(1)
    })

    it("modus ponens still reaches the conclusion", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [implies(v("P"), v("Q"))],
        })
        const result = evaluate(built, { P: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a rejected premise is struck and lists no conflict", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [and(v("Q"), v("R"))],
        })
        const result = evaluate(
            built,
            {},
            wholePremise(built, built.premiseIds, "rejected")
        )
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.struckPremiseIds).toEqual(built.premiseIds)
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("an inference never overrides the reader's value; the conflict is listed", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(v("A"), v("B"))],
        })
        const result = evaluate(built, { A: true, B: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: false,
            assertedByReader: true,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(result.supportingPremises?.[0].rootValue).toBe(false)
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
                variableId: built.variableId("B"),
                assignedValue: false,
                inferredValue: true,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("A")],
            },
        ])
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted disjunction does not infer its other operand", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [or(v("P"), v("Q"))],
        })
        const result = evaluate(built, { P: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted exclusive disjunction does not infer its other operand", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [xor(v("P"), v("Q"))],
        })
        const result = evaluate(built, { P: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted disjunction the reader's values make false is listed, not contested", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [or(v("P"), v("Q"))],
        })
        const result = evaluate(built, { P: false, Q: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: false,
            assertedByReader: true,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseFalse",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
            },
        ])
        expect(result.claimAttribution).toBeUndefined()
        expect(d8Violations(built)).toEqual([])
    })

    it("a negated consequent gives its variable the opposite value", () => {
        const built = buildArgument({
            conclusion: not(v("C")),
            premises: [implies(v("A"), not(v("C")))],
        })
        const result = evaluate(built, { A: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(valueOf(built, result, "C")).toBe(false)
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a contradictory premise set infers nothing until the contradiction is rejected", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [implies(v("P"), v("Q")), v("P"), not(v("P"))],
        })
        const suppressed = evaluate(built, { P: true })
        expect(outcome(built, suppressed)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(suppressed.acceptanceConflicts).toEqual([])

        const rejected = evaluate(
            built,
            { P: true },
            { ...acceptEverything(built), [built.rootIds[2]]: "rejected" }
        )
        expect(outcome(built, rejected)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(rejected.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a rejected relationship between two true claims is struck, and the conclusion is the reader's", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(v("A"), v("B"))],
        })
        const result = evaluate(
            built,
            { A: true, B: true },
            wholePremise(built, built.premiseIds, "rejected")
        )
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: true,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.struckPremiseIds).toEqual(built.premiseIds)
        expect(result.survivingSupportingPremiseCount).toBe(0)
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a chain infers forward and lists the reader's value it disagrees with", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [implies(v("P"), v("Q")), implies(v("Q"), v("R"))],
        })
        const result = evaluate(built, { P: true, R: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[1],
                expressionId: built.rootIds[1],
                variableId: built.variableId("R"),
                assignedValue: false,
                inferredValue: true,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("Q")],
            },
        ])
        expect(d8Violations(built)).toEqual([])
    })

    it("an accepted conditional does not make its compound antecedent true", () => {
        const built = buildArgument({
            conclusion: v("C"),
            premises: [implies(and(v("A"), v("B")), v("C"))],
        })
        const result = evaluate(built, {})
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("two inferences that fill one unknown variable both ways contest it", () => {
        const built = buildArgument({
            conclusion: v("C"),
            premises: [implies(v("A"), v("C")), implies(v("A"), not(v("C")))],
        })
        const result = evaluate(built, { A: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: CONTESTED,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: ["C"],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a biconditional carries its left side's value to the right", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [iff(v("A"), v("B"))],
        })
        expect(outcome(built, evaluate(built, { A: true }))).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        const leftFalse = evaluate(built, { A: false })
        expect(outcome(built, leftFalse)).toEqual({
            conclusionTrue: false,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(leftFalse.acceptanceConflicts).toEqual([])
        expect(d8Violations(built)).toEqual([])
    })

    it("a biconditional does not carry its right side back; the unresolved left side is listed", () => {
        const built = buildArgument({
            conclusion: v("A"),
            premises: [iff(v("A"), v("B"))],
        })
        const result = evaluate(built, { B: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([
            {
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0]
                ),
                variableIds: [built.variableId("A")],
                neededValue: true,
            },
        ])
        expect(d8Violations(built)).toEqual([])
    })

    it("a false consequent does not make the antecedent false; the unresolved antecedent is listed", () => {
        const built = buildArgument({
            conclusion: v("A"),
            premises: [implies(v("A"), v("B"))],
        })
        const result = evaluate(built, { B: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: null,
            assertedByReader: false,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([
            {
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0]
                ),
                variableIds: [built.variableId("A")],
                neededValue: false,
            },
        ])
        expect(d8Violations(built)).toEqual([])
    })

    it("an unresolved compound antecedent is one entry naming the whole left side", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(and(v("A"), v("C")), v("B"))],
        })
        const result = evaluate(built, { B: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: false,
            assertedByReader: true,
            reachedWithoutAssertion: false,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([
            {
                premiseId: built.premiseIds[0],
                expressionId: childOf(
                    built,
                    built.premiseIds[0],
                    built.rootIds[0]
                ),
                variableIds: [built.variableId("A"), built.variableId("C")],
                neededValue: false,
            },
        ])
        expect(d8Violations(built)).toEqual([])
    })
})

describe("an accepted step that is not a conditional derives nothing", () => {
    /**
     * Evaluate twice, with and without one operator's acceptance on top of
     * `baseline`, and require the acceptance to change nothing.
     */
    function expectAcceptanceDerivesNothing(
        input: TBuildArgumentInput,
        reader: TReader,
        pickOperator: (built: TBuiltArgument) => string,
        baseline: (built: TBuiltArgument) => TDecisions = () => ({})
    ): void {
        const built = buildArgument(input)
        const operatorId = pickOperator(built)
        const without = evaluate(built, reader, baseline(built))
        const withAcceptance = evaluate(built, reader, {
            ...baseline(built),
            [operatorId]: "accepted",
        })
        expect(withAcceptance.propagatedVariableValues).toEqual(
            without.propagatedVariableValues
        )
        const namedSteps = Object.values(
            withAcceptance.variableProvenance ?? {}
        ).flatMap((entry) => [
            ...(entry.derivedBy ? [entry.derivedBy] : []),
            ...(entry.contestedBy ?? []),
        ])
        expect(namedSteps.map((step) => step.expressionId)).not.toContain(
            operatorId
        )
    }

    const rootOf = (built: TBuiltArgument): string => built.rootIds[0]
    const antecedentOf = (built: TBuiltArgument): string =>
        childOf(built, built.premiseIds[0], built.rootIds[0])
    const secondOperandOf = (built: TBuiltArgument): string =>
        childOf(built, built.premiseIds[0], built.rootIds[0], 1)
    const acceptRoot = (built: TBuiltArgument): TDecisions => ({
        [built.rootIds[0]]: "accepted",
    })

    const shapes: { name: string; tree: TNode; reader: TReader }[] = [
        { name: "not", tree: not(v("A")), reader: {} },
        { name: "and", tree: and(v("A"), v("B")), reader: {} },
        { name: "or", tree: or(v("A"), v("B")), reader: { A: false } },
        { name: "xor", tree: xor(v("A"), v("B")), reader: { A: false } },
    ]

    for (const shape of shapes) {
        it(`at a premise root: ${shape.name}`, () => {
            expectAcceptanceDerivesNothing(
                { conclusion: v("Z"), premises: [shape.tree] },
                shape.reader,
                rootOf
            )
        })

        it(`nested in an accepted conditional's antecedent: ${shape.name}`, () => {
            expectAcceptanceDerivesNothing(
                {
                    conclusion: v("C"),
                    premises: [implies(shape.tree, v("C"))],
                },
                shape.reader,
                antecedentOf,
                acceptRoot
            )
        })

        it(`nested under an accepted conjunction: ${shape.name}`, () => {
            expectAcceptanceDerivesNothing(
                {
                    conclusion: v("Z"),
                    premises: [and(v("D"), shape.tree)],
                },
                shape.reader,
                secondOperandOf,
                acceptRoot
            )
        })
    }
})

describe("inference runs left to right only", () => {
    it("a false consequent derives nothing for the antecedent", () => {
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [implies(v("A"), v("B"))],
        })
        const result = evaluate(built, { B: false })
        expect(valueOf(built, result, "A")).toBeNull()
    })

    for (const value of [true, false]) {
        it(`a biconditional's right side set ${String(value)} derives nothing for its left`, () => {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [iff(v("A"), v("B"))],
            })
            const result = evaluate(built, { B: value })
            expect(valueOf(built, result, "A")).toBeNull()
        })

        it(`a biconditional gives its right side the left side's ${String(value)}`, () => {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [iff(v("A"), v("B"))],
            })
            const result = evaluate(built, { A: value })
            expect(valueOf(built, result, "B")).toBe(value)
            expect(
                result.variableProvenance?.[built.variableId("B")]
            ).toMatchObject({ origin: "derived" })
        })

        it(`a biconditional with a negated right side gives it the opposite of ${String(value)}`, () => {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [iff(v("A"), not(v("B")))],
            })
            const result = evaluate(built, { A: value })
            expect(valueOf(built, result, "B")).toBe(!value)
        })
    }
})

/** Inputs whose reader values an accepted premise disagrees with. */
const readerConflictInputs: {
    name: string
    input: TBuildArgumentInput
    reader: TReader
}[] = [
    {
        name: "an accepted conjunction made false",
        input: {
            conclusion: v("Q"),
            premises: [and(not(v("C")), v("Q"))],
        },
        reader: { C: true },
    },
    {
        name: "a conditional whose consequent the reader set false",
        input: { conclusion: v("B"), premises: [implies(v("A"), v("B"))] },
        reader: { A: true, B: false },
    },
    {
        name: "a disjunction with both operands false",
        input: { conclusion: v("Q"), premises: [or(v("P"), v("Q"))] },
        reader: { P: false, Q: false },
    },
    {
        name: "a chain whose last value the reader set false",
        input: {
            conclusion: v("Q"),
            premises: [implies(v("P"), v("Q")), implies(v("Q"), v("R"))],
        },
        reader: { P: true, R: false },
    },
    {
        name: "a conditional with an unknown antecedent and a false consequent",
        input: { conclusion: v("A"), premises: [implies(v("A"), v("B"))] },
        reader: { B: false },
    },
    {
        name: "a compound antecedent with a false consequent",
        input: {
            conclusion: v("B"),
            premises: [implies(and(v("A"), v("C")), v("B"))],
        },
        reader: { B: false },
    },
]

describe("inference never changes a value the reader assigned", () => {
    for (const { name, input, reader } of readerConflictInputs) {
        it(name, () => {
            const built = buildArgument(input)
            const result = evaluate(built, reader)
            for (const [claim, value] of Object.entries(reader)) {
                const variableId = built.variableId(claim)
                expect(result.propagatedVariableValues?.[variableId]).toBe(
                    value
                )
                expect(result.variableProvenance?.[variableId].origin).toBe(
                    "asserted"
                )
                expect(result.contestedVariableIds).not.toContain(variableId)
            }
        })
    }

    it("an explicit unknown from the reader is filled by inference", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [implies(v("P"), v("Q"))],
        })
        const result = evaluate(built, { P: true, Q: null })
        expect(valueOf(built, result, "Q")).toBe(true)
        expect(result.variableProvenance?.[built.variableId("Q")].origin).toBe(
            "derived"
        )
    })
})

describe("conflicts between the reader and an accepted premise", () => {
    it("are present when diagnostics and expression values are both off", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(v("A"), v("B"))],
        })
        const options = {
            includeDiagnostics: false,
            includeExpressionValues: false,
        }
        const conflicting = evaluate(
            built,
            { A: true, B: false },
            acceptEverything(built),
            options
        )
        expect(conflicting.acceptanceConflicts).toHaveLength(1)
        const clean = evaluate(
            built,
            { A: true },
            acceptEverything(built),
            options
        )
        expect(clean.acceptanceConflicts).toEqual([])
    })

    it("are reported for a biconditional whose right side the reader set the other way", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [iff(v("A"), v("B"))],
        })
        const result = evaluate(built, { A: false, B: true })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
                variableId: built.variableId("B"),
                assignedValue: true,
                inferredValue: false,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("A")],
            },
        ])
    })

    it("report the value written through a negated consequent", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(v("A"), not(v("B")))],
        })
        const result = evaluate(built, { A: true, B: true })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
                variableId: built.variableId("B"),
                assignedValue: true,
                inferredValue: false,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("A")],
            },
        ])
        expect(valueOf(built, result, "B")).toBe(true)
    })

    it("list a false conditional whose consequent cannot be inferred into", () => {
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [implies(v("A"), and(v("B"), v("C")))],
        })
        const result = evaluate(built, { A: true, B: false })
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseFalse",
                premiseId: built.premiseIds[0],
                expressionId: built.rootIds[0],
            },
        ])
    })

    it("leave out a struck premise", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(v("A"), v("B"))],
        })
        const result = evaluate(
            built,
            { A: true, B: false },
            wholePremise(built, built.premiseIds, "rejected")
        )
        expect(result.struckPremiseIds).toEqual(built.premiseIds)
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("leave out a premise whose root is undecided, even with a nested operator accepted", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(and(v("A"), v("C")), v("B"))],
        })
        const nestedAnd = childOf(built, built.premiseIds[0], built.rootIds[0])
        const result = evaluate(
            built,
            { A: true, C: true, B: false },
            { [nestedAnd]: "accepted" }
        )
        expect(result.supportingPremises?.[0].rootValue).toBe(false)
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("leave out a consequent two inferences contest", () => {
        const built = buildArgument({
            conclusion: v("C"),
            premises: [
                implies(v("A"), v("C")),
                implies(v("A"), not(v("C"))),
                implies(v("X"), v("C")),
            ],
        })
        const result = evaluate(built, { A: true })
        expect(result.contestedVariableIds).toEqual([built.variableId("C")])
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("are sorted by premise", () => {
        for (let run = 0; run < 20; run++) {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [
                    implies(v("A"), v("B")),
                    implies(v("C"), v("D")),
                    or(v("E"), v("F")),
                ],
            })
            const result = evaluate(built, {
                A: true,
                B: false,
                D: false,
                E: false,
                F: false,
            })
            const premiseIds = (result.acceptanceConflicts ?? []).map(
                (conflict) => conflict.premiseId
            )
            expect(premiseIds).toHaveLength(2)
            expect(result.unresolvedAcceptances).toHaveLength(1)
            expect(premiseIds).toEqual([...premiseIds].sort())
        }
    })

    it("are still reported when a contradictory premise set suppresses inference", () => {
        const built = buildArgument({
            conclusion: v("Q"),
            premises: [
                implies(v("P"), v("Q")),
                v("P"),
                not(v("P")),
                implies(v("A"), v("B")),
            ],
        })
        const result = evaluate(built, { P: true, A: true, B: false })
        expect(result.premiseSetSatisfiable).toBe(false)
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[3],
                expressionId: built.rootIds[3],
                variableId: built.variableId("B"),
                assignedValue: false,
                inferredValue: true,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("A")],
            },
        ])
    })
})

// A variable bound to a premise of the same argument takes that premise's
// value. Inference reads it exactly as premise evaluation does, so a step
// fires from it and the conflicts agree with each premise's value.
describe("an antecedent bound to a premise", () => {
    /** `p0` is `C`, `V` is bound to it, and `p1` is the conditional. */
    const build = (conditional: typeof implies = implies) =>
        buildArgument({
            conclusion: v("B"),
            premises: [v("C"), conditional(v("V"), v("B"))],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })

    it("fires the conditional when its premise holds", () => {
        const built = build()
        const result = evaluate(built, { C: true })
        expect(valueOf(built, result, "B")).toBe(true)
        expect(result.variableProvenance?.[built.variableId("B")]).toEqual({
            value: true,
            origin: "derived",
            derivedBy: {
                expressionId: built.rootIds[1],
                premiseId: built.premiseIds[1],
                fromVariableIds: [built.variableId("V")],
            },
        })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("carries its premise's false through a biconditional", () => {
        const built = build(iff)
        const result = evaluate(built, { C: false })
        expect(valueOf(built, result, "B")).toBe(false)
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("follows a value inference gave its premise", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                v("C"),
                implies(v("A"), v("C")),
                implies(v("V"), v("B")),
            ],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        const result = evaluate(built, { A: true })
        expect(valueOf(built, result, "C")).toBe(true)
        expect(valueOf(built, result, "B")).toBe(true)
    })

    it("ignores a value the reader gave the bound variable itself, as premise evaluation does", () => {
        const built = build()
        const result = evaluate(built, { V: true })
        expect(valueOf(built, result, "B")).toBeNull()
        expect(result.supportingPremises?.[0].rootValue).toBeNull()
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("lists no conflict when its premise is false, so the conditional holds", () => {
        const built = build()
        const result = evaluate(built, { C: false, B: false })
        expect(result.supportingPremises?.[0].rootValue).toBe(true)
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("lists the reader's consequent an inference from it disagrees with", () => {
        const built = build()
        const result = evaluate(built, { C: true, B: false })
        expect(result.supportingPremises?.[0].rootValue).toBe(false)
        expect(valueOf(built, result, "B")).toBe(false)
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "assignmentContradicted",
                premiseId: built.premiseIds[1],
                expressionId: built.rootIds[1],
                variableId: built.variableId("B"),
                assignedValue: false,
                inferredValue: true,
                assignedBy: "reader",
                fromVariableIds: [built.variableId("V")],
            },
        ])
    })

    it("is listed as unresolved, by its variable, while its premise is unknown", () => {
        const built = build()
        const result = evaluate(built, { B: false })
        expect(result.supportingPremises?.[0].rootValue).toBeNull()
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([
            {
                premiseId: built.premiseIds[1],
                expressionId: childOf(
                    built,
                    built.premiseIds[1],
                    built.rootIds[1],
                    0
                ),
                variableIds: [built.variableId("V")],
                neededValue: false,
            },
        ])
    })
})

describe("accepted premises that cannot be used to infer", () => {
    const inertKinds = (built: TBuiltArgument, reader: TReader) => {
        const result = evaluate(built, reader)
        expect(result.ok).toBe(true)
        expect(result.unresolvedAcceptances).toEqual([])
        return result.acceptanceConflicts?.map((conflict) => conflict.kind)
    }

    it("are inert when true or unknown, and false when the reader makes them false", () => {
        const build = (root: typeof implies) =>
            buildArgument({
                conclusion: v("Z"),
                premises: [root(v("A"), and(v("B"), v("C")))],
            })
        expect(inertKinds(build(implies), { A: false })).toEqual([
            "acceptedPremiseInert",
        ])
        // An unknown left side the premise needs false is not listed as
        // unresolved when the right side cannot be inferred into.
        expect(inertKinds(build(implies), { B: false })).toEqual([
            "acceptedPremiseInert",
        ])
        expect(inertKinds(build(iff), { B: true, C: true })).toEqual([
            "acceptedPremiseInert",
        ])
        expect(inertKinds(build(implies), { A: true, B: false })).toEqual([
            "acceptedPremiseFalse",
        ])
    })

    it("include an accepted conclusion premise", () => {
        const built = buildArgument({
            conclusion: implies(v("A"), or(v("B"), v("C"))),
        })
        expect(inertKinds(built, {})).toEqual(["acceptedPremiseInert"])
    })

    it("leave out a premise that only restricts values", () => {
        for (const root of [and, or, xor]) {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [root(v("A"), v("B"))],
            })
            expect(inertKinds(built, {})).toEqual([])
        }
    })
})

describe("an unresolved left side", () => {
    it("names each of its variables once, in reading order", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [implies(and(v("C"), or(v("A"), not(v("C")))), v("B"))],
        })
        const result = evaluate(built, { A: true, B: false })
        expect(result.unresolvedAcceptances?.[0].variableIds).toEqual([
            built.variableId("C"),
            built.variableId("A"),
        ])
    })

    it("is listed in premise order", () => {
        for (let run = 0; run < 20; run++) {
            const built = buildArgument({
                conclusion: v("Z"),
                premises: ["A", "B", "C"].map((name) =>
                    implies(v(name), v(`${name}2`))
                ),
            })
            const result = evaluate(built, { A2: false, B2: false, C2: false })
            const ids = result.unresolvedAcceptances?.map((e) => e.premiseId)
            expect(ids).toEqual([...built.premiseIds].sort())
        }
    })
})

describe("who set the value an inference disagrees with", () => {
    /** `A → ¬S`, with `S` true from some source. */
    const build = (type: "normal" | "citation" | "axiomatic") =>
        buildArgument({
            conclusion: v("S"),
            premises: [implies(v("A"), not(v("S")))],
            claimTypes: { S: type },
        })
    const assignedBy = (result: TCoreArgumentEvaluationResult) =>
        result.acceptanceConflicts?.map((conflict) =>
            conflict.kind === "assignmentContradicted"
                ? conflict.assignedBy
                : conflict.kind
        )

    it("is the reader for a value the reader gave", () => {
        const built = build("citation")
        expect(assignedBy(evaluate(built, { A: true, S: true }))).toEqual([
            "reader",
        ])
    })

    it("is the axiom for an axiom-bound variable", () => {
        const built = build("axiomatic")
        expect(assignedBy(evaluate(built, { A: true }))).toEqual(["axiom"])
    })

    it("is the default until the reader gives the value themselves", () => {
        const built = build("citation")
        const withDefaults = (reader: TReader) =>
            built.engine.evaluateWithDefaults(
                Object.fromEntries(
                    Object.entries(reader).map(([name, value]) => [
                        built.variableId(name),
                        value,
                    ])
                ),
                undefined,
                acceptEverything(built)
            )
        const untouched = withDefaults({ A: true })
        const confirmed = withDefaults({ A: true, S: true })
        expect(assignedBy(untouched)).toEqual(["default"])
        expect(assignedBy(confirmed)).toEqual(["reader"])
        // Naming the source never changes what attribution credits.
        expect(untouched.conclusionAttribution).toEqual(
            confirmed.conclusionAttribution
        )
        expect(untouched.claimAttribution).toEqual(confirmed.claimAttribution)
    })
})

describe("the evaluation rules version", () => {
    it("is on every successful result, whatever is switched off", () => {
        const built = buildArgument({ conclusion: v("Q") })
        expect(Number.isInteger(EVALUATION_RULES_VERSION)).toBe(true)
        const result = evaluate(
            built,
            {},
            {},
            {
                includeDiagnostics: false,
                includeExpressionValues: false,
            }
        )
        expect(result.evaluationRulesVersion).toBe(EVALUATION_RULES_VERSION)
        expect(result.unresolvedAcceptances).toEqual([])
    })
})

// A step may conclude a variable bound to a premise. The variable's value is
// then shared by every reader: the steps it feeds, each premise's value, the
// reports and attribution.
describe("a right side bound to a premise", () => {
    /** `p0` is `C` and `V` is bound to it; `p1` concludes `V`, `p2` uses it. */
    const build = (
        concluding: TNode = implies(v("A"), v("V")),
        using: TNode = implies(v("V"), v("B"))
    ) =>
        buildArgument({
            conclusion: v("B"),
            premises: [v("C"), concluding, using],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
    /** The values of `p1` and `p2`; results list premises in id order. */
    const rootValues = (
        built: TBuiltArgument,
        result: TCoreArgumentEvaluationResult
    ) =>
        built.premiseIds
            .slice(1)
            .map(
                (id) =>
                    result.supportingPremises?.find(
                        (premise) => premise.premiseId === id
                    )?.rootValue
            )
    /** What was settled for the bound variable itself. */
    const boundValue = (
        built: TBuiltArgument,
        result: TCoreArgumentEvaluationResult
    ) => result.assignment?.variables[built.variableId("V")] ?? null

    it("carries the step's value on to the next conditional", () => {
        const built = build()
        const result = evaluate(built, { A: true })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
        expect(rootValues(built, result)).toEqual([true, true])
        expect(valueOf(built, result, "C")).toBeNull()
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([])
    })

    it("carries the opposite value through a negated right side", () => {
        const built = build(implies(v("A"), not(v("V"))), iff(v("V"), v("B")))
        const result = evaluate(built, { A: true })
        expect(valueOf(built, result, "B")).toBe(false)
        expect(rootValues(built, result)).toEqual([true, true])
    })

    it("keeps its premise's value when the values already set decide it", () => {
        const built = build()
        const result = evaluate(built, { A: true, C: false })
        expect(boundValue(built, result)).toBe(false)
        expect(valueOf(built, result, "B")).toBeNull()
        expect(rootValues(built, result)).toEqual([false, true])
        expect(result.contestedVariableIds).toEqual([])
        expect(result.acceptanceConflicts).toEqual([
            {
                kind: "acceptedPremiseFalse",
                premiseId: built.premiseIds[1],
                expressionId: built.rootIds[1],
            },
        ])
        expect(result.unresolvedAcceptances).toEqual([])
    })

    it("is decided by a default value as well as by the reader's", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                v("C"),
                implies(v("A"), not(v("V"))),
                implies(v("V"), v("B")),
            ],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
            claimTypes: { C: "citation" },
        })
        const result = built.engine.evaluateWithDefaults(
            { [built.variableId("A")]: true },
            undefined,
            acceptEverything(built)
        )
        expect(boundValue(built, result)).toBe(true)
        expect(valueOf(built, result, "B")).toBe(true)
        expect(
            result.acceptanceConflicts?.map((conflict) => conflict.kind)
        ).toEqual(["acceptedPremiseFalse"])
    })

    it("is contested when inference gives its premise the opposite value", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                v("C"),
                implies(v("A"), v("V")),
                implies(v("A"), not(v("C"))),
                implies(v("V"), v("B")),
            ],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        const result = evaluate(built, { A: true })
        expect(boundValue(built, result)).toBe(CONTESTED)
        expect(valueOf(built, result, "C")).toBe(false)
        expect(result.contestedVariableIds).toEqual([built.variableId("V")])
        expect(result.acceptanceConflicts).toEqual([])
    })

    it("is not listed as contested when only its premise is", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                v("C"),
                implies(v("A"), v("C")),
                implies(v("A"), not(v("C"))),
                implies(v("V"), v("B")),
            ],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        const result = evaluate(built, { A: true })
        expect(boundValue(built, result)).toBe(CONTESTED)
        expect(result.contestedVariableIds).toEqual([built.variableId("C")])
    })

    it("ignores a value set on the variable itself", () => {
        for (const value of [true, false]) {
            const built = build()
            const unused = evaluate(built, { V: value })
            expect(valueOf(built, unused, "B")).toBeNull()
            expect(boundValue(built, unused)).toBeNull()

            const inferred = evaluate(built, { A: true, V: value })
            expect(valueOf(built, inferred, "B")).toBe(true)
            expect(rootValues(built, inferred)).toEqual([true, true])
            expect(inferred.acceptanceConflicts).toEqual([])
        }
    })

    it("feeds a variable bound to a premise that names it", () => {
        // `W` stands for `V ∧ D`, and `V` stands for `C`.
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                v("C"),
                and(v("V"), v("D")),
                implies(v("W"), v("B")),
                implies(v("A"), v("V")),
            ],
            premiseBoundVariables: [
                { name: "V", premise: 0 },
                { name: "W", premise: 1 },
            ],
        })
        expect(valueOf(built, evaluate(built, { A: true, D: true }), "B")).toBe(
            true
        )
        const missing = evaluate(built, { A: true })
        expect(valueOf(built, missing, "B")).toBeNull()
        const settled = evaluate(built, { A: true, D: true, C: false })
        expect(valueOf(built, settled, "B")).toBeNull()
        expect(settled.assignment?.variables[built.variableId("W")]).toBe(false)
    })

    it("takes the value attribution's own run gives it", () => {
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [v("C"), implies(v("A"), v("V")), or(v("V"), v("C"))],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        built.engine.setConclusionPremise(built.premiseIds[2])
        // The reader's false `C` decides `V`. Attribution withholds it, and
        // the step then concludes `V`.
        const result = evaluate(built, { A: true, C: false })
        expect(outcome(built, result)).toEqual({
            conclusionTrue: false,
            assertedByReader: true,
            reachedWithoutAssertion: true,
            contested: [],
        })
    })

    it("keeps its premise's value in attribution when nothing is accepted", () => {
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [v("C"), or(v("V"), v("D"))],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        built.engine.setConclusionPremise(built.premiseIds[1])
        const result = evaluate(built, { C: true, D: true }, {})
        expect(outcome(built, result)).toEqual({
            conclusionTrue: true,
            assertedByReader: true,
            reachedWithoutAssertion: true,
            contested: [],
        })
    })

    it("leaves the contradiction check alone", () => {
        // `V` stands for `C`, so `C` and `¬V` contradict each other whatever
        // an accepted step concludes for `V`.
        const built = buildArgument({
            conclusion: v("B"),
            premises: [v("C"), not(v("V")), implies(v("A"), v("V"))],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        for (const decisions of [acceptEverything(built), {}]) {
            const result = evaluate(built, { A: true }, decisions)
            expect(result.premiseSetSatisfiable).toBe(false)
            expect(boundValue(built, result)).toBeNull()
        }
    })

    it("ends with one answer when bindings form a cycle", () => {
        // The engine refuses to build one, so the context is altered: `V`
        // stands for `X ∨ D`, and `X` is made to stand for `V ∧ E`.
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                or(v("X"), v("D")),
                and(v("V"), v("E")),
                implies(v("A"), v("X")),
            ],
            premiseBoundVariables: [
                { name: "V", premise: 0 },
                { name: "W", premise: 1 },
            ],
        })
        const base = contextOf(built.engine)
        const closeOver = (premises: TEvaluablePremise[], reader: TReader) => {
            const { variables } = closeUnderAcceptedOperators(
                {
                    ...base,
                    listPremises: () => premises,
                    getVariable: (id) =>
                        base.getVariable(
                            id === built.variableId("X")
                                ? built.variableId("W")
                                : id
                        ),
                },
                {
                    variables: Object.fromEntries(
                        Object.entries(reader).map(([name, value]) => [
                            built.variableId(name),
                            value,
                        ])
                    ),
                    operatorAssignments: acceptEverything(built),
                }
            )
            return ["V", "X"].map(
                (name) => variables[built.variableId(name)] ?? null
            )
        }
        const forward = base.listPremises()
        for (const premises of [forward, [...forward].reverse()]) {
            expect(closeOver(premises, { E: true })).toEqual([null, null])
            expect(closeOver(premises, { A: true })).toEqual([true, true])
            expect(closeOver(premises, { A: true, E: false })).toEqual([
                null,
                false,
            ])
        }
    })
})

describe("a variable bound to a rejected premise", () => {
    /** Every premise accepted except the first, which is rejected. */
    const rejectFirst = (built: TBuiltArgument): TDecisions => ({
        ...acceptEverything(built),
        ...wholePremise(built, [built.premiseIds[0]], "rejected"),
    })
    /** `p0` is `X → Y` and `V` is bound to it; the rest is given. */
    const build = (conclusion: TNode, ...premises: TNode[]) =>
        buildArgument({
            conclusion,
            premises: [implies(v("X"), v("Y")), ...premises],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
    const settledValue = (
        built: TBuiltArgument,
        result: TCoreArgumentEvaluationResult,
        name: string
    ) => result.assignment?.variables[built.variableId(name)] ?? null
    const unknown = {
        conclusionTrue: null,
        assertedByReader: false,
        reachedWithoutAssertion: false,
        contested: [],
    }

    it("takes nothing from it, so a conditional on it proves nothing", () => {
        const built = build(v("B"), implies(v("V"), v("B")))
        const reader = { X: true, Y: true }
        const result = evaluate(built, reader, rejectFirst(built))
        expect(result.struckPremiseIds).toEqual([built.premiseIds[0]])
        expect(outcome(built, result)).toEqual(unknown)
        expect(settledValue(built, result, "V")).toBeNull()

        // The same argument with the premise accepted does reach `B`.
        expect(outcome(built, evaluate(built, reader))).toEqual({
            conclusionTrue: true,
            assertedByReader: false,
            reachedWithoutAssertion: true,
            contested: [],
        })
    })

    it("passes nothing on to a variable bound to a premise that names it", () => {
        // `W` stands for `V ∧ D`, which is not rejected.
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                implies(v("X"), v("Y")),
                and(v("V"), v("D")),
                implies(v("W"), v("B")),
            ],
            premiseBoundVariables: [
                { name: "V", premise: 0 },
                { name: "W", premise: 1 },
            ],
        })
        const result = evaluate(
            built,
            { X: true, Y: true, D: true },
            rejectFirst(built)
        )
        expect(outcome(built, result)).toEqual(unknown)
        expect(settledValue(built, result, "W")).toBeNull()
    })

    it("still takes what an accepted step concludes for it", () => {
        const built = build(
            v("B"),
            implies(v("A"), v("V")),
            implies(v("V"), v("B"))
        )
        // Unrejected, the false premise would decide `V` and stop the chain.
        const readers: TReader[] = [
            { A: true, X: true, Y: false },
            { A: true, X: true, Y: true },
            { A: true },
        ]
        for (const reader of readers) {
            const result = evaluate(built, reader, rejectFirst(built))
            expect(outcome(built, result)).toEqual({
                conclusionTrue: true,
                assertedByReader: false,
                reachedWithoutAssertion: true,
                contested: [],
            })
            expect(settledValue(built, result, "V")).toBe(true)
            expect(result.acceptanceConflicts).toEqual([])
        }
    })

    it("reads the same in premise evaluation and in attribution", () => {
        const built = build(v("Z"), or(v("V"), v("D")))
        built.engine.setConclusionPremise(built.premiseIds[1])
        const rejected = wholePremise(built, [built.premiseIds[0]], "rejected")
        const reader = { X: true, Y: true }
        expect(outcome(built, evaluate(built, reader, rejected))).toEqual(
            unknown
        )
        // Attribution withholds `D`, and `V` must not stand in for it.
        const asserted = evaluate(built, { ...reader, D: true }, rejected)
        expect(outcome(built, asserted)).toEqual({
            conclusionTrue: true,
            assertedByReader: true,
            reachedWithoutAssertion: false,
            contested: [],
        })
    })

    it("reads the same in the conflict and unresolved checks", () => {
        // With `V` unknown, `V → B` with `B` false only needs `V` to be false.
        const built = build(v("B"), implies(v("V"), v("B")))
        const result = evaluate(
            built,
            { X: true, Y: true, B: false },
            rejectFirst(built)
        )
        expect(result.acceptanceConflicts).toEqual([])
        expect(result.unresolvedAcceptances).toEqual([
            {
                premiseId: built.premiseIds[1],
                expressionId: childOf(
                    built,
                    built.premiseIds[1],
                    built.rootIds[1]
                ),
                variableIds: [built.variableId("V")],
                neededValue: false,
            },
        ])
    })

    it("takes nothing from it when contradictory premises stop inference", () => {
        // `W` stands for `C`, which is not rejected and is still read.
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [
                implies(v("X"), v("Y")),
                v("C"),
                v("Q"),
                not(v("Q")),
                and(v("V"), v("W")),
            ],
            premiseBoundVariables: [
                { name: "V", premise: 0 },
                { name: "W", premise: 1 },
            ],
        })
        built.engine.setConclusionPremise(built.premiseIds[4])
        const result = evaluate(
            built,
            { X: true, Y: true, C: true },
            rejectFirst(built)
        )
        expect(result.premiseSetSatisfiable).toBe(false)
        expect(settledValue(built, result, "V")).toBeNull()
        expect(settledValue(built, result, "W")).toBe(true)
        expect(result.conclusionTrue).toBeNull()
    })
})

// Whether the premises contradict each other is asked without the rejected
// premise, so a variable bound to it can be true or false there, like an
// ordinary claim.
describe("the contradiction check and a variable bound to a rejected premise", () => {
    /** `p0` is rejected and `V` is bound to it; the rest is accepted. */
    const check = (
        input: {
            rejected?: TNode
            premises: TNode[]
            bound?: { name: string; premise: number }[]
            /** Index in `premises`, counting the rejected one as 0. */
            conclusion?: number
        },
        reader: TReader = { A: true }
    ) => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [
                input.rejected ?? and(v("X"), v("Y")),
                ...input.premises,
            ],
            premiseBoundVariables: [
                { name: "V", premise: 0 },
                ...(input.bound ?? []),
            ],
        })
        if (input.conclusion !== undefined) {
            built.engine.setConclusionPremise(
                built.premiseIds[input.conclusion]
            )
        }
        const result = evaluate(built, reader, {
            ...acceptEverything(built),
            ...wholePremise(built, [built.premiseIds[0]], "rejected"),
        })
        expect(result.ok).toBe(true)
        return {
            satisfiable: result.premiseSetSatisfiable,
            b: result.assignment?.variables[built.variableId("B")] ?? null,
        }
    }
    const conditional = implies(v("A"), v("B"))

    it("does not read the rejected premise through the variable", () => {
        expect(check({ premises: [v("V"), not(v("X")), conditional] })).toEqual(
            { satisfiable: true, b: true }
        )
    })

    it("still finds the variable and its negation contradictory", () => {
        expect(check({ premises: [v("V"), not(v("V")), conditional] })).toEqual(
            { satisfiable: false, b: null }
        )
    })

    it("does not read it through a variable bound to a premise naming it", () => {
        // `W` stands for `V ∨ D`, so `W` and `¬D` need `V`, and `¬X` must not
        // rule that out.
        const bound = [{ name: "W", premise: 1 }]
        const premises = [or(v("V"), v("D")), v("W"), not(v("D"))]
        expect(
            check({ premises: [...premises, not(v("X")), conditional], bound })
        ).toEqual({ satisfiable: true, b: true })
        expect(
            check({ premises: [...premises, not(v("V")), conditional], bound })
        ).toEqual({ satisfiable: false, b: null })
    })

    it("tests together two premises that share only the variable", () => {
        expect(
            check({
                premises: [
                    and(v("V"), v("C")),
                    and(not(v("V")), v("D")),
                    conditional,
                ],
            })
        ).toEqual({ satisfiable: false, b: null })
    })

    it("tests together two premises that share it only through another bound variable", () => {
        // `W` stands for the conclusion `V ∧ D`, which is not itself tested.
        const couple = (second: TNode) =>
            check({
                premises: [
                    and(v("V"), v("D")),
                    and(v("W"), v("C")),
                    and(second, v("E")),
                ],
                bound: [{ name: "W", premise: 1 }],
                conclusion: 1,
            }).satisfiable
        expect(couple(not(v("V")))).toBe(false)
        expect(couple(v("V"))).toBe(true)
    })

    it("holds the variable true when the caller pins it", () => {
        const built = buildArgument({
            conclusion: v("B"),
            premises: [and(v("X"), v("Y")), not(v("V"))],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        const decisions = wholePremise(built, [built.premiseIds[0]], "rejected")
        const satisfiable = (pinned: string[]) =>
            evaluate(built, {}, decisions, {
                forcedTrueVariableIds: new Set(pinned),
            }).premiseSetSatisfiable
        expect(satisfiable([])).toBe(true)
        expect(satisfiable([built.variableId("V")])).toBe(false)
    })

    it("does not count the rejected premise's variables toward the search limit", () => {
        const many = Array.from({ length: 20 }, (_, i) => v(`X${i}`))
        expect(
            check({ rejected: and(...many), premises: [v("V"), conditional] })
        ).toEqual({ satisfiable: true, b: true })
    })
})

// The conclusion premise is never struck, but while the reader rejects its
// root step a variable bound to it cannot be used to prove anything either.
describe("a variable bound to a rejected conclusion", () => {
    /** The conclusion is `tree` and `V` is bound to it. */
    const build = (tree: TNode, ...premises: TNode[]) => {
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [tree, ...premises],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        })
        built.engine.setConclusionPremise(built.premiseIds[0])
        return built
    }
    const valueOf = (
        built: TBuiltArgument,
        result: TCoreArgumentEvaluationResult,
        name: string
    ) => result.assignment?.variables[built.variableId(name)] ?? null
    const rejectRoot = (built: TBuiltArgument): TDecisions => ({
        ...acceptEverything(built),
        [built.rootIds[0]]: "rejected",
    })

    it("takes nothing from it, and the conclusion is reported as before", () => {
        const built = build(implies(v("X"), v("Y")), implies(v("V"), v("B")))
        const reader = { X: true, Y: true }
        const rejected = evaluate(built, reader, rejectRoot(built))
        expect(valueOf(built, rejected, "V")).toBeNull()
        expect(valueOf(built, rejected, "B")).toBeNull()
        expect(rejected.conclusionInferenceRejected).toBe(true)
        expect(rejected.struckPremiseIds).toEqual([])
        expect(rejected.conclusionTrue).toBe(true)

        const accepted = evaluate(built, reader)
        expect(valueOf(built, accepted, "B")).toBe(true)
        expect(rejected.conclusion).toEqual(accepted.conclusion)
        expect(rejected.conclusionAttribution).toEqual(
            accepted.conclusionAttribution
        )
    })

    it("still takes what an accepted step concludes for it", () => {
        const built = build(
            implies(v("X"), v("Y")),
            implies(v("A"), v("V")),
            implies(v("V"), v("B"))
        )
        const result = evaluate(
            built,
            { A: true, X: true, Y: false },
            rejectRoot(built)
        )
        expect(valueOf(built, result, "B")).toBe(true)
        expect(result.conclusionTrue).toBe(false)
        expect(result.contestedVariableIds).toEqual([])
    })

    it("takes nothing from it in an attribution rerun", () => {
        const built = build(implies(v("X"), v("Y")), implies(v("V"), v("B")))
        const reader = { X: true, Y: true, B: true }
        const reached = (decisions?: TDecisions) =>
            evaluate(built, reader, decisions).claimAttribution?.[
                built.variableId("B")
            ].reachedWithoutAssertion
        expect(reached()).toBe(true)
        expect(reached(rejectRoot(built))).toBe(false)
    })

    it("is free in the contradiction check", () => {
        const built = build(
            and(v("X"), v("Y")),
            v("V"),
            not(v("X")),
            implies(v("A"), v("B"))
        )
        const rejected = evaluate(built, { A: true }, rejectRoot(built))
        expect(rejected.premiseSetSatisfiable).toBe(true)
        expect(valueOf(built, rejected, "B")).toBe(true)
        // Not rejected, `V` is `X ∧ Y`, which `¬X` contradicts.
        expect(evaluate(built, { A: true }).premiseSetSatisfiable).toBe(false)
    })

    it("can change the conclusion's own value when that lifts a contradiction", () => {
        const built = build(
            and(v("X"), v("Y")),
            v("V"),
            not(v("X")),
            implies(v("A"), v("Y"))
        )
        const reader = { A: true, X: true }
        expect(evaluate(built, reader).conclusionTrue).toBeNull()
        const rejected = evaluate(built, reader, rejectRoot(built))
        expect(rejected.conclusionTrue).toBe(true)
        expect(rejected.conclusionInferenceRejected).toBe(true)
    })

    it("still reads a conclusion with only a nested step rejected", () => {
        const built = build(
            implies(and(v("X"), v("C")), v("Y")),
            implies(v("V"), v("B"))
        )
        const nested = childOf(built, built.premiseIds[0], built.rootIds[0])
        const result = evaluate(
            built,
            { X: true, C: true, Y: true },
            { ...acceptEverything(built), [nested]: "rejected" }
        )
        expect(result.conclusionInferenceRejected).toBeUndefined()
        expect(valueOf(built, result, "B")).toBe(true)
    })

    it("still reads a derivation premise with a step rejected", () => {
        const built = buildArgument({
            conclusion: v("Z"),
            derivations: [{ derivedClaim: "Q", tree: implies(v("S"), v("Q")) }],
            claimTypes: { S: "citation" },
        })
        const { id: argumentId, version: argumentVersion } =
            built.engine.getArgument()
        built.engine.bindVariableToPremise({
            id: "var-V",
            argumentId,
            argumentVersion,
            symbol: "V",
            boundPremiseId: built.premiseIds[0],
            boundArgumentId: argumentId,
            boundArgumentVersion: argumentVersion,
        })
        const { result: premise } = built.engine.createPremise()
        premise.addExpression({
            id: "names-V",
            argumentId,
            argumentVersion,
            premiseId: premise.getId(),
            parentId: null,
            position: 0,
            type: "variable",
            variableId: "var-V",
        })
        const result = evaluate(
            built,
            { S: true, Q: true },
            { [built.rootIds[0]]: "rejected" }
        )
        expect(result.struckPremiseIds).toEqual([])
        expect(result.assignment?.variables["var-V"]).toBe(true)
    })
})

describe("the closure gives one answer whatever the order", () => {
    /** Everything a result says, keyed by claim name and premise position. */
    function namedSummary(
        built: TBuiltArgument,
        result: TCoreArgumentEvaluationResult,
        premiseLabels: string[]
    ): string {
        const labelOfPremise = new Map(
            built.premiseIds.map((id, index) => [id, premiseLabels[index]])
        )
        const labelOfExpression = (premiseId: string, id: string): string => {
            const premise = built.engine.getPremise(premiseId)!
            const path: number[] = []
            let cursor = premise
                .getExpressions()
                .find((expression) => expression.id === id)
            while (cursor !== undefined && cursor.parentId !== null) {
                path.unshift(cursor.position)
                const parentId = cursor.parentId
                cursor = premise
                    .getExpressions()
                    .find((expression) => expression.id === parentId)
            }
            return `${labelOfPremise.get(premiseId)}@${path.join(".")}`
        }
        // Variable ids are random, so key the values by name in name order.
        const values = Object.fromEntries(
            Object.entries(result.variableProvenance ?? {})
                .sort(([a], [b]) =>
                    nameOf(built, a).localeCompare(nameOf(built, b))
                )
                .map(([id, entry]) => [
                    nameOf(built, id),
                    {
                        value: entry.value,
                        origin: entry.origin,
                        steps: [
                            ...(entry.derivedBy ? [entry.derivedBy] : []),
                            ...(entry.contestedBy ?? []),
                        ]
                            .map((step) =>
                                labelOfExpression(
                                    step.premiseId,
                                    step.expressionId
                                )
                            )
                            .sort(),
                    },
                ])
        )
        const conflicts = [
            ...(result.acceptanceConflicts ?? []),
            ...(result.unresolvedAcceptances ?? []),
        ]
            .map((conflict) =>
                JSON.stringify({
                    ...conflict,
                    premiseId: labelOfPremise.get(conflict.premiseId),
                    expressionId: labelOfExpression(
                        conflict.premiseId,
                        conflict.expressionId
                    ),
                    ...("variableId" in conflict &&
                    conflict.variableId !== undefined
                        ? { variableId: nameOf(built, conflict.variableId) }
                        : {}),
                    ...("variableIds" in conflict
                        ? {
                              variableIds: conflict.variableIds.map((id) =>
                                  nameOf(built, id)
                              ),
                          }
                        : {}),
                    ...("fromVariableIds" in conflict
                        ? {
                              fromVariableIds: conflict.fromVariableIds.map(
                                  (id) => nameOf(built, id)
                              ),
                          }
                        : {}),
                })
            )
            .sort()
        return JSON.stringify({
            ...outcome(built, result),
            values,
            conflicts,
        })
    }

    const boundVariableReaders: { name: string; reader: TReader }[] = [
        { name: "with its premise unknown", reader: { A: true } },
        {
            name: "with its premise set false",
            reader: { A: true, C: false },
        },
        {
            name: "with its premise inferred false",
            reader: { A: true, D: true },
        },
    ]

    const inputs: {
        name: string
        input: TBuildArgumentInput
        reader: TReader
        /**
         * How many leading premises keep their place in the reversed build,
         * because a variable is bound to them.
         */
        boundPremises?: number
        /** Reject the first premise as a whole instead of accepting it. */
        rejectFirst?: boolean
    }[] = [
        ...readerConflictInputs,
        {
            name: "a biconditional with its right side set true",
            input: { conclusion: v("A"), premises: [iff(v("A"), v("B"))] },
            reader: { B: true },
        },
        {
            name: "a biconditional with its right side set false",
            input: { conclusion: v("A"), premises: [iff(v("A"), v("B"))] },
            reader: { B: false },
        },
        {
            name: "a biconditional with its left side true",
            input: { conclusion: v("B"), premises: [iff(v("A"), v("B"))] },
            reader: { A: true },
        },
        {
            name: "a biconditional with its left side false",
            input: { conclusion: v("B"), premises: [iff(v("A"), v("B"))] },
            reader: { A: false },
        },
        {
            name: "a biconditional with a negated right side and its left side true",
            input: {
                conclusion: v("Z"),
                premises: [iff(v("A"), not(v("B")))],
            },
            reader: { A: true },
        },
        {
            name: "a biconditional with a negated right side and its left side false",
            input: {
                conclusion: v("Z"),
                premises: [iff(v("A"), not(v("B")))],
            },
            reader: { A: false },
        },
        {
            name: "an explicit unknown filled by inference",
            input: { conclusion: v("Q"), premises: [implies(v("P"), v("Q"))] },
            reader: { P: true, Q: null },
        },
        {
            name: "two inferences filling one variable both ways",
            input: {
                conclusion: v("C"),
                premises: [
                    implies(v("A"), v("C")),
                    implies(v("A"), not(v("C"))),
                ],
            },
            reader: { A: true },
        },
        ...boundVariableReaders.map(({ name, reader }) => ({
            name: `a step concluding a premise-bound variable, ${name}`,
            input: {
                conclusion: v("B"),
                premises: [
                    v("C"),
                    and(v("V"), v("E")),
                    implies(v("W"), v("B")),
                    implies(v("V"), v("E")),
                    implies(v("D"), not(v("C"))),
                    implies(v("A"), v("V")),
                ],
                premiseBoundVariables: [
                    { name: "V", premise: 0 },
                    { name: "W", premise: 1 },
                ],
            },
            reader,
            boundPremises: 2,
        })),
        {
            name: "a step concluding a variable bound to a rejected premise",
            input: {
                conclusion: v("B"),
                premises: [
                    implies(v("X"), v("Y")),
                    and(v("V"), v("E")),
                    implies(v("W"), v("B")),
                    implies(v("V"), v("E")),
                    implies(v("A"), v("V")),
                ],
                premiseBoundVariables: [
                    { name: "V", premise: 0 },
                    { name: "W", premise: 1 },
                ],
            },
            reader: { A: true, X: true, Y: false },
            boundPremises: 2,
            rejectFirst: true,
        },
    ]

    for (const {
        name,
        input,
        reader,
        boundPremises = 0,
        rejectFirst = false,
    } of inputs) {
        const decide = (built: TBuiltArgument): TDecisions => ({
            ...acceptEverything(built),
            ...(rejectFirst
                ? wholePremise(built, [built.premiseIds[0]], "rejected")
                : {}),
        })
        it(name, () => {
            const premises = input.premises ?? []
            const labels = premises.map((_, index) => `p${index}`)
            const summaries = new Set<string>()
            for (let run = 0; run < 300; run++) {
                const built = buildArgument(input)
                summaries.add(
                    namedSummary(
                        built,
                        evaluate(built, reader, decide(built)),
                        labels
                    )
                )
            }
            const reverse = <T>(items: readonly T[]): T[] => [
                ...items.slice(0, boundPremises),
                ...items.slice(boundPremises).reverse(),
            ]
            const reversed = buildArgument({
                ...input,
                premises: reverse(premises),
            })
            summaries.add(
                namedSummary(
                    reversed,
                    evaluate(reversed, reader, decide(reversed)),
                    reverse(labels)
                )
            )
            expect([...summaries]).toHaveLength(1)
        })
    }
})

describe("claim attribution needs an inference", () => {
    const build = () =>
        buildArgument({
            conclusion: v("Q"),
            premises: [and(v("Q"), v("R")), implies(v("P"), v("Q"))],
        })

    it("is omitted when only a non-conditional step is accepted", () => {
        const built = build()
        const result = evaluate(
            built,
            { Q: true },
            { [built.rootIds[0]]: "accepted" }
        )
        expect(result.claimAttribution).toBeUndefined()
    })

    it("is present once a conditional is accepted too", () => {
        const built = build()
        const result = evaluate(
            built,
            { Q: true },
            {
                [built.rootIds[0]]: "accepted",
                [built.rootIds[1]]: "accepted",
            }
        )
        expect(result.claimAttribution).toBeDefined()
    })
})
