import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Ajv, { type ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';

// Resolves this module's own directory in a way that works both under real
// ESM execution (vitest/tsx, "type": "module") and inside the CJS bundle
// tsup produces for distribution (the Action runs dist/index.cjs as
// CommonJS, where import.meta.url is unavailable — esbuild empties it and
// only warns, it doesn't error). `typeof __dirname` is safe to check even
// when __dirname isn't declared in the current scope; Node injects a real
// `__dirname` per-module in the CJS bundle, so that branch is taken there
// and the import.meta.url branch (and esbuild's emptying of it) never runs.
const moduleDir: string =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// Resolve schema relative to the package root regardless of whether we're
// running unbundled from src/config/ (two levels down: tsx/vitest) or from
// the tsup-bundled dist/index.cjs, which is flat (one level down).
function loadSchemaJson(): object {
  const candidates = [
    path.join(moduleDir, '../schemas/standards.schema.json'),
    path.join(moduleDir, '../../schemas/standards.schema.json'),
    path.join(moduleDir, '../../../schemas/standards.schema.json'),
  ];
  for (const candidate of candidates) {
    try {
      return JSON.parse(readFileSync(candidate, 'utf8'));
    } catch {
      continue;
    }
  }
  throw new Error(`Could not locate standards.schema.json. Looked in: ${candidates.join(', ')}`);
}

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const schema = loadSchemaJson();
const validateFn = ajv.compile(schema);

export interface SchemaValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates a parsed standards.yml document against the JSON schema and
 * returns human-readable error strings (used by both the action and the
 * `review-rails lint-config` CLI).
 */
export function validateStandardsConfig(data: unknown): SchemaValidationResult {
  const valid = validateFn(data);
  if (valid) {
    return { valid: true, errors: [] };
  }
  const errors = (validateFn.errors ?? []).map(formatError);
  return { valid: false, errors };
}

function formatError(err: ErrorObject): string {
  const location = err.instancePath && err.instancePath.length > 0 ? err.instancePath : '(root)';
  if (err.keyword === 'oneOf') {
    return `${location}: does not match any known rule type. Check "type" is one of forbidden-pattern, required-pairing, size-budget, path-policy, commit-format, judgment, and that all fields required for that type are present.`;
  }
  if (err.keyword === 'additionalProperties') {
    const extra = (err.params as { additionalProperty?: string }).additionalProperty;
    return `${location}: unexpected property "${extra}". Remove it or check for a typo.`;
  }
  if (err.keyword === 'required') {
    const missing = (err.params as { missingProperty?: string }).missingProperty;
    return `${location}: missing required property "${missing}".`;
  }
  return `${location}: ${err.message ?? 'invalid value'}`;
}
