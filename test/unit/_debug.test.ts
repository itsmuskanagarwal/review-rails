import { describe, it, expect } from 'vitest';
import { estimateTokens } from '../../src/selector/selector.js';
import { extractHunks } from '../../src/rules/diffUtil.js';
import { makeFile, makePatch } from '../helpers.js';

/**
 * Note on this filename: it started as a throwaway script to inspect
 * token-size numbers while debugging test/unit/selector.test.ts (the
 * sandbox filesystem this repo was developed in does not support deleting
 * files it just created on the mounted Desktop path, so it was converted
 * into a real regression test instead of being discarded). It guards the
 * specific bug that debugging session found: extractHunks() was returning
 * only the "@@" header as a hunk's `content`, which silently made every
 * token-budget estimate near-zero regardless of actual diff size.
 */
describe('extractHunks content sizing (regression)', () => {
  it('hunk.content includes the actual changed lines, not just the @@ header', () => {
    const file = makeFile({ filename: 'src/big.ts', patch: makePatch(['x'.repeat(200)]) });
    const [hunk] = extractHunks(file);
    expect(hunk).toBeDefined();
    expect(hunk!.content.length).toBeGreaterThan(50);
    expect(estimateTokens(hunk!.content)).toBeGreaterThan(40);
  });
});
