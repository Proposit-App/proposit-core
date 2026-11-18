// The citation text of every reference type dated by a year, pinned from
// the output before the year became a calendar date: a four-digit year must
// keep rendering exactly as it did. Dataset, Software and Course were pinned
// again when their year moved to where IEEE's Reference Guide puts it.

import { describe, expect, it } from "vitest"

import { formatCitationParts } from "../../../src/extensions/citations/ieee"
import { oneOfEachType } from "./fixtures.js"

const YEAR_TYPES = [
    "Book",
    "BookChapter",
    "Handbook",
    "TechnicalReport",
    "Thesis",
    "Dictionary",
    "Encyclopedia",
    "JournalArticle",
    "MagazineArticle",
    "Dataset",
    "Software",
    "Preprint",
    "Course",
    "Datasheet",
    "ProductManual",
] as const

describe("citations dated by a four-digit year", () => {
    const references = oneOfEachType()

    it.each(YEAR_TYPES)("%s matches its recorded rendering", (type) => {
        const reference = references.find((r) => r.type === type)
        expect(reference).toBeDefined()
        expect(formatCitationParts(reference!).segments).toMatchSnapshot()
    })
})
