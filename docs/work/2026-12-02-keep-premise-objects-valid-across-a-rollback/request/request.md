## What and why

When an edit to an argument fails its final check, `withValidation` rolls the
engine back through `rollbackInternal` (`src/lib/core/argument-engine.ts`),
which rebuilds every `PremiseEngine` from the saved snapshot and replaces the
variable store and the expression index with new objects. The
`ArgumentEngine` itself survives, as documented, but any premise object a
caller already held (the one `createPremise` returned, or one from
`getPremise`) is cut off: it still shows the rejected change, and an edit made
through it afterwards no longer reaches the engine. The public
`rollback(snapshot)` takes the same path.

Found by a reviewer on 2026-12-02 with a probe: after a forced validation
failure in a derivation-premise edit, the held premise's
`toPremiseData().derivedClaimId` was the rejected value while
`engine.getPremise(id)` gave the restored one.

The maintainer decided (2026-12-02) that rollback should restore in place, so
every reference a caller holds stays valid.

## Product changes

A premise object obtained before a failed edit or a `rollback` keeps working
and shows the restored state. No new API.

## Out of scope

Changing which edits are validated, or what the validation checks.

## Constraints

Every failed edit goes through this path, so it must stay exact: the restored
engine must equal what `fromSnapshot` would build, checksums and the reactive
snapshot included. Premises that exist only in the snapshot, or only in the
live engine, must be added and removed correctly; a premise object for a
premise the rollback removes cannot stay valid and the spec should say what it
does.

## References

- `rollbackInternal` and `withValidation` in `src/lib/core/argument-engine.ts`.
- `docs/api-reference.md`, the `rollback` entry, which promises that
  references to the engine stay valid.
- `skills/proposit-core/docs/persistence.md`, line about rollback restoring in
  place.
