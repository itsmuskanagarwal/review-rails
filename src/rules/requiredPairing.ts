import micromatch from 'micromatch';
import type { RequiredPairingRule, Finding, PassedSignal, PullRequestContext } from './types.js';

/**
 * required-pairing: if any changed file matches `changed`, at least one
 * changed file in the whole PR must match `requires`. Classic case: src
 * change requires a matching test change; migration requires a changelog
 * entry.
 */
export function runRequiredPairing(
  rule: RequiredPairingRule,
  ctx: PullRequestContext,
): { findings: Finding[]; passed: PassedSignal[] } {
  const filenames = ctx.files.map((f) => f.filename);
  const triggered = filenames.some((f) => micromatch.isMatch(f, rule.changed));
  if (!triggered) {
    return { findings: [], passed: [] };
  }

  const satisfied = filenames.some((f) => micromatch.isMatch(f, rule.requires));
  if (satisfied) {
    return {
      findings: [],
      passed: [{ ruleId: rule.id, message: `Paired change found for ${rule.changed.join(', ')}.` }],
    };
  }

  return {
    findings: [
      {
        ruleId: rule.id,
        severity: rule.severity,
        message: rule.message,
        source: 'deterministic',
      },
    ],
    passed: [],
  };
}
