// Leaf definitions shared by the stage helpers, the stage runner and the
// scheduler: the retry policy and its reasons, the errors a stage run can
// end in, the token-usage side channel and its helpers, and the clock. Kept
// in a module of its own that imports nothing from the other pipeline modules
// (only their types, the usage schema and `typebox`), so the modules that use
// these can import them without importing each other.

import { Value } from "typebox/value"
import type { TStageContext } from "./types.js"
import { LlmTokenUsageSchema } from "../llm/types.js"

export class PipelineConfigurationError extends Error {
    public readonly code:
        | "DAG_CYCLE"
        | "SELF_DEP"
        | "UNKNOWN_DEP"
        | "UNKNOWN_STAGE"
        | "DUPLICATE_STAGE_ID"
        | "GET_OUTSIDE_DEPS"
        | "STATUS_OUTSIDE_DEPS"
    public readonly stageId?: string
    public readonly depId?: string

    constructor(args: {
        code: PipelineConfigurationError["code"]
        message: string
        stageId?: string
        depId?: string
    }) {
        super(args.message)
        this.name = "PipelineConfigurationError"
        this.code = args.code
        this.stageId = args.stageId
        this.depId = args.depId
    }
}

export function now(): number {
    return typeof performance !== "undefined" && performance.now
        ? performance.now()
        : Date.now()
}

// -- Retry policy --

export type TRetryReason =
    | "schema_validation"
    | "transient"
    | "rate_limit"
    | "quota_exhausted"

export type TRetryPolicy = {
    maxAttempts: number
    backoffMs: number
    retryOn: readonly TRetryReason[]
    /** Bound on the per-retry appended validation-error fragment. */
    maxAppendedErrorBytes?: number
}

export const DEFAULT_RETRY_POLICY: TRetryPolicy = {
    maxAttempts: 2,
    backoffMs: 500,
    retryOn: ["schema_validation", "transient"],
    maxAppendedErrorBytes: 2048,
}

/**
 * Thrown by any stage when an `AbortSignal` cancels execution
 * mid-flight. The executor recognizes this class and marks the stage
 * as `skipped` (not `failed`); no `ProcessingFailure` is recorded
 * because a caller-driven cancellation is not a stage failure to
 * report. Distinguishing abort from a genuine provider error matters
 * for server-side cancellation observability (a server SSE bridge
 * routes these differently).
 */
export class StageAbortedError extends Error {
    public readonly stageId: string

    constructor(args: { stageId: string; message?: string }) {
        super(args.message ?? "aborted")
        this.name = "StageAbortedError"
        this.stageId = args.stageId
    }
}

// -- Token-usage side channel ---------------------------------------------
//
// llmStage (in llm-stage-helpers.ts) and the stage runner (in
// stage-runner.ts) share a tiny side-channel so the runner can attach
// token usage to the matching `stage:end` event without changing the
// stage `run` return shape. The side channel is a per-pipeline-run weak
// map keyed by the StageContext object. `llmStage` writes into it with
// `addStashedTokenUsage`; the stage runner reads it with
// `readStashedTokenUsage`. The stash holds the sum over every attempt the
// provider reported usage for — rejected attempts included, since they were
// spent all the same.

const TOKEN_USAGE_CHANNELS = new WeakMap<
    TStageContext,
    Map<string, import("../llm/types.js").TLlmTokenUsage>
>()

export function addStashedTokenUsage(
    ctx: TStageContext,
    stageId: string,
    usage: import("../llm/types.js").TLlmTokenUsage
): void {
    let bucket = TOKEN_USAGE_CHANNELS.get(ctx)
    if (!bucket) {
        bucket = new Map()
        TOKEN_USAGE_CHANNELS.set(ctx, bucket)
    }
    const previous = bucket.get(stageId)
    bucket.set(
        stageId,
        previous === undefined
            ? copyTokenUsage(usage)
            : sumTokenUsage(previous, usage)
    )
}

/**
 * The value itself when it is a well-formed usage record, otherwise
 * `undefined`. Every usage that comes from outside the pipeline — a
 * provider's response, a thrown error, a retrieved background response —
 * passes through it before it is reported or added up: the type promises a
 * record, but a provider written in plain JavaScript, a value cast past the
 * type, or one rebuilt from storage can be anything, and a missing field
 * would turn a running total into `NaN`.
 */
export function wellFormedUsage(
    usage: unknown
): import("../llm/types.js").TLlmTokenUsage | undefined {
    return Value.Check(LlmTokenUsageSchema, usage) ? usage : undefined
}

/**
 * A copy of a usage record holding only `input`, `output`, and `reasoning`
 * when it is defined. A record that came from a provider can hold
 * `reasoning: undefined` or fields of its own, and neither may reach a usage
 * the library reports.
 */
export function copyTokenUsage(
    usage: import("../llm/types.js").TLlmTokenUsage
): import("../llm/types.js").TLlmTokenUsage {
    const copy: import("../llm/types.js").TLlmTokenUsage = {
        input: usage.input,
        output: usage.output,
    }
    if (usage.reasoning !== undefined) copy.reasoning = usage.reasoning
    return copy
}

/**
 * The sum of two usage records. `reasoning` is present when either side has
 * it, and absent otherwise.
 */
export function sumTokenUsage(
    a: import("../llm/types.js").TLlmTokenUsage,
    b: import("../llm/types.js").TLlmTokenUsage
): import("../llm/types.js").TLlmTokenUsage {
    const sum: import("../llm/types.js").TLlmTokenUsage = {
        input: a.input + b.input,
        output: a.output + b.output,
    }
    if (a.reasoning !== undefined || b.reasoning !== undefined) {
        sum.reasoning = (a.reasoning ?? 0) + (b.reasoning ?? 0)
    }
    return sum
}

/**
 * Everything the stage run behind `ctx` stashed, summed over every stage id
 * it was stashed under. A context belongs to one stage run, so this is that
 * run's usage; summing across ids also counts an `llmStage` that a
 * hand-written stage runs under an id of its own.
 */
export function readStashedTokenUsage(
    ctx: TStageContext
): import("../llm/types.js").TLlmTokenUsage | undefined {
    const bucket = TOKEN_USAGE_CHANNELS.get(ctx)
    if (bucket === undefined) return undefined
    let total: import("../llm/types.js").TLlmTokenUsage | undefined
    for (const usage of bucket.values()) {
        total =
            total === undefined
                ? copyTokenUsage(usage)
                : sumTokenUsage(total, usage)
    }
    return total
}

/**
 * Thrown by `subPipelineStage`'s wrapper when the nested pipeline
 * returns `output: null` (any required dep of its finalize was
 * skipped/failed, or its finalize itself returned null). The wrapper
 * surfaces this as a stage failure on the outer pipeline so the
 * caller sees a clean per-stage failure rather than an LLM-flavored
 * misnomer. Kept separate from `LlmStageRetryExhaustedError` because
 * no LLM call and no retry are involved.
 */
export class SubPipelineFailedError extends Error {
    public readonly stageId: string
    public readonly code: string
    public readonly failureContext: Record<string, unknown> | undefined

    constructor(args: {
        stageId: string
        code: string
        message: string
        context?: Record<string, unknown>
    }) {
        super(args.message)
        this.name = "SubPipelineFailedError"
        this.stageId = args.stageId
        this.code = args.code
        this.failureContext = args.context
    }
}

/**
 * Thrown internally by `llmStage` after retry exhaustion. The
 * executor catches it and converts it into a `ProcessingFailure`.
 */
export class LlmStageRetryExhaustedError extends Error {
    public readonly reason: TRetryReason
    public readonly code: string
    public readonly attempts: number
    public readonly stageId: string
    public readonly failureContext: Record<string, unknown> | undefined

    constructor(args: {
        stageId: string
        reason: TRetryReason
        code: string
        attempts: number
        message: string
        context?: Record<string, unknown>
    }) {
        super(args.message)
        this.name = "LlmStageRetryExhaustedError"
        this.stageId = args.stageId
        this.reason = args.reason
        this.code = args.code
        this.attempts = args.attempts
        this.failureContext = args.context
    }
}
