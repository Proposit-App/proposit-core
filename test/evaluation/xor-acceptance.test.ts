import { describe, expect, it } from "vitest"
import { buildArgument, v, xor } from "./fixtures.js"

/**
 * Accepting an `xor` says the reader agrees that an odd number of its
 * operands are true. It asserts no value: only an accepted `implies` or `iff`
 * infers, so an accepted `xor` never fills in the operand its siblings'
 * parity would determine. An author who wants that inference writes it as a
 * conditional.
 */
describe("an accepted xor step", () => {
    it("derives nothing, whatever its operands' parity", () => {
        const cases: Record<string, boolean | null>[] = [
            { A: true, B: null },
            { A: false, B: null },
            { A: true, B: true, C: null },
            { A: true, B: false, C: null },
        ]
        for (const values of cases) {
            const operands = Object.keys(values)
            const built = buildArgument({
                conclusion: v("Z"),
                premises: [xor(...operands.map((name) => v(name)))],
            })
            const variables = Object.fromEntries(
                Object.entries(values).map(([name, value]) => [
                    built.variableId(name),
                    value,
                ])
            )
            const result = built.engine.evaluate({
                variables,
                operatorAssignments: { [built.rootIds[0]]: "accepted" },
            })
            const last = operands[operands.length - 1]
            expect(
                result.propagatedVariableValues?.[built.variableId(last)]
            ).toBeNull()
            expect(
                result.variableProvenance?.[built.variableId(last)].origin
            ).toBe("unassigned")
        }
    })
})
