import { describe, it, expect } from 'vitest';
import { runCommitFormat } from '../../src/rules/commitFormat.js';
import { makeContext } from '../helpers.js';
import type { CommitFormatRule } from '../../src/rules/types.js';

const rule: CommitFormatRule = {
  id: 'RR-commit-01',
  type: 'commit-format',
  severity: 'note',
  message: 'Use Conventional Commits.',
  pattern: '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?: .+',
};

describe('commit-format rule', () => {
  it('passes well-formed commit messages', () => {
    const ctx = makeContext({
      commitMessages: ['feat(cli): add lint-config', 'fix: handle empty diff'],
    });
    expect(runCommitFormat(rule, ctx)).toHaveLength(0);
  });

  it('flags a malformed commit message and quotes it', () => {
    const ctx = makeContext({ commitMessages: ['wip', 'feat: ok this one'] });
    const findings = runCommitFormat(rule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('wip');
  });

  it('only checks the first line of a multi-line commit message', () => {
    const ctx = makeContext({
      commitMessages: ['feat: ok\n\nlonger body here that would not match on its own'],
    });
    expect(runCommitFormat(rule, ctx)).toHaveLength(0);
  });
});
