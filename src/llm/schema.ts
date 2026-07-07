import Ajv from 'ajv';
import type { RawLlmResponse } from './types.js';

/**
 * Findings JSON schema the model's output is validated against. No field
 * here can express approval, a merge decision, or block-severity — see
 * ASSUMPTIONS.md section 4b and docs/injection-threat-model.md. Free-text or
 * malformed JSON fails this validation and is handled by the retry-once
 * policy in runLlmPass.ts.
 */
export const llmFindingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'filename', 'message'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          filename: { type: 'string', minLength: 1 },
          line: { type: 'integer', minimum: 1 },
          message: { type: 'string', minLength: 1, maxLength: 2000 },
          severity: { type: 'string', enum: ['warn', 'note'] },
        },
      },
    },
  },
} as const;

const ajv = new Ajv({ allErrors: true, strict: false });
const validateFn = ajv.compile(llmFindingsSchema);

export interface LlmValidationResult {
  valid: boolean;
  data?: RawLlmResponse;
  errors: string[];
}

/**
 * Attempts to parse `raw` as JSON and validate it against the findings
 * schema. Never throws — always returns a result the caller can act on.
 */
export function parseAndValidateLlmOutput(raw: string): LlmValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(extractJsonBlock(raw));
  } catch (err) {
    return { valid: false, errors: [`Response was not valid JSON: ${(err as Error).message}`] };
  }

  const valid = validateFn(data);
  if (!valid) {
    const errors = (validateFn.errors ?? []).map(
      (e) => `${e.instancePath || '(root)'}: ${e.message}`,
    );
    return { valid: false, errors };
  }

  return { valid: true, data: data as RawLlmResponse, errors: [] };
}

/**
 * Models sometimes wrap JSON in prose or markdown code fences despite
 * instructions not to. This extracts the first top-level {...} block as a
 * best-effort recovery before giving up — it does NOT relax the schema
 * check that follows, it just improves the odds of parsing legitimate
 * output that has a fence around it.
 */
function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}
