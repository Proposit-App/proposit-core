# Upcoming release notes

## Fixed

- **An undercut of a derivation premise that is the conclusion now carries.**
  When an argument's conclusion premise is a derivation premise (rule D-6
  forbids it, but the argument still evaluates) and a reader agrees with a
  response undercutting that premise's root, `carryAnswers` now carries the
  rejection, so evaluating with the merged input reports
  `conclusionInferenceRejected`, as evaluating with the same decision by hand
  always did. It used to report the link as not carried, with reason
  `derivationOperator`.
- **Rebasing a response notices this case moving.** A link on such a root is
  now reported as changed in `position` when the premise gains or loses the
  conclusion role between versions of the argument answered.
