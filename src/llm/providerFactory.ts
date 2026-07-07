import type { Provider } from './types.js';
import { ClaudeProvider } from './providers/claude.js';
import { OpenAiProvider } from './providers/openai.js';

export type ProviderName = 'claude' | 'openai' | 'none';

export interface ProviderCreationResult {
  provider: Provider | undefined;
  /** Explains why LLM mode is or isn't active. Always non-empty, logged either way — see PDF section 9 on failing silently. */
  note: string;
}

/**
 * Builds the configured provider, or explicitly degrades to
 * deterministic-only mode with a logged reason. The spec calls out "failing
 * silently when the key is absent instead of degrading to deterministic
 * mode" as an amateur tell (section 9) — this function is the one place
 * that decision gets made, and it never returns silently.
 */
export function createProvider(providerName: string, apiKey: string): ProviderCreationResult {
  const name = (providerName || 'none').toLowerCase() as ProviderName;

  if (name === 'none' || name === undefined) {
    return {
      provider: undefined,
      note: 'llm-provider is "none" (or unset) — running in keyless deterministic-only mode by design.',
    };
  }

  if (!apiKey) {
    return {
      provider: undefined,
      note: `llm-provider is "${name}" but no llm-api-key was provided — degrading to deterministic-only mode. Set the "llm-api-key" input (from a repo secret) to enable LLM judgment findings.`,
    };
  }

  if (name === 'claude') {
    return {
      provider: new ClaudeProvider(apiKey),
      note: 'LLM judgment mode active (provider: claude).',
    };
  }

  if (name === 'openai') {
    return {
      provider: new OpenAiProvider(apiKey),
      note: 'LLM judgment mode active (provider: openai).',
    };
  }

  return {
    provider: undefined,
    note: `llm-provider "${name}" is not recognized (expected "claude", "openai", or "none") — degrading to deterministic-only mode.`,
  };
}
