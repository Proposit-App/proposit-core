# Upcoming release notes

## Changed

- **Datasets, courses and software put the year where IEEE does.** The IEEE
  citation formatter now follows IEEE's Reference Guide for where these three
  types show their date, so their rendered text changes:
    - A **Dataset**'s date follows its authors, or its title when it has none:
      `A. Brown, 2024, "Climate Data", Zenodo, ver. 2, doi: …` (was
      `A. Brown, "Climate Data", Zenodo, ver. 2, 2024, doi: …`).
    - **Software** shows its date in parentheses right after the title, with
      periods between the parts:
      `A. Brown. MyApp. (2024). ver. 1.0. Acme. doi: …` (was
      `A. Brown, MyApp, ver. 1.0, 2024. Acme. doi: …`).
    - A **Course** shows its year in parentheses right after the instructor:
      `A. Brown. (2024). Intro to CS, MIT, 6.0001, Fall.` (was
      `A. Brown, Intro to CS, MIT, 6.0001, Fall, 2024.`).

    An undated source still shows "(n.d.)" in the year's place, once:
    `A. Brown. (n.d.). Intro to CS, …`, never "((n.d.))". The segment with role
    `year` still holds the bare date (`2024`); the parentheses around it for
    Software and Course are separate `prefix` and `suffix` segments. The exported
    `DATASET_TEMPLATE`, `SOFTWARE_TEMPLATE` and `COURSE_TEMPLATE` have a new
    shape to match. Citations you stored as rendered text keep their old form
    until you render them again. No schema changes.

## Fixed

- **No more doubled periods in IEEE citations.** Where an author's name ends
  in a period, as with a "Jr." suffix or a long list cut to "et al.", the
  formatter used to add a second one: `A. N0 et al.. Doc. …` for an online
  document. It now renders `A. N0 et al. Doc. …`, and the same holds for every
  reference type, including a term or title that ends in a period before the
  closing period. A URL, a DOI, or text ending in an ellipsis keeps the period
  that follows it.
