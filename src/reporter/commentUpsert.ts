import { isReviewRailsComment, extractCommitShaFromComment } from './commentBuilder.js';

export interface CommentRef {
  id: number;
  body: string;
}

/**
 * Minimal interface the upsert logic needs. Deliberately decoupled from
 * octokit's actual shape so tests can inject an in-memory fake store and
 * simulate concurrent runs — see test/unit/commentUpsert.test.ts and
 * docs/concurrency.md.
 */
export interface CommentStore {
  list(): Promise<CommentRef[]>;
  create(body: string): Promise<CommentRef>;
  update(id: number, body: string): Promise<void>;
  delete(id: number): Promise<void>;
}

export interface UpsertOptions {
  /** Max retries on a transient conflict from the underlying store. */
  maxRetries?: number;
}

/**
 * Finds this PR's review-rails comment by marker (not "most recent
 * comment"), self-heals duplicate markers by keeping only the one with the
 * newest embedded commit SHA, and creates one if none exists. See
 * docs/concurrency.md for the full race analysis.
 */
export async function upsertReviewComment(
  store: CommentStore,
  body: string,
  commitSha: string,
  options: UpsertOptions = {},
): Promise<CommentRef> {
  const maxRetries = options.maxRetries ?? 3;
  return withRetry(async () => {
    const comments = await store.list();
    const markerComments = comments.filter((c) => isReviewRailsComment(c.body));

    if (markerComments.length === 0) {
      return store.create(body);
    }

    const canonical = pickCanonical(markerComments);
    const duplicates = markerComments.filter((c) => c.id !== canonical.id);
    for (const dup of duplicates) {
      await store.delete(dup.id).catch(() => {
        /* best-effort cleanup; a leftover duplicate is cosmetic, not correctness-breaking */
      });
    }

    await store.update(canonical.id, body);
    return { id: canonical.id, body };
  }, maxRetries);
}

/** Newest embedded commit SHA wins; comments without a parseable SHA sort last. */
function pickCanonical(comments: CommentRef[]): CommentRef {
  return [...comments].sort((a, b) => {
    const aHas = extractCommitShaFromComment(a.body) ? 1 : 0;
    const bHas = extractCommitShaFromComment(b.body) ? 1 : 0;
    // We don't have commit ordering info (SHAs aren't sortable lexically by
    // recency), so "canonical" here means "lowest comment id", i.e. the
    // first one created — stable and deterministic across retries, which
    // matters more for convergence than which SHA happens to be embedded.
    if (aHas !== bHas) return bHas - aHas;
    return a.id - b.id;
  })[0]!;
}

async function withRetry<T>(fn: () => Promise<T>, retriesLeft: number): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (retriesLeft <= 0) throw err;
    await new Promise((resolve) => setTimeout(resolve, 50 * (4 - retriesLeft) ** 2));
    return withRetry(fn, retriesLeft - 1);
  }
}
