import type { TCitationSegment } from "./segment-types.js"
import type { TSegmentInstruction } from "./segment-templates.js"
import type { TAuthor } from "./references.js"
import { parseCalendarDate } from "../../../lib/schemata/calendar-date.js"

// ---------------------------------------------------------------------------
// Shared formatting helpers (canonical home — formatting.ts re-exports these)
// ---------------------------------------------------------------------------

export const IEEE_MONTHS = [
    "Jan.",
    "Feb.",
    "Mar.",
    "Apr.",
    "May",
    "Jun.",
    "Jul.",
    "Aug.",
    "Sep.",
    "Oct.",
    "Nov.",
    "Dec.",
]

// Formats an instant (an access date, held as `EncodableDate`) by its UTC day.
// A day is stored as midnight UTC of that day, the way `EncodableDate` decodes
// "1787-11-22", so it is read back in UTC: the local-time getters would shift
// it into the formatting process's time zone and print the day before or
// after.
//
// It takes a `Date` only. A calendar date is a string, and reading one as an
// instant invents a day ("1787" would print "Jan. 1, 1787"), so a string is
// refused rather than parsed; `formatCalendarDate` renders calendar dates.
// The citation formatter reads an access date stored as an ISO string itself
// before calling this.
export function formatDate(d: Date): string {
    const date = isDateObject(d) ? toCitationDate(d) : undefined
    if (date === undefined) {
        throw new TypeError(`Not a date: ${describeValue(d)}`)
    }
    const month = IEEE_MONTHS[date.getUTCMonth()]
    const day = date.getUTCDate()
    const year = date.getUTCFullYear()
    return `${month} ${day}, ${year}`
}

// For an error message: `JSON.stringify` writes an invalid `Date` as `null`
// and throws on a bigint or a cycle, so neither may hide the actual value. A
// valid `Date` is shown as its UTC instant: its local-time text would show the
// day before midnight UTC in zones west of UTC.
function describeValue(value: unknown): string {
    if (isDateObject(value)) {
        return Number.isNaN(value.getTime())
            ? String(value)
            : value.toISOString()
    }
    try {
        return JSON.stringify(value) ?? String(value)
    } catch {
        return String(value)
    }
}

// Whether a value is a `Date`, including one made in another realm (another
// `vm` context or frame), which `instanceof Date` does not recognise.
function isDateObject(value: unknown): value is Date {
    return Object.prototype.toString.call(value) === "[object Date]"
}

function toCitationDate(value: unknown): Date | undefined {
    const date = isDateObject(value)
        ? value
        : typeof value === "string"
          ? new Date(value)
          : undefined
    return date === undefined || Number.isNaN(date.getTime()) ? undefined : date
}

/**
 * Formats a calendar date IEEE style at its precision: "1787", "Nov. 1787"
 * or "Nov. 22, 1787". Builds no `Date`, so the process time zone cannot
 * move the day.
 *
 * @throws TypeError when `value` is not a calendar date.
 */
export function formatCalendarDate(value: string): string {
    const { year, month, day } = parseCalendarDate(value)
    const yearText = String(year).padStart(4, "0")
    if (month === undefined) return yearText
    const monthText = IEEE_MONTHS[month - 1]
    return day === undefined
        ? `${monthText} ${yearText}`
        : `${monthText} ${String(day)}, ${yearText}`
}

export function formatSingleAuthor(author: TAuthor): string {
    if (!("givenNames" in author)) return author.name
    const initials = author.givenNames
        .trim()
        .split(/\s+/)
        .map((name) => `${name.charAt(0)}.`)
        .join(" ")
    const name = `${initials} ${author.familyName}`
    return author.suffix ? `${name} ${author.suffix}` : name
}

export function formatNamesInCitation(authors: TAuthor[]): string {
    if (authors.length === 0) return ""
    if (authors.length > 6) {
        return `${formatSingleAuthor(authors[0])} et al.`
    }
    const formatted = authors.map(formatSingleAuthor)
    if (formatted.length === 1) return formatted[0]
    if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`
    return `${formatted.slice(0, -1).join(", ")}, and ${formatted[formatted.length - 1]}`
}

// ---------------------------------------------------------------------------
// Template engine
// ---------------------------------------------------------------------------

function resolveSource(
    ref: Record<string, unknown>,
    source: TSegmentInstruction & { type: "segment" }
): string {
    const src = source.source
    switch (src.kind) {
        case "string":
            return ref[src.field!] as string
        case "date": {
            const value = ref[src.field!]
            const date = toCitationDate(value)
            if (date === undefined) {
                throw new TypeError(
                    `Citation field "${src.field!}" is not a date: ${describeValue(value)}`
                )
            }
            return formatDate(date)
        }
        case "calendarDate": {
            const value = ref[src.field!]
            if (typeof value !== "string") {
                throw new TypeError(
                    `Citation field "${src.field!}" is not a calendar date: ${describeValue(value)}`
                )
            }
            try {
                return formatCalendarDate(value)
            } catch {
                throw new TypeError(
                    `Citation field "${src.field!}" is not a calendar date: ${describeValue(value)}`
                )
            }
        }
        case "authors":
            return formatNamesInCitation(ref[src.field!] as TAuthor[])
        case "singleAuthor":
            return formatSingleAuthor(ref[src.field!] as TAuthor)
        case "literal":
            return src.text!
    }
}

// The text a separator contributes after `previous`. A "." or ". " separator
// drops its period when the text before it already ends in one, so an author
// "A. Brown Jr." or "A. N0 et al." is followed by "Jr. MyApp", never
// "Jr.. MyApp". The rule stays narrow on purpose: it applies only to those two
// separators, and never after an ellipsis, a URL or a DOI, whose final period
// belongs to the text rather than ending the element.
function periodSeparatorAfter(
    previous: TCitationSegment | undefined,
    text: string
): string {
    if (text !== "." && text !== ". ") return text
    if (previous === undefined || previous.role === "separator") return text
    if (previous.role === "url" || previous.role === "doi") return text
    if (previous.style === "link") return text
    if (!previous.text.endsWith(".") || previous.text.endsWith("..")) {
        return text
    }
    return text.slice(1)
}

function emitInstructions(
    ref: Record<string, unknown>,
    instructions: TSegmentInstruction[],
    segs: TCitationSegment[]
): void {
    for (const instr of instructions) {
        switch (instr.type) {
            case "separator": {
                const text = periodSeparatorAfter(segs.at(-1), instr.text)
                if (text !== "") segs.push({ text, role: "separator" })
                break
            }
            case "segment": {
                const seg: TCitationSegment = {
                    text: resolveSource(ref, instr),
                    role: instr.role,
                }
                if (instr.style) seg.style = instr.style
                segs.push(seg)
                break
            }
            case "conditional": {
                const value = ref[instr.field]
                const present =
                    value !== undefined &&
                    !(
                        instr.checkLength &&
                        Array.isArray(value) &&
                        value.length === 0
                    )
                if (present) emitInstructions(ref, instr.then, segs)
                else if (instr.else) emitInstructions(ref, instr.else, segs)
                break
            }
        }
    }
}

export function buildSegments(
    ref: Record<string, unknown>,
    template: TSegmentInstruction[]
): TCitationSegment[] {
    const segs: TCitationSegment[] = []
    emitInstructions(ref, template, segs)
    return segs
}
