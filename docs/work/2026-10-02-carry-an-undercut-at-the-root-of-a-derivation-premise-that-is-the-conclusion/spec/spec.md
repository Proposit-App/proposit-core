# Spec: carry an undercut at the root of a derivation premise that is the conclusion

## Capability changes

None in the capabilities ledger (this project records none; `capabilities.yaml` is empty). The public behaviour of `carryAnswers` and `classifyBindings` changes in one case, described below, and is recorded in the API reference, changelog and release notes.

## Problem

Line numbers refer to the code at the branch point, commit `59019808`.

`carryInference` (`src/lib/core/response/carry.ts:232-259`) decides what an agreed inference link carries. For an undercut it tests `inDerivation` (line 257) before `inConclusion && !atRoot` (line 258), so any undercut inside a derivation premise is reported as `derivationOperator`, whose documented meaning (`src/lib/types/response.ts:283`) is "an undercut in a derivation premise, which evaluation ignores".

Evaluation does not ignore every such undercut. `src/lib/core/evaluation/argument-evaluation.ts:296-337` exempts the conclusion premise and derivation premises from striking (lines 301-313), but computes `conclusionInferenceRejected` from the conclusion premise's root, looked through formula nodes, with no derivation exemption (lines 323-337). When the conclusion premise is itself a derivation premise — which D-6 forbids, but D-6 is a Derivable-tier rule and evaluation runs regardless — an undercut of its root is read by evaluation and left uncarried by carrying. A failing test written first confirms it: `carryAnswers` reports `derivationOperator`, while `evaluate` with the same rejection by hand reports `conclusionInferenceRejected: true`.

A second, dependent defect: `bindingPositionOf` (`src/lib/core/response/fingerprint.ts:290-301`), which rebase compares to report a binding changed in `position` (`src/lib/core/response/rebase.ts:83`), returns `inDerivation` for every expression in a derivation premise. Its purpose (the comment above `withConclusionOn` in `test/core/response-rebase.test.ts`, and the `position` reason in `docs/api-reference.md`) is that a change in what an answer on a link carries is a change of position. Once the root of a derivation premise that is the conclusion carries a rejection and other derivation roots do not, a derivation premise gaining or losing the conclusion role changes what an undercut on its root carries, and rebase would not notice.

## Goals

1. An agreed undercut of the root of a derivation premise that is the conclusion carries `rejected` on that operator, so evaluating with the merged input reports `conclusionInferenceRejected: true`, exactly as evaluating with that decision by hand does.
2. `classifyBindings` reports a link on the root of a derivation premise as changed in `position` when that premise gains or loses the conclusion role between the two versions compared.
3. The carry table in `docs/api-reference.md`, the `derivationOperator` type doc, and the `position` reason's description say so.

## Non-goals

- Changing evaluation. Evaluation is the reference; nothing in it changes.
- Making D-6 block evaluation or carrying.
- Changing the public `positionClassOf`, which keeps returning `inDerivation` for any expression of a derivation premise. The refinement lives in the internal `bindingPositionOf`.
- Changing the reason for an undercut of an operator below the root of a derivation premise that is the conclusion. Evaluation ignores it on both counts; it keeps `derivationOperator`.
- Reinforce: it already carries `accepted` at any conditional premise root regardless of premise type (`carry.ts:244-253`), which is what evaluation reads, and nested reinforces stay `nestedReinforce`. It has no ordering mistake.

## Design

**Decision (autonomous; both advisors agreed): option (a), make carrying follow evaluation**, rather than (b), documenting the mismatch. Assumption: carrying's contract is the carry table's opening sentence, "following what evaluation does with the decision", together with AGENTS.md's invariant that a value carried from a response is the reader's assertion and must enter evaluation as one. Documenting an exception would record a known case where a reader's assertion that evaluation acts on is silently dropped.

- In `carryInference`, before the `inDerivation` test, return `rejected` for an undercut when `inConclusion && atRoot`. `atRoot` comes from `isPremiseRootExpression`, which reads through formula nodes, as evaluation's conclusion root does. (A formula wrapper above an `implies`/`iff` cannot occur: those operators must be a premise root.)
- In `bindingPositionOf`, when `positionClassOf` returns `inDerivation`, return `conclusionRoot` if the premise is the conclusion and the expression is at its root, otherwise `inDerivation`. A derivation premise's root in the conclusion carries exactly what any conclusion root carries (reinforce `accepted` for a conditional, undercut `rejected`), so the shared label is accurate.
- Repository-wide sweep for the same ordering: the only other code ranking "derivation" before "conclusion" is `positionClassOf` (`fingerprint.ts:317`); its only position-sensitive consumer is `bindingPositionOf`, handled above. Evaluation does not share the mistake, and `check.ts` never applies operator decisions to the answered argument.

## Acceptance criteria

1. `test/core/response-carry.test.ts`, "a derivation premise that is the conclusion" › "undercutting its root rejects the conclusion step, as evaluation does": fails on the unchanged code (link reported `derivationOperator`) and passes after. It asserts `notCarried` has no entry for the link, `operatorAssignments` is `{ [op]: "rejected" }`, and `evaluate` with the merged input and by hand both report `conclusionInferenceRejected: true`.
2. Same group: an undercut of an operator below that root is still `derivationOperator`, carries nothing, and evaluating with that rejection by hand reports neither `conclusionInferenceRejected` nor a struck premise.
3. Same group: a reinforce of that root carries `accepted`.
4. `test/core/response-rebase.test.ts`: "the root of a derivation premise that moves into/out of the conclusion role" reports the binding `changed` with reasons `["position"]`; both fail on the unchanged code (`unchanged`) and pass after.
5. Every existing test passes unchanged, including "undercutting a derivation premise's operator is not carried" (a derivation premise that is not the conclusion).
6. `pnpm run check` passes.

## Risks

- A consumer that relied on `derivationOperator` for this case now sees a carried `rejected`. The case needs an argument that breaks D-6, so it is rare; the release notes call it out.
- A stored response bound to such a root, rebased across a version where the premise changed role, now reports `changed` rather than `unchanged`. That is intended, and is the treatment a freeform premise already gets.
