# Upcoming changelog

## Fixed

- `carryAnswers` now carries an undercut of the root of a derivation premise
  that is the conclusion (which D-6 forbids, but evaluation still runs) as
  `rejected`, matching `evaluate`, which reports `conclusionInferenceRejected`
  for that rejection. `carryInference` (`src/lib/core/response/carry.ts`)
  tests "at the conclusion's root" before "in a derivation premise"; it used
  to report the link as `derivationOperator`. An operator below that root
  still reports `derivationOperator`.
- `classifyBindings` reports a link on a derivation premise's root as
  changed in `position` when that premise gains or loses the conclusion role
  between versions, since what an undercut there carries now changes with it.
  `bindingPositionOf` (`src/lib/core/response/fingerprint.ts`) counts that
  root as `conclusionRoot`; the public `positionClassOf` is unchanged and
  still returns `inDerivation`.

Pinned by `test/core/response-carry.test.ts` ("a derivation premise that is
the conclusion") and `test/core/response-rebase.test.ts`.
