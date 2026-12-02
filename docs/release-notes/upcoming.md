# Upcoming release notes

## Added

- **Evaluation reports the claims it holds both true and false.** The result of
  `ArgumentEngine.evaluate` (and the standalone `evaluateArgument`) has a new
  field, `contestedClaimIds`: the sorted ids of every claim whose variables,
  taken together, come out both true and false. A claim may be bound by more
  than one variable, and evaluation values each one separately, so two of them
  can settle `true` and `false` while neither is contested on its own. In that
  case `contestedVariableIds` is empty and every other field can read clean;
  `contestedClaimIds` lists the claim. It also lists the claim of every
  variable in `contestedVariableIds`.

    The field is always present on a successful result, including with
    `includeDiagnostics: false`. Only variables that some evaluated premise uses
    count. Variables bound to one claim at different claim versions count as one
    claim. Nothing else in the result changes: it is a report, and an argument
    with a contested claim evaluates exactly as before. If you join each claim's
    variable values yourself to find such claims, you can read this field
    instead.
