# Spec: record token usage for LLM stage attempts whose output fails validation

## Capability changes

None. The project keeps no capabilities ledger, and this is a fix to what an existing capability (running LLM stages and reporting what they spent) records; `capabilities.yaml` is empty. No taxonomy term changes.

## Problem

Grounded in the code at the branch point (`63fa0aeb`). "Usage" below means the provider-reported token counts, `TLlmTokenUsage` (`{ input, output, reasoning? }`, `src/lib/llm/types.ts:121-126`).

**In-process path (`llmStage`, run by `executePipeline` and `executeStage`).**

- Each attempt is `runLlmStageAttempt` (`src/lib/pipelines/llm-stage-helpers.ts:487-688`). When `ctx.llm.respond` returns, the attempt checks the output (`:578`), emits `stage:llm-call` with that attempt's usage (`:589-602`), and then either returns `retry` / `exhausted` on a failed check (`:604-625`) or stashes the usage and returns `success` (`:631-632`). Usage is stashed only on success.
- The stash (`stashTokenUsage`, `src/lib/pipelines/stage-primitives.ts:98-109`) uses `bucket.set`, so it holds one value per stage and a later write replaces an earlier one.
- The stage runner reads the stash only on the completed path (`runOneStage`, `src/lib/pipelines/stage-runner.ts:215-225`). Every failed or skipped branch (`:196-214`, `:226-291`) writes a record and a `stage:end` with no usage. In particular the retries-exhausted branch (`LlmStageRetryExhaustedError`, `:252-266`) records nothing.
- `executePipeline` sums `record.tokenUsage` over every stage whatever its outcome (`src/lib/pipelines/scheduler.ts:413-429`), so it would count failed stages' usage if the records carried any; they carry none.
- `executeStage` copies usage into its result only when the outcome is `completed` (`src/lib/pipelines/single-stage.ts:245-257`). `executeTurn` and `createConversation` take their usage from that result (`src/lib/conversation/turn.ts:231`, `src/lib/conversation/conversation.ts:94-97`), so a failed turn reports zero.

Result: a stage that retried after a validation failure records only the successful attempt; a stage that failed validation on every attempt records nothing, on its `stage:end`, its record, the pipeline total, and `executeStage`'s result.

**Errors a provider throws after a response arrived.** When the provider itself rejects a response it was billed for, it throws instead of returning, and the thrown error carries no usage, so the attempt's catch branch (`llm-stage-helpers.ts:633-687`) has nothing to record even after the fix above.

- Chat-completions provider (`src/extensions/chat-completions/provider.ts`): computes `tokenUsage` from the response (`:182-185`), then throws `SchemaValidationLlmError` for empty content (`:188-202`) and for malformed JSON (`:204-221`) without it.
- OpenAI provider (`src/extensions/openai/provider.ts`): accumulates `lastUsage` over every round (`:267`), then throws without it on a `failed` envelope (`NonRetryableLlmError`, `:269-286`), an `incomplete` envelope (`NonRetryableLlmError` for `content_filter`, `TransientLlmError` otherwise, `:319-362`; a `max_output_tokens` stop is billed for every output token it produced), an unknown function tool (`:389-392`), malformed function-call arguments (`safeParseJson`, `:393`, which throws `SchemaValidationLlmError`, `src/extensions/openai/openai-parsing.ts:248-258`), no assistant text (`:417-430`), malformed JSON in the answer (`:432-447`), and running out of tool rounds (`ToolLoopExhaustedError`, `:462-465`).

**Launch/complete path.** `completeStage` (`single-stage.ts:455-552`) is one attempt per call and already puts `retrieved.tokenUsage` on its `stage:end` (`:521-535`) and its result (`:545-547`) whatever the validation outcome. It needs no change, only a test that pins it.

**Sweep.** Repository-wide for "usage the provider reported that a total leaves out":

- `grep -rn "stashTokenUsage\|readStashedTokenUsage" src` finds the one writer (`llm-stage-helpers.ts:631`) and one reader (`stage-runner.ts:215`); neither is exported from the package (`src/lib/pipelines/index.ts` re-exports neither).
- Every `throw` in both providers was read (`grep -n "throw" src/extensions/openai/*.ts src/extensions/chat-completions/*.ts`). The sites listed above are all the ones after a response body was parsed. The rest are before any response (request building, HTTP status errors, transport failures, abort) and carry no usage, except the retrieval paths in `openai-retrieval.ts`, which serve `retrieveResponse`, whose result already carries usage to `completeStage`.
- `subPipelineStage` (`src/lib/pipelines/stage-helpers.ts:69-115`) does not roll the nested pipeline's usage into the outer stage. That is not lost spend: the nested `stage:end` events, which carry it, are forwarded to the outer listener (`:79-81`). Whether the outer total should include it is a separate question with a double-counting trade-off, so it is out of scope.
- `createConversation`'s running total drops `reasoning` (`conversation.ts:94-97`). OpenAI counts reasoning tokens inside `output`, so no spend is lost; out of scope.

## Goals

1. Every `llmStage` attempt for which the provider reported usage adds that usage to the stage's total: attempts whose output fails the schema or `checkOutput`, attempts that succeed, and attempts where the provider threw an error that carries usage.
2. A stage's total is the sum of its attempts, not the last attempt's value.
3. The stage's `stage:end` event, its record, `executePipeline`'s `tokenUsage` total, and `executeStage`'s result carry that total whatever the stage's outcome (`completed`, `failed`, or `skipped` after it began running), whenever at least one attempt reported usage.
4. Both providers attach the usage they computed to every error they throw after a response arrived.
5. `completeStage`'s existing behaviour is pinned by tests.

## Non-goals

- The launch/complete path's code (`launchStage`, `completeStage`, `validateLlmOutcome`): already correct.
- A per-attempt usage breakdown on the stage record or `stage:end`. Each successful `respond` already emits `stage:llm-call` with that attempt's usage and its `validationError`; the request offered the breakdown as optional and it is not added.
- Emitting `stage:llm-call` for an attempt whose provider threw. The thrown-error branch emits none today (`docs/api-reference.md:2534`) and keeps emitting none.
- Distinguishing "usage unknown" from zero when a server omits `usage` (both providers fall back to `0`). The request moves this out of scope.
- Usage of a stage written by hand (a `TStage` that calls `ctx.llm.respond` itself, not through `llmStage`): there is no public way for such a stage to record usage today, and none is added.
- An error a caller's own function-tool handler throws inside the OpenAI provider (`provider.ts:394`). The call sits outside any `try`, so the caller's error reaches the stage exactly as it was thrown; attaching usage to it would mean altering the caller's own error object, so earlier rounds' usage is not recorded in that case.
- Sub-pipeline usage roll-up and the conversation total's `reasoning` field (see Sweep).

## Design

**The contract between a provider and the framework.** A provider error may carry a `tokenUsage` property holding a `TLlmTokenUsage`. This mirrors the existing `retryReason` tag, which the framework also reads by property rather than by class (`classifyError`, `llm-stage-helpers.ts:70-83`). The framework accepts it only when it passes `Value.Check(LlmTokenUsageSchema, value)`, so a malformed property is ignored rather than corrupting totals. The `TLlmProvider` doc comment (`src/lib/llm/types.ts:134-136`) states this: a provider that throws after the model produced a billed response should attach that response's usage as `tokenUsage` on the error.

**Accumulate, never replace.** The internal stash becomes additive: a write adds `input` and `output` to what the stage already has, and adds `reasoning` when either side has it (the same rule `executePipeline` uses to aggregate, `scheduler.ts:419-428`, and the OpenAI provider's `mergeUsage`, `openai-parsing.ts:276-288`). The function keeps its package-internal status; whether it is renamed is a plan decision.

**Where an attempt records usage** (`runLlmStageAttempt`):

- Immediately after `ctx.llm.respond` resolves, before the output is checked, so a success, a schema failure and a `checkOutput` failure all record it. The success-only stash at `:631` goes away.
- At the top of the catch branch, before abort handling and classification, when the caught error carries a valid `tokenUsage`. This covers every provider error above, whatever its retry classification, and a provider error caught while the stage is being aborted.

**Where the runner reads it** (`runOneStage`): every branch reached after `stage.run(ctx)` was called reads the stash and, when it holds a value, puts it on the record and on `stage:end`: completed, the runner-level output-schema failure, `PipelineConfigurationError`, `StageAbortedError`, `LlmStageRetryExhaustedError`, `SubPipelineFailedError`, and any other error. The branch that skips a stage before it starts (already aborted, `:181-193`) is unchanged: nothing ran. Only `llmStage` writes the stash, so non-LLM stages keep recording no usage.

**`executeStage`**: copies `record.tokenUsage` into its result whenever present, not only on `completed`. Through it, a failed `executeTurn` result and `createConversation`'s running total now include the rejected attempts.

**Providers.** Each error class that a provider throws after a response gains an optional `tokenUsage?: TLlmTokenUsage` constructor argument stored as a public read-only property: in `src/extensions/openai/errors.ts`, `TransientLlmError`, `NonRetryableLlmError`, `SchemaValidationLlmError` and `ToolLoopExhaustedError`; in `src/extensions/chat-completions/errors.ts`, `SchemaValidationLlmError`. The property is absent (not `undefined`) when not given. Every throw site listed in Problem passes the usage it computed (`tokenUsage` in chat-completions; `lastUsage`, the total over all rounds of the call, in OpenAI). `safeParseJson` gains an optional usage parameter so both its callers can attach it.

**Documentation.** `docs/api-reference.md`: the `TExecuteStageResult` row (`:2521`, "present only when the stage both completed AND made an LLM call") and the `TExecuteStageResult.tokenUsage` doc comment (`single-stage.ts:105`) say usage is present whenever an attempt reported any, whatever the outcome; the `stage:end` description says the same; the provider section says what a provider error's `tokenUsage` means. `TTurnResult.tokenUsage` (`turn.ts:57`) says it includes rejected attempts. Release notes state that recorded totals now include attempts whose output was rejected, as the request requires.

## Acceptance criteria

Tests live in `test/pipelines/pipelines.test.ts`, `test/conversation/conversation.test.ts`, `test/extensions/openai/provider.test.ts` and `test/extensions/chat-completions/provider.test.ts`, using the existing mock provider (`test/mocks/llm.ts`) and mocked `fetch`. Usage values are distinct per attempt (for example `{input: 10, output: 1}`, `{input: 20, output: 2}`) so a sum cannot be mistaken for one attempt. Tests 1 to 4 are written first and fail before the fix.

1. **Retry after a schema failure, then success.** An `llmStage` whose first attempt returns output failing `outputSchema` and whose second succeeds. In `executePipeline`: the stage's `stage:end` carries `{input: 30, output: 3}`, and `result.tokenUsage` equals it. Before the fix: `{input: 20, output: 2}`.
2. **Every attempt fails validation.** `maxAttempts: 2`, both attempts fail the schema. The `stage:end` has `status: "failed"` and `tokenUsage` `{input: 30, output: 3}`; `executePipeline`'s `result.tokenUsage` equals it; `executeStage`'s result has `outcome: "failed"` and the same `tokenUsage`. Before the fix: absent everywhere.
3. **`checkOutput` rejection counts.** As 1, with the first attempt matching the schema but failing `checkOutput`: total `{input: 30, output: 3}`.
4. **Provider-thrown error with usage.** The mock provider's first attempt throws an error carrying `retryReason: "transient"` and `tokenUsage: {input: 10, output: 1, reasoning: 4}`, the second succeeds with `{input: 20, output: 2}`: total `{input: 30, output: 3, reasoning: 4}`. An error with a malformed `tokenUsage` (for example `{input: "x"}`) adds nothing.
5. **First-attempt success unchanged.** A stage that succeeds on attempt 1 records exactly that attempt's usage (the existing test "sums tokenUsage from three llmStages", `pipelines.test.ts:858`, passes unchanged).
6. **No response, no usage.** The existing test "a failing llmStage surfaces a failed outcome + the failure, with no output/tokenUsage" (`pipelines.test.ts:2626`), whose provider throws a rate-limit error without usage, passes unchanged: `tokenUsage` stays absent.
7. **Abort after a rejected attempt.** An attempt fails validation, then the caller aborts during the retry back-off: the stage ends `skipped` and its `stage:end` carries the first attempt's usage.
8. **Conversation turn.** `executeTurn` whose stage fails validation on every attempt returns `output: null` and `tokenUsage` equal to the sum of the attempts; `createConversation`'s `tokenUsage` grows by that sum.
9. **Launch/complete pinned.** `completeStage` with a retrieved response whose output fails the schema, `retrieved.tokenUsage = {input: 7, output: 3}`: `outcome: "failed"`, `stage:end.tokenUsage` and `result.tokenUsage` both equal `{input: 7, output: 3}`. Two such calls (attempts 1 and 2) each report their own usage. Passes before and after.
10. **Chat-completions provider.** A mocked 200 response with `usage: {prompt_tokens: 11, completion_tokens: 5}` and empty content throws `SchemaValidationLlmError` with `tokenUsage` `{input: 11, output: 5}`; the same with malformed JSON content likewise.
11. **OpenAI provider.** For each post-response throw site in Problem (malformed answer JSON, no assistant text, `incomplete` with `max_output_tokens`, `incomplete` with `content_filter`, `failed` envelope, malformed function-call arguments, unknown function tool, tool rounds exhausted), a mocked envelope carrying `usage` produces an error whose `tokenUsage` equals the usage summed over the call's rounds, and the error's class and `retryReason` are unchanged.
12. **End to end through a provider.** An `llmStage` driving the chat-completions provider over mocked `fetch`, whose first response has malformed JSON and second is valid, records the sum of both responses' usage on `stage:end`.
13. `pnpm run check` passes; `docs/api-surface.txt` differs from `63fa0aeb` only by the new `tokenUsage` properties on the provider error classes.

## Risks

- **Totals go up.** Any consumer that bills or budgets from `stage:end`, `executePipeline`'s total, `executeStage`'s result, or a conversation's total will see higher numbers for stages that retried or failed. That is the fix, but it is a visible change; the release notes say so plainly.
- **Double counting by a consumer that already compensates.** A consumer that adds the rejected attempts itself from `stage:llm-call` events (the reporter does) would now count them twice if it also reads the new totals. Release notes name this.
- **Events and totals no longer reconcile one-to-one.** An attempt whose provider threw with usage adds to the total but has no `stage:llm-call` event. A consumer rebuilding totals from events will undercount by exactly those attempts, as today.
- **Third-party providers.** A provider outside this repository that throws without `tokenUsage` keeps recording nothing for those attempts; the contract is opt-in and documented.
- **Ordering inside the catch branch.** Recording before the abort check means an aborted stage can report usage; recording after it would lose usage that was genuinely spent. The chosen order is deliberate and pinned by test 7.
