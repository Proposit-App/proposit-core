// Stateless single-turn execution primitive.
//
// Wraps one `TStage` run with the full pipeline machinery (retry loop,
// output-schema validation, event emission, token accounting) and
// threads `previousResponseId` into the LLM request so the provider can
// chain against the upstream response. Surfaces the provider response id
// so the caller can forward it on the next turn.
//
// This is the shared substrate for both:
//   - a consumer's stateless per-request executor (threads the chain
//     from the client-supplied `lastResponseId`)
//   - the CLI's stateful conversation object (accumulates the chain)

import type {
    TStage,
    TProcessingFailure,
    TPipelineEvent,
} from "../pipelines/types.js"
import type { TLlmProvider, TLlmTokenUsage, TResponseId } from "../llm/types.js"
import { executeStage } from "../pipelines/single-stage.js"
import { llmStage, readLlmStageConfig } from "../pipelines/llm-stage-helpers.js"
import type { TStageOutcomeRecord } from "../pipelines/single-stage.js"
import type { TSchema } from "typebox"

// -- Public types ----------------------------------------------------------

/**
 * Input supplied to a single conversational turn. The caller is
 * responsible for assembling the user message (which may include the
 * full transcript when the provider cannot chain by reference).
 */
export type TTurnInput = {
    /** The user message for this turn. */
    userMessage: string
    /** The provider response id to chain against; absent for the first turn. */
    previousResponseId?: TResponseId
}

/**
 * Result of a single conversational turn. Mirrors the shape the
 * server's Argument Builder actions need: output, the new response id,
 * token usage, and any processing failures.
 */
export type TTurnResult<TOut> = {
    /** The stage's parsed output, or `null` when the turn failed. */
    output: TOut | null
    /**
     * The provider response id for this turn (nullable for non-chaining
     * providers such as chat-completions). For a turn that failed it is the
     * last response the provider returned, which the stage may have
     * rejected, or `null` when none returned. A caller chaining turns should
     * keep its previous id when the turn failed (it recorded failures and
     * produced no output), as `createConversation` does.
     */
    responseId: TResponseId | null
    /**
     * Token usage for this turn: every attempt of the stage the provider
     * reported usage for, including attempts whose output was rejected.
     */
    tokenUsage: TLlmTokenUsage
    /** Processing failures recorded during the turn. */
    failures: TProcessingFailure[]
}

/**
 * Minimal dependencies for a single-turn execution. A subset of the
 * full pipeline deps — no concurrency or pipeline-level bookkeeping.
 */
export type TExecuteTurnDeps = {
    llm: TLlmProvider
    signal?: AbortSignal
    onEvent?: (event: TPipelineEvent) => void
    /** Called after the stage completes (after retry loop + validation).
     * Useful for terminal turns that need to seal a conversation. */
    onComplete?: () => void
}

// -- Internal: LLM provider wrapper ----------------------------------------
//
// Wraps the underlying provider to inject `previousResponseId` into each
// `respond` call and capture the surfaced response id. For a stage that
// builds its own requests (one not made by `llmStage`), it also replaces the
// request's user message with the caller-supplied one. An `llmStage` is
// given the caller's message before it builds anything instead (see
// `withCallerMessage`), so it is never replaced here. Each turn gets its own
// wrapper holding its own input, so turns run at once never see each other's
// message, retries included.

function wrapProviderForTurn(
    llm: TLlmProvider,
    input: TTurnInput,
    replaceUserMessage: boolean,
    captured: { responseId: TResponseId | null }
): TLlmProvider {
    const underlying = llm
    return {
        async respond<T>(req: import("../llm/types.js").TLlmRequest<T>) {
            req.previousResponseId = input.previousResponseId
            if (replaceUserMessage) req.userMessage = input.userMessage
            const response = await underlying.respond(req)
            // Capture the response id if surfaced.
            if (response.rawResponseId) {
                captured.responseId = response.rawResponseId
            }
            return response
        },
    }
}

// -- Internal: the caller's message as an `llmStage`'s own ------------------
//
// An `llmStage` retries an output that fails its schema (or its
// `checkOutput`) by appending a note saying what was wrong to the user
// message it built, and reports the message it built on its
// `stage:llm-request` and `stage:llm-call` events. Replacing the message in
// the provider wrapper would drop that note and make the events report a
// message that was never sent, so the turn instead runs an `llmStage` built
// from the same resolved config whose own user message is the caller's.
// Every setting is carried over: the config is spread, and the resolved retry
// policy, which has every field set, reproduces itself through `llmStage`'s
// merge with the defaults. Returns `undefined` for a stage that carries no
// `llmStage` config (a hand-written stage, or an `llmStage` result copied by
// spreading it, which drops the carrier); that stage's message is replaced
// in the wrapper as before. A stage `llmStage` built that was altered
// afterwards (its `run` replaced in place) is rebuilt from its config, so the
// alteration does not apply inside a turn.

function withCallerMessage<TOut>(
    stage: TStage<TOut>,
    userMessage: string
): TStage<TOut> | undefined {
    const cfg = readLlmStageConfig(stage)
    if (cfg === undefined) return undefined
    return llmStage<TOut>({
        ...cfg,
        dependsOn: stage.dependsOn,
        retry: cfg.retryPolicy,
        buildPrompt: (ctx) => ({
            system: cfg.buildPrompt(ctx).system,
            user: userMessage,
        }),
    })
}

// -- executeTurn -----------------------------------------------------------

/**
 * Run one conversational turn: execute the stage through the single-stage
 * executor (preserving retry loop, output-schema validation, event
 * emission, token accounting) while threading `previousResponseId` into
 * the LLM request and surfacing the provider response id.
 *
 * Uses a synthetic pipeline so `executeStage` can run the arbitrary stage
 * through the same execution machinery the full pipeline uses. The stage's
 * own `dependsOn` are preserved; since no upstream stages exist, any
 * dependencies that are satisfied will be `completed` (they simply don't
 * exist, so `ctx.get` returns `undefined` for them).
 */
export async function executeTurn<TOut>(
    stage: TStage<TOut>,
    input: TTurnInput,
    deps: TExecuteTurnDeps
): Promise<TTurnResult<TOut>> {
    return (await runTurn(stage, input, deps)).result
}

/**
 * `executeTurn`, also saying whether the stage completed. Internal: a
 * conversation moves its chain only onto a completed turn's response.
 */
export async function runTurn<TOut>(
    callerStage: TStage<TOut>,
    input: TTurnInput,
    deps: TExecuteTurnDeps
): Promise<{ result: TTurnResult<TOut>; completed: boolean }> {
    // Capture the response id from the provider's response.
    const captured: { responseId: TResponseId | null } = {
        responseId: null,
    }

    // An `llmStage` takes the caller's message as its own; any other stage
    // has its message replaced in the provider wrapper.
    const derived = withCallerMessage(callerStage, input.userMessage)
    const stage = derived ?? callerStage

    // Wrap the LLM provider to inject `previousResponseId` and capture
    // the response id.
    const wrapped = wrapProviderForTurn(
        deps.llm,
        input,
        derived === undefined,
        captured
    )

    // Create a synthetic pipeline containing just this stage.
    const stageId = stage.id
    const pipeline: import("../pipelines/types.js").TPipeline<unknown, TOut> = {
        id: "turn",
        version: "0.0.0",
        inputSchema: TypeAnySchema,
        outputSchema: stage.outputSchema,
        stages: [stage],
        finalize: {
            dependsOn: [stageId],
            run: (ctx) => ctx.get(stageId) as TOut,
        },
    }

    // Run the stage through the single-stage executor.
    const upstream: Record<string, TStageOutcomeRecord> = {}
    const result = await executeStage(
        pipeline,
        stageId,
        upstream,
        {},
        {
            llm: wrapped,
            signal: deps.signal,
            onEvent: deps.onEvent,
        }
    )

    // Call the completion callback (for terminal turns like finalize).
    deps.onComplete?.()

    const completed = result.outcome === "completed"
    return {
        completed,
        result: {
            output: (completed
                ? ((result.output as TOut | null | undefined) ?? null)
                : null) as TOut | null,
            responseId: captured.responseId,
            tokenUsage: result.tokenUsage ?? { input: 0, output: 0 },
            failures: result.failures,
        },
    }
}

// -- Hand-written schema object for the synthetic pipeline's input --------
// The validator accepts any value against it, so the one-stage pipeline a turn
// builds never rejects its input.

const TypeAnySchema: TSchema = { type: "any" }
