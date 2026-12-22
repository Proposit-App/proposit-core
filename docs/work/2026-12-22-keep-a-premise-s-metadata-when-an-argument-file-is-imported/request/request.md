## Problem

Importing an argument file (the YAML that `arguments import` reads) drops the
`metadata` of every derivation premise, including its title. No error or warning
is given.

The same code also lets some metadata keys be read as options of the call that
creates the premise. A key named `type`, `derivedClaimId`, `symbol` or `extras`
can change what is built or make the import fail. For `type` and
`derivedClaimId`, this affects freeform premises too.

`CoreYamlPremiseMetadataSchema` in `src/lib/schemata/import.ts` allows an
optional `title` and any other key with a string value, so all of these files
are valid.

## How to reproduce

Save this as `sample.yaml`:

```yaml
metadata:
    title: Sample
claims:
    - id: 11111111-1111-4111-8111-111111111111
      type: normal
      title: A claim
premises:
    - metadata: { title: Freeform title }
      role: conclusion
      formula: A implies B
    - metadata: { title: Derivation title }
      type: derivation
      derivedClaimId: 11111111-1111-4111-8111-111111111111
```

With a built CLI, and `PROPOSIT_HOME` set to an empty folder:

```bash
node dist/cli.js arguments import sample.yaml
node dist/cli.js <argument-id> latest premises list --json
```

The freeform premise has `"title": "Freeform title"`. The derivation premise has
no `title`.

Other metadata keys, each tried by calling `importArgumentFromYaml` from the
build:

| Premise | Metadata | Result |
| --- | --- | --- |
| derivation | `title`, `note` | Both are lost |
| derivation | `symbol: Zed` | The key is lost, and the variable bound to the premise is named `Zed` instead of a generated name |
| derivation | `symbol: A`, where a formula uses `A` | Import fails: `Variable symbol "A" already exists.` |
| derivation | `type: evidence` (any string but `derivation`) | A freeform premise with no expressions is created, and the derived claim is dropped |
| derivation | `derivedClaimId` naming another declared claim | The premise derives that claim instead of the one the premise declares |
| derivation | `derivedClaimId: missing` | Import fails: `CREATE_DERIVATION_CLAIM_NOT_FOUND` |
| derivation | `extras: abc` | The premise gets fields `0`, `1` and `2` holding `a`, `b` and `c` |
| freeform | `title`, `note` | Both are kept (correct) |
| freeform | `title` with `type: evidence`, or with `derivedClaimId` | The formula is built, but all the metadata is lost, including the title |
| freeform | `type: derivation` | Import fails: `CREATE_DERIVATION_REQUIRES_DERIVED_CLAIM_ID` |
| freeform | `type: derivation` and `derivedClaimId` naming a declared claim | Import fails: the premise "already has a root expression" |
| freeform | `symbol` or `extras`, without the two keys above | Kept as ordinary fields (correct) |

## Cause

For a derivation premise, `importArgumentFromYaml` in `src/cli/import.ts` calls:

```ts
engine.createPremise({
    type: "derivation",
    derivedClaimId: premiseDef.derivedClaimId!,
    ...(premiseDef.metadata ?? {}),
})
```

`createPremise` (`src/lib/core/argument-engine.ts`) hands its argument to
`parsePremiseArgs` (`src/lib/core/argument/premise-args.ts`). When the object has
a string `type` or `derivedClaimId`, it is read as an options object, and only
`type`, `derivedClaimId`, `extras` and `symbol` are used. Additional fields
belong under `extras`, so the spread keys are ignored. The spread also comes
last, so a metadata key with an option's name replaces the option.

For a freeform premise the import calls
`engine.createPremise({ ...premiseDef.metadata })`. That normally takes the other
form, where the whole object is the extra fields. Metadata with a `type` or
`derivedClaimId` key makes `parsePremiseArgs` read it as options instead.

Passing the metadata under `extras`, with an explicit `type`, in both calls
would address both. The engine sets `id`, `type` and, on a derivation premise,
`derivedClaimId` after spreading `extras`, so metadata could not replace them.

## Expected behaviour

- A derivation premise keeps its title and other metadata, as a freeform premise
  does.
- Metadata is never read as an option. It does not change a premise's type, its
  derived claim or the name of its variable, and does not make an import fail.
- Files without metadata on their derivation premises import as they do today.

For the spec to decide: what happens to a metadata key that has the name of a
field the premise itself owns, such as `type`, `id` or `derivedClaimId`. It
cannot be kept under that name. It could be ignored or refused with a clear
message, but the rest of the metadata must not be lost with it.

## Test cases

The fix starts with a failing test: import a file with a titled derivation
premise and expect the title on the premise. It fails today.

1. A derivation premise with a title and one other metadata key: both are on the
   premise.
2. The same premise as the conclusion: the metadata is kept, and it is still the
   conclusion.
3. A derivation premise with metadata `symbol: Zed`: `symbol` is kept as a field,
   and the premise's variable has a generated name. With a symbol that a formula
   already uses, the import succeeds.
4. A derivation premise with a title and metadata `type` or `derivedClaimId`: it
   is still a derivation premise for the claim it declares, unless the spec
   chooses to refuse such a file.
5. A freeform premise with a title and metadata `type` or `derivedClaimId`: the
   title is kept and the formula is built, with the same exception.
6. A derivation premise without metadata: it imports as it does today.
7. `examples/arguments/derivation-example.yaml`: the derivation premise has the
   title "Derivation of Q". The current tests for this file check the premise's
   type, claim and role, but not its title.

## Related

`2026-12-22-let-an-argument-file-link-formula-symbols-to-claims-and-keep-lasting-ids`
(inbox) asks for new abilities in the same function. Neither item depends on the
other, but they change the same code. This fix is much smaller and can go first.
