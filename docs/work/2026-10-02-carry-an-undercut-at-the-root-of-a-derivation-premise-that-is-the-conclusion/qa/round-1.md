---
verdict: accepted
judges: 3
---

# QA round 1

This was an unattended run. The coordinating session ran the scenarios through the test suite, as the QA plan names that environment. It then consulted two read-only advisors, Codex and a read-only agent, before recording the verdict.

## Run just now

`pnpm exec vitest run test/core/response-carry.test.ts test/core/response-rebase.test.ts --reporter=verbose` gave "Tests 147 passed (147)". That includes every test named below.

## QA plan scenarios

1. **An undercut of the root of a derivation-premise conclusion carries `rejected`: passed.**
   - Test: "a derivation premise that is the conclusion > undercutting its root rejects the conclusion step, as evaluation does".
   - Both advisors confirmed it evaluates the merged carried input. Its helper calls `mergeCarriedInput` before `evaluate` (`test/core/response-carry.test.ts:288`).
   - It asserts three things: the link is not in `notCarried`; `operatorAssignments` is `{op: "rejected"}`; and `conclusionInferenceRejected` is true.
2. **An undercut below that root is not carried, and evaluation ignores it: passed.**
   - Test: "… undercutting an operator below its root is not carried, and evaluation ignores it too".
   - The reason is `derivationOperator`. Evaluating a hand-supplied rejection rejects nothing.
3. **Rebase reports `position` when the root's premise gains or loses the conclusion role: passed.**
   - Tests: "the root of a derivation premise that moves into / out of the conclusion role".
   - Related guards also pass: the freeform/derivation conclusion switch; an operator below the root staying unchanged; and a variable at the root staying unchanged.

Not tested, as the plan says: arguments that obey D-6, `positionClassOf`, and evaluation itself.

## Autonomous decisions

- **The qa verdict.** Both advisors said accepted.
  - **Codex** (header showed `sandbox: read-only`) noted two side effects of the same rule:
    - A statement or reinforce link bound to such a root is also reported `changed`, which asks the author to decide during rebase.
    - When a reference into another argument is re-pinned, the same role change shows as `content`.
  - **The read-only agent** made the same re-pin point. It found nothing changes for arguments that obey D-6, because the new label cannot arise there.
  - **The coordinator chose accepted.** Both side effects follow the existing comparison rules and only arise in arguments that break D-6. Review round 3 confirmed that, over 901 binding pairs, results differ from `59019808` only in the intended case.
