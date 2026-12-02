# Upcoming changelog

## Added

- `ArgumentEngine.retargetDerivationPremise(premiseId, claimId)`, declared in
  `TPremiseCrud`. It checks the claim with `claimLibrary.getCurrent` and
  throws `InvariantViolationError(CREATE_DERIVATION_CLAIM_NOT_FOUND)` as
  `createPremiseWithId` does, returns an empty changeset when the claim is
  unchanged, and otherwise sets `derivedClaimId` through a new `@internal`
  `PremiseEngine.setDerivedClaimId` (the premise entity is private, and
  `setExtras` keeps the field). The variable in the consequent slot (naked-Q
  root, or the second of two children under an `implies` / `iff` root) is
  rebound to the claim's current version only when it is claim-bound to the
  old `derivedClaimId` and no other expression in any premise names it
  (private `unsharedConsequentVariableId`); otherwise it is left as it is,
  and E-5 / D-1 report the premise until the caller rebinds it. A target that
  already has a derivation premise is not refused (E-6 reports it). The
  change goes through `withValidation` and `finalizeChanges`, so it rolls
  back on a Structural failure and notifies once. Tests:
  `test/core/derivation.test.ts` ("retargetDerivationPremise").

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
  function-tool loop, an error `fetchResponseEnvelope` builds in round 2 or
  later is replaced by a copy of the same class carrying the earlier rounds'
  usage (`withEarlierRoundsUsage`, module-private; exact classes only, never
  written to). The round's `onTextDelta` is wrapped so that an error the
  caller's callback throws is recognised and passed on unchanged, as is an
  abort and a function-tool handler's error.
  `safeParseJson` (`src/extensions/openai/openai-parsing.ts`) takes an
  optional usage for the error it throws.
- `TLlmProvider` documents the `tokenUsage`-on-error contract.
- Tests: `usage on errors after a response` in
  `test/extensions/openai/provider.test.ts`; usage-on-error and an
  end-to-end retry test in `test/extensions/chat-completions/provider.test.ts`.

## Fixed

- The reactive snapshot's `argument` entry is rebuilt whenever the argument's
  cached checksums are cleared. `markDirty()`
  (`src/lib/core/argument-engine.ts`) now sets `reactiveDirty.argument`, and
  `markReactiveDirty` no longer sets it from `changes.argument`, which every
  caller reaches through `markDirty()` first. Before, the entry was rebuilt
  only when a changeset carried an argument entry, so after adding an
  expression, patching expression fields, adding, updating or removing a
  variable, creating or removing a premise, or changing the conclusion,
  `getSnapshot().argument` kept the checksums from before the edit while
  `getArgument()` reported new ones.
- `buildReactiveSnapshot` keeps the previous `argument` object when a fresh
  read has the same keys and identical values (new private
  `currentArgumentEntry` and module helper `sameArgumentEntry`).
  `respondsTo` is compared by `argumentId` and `argumentVersion`, because
  `getArgument()` copies it on every read. Without this the entry would get a
  new identity after every edit, including edits that change none of its
  fields.
- `ArgumentEngine.setExtras` (and so `updateExtras`) notifies subscribers.
  It did not, and the snapshot kept the old extras.
- `ArgumentEngine.ensureClaimBoundVariable`, when it creates a variable, now
  calls `markDirty()`, marks the snapshot's `variables` entry and notifies
  subscribers. Before, a direct call left the snapshot without the variable,
  `getCollectionChecksum("variables")` stale and the revision unchanged. The
  lookup-or-create body moved to a private `findOrCreateClaimBoundVariable`,
  which `createPremiseWithId` calls so a derivation premise still records
  its variable only in its own changeset. `populateFromCitations` and
  `populateFromAxioms` call the public method, inside their notification
  hold, so it adds no notification of its own there.
- `populateFromCitations` and `populateFromAxioms` now run the factory
  inside a new private `ArgumentEngine.holdNotifications`, which makes
  `notifySubscribers` record that a notification is owed while a hold is
  active and sends one when the outermost hold ends (also when the wrapped
  call throws). Each `removeExpression`/`addExpression` inside
  `buildWithoutAutoNormalization`, and each variable
  `ensureClaimBoundVariable` creates, used to notify on its own, so a
  listener reading `getSnapshot()` saw the tree empty and then partly built
  (5 notifications for one citation, 9 for two). The comments in
  `src/lib/grammar/populate-from.ts` and the `populateFromCitations` entry
  in `docs/api-reference.md` describe the new behaviour. Pinned by
  "populating a derivation premise notifies listeners once" in
  `test/grammar/populate-from.test.ts`.

Pinned by `test/core/reactive.test.ts` ("getSnapshot argument entry follows
every edit", "getSnapshot argument entry keeps its identity when unchanged",
"ensureClaimBoundVariable as an edit", and the two extras tests under
"ArgumentEngine subscribe") and `test/core/expression-mutations.test.ts`
("refreshes the argument in the reactive snapshot").

- `llmStage` records every attempt's token usage: `runLlmStageAttempt`
  (`src/lib/pipelines/llm-stage-helpers.ts`) adds the response's usage as soon
  as `respond` resolves, before the schema and `checkOutput` check, and at the
  top of its catch branch adds the `tokenUsage` a thrown error carries
  (`usageCarriedBy`, checked with `Value.Check(LlmTokenUsageSchema)`), before
  the abort check. A returned response's usage goes through the same check
  (`wellFormedUsage`), so a provider that returns none or a malformed one
  leaves the total as it was rather than making it `NaN`.
- The token side channel sums instead of replacing, and copies only
  `input`, `output` and a defined `reasoning` from the first usage it is
  given, so no key holding `undefined` and no provider-specific field reaches
  `stage:end`: `stashTokenUsage` is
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
- `wellFormedUsage`, `copyTokenUsage` and `sumTokenUsage` (internal, in
  `src/lib/pipelines/stage-primitives.ts`; `wellFormedUsage` moved there from
  `llm-stage-helpers.ts`) check a usage record against
  `LlmTokenUsageSchema`, copy only `input`, `output` and a defined
  `reasoning`, and add two records. `addStashedTokenUsage` uses them;
  `llmStage`'s `stage:llm-call` event reports the checked response usage
  through `copyTokenUsage`, or `{ input: 0, output: 0 }` when the response
  carried none that passed the check; `completeStage` checks
  `retrieved.tokenUsage` once, copies it onto its `stage:llm-call`,
  `stage:end` and result, and treats a missing or malformed one (`null`, a
  missing field) as no usage instead of throwing or passing it through;
  `createConversation`'s running total, `executePipeline`'s aggregate
  (`scheduler.ts`) and the OpenAI provider's per-round sum all use
  `sumTokenUsage`, and the provider's private `mergeUsage` is removed. Pinned
  by new tests in `test/pipelines/pipelines.test.ts` (llm-call usage fields,
  zero usage, retrieved usage fields, malformed retrieved usage) and
  `test/conversation/conversation.test.ts` (reasoning across turns, no
  reasoning key when none was reported).
- A comment in `populateFromGrounding` (`src/lib/grammar/populate-from.ts`)
  no longer says the tree is replaced atomically.
- `contestedClaimIds`'s documentation (type JSDoc, `docs/api-reference.md`,
  the skill's evaluation doc) now says a struck premise still counts for the
  values the reader assigned, not for values it would have derived.
- `readStashedTokenUsage` (internal, `src/lib/pipelines/stage-primitives.ts`)
  now takes only the stage context and sums every usage stashed for it,
  whatever stage id it was stashed under. A context belongs to one stage run,
  so this is still that run's usage, but an `llmStage` that a hand-written
  stage runs under an id of its own (its own `cfg.id`, not the outer stage's)
  is now counted on the outer stage's `stage:end` and in the pipeline total
  instead of being dropped. Pinned by "counts usage of an llmStage a
  hand-written stage runs under another id" in
  `test/pipelines/pipelines.test.ts`.
