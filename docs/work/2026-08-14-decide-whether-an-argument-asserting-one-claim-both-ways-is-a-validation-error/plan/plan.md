# Plan: report a claim held both ways as a claim-level contested roll-up

Implements the spec beside this folder (`spec/spec.md`). Branch: `fix/contested-claims-and-token-usage`, base `839c4cbc`. Every step ends with `pnpm run test` passing except step 2, which is the deliberately failing test and is committed together with step 3.

## Step 1: let the evaluation test builder bind a second variable to an existing claim

**Changes** `test/evaluation/fixtures.ts`.

- Add to `TBuildArgumentInput`:

  ```ts
  /**
   * Further variables bound to a claim another name already creates. `name`
   * is how the trees refer to the variable; `claim` is the existing claim's
   * name; `version` binds that claim version, freezing the claim as many
   * times as needed to create it (default 0).
   */
  extraVariables?: { name: string; claim: string; version?: number }[]
  ```

- In `buildArgument`, after the engine is constructed and before the conclusion tree is built, for each entry: call `variableIdFor(entry.claim)` (creates `claim-<claim>` and its first variable), then while the claim's latest version (`claimLib.getCurrent(id)!.version`) is below `entry.version ?? 0`, call `claimLib.freeze(id)` (`src/lib/core/versioned-library.ts:131`, which makes a new current version). Then `engine.addVariable({ id: "var-" + entry.name, argumentId: argument.id, argumentVersion: argument.version, symbol: entry.name, claimId: "claim-" + entry.claim, claimVersion: entry.version ?? 0 })` and `variableIds.set(entry.name, "var-" + entry.name)`, so a later `v(entry.name)` resolves to it through the existing map lookup.
- Update the file's header comment: a test names claims by letter, and `extraVariables` adds a second variable bound to a claim.

**Done when** `pnpm run typecheck` and `pnpm run test` pass with no other change (no test uses the option yet).

## Step 2: write the failing tests

**Creates** `test/evaluation/contested-claims.test.ts`, a `describe("contested claims", …)` suite built only with `buildArgument` from `./fixtures.js`, each test building its own argument. Claim ids are `claim-<name>`.

1. "reports a claim whose two variables are answered true and false" (spec criterion 1, and criterion 9 for this case): `conclusion: v("A")`, `premises: [and(v("A2"), v("B"))]`, `extraVariables: [{ name: "A2", claim: "A" }]`; evaluate `{ variables: { A: true, A2: false, B: true }, operatorAssignments: {} }` (ids via `variableId`). Expect `ok` true, `contestedClaimIds` `["claim-A"]`, `contestedVariableIds` `[]`, and `conclusionTrue`, `isAdmissibleAssignment`, `premisesHoldConclusionFalse`, `premiseSetSatisfiable` at the values the unchanged code returns, read off the first run (step 3's commit message notes that those four passed before the change).
2. "reports a claim whose second variable is derived the other way" (criteria 2 and 9): `conclusion: v("A")`, `premises: [implies(v("P"), v("A2"))]`, same extra variable; evaluate `{ A: false, P: true }` with `rootIds[0]` accepted. Expect `contestedClaimIds` `["claim-A"]`, `contestedVariableIds` `[]`, `assignment.variables[A2]` `true`, and the same four aggregates as in test 1.
3. "reports the claim of a variable that is itself contested" (criterion 3): the chain from `test/evaluation/confluence.test.ts:23-40` (`conclusion: v("X")`, `premises: [implies(v("A"), v("X")), implies(v("X"), v("F"))]`, `A` true, `F` false, both roots accepted). Expect `contestedVariableIds` to contain `variableId("X")` and `contestedClaimIds` to contain `"claim-X"`, and every claim in `contestedClaimIds` to be the claim of some variable in `contestedVariableIds` (each of those variables is the only one on its claim here).
4. "does not report agreeing or partly unknown claims" (criterion 4): `conclusion: v("A")`, `premises: [and(v("A2"), v("B"), v("B2"), v("C"))]`, `extraVariables: [{ name: "A2", claim: "A" }, { name: "B2", claim: "B" }]`; evaluate `A: true, A2: true, B: true, C: false` (`B2` unassigned). Expect `contestedClaimIds` `[]`.
5. "is always present, with diagnostics on or off" (criterion 5): a one-premise argument with nothing contested, evaluated twice, once with default options and once with `{ includeDiagnostics: false }`. Expect `contestedClaimIds` toEqual `[]` both times (toEqual on `[]` fails for `undefined`).
6. "counts two versions of one claim as one claim" (criterion 6): as test 1 with `extraVariables: [{ name: "A2", claim: "A", version: 1 }]`. Expect `ok` true and `contestedClaimIds` `["claim-A"]`.
7. "ignores a variable no premise names" (criterion 7): `conclusion: v("A")`, `premises: [and(v("B"), v("C"))]`, `extraVariables: [{ name: "A2", claim: "A" }]` with `A2` named by no tree; evaluate `A: true, A2: false` with default `strictUnknownAssignmentKeys` (off). Expect `contestedClaimIds` `[]`.
8. "lists contested claims in sorted order" (criterion 8): claims named `Z` and `M` (created in that order: `conclusion: v("Z")`, then `M` in a premise), each with a second variable answered the other way. Expect `["claim-M", "claim-Z"]`.

**Done when** the suite runs and tests 1, 2, 3, 6 and 8 fail only on their `contestedClaimIds` assertion (`undefined`), while tests 4, 5 and 7 fail on `toEqual([])` against `undefined`; every other assertion in them passes. Record the failure output for the implement round. Not committed on its own.

## Step 3: compute and return the roll-up

**Changes** `src/lib/types/evaluation.ts`, `src/lib/core/evaluation/argument-evaluation.ts`.

- `types/evaluation.ts`, directly after `contestedVariableIds` (`:300`): add `contestedClaimIds?: string[]` with a doc comment saying: the claims whose bound variables, joined, come out `CONTESTED`, sorted; always present when `ok`, not gated on `includeDiagnostics`; covers two variables of one claim settling `true` and `false`, which `contestedVariableIds` cannot see, and every claim with a variable listed there; only claim-bound variables some evaluated premise names count; variables bound to one claim at different versions count as one claim; a report, never a verdict — no other field moves because of it.
- `argument-evaluation.ts`: import `joinKnowledge` from `./belnap.js`. Directly after `contestedVariableIds` (`:443-446`), compute:

  ```ts
  // Grouped by claim id alone, so a claim bound at two versions is one
  // claim, matching every other claim-keyed lookup in the library.
  const claimValues = new Map<string, TCoreQuadrivalentValue>()
  for (const variableId of referencedVariableIds) {
      const variable = ctx.getVariable(variableId)
      if (variable == null || !isClaimBound(variable)) continue
      claimValues.set(
          variable.claimId,
          joinKnowledge(
              claimValues.get(variable.claimId) ?? null,
              propagation.variables[variableId] ?? null
          )
      )
  }
  const contestedClaimIds = [...claimValues]
      .filter(([, value]) => value === CONTESTED)
      .map(([claimId]) => claimId)
      .sort()
  ```

  and add `contestedClaimIds` to the returned object after `contestedVariableIds`. Extend the comment above `contestedVariableIds` so it covers both fields (both reported unconditionally, for the same reason).

**Done when** the step 2 suite passes, `pnpm run typecheck`, `pnpm run lint` and `pnpm run test` pass, and every existing test passes without edits. Commit steps 2 and 3 together: "Report claims an evaluation holds both true and false".

## Step 4: regenerate the public API surface

**Changes** `docs/api-surface.txt`.

Run `pnpm run build`, then `pnpm run api-surface:update`. **Done when** `git diff 839c4cbc -- docs/api-surface.txt` shows only lines for the new `contestedClaimIds` property (spec criterion 10), and `pnpm run build` passes. Commit: "Record contestedClaimIds in the API surface".

## Documentation Sync

One block, after step 4, one commit ("Document the contested-claims roll-up"):

- `docs/api-reference.md` [Public-API] — fires. Add a `contestedClaimIds` row after the `contestedVariableIds` row (`:381`), worded like it (sorted, always present, not diagnostics-gated, the case it adds, claim versions merged, only claims some evaluated premise names). In the paragraph at `:356`, after "Read `contestedVariableIds`…", add that `contestedClaimIds` says the same at claim level, including a claim whose separate variables disagree.
- `skills/proposit-core/docs/evaluation.md` [Public-Engine-API] — fires: the result table (`:106`) gets a `contestedClaimIds` row beside `contestedVariableIds`.
- `skills/proposit-core/SKILL.md` [Public-API] — does not fire: no new concept, entry point or export; its "four values" note (`:38`) stays true.
- `src/lib/core/interfaces/argument-engine.interfaces.ts` [Public-Engine-API] — does not fire by its trigger (the `evaluate` signature is unchanged), but its JSDoc (`:661-710`) describes `CONTESTED`; add one sentence after the paragraph ending "…classical search over the premise set alone.": `contestedVariableIds` and `contestedClaimIds` list what came out contested, by variable and by claim, and are the facts to read for a conflict.
- `docs/release-notes/upcoming.md` [Public-API] — fires. Create it (none exists) in the style of `docs/release-notes/v6.0.3.md`, with heading `# Upcoming release notes` and an `## Added` entry: evaluation now reports `contestedClaimIds`, the claims it holds both true and false, including when two separate variables of a claim disagree; always present; nothing else in the result changes; variables bound to one claim at different versions count as one claim. If the other item on this branch has already created the file, add to it.
- `docs/changelogs/upcoming.md` [Any-Code-Change] — fires. Create it (none exists) in the style of `docs/changelogs/v6.0.3.md`, `# Upcoming changelog`, `## Added`: the field, where it is computed (`argument-evaluation.ts`, grouping `referencedVariableIds` by `claimId` with `joinKnowledge` over the settled values), the test file, and the `extraVariables` builder option.
- `README.md`, `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, `skills/proposit-core/docs/cli.md` [Public-CLI-API] — do not fire: no command, flag or text output changes; `--json` output gains the field through the result object.
- `README.md#invalid-constructions` [Validation-Rules] — does not fire: no rule, error or code.
- `AGENTS.md` [Routing] — does not fire: no new easy-to-violate invariant (the existing "A claim may bind more than one variable" entry already covers why grouping is by claim) and no new doc route.
- Other library and interface JSDoc entries, `examples/arguments/*.yaml` — do not fire: no signature or schema change.

**Done when** `pnpm run lint` passes (prettier formats the markdown tables) and the documents say what the code does.

## Verification

- `pnpm run check` passes at the end (typecheck, lint, test, build, API-surface check).
- CLI check the tests do not cover: after `pnpm run build`, run `bash scripts/smoke-test.sh` and confirm that the JSON printed by section 9e (`analysis evaluate --file … --json`, `scripts/smoke-test.sh:369`) contains `"contestedClaimIds": []`. The CLI has no command that binds a second variable to an existing claim (`variables create` always makes a new claim, `src/cli/commands/variables.ts`), so a contested claim cannot be shown through the CLI; that case is covered only by the step 2 tests. Stated rather than faked.
- Self-review against the spec: criteria 1-8 map to step 2 tests 1-8; criterion 9 to tests 1-2 plus the unedited suite; criterion 10 to step 4 and the final `pnpm run check`.
