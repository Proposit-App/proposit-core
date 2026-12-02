---
verdict: accepted
judges: 1
---

# Review round 1

Reviewed by a separate read-only reviewer agent that did not write the code,
in a frozen checkout at `615a473c` (commits `8492b213`, `ac456089`,
`54c22864`). The dispatching session wrote this round from that report.

## Checks run

- `pnpm run typecheck`, `pnpm run lint`: exit 0.
- `pnpm run test`: 151 files passed, 5 skipped; 3405 tests passed, 15 skipped.
- `pnpm run build`, including the API-surface check: exit 0.

## Acceptance criteria

1. Met: an unshared consequent variable is rebound to the new claim (same
   variable id); the premise's id, extras and expression ids are unchanged;
   no D-1 or E-5; the changeset holds exactly the premise and the variable.
   A probe showed a claim at version 1 is bound at version 1.
2. Met: a populated premise keeps its root, antecedent and every expression
   id; only the consequent is rebound.
3. Met: a shared consequent is left on the old claim, no variable is in the
   changeset, E-5 is reported, and `updateVariable` afterwards clears E-5 and
   D-1.
4. Met: when the caller rebinds first, the method changes no variable and
   leaves no E-5 or D-1.
5. Met: an unknown claim throws `CREATE_DERIVATION_CLAIM_NOT_FOUND` and leaves
   the engine unchanged.
6. Met: a freeform premise and an unknown premise id both throw and leave the
   engine unchanged.
7. Met: retargeting to the current claim returns `{}` and notifies no one.
8. Met: a target claim that already has a derivation premise is accepted and
   E-6 reports both premises.
9. Met: subscribers are notified once; the reactive snapshot and the argument
   checksum update. A probe confirmed `getSnapshot().argument` equals
   `getArgument()` afterwards.
10. Met: applying the changeset to a stored snapshot reproduces the live
    engine; `orderChangeset` yields one premise update and one variable update.
11. Met: the API surface gains exactly two lines (the class method and the
    `TPremiseCrud` member); the `@internal` helper does not appear.

## Capabilities

`capabilities.yaml` declares nothing and the project keeps no capability
records.

## Invariants

Only Structural cases throw; E-5, D-1 and E-6 are reported. The method reads
the variable id from the consequent expression and never looks a variable up
by claim. The changeset holds only updates, so write order cannot go wrong. No
key holds `undefined`. The argument entity, and so `respondsTo`, is untouched.
A forced validation failure rolls the engine back completely.

## Decisions accepted on purpose

Leaving a shared consequent for the caller and accepting a target that already
has a derivation premise are both stated plainly in the interface JSDoc,
`docs/api-reference.md`, the skill's building-arguments doc and the release
notes, and behave as stated. A premise that reuses its consequent variable in
its own antecedent counts as shared and is not rebound; an `iff` root's
consequent is found and rebound.

No private names or planning language were found in the added lines.
