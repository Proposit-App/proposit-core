import { describe, expect, it } from "vitest"
import { and, buildArgument, implies, v } from "./fixtures.js"

// A claim may be bound by more than one variable, and evaluation values each
// one independently. `contestedClaimIds` joins the values of a claim's
// variables and reports the claims that come out both true and false, which
// `contestedVariableIds` cannot see when each variable is individually clean.

describe("contested claims", () => {
    it("reports a claim whose two variables are answered true and false", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("A"),
            premises: [and(v("A2"), v("B"))],
            extraVariables: [{ name: "A2", claim: "A" }],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: true,
                [variableId("A2")]: false,
                [variableId("B")]: true,
            },
            operatorAssignments: {},
        })

        expect(result.ok).toBe(true)
        expect(result.contestedClaimIds).toEqual(["claim-A"])
        expect(result.contestedVariableIds).toEqual([])
        // Reporting the claim moves nothing else.
        expect(result.conclusionTrue).toBe(true)
        expect(result.isAdmissibleAssignment).toBe(false)
        expect(result.premisesHoldConclusionFalse).toBe(false)
        expect(result.premiseSetSatisfiable).toBe(true)
    })

    it("reports a claim whose second variable is derived the other way", () => {
        const { engine, variableId, rootIds } = buildArgument({
            conclusion: v("A"),
            premises: [implies(v("P"), v("A2"))],
            extraVariables: [{ name: "A2", claim: "A" }],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: false,
                [variableId("P")]: true,
            },
            operatorAssignments: { [rootIds[0]]: "accepted" },
        })

        expect(result.assignment?.variables[variableId("A2")]).toBe(true)
        expect(result.contestedClaimIds).toEqual(["claim-A"])
        expect(result.contestedVariableIds).toEqual([])
        expect(result.conclusionTrue).toBe(false)
        expect(result.isAdmissibleAssignment).toBe(true)
        expect(result.premisesHoldConclusionFalse).toBe(true)
        expect(result.premiseSetSatisfiable).toBe(true)
    })

    it("reports the claim of a variable that is itself contested", () => {
        // `A → X` and `X → F` granted with `A` true and `F` false drive `X`
        // both ways, and with it everything else on the chain.
        const { engine, variableId, rootIds } = buildArgument({
            conclusion: v("X"),
            premises: [implies(v("A"), v("X")), implies(v("X"), v("F"))],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: true,
                [variableId("F")]: false,
            },
            operatorAssignments: {
                [rootIds[0]]: "accepted",
                [rootIds[1]]: "accepted",
            },
        })

        expect(result.contestedVariableIds).toContain(variableId("X"))
        expect(result.contestedClaimIds).toContain("claim-X")
        // Each claim here has one variable, so the two lists name the same
        // propositions.
        const claimOf = (id: string): string | undefined =>
            engine.getClaimIdForVariable(id)
        expect(result.contestedClaimIds).toEqual(
            [...new Set(result.contestedVariableIds!.map(claimOf))].sort()
        )
    })

    it("does not report agreeing or partly unknown claims", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("A"),
            premises: [and(v("A2"), v("B"), v("B2"), v("C"))],
            extraVariables: [
                { name: "A2", claim: "A" },
                { name: "B2", claim: "B" },
            ],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: true,
                [variableId("A2")]: true,
                [variableId("B")]: true,
                [variableId("C")]: false,
            },
            operatorAssignments: {},
        })

        expect(result.ok).toBe(true)
        expect(result.contestedClaimIds).toEqual([])
    })

    it("is always present, with diagnostics on or off", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("A"),
            premises: [implies(v("B"), v("A"))],
        })
        const assignment = {
            variables: { [variableId("B")]: true },
            operatorAssignments: {},
        }

        expect(engine.evaluate(assignment).contestedClaimIds).toEqual([])
        expect(
            engine.evaluate(assignment, { includeDiagnostics: false })
                .contestedClaimIds
        ).toEqual([])
    })

    it("counts two versions of one claim as one claim", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("A"),
            premises: [and(v("A2"), v("B"))],
            extraVariables: [{ name: "A2", claim: "A", version: 1 }],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: true,
                [variableId("A2")]: false,
                [variableId("B")]: true,
            },
            operatorAssignments: {},
        })

        expect(result.ok).toBe(true)
        expect(result.contestedClaimIds).toEqual(["claim-A"])
    })

    it("ignores a variable no premise names", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("A"),
            premises: [and(v("B"), v("C"))],
            extraVariables: [{ name: "A2", claim: "A" }],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("A")]: true,
                [variableId("A2")]: false,
            },
            operatorAssignments: {},
        })

        expect(result.ok).toBe(true)
        expect(result.contestedClaimIds).toEqual([])
    })

    it("lists contested claims in sorted order", () => {
        const { engine, variableId } = buildArgument({
            conclusion: v("Z"),
            premises: [and(v("M"), v("M2"), v("Z2"))],
            extraVariables: [
                { name: "Z2", claim: "Z" },
                { name: "M2", claim: "M" },
            ],
        })
        const result = engine.evaluate({
            variables: {
                [variableId("Z")]: true,
                [variableId("Z2")]: false,
                [variableId("M")]: false,
                [variableId("M2")]: true,
            },
            operatorAssignments: {},
        })

        expect(result.contestedClaimIds).toEqual(["claim-M", "claim-Z"])
    })
})
