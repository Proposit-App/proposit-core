# Decide what happens to other edits when clean-up cannot finish on one premise

In the default (assistive) editing mode, every edit made through a premise
object runs automatic clean-up (normalization) over all premises of the
argument. If clean-up fails on one premise, the edit is refused, even when it
was to a different premise. Until that premise is fixed, every edit that runs
clean-up is refused.

Two ways to reach it are reproduced: a narrow `positionConfig` that runs out of
positions between siblings, and a `generateId` that returns an id the premise
already holds (a counter that restarts after a reload). 5,800 random arguments
with default options never triggered it.

What the engine should do instead needs the maintainer's decision: for example
keep the edit and leave that premise as it was, or keep refusing but say which
premise is at fault.

## Origin

Found while specifying the item below; the maintainer chose on 2026-12-03 to
file it separately.

## References

- proposit-core.work/2026-12-02-restore-other-premises-when-a-premise-edit-s-clean-up-fails
  — makes such a refusal leave no partial changes; keeps the refusal itself.
