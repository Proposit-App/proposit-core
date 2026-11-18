# Upcoming release notes

## Changed

- **Datasets, courses and software put the year where IEEE does.** The IEEE
  citation formatter now follows IEEE's Reference Guide for where these three
  types show their date, so their rendered text changes:
    - A **Dataset**'s date follows its authors, or its title when it has none:
      `A. Brown, 2024, "Climate Data", Zenodo, ver. 2, doi: …` (was
      `A. Brown, "Climate Data", Zenodo, ver. 2, 2024, doi: …`).
    - **Software** shows its date in parentheses right after the title, with
      periods between the parts:
      `A. Brown. MyApp. (2024). ver. 1.0. Acme. doi: …` (was
      `A. Brown, MyApp, ver. 1.0, 2024. Acme. doi: …`).
    - A **Course** shows its year in parentheses right after the instructor:
      `A. Brown. (2024). Intro to CS, MIT, 6.0001, Fall.` (was
      `A. Brown, Intro to CS, MIT, 6.0001, Fall, 2024.`).

    An undated source still shows "(n.d.)" in the year's place, once:
    `A. Brown. (n.d.). Intro to CS, …`, never "((n.d.))". The segment with role
    `year` still holds the bare date (`2024`); the parentheses around it for
    Software and Course are separate `prefix` and `suffix` segments. The exported
    `DATASET_TEMPLATE`, `SOFTWARE_TEMPLATE` and `COURSE_TEMPLATE` have a new
    shape to match. Citations you stored as rendered text keep their old form
    until you render them again. No schema changes.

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
- **No more doubled periods in IEEE citations.** Where an author's name ends
  in a period, as with a "Jr." suffix or a long list cut to "et al.", the
  formatter used to add a second one: `A. N0 et al.. Doc. …` for an online
  document. It now renders `A. N0 et al. Doc. …`, and the same holds for every
  reference type, including a term or title that ends in a period before the
  closing period. A URL, a DOI, or text ending in an ellipsis keeps the period
  that follows it.
- **An undercut of a derivation premise that is the conclusion now carries.**
  When an argument's conclusion premise is a derivation premise (rule D-6
  forbids it, but the argument still evaluates) and a reader agrees with a
  response undercutting that premise's root, `carryAnswers` now carries the
  rejection, so evaluating with the merged input reports
  `conclusionInferenceRejected`, as evaluating with the same decision by hand
  always did. It used to report the link as not carried, with reason
  `derivationOperator`.
- **Rebasing a response notices this case moving.** A link on such a root is
  now reported as changed in `position` when the premise gains or loses the
  conclusion role between versions of the argument answered.
