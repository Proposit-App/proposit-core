# Upcoming changelog

## Fixed

- `carryAnswers` now carries an undercut of the root of a derivation premise
  that is the conclusion (which D-6 forbids, but evaluation still runs) as
  `rejected`, matching `evaluate`, which reports `conclusionInferenceRejected`
  for that rejection. `carryInference` (`src/lib/core/response/carry.ts`)
  tests "at the conclusion's root" before "in a derivation premise"; it used
  to report the link as `derivationOperator`. An operator below that root
  still reports `derivationOperator`.
- `classifyBindings` reports a link on a derivation premise's root operator
  as changed in `position` when that premise gains or loses the conclusion
  role between versions, since what an undercut there carries now changes
  with it. `bindingPositionOf` (`src/lib/core/response/fingerprint.ts`) gives
  that root operator its own internal label, `derivationConclusionRoot`,
  distinct from both `conclusionRoot` and `inDerivation`; a variable at that
  root keeps `inDerivation`, so gaining sources above it is not reported.
  The separate label means a conclusion root whose premise
  changes between freeform and derivation (same expression ids) is still
  reported as changed in `position`. The public `positionClassOf` is
  unchanged and still returns `inDerivation`. The `position` wording in
  `TBindingChangeReason` and `docs/api-reference.md` now lists exactly when
  it fires.

Pinned by `test/core/response-carry.test.ts` ("a derivation premise that is
the conclusion") and `test/core/response-rebase.test.ts`.
