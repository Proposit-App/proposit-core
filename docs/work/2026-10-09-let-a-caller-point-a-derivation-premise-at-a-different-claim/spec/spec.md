# Spec: let a caller point a derivation premise at a different claim

## Capability changes

None in the ledgers. This project keeps no capability records
(`tcw capabilities list` prints nothing). The change adds one public engine
method, which belongs to the existing `argument-construction` Feature
("building and editing an argument's claims, premises, …") and uses the
existing `derivation-premise` term, so `capabilities.yaml` declares no
capability or taxonomy changes. The new method is public API: it is
documented in `docs/api-reference.md`, recorded in `docs/api-surface.txt`,
and announced in the release notes.

## Problem

Grounded in the code at commit `63fa0aeb`.

A derivation premise carries the claim it derives in `derivedClaimId`. No
engine method changes that field:

- `PremiseEngine.getExtras` strips it (`src/lib/core/premise-engine.ts:1316-1329`)
  and `PremiseEngine.setExtras` copies the old value back over whatever the
  caller passed (`:1340-1362`), so neither `setExtras` nor `updateExtras`
  can change it.
- `createPremiseWithId` (`src/lib/core/argument-engine.ts:944-1120`) sets it
  once, at creation, after checking that the claim is in the claim library
  (`:996-1009`, error `CREATE_DERIVATION_CLAIM_NOT_FOUND`,
  `src/lib/types/validation.ts:130-131`).
- Removing the premise and creating a new one loses the premise's id, its own
  premise-bound variable, its extras, and the expression tree; the request
  records that rebuilding the tree from its leaves does not work because
  removing the consequent collapses its parent operator.

A consumer that replaces a claim with a new one (for example a copy the
argument can edit) works around this by editing `derivedClaimId` in a
snapshot and restoring with `rollback`. That works only because nothing on
the restore path checks the claim library for `derivedClaimId`: the
Structural FK rule S-1 checks a claim-bound variable's `claimId` against the
claims (`src/lib/grammar/validators/structural.ts:28-128`) but has no check
for a premise's `derivedClaimId`.

Two grammar rules read `derivedClaimId` against the variable in the
consequent slot, the variable the premise concludes:

- **E-5** (Evaluable, `src/lib/grammar/validators/evaluable.ts:119-159`):
  some variable expression in the premise names a variable bound to
  `derivedClaimId`.
- **D-1** (Derivable, `src/lib/grammar/validators/derivable.ts:117-215`):
  the naked-Q root variable, or the variable at position 1 under an
  `implies` root, is bound to `derivedClaimId`.

So changing only `derivedClaimId` leaves a premise that E-5 and D-1 report,
until the consequent variable is bound to the new claim.

And **E-6** (`evaluable.ts:161-195`) reports every derivation premise of a
claim that has more than one.

## The two questions the request leaves for spec

### Does the method rebind the consequent variable?

The consequent variable is usually shared. `createPremiseWithId` picks it
with `ensureClaimBoundVariable` (`argument-engine.ts:1088-1090`), which
returns the argument's existing variable for the claim when there is one
(`:1306-1316`), so a derivation premise for a claim that other premises
already use concludes the very variable those premises name. Rebinding that
variable to the new claim changes what every one of those premises says.

`updateVariable` already rebinds a claim-bound variable to another claim,
checking the claim exists (`argument-engine.ts:1663-1697`). It moves every
use of the variable at once, which is what the motivating case (a claim
replaced by a copy throughout an argument) wants, and it is the caller's
statement that it wants that.

**Decision.** The method rebinds the consequent variable to the target claim
itself **only** when doing so cannot change any other premise: the variable
is bound to the premise's current `derivedClaimId`, and no expression in the
argument other than the consequent expression names it. In every other case
it leaves the variable alone and does not refuse:

- Already bound to the target claim (the caller rebound it first with
  `updateVariable`): nothing to do; the premise is well formed after the
  call.
- Shared with other expressions: left bound to the old claim. The premise is
  reported by E-5 and D-1 until the caller rebinds that variable with
  `updateVariable`, which moves every premise that uses it. Calling the two
  methods in either order gives the same final state.
- Bound to some third claim, or no consequent can be found (the premise is
  already malformed): left alone, as it was.

Why not refuse the shared case, as the dispatcher's suggested default
proposed: the repository's rule is that a mutation throws only on a
Structural violation; Evaluable, Derivable and Presentable issues never
throw at mutation time and are queried with `validate(tier)`
(`AGENTS.md`, "Invariants easy to violate", first entry). A refusal here
would be a throw whose only reason is that the result would fail E-5 and
D-1. It would also force one order on the caller (rebind first, then
retarget) for no gain, since the other order reaches the same state. The
changeset says which happened: a rebound variable appears under
`variables.modified`; a shared one does not appear at all.

Why not repoint the consequent expression to a different variable bound to
the target claim (or create one), as `createPremiseWithId` does: that leaves
the argument with two variables for one claim when the caller then rebinds
the shared one, and evaluation values each independently, so the
derivation premise would derive a different variable from the one the other
premises use (`AGENTS.md`, the "A claim may bind more than one variable"
entry).

### Does the method refuse a target that already has a derivation premise?

**Decision: no.** A second derivation premise for one claim is an E-6
(Evaluable) violation, not a Structural one, so by the same rule it is
reported by `validate("evaluable")` rather than thrown. `createPremise` with
type `"derivation"` already makes a second derivation premise for a claim
without refusing (`argument-engine.ts:978-1120` has no such check), and the
request asks for "the same validation as creating a derivation premise".
`removeDuplicateDerivationPremises` (the repair for E-6)
(`argument-engine.ts:2023-2040`) already handles the result. This differs from
the dispatcher's suggested default, for the reason given.

## Goals

- A public method on `ArgumentEngine`,
  `retargetDerivationPremise(premiseId, claimId)`, changes a derivation
  premise's `derivedClaimId` to `claimId`, keeping the premise's id, extras,
  type, premise-bound variable and every expression unchanged.
- It refuses a target claim that is not in the claim library with
  `InvariantViolationError` carrying `CREATE_DERIVATION_CLAIM_NOT_FOUND`,
  the code `createPremise` uses, and changes nothing.
- It rebinds the consequent variable under exactly the rule above.
- It returns a normal `TCoreMutationResult`: `result` is the premise's data
  after the change (with recomputed checksums); `changes` lists the premise
  under `premises.modified` and, when the variable was rebound, the variable
  under `variables.modified`. It notifies subscribers once, and the
  reactive snapshot shows the change.
- No existing method changes behaviour.

## Non-goals

- Changing the antecedent. A populated premise's antecedent was built from
  the old claim's citations or axioms (`populateFromCitations` /
  `populateFromAxioms`); it stays as it is. A caller who wants the new
  claim's sources rebuilds it with those methods.
- Turning a freeform premise into a derivation premise, or back.
- Rebinding any variable other than the consequent one, or anything about
  other premises.
- A CLI command. The CLI's `premises create --type=derivation` is unaffected.
- Checking the target claim's type. `createPremise` does not check it either.

## Design

Signature (on `ArgumentEngine`, declared in the `TPremiseCrud` interface in
`src/lib/core/interfaces/argument-engine.interfaces.ts` beside
`createPremise`):

```ts
retargetDerivationPremise(
    premiseId: string,
    claimId: string
): TCoreMutationResult<TPremise, TExpr, TVar, TPremise, TArg>
```

Behaviour, in order, inside the engine's usual validation bracket
(`withValidation`), so a Structural failure rolls everything back:

1. No premise with `premiseId`: throw `Error` (`Premise "<id>" does not
   exist.`), the wording `setConclusionPremise` uses (`:2120-2122`).
2. The premise's type is not `"derivation"`: throw `Error` naming the
   premise and saying it is not a derivation premise.
3. `claimLibrary.getCurrent(claimId)` finds nothing: throw
   `InvariantViolationError` with `CREATE_DERIVATION_CLAIM_NOT_FOUND`,
   `entityType: "claim"`, `entityId: claimId`, the same shape as
   `createPremiseWithId` (`:999-1008`).
4. `claimId` equals the current `derivedClaimId`: return the premise's data
   and an empty changeset; nothing is marked and no one is notified, as
   `updateVariable` does for a variable it does not find (`:1631-1635`).
5. Find the consequent expression: the root, when the root is a variable
   expression; otherwise, when the root is an `implies` or `iff` operator
   with exactly two children, the child at the higher position if it is a
   variable expression (the slot `validateDerivationStructure` and D-1 read).
   Otherwise there is none.
6. Rebind when all hold: a consequent expression was found; its variable is
   claim-bound to the current `derivedClaimId`; and no other expression in
   any premise names that variable. The variable gets `claimId` and the
   target claim's current version (as `ensureClaimBoundVariable` does,
   `:1319-1338`), its checksum is recomputed, every premise is marked dirty,
   and it is recorded as modified.
7. Set `derivedClaimId` on the premise through a new internal `PremiseEngine`
   method (marked `@internal`, not part of the documented API, like the
   method behind `patchExpressionAppFields`), which replaces the field,
   marks the premise dirty and recomputes its checksums. The premise's
   checksum changes because `derivedClaimId` is a premise checksum field
   (`src/lib/checksum-config.ts:41-46`). Record the premise as modified.
8. Finish through `finalizeChanges`, which clears the argument's cached
   checksums, marks the reactive snapshot and notifies subscribers once.

The exact helper names are the plan's choice. Documentation: a section in
`docs/api-reference.md` near `createPremise` and the derivation premise
errors (`docs/api-reference.md:1927`), stating the rebinding rule and that
E-5, D-1 and E-6 report what the method leaves for the caller.

## Acceptance criteria

Tests in `test/core/derivation.test.ts`. Unless a criterion says otherwise,
the argument has claims `A` and `B` in the library and a derivation premise
`D` for `A`, created with `createPremise({ type: "derivation",
derivedClaimId: "A" })`.

1. **Unshared consequent.** No other premise uses `A`. After
   `retargetDerivationPremise(D, "B")`: `D`'s `derivedClaimId` is `"B"`; its
   id, extras (a `title` set before) and expression ids are unchanged; the
   consequent variable is the same variable id, now with `claimId` `"B"` and
   `B`'s current version; `validate("derivable")` reports no E-5 or D-1 violation for `D`;
   `changes.premises.modified` holds `D` with a `checksum` different from
   before; `changes.variables.modified` holds the variable.
2. **Populated premise.** As 1, but `D` is `IMPLIES(citation variable, Q)`
   after `populateFromCitations`; after the call the antecedent expressions
   are unchanged and the consequent is rebound as in 1.
3. **Shared consequent.** A freeform premise also names `A`'s variable.
   After the call: `derivedClaimId` is `"B"`; the variable still has
   `claimId` `"A"`; `changes.variables` is absent; `validate("evaluable")`
   reports E-5 for `D`. Then `updateVariable(variable, { claimId: "B",
   claimVersion })` leaves `validate("derivable")` with no E-5 or D-1 violation for `D`.
4. **Rebound first.** The shared variable is rebound to `B` with
   `updateVariable` before the call. After the call no variable is in the
   changeset and `validate("derivable")` reports no E-5 or D-1 violation for `D`.
5. **Unknown claim.** `retargetDerivationPremise(D, "missing")` throws
   `InvariantViolationError` whose violation code is
   `CREATE_DERIVATION_CLAIM_NOT_FOUND`, and `snapshot()` is deep-equal to
   the one taken before the call.
6. **Not a derivation premise / no such premise.** A freeform premise's id,
   and an unknown id, each throw `Error`, and the engine is unchanged.
7. **Same claim.** `retargetDerivationPremise(D, "A")` returns an empty
   changeset and notifies no subscriber.
8. **Target already derived.** With a second derivation premise `E` for
   `B`, the call succeeds and `validate("evaluable")` reports E-6 for both
   `D` and `E`.
9. **Reactive and checksums.** A subscriber is notified exactly once by a
   successful call; afterwards `getSnapshot().premises[D].premise` is
   deep-equal to `D`'s `toPremiseData()`, and `getArgument().combinedChecksum`
   differs from before.
10. **Persistable.** Applying the call's changeset to a snapshot taken
    before it (replacing the modified premise and variable) and restoring an
    engine from it with `fromSnapshot` gives an engine whose `snapshot()`
    equals the live engine's.
11. `pnpm run check` passes, and `docs/api-surface.txt` gains the method and
    nothing else.

## Risks

- **A shared consequent is left unbound without an error.** A caller who
  expects the method to finish the job will find E-5 and D-1 reported. The
  documentation states the rule, the changeset shows no variable, and the
  fix is one `updateVariable` call. This follows the repository's rule on
  when mutations throw; the alternative was weighed above.
- **"No other expression names it" scans every premise's expressions.** One
  pass per call, the same cost as `removeVariable`'s cascade
  (`argument-engine.ts:1758-1765`).
- **The antecedent may describe the old claim's sources.** By design (see
  non-goals); documented.
