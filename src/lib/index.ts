/**
 * Library barrel export. Re-exports the schemata, the engines and libraries,
 * evaluation, diffing, changesets, checksums, grammar, parsing, the pipeline
 * framework, the LLM provider contract, and the conversation primitive.
 * Each area's types are exported beside the functions that use them.
 */

// ---------------------------------------------------------------------------
// Schemata
// ---------------------------------------------------------------------------

export * from "./schemata/index.js"

// ---------------------------------------------------------------------------
// Engines and libraries
// ---------------------------------------------------------------------------

export { ArgumentEngine, defaultGenerateId } from "./core/argument-engine.js"
export type {
    TLogicEngineOptions,
    TArgumentEngineSnapshot,
} from "./core/argument-engine.js"
export { PremiseEngine } from "./core/premise-engine.js"
export type { TPremiseEngineSnapshot } from "./core/premise-engine.js"
export type * from "./core/interfaces/index.js"
// The barrel exports the expression-manager *data* types (snapshot +
// inputs), not the `ExpressionManager` class itself — it is internal
// engine machinery referenced only by `PremiseEngine`'s protected
// `expressions` member. typedoc's `intentionallyNotExported` suppresses
// the "referenced but not documented" warning rather than leaking the
// class (and its `ChangeCollector` dependency) into the public docs.
export type { TExpressionManagerSnapshot } from "./core/expression-manager.js"
export type {
    TExpressionInput,
    TExpressionWithoutPosition,
    TExpressionUpdate,
} from "./core/expression-manager.js"
export { VariableManager } from "./core/variable-manager.js"
export type { TVariableManagerSnapshot } from "./core/variable-manager.js"
export { ClaimLibrary } from "./core/claim-library.js"
export type { TClaimCreateInput } from "./core/claim-library.js"
export { VersionedLibrary } from "./core/versioned-library.js"
export type { TVersionedEntity } from "./core/versioned-library.js"
export { ClaimCitationLibrary } from "./core/claim-citation-library.js"
export { ClaimAxiomLibrary } from "./core/claim-axiom-library.js"
export { OriginLibrary } from "./core/origin-library.js"
export { ArgumentLibrary } from "./core/argument-library.js"
export type { TArgumentLibraryLibraries } from "./core/argument-library.js"
export { ForkNamespace } from "./core/fork-namespace.js"
export { ForkLibrary } from "./core/fork-library.js"
export { PropositCore } from "./core/proposit-core.js"
export type { TPropositCoreOptions } from "./core/proposit-core.js"
export * from "./types/fork.js"
export { forkArgumentEngine } from "./core/fork.js"
export * from "./types/reactive.js"
export {
    createLookup,
    EMPTY_CLAIM_LOOKUP,
    emptyClaimConnectionLookup,
} from "./utils/lookup.js"
export {
    POSITION_MIN,
    POSITION_MAX,
    POSITION_INITIAL,
    DEFAULT_POSITION_CONFIG,
    midpoint,
} from "./utils/position.js"
export type { TCorePositionConfig } from "./utils/position.js"
export {
    normalizeOriginText,
    codePointLength,
    sliceByCodePoints,
    buildCodePointIndex,
    sliceByCodePointsIndexed,
} from "./utils/origin-text.js"
export type { TCodePointIndex } from "./utils/origin-text.js"

// ---------------------------------------------------------------------------
// Evaluation and reader review
// ---------------------------------------------------------------------------

export * from "./types/evaluation.js"
export {
    evaluateArgument,
    checkArgumentValidity,
    propagateOperatorConstraints,
    closeUnderAcceptedOperators,
} from "./core/evaluation/argument-evaluation.js"
export type {
    TArgumentEvaluationContext,
    TEvaluablePremise,
} from "./core/evaluation/argument-evaluation.js"
export {
    findSatisfyingAssignment,
    isPremiseSetSatisfiable,
    SATISFIABILITY_VARIABLE_CEILING,
} from "./core/evaluation/satisfiability.js"
export type {
    TPremiseSetSatisfiabilityInput,
    TSatisfyingAssignmentResult,
} from "./core/evaluation/satisfiability.js"

// ---------------------------------------------------------------------------
// Response arguments
// ---------------------------------------------------------------------------

export * from "./types/response.js"
export {
    elementsWithinPremise,
    listLinks,
    validateLinks,
} from "./core/response/links.js"
export {
    positionClassOf,
    structuralFingerprint,
} from "./core/response/fingerprint.js"
export { classifyBindings } from "./core/response/rebase.js"
export type { TClassifyBindingsOptions } from "./core/response/rebase.js"
export { linkTargetsElement } from "./core/response/link-reference.js"
export { mergeCarriedInput } from "./core/response/carry.js"

export { collectArgumentReferencedClaims } from "./core/review-helpers.js"
export type { TCollectArgumentReferencedClaimsResult } from "./core/review-helpers.js"
export { canonicalizeOperatorAssignments } from "./core/review-helpers.js"
export type { TCanonicalizeOperatorAssignmentsInput } from "./core/review-helpers.js"

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export * from "./types/validation.js"
export {
    validateArgument,
    validateArgumentAfterPremiseMutation,
    validateArgumentEvaluability,
    collectArgumentReferencedVariables,
} from "./core/argument-validation.js"
export type {
    TArgumentValidationContext,
    TValidatablePremise,
} from "./core/argument-validation.js"

// ---------------------------------------------------------------------------
// Diff and premise relationships
// ---------------------------------------------------------------------------

export * from "./types/diff.js"
export {
    diffArguments,
    defaultCompareArgument,
    defaultCompareVariable,
    defaultComparePremise,
    defaultCompareExpression,
} from "./core/diff.js"
export * from "./types/relationships.js"
export {
    analyzePremiseRelationships,
    buildPremiseProfile,
} from "./core/relationships.js"

// ---------------------------------------------------------------------------
// Changesets
// ---------------------------------------------------------------------------

export * from "./types/mutation.js"
export {
    composeChangesets,
    mergeChangesets,
    orderChangeset,
} from "./utils/changeset.js"
export type { TOrderedOperation } from "./utils/changeset.js"

// ---------------------------------------------------------------------------
// Checksums
// ---------------------------------------------------------------------------

export * from "./types/checksum.js"
export {
    computeHash,
    canonicalSerialize,
    entityChecksum,
} from "./core/checksum.js"
export { sha256Hex } from "./utils/sha256.js"
export {
    DEFAULT_CHECKSUM_CONFIG,
    createChecksumConfig,
    normalizeChecksumConfig,
    serializeChecksumConfig,
} from "./checksum-config.js"

// ---------------------------------------------------------------------------
// Grammar
// ---------------------------------------------------------------------------

export {
    GrammarTierSchema,
    GrammarRuleCodeSchema,
    ViolationSchema,
} from "./grammar/types.js"
export type {
    TGrammarTier,
    TGrammarRuleCode,
    TViolation,
} from "./grammar/types.js"
export { validate as validateGrammar } from "./grammar/validate.js"
export { isNakedQTree, isNakedQDerivationPremise } from "./grammar/naked-q.js"
export { validateDerivationStructure } from "./grammar/derivation-validation.js"
export type { TValidatorContext } from "./grammar/validators/context.js"
export type { TPopulateResult } from "./grammar/populate-from.js"

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export { parseFormula } from "./core/parser/formula.js"
export type { TFormulaAST } from "./core/parser/formula.js"
export * from "./parsing/index.js"

// ---------------------------------------------------------------------------
// Pipelines
// ---------------------------------------------------------------------------

export {
    executePipeline,
    executeStage,
    executeFinalize,
    launchStage,
    completeStage,
    optional,
    deterministicStage,
    llmStage,
    subPipelineStage,
    isLlmStage,
    DEFAULT_RETRY_POLICY,
    PipelineConfigurationError,
    LlmStageRetryExhaustedError,
    StageAbortedError,
    SubPipelineFailedError,
    LLM_QUOTA_EXHAUSTED,
    LLM_RATE_LIMITED,
    LLM_TRANSIENT_ERROR,
    LLM_NON_RETRYABLE_ERROR,
    LLM_UNKNOWN_ERROR,
    OUTPUT_SCHEMA_INVALID,
    ProcessingFailureSchema,
} from "./pipelines/index.js"
export type {
    TStage,
    TStageContext,
    TStageStatus,
    TPipeline,
    TPipelineFinalize,
    TProcessingFailure,
    TPipelineResult,
    TPipelineEvent,
    TDepSpec,
    TOptionalDep,
    TRetryPolicy,
    TRetryReason,
    TExecutePipelineDeps,
    TStageOutcomeRecord,
    TExecuteStageDeps,
    TExecuteStageResult,
    TExecuteFinalizeResult,
    TLaunchStageResult,
    TLlmOutputCheckFailure,
} from "./pipelines/index.js"

// ---------------------------------------------------------------------------
// LLM provider contract
// ---------------------------------------------------------------------------

export { LlmTokenUsageSchema } from "./llm/index.js"
export type {
    TLlmProvider,
    TLlmRequest,
    TLlmResponse,
    TLlmTokenUsage,
    TLlmModel,
    TReasoningEffort,
    TToolSpec,
    TResponseStatus,
    TRetrievedResponse,
} from "./llm/index.js"
// Opinionated extensions are NOT re-exported from this root barrel; each
// ships as its own subpath so the root stays the pure engine + pipeline
// framework. The concrete OpenAI Responses-API provider (and its error
// classes) lives at `@proposit/proposit-core/extensions/openai`; the
// ingestion pipelines + their task contract at
// `@proposit/proposit-core/pipelines/base` (shared contract + helpers) and
// `@proposit/proposit-core/pipelines/ingestion` (the `createScholarPipeline`
// / `createScribePipeline` factories); the Argument Builder turn factories at
// `@proposit/proposit-core/builder`.

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

// Multi-turn LLM exchange support. Everything the
// `@proposit/proposit-core/conversation` subpath exports is re-exported here,
// which is how that subpath reaches the API docs.
export * from "./conversation/index.js"

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export { DetachedPremiseError } from "./core/detached-premise-error.js"
export { InvariantViolationError } from "./core/invariant-violation-error.js"
export {
    InvalidArgumentStructureError,
    UnknownExpressionError,
    NotOperatorNotDecidableError,
} from "./core/review-errors.js"
export type { TNotOperatorNotDecidableReason } from "./core/review-errors.js"
