# Refuse an expression id that another premise of the argument already uses

`PremiseEngine.addExpression` accepts an expression id that a different premise
of the same argument already holds. Both premises then hold an expression with
that id, the argument's expression index names only the second premise, and
`validateInvariants()` still reports no problem. Looking the expression up
through the argument therefore finds the wrong premise for the first one.

Reproduced on 2026-12-03 at commit `ef991f96`, in both the default and the
permissive mode: create premises `p1` and `p2`, add a variable expression with
id `dup` to each. Both calls succeed and `getExpressionPremiseId("dup")`
returns `p2`. A consumer reports the same on 6.0.3.

Expected: the second call is refused, or at least the final check reports it.
Other ways an expression can enter a premise (loading, inserting, wrapping)
should be checked for the same gap. Stored arguments that already hold such a
pair must be considered before loading starts to refuse them.

## Origin

Reported by a consumer while checking the next release against a local build.
Not needed for that release.

## References

- `src/lib/core/premise-engine.ts`, `addExpression` — where the id is accepted.
- `ArgumentEngine.getExpressionPremiseId` — returns the wrong premise afterwards.
