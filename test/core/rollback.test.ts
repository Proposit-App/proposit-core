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
import { VariableManager } from "../../src/lib/core/variable-manager"
import {
    ARG,
    aLib,
    makeFormulaExpr,
    makeOpExpr,
    makeVar,
    makeVarExpr,
} from "./fixtures"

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

describe("ArgumentEngine rollback keeps premise objects", () => {
    it("a failed edit leaves a held derivation premise showing the restored claim", () => {
        const lib = aLib()
        lib.create({ id: "c1", type: "normal" })
        lib.create({ id: "c2", type: "normal" })
        const engine = new TestEngine(ARG, lib, { behavior: "permissive" })
        engine.createPremise()
        const { result: held } = engine.createPremise({
            type: "derivation",
            derivedClaimId: "c1",
        })
        engine.failNextCheck = true

        expect(() =>
            engine.retargetDerivationPremise(held.getId(), "c2")
        ).toThrow(InvariantViolationError)

        expect(
            (held.toPremiseData() as unknown as { derivedClaimId: string })
                .derivedClaimId
        ).toBe("c1")
        expect(engine.getPremise(held.getId())).toBe(held)
        expect(held.detached).toBe(false)
    })

    it("rollback restores a held premise in place", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        const { result: held } = engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        held.addExpression(makeVarExpr("e1", "v1", { premiseId: "p1" }))

        engine.rollback(snap)

        expect(engine.getPremise("p1")).toBe(held)
        expect(held.getExpressions()).toEqual([])
        held.addExpression(makeVarExpr("e2", "v1", { premiseId: "p1" }))
        expect(engine.getPremise("p1")!.getExpression("e2")).toBeDefined()
        expect(engine.hasExpression("e2")).toBe(true)
        expect(engine.getExpressionPremiseId("e2")).toBe("p1")
        expect(engine.validateInvariants().ok).toBe(true)
    })

    it("a held premise reads the restored variables", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        const { result: held } = engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        engine.removeVariable("v1")
        engine.addVariable(makeVar("v2", "Q"))

        engine.rollback(snap)

        const ids = held.getVariables().map((v) => v.id)
        expect(ids).toContain("v1")
        expect(ids).not.toContain("v2")
        held.addExpression(makeVarExpr("e1", "v1", { premiseId: "p1" }))
        expect(engine.getExpressionPremiseId("e1")).toBe("p1")
    })

    describe("the restored engine equals one loaded from the snapshot", () => {
        function withTwoPremises() {
            const { engine, lib } = permissiveEngine()
            engine.addVariable(makeVar("v1", "P"))
            engine.addVariable(makeVar("v2", "Q"))
            const { result: p1 } = engine.createPremiseWithId("p1")
            p1.addExpression(makeOpExpr("o1", "implies", { premiseId: "p1" }))
            p1.addExpression(
                makeVarExpr("x1", "v1", {
                    premiseId: "p1",
                    parentId: "o1",
                    position: 0,
                })
            )
            p1.addExpression(
                makeVarExpr("x2", "v2", {
                    premiseId: "p1",
                    parentId: "o1",
                    position: 1,
                })
            )
            const { result: p2 } = engine.createPremiseWithId("p2")
            p2.addExpression(makeVarExpr("y1", "v1", { premiseId: "p2" }))
            return { engine, lib, p1, p2 }
        }

        it("after a premise changed", () => {
            const { engine, lib, p1 } = withTwoPremises()
            const snap = engine.snapshot()
            p1.removeExpression("x2", true)
            p1.setExtras({ label: "changed" })
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("after a premise was added", () => {
            const { engine, lib } = withTwoPremises()
            const snap = engine.snapshot()
            engine.createPremiseWithId("p3")
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("after a premise was removed", () => {
            const { engine, lib } = withTwoPremises()
            const snap = engine.snapshot()
            engine.removePremise("p1")
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("after a premise was removed and re-created with the same id", () => {
            const { engine, lib } = withTwoPremises()
            const snap = engine.snapshot()
            engine.removePremise("p2")
            engine.createPremiseWithId("p2")
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("after variables were added, removed and renamed", () => {
            const { engine, lib } = withTwoPremises()
            const snap = engine.snapshot()
            engine.addVariable(makeVar("v3", "R"))
            engine.updateVariable("v2", { symbol: "Q2" })
            engine.removeVariable("v1")
            const premiseBound = engine
                .getVariables()
                .find((v) => "boundPremiseId" in v)!
            engine.removeVariable(premiseBound.id)
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("for a custom configuration through JSON, onto a default engine", () => {
            const lib = aLib()
            const source = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
                checksumConfig: {
                    variableFields: new Set(["id", "symbol"]),
                    premiseFields: new Set(["id", "argumentId"]),
                },
                positionConfig: { min: 0, max: 1000, initial: 500 },
            })
            source.addVariable(makeVar("v1", "P"))
            const { result: p } = source.createPremiseWithId("p1")
            p.addExpression(
                makeVarExpr("x1", "v1", { premiseId: "p1", position: 500 })
            )
            const snap = JSON.parse(
                JSON.stringify(source.snapshot())
            ) as TArgumentEngineSnapshot
            const engine = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
            })
            engine.createPremiseWithId("p1")
            engine.rollback(snap)
            expectSameAsFresh(engine, snap, lib)
        })

        it("using the snapshot's id generator where it carries one", () => {
            const lib = aLib()
            let n = 0
            const snapshotIds = () => `snap-${++n}`
            const source = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
                generateId: snapshotIds,
            })
            source.addVariable(makeVar("v1", "P"))
            source.createPremiseWithId("p1")
            const snap = source.snapshot()
            const engine = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
            })

            engine.rollback(snap)

            const restored = engine.snapshot()
            expect(restored.variables.config?.generateId).toBe(snapshotIds)
            expect(restored.premises[0].config?.generateId).toBe(snapshotIds)
            expect(restored.variables).toEqual(snap.variables)
        })

        it("using the engine's id generator for a snapshot without one", () => {
            const lib = aLib()
            const engineIds = () => "engine-id"
            const source = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
            })
            source.addVariable(makeVar("v1", "P"))
            source.createPremiseWithId("p1")
            const snap = JSON.parse(
                JSON.stringify(source.snapshot())
            ) as TArgumentEngineSnapshot
            const engine = new ArgumentEngine(ARG, lib, {
                behavior: "permissive",
                generateId: engineIds,
            })
            const { result: held } = engine.createPremiseWithId("p1")

            engine.rollback(snap)

            expect(engine.getPremise("p1")).toBe(held)
            expect(
                (held as unknown as { generateId: () => string }).generateId
            ).toBe(engineIds)
            const { changes } = held.addExpression(
                makeVarExpr("x1", "v1", { premiseId: "p1" })
            )
            expect(changes.expressions?.added).toHaveLength(1)
            held.toggleNegation("x1")
            expect(held.getRootExpressionId()).toBe("engine-id")
        })

        it("reporting no id generator for a snapshot without one", () => {
            const { engine: source, lib } = withTwoPremises()
            const snap = JSON.parse(
                JSON.stringify(source.snapshot())
            ) as TArgumentEngineSnapshot
            const restored = ["a", "b"].map((id) => {
                const engine = new ArgumentEngine(ARG, lib, {
                    behavior: "permissive",
                    generateId: () => id,
                })
                engine.rollback(snap)
                return engine.snapshot()
            })
            const fresh = ArgumentEngine.fromSnapshot(snap, lib).snapshot()

            expect(restored[1]).toStrictEqual(restored[0])
            expect(fresh).toStrictEqual(restored[0])
            expect(structuredClone(restored[0])).toStrictEqual(restored[0])
        })
    })

    it("a premise the rollback removes is detached", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        const { result: held } = engine.createPremiseWithId("p2")
        held.addExpression(makeVarExpr("x1", "v1", { premiseId: "p2" }))
        const dataBefore = held.toPremiseData()
        const expressionsBefore = held.getExpressions()

        engine.rollback(snap)

        expect(held.detached).toBe(true)
        const after = engine.snapshot()
        const counter = countCalls(engine)
        const edits: (() => unknown)[] = [
            () =>
                held.addExpression(
                    makeVarExpr("x2", "v1", {
                        premiseId: "p2",
                        parentId: null,
                    })
                ),
            () => held.setExtras({}),
            () => held.loadExpressions([]),
        ]
        for (const edit of edits) {
            expect(edit).toThrow(/detached property is true/)
            expect(engine.snapshot()).toEqual(after)
        }
        expect(counter.calls).toBe(0)
        expect(held.getId()).toBe("p2")
        expect(held.toPremiseData()).toEqual(dataBefore)
        expect(held.getExpressions()).toEqual(expressionsBefore)
    })

    it("live and restored premises are not detached", () => {
        const { engine } = permissiveEngine()
        const { result: kept } = engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        engine.createPremiseWithId("p2")
        engine.rollback(snap)
        expect(kept.detached).toBe(false)
        expect(engine.getPremise("p1")!.detached).toBe(false)
        expect(
            PremiseEngine.fromSnapshot(
                snap.premises[0],
                ARG,
                new VariableManager()
            ).detached
        ).toBe(false)
    })

    it("a failed edit that re-created a premise keeps the original object", () => {
        const { engine } = permissiveEngine()
        engine.createPremiseWithId("p1")
        const { result: held } = engine.createPremiseWithId("p2")
        let created: PremiseEngine | undefined

        expect(() =>
            engine.runChecked(() => {
                engine.removePremise("p2")
                created = engine.createPremiseWithId("p2").result
                throw new Error("stop")
            })
        ).toThrow("stop")

        expect(engine.getPremise("p2")).toBe(held)
        expect(held.detached).toBe(false)
        expect(created).toBeDefined()
        expect(created).not.toBe(held)
        expect(created!.detached).toBe(true)
        expect(() => created!.setExtras({})).toThrow(
            /detached property is true/
        )
    })

    it("a rejected rollback keeps every held premise", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        const { result: held } = engine.createPremiseWithId("p1")
        const bad = {
            ...engine.snapshot(),
            premises: [],
            conclusionPremiseId: "nonexistent",
        }

        expect(() => engine.rollback(bad)).toThrow(InvariantViolationError)

        expect(engine.getPremise("p1")).toBe(held)
        expect(held.detached).toBe(false)
        held.addExpression(makeVarExpr("x1", "v1", { premiseId: "p1" }))
        expect(engine.getExpressionPremiseId("x1")).toBe("p1")
    })

    it("a rollback whose snapshot fails to load leaves the engine as it was", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        engine.addVariable(makeVar("v2", "Q"))
        engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        const { result: held } = engine.createPremiseWithId("p2")
        held.addExpression(makeVarExpr("y1", "v1", { premiseId: "p2" }))
        const before = engine.snapshot()
        const calls = countCalls(engine)
        // Two variables with one symbol: the variable store refuses the
        // second partway through loading.
        const q = snap.variables.variables.find((v) => v.id === "v2")!
        const bad = {
            ...snap,
            variables: {
                ...snap.variables,
                variables: [{ ...q, id: "v9" }, ...snap.variables.variables],
            },
        }

        expect(() => engine.rollback(bad)).toThrow(
            /Variable symbol "Q" already exists/
        )

        expect(engine.snapshot()).toEqual(before)
        expect(engine.getPremise("p2")).toBe(held)
        expect(held.detached).toBe(false)
        expect(engine.validateInvariants().ok).toBe(true)
        expect(calls.calls).toBe(0)
        expect(() => held.setExtras({})).not.toThrow()
    })

    it("rollback notifies once, after the engine is restored", () => {
        const { engine, lib } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        engine.createPremiseWithId("p1")
        const snap = engine.snapshot()
        engine.createPremiseWithId("p2")
        engine.addVariable(makeVar("v2", "Q"))
        const seen: unknown[] = []
        engine.subscribe(() => {
            seen.push(engine.getSnapshot())
        })

        engine.rollback(snap)

        expect(seen).toHaveLength(1)
        expect(seen[0]).toEqual(
            ArgumentEngine.fromSnapshot(snap, lib).getSnapshot()
        )
    })
})

describe("ArgumentEngine failed edits", () => {
    it("a nested failure undoes the outer edit", () => {
        const { engine } = permissiveEngine()
        engine.createPremiseWithId("p1")
        const before = engine.snapshot()

        expect(() =>
            engine.runChecked(() => {
                engine.createPremiseWithId("p9")
                engine.failNextCheck = true
                engine.addVariable(makeVar("v1", "P"))
            })
        ).toThrow(InvariantViolationError)

        expect(engine.hasPremise("p9")).toBe(false)
        expect(engine.snapshot()).toEqual(before)
    })

    describe("a refused edit that changed nothing notifies no one", () => {
        it("when the edit throws a plain error", () => {
            const { engine } = permissiveEngine()
            engine.createPremiseWithId("p1")
            const reactive = engine.getSnapshot()
            const counter = countCalls(engine)

            expect(() => engine.createPremiseWithId("p1")).toThrow(
                /already exists/
            )

            expect(counter.calls).toBe(0)
            expect(engine.getSnapshot()).toBe(reactive)
        })

        it("when the edit throws an InvariantViolationError", () => {
            const { engine } = permissiveEngine()
            engine.createPremiseWithId("p1")
            const reactive = engine.getSnapshot()
            const counter = countCalls(engine)

            expect(() =>
                engine.createPremise({
                    type: "derivation",
                    derivedClaimId: "no-such-claim",
                })
            ).toThrow(InvariantViolationError)

            expect(counter.calls).toBe(0)
            expect(engine.getSnapshot()).toBe(reactive)
        })
    })

    it("a failed edit subscribers heard about notifies again", () => {
        const { engine } = permissiveEngine()
        engine.createPremiseWithId("p1")
        const before = engine.getSnapshot()
        const seen: string[][] = []
        engine.subscribe(() => {
            seen.push(Object.keys(engine.getSnapshot().premises))
        })

        expect(() =>
            engine.runChecked(() => {
                engine.createPremiseWithId("p2")
                throw new Error("stop")
            })
        ).toThrow("stop")

        expect(seen).toEqual([["p1", "p2"], ["p1"]])
        expect(engine.getSnapshot()).toEqual(before)
    })

    it("a rejected rollback notifies no one", () => {
        const { engine } = permissiveEngine()
        engine.createPremiseWithId("p1")
        const reactive = engine.getSnapshot()
        const counter = countCalls(engine)
        const bad = {
            ...engine.snapshot(),
            premises: [],
            conclusionPremiseId: "nonexistent",
        }

        expect(() => engine.rollback(bad)).toThrow(InvariantViolationError)

        expect(counter.calls).toBe(0)
        expect(engine.getSnapshot()).toBe(reactive)
    })
})

describe("ArgumentEngine setExtras", () => {
    it("is undone when a subscriber throws", () => {
        const { engine } = permissiveEngine()
        engine.setExtras({ title: "before" })
        engine.subscribe(() => {
            if (engine.getExtras().title === "after") {
                throw new Error("subscriber failed")
            }
        })

        expect(() => engine.setExtras({ title: "after" })).toThrow(
            "subscriber failed"
        )

        expect(engine.getExtras()).toEqual({ title: "before" })
    })

    it("notifies no one when refused before anyone was told", () => {
        const engine = new ArgumentEngine(ARG, aLib(), {
            checksumConfig: { argumentFields: new Set(["id", "title"]) },
        })
        engine.setExtras({ title: "before" })
        const reactive = engine.getSnapshot()
        const counter = countCalls(engine)

        // A checksum cannot be computed from a bigint.
        expect(() => engine.setExtras({ title: 1n })).toThrow(TypeError)

        expect(counter.calls).toBe(0)
        expect(engine.getSnapshot()).toBe(reactive)
        expect(engine.getExtras()).toEqual({ title: "before" })
    })
})

describe("ArgumentEngine ensureClaimBoundVariable", () => {
    it("is undone when a subscriber throws", () => {
        const { engine } = permissiveEngine()
        const before = engine.snapshot()
        const seenBefore = engine.getSnapshot()
        engine.subscribe(() => {
            if (engine.getVariables().length > 0) {
                throw new Error("subscriber failed")
            }
        })

        expect(() => engine.ensureClaimBoundVariable("claim-default")).toThrow(
            "subscriber failed"
        )

        expect(engine.snapshot()).toEqual(before)
        expect(engine.getSnapshot()).toEqual(seenBefore)
    })

    it("is undone with the edit a subscriber made it during", () => {
        const { engine } = permissiveEngine()
        const { result: p1 } = engine.createPremiseWithId("p1")
        const { result: p2 } = engine.createPremiseWithId("p2")
        const before = engine.snapshot()
        const seenBefore = engine.getSnapshot()
        let changed = false
        engine.subscribe(() => {
            if (changed) return
            changed = true
            const { id } = engine.ensureClaimBoundVariable("claim-default")
            p2.addExpression(makeVarExpr("x", id, { premiseId: "p2" }))
            throw new Error("subscriber failed")
        })

        expect(() => p1.updateExtras({ label: "x" })).toThrow(
            "subscriber failed"
        )

        expect(engine.snapshot()).toEqual(before)
        expect(engine.getSnapshot()).toEqual(seenBefore)
    })
})

describe("ArgumentEngine patchExpressionAppFields", () => {
    /** p1 is V, its expression "x", and p2 is empty. */
    function engineWithExpression(): ArgumentEngine {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v", "V"))
        const { result: p1 } = engine.createPremiseWithId("p1")
        p1.addExpression(makeVarExpr("x", "v", { premiseId: "p1" }))
        engine.createPremiseWithId("p2")
        return engine
    }

    function isMarked(engine: ArgumentEngine): boolean {
        return "enthymeme" in engine.getExpression("x")!
    }

    it("shows the new fields to a caller who reads the expression again", () => {
        const engine = engineWithExpression()

        engine.patchExpressionAppFields("x", { enthymeme: true })

        expect(engine.getExpression("x")).toMatchObject({ enthymeme: true })
        expect(engine.getSnapshot().premises.p1.expressions.x).toMatchObject({
            enthymeme: true,
        })
    })

    it("leaves a snapshot taken before it as it was", () => {
        const engine = engineWithExpression()
        const before = engine.snapshot()

        engine.patchExpressionAppFields("x", { enthymeme: true })
        engine.rollback(before)

        expect(isMarked(engine)).toBe(false)
    })

    it("is undone when a subscriber throws", () => {
        const engine = engineWithExpression()
        const checksum = engine.combinedChecksum()
        const seenBefore = structuredClone(engine.getSnapshot())
        engine.subscribe(() => {
            if (isMarked(engine)) throw new Error("subscriber failed")
        })

        expect(() =>
            engine.patchExpressionAppFields("x", { enthymeme: true })
        ).toThrow("subscriber failed")

        expect(isMarked(engine)).toBe(false)
        expect(engine.combinedChecksum()).toBe(checksum)
        expect(engine.getSnapshot()).toEqual(seenBefore)
    })

    const laterChanges: [string, (engine: ArgumentEngine) => void][] = [
        ["on its own", () => undefined],
        [
            "followed by the removal of the expression",
            (engine) => engine.getPremise("p1")!.removeExpression("x", true),
        ],
        [
            "followed by a change to the whole argument",
            (engine) => engine.removePremise("p1"),
        ],
    ]

    describe.each(["p1", "p2"])("is undone with a failed edit to %s", (id) => {
        it.each(laterChanges)("%s", (_title, changeLater) => {
            const engine = engineWithExpression()
            const checksum = engine.combinedChecksum()
            const seenBefore = structuredClone(engine.getSnapshot())
            let changed = false
            engine.subscribe(() => {
                if (changed) return
                changed = true
                engine.patchExpressionAppFields("x", { enthymeme: true })
                changeLater(engine)
                throw new Error("subscriber failed")
            })

            expect(() =>
                engine.getPremise(id)!.updateExtras({ label: "x" })
            ).toThrow("subscriber failed")

            expect(isMarked(engine)).toBe(false)
            expect(engine.combinedChecksum()).toBe(checksum)
            expect(engine.getSnapshot()).toEqual(seenBefore)
        })
    })
})

describe("ArgumentEngine removePremise detaches the premise object", () => {
    it("a premise removed with removePremise refuses edits", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        engine.createPremiseWithId("p1")
        const { result: held } = engine.createPremiseWithId("p2")
        held.addExpression(makeVarExpr("y1", "v1", { premiseId: "p2" }))
        const dataBefore = held.toPremiseData()
        const expressionsBefore = held.getExpressions()

        engine.removePremise("p2")
        const after = engine.snapshot()
        const counter = countCalls(engine)

        expect(held.detached).toBe(true)
        expect(() =>
            held.addExpression(
                makeVarExpr("x1", "v1", { premiseId: "p2", parentId: null })
            )
        ).toThrow(/detached property is true/)
        expect(engine.hasExpression("x1")).toBe(false)
        expect(engine.snapshot()).toEqual(after)
        expect(counter.calls).toBe(0)
        expect(held.toPremiseData()).toEqual(dataBefore)
        expect(held.getExpressions()).toEqual(expressionsBefore)
    })

    it("a failed removePremise restores the same object", () => {
        const { engine } = permissiveEngine()
        engine.addVariable(makeVar("v1", "P"))
        engine.createPremiseWithId("p1")
        const { result: held } = engine.createPremiseWithId("p2")
        engine.failNextCheck = true

        expect(() => engine.removePremise("p2")).toThrow(
            InvariantViolationError
        )

        expect(engine.getPremise("p2")).toBe(held)
        expect(held.detached).toBe(false)
        held.addExpression(makeVarExpr("x1", "v1", { premiseId: "p2" }))
        expect(engine.getPremise("p2")!.getExpression("x1")).toBeDefined()
        expect(engine.hasExpression("x1")).toBe(true)
    })
})

describe("a failed premise edit restores the other premises", () => {
    /** p1 is NOT(NOT(V)), which normalization reduces to V. */
    function addDoubleNegation(engine: ArgumentEngine): void {
        const { result: p1 } = engine.createPremiseWithId("p1")
        p1.addExpression(makeOpExpr("n1", "not", { premiseId: "p1" }))
        p1.addExpression(
            makeOpExpr("n2", "not", { premiseId: "p1", parentId: "n1" })
        )
        p1.addExpression(
            makeVarExpr("x1", "v", { premiseId: "p1", parentId: "n2" })
        )
    }

    /**
     * p1 = NOT(NOT(V)), p2 = AND(OR(V, V), V) and p3 = V, loaded as stored,
     * so the first edit normalizes p1 and p2. Normalizing p2 generates one
     * id, for the formula it puts around the OR.
     */
    function loadUnnormalized(generateId?: () => string): ArgumentEngine {
        const lib = aLib()
        const engine = new ArgumentEngine(ARG, lib, { behavior: "permissive" })
        engine.addVariable(makeVar("v", "V"))
        addDoubleNegation(engine)
        const { result: p2 } = engine.createPremiseWithId("p2")
        const inP2 = (parentId: string, position: number) => ({
            premiseId: "p2",
            parentId,
            position,
        })
        p2.addExpression(makeOpExpr("id-1", "and", { premiseId: "p2" }))
        p2.addExpression(makeOpExpr("or", "or", inP2("id-1", 0)))
        p2.addExpression(makeVarExpr("x2", "v", inP2("or", 0)))
        p2.addExpression(makeVarExpr("x3", "v", inP2("or", 1)))
        p2.addExpression(makeVarExpr("x4", "v", inP2("id-1", 1)))
        const { result: p3 } = engine.createPremiseWithId("p3")
        p3.addExpression(makeVarExpr("x5", "v", { premiseId: "p3" }))
        const stored = JSON.parse(
            JSON.stringify(engine.snapshot())
        ) as TArgumentEngineSnapshot
        return ArgumentEngine.fromSnapshot(stored, lib, "ignore", generateId)
    }

    /** The first id it generates is one p2 already holds. */
    function loadWithRepeatedId(): ArgumentEngine {
        let count = 0
        return loadUnnormalized(() => `id-${++count}`)
    }

    function editP3(engine: ArgumentEngine): void {
        engine.getPremise("p3")!.updateExtras({ label: "x" })
    }

    it("when a generated id is already taken", () => {
        const engine = loadWithRepeatedId()
        const before = engine.snapshot()

        expect(() => editP3(engine)).toThrow(/S-10/)

        expect(engine.snapshot()).toEqual(before)
        expect(engine.hasExpression("n1")).toBe(true)
    })

    it("when normalization runs out of positions", () => {
        const engine = new ArgumentEngine(ARG, aLib(), {
            behavior: "permissive",
            positionConfig: { min: 0, max: 3, initial: 0 },
        })
        engine.addVariable(makeVar("v", "V"))
        addDoubleNegation(engine)
        const { result: p2 } = engine.createPremiseWithId("p2")
        const inP2 = (parentId: string, position: number) => ({
            premiseId: "p2",
            parentId,
            position,
        })
        p2.addExpression(makeOpExpr("o1", "or", { premiseId: "p2" }))
        p2.addExpression(makeVarExpr("y0", "v", inP2("o1", 0)))
        p2.addExpression(makeFormulaExpr("f", inP2("o1", 1)))
        p2.addExpression(makeOpExpr("o2", "or", inP2("f", 0)))
        for (const position of [0, 1, 2]) {
            p2.addExpression(
                makeVarExpr(`z${position}`, "v", inP2("o2", position))
            )
        }
        engine.createPremiseWithId("p3")
        engine.setBehavior("assistive")
        const before = engine.snapshot()

        expect(() => editP3(engine)).toThrow(/AN-4/)

        expect(engine.snapshot()).toEqual(before)
    })

    it("when a subscriber throws", () => {
        const engine = loadUnnormalized()
        const before = engine.snapshot()
        engine.subscribe(() => {
            if (engine.getPremise("p2")!.getExpressions().length > 5) {
                throw new Error("subscriber failed")
            }
        })

        expect(() => editP3(engine)).toThrow("subscriber failed")

        expect(engine.snapshot()).toEqual(before)
    })

    it("when a subscriber also throws while the edit is undone", () => {
        const engine = loadUnnormalized()
        const before = engine.snapshot()
        let failing = false
        engine.subscribe(() => {
            failing ||= engine.getPremise("p2")!.getExpressions().length > 5
            if (failing) throw new Error("subscriber failed")
        })

        expect(() => editP3(engine)).toThrow("subscriber failed")

        expect(engine.snapshot()).toEqual(before)
    })

    it("when the final check refuses the edit", () => {
        const engine = loadUnnormalized()
        const before = engine.snapshot()
        engine.getPremise("p3")!.setArgumentValidateCallback(() => ({
            ok: false,
            violations: [forcedViolation],
        }))

        expect(() => editP3(engine)).toThrow(InvariantViolationError)

        expect(engine.snapshot()).toEqual(before)
    })

    it("when the final check itself throws", () => {
        const engine = loadUnnormalized()
        const before = engine.snapshot()
        engine.getPremise("p3")!.setArgumentValidateCallback(() => {
            throw new Error("check failed")
        })

        expect(() => editP3(engine)).toThrow("check failed")

        expect(engine.snapshot()).toEqual(before)
    })

    it("when a subscriber makes the failing edit during another edit", () => {
        const engine = loadWithRepeatedId()
        let before: unknown
        let after: unknown
        engine.subscribe(() => {
            if (before !== undefined) return
            before = engine.snapshot()
            expect(() =>
                engine.getPremise("p2")!.updateExtras({ label: "y" })
            ).toThrow(/S-10/)
            after = engine.snapshot()
        })

        editP3(engine)

        expect(before).toBeDefined()
        expect(after).toEqual(before)
        expect(engine.getPremise("p1")!.toDisplayString()).toBe("V")
    })

    it("and so does a failed normalize call", () => {
        const engine = loadWithRepeatedId()
        const before = engine.snapshot()

        expect(() => engine.normalize()).toThrow(/S-10/)

        expect(engine.snapshot()).toEqual(before)
    })

    it("subscribers never see the argument partly restored", () => {
        const engine = loadWithRepeatedId()
        const before = engine.getSnapshot()
        const seen: ReturnType<typeof engine.getSnapshot>[] = []
        engine.subscribe(() => seen.push(engine.getSnapshot()))

        expect(() => editP3(engine)).toThrow(/S-10/)

        expect(seen.at(-1)).toEqual(before)
        const p3Restored = seen.filter(
            ({ premises }) => !("label" in premises.p3.premise)
        )
        expect(p3Restored).toHaveLength(1)
    })

    it("a held premise object stays the engine's own", () => {
        const engine = loadWithRepeatedId()
        const held = engine.getPremise("p1")!
        const before = held.snapshot()

        expect(() => editP3(engine)).toThrow(/S-10/)

        expect(held.snapshot()).toEqual(before)
        expect(engine.getPremise("p1")).toBe(held)
        engine.setBehavior("permissive")
        held.removeExpression("n1", true)
        expect(engine.hasExpression("x1")).toBe(false)
    })

    describe("also takes back what a subscriber changed meanwhile", () => {
        /**
         * p1 is NOT(NOT(V)), p2 is W and the conclusion, p3 is B, which is
         * bound to p2, and p4 is empty.
         */
        function boundEngine(): ArgumentEngine {
            const { engine } = permissiveEngine()
            engine.addVariable(makeVar("v", "V"))
            engine.addVariable(makeVar("w", "W"))
            addDoubleNegation(engine)
            const { result: p2 } = engine.createPremiseWithId("p2")
            p2.addExpression(makeVarExpr("y1", "w", { premiseId: "p2" }))
            engine.setConclusionPremise("p2")
            bind(engine, "b", "p2")
            const { result: p3 } = engine.createPremiseWithId("p3")
            p3.addExpression(makeVarExpr("z1", "b", { premiseId: "p3" }))
            engine.createPremiseWithId("p4")
            return engine
        }

        function bind(
            engine: ArgumentEngine,
            id: string,
            boundPremiseId: string
        ): void {
            engine.bindVariableToPremise({
                id,
                argumentId: ARG.id,
                argumentVersion: ARG.version,
                symbol: id.toUpperCase(),
                boundPremiseId,
                boundArgumentId: ARG.id,
                boundArgumentVersion: ARG.version,
            })
        }

        const changes: [string, string, (engine: ArgumentEngine) => void][] = [
            [
                "a variable bound to another premise",
                "p4",
                (engine) => {
                    engine.getPremise("p3")!.removeExpression("z1", true)
                    engine.updateVariable("b", { boundPremiseId: "p3" })
                },
            ],
            [
                "a variable removed and its id bound to the edited premise",
                "p3",
                (engine) => {
                    engine.removeVariable("b")
                    bind(engine, "b", "p3")
                },
            ],
            [
                "a removed variable",
                "p4",
                (engine) => engine.removeVariable("v"),
            ],
            [
                "a removed variable the edited premise uses",
                "p1",
                (engine) => engine.removeVariable("v"),
            ],
            [
                "the edited premise removed",
                "p1",
                (engine) => engine.removePremise("p1"),
            ],
            [
                "a premise removed after it was edited",
                "p4",
                (engine) => {
                    engine.getPremise("p1")!.removeExpression("n1", true)
                    engine.removePremise("p1")
                },
            ],
            [
                "a premise added and edited",
                "p4",
                (engine) => {
                    const { result } = engine.createPremiseWithId("p5")
                    result.addExpression(
                        makeVarExpr("q1", "w", { premiseId: "p5" })
                    )
                },
            ],
            [
                "another conclusion",
                "p4",
                (engine) => engine.setConclusionPremise("p1"),
            ],
            [
                "the argument's extras",
                "p4",
                (engine) => engine.setExtras({ title: "changed" }),
            ],
            [
                "a rollback to an earlier state",
                "p4",
                (engine) =>
                    engine.rollback(new ArgumentEngine(ARG, aLib()).snapshot()),
            ],
        ]

        it.each(changes)("%s", (_title, editedId, change) => {
            const engine = boundEngine()
            const held = engine.listPremises()
            const before = engine.snapshot()
            const seenBefore = engine.getSnapshot()
            let changed = false
            engine.subscribe(() => {
                if (changed) return
                changed = true
                change(engine)
                throw new Error("subscriber failed")
            })

            expect(() =>
                engine.getPremise(editedId)!.updateExtras({ label: "x" })
            ).toThrow("subscriber failed")

            expect(engine.snapshot()).toEqual(before)
            expect(engine.getSnapshot()).toEqual(seenBefore)
            expect(engine.validateInvariants().violations).toEqual([])
            for (const premise of held) {
                expect(engine.getPremise(premise.getId())).toBe(premise)
                expect(premise.detached).toBe(false)
            }
            engine.addVariable(makeVar("u", "U"))
        })
    })

    describe("a failed edit a subscriber makes during another edit", () => {
        it.each(["p3", "p1"])(
            "on %s leaves the premise being edited as it was",
            (nestedId) => {
                const engine = loadWithRepeatedId()
                let before: unknown
                let after: unknown
                engine.subscribe(() => {
                    if (before !== undefined) return
                    before = engine.snapshot()
                    expect(() =>
                        engine
                            .getPremise(nestedId)!
                            .updateExtras({ extra: "y" })
                    ).toThrow(/S-10/)
                    after = engine.snapshot()
                })

                const { changes } = engine
                    .getPremise("p1")!
                    .updateExtras({ label: "x" })

                expect(after).toEqual(before)
                expect(engine.getPremise("p1")!.getExtras()).toEqual({
                    label: "x",
                })
                expect(engine.getPremise("p1")!.toDisplayString()).toBe("V")
                expect(
                    changes.expressions?.removed.map(({ id }) => id).sort()
                ).toEqual(["n1", "n2"])
            }
        )

        it("is undone after an earlier one to the same premise succeeded", () => {
            const engine = loadWithRepeatedId()
            engine.setBehavior("permissive")
            const p1 = engine.getPremise("p1")!
            let tried = false
            let before: unknown
            let after: unknown
            engine.subscribe(() => {
                if (tried) return
                tried = true
                p1.updateExtras({ label: "first" })
                engine.setBehavior("assistive")
                before = engine.snapshot()
                expect(() => p1.updateExtras({ label: "second" })).toThrow(
                    /S-10/
                )
                after = engine.snapshot()
            })

            const { changes } = p1.updateExtras({ label: "x" })

            expect(after).toEqual(before)
            expect(p1.getExtras()).toEqual({ label: "first" })
            expect(changes.expressions?.removed.map(({ id }) => id)).toEqual(
                expect.arrayContaining(["n1", "n2"])
            )
        })

        const earlierChanges: [string, (engine: ArgumentEngine) => void][] = [
            [
                "another subscriber",
                (engine) =>
                    engine.getPremise("p1")!.updateExtras({ label: "first" }),
            ],
            [
                "normalization after an edit to another premise",
                (engine) => {
                    engine.setBehavior("assistive")
                    editP3(engine)
                    engine.setBehavior("permissive")
                },
            ],
            ["a normalize call", (engine) => engine.normalize()],
        ]

        it.each(earlierChanges)(
            "is undone after %s changed the same premise",
            (_title, change) => {
                const engine = loadUnnormalized()
                engine.setBehavior("permissive")
                const p1 = engine.getPremise("p1")!
                let step = 0
                let before: unknown
                let after: unknown
                engine.subscribe(() => {
                    if (step !== 0) return
                    step = 1
                    change(engine)
                    step = 2
                })
                engine.subscribe(() => {
                    if (p1.getExtras().label === "refused") {
                        throw new Error("subscriber failed")
                    }
                    if (step !== 2) return
                    step = 3
                    before = engine.snapshot()
                    expect(() => p1.updateExtras({ label: "refused" })).toThrow(
                        "subscriber failed"
                    )
                    after = engine.snapshot()
                })

                p1.updateExtras({ label: "x" })

                expect(step).toBe(3)
                expect(after).toEqual(before)
            }
        )

        it("is missing from the changes the other edit reports", () => {
            const engine = loadUnnormalized()
            engine.setBehavior("permissive")
            const { result: p4 } = engine.createPremiseWithId("p4")
            p4.setArgumentValidateCallback(() => ({
                ok: false,
                violations: [forcedViolation],
            }))
            let tried = false
            engine.subscribe(() => {
                if (tried || engine.hasExpression("n1")) return
                tried = true
                expect(() =>
                    p4.addExpression(
                        makeVarExpr("q1", "v", { premiseId: "p4" })
                    )
                ).toThrow(InvariantViolationError)
            })
            engine.setBehavior("assistive")

            const { changes } = engine
                .getPremise("p3")!
                .updateExtras({ label: "x" })

            expect(tried).toBe(true)
            expect(engine.hasExpression("q1")).toBe(false)
            expect(
                changes.expressions?.added.map(({ id }) => id) ?? []
            ).not.toContain("q1")
        })
    })

    it("an edit copies no premise but the one it edits", () => {
        const engine = loadUnnormalized()
        engine.normalize()
        const copied: string[] = []
        for (const premise of engine.listPremises()) {
            const internals = premise as unknown as {
                premiseSnapshot: () => unknown
            }
            const original = internals.premiseSnapshot.bind(premise)
            internals.premiseSnapshot = () => {
                copied.push(premise.getId())
                return original()
            }
        }

        editP3(engine)

        expect(copied).toEqual(["p3"])
    })

    it("a successful edit keeps and reports what it normalized", () => {
        const engine = loadUnnormalized()

        const { changes } = engine
            .getPremise("p3")!
            .updateExtras({ label: "x" })

        expect(engine.getPremise("p1")!.toDisplayString()).toBe("V")
        expect(changes.expressions?.removed.map(({ id }) => id).sort()).toEqual(
            ["n1", "n2"]
        )
    })
})
