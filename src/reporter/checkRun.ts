import type { Finding } from '../rules/types.js';

export type CheckConclusion = 'success' | 'failure' | 'neutral';

/**
 * Maps findings to a check-run conclusion per the configured severity
 * policy. Block findings fail the run only if `failOnBlock` is true
 * (default); warn/note findings never fail it — they're visibility, not a
 * gate, which matches the spec's "block-severity used sparingly" guidance
 * (section 9).
 */
export function determineCheckConclusion(
  findings: Finding[],
  failOnBlock: boolean,
): CheckConclusion {
  const hasBlock = findings.some((f) => f.severity === 'block');
  if (hasBlock && failOnBlock) return 'failure';
  if (hasBlock) return 'neutral';
  return 'success';
}

export function summarizeForCheckRun(findings: Finding[]): string {
  const blockers = findings.filter((f) => f.severity === 'block').length;
  const warnings = findings.filter((f) => f.severity === 'warn').length;
  const notes = findings.filter((f) => f.severity === 'note').length;
  return `${blockers} blocker(s), ${warnings} warning(s), ${notes} judgment note(s).`;
}
