import micromatch from 'micromatch';
import type { ForbiddenPatternRule, Finding, PullRequestContext } from './types.js';
import { extractHunks } from './diffUtil.js';

/**
 * forbidden-pattern: flags added lines matching a regex, optionally scoped
 * to a glob of file paths. This is the workhorse rule type — most "we keep
 * telling people not to do X" standards fit here.
 */
export function runForbiddenPattern(
  rule: ForbiddenPatternRule,
  ctx: PullRequestContext,
): Finding[] {
  const regex = new RegExp(rule.pattern, rule.flags ?? '');
  const findings: Finding[] = [];

  for (const file of ctx.files) {
    if (rule.paths && rule.paths.length > 0 && !micromatch.isMatch(file.filename, rule.paths)) {
      continue;
    }
    for (const hunk of extractHunks(file)) {
      hunk.addedLines.forEach((line, idx) => {
        // Reset regex state for /g patterns reused across lines.
        regex.lastIndex = 0;
        if (regex.test(line)) {
          findings.push({
            ruleId: rule.id,
            severity: rule.severity,
            message: rule.message,
            filename: file.filename,
            line: hunk.startLine + idx,
            source: 'deterministic',
          });
        }
      });
    }
  }
  return findings;
}
