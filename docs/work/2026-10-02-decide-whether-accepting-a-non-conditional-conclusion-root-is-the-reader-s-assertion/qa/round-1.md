---
verdict: accepted
judges: 8
---

# Qa round 1

A separate agent that neither wrote nor reviewed the code ran the newest QA plan at `58e95e0f`, against the built package and, for the "Before" results, a separately built copy of `main` (`2b8a6f2c`). Its verdict is recorded here by the main session.

All nine scenarios **passed**. Scenarios 1 to 5 were also run through the command-line tool; 6 to 9 through scripts, because the tool prints none of the new fields.

Every runnable example in `skills/proposit-core/docs/evaluation.md` gave the output its comments state. Nine cases taken from the prose of `docs/api-reference.md` matched.

## Notes

- QA plan scenario 4 says B and C "came out true" before. On `main` that needs the inner "and" accepted too. The new behaviour is the same either way.
- Rejecting a conclusion that is a single variable also sets `conclusionInferenceRejected`, as on `main`. A variable bound to that conclusion then takes nothing from it.
- `building-arguments.md` says to pass `{ symbol }` to `createPremise`. Without a `type` too, the symbol is ignored. This is older than this item.

Not run: what the plan lists as "Not tested here".
