# Implement round 3

This round answers the rejection in `review/round-2.md` (verdict `rejected`, judges 2). Round 2 put the earlier rounds' usage onto an error the caller's own `onTextDelta` callback threw, because that error reaches the request's `catch` unchanged. The review asked for five things, answered below in its order. A sweep for the same kind of hole elsewhere follows them.

## What was done

Commits on `fix/contested-claims-and-token-usage` for this round:

- `a252e580` Copy only the usage fields into a stage's token total (review item 5)
- `1f78bdb2` Give earlier tool rounds' usage only to errors the OpenAI provider built (review items 1-3)
- `e76f70e4` Document which later-round errors carry no earlier usage (review item 4)

1. **Usage attaches only to errors the provider built** (review item 1). Two separate protections, in `src/extensions/openai/provider.ts`:
   - **The caller's callback errors are recognised.** For each round, the provider now passes `fetchResponseEnvelope` a wrapper around `req.onTextDelta`. The wrapper records whatever the caller's callback throws, then rethrows it. In the round's `catch`, an error that is the recorded one is rethrown untouched. So is any error in round 1.
   - **Nothing caught is ever written to.** `addEarlierRoundsUsage` is replaced by `withEarlierRoundsUsage(err, usage)`, which returns a *new* error of the same class, with the same `message` and `status`, the earlier usage and the original stack.
     - It copies only an error whose constructor is exactly `TransientLlmError`, `RateLimitLlmError`, `QuotaExhaustedLlmError`, `SchemaValidationLlmError` or `NonRetryableLlmError`.
     - Anything else is returned unchanged. That covers an abort, a plain `Error`, any subclass, and `ResponseNotFoundError`, which occurs only in background mode, where there is a single round.
     - **The `mergeUsage` branch is gone.** An error that already carries usage is returned as it is. No error `fetchResponseEnvelope` builds carries any, so this case does not arise from the provider's own code.
   - The other caller-owned code in the loop, the function-tool handler, runs after the round's request and outside its `try`. Its errors were never touched, and a test now pins that.

2. **The comment is corrected** (review item 2). The JSDoc on `withEarlierRoundsUsage` says:
   - the caller passes it only errors the provider built for the failed request, never ones the caller's own code threw;
   - even so, it copies and never writes;
   - which classes it copies, and why a subclass is not copied.

   The comment at the `catch` names the two kinds of error that pass through as they are: the caller's own code, and an abort.

3. **Tests** in the `usage on errors after a response` block of `test/extensions/openai/provider.test.ts` (review item 3). A new helper, `streamedToolCall`, runs a streamed call: a billed tool round, then a round whose stream carries one text delta.
   - **"leaves an error the caller's text callback throws in a later round as it is".**
     - One shared `NonRetryableLlmError` is thrown from `onTextDelta` in two separate calls. Both calls reject with that very object, and it has no `tokenUsage` key afterwards.
     - A frozen `TransientLlmError` thrown the same way comes back as itself.
     - **On round 2's code this test failed** at the `tokenUsage` check (`1 failed | 1 passed`).
     - With the shared-object checks removed and round 2's `provider.ts` (`48f2da82`) restored, in a scratch copy outside the worktree, the frozen case failed with the `TypeError: Cannot add property tokenUsage…` the review reported.
     - With only the recognised-callback check removed from the new code (`if (round > 0) {`), the test fails again (`1 failed | 104 passed`). The copy alone would hand back a different object, so both protections are pinned.
   - **"leaves an error a function-tool handler throws as it is".** The handler's own `TransientLlmError` comes back as the same object with no `tokenUsage`. This passes on both old and new code. It pins the decision that a handler's error is the caller's.
   - The five later-round failure tests from round 2 (500, 429, 401, rejected fetch, early stream end) still pass. They now pass against the copied errors: class, `status` and `retryReason` are checked as before.

4. **Documentation corrected** (review item 4).
   - **API reference.** "An abort in a later round is the one exception" is now a sentence naming all three caller errors: an abort, a function-tool handler's error, and an `onTextDelta` callback's error. Each is passed on unchanged and carries none of the earlier rounds' usage.
   - **Release notes.** The matching sentence says the same.
   - **Skill pipelines doc.** It names all three as well.
   - **Developer changelog.** It describes the copy, the wrapped callback, and the stash copying only the usage fields.
   - The `errors.ts` header and the `TLlmProvider` JSDoc were already correct and are unchanged.

5. **`addStashedTokenUsage` copies only the usage fields** (review item 5).
   - The first usage for a stage used to be stored as `{ ...usage }`. It is now built from `input` and `output`, plus `reasoning` only when it is defined.
   - The summing branch already built a fresh object from those fields.
   - **New test** in `test/pipelines/pipelines.test.ts`: "reports only the usage fields, never a key holding undefined". The provider returns `{ input: 3, output: 4, reasoning: undefined, cached: 2 }`, which passes the schema check, and `stage:end`'s `tokenUsage` has exactly the keys `input` and `output`.
   - **It failed before the change:** four keys, `1 failed`.

## The same kind of hole elsewhere

As asked, I checked every place the round-1, round-2 and round-3 code takes an error or object from outside and treats it as the provider's own, or stores it.

- **The OpenAI provider's errors built with `tokenUsage: lastUsage`, and `safeParseJson(raw, lastUsage)`.** Each builds a new error at its own throw. `lastUsage` is replaced on every round, never changed in place, and is local to one call. No caller object is involved.
- **`fetchResponseEnvelope`'s other paths.**
  - A failure of the caller's `fetch`, of the response body read, or of `response.json()` is wrapped in a new `TransientLlmError`. The one exception is an abort, which `withEarlierRoundsUsage` does not copy. See `openai-http.ts` `callOnce` and `parseJsonOrThrowTransient`, and `openai-parsing.ts` `readSseEnvelope`'s read `catch`.
  - `onResponseId` is passed only when the call runs one round, so it never runs in round 2 or later.
  - The background paths allow no tools, so they also run one round.
- **The chat-completions provider.**
  - Its `catch` around `requestJson` turns an abort into a fresh abort error and rethrows anything else unchanged.
  - It attaches usage only to the `SchemaValidationLlmError`s it builds itself, from the response it received.
  - It makes one request per call, so there are no earlier rounds.
- **`usageCarriedBy` in `llm-stage-helpers.ts`.** It reads `tokenUsage` from any thrown error. That is the contract, read the same way as `retryReason`. It only reads and never writes, and the stash now copies the fields it is given, so nothing the error holds is kept by reference.
- **`wellFormedUsage(response.tokenUsage)`.** It returns the provider's object, which the stash now copies field by field, as item 5 describes.
- **`stage:llm-call`'s `tokenUsage`.** It still passes the response's object as given. That predates this item and is unchanged.
- **The stash, `stage:end`, the outcome record, `executeStage` and the pipeline total.** They share the stash's own object, which the library built. It is replaced rather than changed in place. The scheduler's total and the conversation's running total read it into new objects.

No other site writes to, or keeps, an object the caller or a provider owns.

## Documentation Sync

The triggers are the same as in rounds 1 and 2.

- **Public-API:** the API reference and the skill's pipeline docs. No public API changed this round: `docs/api-surface.txt` is unchanged and the build's surface check passes.
- **Any-Code-Change:** the developer changelog.
- **Release notes:** the corrected sentence.

The version is not bumped.

## Test result (run just now, on the tree committed as `e76f70e4`)

- `pnpm run check` exited 0. It runs typecheck, lint, test and build, including the export-documentation and API-surface checks. Result: `Test Files 152 passed | 5 skipped (157)`, `Tests 3421 passed | 15 skipped (3436)`.
- The first run failed on one lint error in the new test: `only-throw-error`, because `Object.freeze(new …)` is typed `Readonly<…>`. Freezing the error after constructing it fixed it.
- `bash scripts/smoke-test.sh` exited 0: `All CLI features exercised successfully.`

## What the plan or spec got wrong

- **"Built for this one throw" was assumed, not checked.** Round 2 relied on every provider-class error that reached the round's `catch` having been built by the provider. It never checked which code runs inside that `try`. The request covers the caller's `onTextDelta` callback, and `readSseEnvelope` deliberately rethrows callback errors unchanged.
- **The spec's rule was not applied consistently.** The spec's rule against changing a caller's error object was applied to the abort only.
- **The spread in `addStashedTokenUsage` predates this item.** Round 1 rewrote the function and kept the spread without asking whether a provider's usage object could carry `undefined` or extra fields. The repository's rule against keys holding `undefined` applied to it from the start.

## Records changed

The capabilities and taxonomy records are unchanged. This item's `capabilities.yaml` is empty.
