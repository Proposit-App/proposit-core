# Implement round 1

Code commit: `24a194e8` on `fix/carry-conclusion-derivation-undercut`.

## What was done, by plan step

1. **Fixture.** `test/core/response-fixtures.ts`: `TBuildInput.conclusion` takes `TNode | TPremiseSpec`, so a test can make the conclusion a derivation premise. `test/core/response-carry.test.ts`: `TCarrySetUp.conclusion` and the `step` helper take the same union.
2. **Carrying tests, red first.** New group in `test/core/response-carry.test.ts`, "carrying an inference link into a standard argument › a derivation premise that is the conclusion", with three tests. Run against the unchanged `carry.ts`, "undercutting its root rejects the conclusion step, as evaluation does" failed on `notCarried("L")`, which came back `{ reason: "derivationOperator" }` (expected `undefined`); the two pins of unchanged behaviour ("undercutting an operator below its root is not carried, and evaluation ignores it too", "reinforcing its root accepts the conclusion step") passed. The same test also asserts that `evaluate` by hand with the rejection reports `conclusionInferenceRejected: true`, which is the probe's comparison.
3. **`carryInference`** (`src/lib/core/response/carry.ts`): an undercut with `inConclusion && atRoot` now returns the `rejected` operator value before the `inDerivation` test; the comment says why. The red test went green.
4. **Rebase tests, red first.** `test/core/response-rebase.test.ts`, in "a change of what an answer on the link carries is a change of position": "the root of a derivation premise that moves into / out of the conclusion role" both failed on the code as of step 3 with status `unchanged` (expected `changed`, reasons `["position"]`).
5. **`bindingPositionOf`** (`src/lib/core/response/fingerprint.ts`): for class `inDerivation`, returns `conclusionRoot` when the premise is the conclusion and the expression is at its root, otherwise `inDerivation`; doc comment rewritten. Public `positionClassOf` unchanged. Both tests went green.
6. **Documentation**, below.

Added beyond the plan: a third rebase test, "an operator below the root of a derivation premise that moves into the conclusion role is unchanged", so the refinement is pinned on both sides.

**Wrong fixes tried, each caught, each reverted:**

- `bindingPositionOf` returning `conclusionRoot` for every expression of a derivation premise that is the conclusion (not only its root): the new "below the root … is unchanged" rebase test failed.
- `carryInference` with the whole conclusion test moved ahead of the derivation test (so a nested operator in a derivation conclusion reports `ignoredInConclusion`): "undercutting an operator below its root is not carried, and evaluation ignores it too" failed.
- Dropping the conclusion condition (any derivation root carries `rejected`) is caught by the existing "undercutting a derivation premise's operator is not carried".

## Test result

`pnpm run check`, run just now on the committed tree, exit 0:

```
> pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run build
 Test Files  148 passed | 5 skipped (153)
      Tests  3336 passed | 15 skipped (3351)
[info] html generated at ./docs/api
[info] json generated at ./.typedoc/api.json
```

The build's API-surface check passed with `docs/api-surface.txt` untouched: no public signature changed.

## Documentation

- `docs/api-reference.md`: a paragraph after the Inference links carry table for a derivation premise that is the conclusion; the `position` reason under `classifyBindings` now names a derivation premise's root gaining or losing the conclusion role.
- `src/lib/types/response.ts`: the `derivationOperator` doc names the exception.
- `docs/changelogs/upcoming.md` and `docs/release-notes/upcoming.md`: created, each with a Fixed section.
- Checked, no change needed: `skills/proposit-core/docs/building-arguments.md` ("An undercut carries `rejected` wherever evaluation honours a rejection" is now true), `skills/proposit-core/SKILL.md`, `README.md`, the engine interface JSDoc files, `AGENTS.md` (no new invariant), CLI docs, examples.

## What the plan or spec got wrong

- The spec's design note was right that a formula wrapper cannot sit above an `implies` root; a first draft of the tests included such a case and the engine refused to build it ("Operator expression … with "implies" must be a root expression"), so that test was dropped rather than kept as a pin of an impossible shape.
- The plan did not list the "below the root … unchanged" rebase test; it was added (above). Nothing else diverged.

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy change, and none was made.

## Rejections answered

None; this is the first round.

## Autonomous decisions

Advisors: Codex (`codex exec`, header confirmed `sandbox: read-only`) and a read-only Claude subagent, both given the same bounded brief. (A first attempt was discarded: a sibling session overwrote the brief in a shared scratch folder, so both advisors answered another item's question. The brief was rewritten into a private folder and both reran.)

1. **(a) make carrying follow evaluation, or (b) document the mismatch?** Codex: (a) — "A D-6 violation does not prohibit evaluation, so it provides no basis for silently dropping a decision evaluation honors"; fixing evaluation instead would need its own justification. Subagent: (a) — `derivationOperator` is a false statement here, and a derivation exemption in evaluation would carve an exception into the conclusion-root rule only to protect a malformed argument. **Chosen: (a)**, because carrying's documented rule is to follow what evaluation does, and AGENTS.md requires a value carried from a response to enter evaluation as the reader's assertion.
2. **Reason for an undercut below the root of a derivation premise that is the conclusion: keep `derivationOperator` or switch to `ignoredInConclusion`?** Both advisors: keep; both reasons are true and the outcome is the same. **Chosen: keep**, so no visible change where nothing was wrong.
3. **Refine `bindingPositionOf` so rebase reports a derivation premise gaining or losing the conclusion role?** Both advisors: yes, root only, mapped to `conclusionRoot`, leaving public `positionClassOf` alone. **Chosen: yes**, because rebase's `position` reason exists to flag a change in what an answer on a link carries, and this fix creates exactly such a change.

Would have asked the maintainer: whether the public `positionClassOf` should also report `conclusionRoot` for this case. Left unchanged as a public classification decision outside this fix; nothing in this library needs it changed.
