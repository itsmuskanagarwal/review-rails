import micromatch from 'micromatch';
import type { SizeBudgetRule, Finding, PullRequestContext } from './types.js';

/**
 * size-budget: caps LOC-per-file and/or files-per-PR. `skipLabels` on the
 * base rule (e.g. "size-exempt") let a human override this for legitimate
 * large PRs (generated code, vendored files, big refactors) without editing
 * standards.yml.
 */
export function runSizeBudget(rule: SizeBudgetRule, ctx: PullRequestContext): Finding[] {
  if (rule.skipLabels && rule.skipLabels.some((label) => ctx.labels.includes(label))) {
    return [];
  }

  const findings: Finding[] = [];
  const relevantFiles = rule.paths
    ? ctx.files.filter((f) => micromatch.isMatch(f.filename, rule.paths!))
    : ctx.files;

  if (rule.maxLines !== undefined) {
    for (const file of relevantFiles) {
      const lines = file.additions + file.deletions;
      if (lines > rule.maxLines) {
        findings.push({
          ruleId: rule.id,
          severity: rule.severity,
          message: `${rule.message} (${file.filename}: ${lines} lines changed, budget is ${rule.maxLines}.)`,
          filename: file.filename,
          source: 'deterministic',
        });
      }
    }
  }

  if (rule.maxFiles !== undefined && relevantFiles.length > rule.maxFiles) {
    findings.push({
      ruleId: rule.id,
      severity: rule.severity,
      message: `${rule.message} (${relevantFiles.length} files changed, budget is ${rule.maxFiles}.)`,
      source: 'deterministic',
    });
  }

  return findings;
}
