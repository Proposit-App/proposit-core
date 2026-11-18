# Upcoming changelog

## Fixed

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
