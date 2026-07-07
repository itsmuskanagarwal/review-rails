import type { SelectedHunk } from '../selector/selector.js';

export interface ProviderRequest {
  /** Fully-assembled prompt text, already content-fenced. See injectionDefense.ts. */
  prompt: string;
  hunks: SelectedHunk[];
  maxOutputTokens?: number;
}

/**
 * Raw shape the model MUST produce. Deliberately has no field that could
 * express approval, merge, or severity escalation beyond "note"/"warn" — see
 * ASSUMPTIONS.md section 4b. Free text that doesn't parse into this shape is
 * rejected and retried once, then dropped entirely ("no schema, no comment").
 */
export interface RawLlmFinding {
  ruleId: string;
  filename: string;
  line?: number;
  message: string;
  severity?: 'warn' | 'note';
}

export interface RawLlmResponse {
  findings: RawLlmFinding[];
}

export interface ProviderResult {
  raw: string;
  parsed?: RawLlmResponse;
  /** True if the raw text failed schema validation (caller decides whether to retry). */
  invalid: boolean;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface Provider {
  readonly name: string;
  review(request: ProviderRequest): Promise<ProviderResult>;
}
