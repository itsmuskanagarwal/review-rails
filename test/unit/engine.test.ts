import { describe, it, expect } from 'vitest';
import { runDeterministicRules } from '../../src/rules/engine.js';
import { makeContext, makeFile, makePatch } from '../helpers.js';
import type { Rule } from '../../src/rules/types.js';

describe('deterministic rule engine', () => {
  it('aggregates findings and passed signals across multiple rule types', () => {
    const rules: Rule[] = [
      {
        id: 'RR-forbid',
        type: 'forbidden-pattern',
        severity: 'warn',
        message: 'no debugger',
        pattern: 'debugger',
      },
      {
        id: 'RR-commit',
        type: 'commit-format',
        severity: 'note',
        message: 'conventional commits',
        pattern: '^feat: ',
      },
    ];
    const ctx = makeContext({
      commitMessages: ['feat: ok'],
      files: [makeFile({ filename: 'a.ts', patch: makePatch(['debugger;']) })],
    });
    const { findings, passed } = runDeterministicRules(rules, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('RR-forbid');
    expect(passed.some((p) => p.ruleId === 'RR-commit')).toBe(true);
  });

  it('skips a rule entirely when its skipLabel is present, recording a passed signal', () => {
    const rules: Rule[] = [
      {
        id: 'RR-size',
        type: 'size-budget',
        severity: 'warn',
        message: 'too big',
        maxLines: 1,
        skipLabels: ['size-exempt'],
      },
    ];
    const ctx = makeContext({
      labels: ['size-exempt'],
      files: [makeFile({ filename: 'huge.ts', additions: 1000, deletions: 0 })],
    });
    const { findings, passed } = runDeterministicRules(rules, ctx);
    expect(findings).toHaveLength(0);
    expect(passed[0]?.message).toContain('Skipped via label');
  });

  it('does not run pure judgment rules deterministically (no crash, no findings)', () => {
    const rules: Rule[] = [
      {
        id: 'RR-judge',
        type: 'judgment',
        judgment: true,
        severity: 'note',
        message: 'llm only',
        scopes: ['src/**'],
      },
    ];
    const ctx = makeContext({ files: [makeFile({ filename: 'src/a.ts' })] });
    const { findings, passed } = runDeterministicRules(rules, ctx);
    expect(findings).toHaveLength(0);
    expect(passed).toHaveLength(0);
  });
});
