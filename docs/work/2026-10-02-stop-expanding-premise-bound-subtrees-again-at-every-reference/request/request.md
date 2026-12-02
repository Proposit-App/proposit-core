# Stop expanding premise-bound subtrees again at every reference

Found by the combined 6.0.0 review (carrying), and confirmed by running a probe.

## Problem

`createTargetExpander` (`src/lib/core/response/combined-premise-set.ts`, around lines 246-247) remembers only expansions made at the top level. A premise reached through a premise-bound variable inside another expansion is rebuilt every time it is reached.

For a chain of premises where each `q_i` is `q_{i-1} ∧ q_{i-1}`, over only 3 columns, one affirm link took:

| Depth | Time |
|---|---|
| 10 | 3 ms |
| 14 | 24 ms |
| 16 | 71 ms |
| 18 | 264 ms |

The time roughly doubles with each level. The column ceiling counts columns, not formula size, so nothing caps this.

This is shared with `checkLink` and `checkResponseCoherent` through `buildCombinedSet`, so it predates carrying, and the shape is contrived.

## Proposed direction

Remember each bound premise's expansion by premise id at every depth. Keep the cycle check separate from that cache, so a cached entry is never mistaken for a premise still being expanded.

## Tests

A test of depth 18 or more that finishes within a fixed bound, and a cycle test that still throws.

## Added 2026-12-02

A backlog audit at v6.0.3 confirmed the slowdown and found the request names
only one of three places where the work doubles per level, so caching the
expansion alone would not meet the depth-18 criterion. The request now covers
all three; spec decides how:

1. **Expansion.** `createTargetExpander` in
   `src/lib/core/response/combined-premise-set.ts` saves a result only when no
   premise is in progress, so every bound-premise expansion is rebuilt each time
   it is reached, and the cache is keyed by expression id rather than premise
   id. `expandResponse`, which expands the response's own premises, has no
   cache at all and grows the same way. Both feed `checkLink`,
   `checkResponseCoherent` and carrying through `buildCombinedSet`. Expansion
   should be shared per premise at every depth in both, with the cycle check
   kept separate from the cache.
2. **Flattening.** The `CombinedPremise` constructor flattens the expanded tree
   into one expression per path, which for `q_i = q_{i-1} ∧ q_{i-1}` at depth
   18 is about 2^18 expressions whatever the cache does; `getChildExpressions`
   then filters that whole list on every call. Each distinct shared node should
   be flattened once.
3. **Evaluation.** `evaluateCombinedNode` recurses without remembering results,
   about 2^depth work per row of the satisfiability search. A node's value
   should be remembered within one row.

The acceptance test should say which of these the time limit measures (the
whole `checkLink` or `checkResponseCoherent` call is the natural choice). The
maintainer decided on 2026-12-02 to keep the item rather than treat the shape
as a known limit.
