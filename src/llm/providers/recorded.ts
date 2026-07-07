import { readFileSync, existsSync } from 'node:fs';
import type { Provider, ProviderRequest, ProviderResult } from '../types.js';

/**
 * Equivalent to the "agent-pipe recordedProvider" referenced in the source
 * spec (see ASSUMPTIONS.md section 4) — plays back a fixture file instead of
 * calling a real model. This is what the entire test suite uses: `npm test`
 * never makes a network call or needs an API key.
 *
 * Fixtures are plain JSON files containing the exact raw string the model
 * would have returned, so tests can also exercise the invalid-JSON /
 * retry-once path by pointing at a fixture that is intentionally malformed.
 */
export class RecordedProvider implements Provider {
  readonly name = 'recorded';
  private callIndex = 0;

  constructor(private readonly fixturePaths: string[]) {
    if (fixturePaths.length === 0) {
      throw new Error('RecordedProvider requires at least one fixture path.');
    }
  }

  async review(_request: ProviderRequest): Promise<ProviderResult> {
    const path = this.fixturePaths[Math.min(this.callIndex, this.fixturePaths.length - 1)];
    this.callIndex += 1;
    if (!path || !existsSync(path)) {
      throw new Error(`RecordedProvider fixture not found: ${path}`);
    }
    const raw = readFileSync(path, 'utf8');
    return { raw, invalid: false };
  }
}
