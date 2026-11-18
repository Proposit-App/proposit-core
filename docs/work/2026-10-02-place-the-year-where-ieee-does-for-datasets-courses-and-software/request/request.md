# Place the year where IEEE does for datasets, courses and software

> Written without the requester available: the work was driven unattended. Each
> part that is inference rather than something the original request or the
> maintainer said is marked **(assumption)**. The original findings are kept
> verbatim under "Original findings".

## What and why

Three of the IEEE citation types put the publication year somewhere other than
IEEE's own Reference Guide (version "V 3.28.2025") does, so a citation of those
types does not read as an IEEE reference:

| Type     | Template                                                                          | IEEE's form                                                                                                       |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Dataset  | `src/extensions/citations/ieee/templates/digital-sources.ts` (`DATASET_TEMPLATE`) | "Author, Date, Year. "Title of Dataset," distributed by …" (guide line 410): the date comes right after the author |
| Course   | `templates/multimedia.ts` (`COURSE_TEMPLATE`)                                     | "(Year)" in parentheses (guide line 370)                                                                          |
| Software | `templates/digital-sources.ts` (`SOFTWARE_TEMPLATE`)                              | "(Date)" in parentheses (guide line 703)                                                                          |

Today all three put the year near the end of the citation, unbracketed. The ask
is to put it where IEEE puts it, in the form IEEE writes it.

## Product changes

- The rendered citation text of every Dataset, Course and Software reference
  changes: the year moves, and for Course and Software it is shown in
  parentheses.
- The three public template constants (`DATASET_TEMPLATE`, `COURSE_TEMPLATE`,
  `SOFTWARE_TEMPLATE`) change shape, so a consumer that reads or walks them sees
  a different list of instructions.
- An undated reference of these types keeps showing "(n.d.)" in the year's
  place, and never "((n.d.))" where the year is already parenthesised.
- No schema change: the same references validate as before. **(assumption)**:
  nothing in the original request asks for a field to be added or removed.

## Out of scope

- Every other difference between these templates and IEEE's forms that is not
  about where the year goes or how it is bracketed — for example IEEE's
  "distributed by" wording for datasets, IEEE's course form leading with the
  university rather than an instructor, and IEEE's "(version)" in parentheses for
  software. **(assumption)**: the request names only the year's placement, and a
  wider audit of these forms would be its own item.
- The year placement of every other reference type. The calendar-date change
  deliberately kept each year segment where it was; only these three were found
  to differ.
- Cutting a release. The maintainer's guide is that a small break ships as a
  minor version; the version itself is cut separately.

## Constraints

- The templates are public constants, so moving a segment is a visible change
  for consumers in two ways: different rendered text, and a different template
  shape. It must be described in the release notes and changelog.
  **(assumption, from the maintainer's standing guide)**: a break this small
  ships as a minor version.
- A citation's calendar date is a string; nothing may build a `Date` from it.
  The year keeps rendering through the existing calendar-date path, at its
  stored precision.
- After the calendar-date change the year segment can be "(n.d.)"; a form that
  already puts the year in parentheses must not end up as "((n.d.))".

## References

- IEEE Reference Style Guide for Authors, version "V 3.28.2025" (the old PDF
  link `https://journals.ieeeauthorcenter.ieee.org/wp-content/uploads/sites/7/IEEE_Reference_Guide.pdf`
  redirects to the Google Doc of that name; line numbers refer to its plain-text
  export) — the authority for each form, and for "(n.d.)" (lines 176-179).
- `2026-09-30-give-citation-dates-a-calendar-date-type-with-precision-separate-from-instants`
  — the change whose bounded review found this, and which made the year
  optional and introduced "(n.d.)".
- Further reference material: asked; none provided (no requester available).

## Original findings

Three IEEE templates put the year in a different place from IEEE's own Reference Guide (version "V 3.28.2025", read 2026-10-02):

| Type | Template | IEEE's form |
|---|---|---|
| Dataset | `src/extensions/citations/ieee/templates/digital-sources.ts` (`DATASET_TEMPLATE`) | "Author, Date, Year. "Title of Dataset," distributed by …" (guide line 410): the date comes right after the author |
| Course | `templates/multimedia.ts` (`COURSE_TEMPLATE`) | "(Year)" in parentheses (guide line 370) |
| Software | `templates/digital-sources.ts` (`SOFTWARE_TEMPLATE`) | "(Date)" in parentheses (guide line 703) |

Found by the bounded review of the calendar-date spec's year change on 2026-10-02 (`2026-09-30-give-citation-dates-a-calendar-date-type-with-precision-separate-from-instants`). That change keeps each year segment where it is, and names this as out of scope.

Notes:

- The templates are public constants (`DATASET_TEMPLATE`, `COURSE_TEMPLATE`, `SOFTWARE_TEMPLATE`), so moving a segment changes their shape and the rendered text of every citation of those types. Decide the release accordingly.
- The guide's line numbers refer to its plain-text export (the PDF link redirects to the Google Doc "IEEE Reference Style Guide for Authors").
- After the calendar-date change, the year segment can also be "(n.d.)"; an IEEE form that already puts the year in parentheses must not end up as "((n.d.))".
