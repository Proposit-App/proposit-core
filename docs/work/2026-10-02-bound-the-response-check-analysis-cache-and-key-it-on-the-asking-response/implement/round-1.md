# Implement round 1

Answers no rejection: this is the first round.

## What was done

1. **Failing tests first.** Created `test/core/response-check-cache.test.ts`.
   Analyses are counted through a module mock that wraps
   `buildCombinedSet` in a `vi.fn`; checksum collisions are forced with
   `vi.spyOn(engine, "getArgument")`. Run against the unchanged source
   (`git checkout src`, then `pnpm exec vitest run
   test/core/response-check-cache.test.ts`):

   ```
   × keeps only the latest version of an edited response against one snapshot
   × tells two versions of one response apart when their checksums collide
   × gives each response its own analysis when their checksums collide
   Tests  3 failed | 2 passed (5)
   ```

   The edited-response test failed with `expected "vi.fn()" to be called 11
   times, but got 6 times` (earlier versions' analyses were found again); the
   cross-response collision test threw `Premise "z.p2" is not a link.` (the
   second response was handed the first one's analysis). The two that passed
   before the fix are guards: "is reused while the response is unchanged"
   (reuse must survive the fix) and "notices a change loaded into a premise
   without notifying the argument" (the original checksum key already caught
   that).
2. **Engine revision number.** `src/lib/core/argument-engine.ts`: a private
   `revision` field, incremented in `markDirty()`.
3. **Cache keyed on the asker, one entry per asker and snapshot.**
   `src/lib/core/response/check.ts`: `TResponseCheckInput` gains
   `asker: object`; `analysisCache` is now
   `WeakMap<object, WeakMap<TArgumentEngineSnapshot, { responseKey, analysis }>>`,
   and `analysisFor` reuses the held analysis only when `responseKey` matches,
   replacing it otherwise. `asResponseCheckInput` passes `asker: this` and
   `responseKey: \`${revision}:${combinedChecksum}\``.
4. **Each half of the key proven necessary** by putting in a plausible wrong
   fix and reverting it:
   - key = revision only: "notices a change loaded into a premise without
     notifying the argument" fails (`expected { status: 'asserted', … } to
     match object { status: 'follows' }`), because
     `PremiseEngine.loadExpressions` never reaches `markDirty`.
   - key = checksum only: "tells two versions of one response apart when
     their checksums collide" fails the same way.
   - (By reading: keeping a single entry per snapshot without the asker still
     serves the cross-response collision, which is what the third test
     catches.)
5. **Documentation Sync.**
   - `docs/changelogs/upcoming.md` [Any-Code-Change]: fired; created with a
     Fixed entry (the file did not exist since the 6.0.2 cut).
   - `docs/release-notes/upcoming.md` [Public-API]: fired in the sense that a
     consumer can notice the behaviour (no wrong answers on a collision, no
     memory growth per edit); created with a Fixed entry. No signature
     changed.
   - Not fired: `README.md` and `README.md#invalid-constructions`,
     `docs/api-reference.md`, `AGENTS.md` (no new invariant a contributor is
     likely to break; the reasoning lives in comments beside the code),
     `CLI_EXAMPLES.md`, `scripts/smoke-test.sh`, every
     `src/lib/core/interfaces/*.ts` file, `proposit-core.ts`,
     `argument-library.ts`, `fork-library.ts`, `fork-namespace.ts`,
     `examples/arguments/*.yaml`, `skills/proposit-core/**`. No public method,
     type, error, rule, schema or CLI behaviour changed.

Commit on branch `fix/response-check-cache`: `3ef710a9` (code, tests, notes).

## Test result

`pnpm run check`, run just now, exit 0:

```
Checking formatting...
All matched files use Prettier code style!
 Test Files  149 passed | 5 skipped (154)
      Tests  3335 passed | 15 skipped (3350)
> node scripts/check-exports-documented.mjs && typedoc --json .typedoc/api.json && node scripts/check-api-surface.mjs
```

Typecheck, eslint, build and the API-surface check passed; `git status`
afterwards showed no change to `docs/api-surface.txt`.

## What the plan or spec got wrong

- The plan named three tests; two more were added. The spec's design pairs
  the revision number with the checksum for two stated reasons, and neither
  half was pinned by the three planned tests (a revision-only or
  checksum-only key passed all three). The two added tests are the ones in
  step 4. The spec's "Risks" claim that the combined residual case is
  untested still holds.
- The plan's first lint run failed on `@typescript-eslint/prefer-optional-chain`
  in `analysisFor`; rewritten as `held?.responseKey === input.responseKey`.
  No design change.
- `docs/changelogs/upcoming.md` and `docs/release-notes/upcoming.md` did not
  exist; the plan assumed they did. They were created. Sibling branches
  finishing at the same time will likely create the same files, so merging
  them will conflict on these two files (content only; resolve by keeping
  both entries).

## Records changed

None. `capabilities.yaml` declares no capability or taxonomy changes, and
none were made.

## Autonomous decisions

**Question (spec stage):** within one engine, what identifies a version of the
response for the cache: (A) `combinedChecksum` as the request proposed,
(B) an engine revision number bumped in `markDirty`, or (C) both?

- **Codex** (read-only; session header `sandbox: read-only`): **C**. It found
  that `getArgument()` recomputes the checksums on every call
  (`argument-engine.ts:778`), and that `PremiseEngine.loadExpressions`
  (`premise-engine.ts:1561-1581`) is public, reachable through
  `getPremise()`, and changes expressions while marking only the premise
  dirty, so a revision number alone would serve a stale analysis there,
  while the checksum notices it.
- **Read-only subagent:** confirmed both findings in the code and changed its
  pick from B to **C**. (A first subagent run read a sibling item's brief by
  mistake; its answer was discarded.)
- **I verified** both findings by reading the lines cited, and later by the
  revision-only experiment in step 4.
- **Chosen: C.** It costs one private field and one increment; the checksum
  alone leaves a crafted collision between consecutive versions of one
  response, and the revision alone misses `loadExpressions`. A stale analysis
  now needs both at once.

**Question (spec stage):** one analysis per engine, or one per engine and
snapshot object? No advisor consulted; the request names the second, and
both are bounded. Chosen: per engine and snapshot, both levels weak, so an
engine alternating two snapshot objects does not recompute each time and
nothing is kept alive by the cache.

## Would have asked the maintainer

- Whether `PremiseEngine.loadExpressions` should notify the owning argument
  (call its mutate callback). It changes a premise's expressions without the
  argument's `markDirty`, so the argument's reactive snapshot and
  subscribers are also not told. That is outside this item; it is noted
  rather than fixed because it changes behaviour of a public restore path
  beyond the cache.
- The cache still trusts that a target snapshot object is not mutated after
  being passed in, and that claim types in the claim library do not change
  between two checks of an unchanged response. Both assumptions predate this
  change and are listed as non-goals in the spec.
