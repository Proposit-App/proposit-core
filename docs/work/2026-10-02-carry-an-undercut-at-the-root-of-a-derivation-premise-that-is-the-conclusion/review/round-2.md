---
verdict: rejected
judges: 2
---

# Review round 2

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report and accepted both new defects. The worktree was clean at `41f91a76` before and after.

## Checks run

- `pnpm run check` exited 0: "Test Files 148 passed | 5 skipped (153)", "Tests 3338 passed | 15 skipped (3353)". The API-surface step passed, and `docs/api-surface.txt` is unchanged since `59019808`.
- The new test fails on `4f65129c` ("Tests 2 failed | 51 skipped (53)", each got `unchanged`) and passes on HEAD.
- No planning language, and no other repository named, in the added lines.

## Round-1 defects

- **A: fixed.** A conclusion root that switches between a freeform premise and a derivation premise is again `changed` / `["position"]`. The into/out-of cases still pass. The only reader of the label is the string comparison at `rebase.ts:85`.
- **B: partly fixed.** The `TPositionClass` and `rebase.ts` wording is now accurate. The `TBindingChangeReason` comment and `docs/api-reference.md:1736` claim `position` fires in "exactly one of three ways", but the code fires in a case neither describes (defect 1 below).

## New defects (both belong to this change)

**1. A variable at the root of a derivation conclusion that moves below the root is now reported `position`.**

- **Where.** `bindingPositionOf` (`src/lib/core/response/fingerprint.ts:312-316`) gives `derivationConclusionRoot` to any root expression, not only an operator.
- **Probe.** v3's conclusion is a derivation premise that is just `q`. In v4 the author adds sources, `implies(and(S, T), q)`, and `q` keeps its id. A response has a statement link on `q`.
- **Results.**
  - `59019808`: `unchanged`.
  - This branch: `changed` / `["position"]`.
  - Controls: in a non-conclusion derivation premise it is `unchanged` everywhere. In a freeform conclusion it is `changed` everywhere, because that is a change of position class.
- **Effect.** Nothing an answer carries changes, because `carryStatement` ignores position and `carryInference` reaches only operators. So the report is unintended.
- **Fix.** Give `derivationConclusionRoot` only when the root expression is an operator. Pin the probe above, expecting `unchanged`. Say "root operator" in the two docs, so their "exactly" list is true.

**2. The comment on the public `positionClassOf` is imprecise.**

- **Where.** `fingerprint.ts:320-325` still says "the root of the conclusion premise", but for a derivation-premise conclusion it returns `inDerivation`.
- **Fix.** Add "when that is not a derivation premise", matching the `TPositionClass` sentence round 2 already fixed.

## Note (not a defect)

`compareRepinned` (`rebase.ts:147-153`) reports a position change as `content` for a reference into a third argument. That now includes this case, which is consistent with every other position change.

## Autonomous decisions

- **Defect 1: narrow the label in code, or document the extra case?** The reviewer recommended the code fix. The coordinator agreed: the extra report changes nothing a link carries, and the code fix restores the earlier result.
- **Where review should stop.** This is the second rejection, and it finds a gap in the first rejection's fix. Both defects are classed as belonging to this change, and none as a separate change. If round 3 is rejected again, the coordinator stops and brings the remaining findings to the maintainer instead of starting a fourth round.
