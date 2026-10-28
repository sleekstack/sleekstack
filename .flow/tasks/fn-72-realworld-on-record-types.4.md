---
satisfies: [R3]
---
# fn-72-realworld-on-record-types.4 realworld: profile, byline follow and comments from the map

Touches: [apps/realworld/src/routes/profile/**, apps/realworld/src/routes/article/**, apps/realworld/src/modules/identity/**, apps/realworld/src/modules/comments/**, apps/realworld/src/pages/loaders.ts, apps/realworld/test/**]

## Description
The profile header, the byline and the comments read Profile and Comment records, so following an author updates both views and a posted comment appears from the map.

**Size:** M
**Files:** `apps/realworld/src/routes/profile/_profile.tsx`, `apps/realworld/src/routes/article/[slug].tsx`, `apps/realworld/src/modules/identity/`, `apps/realworld/src/modules/comments/`, `apps/realworld/src/pages/loaders.ts`, `apps/realworld/test/`

### Approach
- Drift from task 2: Article and Comment keep an embedded `author` (no `ref`), so an Article record's `author.following` goes stale after a follow. The byline and the profile header must both read `ProfileRecord.atom(author.username)` (push the author of each article and comment into it), not the embedded author.
- Push the loader's profile and every comment into the map; render the follow button, byline and header from `Profile` records; after `follow`/`unfollow` push the answer (`_profile.tsx:29`).
- Comments: push the list's items; a posted or deleted comment is a service call followed by `push` or `evict` of that id; the list order stays the loader's (newest first), as records have no list.
- Relationships (`related`) only if task 2 chose `ref` for authors; otherwise skip.

### Investigation targets
**Required**:
- `apps/realworld/src/routes/profile/_profile.tsx` and `article/[slug].tsx` - follow and comment wiring
- `apps/realworld/test/comments.test.ts`, `feed.test.ts` - existing behavior pins

### Acceptance
- [ ] Following on the profile updates the byline on the article page and the reverse, without a refetch (named test)
- [ ] A posted comment appears and a deleted comment disappears; a failed write changes nothing
- [ ] Existing comments and profile tests pass unchanged
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
The byline, the profile header and the comments now read Profile and Comment records. Following an author on either page shows on the other with no call, a posted comment is pushed and appears from the map, and a deleted comment is evicted and disappears.

### Profiles (`identity/application/record.ts`)
- `enterProfiles(loaded, profiles)` pushes a page's loader profiles the first time the Store sees that loader result. `pushFollowed` pushes a follow's or unfollow's answer and records an acknowledgement tick. An entry skips any profile followed since the previous entry, because the load may be an older hover prefetch. This is the same rule as task 3's Article ordering, with its own clock: articles/ is outside Touches, and identity may not import articles.
- Profile page: it enters the loader's profile, and the header and Follow button read `useProfileRecord`.
- Article page: `ArticleView` now reads the comments loader once and passes it to `Comments`. One entry pushes the article's author and every comment author, because a second entry on the page would start at the first one's tick. `ArticleMeta` reads the author from the Profile record.
- `Follow` no longer keeps local confirmed state. It renders its `user` prop, which is the record, and pushes the server's answer only on success.

### Comments (`comments/application/record.ts`)
- `enterComments` pushes the loader's list once per Store, so a re-render cannot undo a delete's evict. `pushComment` pushes a posted comment.
- Each `CommentCard` reads `CommentRecord.atom(id)`. A delete is the service call followed by `evict`, and an evicted card renders an empty fragment (ui components cannot return `null`). The list order is the loader's ids, with the ids posted on this page in front. A reloaded list drops the posted ids, as the old `Edited` state did.

### Tests (`test/article.test.ts`, "the byline, the profile header and the comments from the map, with the app Store")
- "following on the byline shows on the profile header with no call, and unfollowing there shows on the byline" (AC1, both directions; each page is prefetched before the write).
- "a posted comment appears from its record, and a deleted one is evicted and disappears" (AC2).
- "a write the server refuses changes nothing: a follow, a comment and a delete leave the map and the page" (AC2 and R3's error case; the session cookie is cleared, so every write is Unauthorized).
- `open` takes an optional `store`, as in feed.test.ts. The existing comments and profile tests are unchanged and pass.
- Red check: five broken versions each made their test fail: the byline reading the embedded author, the entry without follow ordering, no push of a posted comment, no evict on delete, and a follow pushed before the call.

### Notes and gaps (nothing added to @sleekstack/model)
- **Model gap (same as task 3):** `push` has no fetch time, so identity keeps its own ticks. Profiles and articles now have two copies of the same ordering code.
- **Not done:** article-list preview authors are not pushed into the Profile map. They live in articles/ (outside Touches), and previews do not show `following`.
- **Task 6:** an evict-all while the article page is shown blanks its comments until the next navigation, because cards do not fall back to loader data. A deleted comment must stay gone, so they cannot. Task 1's note (evict after the navigation that follows sign-in or sign-out) avoids this. Profile ack ticks survive an evict, as Article ticks do.
- **Comment entry:** comment entries are not ordered against deletes. A comments prefetch older than a delete would bring the comment back, but no link on the article page targets that same article.
- **Relationships:** `related` is skipped because task 2 chose embedded authors.
- **Routes:** no change to how a user reaches a feature.
- **Baseline and gates:** baseline green via handoff (verified at 98620ea3; HEAD has moved since only by `.flow/` commits). After the change, 13 test files and 176 tests pass, typecheck passes and `sleekstack check` is clean. Prettier is clean on the changed files. `pnpm-lock.yaml` is untouched.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 36f471998107c05bb5e1086844edae31be39d280, 77d20b45edb1e74ede10a04494be3d41a7d69e60
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check
- PRs: