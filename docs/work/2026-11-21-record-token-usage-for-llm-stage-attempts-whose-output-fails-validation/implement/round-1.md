# Implement round 1

This is the first round, so it answers no rejection.

## What was done

Commits on `fix/contested-claims-and-token-usage` for this item:

- `f78138e4` Pin token usage on a rejected background completion (plan step 1)
- `6c5768c7` Record the token usage of rejected LLM stage attempts (plan steps 2-4)
- `a484bf15` Attach token usage to provider errors thrown after a response (plan steps 5-6)
- `39897975` Test token usage across a provider-rejected retry (plan step 7)
- `cbfd761d` Record provider error tokenUsage in the API surface (plan step 8)
- `d5e2d053` Document token usage of rejected attempts (Documentation Sync)

1. **Pinning the launch/complete path** (criterion 9). New test: "a completion whose output fails the schema still reports its token usage" in the `completeStage` block of `test/pipelines/pipelines.test.ts`.
   - It passes against the unchanged code.
   - To show it measures the right field, I edited `completeStage` to keep usage only on `completed`, a plausible wrong version. The test then failed (`× … 1 failed`). I restored the file from a copy.

2. **Failing tests for the in-process path**:
   - New block `llmStage token usage across attempts` in `pipelines.test.ts`, covering criteria 1-4 and 7.
   - New test "reports the usage of a turn whose every attempt was rejected" in `test/conversation/conversation.test.ts`, covering criterion 8.

   Against the unchanged code (`pnpm exec vitest run … -t "token usage across attempts"`):

   ```
   × adds a rejected attempt's usage to the successful one          (received 20/2, expected 30/3)
   × records every attempt when all fail validation                 (stage:end had no tokenUsage)
   × counts an attempt its output check rejected                    expected { input: 20, output: 2 } to deeply equal { input: 30, output: 3 }
   × counts usage a provider error carries                          expected { input: 20, output: 2 } to deeply equal { input: 30, output: 3, reasoning: 4 }
   × keeps a rejected attempt's usage when the caller cancels before the retry   (status "skipped", no tokenUsage)
   ✓ ignores a malformed usage on a provider error                  (passes before and after, by design)
   × reports the usage of a turn whose every attempt was rejected   expected { input: +0, output: +0 } to deeply equal { input: 30, output: 3 }
   ```

3. **Additive stash and per-attempt recording.**
   - `stashTokenUsage` is renamed `addStashedTokenUsage` and now sums `input`, `output`, and `reasoning` when either side has it. It is in `src/lib/pipelines/stage-primitives.ts`, re-exported internally from `stage-helpers.ts`.
   - In `llm-stage-helpers.ts`, the attempt records usage right after `respond` resolves. The success-only stash is gone.
   - The catch branch records `usageCarriedBy(err)` first, before the abort check. That function checks the value with `Value.Check(LlmTokenUsageSchema)`.
   - After this step, tests 1, 3 and 4 passed and the other three still failed, as the plan predicted.

4. **Usage on every outcome.**
   - `runOneStage` routes every branch after `stage.run` started through one `settle(outcome, output, outputPresent)` helper. It writes the stashed usage onto the record and `stage:end`, and never writes a `tokenUsage` key holding `undefined`.
   - The retries-exhausted and sub-pipeline-failed branches had identical bodies, so they were merged into one.
   - `executeStage` copies `record.tokenUsage` whatever the outcome.
   - The doc comments for `TExecuteStageResult.tokenUsage` and `TTurnResult.tokenUsage` were rewritten to match.
   - All step 2 tests then passed.

   I added one test the plan lacked: "keeps the usage a provider error carries when the caller cancelled meanwhile". Its provider aborts the run and then throws an error carrying usage. Without it, nothing pinned the choice to record before the abort check, because the abort-during-backoff test records through the `respond` path. Moving the recording after the abort check makes it fail (`× … 1 failed | 6 passed`). With the recording restored before the check, all 7 tests in the block pass.

5. **Failing provider tests.**
   - Chat-completions: "attaches the response's usage when the content is not JSON" and "… when there is no assistant content".
   - OpenAI: a new block `usage on errors after a response`, with nine sites plus a control case.
   - Against the unchanged providers, all 11 site tests failed on `tokenUsage` alone: `toBeInstanceOf` passed and `toMatchObject` failed. The control "attaches nothing to an error raised before any response" passed.

6. **Provider change.**
   - The error classes `TransientLlmError`, `SchemaValidationLlmError`, `NonRetryableLlmError` and `ToolLoopExhaustedError` (OpenAI) and `SchemaValidationLlmError` (chat-completions) take an optional `tokenUsage`.
   - The property is declared with `declare public readonly tokenUsage?: TLlmTokenUsage` and assigned only when given. Without `declare`, the ES2022 class field would be created as `undefined` on every error. The control test checks `"tokenUsage" in err` is `false`.
   - OpenAI passes the running `lastUsage` at every throw after a response. `safeParseJson` takes an optional usage argument. Chat-completions passes its `tokenUsage` at both of its sites.
   - The two error-file headers now describe the property.

7. **End to end.** New test "a stage counts a malformed response's usage before its retry", which drives the chat-completions provider over a mocked `fetch`.
   - It passed once written, giving 31/7.
   - To show it isn't vacuous, I swapped `src/extensions/chat-completions/provider.ts` for its previous commit's version. It then failed with `input: 20` received against 31 expected. I restored the file from a copy.
   - I did not use `git stash`, because the stash stack is shared with other worktrees.

8. **API surface.** `pnpm run build` reported the new properties. After `pnpm run api-surface:update`, `docs/api-surface.txt` gained 44 lines, all `tokenUsage` (and its fields) on the constructor arguments and instances of the five classes, plus `ResponseNotFoundError`, which inherits it from `NonRetryableLlmError`.

## Documentation Sync

- **`docs/api-reference.md`** [Public-API], fired:
  - a "Usage on a thrown error" paragraph under `TLlmProvider`;
  - the `TPipelineResult` and `TExecuteStageResult` rows;
  - the `stage:llm-call` paragraph, now also stating when `stage:end` carries the total;
  - both error-class paragraphs.
- **`src/lib/llm/types.ts`**: the `TLlmProvider` doc comment states the contract. The plan listed this.
- **`skills/proposit-core/docs/pipelines.md`** [Public-Engine-API], fired: it now says provider errors carry usage and that totals count rejected attempts and failed stages.
- **`docs/release-notes/upcoming.md`** [Public-API], fired:
  - `## Fixed` says totals go up, and that a consumer adding rejected attempts from `stage:llm-call` events will double count;
  - `## Added` covers the provider error property.
  - These were merged into the file the contested-claims item created, under one `## Added` and one `## Fixed`.
- **`docs/changelogs/upcoming.md`** [Any-Code-Change], fired: the same merge.
- **Not fired**:
  - `skills/proposit-core/SKILL.md`: no new concept or export.
  - `AGENTS.md`: the contract is documented in the API reference, and there is no new routing.
  - The CLI entries: no CLI change.
  - `README.md#invalid-constructions`: no validation rule changed.
  - Engine and library interface JSDoc, and `examples/arguments/*.yaml`: no signature or schema change.

## Test result (run just now, at `d5e2d053`)

`pnpm run check` exited 0:

```
 Test Files  152 passed | 5 skipped (157)
      Tests  3410 passed | 15 skipped (3425)
```

The build step's export-documentation and API-surface checks passed within it.

## What the plan or spec got wrong

- **One existing test had to change.** Both the spec and plan said "every other test passes unedited". But "an llmStage replayed via executeStage … surfaces tokenUsage" (`test/pipelines/pipelines.test.ts`, `executeStage` block) asserted `{ input: 11, output: 22 }` for a stage whose first attempt was rejected, which is exactly the defect. The mock gives a rejected attempt a default usage of 1/1, so the correct total is `{ input: 12, output: 23 }`. The assertion now says that, with a comment.
- **The spec's Risks named the wrong test.** It said the "record before the abort check" order is "pinned by test 7". It is not: test 7 (abort during back-off) records through the `respond` path. The extra test described in step 4 above is what pins the order.
- **The plan undercounted the API surface.** Its criterion 13 named "the five error classes", but `ResponseNotFoundError` also gains the property, by inheritance. That is intended, and the release notes say so.
- **The plan's step 7 said to use `git stash push`.** I used a file copy instead, because the stash stack is shared across worktrees.
- **Unplanned edits:** merging the two identical failure branches in `runOneStage` was not in the plan. It is behaviour-preserving, and the full suite passes.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change.
