# Spec: restore other premises when a premise edit's normalization fails

Line numbers are at commit `d931c6a9`. `AE` is
`src/lib/core/argument-engine.ts`, `PE` is `src/lib/core/premise-engine.ts`,
`AN` is `src/lib/grammar/an-rules.ts`.

## Capability changes

None in the capabilities ledger: this project has no capability records, and no
taxonomy term changes. `capabilities.yaml` declares empty lists.

What a consumer can see:

1. A failed edit on a premise object leaves every premise of the argument as it
   was, not only the edited one.
2. A failed `engine.normalize()` leaves every premise as it was (maintainer
   decision 1 below).
3. Both also take back what a subscriber changed in the argument while they
   ran: premises, variables, the conclusion, extras.
4. A failed `ArgumentEngine.setExtras`, `ensureClaimBoundVariable` or
   `patchExpressionAppFields` is undone, like every other edit.
5. `patchExpressionAppFields` replaces the expression object rather than
   changing it, so one read before the call keeps its old fields.

## Problem

**The defect is real**, and was reproduced on 2026-12-02 through the public API.

`PremiseEngine.withValidation` (`PE:326`) copies the edited premise
(`PE:331`), runs the edit, and on failure restores that premise only (`PE:333`).
Normalization runs inside the edit, as its follow-up (`PE:1888`, and `PE:432`,
`PE:618`, `PE:1478`; `AE:536`, `AE:551`). All four normalization rules loop over
**every** premise of the argument (`AN:89`, `AN:194`, `AN:309`, `AN:695`). Each
change to another premise is an edit of its own, which undoes only itself when
it fails. Changes normalization had already finished on other premises stay.

Other premises have something to normalize whenever an argument was loaded as
stored (loading does not normalize, `AE:2614`, `AE:2774`) or was built in
permissive behavior and then switched to assistive (`AE:842`).

### What can fail after another premise was changed

| Failure                                                                                                                                                                                                                                                                                                                                        | Reproduced                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Normalization runs out of positions between siblings (`AN:497`, `AN:630`), with a narrow `positionConfig`                                                                                                                                                                                                                                      | Yes                                                     |
| The consumer's `generateId` returns an id the premise already holds, as a counter that restarts after a reload does (`src/lib/core/expression-manager.ts:1159`)                                                                                                                                                                                 | Yes                                                     |
| A subscriber throws when told about one of normalization's changes                                                                                                                                                                                                                                                                             | Yes                                                     |
| The final check after the edit (`PE:349`). The engine's own (`src/lib/core/argument-validation.ts:164`) looks only at premise-bound variables and the conclusion, which no premise edit changes, so it can fail only when a caller replaced it with `setArgumentValidateCallback`                                                                | No; reachable only that way                             |
| The limit of ten normalization rounds (`AN:839`)                                                                                                                                                                                                                                                                                                | No. 5,800 random arguments with default options hit no failure at all |

The shortest reproduction, with `generateId` a counter starting at `id-1`:

- `p1` is `NOT(NOT(V))`, `p2` is `AND(OR(V, V), V)` whose root has the id
  `id-1`, `p3` is `V`; the argument is loaded with `fromSnapshot`.
- `getPremise("p3").updateExtras({ label: "x" })` throws `S-10: formulaId
  "id-1" already exists in this premise.`
- `p3` is unchanged, but `p1` is now `V`.

### Sweep for the same defect elsewhere

Every place that runs several premise edits in a row, repository-wide:

- **Argument-level edits** run in `ArgumentEngine.withValidation` (`AE:594`),
  which copies the whole argument (`AE:598`) and restores all of it. Not
  affected.
- **`engine.normalize()`** (`AE:2351`) runs the same rules with nothing around
  them. Same defect, reproduced. `removeOrphanOperators`
  (`src/lib/grammar/repair.ts:92`) and the end of `populateFromCitations` and
  `populateFromAxioms` (`src/lib/grammar/permissive-build.ts:44`) call it.
- **Building and repairing calls**: the rest of `populateFromCitations` and
  `populateFromAxioms`, whose build is documented as not undone
  (`permissive-build.ts:30`); `removeUnresolvableVariables` (`repair.ts:60`),
  `removeDuplicateDerivationPremises` (`repair.ts:152`) and
  `dropAxiomsFromMixedAntecedent` (`repair.ts:235`), each a series of complete
  edits. They are not normalization; see maintainer decision 2.

## Goals

1. When an edit made through a premise object fails, every premise of the
   argument is as it was before the edit: expressions, extras, checksums, and
   the argument's expression index.
2. The same holds when `engine.normalize()` fails (decision 1).
3. No premise edit copies the whole argument, and none copies a premise that is
   not copied today, except one a subscriber makes to a premise that is being
   edited.
4. Subscribers told about a change that is then taken back are told again once
   everything is restored.
5. A failed edit never leaves the argument less valid than it was before the
   edit, whatever subscribers changed meanwhile.
6. An edit a subscriber makes during another edit, and that fails, is undone
   exactly, also in the premise being edited. The outer edit's changeset matches
   what the engine then holds.

## Non-goals

- What normalization does, and when it runs.
- Whether a failure while normalizing one premise should refuse an edit to
  another (decision 3).
- Undoing a change of the `behavior` setting, or of the claim libraries.
- The building and repairing calls in the sweep (decision 2).
- The argument accepting the same expression id in two premises, which is its
  own work item.

## Design

Every edit on a premise already copies that premise before it starts
(`PE:331`), including the edits normalization makes. Today the copy is dropped
when the edit succeeds. Instead, while an edit made through a premise object
runs, its argument **keeps the first copy of each other premise** that an edit
inside it changed successfully. If the outer edit then fails for any reason,
its final check included, the argument restores each of those premises from its
kept copy. If it succeeds, the copies are dropped. Nothing extra is copied: the
only added cost is holding the copies until the outer edit ends.

`engine.normalize()` keeps and restores copies the same way.

- The first copy is the right one: it holds the state before the outer edit
  touched that premise.
- Edits nest. A subscriber can make an edit during another one and catch its
  failure, so each edit keeps its own undos and hands them to the edit around
  it only when it succeeds.
- **Edits to the argument are kept the same way.** `ArgumentEngine.withValidation`
  and `rollback` already copy the whole argument before they run. When a
  subscriber makes such an edit, that copy is kept instead of dropped. Undoing
  goes latest first, so the argument's variables, premises and conclusion are
  back before the premises changed earlier are restored. The result is exactly
  the state before the edit, so there is no question of whether that state is
  still allowed. `setExtras` on the argument, which copies nothing, keeps the
  previous argument entry; `patchExpressionAppFields` keeps the previous
  expression object, and `ensureClaimBoundVariable` removes the variable it
  made.
- Listeners' edits get undos apart from those of the edit they are told about. A
  premise being edited is therefore copied again when a listener's edit changes
  it, and that edit is undone on its own when it fails, also when listeners had
  already changed that premise.
- What a failed edit added to the changes normalization is collecting is dropped.
- All of it is restored with notifications held, so subscribers get one
  notification, after everything is back, and only if they had heard about a
  change. A subscriber that throws during the undo cannot stop the rest from
  being restored.
- A final check that throws, rather than reporting violations, is a failure
  like any other.

The first version restored premises only, and skipped a premise whose copy used
a variable a subscriber had removed. That could leave a circular binding behind.

A throwaway prototype of the first version of this design passed all existing tests and criteria
1-9 below. At `d931c6a9`, criteria 1-7 fail and 8-9 pass.

### Alternatives rejected

- _Copy the whole argument on every premise edit._ The request forbids it.
- _Check whether the old state is still allowed before restoring each premise._
  It needs a second copy to return to, depends on the order of the premises, and
  leaves the failed edit partly in place.
- _Run normalization inside `ArgumentEngine.withValidation`._ That copies the
  whole argument on each assistive edit, and its full check would refuse edits
  to arguments that can be edited today, for example one with a variable whose
  claim is missing.

## Decisions for the maintainer

Answered by the maintainer on 2026-12-03: (1) yes, include `engine.normalize()`;
(2) not in this item; (3) its own item, now filed. The questions as asked:

1. **Include `engine.normalize()`?** Recommended: yes. It is the same defect,
   fixed by the same mechanism in one line.
2. **Should the building and repairing calls in the sweep also be undone on
   failure?** Recommended: not here. Some change variables and remove premises,
   so they would need a copy of the whole argument.
3. **When normalization cannot finish on one premise, every edit to the
   argument in assistive behavior is refused.** This fix keeps that and makes
   the refusal clean. Changing it is out of scope by the request; say whether
   it should become its own item.

## Acceptance criteria

Each is a test. "The three-premise argument" is the one in the shortest
reproduction. "Unchanged" means `engine.snapshot()` `toEqual` the snapshot taken
just before the call.

1. The three-premise argument, with the repeating `generateId`:
   `getPremise("p3").updateExtras(...)` throws `S-10` and the argument is
   unchanged. Fails at `d931c6a9`.
2. An argument with `positionConfig: { min: 0, max: 3, initial: 0 }`, where `p1`
   is `NOT(NOT(V))` and `p2` is `OR(V, formula(OR(V, V, V)))`, switched to
   assistive: an edit on `p3` throws an `AN-4` error and the argument is
   unchanged. Fails at `d931c6a9`.
3. A subscriber that throws when `p2` gains its formula: the edit on `p3` throws
   the subscriber's error and the argument is unchanged. Fails at `d931c6a9`.
4. `p3` has `setArgumentValidateCallback` set to report a violation: after the
   edit on `p3` throws `InvariantViolationError`, `p1` and `p2`, which
   normalization had changed successfully, are unchanged. Fails at `d931c6a9`.
5. `engine.normalize()` on the argument of criterion 1 throws `S-10` and the
   argument is unchanged. Fails at `d931c6a9`.
6. In criterion 1, with a subscriber that records `engine.getSnapshot()`, the
   last one recorded `toEqual` the one taken before the edit.
7. In criterion 1, `engine.getPremise("p1")` is the object held before the edit,
   and a later edit through it, with behavior set to permissive, is visible in
   the argument.
8. With every premise already normalized, an edit on `p3` calls the private
   `premiseSnapshot` of `p3` once and that of no other premise. Passes before
   and after; it guards Goal 3.
9. A successful edit that normalizes other premises keeps their changes and
   reports them in its changeset. Passes before and after.
10. A subscriber changes the argument during an edit on a premise and throws. The
    changes: a variable rebound so that the old state would be circular; a
    variable removed and its id reused; a variable or a premise removed; a
    premise added; another conclusion; extras; a variable made for a claim; an
    expression's own fields; a rollback. Each time the argument is unchanged,
    valid, accepts a later `addVariable`, and holds the same premise objects.
11. A subscriber's failing edit during an edit on `p1`, to `p3` or to `p1`
    itself, changes nothing, also when a subscriber had just changed `p1`
    successfully, and the outer edit's changeset lists what
    normalization removed from `p1`. One that fails during normalization is
    absent from that changeset.
12. `pnpm run check` and `bash scripts/smoke-test.sh` pass.

## Risks

- **A subscriber that edits the argument during a premise edit that fails.** All
  its changes are undone with the failed edit. Before this change they survived
  unless they were to the edited premise. A subscriber that had already saved
  them elsewhere now disagrees with the engine.
- **Memory.** Loading a large, unnormalized argument and editing it holds one
  copy of each changed premise until that first edit ends.
