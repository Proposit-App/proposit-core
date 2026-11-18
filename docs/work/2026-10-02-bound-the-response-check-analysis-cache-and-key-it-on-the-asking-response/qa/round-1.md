---
verdict: accepted
judges: 2
---

# QA round 1

This was an unattended run. The coordinating session ran the checks below itself and consulted two read-only advisors, Codex and a read-only agent, before recording the verdict.

## Scenarios

1. **Link checks give the same answers as before: passed.**
   - Command: `pnpm exec vitest run test/core/response test/core/expression-mutations.test.ts`.
   - Result: "Test Files 8 passed (8)", "Tests 310 passed (310)".
   - `git diff --stat 59019808..HEAD -- test/` shows that no existing response test was edited. The only change near them is an optional `checksumConfig` in the fixtures.
2. **One unchanged response computes its analysis once across its links: passed.**
   - The suite's test checks the same link twice plus coherence. Both advisors noted that no test checks two different links.
   - The coordinator ran a throwaway probe: a response with two different links `a` and `b`, checking each and then coherence, against one snapshot. It expected exactly one `buildCombinedSet` call. Result: "Tests 1 passed (1)". The probe was then deleted.
3. **Repeated edits against one snapshot keep only the latest analysis: passed.**
   - "keeps only the latest version of an edited response against one snapshot" passes.
   - Codex noted the test shows recomputation, not eviction. The coordinator read `analysisFor` (`src/lib/core/response/check.ts:234-245`) to settle it. There is exactly one slot per engine and snapshot, and `byTarget.set` replaces it. Nothing else holds an earlier analysis.
4. **Two responses with equal checksums get their own answers: passed.**
   - "gives each response its own analysis when their checksums collide" passes.
   - "tells two versions of one response apart when their checksums collide" passes.

Not tested, as the plan says: memory measured in a running application.

## Change made at qa

One sentence was added to `docs/release-notes/upcoming.md`:
- **What it says:** a subscriber that calls `patchExpressionAppFields` every time it is notified will now call itself again and again.
- **What it advises:** patch only when the value differs.

## Autonomous decisions

- **The qa verdict.** The advisors split.
  - **The read-only agent: accepted.**
    - It said scenario 2 was only partly shown by the tests.
    - It said the subscriber notification from a patch follows the contract every other mutation already has.
  - **Codex: rejected.** It gave three reasons:
    - scenario 2 had no test with two different links;
    - scenario 3 showed recomputation, not eviction;
    - a consumer whose subscriber patches every time it is notified now recurses until the stack overflows.
  - **The coordinator: accepted, on the stronger argument.**
    - The two evidence gaps were closed by the probe and by reading the single-slot code above.
    - The recursion is the same contract every other mutation already has. A subscriber calling `setExtras` every time it is notified already recurses the same way. Making the patch notify is what fixes stale snapshots and checksums after a patch, so keeping the old silence would keep that defect.
    - What Codex correctly found missing was a warning to consumers, and the release notes now give it.
