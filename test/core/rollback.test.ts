// Rollback after a failed edit or a call to `rollback`: premise objects a
// caller holds stay the engine's, a failed edit is undone completely, and
// subscribers hear about a rollback only when they could have seen what it
// took back.

import { describe, expect, it } from "vitest"
import {
    ArgumentEngine,
    InvariantViolationError,
    PremiseEngine,
} from "../../src/lib/index"
import type { TArgumentEngineSnapshot } from "../../src/lib/index"
import type {
    TInvariantValidationResult,
    TInvariantViolation,
} from "../../src/lib/types/validation"
import type { TClaimLookup } from "../../src/lib/core/interfaces/library.interfaces"
import { ARG, aLib, makeOpExpr, makeVar, makeVarExpr } from "./fixtures"

const forcedViolation: TInvariantViolation = {
    code: "TEST_FORCED_FAILURE",
    message: "forced by the test",
    entityType: "argument",
    entityId: ARG.id,
}

/** An engine whose final check can be made to fail once, on demand. */
class TestEngine extends ArgumentEngine {
    public failNextCheck = false

    public override validateInvariants(): TInvariantValidationResult {
        if (this.failNextCheck) {
            this.failNextCheck = false
            return { ok: false, violations: [forcedViolation] }
        }
        return super.validateInvariants()
    }

    public runChecked<T>(fn: () => T): T {
        return this.withValidation(fn)
    }
}

function countCalls(engine: ArgumentEngine): { calls: number } {
    const counter = { calls: 0 }
    engine.subscribe(() => {
        counter.calls++
    })
    return counter
}

function expectSameAsFresh(
    engine: ArgumentEngine,
    snapshot: TArgumentEngineSnapshot,
    claimLibrary: TClaimLookup
): void {
    const fresh = ArgumentEngine.fromSnapshot(snapshot, claimLibrary)
    expect(engine.snapshot()).toEqual(fresh.snapshot())
    const argument = engine.getArgument()
    const freshArgument = fresh.getArgument()
    expect(argument.checksum).toBe(freshArgument.checksum)
    expect(argument.descendantChecksum).toBe(freshArgument.descendantChecksum)
    expect(argument.combinedChecksum).toBe(freshArgument.combinedChecksum)
    const reactive = engine.getSnapshot()
    const freshReactive = fresh.getSnapshot()
    expect(reactive).toEqual(freshReactive)
    expect(Object.keys(reactive.premises)).toEqual(
        Object.keys(freshReactive.premises)
    )
    expect(engine.listPremiseIds()).toEqual(fresh.listPremiseIds())
    expect(engine.getVariables()).toEqual(fresh.getVariables())
}

function permissiveEngine(): {
    engine: TestEngine
    lib: ReturnType<typeof aLib>
} {
    const lib = aLib()
    const engine = new TestEngine(ARG, lib, { behavior: "permissive" })
    return { engine, lib }
}

describe("PremiseEngine failed edits", () => {
    it("a rejected premise edit restores checksums and tells subscribers", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        const { result: pm } = engine.createPremiseWithId("p1")
        const before = pm.combinedChecksum()
        engine.getSnapshot()
        const counter = countCalls(engine)
        const seen: number[] = []
        engine.subscribe(() => {
            seen.push(
                Object.keys(engine.getSnapshot().premises.p1.expressions).length
            )
        })
        pm.setArgumentValidateCallback(() => ({
            ok: false,
            violations: [forcedViolation],
        }))

        expect(() =>
            pm.addExpression(makeVarExpr("x1", "v1", { premiseId: "p1" }))
        ).toThrow(InvariantViolationError)

        expect(pm.getExpressions()).toEqual([])
        expect(pm.combinedChecksum()).toBe(before)
        expect(counter.calls).toBe(2)
        expect(seen).toEqual([1, 0])
    })

    it("an error from a nested step undoes the premise edit", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        const { result: pm } = engine.createPremiseWithId("p1")
        pm.setMutationFollowUp(() => {
            throw new InvariantViolationError([forcedViolation])
        })

        expect(() =>
            pm.addExpression(makeVarExpr("x1", "v1", { premiseId: "p1" }))
        ).toThrow(InvariantViolationError)

        expect(pm.getExpressions()).toEqual([])
        expect(engine.hasExpression("x1")).toBe(false)
    })
})
