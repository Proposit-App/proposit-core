# Implement round 2

This round answers `review/round-1.md` (verdict: rejected, judges 1). It fixes
its three defects. The code is in commit `c6476acd`. The work was driven
unattended; the decisions an absent maintainer would have made are under
"Autonomous decisions".

## What was done

1. **Defect 3, doubled period: failing tests first.** New
   `test/extensions/citations/ieee-terminal-periods.test.ts` asserts the full
   rendered string (segment texts joined) for: Software with a "Jr." author and
   with seven authors (et al.); Course with a "Jr." instructor and with a term
   ending in "."; OnlineDocument with a "Jr." author and with seven authors; a
   Dataset with a "Jr." author (a ", " separator must stay unchanged); and three
   edge cases where the period must stay (a title ending in "...", a DOI ending
   in ".", a URL ending in "."). Run against the unchanged code
   (`pnpm exec vitest run test/extensions/citations/ieee-terminal-periods.test.ts`):

   ```
   × Software: an author with a Jr. suffix
   × Software: seven authors, cut to et al.
   × Course: an instructor with a Jr. suffix
   × Course: a term ending in a period takes no second terminal period
   × OnlineDocument: an author with a Jr. suffix
   × OnlineDocument: seven authors, cut to et al.
   Received: "A. Brown Jr.. MyApp. (2024). ver. 1.0. Acme. [Online]. Available: https://example.com/item"
   Received: "A. N0 et al.. MyApp. (2024). ver. 1.0. Acme. [Online]. Available: https://example.com/item"
   Received: "A. Brown Jr.. (2024). Intro to CS, MIT, 6.0001, Fall."
   Received: "A. Brown. (2024). Intro to CS, MIT, 6.0001, Fall Sem.."
   Received: "A. Brown Jr.. Doc. Acme. Accessed: May 20, 2024. [Online]. Available: https://example.com/item"
   Received: "A. N0 et al.. Doc. Acme. Accessed: May 20, 2024. [Online]. Available: https://example.com/item"
         Tests  6 failed | 4 passed (10)
   ```

   The four that passed before the fix are the comma case and the three edge
   cases. They guard against a rule that is too wide, not against the defect.
2. **Fix, where every template goes through.** Separators are turned into
   segments in one place, `emitInstructions` in
   `src/extensions/citations/ieee/segment-builder.ts`. A new helper,
   `periodSeparatorAfter`, looks at the segment emitted just before. If the
   separator is exactly "." or ". ", and that segment's text ends in "." (but
   not ".."), and its role is not `url`, `doi` or `separator`, and its style is
   not `link`, the separator's leading period is dropped. ". " becomes " ", and
   "." emits no segment at all. After the fix, all 10 tests pass.
3. **Proof that the edge guards can fail.** I temporarily removed the
   `url`/`doi`/`link` exclusions and the ellipsis check, so the rule applied to
   any text ending in ".". Result: `× a title ending in an ellipsis`,
   `× a DOI ending in a period`, `× a URL ending in a period`,
   `Tests  3 failed | 7 passed (10)`. I restored the file, and all 10 passed again.
4. **Side effects.** `pnpm exec vitest run test/extensions/citations/` printed
   `Tests  338 passed (338)` with no snapshot mismatch. No existing
   expectation or snapshot rendered a doubled period, so **no snapshot case was
   re-pinned for the fix**.
5. **Defect 2, test title.** `ieee-year-output.test.ts` now titles each case
   "%s matches its recorded rendering". The snapshot keys follow the title, so I
   ran `vitest run -u` on that file. The diff on
   `__snapshots__/ieee-year-output.test.ts.snap` is 15 key lines renamed
   (`renders as it did` to `matches its recorded rendering`), and no snapshot
   body changed. I checked this by filtering the diff for any changed line that
   is not a key line, and none were found.
6. **Defect 1, API reference.** In `docs/api-reference.md`, the "Where the year
   sits" bullet no longer quotes "…, Fall, 2024.". It now gives a Book, rendered
   through `formatCitationParts` just now:
   `A. Brown, Logic, Boston, MA, USA: Acme, 2024.` I also added a "A period is
   never doubled" bullet under the same Rendering list, describing the new rule
   and its exceptions.
7. **Documentation sync for the fix.** `docs/changelogs/upcoming.md` and
   `docs/release-notes/upcoming.md` each gained a "Fixed" section. Both note that
   the online-document type already rendered `et al..` before this branch.
   README, SKILL.md, the published skill docs, AGENTS.md and the CLI entries do
   not fire: the fix changes no API, schema, CLI or invariant.
8. **Check.** `pnpm run prettify`, then `pnpm run check`, run just now, exited 0:

   ```
   All matched files use Prettier code style!
    Test Files  150 passed | 5 skipped (155)
         Tests  3358 passed | 15 skipped (3373)
   [info] html generated at ./docs/api
   [info] json generated at ./.typedoc/api.json
   ```

   Typecheck, eslint, the exports-documented check and the API-surface check
   printed nothing, so they passed and the public surface is unchanged.

## What the plan or spec got wrong

- The spec and plan did not consider names that already end in a period. The
  new ". " separators after the author in Software and Course double it. The
  online-document type already had the same defect for "et al.". Neither the
  plan nor round 1 had a test with a suffix or seven authors.
- Round 1's API reference text kept an example of an ending ("…, Fall, 2024.")
  that this same change removed. The plan's documentation step did not ask for
  examples to be re-rendered.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change, and the
punctuation fix changes no Feature description.

## Rejections answered

- `review/round-1.md`: defect 1 (step 6), defect 2 (step 5), defect 3 (steps
  1-4 and 7).

## Autonomous decisions

1. **Where the rule lives.** Options: (A) change each template so it does not
   add a period after an author list; (B) apply it once where separators become
   segments. **Chose B**, as the rejection asked. Every template goes through
   `emitInstructions`, so a template written later is covered too.
2. **Which separators.** Only "." and ". " exactly. ", " and other separators
   that only start with a period are left alone, because a comma after "Jr."
   is correct ("A. Brown Jr., 2024, …"), and widening the rule further has no
   case that needs it.
3. **Which preceding text is excluded.** A segment with role `url` or `doi`, or
   style `link`, keeps the following period. Its last "." belongs to the
   address, and dropping the separator would make the address read as one
   character shorter. Text ending in ".." (an ellipsis) also keeps the period,
   so "Wait..." is followed by "Wait.... (2024)". The ellipsis is not a full
   stop, and the lead asked for that edge to be kept. A preceding separator is
   also excluded. No template puts two period separators together, but the
   exclusion means the rule never acts on its own output.
4. **Style does not matter otherwise.** A quoted or italic segment ending in "."
   still drops the following period. With quotes, the period then sits inside
   them (`"… Inc." Accessed`), which is IEEE's own placement. The rule works on
   segment text, because consumers join that text, and the style is only
   presentation.
5. **A dropped terminal "." emits no segment**, rather than an empty separator
   segment. An empty segment would carry no text and could surprise a consumer
   that renders each segment as an element.

## For the maintainer

- Whether an ellipsis followed by a period separator should read "Wait...."
  (as now: four dots, the period kept) or "Wait..." (the period dropped) is a
  style choice. I kept the period because that is the narrower rule. The test
  "a title ending in an ellipsis" pins it, so changing the choice means
  changing that test on purpose.
