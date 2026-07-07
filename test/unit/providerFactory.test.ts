import { describe, it, expect } from 'vitest';
import { createProvider } from '../../src/llm/providerFactory.js';
import { ClaudeProvider } from '../../src/llm/providers/claude.js';
import { OpenAiProvider } from '../../src/llm/providers/openai.js';

/**
 * Pure decision logic, no network calls — see PDF section 9: "failing
 * silently when the key is absent instead of degrading to deterministic
 * mode" is called out explicitly as an amateur tell. Every branch here must
 * both degrade correctly AND log a non-empty reason, never silently no-op.
 */
describe('createProvider', () => {
  it('degrades to deterministic-only mode when provider is "none"', () => {
    const { provider, note } = createProvider('none', '');
    expect(provider).toBeUndefined();
    expect(note).toContain('keyless deterministic-only mode');
  });

  it('degrades to deterministic-only mode when provider is unset/empty', () => {
    const { provider, note } = createProvider('', '');
    expect(provider).toBeUndefined();
    expect(note.length).toBeGreaterThan(0);
  });

  it('degrades with an explicit, logged reason when a provider is named but no key is given', () => {
    const { provider, note } = createProvider('claude', '');
    expect(provider).toBeUndefined();
    expect(note).toContain('no llm-api-key was provided');
  });

  it('builds a ClaudeProvider when provider is "claude" and a key is present', () => {
    const { provider, note } = createProvider('claude', 'sk-test-key');
    expect(provider).toBeInstanceOf(ClaudeProvider);
    expect(note).toContain('claude');
  });

  it('builds an OpenAiProvider when provider is "openai" and a key is present', () => {
    const { provider, note } = createProvider('openai', 'sk-test-key');
    expect(provider).toBeInstanceOf(OpenAiProvider);
    expect(note).toContain('openai');
  });

  it('is case-insensitive on the provider name', () => {
    const { provider } = createProvider('CLAUDE', 'sk-test-key');
    expect(provider).toBeInstanceOf(ClaudeProvider);
  });

  it('degrades with a logged reason for an unrecognized provider name', () => {
    const { provider, note } = createProvider('gpt-nonsense', 'sk-test-key');
    expect(provider).toBeUndefined();
    expect(note).toContain('not recognized');
  });
});
