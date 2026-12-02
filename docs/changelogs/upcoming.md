# Upcoming changelog

## Added

- `TCoreArgumentEvaluationResult.contestedClaimIds` (`src/lib/types/evaluation.ts`),
  computed in `evaluateArgument` (`src/lib/core/evaluation/argument-evaluation.ts`)
  beside `contestedVariableIds`: the claim-bound variables among
  `referencedVariableIds` are grouped by `claimId` (version ignored), each
  group's settled values from `closeUnderAcceptedOperators` are folded with
  `joinKnowledge`, and the claim ids whose join is `CONTESTED` are returned
  sorted. Reported unconditionally, like `contestedVariableIds`.
- Tests: new `test/evaluation/contested-claims.test.ts`; the evaluation test
  builder (`test/evaluation/fixtures.ts`) gains `extraVariables`, which binds
  a further variable to an existing claim, optionally at a later claim
  version.
- Optional `tokenUsage` constructor argument and property on every OpenAI
  extension error class (`TransientLlmError`, `RateLimitLlmError`,
  `QuotaExhaustedLlmError`, `SchemaValidationLlmError`,
  `NonRetryableLlmError`, `ToolLoopExhaustedError`), and on the
  chat-completions `SchemaValidationLlmError`; declared with `declare` and
  set only when given, so it is absent otherwise. Passed at every throw after
  a response arrived (`src/extensions/openai/provider.ts`, the cumulative
  `lastUsage`; `src/extensions/chat-completions/provider.ts`). In the OpenAI
  function-tool loop, an error thrown by `fetchResponseEnvelope` in round 2
  or later gets the earlier rounds' usage added (`addEarlierRoundsUsage`,
  module-private); an abort error is passed on unchanged and carries none.
  `safeParseJson` (`src/extensions/openai/openai-parsing.ts`) takes an
  optional usage for the error it throws.
- `TLlmProvider` documents the `tokenUsage`-on-error contract.
- Tests: `usage on errors after a response` in
  `test/extensions/openai/provider.test.ts`; usage-on-error and an
  end-to-end retry test in `test/extensions/chat-completions/provider.test.ts`.

## Fixed

- `llmStage` records every attempt's token usage: `runLlmStageAttempt`
  (`src/lib/pipelines/llm-stage-helpers.ts`) adds the response's usage as soon
  as `respond` resolves, before the schema and `checkOutput` check, and at the
  top of its catch branch adds the `tokenUsage` a thrown error carries
  (`usageCarriedBy`, checked with `Value.Check(LlmTokenUsageSchema)`), before
  the abort check. A returned response's usage goes through the same check
  (`wellFormedUsage`), so a provider that returns none or a malformed one
  leaves the total as it was rather than making it `NaN`.
- The token side channel sums instead of replacing: `stashTokenUsage` is
  renamed `addStashedTokenUsage` (`src/lib/pipelines/stage-primitives.ts`,
  package-internal) and adds `input`, `output` and, when either side has it,
  `reasoning`.
- `runOneStage` (`src/lib/pipelines/stage-runner.ts`) writes the stashed
  usage onto the record and `stage:end` in every branch reached after
  `stage.run` started, through one `settle` helper; the retries-exhausted and
  sub-pipeline-failed branches are merged. `executeStage`
  (`src/lib/pipelines/single-stage.ts`) returns `tokenUsage` for every
  outcome.
- Tests: new `llmStage token usage across attempts` block and a
  `completeStage` pin in `test/pipelines/pipelines.test.ts`; a rejected-turn
  test in `test/conversation/conversation.test.ts`. The existing
  `executeStage` replay test now expects the rejected first attempt's usage
  in its total (`{ input: 12, output: 23 }`).
