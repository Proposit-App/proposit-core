# Upcoming changelog

## Changed

- IEEE `DATASET_TEMPLATE`, `SOFTWARE_TEMPLATE` and `COURSE_TEMPLATE`
  (`src/extensions/citations/ieee/templates/digital-sources.ts`,
  `templates/multimedia.ts`) place the year where IEEE's Reference Guide
  (V 3.28.2025) does. Dataset: an `authors` conditional (with `checkLength`)
  emits authors, `, `, year, `, `, quoted title, or, with no authors, quoted
  title, `, `, year; repository, version and DOI follow. Software: authors and
  title are now followed by `. `, then the parenthesised year, then
  `. ver. X`, `. publisher`, `. doi: X` (the version is no longer the shared
  `versionIfPresent()` comma form). Course: instructor, `. `, parenthesised
  year, `. `, then title, institution, course code and term. The rendered text
  of every reference of these types changes, and so does each constant's
  instruction list.
- New internal fragment `parenthesizedYearOrUndated()`
  (`templates/fragments.ts`): `(` prefix, the `year` calendar-date segment,
  `)` suffix, or the existing `(n.d.)` literal when `year` is absent, so an
  undated source never renders `((n.d.))`. Not exported from the package.
- Tests: new `test/extensions/citations/ieee-year-placement.test.ts`; the
  year-output snapshot is re-pinned for Dataset, Software and Course; the
  undated-rendering check in `ieee-calendar-dates.test.ts` now expects the
  brackets of a parenthesised year to collapse into `(n.d.)`.

## Fixed

- IEEE `buildSegments` (`src/extensions/citations/ieee/segment-builder.ts`):
  a `.` or `. ` separator drops its period when the segment before it already
  ends in `.`, so `A. Brown Jr.. MyApp` and `A. N0 et al.. Doc` (the latter
  already rendered by `ONLINE_DOCUMENT_TEMPLATE`) become `Jr. MyApp` and
  `et al. Doc`. The rule applies to every template, and leaves the period in
  place after a segment with role `url` or `doi`, style `link`, or text ending
  in `..` (an ellipsis). No existing snapshot changed. Tests: new
  `test/extensions/citations/ieee-terminal-periods.test.ts`; the year-output
  test is retitled "matches its recorded rendering".
