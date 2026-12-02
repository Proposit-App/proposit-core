---
verdict: accepted
judges: 1
---

# Review round 1

Reviewed by a separate read-only reviewer agent that did not write the code, in
a frozen checkout at `8acc0469` (everything after `63fa0aeb` outside
`docs/work`). The dispatching session wrote this round from that report.

## Checks run

- `pnpm run typecheck`, `pnpm run lint`: exit 0.
- `pnpm run test`: 152 files passed, 5 skipped; 3388 tests passed, 15 skipped.
- `pnpm run build`: exit 0, including the export-documentation and API-surface
  checks.
- `bash scripts/smoke-test.sh`: passed; its evaluate output carries
  `"contestedClaimIds": []`.
- The new suite run against the old `argument-evaluation.ts`: all 8 tests fail,
  each on the new field.

## Acceptance criteria

1. Met: two variables of one claim answered true and false list the claim;
   `contestedVariableIds` stays empty.
2. Met: the same when propagation derives the second variable the other way.
3. Met: a variable contested on its own lists its claim, and the claims of the
   contested variables equal `contestedClaimIds`.
4. Met: agreeing and partly unknown claims are not listed.
5. Met: the field is present with diagnostics on and off; it is computed before
   `includeDiagnostics` is read.
6. Met: two versions of one claim count as one claim (keyed by `claimId`).
7. Met: a variable no evaluated premise names is ignored (the loop runs over
   `referencedVariableIds`).
8. Met: the list is sorted.
9. Met: no existing result changes; the full suite passes, no existing test was
   edited, and the other aggregate assertions in tests 1 and 2 pass against the
   old code.
10. Met: the API surface changed by exactly one line,
    `+Property lib.TCoreArgumentEvaluationResult.contestedClaimIds`.

## Capabilities

`capabilities.yaml` declares nothing; the project keeps no capabilities ledger.

## Against the repository's invariants

The change groups every variable of a claim and never picks one by id order;
it reads only settled propagation values and touches nothing attribution or
the forced-true sets feed; it combines with `joinKnowledge`, which is
order-independent, and sorts the result. Extra probes (axiomatic and citation
claims, derivation suppressed by an unsatisfiable premise set, a reader's own
assertion contested by propagation, reversed creation orders) all behaved as
the spec says. No private repository names or planning language were found.

## Note

A premise the reader struck is still read for the reader's own values, so a
claim whose two variables the reader answers oppositely is listed even when one
variable appears only in a struck premise. That matches the spec; a value a
struck premise would have derived is not counted.
