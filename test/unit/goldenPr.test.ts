import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { runDeterministicRules } from '../../src/rules/engine.js';
import { loadStandardsConfig } from '../../src/config/loader.js';
import type { PullRequestContext } from '../../src/rules/types.js';

/**
 * Golden-PR fixture tests (PDF section 3, Testing): each fixture is a full
 * repo-snapshot-shaped PR context plus the exact set of rule IDs it should
 * trip, run against the real bundled starter config — not a hand-picked
 * subset of rules. This is what catches "the engine works in isolation per
 * rule type but does something different when they all run together on a
 * real PR" bugs that the per-rule unit tests can't.
 */
interface GoldenFixture {
  description: string;
  prContext: PullRequestContext;
  expected: {
    blockerRuleIds: string[];
    warningRuleIds: string[];
    noteRuleIds: string[];
    passedRuleIds: string[];
    skippedRuleIds?: string[];
  };
}

const fixturesDir = path.join(__dirname, '../fixtures/golden');
const fixtureFiles = readdirSync(fixturesDir).filter((f) => f.endsWith('.json'));
const { config } = loadStandardsConfig('examples/standards.starter.yml');

describe('golden-PR fixtures (starter config)', () => {
  it('found at least the three fixtures this suite was written against', () => {
    expect(fixtureFiles.length).toBeGreaterThanOrEqual(3);
  });

  for (const file of fixtureFiles) {
    const fixture: GoldenFixture = JSON.parse(readFileSync(path.join(fixturesDir, file), 'utf8'));

    it(`${file}: ${fixture.description}`, () => {
      const { findings, passed } = runDeterministicRules(config.rules, fixture.prContext);

      const blockers = findings.filter((f) => f.severity === 'block').map((f) => f.ruleId);
      const warnings = findings.filter((f) => f.severity === 'warn').map((f) => f.ruleId);
      const notes = findings.filter((f) => f.severity === 'note').map((f) => f.ruleId);
      const passedIds = passed.map((p) => p.ruleId);

      expect(new Set(blockers)).toEqual(new Set(fixture.expected.blockerRuleIds));
      expect(new Set(warnings)).toEqual(new Set(fixture.expected.warningRuleIds));
      expect(new Set(notes)).toEqual(new Set(fixture.expected.noteRuleIds));
      expect(new Set(passedIds)).toEqual(new Set(fixture.expected.passedRuleIds));

      if (fixture.expected.skippedRuleIds) {
        for (const ruleId of fixture.expected.skippedRuleIds) {
          expect(
            passed.some((p) => p.ruleId === ruleId && p.message.includes('Skipped via label')),
          ).toBe(true);
        }
      }
    });
  }
});
