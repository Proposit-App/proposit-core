---
verdict: accepted
judges: 3
---

# Review round 3

A separate, read-only reviewer agent did this review. It did not write the code. The coordinating session wrote this round from that agent's report. The worktree was clean at `5a172748` before and after. The reviewer ended its report with DONE: nothing belonging to this change remains, and nothing needs a separate change.

## Checks run

- `pnpm run check` exited 0: "Test Files 148 passed | 5 skipped (153)", "Tests 3339 passed | 15 skipped (3354)". `docs/api-surface.txt` is unchanged since `59019808`.
- The new test, "a variable at the root of a derivation conclusion that gains sources above it is unchanged", fails on `1c935087` ("Tests 1 failed") and passes on HEAD.

## Round-2 defects

1. **Fixed.** `bindingPositionOf` (`src/lib/core/response/fingerprint.ts:313-318`) now gives `derivationConclusionRoot` only to an operator at the root of a derivation premise that is the conclusion.
   - The reviewer ran a probe over 17 buildable target versions, giving 901 binding pairs, and compared the results against `59019808`.
   - Exactly 8 pairs differ. All 8 are the intended case: the root operator of a derivation premise gaining or losing the conclusion role.
   - Every variable and formula-node case matches `59019808`.
2. **Fixed.** The comment on `positionClassOf` now reads "when that is not a derivation premise".

## Wording

The "exactly one of three ways" text was checked against the code, case by case:
- in `src/lib/types/response.ts`, `docs/api-reference.md` and the `rebase.ts` comments;
- against the six labels, whose only reader is the string comparison at `rebase.ts:85`.

The text is exact. The one case it could be read as leaving out needs an expression id reused for a different expression, so it is always reported as `content` as well.

`carryInference` and `bindingPositionOf` use the same root test, so carrying and rebase agree about which expression is the root operator.

## Acceptance criteria

All six spec criteria are met. Planning language: none. Other repositories named: none (`D-6` is a grammar rule code). `capabilities.yaml` declares nothing.

## Optional notes, not acted on

- One comment line in `src/lib/types/response.ts:184` runs to about 89 characters. Prettier does not rewrap it.
- A statement link on such a root operator is also reported `position` when its premise changes role, although what a statement carries does not change. This matches how the existing nested split already treats statement links.
