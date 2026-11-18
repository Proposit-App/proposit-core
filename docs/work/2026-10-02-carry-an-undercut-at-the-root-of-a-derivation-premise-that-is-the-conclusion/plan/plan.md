# Plan: carry an undercut at the root of a derivation premise that is the conclusion

Bug fix, so every behaviour change is preceded by a test seen failing on the unchanged code.

## Steps

1. **Let a test argument's conclusion be a derivation premise.**
   Files: `test/core/response-fixtures.ts` (`TBuildInput.conclusion` accepts `TNode | TPremiseSpec`; `build` passes a spec through `addPremise` with label `conclusion`), `test/core/response-carry.test.ts` (`TCarrySetUp.conclusion` and the `step` helper take the same union).
   Done when: the existing suites still pass (`pnpm exec vitest run test/core/response-carry.test.ts test/core/response-rebase.test.ts`).

2. **Write the carrying tests and see the root case fail.**
   File: `test/core/response-carry.test.ts`, a `describe("a derivation premise that is the conclusion")` inside the inference-link block, with the conclusion `labelled("conclusion", at("op", implies(v("S"), v("D"))), "D")` and S a citation:
   - undercutting its root: expects no `notCarried` entry, `operatorAssignments` `{ [op]: "rejected" }`, and `conclusionInferenceRejected: true` both from `evaluate` by hand and from evaluating the merged input;
   - undercutting an operator below its root: `derivationOperator`, nothing carried, and evaluation by hand neither rejects the conclusion step nor strikes a premise;
   - reinforcing its root: `accepted`.
   Done when: the root-undercut test fails on the unchanged code with the link reported `derivationOperator`, and the other two pass (they pin behaviour that must not change).

3. **Fix `carryInference`.**
   File: `src/lib/core/response/carry.ts`. Before `if (inDerivation)`, return the `rejected` operator value when `inConclusion && atRoot`; rewrite the comment above to say why.
   Done when: step 2's tests and the whole carry suite pass.

4. **Write the rebase tests and see them fail.**
   File: `test/core/response-rebase.test.ts`, inside "a change of what an answer on the link carries is a change of position": a target whose derivation premise `d` (root `deriving`, `S → D`) is or is not the conclusion; a response undercutting `deriving`; `classifyBindings` across versions 3 and 4 moving `d` into and out of the conclusion role.
   Done when: both cases fail on the code as of step 3 with status `unchanged`.

5. **Refine `bindingPositionOf`.**
   File: `src/lib/core/response/fingerprint.ts`. For class `inDerivation`, return `conclusionRoot` when the premise is the conclusion and the expression is at its root (`isAtRoot`), else `inDerivation`; keep the `nested` refinement; update the doc comment. Public `positionClassOf` unchanged.
   Done when: step 4's tests and the whole rebase suite pass.

6. **Documentation**, then `pnpm run check`.

## Documentation Sync

Evaluated against `tcw work docs`:

- `docs/api-reference.md` [Public-API] — fires: add a paragraph under the Inference links carry table for a derivation premise that is the conclusion, and extend the `position` reason's description (under `classifyBindings`) with a derivation premise's root gaining or losing the conclusion role.
- `src/lib/types/response.ts` (JSDoc of `TNotCarriedReason`, public type) — `derivationOperator` gets the exception. Not a listed entry, but it is the type consumers read.
- `docs/changelogs/upcoming.md` [Any-Code-Change] — fires: create it with a Fixed entry for both changes.
- `docs/release-notes/upcoming.md` [Public-API] — fires: create it with a consumer-facing Fixed entry.
- `skills/proposit-core/docs/*.md` [Public-Engine-API] — checked: `building-arguments.md` says "An undercut carries `rejected` wherever evaluation honours a rejection", which the fix makes true; no change.
- `skills/proposit-core/SKILL.md` [Public-API] — no public concept or entry point changes; no change.
- `README.md`, `README.md#invalid-constructions`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh` — no CLI, validation rule or error change; do not fire.
- `src/lib/core/interfaces/*.ts`, `proposit-core.ts`, `argument-library.ts`, `fork-*.ts` — no signature, parameter, return type or thrown error changes; do not fire.
- `AGENTS.md` [Routing] — no new invariant or route; does not fire.
- `examples/arguments/*.yaml` — no schema change; does not fire.

## Verification

- Everything in the spec's acceptance criteria is a test; nothing needs checking by hand.
- `pnpm run check` (typecheck, lint, test, build with the API-surface check). The public API surface must not change (`docs/api-surface.txt` untouched), since only behaviour and doc comments move.
