import { describe, it, expect } from 'vitest';
import { upsertReviewComment } from '../../src/reporter/commentUpsert.js';
import { buildCommentBody } from '../../src/reporter/commentBuilder.js';
import {
  isReviewRailsComment,
  extractCommitShaFromComment,
} from '../../src/reporter/commentBuilder.js';
import { InMemoryCommentStore } from '../fixtures/inMemoryCommentStore.js';

const emptySections = {
  blockers: [],
  warnings: [],
  judgmentNotes: [],
  passed: [],
  operationalNotes: [],
};

describe('upsertReviewComment', () => {
  it('creates a single marked comment on first use', async () => {
    const store = new InMemoryCommentStore();
    const body = buildCommentBody(emptySections, undefined, 'a1a1a1a');
    await upsertReviewComment(store, body, 'a1a1a1a');
    const comments = store.snapshot();
    expect(comments).toHaveLength(1);
    expect(isReviewRailsComment(comments[0]!.body)).toBe(true);
  });

  it('updates the existing marked comment in place on a subsequent push, rather than creating a second one', async () => {
    const store = new InMemoryCommentStore();
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'a1a1a1a'),
      'a1a1a1a',
    );
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'a2a2a2a'),
      'a2a2a2a',
    );
    const comments = store.snapshot();
    expect(comments).toHaveLength(1);
    expect(extractCommitShaFromComment(comments[0]!.body)).toBe('a2a2a2a');
  });

  it('does not touch unrelated comments left by humans', async () => {
    const store = new InMemoryCommentStore();
    await store.create('Just a regular human comment, not from review-rails.');
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'a1a1a1a'),
      'a1a1a1a',
    );
    const comments = store.snapshot();
    expect(comments).toHaveLength(2);
    expect(comments.filter((c) => isReviewRailsComment(c.body))).toHaveLength(1);
  });

  it('retries on a transient conflict (simulated 409) rather than failing the run', async () => {
    const store = new InMemoryCommentStore({ failUpdateOnceAtCallIndex: 1 });
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'a1a1a1a'),
      'a1a1a1a',
    );
    // Second call's update() will fail once internally, then withRetry should succeed.
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'a2a2a2a'),
      'a2a2a2a',
    );
    const comments = store.snapshot();
    expect(comments).toHaveLength(1);
    expect(extractCommitShaFromComment(comments[0]!.body)).toBe('a2a2a2a');
  });

  it('self-heals a concurrent-push create-race: two runs that both create end up converging to one marker comment', async () => {
    // Simulate the race from docs/concurrency.md: two workflow runs (pushes
    // A and B) both call list() before either has created a comment, so
    // both decide to create — something no client-side check can fully
    // prevent against a real REST API's list-then-create round trip.
    const store = new InMemoryCommentStore({ listDelayMs: 15 });
    const runA = upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'aaaaaaa'),
      'aaaaaaa',
    );
    const runB = upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'bbbbbbb'),
      'bbbbbbb',
    );
    await Promise.all([runA, runB]);

    // Depending on timing, the race may have produced two marker comments —
    // that's the failure mode this test exists to force.
    const duringRace = store.snapshot().filter((c) => isReviewRailsComment(c.body));
    expect(duringRace.length).toBeGreaterThanOrEqual(1);

    // The NEXT push's run must self-heal: converge to exactly one marker
    // comment, regardless of how many accumulated during the race.
    await upsertReviewComment(
      store,
      buildCommentBody(emptySections, undefined, 'ccccccc'),
      'ccccccc',
    );
    const afterHeal = store.snapshot().filter((c) => isReviewRailsComment(c.body));
    expect(afterHeal).toHaveLength(1);
    expect(extractCommitShaFromComment(afterHeal[0]!.body)).toBe('ccccccc');
  });
});
