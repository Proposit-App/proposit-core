# Implement round 2

Answers `review/round-1.md` (verdict `rejected`): the defect it took into this
change, `ArgumentEngine.patchExpressionAppFields` never calling the
argument's `markDirty()`.

## What was done

1. **Failing test first.** `test/core/response-fixtures.ts` gained an optional
   `checksumConfig` on `build`, so a response engine can be built with one.
   New test in `test/core/response-check-cache.test.ts`: "notices an operator
   patched in place when the checksum leaves operators out". The response has
   the premises `R1`, `R1 ∨ ¬x` and the link `¬x`, under a `checksumConfig`
   whose `expressionFields` are the defaults without `operator`. The link is
   checked (`asserted`), then `patchExpressionAppFields` turns the `or` into
   `implies`, the test confirms the argument's `combinedChecksum` did not
   change, and the link is checked again against the same snapshot object.
   It asserts on the status `checkLink` returns, which must now be `follows`.
   Run against the unchanged source:

   ```
   × notices an operator patched in place when the checksum leaves operators out 6ms
   AssertionError: expected { status: 'asserted', …(2) } to match object { status: 'follows' }
   Tests  1 failed | 5 passed (6)
   ```

   The stale analysis was served: the revision did not move and the checksum
   could not see the change.

2. **Two more gaps on the same path, found while reading what `markDirty`
   clears and what other premise mutations do.** Each has a test in the
   existing `patchExpressionAppFields` block of
   `test/core/expression-mutations.test.ts`, and each failed first:
   - "the argument's premises collection checksum follows a patch":
     `getCollectionChecksum("premises")` is guarded by the argument's
     `checksumDirty` flag, which only `markDirty` sets, so it returned the
     value from before the patch, with the default checksum settings.
     Fail-before: `AssertionError: expected '0ea2ed16' not to be '0ea2ed16'`.
   - "tells subscribers and refreshes the reactive snapshot": every other
     premise mutation reaches the argument through the premise's mutate
     callback (`wirePremiseEngine`), which calls `markDirty`, marks the
     premise for the reactive snapshot and notifies subscribers.
     `patchAndMarkExpression` calls none of that, so no subscriber was told
     and `getSnapshot()` returned the earlier object. Fail-before:
     `AssertionError: expected +0 to be 1`.

3. **Fix.** `src/lib/core/argument-engine.ts`, `patchExpressionAppFields`,
   after `pm.patchAndMarkExpression(...)`:
   - `pm.flushChecksums()`. Other premise mutations flush the premise before
     notifying (`finalizeExpressionMutation`), and the reactive snapshot reads
     expressions without flushing. With only the other three lines, the
     reactive-snapshot test still failed on the expression's checksum
     (`expected '622ece47' not to be '622ece47'`), so this line is needed.
   - `this.markDirty()`: confirmed it is the private method that bumps
     `revision` and clears the cached meta, descendant, combined and
     collection checksums.
   - `this.reactiveDirty.premiseIds.add(pm.getId())` and
     `this.notifySubscribers()`, matching the mutate callback.

4. **Each pin proven against a plausible wrong fix.** With every line but
   `this.markDirty()` in place, the `checkLink` test and the collection
   checksum test both fail ("Tests 2 failed | 61 passed (63)"), and pass once
   it is restored.

5. **Other paths.** `patchAndMarkExpression` has one caller,
   `patchExpressionAppFields`. The other place in `ArgumentEngine` that
   changes a premise's expressions without the mutate callback is the
   restore in `fromData` (`pe.loadExpressions(...)`), which builds a new
   engine: a new asker and a revision from 0, and it ends with its own
   `markDirty()`. Nothing else needed changing. `PremiseEngine.loadExpressions`
   is left alone, as the review said.

6. **Documentation Sync.**
   - `docs/changelogs/upcoming.md` [Any-Code-Change]: fired; a Fixed entry
     added.
   - `docs/release-notes/upcoming.md` [Public-API]: fired, since subscribers,
     `getSnapshot` and `getCollectionChecksum` behave differently after a
     patch; a Fixed entry added.
   - `docs/api-reference.md` [Public-API] and
     `src/lib/core/interfaces/argument-engine.interfaces.ts`
     [Public-Engine-API]: the JSDoc and the reference entry for
     `patchExpressionAppFields` describe its effect on checksums. What they
     said stayed true, but they did not say the argument is told; one
     sentence added to each, and to the JSDoc on the class method.
   - Not fired: `README.md` and `README.md#invalid-constructions`,
     `AGENTS.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, the other
     interface files, `proposit-core.ts`, the library files,
     `examples/arguments/*.yaml`, `skills/proposit-core/**` (the skill's
     mentions of `patchExpressionAppFields` concern clearing a field, which
     did not change). No signature, error, rule or schema changed.

Commit on branch `fix/response-check-cache`: `9bcb82ee`.

## Test result

`pnpm run check`, run just now, exit 0:

```
All matched files use Prettier code style!
 Test Files  149 passed | 5 skipped (154)
      Tests  3338 passed | 15 skipped (3353)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
```

Three tests more than round 1 (3335), the three added here. No existing
test's expectation changed, so the extra `markDirty`, flush and notification
did not alter any checksum another test pins. `docs/api-surface.txt` has no
diff.

## What the plan or spec got wrong

- The review asked for one line, `this.markDirty()`. That fixes the cache and
  the cached argument checksums, but not the reactive snapshot or
  subscribers, which the same method also skipped; and notifying without
  flushing the premise hands subscribers expression checksums from before
  the patch. The fix is four lines for that reason.
- Round 1's spec and plan described `patchExpressionAppFields` as a path
  that reaches `markDirty` (the revision half of the key relied on it). It
  did not; it does now.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy changes, and
this fix adds none: it is a correctness fix to an existing method.

## Autonomous decisions

- **Notify subscribers and mark the reactive snapshot, not only
  `markDirty`.** The brief asked for `markDirty` and for anything else on the
  same path that bypassed the argument to be fixed the same way. The mutate
  callback every other premise change goes through does all three, and the
  reactive gap was shown by a failing test, so it was taken in.

## Would have asked the maintainer

- Should a restore path notify its owning argument?
  `PremiseEngine.loadExpressions` changes a premise's expressions and marks
  only the premise. The argument's revision, cached checksums, reactive
  snapshot and subscribers are not told. The response check still notices it
  through the checksum. Left unchanged, as the review recorded.
- `patchExpressionAppFields` takes an unfiltered `Partial<TExpr>`, so it can
  change `variableId`, `parentId` or `operator`, which are structural, not
  application fields. It does not re-index the expression or run the grammar
  checks for them. Whether it should refuse those fields is a contract
  question, not changed here.
- Seen, not checked to the end: the reactive snapshot's `argument` entry is
  rebuilt only when a change sets `reactiveDirty.argument`, and premise
  mutations add only the premise id, so its checksums may lag after any
  expression edit, not only a patch. It concerns every mutation, not this
  method, so it is noted rather than changed.
