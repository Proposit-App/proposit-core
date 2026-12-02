## What and why

An edit made directly through a premise object is checked, and restored on
failure, for that premise alone. If the automatic clean-up (normalization) that
follows the edit changes other premises of the same argument and the edit then
fails, those other premises are believed to keep their changes, leaving the
argument partly edited.

Found while specifying in-place rollback (2026-12-02); not reproduced yet.

## Product changes

If it is real: a failed premise edit leaves the whole argument as it was.

## Out of scope

Changing what normalization does.

## Constraints

First reproduce it. If no clean-up step can change another premise and then
fail, close this item with the reasoning. A fix must not make every premise
edit save a copy of the whole argument unless the maintainer agrees to that
cost; prefer saving other premises only when the clean-up is about to touch
them. The maintainer chose (2026-12-02) to keep this out of the rollback work
and reproduce it first.

## References

- `PremiseEngine.withValidation` and the argument-level `withValidation` in
  `src/lib/core/argument-engine.ts` and the premise engine.
- The in-place rollback work item of 2026-12-02, whose spec lists this as a
  non-goal.
