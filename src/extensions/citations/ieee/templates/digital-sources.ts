// IEEE segment templates for digital sources.

import {
    separator,
    stringField,
    yearOrUndated,
    parenthesizedYearOrUndated,
    calendarDateField,
    literal,
    authorsLead,
    singleAuthorLead,
    whenPresent,
    optionalAuthorsLead,
    onlineAvailable,
    accessedOn,
    doiIfPresent,
    versionIfPresent,
} from "./fragments.js"
import type { TSegmentInstruction } from "./instruction-types.js"

// Dataset: [authors, ", ", year | title(quoted), ", ", year] — with authors: authors, ", ", year, ", ", title(quoted) — then ", ", repository(misc), [", ver. ", version(misc)], [", doi: ", doi], ". ", "[Online]. Available: ", url(link)
// IEEE puts the date right after the author; with no author, right after the title.
export const DATASET_TEMPLATE: TSegmentInstruction[] = [
    whenPresent(
        "authors",
        [
            authorsLead(),
            separator(", "),
            yearOrUndated(),
            separator(", "),
            stringField("title", "title", "quoted"),
        ],
        {
            checkLength: true,
            otherwise: [
                stringField("title", "title", "quoted"),
                separator(", "),
                yearOrUndated(),
            ],
        }
    ),
    separator(", "),
    stringField("repository", "misc"),
    versionIfPresent(),
    doiIfPresent(),
    separator(". "),
    ...onlineAvailable(),
]

// Software: [authors, ". "], title(italic), ". ", "(", year, ")" | "(n.d.)", [". ", "ver. ", version(misc)], [". ", publisher], [". ", "doi: ", doi], ". ", "[Online]. Available: ", url(link)
export const SOFTWARE_TEMPLATE: TSegmentInstruction[] = [
    optionalAuthorsLead(". "),
    stringField("title", "title", "italic"),
    separator(". "),
    parenthesizedYearOrUndated(),
    whenPresent("version", [
        separator(". "),
        literal("ver. ", "prefix"),
        stringField("version", "misc"),
    ]),
    whenPresent("publisher", [
        separator(". "),
        stringField("publisher", "publisher"),
    ]),
    whenPresent("doi", [
        separator(". "),
        literal("doi: ", "prefix"),
        stringField("doi", "doi"),
    ]),
    separator(". "),
    ...onlineAvailable(),
]

// OnlineDocument: [authors, ". "], title(quoted), [". ", publisher], ". ", "Accessed: ", accessedDate, ". ", "[Online]. Available: ", url(link)
export const ONLINE_DOCUMENT_TEMPLATE: TSegmentInstruction[] = [
    optionalAuthorsLead(". "),
    stringField("title", "title", "quoted"),
    whenPresent("publisher", [
        separator(". "),
        stringField("publisher", "publisher"),
    ]),
    separator(". "),
    ...accessedOn(),
    separator(". "),
    ...onlineAvailable(),
]

// Blog: author(single), ", ", postTitle(quoted), ", ", blogName(italic,misc), ", ", date, ". ", "Accessed: ", accessedDate, ". ", "[Online]. Available: ", url(link)
export const BLOG_TEMPLATE: TSegmentInstruction[] = [
    singleAuthorLead("author"),
    separator(", "),
    stringField("postTitle", "title", "quoted"),
    separator(", "),
    stringField("blogName", "misc", "italic"),
    separator(", "),
    calendarDateField("date", "date"),
    separator(". "),
    ...accessedOn(),
    separator(". "),
    ...onlineAvailable(),
]

// SocialMedia: [author, [" [@", username, "]"], ", " | "[@", username, "]", ", "], ["title"(quoted), ", " | body, ", "], websiteTitle | platform, ", ", postDate(date), ". ", ["Accessed: ", accessedDate, ". "], "Available: ", url(link)
// Follows the University of Melbourne's IEEE social media style.
export const SOCIAL_MEDIA_TEMPLATE: TSegmentInstruction[] = [
    whenPresent(
        "author",
        [
            singleAuthorLead("author"),
            whenPresent("username", [
                separator(" "),
                literal("[@", "prefix"),
                stringField("username", "username"),
                literal("]", "suffix"),
            ]),
            separator(", "),
        ],
        {
            otherwise: [
                whenPresent("username", [
                    literal("[@", "prefix"),
                    stringField("username", "username"),
                    literal("]", "suffix"),
                    separator(", "),
                ]),
            ],
        }
    ),
    whenPresent(
        "postTitle",
        [stringField("postTitle", "title", "quoted"), separator(", ")],
        {
            otherwise: [
                whenPresent("postBody", [
                    stringField("postBody", "body"),
                    separator(", "),
                ]),
            ],
        }
    ),
    whenPresent("websiteTitle", [stringField("websiteTitle", "platform")], {
        otherwise: [stringField("platform", "platform")],
    }),
    separator(", "),
    calendarDateField("postDate", "date"),
    separator(". "),
    whenPresent("accessedDate", [...accessedOn(), separator(". ")]),
    literal("Available: ", "prefix"),
    stringField("url", "url", "link"),
]

// Preprint: authors, ", ", title(quoted), ", ", server(italic,misc), ", ", year, [", doi: ", doi], ". ", "[Online]. Available: ", url(link)
export const PREPRINT_TEMPLATE: TSegmentInstruction[] = [
    authorsLead(),
    separator(", "),
    stringField("title", "title", "quoted"),
    separator(", "),
    stringField("server", "misc", "italic"),
    separator(", "),
    yearOrUndated(),
    doiIfPresent(),
    separator(". "),
    ...onlineAvailable(),
]
