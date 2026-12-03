---
verdict: accepted
judges: 3
---

# Review round 3

The verdict of a separate agent that did not write the code, read-only, at `afc0676a`, after `main` was merged into the branch. The main session only wrote it down. It had asked for rejection only for a defect an ordinary caller could meet, a regression from `main`, or a false criterion or documentation statement, with anything else listed as a note.

## Checks

`pnpm run check` exited 0 (3670 tests passed, 15 skipped). `bash scripts/smoke-test.sh` exited 0.

## Acceptance criteria

All twelve are met; the tests are in `test/core/rollback.test.ts`. 1 to 7 fail on `main` and pass here. 8 and 9 pass on both, as the spec says. `capabilities.yaml` lists no records.

The four points of `round-2.md` are fixed: 15 of the current tests fail on the round 2 code. In a random comparison about 47,000 edits failed, and each restored the exact earlier state except 229 `rollback` calls, the exception `docs/api-reference.md` documents.

## Notes that do not block acceptance

1. `implement/round-3.md` says objects returned by an edit never showed patched fields. On `main`, the `result` of `toggleNegation` and `changeOperator` did. The release notes mention only objects from `getExpression`.
2. `AGENTS.md` says every path that changes the argument runs inside `undoingOnError`. `setBehavior` and `PremiseEngine.loadExpressions` do not.
3. Two comments about `DetachedPremiseError` run past the usual width.

These are corrected on `main` after the merge.
