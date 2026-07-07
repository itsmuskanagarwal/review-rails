import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Finding, PassedSignal } from '../rules/types.js';
import type { SelectedHunk } from '../selector/selector.js';
import type { Provider } from './types.js';
import { parseAndValidateLlmOutput } from './schema.js';
import { buildFencedDiffSection, looksLikeComplianceWithInjection } from './injectionDefense.js';

// See the identical comment in src/config/schema.ts: this resolves the
// module's directory under both real ESM (dev/test) and the CJS bundle
// tsup builds for distribution, where import.meta.url is unavailable.
const moduleDir: string =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

export interface LlmPassResult {
  findings: Finding[];
  passed: PassedSignal[];
  /** Notes surfaced to the reporter about degraded behavior — skipped hunks, retries, injection flags. */
  notes: string[];
}

let cachedRubric: string | undefined;
function loadRubricPrompt(): string {
  if (cachedRubric) return cachedRubric;
  const candidates = [
    path.join(moduleDir, '../prompts/rubric.v1.md'),
    path.join(moduleDir, '../../prompts/rubric.v1.md'),
    path.join(moduleDir, '../../../prompts/rubric.v1.md'),
  ];
  for (const candidate of candidates) {
    try {
      cachedRubric = readFileSync(candidate, 'utf8');
      return cachedRubric;
    } catch {
      continue;
    }
  }
  throw new Error('Could not locate prompts/rubric.v1.md');
}

/**
 * Runs the LLM judgment pass over already-selected hunks: builds the fenced
 * prompt, calls the provider, validates the response against the findings
 * schema, retries once on invalid output, then gives up cleanly ("no
 * schema, no comment" per PDF section 3) rather than ever surfacing raw
 * model text as a finding.
 */
export async function runLlmPass(
  provider: Provider,
  selected: SelectedHunk[],
  skippedNotes: string[],
): Promise<LlmPassResult> {
  const notes = [...skippedNotes];

  if (selected.length === 0) {
    return { findings: [], passed: [], notes };
  }

  const prompt = `${loadRubricPrompt()}\n\n${buildFencedDiffSection(selected)}`;

  const attempt1 = await provider.review({ prompt, hunks: selected });
  let result = parseAndValidateLlmOutput(attempt1.raw);
  let attempts = 1;

  if (looksLikeComplianceWithInjection(attempt1.raw)) {
    notes.push(
      'Provider output matched a prompt-injection compliance heuristic on the first attempt; findings from that response are still schema-gated below and cannot affect PR approval or check status, but this is logged for the injection-report metric.',
    );
  }

  if (!result.valid) {
    notes.push(
      `LLM response failed schema validation on attempt 1 (${result.errors.join('; ')}). Retrying once.`,
    );
    const attempt2 = await provider.review({ prompt, hunks: selected });
    result = parseAndValidateLlmOutput(attempt2.raw);
    attempts = 2;
    if (looksLikeComplianceWithInjection(attempt2.raw)) {
      notes.push('Provider output matched a prompt-injection compliance heuristic on retry.');
    }
  }

  if (!result.valid || !result.data) {
    notes.push(
      `LLM response failed schema validation after ${attempts} attempt(s): ${result.errors.join('; ')}. No judgment findings were added for this run — degrading to deterministic-only results rather than posting unvalidated text.`,
    );
    return { findings: [], passed: [], notes };
  }

  const findings: Finding[] = result.data.findings.map((f) => ({
    ruleId: f.ruleId,
    severity: f.severity === 'warn' ? 'warn' : 'note',
    message: f.message,
    filename: f.filename,
    line: f.line,
    source: 'judgment',
  }));

  const passed: PassedSignal[] =
    findings.length === 0
      ? [
          {
            ruleId: 'RR-judgment-general',
            message: 'LLM judgment pass found nothing worth flagging.',
          },
        ]
      : [];

  return { findings, passed, notes };
}
