import type { Provider, ProviderRequest, ProviderResult } from '../types.js';

const DEFAULT_MODEL = 'claude-sonnet-4-5';
const API_URL = 'https://api.anthropic.com/v1/messages';

/**
 * Minimal Claude provider using a plain fetch call rather than the full SDK
 * — keeps the action's own dependency footprint (and therefore its own
 * supply-chain surface, per the marketplace-trust concerns in PDF section 9)
 * as small as possible for something that only needs one endpoint.
 */
export class ClaudeProvider implements Provider {
  readonly name = 'claude';

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {}

  async review(request: ProviderRequest): Promise<ProviderResult> {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: request.maxOutputTokens ?? 4096,
        messages: [{ role: 'user', content: request.prompt }],
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Claude API request failed (${response.status}): ${truncate(body, 500)}`);
    }

    const data = (await response.json()) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const raw = (data.content ?? [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('');

    return {
      raw,
      invalid: false,
      usage: {
        inputTokens: data.usage?.input_tokens,
        outputTokens: data.usage?.output_tokens,
      },
    };
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
