# Spec: bound the response check-analysis cache and key it on the asking response

## Capability changes

None. `checkLink` and `checkResponseCoherent` keep their signatures and
documented answers; the change is internal to how their shared analysis is
cached. `capabilities.yaml` declares no capability or taxonomy changes. The
taxonomy and capabilities ledgers name nothing about this internal cache.

## Problem

Grounded in the code at commit `59019808`:

- `src/lib/core/response/check.ts:58-61` declares one module-level cache,
  `WeakMap<TArgumentEngineSnapshot, Map<string, TResponseAnalysis>>`.
- `analysisFor` (`check.ts:219-228`) looks up the inner map by the target
  snapshot object, then by `input.responseKey`; on a miss it computes the
  analysis and adds it. Nothing ever deletes from the inner `Map`, so it holds
  one analysis per distinct `responseKey` for as long as the snapshot object
  lives.
- The only caller, `ArgumentEngine.asResponseCheckInput`
  (`src/lib/core/argument-engine.ts:3078-3108`), sets
  `responseKey: argument.combinedChecksum` (`:3089`). `combinedChecksum` is a
  32-bit hash of the response's content, and nothing in the key says which
  engine asked.
- `checkLink` (`check.ts:316-362`) and `checkResponseCoherent`
  (`check.ts:368-394`) both go through `analysisFor`, and both return early,
  without touching the cache, when `input.problems` is non-empty.

Consequences, both reproduced by the tests this item adds (they fail on the
code above):

1. Editing a response and checking it after each edit, against one held
   snapshot, keeps every earlier version's analysis: returning to an earlier
   version finds its analysis again instead of computing it.
2. Two different response engines whose `combinedChecksum` values are equal
   share one analysis. The second one's `checkLink` threw
   `Premise "z.p2" is not a link.` in the reproduction, because the analysis
   it was handed belonged to the other response.

## Goals

- An analysis is found only by the engine that asked for it.
- At most one analysis is held per asking engine and target snapshot object:
  the one for the engine's latest checked version.
- Repeated checks of an unchanged response against one snapshot still reuse
  one analysis (a reader's view calls `checkLink` once per link).
- Neither an engine nor a snapshot is kept alive by the cache.

## Non-goals

- Changing what the analysis computes or any answer `checkLink` /
  `checkResponseCoherent` returns for a response that does not collide.
- The checksum algorithm, or its use anywhere else.
- Detecting a caller mutating a snapshot object after passing it, or a claim
  library whose claim types change between two checks of an unchanged
  response. The current cache already assumes neither; this item keeps that
  assumption and does not widen it.
- The other module-level caches. Sweep (repository-wide, `grep` for
  module-level `new Map` / `new WeakMap` and for lookups keyed by a
  checksum): `src/lib/core/response/fingerprint.ts:55` holds one index per
  snapshot object, keyed only by that object, so it is bounded and has no
  identity question; `src/lib/pipelines/stage-primitives.ts:93` is keyed by a
  stage-context object and unrelated. No other lookup uses a checksum as an
  identity key.

## Design

- `TResponseCheckInput` (internal; `check.ts` is not exported from the
  package) gains a field naming the engine that asks, an object used only for
  its identity.
- The cache becomes `WeakMap<asker, WeakMap<snapshot, { responseKey,
  analysis }>>`. `analysisFor` returns the held analysis only when the asker,
  the snapshot object and `responseKey` all match; otherwise it computes and
  **replaces** the entry for that asker and snapshot. Both levels are weak, so
  dropping either the engine or the snapshot releases the analysis.
- `ArgumentEngine` gains a private revision number, incremented in
  `markDirty()` (`argument-engine.ts:2640`), which every engine mutation path
  reaches: `finalizeChanges` (`:436`), the premise `onMutate` callback
  (`:393`), and the other direct callers.
- `asResponseCheckInput` passes `this` as the asker and sets `responseKey` to
  the revision number and `combinedChecksum` together, so a held analysis is
  reused only when both are unchanged.

**Decided without the requester (see the implement round's Autonomous
decisions):** within one engine the key is the revision number *and* the
checksum, not either alone. The checksum alone leaves a crafted collision
between two consecutive versions of one response. The revision number alone
misses `PremiseEngine.loadExpressions` (`premise-engine.ts:1561-1581`), which
is public, reachable through `getPremise()`, and marks only the premise dirty
without notifying the argument; the checksum catches that change, because
`getArgument()` recomputes it on every call (`argument-engine.ts:778`). A
stale analysis now needs both a mutation that skips `markDirty()` and a
checksum collision at once.

## Acceptance criteria

1. `test/core/response-check-cache.test.ts` "keeps only the latest version of
   an edited response against one snapshot": a response checked, then five
   times edited (premise added), checked, edit undone (checksum asserted back
   to the original), checked, computes exactly 11 analyses (counted as calls
   to `buildCombinedSet`). Fails before the fix with 6.
2. Same file, "gives each response its own analysis when their checksums
   collide": with the second response's `getArgument().combinedChecksum`
   forced equal to the first's and both checked against one fresh snapshot
   object, the second response's `checkLink` equals its answer from an
   unforced check (`follows`) and its `checkResponseCoherent` is
   `{ status: "checked", coherent: true }`. Fails before the fix with
   `Premise "z.p2" is not a link.`
3. Same file, "is reused while the response is unchanged": two `checkLink`
   calls and one `checkResponseCoherent` on an unchanged response and one
   snapshot compute exactly one analysis (passes before and after).
4. All existing tests pass unchanged; `pnpm run check` passes, including the
   API-surface check with no change to `docs/api-surface.txt`.

## Risks

- **Two snapshot objects alternated by one engine** are held side by side
  (one entry each) and do not evict each other; a caller that makes a fresh
  snapshot per check still accumulates one entry per live snapshot object,
  released when the snapshot is collected. This is the same lifetime the
  current outer map already has.
- **Test instrumentation**: criterion 1 counts analyses through a module mock
  of `buildCombinedSet`; if the analysis ever stops calling it once per
  analysis, the test must change with it.
