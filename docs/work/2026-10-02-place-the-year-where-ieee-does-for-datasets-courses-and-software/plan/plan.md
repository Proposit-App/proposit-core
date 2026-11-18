# Plan: place the year where IEEE does for datasets, courses and software

One item; no split, no blockers. `capabilities.yaml` and the QA plan comment
already exist from spec.

## Steps

1. **Failing tests first.** Create
   `test/extensions/citations/ieee-year-placement.test.ts`, rendering text by
   joining segment texts (quoted as `"…"`, italic as `*…*`), with one test per
   rendered line in spec acceptance criteria 1-3 (full date, year only, undated,
   and the no-author cases), plus criterion 4 (no `((` for any of the three
   types, dated or undated) and criterion 5 (the `year` segment's text is the
   bare date, or `(n.d.)`). Run
   `pnpm exec vitest run test/extensions/citations/ieee-year-placement.test.ts`
   on the unchanged code. Done when every placement test fails for the reason
   that the year is in the old place (the "no `((`" test and the Dataset/undated
   segment-text test may already pass; say which in the round).
2. **Fragment.** Add `parenthesizedYearOrUndated()` to
   `src/extensions/citations/ieee/templates/fragments.ts`, beside
   `yearOrUndated()`, as the spec's Design gives it. Nothing uses it yet; the
   full test suite still passes.
3. **Templates.** Change `DATASET_TEMPLATE` and `SOFTWARE_TEMPLATE` in
   `src/extensions/citations/ieee/templates/digital-sources.ts` and
   `COURSE_TEMPLATE` in `src/extensions/citations/ieee/templates/multimedia.ts`
   to the spec's shapes, and update the comment line above each. Done when step
   1's tests pass.
4. **Pinned expectations.** Run the whole suite; the year-output snapshot
   (`test/extensions/citations/__snapshots__/ieee-year-output.test.ts.snap`)
   fails for Dataset, Software and Course only. Inspect the diff, confirm only
   those three entries change and that each new entry matches the new shape,
   then update with
   `pnpm exec vitest run test/extensions/citations/ieee-year-output.test.ts -u`.
   Fix any other expectation that pinned the old placement (grep the tests for
   `Fall, 2024`, `ver. ` and the Dataset fixture), naming each in the round.
   That suite's header comment says the text must "keep rendering exactly as it
   did"; reword it so it no longer claims these three are unchanged.
   Done when `pnpm run test` passes.
5. **Documentation Sync** (one block, via the `tcw:documentation-sync` skill):
   - `docs/api-reference.md` [Public-API]: under the IEEE "Rendering" list, add
     that Dataset, Software and Course put the year where IEEE does, with the
     parenthesised form for Software and Course and "(n.d.)" never wrapped
     twice.
   - `docs/release-notes/upcoming.md` [Public-API]: create; describe the new
     rendered text for the three types with before/after examples and the
     changed shape of `DATASET_TEMPLATE`, `SOFTWARE_TEMPLATE`, `COURSE_TEMPLATE`.
   - `docs/changelogs/upcoming.md` [Any-Code-Change]: create; Fixed entry naming
     the three templates and the new fragment.
   - `README.md` [Public-CLI-API]: its IEEE paragraph says nothing about year
     placement; no change expected — confirm.
   - `skills/proposit-core/SKILL.md` and `skills/proposit-core/docs/*.md`:
     grep for these three types' rendering; change only if they describe it.
   - Other entries (Validation-Rules, Routing, CLI, engine interfaces, library
     JSDoc, argument examples): do not fire; no CLI, engine, schema or
     invariant changes.
6. **Check.** `pnpm run check`. If the API-surface check reports a change, it
   should be only the new fragment if fragments are exported publicly; confirm
   and run `pnpm run api-surface:update` only then. Run `pnpm run prettify` if
   lint fails on formatting.

## Verification

- Tests cannot check that the chosen shapes are IEEE's; that rests on the
  guide's quoted forms in the spec. The implement round quotes before/after text
  for each type so a reviewer can compare it with the guide by eye.
- No version is cut and `package.json` is not edited.
