import micromatch from 'micromatch';
import type { PathPolicyRule, Finding, PullRequestContext } from './types.js';

/**
 * path-policy: restricts who may touch protected paths. Also the rule type
 * responsible for the adversarial "symlink trick" from PDF section 7 (R1):
 * a contributor without infra/ access adds a symlink at an unprotected path
 * that resolves into infra/, or replaces a protected file with a symlink
 * pointing outside the repo. GitHub's file-status API reports symlink mode
 * changes (100644 -> 120000) as a modification to the *symlink's own path*,
 * so matching on the changed path and its file-mode is sufficient — the
 * symlink's target is irrelevant to whether this rule fires.
 */
export function runPathPolicy(rule: PathPolicyRule, ctx: PullRequestContext): Finding[] {
  const findings: Finding[] = [];
  const denySymlinks = rule.denySymlinks ?? true;

  for (const file of ctx.files) {
    if (!micromatch.isMatch(file.filename, rule.paths)) continue;

    if (denySymlinks && file.isSymlink) {
      findings.push({
        ruleId: rule.id,
        severity: rule.severity,
        message: `${rule.message} (symlink introduced at a protected path: ${file.filename}. Symlinks into protected paths are denied by default — set denySymlinks: false to allow.)`,
        filename: file.filename,
        source: 'deterministic',
      });
      continue;
    }

    const hasAuthorAllowlist = Boolean(rule.allowedAuthors && rule.allowedAuthors.length > 0);
    const hasTeamAllowlist = Boolean(rule.allowedTeams && rule.allowedTeams.length > 0);
    const hasAllowlist = hasAuthorAllowlist || hasTeamAllowlist;

    // Each allowlist only grants access if it's actually configured — an
    // unconfigured allowedAuthors must NOT be treated as "anyone is fine"
    // when allowedTeams is the one doing the restricting, and vice versa.
    const authorAllowed =
      hasAuthorAllowlist && (rule.allowedAuthors?.includes(ctx.authorLogin) ?? false);
    const teamAllowed =
      hasTeamAllowlist && (ctx.authorTeams?.some((t) => rule.allowedTeams!.includes(t)) ?? false);

    if (hasAllowlist && !authorAllowed && !teamAllowed) {
      findings.push({
        ruleId: rule.id,
        severity: rule.severity,
        message: `${rule.message} (${file.filename} was changed by @${ctx.authorLogin}, who is not on the allowlist for this path.)`,
        filename: file.filename,
        source: 'deterministic',
      });
    }
  }

  return findings;
}
