# Assumptions & Ambiguity Resolutions

This document records every place the source spec (PDF 15: "Repository Blueprint:
review-rails") was ambiguous, underspecified, or referred to something outside this
repository's control, and how it was resolved. Recorded per the build process's
requirement to resolve ambiguities with documented engineering judgment rather than
silently guessing.

## 1. Build scope: v0.1 + v0.2 only

The source document lays out a 9+ week roadmap: v0.1 (2.5 wks) → v0.2 (+2 wks) → v0.5
(+2 wks) → v1.0 (+2 wks) → v2 ("later, do only with traction"). That is a multi-month
plan, not a single implementable spec.

**Decision:** this repository implements v0.1 (deterministic rule engine + consolidated
comment + `standards.yml` schema) and v0.2 (LLM escalation, token budget, findings
schema, injection defense) in full, production quality, with real tests. v0.5 (AST-query
rule type, starter packs), v1.0 (org-level shared config), and v2 (GitLab port, "learning
mode") are documented as roadmap in the README and left unimplemented. Building those
now — especially "learning mode," which the spec itself says to defer until there's
traction — would mean shipping placeholder code, which the build instructions explicitly
prohibit.

## 2. "4 rule types" vs. 5 listed rule types

Section 4 (Build Plan) says v0.1 ships "Deterministic engine (4 rule types)". Section 3
(Technical Architecture) lists five rule types in `standards.yml`: `forbidden-pattern`,
`required-pairing`, `size-budget`, `path-policy`, `commit-format`.

**Decision:** implement all five. Section 3's list is the more detailed, more recently
enumerated source of truth, and under-delivering a documented rule type to satisfy a
summary count in a table would leave a stated capability ("commit-format" or
`path-policy`) missing. Shipping one extra rule type is a safer error than shipping one
short.

## 3. "judgment: true" on rules

Section 3 says the escalation selector picks "hunks matching `llm-review` scopes
(configured globs/rule triggers) + rules marked `judgment: true`". The spec doesn't
define whether `judgment` is a property on any rule or a distinct rule type.

**Decision:** implemented as a boolean flag any rule (of the five deterministic types)
may set (`judgment: true` + an optional `rubric` string). When set, hunks matched by that
rule's `paths`/`changed` globs are added to the LLM escalation candidate set _in addition
to_ the deterministic check itself, with a rule-specific `rubric` string included in the
LLM prompt. Separately, `standards.yml` supports a top-level `llmReview.scopes` glob list
for scope-only escalation not tied to any specific deterministic rule. Both feed the same
escalation selector (see `docs/escalation-selector-design.md`).

## 4. "agent-pipe" is not a public dependency

Section 3 says the LLM pass runs "via agent-pipe" and testing uses "agent-pipe's
`recordedProvider`". `agent-pipe` is referenced as if it's a sibling project in the same
author's roadmap (this PDF is document 15 of 18 in a "Career Operating System" series) —
it is not published on npm and this repository has no access to its source.

**Decision:** implemented an equivalent abstraction locally instead of taking a phantom
dependency: `src/llm/provider.ts` defines a minimal `Provider` interface
(`review(request): Promise<FindingsResult>`), with `ClaudeProvider`, `OpenAIProvider`, and
`RecordedProvider` implementations. `RecordedProvider` plays back fixture JSON files and
is what the test suite uses — no live API key or network call is required to pass `npm
test`. If `agent-pipe` becomes available as a real package later, swapping it in means
implementing this same `Provider` interface.

## 4b. LLM findings can never carry "block" severity

Not stated explicitly in the spec, but implied by its own threat model
(section 7, R1: prompt injection could make the model "approve" a PR). The
findings JSON schema the LLM must emit has no `severity: block` option and no
approval/merge field of any kind — structurally, there is no output the model
could produce that fails or passes a check run. Only deterministic rules can
set `severity: block`. This is the primary prompt-injection defense (an
attacker who gets the model to emit friendly text has no schema field to put
it in); content fencing and instruction-hierarchy framing in the prompt are
the secondary defense. See `docs/injection-threat-model.md`.

## 4c. Build output is ESM, not CJS

The build was originally configured to bundle to CommonJS (`tsup --format
cjs`), matching how many older JS Actions ship. That broke at runtime:
`@actions/github@9` is published as ESM-only (`"type": "module"`, an
`exports` map with only an `"import"` condition, no `"require"`), so a CJS
bundle's `require('@actions/github')` fails with "No exports main defined."
This was caught by an explicit smoke test
(`node -e "require('./dist/index.cjs')"`) run after the build rather than
assumed to work — see the verification notes below.

**Decision:** build to ESM (`tsup --format esm`), matching this package's own
`"type": "module"`. This also removes the need to special-case
`import.meta.url` for a CJS target (esbuild empties `import.meta` under
`--format cjs`, which would have silently broken every asset-path lookup in
`src/config/schema.ts`, `src/llm/runLlmPass.ts`, and `src/cli/lint-config.ts`
had the smoke test not caught it first). `action.yml`'s
`node dist/index.js` and `package.json`'s `"bin"` entry already pointed at
`.js`, so no further changes were needed once the format switched.

## 5. GitHub Action's own repo owner/marketplace listing

The spec names the action `itsmuskanagarwal/review-rails@v1` and calls for a
"marketplace listing." Actually publishing to the GitHub Marketplace requires a public
repo, a signed-in maintainer clicking through GitHub's marketplace publishing flow, and
(for a paid or verified listing) organization verification — none of which a repository's
source files can do on their own.

**Decision:** shipped everything a marketplace listing needs (a valid `action.yml` at
the repo root, semver tag strategy documented in `README.md`, branding metadata,
pinned-SHA usage instructions) and documented the remaining manual step (clicking
"Publish this Action to the GitHub Marketplace" in the repo's Releases UI after the first
tagged release) in the README rather than claiming it was done.

## 6. Execution environment could not match the operator prompt's assumptions

The task prompt assumed direct control of a local VS Code window, a typeable local
terminal, and pre-authenticated `gh`. The actual environment is a sandboxed Linux shell
with an outbound proxy allowlist that blocks `api.github.com`, `codeload.github.com`, and
release-asset CDNs (so the `gh` CLI binary cannot even be downloaded), plus a
connected-folder bridge to the real Desktop for file I/O. Repository creation on GitHub
and any `gh`/REST API calls were not possible from inside the sandbox; `git` over
`https://github.com/...` (not the API host) is reachable and was used for the actual
push. This is recorded here rather than silently worked around, per the instruction not
to fabricate results.
