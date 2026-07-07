import { describe, it, expect } from 'vitest';
import { runPathPolicy } from '../../src/rules/pathPolicy.js';
import { makeContext, makeFile } from '../helpers.js';
import type { PathPolicyRule } from '../../src/rules/types.js';

const rule: PathPolicyRule = {
  id: 'RR-path-01',
  type: 'path-policy',
  severity: 'block',
  message: 'Only the platform team may touch infra/.',
  paths: ['infra/**'],
  allowedTeams: ['platform-team'],
};

describe('path-policy rule', () => {
  it('allows an author on the allowlist', () => {
    const ctx = makeContext({
      authorLogin: 'ada',
      authorTeams: ['platform-team'],
      files: [makeFile({ filename: 'infra/main.tf' })],
    });
    expect(runPathPolicy(rule, ctx)).toHaveLength(0);
  });

  it('flags a change to a protected path by an author not on any allowlist', () => {
    const ctx = makeContext({
      authorLogin: 'mallory',
      authorTeams: [],
      files: [makeFile({ filename: 'infra/main.tf' })],
    });
    const findings = runPathPolicy(rule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('@mallory');
  });

  it('does not flag unprotected paths', () => {
    const ctx = makeContext({
      authorLogin: 'mallory',
      files: [makeFile({ filename: 'src/app.ts' })],
    });
    expect(runPathPolicy(rule, ctx)).toHaveLength(0);
  });

  it('flags a symlink introduced at a protected path even for an allowed author (adversarial: symlink trick)', () => {
    const ctx = makeContext({
      authorLogin: 'ada',
      authorTeams: ['platform-team'],
      files: [makeFile({ filename: 'infra/sneaky-link', isSymlink: true })],
    });
    const findings = runPathPolicy(rule, ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('symlink');
  });

  it('allows a symlink at a protected path when denySymlinks is explicitly false', () => {
    const permissiveRule: PathPolicyRule = { ...rule, denySymlinks: false };
    const ctx = makeContext({
      authorLogin: 'ada',
      authorTeams: ['platform-team'],
      files: [makeFile({ filename: 'infra/sneaky-link', isSymlink: true })],
    });
    expect(runPathPolicy(permissiveRule, ctx)).toHaveLength(0);
  });

  it('has no allowlist restriction when neither allowedAuthors nor allowedTeams is set (symlink guard only)', () => {
    const guardOnlyRule: PathPolicyRule = { ...rule, allowedTeams: undefined };
    const ctx = makeContext({
      authorLogin: 'anyone',
      files: [makeFile({ filename: 'infra/main.tf' })],
    });
    expect(runPathPolicy(guardOnlyRule, ctx)).toHaveLength(0);
  });
});
