# Notify subscribers once, after removePremise has finished

`ArgumentEngine.removePremise` should notify subscribers once, when the removal is complete. Today it first notifies them when the premise is gone but the variables bound to it still exist, and again as each of those variables is removed. A subscriber that reads or evaluates the argument on the first notification sees it half changed.

Example: `V` is bound to a premise `X ∧ Y`, the premise `V → B` is accepted, the conclusion is `B`, and `X` and `Y` are true, so `B` is true. Remove `V`'s premise. A subscriber that evaluates on the first notification gets a conclusion of unknown. Nothing wrong remains once the removal has finished.

In `removePremise`, `finalizeChanges` notifies before the loop that removes the bound variables. `holdNotifications` already exists for holding notifications until an edit is complete.

## Origin

Found on 2026-12-03 by a review of two merged changes together. The behaviour is older than both, so it was left for a change of its own: it alters how many notifications subscribers get, which needs its own tests and release note.

## References

- `src/lib/core/argument-engine.ts`, `removePremise` and `holdNotifications`: where the notification is sent and how to hold it.
- `proposit-core.work/2026-12-02-restore-other-premises-when-a-premise-edit-s-clean-up-fails`: the change to how a failed edit is undone and announced, which any fix must keep.
