# Carry an undercut at the root of a derivation premise that is the conclusion

Found by the combined 6.0.0 review (carrying), and confirmed by running a probe.

## What and why

`carryInference` (`src/lib/core/response/carry.ts`, the derivation check) tests "in a derivation premise" before "at the conclusion root".

Suppose X's conclusion is a derivation premise `S → Q`. That breaks rule D-6, but D-6 is a Derivable-tier rule, so the argument still evaluates. A response Y undercuts its root, and the reader agrees with Y:

- carrying reports `derivationOperator`, a reason that says evaluation ignores the decision;
- `evaluate` with that rejection returns `conclusionInferenceRejected: true`, because `argument-evaluation.ts` (around lines 334-337) does not exempt derivation premises.

So a decision evaluation would act on is left uncarried. No wrong value is carried, only a value evaluation would use is missed, under a misleading reason.

The change: make carrying and evaluation agree on this case. The original request named two directions and asked that one be chosen before changing anything: test "at the conclusion root" before "in a derivation premise", so the undercut carries `rejected` and sets `conclusionInferenceRejected`, matching the carry table's conclusion-root row; or leave the behaviour and document the case in the carry table. Choosing between them is spec's job.

## Product changes

For a consumer of the library: when an argument's conclusion premise is a derivation premise and a reader agrees with a response undercutting that premise's root operator, `carryAnswers` either carries the rejection (so evaluating with the merged input reports the conclusion's inference withheld) or keeps reporting it as not carried with a documented reason. Which one depends on the direction spec picks. No other carrying outcome changes.

Assumption (no requester available): consumers rely on `carryAnswers` to carry every decision evaluation would act on, as the carry table's opening sentence says ("following what evaluation does with the decision").

## Out of scope

- Changing what `evaluate` does with a rejection at the root of a derivation premise that is the conclusion. The finding treats evaluation as the reference, not the defect.
- Making D-6 (a derivation premise may not be the conclusion) a stronger rule that blocks evaluation.
- Other carrying positions, unless they share the same ordering mistake (assumption: a fix should check its neighbours, such as a reinforce at the same position, and treat them consistently).

## Constraints

- `proposit-core` is a published library; the carrying result is public API. A reason a link is reported under (`TNotCarriedReason`) is part of that surface, so changing which reason or value a case produces is a visible behaviour change and needs changelog and release-note entries.
- AGENTS.md invariants: an operator decision is never a truth value; a value carried from a response is the reader's assertion and enters evaluation only through `variables` and `operatorAssignments`.

## References

- `src/lib/core/response/carry.ts` (`carryInference`): the ordering at fault.
- `src/lib/core/evaluation/argument-evaluation.ts` (struck premises and `conclusionInferenceRejected`, around lines 296-337): what evaluation actually does with each rejection.
- `docs/api-reference.md`, the "Inference links" carry table under `carryAnswers`: the documented contract, whose conclusion-root and derivation-root rows overlap in this case.
- `test/core/response-carry.test.ts`: existing carrying tests, including the conclusion-root and derivation-operator undercut cases.
- No other references were provided (there was no one to ask; this request was written from the review finding and the code).
