# Upcoming changelog

## Added

- `TCoreArgumentEvaluationResult.contestedClaimIds` (`src/lib/types/evaluation.ts`),
  computed in `evaluateArgument` (`src/lib/core/evaluation/argument-evaluation.ts`)
  beside `contestedVariableIds`: the claim-bound variables among
  `referencedVariableIds` are grouped by `claimId` (version ignored), each
  group's settled values from `closeUnderAcceptedOperators` are folded with
  `joinKnowledge`, and the claim ids whose join is `CONTESTED` are returned
  sorted. Reported unconditionally, like `contestedVariableIds`.
- Tests: new `test/evaluation/contested-claims.test.ts`; the evaluation test
  builder (`test/evaluation/fixtures.ts`) gains `extraVariables`, which binds
  a further variable to an existing claim, optionally at a later claim
  version.
