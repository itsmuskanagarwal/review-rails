# review-rails

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) [![Rule types: 5 deterministic](https://img.shields.io/badge/rule%20types-5%20deterministic-brightgreen)](standards.yml)

PR review automation that enforces **your** team's standards: deterministic
checks run first and run free, LLM judgment only fills the gaps rules can't
reach, inside your own CI with your own key. No code leaves your runners.

```yaml
- uses: itsmuskanagarwal/review-rails@v1
  with:
    standards-path: standards.yml
```

## Why this exists

Most "AI code review" tools are either SaaS (your code leaves the org — a
non-starter for the enterprises that most need review help) or generic
praise-and-nitpick bots that teams mute within a month. review-rails takes a
different position: your team already has standards (a wiki page nobody
reads, a style guide, a "please stop doing X" thread). review-rails makes
those standards **executable** — `standards.yml` is the actual product, not
a vendor's hidden prompt — and only escalates to an LLM for the judgment
calls a regex genuinely cannot make.

## Features

- **Deterministic rule engine, five rule types**: `forbidden-pattern`,
  `required-pairing`, `size-budget`, `path-policy`, `commit-format`. These
  run instantly, cost nothing, and never hallucinate.
- **Budgeted LLM escalation** (optional): only hunks matching a configured
  scope or a rule explicitly marked `judgment: true` are sent to a model,
  under a hard per-PR token budget with skip-with-note behavior when it's
  exceeded — see `docs/escalation-selector-design.md`.
- **One consolidated comment**, updated in place on every push — never 40
  inline nags. Sections: Blockers / Warnings / Judgment notes / What passed.
  See `docs/concurrency.md` for how it stays a single comment under
  concurrent pushes.
- **Keyless by default.** No LLM key configured means deterministic-only
  mode, not a broken run — review-rails never fails silently when a key is
  missing (see `src/llm/providerFactory.ts`).
- **Prompt-injection hardened.** Diff content is untrusted, unauthenticated
  input by construction. The findings schema the LLM must emit has no field
  that can express approval or block-severity — see
  `docs/injection-threat-model.md`.
- **BYO key, runs in your own runners.** No external service review-rails
  talks to besides the LLM provider you configure and GitHub's own API.

## Quickstart (under 5 minutes, no key needed)

1. Add a workflow file, e.g. `.github/workflows/review.yml`:

   ```yaml
   name: review-rails
   on:
     pull_request:
   permissions:
     contents: read
     pull-requests: write
     checks: write
   jobs:
     review:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: itsmuskanagarwal/review-rails@v1
           with:
             standards-path: standards.yml
   ```

2. Scaffold a starter config:

   ```bash
   npx review-rails lint-config --init
   # writes ./standards.yml from examples/standards.starter.yml
   ```

3. Commit both files and open a PR. That's it — deterministic-only mode
   needs no secret. Adding an LLM key later (see below) is an upgrade, not
   the entry bar.

## Inputs

| Input            | Default               | Description                                                                                                           |
| ---------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `standards-path` | `standards.yml`       | Path to your config file.                                                                                             |
| `github-token`   | `${{ github.token }}` | Token used to read the PR diff and post the comment.                                                                  |
| `llm-provider`   | `none`                | `claude`, `openai`, or `none`. `none` (or unset) runs deterministic-only.                                             |
| `llm-api-key`    | `""`                  | API key for the selected provider. Never logged. Pass it from a repo secret.                                          |
| `token-budget`   | `20000`               | Hard per-PR token budget for the LLM escalation pass. Overridden by `standards.yml`'s `llmReview.tokenBudget` if set. |
| `fail-on-block`  | `true`                | Whether a `block`-severity finding fails the check run.                                                               |

## Outputs

`blockers`, `warnings`, `notes` (counts), and `comment-url` (link to the
consolidated comment).

## Enabling LLM judgment mode

```yaml
- uses: itsmuskanagarwal/review-rails@v1
  with:
    standards-path: standards.yml
    llm-provider: claude
    llm-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

Add an `llmReview` block and/or `judgment: true` rules to `standards.yml` —
see `examples/standards.starter.yml` and
`docs/escalation-selector-design.md` for what gets selected and why.

## `standards.yml` reference

Five rule types, each with `id`, `type`, `severity` (`block` | `warn` |
`note`), and `message`:

- **`forbidden-pattern`** — regex against added lines, optionally scoped by
  `paths` glob(s).
- **`required-pairing`** — if any file matches `changed`, at least one file
  in the PR must match `requires` (e.g. src change requires a test change).
- **`size-budget`** — `maxLines` per file and/or `maxFiles` per PR;
  `skipLabels` lets a human override for legitimate large PRs.
- **`path-policy`** — restrict `paths` to `allowedAuthors` and/or
  `allowedTeams`; denies symlinks introduced at a protected path by default
  (`denySymlinks: true`) regardless of author, defending against the
  symlink trick documented in `docs/injection-threat-model.md`.
- **`commit-format`** — regex each commit message's first line must match.

Any rule can additionally set `judgment: true` (+ optional `rubric`) to also
route its matched hunks to the LLM pass for softer judgment commentary. A
sixth, LLM-only `type: judgment` exists for rubrics with no deterministic
backing at all. The full JSON Schema is at
`schemas/standards.schema.json`; validate locally with:

```bash
npx review-rails lint-config            # validates ./standards.yml
npx review-rails lint-config path/to/it.yml
npx review-rails lint-config --init     # scaffold a starter config
```

## Architecture

```
PR event
  → diff acquisition (src/github/context.ts — GitHub REST API, paths filter, symlink detection via git trees)
  → deterministic rule engine (src/rules/) — all 5 rule types, always runs, always free
  → escalation selector (src/selector/) — scope ∪ judgment-rule hunks, dedup, size-cap, token-budget packing
  → LLM pass (src/llm/) — fenced prompt → provider → schema-validated findings, retry-once, else dropped
  → reporter (src/reporter/) — partitions findings, builds one comment, race-safe upsert, sets check-run status
```

Providers implement a small `Provider` interface (`src/llm/types.ts`):
`ClaudeProvider`, `OpenAiProvider` (plain `fetch`, no SDK dependency), and
`RecordedProvider` (fixture playback — what the entire test suite uses; no
network call or API key needed to run `npm test`).

Design docs:

- `docs/escalation-selector-design.md` — three selection strategies
  considered, failure modes, and why the implemented one won.
- `docs/injection-threat-model.md` — prompt injection, oversized/minified
  files, and symlink/path tricks, with the specific defense for each.
- `docs/concurrency.md` — how the consolidated comment stays a single
  comment under concurrent pushes.
- `ASSUMPTIONS.md` — every place the original spec was ambiguous or
  referenced something out of this repo's control, and how it was resolved.

## Setup for local development

Requires Node 20+.

```bash
npm ci                # install dependencies
npm run lint           # eslint
npm run format:check   # prettier --check
npm run typecheck      # tsc --noEmit
npm test               # vitest (unit + golden-PR + adversarial fixtures)
npm run test:coverage  # same, with coverage
npm run build          # typecheck + tsup bundle to dist/ (ESM)
```

`dist/` is intentionally **not** committed (see `.gitignore`) — the action
builds itself from source at consumption time (`action.yml`'s "Install &
build review-rails" step). That costs a few seconds of build time per PR run
in exchange for there being no opaque compiled JavaScript in this repo that
a consumer or security reviewer has to trust separately from the readable
TypeScript source, which matters for something that runs with repository
permissions.

### Testing strategy

- **Unit tests** per rule type (`test/unit/*.test.ts`) — one file per rule
  implementation, plus the engine, selector, schema/loader, LLM pass,
  injection defenses, comment builder/upsert, and check-run policy.
- **Golden-PR fixtures** (`test/fixtures/golden/*.json`) — full repo-snapshot
  PR contexts run through the real bundled `examples/standards.starter.yml`,
  asserting the exact set of rule IDs each fixture should trip. This is what
  catches "each rule works alone but does something different when they all
  run together on a real PR" bugs.
- **Adversarial fixtures** — a golden fixture combining a symlink trick, an
  oversized generated-looking file, and a prompt-injection attempt in a
  commit message in one PR, exercised at both the rule-engine level
  (`goldenPr.test.ts`) and the selector level (`adversarial.test.ts`).
- **LLM stage** tested entirely via `RecordedProvider` fixture playback
  (`test/fixtures/llm/*`) — `npm test` never makes a network call.
- **Race condition test** (`test/unit/commentUpsert.test.ts`) — simulates
  two concurrent pushes racing to create the PR comment against an in-memory
  fake comment store, asserting the next run self-heals to exactly one
  comment. See `docs/concurrency.md`.

## Assumptions

This project's originating spec (an internal planning document) described a
multi-month roadmap in phases (v0.1 → v2) and left some details ambiguous or
referencing tools outside this repo's control. Every one of those is
recorded, with the reasoning for how it was resolved, in `ASSUMPTIONS.md`.
Read that file for the full list; the short version:

- This repo implements v0.1 (deterministic engine) and v0.2 (LLM escalation)
  in full. v0.5 (AST-aware rules, starter packs), v1.0 (org-level shared
  config), and v2 (GitLab port, "learning mode") are **roadmap, not
  implemented** — see below.
- All five rule types listed in the architecture section are implemented,
  resolving a discrepancy between a summary count elsewhere in the spec and
  the detailed rule list.
- The spec's `agent-pipe` dependency and its `recordedProvider` testing
  pattern don't exist as a public package, so an equivalent `Provider` /
  `RecordedProvider` abstraction was implemented locally instead.

## Roadmap (not implemented in this repo)

- **v0.5** — AST-query rule type (TypeScript-aware matching beyond regex);
  starter packs (`angular-standards.yml`, `library-standards.yml`).
- **v1.0** — org-level shared config via `.github`-repo inheritance.
- **v2** — GitLab CI port; a "learning mode" that drafts `standards.yml`
  from a repo's past review comments. The original spec explicitly says to
  build this only with traction, not up front.

## Supply-chain trust

This action runs with `pull-requests: write` and `checks: write` permissions
and, if you enable LLM mode, your model API key. Section 9 of the original
spec calls "marketplace trust barrier" out explicitly as a failure mode for
any Action with these permissions — treat this the way you'd treat any
third-party Action with repo access:

- **Pin to a commit SHA, not just a tag**, in high-trust environments:
  `uses: itsmuskanagarwal/review-rails@<full-40-char-sha>`. A tag can be
  moved; a SHA cannot.
- **`action.yml` requests no permissions beyond what's declared** in your
  own workflow's `permissions:` block — it does not need `contents: write`,
  `issues: write` beyond PR comments, or any org-level scope.
- **No secret beyond the LLM key you explicitly pass in** ever reaches this
  action; `llm-api-key` is read once, sent only to the provider's own API
  endpoint over HTTPS, and never logged (see `src/llm/providers/*.ts`).
- **Builds from source on every run** (see "Setup for local development"
  above) rather than executing a pre-committed compiled bundle, so the code
  that runs against your repo is exactly the code visible in this
  repository's `src/`.
- Formal provenance attestations (e.g. GitHub's artifact attestations) are
  not set up for this repository yet — noted here rather than claimed.

## Troubleshooting

- **"review-rails must run on a pull_request or pull_request_target
  event"** — the workflow triggering this action isn't a PR event; check
  your `on:` block.
- **No comment appears** — check the job logs for `RR_GITHUB_TOKEN` /
  `github-token` issues, or that `permissions: pull-requests: write` is set
  on the workflow (or job).
- **LLM findings never show up** — check the job log for the
  `providerFactory` note (it always logs why LLM mode is or isn't active:
  missing key, unrecognized provider name, or intentionally `none`).
- **`npm audit` flags dev-only `esbuild`/`vitest` advisories** — these are
  transitive devDependencies used only by the local dev server /
  bundler, not shipped to consumers (`npm audit --omit=dev` reports zero
  vulnerabilities in the actual runtime dependency tree at time of writing).
- **Local build fails with an EPERM/unlink error in a sandboxed or
  network-mounted directory** — some sandboxed filesystems block deleting
  files a process just created in the same session; this shows up as
  `tsup --clean` or `rm -rf dist` failing. The build script here avoids
  `--clean` for exactly this reason. If you still hit it, delete `dist/`
  manually from a normal terminal (not inside the sandbox) and rebuild.

## License

MIT — see `LICENSE`.
