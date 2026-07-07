import { describe, it, expect } from 'vitest';
import {
  buildCommentBody,
  partitionFindings,
  isReviewRailsComment,
  extractCommitShaFromComment,
} from '../../src/reporter/commentBuilder.js';
import type { Finding } from '../../src/rules/types.js';

describe('partitionFindings', () => {
  it('splits findings into blockers, warnings, and judgment notes', () => {
    const findings: Finding[] = [
      { ruleId: 'a', severity: 'block', message: 'm', source: 'deterministic' },
      { ruleId: 'b', severity: 'warn', message: 'm', source: 'deterministic' },
      { ruleId: 'c', severity: 'note', message: 'm', source: 'deterministic' },
      { ruleId: 'd', severity: 'note', message: 'm', source: 'judgment' },
      { ruleId: 'e', severity: 'warn', message: 'm', source: 'judgment' },
    ];
    const { blockers, warnings, judgmentNotes } = partitionFindings(findings);
    expect(blockers).toHaveLength(1);
    expect(warnings).toHaveLength(1); // only deterministic warns count as "Warnings"
    expect(judgmentNotes).toHaveLength(3); // both judgment-sourced findings + the deterministic note
  });
});

describe('buildCommentBody', () => {
  it('includes a stable marker with the commit SHA', () => {
    const body = buildCommentBody(
      { blockers: [], warnings: [], judgmentNotes: [], passed: [], operationalNotes: [] },
      undefined,
      'abc123',
    );
    expect(isReviewRailsComment(body)).toBe(true);
    expect(extractCommitShaFromComment(body)).toBe('abc123');
  });

  it('renders each section only when it has content, and never a raw "Great job!" filler', () => {
    const body = buildCommentBody(
      {
        blockers: [
          {
            ruleId: 'RR-x',
            severity: 'block',
            message: 'stop',
            source: 'deterministic',
            filename: 'a.ts',
            line: 3,
          },
        ],
        warnings: [],
        judgmentNotes: [],
        passed: [{ ruleId: 'RR-y', message: 'all good' }],
        operationalNotes: [],
      },
      undefined,
      'sha1',
    );
    expect(body).toContain('Blockers');
    expect(body).toContain('[RR-x]');
    expect(body).toContain('a.ts:3');
    expect(body).not.toContain('⚠️ Warnings');
    expect(body).not.toContain('Great job');
  });

  it('respects a custom comment template (configurable tone)', () => {
    const body = buildCommentBody(
      { blockers: [], warnings: [], judgmentNotes: [], passed: [], operationalNotes: [] },
      { intro: 'Custom intro text.' },
      'sha1',
    );
    expect(body).toContain('Custom intro text.');
  });

  it('renders operational notes in a collapsible details block', () => {
    const body = buildCommentBody(
      { blockers: [], warnings: [], judgmentNotes: [], passed: [], operationalNotes: ['note one'] },
      undefined,
      'sha1',
    );
    expect(body).toContain('<details>');
    expect(body).toContain('note one');
  });
});
