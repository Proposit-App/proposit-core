# Upcoming release notes

## Added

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
    with a contested claim evaluates exactly as before. If you join each claim's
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
