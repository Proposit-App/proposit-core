# Spec: place the year where IEEE does for datasets, courses and software

## Capability changes

None in the capabilities ledger: this project keeps no capability records
(`tcw capabilities list` prints nothing). The taxonomy Feature
`proposit-core.taxonomy/ieee-citation-formatting` already covers "rendering
calendar dates ... and "(n.d.)" for an undated source"; its description does not
name where any type puts its year, so it does not change. `capabilities.yaml`
declares nothing.

## Problem

IEEE's Reference Style Guide for Authors (version "V 3.28.2025"; the old PDF
link redirects to the Google Doc of that name, read again 2026-11-18, line
numbers from its plain-text export) gives these forms:

- **Dataset** (lines 409-429): "Author, Date, Year. "Title of Dataset,"
  distributed by …"; DOI form "Author, Date, "Title of Dataset," Source, doi:
  xxx." The date follows the author.
- **Course** (lines 369-372): "Name of University. (Year). Title of course.
  [Online]. Available: URL". The year is in parentheses, between the lead and the
  title, set off by periods.
- **Software** (lines 702-707): "J. K. Author. Title of Software. (Date).
  Repository or Archive. (version or year). Publisher Name. …"; examples "D. W.
  Arning et al. Mixed Mode–Mixed Level Circuit Simulator. (2011). Ngspice. …" and
  "MSDN Library Visual Studio 6.0. (2001). Microsoft." The date is in
  parentheses, right after the title, set off by periods.
- **Undated** (lines 176-179): "(n.d.)" goes "in the same position where the
  date would normally be displayed", example "BAR50 Series Infineon PIN Diode
  Datasheet. (n.d.). [Online]. …" — with no author, the title leads and the date
  follows it.

The library instead puts the year near the end of all three, unbracketed:

- `src/extensions/citations/ieee/templates/digital-sources.ts:20-32`
  (`DATASET_TEMPLATE`): authors, title, repository, version, **year**, doi.
  Renders `A. Brown, "Climate Data", Zenodo, ver. 2, 2024, doi: 10.5281/zenodo.12345. [Online]. Available: …`.
- `digital-sources.ts:34-51` (`SOFTWARE_TEMPLATE`): authors, title, version,
  **year**, publisher, doi. Renders `A. Brown, *MyApp*, ver. 1.0, 2024. Acme. doi: 10.1/x. [Online]. Available: …`.
- `templates/multimedia.ts:47-63` (`COURSE_TEMPLATE`): instructor, title,
  institution, course code, term, **year**. Renders `A. Brown, *Intro to CS*, MIT, 6.0001, Fall, 2024.`

(Quoted titles shown in "", italic in \*\*; the formatter emits styles as
segment metadata, not characters.) Each uses `yearOrUndated()`
(`templates/fragments.ts:61-69`), which emits the bare date or the literal
"(n.d.)". Wrapping that fragment in parentheses as it stands would print
"((n.d.))" for an undated source.

## Goals

1. Dataset: the year follows the authors; with no authors, it follows the title.
2. Course: the year, in parentheses, follows the instructor, set off by periods.
3. Software: the year, in parentheses, follows the title, set off by periods;
   the version, publisher and DOI follow it.
4. Undated sources print "(n.d.)" in the year's new place, exactly once, never
   "((n.d.))".
5. The year segment (role `year`) keeps its text as the bare date at its stored
   precision, so a consumer that reads the year by role keeps getting a clean
   value; brackets are separate segments.

## Non-goals

- IEEE differences that are not about the year: Dataset's "distributed by"
  wording and comma inside the closing quote; Course leading with the university
  rather than an instructor and having no URL; Software's "(version)" in
  parentheses and "Repository" position.
- Changing "(n.d.)" punctuation in comma-delimited forms. IEEE's general rule
  says "(n.d.)" is "preceded and followed by periods", but the calendar-date
  change kept commas around it in every comma-delimited template, and
  `test/extensions/citations/ieee-calendar-dates.test.ts` pins `, (n.d.).` for
  the Datasheet. Dataset stays comma-delimited, so its undated form is
  `A. Brown, (n.d.), "Climate Data", …`.
- Any schema change. The same references validate as before.
- Cutting a version.

### Sweep for the same defect

Every template that uses `yearOrUndated()` was compared with the guide
(`grep -n yearOrUndated src/extensions/citations/ieee/templates/*.ts`): Book,
BookChapter, Handbook, TechnicalReport, Thesis, Dictionary, Encyclopedia,
JournalArticle, MagazineArticle and Preprint put the year at the end as IEEE's
comma-delimited forms do. Two are not clean, and are left out of this item:

- **ProductManual** (`templates/technical-documents.ts:25-36`) follows IEEE's
  print-manual form (year at the end, line 487), which is right without a URL;
  IEEE's online-manual form (line 495) is "Author. Name of Manual, x ed. (year).
  Accessed: …". The template serves both with one shape, so fixing the online
  case means choosing whether one type should render two forms — a decision for
  the maintainer, not a placement fix.
- **Datasheet** (`technical-documents.ts:12-23`): the guide gives no Datasheet
  format, only the undated example at line 179, whose shape ("Title. (n.d).")
  differs from the template's comma form; the calendar-date change considered
  it and pinned `, (n.d.).`. Changing it needs the same maintainer decision.

## Design

A new fragment in `templates/fragments.ts`, `parenthesizedYearOrUndated()`:

```ts
whenPresent("year", [literal("(", "prefix"), calendarDateField("year", "year"), literal(")", "suffix")], {
    otherwise: [literal("(n.d.)", "year")],
})
```

The brackets are prefix/suffix literal segments, the way the SocialMedia
template already renders "[@" username "]" (`digital-sources.ts:92-94`). The
undated branch is the existing "(n.d.)" literal, so it is never wrapped again.

New shapes (comment lines above each constant updated to match):

- **Dataset**: when authors are present (non-empty): authors, ", ", year,
  ", ", title(quoted); otherwise title(quoted), ", ", year. Then ", ",
  repository, [", ver. ", version], [", doi: ", doi], ". ", "[Online].
  Available: ", url.
- **Software**: [authors, ". "], title(italic), ". ", parenthesized year,
  [". ", "ver. ", version], [". ", publisher], [". ", "doi: ", doi], ". ",
  "[Online]. Available: ", url.
- **Course**: instructor, ". ", parenthesized year, ". ", title(italic), ", ",
  institution, [", ", courseCode], ", ", term, ".".

## Acceptance criteria

Rendered text below joins segment texts, showing quoted as `"…"` and italic as
`*…*`. Authors `Alex Brown` render `A. Brown`.

1. Dataset `{title: "Climate Data", repository: "Zenodo", version: "2", doi: "10.5281/zenodo.12345", url: U, authors: [Alex Brown]}`:
   - year `"2024-05-20"` → `A. Brown, May 20, 2024, "Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: U`
   - year `"2024"` → `A. Brown, 2024, "Climate Data", Zenodo, ver. 2, doi: …`
   - no year → `A. Brown, (n.d.), "Climate Data", Zenodo, ver. 2, doi: …`
   - no authors, year `"2024"` → `"Climate Data", 2024, Zenodo, ver. 2, doi: …`; no authors, no year → `"Climate Data", (n.d.), Zenodo, …`
2. Software `{title: "MyApp", version: "1.0", publisher: "Acme", doi: "10.1/x", url: U, authors: [Alex Brown]}`:
   - year `"2024-05-20"` → `A. Brown. *MyApp*. (May 20, 2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: U`
   - year `"2024"` → `A. Brown. *MyApp*. (2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: U`
   - no year → `A. Brown. *MyApp*. (n.d.). ver. 1.0. Acme. …`
   - no authors, version, publisher or doi, year `"2024"` → `*MyApp*. (2024). [Online]. Available: U`
3. Course `{title: "Intro to CS", instructor: Alex Brown, institution: "MIT", courseCode: "6.0001", term: "Fall"}`:
   - year `"2024-05-20"` → `A. Brown. (May 20, 2024). *Intro to CS*, MIT, 6.0001, Fall.`
   - year `"2024"` → `A. Brown. (2024). *Intro to CS*, MIT, 6.0001, Fall.`
   - no year → `A. Brown. (n.d.). *Intro to CS*, MIT, 6.0001, Fall.`
4. No rendered citation of any of the three types contains `((`.
5. The segment with role `year` has text `2024` (not `(2024)`) for Course and
   Software dated `"2024"`, and `(n.d.)` when undated.
6. Every other type's rendered text is unchanged: the year-output snapshot
   (`test/extensions/citations/__snapshots__/ieee-year-output.test.ts.snap`)
   changes only for Dataset, Software and Course.
7. `docs/release-notes/upcoming.md` and `docs/changelogs/upcoming.md` describe
   the new rendered text and the changed shape of the three constants;
   `docs/api-reference.md` says the year sits where IEEE puts it.
8. `pnpm run check` passes.

## Risks

- **Consumers that store rendered text** see different text for these three
  types on re-render; consumers that walk the constants see a new shape. Both are
  the intended change and are stated in the release notes; per the maintainer's
  guide it ships in a minor version.
- **Consumers that style the `year` segment** will not style the new
  parentheses, which are separate segments — the same as the "[@" "]" brackets
  today.
- **Assumption**: Software's separators after author and title become periods.
  That goes slightly beyond moving one segment, but it is the punctuation that
  sets the year off in IEEE's form; both advisors agreed (recorded in the
  implement round).
