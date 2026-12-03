// An accepted `iff` states both directions, so either side can give the other
// its value, as long as the receiving side is one claim or a negated claim.
// Values can then travel in a loop, so these tests also pin where each value
// is said to come from, and who is credited with it.

import { describe, expect, it } from "vitest"
import type {
    TArgumentEvaluationContext,
    TEvaluablePremise,
} from "../../src/lib/core/evaluation/argument-evaluation.js"
import { closeUnderAcceptedOperators } from "../../src/lib/index.js"
import type {
    TCoreArgumentEvaluationResult,
    TCoreOperatorAssignment,
} from "../../src/lib/types/evaluation.js"
import {
    and,
    buildArgument,
    iff,
    implies,
    not,
    or,
    v,
    type TBuildArgumentInput,
    type TBuiltArgument,
    type TNode,
} from "./fixtures.js"

type TReader = Record<string, boolean>

const NAMES = ["A", "A2", "B", "C", "D", "E", "F", "V", "X", "Y"]

/** Build the argument, accept every premise's root, and evaluate it. */
function run(input: TBuildArgumentInput, reader: TReader) {
    const built = buildArgument(input)
    const used = JSON.stringify(input)
    const names = new Map(
        NAMES.filter((name) => used.includes(`"${name}"`)).map((name) => [
            built.variableId(name),
            name,
        ])
    )
    const result = built.engine.evaluate({
        variables: Object.fromEntries(
            Object.entries(reader).map(([name, value]) => [
                built.variableId(name),
                value,
            ])
        ),
        operatorAssignments: Object.fromEntries(
            built.rootIds.map((id) => [id, "accepted" as const])
        ),
    })
    expect(result.ok).toBe(true)
    return { built, result, nameOf: (id: string) => names.get(id) ?? id }
}

/** The premise's tree as text, so a step reads the same in any build. */
function textOf(node: TNode): string {
    if (node.kind === "var") return node.name
    const symbols = {
        not: "¬",
        and: "∧",
        or: "∨",
        xor: "⊻",
        implies: "→",
        iff: "↔",
    }
    const kids = node.kids.map((kid) =>
        kid.kind === "op" && kid.operator !== "not"
            ? `(${textOf(kid)})`
            : textOf(kid)
    )
    return node.operator === "not"
        ? `¬${kids[0]}`
        : kids.join(` ${symbols[node.operator]} `)
}

/** Each variable's recorded origin, by name, with steps written as text. */
function origins(
    input: TBuildArgumentInput,
    {
        built,
        result,
        nameOf,
    }: {
        built: TBuiltArgument
        result: TCoreArgumentEvaluationResult
        nameOf: (id: string) => string
    }
): Record<string, string | string[]> {
    const stepText = (step: {
        premiseId: string
        fromVariableIds: string[]
    }): string =>
        `${textOf(input.premises![built.premiseIds.indexOf(step.premiseId)])} from ${step.fromVariableIds.map(nameOf).sort().join(",")}`
    return Object.fromEntries(
        Object.entries(result.variableProvenance ?? {}).flatMap(
            ([id, entry]): [string, string | string[]][] =>
                entry.derivedBy
                    ? [[nameOf(id), stepText(entry.derivedBy)]]
                    : entry.contestedBy
                      ? [
                            [
                                nameOf(id),
                                entry.contestedBy
                                    .map(
                                        (step) =>
                                            `${stepText(step)}: ${String(step.inferredValue)}`
                                    )
                                    .sort(),
                            ],
                        ]
                      : []
        )
    )
}

describe("an accepted biconditional", () => {
    const [A, B, C, D, V, X, Y] = ["A", "B", "C", "D", "V", "X", "Y"].map(v)
    const boundV = { premiseBoundVariables: [{ name: "V", premise: 0 }] }

    const cases: {
        name: string
        premises: TNode[]
        extra?: Partial<TBuildArgumentInput>
        reader: TReader
        conclusion?: TNode
        /** Conclusion value, asserted by the reader, reached without. */
        expected: [unknown, boolean, boolean]
        contested?: string[]
        /** Contradicted variable, assigned value, inferred value, sources. */
        contradicted?: [string, boolean, boolean, string[]]
        otherConflict?: string
        /** Variables of the unresolved side, and the value it needs. */
        unresolved?: [string[], boolean]
        reportedByD8?: boolean
    }[] = [
        {
            name: "gives its left side the right side's value",
            premises: [iff(A, B)],
            reader: { B: true },
            expected: [true, false, true],
        },
        {
            name: "gives a negated left side's claim the opposite value",
            premises: [iff(not(A), B)],
            reader: { B: true },
            expected: [false, false, false],
        },
        {
            name: "leaves a compound left side unresolved",
            premises: [iff(and(A, C), B)],
            reader: { B: true },
            expected: [null, false, false],
            unresolved: [["A", "C"], true],
        },
        {
            name: "reads a compound right side into its left side",
            premises: [iff(A, and(B, C))],
            reader: { B: true, C: true },
            expected: [true, false, true],
        },
        {
            name: "leaves a compound right side unresolved",
            premises: [iff(A, and(B, C))],
            reader: { A: true },
            conclusion: B,
            expected: [null, false, false],
            unresolved: [["B", "C"], true],
        },
        {
            name: "infers nothing between two compound sides",
            premises: [iff(or(A, D), and(B, C))],
            reader: { B: true, C: true },
            expected: [null, false, false],
            otherConflict: "acceptedPremiseInert",
            reportedByD8: true,
        },
        {
            name: "is listed once, about its right side, when the reader set both sides",
            premises: [iff(A, B)],
            reader: { A: true, B: false },
            expected: [true, true, false],
            contradicted: ["B", false, true, ["A"]],
        },
        {
            name: "contests its left side when the reader's right side disagrees with another step",
            premises: [implies(C, A), iff(A, B)],
            reader: { C: true, B: false },
            expected: ["contested", false, false],
            contested: ["A"],
            contradicted: ["B", false, true, ["A"]],
        },
        {
            name: "contests its right side when the reader's left side disagrees with another step",
            premises: [implies(C, B), iff(A, B)],
            reader: { C: true, A: false },
            expected: [false, true, true],
            contested: ["B"],
            contradicted: ["A", false, true, ["B"]],
        },
        {
            name: "disagrees with the reader's left side through a compound right side",
            premises: [iff(A, and(B, C))],
            reader: { A: true, B: false },
            expected: [true, true, false],
            contradicted: ["A", true, false, ["B"]],
        },
        {
            name: "does not credit the argument with the reader's value coming back",
            premises: [iff(A, B)],
            reader: { A: true },
            expected: [true, true, false],
        },
        {
            name: "credits the argument when the reader set the other side too",
            premises: [iff(A, B)],
            reader: { A: true, B: true },
            expected: [true, true, true],
        },
        {
            name: "does not credit the argument with the reader's value for the same claim on another variable",
            premises: [implies(v("A2"), B), iff(A, B)],
            extra: { extraVariables: [{ name: "A2", claim: "A" }] },
            reader: { A: true, A2: true },
            expected: [true, true, false],
        },
        {
            name: "lists nothing unresolved when contradictory premises stop inference",
            premises: [iff(A, B), C, not(C)],
            reader: { B: true },
            expected: [null, false, false],
        },
        {
            name: "takes a value from a variable bound to a premise",
            premises: [or(X, Y), iff(A, V)],
            extra: boundV,
            reader: { X: true },
            expected: [true, false, true],
        },
        {
            name: "lists the reader's left side a premise-bound right side disagrees with",
            premises: [or(X, Y), iff(A, V)],
            extra: boundV,
            reader: { X: true, A: false },
            expected: [false, true, true],
            contradicted: ["A", false, true, ["V"]],
        },
    ]

    for (const row of cases) {
        it(row.name, () => {
            const { built, result, nameOf } = run(
                {
                    conclusion: row.conclusion ?? A,
                    premises: row.premises,
                    ...row.extra,
                },
                row.reader
            )
            expect([
                result.conclusionTrue,
                result.conclusionAttribution?.assertedByReader,
                result.conclusionAttribution?.reachedWithoutAssertion,
            ]).toEqual(row.expected)
            expect(result.contestedVariableIds?.map(nameOf)).toEqual(
                row.contested ?? []
            )
            expect(
                result.acceptanceConflicts?.map((conflict) =>
                    conflict.kind === "assignmentContradicted"
                        ? [
                              nameOf(conflict.variableId),
                              conflict.assignedValue,
                              conflict.inferredValue,
                              conflict.fromVariableIds.map(nameOf),
                          ]
                        : conflict.kind
                )
            ).toEqual(
                row.contradicted
                    ? [row.contradicted]
                    : row.otherConflict
                      ? [row.otherConflict]
                      : []
            )
            expect(
                result.unresolvedAcceptances?.map((entry) => [
                    entry.variableIds.map(nameOf),
                    entry.neededValue,
                ])
            ).toEqual(row.unresolved ? [row.unresolved] : [])
            for (const [name, value] of Object.entries(row.reader)) {
                expect(
                    result.assignment?.variables[built.variableId(name)]
                ).toBe(value)
            }
            expect(
                built.engine
                    .validate("derivable")
                    .some((violation) => violation.code === "D-8")
            ).toBe(row.reportedByD8 === true)
        })
    }

    it("credits no reader value to the argument claim by claim when it only comes back", () => {
        const oneSide = run(
            { conclusion: A, premises: [iff(A, B)] },
            { A: true }
        )
        expect(
            Object.values(oneSide.result.claimAttribution ?? {}).map(
                (entry) => entry.reachedWithoutAssertion
            )
        ).toEqual([false])
        const twoVariables = run(
            {
                conclusion: A,
                premises: [implies(v("A2"), B), iff(A, B)],
                extraVariables: [{ name: "A2", claim: "A" }],
            },
            { A: true, A2: true }
        )
        expect(
            Object.values(twoVariables.result.claimAttribution ?? {}).map(
                (entry) => entry.reachedWithoutAssertion
            )
        ).toEqual([false, false])
    })
})

describe("attribution and a claim with two variables", () => {
    const input: TBuildArgumentInput = {
        conclusion: v("A"),
        premises: [implies(v("A2"), v("B")), implies(v("B"), v("A"))],
        extraVariables: [{ name: "A2", claim: "A" }],
    }

    it("withholds both, so the reader's answer cannot come back through the other", () => {
        expect(
            run(input, { A: true, A2: true }).result.conclusionAttribution
        ).toEqual({ assertedByReader: true, reachedWithoutAssertion: false })
    })

    it("counts a value the reader gave either of them", () => {
        expect(run(input, { A2: true }).result.conclusionAttribution).toEqual({
            assertedByReader: true,
            reachedWithoutAssertion: false,
        })
    })
})

describe("where a value is said to come from", () => {
    const [A, B, C, D, E, V, X, Y] = [
        "A",
        "B",
        "C",
        "D",
        "E",
        "V",
        "X",
        "Y",
    ].map(v)

    const loops: {
        name: string
        premises: TNode[]
        expected: Record<string, string>
    }[] = [
        {
            name: "a biconditional that only hands a value back",
            premises: [implies(C, A), iff(A, B)],
            expected: { A: "C → A from C", B: "A ↔ B from A" },
        },
        {
            name: "a loop of three biconditionals",
            premises: [iff(A, B), iff(B, D), iff(D, A), implies(C, A)],
            expected: {
                A: "C → A from C",
                B: "A ↔ B from A",
                D: "D ↔ A from A",
            },
        },
        {
            name: "a loop of two conditionals",
            premises: [implies(C, A), implies(A, B), implies(B, A)],
            expected: { A: "C → A from C", B: "A → B from A" },
        },
        {
            name: "a left side that names the right side",
            premises: [implies(or(A, C), A)],
            expected: { A: "(A ∨ C) → A from C" },
        },
    ]
    for (const { name, premises, expected } of loops) {
        it(`never goes in a circle: ${name}`, () => {
            for (let build = 0; build < 150; build++) {
                for (const ordered of [premises, [...premises].reverse()]) {
                    const input = { conclusion: A, premises: ordered }
                    expect(origins(input, run(input, { C: true }))).toEqual(
                        expected
                    )
                }
            }
        })
    }

    it("names each contesting step once, with the value it gave", () => {
        const input = {
            conclusion: C,
            premises: [
                implies(A, C),
                implies(B, not(C)),
                iff(C, D),
                implies(E, D),
            ],
        }
        for (let build = 0; build < 50; build++) {
            expect(
                origins(input, run(input, { A: true, B: true, E: true }))
            ).toEqual({
                C: [
                    "A → C from A: true",
                    "B → ¬C from B: false",
                    "C ↔ D from D: true",
                ],
                D: ["C ↔ D from C: contested", "E → D from E: true"],
            })
        }
    })

    it("never names the contested variable as its own source", () => {
        const input = {
            conclusion: X,
            premises: [implies(or(X, C), X), implies(D, not(X))],
        }
        expect(origins(input, run(input, { C: true, D: true }))).toEqual({
            X: ["(X ∨ C) → X from C: true", "D → ¬X from D: false"],
        })
        const denial = {
            conclusion: X,
            premises: [implies(C, X), implies(X, not(X))],
        }
        // The premises can hold together only with `C` false, so the pair is
        // consistent and inference runs.
        expect(origins(denial, run(denial, { C: true }))).toEqual({
            X: ["C → X from C: true", "X → ¬X from : false"],
        })
    })

    it("leaves out a premise-bound variable that only its premise contests", () => {
        const input: TBuildArgumentInput = {
            conclusion: B,
            premises: [or(X, Y), implies(C, X), implies(D, not(X)), iff(V, B)],
            premiseBoundVariables: [{ name: "V", premise: 0 }],
        }
        const { built, result, nameOf } = run(input, {
            C: true,
            D: true,
            Y: false,
        })
        expect(result.assignment?.variables[built.variableId("V")]).toBe(
            "contested"
        )
        expect(result.contestedVariableIds?.map(nameOf).sort()).toEqual([
            "B",
            "X",
        ])
    })

    it("explains a premise-bound variable a step contests or gives a value to", () => {
        const contested = run(
            {
                conclusion: D,
                premises: [implies(A, B), implies(C, not(V)), implies(V, D)],
                premiseBoundVariables: [{ name: "V", premise: 0 }],
            },
            { A: true, C: true }
        )
        const contestedId = contested.built.variableId("V")
        expect(contested.result.contestedVariableIds).toContain(contestedId)
        for (const id of contested.result.contestedVariableIds ?? []) {
            expect(
                contested.result.variableProvenance?.[id]?.contestedBy
            ).not.toHaveLength(0)
        }
        expect(
            contested.result.variableProvenance?.[contestedId]
        ).toMatchObject({
            origin: "contested",
            contestedBy: [
                {
                    premiseId: contested.built.premiseIds[1],
                    inferredValue: false,
                },
            ],
        })

        const derived = run(
            {
                conclusion: D,
                premises: [or(X, Y), implies(C, V), implies(V, D)],
                premiseBoundVariables: [{ name: "V", premise: 0 }],
            },
            { C: true }
        )
        expect(
            derived.result.variableProvenance?.[derived.built.variableId("V")]
        ).toMatchObject({
            origin: "derived",
            derivedBy: { premiseId: derived.built.premiseIds[1] },
        })
    })

    /** The closure's own result, which also covers premise-bound variables. */
    function close(built: TBuiltArgument, reader: TReader) {
        const { engine } = built
        const ctx: TArgumentEvaluationContext = {
            argumentId: engine.getArgument().id,
            conclusionPremiseId: built.conclusionPremiseId,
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
        return closeUnderAcceptedOperators(ctx, {
            variables: Object.fromEntries(
                Object.entries(reader).map(([name, value]) => [
                    built.variableId(name),
                    value,
                ])
            ),
            operatorAssignments: Object.fromEntries(
                built.rootIds.map((id): [string, TCoreOperatorAssignment] => [
                    id,
                    "accepted",
                ])
            ),
        })
    }

    it("records a premise-bound variable's step only when it gave the value as early as the premise", () => {
        const build = (...chain: TNode[]) =>
            buildArgument({
                conclusion: B,
                premises: [or(X, Y), implies(C, X), ...chain],
                premiseBoundVariables: [{ name: "V", premise: 0 }],
            })
        // `V`'s premise holds one round after `X` does.
        const sameRound = build(implies(C, D), implies(D, V))
        expect(
            close(sameRound, { C: true }).provenance[sameRound.variableId("V")]
        ).toMatchObject({
            origin: "derived",
            derivedBy: { premiseId: sameRound.premiseIds[3] },
        })
        const later = build(implies(C, D), implies(D, E), implies(E, V))
        const closed = close(later, { C: true })
        expect(closed.variables[later.variableId("V")]).toBe(true)
        expect(closed.provenance[later.variableId("V")]).toBeUndefined()
    })

    it("holds for any mix of conditionals, in either premise order", () => {
        let seed = 7
        const pick = (limit: number): number => {
            seed = (seed * 1103515245 + 12345) % 2147483648
            return Math.floor((seed / 2147483648) * limit)
        }
        const names = ["A", "B", "C", "D", "E", "F"]
        const claim = () => v(names[pick(names.length)])
        const seen = { derived: 0, contested: 0 }

        for (let round = 0; round < 250; round++) {
            const bound = pick(2) === 0
            const literal = (): TNode => {
                const node = bound && pick(5) === 0 ? V : claim()
                return pick(4) === 0 ? not(node) : node
            }
            const side = (): TNode =>
                pick(5) === 0
                    ? (pick(2) === 0 ? and : or)(literal(), literal())
                    : literal()
            const first = or(claim(), claim())
            const others = Array.from({ length: 3 + pick(5) }, () =>
                pick(2) === 0 ? iff(side(), side()) : implies(side(), literal())
            )
            const reader: TReader = Object.fromEntries(
                names
                    .filter(() => pick(3) === 0)
                    .map((name) => [name, pick(2) === 0])
            )

            const answers = [others, [...others].reverse()].map((premises) => {
                const built = buildArgument({
                    conclusion: A,
                    premises: [first, ...premises],
                    premiseBoundVariables: bound
                        ? [{ name: "V", premise: 0 }]
                        : [],
                })
                const { variables, provenance } = close(built, reader)
                for (const [name, value] of Object.entries(reader)) {
                    expect(variables[built.variableId(name)]).toBe(value)
                }
                const returnsTo = (id: string, path: string[]): boolean =>
                    path.includes(id) ||
                    (provenance[id]?.derivedBy?.fromVariableIds ?? []).some(
                        (from) => returnsTo(from, [...path, id])
                    )
                for (const [id, entry] of Object.entries(provenance)) {
                    if (entry.derivedBy) {
                        seen.derived++
                        expect(returnsTo(id, [])).toBe(false)
                    }
                    if (entry.contestedBy) {
                        seen.contested++
                        const steps = entry.contestedBy
                        expect(steps).not.toHaveLength(0)
                        expect(
                            new Set(steps.map((step) => step.expressionId)).size
                        ).toBe(steps.length)
                        expect(
                            steps.some((step) =>
                                step.fromVariableIds.includes(id)
                            )
                        ).toBe(false)
                    }
                }
                return [...names, ...(bound ? ["V"] : [])].map(
                    (name) => variables[built.variableId(name)] ?? null
                )
            })
            expect(answers[1]).toEqual(answers[0])
        }
        // The loop above is worth nothing unless it met both.
        expect(Math.min(seen.derived, seen.contested)).toBeGreaterThan(50)
    }, 60_000)
})
