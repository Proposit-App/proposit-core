# Plan: record token usage for LLM stage attempts whose output fails validation

Implements the spec beside this folder (`spec/spec.md`), with the provider widening it describes (accepted by the dispatching session on 2026-12-02). Branch `fix/contested-claims-and-token-usage`, shared with the contested-claims item; the two touch no common source file, only the two `upcoming.md` documents.

This is a bug fix, so each behaviour change is preceded by a test that fails against the unchanged code. Every step ends with `pnpm run test` passing; a "failing test" step is committed together with the step that makes it pass, and its failure output is recorded for the implement round.

Order: framework first (steps 1-4), because the provider changes only matter once the framework reads usage from errors; then the providers (steps 5-6), each against tests written first; then the end-to-end test (step 7), which needs both.

## Step 1: pin what already works

**Changes** `test/pipelines/pipelines.test.ts`.

Add, in the `completeStage` describe block (around `:3308`), test "a completion whose output fails the schema still reports its token usage" (spec criterion 9): `completeStage` with `retrieved = { status: "completed", output: JSON.stringify({ wrong: 1 }), tokenUsage: { input: 7, output: 3 }, rawResponseId: "r1" }` on an `llmStage` whose schema needs `value: number`; capture events through `onEvent`. Expect `outcome: "failed"`, `result.tokenUsage` and the `stage:end` event's `tokenUsage` both `{ input: 7, output: 3 }`. Call it again with `attempt = 2` and `{ input: 9, output: 4 }`; that call reports `{ input: 9, output: 4 }` (one attempt per call, no carry-over).

The existing tests "sums tokenUsage from three llmStages" (`:858`, criterion 5) and "a failing llmStage surfaces a failed outcome + the failure, with no output/tokenUsage" (`:2626`, criterion 6) already pin first-attempt success and no-response-no-usage; they are left untouched.

**Done when** the new test passes against the unchanged code. Commit: "Pin token usage on a rejected background completion".

## Step 2: failing tests for the in-process path

**Changes** `test/pipelines/pipelines.test.ts` (new `describe("llmStage token usage across attempts", …)` after the "sums tokenUsage" block), `test/conversation/conversation.test.ts`.

All stages use `retry: { backoffMs: 0 }` unless stated, the mock provider from `test/mocks/llm.ts` keyed by the stage-id marker, and distinct usage per attempt (`U1 = { input: 10, output: 1 }`, `U2 = { input: 20, output: 2 }`).

1. "adds a rejected attempt's usage to the successful one" (criterion 1): responses `[{ kind: "schema-invalid", output: { wrong: 1 }, tokenUsage: U1 }, { kind: "ok", output: { value: 1 }, tokenUsage: U2 }]`, run with `executePipeline`. Expect the stage's `stage:end.tokenUsage` and `result.tokenUsage` to equal `{ input: 30, output: 3 }`. Fails before: `{ input: 20, output: 2 }`.
2. "records every attempt when all fail validation" (criterion 2): two `schema-invalid` responses with U1 and U2. `executePipeline`: `stage:end` has `status: "failed"` and `tokenUsage` `{ input: 30, output: 3 }`; `result.tokenUsage` equals it. A second run of the same set-up through `executeStage`: `outcome: "failed"`, `tokenUsage` `{ input: 30, output: 3 }`. Fails before: absent.
3. "counts an attempt its output check rejected" (criterion 3): `checkOutput` that fails the first call only (a closure counter), two `ok` responses with U1 and U2. Total `{ input: 30, output: 3 }`. Fails before.
4. "counts usage a provider error carries" (criterion 4): first response `{ kind: "error", error: Object.assign(new Error("bad json"), { retryReason: "transient", tokenUsage: { input: 10, output: 1, reasoning: 4 } }) }`, second `ok` with U2. Total `{ input: 30, output: 3, reasoning: 4 }`. A second test, "ignores a malformed usage on a provider error": the error carries `tokenUsage: { input: "x" }`; total equals U2. The first fails before; the second passes before and after.
5. "keeps a rejected attempt's usage when the caller cancels before the retry" (criterion 7): `retry: { backoffMs: 50 }`, one `schema-invalid` response with U1, an `AbortController` aborted from the `onEvent` handler on the `stage:retry` event. Expect `stage:end` with `status: "skipped"` and `tokenUsage` U1. Fails before (no usage).
6. In `test/conversation/conversation.test.ts`, "reports the usage of a turn whose every attempt was rejected" (criterion 8): an `llmStage` with `maxAttempts: 2`, `backoffMs: 0`, both responses failing the schema with U1 and U2, run with `createConversation(...).turn(...)`. Expect the turn result's `output` `null`, `tokenUsage` `{ input: 30, output: 3 }`, and `convo.tokenUsage` `{ input: 30, output: 3 }`. Fails before (zero).

**Done when** tests 1, 2, 3, 4 (first), 5 and 6 fail on their usage assertions only, and the rest of the suite passes. Not committed alone.

## Step 3: accumulate the stash and record every attempt

**Changes** `src/lib/pipelines/stage-primitives.ts`, `src/lib/pipelines/llm-stage-helpers.ts`, `src/lib/pipelines/stage-helpers.ts`.

- `stage-primitives.ts`: rename `stashTokenUsage` to `addStashedTokenUsage` (the name now says it adds) and make it add: `input` and `output` summed with what the bucket holds; `reasoning` set to the sum of both sides' `reasoning ?? 0` when either side has it, absent otherwise. Update the side-channel comment (`:83-91`): the stash holds the sum over every attempt that reported usage. Update the re-export in `stage-helpers.ts:42-49` (internal, not in `src/lib/pipelines/index.ts`).
- `llm-stage-helpers.ts`:
  - Import `Value` from `typebox/value` (as `stage-runner.ts:7` does) and `LlmTokenUsageSchema` from `../llm/types.js`.
  - Add a module function `usageCarriedBy(err: unknown): TLlmTokenUsage | undefined` beside `classifyError` (`:70`): returns `err.tokenUsage` when `err` is a non-null object and `Value.Check(LlmTokenUsageSchema, err.tokenUsage)` passes, otherwise `undefined`. Its comment says it is the counterpart of the `retryReason` tag: a provider that threw after a billed response attaches that response's usage.
  - In `runLlmStageAttempt`, immediately after `const response = await ctx.llm.respond<TOutput>(req)` (`:566`), call `addStashedTokenUsage(ctx, cfg.id, response.tokenUsage)`. Delete the success-only stash and its comment (`:627-631`).
  - At the top of the `catch (err)` branch (`:633`), before the `LlmStageRetryExhaustedError` and abort checks: `const carried = usageCarriedBy(err); if (carried !== undefined) addStashedTokenUsage(ctx, cfg.id, carried)`. Comment: recorded before the abort check on purpose, since an aborted stage still spent it.

**Done when** step 2's tests 1, 3 and 4 pass; tests 2, 5 and 6 still fail (the runner and `executeStage` do not read it yet); everything else passes. Not committed alone.

## Step 4: carry the stash on every outcome

**Changes** `src/lib/pipelines/stage-runner.ts`, `src/lib/pipelines/single-stage.ts`.

- `runOneStage`: add a local `const settle = (outcome: TStageStatus, output: unknown, outputPresent: boolean): void` that reads `readStashedTokenUsage(ctx, stage.id)`, writes `state.records.set(stage.id, tokenUsage !== undefined ? { outcome, output, tokenUsage } : { outcome, output })` and calls `finishStage({ status: outcome, tokenUsage, outputPresent })`. Use it in every branch after `stage.run(ctx)` was called: the runner-level schema failure (`:196-214`), completed (`:215-225`), `PipelineConfigurationError`, `StageAbortedError`, `LlmStageRetryExhaustedError`, `SubPipelineFailedError` and the uncaught branch (`:226-291`), keeping each branch's failure push and `setConfigError` call in its current order relative to the record write. The pre-start abort branch (`:181-193`) keeps its explicit no-usage record. The record object never carries a `tokenUsage` key holding `undefined`.
- `executeStage` (`single-stage.ts:245-257`): move the `record?.tokenUsage` copy out of the `outcome === "completed"` block so it applies to every outcome. Update the `TExecuteStageResult.tokenUsage` doc comment (`:105`): "Per-stage token usage: the sum over every attempt for which the provider reported usage, whatever the outcome. Absent when no attempt did (a deterministic stage, or a stage whose every attempt failed before any response)."
- Update the `TTurnResult.tokenUsage` doc comment (`src/lib/conversation/turn.ts:56-57`): "Token usage for this turn: every attempt of the stage that the provider reported usage for, including attempts whose output was rejected."

**Done when** every step 2 test passes, `pnpm run typecheck`, `pnpm run lint`, `pnpm run test` pass, and no existing test was edited. Commit steps 2-4 together: "Record the token usage of rejected LLM stage attempts".

## Step 5: failing provider tests

**Changes** `test/extensions/chat-completions/provider.test.ts`, `test/extensions/openai/provider.test.ts`.

- Chat-completions (criterion 10), in "response handling" beside the existing tests at `:303` and `:324`: "attaches the response's usage when the content is not JSON" and "… when there is no assistant content": a mocked 200 response with `usage: { prompt_tokens: 11, completion_tokens: 5 }`; catch the rejection and expect `instanceof SchemaValidationLlmError`, `retryReason` `"transient"`, and `tokenUsage` `{ input: 11, output: 5 }`.
- OpenAI (criterion 11), a new `describe("createOpenAiResponsesProvider — usage on errors after a response", …)` using the file's existing envelope and fetch helpers, every envelope carrying `usage: { input_tokens: 13, output_tokens: 6 }`. One test per site, each asserting the error class and `retryReason` (or its absence) are as today and `tokenUsage` equals `{ input: 13, output: 6 }`:
  1. malformed answer JSON → `SchemaValidationLlmError`;
  2. no assistant text → `TransientLlmError`;
  3. `incomplete` / `max_output_tokens` → `TransientLlmError`;
  4. `incomplete` / `content_filter` → `NonRetryableLlmError`;
  5. `failed` envelope → `NonRetryableLlmError`;
  6. function call with malformed `arguments` → `SchemaValidationLlmError`;
  7. function call naming an unknown tool → `NonRetryableLlmError`;
  8. tool rounds exhausted (provider option `maxToolCallRounds: 2`, every round a function call, usage 13/6 per round) → `ToolLoopExhaustedError` with `tokenUsage` `{ input: 26, output: 12 }` (summed over rounds);
  9. one round of a successful tool call followed by a round with malformed answer JSON → `tokenUsage` `{ input: 26, output: 12 }`.
  And a control: an HTTP 500 → `TransientLlmError` with no `tokenUsage` property (`"tokenUsage" in err` is `false`).

**Done when** the new tests fail only on `tokenUsage` (the control passes). Not committed alone.

## Step 6: attach usage in both providers

**Changes** `src/extensions/openai/errors.ts`, `src/extensions/openai/openai-parsing.ts`, `src/extensions/openai/provider.ts`, `src/extensions/chat-completions/errors.ts`, `src/extensions/chat-completions/provider.ts`.

- Error classes: `TransientLlmError`, `NonRetryableLlmError`, `SchemaValidationLlmError`, `ToolLoopExhaustedError` (OpenAI) and `SchemaValidationLlmError` (chat-completions) take an optional `tokenUsage?: TLlmTokenUsage` in their constructor argument object (type imported from `../../lib/llm/types.js`). Declare the property as `declare public readonly tokenUsage?: TLlmTokenUsage` and assign it in the constructor only when given, so an error built without usage has no such own property (the target is ES2022, where an undeclared-initializer field would otherwise be defined as `undefined`). Each class's doc comment gains one sentence: when the provider threw after a response it was billed for, `tokenUsage` holds that response's usage, and the pipeline framework adds it to the stage's total. `ResponseNotFoundError` (a subclass of `NonRetryableLlmError`) is unchanged.
- `openai-parsing.ts`: `safeParseJson(raw: string, tokenUsage?: TLlmTokenUsage)` passes it to the `SchemaValidationLlmError` it throws.
- `openai/provider.ts`: pass `tokenUsage: lastUsage` at `:285`, `:343`, `:361`, `:389-392`, `:427-430`, `:462-465`, and `safeParseJson(call.arguments, lastUsage)` at `:393` and `safeParseJson(text, lastUsage)` at `:434`.
- `chat-completions/provider.ts`: pass `tokenUsage` at `:199-202` and `:216-221`.
- The file headers' error-taxonomy comments (`openai/errors.ts:1-40`, `chat-completions/errors.ts:1-36`) gain a line on the `tokenUsage` property beside the `retryReason` description.

**Done when** step 5's tests pass, every other test passes unedited, `pnpm run typecheck` and `pnpm run lint` pass. Commit steps 5-6: "Attach token usage to provider errors thrown after a response".

## Step 7: end-to-end through a provider

**Changes** `test/extensions/chat-completions/provider.test.ts`.

Test "a stage counts a malformed response's usage before its retry" (criterion 12): an `llmStage` (`backoffMs: 0`) run with `executePipeline` whose `llm` is `createChatCompletionsProvider` over a fetch mock that answers first with malformed JSON content and usage 11/5, then with valid content and usage 20/2. Expect `stage:end.tokenUsage` and `result.tokenUsage` both `{ input: 31, output: 7 }`.

This test passes as soon as it is written (steps 3 and 6 are in); it proves the two halves meet. To show it is not vacuous, run it once with step 6's `chat-completions/provider.ts` change stashed (`git stash push src/extensions/chat-completions/provider.ts`) and record that it then reports `{ input: 20, output: 2 }`; restore. **Done when** it passes. Commit: "Test token usage across a provider-rejected retry".

## Step 8: regenerate the public API surface

Run `pnpm run build`, then `pnpm run api-surface:update`. **Done when** `git diff 839c4cbc -- docs/api-surface.txt` shows only the new `tokenUsage` properties on the five error classes (criterion 13; `addStashedTokenUsage` is not exported, so it does not appear). Commit: "Record provider error tokenUsage in the API surface".

## Documentation Sync

One block after step 8, one commit ("Document token usage of rejected attempts"):

- `docs/api-reference.md` [Public-API] — fires:
  - `TExecuteStageResult` row (`:2521`): replace "present only when the stage both completed AND made an LLM call" with "the sum over every attempt the provider reported usage for, whatever the outcome; absent when no attempt did".
  - `TPipelineResult` row (`:2515`) and the `stage:end` description: `tokenUsage` includes attempts whose output was rejected and stages that failed or were cancelled after starting.
  - The `stage:llm-call` paragraph (`:2534`): add that an attempt whose provider threw still adds any usage the error carries to the stage's total, though it emits no `stage:llm-call`.
  - The provider section near `TLlmProvider` (`:2392-2412`): a provider that throws after a billed response should put that response's usage on the error as `tokenUsage` (a `TLlmTokenUsage`); a malformed value is ignored.
  - Both error-class paragraphs (`:2641`, `:2667`): which classes carry `tokenUsage` and when.
- `src/lib/llm/types.ts` — the `TLlmProvider` doc comment (`:134`) states the same contract (source JSDoc, read by the API docs build).
- `skills/proposit-core/docs/pipelines.md` [Public-Engine-API] — fires: where it describes `tokenUsage` (`:14`, `:43` and any total), say totals include rejected attempts and a provider's thrown usage.
- `skills/proposit-core/SKILL.md` [Public-API] — does not fire: no new concept, entry point or export.
- `docs/release-notes/upcoming.md` [Public-API] — fires. Create it if the contested-claims item has not (style of `docs/release-notes/v6.0.3.md`). Under `## Fixed`: token totals (stage end events, pipeline totals, `executeStage`, conversation turns) now include every attempt the provider reported usage for, including attempts whose output failed the schema or `checkOutput`, and stages that failed; **totals go up** for stages that retried or failed; a consumer that already adds rejected attempts from `stage:llm-call` events will count them twice and should stop. Under `## Added`: the OpenAI and chat-completions error classes carry `tokenUsage` when thrown after a billed response, and a custom provider can do the same.
- `docs/changelogs/upcoming.md` [Any-Code-Change] — fires. Create or extend (style of `docs/changelogs/v6.0.3.md`): `## Fixed` — the additive stash (`addStashedTokenUsage`, renamed from `stashTokenUsage`), the attempt recording before validation and from thrown errors, `runOneStage` carrying the stash on every outcome, `executeStage` on every outcome; `## Added` — the error-class property and the throw sites; the tests.
- `AGENTS.md` [Routing] — does not fire: the provider-error usage contract is documented in the API reference; no new easy-to-violate invariant beyond it, and no new route.
- `README.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md` [Public-CLI-API], `README.md#invalid-constructions` [Validation-Rules], the engine and library interface JSDoc entries, `examples/arguments/*.yaml` — do not fire: no CLI, rule, engine or schema change.

**Done when** `pnpm run lint` passes and each document matches the code.

## Verification

- `pnpm run check` passes at the end.
- Live providers are not exercised (paid keys, off in CI); the provider changes are covered by mocked-`fetch` tests that use each throw site's real code path. Stated, not faked.
- Self-review against the spec: criterion 1 → step 2 test 1; 2 → test 2; 3 → test 3; 4 → test 4 (both); 5 and 6 → existing tests left unedited; 7 → test 5; 8 → test 6; 9 → step 1; 10 → step 5 chat tests; 11 → step 5 OpenAI tests; 12 → step 7; 13 → step 8 and the final check.
