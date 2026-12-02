# Implement round 2

This round answers the rejection in `review/round-1.md` (verdict `rejected`, judges 1). That review found every numbered criterion met. It rejected the change because the OpenAI provider's function-tool loop lost the usage of rounds already billed when a later round failed in transport. It asked for five things, answered below in its order.

## What was done

Commits on `fix/contested-claims-and-token-usage` for this round:

- `9580790b` Check a returned response's token usage before adding it to the stage total (review item 5)
- `9662184f` Carry earlier tool rounds' token usage on an error from a later round (review items 1-3)
- `48f2da82` Document token usage on later-round errors and the cancellation limit (review item 4, Documentation Sync)

1. **Errors from round 2 onward carry the earlier rounds' usage** (review item 1).
   - In `src/extensions/openai/provider.ts`, the call to `fetchResponseEnvelope` inside the round loop is now wrapped in a `try`.
   - When it throws in round 2 or later, a new module-private `addEarlierRoundsUsage(err, lastUsage)` puts the usage of the billed rounds on the error, then rethrows it. If the error already carries usage, the two are added with `mergeUsage`. In round 1 nothing has been billed, so the error is left alone, as before.
   - The function changes only this provider's own error classes. Each such error was built for this one throw, so it is changed in place rather than rebuilt. That keeps its class, `status`, stack, and `ResponseNotFoundError`'s `responseId`. A failure inside the caller's own `fetch` cannot reach it as one of these classes, because `fetchResponseEnvelope` wraps every non-abort fetch failure in a new `TransientLlmError`.
   - Two classes can come out of that call but had no `tokenUsage`: `RateLimitLlmError` and `QuotaExhaustedLlmError`, from a 429 in a later round. They now take the same optional `tokenUsage` constructor argument and property as the other four, declared with `declare` and set only when given. This adds 16 lines to `docs/api-surface.txt`, all of them those two classes' `tokenUsage`.
   - The chat-completions provider needs no change: it refuses function tools and so makes one request per call.

2. **An abort in a later round** (review item 2). The decision is a known limit, documented and pinned by a test. An abort error is passed on unchanged and carries none of the earlier rounds' usage. It is not the provider's error to change. `fetch` rejects with the signal's reason, and the caller may share that one object across calls, so writing usage onto it could make a later stage count the same tokens again.

3. **Tests** in the `usage on errors after a response` block of `test/extensions/openai/provider.test.ts` (review item 3).
   - The test helper `rejectionOf` now accepts an `Error` as well as a `Response` for each fetch, and rejects the fetch with it.
   - Every new test runs a billed tool round (usage 13/6) and then a second round that fails. The expected usage is 13/6 on:
     - a 500, giving `TransientLlmError` with `status: 500`. This is the case the review reproduced.
     - a 429, giving `RateLimitLlmError`.
     - a 401, giving `NonRetryableLlmError` with `status: 401`.
     - a rejected fetch (`TypeError("fetch failed")`), giving `TransientLlmError`.
     - a streamed second round that ends with no terminal event, giving `TransientLlmError`. This test runs with `stream: true` and checks that the mock was called twice.
   - A sixth test pins the abort decision: the rejection is the very same `DOMException` object, and it has no `tokenUsage` key.
   - **Each test failed before the fix.** Run before the provider change, the five usage tests failed (`Tests 4 failed | 2 passed` before the streaming test existed). Every failure was only the missing `tokenUsage`: the error class matched in each case.
   - **The checks are tight in both directions:**
     - With the new call disabled (`void addEarlierRoundsUsage`), all five fail (`5 failed | 2 passed`).
     - With the `round > 0` guard removed, the existing "attaches nothing to an error raised before any response" test fails.
     - Both edits were restored from a copy.
   - **Every provider test hands its mock to the provider under the option name the provider reads.**
     - Both providers read `options.fetch`, falling back to `globalThis.fetch` (`provider.ts` and `chat-completions/provider.ts`).
     - Every non-live `create…Provider(` call in the test tree passes `fetch:`. That covers the OpenAI and chat-completions provider tests, `launch-complete-contract.test.ts` and `test/pipelines/debug-log.test.ts`.
     - No test passes `fetchImpl:`.
     - Only the opt-in live suites, skipped unless `RUN_LIVE_LLM_TESTS=1`, reach the real network.

4. **Documentation corrected** (review item 4).
   - **Release notes.** The entry now:
     - names the later-round case;
     - lists every OpenAI error class;
     - says the property is absent "when nothing was billed before the error" in place of "when no response arrived";
     - states the cancellation limit.
   - **API reference, OpenAI error classes.** The paragraph covers every class, the later-round failures, and "every billed round". It names the abort as the one exception.
   - **API reference, "Usage on a thrown error".** It now says that one call's several billed requests are summed, and that a malformed usage on a returned response is ignored too.
   - **Other files:**
     - `TLlmProvider`'s JSDoc (`src/lib/llm/types.ts`) says the same as the "Usage on a thrown error" section.
     - `skills/proposit-core/docs/pipelines.md` names the later tool round and the cancelled call.
     - The header comment in `src/extensions/openai/errors.ts` now covers every class and the later-round case.
     - The developer changelog records both changes.

5. **The response path is checked like the error path** (review item 5).
   - In `src/lib/pipelines/llm-stage-helpers.ts`, `usageCarriedBy` now calls a new `wellFormedUsage(value)`, which returns the value when `Value.Check(LlmTokenUsageSchema, …)` accepts it and `undefined` otherwise.
   - The response path calls it too: `runLlmStageAttempt` adds `response.tokenUsage` to the stage only when it is well formed.
   - The `stage:llm-call` event still carries the response's usage as given, as it did before this item.
   - **Two new tests** in the `llmStage token usage across attempts` block of `test/pipelines/pipelines.test.ts`. Each uses a hand-written provider that returns `tokenUsage` cast past the type.
     - "ignores a missing or malformed usage on a returned response": three attempts, with usage absent, then `{ input: "x" }`, then well formed. The stage completes with exactly the third attempt's usage.
     - "reports no usage when no response carried a well-formed one": `stage:end` has no `tokenUsage` key.
   - **The first test fails without the check.** With the check replaced by the raw value, it failed (`1 failed | 1 passed`).
   - **The second test does not depend on this round's check.** It passed in that run because the existing `!== undefined` guard already skips an absent value. Its job is to pin the absent-key outcome. Against the first round's code, which added the value unguarded, it would have failed: `{...undefined}` stores `{}`.

## Documentation Sync

The triggers that fire are the ones from round 1. All of these are already updated, as step 4 describes:

- **Public-API:** the 16 new API-surface lines on two exported classes. Covered by the API reference and the skill's pipeline docs.
- **Any-Code-Change:** covered by the developer changelog.
- **Release notes:** the corrected entry.

The version is not bumped.

## Test result (run just now, on the tree committed as `48f2da82`)

- `pnpm run check` exited 0. It runs typecheck, lint, test and build, including the export-documentation and API-surface checks. Result: `Test Files 152 passed | 5 skipped (157)`, `Tests 3418 passed | 15 skipped (3433)`.
- The first run failed only at `check-api-surface.mjs`. It listed exactly the 16 new `RateLimitLlmError` / `QuotaExhaustedLlmError` `tokenUsage` lines, which is an intended change. `pnpm run api-surface:update` recorded them, and the second run passed.
- `bash scripts/smoke-test.sh` exited 0: `All CLI features exercised successfully.`

## What the plan or spec got wrong

- **The spec stopped too early.** It listed the throw sites that reject a response which had arrived, and the plan attached usage at each of them. Neither considered a multi-round call in which a later request fails before any response arrives. The spec's own goal, that usage counts whenever the provider was billed, covers that case, so the gap was in how the sites were listed, not in the goal.
- **The rate-limit classes were left out.** The spec and plan said `RateLimitLlmError` and `QuotaExhaustedLlmError` "never follow a billed response". That is true of a single request, but not of a second tool round.
- **Round 1 made the response path less tolerant.** Before this item, the success path stored the response's usage as given, so a missing value only left usage absent. Round 1 changed storing into adding, which turned a missing or malformed value into `NaN` or a thrown `TypeError`. The plan did not ask for the response's usage to be checked; it should have, once "add" replaced "store".

## Records changed

The capabilities and taxonomy records are unchanged. This item's `capabilities.yaml` is empty, as it was in round 1.
