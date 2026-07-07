import type { PullRequestContext, Rule, RuleEngineResult, Finding, PassedSignal } from './types.js';
import { runForbiddenPattern } from './forbiddenPattern.js';
import { runRequiredPairing } from './requiredPairing.js';
import { runSizeBudget } from './sizeBudget.js';
import { runPathPolicy } from './pathPolicy.js';
import { runCommitFormat } from './commitFormat.js';

/**
 * Runs every deterministic rule (all types except the LLM-only "judgment"
 * type, which the escalation selector handles) against the PR context and
 * returns findings plus "what passed" signals for the reporter's positive
 * section — deliberately tracked because the spec calls out that positive
 * signal matters for adoption (section 3, Reporter).
 */
export function runDeterministicRules(rules: Rule[], ctx: PullRequestContext): RuleEngineResult {
  const findings: Finding[] = [];
  const passed: PassedSignal[] = [];

  for (const rule of rules) {
    if (rule.skipLabels && rule.skipLabels.some((label) => ctx.labels.includes(label))) {
      passed.push({
        ruleId: rule.id,
        message: `Skipped via label (${rule.skipLabels.join(', ')}).`,
      });
      continue;
    }

    switch (rule.type) {
      case 'forbidden-pattern': {
        const results = runForbiddenPattern(rule, ctx);
        if (results.length === 0) {
          passed.push({ ruleId: rule.id, message: 'No forbidden pattern matches found.' });
        }
        findings.push(...results);
        break;
      }
      case 'required-pairing': {
        const { findings: f, passed: p } = runRequiredPairing(rule, ctx);
        findings.push(...f);
        passed.push(...p);
        break;
      }
      case 'size-budget': {
        const results = runSizeBudget(rule, ctx);
        if (results.length === 0) {
          passed.push({
            ruleId: rule.id,
            message: 'All changed files are within the size budget.',
          });
        }
        findings.push(...results);
        break;
      }
      case 'path-policy': {
        const results = runPathPolicy(rule, ctx);
        if (results.length === 0) {
          passed.push({ ruleId: rule.id, message: 'No protected-path violations.' });
        }
        findings.push(...results);
        break;
      }
      case 'commit-format': {
        const results = runCommitFormat(rule, ctx);
        if (results.length === 0) {
          passed.push({
            ruleId: rule.id,
            message: 'All commit messages match the required format.',
          });
        }
        findings.push(...results);
        break;
      }
      case 'judgment':
        // Purely LLM-driven; handled by the escalation selector + LLM pass, not here.
        break;
      default: {
        // Exhaustiveness guard: TypeScript will flag this if a new RuleType
        // is added to types.ts without a corresponding case above.
        const _exhaustive: never = rule;
        void _exhaustive;
      }
    }
  }

  return { findings, passed };
}
