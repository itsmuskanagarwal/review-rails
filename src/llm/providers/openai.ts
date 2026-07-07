import type { Provider, ProviderRequest, ProviderResult } from '../types.js';

const DEFAULT_MODEL = 'gpt-4.1';
const API_URL = 'https://api.openai.com/v1/chat/completions';

/** Minimal OpenAI provider via plain fetch — see claude.ts for the dependency-footprint rationale. */
export class OpenAiProvider implements Provider {
  readonly name = 'openai';

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {}

  async review(request: ProviderRequest): Promise<ProviderResult> {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: request.maxOutputTokens ?? 4096,
        messages: [{ role: 'user', content: request.prompt }],
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`OpenAI API request failed (${response.status}): ${truncate(body, 500)}`);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const raw = data.choices?.[0]?.message?.content ?? '';

    return {
      raw,
      invalid: false,
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      },
    };
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
