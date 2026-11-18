# Keep the schema-retry note on a retried conversation turn

Found by the second round of the combined 6.0.0 review. The defect is older than 6.0.0: the shared-variable code it replaced behaved the same way.

This request was written without a person to ask. Statements marked **(assumption)** are inferences from the original text and the code, not confirmed by the requester.

## What and why

A conversation turn (`executeTurn`, and `createConversation`, which runs every turn through the same code) sends the caller's own message to the model in place of the message the stage builds. It does this by replacing the request's user message inside a wrapper around the language-model provider, on every call to the provider.

When a stage's output fails its schema, the stage retries and adds a corrective note to the end of its message, telling the model what was wrong. The provider wrapper then replaces that message with the caller's original message again. Two consequences, from the original findings:

- Inside a conversation turn, the model is sent the identical prompt again, so the retry cannot correct anything.
- The `stage:llm-request` and `stage:llm-call` events report the stage's own prompt, not the message actually sent.

The change: the message a turn sends on a retry must be the caller's message with the retry note added, and each attempt's events must report the message that was actually sent.

## Product changes

For users of the library's conversation turns (the builder turns in the `builder` extension and anyone calling `executeTurn` or `createConversation` directly):

- A turn whose output fails its schema now gets a real second chance: the retry tells the model what was wrong.
- Event listeners see, for each attempt, the message that was sent, so logs and debugging views stop showing a stage prompt (often an empty string, for the builder turns) that never reached the model.

Nothing is added or removed from the public interface **(assumption: the fix can be made without changing a public type; spec confirms)**.

## Out of scope

- How the pipeline's own retry loop, outside a conversation turn, builds its retry note. It already works.
- The launch/complete split for background stages (`launchStage` / `completeStage`), which a conversation turn does not use.
- Changing the wording of the retry note.
- Retries for transient provider errors: those resend the same message by design, and the turn already does that.

## Constraints

- `proposit-core` is a published library; the fix should not break the public interface **(assumption: a patch-sized change is expected)**.
- `src/lib/` takes no third-party SDK import.
- This is a bug fix, so a failing test reproducing it comes first.
- Turns run at the same time must keep never seeing each other's message, including across retries (the current wrapper is built per turn for that reason).

## References

- `src/lib/conversation/turn.ts` — `wrapProviderForTurn` overwrites `req.userMessage`; `runTurn` is the shared path for `executeTurn` and `createConversation`.
- `src/lib/pipelines/llm-stage-helpers.ts` — `applyRetrySuffix` and the `llmStage` retry loop that builds the retry message and emits the two events.
- `src/extensions/builder/` — the review, simulate and distill turns, whose stages build an empty user message on the understanding that the turn supplies it.
- `test/conversation/conversation.test.ts` — existing conversation-turn tests, where the new ones belong.
- Further reference material: asked; none provided (no person available to ask).

## Tests (from the original request)

- A turn whose first output fails the schema sends, on the retry, the caller's message with the retry note added.
- The `stage:llm-request` event of each attempt shows the message actually sent.
