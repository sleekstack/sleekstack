# Cover lifecycle

## Rows and projections

- `articles.cover_key`: nullable server-generated unique key, independent of title and slug. Only a live reference yields `Article.coverUrl?: string`. Omit when null. Derive a versioned public path from a random object id. Do not expose the Storage path. Existing write Schemas cannot set it.
- `drafts`: retain `(author_id, target)` with empty target for new work. Add nullable `article_id` for existing targets, `cover_action` default `keep`, nullable `cover_key` and a random revision per save. Only `replace` has a key. Backfill existing owned targets by slug and author; never associate unmatched text with another article. Existing text defaults to keep. Validate combinations in Db and Schema on both Dialects.
- Private editor result: text, target identity, revision and `keep | remove | replace(previewUrl)`. A separate published Article supplies the current picture. Preview URLs require a Session. No draft fields on Article, Record Type public data or shared Loader output.

## Transitions

1. On edit resolve target, verify immutable article id and Policy, and compare revision under a transactional write lock or conditional update. Only the empty target may create a new article. Serialize editor saves and await the last save before publishing. Reject stale revisions and missing targets rather than upserting stale work.
2. Omission preserves pending intent. Keep cancels pending changes, remove records removal, replace validates and stages unique bytes. Swap the draft pointer atomically. Discard or supersession retires only displaced draft keys.
3. Publish the exact acknowledged revision with the text. Keep retains live key, remove clears it, replace transfers the pending key. Consume the original target in the transaction. A slug change keeps the article id; a separate text-only rename moves any retained draft target. Failure leaves valid draft and live references unchanged. From the first publication, invalidate affected shared paths after commit and before acknowledgment, including both slugs on rename.
4. Delete removes article and associated drafts together. Record retired keys in the transaction for post-commit deletion. Recheck both tables before deletion; never reuse keys. Run cleanup immediately and retry failed deletions from the durable retirement list. Storage deletion includes Image sizes. Compensate a failed stage even on interruption. A removed reference stops serving immediately, independently of cleanup retries.
