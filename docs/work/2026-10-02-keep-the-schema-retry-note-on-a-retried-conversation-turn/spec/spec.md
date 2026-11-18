# Spec: keep the schema-retry note on a retried conversation turn

## Capability changes

None. The project keeps no capabilities ledger and this fix adds, changes or removes no capability: conversation turns already retry on a schema failure, and this makes the retry send what it was always meant to send. `capabilities.yaml` is empty.

## Problem

Grounded in the code at the branch point (`59019808`):

- `runTurn` (`src/lib/conversation/turn.ts:127-182`) is the one path for both `executeTurn` (`turn.ts:118-124`) and `createConversation` (`src/lib/conversation/conversation.ts:85`). It runs the caller's stage through `executeStage` with a provider wrapped by `wrapProviderForTurn` (`turn.ts:82-101`).
- That wrapper sets `req.userMessage = input.userMessage` (`turn.ts:91`) on every `respond` call, unconditionally.
- `llmStage`'s retry loop (`src/lib/pipelines/llm-stage-helpers.ts:736-762`) sends `prompt.user` on attempt 1 and, after a schema failure (including a `checkOutput` failure, which is handled the same way), `applyRetrySuffix(prompt.user, validationMessage, errorCap)` (`llm-stage-helpers.ts:618-622`) on the next attempt. The suffix is added before the request reaches the provider (`buildLlmRequest`, `llm-stage-helpers.ts:529`).
- The same attempt emits `stage:llm-request` (`llm-stage-helpers.ts:554-563`) and `stage:llm-call` (`llm-stage-helpers.ts:589-603`) with `prompts.user` set to the stage-built message.

So inside a turn the wrapper discards the retry note (the model receives the identical message twice), and both events report a message that was never sent: for the builder turns, which build `user: ""` (`src/extensions/builder/review.ts:37`, `simulate.ts:36`, `distill.ts:96`), the events report an empty string on attempt 1 and a bare retry note on attempt 2.

Confirmed by running the two new tests against the unchanged code (output quoted in the implement round): the retry request carried `"from the caller"` alone, and the events carried `""` and `"\n\nYour previous response failed schema validation: …"`.

**Sweep.** `req.userMessage` is assigned after a request is built in exactly one place in `src/` (`grep -rn "\.userMessage *=" src` returns only `turn.ts:91`). The launch/complete split (`single-stage.ts:390-400`) builds its retry message from `cfg.buildPrompt(ctx).user` and sends it unaltered, and a turn does not use it. No other wrapper replaces a stage's message, so the defect is confined to `runTurn`.

## Goals

1. Inside a turn, every attempt of a stage built by `llmStage` sends the caller's message as its base, and a schema-failure retry sends that message with the retry note appended, worded exactly as outside a turn.
2. Each attempt's `stage:llm-request` and `stage:llm-call` events report the message that attempt actually sent.
3. Concurrent turns keep never seeing each other's message, retries included (the existing test "sends each turn's own user message on its retries, when turns run at once" keeps passing).
4. No public type, export or signature changes.

## Non-goals

- The retry note's wording, the retry policy, or `llmStage` outside a turn.
- `launchStage` / `completeStage`.
- A hand-written stage (a `TStage` not built by `llmStage`) that calls `ctx.llm.respond` itself: the framework adds no retry note there, and the turn keeps replacing the message such a stage builds with the caller's, as today.
- Changing how the builder turns build their prompts.

## Design

Decision (Codex and a read-only subagent both advised this option; details under "Autonomous decisions" in the implement round): **the turn gives an `llmStage` the caller's message as the stage's own base user message, before the retry loop starts, instead of replacing the request afterwards.**

- In `runTurn`, read the stage's resolved LLM config with the package-internal `readLlmStageConfig(stage)` (`llm-stage-helpers.ts:168-172`).
- When there is one, run in its place a stage built by `llmStage` from that same config, whose `buildPrompt` returns the original stage's system prompt and the caller's message as the user message. Every other setting is carried over: `id`, `dependsOn`, `outputSchema`, `model`, `reasoningEffort`, `tools`, `maxOutputTokens`, `checkOutput`, and the resolved retry policy. Because `llmStage` merges `{...DEFAULT_RETRY_POLICY, ...retry, retryOn: retry.retryOn ?? default}` and the resolved policy has every field set, passing it as `retry` reproduces it exactly.
- Since that stage builds its own requests with the caller's message, `applyRetrySuffix` appends the note to the caller's message, and the events (which report the stage-built message) now report what was sent. The provider wrapper then threads only `previousResponseId` for such a stage.
- When the stage carries no LLM config (hand-written, or an `llmStage` result whose symbol carrier was dropped by spreading it into a new object), the wrapper keeps replacing `req.userMessage`, so those stages behave exactly as today.
- The derived stage is built per turn, holding that turn's message, so concurrent turns stay separate as they do now with the per-turn wrapper.

Why not a hidden override on the stage context or a hook inside `llmStage`: it would thread a package-internal field through `executeStage`, `makeStageContext` and the retry loop, three modules shared with the pipeline executor, to serve one caller, and risks surfacing in the public `TStageContext` or `TExecuteStageDeps` types. The chosen design changes only `turn.ts`.

## Acceptance criteria

1. Test "a retry after a schema failure sends the caller's message with the retry note added" (`test/conversation/conversation.test.ts`): with a provider whose first answer fails the schema, `executeTurn` makes two calls; the first sends exactly `"from the caller"`, the second matches `^from the caller\n\nYour previous response failed schema validation: .+\. Please retry conforming to the schema\.$`. Fails before the fix (second call sends `"from the caller"`), passes after.
2. Test "each attempt's request and call events show the message actually sent": through `createConversation`, the `stage:llm-request` events, and separately the `stage:llm-call` events, listed as `{attempt, prompts.user}`, equal `[{1, sent[0]}, {2, sent[1]}]` where `sent` is the messages the provider received. Fails before (events show `""` and a bare note), passes after.
3. Test "carries the stage's retry settings and output check, adding one note per retry": a stage with `maxAttempts: 3`, `maxAppendedErrorBytes: 40` and a `checkOutput` that fails once makes three calls; the second carries the caller's message plus a schema note truncated to 40 characters (ending `…<truncated>`), the third is exactly the caller's message plus the `checkOutput` note `Too vague` (one note, not two stacked). Fails before the fix, passes after.
4. Test "keeps each turn's retry note on its own message when turns share a stage and run at once": two turns started together on one stage object, each failing its first attempt, send four messages: each caller's message once bare and once with exactly one retry note. Fails before the fix, passes after.
5. Test "sends the caller's message for a stage that calls the provider itself": a hand-written stage that builds `"built by the stage"` sends `"from the caller"`. Passes before and after (pins the kept behaviour).
6. The existing conversation tests, including "sends each turn's own user message on its retries, when turns run at once", pass unchanged.
7. `git diff 59019808 -- docs/api-surface.txt` is empty after `pnpm run build` (no public surface change).
8. `pnpm run check` passes.

## Risks

- **The stage the turn runs is no longer the object the caller passed.** Anything identifying the stage by object identity inside the run would see a different object. Nothing in `executeStage` does; it looks stages up by `id` (`single-stage.ts`, `requireLlmStage` and the synthetic pipeline in `turn.ts`).
- **A new field added to `llmStage`'s config later** would have to be carried over in `runTurn` too, or a turn would silently drop it. Mitigation: build the derived stage by spreading the resolved config and overriding only `buildPrompt`, `dependsOn` and `retry`, so a new field is carried by default; criterion 3 pins the retry policy and `checkOutput` carry-over.
- **A stage altered after `llmStage` built it** (its `run` replaced in place, or its `id` or `outputSchema` changed) keeps the config carrier, and the turn rebuilds from the config, so the alteration is ignored inside a turn. Accepted: `TStage` objects from `llmStage` are not documented as editable, and nothing in this repository edits one. Stated in the code comment.
- **`buildPrompt` runs on every attempt** for the system prompt, as it already does inside `llmStage` (`buildLlmRequest` calls it per attempt). No change in cost.
