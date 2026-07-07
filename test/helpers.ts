import type { ChangedFile, PullRequestContext } from '../src/rules/types.js';

/**
 * Builds a minimal unified-diff patch (GitHub's per-file patch format, no
 * file headers) from a list of added lines, for feeding into ChangedFile
 * fixtures without hand-writing hunk syntax everywhere.
 */
export function makePatch(addedLines: string[], startLine = 1): string {
  const header = `@@ -0,0 +${startLine},${addedLines.length} @@`;
  const body = addedLines.map((l) => `+${l}`).join('\n');
  return `${header}\n${body}`;
}

export function makeFile(overrides: Partial<ChangedFile> & { filename: string }): ChangedFile {
  return {
    status: 'modified',
    additions: 1,
    deletions: 0,
    changes: 1,
    ...overrides,
  };
}

export function makeContext(overrides: Partial<PullRequestContext> = {}): PullRequestContext {
  return {
    owner: 'itsmuskanagarwal',
    repo: 'review-rails',
    number: 1,
    authorLogin: 'octocat',
    labels: [],
    commitMessages: ['feat: add thing'],
    files: [],
    ...overrides,
  };
}
