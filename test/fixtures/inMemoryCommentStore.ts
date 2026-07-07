import type { CommentStore, CommentRef } from '../../src/reporter/commentUpsert.js';

export interface InMemoryStoreOptions {
  /** Artificial delay before list() resolves, to force two concurrent upserts to race. */
  listDelayMs?: number;
  /** Makes the Nth call to update() throw once, to simulate a transient 409 from GitHub. */
  failUpdateOnceAtCallIndex?: number;
}

/**
 * In-memory fake of the GitHub comment API for testing the upsert/race
 * logic without any network calls or real octokit client. See
 * docs/concurrency.md and test/unit/commentUpsert.test.ts.
 */
export class InMemoryCommentStore implements CommentStore {
  private comments: CommentRef[] = [];
  private nextId = 1;
  private updateCallCount = 0;

  constructor(private readonly options: InMemoryStoreOptions = {}) {}

  async list(): Promise<CommentRef[]> {
    if (this.options.listDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, this.options.listDelayMs));
    }
    return this.comments.map((c) => ({ ...c }));
  }

  async create(body: string): Promise<CommentRef> {
    const comment: CommentRef = { id: this.nextId++, body };
    this.comments.push(comment);
    return { ...comment };
  }

  async update(id: number, body: string): Promise<void> {
    this.updateCallCount += 1;
    if (this.options.failUpdateOnceAtCallIndex === this.updateCallCount) {
      throw new Error('simulated 409 conflict');
    }
    const comment = this.comments.find((c) => c.id === id);
    if (!comment) throw new Error(`No comment with id ${id}`);
    comment.body = body;
  }

  async delete(id: number): Promise<void> {
    this.comments = this.comments.filter((c) => c.id !== id);
  }

  /** Test-only inspection helper. */
  snapshot(): CommentRef[] {
    return this.comments.map((c) => ({ ...c }));
  }
}
