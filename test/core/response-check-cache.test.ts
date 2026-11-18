import { afterEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CHECKSUM_CONFIG } from "../../src/lib/checksum-config"
import * as combinedPremiseSet from "../../src/lib/core/response/combined-premise-set"
import {
    at,
    build,
    implies,
    labelled,
    newLib,
    not,
    or,
    v,
    x,
    type TBuilt,
    type TNode,
    type TPremiseSpec,
} from "./response-fixtures"

// Every analysis of a response against a snapshot builds one combined
// premise set, so counting those builds counts the analyses computed rather
// than reused.
vi.mock("../../src/lib/core/response/combined-premise-set", async () => {
    const actual = await vi.importActual<typeof combinedPremiseSet>(
        "../../src/lib/core/response/combined-premise-set"
    )
    return { ...actual, buildCombinedSet: vi.fn(actual.buildCombinedSet) }
})

const builds = vi.mocked(combinedPremiseSet.buildCombinedSet)

afterEach(() => {
    builds.mockClear()
    vi.restoreAllMocks()
})

function target(lib: ReturnType<typeof newLib>): TBuilt {
    return build({
        id: "x",
        version: 3,
        lib,
        conclusion: at("x", v("X")),
        premises: [at("y", v("Y"))],
    })
}

function respond(
    id: string,
    t: TBuilt,
    lib: ReturnType<typeof newLib>,
    premises: (TNode | TPremiseSpec)[]
): TBuilt {
    return build({ id, version: 0, lib, respondsTo: t, premises })
}

/** `R1 → ¬x` as the expressions of one premise of the response. */
function ruleR1ImpliesNotX(response: TBuilt, premiseId: string) {
    const common = { argumentId: "y", argumentVersion: 0, premiseId }
    return [
        {
            ...common,
            id: "rule.implies",
            parentId: null,
            position: 0,
            type: "operator" as const,
            operator: "implies" as const,
        },
        {
            ...common,
            id: "rule.r1",
            parentId: "rule.implies",
            position: 0,
            type: "variable" as const,
            variableId: response.variable("R1"),
        },
        {
            ...common,
            id: "rule.not",
            parentId: "rule.implies",
            position: 1,
            type: "operator" as const,
            operator: "not" as const,
        },
        {
            ...common,
            id: "rule.x",
            parentId: "rule.not",
            position: 0,
            type: "variable" as const,
            variableId: response.variable("x"),
        },
    ]
}

describe("the analysis behind checkLink and checkResponseCoherent", () => {
    it("is reused while the response is unchanged", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const response = respond("y", t, lib, [labelled("link", not(x("x")))])

        response.engine.checkLink(response.premise("link"), snapshot)
        response.engine.checkLink(response.premise("link"), snapshot)
        response.engine.checkResponseCoherent(snapshot)

        expect(builds).toHaveBeenCalledTimes(1)
    })

    it("keeps only the latest version of an edited response against one snapshot", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const response = respond("y", t, lib, [labelled("link", not(x("x")))])
        const original = response.engine.getArgument().combinedChecksum
        const check = () =>
            response.engine.checkLink(response.premise("link"), snapshot)

        check()
        for (let edit = 0; edit < 5; edit++) {
            const { result: added } = response.engine.createPremise()
            check()
            response.engine.removePremise(added.getId())
            // Back to the first version: any analysis of it still held would
            // be found again instead of computed.
            expect(response.engine.getArgument().combinedChecksum).toBe(
                original
            )
            check()
        }

        // One analysis per version checked: none of the earlier ones was kept.
        expect(builds).toHaveBeenCalledTimes(11)
    })

    it("notices a change loaded into a premise without notifying the argument", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const response = respond("y", t, lib, [
            v("R1"),
            labelled("link", not(x("x"))),
        ])
        const { result: empty } = response.engine.createPremise()
        const check = () =>
            response.engine.checkLink(response.premise("link"), snapshot)
        expect(check()).toMatchObject({ status: "asserted" })

        // `loadExpressions` marks only the premise changed, so the argument
        // sees the change through its checksum alone.
        empty.loadExpressions(ruleR1ImpliesNotX(response, empty.getId()))

        expect(check()).toMatchObject({ status: "follows" })
    })

    it("notices an operator patched in place when the checksum leaves operators out", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const expressionFields = new Set(
            DEFAULT_CHECKSUM_CONFIG.expressionFields
        )
        expressionFields.delete("operator")
        const response = build({
            id: "y",
            version: 0,
            lib,
            respondsTo: t,
            checksumConfig: { expressionFields },
            premises: [
                v("R1"),
                at("rule", or(v("R1"), not(x("x")))),
                labelled("link", not(x("x"))),
            ],
        })
        const check = () =>
            response.engine.checkLink(response.premise("link"), snapshot)
        expect(check()).toMatchObject({ status: "asserted" })
        const before = response.engine.getArgument().combinedChecksum

        // `R1 ∨ ¬x` becomes `R1 → ¬x`, from which `¬x` follows. The checksum
        // cannot see the change, so only the argument's own record of it can.
        response.engine.patchExpressionAppFields(response.expr("rule"), {
            operator: "implies",
        })
        expect(response.engine.getArgument().combinedChecksum).toBe(before)

        expect(check()).toMatchObject({ status: "follows" })
    })

    it("tells two versions of one response apart when their checksums collide", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const response = respond("y", t, lib, [
            v("R1"),
            labelled("link", not(x("x"))),
        ])
        const { result: empty } = response.engine.createPremise()
        const realGetArgument = response.engine.getArgument.bind(
            response.engine
        )
        vi.spyOn(response.engine, "getArgument").mockImplementation(() => ({
            ...realGetArgument(),
            combinedChecksum: "fixed",
        }))
        const check = () =>
            response.engine.checkLink(response.premise("link"), snapshot)
        expect(check()).toMatchObject({ status: "asserted" })

        for (const expression of ruleR1ImpliesNotX(response, empty.getId()))
            empty.addExpression(expression)

        expect(check()).toMatchObject({ status: "follows" })
    })

    it("gives each response its own analysis when their checksums collide", () => {
        const lib = newLib()
        const t = target(lib)
        const snapshot = t.engine.snapshot()
        const asserted = respond("y", t, lib, [labelled("link", not(x("x")))])
        const supported = respond("z", t, lib, [
            v("R1"),
            implies(v("R1"), not(x("x"))),
            labelled("link", not(x("x"))),
        ])
        const expected = supported.engine.checkLink(
            supported.premise("link"),
            snapshot
        )
        expect(expected).toMatchObject({ status: "follows" })

        // A fresh snapshot object, so that the answer above is not reused.
        const shared = t.engine.snapshot()
        const collidingChecksum = asserted.engine.getArgument().combinedChecksum
        const realGetArgument = supported.engine.getArgument.bind(
            supported.engine
        )
        vi.spyOn(supported.engine, "getArgument").mockImplementation(() => ({
            ...realGetArgument(),
            combinedChecksum: collidingChecksum,
        }))

        expect(
            asserted.engine.checkLink(asserted.premise("link"), shared)
        ).toMatchObject({ status: "asserted" })
        expect(
            supported.engine.checkLink(supported.premise("link"), shared)
        ).toEqual(expected)
        expect(supported.engine.checkResponseCoherent(shared)).toEqual({
            status: "checked",
            coherent: true,
        })
    })
})
