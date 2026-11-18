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

- A conversation turn (`executeTurn`, `createConversation().turn`) no longer
  drops the note `llmStage` adds to a retry after an output fails its schema
  or its `checkOutput`. The turn used to replace every request's
  `userMessage` with the caller's message inside its provider wrapper, after
  the stage had appended the note, so the retry resent the identical message
  and the `stage:llm-request` / `stage:llm-call` events reported a message
  that was never sent (an empty string for the builder turns). `runTurn` now
  runs, in place of a stage built by `llmStage`, an `llmStage` built from the
  same resolved config (retry policy, `checkOutput`, tools and the rest
  carried over) whose own user message is the caller's, so the note is
  appended to the caller's message and the events report what was sent. A
  stage not built by `llmStage`, or one copied by spreading (which drops its
  config), still has its message replaced in the wrapper as before. Pinned in
  `test/conversation/conversation.test.ts`.
- The analysis shared by `ArgumentEngine.checkLink` and
  `checkResponseCoherent` is now cached per asking engine and target snapshot
  object, and only the latest one is held. Before, the cache was keyed by the
  snapshot object and then by the response's `combinedChecksum` alone, so it
  kept one analysis per checked version of an edited response for as long as
  the snapshot lived, and two different responses with equal checksums were
  handed the same analysis (wrong statuses, or `Premise "…" is not a link.`
  thrown for a real link). The cache in `src/lib/core/response/check.ts` is
  now `WeakMap<asker, WeakMap<snapshot, { responseKey, analysis }>>`, and the
  engine's key pairs a private revision number, bumped by `markDirty`, with
  `combinedChecksum`: the revision tells apart two versions whose checksums
  are equal, and the checksum notices a change made through
  `PremiseEngine.loadExpressions`, which does not reach `markDirty`. Pinned by
  `test/core/response-check-cache.test.ts`.
- `ArgumentEngine.patchExpressionAppFields` now records the patch on the
  argument as every other premise mutation does: it calls the argument's
  `markDirty` (bumping the revision and clearing the cached meta, descendant,
  combined and collection checksums), marks the premise for the reactive
  snapshot, and notifies subscribers. Before, only the premise was marked, so
  `getCollectionChecksum` returned the value from before the patch,
  `getSnapshot` returned the earlier snapshot object, subscribers were not
  called, and `checkLink` could serve an analysis from before the patch when
  the `checksumConfig` left the patched field (for example `operator`) out of
  the expression checksum. Pinned by `test/core/response-check-cache.test.ts`
  and `test/core/expression-mutations.test.ts`.
- IEEE `buildSegments` (`src/extensions/citations/ieee/segment-builder.ts`):
  a `.` or `. ` separator drops its period when the segment before it already
  ends in `.`, so `A. Brown Jr.. MyApp` and `A. N0 et al.. Doc` (the latter
  already rendered by `ONLINE_DOCUMENT_TEMPLATE`) become `Jr. MyApp` and
  `et al. Doc`. The rule applies to every template, and leaves the period in
  place after a segment with role `url` or `doi`, style `link`, or text ending
  in `..` (an ellipsis). No existing snapshot changed. Tests: new
  `test/extensions/citations/ieee-terminal-periods.test.ts`; the year-output
  test is retitled "matches its recorded rendering".
- `carryAnswers` now carries an undercut of the root of a derivation premise
  that is the conclusion (which D-6 forbids, but evaluation still runs) as
  `rejected`, matching `evaluate`, which reports `conclusionInferenceRejected`
  for that rejection. `carryInference` (`src/lib/core/response/carry.ts`)
  tests "at the conclusion's root" before "in a derivation premise"; it used
  to report the link as `derivationOperator`. An operator below that root
  still reports `derivationOperator`.
- `classifyBindings` reports a link on a derivation premise's root operator
  as changed in `position` when that premise gains or loses the conclusion
  role between versions, since what an undercut there carries now changes
  with it. `bindingPositionOf` (`src/lib/core/response/fingerprint.ts`) gives
  that root operator its own internal label, `derivationConclusionRoot`,
  distinct from both `conclusionRoot` and `inDerivation`; a variable at that
  root keeps `inDerivation`, so gaining sources above it is not reported.
  The separate label means a conclusion root whose premise
  changes between freeform and derivation (same expression ids) is still
  reported as changed in `position`. The public `positionClassOf` is
  unchanged and still returns `inDerivation`. The `position` wording in
  `TBindingChangeReason` and `docs/api-reference.md` now lists exactly when
  it fires.

Pinned by `test/core/response-carry.test.ts` ("a derivation premise that is
the conclusion") and `test/core/response-rebase.test.ts`.
