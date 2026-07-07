/**
 * Core types shared across the deterministic rule engine, the escalation
 * selector, and the reporter. Kept dependency-free so they can be imported
 * from anywhere without pulling in @actions/github or the LLM layer.
 */

export type Severity = 'block' | 'warn' | 'note';

export type RuleType =
  | 'forbidden-pattern'
  | 'required-pairing'
  | 'size-budget'
  | 'path-policy'
  | 'commit-format'
  | 'judgment';

export interface BaseRule {
  /** Stable, human-referenced identifier, e.g. "RR-size-01". Shown in every finding. */
  id: string;
  type: RuleType;
  severity: Severity;
  /** Custom message shown to the author. Should explain *why* the rule exists. */
  message: string;
  /** Labels that exempt a PR from this rule entirely (e.g. ["size-exempt"]). */
  skipLabels?: string[];
  /**
   * When true, hunks this rule matches are also added to the LLM escalation
   * candidate set, with `rubric` (if provided) included in the prompt as
   * rule-specific judgment guidance. See docs/escalation-selector-design.md.
   */
  judgment?: boolean;
  rubric?: string;
}

export interface ForbiddenPatternRule extends BaseRule {
  type: 'forbidden-pattern';
  /** Regex source, tested with the `m` flag against each added line. */
  pattern: string;
  /** Regex flags to apply in addition to `m`. Defaults to none. */
  flags?: string;
  /** Glob(s) restricting which changed files this rule applies to. Defaults to all files. */
  paths?: string[];
}

export interface RequiredPairingRule extends BaseRule {
  type: 'required-pairing';
  /** Glob(s) that, if any changed file matches, trigger the requirement. */
  changed: string[];
  /** Glob(s); at least one changed file in the PR must match one of these. */
  requires: string[];
}

export interface SizeBudgetRule extends BaseRule {
  type: 'size-budget';
  /** Max added+removed lines for a single file. */
  maxLines?: number;
  /** Max number of files changed in the whole PR. */
  maxFiles?: number;
  /** Restrict the file-level cap to files matching these globs. Defaults to all files. */
  paths?: string[];
}

export interface PathPolicyRule extends BaseRule {
  type: 'path-policy';
  /** Glob(s) describing the protected path(s). */
  paths: string[];
  /** If set, only these GitHub logins may modify matching paths. */
  allowedAuthors?: string[];
  /** If set, only members of these GitHub teams may modify matching paths (requires org token perms). */
  allowedTeams?: string[];
  /** Reject symlinks introduced under a protected path. Defaults to true. */
  denySymlinks?: boolean;
}

export interface CommitFormatRule extends BaseRule {
  type: 'commit-format';
  /** Regex source each commit message's first line must match. */
  pattern: string;
  flags?: string;
}

export interface JudgmentRule extends BaseRule {
  type: 'judgment';
  judgment: true;
  /** Glob(s) selecting which changed files' hunks are sent to the LLM for this rubric. */
  scopes: string[];
}

export type Rule =
  | ForbiddenPatternRule
  | RequiredPairingRule
  | SizeBudgetRule
  | PathPolicyRule
  | CommitFormatRule
  | JudgmentRule;

export interface LlmReviewConfig {
  /** Glob(s) of files whose hunks are eligible for LLM escalation regardless of rule matches. */
  scopes?: string[];
  /** Hard per-PR token budget. Overridden by the action's token-budget input if set. */
  tokenBudget?: number;
}

export interface StandardsConfig {
  version: 1;
  llmReview?: LlmReviewConfig;
  rules: Rule[];
  /** Optional comment tone overrides. */
  commentTemplate?: {
    intro?: string;
    blockersHeading?: string;
    warningsHeading?: string;
    judgmentHeading?: string;
    passedHeading?: string;
  };
}

export interface ChangedFile {
  filename: string;
  status: 'added' | 'modified' | 'removed' | 'renamed';
  additions: number;
  deletions: number;
  changes: number;
  /** Unified diff patch text for this file, if available. */
  patch?: string;
  previousFilename?: string;
  /** True if this file entry represents a symlink per the git diff mode bits. */
  isSymlink?: boolean;
}

export interface DiffHunk {
  filename: string;
  /** 1-indexed starting line in the new file. */
  startLine: number;
  /** Number of lines the hunk spans in the new file. */
  lineCount: number;
  /** Raw hunk text, including the @@ header. */
  content: string;
  /** Just the added lines, in order, without the leading "+". */
  addedLines: string[];
}

export interface PullRequestContext {
  owner: string;
  repo: string;
  number: number;
  authorLogin: string;
  /** Teams the PR author belongs to, if resolvable (requires read:org token scope). Undefined if not resolved. */
  authorTeams?: string[];
  labels: string[];
  commitMessages: string[];
  files: ChangedFile[];
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  message: string;
  filename?: string;
  line?: number;
  /** 'deterministic' findings came straight from a rule; 'judgment' came from the LLM pass. */
  source: 'deterministic' | 'judgment';
}

export interface PassedSignal {
  ruleId: string;
  message: string;
}

export interface RuleEngineResult {
  findings: Finding[];
  passed: PassedSignal[];
}
