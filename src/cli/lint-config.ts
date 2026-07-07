#!/usr/bin/env node
import { existsSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadStandardsConfig, StandardsConfigError } from '../config/loader.js';

// See the identical comment in src/config/schema.ts: this resolves the
// module's directory under both real ESM (dev/test) and the CJS bundle
// tsup builds for distribution, where import.meta.url is unavailable.
const moduleDir: string =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

/**
 * `review-rails lint-config` — validates standards.yml locally with helpful
 * errors (PDF section 6, Developer Experience). Also supports `--init` to
 * scaffold the starter config, matching the "under 5 minutes, no key
 * needed" quickstart promise.
 */
function main(): void {
  const args = process.argv.slice(2);
  const targetPath = args.find((a) => !a.startsWith('--')) ?? 'standards.yml';

  if (args.includes('--init')) {
    scaffoldStarterConfig(targetPath);
    return;
  }

  if (!existsSync(targetPath)) {
    console.error(
      `No file found at "${targetPath}". Run with --init to create a starter standards.yml.`,
    );
    process.exitCode = 1;
    return;
  }

  try {
    const { config, warnings } = loadStandardsConfig(targetPath);
    console.log(`✓ ${targetPath} is valid (${config.rules.length} rule(s)).`);
    for (const w of warnings) {
      console.log(`  ⚠ ${w}`);
    }
  } catch (err) {
    if (err instanceof StandardsConfigError) {
      console.error(`✗ ${err.message}`);
      for (const d of err.details) {
        console.error(`  - ${d}`);
      }
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

function scaffoldStarterConfig(targetPath: string): void {
  if (existsSync(targetPath)) {
    console.error(
      `${targetPath} already exists — refusing to overwrite. Remove it first if you want a fresh starter.`,
    );
    process.exitCode = 1;
    return;
  }
  const starterCandidates = [
    path.join(moduleDir, '../../examples/standards.starter.yml'),
    path.join(moduleDir, '../../../examples/standards.starter.yml'),
  ];
  const starter = starterCandidates.find(existsSync);
  if (!starter) {
    console.error('Could not locate the bundled starter config.');
    process.exitCode = 1;
    return;
  }
  writeFileSync(targetPath, readFileSync(starter, 'utf8'));
  console.log(
    `Created ${targetPath} from the starter config. Run "review-rails lint-config" to validate it.`,
  );
}

main();
