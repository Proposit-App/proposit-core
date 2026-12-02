// Concrete `TLlmProvider` backed by the OpenAI Responses API.
//
// Uses raw `fetch` to
// `https://api.openai.com/v1/responses` with strict-mode
// structured output via the inlined TypeBox → JSON Schema converter,
// translation of the framework's `TToolSpec` discriminated union
// into the Responses-API tool-shape, and a function-tool agent loop
// capped by `maxToolCallRounds` (default 6). Built-in tools
// (`web_search` / `file_search` / `mcp`) execute on OpenAI's
// infrastructure and don't enter the loop.
//
// The provider deliberately uses raw `fetch` rather than the
// `openai` npm SDK. `openai` is declared as an optional peer in
// `package.json`, but this provider does not import it, which keeps
// the dependency surface minimal.
//
// Error classification routes HTTP-status families into framework-
// recognized error classes (see `./errors.ts`):
//
//   * 5xx                        → `TransientLlmError`
//   * 429 (insufficient_quota)   → `QuotaExhaustedLlmError`
//   * 429 (any other body)       → `RateLimitLlmError`
//   * 422                        → `SchemaValidationLlmError`
//   * 400, 401, 403, other 4xx   → `NonRetryableLlmError`
//   * loop cap exceeded          → `ToolLoopExhaustedError`
//
// The framework's `llmStage` retry policy classifies via the
// `retryReason` tag on the thrown error; the class names exist for
// caller observability (`instanceof` checks) and stack-trace
// readability.

import type {
    TLlmProvider,
    TLlmRequest,
    TLlmResponse,
    TLlmTokenUsage,
} from "../../lib/llm/types.js"
import {
    debugLlmFailure,
    debugLlmRequest,
    debugLlmResponse,
} from "../../lib/pipelines/debug-log.js"
import { sumTokenUsage } from "../../lib/pipelines/stage-primitives.js"
import { typeboxToOpenAiSchema } from "./structured-output.js"
import {
    deriveSchemaName,
    findFunctionHandler,
    reasoningEffortForModel,
    translateTools,
} from "./openai-tools.js"
import { fetchResponseEnvelope } from "./openai-http.js"
import {
    formatIncompleteMessage,
    NonRetryableLlmError,
    QuotaExhaustedLlmError,
    RateLimitLlmError,
    SchemaValidationLlmError,
    ToolLoopExhaustedError,
    TransientLlmError,
} from "./errors.js"
import {
    buildResponseTextBlock,
    DEFAULT_BASE_URL,
    type TOpenAiFetch,
    type TOpenAiInputMessage,
    type TOpenAiResponsesRequestBody,
} from "./types.js"
import {
    extractAssistantText,
    extractUsage,
    pickFunctionCalls,
    safeParseJson,
} from "./openai-parsing.js"

const STAGE_ID_MARKER = /<!--\s*stage-id:\s*([^\s>]+)\s*-->/
const DEFAULT_MAX_TOOL_ROUNDS = 6

export type TCreateOpenAiResponsesProviderOptions = {
    apiKey: string
    /** Override the default `https://api.openai.com/v1/responses`. */
    baseUrl?: string
    /**
     * Injectable `fetch`. Defaults to `globalThis.fetch`. Tests inject
     * mocks; runtimes without a global `fetch` (older Node) inject a
     * polyfill.
     */
    fetch?: TOpenAiFetch
    /**
     * Cap on the number of round-trips the function-tool agent loop
     * can take before throwing `ToolLoopExhaustedError`. Defaults to
     * 6. Built-in tools (`web_search` / `file_search` / `mcp`) don't
     * count against this cap — they run server-side.
     */
    maxToolCallRounds?: number
    /**
     * Stream the foreground response over SSE and accumulate to the
     * terminal envelope inside the provider. Defaults to **`true`** —
     * gives connection-drop resilience. No data-retention implications
     * (unlike `backgroundMode`).
     * Set `false` to restore the blocking `response.json()` path.
     */
    stream?: boolean
    /**
     * Run long reasoning calls in OpenAI **background mode**
     * (submit-then-poll) so the result does not depend on a
     * continuously-held connection. Defaults to **`false`**.
     *
     * Background mode requires `store: true`, which retains the
     * response server-side (~10 min, for polling) and is **NOT
     * ZDR-compatible**. Enable only where that data-retention posture
     * is acceptable. Only requests without tools are supported: a request
     * that sets `backgroundMode` and carries `tools` throws
     * `NonRetryableLlmError`.
     */
    backgroundMode?: boolean
    /**
     * Combine OpenAI **background mode** with **live SSE streaming**:
     * the request is submitted with `{ background: true, stream: true,
     * store: true }` so it keeps generating server-side even if the
     * connection drops, and the SSE stream is consumed live while it
     * runs. This is independent of the `stream` option (foreground-
     * only streaming) and `backgroundMode` (poll-only).
     *
     * When `true`, `backgroundMode` is ignored for this provider
     * instance. `stream` is also ignored (SSE is always used in this
     * mode). Only requests without tools are supported: a request that
     * sets `backgroundStreamMode` and carries `tools` throws
     * `NonRetryableLlmError`.
     *
     * The response id is surfaced immediately from the submit POST
     * body (before any SSE bytes), making it available for durable
     * persistence by the caller. Defaults to **`false`**.
     */
    backgroundStreamMode?: boolean
    /**
     * Poll interval (ms) for the background submit-then-poll loop.
     * Defaults to 2000. Ignored unless `backgroundMode` is `true`.
     */
    backgroundPollIntervalMs?: number
}

/**
 * A copy of an error a later round of a function-tool loop threw, carrying
 * the usage of the call's earlier, billed rounds; or the error itself,
 * unchanged, when it is not one to copy.
 *
 * The caller passes only errors this provider built for the failed request
 * (an HTTP status, a failed connection or stream read, an early end of the
 * stream), never one thrown by the caller's own code. Even so, the error is
 * copied rather than written to, so no object that may be held elsewhere is
 * ever changed. Only the exact classes below are copied; a subclass such as
 * `ResponseNotFoundError` carries fields a copy would lose, and it occurs
 * only in background mode, which runs a single round. An error that already
 * carries usage is returned as it is.
 */
function withEarlierRoundsUsage(
    err: unknown,
    earlier: TLlmTokenUsage
): unknown {
    if (!(err instanceof Error)) return err
    if ((err as { tokenUsage?: unknown }).tokenUsage !== undefined) return err
    const status = (err as { status?: number }).status
    const args = { message: err.message, status, tokenUsage: earlier }
    let copy: Error
    switch (err.constructor) {
        case TransientLlmError:
            copy = new TransientLlmError(args)
            break
        case RateLimitLlmError:
            copy = new RateLimitLlmError(args)
            break
        case QuotaExhaustedLlmError:
            copy = new QuotaExhaustedLlmError(args)
            break
        case SchemaValidationLlmError:
            copy = new SchemaValidationLlmError(args)
            break
        case NonRetryableLlmError:
            copy = new NonRetryableLlmError(args)
            break
        default:
            return err
    }
    copy.stack = err.stack
    return copy
}

export function createOpenAiResponsesProvider(
    options: TCreateOpenAiResponsesProviderOptions
): TLlmProvider {
    const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    const fetchImpl =
        options.fetch ?? (globalThis.fetch as TOpenAiFetch | undefined)
    if (!fetchImpl) {
        throw new Error(
            "createOpenAiResponsesProvider: no fetch implementation available. Pass `fetch` explicitly or run in an environment that provides `globalThis.fetch` (Node ≥18, modern browsers, Expo)."
        )
    }
    const maxToolRounds = options.maxToolCallRounds ?? DEFAULT_MAX_TOOL_ROUNDS
    const useStream = options.stream ?? true
    const useBackgroundStream = options.backgroundStreamMode ?? false
    const useBackground = useBackgroundStream
        ? false
        : (options.backgroundMode ?? false)
    const backgroundPollIntervalMs = options.backgroundPollIntervalMs ?? 2000

    const respond = async <T>(
        req: TLlmRequest<T>
    ): Promise<TLlmResponse<T>> => {
        if (
            (useBackground || useBackgroundStream) &&
            req.tools &&
            req.tools.length > 0
        ) {
            throw new NonRetryableLlmError({
                message:
                    "OpenAI background mode does not support function tools in V1. Disable backgroundMode / backgroundStreamMode for tool-using requests, or run the tools synchronously.",
            })
        }

        const schemaName = deriveSchemaName(req.outputSchema)
        const convertedSchema = typeboxToOpenAiSchema(req.outputSchema)
        const tools = req.tools ? translateTools(req.tools) : undefined
        // Extract the stage-id marker from the system prompt for
        // debug-log correlation. Inert outside debug mode (the marker
        // is an HTML comment); load-bearing for `PROPOSIT_PIPELINE_DEBUG=1`
        // diagnostic lines so consumers can group request/response
        // pairs by stage.
        const stageIdMatch = STAGE_ID_MARKER.exec(req.systemPrompt)
        const debugStageId = stageIdMatch ? stageIdMatch[1] : null

        // Build the running `input` array. Subsequent agent-loop
        // iterations append tool-result messages to this same array.
        const input: TOpenAiInputMessage[] = [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userMessage },
        ]

        let lastUsage: TLlmTokenUsage = { input: 0, output: 0 }
        let lastResponseId: string | undefined

        // A function tool makes the loop below send one request per round,
        // each with its own response id, and the id this call reports is the
        // last round's. A mid-flight id would be the first round's, so it is
        // reported only when there is exactly one round; otherwise the id
        // arrives with the response. Background-stream mode allows no tools,
        // so it always runs one round.
        const runsOneRound = !req.tools?.some(
            (tool) => tool.kind === "function"
        )
        // Fire the mid-flight id callback at most once across the whole call.
        let responseIdNotified = false
        const notifyResponseId = (responseId: string): void => {
            lastResponseId = responseId
            if (responseIdNotified) return
            responseIdNotified = true
            req.onResponseCreated?.(responseId)
        }

        for (let round = 0; round < maxToolRounds; round += 1) {
            const body: TOpenAiResponsesRequestBody = {
                model: req.model,
                input,
                text: buildResponseTextBlock({
                    schemaName,
                    schema: convertedSchema,
                }),
            }
            if (req.previousResponseId) {
                body.previous_response_id = req.previousResponseId
            }
            if (req.maxOutputTokens !== undefined) {
                body.max_output_tokens = req.maxOutputTokens
            }
            if (req.reasoningEffort) {
                body.reasoning = {
                    effort: reasoningEffortForModel(
                        req.model,
                        req.reasoningEffort
                    ),
                }
            }
            if (tools) {
                body.tools = tools
            }

            debugLlmRequest({
                stageId: debugStageId,
                model: req.model,
                maxOutputTokens: req.maxOutputTokens,
                reasoningEffort: body.reasoning?.effort,
                systemPromptLen: req.systemPrompt.length,
                userMessageLen: req.userMessage.length,
                systemPromptHead: req.systemPrompt,
                userMessageHead: req.userMessage,
            })

            // An error the caller's own callback throws passes through the
            // request below unchanged; remembering it keeps it apart from
            // the errors the request itself builds.
            let callbackError: { error: unknown } | undefined
            const onTextDelta = req.onTextDelta
                ? (text: string): void => {
                      try {
                          req.onTextDelta?.(text)
                      } catch (error) {
                          callbackError = { error }
                          throw error
                      }
                  }
                : undefined
            let envelope: Awaited<ReturnType<typeof fetchResponseEnvelope>>
            try {
                envelope = await fetchResponseEnvelope({
                    url: baseUrl,
                    apiKey: options.apiKey,
                    body,
                    fetchImpl,
                    signal: req.signal,
                    stream: useStream,
                    background: useBackground,
                    backgroundStream: useBackgroundStream,
                    pollIntervalMs: backgroundPollIntervalMs,
                    onResponseId: runsOneRound ? notifyResponseId : undefined,
                    onTextDelta,
                })
            } catch (err) {
                // Earlier rounds of a function-tool loop were billed even
                // though this one failed, so the error reports their usage.
                // An error from the caller's own code, and an abort, are
                // the caller's, and are passed on as they are.
                if (round > 0 && callbackError?.error !== err) {
                    throw withEarlierRoundsUsage(err, lastUsage)
                }
                throw err
            }

            // The mid-flight callback (either streaming mode) already set
            // `lastResponseId`; fall back to the terminal envelope id for
            // the synchronous / poll paths where no mid-flight id fires.
            lastResponseId = envelope.id ?? lastResponseId
            lastUsage = sumTokenUsage(lastUsage, extractUsage(envelope))

            if (envelope.status === "failed") {
                const err = envelope.error
                const message = `OpenAI Responses API returned status: "failed"${
                    err?.code ? ` (code: ${err.code})` : ""
                }: ${err?.message ?? "no error detail provided"}`
                debugLlmFailure({
                    stageId: debugStageId,
                    model: req.model,
                    errorName: "NonRetryableLlmError",
                    errorMessage: message,
                    status: envelope.status,
                    tokenUsage: lastUsage,
                })
                // A terminal `failed` envelope is a definitive failure of
                // *this* response — surface immediately rather than burn a
                // retry. The `error.message` is preserved for the caller.
                throw new NonRetryableLlmError({
                    message,
                    tokenUsage: lastUsage,
                })
            }

            // **Incomplete-envelope classification.** When
            // the model stops before finishing, the Responses API
            // returns 200 OK with `status: "incomplete"` +
            // `incomplete_details: { reason: <reason> }` and a
            // *partial* `output_text`. Parsing that partial text as
            // JSON would only yield an unhelpful
            // `Unterminated string in JSON` schema error that fails
            // the same way on every retry, so it is classified here
            // before any parse.
            //
            // The classification is split by
            // `incomplete_details.reason`:
            //
            //   * `max_output_tokens` → `TransientLlmError`
            //     (retryable; a re-roll with the same prompt is the
            //     correct strategy when the cap is the issue,
            //     because a single retry may still succeed if the
            //     model produces a slightly more compact answer;
            //     and if it doesn't, the actionable next step is
            //     raising the cap on the stage).
            //   * `content_filter` → `NonRetryableLlmError`
            //     (deterministic — OpenAI's policy filter doesn't
            //     change between calls; retrying burns a second API
            //     hit for no benefit. Surface immediately so the
            //     caller can re-prompt with different input.)
            //   * any other reason → `TransientLlmError` as a
            //     conservative default, but emit a `console.warn`
            //     so a new `incomplete_details.reason` value lands
            //     on operators' radar even when debug logging is
            //     off. Once we see the new reason in practice, the
            //     classification gets extended.
            if (envelope.status === "incomplete") {
                const reason =
                    envelope.incomplete_details?.reason ?? "unspecified"
                // Surface the truncated `output_text` (when present)
                // on the debug channel so devs running with
                // `PROPOSIT_PIPELINE_DEBUG=1` can see exactly how far
                // the model got before the stop fired.
                const partialText = extractAssistantText(envelope.output)
                const errorName =
                    reason === "content_filter"
                        ? "NonRetryableLlmError"
                        : "TransientLlmError"
                debugLlmFailure({
                    stageId: debugStageId,
                    model: req.model,
                    errorName,
                    errorMessage: `incomplete (reason: ${reason})`,
                    status: envelope.status,
                    incompleteReason: reason,
                    rawText: partialText,
                    tokenUsage: lastUsage,
                })
                const message = formatIncompleteMessage(reason)
                if (reason === "content_filter") {
                    throw new NonRetryableLlmError({
                        message,
                        tokenUsage: lastUsage,
                    })
                }
                if (
                    reason !== "max_output_tokens" &&
                    reason !== "unspecified"
                ) {
                    // Conservative default for an unknown reason:
                    // treat as transient (we can't prove it's
                    // deterministic) but warn so this lands on
                    // operators' radar even when debug logging is
                    // off. Plain `console.warn` rather than the
                    // gated `debug-log` helper because the whole
                    // point is "noticing the new value without
                    // having to opt into debug mode".
                    console.warn(
                        `[proposit/openai] Unrecognized incomplete_details.reason "${reason}" — classifying as transient (retryable). If this reason is in fact deterministic, classify it explicitly in provider.ts.`
                    )
                }
                throw new TransientLlmError({ message, tokenUsage: lastUsage })
            }

            const functionCalls = pickFunctionCalls(envelope.output)
            // Edge case — simultaneous `function_call` + final
            // `message` in the same response: the Responses API
            // contract says the model emits either tool calls or a
            // final answer in a given turn, not both, but a
            // misbehaving prompt could in principle yield both. The
            // provider's policy here is conservative: if any
            // `function_call` items appear, treat the round as a
            // tool-call round (execute handlers, ignore the message,
            // re-call). The follow-up round gets to produce the
            // final answer. Callers that want the message even when
            // tools fire would need a different exit condition, which
            // this provider does not offer.
            if (functionCalls.length > 0) {
                // Per the Responses-API conversation-history
                // contract, the next request must include each
                // original `function_call` item the model emitted,
                // immediately followed by its matching
                // `function_call_output`. Omitting the
                // `function_call` items returns a 400 with a
                // conversation-state error on round 2+. Order is
                // preserved across all calls in the round.
                for (const call of functionCalls) {
                    const handler = findFunctionHandler(req.tools, call.name)
                    if (!handler) {
                        throw new NonRetryableLlmError({
                            message: `OpenAI requested unknown function tool "${call.name}".`,
                            tokenUsage: lastUsage,
                        })
                    }
                    const parsedArgs = safeParseJson(call.arguments, lastUsage)
                    const handlerResult = await handler.handler(parsedArgs)
                    // Echo the original function_call (verbatim
                    // wire-shape) before its matching output. The
                    // API enforces this pairing by `call_id`.
                    input.push({
                        type: "function_call",
                        call_id: call.callId,
                        name: call.name,
                        arguments: call.arguments,
                    })
                    input.push({
                        type: "function_call_output",
                        call_id: call.callId,
                        output:
                            typeof handlerResult === "string"
                                ? handlerResult
                                : JSON.stringify(handlerResult),
                    })
                }
                // Loop back for the next round.
                continue
            }

            const text = extractAssistantText(envelope.output)
            if (text === undefined) {
                debugLlmFailure({
                    stageId: debugStageId,
                    model: req.model,
                    errorName: "TransientLlmError",
                    errorMessage: "no assistant text content",
                    status: envelope.status,
                    tokenUsage: lastUsage,
                })
                throw new TransientLlmError({
                    message:
                        "OpenAI Responses API returned no assistant text content.",
                    tokenUsage: lastUsage,
                })
            }
            let parsed: unknown
            try {
                parsed = safeParseJson(text, lastUsage)
            } catch (err) {
                debugLlmFailure({
                    stageId: debugStageId,
                    model: req.model,
                    errorName: err instanceof Error ? err.name : "Error",
                    errorMessage:
                        err instanceof Error ? err.message : String(err),
                    status: envelope.status,
                    rawText: text,
                    tokenUsage: lastUsage,
                })
                throw err
            }
            debugLlmResponse({
                stageId: debugStageId,
                status: envelope.status,
                outputTextLen: text.length,
                tokenUsage: lastUsage,
                rawResponseId: lastResponseId,
            })
            return {
                output: parsed as T,
                tokenUsage: lastUsage,
                rawResponseId: lastResponseId,
            }
        }

        throw new ToolLoopExhaustedError({
            message: `Function-tool agent loop exceeded ${maxToolRounds.toString()} rounds without a final response.`,
            rounds: maxToolRounds,
            tokenUsage: lastUsage,
        })
    }

    return { respond }
}
