# Spec: the reactive snapshot keeps stale argument checksums after an edit

## Capability changes

None in the ledgers. This project keeps no capability records
(`tcw capabilities list` prints nothing), and the taxonomy has no entry for
the reactive snapshot. `capabilities.yaml` declares no capability or taxonomy
changes. The fix changes behaviour a consumer can see (what
`getSnapshot().argument` holds, and one new subscriber notification), which
the release notes disclose.

## Problem

Grounded in the code at commit `63fa0aeb` (all paths in
`src/lib/core/argument-engine.ts` unless named otherwise).

`getSnapshot()` (`:541-543`) returns `buildReactiveSnapshot()` (`:545-621`),
which keeps one cached snapshot and rebuilds only the parts marked in
`reactiveDirty` (`:280-286`). The argument entry is rebuilt only when
`reactiveDirty.argument` is set; otherwise the previous object is reused
(`:566-567`). That entry is the result of `getArgument()` (`:782-789`), which
stamps the argument's `checksum`, `descendantChecksum` and `combinedChecksum`
at the moment it is read.

Those checksums depend on much more than the argument entity:
`flushChecksums()` (`:2589-2654`) builds the meta checksum from the argument
entity merged with the role state (so `conclusionPremiseId` counts,
`:2595-2603`), and the descendant checksum from every premise's combined
checksum and every variable's checksum (`:2606-2645`).

`reactiveDirty.argument` is set in only two places:

- `markReactiveDirty` (`:659-693`), called from `finalizeChanges`
  (`:437-445`), sets it only when the changeset carries an argument entry
  (`:662-664`). Adding or removing a premise or variable, changing the
  conclusion, or editing a variable produces a changeset with no argument
  entry, so the snapshot's argument keeps its old checksums.
- `rollback` (`:2564-2571`) resets every flag.

The other paths that change what `getArgument()` returns set nothing on the
argument entry:

- The premise mutation callback wired in `wirePremiseEngine` (`:396-400`)
  and `patchExpressionAppFields` (`:1933-1936`) set only
  `reactiveDirty.premiseIds`.
- `setExtras` (`:805-847`, and `updateExtras`, `:849-859`, which calls it)
  replaces the argument entity and calls `markDirty()` (`:840`), but sets no
  reactive flag **and notifies no subscriber**. The snapshot keeps the old
  extras (for example the old `title`), and a store built on `subscribe` is
  never told to read it again.
- `ensureClaimBoundVariable` (`:1306-1345`) is public and, when the claim has
  no variable yet, stores a new one (`:1342-1345`) without calling
  `markDirty()`, setting a reactive flag, or notifying. The snapshot's
  `variables` entry and `argument` checksums stay old, and so does
  `getCollectionChecksum("variables")` (`:2575-2584`), which trusts
  `checksumDirty`. (`getArgument()` itself is right, because it flushes on
  every call.) Inside `createPremise` (`:1088-1097`) the same method is
  followed by `finalizeChanges`, so only a direct call is affected.

`markDirty()` (`:2656-2664`) is the one place that clears the argument's
cached checksums, and every path above except `ensureClaimBoundVariable`
already reaches it: `finalizeChanges` (`:440`), the premise callback
(`:397`), `patchExpressionAppFields` (`:1934`), `setExtras` (`:840`),
`createPremiseWithId` (`:1047`), `rebaseResponse` (`:1565`) and `rollback`
(`:2564`).

Reproduced at `63fa0aeb` with a scratch test that read
`getSnapshot().argument` before and after each edit and compared its
`combinedChecksum` with `getArgument().combinedChecksum`:

| Edit                                           | Snapshot checksum stale | Notified |
| ---------------------------------------------- | ----------------------- | -------- |
| `pm.addExpression`                             | yes                     | yes      |
| `addVariable`                                  | yes                     | yes      |
| `createPremise`                                | yes                     | yes      |
| `removePremise`                                | yes                     | yes      |
| `setConclusionPremise`                         | yes                     | yes      |
| `updateVariable` (symbol)                      | yes                     | yes      |
| `removeVariable`                               | yes                     | yes      |
| `ensureClaimBoundVariable` (new claim)         | yes                     | **no**   |
| `setExtras({ title })`                         | old `title` kept        | **no**   |

`patchExpressionAppFields` and a premise's `setExtras` showed no staleness in
that run only because the fields patched were outside the default checksum
fields; with a field in the checksum configuration, the patch is stale too,
by the same path.

## Goals

- After any engine edit, `getSnapshot().argument` equals what
  `getArgument()` returns at that moment: same fields, same three checksums.
- `setExtras` and `updateExtras` notify subscribers, like every other edit.
- A direct `ensureClaimBoundVariable` call that creates a variable is
  recorded like any other edit: the argument's cached checksums are cleared,
  the snapshot's `variables` and `argument` entries are rebuilt, and
  subscribers are notified once. A call that finds an existing variable
  changes nothing and notifies no one.
- `getSnapshot().argument` keeps its object identity across an edit that
  leaves every one of its fields unchanged (an edit inside a premise that
  touches no checksum field, for example). The snapshot contract
  (`docs/api-reference.md`, "Unchanged slices keep the same object
  reference") holds for the argument entry too.

## Non-goals

- `PremiseEngine.loadExpressions` (`src/lib/core/premise-engine.ts:1561-1577`)
  also bypasses the argument's bookkeeping, but it is a restoration helper
  that loads data "as-is" and is called only from the engine's own
  construction path (`argument-engine.ts:2490`), which resets everything
  afterwards. Unchanged.
- `removePremise` notifies twice when it also removes the premise's bound
  variable (one `finalizeChanges` each, `:1176-1182`). Every notification is
  followed by a correct snapshot, so this is not a staleness defect; the
  count is unchanged.
- The checksum algorithm, the checksum fields, and what any changeset
  contains.
- `getArgument()` already flushes on every read; it is unchanged.

Sweep (repository-wide): `cachedReactiveSnapshot` (`:287`) is the only
reactive snapshot cache in `src/` (`grep -rn "private cached" src/lib`).
Its premise entries are rebuilt from `reactiveDirty.premiseIds`, filled by
every premise mutation and every changeset naming a premise or expression;
a premise's checksums do not depend on any variable
(`premise-engine.ts:1515-1544`), so a variable edit cannot leave a premise
entry stale. Its `variables` entry is rebuilt whenever a changeset names a
variable; the one path that adds a variable without a changeset is
`ensureClaimBoundVariable`, covered above. Its `roles` entry is rebuilt
whenever a changeset carries roles, which every role change does.

## Design

1. **`markDirty()` also marks the snapshot's argument entry dirty**
   (`reactiveDirty.argument = true`). The snapshot's argument entry carries
   the argument's checksums, and `markDirty()` is the one place those
   checksums are invalidated, so tying the two together covers every present
   path and any future one that remembers to call `markDirty()`. The
   `changes.argument` branch in `markReactiveDirty` becomes redundant and is
   removed.
2. **The argument entry is replaced only when it changed.** When the entry is
   dirty and a previous snapshot exists, `buildReactiveSnapshot` reads
   `getArgument()` and reuses the previous object if both have the same set
   of keys and every value is identical (`Object.is`). Without this, design
   point 1 would give `snapshot.argument` a new identity on every edit
   anywhere in the argument, including edits that change none of its fields.
   The comparison is shallow: argument extras set through `setExtras` are
   replaced wholesale, so a nested value that changed is a new object.
3. **`setExtras` notifies subscribers** after it has recorded the change.
   `updateExtras` calls `setExtras`, so it is covered.
4. **`ensureClaimBoundVariable` records a created variable.** The public
   method keeps its signature and return value. When it creates a variable
   it calls `markDirty()`, sets `reactiveDirty.variables`, and notifies
   subscribers. `createPremiseWithId`, which already records the variable
   through its own changeset and `finalizeChanges`, calls a private variant
   that does the creation without the recording, so creating a derivation
   premise notifies no more often than before. `populateFrom`
   (`src/lib/grammar/populate-from.ts:145`) calls the public method and so
   gains one notification per variable it creates, each followed by a
   correct snapshot.

## Acceptance criteria

Each is a test in `test/core/reactive.test.ts` (or beside the existing
`patchExpressionAppFields` tests in `test/core/expression-mutations.test.ts`
for the patch case), and each of 1-3 fails on `63fa0aeb`.

1. For each of these edits, made after a `getSnapshot()` call:
   `pm.addExpression`, `patchExpressionAppFields` (on an engine whose checksum
   configuration includes the patched field), `addVariable`, `createPremise`,
   `removePremise`, `setConclusionPremise`, `updateVariable`,
   `removeVariable` — the next `getSnapshot().argument` is deep-equal to
   `getArgument()` (`toEqual`), and in particular its `combinedChecksum`
   equals `getArgument().combinedChecksum`.
2. After `setExtras({ title: "T" })` and after `updateExtras({ title: "U" })`:
   a subscriber registered before the call was called exactly once, and
   `getSnapshot().argument` is deep-equal to `getArgument()` (so its `title`
   is the new one).
3. After `ensureClaimBoundVariable` for a claim in the library that the
   argument has no variable for: a subscriber was called exactly once; the
   new variable's id is a key of `getSnapshot().variables`;
   `getSnapshot().argument` is deep-equal to `getArgument()`; and
   `getCollectionChecksum("variables")` equals the value it has after an
   explicit `flushChecksums()`. A second call for the same claim notifies no
   one and leaves `getSnapshot()` the same object.
4. `createPremise` with type `"derivation"` for a claim the argument has no
   variable for notifies a subscriber as many times as it does for a claim
   that already has one: creating the variable adds no notification.
   (Corrected during implementation: this spec first said "exactly once",
   but the call already notifies twice at `63fa0aeb`, once from
   `finalizeChanges` and once from the premise's own mutation callback when
   the naked-Q expression is appended. That count is unchanged.)
5. After a premise `setExtras` with a field outside the checksum
   configuration, `getSnapshot().argument` is the same object (`toBe`) as
   before the call, while that premise's entry is a new object.
6. The existing suites pass unchanged: `pnpm run test`, `pnpm run typecheck`,
   `pnpm run lint`.

## Risks

- **More notifications and new identities.** `setExtras` / `updateExtras`
  and a creating `ensureClaimBoundVariable` now notify where they did not.
  `snapshot.argument` gets a new identity after any edit that changes its
  checksums, which is nearly every structural edit. A consumer that memoises
  on `snapshot.argument` re-renders more often, which is the point: it was
  rendering old checksums. Disclosed in the release notes.
- **`populateFrom` notifies more times.** One extra notification per created
  variable, during one call. Each is followed by a correct snapshot.
- **Shallow comparison misses a mutated nested value.** If a consumer mutates
  an object held in the argument's extras in place, the entry would be
  reused. The engine never does that, and `setExtras` replaces the entity, so
  this needs a consumer to mutate engine-held data directly, which nothing
  supports today.
