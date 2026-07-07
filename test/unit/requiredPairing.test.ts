import { describe, it, expect } from 'vitest';
import { runRequiredPairing } from '../../src/rules/requiredPairing.js';
import { makeContext, makeFile } from '../helpers.js';
import type { RequiredPairingRule } from '../../src/rules/types.js';

const rule: RequiredPairingRule = {
  id: 'RR-pair-01',
  type: 'required-pairing',
  severity: 'block',
  message: 'Source changes require a matching test change.',
  changed: ['src/**/*.ts'],
  requires: ['test/**/*.test.ts'],
};

describe('required-pairing rule', () => {
  it('does nothing when the trigger glob is not touched', () => {
    const ctx = makeContext({ files: [makeFile({ filename: 'README.md' })] });
    const result = runRequiredPairing(rule, ctx);
    expect(result.findings).toHaveLength(0);
    expect(result.passed).toHaveLength(0);
  });

  it('passes when both sides of the pairing are present', () => {
    const ctx = makeContext({
      files: [makeFile({ filename: 'src/app.ts' }), makeFile({ filename: 'test/app.test.ts' })],
    });
    const result = runRequiredPairing(rule, ctx);
    expect(result.findings).toHaveLength(0);
    expect(result.passed).toHaveLength(1);
  });

  it('flags when the trigger is touched but the pair is missing', () => {
    const ctx = makeContext({ files: [makeFile({ filename: 'src/app.ts' })] });
    const result = runRequiredPairing(rule, ctx);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.severity).toBe('block');
  });
});
