# Implement round 1

Answers no rejection: this is the first round.

## What was done

1. **Failing tests first** (commit `50fbc821`), in `test/conversation/conversation.test.ts`, block `turns and the chain they build`. `scriptedProvider` gained an `invalid(call, index)` option that answers with an object failing `ParsedArgumentResponseSchema`. New tests:
   - `a retry after a schema failure sends the caller's message with the retry note added`
   - `each attempt's request and call events show the message actually sent`
   - `carries the stage's retry settings and output check, adding one note per retry`
   - `keeps each turn's retry note on its own message when turns share a stage and run at once`
   - `sends the caller's message for a stage that calls the provider itself` (pins kept behaviour; passes before and after)

   Run against the unchanged code (`pnpm exec vitest run test/conversation/conversation.test.ts -t "turns and the chain"`), the first four failed on the exact fields the fix changes:

   ```
   × a retry after a schema failure sends the caller's message with the retry note added
   × each attempt's request and call events show the message actually sent
   × carries the stage's retry settings and output check, adding one note per retry
   × keeps each turn's retry note on its own message when turns share a stage and run at once
   Tests  4 failed | 3 passed | 24 skipped (31)
   ```

   - retry request: `+ Received: "from the caller"` (no note);
   - events: `-  "user": "from the caller",  +  "user": "",` on attempt 1, and on attempt 2 `+ "user": "\n\nYour previous response failed schema validation: : must have required properties argument, … Please retry conforming to the schema."`;
   - settings test: received `"from the caller", "from the caller"` (two identical messages, then exhausted);
   - concurrent test: each caller's bare message was sent twice (`- 1 + 2`).

2. **The fix** (commit `171ab4b8`, "Give a conversation turn's llmStage the caller's message before its retry loop, so a schema retry keeps its note"), `src/lib/conversation/turn.ts` only:
   - new internal `withCallerMessage(stage, userMessage)`: when `readLlmStageConfig(stage)` finds the `llmStage` config, returns `llmStage({ ...cfg, dependsOn: stage.dependsOn, retry: cfg.retryPolicy, buildPrompt: (ctx) => ({ system: cfg.buildPrompt(ctx).system, user: userMessage }) })`; otherwise `undefined`;
   - `runTurn` builds it once per turn and runs it in place of the caller's stage when present;
   - `wrapProviderForTurn` takes `replaceUserMessage` and replaces `req.userMessage` only when no derived stage exists (hand-written stages, or an `llmStage` copied by spreading). It still threads `previousResponseId` and captures the response id every call.
   - comments rewritten to say which stages get the caller's message which way, and the two cases that fall back.

   **Wrong fixes tried, to prove the pins:** (a) dropping `retry: cfg.retryPolicy` (relying on the spread alone) — `carries the stage's retry settings and output check…` fails (`1 failed | 30 passed`); (b) keeping the wrapper's unconditional replacement alongside the derived stage — the four retry tests fail (`4 failed | 27 passed`). Both reverted.

3. **Documentation** (commit `2ea7ded7`): `docs/changelogs/upcoming.md` and `docs/release-notes/upcoming.md` created, each with one `Fixed` entry. No version cut, `package.json` untouched.

## Test result (run just now)

`pnpm exec vitest run test/conversation/conversation.test.ts -t "turns and the chain" --reporter=verbose`: all seven tests in the block pass (`Tests  7 passed | 24 skipped (31)`).

`pnpm run check` (typecheck, lint, test, build, docs and API-surface check), exit 0:

```
All matched files use Prettier code style!
 Test Files  148 passed | 5 skipped (153)
      Tests  3335 passed | 15 skipped (3350)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
[info] html generated at ./docs/api
[info] json generated at ./.typedoc/api.json
```

`git diff 59019808 --stat -- docs/api-surface.txt` is empty: no public surface change.

## Documentation entries evaluated

- `docs/changelogs/upcoming.md` [Any-Code-Change] — fired; written.
- `docs/release-notes/upcoming.md` [Public-API] — fired (behaviour consumers of turns see); written.
- `docs/api-reference.md`, `skills/proposit-core/docs/pipelines.md` — checked; neither describes how a turn handles the user message, so nothing became false. No change.
- `README.md`, `README.md#invalid-constructions`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md`, `skills/proposit-core/SKILL.md`, `AGENTS.md`, `examples/arguments/*.yaml`, the engine/library interface JSDoc files — no CLI, schema, rule, export or new-invariant change; did not fire.

## Records changed

None. `capabilities.yaml` declares nothing (the project keeps no capabilities ledger; the fix adds or changes no capability), and no taxonomy term is touched.

## What the plan or spec got wrong

- The plan said to rewrite only the wrapper's comment; the parameter of `runTurn` was also renamed (`stage` → `callerStage`) so the body's `stage` names the one actually run. Internal function; no public effect.
- The spec's criterion 3 originally covered only the retry-policy carry-over through an existing transient-retry test; Codex pointed out that `checkOutput`, a non-default retry policy and repeated retries were not pinned, so the spec gained criteria 3 and 4 and the two tests before any code was written. Nothing else differed.

## Autonomous decisions

**Question: where should the turn supply its message so the retry note survives — (A) run a derived `llmStage` from the stage's resolved config whose user message is the caller's, all in `turn.ts`; (B) a package-internal override threaded through the stage context / `executeStage` that `llmStage`'s loop reads before `applyRetrySuffix`; (C) a request hook before the suffix — and does any public type change?**

- **Read-only subagent:** A. The resolved policy is fully populated, so passing it as `retry` reproduces it; `checkOutput`, `tools`, `maxAppendedErrorBytes` survive. Keep replacing the message for non-`llmStage` stages (the caller assembles the message, and such stages may rely on it). Hazards: a spread copy loses the carrier and falls back silently; a stage whose `run` was replaced in place is rebuilt from its config. B risks public types; C is impossible without B's plumbing. VERDICT: A.
- **Codex** (read-only; session ran `-c sandbox_mode=read-only`, made no changes): A, for intact `llmStage` instances. Same points on the policy merge, the fallback, spread copies and in-place alteration; prompt building is N+1 calls for N attempts either way. Asked for pins on custom retry settings, `checkOutput`, repeated retries without stacked notes, and concurrent retries on one stage instance. VERDICT: A.
- **Chosen:** A. It keeps the change in one file, adds nothing to `TStageContext` or `TExecuteStageDeps`, and leaves the pipeline executor untouched. The fallback for stages without the carrier keeps today's behaviour for hand-written stages. Codex's requested pins were added as the two extra tests. The in-place-alteration limitation is stated in the code comment and the spec's Risks.

**Would have asked the maintainer:** whether a stage copied by spreading an `llmStage` result (which silently keeps the old behaviour) is worth a later change, for example making the config carrier survive a spread. Not done here: nothing in this repository spreads a stage, and widening the carrier changes `llmStage`'s object shape for every consumer.
