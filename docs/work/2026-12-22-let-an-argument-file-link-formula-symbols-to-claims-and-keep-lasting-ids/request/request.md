## Wanted

A hand-written argument file (the YAML that `arguments import` reads) should be
able to:

1. say which claim each formula symbol stands for; and
2. give its parts lasting ids, so that a later import of the same or an edited
   file can be matched to an earlier one.

## Problem

The file is read by `importArgumentFromYaml` in `src/cli/import.ts`, against
`CoreYamlArgumentSchema` in `src/lib/schemata/import.ts`.

**What a symbol says is lost.** Every symbol used in a freeform formula becomes
a variable bound to one shared default claim, which has type `normal` and no
title. The optional `claims` list does create the claims it declares, with their
ids, types and titles, but only a derivation premise can refer to one, through
`derivedClaimId`. A formula symbol cannot. So `A` and `B` in `A implies B` are
separate variables on the same untitled claim, even when the file declares a
titled claim for each. Anything that works per claim, such as attribution during
evaluation, then treats them as one claim.

A file that tries to give this information gets no warning. Keys the schema does
not know, such as a top-level map from symbols to claims or an `id` on the
argument, are ignored. So are extra fields on a declared claim, such as `body`;
only `title`, and `reasonCode` on an axiomatic claim, are kept.

**Ids change on every import.** The argument, premises, variables, expressions
and the default claim get new random ids each time. The only ids that survive
are those written in the `claims` list. A caller that imports a file, stores
values against its variables or operators, and then imports an edited version
cannot match the unchanged parts by id. Symbols, titles and formulas are only a
partial substitute: symbols can be renamed, titles are optional and need not be
unique, and expressions have neither.

**A file with declared claims cannot be imported twice into one CLI data
folder.** The second `arguments import` stops with an uncaught
`Claim with ID "..." already exists.` and a stack trace, and stores nothing.
Files without a `claims` list import repeatedly, as separate arguments. Lasting
ids make this case matter more, because the argument's id would repeat too.

## Why a caller would want it

A program or person that writes argument files, evaluates them with assigned
values, edits the file and evaluates again needs the text of each claim, and a
dependable way to carry values over to the parts that did not change.

## What already works, and is not being asked for

- **Snapshots.** `snapshot()` and `fromSnapshot()` on the engine and the claim
  library keep all ids and claim fields. A snapshot is a full record of built
  objects, not a format to write by hand, and it does not help when the source
  that gets edited is the file.
- **The CLI's own storage.** Once imported, an argument keeps its ids and its
  claims keep their stored fields across later commands. The loss happens
  during import, before anything is stored.
- **`arguments parse`.** It links each symbol to its own claim and keeps claim
  titles and bodies, but it starts from prose and calls a language model, and
  each run makes new ids.
- **`ArgumentParser`** (exported from the package). `build` takes a structured
  response in which each variable names its claim, and refuses an undeclared one
  in strict mode. Its short ids (`miniId`) are used only while building; the
  results get generated ids. A caller can pass `generateId`, but that function
  is not told which part it is naming, so adding a premise can shift the ids
  after it.
- **`diffArguments`** accepts custom matchers for pairing parts whose ids
  differ, but the caller has to supply the matching rule.

## Behaviour wanted

- A file can link a formula symbol to a claim it declares. The variable is bound
  to that claim, and the claim's text is available after import.
- Symbols linked to different claims are bound to different claims.
- A link to a claim the file does not declare is refused, with an error naming
  the symbol and the missing claim.
- The argument, premises, variables and expressions can have ids that stay the
  same when the same file is imported again, and that stay the same for
  unchanged parts when the file is edited elsewhere.
- Importing the same or an edited file again into one CLI data folder has a
  defined result, and any refusal is a clear message rather than a stack trace.
- Existing files keep working unchanged, with the same result as today.

## For the spec to decide

- Field names, and how a link is written.
- Whether ids are written in the file, derived from its content, or both, and
  what counts as an unchanged part. Expressions need particular thought: they
  are not listed individually in the file, and normalization can add or remove
  some.
- What happens to a symbol with no link in a file that links others.
- Whether claim fields other than the title are kept.
- What a repeated import into one CLI data folder does.
- Whether to export the importer. `importArgumentFromYaml` and the
  `CoreYaml...` schemas are internal to the CLI: neither the package root nor
  any subpath exports them. A library caller cannot read this format without
  running the CLI, and may need it as much as a CLI user does.

The library makes no assumptions about user experience and has no concept of
users. This request adds neither: it concerns only what the file can say and
what the import returns.

## Test cases

1. A symbol linked to a titled claim: its variable is bound to that claim, and
   the claim keeps its title.
2. Two symbols linked to different claims: their variables have different claim
   ids.
3. The same file imported twice: the argument and every premise, variable and
   expression can be matched between the two results.
4. The file imported again after one premise is added, including before the
   existing ones: every unchanged part can be matched, and only the new parts
   are unmatched.
5. A symbol linked to an undeclared claim: the import is refused, and the error
   names the symbol and the claim.
6. A file with none of the new information, including each file in
   `examples/arguments/`: it imports as it does today.
