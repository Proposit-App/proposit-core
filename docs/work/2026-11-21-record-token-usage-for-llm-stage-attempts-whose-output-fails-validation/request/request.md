## Problem

When an `llmStage` attempt's model output fails schema validation (or a `checkOutput` check), the stage records no token usage for that attempt. The provider really spent those tokens, but the usage on the stage's `stage:end` record, and so in the pipeline's aggregated `tokenUsage` and `runSingleStage`'s `tokenUsage`, leaves them out. A consumer that bills or budgets from recorded usage never charges for those attempts. Retries make it worse: every rejected attempt before the one that succeeds is lost, and a stage that fails validation on every attempt records nothing at all.

## Root cause

In `src/lib/pipelines/llm-stage-helpers.ts`, the attempt function calls `stashTokenUsage(ctx, cfg.id, response.tokenUsage)` only on the success branch. The validation-failure branch returns `retry` or `exhausted` without stashing. Also, `stashTokenUsage` (`src/lib/pipelines/stage-primitives.ts`) uses `bucket.set`, so even on success it keeps only the last attempt's usage and replaces anything an earlier attempt might have written. The per-attempt `stage:llm-call` event does carry each attempt's `tokenUsage`, so usage can be rebuilt from the events today, but the stage and pipeline totals are wrong.

The launch/complete path (`validateLlmOutcome`) should be checked for the same gap.

## Proposed fix

- Record the provider-reported usage for every attempt that returned a response, whatever its outcome, by adding into the stage's usage rather than replacing it.
- Do this on both the in-process path and the launch/complete path.
- Consider marking each attempt's outcome (accepted or rejected by validation) alongside its usage, so a consumer can tell the two apart. The `stage:llm-call` event already has `validationError` per attempt; a per-attempt breakdown on the stage record would be additive.
- Attempts that threw before any response (transient or rate-limit errors) have no provider-reported usage and stay out.

## Consumer impact

Additive in shape. Recorded totals go up for any stage that retried after a validation failure, or that failed validation on every attempt. The release notes must say that totals now include rejected attempts.

## Secondary question: no usage from a local llama.cpp server

Core ships no llama.cpp-specific provider. A local llama.cpp server is normally reached through the chat-completions provider (`src/extensions/chat-completions/provider.ts`), which reads `usage.prompt_tokens` / `usage.completion_tokens` and falls back to `0` when the server omits `usage`. Check whether llama.cpp's server sends `usage` on the request shapes the provider uses, streaming especially, since a streaming response may need `stream_options: { include_usage: true }`. If it sends none, decide whether reporting zero is acceptable or whether "unknown" should be distinguished from zero. Lower priority than the main bug.

## Test cases

- A stage whose first attempt fails validation and whose retry succeeds records the sum of both attempts' usage.
- A stage that fails validation on every attempt still records the sum of all attempts' usage on its failed `stage:end` record and in the pipeline total.
- The same two cases through the launch/complete path.
- A stage that succeeds on the first attempt records exactly that attempt's usage, unchanged from today.

## Added 2026-12-02

A backlog audit at v6.0.3 confirmed the defect and corrected parts of the
request above:

- Stashing usage on the failure branch is not enough. `runOneStage` in
  `src/lib/pipelines/stage-runner.ts` reads the stash only on the completed
  path, and its retries-exhausted branch writes a failed record with no usage;
  `executeStage` in `src/lib/pipelines/single-stage.ts` (the function the
  request calls `runSingleStage`, which does not exist) returns usage only on
  success. A failed stage's `stage:end`, its record, the pipeline total and
  `executeStage`'s failed result must all carry what the rejected attempts
  spent.
- The launch/complete path (`completeStage`) already records each attempt's
  usage whatever the validation result, and each call is one attempt, so it
  needs no change; a test pinning that is enough.
- Both providers throw `SchemaValidationLlmError` after a response arrived
  (malformed or empty structured output) and attach no usage to it, so those
  rejected attempts would still go unrecorded. They are in scope: a response
  the provider was billed for is spent usage.
- The secondary question's premise is wrong: the chat-completions provider
  does not stream, so `stream_options.include_usage` does not apply. Whether a
  missing `usage` should be reported as zero or as unknown is a separate
  provider question and is out of scope here.
- Priority is low, as the comment of 2026-11-21 says.
