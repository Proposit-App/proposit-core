# Upcoming changelog

## Added

- `ArgumentEngine.retargetDerivationPremise(premiseId, claimId)`, declared in
  `TPremiseCrud`. It checks the claim with `claimLibrary.getCurrent` and
  throws `InvariantViolationError(CREATE_DERIVATION_CLAIM_NOT_FOUND)` as
  `createPremiseWithId` does, returns an empty changeset when the claim is
  unchanged, and otherwise sets `derivedClaimId` through a new `@internal`
  `PremiseEngine.setDerivedClaimId` (the premise entity is private, and
  `setExtras` keeps the field). The variable in the consequent slot (naked-Q
  root, or the second of two children under an `implies` / `iff` root) is
  rebound to the claim's current version only when it is claim-bound to the
  old `derivedClaimId` and no other expression in any premise names it
  (private `unsharedConsequentVariableId`); otherwise it is left as it is,
  and E-5 / D-1 report the premise until the caller rebinds it. A target that
  already has a derivation premise is not refused (E-6 reports it). The
  change goes through `withValidation` and `finalizeChanges`, so it rolls
  back on a Structural failure and notifies once. Tests:
  `test/core/derivation.test.ts` ("retargetDerivationPremise").

## Fixed

- The reactive snapshot's `argument` entry is rebuilt whenever the argument's
  cached checksums are cleared. `markDirty()`
  (`src/lib/core/argument-engine.ts`) now sets `reactiveDirty.argument`, and
  `markReactiveDirty` no longer sets it from `changes.argument`, which every
  caller reaches through `markDirty()` first. Before, the entry was rebuilt
  only when a changeset carried an argument entry, so after adding an
  expression, patching expression fields, adding, updating or removing a
  variable, creating or removing a premise, or changing the conclusion,
  `getSnapshot().argument` kept the checksums from before the edit while
  `getArgument()` reported new ones.
- `buildReactiveSnapshot` keeps the previous `argument` object when a fresh
  read has the same keys and identical values (new private
  `currentArgumentEntry` and module helper `sameArgumentEntry`).
  `respondsTo` is compared by `argumentId` and `argumentVersion`, because
  `getArgument()` copies it on every read. Without this the entry would get a
  new identity after every edit, including edits that change none of its
  fields.
- `ArgumentEngine.setExtras` (and so `updateExtras`) notifies subscribers.
  It did not, and the snapshot kept the old extras.
- `ArgumentEngine.ensureClaimBoundVariable`, when it creates a variable, now
  calls `markDirty()`, marks the snapshot's `variables` entry and notifies
  subscribers. Before, a direct call left the snapshot without the variable,
  `getCollectionChecksum("variables")` stale and the revision unchanged. The
  lookup-or-create body moved to a private `findOrCreateClaimBoundVariable`,
  which `createPremiseWithId` calls so a derivation premise still records
  its variable only in its own changeset. `populateFromCitations` and
  `populateFromAxioms` call the public method and so notify once more per
  variable they create.
- The comments in `src/lib/grammar/populate-from.ts` and the
  `populateFromCitations` entry in `docs/api-reference.md` no longer claim
  the rebuild is atomic for listeners. Each `removeExpression` and
  `addExpression` inside `buildWithoutAutoNormalization` runs the premise's
  mutation callback, which notifies subscribers, so a listener reading
  `getSnapshot()` sees the tree empty and then partly built. Behaviour is
  unchanged; only the description was wrong.

Pinned by `test/core/reactive.test.ts` ("getSnapshot argument entry follows
every edit", "getSnapshot argument entry keeps its identity when unchanged",
"ensureClaimBoundVariable as an edit", and the two extras tests under
"ArgumentEngine subscribe") and `test/core/expression-mutations.test.ts`
("refreshes the argument in the reactive snapshot").
