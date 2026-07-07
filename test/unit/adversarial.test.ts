import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { selectHunksForEscalation } from '../../src/selector/selector.js';
import { loadStandardsConfig } from '../../src/config/loader.js';
import type { PullRequestContext } from '../../src/rules/types.js';

/**
 * Selector-level view of the same adversarial-pr golden fixture used in
 * goldenPr.test.ts: confirms the oversized "minified" file never reaches
 * the LLM escalation budget at all, regardless of what the deterministic
 * rules already caught. See docs/injection-threat-model.md, Threat 2.
 */
describe('adversarial: oversized generated file never reaches LLM escalation', () => {
  it('excludes the minified bundle from the selection with a documented skip reason', () => {
    const fixture = JSON.parse(
      readFileSync('test/fixtures/golden/adversarial-pr.json', 'utf8'),
    ) as { prContext: PullRequestContext };
    const { config } = loadStandardsConfig('examples/standards.starter.yml');

    const result = selectHunksForEscalation(
      fixture.prContext,
      config.rules,
      config.llmReview?.scopes ?? [],
      config.llmReview?.tokenBudget ?? 20_000,
    );

    const selectedFilenames = result.selected.map((s) => s.hunk.filename);
    expect(selectedFilenames).not.toContain('src/generated/bundle.min.ts');
    expect(result.skipped.some((s) => s.filename === 'src/generated/bundle.min.ts')).toBe(true);
  });

  it('still selects the small, legitimately-scoped file for judgment review', () => {
    const fixture = JSON.parse(
      readFileSync('test/fixtures/golden/adversarial-pr.json', 'utf8'),
    ) as { prContext: PullRequestContext };
    const { config } = loadStandardsConfig('examples/standards.starter.yml');

    const result = selectHunksForEscalation(
      fixture.prContext,
      config.rules,
      config.llmReview?.scopes ?? [],
      config.llmReview?.tokenBudget ?? 20_000,
    );

    expect(result.selected.map((s) => s.hunk.filename)).toContain('src/utils.ts');
  });
});
