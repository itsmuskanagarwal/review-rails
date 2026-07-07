import * as github from '@actions/github';
import micromatch from 'micromatch';
import type { PullRequestContext, ChangedFile } from '../rules/types.js';

type Octokit = ReturnType<typeof github.getOctokit>;

/** Git tree entry mode for a symlink blob (vs. 100644 for a regular file, 100755 for executable). */
const SYMLINK_MODE = '120000';

export interface PullRequestRef {
  owner: string;
  repo: string;
  number: number;
}

/**
 * Resolves the current PR ref from the Actions event payload. Throws with a
 * clear message if this action wasn't triggered by a pull_request(_target)
 * event — that's a config mistake, not a runtime edge case, so it should
 * fail loudly rather than silently no-op.
 */
export function resolvePullRequestRef(): PullRequestRef {
  const { context } = github;
  const pr = context.payload.pull_request;
  if (!pr) {
    throw new Error(
      `review-rails must run on a pull_request or pull_request_target event; got "${context.eventName}".`,
    );
  }
  return { owner: context.repo.owner, repo: context.repo.repo, number: pr.number };
}

/**
 * Fetches everything the rule engine and LLM pass need: changed files (with
 * per-file patches and accurate symlink detection via the git trees API),
 * commit messages, labels, and author identity. `paths` filters are applied
 * here so downstream code never sees excluded files.
 */
export async function fetchPullRequestContext(
  octokit: Octokit,
  ref: PullRequestRef,
  options: { pathsFilter?: string[] } = {},
): Promise<PullRequestContext> {
  const [prResponse, filesResponse, commitsResponse] = await Promise.all([
    octokit.rest.pulls.get({ owner: ref.owner, repo: ref.repo, pull_number: ref.number }),
    octokit.paginate(octokit.rest.pulls.listFiles, {
      owner: ref.owner,
      repo: ref.repo,
      pull_number: ref.number,
      per_page: 100,
    }),
    octokit.paginate(octokit.rest.pulls.listCommits, {
      owner: ref.owner,
      repo: ref.repo,
      pull_number: ref.number,
      per_page: 100,
    }),
  ]);

  const symlinkPaths = await resolveSymlinkPaths(octokit, ref, prResponse.data.head.sha);

  let files: ChangedFile[] = filesResponse.map((f) => ({
    filename: f.filename,
    status: normalizeStatus(f.status),
    additions: f.additions,
    deletions: f.deletions,
    changes: f.changes,
    patch: f.patch,
    previousFilename: f.previous_filename,
    isSymlink: symlinkPaths.has(f.filename),
  }));

  if (options.pathsFilter && options.pathsFilter.length > 0) {
    files = files.filter((f) => micromatch.isMatch(f.filename, options.pathsFilter!));
  }

  return {
    owner: ref.owner,
    repo: ref.repo,
    number: ref.number,
    authorLogin: prResponse.data.user?.login ?? 'unknown',
    labels: prResponse.data.labels.map((l) => (typeof l === 'string' ? l : (l.name ?? ''))),
    commitMessages: commitsResponse.map((c) => c.commit.message),
    files,
  };
}

function normalizeStatus(status: string): ChangedFile['status'] {
  if (status === 'added' || status === 'removed' || status === 'renamed') return status;
  return 'modified';
}

/**
 * Builds the set of file paths that are symlinks in the PR's head commit,
 * via the git trees API (mode "120000"). This is the authoritative way to
 * detect symlinks on GitHub — `pulls.listFiles` does not expose file mode.
 * Used by the path-policy rule's symlink-trick defense (PDF section 7, R1).
 */
async function resolveSymlinkPaths(
  octokit: Octokit,
  ref: PullRequestRef,
  headSha: string,
): Promise<Set<string>> {
  try {
    const { data } = await octokit.rest.git.getTree({
      owner: ref.owner,
      repo: ref.repo,
      tree_sha: headSha,
      recursive: 'true',
    });
    const paths = new Set<string>();
    for (const entry of data.tree) {
      if (entry.mode === SYMLINK_MODE && entry.path) {
        paths.add(entry.path);
      }
    }
    return paths;
  } catch {
    // If the tree is too large (GitHub truncates recursive listings) or the
    // call fails, degrade to "no symlinks detected" rather than failing the
    // whole run — path-policy's author/team allowlist check still applies.
    return new Set();
  }
}

export { SYMLINK_MODE };
