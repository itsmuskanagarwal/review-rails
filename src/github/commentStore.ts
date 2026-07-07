import type { Octokit } from './client.js';
import type { CommentStore, CommentRef } from '../reporter/commentUpsert.js';
import type { PullRequestRef } from './context.js';

/** Adapts octokit's issue-comments API (PR comments live under the Issues API on GitHub) to the CommentStore interface. */
export function createOctokitCommentStore(octokit: Octokit, ref: PullRequestRef): CommentStore {
  return {
    async list(): Promise<CommentRef[]> {
      const comments = await octokit.paginate(octokit.rest.issues.listComments, {
        owner: ref.owner,
        repo: ref.repo,
        issue_number: ref.number,
        per_page: 100,
      });
      return comments.map((c) => ({ id: c.id, body: c.body ?? '' }));
    },
    async create(body: string): Promise<CommentRef> {
      const { data } = await octokit.rest.issues.createComment({
        owner: ref.owner,
        repo: ref.repo,
        issue_number: ref.number,
        body,
      });
      return { id: data.id, body: data.body ?? body };
    },
    async update(id: number, body: string): Promise<void> {
      await octokit.rest.issues.updateComment({
        owner: ref.owner,
        repo: ref.repo,
        comment_id: id,
        body,
      });
    },
    async delete(id: number): Promise<void> {
      await octokit.rest.issues.deleteComment({ owner: ref.owner, repo: ref.repo, comment_id: id });
    },
  };
}
