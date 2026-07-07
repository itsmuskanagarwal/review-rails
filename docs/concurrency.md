# Concurrency: Concurrent Pushes Updating the Same Comment

> Per PDF 15, section 7 ("DBG1"): flaky-comment/race issues from concurrent
> pushes updating the same comment.

## The race

review-rails posts one consolidated comment per PR and updates it in place on
every push (section 3, Reporter). If a contributor pushes two commits in
quick succession, GitHub can start two workflow runs whose "find or create the
review-rails comment" steps interleave:

1. Run A lists comments, finds none marked by review-rails, decides to create.
2. Run B lists comments (before A's create lands), also finds none, also
   decides to create.
3. Both create — the PR now has two consolidated comments, and every push
   after this point only updates whichever one a given run happens to find
   first (typically the most recently listed), leaving a stale duplicate
   forever. This is the "flaky-comment" symptom the spec names.

A second variant: both runs find the *same* existing comment and both try to
update it with different findings computed from different (but both
current-at-the-time) diffs, and whichever update's HTTP request lands second
wins — silently discarding the first run's result with no error.

## Mitigation implemented

`src/reporter/commentUpsert.ts` implements upsert-with-marker plus a
last-write-wins policy made *safe* rather than just accepted:

1. **Stable marker, not "most recent comment."** Every review-rails comment
   body starts with an HTML comment marker,
   `<!-- review-rails:comment-id -->`, that is always the same string for a
   given PR regardless of run. Finding the comment means searching for that
   marker, not guessing based on comment order or author — this removes the
   "two runs both decide to create" race in the common case, because both
   runs are looking for the same unambiguous marker.
2. **Marker embeds the triggering commit SHA**
   (`<!-- review-rails:commit=<sha> -->`), so if two comments *do* end up
   existing (the create-race is still possible if both runs' list-then-create
   calls interleave at the HTTP level, which no client-side check can fully
   eliminate against GitHub's REST API), the next run treats "the marker
   comment with the newest embedded commit SHA" as canonical and deletes any
   older-SHA duplicates it finds — self-healing rather than accumulating
   duplicates forever.
3. **Last-write-wins is safe here because each run's findings are a pure
   function of that run's own PR snapshot.** There's no partial-update state
   to corrupt — an update either fully replaces the comment body with a
   complete, self-consistent set of findings, or the request fails and
   nothing changes. Whichever push's run finishes last simply shows the most
   recent diff's findings, which is the correct behavior for "the comment
   reflects the latest push," not a bug to route around.
4. **Retry with backoff on 409/422 from GitHub's own concurrency control**
   (`src/reporter/commentUpsert.ts`, `withRetry`): if GitHub itself rejects an
   update because the comment was concurrently edited, the run refetches and
   retries rather than failing the whole check run over a transient race.

See `test/unit/commentUpsert.test.ts` for a simulated-concurrency test: two
"runs" racing against an in-memory fake comment store, asserting the store
ends up with exactly one marker comment carrying the latest commit SHA.
