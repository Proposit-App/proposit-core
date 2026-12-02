# Plan: the reactive snapshot keeps stale argument checksums after an edit

Implements `spec/spec.md` in this folder. All source paths are in
`src/lib/core/argument-engine.ts` unless named otherwise; line numbers are at
commit `a7635a33`.

This is a bug fix, so each defect gets a failing test first, watched failing,
then the fix. The worktree is shared with the derivation-premise item, which
also edits `argument-engine.ts`; this item's commits are kept to the lines
named here.

## Steps

### 1. Failing tests for the stale argument entry (spec criterion 1)

Change `test/core/reactive.test.ts`: add a `describe("getSnapshot argument
entry follows every edit")` block. Each test builds its own engine from
`test/core/fixtures.ts` (`ARG`, `aLib`, `VAR_P`, `VAR_Q`, `makeVarExpr`),
calls `getSnapshot()` once, makes one edit, and asserts
`expect(engine.getSnapshot().argument).toEqual(engine.getArgument())`. One
`it` per edit: `pm.addExpression`, `addVariable`, `createPremise`,
`removePremise`, `setConclusionPremise` (on a second premise),
`updateVariable` (new symbol), `removeVariable`.

Change `test/core/expression-mutations.test.ts`: beside "tells subscribers and
refreshes the reactive snapshot" (`:1395`), add a test using `makeAppEngine()`
(whose checksum configuration includes `creatorId`) that patches `e1` with
`patchExpressionAppFields` and asserts the same `toEqual`.

Done when: `pnpm exec vitest run test/core/reactive.test.ts
test/core/expression-mutations.test.ts` shows all eight new tests failing
(checksums differ) and nothing else failing. Record the failure output in the
implement round. Commit nothing yet.

### 2. Fix: `markDirty()` marks the argument entry dirty

- In `markDirty()` (`:2656-2664`) add `this.reactiveDirty.argument = true`,
  with a one-line comment saying the snapshot's argument entry carries the
  checksums this method clears.
- In `markReactiveDirty` (`:659-693`) remove the `if (changes.argument)`
  branch (`:662-664`), now redundant: every caller (`finalizeChanges`) calls
  `markDirty()` first (`:440`).

Done when: the eight tests from step 1 pass and `pnpm run test` passes.
Commit tests and fix together: "Keep the reactive snapshot's argument entry
in step with its checksums".

### 3. Keep the argument object when nothing in it changed (spec criterion 5)

Test first, in `test/core/reactive.test.ts`:

- "keeps the argument object when an edit leaves it unchanged": create a
  premise, `getSnapshot()`, then `pm.setExtras({ title: "x" })` (premise
  `title` is outside the default checksum fields); assert
  `after.argument` `toBe` `before.argument` and `after.premises[id]` is
  `not.toBe` the old one.
- The same for a response argument (construct `ArgumentEngine` with
  `{ id, version, respondsTo: { argumentId: "target", argumentVersion: 1 } }`;
  if construction needs more, use `build` from `test/core/response-fixtures.ts`).
  This pins the case below.

Both fail after step 2 (a new object every time). Watch them fail.

Then in `buildReactiveSnapshot` (`:566-567`): when `dirty.argument` and `prev`
exist, compute `next = this.getArgument()` and use `prev.argument` if
`sameArgumentEntry(prev.argument, next)`, else `next`. Add a module-level
helper `sameArgumentEntry(a, b)` near `withOwnRespondsTo` (`:3345`): true when
both have the same set of own keys and every value is `Object.is`-equal,
except `respondsTo`, compared by its `argumentId` and `argumentVersion`.
Reason (comment it): `getArgument()` copies `respondsTo` on every read
(`withOwnRespondsTo`, `:3357-3359`), so a plain identity test would never
match for a response.

Done when: both new tests pass and `pnpm run test` passes. Commit: "Keep the
reactive snapshot's argument object when its fields are unchanged".

### 4. `setExtras` notifies subscribers (spec criterion 2)

Test first, in `test/core/reactive.test.ts` under `describe("ArgumentEngine
subscribe")`: "notifies subscriber when the argument's extras are set" and
"… are updated" — a subscriber registered before `setExtras({ title: "T" })`
/ `updateExtras({ title: "U" })` is called exactly once, and
`getSnapshot().argument` `toEqual` `getArgument()` with the new `title`.
Watch them fail (count 0).

Fix: in `setExtras` (`:805-847`), call `this.notifySubscribers()` after the
argument has been stamped (after `collector.setArgument(...)`, before the
`return`). `updateExtras` calls `setExtras`, so it needs nothing.

Done when: both tests pass; `pnpm run test` passes. Commit: "Notify
subscribers when the argument's extras change".

### 5. `ensureClaimBoundVariable` records a variable it creates (spec criteria 3, 4)

Test first, in `test/core/reactive.test.ts`:

- "records a variable created by ensureClaimBoundVariable": library with an
  extra claim `claim-2`; after `getSnapshot()`, call
  `ensureClaimBoundVariable("claim-2")`; assert one notification, the new id
  in `getSnapshot().variables`, `getSnapshot().argument` `toEqual`
  `getArgument()`, and `getCollectionChecksum("variables")` equal to its
  value after `flushChecksums()` (read it, flush, read again, compare).
- "does nothing when ensureClaimBoundVariable finds the variable": second call
  for the same claim; no notification; `getSnapshot()` `toBe` the previous
  snapshot.
- (As built: "adds no notification when a derivation premise creates its
  claim's variable", comparing the count with and without the variable
  already present, because the call notifies twice already; see the
  implement round.) Originally planned as "notifies once when a derivation
  premise creates its claim's variable":
  `createPremise({ type: "derivation", derivedClaimId: "claim-2" })`, one
  notification. (Passes before and after; it guards the private variant.)

Watch the first fail.

Fix:

- Rename the body of `ensureClaimBoundVariable` (`:1306-1345`) into a private
  method `findOrCreateClaimBoundVariable(claimId): { variable:
  TClaimBoundVariable; created: boolean }`, doing exactly what the public
  method does today.
- The public `ensureClaimBoundVariable` calls it; when `created`, it calls
  `this.markDirty()`, sets `this.reactiveDirty.variables = true`, and calls
  `this.notifySubscribers()`; it returns `variable` either way.
- `createPremiseWithId` (`:1083-1097`) calls the private method and uses
  `created` instead of its `variablesBefore` set, which is then removed.
- `populate-from.ts:145` keeps calling the public method (it gains one
  notification per created variable, as the spec accepts).

Done when: the three tests pass; `pnpm run test` passes. Commit: "Record a
variable created by ensureClaimBoundVariable".

### 6. Documentation Sync

Evaluated entries (the change touches code and visible behaviour, not the CLI
or schemas):

- `docs/changelogs/upcoming.md` — **fires** (Any-Code-Change). Create it if it
  does not exist yet (the other item in this worktree may create it first),
  headed like `docs/changelogs/v6.0.3.md`; under `## Fixed`, one entry
  naming `markDirty()` marking the snapshot's argument entry, the
  `sameArgumentEntry` reuse, `setExtras` notifying, and
  `ensureClaimBoundVariable` recording, with the tests that pin them.
- `docs/release-notes/upcoming.md` — **fires** (visible behaviour). Create it
  if absent, headed like `docs/release-notes/v6.0.3.md`; under `## Fixed`:
  the live snapshot's argument now shows current checksums after every edit;
  `setExtras`/`updateExtras` and a creating `ensureClaimBoundVariable` now
  notify listeners; and the disclosure that `snapshot.argument` gets a new
  object after any edit that changes its checksums (nearly every structural
  edit), but keeps its identity when nothing in it changed.
- `docs/api-reference.md` — **fires** (documented behaviour changes):
  `getSnapshot()` section (`:508-510`): add that the `argument` entry always
  carries current checksums and keeps its identity only while every field is
  unchanged. `setExtras` (`:486-494`): add that subscribers are notified.
  `ensureClaimBoundVariable` (`:51-61`): add that creating a variable counts
  as an edit (subscribers notified, snapshot updated); finding one does not.
- `src/lib/core/interfaces/argument-engine.interfaces.ts` — **fires**: the
  JSDoc of `ensureClaimBoundVariable` (`:428-447`), `setExtras`
  (`:1027-1037`) and `getSnapshot` (`:921-926`) gets the same sentences.
- `skills/proposit-core/docs/persistence.md` — **fires** ("Reacting to
  changes", `:105-107`): one sentence that the `argument` part carries
  current checksums and changes identity when they change.
- `README.md` (Public-CLI-API), `README.md#invalid-constructions`,
  `AGENTS.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`,
  `premise-engine.interfaces.ts`, `shared.interfaces.ts`,
  `library.interfaces.ts`, `proposit-core.ts`, `argument-library.ts`,
  `fork-library.ts`, `fork-namespace.ts`, `examples/arguments/*.yaml`,
  `skills/proposit-core/SKILL.md`, `skills/proposit-core/docs/cli.md` — do
  not fire: no CLI, schema, validation rule, error code, new invariant or
  library-level API changes. README's reactive section (`:610-680`) states
  nothing the fix contradicts.

Done when: the files above are written, `pnpm run lint` passes. No public
signature changes, so `docs/api-surface.txt` must be unchanged: `pnpm run
build` passes with no API-surface difference. Commit: "Document the reactive
snapshot fixes".

### 7. Final checks

`pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run build`;
quote the summaries in the implement round. Grep the diff for planning
language (work-item names, stage names, `docs/work`) in source and tests.

## Coverage

| Spec criterion | Step |
| -------------- | ---- |
| 1              | 1, 2 |
| 2              | 4    |
| 3              | 5    |
| 4              | 5    |
| 5              | 3    |
| 6              | 7    |

## Verification

Everything in the spec is checked by tests. Not checked by a test: that a real
React component re-renders on the new notifications; the tests exercise the
`subscribe` / `getSnapshot` contract `useSyncExternalStore` relies on, which
is the same check.
