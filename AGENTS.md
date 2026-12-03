# proposit-core — Agent Guide

## Repository scope and identity

`proposit-core` is a standalone open-source TypeScript library implementing a propositional-logic engine, with a CLI and optional extensions. Published as `@proposit/proposit-core`. The library is designed to be installable and usable on its own and has no inter-project dependencies within this organization.

**This repo owns:**

- The propositional-logic AST, grammar, engine, and mutation primitives
- The four-tier grammar model and validator implementations
- The grammar wire-format codes (`TGrammarTier`, `TGrammarRuleCode`, `TViolation`) and engine-error codes
- The on-disk snapshot schema (`TPropositCoreSnapshot` and library wrappers) and hierarchical checksum protocol
- The pipeline framework (DAG runtime, retry / circuit-breaker) and the abstract `TLlmProvider` interface — shipped as 1.1.0+ public API
- The CLI — shipped as a `proposit-core` bin (`pnpm cli --` invokes it locally); the only execution surface this repo distributes
- Optional extensions under `src/extensions/` (LLM providers, reference-type schemas, default ingestion pipelines, basic argument schemas), shipped as subpath exports. Providers call their APIs with plain `fetch`, so no extension needs an SDK installed.

**This repo does NOT own:**

- Any concept of user identity, sessions, or auth — the engine has no notion of "user"
- Deployment infrastructure: web server, mobile build, hosted service. The CLI is the sole exception; the library otherwise leaves runtime entirely to its consumer.
- HTML, React, or any front-end UI logic. The library may expose helpers that make the engine easier to use from a UI context, but the UI itself is always the consumer's concern.
- Client/server transport schemas or API contracts
- Dependencies on, or knowledge of, any other library in this organization

**Push back on requests to:**

- Add a dependency on, or import from, any other library in this organization
- Add user-, account-, or session-aware code paths
- Add framework-specific helpers (React hooks, Next.js route handlers, Expo modules)
- Make the library depend on a hosted service to function
- Move cross-runtime concerns (shared schemas, API client utilities) into this library

## Generic instructions

- Git commit messages should not include any co-authoring content
- All TypeScript development work must use the `brain-style` skill (specifically its TypeScript sub-skill). Invoke it before writing or reviewing any TypeScript code to ensure naming conventions, casing rules, and style guidelines are followed. Use the TypeScript language server (LSP tool) to verify types, check for errors, and navigate definitions during development.

## Researching the OpenAI API

The OpenAI provider lives in `src/extensions/openai/`. When you need to verify OpenAI behavior, prefer OpenAI's LLM-formatted doc indexes — plain-markdown link lists where each entry links a `.md` you can fetch directly (e.g. `curl`):

- `https://developers.openai.com/api/llms.txt` — top-level index spanning BOTH the conceptual guides (**Docs**) and the per-endpoint **Reference** (request/response params, e.g. Responses → Create / Retrieve / Cancel). Start here when you need exact endpoint/parameter behavior or aren't sure which half you need; it also links the focused sub-indexes and the full-text exports.
- `https://developers.openai.com/api/docs/llms.txt` — guides / concepts / tutorials only (how-to: background mode, streaming, structured outputs, migration). Smaller; use for "how does feature X work" without endpoint-reference noise.
- `…/reference/llms.txt` is the reference-only index; the `…/llms-full.txt` variants are single-file full-content exports (use when you want everything inline rather than following links).

Opt-in live integration suites exercise the provider against the real Responses API (and cost tokens). They are `describe.skip`-ed unless `RUN_LIVE_LLM_TESTS=1` AND `OPENAI_API_KEY` are both set — CI sets neither. Run them with: `RUN_LIVE_LLM_TESTS=1 OPENAI_API_KEY=sk-... pnpm exec vitest run test/extensions/openai/provider-live.test.ts test/extensions/openai/provider-live-background-stream.test.ts` (the background-stream suite covers mid-flight id + disconnect-survival via `reconnectStream` — passive `retrieveResponse` polling does NOT drive a dropped background response to completion; only reconnect-and-stream does).

## Change requests

This repository's work board lives in `docs/work/`, inside this repository. It connects to no other project: a project that uses this library may name this one as a parent in its own TCW configuration and read this board, but nothing here refers back to it.

Change requests arrive as items at the board's inbox stage (`tcw work list --stage inbox`). Decide on them with `tcw work stage prompt inbox`, or the `tcw:commands-process-inbox` skill, which runs it.

## Commands

```bash
pnpm run typecheck   # tsc --noEmit
pnpm run lint        # prettier --check + eslint
pnpm run prettify    # prettier --write (auto-fix formatting)
pnpm run test        # vitest run
pnpm run build       # generate:parser (peggy) + tsc -p tsconfig.build.json → dist/ + typedoc + API-surface check
pnpm run api-surface:update  # rewrite docs/api-surface.txt after an intended public-API change
pnpm run check       # all of the above in sequence
pnpm cli -- --help   # run the local proposit-core CLI from the local build
bash scripts/smoke-test.sh  # CLI smoke test (requires build first)
./scripts/first-time-setup.sh  # new-machine check: prerequisites + check + smoke test
```

## Invariants easy to violate

Non-obvious constraints the code enforces. Terse here — follow the route below for the full rule, signature, or mechanism.

- **Mutations throw only on Structural violations.** Evaluable / Derivable / Presentable issues never throw at mutation time; query them via `engine.validate(tier)`.
- **`src/lib/` carries zero third-party SDK imports.** Concrete LLM providers live in `src/extensions/`, and both call their HTTP endpoints with plain `fetch` and no SDK (the OpenAI provider the Responses API, the chat-completions provider any OpenAI-compatible endpoint) — a grep-proof boundary; keep it that way.
- **Never `import { randomUUID } from "node:crypto"` in `src/lib/`.** Use the injected `generateId` from engine options (`TLogicEngineOptions` / `TPropositCoreConfig`). CLI files may use `node:crypto` directly.
- **`orderChangeset` (`src/lib/utils/changeset-order.ts`) emits FK-safe persistence ordering** — an invariant, for a store that checks foreign keys immediately and cascades nothing. It cannot see what the store holds, so it detaches every removed expression before deleting any; a store must therefore write only the fields an update carries, and check a one-root-per-premise rule at the end of the transaction rather than per statement. The full mechanism and its known exceptions are under `orderChangeset` in `docs/api-reference.md`. Flag any change that touches entity relationships, adds entity types, or alters FK dependencies.
- **Core owns no application metadata** (user IDs, timestamps, display text) — those are consumer concerns. Applications extend core types via generic parameters. The one string that looks like an exception is an origin document's `text`: core stores, digests, measures, and index-slices it and never interprets it, exactly as a citation claim's IEEE reference data lives outside `src/lib/`.
- **`enthymeme` must be absent, never `null` or `false`, when unmarked.** `entityChecksum` includes a field only `if (field in entity)`, so a present key changes the checksum of every variable expression in existence and breaks hierarchical checksums platform-wide. Schema is `Type.Optional`, never `Nullable`; unmarking deletes the key. Pinned by `test/origin/enthymeme-checksum.test.ts`.
- **An entity never carries a key holding `undefined`.** Same reason: `"field" in entity` becomes true and any mapper that coerces `undefined` to `null` flips the field from absent to present. Every place caller-supplied fields are spread into an entity routes through `withoutUndefinedValues` (`src/lib/utils/collections.ts`) — `setExtras` on both engines, and the `ArgumentParser` `map*` hooks. Adding a sixth such site means using it there too.
- **`normalizeOriginText` (`src/lib/utils/origin-text.ts`) is a one-way door.** Every stored origin anchor is a code-point offset into text it produced, so changing what it emits silently re-indexes all of them — treat an edit as a data migration, not a bug fix. Two things make it idempotent and both are load-bearing: the step order (line breaks → strip → NFC → trim), and the rule that a removal candidate never legitimizes another removal candidate — the joiner, the variation selectors, and the tag characters all satisfy the emoji-adjacency tests themselves, so the preservation checks read the emitted output, never the raw input. Anchor offsets are code points, never UTF-16 code units: use `sliceByCodePoints`, never `String.prototype.slice`.
- **An operator decision is never a truth value.** `"accepted"` means the reader agrees the relationship the formula states is correct; it sets no value. `"rejected"` means the relationship is wrong: it **strikes the whole premise the operator lives in** from the evaluated set and asserts nothing — it never forces the expression, its children, or anything else to `false`. Two independent sites had encoded the opposite of the rejection rule (the propagator's back-propagation and `PremiseEngine.evaluate`'s short-circuit), and the propagator once encoded the opposite of the acceptance rule (an accepted `and` forced its operands true), so fixing one site is not fixing them.
- **Only an accepted `implies` or `iff` infers, forward only, into a variable or negated-variable consequent the reader left unknown.** Accepted `and`, `or`, `xor` and `not` infer nothing at any depth, and nothing runs right to left (no modus tollens, no backward `iff`). The consequent test is `resolveConsequentTarget` (`src/lib/core/evaluation/consequent.ts`), shared by the closure, grammar rule `D-8` and the `acceptanceConflicts` check, so the three agree on which premises infer; give it a second definition and they drift. Keep any new rule keyed on the root: `canonicalizeOperatorAssignments` accepts every nested operator of a whole premise, so a rule keyed on a nested operator fires on every whole-premise acceptance. A conflict between the reader's values and an accepted premise is listed in `acceptanceConflicts` and never shown as `CONTESTED`.
- **Raise `EVALUATION_RULES_VERSION` whenever the same argument and input can evaluate to a different result.** That covers inference, the truth tables, striking, the satisfiability search, the default assignment, attribution, and what the conflict and unresolved lists report. Consumers put the constant (`src/lib/types/evaluation.ts`) in the keys of stored results, so a change that leaves it alone serves them stale answers. Raise it once per release however many rules changed, and not for a new field or a change that moves no existing result.
- **A variable bound to a premise of the same argument has one value per evaluation, and the closure works it out.** When the set values (the reader's, axioms, defaults) decide its premise, it takes that value and no step writes into it; otherwise its premise's current value is joined with whatever accepted steps write into it. While its premise is rejected, it takes nothing from that premise, only what accepted steps write. That covers a struck premise and a conclusion whose root step is rejected: the conclusion is never struck, so `closeUnderAcceptedOperators` is told about it through `unreadPremiseIds`, and about struck premises through `excludedPremiseIds`. The satisfiability search must agree: it gets each variable bound to a rejected premise in `freeVariableIds`, so the variable can be true or false there. Never pass every premise in `excludedPremiseIds` to stop inference: that would also blank every premise-bound variable. Pass no accepted operators instead. The closure returns that value in `variables`, and premise evaluation, the `acceptanceConflicts` check and the attribution reruns read it there. Do not pass `createPremiseBoundResolver` to a premise evaluated after inference: it evaluates the bound premise again and misses what the steps concluded, so an accepted `A → V` would feed `V → B` while the premises themselves read `V` as unknown. That resolver is for the satisfiability search, which infers nothing. An attribution rerun must read its own closure's values, never the main run's.
- **`isInference()` answers a question about tree shape, never about authorship.** It is true of any premise rooted at `implies` or `iff`, which includes every citation- and axiom-backed derivation premise — those are `IMPLIES(source, Q)`. `ArgumentEngine.listSupportingPremises` selects on it and is right to, since every derivation premise has `role='supporting'` under D-6, but that makes its result the wrong input to any aggregate meant to speak for what the author offered in support: the evaluation fold ranged over it and a reader's answer about a claim no authored premise references moved `survivingSupportingPremisesTrue`. Test authorship with `getPremiseType() === "derivation"`. The naked-Q predicate does not cover this — `isNakedQDerivationPremise` requires a `variable` root, so it is mutually exclusive with an inference root and catches no populated derivation premise.
- **Constraint propagation never writes into a reader's value, and merges everywhere else.** The closure fixes the set of variables the reader assigned (after withholding) before it runs and declines every write into them. Into any other variable each accepted step joins what it writes into the current value in the knowledge order, and every trigger reads a truth _component_ rather than an exact value. All three are load-bearing: a fixed reader set, joins and component triggers make the closure monotone, hence order-independent, and the attribution counterfactual is wrong without that. Two steps filling one unknown variable with opposite values yield `CONTESTED`, a fourth truth value evaluation may report and a reader may never assign. The rule must stay "assigned by the reader", never "not yet derived" — letting the first derived value win makes the answer depend on visiting order — and widening a trigger back to an exact-value test (`=== true`, "still `null`") reintroduces the nondeterminism, silently.
- **"Grounded" and "unassignable" are different sets, and conflating them breaks readers.** `isGroundedVariable` (citation ∪ axiomatic) drives the default assignment and `checkValidity`'s carve-out: both types are seeded true and neither is a free column in the 2ⁿ search. `collectAxiomaticBoundVariables` (axiomatic only) drives the evaluate-time pre-pass, which **throws** `AXIOM_VARIABLE_ASSIGNMENT_FORBIDDEN` on a caller assignment. Widening that pre-pass to the grounded set makes a reader's assignment on any citation-backed claim throw — a normal action, failing deep in a consumer's review flow rather than here. Validity asks a structural question and gives the citation; evaluation asks the reader's, and the reader may disagree with a source. Evaluation's own **satisfiability** sub-question is structural too, so it gives the citation as well — see the next entry for why that needed a second set rather than a wider one.
- **`forcedTrueVariableIds` means three things at once, and only one of them wants citations.** Inside `evaluateArgument` it (1) pins the variable `true` in the premise-set satisfiability walk, (2) makes `isReaderAsserted` return `false` for it — driving `assertedByReader` and which claims get a `claimAttribution` entry — and (3) drops it from `conclusionClaimVariableIds`, so it never enters the reached-without-assertion counterfactual. Giving citations their due in (1) by widening this set therefore strips the reader's credit for a cited claim they asserted and **inverts** `reachedWithoutAssertion`, so an argument reports reaching its conclusion on its own merits using a value the reader supplied. That is why `satisfiabilityForcedTrueVariableIds` exists: (1) takes the grounded set, (2) and (3) keep the axiomatic-only one. The one-line version passes every satisfiability test and fails only on attribution, so a test that pins provenance — a different mechanism — will not catch it.
- **A value carried from a response is the reader's assertion, and must enter evaluation as one.** `carryAnswers` (`src/lib/core/response/carry.ts`) hands back variable values and operator decisions, and `mergeCarriedInput` puts them in `variables` and `operatorAssignments` and nowhere else. Attribution reads what the reader asserted from `assignment.variables` alone, so seeding a carried value anywhere else — `forcedTrueVariableIds`, a closure seed, a premise hold — credits the argument with a value the reader supplied, the same trap as above. A reinforce is carried only at a conditional root: it says a step holds, and only an accepted conditional root is used to infer, so a reinforce anywhere else has nothing to carry. A carried value an accepted step disagrees with stands, like any reader value, and is listed in `acceptanceConflicts`.
- **A premise's evaluation may read only the variables it reaches.** Reaching means the variables its own expressions name, plus — transitively — those reached by the premise behind any internally premise-bound variable among them. The exception is a variable bound to a rejected premise: the satisfiability search makes it a column of its own and does not follow it into that premise. `TEvaluablePremise.evaluate` receives the whole assignment, and nothing in the type or at runtime stops it consulting more; the satisfiability search nonetheless splits the premises into groups sharing no reachable variable and walks each over its own columns alone. A premise that consults a variable outside its reach is walked without that variable varying, and can report a contradictory set as satisfiable — which decides, argument-wide, whether derivation is suppressed. The trap is subtler than it sounds, because _naming_ and _reaching_ differ: two premises with no variable in common are still coupled when one binds into the other, and a partition built from named occurrence alone is silently wrong on exactly those.
- **A claim may bind more than one variable, and "the claim's variable" is not a thing.** `addVariable` enforces no per-claim uniqueness; `ensureClaimBoundVariable` reuses the first match but prevents nothing, and a consumer's persisted shape can carry two per claim (an authored variable plus a derivation-synthesized one). Evaluation reaches and values each independently, so they can settle differently — even oppositely. Any lookup written as `variables.find(v => v.claimId === id)` is picking by id order and calling it the answer: it was written that way twice here (`getVariableIdForClaim`, which is public API since 3.1.0 and so keeps its first-wins answer under an honest contract, and `validateDerivationStructure`, where it reported a correct derivation premise as malformed), and a third time in a downstream consumer, which shipped a user-visible defect from it. Use `getVariableIdsForClaim`; when you genuinely want one, say which one and why any is acceptable.
- **`respondsTo` is owned by the engine, never an extra.** It is what makes an argument a response, and a response has no conclusion. `setExtras` replaces every other argument field, so if `respondsTo` passed through it a consumer's `setExtras({ title })` would silently turn a response into a standard argument with no conclusion. `getExtras` leaves it out and `setExtras` refuses it; only construction and `rebaseResponse` set it. Any new path that rewrites the argument entity must keep it.
- **A rollback restores in place and never replaces what callers hold.** `rollbackInternal` (`src/lib/core/argument-engine.ts`), behind both `rollback` and every failed edit, resets the variable store, the expression index and each surviving `PremiseEngine` rather than building new ones, because premise engines share the first two by reference and callers hold the third. A premise engine whose premise leaves the argument — `removePremise`, or a rollback to a state without it — is detached and refuses edits; skipping that lets an edit through a held object write into the argument's index. After a failed edit the restore also puts back the reactive snapshot cached before the edit and notifies only if a notification went out during it; that is sound only because the restored state is exactly the state that cache describes, so a restore that became approximate would hand subscribers a stale snapshot. Full behaviour under `rollback` in `docs/api-reference.md`.
- **A response's links are merged by referent only at check time.** Two links can bind different expressions that are occurrences of one claim of the argument answered; the binder cannot see the target, so it keeps them apart, and only the checks (`checkLink`, `checkResponseCoherent`) merge them into one column. Code that counts or groups a response's links by claim must merge first (`validateLinks` reports such pairs as `LINK_SAME_CLAIM`), or it will count one assertion twice.
- **A citation's calendar date is a string, and nothing may build a `Date` from it.** Every IEEE reference date except an access date is a `CalendarDate` (`src/lib/schemata/calendar-date.ts`): `"1787"`, `"1787-11"` or `"1787-11-22"`, at its precision. `formatCalendarDate` renders it from its parts. `new Date("1787-11-22")` is midnight UTC, and any local-time read of it moves the day in half the world's zones, which is the defect 5.4.2 fixed and this type exists to make impossible. Parse with `parseCalendarDate`; convert a stored instant with `calendarDateFromInstant`.
- **Grammar-rule codes (`TGrammarRuleCode`) and engine-error codes are stable wire format** — renaming either is a breaking change for every consumer that stores or matches them. Core owns the codes.
- **The parser is generated.** `src/lib/core/parser/formula.peggy` compiles to `formula-gen.js` via `pnpm run generate:parser` (folded into `build`). Editing the `.peggy` grammar without regenerating ships a stale parser.

For the full design detail, route by topic:

- Grammar model, the four tiers (`Structural ⊇ Evaluable ⊇ Derivable ⊇ Presentable`), the S/E/D/P rule inventory, auto-normalization (AN-1..AN-4), and derivation / naked-Q form → `docs/Proposit_Grammar.md`.
- Engine, library, parser, pipeline, and provider API — method signatures, error codes, hierarchical-checksum protocol, forking, evaluation defaults by claim type, and the claim / citation / axiom libraries → `docs/api-reference.md`.
- Per-version feature history ("as of 1.x.0…") for the pipeline framework and LLM providers → `docs/release-notes/`.

## Testing

The `test/` tree follows `src/`: engine tests are split by topic under `test/core/`, and `test/cli/`, `test/parsing/`, `test/pipelines/`, `test/changeset/` and `test/extensions/<extension>/` match their source folders, while `test/grammar/` (one suite per tier), `test/evaluation/`, `test/origin/` and `test/integration/` are organized by topic. Shared builders live in a `fixtures.ts` beside the tests that use them (for example `test/core/fixtures.ts`), and each engine test builds its own state from them rather than from shared `beforeEach` setup.

How a test earns trust here — proving a new pin fails before the fix, and reproducing a reported bug before anyone attempts one — is bound to the `implement` stage rather than written here, so it arrives when it applies: `tcw work stage prompt implement <slug>`.

## Linting notes

- `*.mjs` files are excluded from type-aware ESLint rules — see `disableTypeChecked` override in `eslint.config.mjs`.
- `.claude/` is excluded from Prettier via `.prettierignore`.
- Run `pnpm eslint . --fix` to auto-fix stylistic issues before checking manually.

## ESM import requirements

All relative imports in `src/cli/` and `src/lib/` must end in `.js`. Directory imports must use the explicit index path (e.g. `schemata/index.js`).

## Naming conventions

Defined in the `brain-style` skill. Enforced by ESLint (`@typescript-eslint/naming-convention` and `check-file/filename-naming-convention`).
