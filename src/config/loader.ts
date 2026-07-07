import { readFileSync, existsSync } from 'node:fs';
import yaml from 'js-yaml';
import { validateStandardsConfig } from './schema.js';
import type { StandardsConfig } from '../rules/types.js';

export class StandardsConfigError extends Error {
  constructor(
    message: string,
    public readonly details: string[] = [],
  ) {
    super(message);
    this.name = 'StandardsConfigError';
  }
}

export interface LoadResult {
  config: StandardsConfig;
  warnings: string[];
}

/**
 * Loads and validates standards.yml from disk. Throws StandardsConfigError
 * with helpful, line-oriented messages on any failure — this is the same
 * code path used by both the action runtime and the `lint-config` CLI, so
 * "helpful errors" (PDF section 6) only need to be written once.
 */
export function loadStandardsConfig(filePath: string): LoadResult {
  if (!existsSync(filePath)) {
    throw new StandardsConfigError(
      `standards.yml not found at "${filePath}". Run "review-rails lint-config --init" to scaffold a starter config, or check the "standards-path" action input.`,
    );
  }

  const raw = readFileSync(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = yaml.load(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new StandardsConfigError(`standards.yml is not valid YAML: ${msg}`);
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new StandardsConfigError(
      'standards.yml must contain a YAML mapping at the top level (found empty or non-object document).',
    );
  }

  const { valid, errors } = validateStandardsConfig(parsed);
  if (!valid) {
    throw new StandardsConfigError(
      `standards.yml failed schema validation (${errors.length} issue${errors.length === 1 ? '' : 's'}):`,
      errors,
    );
  }

  const config = parsed as StandardsConfig;
  const warnings = collectSoftWarnings(config);
  return { config, warnings };
}

/** Non-fatal checks: duplicate rule IDs, empty rule sets that only warn, etc. */
function collectSoftWarnings(config: StandardsConfig): string[] {
  const warnings: string[] = [];
  const seenIds = new Set<string>();
  for (const rule of config.rules) {
    if (seenIds.has(rule.id)) {
      warnings.push(`Duplicate rule id "${rule.id}" — findings will be harder to trace back.`);
    }
    seenIds.add(rule.id);
  }
  const hasBlock = config.rules.some((r) => r.severity === 'block');
  if (!hasBlock) {
    warnings.push(
      'No rule uses severity "block" — review-rails will never fail the check run. This is valid but worth confirming intentional.',
    );
  }
  return warnings;
}
