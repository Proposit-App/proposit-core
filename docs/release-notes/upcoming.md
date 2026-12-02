# Upcoming release notes

## Added

- **Point a derivation premise at another claim.**
  `retargetDerivationPremise(premiseId, claimId)` changes which claim a
  derivation premise derives, keeping the premise's id, its title and other
  fields, and its whole expression tree. It refuses a claim that is not in
  the claim library with `CREATE_DERIVATION_CLAIM_NOT_FOUND`, as creating
  such a premise does, and returns a normal changeset you can persist. Two
  rules to know:
    - The variable the premise concludes moves to the new claim only when no
      other expression uses it. When another premise uses the same variable,
      it stays bound to the old claim, and the premise is reported by E-5
      and D-1 until you rebind that variable with `updateVariable` (which
      moves every premise using it). Either order works.
    - A claim that already has a derivation premise is accepted; the
      Evaluable check then reports both premises under E-6, as it does when
      such a premise is created directly.

    This replaces editing `derivedClaimId` in a snapshot and restoring it with
    `rollback`, which never checked that the claim exists.

- **Evaluation reports the claims it holds both true and false.** The result of
  `ArgumentEngine.evaluate` (and the standalone `evaluateArgument`) has a new
  field, `contestedClaimIds`: the sorted ids of every claim whose variables,
  taken together, come out both true and false. A claim may be bound by more
  than one variable, and evaluation values each one separately, so two of them
  can settle `true` and `false` while neither is contested on its own. In that
  case `contestedVariableIds` is empty and every other field can read clean;
  `contestedClaimIds` lists the claim. It also lists the claim of every
  variable in `contestedVariableIds`.

    The field is always present on a successful result, including with
    `includeDiagnostics: false`. Only variables that some evaluated premise uses
    count. Variables bound to one claim at different claim versions count as one
    claim. Nothing else in the result changes: it is a report, and an argument
    with a contested claim evaluates exactly as before. A premise the reader
    struck still counts for the values the reader assigned its variables,
    though not for values it would have derived. If you join each claim's
    variable values yourself to find such claims, you can read this field
    instead.

- **Provider errors carry the usage of a rejected response.** When the OpenAI
  or chat-completions provider has to reject a response it was billed for
  (malformed or empty structured output, a response cut off at the
  output-token limit or withheld by the content filter, a failed response, a
  bad or unknown function call, or too many tool rounds), the error it throws
  now has a `tokenUsage` property with the usage of the call so far, and the
  pipeline counts it. The same goes for the OpenAI provider's function-tool
  loop when a later round fails to arrive at all (a server or rate-limit
  error, a refused request, a dropped connection or a stream that ends
  early): the error carries the usage of the earlier rounds, which were
  billed. The classes affected are every error class of the OpenAI
  extension (`TransientLlmError`, `RateLimitLlmError`,
  `QuotaExhaustedLlmError`, `SchemaValidationLlmError`,
  `NonRetryableLlmError` and so `ResponseNotFoundError`, and
  `ToolLoopExhaustedError`), and `SchemaValidationLlmError` from the
  chat-completions extension. The property is absent when nothing was billed
  before the error. An error that comes from your own code in a later round
  (a cancellation, an error your function tool's handler throws, or one your
  `onTextDelta` callback throws) is passed on unchanged, so the earlier
  rounds' usage is not counted for it. A provider of your own can attach
  `tokenUsage` the same way.

## Fixed

- **The live snapshot's argument shows current checksums.** After an edit
  such as adding an expression, adding or removing a variable or premise, or
  changing the conclusion, `getSnapshot().argument` kept the checksums it had
  before the edit, while `getArgument()` reported the new ones. It now always
  matches `getArgument()`. As a result `snapshot.argument` is a new object
  after any edit that changes the argument's checksums, which is nearly every
  edit to its premises or variables; if you memoise on it, expect it to change
  more often. It keeps its identity when nothing in it changed.
- **Setting the argument's own fields notifies listeners.** `setExtras` and
  `updateExtras` did not call the listeners registered with `subscribe`, and
  the live snapshot kept the old fields (an old title, say). They now notify
  once, and the snapshot shows the new fields.
- **`ensureClaimBoundVariable` notifies listeners when it creates a
  variable.** Calling it for a claim the argument did not use yet added the
  variable without telling listeners or updating the live snapshot. It now
  does both; when the variable already exists, it still changes nothing.

- **Populating a derivation premise notifies listeners once.**
  `populateFromCitations` and `populateFromAxioms` rebuild the premise's
  tree in several steps, and each step called the listeners registered with
  `subscribe`, so a screen re-rendering on each call could show the premise
  empty or half-built (five calls for one citation). Listeners are now
  called once, after the tree is complete, and not at all when there is
  nothing to build. If you counted these notifications, expect fewer.

- **Token totals include attempts whose output was rejected.** When an LLM
  stage's answer failed its output schema or its `checkOutput`, the tokens that
  answer cost were left out of the totals the library reports. A stage that
  retried counted only its last attempt, and a stage that failed on every
  attempt counted nothing. Every attempt the provider reported usage for now
  counts, whatever happened to its output, in:
    - the stage's `stage:end` event (now also on a `failed` stage, and on one
      cancelled after it started);
    - `executePipeline`'s `tokenUsage` total;
    - `executeStage`'s result (now also when the outcome is `failed`);
    - a conversation turn's `tokenUsage` and the conversation's running total.

    **Totals go up** for any stage that retried or failed. If you already add
    the rejected attempts yourself from `stage:llm-call` events, stop, or you
    will count them twice. The background launch-and-complete path already
    counted each completion and is unchanged.

- **Usage on the `stage:llm-call` event and from `completeStage` holds only
  usage fields.** The usage on each `stage:llm-call` event, and on
  `completeStage`'s `stage:end` event and result, was the provider's own
  record as given, so a field of the provider's own or a `reasoning` key
  holding `undefined` came through. It now holds `input`, `output`, and
  `reasoning` when there is one. A `stage:llm-call` whose response carried no
  well-formed usage now reports `{ input: 0, output: 0 }` instead of whatever
  the provider returned, and `completeStage` treats a missing or malformed
  `retrieved.tokenUsage` (for example `null` from a stored row) as no usage.
- **A conversation's running total keeps reasoning tokens.** The
  `tokenUsage` of a conversation from `createConversation` added up `input`
  and `output` across turns and dropped `reasoning`. It now adds `reasoning`
  too, and has the key whenever any turn reported it.
- **A stage that runs an `llmStage` inside it reports that stage's usage.**
  A hand-written stage whose `run` calls an `llmStage`'s `run` with its own
  context, where the inner stage has a different id, reported no usage on
  its `stage:end`, and the pipeline total left it out. Both now include it.
