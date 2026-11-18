# Upcoming changelog

## Fixed

- A conversation turn (`executeTurn`, `createConversation().turn`) no longer
  drops the note `llmStage` adds to a retry after an output fails its schema
  or its `checkOutput`. The turn used to replace every request's
  `userMessage` with the caller's message inside its provider wrapper, after
  the stage had appended the note, so the retry resent the identical message
  and the `stage:llm-request` / `stage:llm-call` events reported a message
  that was never sent (an empty string for the builder turns). `runTurn` now
  runs, in place of a stage built by `llmStage`, an `llmStage` built from the
  same resolved config (retry policy, `checkOutput`, tools and the rest
  carried over) whose own user message is the caller's, so the note is
  appended to the caller's message and the events report what was sent. A
  stage not built by `llmStage`, or one copied by spreading (which drops its
  config), still has its message replaced in the wrapper as before. Pinned in
  `test/conversation/conversation.test.ts`.
