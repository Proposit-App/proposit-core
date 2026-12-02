# Upcoming release notes

## Added

- **Point a derivation premise at another claim.**
  `retargetDerivationPremise(premiseId, claimId)` changes which claim a
  derivation premise derives, keeping the premise's id, its title and other
  fields, and its whole expression tree. It refuses a claim that is not in
  the claim library with `CREATE_DERIVATION_CLAIM_NOT_FOUND`, as creating
  such a premise does, and returns a normal changeset you can persist. Two
  rules to know:
    - The variable the premise concludes moves to the new claim only when no
      other expression uses it. When another premise uses the same variable,
      it stays bound to the old claim, and the premise is reported by E-5
      and D-1 until you rebind that variable with `updateVariable` (which
      moves every premise using it). Either order works.
    - A claim that already has a derivation premise is accepted; the
      Evaluable check then reports both premises under E-6, as it does when
      such a premise is created directly.

    This replaces editing `derivedClaimId` in a snapshot and restoring it with
    `rollback`, which never checked that the claim exists.

## Fixed

- **The live snapshot's argument shows current checksums.** After an edit
  such as adding an expression, adding or removing a variable or premise, or
  changing the conclusion, `getSnapshot().argument` kept the checksums it had
  before the edit, while `getArgument()` reported the new ones. It now always
  matches `getArgument()`. As a result `snapshot.argument` is a new object
  after any edit that changes the argument's checksums, which is nearly every
  edit to its premises or variables; if you memoise on it, expect it to change
  more often. It keeps its identity when nothing in it changed.
- **Setting the argument's own fields notifies listeners.** `setExtras` and
  `updateExtras` did not call the listeners registered with `subscribe`, and
  the live snapshot kept the old fields (an old title, say). They now notify
  once, and the snapshot shows the new fields.
- **`ensureClaimBoundVariable` notifies listeners when it creates a
  variable.** Calling it for a claim the argument did not use yet added the
  variable without telling listeners or updating the live snapshot. It now
  does both; when the variable already exists, it still changes nothing.
  `populateFromCitations` and `populateFromAxioms` may notify one extra time
  for each variable they create.
- **Documentation: populating a derivation premise is not atomic for
  listeners.** The reference said `populateFromCitations` and
  `populateFromAxioms` replace the tree atomically. A listener registered
  with `subscribe` is in fact called after each step of the rebuild and can
  see the tree empty or partly built; this has always been so. Read the
  result after the call returns if you need the finished tree.

The fixes above change no signature or type.
