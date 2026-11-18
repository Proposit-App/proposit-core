// A period separator never doubles a period the text before it already ends
// with. An author with a "Jr." suffix, or a list cut short to "et al.", is
// followed by "Jr. MyApp", never "Jr.. MyApp". Text whose final period belongs
// to something else keeps the separator's period: an ellipsis, a URL and a
// DOI.

import { describe, expect, it } from "vitest"

import {
    formatCitationParts,
    type TIEEEReference,
} from "../../../src/extensions/citations/ieee"

const url = "https://example.com/item"
const accessedDate = new Date("2024-05-20T00:00:00Z")
const brownJr = { givenNames: "Alex", familyName: "Brown", suffix: "Jr." }
const brown = { givenNames: "Alex", familyName: "Brown" }
const sevenAuthors = Array.from({ length: 7 }, (_, index) => ({
    givenNames: "Ann",
    familyName: `N${String(index)}`,
}))

function rendered(reference: Record<string, unknown>): string {
    return formatCitationParts(reference as TIEEEReference)
        .segments.map((segment) => segment.text)
        .join("")
}

const software = {
    type: "Software",
    title: "MyApp",
    year: "2024",
    version: "1.0",
    publisher: "Acme",
    url,
}

const course = {
    type: "Course",
    title: "Intro to CS",
    year: "2024",
    institution: "MIT",
    courseCode: "6.0001",
    term: "Fall",
}

const onlineDocument = {
    type: "OnlineDocument",
    title: "Doc",
    publisher: "Acme",
    accessedDate,
    url,
}

describe("a period separator after text ending in a period", () => {
    it("Software: an author with a Jr. suffix", () => {
        expect(rendered({ ...software, authors: [brownJr] })).toBe(
            `A. Brown Jr. MyApp. (2024). ver. 1.0. Acme. [Online]. Available: ${url}`
        )
    })

    it("Software: seven authors, cut to et al.", () => {
        expect(rendered({ ...software, authors: sevenAuthors })).toBe(
            `A. N0 et al. MyApp. (2024). ver. 1.0. Acme. [Online]. Available: ${url}`
        )
    })

    it("Course: an instructor with a Jr. suffix", () => {
        expect(rendered({ ...course, instructor: brownJr })).toBe(
            "A. Brown Jr. (2024). Intro to CS, MIT, 6.0001, Fall."
        )
    })

    it("Course: a term ending in a period takes no second terminal period", () => {
        expect(
            rendered({ ...course, instructor: brown, term: "Fall Sem." })
        ).toBe("A. Brown. (2024). Intro to CS, MIT, 6.0001, Fall Sem.")
    })

    it("OnlineDocument: an author with a Jr. suffix", () => {
        expect(rendered({ ...onlineDocument, authors: [brownJr] })).toBe(
            `A. Brown Jr. Doc. Acme. Accessed: May 20, 2024. [Online]. Available: ${url}`
        )
    })

    it("OnlineDocument: seven authors, cut to et al.", () => {
        expect(rendered({ ...onlineDocument, authors: sevenAuthors })).toBe(
            `A. N0 et al. Doc. Acme. Accessed: May 20, 2024. [Online]. Available: ${url}`
        )
    })

    it("leaves a comma separator after a period alone", () => {
        expect(
            rendered({
                type: "Dataset",
                title: "Climate Data",
                year: "2024",
                repository: "Zenodo",
                url,
                authors: [brownJr],
            })
        ).toBe(
            `A. Brown Jr., 2024, Climate Data, Zenodo. [Online]. Available: ${url}`
        )
    })
})

describe("text whose final period belongs to it keeps the separator's period", () => {
    it("a title ending in an ellipsis", () => {
        expect(
            rendered({ ...software, title: "Wait...", authors: [brown] })
        ).toBe(
            `A. Brown. Wait.... (2024). ver. 1.0. Acme. [Online]. Available: ${url}`
        )
    })

    it("a DOI ending in a period", () => {
        expect(
            rendered({ ...software, authors: [brown], doi: "10.1/x." })
        ).toBe(
            `A. Brown. MyApp. (2024). ver. 1.0. Acme. doi: 10.1/x.. [Online]. Available: ${url}`
        )
    })

    it("a URL ending in a period", () => {
        expect(
            rendered({
                type: "ProductManual",
                title: "Guide",
                manufacturer: "Acme",
                model: "X1",
                year: "2024",
                url: "https://example.com/a.",
            })
        ).toBe(
            "Guide, Acme, X1, 2024. [Online]. Available: https://example.com/a.."
        )
    })
})
