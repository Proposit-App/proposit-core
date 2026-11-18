// Datasets, courses and software put the year where IEEE's Reference Guide
// does: a dataset's date follows its author (or, with no author, its title);
// a course's year follows the instructor in parentheses; software's date
// follows the title in parentheses. An undated source shows "(n.d.)" there,
// never wrapped in a second pair of parentheses.

import { describe, expect, it } from "vitest"

import {
    formatCitationParts,
    type TIEEEReference,
} from "../../../src/extensions/citations/ieee"

const url = "https://example.com/item"
const brown = { givenNames: "Alex", familyName: "Brown" }

function rendered(reference: Record<string, unknown>): string {
    return formatCitationParts(reference as TIEEEReference)
        .segments.map((segment) =>
            segment.style === "quoted"
                ? `"${segment.text}"`
                : segment.style === "italic"
                  ? `*${segment.text}*`
                  : segment.text
        )
        .join("")
}

function yearText(reference: Record<string, unknown>): string | undefined {
    return formatCitationParts(reference as TIEEEReference).segments.find(
        (segment) => segment.role === "year"
    )?.text
}

function dated(
    reference: Record<string, unknown>,
    year: string | undefined
): Record<string, unknown> {
    const copy = { ...reference }
    if (year === undefined) delete copy.year
    else copy.year = year
    return copy
}

function without(
    reference: Record<string, unknown>,
    ...fields: string[]
): Record<string, unknown> {
    const copy = { ...reference }
    for (const field of fields) delete copy[field]
    return copy
}

const dataset = {
    type: "Dataset",
    title: "Climate Data",
    repository: "Zenodo",
    version: "2",
    doi: "10.5281/zenodo.12345",
    url,
    authors: [brown],
}

const software = {
    type: "Software",
    title: "MyApp",
    version: "1.0",
    publisher: "Acme",
    doi: "10.1/x",
    url,
    authors: [brown],
}

const course = {
    type: "Course",
    title: "Intro to CS",
    instructor: brown,
    institution: "MIT",
    courseCode: "6.0001",
    term: "Fall",
}

describe("Dataset puts the date right after the author", () => {
    const tail = `"Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: ${url}`

    it.each([
        ["a full date", "2024-05-20", "May 20, 2024"],
        ["a year", "2024", "2024"],
        ["no date", undefined, "(n.d.)"],
    ])("with %s", (_label, year, shown) => {
        expect(rendered(dated(dataset, year))).toBe(
            `A. Brown, ${shown}, ${tail}`
        )
    })

    it.each([
        ["a year", "2024", "2024"],
        ["no date", undefined, "(n.d.)"],
    ])(
        "puts the date right after the title when there is no author, with %s",
        (_label, year, shown) => {
            expect(rendered(dated(without(dataset, "authors"), year))).toBe(
                `"Climate Data", ${shown}, Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: ${url}`
            )
        }
    )

    it("treats an empty author list as no author", () => {
        expect(rendered({ ...dataset, authors: [], year: "2024" })).toMatch(
            /^"Climate Data", 2024, Zenodo, /
        )
    })
})

describe("Software puts the date in parentheses right after the title", () => {
    const tail = `ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: ${url}`

    it.each([
        ["a full date", "2024-05-20", "(May 20, 2024)"],
        ["a year", "2024", "(2024)"],
        ["no date", undefined, "(n.d.)"],
    ])("with %s", (_label, year, shown) => {
        expect(rendered(dated(software, year))).toBe(
            `A. Brown. *MyApp*. ${shown}. ${tail}`
        )
    })

    it("leads with the title when there is no author, version, publisher or DOI", () => {
        expect(
            rendered(
                dated(
                    without(software, "authors", "version", "publisher", "doi"),
                    "2024"
                )
            )
        ).toBe(`*MyApp*. (2024). [Online]. Available: ${url}`)
    })
})

describe("Course puts the year in parentheses right after the instructor", () => {
    it.each([
        ["a full date", "2024-05-20", "(May 20, 2024)"],
        ["a year", "2024", "(2024)"],
        ["no date", undefined, "(n.d.)"],
    ])("with %s", (_label, year, shown) => {
        expect(rendered(dated(course, year))).toBe(
            `A. Brown. ${shown}. *Intro to CS*, MIT, 6.0001, Fall.`
        )
    })
})

describe("the year segment of a parenthesised year", () => {
    it.each([
        ["Software", software],
        ["Course", course],
    ])(
        "%s keeps the bare date as its text, and (n.d.) when undated",
        (_type, reference) => {
            expect(yearText(dated(reference, "2024"))).toBe("2024")
            expect(yearText(dated(reference, undefined))).toBe("(n.d.)")
        }
    )

    it.each([
        ["Dataset", dataset],
        ["Software", software],
        ["Course", course],
    ])("%s never doubles the parentheses", (_type, reference) => {
        for (const year of ["2024", "2024-05", "2024-05-20", undefined]) {
            const text = rendered(dated(reference, year))
            expect(text).not.toContain("((")
            expect(text).not.toContain("))")
        }
    })
})
