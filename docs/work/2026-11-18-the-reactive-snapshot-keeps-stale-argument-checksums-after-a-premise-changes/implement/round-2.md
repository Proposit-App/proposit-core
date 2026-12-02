# Implement round 2

Answers `review/round-1.md` (verdict rejected, judges 1). Commits `961498f2`
and `c54c70ae` on `fix/snapshot-checksums-and-derivation-retarget`, plus one
item comment.

## What was done, by rejection point

1. **Comment above the wrong function.** The `//` comment describing
   `withOwnRespondsTo` had ended up above the JSDoc of `sameArgumentEntry`.
   It now sits directly on `withOwnRespondsTo`, and `sameArgumentEntry`
   keeps only its own JSDoc (`src/lib/core/argument-engine.ts`). No code
   changed. Commit `961498f2`.
2. **QA plan contradicting corrected criterion 4.** Posted a revised QA plan
   (comment `20261202T203733Z`) whose second line names the one it replaces
   (`20261202T201924Z`). Its scenario 5 now says that creating a derivation
   premise notifies the same number of times whether or not the claim
   already had a variable, and that the number is 2, as before. Scenario 4
   now names the response case too.
3. **False "Atomicity contract" in `src/lib/grammar/populate-from.ts`.**
   Confirmed with a probe: a scratch test (not committed) subscribed to the
   engine, read `getSnapshot()` on every notification during
   `populateFromCitations`, and recorded the derivation premise's expression
   count and root type. With one citation there were 5 notifications, seeing
   `1:variable 0:none 1:operator 2:operator 3:operator`; with two citations
   9, seeing `1:variable 1:variable 0:none 1:operator 2:operator … 6:operator`.
   So a listener does see the empty tree and the partly built one, and also
   one notification per supporting variable created. The behaviour is
   unchanged. What changed is the description:
   - the file-top comment is now "What listeners see", describing those
     notifications and saying that only code that does not subscribe sees
     just the before and after states;
   - the in-body comment that pointed to the old contract (before the
     naked root is captured) now says the intermediate states are notified;
   - `docs/api-reference.md`'s `populateFromCitations` entry said it
     "atomically replaces" the tree. It now says "replaces", with a paragraph
     on what a listener sees; `populateFromAxioms` points to it ("Same
     factory pattern").
   - The changelog and release notes each have an entry for the corrected
     description.
   A grep for "observed-atomic", "never see a half-populated" and "not
   externally observable" across `src`, `docs`, `skills` and `README.md`
   finds nothing else. Commit `c54c70ae`.

I did not add a committed test for point 3. It would pin the intermediate
notifications as intended behaviour, which they are not: they are what the
code does today, and the review asked that it stay unchanged here, not that
it be guaranteed.

## Test results (run just now, after `c54c70ae`)

- `pnpm run test`: `Test Files 151 passed | 5 skipped (156)`,
  `Tests 3405 passed | 15 skipped (3420)`. That count includes the
  derivation-premise item's ten tests, which share the branch.
- `pnpm run typecheck`: exit 0.
- `pnpm run lint`: exit 0.
- `pnpm run build`: exit 0, API-surface check included.

## What the plan or spec got wrong

Nothing beyond round 1's corrections. The spec's sweep had treated
`populateFrom`'s extra notifications as harmless ("each followed by a correct
snapshot") without noticing that its own comment claimed none happen
mid-build. That comment was wrong before this change, and is now corrected.

## Records

No change to `capabilities.yaml`, the taxonomy or the capability records.

## Documentation

`docs/api-reference.md`, `docs/changelogs/upcoming.md` and
`docs/release-notes/upcoming.md` were updated for point 3, as listed above.
No other entry fires for these fixes.
