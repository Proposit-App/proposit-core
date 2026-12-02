---
verdict: accepted
judges: 3
---

# QA round 1

This round runs the QA plan in the comment of 2026-12-02T20:20:11Z (`20261202T202011Z`), which is the only QA plan on the item. It judges implement round 3, the round review accepted.

## How the scenarios were run

The plan's environment is mocked providers and a mocked network, with no accounts, API keys or live model calls.

**The script.** I ran every scenario as a consumer would, with a plain Node script: `scratchpad/qa-tokens/run.mjs`, outside the repository.

- It imports the built package entry points: `dist/index.js`, `dist/extensions/openai/index.js` and `dist/extensions/chat-completions/index.js`.
- It uses only public exports: `llmStage`, `optional`, `executePipeline`, `executeStage`, `completeStage`, `createConversation` and the two provider factories. It uses none of the test helpers.

**No real network.** Each provider is given its stand-in server under the option name the providers read, `fetch`. The script also replaces `globalThis.fetch` with a function that throws "real network forbidden", so a stand-in that failed to take effect would show up as an error. None did, and both runs exited 0.

**Two builds.**

- **"New":** this branch's `dist`, built by `pnpm run check` at `e76f70e4`. `git diff --stat e76f70e4 HEAD -- src` is empty, so it is the code at `HEAD`.
- **"Old":** commit `839c4cbc`, before any of this item's code. I built it in a scratch copy (`git archive`, then peggy and `tsc -p tsconfig.build.json`) and deleted the copy afterwards.

**The unit suite**, which is the environment the plan names, was run too: `pnpm run test` gives `Test Files 152 passed | 5 skipped (157)` and `Tests 3421 passed | 15 skipped (3436)`.

The token counts are as follows. The scripted test provider answers 10/1, then 20/2. Every mocked OpenAI or chat-completions response bills 13/6, except in scenario F.

## Product change 1: totals include rejected attempts

**A — first answer rejected, second accepted: passed.**

- **New:** `stage:end` is `completed`, its `tokenUsage` is 30/3, and the pipeline total is 30/3.
- **Old:** 20/2 for both.

**B — every answer rejected: passed.**

- **New:** the stage ends `failed`. `stage:end` shows 30/3, the pipeline total is 30/3, and `executeStage` returns `outcome: "failed"` with `tokenUsage` 30/3.
- **Old:** no usage on `stage:end`, no pipeline total, and no usage from `executeStage`. This is the "previously nothing" the plan describes.

**C — a conversation turn whose stage fails every attempt: passed.**

- **New:** `output` is `null`, the turn's `tokenUsage` is 30/3, and the conversation's `tokenUsage` is 30/3.
- **Old:** 0/0 for both.

**D — cancelled while waiting to retry after a rejected answer: passed.** The script aborts on `stage:retry`, with a 200 ms backoff.

- **New:** `stage:end` is `skipped`, with `tokenUsage` 10/1.
- **Old:** `skipped`, with no usage.

## Product change 2: providers report the tokens of a rejected response

**E — errors after a billed response: passed.** Each case sends a mocked server response, and the thrown error is compared between the builds.

- **New usage.**
  - The OpenAI provider's thrown error carries `tokenUsage` 13/6 for:
    - malformed answer JSON (`SchemaValidationLlmError`, transient);
    - no answer text (`TransientLlmError`, transient);
    - a response cut off at the output-token limit (`TransientLlmError`, transient);
    - a content-filtered response (`NonRetryableLlmError`, no tag);
    - a `failed` envelope (`NonRetryableLlmError`);
    - bad tool-call arguments (`SchemaValidationLlmError`, transient);
    - an unknown tool (`NonRetryableLlmError`).
  - Too many tool rounds gives `ToolLoopExhaustedError` carrying 26/12, the sum of both rounds.
  - A further case found at review, a server error in the second tool round, gives `TransientLlmError` with `status: 500` carrying the first round's 13/6.
  - The chat-completions provider gives `SchemaValidationLlmError` (transient) carrying 13/6 for both empty content and malformed JSON.
- **Unchanged.** In every case the error's class, `retryReason`, `status` and number of requests made are identical between old and new. In the old build, every one of these errors had no `tokenUsage` key.

**F — chat-completions in a stage, malformed JSON (11/5) then valid (20/2): passed.**

- **New:** the stage `completed`, with `stage:end` and the pipeline total both 31/7.
- **Old:** 20/2.

## Should not change

- **First-time success reports exactly that attempt: passed.** It shows 10/1 on `stage:end` and in the total, with one `stage:llm-call` event and no retry. This is identical in both builds.
- **A failure before any response reports no tokens: passed.**
  - **Rate limit:** an OpenAI provider whose server answers 429 every time, with `rate_limit` retried.
  - **Network error:** a stand-in `fetch` that throws `TypeError("fetch failed")`.
  - **Result:** both stages end `failed`, with no `tokenUsage` on `stage:end` and no pipeline total. This is identical in both builds.
- **The background launch/complete path reports each completion's own tokens: passed.** `completeStage` with a rejected answer billed 7/3 gives `failed`, 7/3. An accepted answer billed 9/4 gives `completed`, 9/4. The result and `stage:end` agree in both builds.
- **Error classes, retry decisions and `stage:llm-call` events are as before: passed.** I compared the two runs field by field. The only differences are the token-usage fields listed above. Every stage status, every error class, `retryReason`, `status`, every request count, every `stage:llm-call` count and every `stage:retry` count is the same.

## Not tested, as the plan states

- **Live OpenAI or chat-completions servers.** The live suites need paid API keys and are off in CI.
- **Providers outside this library.** They must opt in by attaching `tokenUsage` to their errors. The pipeline side of that contract is exercised by unit tests with hand-written providers, but no outside provider was run.

Neither changes the verdict: every behaviour this item ships is reachable with mocked servers, and each was run.

## Verdict

Accepted. Every scenario, A to F, and every "should not change" check passed. Against the pre-change build, the only differences are the token totals and error usage that the request asked for.
