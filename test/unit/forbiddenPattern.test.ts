import { describe, it, expect } from 'vitest';
import { runForbiddenPattern } from '../../src/rules/forbiddenPattern.js';
import { makeContext, makeFile, makePatch } from '../helpers.js';
import type { ForbiddenPatternRule } from '../../src/rules/types.js';

const rule: ForbiddenPatternRule = {
  id: 'RR-forbid-01',
  type: 'forbidden-pattern',
  severity: 'warn',
  message: 'Remove console.log before merging.',
  pattern: 'console\\.log\\(',
  paths: ['src/**'],
};

describe('forbidden-pattern rule', () => {
  it('flags an added line matching the pattern within scoped paths', () => {
    const ctx = makeContext({
      files: [
        makeFile({
          filename: 'src/app.ts',
          patch: makePatch(['const x = 1;', 'console.log(x);'], 10),
        }),
      ],
    });
    const findings = runForbiddenPattern(rule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: 'RR-forbid-01', filename: 'src/app.ts', line: 11 });
  });

  it('does not flag matches outside the scoped paths', () => {
    const ctx = makeContext({
      files: [
        makeFile({
          filename: 'test/app.test.ts',
          patch: makePatch(['console.log("ok in tests")']),
        }),
      ],
    });
    expect(runForbiddenPattern(rule, ctx)).toHaveLength(0);
  });

  it('does not flag lines that were removed, only added', () => {
    // A patch with only removed lines produces no added-line hunks.
    const ctx = makeContext({
      files: [makeFile({ filename: 'src/app.ts', patch: '@@ -1,1 +0,0 @@\n-console.log("bye");' })],
    });
    expect(runForbiddenPattern(rule, ctx)).toHaveLength(0);
  });

  it('handles multiple matches across multiple files', () => {
    const ctx = makeContext({
      files: [
        makeFile({ filename: 'src/a.ts', patch: makePatch(['console.log(1)']) }),
        makeFile({ filename: 'src/b.ts', patch: makePatch(['console.log(2)', 'console.log(3)']) }),
      ],
    });
    expect(runForbiddenPattern(rule, ctx)).toHaveLength(3);
  });

  it('applies to all files when no paths filter is given', () => {
    const unscopedRule: ForbiddenPatternRule = { ...rule, paths: undefined };
    const ctx = makeContext({
      files: [makeFile({ filename: 'anywhere.ts', patch: makePatch(['console.log("x")']) })],
    });
    expect(runForbiddenPattern(unscopedRule, ctx)).toHaveLength(1);
  });
});
