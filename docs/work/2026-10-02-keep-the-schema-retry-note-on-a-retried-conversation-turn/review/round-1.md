---
verdict: accepted
judges: 1
---

# Review round 1

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report. The reviewer left `git status` clean at HEAD `1136cae5` before and after.

## Checks run

- `pnpm run check` exited 0: "Test Files 148 passed | 5 skipped (153)", "Tests 3335 passed | 15 skipped (3350)". Typecheck, lint, build, typedoc and the API-surface check all passed.
- `git diff --stat 59019808 -- docs/api-surface.txt` is empty, so the public surface is unchanged.
- Fail-before: the reviewer extracted commit `50fbc821` (the old `turn.ts` plus the new tests) and ran `vitest run test/conversation/conversation.test.ts -t "turns and the chain"`. Result: "Tests 4 failed | 3 passed". The four retry tests fail on the old code. The hand-written-stage test passes on both.

## Acceptance criteria

1. **A retry sends the caller's message plus the note: met.** The test asserts that the first call's `userMessage` is exactly the caller's message and the second matches the full note. It fails before the fix and passes after.
2. **The request and call events show the message actually sent: met.** The test compares `prompts.user` on `stage:llm-request` and `stage:llm-call` with what the provider received, for each attempt. It fails before and passes after.
3. **Retry settings and the output check carry over, with one note per retry: met.** The test uses `maxAttempts` 3, `maxAppendedErrorBytes` 40 and a `checkOutput` that fails once. It expects a truncated note on the second attempt and exactly one note on the third, with no stacking.
4. **Turns run at the same time on a shared stage each keep their own note: met.**
5. **A hand-written stage still has its message replaced: met.** This test passes both before and after.
6. **The existing conversation tests pass unchanged: met.**
7. **The API surface is unchanged: met.**
8. **`pnpm run check` passes: met.**

## Specific challenges

- **Is every config field carried over?** Yes. `withCallerMessage` (`src/lib/conversation/turn.ts:125-140`) spreads all of `TLlmStageConfig` (`llm-stage-helpers.ts:131-154`). It overrides only `buildPrompt`, keeping the original system prompt, and sets `retry` from `retryPolicy`. `llmStage`'s merge at `llm-stage-helpers.ts:714-718` then reproduces the original policy exactly. `dependsOn` comes from the stage itself. No field is dropped.
- **Does anything else rely on the message being replaced?** No. Hand-written stages keep the replacement. `previousResponseId` threading and response-id capture still run on every call. The builder extension's own `llmStage` stages take the new path, which is correct.
- **Planning language and repository names:** none found in the added lines or in either `upcoming.md` entry.
- **capabilities.yaml:** every list is empty. That fits a behaviour fix.

## Noted, not defects of this change

- A stage copied by spreading an `llmStage` result loses its hidden config and falls back to the old behaviour. The spec and the code comment both disclose this, and nothing in the repository copies a stage that way.
- The caller's message is now read once when the turn starts, rather than on every call. This only matters to a caller that changes the input object while the turn is running, which is negligible.
