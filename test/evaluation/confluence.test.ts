import { describe, expect, it } from "vitest"
import {
    propagateOperatorConstraints,
    type TArgumentEvaluationContext,
    type TEvaluablePremise,
} from "../../src/lib/core/evaluation/argument-evaluation.js"
import {
    CONTESTED,
    type TCoreArgumentEvaluationResult,
} from "../../src/lib/types/evaluation.js"
import { buildArgument, implies, not, or, v } from "./fixtures.js"

/**
 * Conclusion `X`, supporting `A → X` and `B → ¬X`; the reader asserts
 * `A = true` and `B = true` and grants both steps. The two granted steps fill
 * the unknown `X` with opposite values, so it comes out contested while the
 * reader's own `A` and `B` stand.
 *
 * Premise IDs are random UUIDs and the engine visits premises in sorted ID
 * order, so building the same argument repeatedly permutes the order the
 * closure sees the two steps in.
 */
function buildMeetingConsequents(reversed = false) {
    const premises = [implies(v("A"), v("X")), implies(v("B"), not(v("X")))]
    return buildArgument({
        conclusion: v("X"),
        premises: reversed ? [...premises].reverse() : premises,
    })
}

function evaluateMeetingConsequents(
    built: ReturnType<typeof buildMeetingConsequents>
): TCoreArgumentEvaluationResult {
    return built.engine.evaluate({
        variables: {
            [built.variableId("A")]: true,
            [built.variableId("B")]: true,
            [built.variableId("X")]: null,
        },
        operatorAssignments: Object.fromEntries(
            built.rootIds.map((id) => [id, "accepted" as const])
        ),
    })
}

/** Provenance keyed by claim name, so runs with different IDs compare. */
function provenanceByClaim(
    result: TCoreArgumentEvaluationResult,
    variableId: (name: string) => string
): Record<string, unknown> {
    const named: Record<string, unknown> = {}
    for (const name of ["A", "B", "X"]) {
        const entry = result.variableProvenance?.[variableId(name)]
        named[name] = {
            value: entry?.value,
            origin: entry?.origin,
            contestedStepCount: entry?.contestedBy?.length,
        }
    }
    return named
}

describe("closure confluence", () => {
    it("reports two disagreeing inferences as contested on every run", () => {
        const outcomes = new Set<unknown>()
        for (let run = 0; run < 300; run++) {
            outcomes.add(
                evaluateMeetingConsequents(buildMeetingConsequents())
                    .conclusionTrue
            )
        }
        expect([...outcomes]).toEqual([CONTESTED])
    })

    it("reaches the same provenance whatever order the premises sort in", () => {
        const shapes = new Set<string>()
        for (let run = 0; run < 300; run++) {
            const built = buildMeetingConsequents()
            const result = evaluateMeetingConsequents(built)
            shapes.add(
                JSON.stringify(provenanceByClaim(result, built.variableId))
            )
        }
        expect(shapes.size).toBe(1)
        expect(JSON.parse([...shapes][0])).toEqual({
            // The reader's own values are never contested; X is filled both
            // ways by the two steps.
            A: { value: true, origin: "asserted" },
            B: { value: true, origin: "asserted" },
            X: {
                value: CONTESTED,
                origin: "contested",
                contestedStepCount: 2,
            },
        })
    })

    it("gives the same answer when the premises are added in reverse", () => {
        const forward = buildMeetingConsequents()
        const reverse = buildMeetingConsequents(true)
        const forwardResult = evaluateMeetingConsequents(forward)
        const reverseResult = evaluateMeetingConsequents(reverse)
        expect(forwardResult.conclusionTrue).toBe(CONTESTED)
        expect(provenanceByClaim(reverseResult, reverse.variableId)).toEqual(
            provenanceByClaim(forwardResult, forward.variableId)
        )
    })

    it("names both disagreeing steps on a contested variable", () => {
        const built = buildMeetingConsequents()
        const result = evaluateMeetingConsequents(built)
        const provenance = result.variableProvenance![built.variableId("X")]
        expect(provenance.origin).toBe("contested")
        expect(provenance.derivedBy).toBeUndefined()
        expect(
            provenance.contestedBy?.map((step) => step.expressionId).sort()
        ).toEqual([...built.rootIds].sort())
    })

    it("never contests a reader assertion a granted step contradicts", () => {
        const built = buildArgument({
            conclusion: v("X"),
            premises: [implies(v("A"), v("X"))],
        })
        const result = built.engine.evaluate({
            variables: {
                [built.variableId("A")]: true,
                [built.variableId("X")]: false,
            },
            operatorAssignments: { [built.rootIds[0]]: "accepted" },
        })
        const provenance = result.variableProvenance![built.variableId("X")]
        expect(provenance).toEqual({ value: false, origin: "asserted" })
        expect(result.contestedVariableIds).toEqual([])
        // The disagreement is reported as a conflict with the reader instead.
        expect(result.acceptanceConflicts).toEqual([
            expect.objectContaining({
                kind: "assignmentContradicted",
                variableId: built.variableId("X"),
            }),
        ])
    })

    it("reports a contested variable that every aggregate hides", () => {
        // X is filled both ways by two steps. A third supporting premise is
        // false under the reader's own values, and a Belnap conjunction with
        // a false operand is false, so the supporting aggregate reads plain
        // `false` rather than contested; the conclusion is the reader's own.
        // Nothing the reader can read off the aggregates records X.
        const built = buildArgument({
            conclusion: v("Y"),
            premises: [
                implies(v("A"), v("X")),
                implies(v("B"), not(v("X"))),
                implies(v("C"), v("D")),
            ],
        })
        const result = built.engine.evaluate({
            variables: {
                [built.variableId("A")]: true,
                [built.variableId("B")]: true,
                [built.variableId("C")]: true,
                [built.variableId("D")]: false,
                [built.variableId("Y")]: true,
            },
            operatorAssignments: Object.fromEntries(
                built.rootIds.map((id) => [id, "accepted" as const])
            ),
        })

        // No aggregate reads contested...
        expect(result.conclusionTrue).toBe(true)
        expect(result.isAdmissibleAssignment).toBe(true)
        expect(result.survivingSupportingPremisesTrue).toBe(false)
        expect(result.premisesHoldConclusionFalse).toBe(false)
        expect(result.premiseSetSatisfiable).toBe(true)
        expect(result.struckPremiseIds).toEqual([])
        // ...the conflict list names only the reader's disagreement with
        // C → D...
        expect(
            result.acceptanceConflicts?.map((conflict) => conflict.premiseId)
        ).toEqual([built.premiseIds[2]])
        // ...and the contested list is the one record of X.
        expect(result.contestedVariableIds).toEqual([built.variableId("X")])
        expect(result.variableProvenance![built.variableId("X")].origin).toBe(
            "contested"
        )
    })

    it("reports no contested variables when nothing conflicts", () => {
        const built = buildArgument({
            conclusion: v("Y"),
            premises: [implies(v("P"), v("Y"))],
        })
        const result = built.engine.evaluate({
            variables: { [built.variableId("P")]: true },
            operatorAssignments: { [built.rootIds[0]]: "accepted" },
        })
        expect(result.contestedVariableIds).toEqual([])
    })

    it("closes over an operator with too few children without throwing", () => {
        // The exported closure can be handed a tree that never passed
        // `validateEvaluability()`.
        const built = buildArgument({
            conclusion: v("Z"),
            premises: [or(v("A"), not(v("B")))],
        })
        const premise = built.engine.getPremise(built.premiseIds[0])!
        const negation = premise
            .getExpressions()
            .find(
                (expr) => expr.type === "operator" && expr.operator === "not"
            )!
        const orphan = premise.getChildExpressions(negation.id)[0]
        premise.removeExpression(orphan.id, true)

        const ctx: TArgumentEvaluationContext = {
            argumentId: built.engine.getArgument().id,
            conclusionPremiseId:
                built.engine.getRoleState().conclusionPremiseId,
            getConclusionPremise: () =>
                built.engine.getConclusionPremise() as
                    | TEvaluablePremise
                    | undefined,
            listSupportingPremises: () =>
                built.engine.listSupportingPremises() as TEvaluablePremise[],
            listPremises: () =>
                built.engine.listPremises() as TEvaluablePremise[],
            getVariable: (id) => built.engine.getVariable(id),
            getPremise: (id) =>
                built.engine.getPremise(id) as TEvaluablePremise | undefined,
            validateEvaluability: () => built.engine.validateEvaluability(),
        }

        expect(() =>
            propagateOperatorConstraints(ctx, {
                variables: { [built.variableId("A")]: false },
                operatorAssignments: { [built.rootIds[0]]: "accepted" },
            })
        ).not.toThrow()
    })
})
