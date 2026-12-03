import {
    isClaimBound,
    isExpressionBound,
    isPremiseBound,
    type TClaimBoundVariable,
    type TPremiseBoundVariable,
    type TExpressionBoundVariable,
    type TBoundAspect,
    type TCoreArgument,
    type TCoreArgumentReference,
    type TCoreClaim,
    type TCoreDerivationPremise,
    type TCorePremise,
    type TCorePropositionalExpression,
    type TCorePropositionalVariable,
    type TOptionalChecksum,
} from "../schemata/index.js"
import {
    checkLink as checkLinkStandalone,
    checkResponseCoherent as checkResponseCoherentStandalone,
    type TResponseCheckInput,
} from "./response/check.js"
import { listLinks, readLink, validateLinks } from "./response/links.js"
import { carryAnswers as carryAnswersStandalone } from "./response/carry.js"
import {
    assertRebased,
    linkFaultKeys,
    resolveRebase,
    type TClassifyBindingsOptions,
} from "./response/rebase.js"
import type {
    TBindingClassificationResult,
    TRebaseDecisions,
} from "../types/response.js"
import type {
    TCoreArgumentEvaluationOptions,
    TCoreArgumentEvaluationResult,
    TCoreArgumentRoleState,
    TCoreExpressionAssignment,
    TCoreValidationResult,
    TCoreValidityCheckOptions,
    TCoreValidityCheckResult,
    TCoreOperatorAssignment,
    TCoreVariableAssignment,
} from "../types/evaluation.js"
import type {
    TLinkCheckResult,
    TCarryAnswersOptions,
    TCarryResult,
    TLinkAnswer,
    TLinkViolation,
    TResponseCoherenceResult,
} from "../types/response.js"
import type { TCoreChecksumConfig } from "../types/checksum.js"
import type { TCorePositionConfig } from "../utils/position.js"
import type { TInvariantValidationResult } from "../types/validation.js"
import {
    CLAIM_NOT_FOUND,
    CREATE_DERIVATION_CLAIM_NOT_FOUND,
    CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID,
    VAR_BINDING_AMBIGUOUS,
} from "../types/validation.js"
import { validateDerivationStructure } from "../grammar/derivation-validation.js"
import { withoutUndefinedValues } from "../utils/collections.js"
import {
    DEFAULT_CHECKSUM_CONFIG,
    normalizeChecksumConfig,
    resolveChecksumFields,
    serializeChecksumConfig,
} from "../checksum-config.js"
import type { TCoreMutationResult, TCoreChangeset } from "../types/mutation.js"
import { composeChangesets, withCurrentEntries } from "../utils/changeset.js"
import type {
    TReactiveSnapshot,
    TReactivePremiseSnapshot,
} from "../types/reactive.js"
import { ChangeCollector } from "./change-collector.js"
import { canonicalSerialize, computeHash, entityChecksum } from "./checksum.js"
import { HierarchicalChecksumCache } from "./checksum-cache.js"
import {
    evaluateArgument as evaluateArgumentStandalone,
    checkArgumentValidity as checkArgumentValidityStandalone,
    type TArgumentEvaluationContext,
    type TEvaluablePremise,
} from "./evaluation/argument-evaluation.js"
import {
    makeErrorIssue,
    makeValidationResult,
} from "./evaluation/validation.js"
import {
    validateArgument as validateArgumentStandalone,
    validateArgumentAfterPremiseMutation as validateAfterPremiseMutationStandalone,
    validateArgumentEvaluability as validateArgumentEvaluabilityStandalone,
    collectArgumentReferencedVariables as collectArgumentReferencedVariablesStandalone,
    type TArgumentValidationContext,
    type TValidatablePremise,
} from "./argument-validation.js"
import type { TExpressionInput } from "./expression-manager.js"
import { normalizeArgument } from "../grammar/normalize.js"
import { runAssistiveNormalization } from "../grammar/auto-normalize.js"
import { isNakedQDerivationPremise } from "../grammar/naked-q.js"
import {
    populateFromGrounding as populateFromGroundingImpl,
    type TPopulateResult,
} from "../grammar/populate-from.js"
import {
    removeUnresolvableVariables as removeUnresolvableVariablesImpl,
    removeOrphanOperators as removeOrphanOperatorsImpl,
    removeDuplicateDerivationPremises as removeDuplicateDerivationPremisesImpl,
    dropAxiomsFromMixedAntecedent as dropAxiomsFromMixedAntecedentImpl,
} from "../grammar/repair.js"
import { validate as validateGrammar } from "../grammar/validate.js"
import type { TGrammarTier, TViolation } from "../grammar/types.js"
import type { TValidatorContext as TGrammarValidatorContext } from "../grammar/validators/context.js"
import type { TCoreClaimConnection } from "../schemata/claim-connection.js"
import type { TClaimConnectionLookup } from "./interfaces/library.interfaces.js"
import { InvariantViolationError } from "./invariant-violation-error.js"
import { PremiseEngine } from "./premise-engine.js"
import type { TPremiseEngineSnapshot } from "./premise-engine.js"
import { VariableManager } from "./variable-manager.js"
import type { TVariableManagerSnapshot } from "./variable-manager.js"
import type {
    TPremiseCrud,
    TVariableManagement,
    TArgumentExpressionQueries,
    TArgumentRoleState,
    TArgumentEvaluation,
    TArgumentLifecycle,
    TArgumentIdentity,
    TDisplayable,
    THierarchicalChecksummable,
    TClaimLookup,
} from "./interfaces/index.js"
import {
    verifyDataChecksums,
    verifySnapshotChecksums,
} from "./argument/checksum-verification.js"
import {
    applyAxiomaticForcedAssignments,
    deriveDefaultAssignment,
    getAxiomaticBoundVariableIds,
    getClaimIdForVariable,
    getGroundedBoundVariableIds,
    getVariableIdsForClaim,
    type TClaimVariableContext,
} from "./argument/claim-variables.js"
import { type TCycleContext, wouldCreateCycle } from "./argument/circularity.js"
import { renderArgumentDisplay } from "./argument/display.js"
import { parsePremiseArgs } from "./argument/premise-args.js"

/** Default ID generator using the Web Crypto API (Node.js 20+, all modern browsers). */
export const defaultGenerateId = (): string => globalThis.crypto.randomUUID()

export type TLogicEngineOptions = {
    checksumConfig?: TCoreChecksumConfig
    positionConfig?: TCorePositionConfig
    /**
     * Engine behavior. Controls whether the auto-normalization (AN) rule
     * set runs as a post-hook after every successful Structural mutation.
     *
     * - `'assistive'` (default): AN runs after every successful Structural
     *   mutation. AN preserves Presentable — if the pre-mutation state was
     *   Presentable, the post-mutation state is Presentable.
     * - `'permissive'`: AN does not run. The engine accepts mutations that
     *   leave the argument outside the Presentable/Derivable/Evaluable
     *   tiers (down to but not including Structural, which is always
     *   guaranteed).
     *
     * Switchable at runtime via `engine.setBehavior(...)`. See
     * `docs/Proposit_Grammar.md` §4 for the full contract.
     *
     * @since 1.0.0
     */
    behavior?: "assistive" | "permissive"
    /** UUID generator for new entity IDs. Defaults to `globalThis.crypto.randomUUID()`. */
    generateId?: () => string
}

export type TArgumentEngineSnapshot<
    TArg extends TCoreArgument = TCoreArgument,
    TPremise extends TCorePremise = TCorePremise,
    TExpr extends TCorePropositionalExpression = TCorePropositionalExpression,
    TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
> = {
    argument: TOptionalChecksum<TArg>
    variables: TVariableManagerSnapshot<TVar>
    premises: TPremiseEngineSnapshot<TPremise, TExpr>[]
    conclusionPremiseId?: string
    config?: TLogicEngineOptions
}

/** Which parts of the reactive snapshot must be rebuilt on the next read. */
type TReactiveDirtyFlags = {
    argument: boolean
    variables: boolean
    roles: boolean
    premiseIds: Set<string>
    allPremises: boolean
}

/**
 * What subscribers can observe of an engine, saved when an edit begins so
 * that a failed edit can put it back: the cached reactive snapshot and what
 * of it is stale, how many notifications had gone out, and whether one was
 * owed by an enclosing hold.
 */
type TObservableState<
    TArg extends TCoreArgument,
    TPremise extends TCorePremise,
    TExpr extends TCorePropositionalExpression,
    TVar extends TCorePropositionalVariable,
> = {
    cachedReactiveSnapshot:
        | TReactiveSnapshot<TArg, TPremise, TExpr, TVar>
        | undefined
    reactiveDirty: TReactiveDirtyFlags
    deliveries: number
    notificationOwed: boolean
}

/**
 * How to undo a series of changes, in the order they were made. The key is
 * what the change was to: a premise engine, the argument engine itself for
 * a change that copied the whole argument, or the argument's extras. Creating
 * one variable and patching one expression use the undo itself as the key, so
 * that each of them is kept.
 */
type TUndos = Map<object | "extras", () => void>

/**
 * Refuses stored variables carrying more than one kind of reference — a
 * claim, a premise, an expression. Each load path restores one kind at a
 * time, so such a variable would otherwise be added twice and fail with a
 * message about a duplicate symbol rather than about its shape.
 */
function assertOneReferenceKind(
    variables: readonly TCorePropositionalVariable[]
): void {
    const violations = variables
        .filter(
            (v) =>
                [
                    isClaimBound(v),
                    isPremiseBound(v),
                    isExpressionBound(v),
                ].filter(Boolean).length > 1
        )
        .map((v) => ({
            code: VAR_BINDING_AMBIGUOUS,
            message: `Variable "${v.id}" has more than one kind of reference.`,
            entityType: "variable" as const,
            entityId: v.id,
        }))
    if (violations.length > 0) throw new InvariantViolationError(violations)
}

/**
 * Manages a propositional logic argument composed of premises, variable
 * assignments, and logical roles (supporting premises and a conclusion).
 *
 * Provides premise CRUD, role management, evaluation of individual
 * assignments, and exhaustive validity checking via truth-table enumeration.
 */
export class ArgumentEngine<
    TArg extends TCoreArgument = TCoreArgument,
    TPremise extends TCorePremise = TCorePremise,
    TExpr extends TCorePropositionalExpression = TCorePropositionalExpression,
    TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
    TClaim extends TCoreClaim = TCoreClaim,
>
    extends HierarchicalChecksumCache
    implements
        TPremiseCrud<TArg, TPremise, TExpr, TVar>,
        TVariableManagement<TArg, TPremise, TExpr, TVar>,
        TArgumentExpressionQueries<TExpr>,
        TArgumentRoleState<TArg, TPremise, TExpr, TVar>,
        TArgumentEvaluation,
        TArgumentLifecycle<TArg, TPremise, TExpr, TVar>,
        TArgumentIdentity<TArg>,
        TDisplayable,
        THierarchicalChecksummable<"premises" | "variables">
{
    private argument: TOptionalChecksum<TArg>
    private premises: Map<string, PremiseEngine<TArg, TPremise, TExpr, TVar>>
    private variables: VariableManager<TVar>
    private claimLibrary: TClaimLookup<TClaim>
    private conclusionPremiseId: string | undefined
    private checksumConfig?: TCoreChecksumConfig
    private positionConfig?: TCorePositionConfig
    private engineBehavior: "assistive" | "permissive"
    private generateId: () => string
    private restoringFromSnapshot = false
    // Re-entrance guard for the AN post-mutation hook. Each premise's
    // mutation follow-up (`followUpWithNormalization`, set by
    // `wirePremiseEngine` wherever a premise engine is added) runs
    // `runAssistiveNormalization(this)` after every successful mutation
    // when `behavior === 'assistive'`. AN itself mutates premises
    // (removeExpression / reparentExpression / wrapInFormula), which
    // re-fires the follow-up. Without a guard the outer mutation would
    // trigger nested AN sweeps. The guard is
    // toggled by `_beginApplyAN()` / `_endApplyAN()` (see below); the
    // chokepoint is `applyANToFixedPoint` in
    // `src/lib/grammar/an-rules.ts`, so both
    // `runAssistiveNormalization` (post-hook) and `normalizeArgument`
    // (`engine.normalize()`) are covered by the same gate. The
    // accessor pair is `beginApplyAN()` / `endApplyAN()` below
    // (marked `@internal` — not part of the public API).
    private applyingAN = false
    // What assistive normalization has changed so far while it runs after a
    // mutation, composed in order; undefined when it is not running.
    private normalizationChanges:
        | TCoreChangeset<TExpr, TVar, TPremise, TArg>
        | undefined
    // How to undo what has changed so far during the edit now running, in the
    // order it changed; undefined when none is. See `undoingOnError`.
    private undos: TUndos | undefined
    // The map `notifySubscribers` last gave the listeners it is calling. It
    // is in `undos` while no edit of theirs is running.
    private listenerUndos: TUndos | undefined
    private cachedPremisesCollectionChecksum: string | null | undefined
    private cachedVariablesCollectionChecksum: string | null | undefined
    private expressionIndex: Map<string, string>
    private listeners = new Set<() => void>()
    // While above zero, `notifySubscribers` records that a notification is
    // owed instead of calling listeners; `holdNotifications` sends it once
    // when the outermost hold ends.
    private notificationHoldDepth = 0
    private notificationOwed = false
    // How many times listeners have been called. A failed edit compares it
    // with the count when the edit began to tell whether anyone was told
    // about a change it is taking back.
    private deliveries = 0
    private reactiveDirty: TReactiveDirtyFlags = {
        argument: true,
        variables: true,
        roles: true,
        premiseIds: new Set<string>(),
        allPremises: true,
    }
    private cachedReactiveSnapshot:
        | TReactiveSnapshot<TArg, TPremise, TExpr, TVar>
        | undefined
    // Counts the changes `markDirty` has seen. Paired with the combined
    // checksum it tells two versions of this argument apart even when their
    // checksums are equal.
    private revision = 0

    constructor(
        argument: TOptionalChecksum<TArg>,
        claimLibrary: TClaimLookup<TClaim>,
        options?: TLogicEngineOptions
    ) {
        super()
        const respondsTo = (argument as Record<string, unknown>).respondsTo as
            | TCoreArgumentReference
            | undefined
        if (respondsTo?.argumentId === argument.id) {
            throw new Error(
                `Argument "${argument.id}" cannot respond to itself.`
            )
        }
        // `respondsTo` is the engine's own, so it is copied in, and every
        // read hands out a copy (`withOwnRespondsTo`): a caller mutating the
        // object it built the engine from, or one it read back, must not
        // re-point the response past `setExtras` and `rebaseResponse`.
        this.argument = withOwnRespondsTo({ ...argument })
        this.claimLibrary = claimLibrary
        this.premises = new Map()
        this.checksumConfig = options?.checksumConfig
        this.positionConfig = options?.positionConfig
        this.engineBehavior = options?.behavior ?? "assistive"
        this.generateId = options?.generateId ?? defaultGenerateId
        this.variables = new VariableManager<TVar>({
            checksumConfig: this.checksumConfig,
            positionConfig: this.positionConfig,
            generateId: this.generateId,
        })
        this.expressionIndex = new Map()
        this.conclusionPremiseId = undefined
    }

    private createCircularityCheck(): (
        variableId: string,
        premiseId: string
    ) => boolean {
        return (variableId: string, targetPremiseId: string): boolean => {
            return wouldCreateCycle(
                this.asCycleContext(),
                variableId,
                targetPremiseId,
                new Set()
            )
        }
    }

    /**
     * The state the circularity check under `argument/` reads, built per call
     * and read once per call, as `asClaimVariableContext` is.
     */
    private asCycleContext(): TCycleContext<TArg, TPremise, TExpr, TVar> {
        return {
            variables: this.variables,
            premises: this.premises,
        }
    }

    private wireCircularityCheck(
        pm: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): void {
        pm.setCircularityCheck(this.createCircularityCheck())
    }

    private wireEmptyBoundPremiseCheck(
        pm: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): void {
        pm.setEmptyBoundPremiseCheck((variableId: string) => {
            const v = this.variables.getVariable(variableId)
            if (
                !v ||
                !isPremiseBound(v as unknown as TCorePropositionalVariable)
            )
                return false
            const bound = v as TPremiseBoundVariable
            // A premise in another argument is not held here, and a local
            // premise that shares its id is a different premise.
            if (bound.boundArgumentId !== this.argument.id) return false
            const boundPremise = this.premises.get(bound.boundPremiseId)
            return !boundPremise?.getRootExpressionId()
        })
    }

    /**
     * Connects a premise engine to this argument: the circularity and
     * empty-bound-premise checks, the source of known variable ids, the
     * argument-level validation run after each premise mutation, the
     * change notification, and the normalization follow-up. Every place
     * that adds a premise engine to `this.premises` calls this once.
     */
    private wirePremiseEngine(
        pe: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): void {
        this.wireCircularityCheck(pe)
        this.wireEmptyBoundPremiseCheck(pe)
        pe.setVariableIdsCallback(
            () => new Set(this.variables.toArray().map((v) => v.id))
        )
        this.wireArgumentValidation(pe)
        pe.setEditScope({
            run: (undo, edit) =>
                this.undoingOnError(edit, new Map([[pe, undo]])),
            // Listeners' undos run only if the edit they are told about
            // fails, so they cover no edit a listener makes.
            coversPremise: () =>
                this.undos !== this.listenerUndos &&
                (this.undos?.has(pe) ?? true),
        })
        const premiseId = pe.getId()
        pe.setOnMutate(() => {
            this.markDirty()
            this.reactiveDirty.premiseIds.add(premiseId)
            this.notifySubscribers()
        })
        pe.setMutationFollowUp((changes) =>
            this.followUpWithNormalization(changes)
        )
    }

    /**
     * Runs `edit`. If it throws, everything that changed in the argument
     * while it ran is put back, subscribers who heard about a change are
     * notified once after that, and the error is rethrown.
     *
     * Nothing is copied for this: an edit to a premise already copies that
     * premise, and one to the argument copies the whole argument, so the
     * edits made while `edit` runs hand over how to undo them when they
     * succeed. `undos` starts with the undo of `edit` itself, when it has
     * one.
     */
    private undoingOnError<T>(edit: () => T, undos: TUndos = new Map()): T {
        const enclosing = this.undos
        const normalizationChanges = this.normalizationChanges
        this.undos = undos
        let result: T
        try {
            result = edit()
        } catch (error) {
            this.undos = enclosing
            this.normalizationChanges = normalizationChanges
            this.holdNotifications(() => {
                // Latest first, so each finds the state it was made in.
                for (const undo of [...undos.values()].reverse()) undo()
            })
            throw error
        }
        this.undos = enclosing
        this.keepUndos(undos)
        return result
    }

    /**
     * Adds `undos` to those of the edit now running, if there is one. Only
     * the first for each key is kept, since it holds the earliest state, and
     * none after one for the whole argument, which covers all that follow.
     */
    private keepUndos(undos: TUndos): void {
        if (!this.undos) return
        for (const [changed, undo] of undos) {
            if (this.undos.has(this)) return
            if (!this.undos.has(changed)) this.undos.set(changed, undo)
        }
    }

    /** Copies the whole argument and returns how to put it back. */
    private captureUndo(): () => void {
        const snap = this.snapshot()
        const restore = {
            livePremises: new Map(this.premises),
            observed: this.captureObservableState(),
        }
        return () => this.rollbackInternal(snap, restore)
    }

    private wireArgumentValidation(
        pe: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): void {
        pe.setArgumentValidateCallback(() =>
            this.validateAfterPremiseMutation()
        )
    }

    private generateUniqueSymbol(): string {
        let n = this.premises.size - 1
        let candidate = `P${n}`
        while (this.variables.getVariableBySymbol(candidate) !== undefined) {
            n++
            candidate = `P${n}`
        }
        return candidate
    }

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    protected notifySubscribers(): void {
        if (this.notificationHoldDepth > 0) {
            this.notificationOwed = true
            return
        }
        this.deliveries++
        // What a listener edits gets undos of its own, apart from those of
        // the edit it is told about, so that its failed edits are undone
        // even when it catches the error.
        const enclosing = this.undos
        const enclosingListenerUndos = this.listenerUndos
        const undos: TUndos = new Map()
        this.undos = enclosing && undos
        this.listenerUndos = undos
        try {
            for (const listener of this.listeners) {
                listener()
            }
        } finally {
            this.undos = enclosing
            this.listenerUndos = enclosingListenerUndos
            this.keepUndos(undos)
        }
    }

    private captureObservableState(): TObservableState<
        TArg,
        TPremise,
        TExpr,
        TVar
    > {
        return {
            cachedReactiveSnapshot: this.cachedReactiveSnapshot,
            reactiveDirty: {
                ...this.reactiveDirty,
                premiseIds: new Set(this.reactiveDirty.premiseIds),
            },
            deliveries: this.deliveries,
            notificationOwed: this.notificationOwed,
        }
    }

    /**
     * Puts back what subscribers could see when `observed` was captured, and
     * notifies them only if a notification reached them since. Called with
     * notifications held, once the engine's state is the one it had then.
     */
    private restoreObservableState(
        observed: TObservableState<TArg, TPremise, TExpr, TVar>
    ): void {
        this.cachedReactiveSnapshot = observed.cachedReactiveSnapshot
        this.reactiveDirty = {
            ...observed.reactiveDirty,
            premiseIds: new Set(observed.reactiveDirty.premiseIds),
        }
        if (this.deliveries === observed.deliveries) {
            this.notificationOwed = observed.notificationOwed
        } else {
            this.notifySubscribers()
        }
    }

    /**
     * Run `fn` with listener notifications held back, then notify once if
     * anything inside asked to — also when `fn` throws, since its earlier
     * steps may already have changed the engine. Holds nest: only the
     * outermost one sends the notification.
     */
    private holdNotifications<T>(fn: () => T): T {
        this.notificationHoldDepth++
        try {
            return fn()
        } finally {
            this.notificationHoldDepth--
            if (this.notificationHoldDepth === 0 && this.notificationOwed) {
                this.notificationOwed = false
                this.notifySubscribers()
            }
        }
    }

    private finalizeChanges(
        collector: ChangeCollector<TExpr, TVar, TPremise, TArg>
    ): TCoreChangeset<TExpr, TVar, TPremise, TArg> {
        this.markDirty()
        const changes = collector.toChangeset()
        this.markReactiveDirty(changes)
        this.notifySubscribers()
        return changes
    }

    /**
     * Runs after every premise mutation, given the changeset it built. In
     * assistive behavior it runs normalization and returns the mutation's
     * changeset with what normalization changed composed onto it, so the
     * mutation reports everything the call changed. Returns undefined, which
     * leaves the mutation's own changeset in place, when normalization is
     * off or changed nothing. While normalization is running, the mutations
     * it makes arrive here too, and are collected rather than normalized
     * again.
     */
    private followUpWithNormalization(
        changes: TCoreChangeset<TExpr, TVar, TPremise, TArg>
    ): TCoreChangeset<TExpr, TVar, TPremise, TArg> | undefined {
        if (this.restoringFromSnapshot) return undefined
        if (this.normalizationChanges !== undefined) {
            this.normalizationChanges = composeChangesets(
                this.normalizationChanges,
                changes
            )
            return undefined
        }
        if (this.engineBehavior !== "assistive") return undefined
        this.normalizationChanges = {}
        let normalized: TCoreChangeset<TExpr, TVar, TPremise, TArg>
        try {
            runAssistiveNormalization(this)
            normalized = this.normalizationChanges
        } finally {
            this.normalizationChanges = undefined
        }
        if (Object.keys(normalized).length === 0) return undefined
        return this.withCurrentEntries(composeChangesets(changes, normalized))
    }

    /** Every added and modified entry, at its current value in this engine. */
    private withCurrentEntries(
        changes: TCoreChangeset<TExpr, TVar, TPremise, TArg>
    ): TCoreChangeset<TExpr, TVar, TPremise, TArg> {
        return withCurrentEntries(
            changes,
            (id) => {
                const pe = this.premises.get(this.expressionIndex.get(id) ?? "")
                pe?.flushChecksums()
                return pe?.getExpression(id)
            },
            (id) => this.premises.get(id)?.toPremiseData()
        )
    }

    private static readonly skipValidationResult: TInvariantValidationResult = {
        ok: true,
        violations: [],
    }

    private suppressPremiseValidation(): void {
        for (const pe of this.premises.values()) {
            pe.setArgumentValidateCallback(
                () => ArgumentEngine.skipValidationResult
            )
        }
    }

    private restorePremiseValidation(): void {
        for (const pe of this.premises.values()) {
            this.wireArgumentValidation(pe)
        }
    }

    protected withValidation<T>(fn: () => T): T {
        if (this.restoringFromSnapshot) {
            return fn()
        }
        const undo = this.captureUndo()
        // Suppress PremiseEngine-level validation during ArgumentEngine
        // mutations. The ArgumentEngine will do its own validation at the end.
        this.suppressPremiseValidation()
        try {
            return this.undoingOnError(
                () => {
                    const result = fn()
                    this.assertInvariants()
                    return result
                },
                new Map([[this, undo]])
            )
        } finally {
            this.restorePremiseValidation()
        }
    }

    private assertInvariants(): void {
        const validation = this.validateInvariants()
        if (!validation.ok) {
            throw new InvariantViolationError(validation.violations)
        }
    }

    public getSnapshot = (): TReactiveSnapshot<TArg, TPremise, TExpr, TVar> => {
        return this.buildReactiveSnapshot()
    }

    protected buildReactiveSnapshot(): TReactiveSnapshot<
        TArg,
        TPremise,
        TExpr,
        TVar
    > {
        const dirty = this.reactiveDirty
        const prev = this.cachedReactiveSnapshot

        if (
            prev &&
            !dirty.argument &&
            !dirty.variables &&
            !dirty.roles &&
            dirty.premiseIds.size === 0 &&
            !dirty.allPremises
        ) {
            return prev
        }

        const argument =
            dirty.argument || !prev
                ? this.currentArgumentEntry(prev?.argument)
                : prev.argument

        const variables =
            dirty.variables || !prev
                ? this.buildVariablesRecord()
                : prev.variables

        const roles =
            dirty.roles || !prev ? { ...this.getRoleState() } : prev.roles

        let premises: Record<string, TReactivePremiseSnapshot<TPremise, TExpr>>
        if (dirty.allPremises || !prev) {
            premises = this.buildAllPremisesRecord()
        } else {
            premises = { ...prev.premises }
            // Remove premises that no longer exist
            for (const id of Object.keys(premises)) {
                if (!this.premises.has(id)) {
                    delete premises[id]
                }
            }
            // Rebuild dirty premises
            for (const id of dirty.premiseIds) {
                const pm = this.premises.get(id)
                if (pm) {
                    premises[id] = this.buildPremiseRecord(pm)
                } else {
                    delete premises[id]
                }
            }
            // Add any new premises not yet in snapshot
            for (const [id, pm] of this.premises) {
                if (!(id in premises)) {
                    premises[id] = this.buildPremiseRecord(pm)
                }
            }
        }

        const snapshot: TReactiveSnapshot<TArg, TPremise, TExpr, TVar> = {
            argument,
            variables,
            premises,
            roles,
        }

        this.cachedReactiveSnapshot = snapshot
        this.reactiveDirty = {
            argument: false,
            variables: false,
            roles: false,
            premiseIds: new Set(),
            allPremises: false,
        }

        return snapshot
    }

    /**
     * The argument as `getArgument` reads it now, or `previous` when every
     * field is unchanged. Most edits mark the argument entry dirty because
     * they may move its checksums; when nothing in it moved, keeping the
     * previous object tells a consumer memoising on it that nothing changed.
     */
    private currentArgumentEntry(previous: TArg | undefined): TArg {
        const next = this.getArgument()
        return previous !== undefined && sameArgumentEntry(previous, next)
            ? previous
            : next
    }

    private buildVariablesRecord(): Record<string, TVar> {
        const result: Record<string, TVar> = {}
        for (const v of this.variables.toArray()) {
            result[v.id] = v
        }
        return result
    }

    private buildAllPremisesRecord(): Record<
        string,
        TReactivePremiseSnapshot<TPremise, TExpr>
    > {
        const result: Record<
            string,
            TReactivePremiseSnapshot<TPremise, TExpr>
        > = {}
        for (const [id, pm] of this.premises) {
            result[id] = this.buildPremiseRecord(pm)
        }
        return result
    }

    private buildPremiseRecord(
        pm: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): TReactivePremiseSnapshot<TPremise, TExpr> {
        const expressions: Record<string, TExpr> = {}
        for (const expr of pm.getExpressions()) {
            expressions[expr.id] = expr
        }
        return {
            premise: pm.toPremiseData(),
            expressions,
            rootExpressionId: pm.getRootExpressionId(),
        }
    }

    private markReactiveDirty(
        changes: TCoreChangeset<TExpr, TVar, TPremise, TArg>
    ): void {
        if (changes.variables) {
            this.reactiveDirty.variables = true
        }
        if (changes.roles) {
            this.reactiveDirty.roles = true
        }
        if (changes.expressions) {
            const allExprs = [
                ...changes.expressions.added,
                ...changes.expressions.modified,
                ...changes.expressions.removed,
            ]
            for (const expr of allExprs) {
                this.reactiveDirty.premiseIds.add(
                    (expr as unknown as { premiseId: string }).premiseId
                )
            }
        }
        if (changes.premises) {
            for (const p of [
                ...changes.premises.added,
                ...changes.premises.modified,
                ...changes.premises.removed,
            ]) {
                this.reactiveDirty.premiseIds.add(p.id)
            }
        }
    }

    /**
     * Current engine behavior setting. Controls whether the
     * auto-normalization (AN) rule set runs as a post-hook after every
     * successful Structural mutation. See the JSDoc on
     * `TLogicEngineOptions.behavior` for the full contract.
     *
     * @since 1.0.0
     */
    public get behavior(): "assistive" | "permissive" {
        return this.engineBehavior
    }

    /**
     * Access to the engine's ID generator function. Used by in-package
     * helpers that build new entity trees and need fresh IDs (e.g. the
     * `populateFromGrounding` factory in
     * `src/lib/grammar/populate-from.ts`). The generator is captured
     * once at construction (default `crypto.randomUUID`) and stays
     * immutable for the engine's lifetime; this accessor returns the
     * same function reference on every call.
     *
     * Replaces the prior `(engine as unknown as { generateId: () =>
     * string }).generateId` cast in `populate-from.ts`. The accessor is
     * marked `@internal` so it is not surfaced in generated API docs /
     * type bundles — the in-package factory callers are its intended
     * consumers; external programmatic-construction use cases should
     * supply their own generator rather than borrowing the engine's.
     *
     * @internal
     * @since 1.0.0
     */
    public get idGenerator(): () => string {
        return this.generateId
    }

    /**
     * Switches the engine's behavior at runtime. Going `permissive →
     * assistive` does **not** auto-run a global `normalize()` pass; the
     * UI is expected to prompt the user before invoking `normalize()`
     * explicitly.
     *
     * Behavior is enforced entirely via the AN post-mutation hook in
     * `runAssistiveNormalization`. Switching `permissive →
     * assistive` makes the next successful Structural mutation trigger
     * the AN pass; switching the other direction stops the AN pass
     * from running until the user opts back in.
     *
     * @since 1.0.0
     */
    public setBehavior(b: "assistive" | "permissive"): void {
        this.engineBehavior = b
    }

    /**
     * Acquire the AN re-entrance guard. Returns `true` iff the guard
     * was acquired (i.e. AN is not already running for this engine);
     * the caller is then obligated to call `endApplyAN()` after the
     * AN sweep. Returns `false` if AN is already in progress, in
     * which case the caller short-circuits to avoid nested AN
     * sweeps.
     *
     * Used by `applyANToFixedPoint` in `src/lib/grammar/an-rules.ts`
     * (the single chokepoint for both `runAssistiveNormalization`
     * and `normalizeArgument`). The post-mutation follow-up calls
     * `runAssistiveNormalization(this)` which delegates to
     * `applyANToFixedPoint`; AN's own mutations re-fire the follow-up,
     * which would otherwise recurse. This guard
     * breaks the recursion.
     *
     * @internal
     * @since 1.0.0
     */
    public beginApplyAN(): boolean {
        if (this.applyingAN) return false
        this.applyingAN = true
        return true
    }

    /**
     * Release the AN re-entrance guard. Pairs with `beginApplyAN()`.
     *
     * @internal
     * @since 1.0.0
     */
    public endApplyAN(): void {
        this.applyingAN = false
    }

    public getArgument(): TArg {
        this.flushChecksums()
        return {
            ...withOwnRespondsTo(this.argument),
            checksum: this.cachedMetaChecksum!,
            descendantChecksum: this.cachedDescendantChecksum!,
            combinedChecksum: this.cachedCombinedChecksum!,
        } as TArg
    }

    public getExtras(): Record<string, unknown> {
        const {
            id: _id,
            version: _version,
            checksum: _checksum,
            descendantChecksum: _descendantChecksum,
            combinedChecksum: _combinedChecksum,
            respondsTo: _respondsTo,
            ...extras
        } = this.argument as Record<string, unknown>
        return { ...extras }
    }

    public setExtras(
        extras: Record<string, unknown>
    ): TCoreMutationResult<
        Record<string, unknown>,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        // `respondsTo` is the engine's, like the id and version: an extras
        // update must neither drop it, which would turn a response into a
        // standard argument, nor add it, which would skip every guard a
        // response is built under.
        if ("respondsTo" in extras) {
            throw new Error(
                "respondsTo cannot be set through extras; it is fixed when the engine is built and changed only by rebasing a response."
            )
        }
        const {
            id,
            version,
            checksum,
            descendantChecksum,
            combinedChecksum,
            respondsTo,
        } = this.argument as Record<string, unknown>
        const previous = this.argument
        const next = {
            ...withoutUndefinedValues(extras),
            id,
            version,
            ...(respondsTo !== undefined ? { respondsTo } : {}),
            ...(checksum !== undefined ? { checksum } : {}),
            ...(descendantChecksum !== undefined ? { descendantChecksum } : {}),
            ...(combinedChecksum !== undefined ? { combinedChecksum } : {}),
        } as TOptionalChecksum<TArg>
        const observed = this.captureObservableState()
        const undo = (): void => {
            this.argument = previous
            this.markDirty()
            this.restoreObservableState(observed)
        }
        return this.undoingOnError(
            () => {
                this.argument = next
                this.markDirty()

                const collector = new ChangeCollector<
                    TExpr,
                    TVar,
                    TPremise,
                    TArg
                >()
                this.flushChecksums()
                collector.setArgument(this.getArgument())
                this.notifySubscribers()

                return {
                    result: this.getExtras(),
                    changes: collector.toChangeset(),
                }
            },
            new Map([["extras", undo]])
        )
    }

    public updateExtras(
        updates: Record<string, unknown>
    ): TCoreMutationResult<
        Record<string, unknown>,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        return this.setExtras({ ...this.getExtras(), ...updates })
    }

    public toDisplayString(): string {
        return renderArgumentDisplay(
            this.getArgument(),
            this.listSupportingPremises(),
            () => this.listPremises(),
            this.conclusionPremiseId
        )
    }

    public createPremise(): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremise(
        extras: Record<string, unknown> | undefined,
        symbol: string
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremise(
        extras: Record<string, unknown>,
        symbol?: string
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremise(options: {
        type?: "freeform" | "derivation"
        derivedClaimId?: string
        extras?: Record<string, unknown>
        symbol?: string
    }): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremise(
        arg1?:
            | Record<string, unknown>
            | {
                  type?: "freeform" | "derivation"
                  derivedClaimId?: string
                  extras?: Record<string, unknown>
                  symbol?: string
              },
        arg2?: string
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        return this.createPremiseWithId(
            this.generateId(),
            arg1 as Record<string, unknown> | undefined,
            arg2
        )
    }

    public createPremiseWithId(
        id: string,
        extras?: Record<string, unknown>,
        symbol?: string
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremiseWithId(
        id: string,
        options: {
            type?: "freeform" | "derivation"
            derivedClaimId?: string
            extras?: Record<string, unknown>
            symbol?: string
        }
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    >
    public createPremiseWithId(
        id: string,
        arg2?:
            | Record<string, unknown>
            | {
                  type?: "freeform" | "derivation"
                  derivedClaimId?: string
                  extras?: Record<string, unknown>
                  symbol?: string
              },
        arg3?: string
    ): TCoreMutationResult<
        PremiseEngine<TArg, TPremise, TExpr, TVar>,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        const options = parsePremiseArgs(arg2, arg3)
        return this.withValidation(() => {
            if (this.premises.has(id)) {
                throw new Error(`Premise "${id}" already exists.`)
            }

            // Derivation init flow — only when not restoring from snapshot.
            if (options.type === "derivation" && !this.restoringFromSnapshot) {
                if (!options.derivedClaimId) {
                    throw new InvariantViolationError([
                        {
                            code: CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID,
                            message: `${CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID}: createPremise with type "derivation" requires derivedClaimId`,
                            entityType: "premise",
                            entityId: id,
                            premiseId: id,
                        },
                    ])
                }
                const claim = this.claimLibrary.getCurrent(
                    options.derivedClaimId
                )
                if (!claim) {
                    throw new InvariantViolationError([
                        {
                            code: CREATE_DERIVATION_CLAIM_NOT_FOUND,
                            message: `${CREATE_DERIVATION_CLAIM_NOT_FOUND}: claim ${options.derivedClaimId} not found in claim library`,
                            entityType: "claim",
                            entityId: options.derivedClaimId,
                        },
                    ])
                }
            }

            const premiseType: "freeform" | "derivation" =
                options.type ?? "freeform"
            const premiseData: TOptionalChecksum<TPremise> =
                premiseType === "derivation" && options.derivedClaimId
                    ? ({
                          ...options.extras,
                          id,
                          argumentId: this.argument.id,
                          argumentVersion: this.argument.version,
                          type: "derivation" as const,
                          derivedClaimId: options.derivedClaimId,
                      } as unknown as TOptionalChecksum<TCoreDerivationPremise> as TOptionalChecksum<TPremise>)
                    : ({
                          ...options.extras,
                          id,
                          argumentId: this.argument.id,
                          argumentVersion: this.argument.version,
                          type: "freeform" as const,
                      } as TOptionalChecksum<TPremise>)
            const pm = new PremiseEngine<TArg, TPremise, TExpr, TVar>(
                premiseData,
                {
                    argument: this.argument,
                    variables: this.variables,
                    expressionIndex: this.expressionIndex,
                },
                {
                    checksumConfig: this.checksumConfig,
                    positionConfig: this.positionConfig,
                    generateId: this.generateId,
                }
            )
            this.premises.set(id, pm)
            this.wirePremiseEngine(pm)
            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            collector.addedPremise(pm.toPremiseData())
            this.markDirty()

            // A response has no conclusion, so its first premise is not made
            // one.
            if (this.conclusionPremiseId === undefined && !this.isResponse()) {
                this.conclusionPremiseId = id
                collector.setRoles(this.getRoleState())
            }

            // Auto-create a premise-bound variable for this premise
            if (!this.restoringFromSnapshot) {
                const autoSymbol = options.symbol ?? this.generateUniqueSymbol()
                const autoVariable = {
                    id: this.generateId(),
                    argumentId: this.argument.id,
                    argumentVersion: this.argument.version as number,
                    symbol: autoSymbol,
                    boundPremiseId: id,
                    boundArgumentId: this.argument.id,
                    boundArgumentVersion: this.argument.version as number,
                } as TOptionalChecksum<TPremiseBoundVariable>
                const withChecksum = this.storeNewVariable(
                    autoVariable as unknown as TOptionalChecksum<TVar>
                )
                collector.addedVariable(withChecksum)
                this.markAllPremisesDirty()
            }

            // Derivation init: add naked-Q root expression for the consequent variable.
            // Only runs when not restoring from snapshot.
            let appended: TCoreChangeset<TExpr, TVar, TPremise, TArg> = {}
            if (
                options.type === "derivation" &&
                options.derivedClaimId &&
                !this.restoringFromSnapshot
            ) {
                // A variable created here is recorded in this premise's own
                // changeset, not as a separate edit.
                const { variable: consequentVariable, created } =
                    this.findOrCreateClaimBoundVariable(options.derivedClaimId)
                if (created) {
                    collector.addedVariable(
                        consequentVariable as unknown as TVar
                    )
                    this.markAllPremisesDirty()
                }
                // Add the naked-Q root expression via appendExpression. Its
                // whole changeset is kept, including what normalization then
                // changed elsewhere.
                appended = pm.appendExpression(null, {
                    id: this.generateId(),
                    type: "variable" as const,
                    variableId: consequentVariable.id,
                    premiseId: id,
                    argumentId: this.argument.id,
                    argumentVersion: this.argument.version,
                } as unknown as import("./expression-manager.js").TExpressionWithoutPosition<TExpr>).changes
            }

            const changes = composeChangesets(
                this.finalizeChanges(collector),
                appended
            )
            return {
                result: pm,
                changes,
            }
        })
    }

    public removePremise(
        premiseId: string
    ): TCoreMutationResult<TPremise | undefined, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            const pm = this.premises.get(premiseId)
            if (!pm) return { result: undefined, changes: {} }
            const data = pm.toPremiseData()
            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            // The premise's expressions go with it: list them as removed and
            // drop them from the expression index.
            for (const expr of pm.getExpressions()) {
                collector.removedExpression(expr)
                this.expressionIndex.delete(expr.id)
            }
            this.premises.delete(premiseId)
            // A caller may still hold this premise engine; cut it off so an
            // edit through it cannot reach this argument's index or callbacks.
            pm.detach()
            collector.removedPremise(data)
            // Invariant guard: a non-empty argument always has a
            // conclusion designated. When the removed premise was
            // the conclusion AND other premises remain, atomically
            // reassign the role to the lowest-id remaining premise
            // rather than leaving conclusionPremiseId === undefined
            // (which would trip E-7). When the removed premise was the
            // conclusion AND no premises remain, the invariant is
            // vacuously satisfied — clear the role.
            //
            // Why lowest-id: core premises carry no `position` field
            // (sibling ordering at the premise level is server-side
            // metadata, typically by createdOn). Lowest-id is the only
            // core-knowable, deterministic, snapshot-stable selector
            // — sorting `listPremiseIds()` by lexicographic id matches
            // the engine's existing premise-enumeration order, so the
            // promoted premise is the one consumers will already think
            // of as "first" in any list view backed by `listPremises()`.
            // Consumers that want a different selector (e.g., server
            // ordering by `createdOn` or UI ordering by user-set
            // position) can opt out of this auto-reassign by issuing
            // their own `setConclusionPremise(...)` call immediately
            // after `removePremise(...)` — the post-mutation E-7 will
            // continue to pass because a conclusion stays designated
            // throughout.
            if (this.conclusionPremiseId === premiseId) {
                const remainingIds = Array.from(this.premises.keys()).sort(
                    (a, b) => a.localeCompare(b)
                )
                // A response promotes nothing: it has no conclusion to keep.
                if (remainingIds.length > 0 && !this.isResponse()) {
                    this.conclusionPremiseId = remainingIds[0]
                } else {
                    this.conclusionPremiseId = undefined
                }
                collector.setRoles(this.getRoleState())
            }
            // Cascade: remove variables bound to the deleted premise, keeping
            // everything each removal changed, not only what it removed.
            let changes = this.finalizeChanges(collector)
            for (const v of this.getVariablesBoundToPremise(premiseId)) {
                changes = composeChangesets(
                    changes,
                    this.removeVariableCore(v.id).changes
                )
            }
            return {
                result: data,
                changes,
            }
        })
    }

    /**
     * Points a derivation premise at another claim, keeping everything else
     * about it. See `TPremiseCrud.retargetDerivationPremise` for the full
     * contract.
     */
    public retargetDerivationPremise(
        premiseId: string,
        claimId: string
    ): TCoreMutationResult<TPremise, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            const pm = this.premises.get(premiseId)
            if (!pm) {
                throw new Error(`Premise "${premiseId}" does not exist.`)
            }
            if (pm.getPremiseType() !== "derivation") {
                throw new Error(
                    `Premise "${premiseId}" is not a derivation premise.`
                )
            }
            const claim = this.claimLibrary.getCurrent(claimId)
            if (!claim) {
                throw new InvariantViolationError([
                    {
                        code: CREATE_DERIVATION_CLAIM_NOT_FOUND,
                        message: `${CREATE_DERIVATION_CLAIM_NOT_FOUND}: claim ${claimId} not found in claim library`,
                        entityType: "claim",
                        entityId: claimId,
                    },
                ])
            }
            const previousClaimId = (
                pm.toPremiseData() as unknown as TCoreDerivationPremise
            ).derivedClaimId
            if (previousClaimId === claimId) {
                return { result: pm.toPremiseData(), changes: {} }
            }

            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            const consequentVariableId = this.unsharedConsequentVariableId(
                pm,
                previousClaimId
            )
            if (consequentVariableId !== undefined) {
                const updated = this.variables.updateVariable(
                    consequentVariableId,
                    {
                        claimId,
                        claimVersion: claim.version,
                    } as unknown as Partial<TVar>
                )
                if (updated) {
                    const withChecksum = this.attachVariableChecksum({
                        ...updated,
                    })
                    this.variables.removeVariable(consequentVariableId)
                    this.variables.addVariable(withChecksum)
                    collector.modifiedVariable(withChecksum)
                    this.markAllPremisesDirty()
                }
            }

            pm.setDerivedClaimId(claimId)
            pm.flushChecksums()
            const premiseData = pm.toPremiseData()
            collector.modifiedPremise(premiseData)
            return {
                result: premiseData,
                changes: this.finalizeChanges(collector),
            }
        })
    }

    /**
     * The id of the variable in a derivation premise's consequent slot, when
     * rebinding it to another claim cannot change anything but this premise:
     * it is claim-bound to `derivedClaimId`, and no expression other than
     * the consequent itself names it. Otherwise undefined.
     *
     * The consequent is the root when the root is a variable, or the
     * second of exactly two children under an `implies` or `iff` root —
     * the slot `validateDerivationStructure` and rule D-1 read.
     */
    private unsharedConsequentVariableId(
        pm: PremiseEngine<TArg, TPremise, TExpr, TVar>,
        derivedClaimId: string
    ): string | undefined {
        const root = pm.getRootExpression()
        if (root === undefined) return undefined
        let consequent: TExpr | undefined
        if (root.type === "variable") {
            consequent = root
        } else if (root.type === "operator") {
            const operator = (
                root as unknown as TCorePropositionalExpression<"operator">
            ).operator
            const children = pm.getChildExpressions(root.id)
            if (
                (operator === "implies" || operator === "iff") &&
                children.length === 2 &&
                children[1].type === "variable"
            ) {
                consequent = children[1]
            }
        }
        if (consequent === undefined) return undefined
        const variableId = (
            consequent as unknown as TCorePropositionalExpression<"variable">
        ).variableId
        const variable = this.variables.getVariable(variableId) as
            | TCorePropositionalVariable
            | undefined
        if (
            variable === undefined ||
            !isClaimBound(variable) ||
            variable.claimId !== derivedClaimId
        ) {
            return undefined
        }
        for (const premise of this.listPremises()) {
            for (const expression of premise.getExpressions()) {
                if (
                    expression.id !== consequent.id &&
                    expression.type === "variable" &&
                    (
                        expression as unknown as TCorePropositionalExpression<"variable">
                    ).variableId === variableId
                ) {
                    return undefined
                }
            }
        }
        return variableId
    }

    public getPremise(
        premiseId: string
    ): PremiseEngine<TArg, TPremise, TExpr, TVar> | undefined {
        return this.premises.get(premiseId)
    }

    public hasPremise(premiseId: string): boolean {
        return this.premises.has(premiseId)
    }

    public listPremiseIds(): string[] {
        return Array.from(this.premises.keys()).sort((a, b) =>
            a.localeCompare(b)
        )
    }

    public listPremises(): PremiseEngine<TArg, TPremise, TExpr, TVar>[] {
        return this.listPremiseIds()
            .map((id) => this.premises.get(id))
            .filter(
                (pm): pm is PremiseEngine<TArg, TPremise, TExpr, TVar> =>
                    pm !== undefined
            )
    }

    /**
     * Throws unless the variable names this engine's argument id and
     * version, checking the id first. The messages are part of what
     * callers see, so they must not change.
     */
    private assertVariableInThisArgument(variable: {
        argumentId: string
        argumentVersion: number
    }): void {
        if (variable.argumentId !== this.argument.id) {
            throw new Error(
                `Variable argumentId "${variable.argumentId}" does not match engine argument ID "${this.argument.id}".`
            )
        }
        if (variable.argumentVersion !== this.argument.version) {
            throw new Error(
                `Variable argumentVersion "${variable.argumentVersion}" does not match engine argument version "${this.argument.version}".`
            )
        }
    }

    /**
     * Computes the variable's checksum and adds it to the variable manager.
     * Returns the stored variable. Records no change and marks nothing
     * dirty; each caller does that itself.
     */
    private storeNewVariable(variable: TOptionalChecksum<TVar>): TVar {
        const withChecksum = this.attachVariableChecksum({ ...variable })
        this.variables.addVariable(withChecksum)
        return withChecksum
    }

    /**
     * Stores a new variable and returns it with a changeset listing it as
     * added, after marking every premise dirty. The shared ending of the
     * public methods that add one variable.
     */
    private addNewVariable(
        variable: TOptionalChecksum<TVar>
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        const withChecksum = this.storeNewVariable(variable)
        const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
        collector.addedVariable(withChecksum)
        this.markAllPremisesDirty()
        const changes = this.finalizeChanges(collector)
        return {
            result: withChecksum,
            changes,
        }
    }

    public addVariable(
        variable: TOptionalChecksum<TClaimBoundVariable> &
            Record<string, unknown>
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            // Only claim-bound variables may be added via addVariable.
            // Premise-bound variables must use bindVariableToPremise.
            if (
                !isClaimBound(variable as unknown as TCorePropositionalVariable)
            ) {
                throw new Error(
                    "addVariable only accepts claim-bound variables. Use bindVariableToPremise for premise-bound variables."
                )
            }
            this.assertVariableInThisArgument(variable)
            // Validate claim reference
            if (
                !this.claimLibrary.get(variable.claimId, variable.claimVersion)
            ) {
                throw new Error(
                    `Claim "${variable.claimId}" version ${variable.claimVersion} does not exist in the claim library.`
                )
            }
            return this.addNewVariable(
                variable as unknown as TOptionalChecksum<TVar>
            )
        })
    }

    /**
     * Ensures a claim-bound variable for the given claim exists in this
     * argument. If one already exists, returns it. Otherwise creates a new
     * claim-bound variable with a fresh UUID, the current version of the claim
     * from the ClaimLibrary, and an auto-generated symbol.
     *
     * @throws InvariantViolationError(CLAIM_NOT_FOUND) when the claim is not in
     *         the library.
     *
     * @since 0.11.0
     */
    public ensureClaimBoundVariable(claimId: string): TClaimBoundVariable {
        const { variable, created } =
            this.findOrCreateClaimBoundVariable(claimId)
        if (!created) return variable
        const observed = this.captureObservableState()
        const undo = (): void => {
            this.variables.removeVariable(variable.id)
            this.markAllPremisesDirty()
            this.markDirty()
            this.restoreObservableState(observed)
        }
        return this.undoingOnError(
            () => {
                // A created variable is an edit like any other: the
                // argument's cached checksums, its reactive snapshot and its
                // subscribers all have to hear of it.
                this.markDirty()
                this.reactiveDirty.variables = true
                this.notifySubscribers()
                return variable
            },
            new Map([[undo, undo]])
        )
    }

    /**
     * Returns the first claim-bound variable for `claimId`, or creates one
     * with the claim's current version and an unused symbol. Records
     * nothing: the caller decides how the creation is reported.
     */
    private findOrCreateClaimBoundVariable(claimId: string): {
        variable: TClaimBoundVariable
        created: boolean
    } {
        // Return existing claim-bound variable if one is already bound to this claim.
        const existing = this.variables
            .toArray()
            .find(
                (v) =>
                    isClaimBound(v as unknown as TCorePropositionalVariable) &&
                    (v as unknown as TClaimBoundVariable).claimId === claimId
            )
        if (existing) {
            return {
                variable: existing as unknown as TClaimBoundVariable,
                created: false,
            }
        }

        // Verify the claim exists in the library.
        const currentClaim = this.claimLibrary.getCurrent(claimId)
        if (!currentClaim) {
            throw new InvariantViolationError([
                {
                    code: CLAIM_NOT_FOUND,
                    message: `${CLAIM_NOT_FOUND}: Claim ${claimId} not found in claim library`,
                    entityType: "claim",
                    entityId: claimId,
                },
            ])
        }

        const rawVariable: TOptionalChecksum<TClaimBoundVariable> &
            Record<string, unknown> = {
            id: this.generateId(),
            argumentId: this.argument.id,
            argumentVersion: this.argument.version,
            symbol: this.generateUniqueSymbol(),
            claimId,
            claimVersion: currentClaim.version,
        }

        const withChecksum = this.storeNewVariable(
            rawVariable as unknown as TOptionalChecksum<TVar>
        )
        this.markAllPremisesDirty()
        return {
            variable: withChecksum as unknown as TClaimBoundVariable,
            created: true,
        }
    }

    public bindVariableToPremise(
        variable: TOptionalChecksum<TPremiseBoundVariable> &
            Record<string, unknown>
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            this.assertVariableInThisArgument(variable)
            if (variable.boundArgumentId !== this.argument.id) {
                throw new Error(
                    `Cross-argument bindings are not supported. boundArgumentId "${variable.boundArgumentId}" does not match engine argument ID "${this.argument.id}".`
                )
            }
            if (!this.premises.has(variable.boundPremiseId)) {
                throw new Error(
                    `Bound premise "${variable.boundPremiseId}" does not exist in this argument.`
                )
            }
            return this.addNewVariable(
                variable as unknown as TOptionalChecksum<TVar>
            )
        })
    }

    /** Adds a premise-bound variable that references a premise in a different argument. */
    public bindVariableToExternalPremise(
        variable: TOptionalChecksum<TPremiseBoundVariable> &
            Record<string, unknown>
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            this.assertVariableInThisArgument(variable)
            if (variable.boundArgumentId === this.argument.id) {
                throw new Error(
                    `boundArgumentId matches this engine's argument — use bindVariableToPremise for internal bindings.`
                )
            }
            if (
                !this.canBind(
                    variable.boundArgumentId,
                    variable.boundArgumentVersion
                )
            ) {
                throw new Error(
                    `Binding to argument "${variable.boundArgumentId}" version ${variable.boundArgumentVersion} is not allowed.`
                )
            }
            return this.addNewVariable(
                variable as unknown as TOptionalChecksum<TVar>
            )
        })
    }

    /**
     * Adds an expression-bound variable to a response: a variable that stands
     * for one expression of the argument the response answers, either its
     * truth (`boundAspect: "statement"`) or whether its step holds
     * (`"inference"`). Only a response may hold one, and it binds only into
     * the argument and version named by `respondsTo`. A variable with the same
     * referent — the same expression and aspect — is returned instead of a
     * second one being added.
     */
    public bindVariableToExpression(
        variable: TOptionalChecksum<TExpressionBoundVariable> &
            Record<string, unknown>
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            this.assertVariableInThisArgument(variable)
            const respondsTo = this.getRespondsTo()
            if (respondsTo === undefined) {
                throw new Error(
                    `Argument "${this.argument.id}" is not a response; only a response binds variables to another argument's expressions.`
                )
            }
            // Loading keeps what was stored, so that rules E-9 and E-10 can
            // report it: dropping a variable here would leave an expression
            // already restored pointing at nothing.
            if (!this.restoringFromSnapshot) {
                if (
                    variable.boundArgumentId !== respondsTo.argumentId ||
                    variable.boundArgumentVersion !== respondsTo.argumentVersion
                ) {
                    throw new Error(
                        `A response binds only into the argument it answers, "${respondsTo.argumentId}" version ${respondsTo.argumentVersion}.`
                    )
                }
                const existing = this.findExpressionBinding(
                    variable.boundArgumentId,
                    variable.boundExpressionId,
                    variable.boundAspect
                )
                if (existing !== undefined) {
                    return { result: existing, changes: {} }
                }
            }
            if (
                !this.canBind(
                    variable.boundArgumentId,
                    variable.boundArgumentVersion
                )
            ) {
                throw new Error(
                    `Binding to argument "${variable.boundArgumentId}" version ${variable.boundArgumentVersion} is not allowed.`
                )
            }
            return this.addNewVariable(
                variable as unknown as TOptionalChecksum<TVar>
            )
        })
    }

    /** The argument this response answers, or `undefined` for a standard argument. */
    public getRespondsTo(): TCoreArgumentReference | undefined {
        const respondsTo = (this.argument as Record<string, unknown>)
            .respondsTo as TCoreArgumentReference | null | undefined
        return respondsTo == null ? undefined : { ...respondsTo }
    }

    private findExpressionBinding(
        boundArgumentId: string,
        boundExpressionId: string,
        boundAspect: TBoundAspect
    ): TVar | undefined {
        return this.variables.toArray().find((v) => {
            const base = v as unknown as TCorePropositionalVariable
            return (
                isExpressionBound(base) &&
                base.boundArgumentId === boundArgumentId &&
                base.boundExpressionId === boundExpressionId &&
                base.boundAspect === boundAspect
            )
        })
    }

    /**
     * Moves a response to a newer version of the argument it answers.
     *
     * The classification is computed again here, as `classifyBindings`
     * computes it, from `targetFrom`, `targetTo` and `options`. Then:
     * - `respondsTo` becomes `targetTo`;
     * - every `unchanged` binding is re-pointed to `targetTo`;
     * - every `changed` or `removed` binding takes its decision from
     *   `decisions.bindings`: `keep` re-points it to the same expression,
     *   `retarget` to another expression of `targetTo` in the same aspect,
     *   and `drop` removes it with every premise its entry lists;
     * - the response's claim-bound variables are left alone, whether or not
     *   either version uses their claims.
     *
     * Before returning, it checks that every expression-bound variable is
     * bound to `targetTo` and names an expression present there, and that
     * `validateLinks` against `targetTo` reports no fault, by code, variable
     * and expression, that it did not report before. Any failure undoes the
     * whole rebase. The changeset holds the argument with its new
     * `respondsTo` and every variable re-pointed, added or removed.
     *
     * @returns The classification the rebase acted on.
     * @throws When this argument is not a response, or the snapshots are not
     * versions of the argument it answers; when `canBind` refuses `targetTo`;
     * when a changed or removed binding has no decision, or a decision names
     * a variable needing none; when a removed binding is kept; when a
     * retarget names an expression absent from `targetTo`; when a keep or
     * retarget would bind an expression another variable already binds in
     * the same aspect; or when the check above fails.
     */
    public rebaseResponse(
        targetFrom: TArgumentEngineSnapshot,
        targetTo: TArgumentEngineSnapshot,
        decisions: TRebaseDecisions,
        options: TClassifyBindingsOptions = {}
    ): TCoreMutationResult<
        TBindingClassificationResult,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        return this.withValidation(() => {
            const self = this as unknown as ArgumentEngine
            const toId = targetTo.argument.id
            const toVersion = targetTo.argument.version
            if (!this.canBind(toId, toVersion)) {
                throw new Error(
                    `Binding to argument "${toId}" version ${toVersion} is not allowed.`
                )
            }
            const resolved = resolveRebase(
                self,
                targetFrom,
                targetTo,
                decisions,
                options
            )
            const answered = this.getRespondsTo()!
            const faultsBefore = linkFaultKeys(
                self,
                answered.argumentVersion === targetFrom.argument.version
                    ? targetFrom
                    : targetTo
            )

            let changes: TCoreChangeset<TExpr, TVar, TPremise, TArg> = {}
            for (const premiseId of resolved.dropPremiseIds) {
                if (!this.premises.has(premiseId)) continue
                changes = composeChangesets(
                    changes,
                    this.removePremise(premiseId).changes
                )
            }
            for (const variableId of resolved.dropVariableIds) {
                changes = composeChangesets(
                    changes,
                    this.removeVariableCore(variableId).changes
                )
            }

            this.argument = {
                ...this.argument,
                respondsTo: { argumentId: toId, argumentVersion: toVersion },
            } as TOptionalChecksum<TArg>
            this.markDirty()

            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            for (const [variableId, expressionId] of resolved.repoint) {
                collector.modifiedVariable(
                    this.repointExpressionBinding(
                        variableId,
                        expressionId,
                        toVersion
                    )
                )
            }
            this.markAllPremisesDirty()
            collector.setArgument(this.getArgument())
            changes = composeChangesets(
                changes,
                this.finalizeChanges(collector)
            )

            assertRebased(self, targetTo, faultsBefore)
            return { result: resolved.classification, changes }
        })
    }

    /**
     * Binds an expression-bound variable to another expression and version
     * of the argument the response answers. The only path that changes these
     * fields: `updateVariable` refuses them.
     */
    private repointExpressionBinding(
        variableId: string,
        boundExpressionId: string,
        boundArgumentVersion: number
    ): TVar {
        const updated = this.variables.updateVariable(variableId, {
            boundExpressionId,
            boundArgumentVersion,
        } as unknown as Partial<TVar>)
        if (updated === undefined) {
            throw new Error(`Variable "${variableId}" does not exist.`)
        }
        const withChecksum = this.attachVariableChecksum({ ...updated })
        this.variables.removeVariable(variableId)
        this.variables.addVariable(withChecksum)
        return withChecksum
    }

    /** Adds a premise-bound variable that references another argument's conclusion premise. */
    public bindVariableToArgument(
        variable: Omit<
            TOptionalChecksum<TPremiseBoundVariable>,
            "boundPremiseId"
        > &
            Record<string, unknown>,
        conclusionPremiseId: string
    ): TCoreMutationResult<TVar, TExpr, TVar, TPremise, TArg> {
        return this.bindVariableToExternalPremise({
            ...variable,
            boundPremiseId: conclusionPremiseId,
        } as TOptionalChecksum<TPremiseBoundVariable> & Record<string, unknown>)
    }

    public updateVariable(
        variableId: string,
        updates: Record<string, unknown>
    ): TCoreMutationResult<TVar | undefined, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            const existing = this.variables.getVariable(variableId)
            if (!existing) {
                return { result: undefined, changes: {} }
            }

            const existingVar =
                existing as unknown as TCorePropositionalVariable
            const updatesObj = updates

            // Reject binding-type conversion
            const expressionBindingFields = [
                "boundExpressionId",
                "boundAspect",
            ] as const
            if (isExpressionBound(existingVar)) {
                // A link is re-pointed only by rebasing the response, which
                // keeps it on the version the response answers.
                for (const f of [
                    ...expressionBindingFields,
                    "boundArgumentId",
                    "boundArgumentVersion",
                    "boundPremiseId",
                    "claimId",
                    "claimVersion",
                ] as const) {
                    if (updatesObj[f] !== undefined) {
                        throw new Error(
                            `Cannot set "${f}" on an expression-bound variable. Rebase the response to re-point it.`
                        )
                    }
                }
            } else if (isClaimBound(existingVar)) {
                const premiseBoundFields = [
                    "boundPremiseId",
                    "boundArgumentId",
                    "boundArgumentVersion",
                    ...expressionBindingFields,
                ] as const
                for (const f of premiseBoundFields) {
                    if (updatesObj[f] !== undefined) {
                        throw new Error(
                            `Cannot set "${f}" on a claim-bound variable. Delete and re-create to change binding type.`
                        )
                    }
                }
                // Validate: claimId and claimVersion must be provided together
                const hasClaimId = updatesObj.claimId !== undefined
                const hasClaimVersion = updatesObj.claimVersion !== undefined
                if (hasClaimId !== hasClaimVersion) {
                    throw new Error(
                        "claimId and claimVersion must be provided together."
                    )
                }
                // Validate claim reference if provided
                if (hasClaimId && hasClaimVersion) {
                    if (
                        !this.claimLibrary.get(
                            updatesObj.claimId as string,
                            updatesObj.claimVersion as number
                        )
                    ) {
                        throw new Error(
                            `Claim "${String(updatesObj.claimId)}" version ${String(updatesObj.claimVersion)} does not exist in the claim library.`
                        )
                    }
                }
            } else if (isPremiseBound(existingVar)) {
                const claimBoundFields = [
                    "claimId",
                    "claimVersion",
                    ...expressionBindingFields,
                ] as const
                for (const f of claimBoundFields) {
                    if (updatesObj[f] !== undefined) {
                        throw new Error(
                            `Cannot set "${f}" on a premise-bound variable. Delete and re-create to change binding type.`
                        )
                    }
                }
                // Validate boundPremiseId if provided
                if (updatesObj.boundPremiseId !== undefined) {
                    const newPremiseId = updatesObj.boundPremiseId as string
                    if (!this.premises.has(newPremiseId)) {
                        throw new Error(
                            `Bound premise "${newPremiseId}" does not exist in this argument.`
                        )
                    }
                }
            }

            const updated = this.variables.updateVariable(
                variableId,
                updates as Partial<TVar>
            )
            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            if (updated) {
                const withChecksum = this.attachVariableChecksum({
                    ...updated,
                })
                // Re-store with updated checksum so VariableManager always holds
                // variables with correct checksums.
                this.variables.removeVariable(variableId)
                this.variables.addVariable(withChecksum)
                collector.modifiedVariable(withChecksum)
                this.markAllPremisesDirty()
                const changes = this.finalizeChanges(collector)
                return {
                    result: withChecksum,
                    changes,
                }
            }
            return {
                result: undefined,
                changes: collector.toChangeset(),
            }
        })
    }

    private removeVariableCore(
        variableId: string
    ): TCoreMutationResult<TVar | undefined, TExpr, TVar, TPremise, TArg> {
        const variable = this.variables.getVariable(variableId)
        if (!variable) {
            return { result: undefined, changes: {} }
        }

        // Cascade: delete referencing expressions in every premise, keeping
        // everything each deletion changed, not only what it removed.
        let cascade: TCoreChangeset<TExpr, TVar, TPremise, TArg> = {}
        for (const pm of this.listPremises()) {
            cascade = composeChangesets(
                cascade,
                pm.deleteExpressionsUsingVariable(variableId).changes
            )
        }

        this.variables.removeVariable(variableId)
        const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
        collector.removedVariable(variable)
        this.markAllPremisesDirty()
        const changes = composeChangesets(
            cascade,
            this.finalizeChanges(collector)
        )
        return {
            result: variable,
            changes,
        }
    }

    public removeVariable(
        variableId: string
    ): TCoreMutationResult<TVar | undefined, TExpr, TVar, TPremise, TArg> {
        return this.withValidation(() => {
            return this.removeVariableCore(variableId)
        })
    }

    public getVariables(): TVar[] {
        return this.variables.toArray()
    }

    public getVariable(variableId: string): TVar | undefined {
        return this.variables.getVariable(variableId)
    }

    /**
     * Look up a claim by `(id, version)` in the engine's claim library.
     * Returns `undefined` if the claim is not present. Exposed for
     * repair primitives and other tooling that needs to inspect a
     * claim's `type` discriminator at a particular version pinned by
     * a claim-bound variable.
     *
     * @since 1.0.0
     */
    public getClaim(claimId: string, claimVersion: number): TClaim | undefined {
        return this.claimLibrary.get(claimId, claimVersion)
    }

    public hasVariable(variableId: string): boolean {
        return this.variables.hasVariable(variableId)
    }

    public getVariableBySymbol(symbol: string): TVar | undefined {
        return this.variables.getVariableBySymbol(symbol)
    }

    public buildVariableIndex<K>(keyFn: (v: TVar) => K): Map<K, TVar> {
        const map = new Map<K, TVar>()
        for (const v of this.variables.toArray()) {
            map.set(keyFn(v), v)
        }
        return map
    }

    public getVariablesBoundToPremise(premiseId: string): TVar[] {
        return this.variables.toArray().filter((v) => {
            const base = v as unknown as TCorePropositionalVariable
            return (
                isPremiseBound(base) &&
                base.boundArgumentId === this.argument.id &&
                base.boundPremiseId === premiseId
            )
        })
    }

    public getExpression(expressionId: string): TExpr | undefined {
        const premiseId = this.expressionIndex.get(expressionId)
        if (premiseId === undefined) return undefined
        return this.premises.get(premiseId)?.getExpression(expressionId)
    }

    public hasExpression(expressionId: string): boolean {
        return this.expressionIndex.has(expressionId)
    }

    public getExpressionPremiseId(expressionId: string): string | undefined {
        return this.expressionIndex.get(expressionId)
    }

    public findPremiseByExpressionId(
        expressionId: string
    ): PremiseEngine<TArg, TPremise, TExpr, TVar> | undefined {
        const premiseId = this.expressionIndex.get(expressionId)
        if (premiseId === undefined) return undefined
        return this.premises.get(premiseId)
    }

    public getAllExpressions(): TExpr[] {
        const all: TExpr[] = []
        for (const pe of this.listPremises()) {
            all.push(...pe.getExpressions())
        }
        return all.sort((a, b) => a.id.localeCompare(b.id))
    }

    public getExpressionsByVariableId(variableId: string): TExpr[] {
        const result: TExpr[] = []
        for (const pe of this.listPremises()) {
            const refIds = pe.getReferencedVariableIds()
            if (!refIds.has(variableId)) continue
            for (const expr of pe.getExpressions()) {
                if (
                    expr.type === "variable" &&
                    expr.variableId === variableId
                ) {
                    result.push(expr)
                }
            }
        }
        return result
    }

    public listRootExpressions(): TExpr[] {
        const roots: TExpr[] = []
        for (const pe of this.listPremises()) {
            const root = pe.getRootExpression()
            if (root) roots.push(root)
        }
        return roots
    }

    /**
     * Patches application-specific fields onto an expression across all
     * premises, then marks the expression and its ancestors dirty so the
     * next checksum flush recomputes from the patched values.
     *
     * This is the public API for consumers that need to attach app-level
     * metadata (e.g. `creatorId`, `createdOn`) to expressions synthesized
     * by the engine's auto-normalization. It resolves the owning premise
     * internally, replaces the expression with a patched copy, and marks it
     * dirty — callers cannot patch without marking (stale checksum) or mark
     * without patching (no-op). An expression object read before the call
     * keeps its old fields; read it again to see the new ones. The argument
     * then treats the patch as a change like any other: its cached checksums
     * are recomputed on the next read, its reactive snapshot is rebuilt for
     * that premise, its subscribers are notified, and a patch that fails is
     * undone. A field whose value is `undefined` is
     * **deleted** rather than assigned, so clearing one restores the shape and
     * the checksum the entity had before it was set.
     *
     * @param expressionId - The ID of the expression to patch.
     * @param fields - Fields to merge into the expression.
     * @throws If no expression with the given ID exists.
     *
     * @since 2.3.1
     */
    public patchExpressionAppFields(
        expressionId: string,
        fields: Partial<TExpr>
    ): void {
        const pm = this.findPremiseByExpressionId(expressionId)
        if (!pm) {
            throw new Error(
                `Expression "${expressionId}" not found in any premise.`
            )
        }
        const previous = pm.getExpression(expressionId)!
        const observed = this.captureObservableState()
        const undo = (): void => {
            pm.replaceExpression(previous)
            this.markDirty()
            this.restoreObservableState(observed)
        }
        this.undoingOnError(
            () => {
                pm.patchAndMarkExpression(expressionId, fields)
                // The premise marks only itself, so the argument records the
                // change as any other premise mutation does: the premise's
                // checksums are brought up to date before anyone is told,
                // then the argument's cached checksums and revision, its
                // reactive snapshot, and its subscribers.
                pm.flushChecksums()
                this.markDirty()
                this.reactiveDirty.premiseIds.add(pm.getId())
                this.notifySubscribers()
            },
            new Map([[undo, undo]])
        )
    }

    /**
     * Construct (or no-op on) the per-claim derivation premise's
     * antecedent from a citation lookup. Factory + naked-Q-only:
     *
     *  - 0 connections → no-op (naked-Q stays).
     *  - 1 connection → `IMPLIES(citation-var, Q)`.
     *  - ≥ 2 connections → `IMPLIES(OR(c1, …, cn), Q)`. In
     *    `'assistive'` mode the per-mutation AN-1 post-hook inserts a
     *    formula buffer between IMPLIES and OR; in `'permissive'` the
     *    OR sits directly under IMPLIES (a P-1 violation surfaces via
     *    `validate('presentable')`).
     *
     * **No throw on already-populated.** Per the Structural-only
     * mutation throw rule, if the target derivation premise is not in
     * the naked-Q form the factory returns `{ kind: 'no-op', state:
     * <existing> }` without mutating. UI/caller is responsible for
     * explicit user consent + clearing the antecedent via a repair
     * primitive before re-calling. Preserves the no-changes-without-
     * consent principle.
     *
     * Throws only when no derivation premise exists for the given
     * `derivedClaimId` (legitimate entity-not-found Structural check).
     *
     * @since 1.0.0
     */
    public populateFromCitations<
        TConn extends TCoreClaimConnection = TCoreClaimConnection,
    >(
        derivedClaimId: string,
        citationLookup: TClaimConnectionLookup<TConn>
    ): TPopulateResult {
        return this.holdNotifications(() =>
            populateFromGroundingImpl(this, derivedClaimId, citationLookup)
        )
    }

    /**
     * Mirror of `populateFromCitations` for axiom connections. Same
     * factory contract: naked-Q-only, no throw on already-populated.
     *
     * @since 1.0.0
     */
    public populateFromAxioms<
        TConn extends TCoreClaimConnection = TCoreClaimConnection,
    >(
        derivedClaimId: string,
        axiomLookup: TClaimConnectionLookup<TConn>
    ): TPopulateResult {
        return this.holdNotifications(() =>
            populateFromGroundingImpl(this, derivedClaimId, axiomLookup)
        )
    }

    /**
     * Repair primitive: resolve E-3 violations by deleting each
     * unresolvable claim- or premise-bound variable, cascading the
     * removal across all premises. Returns the violations resolved
     * (for UX confirmation / undo / "we made N changes" feedback).
     *
     * **User-initiated; never auto-runs.** Respects `behavior`: in
     * `'assistive'` mode, the AN post-hook fires after each cascade
     * mutation; in `'permissive'` no AN runs.
     *
     * @since 1.0.0
     */
    public removeUnresolvableVariables(): readonly TViolation[] {
        return removeUnresolvableVariablesImpl(this)
    }

    /**
     * Repair primitive: resolve E-1 violations (operators with < 2
     * children) by running the AN-3 cleanup pass globally. Returns the
     * violations resolved. The repair is non-meaning-changing — it
     * only removes empty operators and promotes single-child operators
     * — but lives alongside `normalize()` so the UI can present a
     * focused "Remove N orphan operators" action with a precise return
     * value.
     *
     * **User-initiated; never auto-runs.** Bypasses `behavior` —
     * cleanup runs even in permissive mode (the user has already
     * accepted the action by clicking the repair button).
     *
     * @since 1.0.0
     */
    public removeOrphanOperators(): readonly TViolation[] {
        return removeOrphanOperatorsImpl(this)
    }

    /**
     * Repair primitive: resolve E-6 violations (claim has > 1
     * derivation premise) by keeping one premise per `derivedClaimId`
     * and deleting the rest. Strategy controls which premise is kept:
     *
     *  - `'keep-first'` (default): keep the premise with the
     *    lexicographically smallest id; delete the rest. Deterministic
     *    and snapshot-stable.
     *  - `'keep-largest-antecedent'`: keep the premise whose antecedent
     *    subtree has the most claim-bound variable expressions; tie-break
     *    by id.
     *
     * **User-initiated; never auto-runs.** Respects `behavior`.
     *
     * @since 1.0.0
     */
    public removeDuplicateDerivationPremises(
        strategy: "keep-first" | "keep-largest-antecedent" = "keep-first"
    ): readonly TViolation[] {
        return removeDuplicateDerivationPremisesImpl(this, strategy)
    }

    /**
     * Repair primitive: resolve D-3 violations (mixed-grounding
     * antecedent — axioms + citations in one derivation) by deleting
     * every axiom-bound variable expression from the offending
     * antecedent subtree. The remaining citation-bound variables stay,
     * giving the derivation a homogeneous citation-grounded antecedent.
     *
     * **User-initiated; never auto-runs.** Respects `behavior`. In
     * `'assistive'` mode, AN may collapse a resulting single-child OR
     * via AN-3; in `'permissive'` the OR may persist with one child
     * (a downstream D-2 violation — follow up with
     * `removeOrphanOperators()` if desired).
     *
     * @since 1.0.0
     */
    public dropAxiomsFromMixedAntecedent(): readonly TViolation[] {
        return dropAxiomsFromMixedAntecedentImpl(this)
    }

    /**
     * Global normalize pass. Runs the AN rule set
     * (AN-1..AN-4) everywhere it can fire, converging the argument
     * toward `tier` (defaults to `'presentable'`).
     *
     * `normalize` is non-destructive in the logical-meaning sense — it
     * does not delete variables, change claim references, or modify
     * operator semantics. Recovery from Evaluable or Derivable violations
     * requires user intent and is exposed via the repair primitives.
     *
     * Every AN rule currently targets a Presentable invariant, so calls
     * with `tier` ∈ {'structural', 'evaluable', 'derivable'} are
     * effectively no-ops. The parameter is reserved so a future
     * submit/finalize gate can add lower-tier rules without an API break.
     *
     * **Bypasses `behavior`.** `normalize()` is user-initiated (the UI
     * invokes it after the user confirms a Tidy / Normalize action), so
     * cleanup runs regardless of whether the engine is in `'assistive'`
     * or `'permissive'` mode. The engine's `behavior` setting is not
     * mutated by this call.
     *
     * If it throws, the argument is left as it was before the call.
     *
     * @since 1.0.0
     */
    public normalize(tier: TGrammarTier = "presentable"): void {
        this.undoingOnError(() => normalizeArgument(this, tier))
    }

    // Normalization is reached via `engine.normalize(tier?)`, which
    // routes through the four native AN passes in
    // `src/lib/grammar/an-rules.ts`. There is no per-engine
    // `normalizeAllExpressions` wrapper and no per-premise
    // `pe.normalizeExpressions()`.

    public getRoleState(): TCoreArgumentRoleState {
        return {
            ...(this.conclusionPremiseId !== undefined
                ? { conclusionPremiseId: this.conclusionPremiseId }
                : {}),
        }
    }

    public setConclusionPremise(
        premiseId: string
    ): TCoreMutationResult<
        TCoreArgumentRoleState,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        return this.withValidation(() => {
            if (this.isResponse()) {
                throw new Error(
                    `Argument "${this.argument.id}" is a response, and a response has no conclusion.`
                )
            }
            const premise = this.premises.get(premiseId)
            if (!premise) {
                throw new Error(`Premise "${premiseId}" does not exist.`)
            }
            this.conclusionPremiseId = premiseId
            const roles = this.getRoleState()
            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            collector.setRoles(roles)
            const changes = this.finalizeChanges(collector)
            return {
                result: roles,
                changes,
            }
        })
    }

    public clearConclusionPremise(): TCoreMutationResult<
        TCoreArgumentRoleState,
        TExpr,
        TVar,
        TPremise,
        TArg
    > {
        return this.withValidation(() => {
            // Invariant guard: a non-empty argument always has a
            // conclusion designated. If premises exist, this call
            // is a no-op rather than a state change — the caller's
            // intent ("remove the conclusion designation") is structurally
            // incompatible with the premise count, and the only way to
            // legitimately leave a non-empty argument without a
            // conclusion is to remove every premise first. Returning the
            // current (unchanged) role state with an empty changeset
            // keeps the shared-helper call site that asks for "supporting"
            // on a fresh-argument first-premise from breaking E-7
            // post-mutation — the engine simply refuses to clear, the
            // first premise keeps its auto-assigned conclusion role,
            // and the post-mutation state is `1 premise / that premise
            // is the conclusion`, which satisfies the invariant.
            //
            // When there are zero premises the call clears the role —
            // clearing on an empty argument is fine because the
            // invariant ("non-empty argument has a conclusion") is
            // vacuously satisfied.
            //
            // A response is the exception: it has no conclusion, so clearing
            // one it was stored with (reported by E-8) is always allowed.
            if (this.premises.size > 0 && !this.isResponse()) {
                return {
                    result: this.getRoleState(),
                    changes: {},
                }
            }
            this.conclusionPremiseId = undefined
            const roles = this.getRoleState()
            const collector = new ChangeCollector<TExpr, TVar, TPremise, TArg>()
            collector.setRoles(roles)
            const changes = this.finalizeChanges(collector)
            return {
                result: roles,
                changes,
            }
        })
    }

    public getConclusionPremise():
        | PremiseEngine<TArg, TPremise, TExpr, TVar>
        | undefined {
        if (this.conclusionPremiseId === undefined) {
            return undefined
        }
        return this.premises.get(this.conclusionPremiseId)
    }

    public listSupportingPremises(): PremiseEngine<
        TArg,
        TPremise,
        TExpr,
        TVar
    >[] {
        if (this.isResponse()) {
            return this.listPremises().filter((pm) => !this.isLinkPremise(pm))
        }
        return this.listPremises().filter(
            (pm) => pm.isInference() && pm.getId() !== this.conclusionPremiseId
        )
    }

    /**
     * Whether this argument is a response: it carries `respondsTo`, the
     * argument it answers pinned to one version, and has no conclusion.
     */
    public isResponse(): boolean {
        return this.getRespondsTo() !== undefined
    }

    /**
     * Whether a premise of a response is a link: its whole content is one
     * variable expression, or `NOT` over one, whose variable is bound to an
     * expression of the argument the response answers.
     */
    private isLinkPremise(
        premise: PremiseEngine<TArg, TPremise, TExpr, TVar>
    ): boolean {
        return (
            readLink(
                premise.getId(),
                premise.getExpressions(),
                (id) =>
                    this.variables.getVariable(id) as unknown as
                        | TCorePropositionalVariable
                        | undefined
            ) !== undefined
        )
    }

    public snapshot(): TArgumentEngineSnapshot<TArg, TPremise, TExpr, TVar> {
        this.flushChecksums()
        return {
            argument: {
                ...withOwnRespondsTo(this.argument),
                checksum: this.cachedMetaChecksum!,
                descendantChecksum: this.cachedDescendantChecksum!,
                combinedChecksum: this.cachedCombinedChecksum!,
            } as TArg,
            variables: this.variables.snapshot(),
            premises: this.listPremises().map((pe) => pe.snapshot()),
            ...(this.conclusionPremiseId !== undefined
                ? { conclusionPremiseId: this.conclusionPremiseId }
                : {}),
            config: {
                checksumConfig: serializeChecksumConfig(this.checksumConfig),
                positionConfig: this.positionConfig,
                // `behavior` is intentionally omitted from the snapshot.
                // Consumers re-supply it at restore time via
                // `new ArgumentEngine(...)` options or `setBehavior()`;
                // a restored engine defaults to `'assistive'`. The fork
                // path (`forkArgumentEngine` / `PropositCore.forkArgument`)
                // explicitly threads the source engine's `behavior` into
                // the forked engine's config (see `fork.ts`), so fork
                // callers don't lose the setting. All P-1 / AN behavior
                // is driven by `engine.behavior` + the AN post-mutation
                // hook.
            } as TLogicEngineOptions,
        }
    }

    /** Creates a new ArgumentEngine from a previously captured snapshot. */
    public static fromSnapshot<
        TArg extends TCoreArgument = TCoreArgument,
        TPremise extends TCorePremise = TCorePremise,
        TExpr extends TCorePropositionalExpression =
            TCorePropositionalExpression,
        TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
        TClaim extends TCoreClaim = TCoreClaim,
    >(
        snapshot: TArgumentEngineSnapshot<TArg, TPremise, TExpr, TVar>,
        claimLibrary: TClaimLookup<TClaim>,
        checksumVerification?: "ignore" | "strict",
        generateId?: () => string
    ): ArgumentEngine<TArg, TPremise, TExpr, TVar, TClaim> {
        const engine = new ArgumentEngine<TArg, TPremise, TExpr, TVar, TClaim>(
            snapshot.argument,
            claimLibrary,
            snapshot.config
                ? {
                      ...snapshot.config,
                      checksumConfig: normalizeChecksumConfig(
                          snapshot.config.checksumConfig
                      ),
                      generateId: generateId ?? snapshot.config.generateId,
                  }
                : generateId
                  ? { generateId }
                  : undefined
        )
        engine.restoringFromSnapshot = true
        engine.variables.resetFromSnapshot({
            variables: [],
            config: engine.restoredVariableConfig(snapshot, generateId),
        })
        // Restore premises first (premise-bound variables reference them)
        for (const premiseSnap of snapshot.premises) {
            const pe = PremiseEngine.fromSnapshot<TArg, TPremise, TExpr, TVar>(
                premiseSnap,
                snapshot.argument,
                engine.variables,
                engine.expressionIndex,
                generateId
            )
            engine.premises.set(pe.getId(), pe)
            engine.wirePremiseEngine(pe)
        }
        assertOneReferenceKind(
            snapshot.variables
                .variables as unknown as TCorePropositionalVariable[]
        )
        // Restore claim-bound variables first, then premise-bound variables
        for (const v of snapshot.variables.variables) {
            if (isClaimBound(v as unknown as TCorePropositionalVariable)) {
                engine.addVariable(
                    v as unknown as TOptionalChecksum<TClaimBoundVariable>
                )
            }
        }
        for (const v of snapshot.variables.variables) {
            if (isPremiseBound(v as unknown as TCorePropositionalVariable)) {
                const pbv = v as unknown as TPremiseBoundVariable
                if (pbv.boundArgumentId === engine.argument.id) {
                    engine.bindVariableToPremise(
                        v as unknown as TOptionalChecksum<TPremiseBoundVariable>
                    )
                } else {
                    engine.bindVariableToExternalPremise(
                        v as unknown as TOptionalChecksum<TPremiseBoundVariable>
                    )
                }
            }
        }
        for (const v of snapshot.variables.variables) {
            if (isExpressionBound(v as unknown as TCorePropositionalVariable)) {
                engine.bindVariableToExpression(
                    v as unknown as TOptionalChecksum<TExpressionBoundVariable>
                )
            }
        }
        // Restore conclusion role (don't use setConclusionPremise to avoid auto-assign logic)
        engine.conclusionPremiseId = snapshot.conclusionPremiseId

        engine.restoringFromSnapshot = false

        // No post-load normalization. The snapshot loads as-is; any
        // lower-tier (Evaluable / Derivable / Presentable) violations
        // are queryable post-load via `engine.validate(tier)`.

        if (checksumVerification === "strict") {
            engine.flushChecksums()
            verifySnapshotChecksums(engine, snapshot)
        }

        // Load-time invariant validation covers no grammar rule: P-1 and
        // the other lower-tier rules surface via `engine.validate(tier)`
        // post-load. Non-grammar invariants (schema conformance,
        // reference integrity, conclusion ref, circularity, etc.)
        // still throw at load time, routed through the public
        // `validateInvariants()` method.
        const loadValidation = engine.validateInvariants()
        if (!loadValidation.ok) {
            throw new InvariantViolationError(loadValidation.violations)
        }

        return engine
    }

    /**
     * Creates a new ArgumentEngine from flat arrays of entities, as typically
     * stored in a relational database. Expressions are grouped by their
     * `premiseId` field and loaded in BFS order (roots first, then children
     * of already-added nodes) to satisfy parent-existence requirements.
     */
    public static fromData<
        TArg extends TCoreArgument = TCoreArgument,
        TPremise extends TCorePremise = TCorePremise,
        TExpr extends TCorePropositionalExpression =
            TCorePropositionalExpression,
        TVar extends TCorePropositionalVariable = TCorePropositionalVariable,
        TClaim extends TCoreClaim = TCoreClaim,
    >(
        argument: TOptionalChecksum<TArg>,
        claimLibrary: TClaimLookup<TClaim>,
        variables: TOptionalChecksum<TVar>[],
        premises: TOptionalChecksum<TPremise>[],
        expressions: TExpressionInput<TExpr>[],
        roles: TCoreArgumentRoleState,
        config?: TLogicEngineOptions,
        checksumVerification?: "ignore" | "strict"
    ): ArgumentEngine<TArg, TPremise, TExpr, TVar, TClaim> {
        const normalizedConfig = config
            ? {
                  ...config,
                  checksumConfig: normalizeChecksumConfig(
                      config.checksumConfig
                  ),
              }
            : undefined
        const engine = new ArgumentEngine<TArg, TPremise, TExpr, TVar, TClaim>(
            argument,
            claimLibrary,
            normalizedConfig
        )
        engine.restoringFromSnapshot = true

        assertOneReferenceKind(
            variables as unknown as TCorePropositionalVariable[]
        )
        // Register claim-bound variables first (no dependencies)
        for (const v of variables) {
            if (isClaimBound(v as unknown as TCorePropositionalVariable)) {
                engine.addVariable(
                    v as unknown as TOptionalChecksum<TClaimBoundVariable>
                )
            }
        }

        // Create premises (premise-bound variables reference them)
        const premiseEngines = new Map<
            string,
            PremiseEngine<TArg, TPremise, TExpr, TVar>
        >()
        for (const premise of premises) {
            // Restoration shape: every sibling property on the row that isn't
            // an entity-id or hierarchical-checksum field is a project extra.
            // Pull `type` / `derivedClaimId` out explicitly and pass the rest
            // under the typed-bag's `extras` slot so they survive the parser.
            // Passing the row directly would trip the typed-bag heuristic
            // on `type: string` and drop every sibling.
            const {
                id: _id,
                argumentId: _argumentId,
                argumentVersion: _argumentVersion,
                checksum: _checksum,
                descendantChecksum: _descendantChecksum,
                combinedChecksum: _combinedChecksum,
                type,
                derivedClaimId,
                ...siblingExtras
            } = premise as unknown as Record<string, unknown>
            const { result: pe } = engine.createPremiseWithId(premise.id, {
                type: type as "freeform" | "derivation" | undefined,
                derivedClaimId: derivedClaimId as string | undefined,
                extras: siblingExtras,
            })
            premiseEngines.set(premise.id, pe)
        }

        // Register premise-bound variables (depend on premises)
        for (const v of variables) {
            if (isPremiseBound(v as unknown as TCorePropositionalVariable)) {
                const pbv = v as unknown as TPremiseBoundVariable
                if (pbv.boundArgumentId === engine.argument.id) {
                    engine.bindVariableToPremise(
                        v as unknown as TOptionalChecksum<TPremiseBoundVariable>
                    )
                } else {
                    engine.bindVariableToExternalPremise(
                        v as unknown as TOptionalChecksum<TPremiseBoundVariable>
                    )
                }
            }
        }
        for (const v of variables) {
            if (isExpressionBound(v as unknown as TCorePropositionalVariable)) {
                engine.bindVariableToExpression(
                    v as unknown as TOptionalChecksum<TExpressionBoundVariable>
                )
            }
        }

        // Group expressions by premiseId
        const exprsByPremise = new Map<string, TExpressionInput<TExpr>[]>()
        for (const expr of expressions) {
            const premiseId = (expr as unknown as { premiseId: string })
                .premiseId
            let group = exprsByPremise.get(premiseId)
            if (!group) {
                group = []
                exprsByPremise.set(premiseId, group)
            }
            group.push(expr)
        }

        // Add expressions via loadExpressions, which loads them as-is
        // without grammar checks.
        for (const [premiseId, pe] of premiseEngines) {
            const premiseExprs = exprsByPremise.get(premiseId) ?? []
            pe.loadExpressions(premiseExprs)
        }

        // Set roles (override auto-assignment). A response stored with a
        // conclusion keeps it as stored, so that rule E-8 can report it;
        // `setConclusionPremise` would refuse it.
        if (roles.conclusionPremiseId !== undefined) {
            if (engine.isResponse()) {
                engine.conclusionPremiseId = roles.conclusionPremiseId
            } else {
                engine.setConclusionPremise(roles.conclusionPremiseId)
            }
        }

        engine.restoringFromSnapshot = false

        // No post-load normalization. See the matched note in
        // `fromSnapshot` above. Load is non-mutating; lower-tier
        // violations surface via `engine.validate(tier)`.

        if (checksumVerification === "strict") {
            engine.flushChecksums()
            verifyDataChecksums(engine, argument, variables, premises)
        }

        // Load-time invariant validation (see matched comment in
        // `fromSnapshot` above). Non-grammar invariants still throw at
        // load; lower-tier grammar violations surface post-load via
        // `engine.validate(tier)`, routed through the public
        // `validateInvariants()` method.
        const loadValidation = engine.validateInvariants()
        if (!loadValidation.ok) {
            throw new InvariantViolationError(loadValidation.violations)
        }

        return engine
    }

    public rollback(
        snapshot: TArgumentEngineSnapshot<TArg, TPremise, TExpr, TVar>
    ): void {
        // Held, so a rollback that is itself rejected and undone tells no one.
        this.holdNotifications(() => {
            // A snapshot can fail to load partway, after premises were
            // detached and the variable store emptied, so any error from the
            // restore is undone the same way as a failed check.
            this.undoingOnError(
                () => {
                    this.rollbackInternal(snapshot)
                    this.assertInvariants()
                },
                new Map([[this, this.captureUndo()]])
            )
        })
    }

    /**
     * Puts the engine back to `snapshot` in place: the variable store, the
     * expression index and every premise engine whose premise is in the
     * snapshot stay the same objects, so references callers hold keep
     * working. A premise engine whose premise the snapshot lacks is
     * detached. `livePremises`, when given, records the premise engines that
     * were live when the snapshot was taken; they are preferred, so a
     * premise an edit removed or replaced comes back as the object the
     * caller held before it. `observed`, when given, is what subscribers
     * could see when that snapshot was taken: since the restored engine is
     * exactly that state, its cached reactive snapshot is put back, and
     * subscribers are notified only if a notification reached them since.
     */
    private rollbackInternal(
        snapshot: TArgumentEngineSnapshot<TArg, TPremise, TExpr, TVar>,
        options: {
            livePremises?: Map<
                string,
                PremiseEngine<TArg, TPremise, TExpr, TVar>
            >
            observed?: TObservableState<TArg, TPremise, TExpr, TVar>
        } = {}
    ): void {
        this.holdNotifications(() => {
            const { livePremises, observed } = options
            const reused = new Map<
                string,
                PremiseEngine<TArg, TPremise, TExpr, TVar>
            >()
            for (const premiseSnap of snapshot.premises) {
                const id = premiseSnap.premise.id
                const pe = livePremises?.get(id) ?? this.premises.get(id)
                if (pe) reused.set(id, pe)
            }
            // Detach what does not survive before anything shared changes,
            // so each keeps the variables as they were when it left.
            const kept = new Set(reused.values())
            for (const pe of [
                ...this.premises.values(),
                ...(livePremises?.values() ?? []),
            ]) {
                if (!kept.has(pe)) pe.detach()
            }

            this.argument = withOwnRespondsTo({ ...snapshot.argument })
            this.checksumConfig = normalizeChecksumConfig(
                snapshot.config?.checksumConfig
            )
            this.positionConfig = snapshot.config?.positionConfig
            this.variables.resetFromSnapshot({
                variables: snapshot.variables.variables,
                config: this.restoredVariableConfig(snapshot),
            })
            this.expressionIndex.clear()
            this.premises = new Map()
            for (const premiseSnap of snapshot.premises) {
                const existing = reused.get(premiseSnap.premise.id)
                // The snapshot's own id generator where it carries one; a
                // snapshot that went through JSON has none, so the engine's
                // own is used.
                const premiseGenerateId =
                    premiseSnap.config?.generateId ?? this.generateId
                let pe: PremiseEngine<TArg, TPremise, TExpr, TVar>
                if (existing) {
                    existing.resetFromSnapshot(
                        premiseSnap,
                        this.argument,
                        this.variables,
                        this.expressionIndex,
                        premiseGenerateId
                    )
                    pe = existing
                } else {
                    pe = PremiseEngine.fromSnapshot<
                        TArg,
                        TPremise,
                        TExpr,
                        TVar
                    >(
                        premiseSnap,
                        this.argument,
                        this.variables,
                        this.expressionIndex,
                        premiseGenerateId
                    )
                }
                this.premises.set(pe.getId(), pe)
            }
            this.conclusionPremiseId = snapshot.conclusionPremiseId
            for (const pe of this.premises.values()) {
                this.wirePremiseEngine(pe)
            }
            this.markDirty()
            if (observed) {
                this.restoreObservableState(observed)
                return
            }
            this.reactiveDirty = {
                argument: true,
                variables: true,
                roles: true,
                premiseIds: new Set(),
                allPremises: true,
            }
            this.notifySubscribers()
        })
    }

    /**
     * The configuration of a variable store restored from `snapshot`, the
     * same for `fromSnapshot` and a rollback. The store never generates ids,
     * so a `generateId` is only carried along for the next snapshot to
     * report: the one given, else the snapshot's own, else none. Reporting
     * the engine's instead would put a function into the snapshot of an
     * engine restored from plain data.
     */
    private restoredVariableConfig(
        snapshot: TArgumentEngineSnapshot<TArg, TPremise, TExpr, TVar>,
        generateId = snapshot.variables.config?.generateId
    ): TLogicEngineOptions {
        return {
            checksumConfig: this.checksumConfig,
            positionConfig: this.positionConfig,
            ...(generateId ? { generateId } : {}),
        }
    }

    public getCollectionChecksum(
        name: "premises" | "variables"
    ): string | null {
        if (this.checksumDirty) {
            this.flushChecksums()
        }
        return name === "premises"
            ? this.cachedPremisesCollectionChecksum!
            : this.cachedVariablesCollectionChecksum!
    }

    public flushChecksums(): void {
        const config = this.checksumConfig

        // 1. Flush all premise checksums (which flush expression checksums)
        for (const pe of this.listPremises()) {
            pe.flushChecksums()
        }

        // 2. Compute argument meta checksum (entity fields + role state MERGED)
        const argumentFields = resolveChecksumFields(config, "argumentFields")
        const roleFields =
            config?.roleFields ?? DEFAULT_CHECKSUM_CONFIG.roleFields!
        const mergedFields = new Set([...argumentFields, ...roleFields])
        const mergedEntity = {
            ...(this.argument as unknown as Record<string, unknown>),
            ...(this.getRoleState() as unknown as Record<string, unknown>),
        }
        this.cachedMetaChecksum = entityChecksum(mergedEntity, mergedFields)

        // 3. Compute collection checksums
        const premiseEntries = this.listPremises()
        if (premiseEntries.length > 0) {
            const premiseMap: Record<string, string> = {}
            for (const pe of premiseEntries) {
                premiseMap[pe.getId()] = pe.combinedChecksum()
            }
            this.cachedPremisesCollectionChecksum = computeHash(
                canonicalSerialize(premiseMap)
            )
        } else {
            this.cachedPremisesCollectionChecksum = null
        }

        const vars = this.variables.toArray()
        if (vars.length > 0) {
            const varMap: Record<string, string> = {}
            for (const v of vars) {
                varMap[v.id] = v.checksum
            }
            this.cachedVariablesCollectionChecksum = computeHash(
                canonicalSerialize(varMap)
            )
        } else {
            this.cachedVariablesCollectionChecksum = null
        }

        // 4. Compute descendant checksum (exclude null collections)
        const collectionMap: Record<string, string> = {}
        if (this.cachedPremisesCollectionChecksum !== null) {
            collectionMap.premises = this.cachedPremisesCollectionChecksum
        }
        if (this.cachedVariablesCollectionChecksum !== null) {
            collectionMap.variables = this.cachedVariablesCollectionChecksum
        }
        this.cachedDescendantChecksum =
            Object.keys(collectionMap).length > 0
                ? computeHash(canonicalSerialize(collectionMap))
                : null

        // 5. Compute combined checksum
        this.cachedCombinedChecksum =
            this.cachedDescendantChecksum === null
                ? this.cachedMetaChecksum
                : computeHash(
                      this.cachedMetaChecksum + this.cachedDescendantChecksum
                  )

        this.checksumDirty = false
    }

    private markDirty(): void {
        this.revision++
        this.checksumDirty = true
        // The reactive snapshot's argument entry carries the checksums
        // cleared below, so it is rebuilt whenever they are.
        this.reactiveDirty.argument = true
        this.cachedMetaChecksum = undefined
        this.cachedDescendantChecksum = undefined
        this.cachedCombinedChecksum = undefined
        this.cachedPremisesCollectionChecksum = undefined
        this.cachedVariablesCollectionChecksum = undefined
    }

    /** Invalidate all premise checksums (e.g. after variable changes). */
    private markAllPremisesDirty(): void {
        for (const pm of this.listPremises()) {
            pm.markDirty()
        }
    }

    private attachVariableChecksum(v: TOptionalChecksum<TVar>): TVar {
        const fields = resolveChecksumFields(
            this.checksumConfig,
            "variableFields"
        )
        return {
            ...v,
            checksum: entityChecksum(
                v as unknown as Record<string, unknown>,
                fields
            ),
        } as TVar
    }

    public collectReferencedVariables(): {
        variableIds: string[]
        byId: Record<string, { symbol: string; premiseIds: string[] }>
        bySymbol: Record<
            string,
            { variableIds: string[]; premiseIds: string[] }
        >
    } {
        return collectArgumentReferencedVariablesStandalone(
            this.asValidationContext()
        )
    }

    private validateAfterPremiseMutation(): TInvariantValidationResult {
        return validateAfterPremiseMutationStandalone(
            this.asValidationContext()
        )
    }

    /**
     * Four-tier grammar validation. Returns the union of
     * violations from Structural up through `tier` — `'structural'`
     * returns S-rule violations only, `'evaluable'` returns S + E,
     * `'derivable'` returns S + E + D, `'presentable'` returns the full
     * union. Empty array means the argument is at the requested tier
     * or stricter. Never throws on grammar issues.
     *
     * For the invariant sweep (schema conformance, reference integrity,
     * ownership, conclusion ref, circularity, checksums) use
     * {@link validateInvariants} instead.
     */
    public validate(tier: TGrammarTier): readonly TViolation[] {
        return validateGrammar(tier, this.asGrammarValidatorContext())
    }

    /**
     * Invariant sweep — schema conformance, reference integrity,
     * ownership, conclusion-ref + circularity, checksum stability, and
     * per-premise validation. Returns a `TInvariantValidationResult`.
     * Used internally by mutation-rollback and snapshot-load paths and
     * exposed publicly for library-wide invariant checks (see
     * `ArgumentLibrary.validate` and `PropositCore.validate`).
     *
     * Distinct from {@link validate}, which runs the four-tier grammar
     * validator (`Structural ⊇ Evaluable ⊇ Derivable ⊇ Presentable`)
     * and returns a `readonly TViolation[]`. The two are
     * complementary — grammar tiers cover AST-shape rules; this method
     * covers schema/reference/structural-bookkeeping invariants that
     * sit outside the tier hierarchy.
     *
     * @since 1.0.0
     */
    public validateInvariants(): TInvariantValidationResult {
        return validateArgumentStandalone(this.asValidationContext())
    }

    /**
     * Construct the pure-data `TValidatorContext` consumed by the
     * grammar-tier validators. Claims are gathered by walking the
     * engine's claim-bound variables and looking each one up in the
     * claim library — the `TClaimLookup` contract doesn't expose
     * iteration, so we materialize the referenced subset only.
     */
    private asGrammarValidatorContext(): TGrammarValidatorContext {
        const argument = this.getArgument() as unknown as TCoreArgument
        const premises: TCorePremise[] = []
        const expressions: TCorePropositionalExpression[] = []
        for (const pe of this.listPremises()) {
            premises.push(pe.toPremiseData() as unknown as TCorePremise)
            expressions.push(
                ...(pe.getExpressions() as unknown as TCorePropositionalExpression[])
            )
        }
        const variables =
            this.variables.toArray() as unknown as TCorePropositionalVariable[]

        // Gather referenced claims via claim-bound variables. Duplicate
        // (id, version) pairs are deduped via a Set on the composite key.
        const seen = new Set<string>()
        const claims: TCoreClaim[] = []
        for (const v of variables) {
            if (!isClaimBound(v)) continue
            const cb = v as unknown as TClaimBoundVariable
            const key = `${cb.claimId}:${cb.claimVersion}`
            if (seen.has(key)) continue
            seen.add(key)
            const claim = this.claimLibrary.get(cb.claimId, cb.claimVersion)
            if (claim !== undefined) {
                claims.push(claim as unknown as TCoreClaim)
            }
        }

        return {
            argument,
            premises,
            expressions,
            variables,
            claims,
            roleState: this.getRoleState(),
        }
    }

    public validateEvaluability(): TCoreValidationResult {
        const base = validateArgumentEvaluabilityStandalone(
            this.asValidationContext()
        )
        const derivationIssues = this.collectDerivationStructureIssues()
        if (derivationIssues.length === 0) return base
        return makeValidationResult([...base.issues, ...derivationIssues])
    }

    /**
     * Returns the derivation-specific subset of `validateEvaluability` checks.
     * Apps can pre-check derivation premise structures before invoking the full
     * evaluation pipeline.
     *
     * Violations carry the underlying `DERIVATION_STRUCTURE_INVALID` code
     * (per the derivation-validation utility). A naked-Q derivation
     * premise is a valid Derivable state and is skipped by evaluation
     * rather than thrown.
     *
     * @since 0.11.0
     */
    public validateDerivationStructures(): TInvariantValidationResult {
        const violations: TInvariantValidationResult["violations"] = []
        for (const { violation } of this.collectDerivationViolations()) {
            violations.push(violation)
        }
        return { ok: violations.length === 0, violations }
    }

    private collectDerivationStructureIssues(): TCoreValidationResult["issues"] {
        const issues: TCoreValidationResult["issues"] = []
        for (const { violation } of this.collectDerivationViolations()) {
            issues.push(
                makeErrorIssue({
                    code: "DERIVATION_STRUCTURE_INVALID",
                    message: violation.message,
                    premiseId: violation.entityId,
                })
            )
        }
        return issues
    }

    private *collectDerivationViolations(): Iterable<{
        violation: TInvariantValidationResult["violations"][number]
    }> {
        const allVars =
            this.variables.toArray() as unknown as TCorePropositionalVariable[]
        for (const premise of this.listPremises()) {
            const premiseData = premise.toPremiseData()
            if (premiseData.type !== "derivation") continue
            const derivationPremise =
                premiseData as unknown as TCoreDerivationPremise
            const exprs =
                premise.getExpressions() as unknown as TCorePropositionalExpression[]
            const subResult = validateDerivationStructure(
                derivationPremise,
                exprs,
                allVars
            )
            for (const violation of subResult.violations) {
                yield { violation }
            }
        }
    }

    private asValidationContext(): TArgumentValidationContext {
        return {
            argumentId: this.argument.id,
            argumentVersion: this.argument.version,
            conclusionPremiseId: this.conclusionPremiseId,
            getArgument: () => this.getArgument() as unknown as TCoreArgument,
            getVariables: () =>
                this.variables.toArray() as unknown as TCorePropositionalVariable[],
            listPremises: () =>
                this.listPremises() as unknown as TValidatablePremise[],
            hasPremise: (premiseId) => this.premises.has(premiseId),
            lookupClaim: (claimId, claimVersion) =>
                this.claimLibrary.get(claimId, claimVersion),
            flushAndGetChecksumDeltas: () => {
                const savedMeta = this.cachedMetaChecksum
                const savedDescendant = this.cachedDescendantChecksum
                const savedCombined = this.cachedCombinedChecksum
                this.flushChecksums()
                return {
                    savedMeta,
                    savedDescendant,
                    savedCombined,
                    currentMeta: this.cachedMetaChecksum,
                    currentDescendant: this.cachedDescendantChecksum,
                    currentCombined: this.cachedCombinedChecksum,
                }
            },
            validateVariables: () => this.variables.validate(),
            wouldCreateCycle: (variableId, premiseId, visited) =>
                wouldCreateCycle(
                    this.asCycleContext(),
                    variableId,
                    premiseId,
                    visited
                ),
        }
    }

    private asEvaluationContext(): TArgumentEvaluationContext {
        // Naked-Q derivation premises (single variable expression at
        // root, type='derivation') contribute nothing to evaluation. The
        // evaluator-context's premise listings filter them out so they
        // are entirely invisible to evaluate() and checkValidity() —
        // evaluation never throws on naked-Q. Filter applies uniformly to conclusion,
        // supporting, and full premise listings. The predicate lives in
        // `src/lib/grammar/naked-q.ts` so the populate-from factory and
        // this filter share one definition.
        return {
            argumentId: this.argument.id,
            isResponse: this.isResponse(),
            conclusionPremiseId: this.conclusionPremiseId,
            getConclusionPremise: () => {
                const c = this.getConclusionPremise()
                if (c === undefined) return undefined
                if (isNakedQDerivationPremise(c)) return undefined
                return c as TEvaluablePremise
            },
            listSupportingPremises: () =>
                this.listSupportingPremises().filter(
                    (pm) => !isNakedQDerivationPremise(pm)
                ) as TEvaluablePremise[],
            listPremises: () =>
                this.listPremises().filter(
                    (pm) => !isNakedQDerivationPremise(pm)
                ) as TEvaluablePremise[],
            getVariable: (id) =>
                this.variables.getVariable(id) as
                    | TCorePropositionalVariable
                    | undefined,
            getPremise: (id) => {
                const pe = this.premises.get(id)
                if (pe === undefined) return undefined
                if (isNakedQDerivationPremise(pe)) return undefined
                return pe as TEvaluablePremise
            },
            validateEvaluability: () => this.validateEvaluability(),
        }
    }

    public evaluate(
        assignment: TCoreExpressionAssignment,
        options?: TCoreArgumentEvaluationOptions
    ): TCoreArgumentEvaluationResult {
        const callerVariables = assignment.variables ?? {}
        const claimVariables = this.asClaimVariableContext()
        const effectiveVariables = applyAxiomaticForcedAssignments(
            claimVariables,
            callerVariables
        )
        const effectiveAssignment: TCoreExpressionAssignment = {
            ...assignment,
            variables: effectiveVariables,
        }
        // Axiomatic-bound variables are forced true by the pre-pass above, so
        // evaluation must not read them back as reader assertions. Union the
        // engine's axiomatic set with anything the caller passed, exactly as
        // `checkValidity` does — a caller's own set adds to the axioms, it
        // never replaces them.
        const forcedTrueVariableIds = new Set<string>(
            getAxiomaticBoundVariableIds(claimVariables)
        )
        for (const id of options?.forcedTrueVariableIds ?? []) {
            forcedTrueVariableIds.add(id)
        }
        // Whether the premises can hold together is asked of the argument, not
        // of the reader, so it takes a cited claim at its source's word —
        // exactly as `checkValidity` does. This set stays separate from the one
        // above because that one also decides what counts as the reader's own
        // assertion, and a reader may disagree with a source.
        const satisfiabilityForcedTrueVariableIds = new Set<string>(
            getGroundedBoundVariableIds(claimVariables)
        )
        for (const id of forcedTrueVariableIds) {
            satisfiabilityForcedTrueVariableIds.add(id)
        }
        return evaluateArgumentStandalone(
            this.asEvaluationContext(),
            effectiveAssignment,
            {
                ...options,
                forcedTrueVariableIds,
                satisfiabilityForcedTrueVariableIds,
            }
        )
    }

    /**
     * Whether one link of this response follows from the response's other
     * premises, read against the snapshot of the argument it answers. Each
     * statement link is expanded into the expression it names, so the
     * question is asked of what the links say rather than of the links as
     * opaque values. See `TLinkCheckResult` for each answer.
     *
     * Answers `invalid`, without searching, when the snapshot is not the
     * argument and version this response answers or `validateLinks` reports a
     * problem.
     *
     * @throws When this argument is not a response, or the premise is not one
     * of its links.
     */
    public checkLink(
        linkPremiseId: string,
        targetSnapshot: TArgumentEngineSnapshot
    ): TLinkCheckResult {
        return checkLinkStandalone(
            this.asResponseCheckInput(targetSnapshot),
            linkPremiseId
        )
    }

    /**
     * Whether all of this response's premises can hold at once, read against
     * the snapshot of the argument it answers. Uses the same expansion as
     * `checkLink`, so the two never disagree: when the premises cannot all
     * hold, every link checks as `incoherent`.
     *
     * @throws When this argument is not a response.
     */
    public checkResponseCoherent(
        targetSnapshot: TArgumentEngineSnapshot
    ): TResponseCoherenceResult {
        return checkResponseCoherentStandalone(
            this.asResponseCheckInput(targetSnapshot)
        )
    }

    /**
     * Reads what a reader's answers on this response's links carry into the
     * argument it answers, one step along a chain of answers. See
     * `TCarryResult` and `TNotCarriedReason`.
     *
     * Answers `invalid`, without carrying anything, when this argument is not
     * a response, the snapshot is not the argument and version it answers, or
     * `validateLinks` reports an error. It never throws on an answer it cannot
     * carry.
     *
     * @param targetSnapshot - The argument answered, at the version answered.
     * @param linkAnswers - The reader's answers, keyed by link premise id.
     * @param targetClaims - Resolves the answered argument's claims at the
     *   versions it binds, to tell which are axioms.
     */
    public carryAnswers(
        targetSnapshot: TArgumentEngineSnapshot,
        linkAnswers: Record<string, TLinkAnswer>,
        targetClaims: TClaimLookup,
        options?: TCarryAnswersOptions
    ): TCarryResult {
        const respondsTo = this.getRespondsTo()
        const problems: TLinkViolation[] =
            respondsTo === undefined
                ? [
                      {
                          code: "LINK_TARGET_MISMATCH",
                          severity: "error",
                          message: `Argument "${this.argument.id}" is not a response, so it answers no argument.`,
                      },
                  ]
                : this.responseLinkProblems(respondsTo, targetSnapshot)
        return carryAnswersStandalone({
            problems,
            into: respondsTo ?? {
                argumentId: targetSnapshot.argument.id,
                argumentVersion: targetSnapshot.argument.version,
            },
            responsePremiseIds: this.listPremises().map((pm) => pm.getId()),
            links: listLinks(this as unknown as ArgumentEngine),
            linkAnswers,
            target: targetSnapshot as unknown as TArgumentEngineSnapshot,
            targetClaims,
            ownLinkPremiseIds: options?.ownLinkPremiseIds,
        })
    }

    /**
     * What makes every check of this response against the snapshot answer
     * `invalid`: a snapshot of another argument or version, or an error
     * `validateLinks` reports.
     */
    private responseLinkProblems(
        respondsTo: TCoreArgumentReference,
        targetSnapshot: TArgumentEngineSnapshot
    ): TLinkViolation[] {
        const { id, version } = targetSnapshot.argument
        const matches =
            id === respondsTo.argumentId &&
            version === respondsTo.argumentVersion
        return matches
            ? validateLinks(
                  this as unknown as ArgumentEngine,
                  targetSnapshot
              ).violations.filter((violation) => violation.severity === "error")
            : [
                  {
                      code: "LINK_TARGET_MISMATCH",
                      severity: "error",
                      message: `The response answers "${respondsTo.argumentId}" version ${respondsTo.argumentVersion}, but the snapshot is "${id}" version ${version}.`,
                  },
              ]
    }

    private asResponseCheckInput(
        targetSnapshot: TArgumentEngineSnapshot
    ): TResponseCheckInput {
        const respondsTo = this.getRespondsTo()
        if (respondsTo === undefined) {
            throw new Error(`Argument "${this.argument.id}" is not a response.`)
        }
        const problems = this.responseLinkProblems(respondsTo, targetSnapshot)
        const argument = this.getArgument()
        return {
            problems,
            asker: this,
            // The revision catches a change whose checksum happens to equal
            // the previous one; the checksum catches a change that reached a
            // premise without passing through `markDirty`.
            responseKey: `${this.revision}:${argument.combinedChecksum}`,
            responseArgumentId: argument.id,
            responseArgumentVersion: argument.version,
            premises: this.listPremises()
                .filter((pm) => !isNakedQDerivationPremise(pm))
                .map((pm) => ({
                    id: pm.getId(),
                    expressions:
                        pm.getExpressions() as unknown as TCorePropositionalExpression[],
                })),
            getVariable: (variableId) =>
                this.variables.getVariable(variableId) as unknown as
                    | TCorePropositionalVariable
                    | undefined,
            groundedVariableIds: getGroundedBoundVariableIds(
                this.asClaimVariableContext()
            ),
            target: targetSnapshot as unknown as TArgumentEngineSnapshot,
        }
    }

    public checkValidity(
        options?: TCoreValidityCheckOptions
    ): TCoreValidityCheckResult {
        const groundedIds = getGroundedBoundVariableIds(
            this.asClaimVariableContext()
        )
        // Grounded variables — axiomatic and citation alike — are both excluded
        // from the 2^n enumeration and pinned to `true` in every generated
        // assignment. A citation reports what its source says, so a failing
        // case that only exists because the source said the opposite is not a
        // fact about this argument. Union the engine's grounded set with any
        // explicit sets the caller passed.
        const excludedVariableIds = new Set<string>(groundedIds)
        for (const id of options?.excludedVariableIds ?? []) {
            excludedVariableIds.add(id)
        }
        const forcedTrueVariableIds = new Set<string>(groundedIds)
        for (const id of options?.forcedTrueVariableIds ?? []) {
            forcedTrueVariableIds.add(id)
        }
        return checkArgumentValidityStandalone(this.asEvaluationContext(), {
            ...options,
            excludedVariableIds,
            forcedTrueVariableIds,
        })
    }

    /**
     * The state the claim/variable functions under `argument/` read, as a
     * plain object built per call (accessor properties on such a context
     * slowed evaluation measurably in the premise engine). The fields are read
     * once per call. Nothing replaces the variable manager: a rollback
     * resets it in place.
     */
    private asClaimVariableContext(): TClaimVariableContext<TVar, TClaim> {
        return {
            variables: this.variables,
            claimLibrary: this.claimLibrary,
        }
    }

    /**
     * Returns the IDs of every claim-bound variable bound to `claimId` in this
     * argument, in the engine's id-sorted variable order, or `[]` when none is.
     * Pure lookup — it never creates a variable (contrast
     * `ensureClaimBoundVariable`).
     *
     * A claim may bind more than one variable: `addVariable` enforces no
     * per-claim uniqueness, so an argument can carry several variables
     * standing for the same proposition, each reached — and valued —
     * independently by evaluation. Any translation that must not lose one of
     * them (reading propagated values back onto a claim, say) belongs here
     * rather than on the singular accessor.
     *
     * @since 4.1.0
     */
    public getVariableIdsForClaim(claimId: string): string[] {
        return getVariableIdsForClaim(this.asClaimVariableContext(), claimId)
    }

    /**
     * Returns the ID of the lowest-id claim-bound variable bound to `claimId`
     * in this argument, or `undefined` if no variable is. Pure lookup — it
     * never creates a variable (contrast `ensureClaimBoundVariable`).
     *
     * The engine's evaluation surface is variable-keyed, but consumers key
     * their review/UI state by `claimId`; this accessor (with its inverse
     * `getClaimIdForVariable`) is the documented seam for translating between
     * the two.
     *
     * **It answers for one variable, and a claim may bind several.** The pick
     * is deterministic and snapshot-stable — variables enumerate sorted by id
     * — but arbitrary with respect to the claim: it is not "the authored one"
     * or "the one an evaluation settled". When a claim may bind more than one
     * and losing the others would be wrong, use `getVariableIdsForClaim`.
     *
     * @since 3.1.0
     */
    public getVariableIdForClaim(claimId: string): string | undefined {
        return this.getVariableIdsForClaim(claimId)[0]
    }

    /**
     * Returns the `claimId` a claim-bound variable is bound to, or `undefined`
     * when the variable is unknown or premise-bound (premise-bound variables
     * have no claim). Inverse of `getVariableIdForClaim`.
     *
     * @since 3.1.0
     */
    public getClaimIdForVariable(variableId: string): string | undefined {
        return getClaimIdForVariable(this.asClaimVariableContext(), variableId)
    }

    /**
     * Derives a default truth-value assignment for every variable in the
     * argument, from claim type and immediate support structure alone. Values
     * are `true` or `null` (unknown) — **never `false`**.
     *
     * `D(claim)` for the variable backing claim `c`:
     * 1. `c` is a citation or axiomatic claim → `true`.
     * 2. `c` is a normal claim: locate its derivation premise (the inference
     *    whose consequent is `c`'s variable). Seed each variable referenced in
     *    that premise's immediate antecedent `true` iff it is itself bound to a
     *    citation/axiomatic claim, else `null`, and Kleene-evaluate the
     *    antecedent once. Antecedent `true` → `true`; otherwise `null`. **No
     *    recursion** — only the immediate antecedent claims' types are
     *    inspected, never their own supports.
     * 3. Anything else (no derivation premise, naked-Q derivation, a
     *    premise-bound variable) → `null`.
     *
     * The returned map is **variable-keyed**; use `getVariableIdForClaim` /
     * `getClaimIdForVariable` to translate to/from `claimId`.
     *
     * Consistency with the axiomatic pre-pass: `evaluate` force-sets
     * axiomatic-bound variables `true` and **rejects** any explicit assignment
     * for them (`AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`). This map reports those
     * same variables as `true` (the two agree), but the axiom keys must not be
     * passed to `evaluate` directly. Feed the map through `evaluateWithDefaults`
     * (which drops them), or strip axiomatic-bound keys before calling
     * `evaluate` yourself.
     *
     * @since 3.1.0
     */
    public deriveDefaultAssignment(): TCoreVariableAssignment {
        return deriveDefaultAssignment(
            this.asClaimVariableContext(),
            this.listPremises()
        )
    }

    /**
     * Convenience: merge caller `overrides` over `deriveDefaultAssignment()`
     * and `evaluate` in one call. Default-sourced **axiomatic-bound** keys are
     * dropped before evaluation — the engine's pre-pass force-sets them `true`
     * and rejects explicit axiom assignments, so passing the default `true`
     * through would throw `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN`. Dropping them
     * keeps `deriveDefaultAssignment` (which reports axioms as `true`) and the
     * pre-pass in agreement without double-applying. An `override` that names
     * an axiomatic variable is left intact, so `evaluate` still enforces the
     * one-way rule.
     *
     * **Citations are different from axioms.** The engine does *not* force
     * citation-bound variables `true` and does *not* reject an explicit
     * citation assignment — a citation is a free variable, so its default
     * `true` is *kept* here (dropping it would leave the citation unknown at
     * evaluation). Both citations and axioms read as `true` under defaults, but
     * only the axiom `true` comes from the engine; the citation `true` is
     * supplied by this map. That also makes citation defaults reviewer-
     * overridable, whereas axioms stay locked.
     *
     * `operatorAssignments` is passed to `evaluate` unchanged; without it no
     * operator decision is made. Values carried from a response go in
     * `overrides` and `operatorAssignments` through `mergeCarriedInput`, so
     * the order is defaults, then carried values, then the reader's own.
     *
     * @since 3.1.0
     */
    public evaluateWithDefaults(
        overrides?: TCoreVariableAssignment,
        options?: TCoreArgumentEvaluationOptions,
        operatorAssignments?: Record<string, TCoreOperatorAssignment>
    ): TCoreArgumentEvaluationResult {
        const defaults = this.deriveDefaultAssignment()
        const axiomaticIds = getAxiomaticBoundVariableIds(
            this.asClaimVariableContext()
        )
        const merged: TCoreVariableAssignment = {}
        for (const [variableId, value] of Object.entries(defaults)) {
            if (axiomaticIds.has(variableId)) continue
            merged[variableId] = value
        }
        if (overrides) {
            for (const [variableId, value] of Object.entries(overrides)) {
                merged[variableId] = value
            }
        }
        const defaultVariableIds = new Set(options?.defaultVariableIds)
        for (const variableId of Object.keys(defaults)) {
            if (overrides === undefined || !(variableId in overrides)) {
                defaultVariableIds.add(variableId)
            }
        }
        return this.evaluate(
            {
                variables: merged,
                operatorAssignments: { ...operatorAssignments },
            },
            { ...options, defaultVariableIds }
        )
    }

    // -----------------------------------------------------------------
    // Forking
    // -----------------------------------------------------------------

    /**
     * Override point for subclasses to prevent forking. When this returns
     * `false`, `forkArgument` will throw.
     */
    public canFork(): boolean {
        return true
    }

    /**
     * Override point for subclasses to restrict cross-argument bindings.
     * When this returns `false`, `bindVariableToExternalPremise` will throw.
     */
    protected canBind(
        _boundArgumentId: string,
        _boundArgumentVersion: number
    ): boolean {
        return true
    }
}

/**
 * Whether two reads of the argument entry hold the same fields with the same
 * values. Values are compared by identity, except `respondsTo`, which
 * `withOwnRespondsTo` copies on every read and so is compared by the argument
 * and version it names.
 */
function sameArgumentEntry(a: object, b: object): boolean {
    const left = a as Record<string, unknown>
    const right = b as Record<string, unknown>
    const keys = Object.keys(left)
    if (keys.length !== Object.keys(right).length) return false
    for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(right, key)) return false
        if (key === "respondsTo") {
            const l = left[key] as TCoreArgumentReference | undefined
            const r = right[key] as TCoreArgumentReference | undefined
            if (
                l?.argumentId !== r?.argumentId ||
                l?.argumentVersion !== r?.argumentVersion
            ) {
                return false
            }
            continue
        }
        if (!Object.is(left[key], right[key])) return false
    }
    return true
}

// A copy of an argument entity holding its own copy of `respondsTo`, when it
// has one. A `respondsTo` of `null` is left out, as an absent field: the
// schema allows only absent, every reader tests for `undefined`, and a
// checksum would otherwise count the present key. Any other field is shared
// as it was.
function withOwnRespondsTo<T extends object>(argument: T): T {
    const respondsTo = (argument as Record<string, unknown>).respondsTo as
        | TCoreArgumentReference
        | null
        | undefined
    if (respondsTo === null) {
        const { respondsTo: _null, ...rest } = argument as Record<
            string,
            unknown
        >
        return rest as T
    }
    return respondsTo === undefined
        ? argument
        : ({ ...argument, respondsTo: { ...respondsTo } } as T)
}
