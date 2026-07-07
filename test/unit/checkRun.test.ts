import { describe, it, expect } from 'vitest';
import { determineCheckConclusion, summarizeForCheckRun } from '../../src/reporter/checkRun.js';
import type { Finding } from '../../src/rules/types.js';

const blocker: Finding = { ruleId: 'a', severity: 'block', message: 'm', source: 'deterministic' };
const warning: Finding = { ruleId: 'b', severity: 'warn', message: 'm', source: 'deterministic' };
const note: Finding = { ruleId: 'c', severity: 'note', message: 'm', source: 'judgment' };

describe('determineCheckConclusion', () => {
  it('is success when there are no findings', () => {
    expect(determineCheckConclusion([], true)).toBe('success');
  });

  it('is success when only warnings/notes exist — those never gate the run', () => {
    expect(determineCheckConclusion([warning, note], true)).toBe('success');
  });

  it('is failure when a blocker exists and failOnBlock is true', () => {
    expect(determineCheckConclusion([blocker], true)).toBe('failure');
  });

  it('is neutral (visible but non-blocking) when a blocker exists but failOnBlock is false', () => {
    expect(determineCheckConclusion([blocker], false)).toBe('neutral');
  });

  it('LLM-sourced findings can never reach "failure" because they can never carry severity "block"', () => {
    // This is enforced upstream by the findings JSON schema (see
    // src/llm/schema.ts) — there is no "block" in its severity enum. This
    // test documents the guarantee at the check-run decision point too.
    const llmFindings: Finding[] = [note, { ...warning, source: 'judgment' }];
    expect(determineCheckConclusion(llmFindings, true)).toBe('success');
  });
});

describe('summarizeForCheckRun', () => {
  it('counts each severity independently', () => {
    expect(summarizeForCheckRun([blocker, warning, note, note])).toBe(
      '1 blocker(s), 1 warning(s), 2 judgment note(s).',
    );
  });
});
