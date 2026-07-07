import { describe, it, expect } from 'vitest';
import { runSizeBudget } from '../../src/rules/sizeBudget.js';
import { makeContext, makeFile } from '../helpers.js';
import type { SizeBudgetRule } from '../../src/rules/types.js';

const rule: SizeBudgetRule = {
  id: 'RR-size-01',
  type: 'size-budget',
  severity: 'warn',
  message: 'File is too large.',
  maxLines: 10,
  skipLabels: ['size-exempt'],
};

describe('size-budget rule', () => {
  it('flags a file exceeding maxLines', () => {
    const ctx = makeContext({
      files: [makeFile({ filename: 'big.ts', additions: 8, deletions: 5 })],
    });
    const findings = runSizeBudget(rule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('13 lines changed');
  });

  it('does not flag a file within budget', () => {
    const ctx = makeContext({
      files: [makeFile({ filename: 'small.ts', additions: 2, deletions: 1 })],
    });
    expect(runSizeBudget(rule, ctx)).toHaveLength(0);
  });

  it('is skipped entirely when the PR carries a skip label', () => {
    const ctx = makeContext({
      labels: ['size-exempt'],
      files: [makeFile({ filename: 'big.ts', additions: 500, deletions: 0 })],
    });
    expect(runSizeBudget(rule, ctx)).toHaveLength(0);
  });

  it('enforces maxFiles across the whole PR', () => {
    const maxFilesRule: SizeBudgetRule = { ...rule, maxLines: undefined, maxFiles: 2 };
    const ctx = makeContext({
      files: [
        makeFile({ filename: 'a.ts' }),
        makeFile({ filename: 'b.ts' }),
        makeFile({ filename: 'c.ts' }),
      ],
    });
    const findings = runSizeBudget(maxFilesRule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('3 files changed');
  });

  it('restricts the file-level cap to matching paths when provided', () => {
    const scopedRule: SizeBudgetRule = { ...rule, paths: ['src/**'] };
    const ctx = makeContext({
      files: [makeFile({ filename: 'vendor/big.js', additions: 500, deletions: 0 })],
    });
    expect(runSizeBudget(scopedRule, ctx)).toHaveLength(0);
  });
});
