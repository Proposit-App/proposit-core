# Plan: let a caller point a derivation premise at a different claim

Implements `spec/spec.md` in this folder. Line numbers are at commit
`8a14440f`. Source paths without a folder are in `src/lib/core/`.

This is a new feature, so tests are written alongside each step rather than
watched failing first. The worktree is shared with the reactive-snapshot
item, which also edits `argument-engine.ts` (`markDirty`, `setExtras`,
`ensureClaimBoundVariable`, `buildReactiveSnapshot`). This plan touches none
of those methods; the new method sits after `removePremise` (`:1122-1188`),
so the two items' edits do not overlap. If the snapshot item lands first,
nothing here changes; this method's notification goes through
`finalizeChanges` either way.

The `@since` tag used below is `6.1.0`: a new public method is a minor
release under semantic versioning. If the release is cut under another
number, the tag is changed then.

## Steps

### 1. Internal `PremiseEngine` method that sets `derivedClaimId`

Change `premise-engine.ts`: add, after `patchAndMarkExpression`
(`:1284-1310`), a method marked `@internal` (so the API-surface check and
the generated docs leave it out, as they do `patchAndMarkExpression`):

```ts
setDerivedClaimId(claimId: string): void
```

It throws `Error` if the premise's `type` is not `"derivation"` (a guard; the
argument engine checks first). It replaces `this.premise` with a copy whose
`derivedClaimId` is `claimId`, then calls `this.markDirty()`. It does not call
`onMutate`: the argument engine records the change through
`finalizeChanges`. Its JSDoc says it is used only by
`ArgumentEngine.retargetDerivationPremise` and why (the premise entity is
private to the premise engine, and `setExtras` deliberately keeps the field).

Done when: `pnpm run typecheck` passes. No test yet (it is exercised through
step 2's tests). Not committed on its own.

### 2. `ArgumentEngine.retargetDerivationPremise` and its tests

Change `argument-engine.ts`: add the public method after `removePremise`,
following the spec's "Design" steps 1-8 in order:

1. `this.withValidation(() => { … })` around everything.
2. `const pm = this.premises.get(premiseId)`; none →
   `throw new Error(\`Premise "${premiseId}" does not exist.\`)`.
3. `pm.getPremiseType() !== "derivation"` → `throw new Error(\`Premise
   "${premiseId}" is not a derivation premise.\`)`.
4. `this.claimLibrary.getCurrent(claimId)` undefined → throw
   `InvariantViolationError` with code `CREATE_DERIVATION_CLAIM_NOT_FOUND`,
   message `` `${CREATE_DERIVATION_CLAIM_NOT_FOUND}: claim ${claimId} not
   found in claim library` ``, `entityType: "claim"`, `entityId: claimId`
   (the shape at `:999-1008`).
5. Current `derivedClaimId` (from `pm.toPremiseData()`) equals `claimId` →
   `return { result: pm.toPremiseData(), changes: {} }`.
6. Locate the consequent with a new private method
   `findConsequentExpression(pm): TExpr | undefined`: `pm.getRootExpression()`;
   a `variable` root is the consequent; an `operator` root whose `operator` is
   `implies` or `iff` and whose `pm.getChildExpressions(root.id)` has length 2
   gives the second child (children come sorted by position, as
   `claim-variables.ts:247-251` relies on) if it is a `variable`; otherwise
   `undefined`.
7. Rebind when: a consequent was found; `this.variables.getVariable(
   consequent.variableId)` is claim-bound (`isClaimBound`) with `claimId`
   equal to the old `derivedClaimId`; and no expression in any premise
   (`this.listPremises()`, `pm.getExpressions()`) other than the consequent
   (compared by expression id) is a `variable` expression naming that
   variable. Rebinding: `this.variables.updateVariable(id, { claimId,
   claimVersion: claim.version })`, re-store with `attachVariableChecksum`
   exactly as `updateVariable` does (`:1722-1735`), `collector.modifiedVariable(
   withChecksum)`, `this.markAllPremisesDirty()`.
8. `pm.setDerivedClaimId(claimId)`, `pm.flushChecksums()`,
   `collector.modifiedPremise(pm.toPremiseData())`.
9. `return { result: pm.toPremiseData(), changes: this.finalizeChanges(
   collector) }`.

Declare it in `interfaces/argument-engine.interfaces.ts`, `TPremiseCrud`,
after `createPremiseWithId`'s overloads, with full JSDoc: what it keeps (id,
extras, type, premise-bound variable, every expression, the antecedent),
the rebinding rule, and in plain words that **a consequent variable another
expression also uses is left bound to the old claim for the caller to rebind
with `updateVariable`, and E-5 and D-1 report the premise until then**, that
**a target claim that already has a derivation premise is not refused: the
Evaluable tier reports both under E-6** (`removeDuplicateDerivationPremises`
resolves it), `@throws` for the three errors, `@returns`, and
`@since 6.1.0`. The class method carries a short JSDoc pointing at the
interface, matching neighbouring methods.

Tests: change `test/core/derivation.test.ts`, adding
`describe("retargetDerivationPremise")` with one `it` per spec acceptance
criterion 1-10. Each test builds its own engine: a `ClaimLibrary` with
normal claims `A` and `B` (and a citation claim for criterion 2), a freeform
conclusion premise created first (so the derivation premise is not the
conclusion, which D-6 forbids), then `createPremise({ type: "derivation",
derivedClaimId: "A" })`. Specifics:

- Criterion 2 builds the antecedent with `populateFromCitations("A",
  citations)` on a `ClaimConnectionLibrary`-style lookup, as
  `test/grammar/populate-from.test.ts` does; copy its setup.
- Criterion 3 makes the conclusion premise name `A`'s variable (the variable
  `createPremise` made for `A`; find it with `getVariableIdsForClaim("A")`,
  which has exactly one element here).
- Criterion 5 compares `engine.snapshot()` before and after with `toEqual`.
- Criterion 9 asserts on `getSnapshot().premises[D].premise` and a subscriber
  count of 1.
- Criterion 10 takes `snapshot()` before the call, replaces the modified
  premise's `premise` record and the modified variable in it from the
  returned changeset, restores with `ArgumentEngine.fromSnapshot(…, lib)`,
  and compares `snapshot()` of both engines with `toEqual`.

Done when: the new tests pass and `pnpm run test`, `pnpm run typecheck`
pass. Commit steps 1-2 together: "Add retargetDerivationPremise to point a
derivation premise at another claim".

### 3. API surface

Run `pnpm run build` (expected to fail its API-surface check, since the
method is new), then `pnpm run api-surface:update`. Inspect the diff of
`docs/api-surface.txt`: only lines for `retargetDerivationPremise` on
`ArgumentEngine` and `TPremiseCrud` (and their parameters) are added; none
for `setDerivedClaimId`. Re-run `pnpm run build`; it passes.

Done when: the diff is as described. Commit: "Record retargetDerivationPremise
in the API surface".

### 4. Documentation Sync

Evaluated entries:

- `docs/api-reference.md` — **fires**: a `### retargetDerivationPremise(premiseId,
  claimId)` → `TCoreMutationResult<TPremise>` section after
  `createPremiseWithId` (`:45-49`), with the same content as the interface
  JSDoc, stated plainly: what is kept, the rebinding rule, that a shared
  consequent variable is left for the caller to rebind with `updateVariable`
  (E-5 and D-1 report the premise until then, and either order gives the
  same result), that a target already derived is reported by the Evaluable
  tier (E-6) rather than refused, and that the antecedent is not rebuilt.
  In the error-code table (`:1927-1935`), extend the
  `CREATE_DERIVATION_CLAIM_NOT_FOUND` row to name
  `retargetDerivationPremise(premiseId, claimId)`.
- `README.md#invalid-constructions` — **fires** (a thrown error code gains a
  new trigger): in "Premises — Structural (thrown on mutation)"
  (`README.md:899-909`), add the row
  `retargetDerivationPremise(premiseId, claimId)` when claim not in library →
  `Throws — CREATE_DERIVATION_CLAIM_NOT_FOUND`.
- `src/lib/core/interfaces/argument-engine.interfaces.ts` — **fires**; done
  in step 2.
- `skills/proposit-core/docs/building-arguments.md` — **fires** ("Derivation
  premises", `:228-240`): a short paragraph after the populate bullets:
  `retargetDerivationPremise(premiseId, claimId)` points the premise at
  another claim; the shared-variable and E-6 rules in one sentence each.
- `docs/changelogs/upcoming.md` — **fires**. Create it if the other item has
  not, headed like `docs/changelogs/v6.0.3.md`; under `## Added`: the method,
  the internal `PremiseEngine.setDerivedClaimId`, the rebinding rule, and the
  test suite that pins it.
- `docs/release-notes/upcoming.md` — **fires**. Create it if absent, headed
  like `docs/release-notes/v6.0.3.md`; under `## Added`: what the method does,
  for a developer, with the two caller-facing rules (shared variable left for
  `updateVariable`; a second derivation premise for one claim reported, not
  refused). Mention that it replaces editing `derivedClaimId` in a snapshot
  and restoring with `rollback`, which skipped the claim-library check.
- `README.md` (Public-CLI-API), `AGENTS.md`, `CLI_EXAMPLES.md`,
  `scripts/smoke-test.sh`, `premise-engine.interfaces.ts` (the new premise
  method is `@internal`, not in the interface), `shared.interfaces.ts`,
  `library.interfaces.ts`, `proposit-core.ts`, `argument-library.ts`,
  `fork-library.ts`, `fork-namespace.ts`, `examples/arguments/*.yaml`,
  `skills/proposit-core/SKILL.md` (its routing table already sends
  derivation premises to `building-arguments.md`),
  `skills/proposit-core/docs/cli.md` — do not fire: no CLI, schema, new
  invariant or library-level change.

Done when: the files are written and `pnpm run lint` passes. Commit:
"Document retargetDerivationPremise".

### 5. Final checks

`pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run build`;
quote the summaries in the implement round. Grep the diff for planning
language in source, tests and JSDoc.

## Coverage

| Spec criterion | Step |
| -------------- | ---- |
| 1-10           | 2    |
| 11             | 3, 5 |

## Verification

All criteria are tests or the API-surface check. Not checked by a test: that
the documentation states the two caller-facing rules plainly; the reviewer
reads the api-reference section, the interface JSDoc and the release notes
for it.
