# Upcoming release notes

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

No signature or type changes.
