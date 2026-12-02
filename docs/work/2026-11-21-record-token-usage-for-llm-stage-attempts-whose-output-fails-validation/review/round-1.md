---
verdict: rejected
judges: 1
---

# Review round 1

Reviewed by a separate read-only reviewer agent that did not write the code, in
a frozen checkout at `32b9637d` (commits `f78138e4`, `6c5768c7`, `a484bf15`,
`39897975`, `cbfd761d`, `d5e2d053`). The dispatching session wrote this round
from that report.

## Checks run

- `pnpm run typecheck`, `pnpm run lint`: exit 0.
- `pnpm run test`: 152 files passed, 5 skipped; 3410 tests passed, 15 skipped.
- `pnpm run build`, including the export-documentation and API-surface checks:
  exit 0.

## Acceptance criteria

All thirteen numbered criteria are met: usage of a rejected attempt is added to
the successful one; a stage whose every attempt fails reports the total on
`stage:end`, its record, the pipeline total and `executeStage`; a `checkOutput`
rejection counts; usage carried on a provider error counts and a malformed one
is ignored; first-attempt success and no-response failures are unchanged; an
abort after a rejected attempt keeps its usage; a failed conversation turn
reports usage; `completeStage` is pinned unchanged; both providers attach usage
at every site the spec lists; the end-to-end chat-completions test gives 31/7;
the API surface adds only the `tokenUsage` lines (six classes, one by
inheritance).

The implementer's reported deviations were each confirmed: the replay test's
11/22 was the defect itself and 12/23 is right; the added test is what pins
recording a thrown error's usage before the abort check; the merged failure
branches in `runOneStage` had identical bodies; `ResponseNotFoundError` carries
no `tokenUsage` key unless given one. No double counting was found, the stash
is per stage context so nothing carries between runs, and no key holds
`undefined`.

## Why rejected

**The OpenAI provider still drops billed usage when a later round of a
function-tool loop fails in transport.** `respond` in
`src/extensions/openai/provider.ts` makes one request per round; when round 2
or later fails at the HTTP, network or stream level (a 5xx, 429 or 4xx status,
a network error, a failed stream read or a stream ending without a terminal
event, a background submit or poll failure), the thrown error carries no
`tokenUsage` although earlier rounds were already billed. Reproduced against
the build: round 1 returns a function call with usage 13/6, round 2 returns
HTTP 500, and the `TransientLlmError` has no `tokenUsage`; the stage retries and
round 1's tokens are never counted. This contradicts the spec's goal that both
providers attach usage to every error thrown after a response arrived, and the
release notes ("absent when no response arrived") and the API reference ("the
usage of every round of that call so far") added in this change describe
behaviour the code does not have here.

## What implement must do

1. Make errors thrown from round 2 onward carry the usage of the rounds already
   completed: the provider's own error classes get `tokenUsage` added (for
   example by catching around the per-round fetch once an earlier round
   reported usage and rebuilding the error with it).
2. Decide what happens to an abort (`AbortError`) from round 2 onward. It is
   not one of the provider's own classes; naming it as a known limit in the
   documentation is acceptable.
3. Add a test: round 2 fails with HTTP 500 after a billed round 1, and the
   error carries round 1's usage.
4. Correct the release-note and API-reference sentences so they match.
5. Also harden the response path: the usage on a returned response is trusted
   as is, while the error path checks it with `Value.Check`. A provider that
   returns no `tokenUsage` (plain JavaScript, or a value cast past the type)
   now stores `{}` and can produce `NaN` or a `TypeError` that fails the stage,
   where before it only gave absent usage. Give the response path the same
   check, with a test.
