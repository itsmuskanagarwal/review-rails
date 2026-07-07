# Escalation Selector Design

> Per PDF 15, section 7 (AI Execution Instructions, "A1"): what goes to the LLM
> is the product decision. It determines cost, noise, and trust simultaneously.
> This document lays out three candidate strategies, their failure modes, and
> which one review-rails actually implements.

## Why this decision matters

Every hunk sent to the LLM costs tokens (money, latency) and risks a
false-positive "judgment note" that erodes trust faster than a missed one
would. Every hunk *not* sent is a standard the team wanted judged that silently
never gets judged. The selector sits directly on that tradeoff.

## Strategy 1: Scope-glob only

Select every hunk in every file matching `llmReview.scopes` globs, full stop.
Simple, predictable, and trivial to explain to a team lead reading
`standards.yml`.

**Failure modes:**
- A broad scope glob (`src/**`) on a large PR sends the entire diff to the
  model regardless of how trivial each hunk is (renames, formatting,
  generated code), blowing the token budget on noise rather than signal.
- No way to target judgment at a *specific* concern (e.g. "check error
  handling in this diff") — the model gets a generic rubric over an entire
  scope with no rule-level context, so its findings tend toward the generic
  praise/nitpick noise the spec explicitly wants to avoid.

## Strategy 2: Rule-trigger only

Only rules explicitly marked `judgment: true` contribute hunks, matched by
that rule's own `paths`/`changed` globs, each carrying that rule's `rubric`
string into the prompt. No global scope config.

**Failure modes:**
- Forces every judgment concern to be modeled as a rule, even loose ones like
  "this whole module deserves a second look" that don't map to a glob-triggered
  condition.
- Teams adopting review-rails for the first time have no way to say "just have
  the LLM look at anything under `src/payments/`" without inventing a
  placeholder rule to carry that scope — awkward DX for the common case.

## Strategy 3 (implemented): Scope-glob ∪ rule-trigger, budget-gated, largest-diff-first truncation

Union of both signals — `llmReview.scopes` globs *and* hunks matched by any
rule with `judgment: true` (carrying that rule's `rubric` as targeted
guidance) — deduplicated by `(filename, startLine)`, then ranked and trimmed
against the hard token budget:

1. Collect candidate hunks from both sources.
2. Deduplicate — a hunk matched by both a scope glob and a judgment rule is
   sent once, with all applicable rubrics attached.
3. Drop hunks from files that trip the size-budget rule's `skip-with-note`
   threshold or exceed a configurable single-file token estimate (defends
   against the "minified/generated file blows the budget" adversarial case in
   section 7, R1 — a 40,000-character minified bundle is exactly the kind of
   diff a rubric-following model would still try to dutifully review token by
   token unless capped upstream).
4. Estimate tokens per remaining hunk (chars / 4, a standard rough heuristic)
   and greedily include hunks — smallest-first — until the budget is spent.
   Smallest-first (not largest- or first-in-diff) maximizes the *number* of
   distinct concerns reviewed per token dollar, which matches the spec's
   priority on cost/noise discipline over exhaustiveness.
5. Anything left out is recorded as a `skip-with-note` finding ("N hunks
   matched judgment scope but were skipped: token budget exhausted") rather
   than silently dropped — silent truncation is called out in section 9 as an
   "amateur tell."

**Failure modes (accepted, with mitigation):**
- Smallest-first means a single enormous but critical hunk can be starved
  indefinitely if the budget never covers it alone. Mitigated by the
  skip-with-note visibility — a human sees it was never reviewed and can
  split the PR or raise the budget, rather than assuming silent approval.
- Token estimation (chars/4) is approximate and provider-specific tokenizers
  will disagree. Mitigated by treating the configured budget as intentionally
  conservative (the spec's own wording) — an estimate that runs slightly under
  the real tokenizer count is the safe direction to err in; the LLM provider
  call itself still enforces the provider's own hard limits as a backstop.
- Union-of-two-sources adds a small amount of config surface area (two ways to
  reach the LLM) versus Strategy 1 or 2 alone. Accepted because it's the only
  one of the three that supports both the "just review this directory" case
  and the "review specifically for X" case without contorting either into the
  other's shape.

See `src/selector/selector.ts` for the implementation and
`test/unit/selector.test.ts` for coverage of the budget-exhaustion and
dedup paths.
