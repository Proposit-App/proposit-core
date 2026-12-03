# Spec: an accepted "if and only if" infers in both directions

Line numbers refer to commit `41341ce3`. "Today" values were produced by running that code, and "after" values by running a throwaway version of the inference loop, since removed, unless marked *by rule*. With that version in place, the whole suite failed in three tests only, and those three assert that `iff` does not run right to left.

This follows `2026-10-02-decide-whether-accepting-a-non-conditional-conclusion-root-is-the-reader-s-assertion`. Its decisions A to Q stand, except that decisions B, E and L no longer cover `iff`.

The maintainer decided on 2026-12-03:

- **R.** An accepted `iff` gives either side its value from the other.
- **S.** It works into whichever side is a single claim or a negated claim, whichever way round it is written, also when the other side is compound. `D-8` reports an `iff` only when neither side is a variable or a negated variable, and only such an `iff` infers nothing. `implies` keeps its rule.

The maintainer also kept the three behaviours under Risks and Attribution that the first draft asked about.

## Capability changes

None: this project records no capabilities, so `capabilities.yaml` is empty.

Public changes: evaluation results for arguments with an accepted `iff`; which `iff` premises `D-8` reports; which steps `variableProvenance` names; the new type `TCoreContestingStep`, with `inferredValue`, for the entries of `contestedBy`; what attribution withholds; and the type of `inferredValue` on `assignmentContradicted`, which stays but is now always a `boolean`.

## Problem

1. An accepted `A ↔ B` writes `A`'s value into `B` and nothing back (`src/lib/core/evaluation/propagation.ts:371-380`). With `B` true, a conclusion `A` stays unknown.
2. Provenance can already go in a circle. With `C → A`, `A → B` and `B → A` accepted and `C` true, `A` is recorded as coming from `C` or from `B` depending on which premise id sorts first (`propagation.ts:385-419`). In 4,000 random arguments, 388 derived values led back to themselves. Two-way `iff` would make this common.
3. An `iff` step that writes a contested value is listed twice in `contestedBy` (`propagation.ts:327-340`).

## Goals

1. An accepted `iff` gives either side its value from the other.
2. A value is never recorded as coming from itself.
3. Attribution never credits the argument with the reader's own value for a claim because it came back through an `iff`.
4. `contestedBy` lists each step once.
5. The documents say all this, and say that `canonicalizeOperatorAssignments` leaves `not` out.

## Non-goals

- `implies`: still left to right only.
- `D-8` for `implies`, satisfiability, rejection and carrying.
- `EVALUATION_RULES_VERSION`: stays 1, because it has never been published.
- An accepted conclusion premise still infers like any other accepted premise. See Risks.

## Design

### Values

- An accepted `iff` writes the value of one side into the other, for each side that passes `resolveConsequentTarget` (a variable or a negated variable). A negated variable receives the opposite value. A compound side receives nothing, but is still read.
- An `iff` with no such side infers nothing. `D-8` and `acceptedPremiseInert` report it, naming its right side.
- One function lists the directions a conditional can infer in. The closure, `D-8` and the conflict check all use it.
- Every write follows the existing rules: never into a variable the reader assigned, or one whose premise the set values decide; otherwise joined with what is there. These are the same kind of rule as today's, so the result still does not depend on visiting order, and the run still ends.

### Provenance

The closure runs in **rounds**: every rule reads the values as they stood at the start of the round, and all writes are applied together. The round in which a value first appears then does not depend on premise order.

- **`derivedBy`** is the step that gave the value in the first round it appeared, with `fromVariableIds` as they stood at the start of that round. Steps that tie are ordered by premise id, then expression id. Everything a step reads appeared in an earlier round, so following `derivedBy` never returns to where it started.
- **`contestedBy`** lists, once each, the steps that still give the value's true half, or its false half, in a run where that half is kept out of the variable. A step that only hands a half back is therefore left out. `fromVariableIds` is taken from that run, or from both runs when the step gives both halves.
- **`inferredValue`** on each `contestedBy` entry is what that step gave: `true`, `false`, or `"contested"` for both halves, after the flip for a negated side. `derivedBy` keeps its type.
- **`fromVariableIds` never names the variable the step gives a value to**, so it is empty for `X → ¬X`.
- **A variable bound to a premise** has a `derivedBy` entry only when a step gave its value first. If a step and the premise give it in the same round, the step is recorded. When only its premise contests it and an `iff` merely hands the value back, it has no provenance entry and is not in `contestedVariableIds`.

A contested variable's halves have separate origins. With `C → A`, `D → ¬B` and `A ↔ B` accepted and `C` and `D` true, `A` gets its false half from `B`, and `B` its true half from `A`. Both records are right, so a walk that continues through `contestedBy` can revisit a variable. The documents tell consumers to keep a set of visited variables there.

### Conflicts and unresolved acceptances

- **`assignmentContradicted`.** Each direction the premise infers in is checked, left to right first. The first one whose receiving side was assigned a value that the other side disagrees with gives the premise's only entry. So with the reader's `A` true and `B` false, `A ↔ B` is listed about `B`, as today.
- **`inferredValue`** there is the disagreeing boolean, never `"contested"`. Otherwise the reader's own value, carried to the other side and back, would show up in it.
- **`unresolvedAcceptances`.** An entry names the side inference cannot write into, when that side is unknown and the premise needs it to take a value. For `implies` that is always the left side, as today. For `iff` it is the compound side, left or right; an `iff` between two single claims is never listed.

### Attribution

The reruns already withhold the reader's value and run the closure again, so a value cannot return to its own variable. But a claim can have two variables. With `A` and `A2` both bound to one claim and set true by the reader, and `A2 → B` and `A ↔ B` accepted, withholding `A` alone lets the reader's answer come back through `A2`. `reachedWithoutAssertion` is false today and would become true.

So attribution works by claim: a rerun withholds every variable bound to the same claim (matched by claim id alone, as `contestedClaimIds` does), and the conclusion's `assertedByReader` counts all of them. The JSDoc already describes the conclusion's attribution by claim. This also corrects the same result for `A2 → B` with `B → A`, which is wrong today.

### Cases

Every premise is accepted. "Reached" is `reachedWithoutAssertion`.

| # | Premises; reader's values; conclusion | Today | After |
| --- | --- | --- | --- |
| 1 | `A ↔ B`; `B` true; `A` | unknown, unresolved entry | true, reached, no entry |
| 2 | `¬A ↔ B`; `B` true; `A` | unknown | false |
| 3 | `(A ∧ C) ↔ B`; `B` true; `A` | unknown, unresolved entry | unchanged |
| 4 | `A ↔ (B ∧ C)`; `B`, `C` true; `A` | unknown, inert, `D-8` | true, reached, no entry, no `D-8` |
| 5 | `A ↔ B`; `A` true, `B` false; `A` | true, entry about `B` | unchanged |
| 6 | `C → A`, `A ↔ B`; `C` true, `B` false; `A` | true, reached, entry about `B` | contested, not reached; entry about `B`, inferred true (*by rule*) |
| 7 | `C → B`, `A ↔ B`; `C` true, `A` false; `A` | false, `B` contested, no entry | same values; entry about `A`, inferred true (*by rule*) |
| 8 | `C → A`, `A ↔ B`; `C` true; `B` | true; `B` from `A`, `A` from `C` | unchanged |
| 9 | `A ↔ B`, `B ↔ D`, `D ↔ A`, `C → A`; `C` true; `A` | true | true; `A` from `C`, `B` and `D` from `A` |
| 10 | `A ↔ B`; `A` true; `A` | true, asserted, not reached | unchanged |
| 11 | `A ↔ B`; `A`, `B` true; `A` | true, asserted, not reached | true, asserted, reached (from the reader's `B`) |
| 12 | `A2 → B`, `A ↔ B`; `A`, `A2` true (one claim); `A` | not reached | not reached (*by rule*) |
| 13 | `A ↔ B`, `C`, `¬C`; `B` true; `A` | unknown, unresolved entry | unknown, no entry (*by rule*) |
| 14 | `X ∨ Y`, `A ↔ V`, `V` bound to `X ∨ Y`; `X` true; `A` | unknown | true |
| 15 | as 14, with `A` false | false, `acceptedPremiseFalse` | false, `assignmentContradicted` about `A` (*by rule*) |
| 16 | `A ↔ (B ∧ C)`; `A` true; `B` | unknown, inert, `D-8` | unknown, unresolved entry for `B ∧ C` (*by rule*) |
| 17 | `(A ∨ D) ↔ (B ∧ C)`; `B`, `C` true; `A` | unknown, inert, `D-8` | unchanged |

## Acceptance criteria

1. Cases 1 to 17 give the "After" results, with the exact `acceptanceConflicts` and `unresolvedAcceptances` entries.
2. `implies` still infers nothing from right to left.
3. In cases 8 and 9 and in `C → A`, `A → B`, `B → A`, 300 builds with fresh ids, half of them with the premises reversed, all give the same provenance, and following `derivedBy` from any variable ends at a value the reader set.
4. In a seeded test of random arguments with `implies`, `iff` and variables bound to a premise: both premise orders give the same values, no reader value changes, `derivedBy` never goes in a circle, and every `contestedBy` is non-empty and lists no step twice.
5. `contestedBy` entries: with `A → C`, `B → ¬C`, `C ↔ D` and `E → D` accepted and `A`, `B` and `E` true, `D` lists `C ↔ D` with `"contested"` and `E → D` with `true`, and `C` lists `C ↔ D` once, with `true`. With `(X ∨ C) → X` and `D → ¬X`, no entry of `X` names `X` in `fromVariableIds`.
6. With `V` bound to `X ∨ Y`, `C → X`, `D → ¬X` and `V ↔ B` accepted, `C` and `D` true and `Y` false, `V` has no provenance entry and is not in `contestedVariableIds`. `B` is contested.
7. `claimAttribution` for the reader's value is false in cases 1, 10 and 12 for every variable of that claim.
8. No document, JSDoc or comment says `iff` infers one way only. Search for "left to right", "right to left", "forward", "backward", "iff" and "↔", and read each hit.
9. `pnpm run check` and `bash scripts/smoke-test.sh` pass. The API surface changes only as listed under Capability changes.

## Risks

- **A reader's value can now contest another claim (case 6).** Example: the reader says it is raining, accepts "if it rains, the road is wet" and "the road is wet if and only if it is slippery", and says it is not slippery. Today "wet" is true. After, it is contested, because two accepted steps disagree about it. This follows from the decision, and is what already happens in the opposite direction.
- **An accepted conclusion can help prove itself from either side.** With the conclusion `A ↔ B` accepted, `C → B` accepted and `C` true, the conclusion infers `A` and comes out true and reached. Today that happens only from the left, and `A → B` does the same with `C → A`.
- **Cost.** Each contested variable needs two more runs of the closure to explain it. Attribution's reruns skip that.
