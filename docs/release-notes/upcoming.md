# Upcoming release notes

## Fixed

- **A conversation turn's retry now tells the model what was wrong.** When a
  turn's answer fails the stage's output schema (or its `checkOutput`), the
  retry sends your message followed by the note describing the failure,
  instead of resending your message unchanged. The `stage:llm-request` and
  `stage:llm-call` events now show, for each attempt, the message actually
  sent, rather than the stage's own prompt (an empty string for the builder's
  review, simulate and distill turns). This applies to `executeTurn` and
  `createConversation`. No signature or type changes.
