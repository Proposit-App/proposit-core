# Implement round 1

The work followed the plan's steps in order. No earlier rounds, comments or
rejections need an answer. The work was driven unattended; the decisions an
absent maintainer would have made are under "Autonomous decisions".

## What was done

1. **Failing tests first.** `test/extensions/citations/ieee-year-placement.test.ts`
   (new) renders each type with a full date, a year, no date, and the no-author
   cases. Run against the unchanged code
   (`pnpm exec vitest run test/extensions/citations/ieee-year-placement.test.ts`):
   `Tests  13 failed | 5 passed (18)`. The 13 that failed:
   - "Dataset puts the date right after the author": `with a full date`,
     `with a year`, `with no date`,
     `puts the date right after the title when there is no author, with a year`,
     `… with no date`, and `treats an empty author list as no author`;
   - "Software puts the date in parentheses right after the title":
     `with a full date`, `with a year`, `with no date`,
     `leads with the title when there is no author, version, publisher or DOI`;
   - "Course puts the year in parentheses right after the instructor":
     `with a full date`, `with a year`, `with no date`.

   The 5 that passed before the fix guard against a wrong fix rather than
   against the reported defect: "the year segment of a parenthesised year" (the
   `year` segment keeps the bare date; the citation never contains `((` or
   `))`). To check they can fail, I temporarily wrapped the undated branch of
   the new fragment in brackets too (the "((n.d.))" mistake). That failed 4
   tests (`Software/Course … with no date`, `Software/Course never doubles the
   parentheses`). I then restored the fragment and all 18 pass.
2. **Fragment.** `parenthesizedYearOrUndated()` was added to
   `src/extensions/citations/ieee/templates/fragments.ts`. It emits a `(`
   `prefix` segment, the `year` calendar-date segment and a `)` `suffix`
   segment, or the existing `(n.d.)` literal when there is no year. It is
   internal: `segment-templates.ts` re-exports only the templates, and the
   API-surface check reported no change.
3. **Templates.** `DATASET_TEMPLATE` and `SOFTWARE_TEMPLATE`
   (`templates/digital-sources.ts`) and `COURSE_TEMPLATE`
   (`templates/multimedia.ts`) now have the spec's shapes, and the comment line
   above each was updated to match.
4. **Pinned expectations updated:**
   - `test/extensions/citations/__snapshots__/ieee-year-output.test.ts.snap`:
     only the `Dataset`, `Software` and `Course` entries changed (3 snapshots
     updated; the other 12 year types are unchanged). I read the diff before
     updating. The suite's header comment now says these three were pinned
     again.
   - `test/extensions/citations/ieee-calendar-dates.test.ts`, the test "renders
     (n.d.) in the year's place when undated", assumed that an undated citation
     equals the dated one with the year text swapped. For a bracketed year, the
     `(` and `)` next to the year segment now collapse into the single `(n.d.)`.
     The test now drops those two brackets from its expected value.
   - No other test pinned the old placement (searched `test/` for `Fall, 2024`,
     `Zenodo, 2024`, `MyApp, 2024` and `ver. 1`).
5. **Documentation Sync** (one pass at the end):
   - `docs/api-reference.md` [Public-API]: added a "Where the year sits" bullet
     under the IEEE "Rendering" list.
   - `docs/release-notes/upcoming.md` [Public-API]: created, with before and
     after text for each type, the template shape change, and the advice that
     stored rendered text keeps its old form until rendered again.
   - `docs/changelogs/upcoming.md` [Any-Code-Change]: created, describing the
     three templates, the fragment and the tests.
   - `README.md`, `skills/proposit-core/SKILL.md`: checked. Both mention IEEE
     dates only as calendar-date strings and say nothing about where the year
     goes, so no change.
   - Validation-Rules, Routing (`AGENTS.md`), CLI entries, engine/library JSDoc,
     argument examples, `skills/proposit-core/docs/*.md`: none fire. Nothing
     changed in the CLI, engine, schemas, validation or invariants.
   - No version was cut and `package.json` was not edited.
6. **Check.** `pnpm run prettify` fixed formatting in the new test file and the
   release notes. Then `pnpm run check`, run just now, exited 0:

   ```
   All matched files use Prettier code style!
    Test Files  149 passed | 5 skipped (154)
         Tests  3348 passed | 15 skipped (3363)
   [info] html generated at ./docs/api
   [info] json generated at ./.typedoc/api.json
   ```

   (typecheck and eslint printed nothing; `check-api-surface.mjs` printed
   nothing, meaning the public surface is unchanged.)

## Rendered text, before and after

Italic is shown as `*…*`. The formatter emits styles as segment metadata, not
characters.

| Type | Before | After |
|---|---|---|
| Dataset, year | `A. Brown, "Climate Data", Zenodo, ver. 2, 2024, doi: 10.5281/zenodo.12345. [Online]. Available: U` | `A. Brown, 2024, "Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: U` |
| Dataset, undated | `A. Brown, "Climate Data", Zenodo, ver. 2, (n.d.), doi: …` | `A. Brown, (n.d.), "Climate Data", Zenodo, ver. 2, doi: …` |
| Dataset, no authors | `"Climate Data", Zenodo, ver. 2, 2024, doi: …` | `"Climate Data", 2024, Zenodo, ver. 2, doi: …` |
| Software, full date | `A. Brown, *MyApp*, ver. 1.0, May 20, 2024. Acme. doi: 10.1/x. [Online]. Available: U` | `A. Brown. *MyApp*. (May 20, 2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: U` |
| Software, undated | `A. Brown, *MyApp*, ver. 1.0, (n.d.). Acme. …` | `A. Brown. *MyApp*. (n.d.). ver. 1.0. Acme. …` |
| Course, year | `A. Brown, *Intro to CS*, MIT, 6.0001, Fall, 2024.` | `A. Brown. (2024). *Intro to CS*, MIT, 6.0001, Fall.` |
| Course, undated | `A. Brown, *Intro to CS*, MIT, 6.0001, Fall, (n.d.).` | `A. Brown. (n.d.). *Intro to CS*, MIT, 6.0001, Fall.` |

## What the plan or spec got wrong

- The plan did not foresee that the calendar-date suite's undated-rendering
  test ("renders (n.d.) in the year's place when undated") encodes "the
  undated form is the dated form with the year text swapped". That stops being
  true once the year is bracketed. I adjusted the test (step 4) rather than
  the design, because the design is what the spec asks for.
- The plan expected the "no `((`" tests might pass before the fix. They did,
  along with the bare-year-segment test. They were proven against a
  deliberately wrong fragment instead (step 1).
- Otherwise none: the spec's acceptance criteria 1-8 each hold, checked by the
  tests above (1-5), the snapshot diff (6), the documentation pass (7) and
  `pnpm run check` (8).

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change. This
project keeps no capability records, and the `ieee-citation-formatting`
Feature's description does not say where any type puts its year.

## Autonomous decisions

Advisors: Codex (read-only; its session header reads `sandbox: read-only`) and
one read-only subagent, both given the same bounded brief with four questions.
Both answers name this item's own examples (MyApp, Climate Data, the Dataset,
Software and Course templates), so each answered this item's brief.

1. **Software: where the date goes, and the punctuation around it.** Options:
   (A) put brackets around the year where it already is; (B) IEEE's position
   right after the title, with IEEE's periods; (C) IEEE's position, keeping
   commas. Codex: B. Subagent: B. **Chose B**, because IEEE's form is "Author.
   Title. (Date). …" and its examples ("MSDN Library Visual Studio 6.0. (2001).
   Microsoft.") match it. Changing the separators after the author and title
   to periods goes slightly beyond moving one segment. It is the punctuation
   that sets the year off in IEEE's form, and both advisors counted it as part
   of placement. The version now follows the date as `. ver. X`, matching
   IEEE's order (date before version).
2. **Course.** Options: (A) bracket the year in place, at the end; (B) put it
   right after the instructor, with periods. Codex: B. Subagent: B. **Chose
   B**, matching IEEE's "Lead. (Year). Title …". The instructor stays the lead.
   IEEE leads with the university, but that is out of scope.
3. **Dataset with no authors.** Options: (A) the date leads the citation;
   (B) the date follows the title; (C) leave it at the end. Codex: A, but it
   said this is inferred, with no IEEE example. Subagent: B, citing IEEE's only
   no-author example ("BAR50 Series Infineon PIN Diode Datasheet. (n.d.). …"),
   where the title leads and the date follows it. **Chose B**: it has a direct
   IEEE example, avoids starting a citation with a bare "2024,", and matches the
   no-author Software form, where the date also follows whatever leads. My own
   lean before asking was A; the subagent's evidence changed it.
4. **How the brackets are represented.** Options: (A) separate `prefix` and
   `suffix` literal segments around the `year` segment; (B) a new segment kind
   or style that carries "(2024)". Codex: A. Subagent: A. **Chose A**. It uses
   the existing vocabulary (the SocialMedia template does the same for
   "[@" … "]"), keeps the `year` segment's text as the bare date, and adds
   nothing to the public types. The undated branch is the existing "(n.d.)"
   literal, so it is never bracketed twice.
5. **Dataset's undated punctuation.** Codex added that IEEE's general rule puts
   periods around "(n.d.)", which would give `A. Brown. (n.d.). "Climate Data",
   …`. **Kept commas** (`A. Brown, (n.d.), "Climate Data", …`). The
   calendar-date change kept commas around "(n.d.)" in every comma-separated
   template, and the existing Datasheet test pins `, (n.d.).`. Changing that
   for one type would make the types inconsistent; if wanted, it belongs to a
   change across all those templates.

## For the maintainer

- **Two related differences left out, both waiting on a decision from you**
  (recorded in the spec's sweep). ProductManual serves both IEEE's print form
  (year at the end, which is right) and the online form ("Name, x ed. (year).
  Accessed: …") with one shape. The Datasheet form disagrees with the shape of
  IEEE's only Datasheet example. Fixing either means deciding whether one type
  may render two IEEE forms.
- Whether "(n.d.)" should take IEEE's periods in the comma-separated templates
  (decision 5).
- The `docs/release-notes/upcoming.md` and `docs/changelogs/upcoming.md` files
  were created on this branch. Another branch that also creates them will
  conflict when merged, and the conflict is resolved by keeping both entries.
- The `brain-style` skill was not available in this session. The new code
  follows the naming in the files around it, and lint passes.
