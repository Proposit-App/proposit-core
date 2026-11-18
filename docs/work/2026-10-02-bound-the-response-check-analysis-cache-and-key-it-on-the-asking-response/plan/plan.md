# Plan: bound the response check-analysis cache and key it on the asking response

No split, no blockers: one internal module, one engine field, one test file.
`capabilities.yaml` exists (no changes declared) and the QA plan comment is
posted.

## Steps

1. **Write the failing tests.** Create `test/core/response-check-cache.test.ts`
   with the three tests named in the spec's acceptance criteria 1-3. Analyses
   are counted by mocking `src/lib/core/response/combined-premise-set` so that
   `buildCombinedSet` is a `vi.fn` wrapping the real one; the collision is
   forced with `vi.spyOn(engine, "getArgument")` returning the other
   response's `combinedChecksum`. Done when, on the unchanged code, criterion
   1 fails with 6 analyses instead of 11, criterion 2 fails with
   `Premise "z.p2" is not a link.`, and criterion 3 passes. Commit the test
   with the fix (step 3), not on its own, so no commit on the branch has a
   failing suite.

2. **Add the engine's revision number.** In `src/lib/core/argument-engine.ts`
   add a private numeric field (starting at 0) and increment it in
   `markDirty()`. Done when `pnpm run typecheck` passes; no behaviour reads it
   yet.

3. **Key the cache on the asker, and hold one analysis per asker and
   snapshot.**
   - `src/lib/core/response/check.ts`: add `asker: object` to
     `TResponseCheckInput` with a doc comment saying it is used only for its
     identity; replace `analysisCache` with
     `WeakMap<object, WeakMap<TArgumentEngineSnapshot, { responseKey: string;
     analysis: TResponseAnalysis }>>`; `analysisFor` returns the held analysis
     only when `responseKey` matches, and otherwise computes it and replaces
     the entry for that asker and snapshot. Update the `responseKey` doc
     comment.
   - `src/lib/core/argument-engine.ts` `asResponseCheckInput`: pass
     `asker: this` and a `responseKey` made of the revision number and
     `combinedChecksum` together.
   Done when `pnpm exec vitest run test/core/response-check-cache.test.ts
   test/core/response-check.test.ts` passes, and `docs/api-surface.txt` is
   unchanged after `pnpm run build`.

4. **Documentation Sync** (one block, through the `tcw:documentation-sync`
   skill):
   - `docs/changelogs/upcoming.md` [Any-Code-Change]: fires; add a Fixed
     entry.
   - `docs/release-notes/upcoming.md` [Public-API]: the public API does not
     change, but a consumer could notice that a response whose checksum
     collides with another's no longer gets the other's answers, and that
     memory no longer grows per edit. Add a short bug-fix note.
   - Every other entry (README sections, `docs/api-reference.md`, AGENTS.md,
     CLI docs, smoke test, interface JSDoc files, library JSDoc, examples,
     the published skill): does not fire. No public signature, rule, error,
     CLI behaviour, schema or new invariant changes; the cache is internal.
     Record each as "not fired" in the implement round.

5. **Full check.** `pnpm run check`; `pnpm run prettify` first if lint fails on
   formatting. Done when it exits 0.

## Verification

- What the tests cannot show: that the cache never keeps an engine or a
  snapshot alive. Both levels are `WeakMap`s, so this is checked by reading
  the code in review, not by a test (garbage collection is not observable
  deterministically in vitest).
- The residual case (a mutation that skips `markDirty()` *and* produces a
  colliding checksum) is not tested; the spec states it as an accepted risk.

## Trace to the spec

- Criteria 1 and 2: steps 1-3. Criterion 3: steps 1 and 3. Criterion 4:
  step 5.
