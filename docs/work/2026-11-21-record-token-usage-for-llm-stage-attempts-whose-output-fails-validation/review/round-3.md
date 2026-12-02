---
verdict: accepted
judges: 3
---

# Review round 3

Reviewed by a separate read-only reviewer agent that did not write the code, in
a frozen checkout at `54be2a9b` (round-3 commits `a252e580`, `1f78bdb2`,
`e76f70e4`). The dispatching session wrote this round from that report. The
reviewer was asked to split findings into "belongs to this change" and "needs
a separate change" and to end DONE or NOT DONE; it ended DONE.

## Checks run

- `pnpm run typecheck`, `pnpm run lint`: exit 0.
- `pnpm run test`: 152 files passed, 5 skipped; 3421 tests passed, 15 skipped.
- `pnpm run build`, including the API-surface check: exit 0.
- A probe against the build, with its fetch stand-in passed as `fetch` (all 36
  requests went to the stand-in), covered the cases below.

## Review round 2's requests

1. Met. Each round wraps `onTextDelta` and records what it throws; that error,
   and anything from round 0, is rethrown untouched. `withEarlierRoundsUsage`
   returns a new error of exactly the same class and never writes to the one it
   was given; the `mergeUsage` branch is gone. A callback error is never
   swallowed or wrapped by `readSseEnvelope`, so it cannot be mistaken for a
   transport error. The probe: one shared provider-class error thrown from the
   callback across three calls came back as the same object with no
   `tokenUsage`; a callback failing on a later chunk, thrown strings and
   `undefined` all came back as thrown; a caller's own error from `fetch` is
   wrapped in a new error and left untouched. The copy keeps constructor,
   `name`, `message`, `status`, `retryReason` and stack for 500, 429, 429
   quota, 401 and 422; the classes have no `cause` or other own properties to
   lose; subclasses such as `ResponseNotFoundError` are returned unchanged.
2. Met. The comments say what the code guarantees.
3. Met. Tests pin a shared and a frozen callback error coming back as
   themselves, and a function-tool handler's error passing through.
4. Met. The API reference, release notes, skill pipelines doc and changelog
   name all three caller-originated errors (an abort, a handler's error, a
   callback's error) as carrying no earlier usage.
5. Met. `addStashedTokenUsage` stores only `input`, `output` and a defined
   `reasoning`; a test with `reasoning: undefined` and an extra field gets
   exactly `["input","output"]` on `stage:end`.

## Acceptance criteria

1-13: met. Round 3 changed only the later-round error path in
`src/extensions/openai/provider.ts` and the first-store branch of
`addStashedTokenUsage`; every test rounds 1 and 2 relied on still passes. The
API surface is unchanged by round 3 and differs from `63fa0aeb` only by the
`tokenUsage` lines on provider error classes (plus the contested-claims
item's `contestedClaimIds` line on the same branch).

## Capabilities

`capabilities.yaml` declares nothing, as before.

## Findings

Belongs to this change: none.

Needs a separate change, or notes:

- `stage:llm-call`'s `tokenUsage` passes the provider's usage object on as
  given, so an extra field or a `reasoning: undefined` key can reach that
  event. This predates the item.
- A caller-originated error in a later round counts none of the earlier
  rounds' usage: a documented known limit, consistent with the rule against
  changing a caller's error object.
- `withEarlierRoundsUsage` returns unchanged any error that already carries
  usage; no error the per-round fetch builds carries usage, so no way to reach
  that case was found.
