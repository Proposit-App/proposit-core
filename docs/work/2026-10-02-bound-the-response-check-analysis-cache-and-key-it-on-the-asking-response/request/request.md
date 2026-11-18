# Bound the response check-analysis cache and key it on the asking response

Found by the combined 6.0.0 review (response arguments). Rewritten into the
request stage's five sections with no requester available to ask; every
statement marked **(assumption)** is inference from the original text and the
code, not something the requester confirmed. The original findings are kept
verbatim under "Original findings".

## What and why

`checkLink` and `checkResponseCoherent` on a response argument both rest on one
shared analysis of the response against the snapshot of the argument it
answers. That analysis is expensive (several satisfiability searches), so the
library keeps it in a cache and reuses it until the response changes.

The cache has two defects:

1. **It never shrinks.** Each version of a response that is checked against a
   given snapshot object adds an entry, and nothing removes one while that
   snapshot object is alive. An application that holds one snapshot of the
   argument being answered while an author edits a response accumulates one
   analysis per edit.
2. **It does not know which response asked.** Entries are found by the
   snapshot object and then by the response's 32-bit `combinedChecksum`. Two
   different responses whose checksums happen to be equal would be handed the
   same analysis, so the second would get the first one's answers: wrong
   statuses, or an error saying a premise of its own is not a link. The
   checksum is not designed to resist collisions and the engine accepts ids the
   caller chooses, so such a pair can be built deliberately.

The change is to make the cache keep a bounded number of analyses and to make
an analysis belong to the response that asked for it.

## Product changes

None. `checkLink` and `checkResponseCoherent` keep their signatures and their
answers for every response that does not collide with another; a response that
did collide now gets its own, correct answers instead of another response's.
Memory held by an application that edits a response while holding one
snapshot stops growing with each edit. **(assumption)** No consumer depends on
an old analysis being reused after the response has moved on to a newer
version.

## Out of scope

- The reliability of `combinedChecksum` itself, or replacing the checksum
  algorithm anywhere else in the library.
- What the analysis computes, and the answers `checkLink` and
  `checkResponseCoherent` give.
- Other caches in the engine (checksum caches, the reactive snapshot).
- A snapshot object that a caller mutates after passing it in, and a claim
  library whose claim types change between checks: the existing cache already
  assumes neither happens, and this request does not ask to change that.
  **(assumption)**

## Constraints

- `@proposit/proposit-core` is a published library: no public method or type
  may change in a way that breaks consumers. **(assumption)** The cache and the
  input type it reads are internal (`src/lib/core/response/check.ts` is not
  exported), so they may change freely.
- An analysis must still be reused across repeated `checkLink` calls on one
  unchanged response against one snapshot, since a reader's view checks every
  link in turn; losing that reuse would multiply the cost of a response view.
  **(assumption)**
- The cache must not keep an engine or a snapshot alive once the caller has
  let go of it.
- This is a bug fix: both tests the original findings name are required, and
  each must fail against the current code before the fix.

## References

- `src/lib/core/response/check.ts`, `analysisCache` and `analysisFor`: the
  cache itself and the only place entries are added.
- `src/lib/core/argument-engine.ts`, `asResponseCheckInput`: where the cache
  key (`responseKey: argument.combinedChecksum`) is chosen, and the one
  caller of the check functions.
- `test/core/response-check.test.ts` and `test/core/response-fixtures.ts`: the
  existing tests and builders for response checks.
- Reference material: asked; none provided (no requester available).

## Original findings

### Problem

`src/lib/core/response/check.ts` (around lines 58-61 and 219-227) and `argument-engine.ts` (around 3093) cache the analysis behind `checkLink` and `checkResponseCoherent`. The cache is keyed by the target snapshot object, then by the response's `combinedChecksum`.

1. **It never shrinks.** Entries are never removed. While an app holds one target snapshot and an author keeps editing the response, every edit adds an entry. That is confirmed by reading the code.
2. **It does not key on which engine asked.** It is suspected, not shown, that two different responses checked against the same snapshot object share a key whenever their 32-bit FNV checksums collide. FNV is not collision-resistant, and the engine accepts caller-chosen ids, so a collision can be crafted. The second response would then get the first one's analysis: wrong statuses, or a "Premise is not a link" error.

### Proposed direction

Key on the engine instance (a WeakMap from engine to checksum and analysis), and keep only the latest analysis per engine and snapshot, or bound the per-snapshot map.

### Tests

- A response edited many times against one snapshot holds one cache entry.
- Two responses with colliding checksums get their own analyses. Build the collision with chosen ids, or inject the checksum.
