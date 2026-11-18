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
- **Each response's link checks are its own.** `checkLink` and
  `checkResponseCoherent` could hand one response the results computed for a
  different response checked against the same snapshot, when the two
  responses' checksums happened to be equal; the second then reported wrong
  statuses or threw for one of its own links. Results are now kept per
  response.
- **Editing a response no longer grows memory.** Holding one snapshot of the
  argument answered while a response is edited and re-checked used to keep
  the results for every version checked. Only the latest are kept now.
- **`patchExpressionAppFields` is seen by the rest of the argument.**
  Subscribers are now notified and `getSnapshot` returns a fresh snapshot
  after a patch, and `getCollectionChecksum("premises")` reflects it without
  an explicit `flushChecksums`. Link checks also see a patched field the
  checksum configuration leaves out. Because a patch now notifies
  subscribers like every other change, a subscriber that calls
  `patchExpressionAppFields` each time it is notified will now call itself
  again and again. Patch only when the value actually differs, as you would
  for any other change made from inside a subscriber.
