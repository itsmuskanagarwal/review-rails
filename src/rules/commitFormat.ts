import type { CommitFormatRule, Finding, PullRequestContext } from './types.js';

/**
 * commit-format: every commit message's first line must match a pattern
 * (e.g. Conventional Commits). Runs once per offending commit rather than
 * once per PR, so the comment can point at exactly which commit needs a
 * `git commit --amend` or rebase.
 */
export function runCommitFormat(rule: CommitFormatRule, ctx: PullRequestContext): Finding[] {
  const regex = new RegExp(rule.pattern, rule.flags ?? '');
  const findings: Finding[] = [];

  for (const message of ctx.commitMessages) {
    const firstLine = message.split('\n')[0] ?? '';
    regex.lastIndex = 0;
    if (!regex.test(firstLine)) {
      findings.push({
        ruleId: rule.id,
        severity: rule.severity,
        message: `${rule.message} (offending commit message: "${truncate(firstLine, 72)}")`,
        source: 'deterministic',
      });
    }
  }
  return findings;
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
