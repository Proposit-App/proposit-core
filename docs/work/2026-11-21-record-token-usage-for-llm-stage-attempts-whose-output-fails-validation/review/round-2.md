---
verdict: rejected
judges: 2
---

# Review round 2

Reviewed by a separate read-only reviewer agent that did not write the code, in
a frozen checkout at `57d95aac` (round-2 commits `9580790b`, `9662184f`,
`48f2da82`). The dispatching session wrote this round from that report.

## Checks run

- `pnpm run typecheck`, `pnpm run lint`: exit 0.
- `pnpm run test`: 152 files passed, 5 skipped; 3418 tests passed, 15 skipped.
- `pnpm run build`, including the API-surface check: exit 0.
- No test passes a fetch stand-in under any name but `fetch`.

## Review round 1's requests

1. Met for every error the provider builds itself: a later round's transport,
   HTTP, body and stream failures now carry the earlier rounds' usage, and the
   `round > 0` guard is right. Defective for caller-owned errors (below).
2. Met: an abort in a later round is a documented known limit, pinned by a
   test.
3. Met: tests for a later-round 500, 429, 401, rejected fetch and early stream
   end.
4. Mostly met; one sentence is still wrong (below).
5. Met: the response path checks usage with the same schema check; a probe
   shows no valid usage is dropped (with or without `reasoning`, `reasoning: 0`,
   extra fields) and `NaN` or a string is ignored without failing the stage.

## Acceptance criteria

1-13 remain met. The 16 new API-surface lines for `RateLimitLlmError` and
`QuotaExhaustedLlmError` are justified (a 429 in a later round must be able to
carry usage) and documented.

## Why rejected

**`addEarlierRoundsUsage` writes onto error objects the provider did not
create.** Its comment says each matching error "was built for this one throw,
so nothing else holds it", but the per-round try also covers the
`onTextDelta` callback: `readSseEnvelope` rethrows whatever that callback
throws, unchanged, and through `llmStage` the callback is the consumer's event
listener. A listener that throws one of the exported provider classes during
round 2 or later gets the earlier rounds' usage written onto its own object.
Reproduced against the build with one shared `NonRetryableLlmError` thrown
from `onTextDelta`: its `tokenUsage` grows 13/6, then 26/12, then 39/18 over
three calls, so every later stage counts earlier calls again; a frozen caller
error is replaced by a `TypeError`. The `mergeUsage` branch is reached only by
such caller-owned errors, since no error `fetchResponseEnvelope` builds carries
usage. This breaks the spec's own rule against changing a caller's error
object, the rule round 2 used for the abort.

## What implement must do

1. Make the usage attach only to errors the provider itself built: for example
   tell transport failures apart from callback failures in `readSseEnvelope`,
   or attach usage to a new error rather than the caught one. Then remove the
   `mergeUsage` branch, or keep it only for usage the provider itself put
   there.
2. Correct the comment above `addEarlierRoundsUsage`.
3. Add a test: an `onTextDelta` that throws a provider-class error in round 2
   gets back the same object, unchanged, and a repeated call does not grow its
   usage.
4. Correct the "An abort in a later round is the one exception" sentence in
   `docs/api-reference.md`, and any matching release-note sentence: errors
   that come from the caller in a later round (an abort, a function-tool
   handler's error, a stream callback's error) carry none of the earlier
   rounds' usage.
5. While in `addStashedTokenUsage` (`src/lib/pipelines/stage-primitives.ts`):
   it copies the first usage with a spread, so a usage carrying
   `reasoning: undefined` (which passes the schema check) puts a key holding
   `undefined` on `stage:end.tokenUsage`, and extra fields reach `stage:end`
   too. Copy only `input`, `output`, and `reasoning` when it is defined, with
   a test. This predates the item, but the item rewrote that function and the
   repository forbids keys holding `undefined`.
