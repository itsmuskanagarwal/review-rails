import { describe, it, expect } from 'vitest';
import { selectHunksForEscalation, estimateTokens } from '../../src/selector/selector.js';
import { makeContext, makeFile, makePatch } from '../helpers.js';
import type { Rule } from '../../src/rules/types.js';

describe('estimateTokens', () => {
  it('estimates roughly chars/4, conservatively rounding up', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    expect(estimateTokens('')).toBe(0);
  });
});

describe('escalation selector', () => {
  it('selects hunks matching a global llmReview scope', () => {
    const ctx = makeContext({
      files: [makeFile({ filename: 'src/a.ts', patch: makePatch(['const x = 1;']) })],
    });
    const result = selectHunksForEscalation(ctx, [], ['src/**'], 10_000);
    expect(result.selected).toHaveLength(1);
    expect(result.selected[0]?.hunk.filename).toBe('src/a.ts');
  });

  it('selects hunks matching a judgment-flagged rule and attaches its rubric', () => {
    const rules: Rule[] = [
      {
        id: 'RR-judge',
        type: 'judgment',
        judgment: true,
        severity: 'note',
        message: 'x',
        scopes: ['src/payments/**'],
        rubric: 'check for unhandled rejections',
      },
    ];
    const ctx = makeContext({
      files: [
        makeFile({ filename: 'src/payments/charge.ts', patch: makePatch(['await risky()']) }),
      ],
    });
    const result = selectHunksForEscalation(ctx, rules, [], 10_000);
    expect(result.selected).toHaveLength(1);
    expect(result.selected[0]?.rubrics).toContain('check for unhandled rejections');
  });

  it('deduplicates a hunk matched by both scope and a judgment rule', () => {
    const rules: Rule[] = [
      {
        id: 'RR-judge',
        type: 'judgment',
        judgment: true,
        severity: 'note',
        message: 'x',
        scopes: ['src/**'],
        rubric: 'extra scrutiny',
      },
    ];
    const ctx = makeContext({
      files: [makeFile({ filename: 'src/a.ts', patch: makePatch(['const x = 1;']) })],
    });
    const result = selectHunksForEscalation(ctx, rules, ['src/**'], 10_000);
    expect(result.selected).toHaveLength(1);
  });

  it('excludes a single hunk that alone would exceed half the token budget, with a skip reason', () => {
    const hugeLine = 'x'.repeat(20_000); // ~5000 tokens alone
    const ctx = makeContext({
      files: [makeFile({ filename: 'src/generated.ts', patch: makePatch([hugeLine]) })],
    });
    const result = selectHunksForEscalation(ctx, [], ['src/**'], 1_000);
    expect(result.selected).toHaveLength(0);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]?.reason).toContain('minified');
  });

  it('packs smallest-hunks-first and skip-with-notes anything past the budget', () => {
    const ctx = makeContext({
      files: [
        makeFile({ filename: 'src/small.ts', patch: makePatch(['a']) }),
        makeFile({ filename: 'src/medium.ts', patch: makePatch(['b'.repeat(200)]) }),
        makeFile({ filename: 'src/large.ts', patch: makePatch(['c'.repeat(400)]) }),
      ],
    });

    // Determine real per-hunk token estimates from the selector itself
    // (rather than duplicating its internal string composition here), then
    // pick a budget that (a) fits small+medium, (b) keeps medium under the
    // 50%-of-budget single-hunk cap, and (c) still can't fit large on top.
    // small + 2*medium satisfies all three whenever medium < large, which
    // holds here by construction (200 vs. 400 repeated chars).
    const unlimited = selectHunksForEscalation(ctx, [], ['src/**'], 1_000_000);
    const byFile = new Map(unlimited.selected.map((s) => [s.hunk.filename, s.estimatedTokens]));
    const budget = byFile.get('src/small.ts')! + 2 * byFile.get('src/medium.ts')!;

    const result = selectHunksForEscalation(ctx, [], ['src/**'], budget);
    expect(result.selected.map((s) => s.hunk.filename)).toEqual(['src/small.ts', 'src/medium.ts']);
    expect(result.skipped.some((s) => s.filename === 'src/large.ts')).toBe(true);
  });

  it('returns no candidates when nothing matches scope or a judgment rule', () => {
    const ctx = makeContext({
      files: [makeFile({ filename: 'docs/readme.md', patch: makePatch(['x']) })],
    });
    const result = selectHunksForEscalation(ctx, [], ['src/**'], 10_000);
    expect(result.selected).toHaveLength(0);
    expect(result.skipped).toHaveLength(0);
  });
});
