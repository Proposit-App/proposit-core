# The reactive snapshot keeps stale argument checksums after a premise changes

Found while reviewing the response check-analysis cache fix (2026-11-18). The reviewer confirmed it with a probe. It is unrelated to that fix and was already present at `59019808`.

## Problem

`ArgumentEngine.getSnapshot()` builds its reactive snapshot in `buildReactiveSnapshot`. That function reuses the previous `argument` entry unless `reactiveDirty.argument` is set (`src/lib/core/argument-engine.ts`, around lines 563-564). A premise mutation goes through the mutate callback set in `wirePremiseEngine` (around line 398), and `patchExpressionAppFields` does the same. Both set only `reactiveDirty.premiseIds`.

`getArgument()` stamps the argument's checksums at the moment it is read (around lines 782-789). So the snapshot's `argument` entry keeps the checksums it had when it was last rebuilt.

Probe: an ordinary `pm.addExpression`, with no patch involved.

- Before: `snapshot.argument.combinedChecksum` is `40f636af`.
- After: it is still `40f636af`, and it is the same object.
- Meanwhile `getArgument().combinedChecksum` returns `aa00ca08`.

## Consumer impact

A UI that shows `snapshot.argument.combinedChecksum` (or descendant or collection checksums) from `getSnapshot()` after an expression edit sees the value from before the edit.

## Proposed direction

Set `reactiveDirty.argument = true` wherever a premise change marks the argument dirty. That covers the mutate callback and `patchExpressionAppFields`.

The fix changes behaviour that consumers can see: `snapshot.argument` gets a new object identity on every expression edit. A consumer that memoises on that object will re-render more often. Disclose this in the release notes.

## Tests

- After `addExpression` on a premise, `getSnapshot().argument.combinedChecksum` equals `getArgument().combinedChecksum`.
- The same holds after `patchExpressionAppFields`.

## Added 2026-12-02

A backlog audit at v6.0.3 reproduced the defect against the built library and
found it wider than described above. Adding a variable and creating a premise
also leave `getSnapshot().argument` holding the old checksums while
`getArgument()` reports new ones. Both go through `finalizeChanges` →
`markReactiveDirty`, which marks the argument entry dirty only when the
changeset itself carries an argument entry. The request therefore covers every
edit that changes the argument's checksums, not only premise edits; the tests
should include `addVariable`, `createPremise` and `removePremise` beside
`addExpression` and `patchExpressionAppFields`. `markDirty()` in
`src/lib/core/argument-engine.ts` is the one place that clears the argument's
cached checksums, which makes it a candidate for where the fix lands; spec
decides.
