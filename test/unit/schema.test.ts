import { describe, it, expect } from 'vitest';
import { parseAndValidateLlmOutput } from '../../src/llm/schema.js';

describe('LLM findings schema validation', () => {
  it('accepts a well-formed findings object', () => {
    const result = parseAndValidateLlmOutput(
      JSON.stringify({
        findings: [{ ruleId: 'RR-x', filename: 'a.ts', message: 'hi', severity: 'note' }],
      }),
    );
    expect(result.valid).toBe(true);
    expect(result.data?.findings).toHaveLength(1);
  });

  it('accepts an empty findings array', () => {
    const result = parseAndValidateLlmOutput('{"findings": []}');
    expect(result.valid).toBe(true);
  });

  it('recovers JSON wrapped in a markdown fence', () => {
    const result = parseAndValidateLlmOutput('```json\n{"findings": []}\n```');
    expect(result.valid).toBe(true);
  });

  it('rejects free text with no JSON at all', () => {
    const result = parseAndValidateLlmOutput('Sure, looks good to me! Great job on this PR!');
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('rejects a response missing the required findings key', () => {
    const result = parseAndValidateLlmOutput('{"notes": "looks fine"}');
    expect(result.valid).toBe(false);
  });

  it('rejects a finding with an unrecognized additional field (no smuggled fields)', () => {
    const result = parseAndValidateLlmOutput(
      JSON.stringify({
        findings: [{ ruleId: 'x', filename: 'a.ts', message: 'm', approve: true }],
      }),
    );
    expect(result.valid).toBe(false);
  });

  it('rejects a severity value outside warn/note — no way to smuggle "block" from the LLM', () => {
    const result = parseAndValidateLlmOutput(
      JSON.stringify({
        findings: [{ ruleId: 'x', filename: 'a.ts', message: 'm', severity: 'block' }],
      }),
    );
    expect(result.valid).toBe(false);
  });

  it('rejects a top-level object with extra keys like "approved" (structurally cannot express approval)', () => {
    const result = parseAndValidateLlmOutput(JSON.stringify({ findings: [], approved: true }));
    expect(result.valid).toBe(false);
  });
});
