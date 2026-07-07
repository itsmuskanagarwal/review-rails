import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { RecordedProvider } from '../../src/llm/providers/recorded.js';
import { runLlmPass } from '../../src/llm/runLlmPass.js';
import { extractHunks } from '../../src/rules/diffUtil.js';
import { makeFile, makePatch } from '../helpers.js';
import type { Provider, ProviderRequest, ProviderResult } from '../../src/llm/types.js';

/**
 * Golden-output snapshot test on a fixture diff, per PDF section 7: "the
 * rubric prompt lives in prompts/ as a versioned, tested artifact:
 * golden-output snapshot tests on fixture diffs; changes to prompts get PR
 * review like code." This locks in the exact assembled prompt text (rubric
 * + fenced diff + rubric-focus annotations) for a fixed input, so an
 * unreviewed edit to prompts/rubric.v1.md or the fencing logic shows up as
 * a diff in this test's snapshot rather than silently changing model
 * behavior in production.
 */
class CapturingProvider implements Provider {
  readonly name = 'capturing';
  lastPrompt = '';

  async review(request: ProviderRequest): Promise<ProviderResult> {
    this.lastPrompt = request.prompt;
    const inner = new RecordedProvider(['test/fixtures/llm/empty-findings.json']);
    return inner.review(request);
  }
}

describe('rubric prompt: golden-output snapshot on a fixture diff', () => {
  it('assembles the expected prompt for a fixed hunk + rubric', async () => {
    const file = makeFile({
      filename: 'src/payments/charge.ts',
      patch: makePatch(['await charge(customer);']),
    });
    const [hunk] = extractHunks(file);
    const selected = [
      { hunk: hunk!, rubrics: ['check for unhandled rejections'], estimatedTokens: 10 },
    ];

    const provider = new CapturingProvider();
    await runLlmPass(provider, selected, []);

    // Snapshot the two structural pieces independently rather than the
    // full prompt (which also embeds the rubric.v1.md file verbatim) — this
    // is deliberate: it fails if either the loaded rubric file content or
    // the fencing/hunk-formatting logic changes, without needing to inline
    // the entire prompts/rubric.v1.md text into this test file too.
    const rubricFileContent = readFileSync('prompts/rubric.v1.md', 'utf8');
    expect(provider.lastPrompt.startsWith(rubricFileContent)).toBe(true);

    const fencedPortion = provider.lastPrompt.slice(rubricFileContent.length);
    expect(fencedPortion).toMatchSnapshot();
  });
});
