---
verdict: rejected
judges: 1
---

# Review round 1

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report. The worktree's `git status` was clean afterwards.

## Checks run

- `pnpm run check` exited 0: "Test Files 149 passed | 5 skipped (154)", "Tests 3348 passed | 15 skipped (3363)". Typecheck, eslint and the API-surface check passed.
- The reviewer rendered 32 variants through the built package, covering full, month, year and undated dates, each with and without authors, URL, DOI, version, publisher and course code.

## Acceptance criteria

1. **Dataset: met.** The date follows the author, for example `A. Brown, May 20, 2024, "Climate Data", Zenodo, ver. 2, doi: …. [Online]. Available: …`. "[Online]. Available" is still rendered, and no field disappeared.
2. **Software: met.** `A. Brown. *MyApp*. (May 20, 2024). ver. 1.0. Acme. doi: …`, `(2024)` with a year only, and `(n.d.)` undated. The period separators follow IEEE's software form, and the changelog discloses them.
3. **Course: met.** `A. Brown. (2024). *Intro to CS*, MIT, 6.0001, Fall.`
4. **No `((` or `))`: met.** None of the 32 renderings has one. An empty or `null` year throws the same error as before.
5. **The `year` segment holds the bare date: met.**
6. **The other 12 types are unchanged: met.** The snapshot hunks touch only Course, Dataset and Software.
7. **Documentation: not met.** See defect 1.
8. **`pnpm run check` passes: met.**

The edit to `ieee-calendar-dates.test.ts:253-270` adapts that test legitimately and does not weaken it. No `Date` is built from a calendar date.

## Defects

1. **(Belongs to this change; blocking.)** `docs/api-reference.md:2856` gives "…, Fall, 2024." as the typical year ending. That is the old Course ending this change removes, and no type renders it any more. Replace it with an example rendered from a type whose year still ends the main part, or delete the example.
2. **(Belongs to this change; minor.)** `test/extensions/citations/ieee-year-output.test.ts:32` still titles each test "%s renders as it did". That is now false for Dataset, Software and Course. Retitle it.
3. **(Accepted into this change.)** The new ". " separators double a period when the author text already ends in one:
   - `A. Brown Jr.. MyApp. (2024). …`
   - `A. N0 et al.. MyApp. …`
   - `A. Brown Jr.. (2024). Intro, MIT, Fall.`

   The reviewer classed this as a separate change, because `ONLINE_DOCUMENT_TEMPLATE` already renders `et al..` today. The coordinator is taking it into this change anyway, under the repository rule to fix what is found in the work that found it. This change newly exposes Software and Course to the defect. Fix it where the separators are joined, so every template benefits. Add tests for an author with a "Jr." suffix and for "et al." across Software, Course and the online-document type.

## Autonomous decisions

- **Defect 3: separate change, or this one?** The reviewer said separate. The coordinator chose this change, because the doubled period is a visible defect this change spreads to two more types. The fix belongs at one shared join point, so it does not widen the change materially.
