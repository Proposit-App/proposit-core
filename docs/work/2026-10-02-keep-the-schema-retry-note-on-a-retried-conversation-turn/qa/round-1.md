---
verdict: accepted
judges: 1
---

# QA round 1

This was an unattended run. The coordinating session ran the product by hand and consulted two read-only advisors, Codex and a read-only agent, before recording the verdict.

## Hands-on run

The run used a script against the built package, imported as a consumer would (`@proposit/proposit-core/conversation` and `@proposit/proposit-core`). It used a fake provider whose first answer fails the stage's schema and whose second passes, and recorded `onEvent`. Output, captured just now:

```
output: {"answer":"ok"}
sent: [
 "Hello there",
 "Hello there\n\nYour previous response failed schema validation: : must have required properties answer. Please retry conforming to the schema."
]
stage:llm-request 1 "Hello there"
stage:llm-call 1 "Hello there"
stage:llm-request 2 "Hello there\n\nYour previous response failed schema validation: : must have required properties answer. Please retry conforming to the schema."
stage:llm-call 2 "Hello there\n\nYour previous response failed schema validation: : must have required properties answer. Please retry conforming to the schema."
second turn sent: ["Second"]
```

## QA plan scenarios

1. **A schema failure retries with the note added and returns an output: passed.** See the run above, and `test/conversation/conversation.test.ts:788` and `:834`.
2. **Each attempt's request and call events show the message actually sent: passed.** See the run above, and `:805`.
3. **A first-time success sends exactly the caller's message: passed.** The second turn in the run sent `["Second"]`; also `:788`.
4. **Two turns at once never send each other's message: passed.** `:764` covers transient retries and `:868` covers schema retries. Both are in the suite, which passes (`pnpm run check`: 3335 passed, run at review).
5. **A hand-written stage still sends the caller's message: passed.** `:893`.
6. **A transient-error retry resends the same message: passed.** `:764`.

Not tested, as the plan states: live providers, and the background launch path, which turns do not use.

## Autonomous decisions

- **The qa verdict.**
  - Codex (session header `sandbox: read-only`) said accepted. It found no uncovered scenario and no regression for tools, `previousResponseId` chaining, or the builder extension's stages. It noted that a caller who replaces an `llmStage`'s `run` in place loses that customization inside a turn, which the spec already accepts.
  - The read-only agent said accepted, with the same notes. It added that a stage copied with object spread falls back to the old behaviour.
  - The coordinator chose accepted. Every scenario passed, and the two noted limits are disclosed in the spec and in a code comment.
