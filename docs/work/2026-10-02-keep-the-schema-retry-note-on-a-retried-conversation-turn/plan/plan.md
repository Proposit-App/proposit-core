# Plan: keep the schema-retry note on a retried conversation turn

Spec: `../spec/spec.md`. One item; no split, no blockers.

## Steps

1. **Failing tests first.** Change `test/conversation/conversation.test.ts`, in the `turns and the chain they build` block:
   - give `scriptedProvider` an `invalid(call, index)` option that answers with an object failing `ParsedArgumentResponseSchema`;
   - add the four tests of spec criteria 1-4 and the hand-written-stage test of criterion 5.
   Done when `pnpm exec vitest run test/conversation/conversation.test.ts -t "turns and the chain"` shows the four new retry tests failing on the sent message / event `prompts.user`, and the hand-written-stage test passing. Commit the tests alone.

2. **The fix, in `src/lib/conversation/turn.ts` only.**
   - Import `llmStage` and `readLlmStageConfig` from `../pipelines/llm-stage-helpers.js`.
   - Add a function `withCallerMessage(stage, userMessage)`: when `readLlmStageConfig(stage)` returns a config, return `llmStage({ ...cfg, dependsOn: stage.dependsOn, retry: cfg.retryPolicy, buildPrompt: (ctx) => ({ system: cfg.buildPrompt(ctx).system, user: userMessage }) })`; otherwise return `undefined`.
   - In `runTurn`, compute it once per turn; run the derived stage when there is one, the caller's stage otherwise.
   - `wrapProviderForTurn` takes a flag saying whether to replace `req.userMessage`; it does so only when no derived stage exists. It always threads `previousResponseId` and captures the response id, as now.
   - Rewrite the wrapper's comment to say which stages get the caller's message how, and that an `llmStage` result altered after it was built, or copied by spreading, falls back to replacement.
   Done when all tests in `test/conversation/` pass, including the five new ones and "sends each turn's own user message on its retries, when turns run at once".

3. **Whole suite and public surface.** `pnpm run check`. Done when it passes and `git diff 59019808 -- docs/api-surface.txt` is empty (spec criteria 6-8).

## Documentation Sync

Evaluated each entry against this change (a behaviour fix inside `runTurn`, no public signature, type, export, CLI or schema change):

- `docs/changelogs/upcoming.md` [Any-Code-Change] — fires. Create it; a `Fixed` entry naming `runTurn`/`executeTurn`/`createConversation` and the retry note.
- `docs/release-notes/upcoming.md` [Public-API] — fires: consumers of conversation turns see the retry now carry its note and the events report the sent message. Create it with one plain entry.
- `docs/api-reference.md` [Public-API] — check the conversation section; it does not describe the message replacement (grep for `executeTurn` returns nothing there), so no change unless the check finds text that the fix makes false.
- `skills/proposit-core/docs/*.md` [Public-Engine-API] — `pipelines.md:133` names `executeTurn` and `createConversation` without describing the message handling; no change.
- `README.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md` — no CLI change; do not fire.
- `README.md#invalid-constructions`, `examples/arguments/*.yaml`, the engine interface and library JSDoc files — no validation rule, schema or engine API change; do not fire.
- `skills/proposit-core/SKILL.md` — no new concept, entry point or export; does not fire.
- `AGENTS.md` — no new invariant worth listing (the behaviour is pinned by tests); does not fire.

Use the `tcw:documentation-sync` skill for the two `upcoming.md` files. No version is cut.

## Verification

Everything in the spec's acceptance criteria is checked by the tests and `pnpm run check`. Not checkable by tests here: behaviour against a live provider (the change happens before any provider sees the request, so the fake provider sees exactly what a real one would).
