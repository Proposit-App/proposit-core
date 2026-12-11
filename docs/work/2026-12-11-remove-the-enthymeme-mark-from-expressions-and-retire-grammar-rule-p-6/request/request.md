# Remove the enthymeme mark from expressions and retire grammar rule P-6

## Problem

A consuming application no longer lets anyone mark a claim as "unspoken in the
original". It now treats a claim as unspoken exactly when it has no origin
source reference, so an explicit mark is redundant, and it has cleared every
stored `enthymeme` value. Premises already stopped carrying the mark in an
earlier change; expressions still do.

While the library keeps the field, a consumer's types keep it too, so the
consumer cannot drop its own storage for it or the code that handles it.

## Where it lives today

- `src/lib/schemata/propositional.ts:67` — `enthymeme: EnthymemeField` on the
  expression schema.
- `src/lib/checksum-config.ts:27` — `"enthymeme"` in the default
  `expressionFields`, so a present key is hashed.
- `src/lib/grammar/validators/presentable.ts` — rule P-6 ("an enthymeme marks
  a claim-bound variable"), and its `"P-6"` literal in
  `src/lib/grammar/types.ts:74`.
- CLI: `src/cli/schemata.ts:72`, the `--enthymeme` / `--no-enthymeme` options
  and the `enthymeme: true` display line in `src/cli/commands/expressions.ts`,
  and the leftover `delete raw.enthymeme` in `src/cli/storage/premises.ts:29`.

## Proposed change

Remove `enthymeme` from the expression schema, from the default
`expressionFields`, and from the CLI; remove rule P-6 and its rule code.
Removing a public field and a rule code is a breaking change, so it needs a
major version.

## Consumer impact

With every stored value already absent, removing the field from the checksum
fields moves no stored checksum. Consumers that show wording for P-6 drop it.

## Open decision

What happens when an entity carrying a stray `enthymeme: true` (old data) is
loaded: accepted and the key ignored, or refused. Record the choice in the
changelog.

## Test cases

- An expression with no `enthymeme` checksums identically before and after.
- P-6 no longer appears in the Presentable validator's output or its rule list.
- Loading an expression with a stray `enthymeme: true` behaves as decided above.
