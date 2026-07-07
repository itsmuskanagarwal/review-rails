import { describe, it, expect, afterEach } from 'vitest';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadStandardsConfig, StandardsConfigError } from '../../src/config/loader.js';

// Written under the OS tmpdir rather than the repo tree: on some sandboxed /
// mounted filesystems the repo directory doesn't support unlink from a
// separate process, which has nothing to do with the code under test.
const tmpPath = path.join(tmpdir(), `review-rails-tmp-standards-${process.pid}.yml`);

afterEach(() => {
  if (existsSync(tmpPath)) unlinkSync(tmpPath);
});

describe('standards.yml loader', () => {
  it('loads and validates the bundled starter config', () => {
    const { config, warnings } = loadStandardsConfig('examples/standards.starter.yml');
    expect(config.version).toBe(1);
    expect(config.rules.length).toBeGreaterThanOrEqual(5);
    expect(warnings).toHaveLength(0); // starter has a block rule and unique ids
  });

  it('throws a clear error when the file does not exist', () => {
    expect(() => loadStandardsConfig('does/not/exist.yml')).toThrow(StandardsConfigError);
    try {
      loadStandardsConfig('does/not/exist.yml');
    } catch (err) {
      expect((err as StandardsConfigError).message).toContain('not found');
    }
  });

  it('throws with a YAML parse error message on malformed YAML', () => {
    writeFileSync(tmpPath, 'version: 1\nrules: [this is not: valid: yaml::');
    expect(() => loadStandardsConfig(tmpPath)).toThrow(/not valid YAML/);
  });

  it('throws with schema validation details on an unknown rule type', () => {
    writeFileSync(
      tmpPath,
      [
        'version: 1',
        'rules:',
        '  - id: RR-x',
        '    type: not-a-real-type',
        '    severity: warn',
        '    message: "x"',
      ].join('\n'),
    );
    try {
      loadStandardsConfig(tmpPath);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(StandardsConfigError);
      const details = (err as StandardsConfigError).details.join('\n');
      expect(details.length).toBeGreaterThan(0);
    }
  });

  it('throws when a required field for a rule type is missing', () => {
    writeFileSync(
      tmpPath,
      [
        'version: 1',
        'rules:',
        '  - id: RR-x',
        '    type: forbidden-pattern',
        '    severity: warn',
        '    message: "x"',
      ].join('\n'),
    );
    // Missing "pattern", required for forbidden-pattern.
    expect(() => loadStandardsConfig(tmpPath)).toThrow(StandardsConfigError);
  });

  it('rejects unknown top-level properties', () => {
    writeFileSync(
      tmpPath,
      [
        'version: 1',
        'notARealKey: true',
        'rules:',
        '  - id: RR-x',
        '    type: commit-format',
        '    severity: warn',
        '    message: "x"',
        '    pattern: ".*"',
      ].join('\n'),
    );
    expect(() => loadStandardsConfig(tmpPath)).toThrow(StandardsConfigError);
  });

  it('warns (but does not throw) on duplicate rule ids', () => {
    writeFileSync(
      tmpPath,
      [
        'version: 1',
        'rules:',
        '  - id: RR-dup',
        '    type: commit-format',
        '    severity: warn',
        '    message: "a"',
        '    pattern: ".*"',
        '  - id: RR-dup',
        '    type: commit-format',
        '    severity: warn',
        '    message: "b"',
        '    pattern: ".*"',
      ].join('\n'),
    );
    const { warnings } = loadStandardsConfig(tmpPath);
    expect(warnings.some((w) => w.includes('Duplicate rule id'))).toBe(true);
  });

  it('warns when no rule uses block severity', () => {
    writeFileSync(
      tmpPath,
      [
        'version: 1',
        'rules:',
        '  - id: RR-x',
        '    type: commit-format',
        '    severity: note',
        '    message: "x"',
        '    pattern: ".*"',
      ].join('\n'),
    );
    const { warnings } = loadStandardsConfig(tmpPath);
    expect(warnings.some((w) => w.includes('never fail'))).toBe(true);
  });
});
